import {
  hasSqlCommentsOutsideLiterals,
  MAX_SQL_LENGTH,
  validateSql,
} from '../src/query/sql-validator';

describe('hasSqlCommentsOutsideLiterals', () => {
  it('ignores -- and /* inside single-quoted, E-escaped, double-quoted, and dollar-quoted strings', () => {
    expect(hasSqlCommentsOutsideLiterals("SELECT '-- ok'")).toBe(false);
    expect(hasSqlCommentsOutsideLiterals("SELECT '/* ok */'")).toBe(false);
    expect(hasSqlCommentsOutsideLiterals("SELECT E'escaped \\' -- still literal'")).toBe(false);
    expect(hasSqlCommentsOutsideLiterals('SELECT "col -- name" FROM customers')).toBe(false);
    expect(hasSqlCommentsOutsideLiterals('SELECT $$ -- dollar literal /* ok */ $$')).toBe(false);
  });

  it('detects -- and /* outside literals even when literals are also present', () => {
    expect(hasSqlCommentsOutsideLiterals("SELECT '-- ok' -- real comment")).toBe(true);
    expect(hasSqlCommentsOutsideLiterals("SELECT '/* ok */' /* real comment */")).toBe(true);
    expect(hasSqlCommentsOutsideLiterals('SELECT $$ok$$ /* bad */')).toBe(true);
  });
});

describe('validateSql', () => {
  describe('valid queries that must pass', () => {
    it('allows a simple SELECT on an allowlisted table and adds LIMIT 500', () => {
      const res = validateSql('SELECT id, name FROM customers');
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.limitRewritten).toBe(true);
        expect(res.sql).toMatch(/LIMIT \(?500\)?$/i);
      }
    });

    it('preserves an explicit LIMIT <= 500', () => {
      const res = validateSql('SELECT id, name FROM accounts ORDER BY name ASC LIMIT 10');
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.limitRewritten).toBe(false);
        expect(res.sql).toMatch(/LIMIT \(?10\)?$/i);
      }
    });

    it('rewrites LIMIT > 500 down to LIMIT 500', () => {
      const res = validateSql('SELECT id FROM expenses LIMIT 5000');
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.limitRewritten).toBe(true);
        expect(res.sql).toMatch(/LIMIT \(?500\)?$/i);
      }
    });

    it('allows joins and aggregate functions on expenses and accounts', () => {
      const res = validateSql(`
        SELECT a.name, ROUND(SUM(e.amount), 2) AS total_inr
        FROM expenses e
        JOIN accounts a ON a.id = e.account_id
        WHERE e.expense_date >= date_trunc('month', CURRENT_DATE) - interval '4 months'
        GROUP BY a.name
        ORDER BY total_inr DESC
        LIMIT 5
      `);
      expect(res.ok).toBe(true);
    });

    it('allows WITH CTEs referencing allowed tables', () => {
      const res = validateSql(`
        WITH monthly AS (
          SELECT date_trunc('month', paid_at) AS month, SUM(amount) AS total
          FROM payments
          GROUP BY 1
        )
        SELECT month, total FROM monthly ORDER BY month ASC LIMIT 12
      `);
      expect(res.ok).toBe(true);
    });

    it('allows table-less SELECT with plain literals and allowlisted functions', () => {
      expect(validateSql("SELECT 1 AS num, 'ok' AS label").ok).toBe(true);
      expect(validateSql("SELECT CURRENT_DATE AS today, LOWER('INR') AS currency").ok).toBe(true);
    });

    it('does not false-reject -- or /* inside string literals', () => {
      const res1 = validateSql("SELECT '-- not a comment' AS note FROM customers LIMIT 1");
      const res2 = validateSql("SELECT '/* also not a comment */' AS note FROM customers LIMIT 1");
      const res3 = validateSql(
        "SELECT 'escaped '' -- still literal' AS note FROM customers LIMIT 1",
      );
      expect(res1.ok).toBe(true);
      expect(res2.ok).toBe(true);
      expect(res3.ok).toBe(true);
    });

    it('allows UNION of valid SELECT statements and bounds output to 500', () => {
      const res = validateSql(`
        SELECT name FROM accounts WHERE type = 'expense'
        UNION ALL
        SELECT name FROM customers
      `);
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.sql).toContain('LIMIT 500');
      }
    });
  });

  describe('destructive, DDL, DML, and stacked queries that must fail', () => {
    it.each([
      ['DROP TABLE', 'DROP TABLE customers'],
      ['TRUNCATE', 'TRUNCATE TABLE invoices'],
      ['DELETE', 'DELETE FROM payments WHERE id = 1'],
      ['INSERT', "INSERT INTO customers (name, email) VALUES ('x', 'x@x.com')"],
      ['UPDATE', "UPDATE invoices SET status = 'paid'"],
      ['CREATE TABLE', 'CREATE TABLE evil (id INT)'],
      ['ALTER TABLE', 'ALTER TABLE accounts ADD COLUMN x TEXT'],
      ['DO block', "DO $$ BEGIN RAISE NOTICE 'hi'; END $$"],
      ['BEGIN', 'BEGIN READ WRITE'],
      ['SET', "SET statement_timeout = '0'"],
      ['SHOW', 'SHOW all'],
    ])('rejects %s statement', (_label, sql) => {
      const res = validateSql(sql);
      expect(res.ok).toBe(false);
    });

    it('rejects stacked queries with semicolons', () => {
      const res = validateSql('SELECT id FROM customers; DROP TABLE customers');
      expect(res.ok).toBe(false);
    });

    it('rejects multiple SELECT statements separated by semicolon', () => {
      const res = validateSql('SELECT 1; SELECT 2');
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.code).toBe('MULTIPLE_STATEMENTS');
      }
    });

    it('rejects empty or whitespace-only SQL', () => {
      expect(validateSql('')).toMatchObject({ ok: false, code: 'EMPTY_SQL' });
      expect(validateSql('   \n\t  ')).toMatchObject({ ok: false, code: 'EMPTY_SQL' });
    });

    it('rejects SQL exceeding max length', () => {
      const huge = `SELECT '${'a'.repeat(MAX_SQL_LENGTH)}' FROM customers`;
      expect(validateSql(huge)).toMatchObject({ ok: false, code: 'SQL_TOO_LONG' });
    });
  });

  describe('comment, locking, INTO, and CTE tricks that must fail', () => {
    it('rejects line comments outside string literals', () => {
      const res = validateSql('SELECT id FROM customers -- trailing comment');
      expect(res).toMatchObject({ ok: false, code: 'COMMENTS_NOT_ALLOWED' });
    });

    it('rejects block comments outside string literals', () => {
      const res = validateSql('SELECT /* inline */ id FROM customers');
      expect(res).toMatchObject({ ok: false, code: 'COMMENTS_NOT_ALLOWED' });
    });

    it('rejects SELECT INTO', () => {
      const res = validateSql('SELECT * INTO stolen_customers FROM customers');
      expect(res.ok).toBe(false);
    });

    it('rejects FOR UPDATE and FOR SHARE locking clauses', () => {
      expect(validateSql('SELECT id FROM invoices FOR UPDATE')).toMatchObject({
        ok: false,
        code: 'LOCKING_CLAUSE_NOT_ALLOWED',
      });
      expect(validateSql('SELECT id FROM invoices FOR SHARE')).toMatchObject({
        ok: false,
        code: 'LOCKING_CLAUSE_NOT_ALLOWED',
      });
    });

    it('rejects data-modifying CTEs', () => {
      const res = validateSql(`
        WITH deleted AS (DELETE FROM payments RETURNING id)
        SELECT * FROM deleted
      `);
      expect(res).toMatchObject({ ok: false, code: 'STATEMENT_NOT_ALLOWED' });
    });
  });

  describe('table, schema, quoted-identifier, and subquery depth checks', () => {
    it('rejects UNION against system tables and _prisma_migrations', () => {
      expect(
        validateSql(
          'SELECT name FROM customers UNION SELECT migration_name FROM _prisma_migrations',
        ),
      ).toMatchObject({ ok: false, code: 'TABLE_NOT_ALLOWED' });

      expect(
        validateSql('SELECT name FROM customers UNION SELECT rolname FROM pg_authid'),
      ).toMatchObject({ ok: false, code: 'TABLE_NOT_ALLOWED' });
    });

    it('rejects schema-qualified tables including public, pg_catalog, information_schema, private_audit', () => {
      expect(validateSql('SELECT * FROM public.customers')).toMatchObject({
        ok: false,
        code: 'SCHEMA_NOT_ALLOWED',
      });
      expect(validateSql('SELECT * FROM pg_catalog.pg_tables')).toMatchObject({
        ok: false,
        code: 'SCHEMA_NOT_ALLOWED',
      });
      expect(validateSql('SELECT * FROM information_schema.tables')).toMatchObject({
        ok: false,
        code: 'SCHEMA_NOT_ALLOWED',
      });
      expect(validateSql('SELECT * FROM private_audit.secrets')).toMatchObject({
        ok: false,
        code: 'SCHEMA_NOT_ALLOWED',
      });
    });

    it('catches quoted-identifier and mixed-case table tricks', () => {
      expect(validateSql('SELECT * FROM "_PRISMA_MIGRATIONS"')).toMatchObject({
        ok: false,
        code: 'TABLE_NOT_ALLOWED',
      });
      expect(validateSql('SELECT * FROM "PG_SHADOW"')).toMatchObject({
        ok: false,
        code: 'TABLE_NOT_ALLOWED',
      });
      // Quoted allowed table is canonicalized to lowercase unquoted name
      const okQuoted = validateSql('SELECT id FROM "Payments" LIMIT 5');
      expect(okQuoted.ok).toBe(true);
      if (okQuoted.ok) {
        expect(okQuoted.sql.toLowerCase()).toContain('from payments');
      }
    });

    it('rejects non-allowed tables nested inside subqueries and CTEs', () => {
      const nestedSubquery = validateSql(`
        SELECT id FROM customers
        WHERE id IN (SELECT id FROM (SELECT id FROM _prisma_migrations) sub)
      `);
      expect(nestedSubquery).toMatchObject({ ok: false, code: 'TABLE_NOT_ALLOWED' });

      const nestedCte = validateSql(`
        WITH bad AS (
          SELECT rolname FROM pg_roles
        )
        SELECT * FROM bad
      `);
      expect(nestedCte).toMatchObject({ ok: false, code: 'TABLE_NOT_ALLOWED' });
    });
  });

  describe('function allowlist, set-returning functions, and complexity bounds', () => {
    it('rejects pg_sleep regardless of casing or quoting', () => {
      expect(validateSql('SELECT pg_sleep(10)')).toMatchObject({
        ok: false,
        code: 'FUNCTION_NOT_ALLOWED',
      });
      expect(validateSql('SELECT "PG_SLEEP"(5) FROM customers')).toMatchObject({
        ok: false,
        code: 'FUNCTION_NOT_ALLOWED',
      });
    });

    it('rejects dangerous built-in functions (pg_read_file, set_config, dblink, lo_import)', () => {
      expect(validateSql("SELECT pg_read_file('/etc/passwd')")).toMatchObject({
        ok: false,
        code: 'FUNCTION_NOT_ALLOWED',
      });
      expect(
        validateSql("SELECT set_config('default_transaction_read_only', 'off', false)"),
      ).toMatchObject({
        ok: false,
        code: 'FUNCTION_NOT_ALLOWED',
      });
      expect(validateSql("SELECT dblink('dbname=postgres', 'SELECT 1')")).toMatchObject({
        ok: false,
        code: 'FUNCTION_NOT_ALLOWED',
      });
      expect(validateSql("SELECT lo_import('/etc/passwd')")).toMatchObject({
        ok: false,
        code: 'FUNCTION_NOT_ALLOWED',
      });
    });

    it('rejects set-returning functions including generate_series in FROM and SELECT', () => {
      expect(validateSql('SELECT * FROM generate_series(1, 10000000)')).toMatchObject({
        ok: false,
        code: 'SET_RETURNING_FUNCTION_NOT_ALLOWED',
      });
      expect(validateSql('SELECT generate_series(1, 100)')).toMatchObject({
        ok: false,
        code: 'FUNCTION_NOT_ALLOWED',
      });
    });

    it('rejects privileged value keywords like current_user and session_user', () => {
      expect(validateSql('SELECT current_user')).toMatchObject({
        ok: false,
        code: 'VALUE_KEYWORD_NOT_ALLOWED',
      });
      expect(validateSql('SELECT session_user')).toMatchObject({
        ok: false,
        code: 'VALUE_KEYWORD_NOT_ALLOWED',
      });
    });

    it('rejects non-positive or non-literal LIMIT expressions', () => {
      expect(validateSql('SELECT id FROM customers LIMIT 0')).toMatchObject({
        ok: false,
        code: 'INVALID_LIMIT',
      });
      expect(validateSql('SELECT id FROM customers LIMIT (SELECT 999999)')).toMatchObject({
        ok: false,
        code: 'INVALID_LIMIT',
      });
    });

    it('rejects overly complex ASTs exceeding node/depth limits', () => {
      const deepSum = Array.from({ length: 40 }).reduce<string>(
        (acc) => `COALESCE(${acc}, 0)`,
        '1',
      );
      const res = validateSql(`SELECT ${deepSum} AS x FROM customers LIMIT 1`);
      expect(res).toMatchObject({ ok: false, code: 'AST_COMPLEXITY_EXCEEDED' });
    });
  });
});
