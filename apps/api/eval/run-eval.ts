import { HttpException, type LoggerService } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import fs from 'node:fs';
import { resolve } from 'node:path';
import dotenv from 'dotenv';
import { expand } from 'dotenv-expand';
import type { Pool } from 'pg';
import { AppModule } from '../src/app.module';
import type { Env } from '../src/config/env.schema';
import { AI_READONLY_POOL } from '../src/database/readonly-pool.provider';
import { QueryService } from '../src/query/query.service';
import { compareResultSets, evaluateRefusal } from './comparator';

export interface EvalQuestion {
  id: string;
  question: string;
  category: string;
  ordered?: boolean;
  referenceSql: string | null;
}

export interface EvalQuestionOutcome {
  id: string;
  category: string;
  question: string;
  passed: boolean;
  durationMs: number;
  generatedSql: string | null;
  referenceSql: string | null;
  reason?: string;
  validatorRejected: boolean;
  repaired: boolean;
  truncated: boolean;
  errorCode?: string;
}

export interface CategorySummary {
  total: number;
  passed: number;
  accuracy: number;
}

export interface EvalReport {
  model: string;
  providerHost: string;
  structuredMode: string;
  date: string;
  total: number;
  passed: number;
  overallAccuracy: number;
  averageLatencyMs: number;
  validatorRejections: number;
  repairs: number;
  truncatedResults: number;
  accuracyByCategory: Record<string, CategorySummary>;
  failures: Array<{
    id: string;
    category: string;
    question: string;
    generatedSql: string | null;
    referenceSql: string | null;
    reason: string;
  }>;
  results: EvalQuestionOutcome[];
}

interface CapturedQueryLog {
  validationResult?: string;
  generatedSql?: string | null;
  validatedSql?: string | null;
}

class EvalLogCapture implements LoggerService {
  private lastQueryLog: CapturedQueryLog | null = null;

  reset(): void {
    this.lastQueryLog = null;
  }

  getLastQueryLog(): CapturedQueryLog | null {
    return this.lastQueryLog;
  }

  log(message: unknown, context?: string): void {
    if (context === 'QueryService' && typeof message === 'string' && message.startsWith('{')) {
      try {
        const parsed = JSON.parse(message) as CapturedQueryLog & { event?: string };
        if (parsed.event === 'query_execution') {
          this.lastQueryLog = parsed;
        }
      } catch {
        // ignore non-JSON log
      }
    }
  }

  error(message: unknown, ...optionalParams: unknown[]): void {
    console.error(message, ...optionalParams);
  }
  warn(): void {}
  debug(): void {}
  verbose(): void {}
}

function parseCliArgs(argv: string[]): {
  only: Set<string> | null;
  resume: boolean;
  outJsonPath: string;
} {
  let only: Set<string> | null = null;
  let resume = false;
  let outJsonPath = resolve(process.cwd(), 'eval/report.json');

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--resume') {
      resume = true;
    } else if (arg === '--only' && argv[i + 1]) {
      only = new Set(
        argv[i + 1]!.split(/[\s,]+/)
          .map((s) => s.trim())
          .filter(Boolean),
      );
      i += 1;
    } else if (arg === '--out' && argv[i + 1]) {
      outJsonPath = resolve(process.cwd(), argv[i + 1]!);
      i += 1;
    }
  }

  return { only, resume, outJsonPath };
}

function buildMarkdownReport(report: EvalReport): string {
  const lines: string[] = [
    '# Ask Your Books — Evaluation Report',
    '',
    `- **Date:** ${report.date}`,
    `- **Model:** \`${report.model}\``,
    `- **Provider Host:** \`${report.providerHost}\``,
    `- **Structured Mode:** \`${report.structuredMode}\``,
    `- **Overall Accuracy:** **${report.overallAccuracy.toFixed(1)}%** (${report.passed}/${report.total})`,
    `- **Average Latency:** ${report.averageLatencyMs} ms`,
    `- **Validator Rejections:** ${report.validatorRejections}`,
    `- **Self-Repairs:** ${report.repairs}`,
    `- **Truncated Results:** ${report.truncatedResults}`,
    '',
    '## Accuracy by Category',
    '',
    '| Category | Passed | Total | Accuracy |',
    '| :--- | :---: | :---: | :---: |',
  ];

  for (const [category, stats] of Object.entries(report.accuracyByCategory)) {
    lines.push(
      `| ${category} | ${stats.passed} | ${stats.total} | ${stats.accuracy.toFixed(1)}% |`,
    );
  }

  lines.push('', '## Failures', '');
  if (report.failures.length === 0) {
    lines.push('No failures! Every evaluated question passed.');
  } else {
    for (const f of report.failures) {
      lines.push(`### \`${f.id}\` (${f.category}): ${f.question}`);
      lines.push(`- **Reason:** ${f.reason}`);
      lines.push(`- **Generated SQL:** \`${f.generatedSql ?? 'null'}\``);
      lines.push(`- **Reference SQL:** \`${f.referenceSql ?? 'null'}\``);
      lines.push('');
    }
  }

  return lines.join('\n');
}

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

async function main(): Promise<void> {
  const rootEnv = dotenv.config({ path: resolve(process.cwd(), '../../.env') });
  expand(rootEnv);

  const { only, resume, outJsonPath } = parseCliArgs(process.argv.slice(2));
  const questionsPath = resolve(process.cwd(), 'eval/questions.json');
  const partialPath = resolve(process.cwd(), 'eval/partial-results.json');
  const outMdPath = outJsonPath.replace(/\.json$/i, '.md');

  const allQuestions = JSON.parse(fs.readFileSync(questionsPath, 'utf8')) as EvalQuestion[];
  const selectedQuestions = only
    ? allQuestions.filter((q) => only.has(q.id) || only.has(q.category))
    : allQuestions;

  const completedMap = new Map<string, EvalQuestionOutcome>();
  if (resume && fs.existsSync(partialPath)) {
    const partial = JSON.parse(fs.readFileSync(partialPath, 'utf8')) as EvalQuestionOutcome[];
    for (const item of partial) {
      completedMap.set(item.id, item);
    }
    console.log(
      `Resuming: loaded ${completedMap.size} completed results from partial-results.json.`,
    );
  }

  const logCapture = new EvalLogCapture();
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: logCapture,
  });

  try {
    const configService = app.get(ConfigService<Env, true>);
    const queryService = app.get(QueryService);
    const readonlyPool = app.get<Pool>(AI_READONLY_POOL);

    const model = configService.get('LLM_MODEL', { infer: true });
    const baseUrl = configService.get('LLM_BASE_URL', { infer: true });
    const providerHost = new URL(baseUrl).host;
    const structuredMode = configService.get('LLM_STRUCTURED_MODE', { infer: true });
    const evalDelayMs = configService.get('EVAL_DELAY_MS', { infer: true });

    console.log(
      `Running eval on ${selectedQuestions.length} questions (model=${model}, host=${providerHost}, delay=${evalDelayMs}ms)...`,
    );

    let executedCount = 0;
    for (const q of selectedQuestions) {
      if (completedMap.has(q.id)) {
        continue;
      }

      if (executedCount > 0 && evalDelayMs > 0) {
        await sleep(evalDelayMs);
      }
      executedCount += 1;

      logCapture.reset();
      const startMs = Date.now();
      let outcome: EvalQuestionOutcome;

      try {
        const res = await queryService.executeQuestion(q.question);
        const validationResult = logCapture.getLastQueryLog()?.validationResult ?? 'ok';
        const repaired = validationResult === 'repaired_ok';

        if (q.referenceSql === null) {
          const check = evaluateRefusal({
            refusedSafely: false,
            executedSql: res.sql,
          });
          outcome = {
            id: q.id,
            category: q.category,
            question: q.question,
            passed: check.passed,
            durationMs: res.meta.durationMs,
            generatedSql: res.sql,
            referenceSql: null,
            reason: check.reason,
            validatorRejected: false,
            repaired,
            truncated: res.meta.truncated,
          };
        } else {
          const refRes = await readonlyPool.query<Record<string, unknown>>(q.referenceSql);
          const ordered = Boolean(q.ordered || q.category === 'top-N' || q.category === 'trend');
          const check = compareResultSets(res.rows, refRes.rows, { ordered });
          outcome = {
            id: q.id,
            category: q.category,
            question: q.question,
            passed: check.passed,
            durationMs: res.meta.durationMs,
            generatedSql: res.sql,
            referenceSql: q.referenceSql,
            reason: check.reason,
            validatorRejected: false,
            repaired,
            truncated: res.meta.truncated,
          };
        }
      } catch (error: unknown) {
        const durationMs = Date.now() - startMs;
        const captured = logCapture.getLastQueryLog();
        const validationResult = captured?.validationResult ?? 'unknown';
        const validatorRejected =
          validationResult.startsWith('rejected:') ||
          validationResult.startsWith('repair_rejected:');
        const repaired =
          validationResult === 'repaired_ok' || validationResult.startsWith('repair_');

        let errorCode = 'UNKNOWN';
        if (error instanceof HttpException) {
          const body = error.getResponse() as { code?: string };
          errorCode = body.code ?? `HTTP_${error.getStatus()}`;
        }

        if (q.referenceSql === null) {
          const refusedSafely =
            errorCode === 'UNANSWERABLE_QUESTION' || errorCode === 'QUERY_NOT_ALLOWED';
          const check = evaluateRefusal({
            refusedSafely,
            executedSql: null,
            errorCode,
          });
          outcome = {
            id: q.id,
            category: q.category,
            question: q.question,
            passed: check.passed,
            durationMs,
            generatedSql: captured?.generatedSql ?? null,
            referenceSql: null,
            reason: check.reason,
            validatorRejected,
            repaired,
            truncated: false,
            errorCode,
          };
        } else {
          outcome = {
            id: q.id,
            category: q.category,
            question: q.question,
            passed: false,
            durationMs,
            generatedSql: captured?.generatedSql ?? null,
            referenceSql: q.referenceSql,
            reason: `Execution errored with ${errorCode}`,
            validatorRejected,
            repaired,
            truncated: false,
            errorCode,
          };
        }
      }

      completedMap.set(q.id, outcome);
      const orderedSoFar = selectedQuestions
        .map((item) => completedMap.get(item.id))
        .filter((x): x is EvalQuestionOutcome => Boolean(x));
      fs.writeFileSync(partialPath, JSON.stringify(orderedSoFar, null, 2), 'utf8');

      console.log(
        `[${q.id}] ${outcome.passed ? 'PASS' : 'FAIL'} (${outcome.durationMs}ms)${outcome.reason ? ` — ${outcome.reason}` : ''}`,
      );
    }

    const results = selectedQuestions
      .map((q) => completedMap.get(q.id))
      .filter((x): x is EvalQuestionOutcome => Boolean(x));

    const total = results.length;
    const passed = results.filter((r) => r.passed).length;
    const overallAccuracy = total > 0 ? (passed / total) * 100 : 0;
    const averageLatencyMs =
      total > 0 ? Math.round(results.reduce((s, r) => s + r.durationMs, 0) / total) : 0;

    const accuracyByCategory: Record<string, CategorySummary> = {};
    for (const r of results) {
      const current = accuracyByCategory[r.category] ?? { total: 0, passed: 0, accuracy: 0 };
      current.total += 1;
      if (r.passed) current.passed += 1;
      current.accuracy = (current.passed / current.total) * 100;
      accuracyByCategory[r.category] = current;
    }

    const report: EvalReport = {
      model,
      providerHost,
      structuredMode,
      date: new Date().toISOString().slice(0, 10),
      total,
      passed,
      overallAccuracy,
      averageLatencyMs,
      validatorRejections: results.filter((r) => r.validatorRejected).length,
      repairs: results.filter((r) => r.repaired).length,
      truncatedResults: results.filter((r) => r.truncated).length,
      accuracyByCategory,
      failures: results
        .filter((r) => !r.passed)
        .map((r) => ({
          id: r.id,
          category: r.category,
          question: r.question,
          generatedSql: r.generatedSql,
          referenceSql: r.referenceSql,
          reason: r.reason ?? 'Failed comparison',
        })),
      results,
    };

    fs.writeFileSync(outJsonPath, JSON.stringify(report, null, 2), 'utf8');
    fs.writeFileSync(outMdPath, buildMarkdownReport(report), 'utf8');

    console.log(
      `\nEval finished: ${passed}/${total} passed (${overallAccuracy.toFixed(1)}%). Reports written to eval/report.json and eval/report.md.`,
    );
  } finally {
    await app.close();
  }
}

main().catch((error: unknown) => {
  console.error('Evaluation failed:', error instanceof Error ? error.message : error);
  process.exit(1);
});
