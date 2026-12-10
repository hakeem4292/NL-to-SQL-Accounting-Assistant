import { z } from 'zod';

export const DEFAULT_LLM_BASE_URL = 'https://api.openai.com/v1';

const emptyToUndefined = (val: unknown): unknown =>
  typeof val === 'string' && val.trim() === '' ? undefined : val;

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3001),
  CORS_ORIGIN: z.preprocess(
    emptyToUndefined,
    z.string().url('CORS_ORIGIN must be a valid origin URL').default('http://localhost:3000'),
  ),
  DATABASE_URL: z.string().url('DATABASE_URL must be a valid connection URL'),
  AI_READONLY_DATABASE_URL: z
    .string()
    .url('AI_READONLY_DATABASE_URL must be a valid connection URL'),
  LLM_API_KEY: z.string().optional().default(''),
  LLM_MODEL: z.preprocess(emptyToUndefined, z.string().min(1).default('gpt-4o-mini')),
  LLM_BASE_URL: z.preprocess(
    emptyToUndefined,
    z.string().url('LLM_BASE_URL must be a valid URL').default(DEFAULT_LLM_BASE_URL),
  ),
  LLM_STRUCTURED_MODE: z.preprocess(
    emptyToUndefined,
    z.enum(['json_schema', 'json_object']).default('json_schema'),
  ),
  THROTTLE_TTL_MS: z.coerce.number().int().positive().default(60_000),
  THROTTLE_LIMIT: z.coerce.number().int().positive().default(10),
  EVAL_DELAY_MS: z.coerce.number().int().min(0).default(1500),
});

export type Env = z.infer<typeof envSchema>;

/** Validates process environment variables against envSchema at startup. */
export function validateEnv(config: Record<string, unknown>): Env {
  const result = envSchema.safeParse(config);
  if (!result.success) {
    const formatted = result.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${formatted}`);
  }
  return result.data;
}
