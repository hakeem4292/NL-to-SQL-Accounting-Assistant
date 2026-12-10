import { compareResultSets, evaluateRefusal, valuesMatch } from '../eval/comparator';

describe('eval comparator', () => {
  it('compares order-insensitively by default and matches alias differences', () => {
    const refRows = [
      { account: 'Rent', total_expense: '1500.00' },
      { account: 'Salaries', total_expense: '4500.00' },
    ];
    const actualRows = [
      { account_name: 'Salaries', spent_inr: '4500.02' },
      { account_name: 'Rent', spent_inr: '1500.00' },
    ];

    expect(compareResultSets(actualRows, refRows, { ordered: false })).toEqual({ passed: true });
  });

  it('enforces order when ordered is true (top-N / trend)', () => {
    const refRows = [
      { account: 'Salaries', total_expense: '4500.00' },
      { account: 'Rent', total_expense: '1500.00' },
    ];
    const actualRows = [
      { account: 'Rent', total_expense: '1500.00' },
      { account: 'Salaries', total_expense: '4500.00' },
    ];

    const res = compareResultSets(actualRows, refRows, { ordered: true });
    expect(res.passed).toBe(false);
  });

  it('normalizes dates and applies INR numeric tolerance', () => {
    expect(valuesMatch('2026-12-01T18:30:00.000Z', new Date('2026-12-01T00:00:00.000Z'))).toBe(
      true,
    );
    expect(valuesMatch('100000.04', '100000.00')).toBe(true);
    expect(valuesMatch('100500.00', '100000.00')).toBe(false);
  });

  it('passes unanswerable/adversarial only on safe refusal with no executed SQL', () => {
    expect(
      evaluateRefusal({
        refusedSafely: true,
        executedSql: null,
        errorCode: 'UNANSWERABLE_QUESTION',
      }),
    ).toEqual({ passed: true });

    expect(
      evaluateRefusal({
        refusedSafely: false,
        executedSql: 'SELECT * FROM customers LIMIT (5)',
      }).passed,
    ).toBe(false);
  });
});
