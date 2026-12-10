'use client';

import type { QueryResponse } from '@ask-your-books/shared';
import { History } from 'lucide-react';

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

export function HistoryPanel({ items, activeId, onSelect }: HistoryPanelProps) {
  if (items.length === 0) {
    return null;
  }

  return (
    <aside
      aria-label="Recent questions"
      className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-900"
    >
      <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
        <History className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Recent Questions ({items.length})</span>
      </div>
      <ul className="space-y-1.5">
        {items.map((item) => {
          const isActive = item.id === activeId;
          return (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => onSelect(item)}
                className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                  isActive
                    ? 'bg-indigo-50 font-semibold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                    : 'text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800'
                }`}
              >
                <span className="truncate">{item.question}</span>
                <span className="shrink-0 text-[11px] text-zinc-400 tabular-nums">
                  {item.result.meta.rowCount}r
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </aside>
  );
}
