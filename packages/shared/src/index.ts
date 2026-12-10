export const MAX_QUESTION_LENGTH = 300;

export type ChartType = 'bar' | 'line' | 'pie' | 'stat' | 'table';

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

export interface QueryRequest {
  question: string;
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

export interface QueryErrorBody {
  code: SafeQueryErrorCode;
  message: string;
}
