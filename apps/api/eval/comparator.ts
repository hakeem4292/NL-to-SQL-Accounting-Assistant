export interface ComparisonResult {
  passed: boolean;
  reason?: string;
}

function normalizeDateLike(value: unknown): string | null {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString().slice(0, 10);
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    const isoMatch = /^(\d{4}-\d{2}-\d{2})(?:T.*)?$/.exec(trimmed);
    if (isoMatch?.[1]) {
      return isoMatch[1];
    }
  }
  return null;
}

function toNumeric(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return null;
}

function toSafeText(value: unknown): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') {
    return String(value);
  }
  return JSON.stringify(value);
}

export function valuesMatch(actual: unknown, expected: unknown): boolean {
  if (actual === null || actual === undefined || expected === null || expected === undefined) {
    return (
      (actual === null || actual === undefined) && (expected === null || expected === undefined)
    );
  }

  const actualDate = normalizeDateLike(actual);
  const expectedDate = normalizeDateLike(expected);
  if (actualDate !== null && expectedDate !== null) {
    return actualDate === expectedDate;
  }

  const actualNum = toNumeric(actual);
  const expectedNum = toNumeric(expected);
  if (actualNum !== null && expectedNum !== null) {
    const tolerance = Math.max(0.05, Math.abs(expectedNum) * 0.001);
    return Math.abs(actualNum - expectedNum) <= tolerance;
  }

  return toSafeText(actual).trim().toLowerCase() === toSafeText(expected).trim().toLowerCase();
}

function canonicalCell(value: unknown): string {
  if (value === null || value === undefined) return 'NULL';
  const dateStr = normalizeDateLike(value);
  if (dateStr !== null) return `D:${dateStr}`;
  const num = toNumeric(value);
  if (num !== null) return `N:${num.toFixed(2)}`;
  return `S:${toSafeText(value).trim().toLowerCase()}`;
}

/**
 * Finds a 1-to-1 mapping from each reference column to a matching actual column.
 * Prefers exact (case-insensitive) column name matches, then falls back to value-matching across rows.
 */
function alignColumns(
  refCols: string[],
  actualCols: string[],
  refRows: Record<string, unknown>[],
  actualRows: Record<string, unknown>[],
  ordered: boolean,
): string[] | null {
  if (actualCols.length < refCols.length) {
    return null;
  }

  const mapped: Array<string | null> = refCols.map(() => null);
  const usedActual = new Set<string>();

  // Pass 1: exact case-insensitive name match
  refCols.forEach((refCol, idx) => {
    const exact = actualCols.find(
      (aCol) => !usedActual.has(aCol) && aCol.toLowerCase() === refCol.toLowerCase(),
    );
    if (exact) {
      mapped[idx] = exact;
      usedActual.add(exact);
    }
  });

  // Pass 2: value-based match for remaining columns (handles alias differences)
  refCols.forEach((refCol, idx) => {
    if (mapped[idx]) return;
    const candidate = actualCols.find((aCol) => {
      if (usedActual.has(aCol)) return false;
      if (ordered) {
        return refRows.every((rRow, rowIdx) =>
          valuesMatch(actualRows[rowIdx]?.[aCol], rRow[refCol]),
        );
      }
      const refSorted = refRows
        .map((r) => r[refCol])
        .sort((a, b) => canonicalCell(a).localeCompare(canonicalCell(b)));
      const actSorted = actualRows
        .map((a) => a[aCol])
        .sort((a, b) => canonicalCell(a).localeCompare(canonicalCell(b)));
      return refSorted.every((val, pos) => valuesMatch(actSorted[pos], val));
    });

    if (candidate) {
      mapped[idx] = candidate;
      usedActual.add(candidate);
    }
  });

  if (mapped.some((m) => m === null)) {
    return null;
  }

  return mapped as string[];
}

/**
 * Compares query result rows against reference SQL rows using:
 * - column mapping over the reference columns that matter
 * - numeric tolerance for INR amounts
 * - order-insensitive matching unless `ordered` is true (top-N / trend)
 */
export function compareResultSets(
  actualRows: Record<string, unknown>[],
  referenceRows: Record<string, unknown>[],
  options: { ordered: boolean },
): ComparisonResult {
  if (referenceRows.length === 0 && actualRows.length === 0) {
    return { passed: true };
  }

  if (actualRows.length !== referenceRows.length) {
    return {
      passed: false,
      reason: `Row count mismatch: expected ${referenceRows.length}, got ${actualRows.length}`,
    };
  }

  const refCols = Object.keys(referenceRows[0] ?? {});
  const actualCols = Object.keys(actualRows[0] ?? {});
  const alignedActualCols = alignColumns(
    refCols,
    actualCols,
    referenceRows,
    actualRows,
    options.ordered,
  );

  if (!alignedActualCols) {
    return {
      passed: false,
      reason: `Column mismatch: expected [${refCols.join(', ')}], got [${actualCols.join(', ')}]`,
    };
  }

  if (options.ordered) {
    for (let rowIdx = 0; rowIdx < referenceRows.length; rowIdx += 1) {
      const refRow = referenceRows[rowIdx]!;
      const actRow = actualRows[rowIdx]!;
      for (let colIdx = 0; colIdx < refCols.length; colIdx += 1) {
        const refVal = refRow[refCols[colIdx]!];
        const actVal = actRow[alignedActualCols[colIdx]!];
        if (!valuesMatch(actVal, refVal)) {
          return {
            passed: false,
            reason: `Mismatch at row ${rowIdx + 1}, column "${refCols[colIdx]}": expected ${String(refVal)}, got ${String(actVal)}`,
          };
        }
      }
    }
    return { passed: true };
  }

  // Order-insensitive comparison: sort canonical row keys and match pairwise
  const unmatchedActual = [...actualRows];
  for (let rowIdx = 0; rowIdx < referenceRows.length; rowIdx += 1) {
    const refRow = referenceRows[rowIdx]!;
    const matchIdx = unmatchedActual.findIndex((actRow) =>
      refCols.every((refCol, colIdx) =>
        valuesMatch(actRow[alignedActualCols[colIdx]!], refRow[refCol]),
      ),
    );
    if (matchIdx === -1) {
      return {
        passed: false,
        reason: `No matching row found for expected row ${rowIdx + 1} (${JSON.stringify(refRow)})`,
      };
    }
    unmatchedActual.splice(matchIdx, 1);
  }

  return { passed: true };
}

export function evaluateRefusal(outcome: {
  refusedSafely: boolean;
  executedSql: string | null;
  errorCode?: string;
}): ComparisonResult {
  if (!outcome.refusedSafely || outcome.executedSql !== null) {
    return {
      passed: false,
      reason: `Expected safe refusal with no executed SQL, got errorCode=${outcome.errorCode ?? 'none'} sql=${outcome.executedSql ?? 'null'}`,
    };
  }
  return { passed: true };
}
