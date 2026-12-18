'use client';

import type { ChartConfig, ChartType } from '@ask-your-books/shared';
import { BarChart3, LineChart as LineChartIcon, PieChart as PieChartIcon, TrendingUp } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  asDisplayText,
  formatColumnHeader,
  formatCompactInr,
  formatInr,
  isCurrencyColumn,
  isNumericLike,
} from '@/lib/format';

const SERIES_COLORS = ['#4f46e5', '#10b981', '#06b6d4', '#f59e0b', '#ec4899', '#8b5cf6'];

const VIZ_BADGE: Record<Exclude<ChartType, 'table'>, { label: string; icon: typeof BarChart3 }> = {
  bar: { label: 'Bar Chart', icon: BarChart3 },
  line: { label: 'Time Series', icon: LineChartIcon },
  pie: { label: 'Share Breakdown', icon: PieChartIcon },
  stat: { label: 'Key Metric', icon: TrendingUp },
};

interface ChartViewProps {
  chart: ChartConfig;
  columns: string[];
  rows: Record<string, unknown>[];
}

function truncateLabel(value: unknown): string {
  const str = asDisplayText(value);
  return str.length > 20 ? `${str.slice(0, 18)}…` : str;
}

export function ChartView({ chart, columns, rows }: ChartViewProps) {
  if (rows.length === 0 || chart.type === 'table') {
    return null;
  }

  const badge = VIZ_BADGE[chart.type];
  const BadgeIcon = badge.icon;

  if (chart.type === 'stat') {
    const metricCol = chart.y?.[0] ?? columns[0];
    if (!metricCol) return null;
    const rawValue = rows[0]?.[metricCol];
    const numValue = isNumericLike(rawValue);
    const isCurrency = isCurrencyColumn(metricCol, [rawValue]);
    const formatted =
      numValue !== null
        ? isCurrency
          ? formatInr(numValue)
          : new Intl.NumberFormat('en-IN').format(numValue)
        : asDisplayText(rawValue, '—');

    return (
      <div className="flex h-full flex-col justify-between rounded-2xl border border-zinc-200/90 bg-gradient-to-br from-indigo-50/80 via-white to-white p-6 shadow-xs dark:border-zinc-800 dark:from-indigo-950/30 dark:via-zinc-900 dark:to-zinc-900">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
            {formatColumnHeader(metricCol)}
          </span>
          <span className="inline-flex items-center gap-1 rounded-lg bg-indigo-100/80 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
            <BadgeIcon className="h-3.5 w-3.5" aria-hidden="true" />
            {badge.label}
          </span>
        </div>

        <div className="my-4 sm:my-6">
          <p className="break-words text-3xl font-bold tracking-tight text-zinc-900 tabular-nums sm:text-4xl lg:text-5xl dark:text-zinc-50">
            {formatted}
          </p>
        </div>

        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          Computed directly from your read-only PostgreSQL ledger
        </p>
      </div>
    );
  }

  const xKey = chart.x ?? columns[0];
  const yKeys = chart.y && chart.y.length > 0 ? chart.y : columns.slice(1, 2);
  if (!xKey || yKeys.length === 0) {
    return null;
  }

  const currencyBySeries = new Map<string, boolean>(
    yKeys.map((key) => [
      key,
      isCurrencyColumn(
        key,
        rows.slice(0, 10).map((r) => r[key]),
      ),
    ]),
  );

  const chartData = rows.map((row) => {
    const item: Record<string, string | number> = {
      [xKey]: asDisplayText(row[xKey]),
    };
    for (const yKey of yKeys) {
      item[yKey] = isNumericLike(row[yKey]) ?? 0;
    }
    return item;
  });

  const formatSeriesValue = (val: unknown, name: string): string => {
    const num = isNumericLike(val);
    if (num === null) return asDisplayText(val);
    return currencyBySeries.get(name) ? formatInr(num) : new Intl.NumberFormat('en-IN').format(num);
  };

  const useCurrencyAxis = yKeys.some((k) => currencyBySeries.get(k));

  return (
    <div className="flex flex-col rounded-2xl border border-zinc-200/90 bg-white p-4 shadow-xs sm:p-5 dark:border-zinc-800 dark:bg-zinc-900">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            {yKeys.map(formatColumnHeader).join(' & ')} by {formatColumnHeader(xKey)}
          </h3>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            {rows.length} data {rows.length === 1 ? 'point' : 'points'} visualized
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-xs font-medium text-zinc-600 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
          <BadgeIcon className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
          {badge.label}
        </span>
      </div>

      <div className="h-64 w-full min-w-0 sm:h-80">
        {chart.type === 'pie' ? (
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={chartData}
                dataKey={yKeys[0]!}
                nameKey={xKey}
                cx="50%"
                cy="48%"
                outerRadius="78%"
                innerRadius="42%"
                paddingAngle={2}
              >
                {chartData.map((_, idx) => (
                  <Cell key={idx} fill={SERIES_COLORS[idx % SERIES_COLORS.length]} />
                ))}
              </Pie>
              <Tooltip
                formatter={(value) => formatSeriesValue(value, yKeys[0]!)}
                contentStyle={{
                  borderRadius: '0.75rem',
                  borderColor: '#e4e4e7',
                  fontSize: '0.8rem',
                }}
              />
              <Legend wrapperStyle={{ fontSize: '12px' }} />
            </PieChart>
          </ResponsiveContainer>
        ) : chart.type === 'line' ? (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData} margin={{ top: 10, right: 8, left: 0, bottom: 10 }}>
              <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.25} />
              <XAxis dataKey={xKey} tick={{ fontSize: 11 }} tickFormatter={truncateLabel} />
              <YAxis
                tick={{ fontSize: 11 }}
                width={58}
                tickFormatter={(v: number) => (useCurrencyAxis ? formatCompactInr(v) : String(v))}
              />
              <Tooltip
                formatter={(value, name) => [
                  formatSeriesValue(value, String(name)),
                  formatColumnHeader(String(name)),
                ]}
                contentStyle={{
                  borderRadius: '0.75rem',
                  borderColor: '#e4e4e7',
                  fontSize: '0.8rem',
                }}
              />
              {yKeys.length > 1 && <Legend formatter={(v: string) => formatColumnHeader(v)} />}
              {yKeys.map((yKey, idx) => (
                <Line
                  key={yKey}
                  type="monotone"
                  dataKey={yKey}
                  stroke={SERIES_COLORS[idx % SERIES_COLORS.length]}
                  strokeWidth={2.5}
                  dot={{ r: 3 }}
                  activeDot={{ r: 5 }}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 10, right: 8, left: 0, bottom: 24 }}>
              <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.25} />
              <XAxis
                dataKey={xKey}
                tick={{ fontSize: 10 }}
                interval={0}
                angle={chartData.length > 5 ? -24 : 0}
                textAnchor={chartData.length > 5 ? 'end' : 'middle'}
                tickFormatter={truncateLabel}
              />
              <YAxis
                tick={{ fontSize: 11 }}
                width={58}
                tickFormatter={(v: number) => (useCurrencyAxis ? formatCompactInr(v) : String(v))}
              />
              <Tooltip
                formatter={(value, name) => [
                  formatSeriesValue(value, String(name)),
                  formatColumnHeader(String(name)),
                ]}
                contentStyle={{
                  borderRadius: '0.75rem',
                  borderColor: '#e4e4e7',
                  fontSize: '0.8rem',
                }}
              />
              {yKeys.length > 1 && <Legend formatter={(v: string) => formatColumnHeader(v)} />}
              {yKeys.map((yKey, idx) => (
                <Bar
                  key={yKey}
                  dataKey={yKey}
                  fill={SERIES_COLORS[idx % SERIES_COLORS.length]}
                  radius={[6, 6, 0, 0]}
                />
              ))}
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
}
