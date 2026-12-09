import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import OpenAI from 'openai';
import type { Env } from '../../config/env.schema';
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

@Injectable()
export class OpenAiLlmClient implements LlmClient, OnModuleInit {
  private readonly logger = new Logger(OpenAiLlmClient.name);
  private readonly model: string;
  private readonly apiKey: string;
  private client: OpenAI | null = null;

  constructor(configService: ConfigService<Env, true>) {
    this.model = configService.get('LLM_MODEL', { infer: true });
    this.apiKey = configService.get('LLM_API_KEY', { infer: true });
  }

  onModuleInit(): void {
    this.logger.log(`Configured LLM provider: OpenAI (model=${this.model})`);
  }

  private getClient(): OpenAI {
    if (!this.apiKey) {
      throw new Error('LLM_API_KEY is not configured.');
    }
    if (!this.client) {
      this.client = new OpenAI({ apiKey: this.apiKey });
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
    const response = await this.getClient().chat.completions.create({
      model: this.model,
      temperature: 0,
      messages: [
        { role: 'system', content: request.systemPrompt },
        { role: 'user', content: request.userPrompt },
      ],
    });

    const content = response.choices[0]?.message?.content?.trim();
    if (!content) {
      throw new Error('Empty answer returned by LLM.');
    }
    return content;
  }

  private async callStructuredSql(request: LlmSqlRequest): Promise<unknown> {
    const response = await this.getClient().chat.completions.create({
      model: this.model,
      temperature: 0,
      messages: [
        { role: 'system', content: request.systemPrompt },
        { role: 'user', content: request.userPrompt },
      ],
      response_format: {
        type: 'json_schema',
        json_schema: {
          name: 'sql_generation_result',
          strict: true,
          schema: SQL_OUTPUT_JSON_SCHEMA,
        },
      },
    });

    const raw = response.choices[0]?.message?.content;
    if (!raw) {
      throw new Error('Empty structured output returned by LLM.');
    }
    return JSON.parse(raw) as unknown;
  }
}
