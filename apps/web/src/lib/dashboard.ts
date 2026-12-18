import type { ChartType, QueryResponse } from '@ask-your-books/shared';
import { asDisplayText, formatColumnHeader, formatInr, isCurrencyColumn, isNumericLike } from './format';

export interface DashboardKpiCard {
  id: string;
  label: string;
  value: string;
  sublabel: string;
  tone: 'indigo' | 'emerald' | 'amber' | 'slate';
}

const CHART_TYPE_LABELS: Record<ChartType, string> = {
  bar: 'Bar Chart',
  line: 'Trend Line',
  pie: 'Distribution',
  stat: 'Single Metric',
  table: 'Table View',
};

const numberFmt = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });

function formatMetricNumber(value: number, isCurrency: boolean): string {
  return isCurrency ? formatInr(value) : numberFmt.format(value);
}

function isNonSummableColumn(colName: string): boolean {
  return /(avg|average|mean|ratio|pct|percent|percentage|growth|rate|days|year|id)$/i.test(
    colName,
  );
}

/** Derives up to 4 concise KPI summary cards strictly from the returned QueryResponse. */
export function buildDashboardKpis(result: QueryResponse): DashboardKpiCard[] {
  const { columns, rows, chart, meta } = result;

  const numericCandidates = columns.filter((col) => {
    if (/^(id|.*_id|year)$/i.test(col)) return false;
    const samples = rows.slice(0, 10).map((r) => r[col]);
    return samples.some((v) => isNumericLike(v) !== null);
  });

  const primaryCol =
    (chart.y?.[0] && numericCandidates.includes(chart.y[0]) ? chart.y[0] : undefined) ??
    numericCandidates[0];

  const labelCol =
    (chart.x && columns.includes(chart.x) ? chart.x : undefined) ??
    columns.find((col) => col !== primaryCol && !numericCandidates.includes(col));

  const cards: DashboardKpiCard[] = [];

  if (primaryCol && rows.length > 0) {
    const values = rows
      .map((r) => ({ row: r, num: isNumericLike(r[primaryCol]) }))
      .filter((entry): entry is { row: Record<string, unknown>; num: number } => entry.num !== null);

    const isCurrency = isCurrencyColumn(
      primaryCol,
      rows.slice(0, 10).map((r) => r[primaryCol]),
    );

    if (values.length > 0) {
      if (values.length === 1) {
        cards.push({
          id: 'primary',
          label: formatColumnHeader(primaryCol),
          value: formatMetricNumber(values[0]!.num, isCurrency),
          sublabel:
            labelCol && rows[0]?.[labelCol] !== undefined && rows[0]?.[labelCol] !== null
              ? asDisplayText(rows[0][labelCol])
              : 'Reported value',
          tone: 'indigo',
        });
      } else if (isNonSummableColumn(primaryCol)) {
        const avg = values.reduce((sum, item) => sum + item.num, 0) / values.length;
        cards.push({
          id: 'primary',
          label: `Avg ${formatColumnHeader(primaryCol)}`,
          value: formatMetricNumber(avg, isCurrency),
          sublabel: `Across ${values.length} records`,
          tone: 'indigo',
        });
      } else {
        const total = values.reduce((sum, item) => sum + item.num, 0);
        cards.push({
          id: 'primary',
          label: `Total ${formatColumnHeader(primaryCol)}`,
          value: formatMetricNumber(total, isCurrency),
          sublabel: meta.truncated ? `Across first ${values.length} rows` : `Across ${values.length} rows`,
          tone: 'indigo',
        });
      }

      if (values.length > 1) {
        const top = values.reduce((best, curr) => (curr.num > best.num ? curr : best), values[0]!);
        const entity =
          labelCol && top.row[labelCol] !== undefined && top.row[labelCol] !== null
            ? asDisplayText(top.row[labelCol])
            : formatColumnHeader(primaryCol);

        cards.push({
          id: 'peak',
          label: `Highest ${formatColumnHeader(primaryCol)}`,
          value: formatMetricNumber(top.num, isCurrency),
          sublabel: entity,
          tone: 'emerald',
        });
      }
    }
  }

  if (cards.length < 2) {
    cards.push({
      id: 'columns',
      label: 'Fields Returned',
      value: String(columns.length),
      sublabel: columns.slice(0, 3).map(formatColumnHeader).join(', ') || 'No columns',
      tone: 'emerald',
    });
  }

  cards.push({
    id: 'rows',
    label: 'Records Returned',
    value: numberFmt.format(meta.rowCount),
    sublabel: meta.truncated ? 'Capped at 500-row limit' : 'Complete result set',
    tone: meta.truncated ? 'amber' : 'slate',
  });

  cards.push({
    id: 'latency',
    label: 'Execution & View',
    value: `${meta.durationMs} ms`,
    sublabel: CHART_TYPE_LABELS[chart.type],
    tone: 'slate',
  });

  return cards.slice(0, 4);
}

function escapeCsvCell(value: unknown): string {
  const str = asDisplayText(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/** Triggers a browser CSV download for the returned query rows. */
export function downloadQueryCsv(columns: string[], rows: Record<string, unknown>[]): void {
  const header = columns.map(escapeCsvCell).join(',');
  const lines = rows.map((row) => columns.map((col) => escapeCsvCell(row[col])).join(','));
  const csv = [header, ...lines].join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `ask-your-books-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
