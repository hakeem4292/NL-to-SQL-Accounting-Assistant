import { z } from 'zod';

export const MAX_QUESTION_LENGTH = 300;
export const MAX_RETURNED_ROWS = 500;
export const MAX_ANSWER_ROWS = 50;
export const MAX_CELL_TEXT_LENGTH = 200;

export const ChartTypeSchema = z.enum(['bar', 'line', 'pie', 'stat', 'table']);
export type ChartType = z.infer<typeof ChartTypeSchema>;

export const QueryRequestSchema = z
  .object({
    question: z
      .string({ required_error: 'question is required' })
      .trim()
      .min(1, 'Question cannot be empty.')
      .max(MAX_QUESTION_LENGTH, `Question cannot exceed ${MAX_QUESTION_LENGTH} characters.`),
  })
  .strict();

export type QueryRequestDto = z.infer<typeof QueryRequestSchema>;

/** Strict schema for the LLM's structured SQL generation output (rejects extra fields). */
export const LlmSqlOutputSchema = z
  .object({
    sql: z.string().min(1).nullable(),
    explanation: z.string().min(1).max(400),
    chart_type: ChartTypeSchema,
    x: z.string().min(1).nullable().optional(),
    y: z.array(z.string().min(1)).nullable().optional(),
  })
  .strict();

export type LlmSqlOutput = z.infer<typeof LlmSqlOutputSchema>;

export interface ChartConfig {
  type: ChartType;
  x?: string;
  y?: string[];
}

export interface QueryMeta {
  rowCount: number;
  truncated: boolean;
  durationMs: number;
}

export interface QueryResponse {
  answer: string;
  columns: string[];
  rows: Record<string, unknown>[];
  chart: ChartConfig;
  sql: string;
  explanation: string;
  meta: QueryMeta;
}

export type SafeQueryErrorCode =
  | 'INVALID_INPUT'
  | 'UNANSWERABLE_QUESTION'
  | 'QUERY_NOT_ALLOWED'
  | 'EXECUTION_FAILED'
  | 'LLM_FAILED';
