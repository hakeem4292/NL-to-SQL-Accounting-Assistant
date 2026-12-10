import {
  MAX_QUESTION_LENGTH,
  type ChartConfig,
  type ChartType,
  type QueryErrorBody,
  type QueryMeta,
  type QueryRequest,
  type QueryResponse,
  type SafeQueryErrorCode,
} from '@ask-your-books/shared';
import { z } from 'zod';

export {
  MAX_QUESTION_LENGTH,
  type ChartConfig,
  type ChartType,
  type QueryErrorBody,
  type QueryMeta,
  type QueryRequest,
  type QueryResponse,
  type SafeQueryErrorCode,
};

export const MAX_RETURNED_ROWS = 500;
export const MAX_ANSWER_ROWS = 50;
export const MAX_CELL_TEXT_LENGTH = 200;

export const ChartTypeSchema = z.enum(['bar', 'line', 'pie', 'stat', 'table']);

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
