'use client';

import { MAX_QUESTION_LENGTH, type QueryResponse } from '@ask-your-books/shared';
import {
  ArrowRight,
  BarChart3,
  Database,
  FileWarning,
  IndianRupee,
  LineChart,
  TrendingUp,
} from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { AskBooksApiError, submitQuestion, type FriendlyErrorKind } from '@/lib/api';
import { ErrorBanner } from './ErrorBanner';
import { HistoryPanel, type HistoryItem } from './HistoryPanel';
import { QuestionForm } from './QuestionForm';
import { ResultView } from './ResultView';

const MAX_HISTORY_ITEMS = 10;

const DASHBOARD_STARTERS = [
  {
    category: 'Expense Analytics',
    question: 'Top 5 expense accounts in the last 5 months',
    hint: 'Ranked bar chart + INR breakdown',
    icon: BarChart3,
  },
  {
    category: 'P&L Comparison',
    question: 'Compare revenue and expenses for the last 6 months',
    hint: 'Multi-series monthly trend line',
    icon: LineChart,
  },
  {
    category: 'Receivables Risk',
    question: 'Which invoices are overdue by more than 30 days?',
    hint: 'Actionable customer invoice table',
    icon: FileWarning,
  },
  {
    category: 'Cash Collections',
    question: 'Total payments received this year',
    hint: 'Headline KPI metric + summary',
    icon: IndianRupee,
  },
] as const;

const LEDGER_TABLES = [
  { name: 'accounts', desc: '16 expense, revenue, asset & liability accounts' },
  { name: 'customers', desc: '40 B2B customer accounts' },
  { name: 'invoices', desc: '600 invoices (draft, sent, paid, overdue)' },
  { name: 'invoice_items', desc: '1,510 line-item quantities & unit prices' },
  { name: 'payments', desc: '504 recorded INR payment transactions' },
  { name: 'expenses', desc: '800 categorized operating expenses' },
] as const;

function DashboardLoadingSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading dashboard results" className="space-y-4">
      <div className="h-24 animate-pulse rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900" />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, idx) => (
          <div
            key={idx}
            className="h-24 animate-pulse rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900"
          />
        ))}
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="h-80 animate-pulse rounded-2xl border border-zinc-200 bg-white lg:col-span-7 dark:border-zinc-800 dark:bg-zinc-900" />
        <div className="h-80 animate-pulse rounded-2xl border border-zinc-200 bg-white lg:col-span-5 dark:border-zinc-800 dark:bg-zinc-900" />
      </div>
    </div>
  );
}

export function AskBooksApp() {
  const [question, setQuestion] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [activeResult, setActiveResult] = useState<QueryResponse | null>(null);
  const [activeHistoryId, setActiveHistoryId] = useState<string | null>(null);
  const [errorState, setErrorState] = useState<{ kind: FriendlyErrorKind; message: string } | null>(
    null,
  );
  // Session-only history in React state (no localStorage)
  const [history, setHistory] = useState<HistoryItem[]>([]);

  async function handleAsk(rawQuestion: string) {
    const trimmed = rawQuestion.trim();
    if (!trimmed) {
      setErrorState({
        kind: 'validation',
        message: 'Please enter an accounting question before submitting.',
      });
      return;
    }
    if (trimmed.length > MAX_QUESTION_LENGTH) {
      setErrorState({
        kind: 'validation',
        message: `Question must be ${MAX_QUESTION_LENGTH} characters or fewer.`,
      });
      return;
    }

    setIsLoading(true);
    setErrorState(null);

    try {
      const response = await submitQuestion(trimmed);
      const itemId = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const entry: HistoryItem = { id: itemId, question: trimmed, result: response };

      setActiveResult(response);
      setActiveHistoryId(itemId);
      setHistory((prev) => [entry, ...prev].slice(0, MAX_HISTORY_ITEMS));
    } catch (error: unknown) {
      if (error instanceof AskBooksApiError) {
        setErrorState({ kind: error.kind, message: error.friendlyMessage });
      } else {
        setErrorState({
          kind: 'server',
          message: 'Something went wrong while running your question. Please try again.',
        });
      }
    } finally {
      setIsLoading(false);
    }
  }

  function handleSelectHistory(item: HistoryItem) {
    setQuestion(item.question);
    setActiveResult(item.result);
    setActiveHistoryId(item.id);
    setErrorState(null);
  }

  function triggerPrompt(prompt: string) {
    setQuestion(prompt);
    void handleAsk(prompt);
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-5 sm:px-6 sm:py-6 lg:px-8">
      <div className="grid grid-cols-1 gap-5 sm:gap-6 xl:grid-cols-12">
        <main className="min-w-0 space-y-5 xl:col-span-9">
          <QuestionForm
            question={question}
            isLoading={isLoading}
            onQuestionChange={setQuestion}
            onSubmit={(q) => void handleAsk(q)}
          />

          {errorState && (
            <ErrorBanner
              kind={errorState.kind}
              message={errorState.message}
              onSelectExample={triggerPrompt}
            />
          )}

          {isLoading ? (
            <DashboardLoadingSkeleton />
          ) : activeResult ? (
            <ResultView key={activeHistoryId ?? 'current'} result={activeResult} />
          ) : (
            <section aria-label="Dashboard overview" className="space-y-4">
              <div className="rounded-2xl border border-zinc-200/90 bg-white p-5 shadow-xs sm:p-6 dark:border-zinc-800 dark:bg-zinc-900">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                      <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Interactive Financial Workspace</span>
                    </div>
                    <h1 className="mt-1 text-lg font-bold tracking-tight text-zinc-900 sm:text-xl dark:text-zinc-50">
                      Ask a question to generate a live dashboard
                    </h1>
                    <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
                      Every query translates into AST-validated PostgreSQL, executes read-only, and
                      renders KPIs, charts, and formatted INR tables.
                    </p>
                  </div>
                  <Link
                    href="/about"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2 text-xs font-semibold text-zinc-700 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:border-indigo-500 dark:hover:text-indigo-300"
                  >
                    <span>How this project works</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>

                <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {DASHBOARD_STARTERS.map(({ category, question: prompt, hint, icon: Icon }) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => triggerPrompt(prompt)}
                      className="group flex items-start gap-3.5 rounded-xl border border-zinc-200/90 bg-zinc-50/70 p-4 text-left transition hover:border-indigo-300 hover:bg-indigo-50/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-zinc-800 dark:bg-zinc-950/70 dark:hover:border-indigo-500/60 dark:hover:bg-indigo-950/30"
                    >
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white text-indigo-600 shadow-2xs ring-1 ring-zinc-200 transition group-hover:bg-indigo-600 group-hover:text-white dark:bg-zinc-900 dark:text-indigo-400 dark:ring-zinc-700">
                        <Icon className="h-4.5 w-4.5" aria-hidden="true" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
                          {category}
                        </p>
                        <p className="mt-0.5 text-sm font-semibold text-zinc-900 group-hover:text-indigo-700 dark:text-zinc-100 dark:group-hover:text-indigo-300">
                          {prompt}
                        </p>
                        <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">{hint}</p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </section>
          )}
        </main>

        <div className="min-w-0 space-y-4 xl:col-span-3">
          <HistoryPanel items={history} activeId={activeHistoryId} onSelect={handleSelectHistory} />

          <aside
            aria-label="Queryable ledger tables"
            className="rounded-2xl border border-zinc-200/90 bg-white p-4 shadow-xs dark:border-zinc-800 dark:bg-zinc-900"
          >
            <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              <Database className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
              <span>Ledger Scope (INR)</span>
            </div>
            <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-1">
              {LEDGER_TABLES.map((tbl) => (
                <li
                  key={tbl.name}
                  className="rounded-xl border border-zinc-100 bg-zinc-50/80 px-3 py-2 dark:border-zinc-800/80 dark:bg-zinc-950/60"
                >
                  <p className="font-mono text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                    {tbl.name}
                  </p>
                  <p className="mt-0.5 text-[11px] leading-snug text-zinc-500 dark:text-zinc-400">
                    {tbl.desc}
                  </p>
                </li>
              ))}
            </ul>
            <Link
              href="/about"
              className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs font-semibold text-zinc-700 transition hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              <span>Architecture &amp; Security</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </aside>
        </div>
      </div>
    </div>
  );
}
