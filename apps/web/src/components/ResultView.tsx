'use client';

import type { QueryResponse } from '@ask-your-books/shared';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Code2,
  Copy,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { buildDashboardKpis, type DashboardKpiCard } from '@/lib/dashboard';
import { ChartView } from './ChartView';
import { DataTable } from './DataTable';

interface ResultViewProps {
  result: QueryResponse;
}

const TONE_ACCENT: Record<DashboardKpiCard['tone'], string> = {
  indigo: 'border-l-indigo-500',
  emerald: 'border-l-emerald-500',
  amber: 'border-l-amber-500',
  slate: 'border-l-zinc-400 dark:border-l-zinc-600',
};

export function ResultView({ result }: ResultViewProps) {
  const [showQuery, setShowQuery] = useState(false);
  const [copied, setCopied] = useState(false);

  const kpiCards = useMemo(() => buildDashboardKpis(result), [result]);
  const hasVisualCard = result.rows.length > 0 && result.chart.type !== 'table';

  async function handleCopySql() {
    try {
      await navigator.clipboard.writeText(result.sql);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  return (
    <section aria-label="Analytics dashboard results" className="space-y-4">
      {/* 1. Executive Answer Banner */}
      <div
        aria-live="polite"
        className="rounded-2xl border border-indigo-200/80 bg-gradient-to-r from-indigo-50/90 via-white to-white p-5 shadow-xs dark:border-indigo-900/60 dark:from-indigo-950/40 dark:via-zinc-900 dark:to-zinc-900"
      >
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-100/90 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
            <Sparkles className="h-3 w-3" aria-hidden="true" />
            Executive Answer
          </span>
          <span className="inline-flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
            <ShieldCheck
              className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400"
              aria-hidden="true"
            />
            AI-generated SQL · Read-only PostgreSQL
          </span>
        </div>
        <p className="text-base font-medium leading-relaxed text-zinc-900 sm:text-lg dark:text-zinc-50">
          {result.answer}
        </p>
      </div>

      {/* 2. Dashboard KPI Strip */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {kpiCards.map((card) => (
          <div
            key={card.id}
            className={`min-w-0 rounded-2xl border border-zinc-200/90 border-l-4 ${TONE_ACCENT[card.tone]} bg-white p-4 shadow-xs dark:border-zinc-800 dark:bg-zinc-900`}
          >
            <p className="truncate text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              {card.label}
            </p>
            <p className="mt-1.5 truncate text-xl font-bold tracking-tight text-zinc-900 tabular-nums sm:text-2xl dark:text-zinc-50">
              {card.value}
            </p>
            <p className="mt-1 truncate text-xs text-zinc-500 dark:text-zinc-400">
              {card.sublabel}
            </p>
          </div>
        ))}
      </div>

      {/* 3. Main Dashboard Grid: Chart + Data Table */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {hasVisualCard && (
          <div className={result.chart.type === 'stat' ? 'min-w-0 lg:col-span-5' : 'min-w-0 lg:col-span-7'}>
            <ChartView chart={result.chart} columns={result.columns} rows={result.rows} />
          </div>
        )}
        <div
          className={
            !hasVisualCard
              ? 'min-w-0 lg:col-span-12'
              : result.chart.type === 'stat'
                ? 'min-w-0 lg:col-span-7'
                : 'min-w-0 lg:col-span-5'
          }
        >
          <DataTable columns={result.columns} rows={result.rows} />
        </div>
      </div>

      {/* 4. Truncation notice */}
      {result.meta.truncated && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-300">
          Showing first {result.meta.rowCount} rows (results are capped at 500 rows for query safety).
        </div>
      )}

      {/* 5. SQL Audit & Explanation Drawer */}
      <div className="rounded-2xl border border-zinc-200/90 bg-white px-4 py-3 shadow-xs sm:px-5 dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            aria-expanded={showQuery}
            onClick={() => setShowQuery((prev) => !prev)}
            className="inline-flex items-center gap-2 rounded-lg px-1.5 py-1 text-xs font-semibold text-zinc-700 transition hover:bg-zinc-100 hover:text-zinc-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
          >
            {showQuery ? (
              <ChevronDown className="h-4 w-4 text-zinc-500" aria-hidden="true" />
            ) : (
              <ChevronRight className="h-4 w-4 text-zinc-500" aria-hidden="true" />
            )}
            <Code2 className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
            <span>{showQuery ? 'Hide SQL & Explanation' : 'Inspect Validated SQL'}</span>
          </button>

          <span className="text-xs text-zinc-500 tabular-nums dark:text-zinc-400">
            {result.meta.rowCount} {result.meta.rowCount === 1 ? 'row' : 'rows'} ·{' '}
            {result.meta.durationMs} ms
          </span>
        </div>

        {showQuery && (
          <div className="mt-3 space-y-2.5 border-t border-zinc-200/80 pt-3 dark:border-zinc-800">
            <p className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
              {result.explanation}
            </p>
            <div className="relative">
              <pre className="overflow-x-auto rounded-xl bg-zinc-900 p-3.5 pr-20 font-mono text-xs leading-relaxed text-zinc-100 dark:bg-black">
                <code>{result.sql}</code>
              </pre>
              <button
                type="button"
                onClick={() => void handleCopySql()}
                aria-label="Copy SQL to clipboard"
                className="absolute right-2.5 top-2.5 inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-xs font-medium text-zinc-200 transition hover:bg-zinc-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
