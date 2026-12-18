'use client';

import type { QueryResponse } from '@ask-your-books/shared';
import { BarChart3, Clock, History, LineChart, PieChart, Table2, TrendingUp } from 'lucide-react';

export interface HistoryItem {
  id: string;
  question: string;
  result: QueryResponse;
}

interface HistoryPanelProps {
  items: HistoryItem[];
  activeId: string | null;
  onSelect: (item: HistoryItem) => void;
}

const CHART_ICON = {
  bar: BarChart3,
  line: LineChart,
  pie: PieChart,
  stat: TrendingUp,
  table: Table2,
} as const;

export function HistoryPanel({ items, activeId, onSelect }: HistoryPanelProps) {
  if (items.length === 0) {
    return null;
  }

  return (
    <aside
      aria-label="Recent questions"
      className="rounded-2xl border border-zinc-200/90 bg-white p-4 shadow-xs dark:border-zinc-800 dark:bg-zinc-900"
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
          <History className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
          <span>Session History</span>
        </div>
        <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-[11px] font-medium text-zinc-600 tabular-nums dark:bg-zinc-800 dark:text-zinc-300">
          {items.length}
        </span>
      </div>

      <ul className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 xl:grid-cols-1">
        {items.map((item) => {
          const isActive = item.id === activeId;
          const Icon = CHART_ICON[item.result.chart.type];
          return (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => onSelect(item)}
                className={`flex w-full items-start gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                  isActive
                    ? 'bg-indigo-50 font-semibold text-indigo-700 ring-1 ring-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:ring-indigo-800'
                    : 'text-zinc-700 hover:bg-zinc-50 dark:text-zinc-300 dark:hover:bg-zinc-800/70'
                }`}
              >
                <Icon
                  className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                    isActive ? 'text-indigo-600 dark:text-indigo-400' : 'text-zinc-400'
                  }`}
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-2 leading-snug">{item.question}</p>
                  <div className="mt-1 flex items-center gap-2 text-[11px] font-normal text-zinc-400 tabular-nums">
                    <span>{item.result.meta.rowCount} rows</span>
                    <span>·</span>
                    <span className="inline-flex items-center gap-0.5">
                      <Clock className="h-2.5 w-2.5" aria-hidden="true" />
                      {item.result.meta.durationMs}ms
                    </span>
                  </div>
                </div>
              </button>
            </li>
          );
        })}
      </ul>
    </aside>
  );
}
