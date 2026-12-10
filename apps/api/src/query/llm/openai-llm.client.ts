import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import OpenAI from 'openai';
import type { Env } from '../../config/env.schema';
import { SQL_OUTPUT_JSON_SHAPE } from '../schema-context';
import type { LlmAnswerRequest, LlmClient, LlmSqlRequest } from './llm-client.interface';

const SQL_OUTPUT_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['sql', 'explanation', 'chart_type', 'x', 'y'],
  properties: {
    sql: { type: ['string', 'null'] },
    explanation: { type: 'string' },
    chart_type: { type: 'string', enum: ['bar', 'line', 'pie', 'stat', 'table'] },
    x: { type: ['string', 'null'] },
    y: {
      type: ['array', 'null'],
      items: { type: 'string' },
    },
  },
} as const;

export const MAX_429_RETRIES = 2;
export const BASE_429_BACKOFF_MS = 500;
export const MAX_RETRY_AFTER_MS = 30_000;

type HeadersContainer = { get(name: string): string | null } | Record<string, string | undefined>;

export function extractHttpStatus(error: unknown): number | undefined {
  if (typeof error === 'object' && error !== null && 'status' in error) {
    const status = (error as { status?: unknown }).status;
    return typeof status === 'number' ? status : undefined;
  }
  return undefined;
}

function readHeader(headers: unknown, name: string): string | undefined {
  if (typeof headers !== 'object' || headers === null) {
    return undefined;
  }
  const container = headers as HeadersContainer;
  if (typeof (container as { get?: unknown }).get === 'function') {
    const val = (container as { get(n: string): string | null }).get(name);
    return val ?? undefined;
  }
  const record = container as Record<string, string | undefined>;
  const lower = name.toLowerCase();
  for (const [k, v] of Object.entries(record)) {
    if (k.toLowerCase() === lower && typeof v === 'string') {
      return v;
    }
  }
  return undefined;
}

/** Parses Retry-After header (seconds or HTTP date) into milliseconds, capped at MAX_RETRY_AFTER_MS. */
export function parseRetryAfterMs(headers: unknown, nowMs = Date.now()): number | undefined {
  const raw = readHeader(headers, 'retry-after')?.trim();
  if (!raw) return undefined;

  const seconds = Number(raw);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(Math.round(seconds * 1000), MAX_RETRY_AFTER_MS);
  }

  const targetTs = Date.parse(raw);
  if (!Number.isNaN(targetTs)) {
    return Math.min(Math.max(0, targetTs - nowMs), MAX_RETRY_AFTER_MS);
  }

  return undefined;
}

export function compute429DelayMs(attempt: number, headers: unknown): number {
  const retryAfterMs = parseRetryAfterMs(headers);
  if (retryAfterMs !== undefined) {
    return retryAfterMs;
  }
  return Math.min(BASE_429_BACKOFF_MS * 2 ** attempt, MAX_RETRY_AFTER_MS);
}

@Injectable()
export class OpenAiLlmClient implements LlmClient, OnModuleInit {
  private readonly logger = new Logger(OpenAiLlmClient.name);
  private readonly model: string;
  private readonly apiKey: string;
  private readonly baseURL: string;
  private readonly providerHost: string;
  private readonly structuredMode: Env['LLM_STRUCTURED_MODE'];
  private client: OpenAI | null = null;

  constructor(configService: ConfigService<Env, true>) {
    this.model = configService.get('LLM_MODEL', { infer: true });
    this.apiKey = configService.get('LLM_API_KEY', { infer: true });
    this.baseURL = configService.get('LLM_BASE_URL', { infer: true });
    this.structuredMode = configService.get('LLM_STRUCTURED_MODE', { infer: true });
    this.providerHost = new URL(this.baseURL).host;
  }

  onModuleInit(): void {
    this.logger.log(
      `Configured LLM provider: host=${this.providerHost} model=${this.model} structuredMode=${this.structuredMode}`,
    );
  }

  protected createSdkClient(): OpenAI {
    if (!this.apiKey) {
      throw new Error('LLM_API_KEY is not configured.');
    }
    return new OpenAI({
      apiKey: this.apiKey,
      baseURL: this.baseURL,
      // Disable SDK auto-retries so our explicit 429 retry + Retry-After policy governs attempts
      maxRetries: 0,
    });
  }

  protected sleep(ms: number): Promise<void> {
    if (ms <= 0) return Promise.resolve();
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  private getClient(): OpenAI {
    if (!this.client) {
      this.client = this.createSdkClient();
    }
    return this.client;
  }

  async generateSql(request: LlmSqlRequest): Promise<unknown> {
    return this.callStructuredSql(request);
  }

  async repairSql(request: LlmSqlRequest): Promise<unknown> {
    return this.callStructuredSql(request);
  }

  async generateAnswer(request: LlmAnswerRequest): Promise<string> {
    // Plain completion with no tools so untrusted row data cannot trigger tool calls
    const response = await this.withRateLimitRetry(() =>
      this.getClient().chat.completions.create({
        model: this.model,
        temperature: 0,
        messages: [
          { role: 'system', content: request.systemPrompt },
          { role: 'user', content: request.userPrompt },
        ],
      }),
    );

    const content = response.choices[0]?.message?.content?.trim();
    if (!content) {
      throw new Error('Empty answer returned by LLM.');
    }
    return content;
  }

  private async callStructuredSql(request: LlmSqlRequest): Promise<unknown> {
    const systemPrompt =
      this.structuredMode === 'json_object' && !request.systemPrompt.includes('"chart_type"')
        ? `${request.systemPrompt}\n\nReturn ONLY a single valid JSON object matching this exact shape:\n${SQL_OUTPUT_JSON_SHAPE}`
        : request.systemPrompt;

    const responseFormat =
      this.structuredMode === 'json_object'
        ? ({ type: 'json_object' } as const)
        : ({
            type: 'json_schema',
            json_schema: {
              name: 'sql_generation_result',
              strict: true,
              schema: SQL_OUTPUT_JSON_SCHEMA,
            },
          } as const);

    const response = await this.withRateLimitRetry(() =>
      this.getClient().chat.completions.create({
        model: this.model,
        temperature: 0,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: request.userPrompt },
        ],
        response_format: responseFormat,
      }),
    );

    const raw = response.choices[0]?.message?.content;
    if (!raw) {
      throw new Error('Empty structured output returned by LLM.');
    }

    try {
      return JSON.parse(raw) as unknown;
    } catch {
      throw new Error(`Malformed JSON returned by LLM in ${this.structuredMode} mode.`);
    }
  }

  private async withRateLimitRetry<T>(operation: () => Promise<T>): Promise<T> {
    for (let attempt = 0; attempt <= MAX_429_RETRIES; attempt += 1) {
      try {
        return await operation();
      } catch (error: unknown) {
        const status = extractHttpStatus(error);
        if (status === 429 && attempt < MAX_429_RETRIES) {
          const headers =
            typeof error === 'object' && error !== null && 'headers' in error
              ? (error as { headers?: unknown }).headers
              : undefined;
          const delayMs = compute429DelayMs(attempt, headers);
          this.logger.warn(
            `LLM rate limited (429) by provider=${this.providerHost} model=${this.model}; retrying (${attempt + 1}/${MAX_429_RETRIES}) in ${delayMs}ms`,
          );
          await this.sleep(delayMs);
          continue;
        }

        this.logger.error(
          `LLM request failed for provider=${this.providerHost} model=${this.model} status=${status ?? 'unknown'}`,
        );
        throw error;
      }
    }

    throw new Error('LLM request failed after rate-limit retries.');
  }
}
