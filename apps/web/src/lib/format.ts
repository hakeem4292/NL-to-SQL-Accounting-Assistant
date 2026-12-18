const inrFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 2,
});

const numberFormatter = new Intl.NumberFormat('en-IN', {
  maximumFractionDigits: 2,
});

const dateFormatter = new Intl.DateTimeFormat('en-IN', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

export function isNumericLike(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const num = Number(value);
    if (Number.isFinite(num)) {
      return num;
    }
  }
  return null;
}

export function isCurrencyColumn(columnName: string, sampleValues: unknown[]): boolean {
  if (/^(id|.*_id|.*count.*|quantity|qty|days|year)$/i.test(columnName)) {
    return false;
  }
  if (
    /(amount|total|revenue|expense|price|growth|mtd|avg|average|value|payment|balance|spent|cost)/i.test(
      columnName,
    )
  ) {
    return true;
  }
  return sampleValues.some((v) => typeof v === 'string' && /^-?\d+\.\d{2}$/.test(v));
}

export function formatInr(value: number): string {
  return inrFormatter.format(value);
}

export function formatCompactInr(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1e7) {
    return `₹${(value / 1e7).toFixed(1)}Cr`;
  }
  if (abs >= 1e5) {
    return `₹${(value / 1e5).toFixed(1)}L`;
  }
  if (abs >= 1e3) {
    return `₹${(value / 1e3).toFixed(0)}k`;
  }
  return `₹${value}`;
}

export function formatCellValue(columnName: string, value: unknown, currencyCol: boolean): string {
  if (value === null || value === undefined) {
    return '—';
  }

  if (typeof value === 'string') {
    // Keep YYYY-MM month strings compact; format full ISO dates
    if (/^\d{4}-\d{2}-\d{2}(T.*)?$/.test(value)) {
      const parsed = new Date(value);
      if (!Number.isNaN(parsed.getTime())) {
        return dateFormatter.format(parsed);
      }
    }
  }

  const num = isNumericLike(value);
  if (num !== null) {
    return currencyCol ? inrFormatter.format(num) : numberFormatter.format(num);
  }

  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }

  return JSON.stringify(value);
}

export function asDisplayText(value: unknown, fallback = ''): string {
  if (value === null || value === undefined) return fallback;
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  return JSON.stringify(value);
}

export function formatColumnHeader(columnName: string): string {
  return columnName.replace(/_/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase());
}
