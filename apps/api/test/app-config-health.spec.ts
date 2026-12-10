import { ServiceUnavailableException } from '@nestjs/common';
import type { Pool } from 'pg';
import { validateEnv } from '../src/config/env.schema';
import type { PrismaService } from '../src/database/prisma.service';
import { HealthController } from '../src/health/health.controller';

describe('validateEnv', () => {
  it('parses valid environment variables and applies defaults', () => {
    const parsed = validateEnv({
      DATABASE_URL: 'postgresql://postgres:postgres@localhost:5433/ask_your_books',
      AI_READONLY_DATABASE_URL: 'postgresql://ai_readonly:secret@localhost:5433/ask_your_books',
    });

    expect(parsed).toEqual({
      NODE_ENV: 'development',
      PORT: 3001,
      CORS_ORIGIN: 'http://localhost:3000',
      DATABASE_URL: 'postgresql://postgres:postgres@localhost:5433/ask_your_books',
      AI_READONLY_DATABASE_URL: 'postgresql://ai_readonly:secret@localhost:5433/ask_your_books',
      LLM_API_KEY: '',
      LLM_MODEL: 'gpt-4o-mini',
      LLM_BASE_URL: 'https://api.openai.com/v1',
      LLM_STRUCTURED_MODE: 'json_schema',
      THROTTLE_TTL_MS: 60_000,
      THROTTLE_LIMIT: 10,
      EVAL_DELAY_MS: 1500,
    });
  });

  it('accepts custom OpenAI-compatible provider settings and EVAL_DELAY_MS', () => {
    const parsed = validateEnv({
      DATABASE_URL: 'postgresql://postgres:postgres@localhost:5433/ask_your_books',
      AI_READONLY_DATABASE_URL: 'postgresql://ai_readonly:secret@localhost:5433/ask_your_books',
      LLM_BASE_URL: 'https://api.groq.com/openai/v1',
      LLM_MODEL: 'openai/gpt-oss-120b',
      LLM_STRUCTURED_MODE: 'json_object',
      EVAL_DELAY_MS: '2500',
    });

    expect(parsed.LLM_BASE_URL).toBe('https://api.groq.com/openai/v1');
    expect(parsed.LLM_MODEL).toBe('openai/gpt-oss-120b');
    expect(parsed.LLM_STRUCTURED_MODE).toBe('json_object');
    expect(parsed.EVAL_DELAY_MS).toBe(2500);
  });

  it('throws on missing or invalid database URLs', () => {
    expect(() =>
      validateEnv({
        DATABASE_URL: 'not-a-url',
      }),
    ).toThrow(/Invalid environment configuration/);
  });
});

describe('HealthController', () => {
  it('returns ok when both admin and readonly connections succeed', async () => {
    const prisma = { $queryRaw: jest.fn().mockResolvedValue([{ '?column?': 1 }]) };
    const readonlyPool = { query: jest.fn().mockResolvedValue({ rows: [{ '?column?': 1 }] }) };

    const controller = new HealthController(
      prisma as unknown as PrismaService,
      readonlyPool as unknown as Pool,
    );

    await expect(controller.check()).resolves.toEqual({
      status: 'ok',
      database: { admin: 'up', readonly: 'up' },
    });
  });

  it('throws ServiceUnavailableException when either connection fails', async () => {
    const prisma = { $queryRaw: jest.fn().mockResolvedValue([{ '?column?': 1 }]) };
    const readonlyPool = { query: jest.fn().mockRejectedValue(new Error('connection refused')) };

    const controller = new HealthController(
      prisma as unknown as PrismaService,
      readonlyPool as unknown as Pool,
    );

    await expect(controller.check()).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
