import {
  BadRequestException,
  Inject,
  Injectable,
  InternalServerErrorException,
  Logger,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Pool, type QueryResult } from 'pg';
import { AI_READONLY_POOL } from '../database/readonly-pool.provider';
import { selectChart } from './chart-selector';
import { LLM_CLIENT, type LlmClient } from './llm/llm-client.interface';
import {
  LlmSqlOutputSchema,
  MAX_RETURNED_ROWS,
  type LlmSqlOutput,
  type QueryResponse,
  type SafeQueryErrorCode,
} from './query.types';
import {
  buildAnswerSystemPrompt,
  buildAnswerUserPrompt,
  buildSqlGenerationSystemPrompt,
  buildSqlRepairUserPrompt,
  getServerCurrentDateIso,
  isMatchingTopBottomLimit,
} from './schema-context';
import { validateSql } from './sql-validator';

const REPAIRABLE_PG_CODES = new Set<string>([
  '42601', // syntax_error
  '42703', // undefined_column
  '42P01', // undefined_table
  '42883', // undefined_function
  '42804', // datatype_mismatch
  '42P10', // invalid_column_reference
  '42702', // ambiguous_column
]);

class SafeQueryException extends Error {
  constructor(
    public readonly code: SafeQueryErrorCode,
    public readonly clientMessage: string,
    public readonly httpStatus: 'bad_request' | 'unprocessable' | 'internal',
    public readonly internalDetail?: string,
  ) {
    super(internalDetail ?? clientMessage);
  }
}

interface ExecutedReadonlyQuery {
  result: QueryResult<Record<string, unknown>>;
  totalCount?: number;
}

@Injectable()
export class QueryService {
  private readonly logger = new Logger(QueryService.name);

  constructor(
    @Inject(LLM_CLIENT) private readonly llmClient: LlmClient,
    @Inject(AI_READONLY_POOL) private readonly readonlyPool: Pool,
  ) {}

  async executeQuestion(question: string): Promise<QueryResponse> {
    const startMs = Date.now();
    const currentDateIso = getServerCurrentDateIso();
    const sqlSystemPrompt = buildSqlGenerationSystemPrompt(currentDateIso);
    const answerSystemPrompt = buildAnswerSystemPrompt(currentDateIso);

    let generatedSql: string | null = null;
    let validatedSql: string | null = null;
    let validationStatus = 'not_run';
    let rowCount = 0;

    try {
      const initial = await this.generateAndParseSql(sqlSystemPrompt, question);
      generatedSql = initial.sql;

      if (!initial.sql) {
        validationStatus = 'unanswerable';
        throw new SafeQueryException(
          'UNANSWERABLE_QUESTION',
          initial.explanation,
          'unprocessable',
          initial.explanation,
        );
      }

      let currentOutput = initial;
      const validation = validateSql(initial.sql);
      if (!validation.ok) {
        validationStatus = `rejected:${validation.code}`;
        throw new SafeQueryException(
          'QUERY_NOT_ALLOWED',
          'Query not allowed',
          'bad_request',
          `${validation.code}: ${validation.reason}`,
        );
      }

      validationStatus = 'ok';
      validatedSql = validation.sql;
      let appliedLimit = validation.appliedLimit;

      let executed: ExecutedReadonlyQuery;
      try {
        executed = await this.runReadonlyQuery(validatedSql, validation.countSql, appliedLimit);
      } catch (pgError: unknown) {
        if (!this.isRepairablePgError(pgError)) {
          const detail = pgError instanceof Error ? pgError.message : 'Unknown database error';
          throw new SafeQueryException(
            'EXECUTION_FAILED',
            'Unable to execute query',
            'internal',
            detail,
          );
        }

        const pgMessage = pgError instanceof Error ? pgError.message : 'SQL execution error';
        const repaired = await this.repairAndParseSql(
          sqlSystemPrompt,
          question,
          validatedSql,
          pgMessage,
        );
        generatedSql = repaired.sql;

        if (!repaired.sql) {
          validationStatus = 'repair_unanswerable';
          throw new SafeQueryException(
            'UNANSWERABLE_QUESTION',
            repaired.explanation,
            'unprocessable',
            repaired.explanation,
          );
        }

        // Re-validate repaired SQL; repaired queries get no special trust
        const repairedValidation = validateSql(repaired.sql);
        if (!repairedValidation.ok) {
          validationStatus = `repair_rejected:${repairedValidation.code}`;
          throw new SafeQueryException(
            'QUERY_NOT_ALLOWED',
            'Query not allowed',
            'bad_request',
            `Repair ${repairedValidation.code}: ${repairedValidation.reason}`,
          );
        }

        validationStatus = 'repaired_ok';
        validatedSql = repairedValidation.sql;
        appliedLimit = repairedValidation.appliedLimit;
        currentOutput = repaired;

        try {
          executed = await this.runReadonlyQuery(
            validatedSql,
            repairedValidation.countSql,
            appliedLimit,
          );
        } catch (retryError: unknown) {
          const detail =
            retryError instanceof Error ? retryError.message : 'Retry execution failed';
          throw new SafeQueryException(
            'EXECUTION_FAILED',
            'Unable to execute query',
            'internal',
            detail,
          );
        }
      }

      const columns = executed.result.fields.map((f) => f.name);
      const rawRows = executed.result.rows;
      const rows = rawRows.slice(0, MAX_RETURNED_ROWS);
      rowCount = rows.length;
      const totalMatchingRows =
        typeof executed.totalCount === 'number'
          ? Math.max(executed.totalCount, rows.length)
          : rawRows.length;
      const cutBySystemCap =
        rawRows.length > MAX_RETURNED_ROWS || totalMatchingRows > MAX_RETURNED_ROWS;
      const isTopNRequest = isMatchingTopBottomLimit(question, appliedLimit);
      const truncated = cutBySystemCap || (!isTopNRequest && totalMatchingRows > rows.length);

      const answer = await this.generateSafeAnswer(
        answerSystemPrompt,
        question,
        columns,
        rows,
        totalMatchingRows,
        truncated,
        isTopNRequest,
      );
      const chart = selectChart(
        {
          type: currentOutput.chart_type,
          x: currentOutput.x,
          y: currentOutput.y,
        },
        columns,
        rows,
      );

      const durationMs = Date.now() - startMs;
      this.logQueryEvent({
        question,
        generatedSql,
        validatedSql,
        validationResult: validationStatus,
        durationMs,
        rowCount,
        success: true,
      });

      return {
        answer,
        columns,
        rows,
        chart,
        sql: validatedSql,
        explanation: currentOutput.explanation,
        meta: {
          rowCount,
          truncated,
          durationMs,
        },
      };
    } catch (error: unknown) {
      const durationMs = Date.now() - startMs;
      const safeErr =
        error instanceof SafeQueryException
          ? error
          : new SafeQueryException(
              'EXECUTION_FAILED',
              'Unable to process query',
              'internal',
              error instanceof Error ? error.message : 'Unknown error',
            );

      this.logQueryEvent({
        question,
        generatedSql,
        validatedSql,
        validationResult: validationStatus,
        durationMs,
        rowCount,
        success: false,
        errorCode: safeErr.code,
        errorDetail: safeErr.internalDetail,
      });

      this.throwHttpException(safeErr);
    }
  }

  private async generateAndParseSql(
    sqlSystemPrompt: string,
    question: string,
  ): Promise<LlmSqlOutput> {
    let raw: unknown;
    try {
      raw = await this.llmClient.generateSql({
        systemPrompt: sqlSystemPrompt,
        userPrompt: question,
      });
    } catch (error: unknown) {
      const detail = error instanceof Error ? error.message : 'LLM call failed';
      throw new SafeQueryException('LLM_FAILED', 'Unable to generate query', 'internal', detail);
    }

    return this.parseLlmSqlOutput(raw);
  }

  private async repairAndParseSql(
    sqlSystemPrompt: string,
    question: string,
    failedSql: string,
    pgMessage: string,
  ): Promise<LlmSqlOutput> {
    let raw: unknown;
    try {
      raw = await this.llmClient.repairSql({
        systemPrompt: sqlSystemPrompt,
        userPrompt: buildSqlRepairUserPrompt(question, failedSql, pgMessage),
      });
    } catch (error: unknown) {
      const detail = error instanceof Error ? error.message : 'LLM repair call failed';
      throw new SafeQueryException('LLM_FAILED', 'Unable to generate query', 'internal', detail);
    }

    return this.parseLlmSqlOutput(raw);
  }

  private parseLlmSqlOutput(raw: unknown): LlmSqlOutput {
    const parsedInput = typeof raw === 'string' ? this.tryParseJson(raw) : raw;
    const result = LlmSqlOutputSchema.safeParse(parsedInput);
    if (!result.success) {
      const issues = result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
      throw new SafeQueryException(
        'QUERY_NOT_ALLOWED',
        'Query not allowed',
        'bad_request',
        `Malformed LLM SQL payload: ${issues}`,
      );
    }
    return result.data;
  }

  private tryParseJson(raw: string): unknown {
    try {
      return JSON.parse(raw) as unknown;
    } catch {
      return null;
    }
  }

  private async generateSafeAnswer(
    answerSystemPrompt: string,
    question: string,
    columns: string[],
    rows: Record<string, unknown>[],
    totalMatchingRows: number,
    truncated: boolean,
    isTopNRequest: boolean,
  ): Promise<string> {
    try {
      const answer = await this.llmClient.generateAnswer({
        systemPrompt: answerSystemPrompt,
        userPrompt: buildAnswerUserPrompt(
          question,
          columns,
          rows,
          totalMatchingRows,
          truncated,
          isTopNRequest,
        ),
      });
      return answer.trim();
    } catch (error: unknown) {
      const detail = error instanceof Error ? error.message : 'Answer generation failed';
      throw new SafeQueryException(
        'LLM_FAILED',
        'Unable to summarize query results',
        'internal',
        detail,
      );
    }
  }

  private async runReadonlyQuery(
    sql: string,
    countSql: string,
    appliedLimit: number,
  ): Promise<ExecutedReadonlyQuery> {
    const client = await this.readonlyPool.connect();
    try {
      await client.query('BEGIN READ ONLY');
      await client.query('SET LOCAL statement_timeout = 5000');
      await client.query('SET LOCAL lock_timeout = 2000');
      const result = await client.query<Record<string, unknown>>(sql);

      let totalCount: number | undefined;
      if (result.rows.length >= appliedLimit) {
        const countRes = await client.query<{ total_count?: number }>(countSql);
        const rawCount = countRes.rows[0]?.total_count;
        if (typeof rawCount === 'number' && Number.isFinite(rawCount)) {
          totalCount = rawCount;
        }
      }

      await client.query('COMMIT');
      return { result, totalCount };
    } catch (error: unknown) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  private isRepairablePgError(error: unknown): boolean {
    if (typeof error === 'object' && error !== null && 'code' in error) {
      const code = (error as { code?: unknown }).code;
      return typeof code === 'string' && REPAIRABLE_PG_CODES.has(code);
    }
    return false;
  }

  private throwHttpException(err: SafeQueryException): never {
    const body = { code: err.code, message: err.clientMessage };
    if (err.httpStatus === 'bad_request') {
      throw new BadRequestException(body);
    }
    if (err.httpStatus === 'unprocessable') {
      throw new UnprocessableEntityException(body);
    }
    throw new InternalServerErrorException(body);
  }

  private logQueryEvent(entry: {
    question: string;
    generatedSql: string | null;
    validatedSql: string | null;
    validationResult: string;
    durationMs: number;
    rowCount: number;
    success: boolean;
    errorCode?: SafeQueryErrorCode;
    errorDetail?: string;
  }): void {
    this.logger.log(
      JSON.stringify({
        event: 'query_execution',
        ...entry,
      }),
    );
  }
}
