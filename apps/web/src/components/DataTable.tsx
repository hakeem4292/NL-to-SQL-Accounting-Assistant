'use client';

import { formatCellValue, formatColumnHeader, isCurrencyColumn, isNumericLike } from '@/lib/format';

interface DataTableProps {
  columns: string[];
  rows: Record<string, unknown>[];
}

export function DataTable({ columns, rows }: DataTableProps) {
  if (columns.length === 0 || rows.length === 0) {
    return (
      <div className="rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-6 text-center text-sm text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900/50 dark:text-zinc-400">
        No rows returned.
      </div>
    );
  }

  const columnMeta = columns.map((col) => {
    const samples = rows.slice(0, 10).map((row) => row[col]);
    const numeric = samples.some((v) => isNumericLike(v) !== null);
    const currency = isCurrencyColumn(col, samples);
    return { name: col, numeric, currency };
  });

  return (
    <div className="overflow-x-auto rounded-xl border border-zinc-200 dark:border-zinc-800">
      <table className="min-w-full divide-y divide-zinc-200 text-sm dark:divide-zinc-800">
        <thead className="bg-zinc-100/80 dark:bg-zinc-800/70">
          <tr>
            {columnMeta.map((col) => (
              <th
                key={col.name}
                scope="col"
                className={`whitespace-nowrap px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-zinc-600 dark:text-zinc-300 ${
                  col.numeric ? 'text-right' : 'text-left'
                }`}
              >
                {formatColumnHeader(col.name)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-200 bg-white dark:divide-zinc-800 dark:bg-zinc-900">
          {rows.map((row, rowIndex) => (
            <tr
              key={rowIndex}
              className="transition-colors hover:bg-zinc-50 dark:hover:bg-zinc-800/40"
            >
              {columnMeta.map((col) => (
                <td
                  key={col.name}
                  className={`whitespace-nowrap px-4 py-2.5 text-zinc-800 dark:text-zinc-200 ${
                    col.numeric ? 'text-right tabular-nums' : 'text-left'
                  }`}
                >
                  {formatCellValue(col.name, row[col.name], col.currency)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
