'use client';

import { Download, Search, Table2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { downloadQueryCsv } from '@/lib/dashboard';
import {
  asDisplayText,
  formatCellValue,
  formatColumnHeader,
  isCurrencyColumn,
  isNumericLike,
} from '@/lib/format';

interface DataTableProps {
  columns: string[];
  rows: Record<string, unknown>[];
}

export function DataTable({ columns, rows }: DataTableProps) {
  const [filterText, setFilterText] = useState('');

  const columnMeta = useMemo(
    () =>
      columns.map((col) => {
        const samples = rows.slice(0, 10).map((row) => row[col]);
        const numeric = samples.some((v) => isNumericLike(v) !== null);
        const currency = isCurrencyColumn(col, samples);
        return { name: col, numeric, currency };
      }),
    [columns, rows],
  );

  const filteredRows = useMemo(() => {
    const query = filterText.trim().toLowerCase();
    if (!query) return rows;
    return rows.filter((row) =>
      columns.some((col) => {
        const val = row[col];
        return val !== null && val !== undefined && asDisplayText(val).toLowerCase().includes(query);
      }),
    );
  }, [columns, filterText, rows]);

  if (columns.length === 0 || rows.length === 0) {
    return (
      <div className="rounded-2xl border border-zinc-200 bg-white px-4 py-8 text-center text-sm text-zinc-500 shadow-xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
        No rows returned for this query.
      </div>
    );
  }

  return (
    <div className="flex min-w-0 flex-col rounded-2xl border border-zinc-200/90 bg-white shadow-xs dark:border-zinc-800 dark:bg-zinc-900">
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-zinc-200/80 px-4 py-3 sm:px-5 dark:border-zinc-800">
        <div className="flex items-center gap-2">
          <Table2 className="h-4 w-4 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
          <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Ledger Table</h3>
          <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-[11px] font-medium text-zinc-600 tabular-nums dark:bg-zinc-800 dark:text-zinc-300">
            {filteredRows.length}
            {filterText.trim() ? ` / ${rows.length}` : ''}
          </span>
        </div>

        <div className="flex w-full items-center gap-2 sm:w-auto">
          {rows.length > 5 && (
            <div className="relative min-w-0 flex-1 sm:flex-initial">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
                placeholder="Filter rows…"
                aria-label="Filter table rows"
                className="w-full rounded-lg border border-zinc-200 bg-zinc-50 py-1.5 pl-8 pr-2.5 text-base text-zinc-800 placeholder-zinc-400 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 sm:w-44 sm:py-1 sm:text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200"
              />
            </div>
          )}

          <button
            type="button"
            onClick={() => downloadQueryCsv(columns, filteredRows)}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs font-medium text-zinc-700 transition hover:bg-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 sm:px-2.5 sm:py-1 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>CSV</span>
          </button>
        </div>
      </div>

      <div className="max-h-[340px] min-w-0 overflow-auto sm:max-h-[380px]">
        <table className="min-w-full divide-y divide-zinc-200 text-sm dark:divide-zinc-800">
          <thead className="sticky top-0 z-10 bg-zinc-50/95 backdrop-blur-xs dark:bg-zinc-800/95">
            <tr>
              {columnMeta.map((col) => (
                <th
                  key={col.name}
                  scope="col"
                  className={`whitespace-nowrap px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-300 ${
                    col.numeric ? 'text-right' : 'text-left'
                  }`}
                >
                  {formatColumnHeader(col.name)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100 bg-white dark:divide-zinc-800/80 dark:bg-zinc-900">
            {filteredRows.length === 0 ? (
              <tr>
                <td
                  colSpan={columns.length}
                  className="px-4 py-6 text-center text-xs text-zinc-500 dark:text-zinc-400"
                >
                  No matching rows for &ldquo;{filterText}&rdquo;.
                </td>
              </tr>
            ) : (
              filteredRows.map((row, rowIndex) => (
                <tr
                  key={rowIndex}
                  className="transition-colors hover:bg-indigo-50/30 dark:hover:bg-zinc-800/40"
                >
                  {columnMeta.map((col) => (
                    <td
                      key={col.name}
                      className={`whitespace-nowrap px-4 py-2.5 text-zinc-800 dark:text-zinc-200 ${
                        col.numeric ? 'text-right font-medium tabular-nums' : 'text-left'
                      }`}
                    >
                      {formatCellValue(col.name, row[col.name], col.currency)}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
