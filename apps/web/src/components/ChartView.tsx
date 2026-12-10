'use client';

import type { ChartConfig } from '@ask-your-books/shared';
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
  formatColumnHeader,
  formatCompactInr,
  formatInr,
  isCurrencyColumn,
  isNumericLike,
} from '@/lib/format';

const SERIES_COLORS = ['#4f46e5', '#10b981', '#f59e0b', '#ec4899', '#06b6d4', '#8b5cf6'];

interface ChartViewProps {
  chart: ChartConfig;
  columns: string[];
  rows: Record<string, unknown>[];
}

function asText(value: unknown, fallback = ''): string {
  if (value === null || value === undefined) return fallback;
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  return JSON.stringify(value);
}

function truncateLabel(value: unknown): string {
  const str = asText(value);
  return str.length > 20 ? `${str.slice(0, 18)}…` : str;
}

export function ChartView({ chart, columns, rows }: ChartViewProps) {
  if (rows.length === 0 || chart.type === 'table') {
    return null;
  }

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
        : asText(rawValue, '—');

    return (
      <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-6 dark:border-zinc-800 dark:bg-zinc-950/60">
        <p className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
          {formatColumnHeader(metricCol)}
        </p>
        <p className="mt-2 text-3xl font-bold tracking-tight text-zinc-900 tabular-nums sm:text-4xl dark:text-zinc-50">
          {formatted}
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
      [xKey]: asText(row[xKey]),
    };
    for (const yKey of yKeys) {
      item[yKey] = isNumericLike(row[yKey]) ?? 0;
    }
    return item;
  });

  const formatSeriesValue = (val: unknown, name: string): string => {
    const num = isNumericLike(val);
    if (num === null) return asText(val);
    return currencyBySeries.get(name) ? formatInr(num) : new Intl.NumberFormat('en-IN').format(num);
  };

  if (chart.type === 'pie') {
    const valueKey = yKeys[0]!;
    return (
      <div className="h-80 w-full min-w-0 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-950/50">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={chartData}
              dataKey={valueKey}
              nameKey={xKey}
              cx="50%"
              cy="50%"
              outerRadius={100}
              innerRadius={45}
              paddingAngle={2}
            >
              {chartData.map((_, idx) => (
                <Cell key={idx} fill={SERIES_COLORS[idx % SERIES_COLORS.length]} />
              ))}
            </Pie>
            <Tooltip
              formatter={(value) => formatSeriesValue(value, valueKey)}
              contentStyle={{
                borderRadius: '0.75rem',
                borderColor: '#e4e4e7',
                fontSize: '0.8rem',
              }}
            />
            <Legend wrapperStyle={{ fontSize: '12px' }} />
          </PieChart>
        </ResponsiveContainer>
      </div>
    );
  }

  const useCurrencyAxis = yKeys.some((k) => currencyBySeries.get(k));

  if (chart.type === 'line') {
    return (
      <div className="h-80 w-full min-w-0 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-950/50">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={chartData} margin={{ top: 10, right: 16, left: 8, bottom: 10 }}>
            <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.25} />
            <XAxis dataKey={xKey} tick={{ fontSize: 12 }} tickFormatter={truncateLabel} />
            <YAxis
              tick={{ fontSize: 12 }}
              width={72}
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
      </div>
    );
  }

  return (
    <div className="h-80 w-full min-w-0 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-950/50">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={chartData} margin={{ top: 10, right: 16, left: 8, bottom: 24 }}>
          <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.25} />
          <XAxis
            dataKey={xKey}
            tick={{ fontSize: 11 }}
            interval={0}
            angle={chartData.length > 6 ? -20 : 0}
            textAnchor={chartData.length > 6 ? 'end' : 'middle'}
            tickFormatter={truncateLabel}
          />
          <YAxis
            tick={{ fontSize: 12 }}
            width={72}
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
    </div>
  );
}
