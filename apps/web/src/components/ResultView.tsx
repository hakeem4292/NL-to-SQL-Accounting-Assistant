'use client';

import type { QueryResponse } from '@ask-your-books/shared';
import { Check, ChevronDown, ChevronRight, Copy, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { ChartView } from './ChartView';
import { DataTable } from './DataTable';

interface ResultViewProps {
  result: QueryResponse;
}

export function ResultView({ result }: ResultViewProps) {
  const [showQuery, setShowQuery] = useState(false);
  const [copied, setCopied] = useState(false);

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
    <section
      aria-label="Query results"
      className="space-y-5 rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm sm:p-6 dark:border-zinc-800 dark:bg-zinc-900"
    >
      {/* 1. Prominent answer sentence */}
      <div
        aria-live="polite"
        className="rounded-xl border border-indigo-100 bg-indigo-50/70 px-4 py-3.5 dark:border-indigo-900/60 dark:bg-indigo-950/40"
      >
        <p className="text-base font-medium leading-relaxed text-zinc-900 sm:text-lg dark:text-zinc-50">
          {result.answer}
        </p>
      </div>

      {/* 2. Chart */}
      <ChartView chart={result.chart} columns={result.columns} rows={result.rows} />

      {/* 3. Data table */}
      <DataTable columns={result.columns} rows={result.rows} />

      {/* 4. Truncation notice */}
      {result.meta.truncated && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-300">
          Showing first {result.meta.rowCount} rows
        </p>
      )}

      {/* 5. Collapsed "Show query" toggle */}
      <div className="border-t border-zinc-200 pt-3 dark:border-zinc-800">
        <button
          type="button"
          aria-expanded={showQuery}
          onClick={() => setShowQuery((prev) => !prev)}
          className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-semibold text-zinc-600 transition hover:bg-zinc-100 hover:text-zinc-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
        >
          {showQuery ? (
            <ChevronDown className="h-4 w-4" aria-hidden="true" />
          ) : (
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          )}
          <span>{showQuery ? 'Hide query' : 'Show query'}</span>
        </button>

        {showQuery && (
          <div className="mt-3 space-y-2.5 rounded-xl border border-zinc-200 bg-zinc-50 p-3.5 dark:border-zinc-800 dark:bg-zinc-950">
            <p className="text-xs text-zinc-600 dark:text-zinc-400">{result.explanation}</p>
            <div className="relative">
              <pre className="overflow-x-auto rounded-lg bg-zinc-900 p-3 pr-20 font-mono text-xs leading-relaxed text-zinc-100 dark:bg-black">
                <code>{result.sql}</code>
              </pre>
              <button
                type="button"
                onClick={() => void handleCopySql()}
                aria-label="Copy SQL to clipboard"
                className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-xs font-medium text-zinc-200 transition hover:bg-zinc-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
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

      {/* 6. Read-only footer line */}
      <footer className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400">
        <span className="inline-flex items-center gap-1.5">
          <ShieldCheck
            className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400"
            aria-hidden="true"
          />
          AI-generated query, run read-only
        </span>
        <span className="tabular-nums">
          {result.meta.rowCount} {result.meta.rowCount === 1 ? 'row' : 'rows'} ·{' '}
          {result.meta.durationMs} ms
        </span>
      </footer>
    </section>
  );
}
