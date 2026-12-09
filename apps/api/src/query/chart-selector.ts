import type { ChartConfig, ChartType } from './query.types';

function isNumericValue(value: unknown): boolean {
  if (typeof value === 'number') {
    return Number.isFinite(value);
  }
  if (typeof value === 'string' && value.trim() !== '') {
    return Number.isFinite(Number(value));
  }
  return false;
}

function isOrderedOrDateValue(value: unknown): boolean {
  if (value instanceof Date) {
    return !Number.isNaN(value.getTime());
  }
  if (typeof value === 'number') {
    return Number.isFinite(value);
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    // Matches YYYY-MM, YYYY-MM-DD, ISO timestamps, or YYYY-Q1 style periods
    if (/^\d{4}(-\d{2}(-\d{2})?([T ]\d{2}:\d{2})?|-Q[1-4])$/i.test(trimmed)) {
      return true;
    }
    const parsed = Date.parse(trimmed);
    return !Number.isNaN(parsed);
  }
  return false;
}

function findNumericColumns(columns: string[], rows: Record<string, unknown>[]): string[] {
  return columns.filter(
    (col) =>
      rows.some((row) => row[col] !== null && row[col] !== undefined) &&
      rows.every((row) => row[col] === null || row[col] === undefined || isNumericValue(row[col])),
  );
}

export interface ChartSelectionHint {
  type: ChartType;
  x?: string | null;
  y?: string[] | null;
}

/**
 * Verifies the LLM's chart suggestion against the actual result shape.
 * Falls back to "table" whenever the shape does not support the requested visualization.
 */
export function selectChart(
  hint: ChartSelectionHint,
  columns: string[],
  rows: Record<string, unknown>[],
): ChartConfig {
  if (rows.length === 0 || columns.length === 0) {
    return { type: 'table' };
  }

  const numericCols = findNumericColumns(columns, rows);
  const validY = (hint.y ?? []).filter((col) => numericCols.includes(col));
  const resolvedY = validY.length > 0 ? validY : numericCols.slice(0, 1);

  // Single scalar value always becomes "stat"
  if (rows.length === 1 && columns.length === 1 && numericCols.length === 1) {
    return { type: 'stat', y: [columns[0]!] };
  }

  const xCol =
    hint.x && columns.includes(hint.x) ? hint.x : columns.find((col) => !numericCols.includes(col));

  if (hint.type === 'stat') {
    if (rows.length === 1 && numericCols.length >= 1) {
      return { type: 'stat', y: resolvedY };
    }
    return { type: 'table' };
  }

  if (hint.type === 'line') {
    if (
      xCol &&
      resolvedY.length >= 1 &&
      rows.length >= 2 &&
      rows.every((row) => isOrderedOrDateValue(row[xCol]))
    ) {
      return { type: 'line', x: xCol, y: resolvedY };
    }
    return { type: 'table' };
  }

  if (hint.type === 'pie') {
    if (xCol && resolvedY.length >= 1 && rows.length <= 8) {
      return { type: 'pie', x: xCol, y: [resolvedY[0]!] };
    }
    if (xCol && resolvedY.length >= 1 && rows.length > 8) {
      return { type: 'bar', x: xCol, y: [resolvedY[0]!] };
    }
    return { type: 'table' };
  }

  if (hint.type === 'bar') {
    if (xCol && resolvedY.length >= 1) {
      return { type: 'bar', x: xCol, y: resolvedY };
    }
    // Comparison of multiple numeric columns in a single row (e.g. billed vs collected)
    if (rows.length === 1 && resolvedY.length >= 2) {
      return { type: 'bar', y: resolvedY };
    }
    return { type: 'table' };
  }

  return { type: 'table' };
}
