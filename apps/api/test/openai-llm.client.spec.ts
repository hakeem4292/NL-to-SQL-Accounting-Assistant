import { BadRequestException, InternalServerErrorException, Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type OpenAI from 'openai';
import type { Pool } from 'pg';
import type { Env } from '../src/config/env.schema';
import {
  OpenAiLlmClient,
  compute429DelayMs,
  parseRetryAfterMs,
} from '../src/query/llm/openai-llm.client';
import { QueryService } from '../src/query/query.service';

interface MockCompletionArgs {
  model: string;
  temperature?: number;
  messages: Array<{ role: string; content: string }>;
  response_format?: { type: string; json_schema?: unknown };
}

class TestableOpenAiLlmClient extends OpenAiLlmClient {
  public readonly sleepDelays: number[] = [];

  constructor(
    configService: ConfigService<Env, true>,
    private readonly createMock: jest.Mock<Promise<unknown>, [MockCompletionArgs]>,
  ) {
    super(configService);
  }

  protected override createSdkClient(): OpenAI {
    return {
      chat: {
        completions: {
          create: this.createMock,
        },
      },
    } as unknown as OpenAI;
  }

  protected override sleep(ms: number): Promise<void> {
    this.sleepDelays.push(ms);
    return Promise.resolve();
  }
}

function makeConfigService(overrides: Partial<Env> = {}): ConfigService<Env, true> {
  const values: Env = {
    NODE_ENV: 'test',
    PORT: 3001,
    CORS_ORIGIN: 'http://localhost:3000',
    DATABASE_URL: 'postgresql://postgres:postgres@localhost:5433/ask_your_books',
    AI_READONLY_DATABASE_URL: 'postgresql://ai_readonly:secret@localhost:5433/ask_your_books',
    LLM_API_KEY: 'super-secret-test-key-never-log',
    LLM_MODEL: 'openai/gpt-oss-120b',
    LLM_BASE_URL: 'https://api.groq.com/openai/v1',
    LLM_STRUCTURED_MODE: 'json_schema',
    THROTTLE_TTL_MS: 60_000,
    THROTTLE_LIMIT: 10,
    EVAL_DELAY_MS: 1500,
    ...overrides,
  };

  return {
    get: (key: keyof Env) => values[key],
  } as unknown as ConfigService<Env, true>;
}

describe('OpenAiLlmClient configurable providers, structured modes, and 429 retries', () => {
  it('logs provider host and model at startup without ever logging the API key', () => {
    const createMock = jest.fn<Promise<unknown>, [MockCompletionArgs]>();
    const client = new TestableOpenAiLlmClient(
      makeConfigService({
        LLM_BASE_URL: 'https://api.groq.com/openai/v1',
        LLM_MODEL: 'openai/gpt-oss-120b',
        LLM_STRUCTURED_MODE: 'json_object',
      }),
      createMock,
    );

    const logSpy = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    client.onModuleInit();

    expect(logSpy).toHaveBeenCalledWith(
      'Configured LLM provider: host=api.groq.com model=openai/gpt-oss-120b structuredMode=json_object',
    );
    const allLogs = logSpy.mock.calls.map((c) => JSON.stringify(c)).join(' ');
    expect(allLogs).not.toContain('super-secret-test-key-never-log');
    logSpy.mockRestore();
  });

  it('uses json_schema response_format for generateSql and repairSql in json_schema mode', async () => {
    const createMock = jest.fn<Promise<unknown>, [MockCompletionArgs]>().mockResolvedValue({
      choices: [
        {
          message: {
            content: JSON.stringify({
              sql: 'SELECT id FROM customers LIMIT 5',
              explanation: 'Lists 5 customers',
              chart_type: 'table',
              x: null,
              y: null,
            }),
          },
        },
      ],
    });

    const client = new TestableOpenAiLlmClient(
      makeConfigService({ LLM_STRUCTURED_MODE: 'json_schema' }),
      createMock,
    );

    await client.generateSql({ systemPrompt: 'sys', userPrompt: 'list 5 customers' });
    await client.repairSql({ systemPrompt: 'sys', userPrompt: 'repair sql' });

    expect(createMock).toHaveBeenCalledTimes(2);
    expect(createMock.mock.calls[0]?.[0].response_format?.type).toBe('json_schema');
    expect(createMock.mock.calls[1]?.[0].response_format?.type).toBe('json_schema');
  });

  it('uses json_object response_format with exact JSON shape in system prompt for generateSql and repairSql', async () => {
    const createMock = jest.fn<Promise<unknown>, [MockCompletionArgs]>().mockResolvedValue({
      choices: [
        {
          message: {
            content: JSON.stringify({
              sql: 'SELECT COUNT(*)::int AS total FROM accounts',
              explanation: 'Counts accounts',
              chart_type: 'stat',
              x: null,
              y: ['total'],
            }),
          },
        },
      ],
    });

    const client = new TestableOpenAiLlmClient(
      makeConfigService({ LLM_STRUCTURED_MODE: 'json_object' }),
      createMock,
    );

    const genRes = await client.generateSql({ systemPrompt: 'Schema rules', userPrompt: 'count' });
    const repRes = await client.repairSql({ systemPrompt: 'Schema rules', userPrompt: 'fix' });

    expect(genRes).toMatchObject({ chart_type: 'stat' });
    expect(repRes).toMatchObject({ chart_type: 'stat' });

    for (const call of createMock.mock.calls) {
      expect(call[0].response_format).toEqual({ type: 'json_object' });
      expect(call[0].messages[0]?.content).toContain('"chart_type"');
      expect(call[0].messages[0]?.content).toContain('"sql"');
    }
  });

  it('validates json_object responses with LlmSqlOutputSchema and rejects invalid shapes in QueryService', async () => {
    const createMock = jest.fn<Promise<unknown>, [MockCompletionArgs]>().mockResolvedValue({
      choices: [
        {
          message: {
            content: JSON.stringify({
              sql: 'SELECT id FROM customers LIMIT 5',
              explanation: 'Lists customers',
              chart_type: 'table',
              extra_unexpected: true,
            }),
          },
        },
      ],
    });

    const client = new TestableOpenAiLlmClient(
      makeConfigService({ LLM_STRUCTURED_MODE: 'json_object' }),
      createMock,
    );
    const pool = { connect: jest.fn() } as unknown as Pool;
    const service = new QueryService(client, pool);

    await expect(service.executeQuestion('list customers')).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('handles malformed JSON in json_object mode and returns safe LLM_FAILED from QueryService', async () => {
    const createMock = jest.fn<Promise<unknown>, [MockCompletionArgs]>().mockResolvedValue({
      choices: [
        {
          message: {
            content: 'Here is the JSON: { "sql": "SELECT 1", invalid json }',
          },
        },
      ],
    });

    const client = new TestableOpenAiLlmClient(
      makeConfigService({ LLM_STRUCTURED_MODE: 'json_object' }),
      createMock,
    );
    await expect(
      client.generateSql({ systemPrompt: 'sys', userPrompt: 'total revenue' }),
    ).rejects.toThrow(/Malformed JSON returned by LLM in json_object mode/i);

    const pool = { connect: jest.fn() } as unknown as Pool;
    const service = new QueryService(client, pool);

    try {
      await service.executeQuestion('total revenue');
      fail('Expected executeQuestion to throw');
    } catch (error: unknown) {
      expect(error).toBeInstanceOf(InternalServerErrorException);
      expect((error as InternalServerErrorException).getResponse()).toEqual({
        code: 'LLM_FAILED',
        message: 'Unable to generate query',
      });
    }
  });

  it('retries up to 2 times on 429 honoring Retry-After and succeeds on the 3rd attempt', async () => {
    const errWithRetryAfter = Object.assign(new Error('Rate limit'), {
      status: 429,
      headers: new Headers({ 'retry-after': '2' }),
    });
    const errWithoutRetryAfter = Object.assign(new Error('Rate limit'), {
      status: 429,
      headers: {},
    });

    const createMock = jest
      .fn<Promise<unknown>, [MockCompletionArgs]>()
      .mockRejectedValueOnce(errWithRetryAfter)
      .mockRejectedValueOnce(errWithoutRetryAfter)
      .mockResolvedValueOnce({
        choices: [
          {
            message: {
              content: JSON.stringify({
                sql: 'SELECT id FROM accounts LIMIT 5',
                explanation: 'Lists accounts',
                chart_type: 'table',
                x: null,
                y: null,
              }),
            },
          },
        ],
      });

    const client = new TestableOpenAiLlmClient(makeConfigService(), createMock);
    const warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);

    const res = await client.generateSql({ systemPrompt: 'sys', userPrompt: 'list accounts' });
    expect(res).toMatchObject({ sql: 'SELECT id FROM accounts LIMIT 5' });
    expect(createMock).toHaveBeenCalledTimes(3);
    // Attempt 0 honored Retry-After: 2s -> 2000ms; attempt 1 fell back to backoff (500 * 2^1 = 1000ms)
    expect(client.sleepDelays).toEqual([2000, 1000]);
    expect(warnSpy).toHaveBeenCalledTimes(2);
    const warnText = warnSpy.mock.calls.map((c) => JSON.stringify(c)).join(' ');
    expect(warnText).toContain('api.groq.com');
    expect(warnText).toContain('openai/gpt-oss-120b');
    expect(warnText).not.toContain('super-secret-test-key-never-log');
    warnSpy.mockRestore();
  });

  it('stops after 2 retries on persistent 429s and QueryService returns safe LLM_FAILED', async () => {
    const rateLimitError = Object.assign(new Error('429 Too Many Requests'), {
      status: 429,
      headers: { 'Retry-After': '1' },
    });

    const createMock = jest
      .fn<Promise<unknown>, [MockCompletionArgs]>()
      .mockRejectedValue(rateLimitError);

    const client = new TestableOpenAiLlmClient(makeConfigService(), createMock);
    const pool = { connect: jest.fn() } as unknown as Pool;
    const service = new QueryService(client, pool);

    const warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const errSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);

    try {
      await service.executeQuestion('total revenue');
      fail('Expected executeQuestion to throw');
    } catch (error: unknown) {
      expect(error).toBeInstanceOf(InternalServerErrorException);
      expect((error as InternalServerErrorException).getResponse()).toEqual({
        code: 'LLM_FAILED',
        message: 'Unable to generate query',
      });
    }

    // 1 initial attempt + 2 retries = 3 total calls
    expect(createMock).toHaveBeenCalledTimes(3);
    expect(client.sleepDelays).toEqual([1000, 1000]);
    warnSpy.mockRestore();
    errSpy.mockRestore();
  });

  it('parses Retry-After seconds/dates and computes exponential backoff safely', () => {
    expect(parseRetryAfterMs({ 'Retry-After': '4' })).toBe(4000);
    expect(parseRetryAfterMs(new Headers({ 'retry-after': '120' }))).toBe(30_000);
    expect(parseRetryAfterMs({})).toBeUndefined();
    expect(compute429DelayMs(0, undefined)).toBe(500);
    expect(compute429DelayMs(1, undefined)).toBe(1000);
  });
});
