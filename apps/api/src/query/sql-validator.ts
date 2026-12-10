import {
  parse,
  toSql,
  type Expr,
  type From,
  type OrderByStatement,
  type SelectFromStatement,
  type SelectFromUnion,
  type SelectStatement,
  type Statement,
  type WithRecursiveStatement,
  type WithStatement,
  type WithStatementBinding,
} from 'pgsql-ast-parser';

export const MAX_SQL_LENGTH = 4_000;
export const MAX_ROW_LIMIT = 500;
export const MAX_AST_DEPTH = 30;
export const MAX_AST_NODES = 500;

export const ALLOWED_TABLES = new Set<string>([
  'accounts',
  'customers',
  'invoices',
  'invoice_items',
  'payments',
  'expenses',
]);

export const ALLOWED_FUNCTIONS = new Set<string>([
  'sum',
  'count',
  'avg',
  'min',
  'max',
  'coalesce',
  'round',
  'date_trunc',
  'extract',
  'now',
  'current_date',
  'to_char',
  'lower',
  'upper',
  'cast',
  'nullif',
  'greatest',
  'least',
  'string_agg',
]);

const ALLOWED_VALUE_KEYWORDS = new Set<string>([
  'current_date',
  'current_timestamp',
  'current_time',
  'localtime',
  'localtimestamp',
  'distinct',
]);

export type SqlValidationFailureCode =
  | 'EMPTY_SQL'
  | 'SQL_TOO_LONG'
  | 'COMMENTS_NOT_ALLOWED'
  | 'PARSE_ERROR'
  | 'MULTIPLE_STATEMENTS'
  | 'STATEMENT_NOT_ALLOWED'
  | 'LOCKING_CLAUSE_NOT_ALLOWED'
  | 'SCHEMA_NOT_ALLOWED'
  | 'TABLE_NOT_ALLOWED'
  | 'FUNCTION_NOT_ALLOWED'
  | 'SET_RETURNING_FUNCTION_NOT_ALLOWED'
  | 'VALUE_KEYWORD_NOT_ALLOWED'
  | 'AST_COMPLEXITY_EXCEEDED'
  | 'INVALID_LIMIT';

export type SqlValidationResult =
  | {
      ok: true;
      sql: string;
      countSql: string;
      appliedLimit: number;
      limitRewritten: boolean;
    }
  | { ok: false; reason: string; code: SqlValidationFailureCode };

function fail(code: SqlValidationFailureCode, reason: string): SqlValidationResult {
  return { ok: false, code, reason };
}

/**
 * Lexical scanner that detects SQL line (`--`) and block (`/*`) comments
 * outside single-quoted strings, E'...' escaped strings, double-quoted
 * identifiers, and PostgreSQL dollar-quoted strings (`$tag$...$tag$`).
 */
export function hasSqlCommentsOutsideLiterals(sql: string): boolean {
  let i = 0;
  const len = sql.length;

  while (i < len) {
    const ch = sql[i];
    const next = sql[i + 1];

    // E'...' / e'...' PostgreSQL escape string literal
    if ((ch === 'e' || ch === 'E') && next === "'") {
      i += 2;
      while (i < len) {
        if (sql[i] === '\\') {
          i += 2;
          continue;
        }
        if (sql[i] === "'") {
          if (sql[i + 1] === "'") {
            i += 2;
            continue;
          }
          i += 1;
          break;
        }
        i += 1;
      }
      continue;
    }

    // Standard single-quoted string literal ('...' with '' escapes)
    if (ch === "'") {
      i += 1;
      while (i < len) {
        if (sql[i] === "'") {
          if (sql[i + 1] === "'") {
            i += 2;
            continue;
          }
          i += 1;
          break;
        }
        i += 1;
      }
      continue;
    }

    // Double-quoted identifier ("..." with "" escapes)
    if (ch === '"') {
      i += 1;
      while (i < len) {
        if (sql[i] === '"') {
          if (sql[i + 1] === '"') {
            i += 2;
            continue;
          }
          i += 1;
          break;
        }
        i += 1;
      }
      continue;
    }

    // Dollar-quoted string ($tag$...$tag$ or $$...$$)
    if (ch === '$') {
      const rest = sql.slice(i);
      const tagMatch = /^\$([A-Za-z_][A-Za-z0-9_]*)?\$/.exec(rest);
      if (tagMatch) {
        const tag = tagMatch[0];
        const endIdx = sql.indexOf(tag, i + tag.length);
        if (endIdx === -1) {
          // Unclosed dollar-quoted string; let parser fail cleanly
          return false;
        }
        i = endIdx + tag.length;
        continue;
      }
    }

    // Line comment outside any literal/identifier
    if (ch === '-' && next === '-') {
      return true;
    }

    // Block comment outside any literal/identifier
    if (ch === '/' && next === '*') {
      return true;
    }

    i += 1;
  }

  return false;
}

class ValidationAbort extends Error {
  constructor(
    public readonly code: SqlValidationFailureCode,
    message: string,
  ) {
    super(message);
  }
}

interface WalkContext {
  nodeCount: number;
  cteAliases: Set<string>;
}

function trackNode(ctx: WalkContext, depth: number): void {
  if (depth > MAX_AST_DEPTH) {
    throw new ValidationAbort(
      'AST_COMPLEXITY_EXCEEDED',
      `Query AST exceeds maximum nesting depth of ${MAX_AST_DEPTH}.`,
    );
  }
  ctx.nodeCount += 1;
  if (ctx.nodeCount > MAX_AST_NODES) {
    throw new ValidationAbort(
      'AST_COMPLEXITY_EXCEEDED',
      `Query AST exceeds maximum node count of ${MAX_AST_NODES}.`,
    );
  }
}

function validateOrderByList(
  orderBy: OrderByStatement[] | null | undefined,
  ctx: WalkContext,
  depth: number,
): void {
  if (!orderBy) return;
  for (const item of orderBy) {
    validateExpr(item.by, ctx, depth + 1);
  }
}

function validateExpr(expr: Expr | null | undefined, ctx: WalkContext, depth: number): void {
  if (!expr) return;
  trackNode(ctx, depth);

  switch (expr.type) {
    case 'ref':
      if (expr.table?.schema) {
        throw new ValidationAbort(
          'SCHEMA_NOT_ALLOWED',
          `Schema-qualified reference "${expr.table.schema}" is not allowed.`,
        );
      }
      return;

    case 'integer':
    case 'numeric':
    case 'string':
    case 'boolean':
    case 'null':
    case 'default':
    case 'constant':
    case 'parameter':
      return;

    case 'keyword': {
      const kw = expr.keyword.toLowerCase();
      if (!ALLOWED_VALUE_KEYWORDS.has(kw)) {
        throw new ValidationAbort(
          'VALUE_KEYWORD_NOT_ALLOWED',
          `SQL keyword "${expr.keyword}" is not allowed.`,
        );
      }
      return;
    }

    case 'unary':
      if (expr.opSchema) {
        throw new ValidationAbort(
          'SCHEMA_NOT_ALLOWED',
          `Schema-qualified operator "${expr.opSchema}" is not allowed.`,
        );
      }
      validateExpr(expr.operand, ctx, depth + 1);
      return;

    case 'binary':
      if (expr.opSchema) {
        throw new ValidationAbort(
          'SCHEMA_NOT_ALLOWED',
          `Schema-qualified operator "${expr.opSchema}" is not allowed.`,
        );
      }
      validateExpr(expr.left, ctx, depth + 1);
      validateExpr(expr.right, ctx, depth + 1);
      return;

    case 'ternary':
      validateExpr(expr.value, ctx, depth + 1);
      validateExpr(expr.lo, ctx, depth + 1);
      validateExpr(expr.hi, ctx, depth + 1);
      return;

    case 'cast':
      if (!expr.to.kind && expr.to.schema) {
        throw new ValidationAbort(
          'SCHEMA_NOT_ALLOWED',
          `Schema-qualified type "${expr.to.schema}" is not allowed.`,
        );
      }
      validateExpr(expr.operand, ctx, depth + 1);
      return;

    case 'case':
      validateExpr(expr.value, ctx, depth + 1);
      for (const w of expr.whens) {
        validateExpr(w.when, ctx, depth + 1);
        validateExpr(w.value, ctx, depth + 1);
      }
      validateExpr(expr.else, ctx, depth + 1);
      return;

    case 'extract':
      validateExpr(expr.from, ctx, depth + 1);
      return;

    case 'substring':
      validateExpr(expr.value, ctx, depth + 1);
      validateExpr(expr.from, ctx, depth + 1);
      validateExpr(expr.for, ctx, depth + 1);
      return;

    case 'overlay':
      validateExpr(expr.value, ctx, depth + 1);
      validateExpr(expr.placing, ctx, depth + 1);
      validateExpr(expr.from, ctx, depth + 1);
      validateExpr(expr.for, ctx, depth + 1);
      return;

    case 'list':
    case 'array':
      for (const item of expr.expressions) {
        validateExpr(item, ctx, depth + 1);
      }
      return;

    case 'arrayIndex':
      validateExpr(expr.array, ctx, depth + 1);
      validateExpr(expr.index, ctx, depth + 1);
      return;

    case 'member':
      validateExpr(expr.operand, ctx, depth + 1);
      return;

    case 'array select':
      validateSelectStatement(expr.select, ctx, depth + 1);
      return;

    case 'call': {
      if (expr.function.schema) {
        throw new ValidationAbort(
          'SCHEMA_NOT_ALLOWED',
          `Schema-qualified function "${expr.function.schema}.${expr.function.name}" is not allowed.`,
        );
      }
      const fnName = expr.function.name.trim().toLowerCase();
      if (!ALLOWED_FUNCTIONS.has(fnName)) {
        throw new ValidationAbort(
          'FUNCTION_NOT_ALLOWED',
          `Function "${expr.function.name}" is not in the allowlist.`,
        );
      }
      for (const arg of expr.args) {
        validateExpr(arg, ctx, depth + 1);
      }
      validateExpr(expr.filter, ctx, depth + 1);
      validateOrderByList(expr.orderBy, ctx, depth + 1);
      if (expr.withinGroup) {
        validateOrderByList([expr.withinGroup], ctx, depth + 1);
      }
      if (expr.over) {
        for (const p of expr.over.partitionBy ?? []) {
          validateExpr(p, ctx, depth + 1);
        }
        validateOrderByList(expr.over.orderBy, ctx, depth + 1);
      }
      return;
    }

    case 'select':
    case 'union':
    case 'union all':
    case 'with':
    case 'with recursive':
    case 'values':
      validateSelectStatement(expr, ctx, depth + 1);
      return;
  }
}

function validateFrom(from: From, ctx: WalkContext, depth: number): void {
  trackNode(ctx, depth);

  if (from.type === 'table') {
    if (from.name.schema) {
      throw new ValidationAbort(
        'SCHEMA_NOT_ALLOWED',
        `Schema-qualified table "${from.name.schema}.${from.name.name}" is not allowed.`,
      );
    }
    const tableName = from.name.name.trim().toLowerCase();
    if (!ALLOWED_TABLES.has(tableName) && !ctx.cteAliases.has(tableName)) {
      throw new ValidationAbort(
        'TABLE_NOT_ALLOWED',
        `Table "${from.name.name}" is not in the allowlist.`,
      );
    }
    // Canonicalize unquoted lowercase name for allowed base tables so quoted case tricks can't slip through
    if (ALLOWED_TABLES.has(tableName)) {
      from.name.name = tableName;
    }
    if (from.join?.on) {
      validateExpr(from.join.on, ctx, depth + 1);
    }
    return;
  }

  if (from.type === 'statement') {
    validateSelectStatement(from.statement, ctx, depth + 1);
    if (from.join?.on) {
      validateExpr(from.join.on, ctx, depth + 1);
    }
    return;
  }

  // FromCall: set-returning functions in FROM clause (e.g. generate_series, unnest, etc.)
  throw new ValidationAbort(
    'SET_RETURNING_FUNCTION_NOT_ALLOWED',
    `Set-returning function "${from.function.name}" in FROM clause is not allowed.`,
  );
}

function validateSelectFromStatement(
  stmt: SelectFromStatement,
  ctx: WalkContext,
  depth: number,
): void {
  if (stmt.for) {
    throw new ValidationAbort(
      'LOCKING_CLAUSE_NOT_ALLOWED',
      `Row locking clause (FOR ${stmt.for.type.toUpperCase()}) is not allowed.`,
    );
  }

  for (const col of stmt.columns ?? []) {
    validateExpr(col.expr, ctx, depth + 1);
  }
  for (const from of stmt.from ?? []) {
    validateFrom(from, ctx, depth + 1);
  }
  validateExpr(stmt.where, ctx, depth + 1);
  for (const g of stmt.groupBy ?? []) {
    validateExpr(g, ctx, depth + 1);
  }
  validateExpr(stmt.having, ctx, depth + 1);
  if (Array.isArray(stmt.distinct)) {
    for (const d of stmt.distinct) {
      validateExpr(d, ctx, depth + 1);
    }
  }
  validateOrderByList(stmt.orderBy, ctx, depth + 1);

  if (stmt.limit?.limit) {
    validateExpr(stmt.limit.limit, ctx, depth + 1);
  }
  if (stmt.limit?.offset) {
    validateExpr(stmt.limit.offset, ctx, depth + 1);
  }
}

function validateWithBinding(
  stmt: WithStatementBinding,
  ctx: WalkContext,
  depth: number,
): asserts stmt is SelectStatement {
  if (stmt.type === 'insert' || stmt.type === 'update' || stmt.type === 'delete') {
    throw new ValidationAbort(
      'STATEMENT_NOT_ALLOWED',
      `Data-modifying CTE (${stmt.type.toUpperCase()}) is not allowed.`,
    );
  }
  validateSelectStatement(stmt, ctx, depth);
}

function validateWithStatement(stmt: WithStatement, ctx: WalkContext, depth: number): void {
  const scopedAliases = new Set(ctx.cteAliases);
  for (const binding of stmt.bind) {
    const childCtx: WalkContext = {
      nodeCount: ctx.nodeCount,
      cteAliases: new Set(scopedAliases),
    };
    validateWithBinding(binding.statement, childCtx, depth + 1);
    ctx.nodeCount = childCtx.nodeCount;
    scopedAliases.add(binding.alias.name.trim().toLowerCase());
  }

  const inCtx: WalkContext = {
    nodeCount: ctx.nodeCount,
    cteAliases: scopedAliases,
  };
  validateWithBinding(stmt.in, inCtx, depth + 1);
  ctx.nodeCount = inCtx.nodeCount;
}

function validateWithRecursiveStatement(
  stmt: WithRecursiveStatement,
  ctx: WalkContext,
  depth: number,
): void {
  const scopedAliases = new Set(ctx.cteAliases);
  scopedAliases.add(stmt.alias.name.trim().toLowerCase());

  const childCtx: WalkContext = {
    nodeCount: ctx.nodeCount,
    cteAliases: scopedAliases,
  };
  validateSelectStatement(stmt.bind, childCtx, depth + 1);
  validateWithBinding(stmt.in, childCtx, depth + 1);
  ctx.nodeCount = childCtx.nodeCount;
}

function validateSelectStatement(stmt: SelectStatement, ctx: WalkContext, depth: number): void {
  trackNode(ctx, depth);

  switch (stmt.type) {
    case 'select':
      validateSelectFromStatement(stmt, ctx, depth);
      return;
    case 'union':
    case 'union all':
      validateUnionStatement(stmt, ctx, depth);
      return;
    case 'with':
      validateWithStatement(stmt, ctx, depth);
      return;
    case 'with recursive':
      validateWithRecursiveStatement(stmt, ctx, depth);
      return;
    case 'values':
      for (const row of stmt.values) {
        for (const expr of row) {
          validateExpr(expr, ctx, depth + 1);
        }
      }
      return;
  }
}

function validateUnionStatement(stmt: SelectFromUnion, ctx: WalkContext, depth: number): void {
  validateSelectStatement(stmt.left, ctx, depth + 1);
  validateSelectStatement(stmt.right, ctx, depth + 1);
}

function cloneWithoutTopLevelLimitAndOrder(stmt: Statement): Statement {
  if (stmt.type === 'with') {
    return {
      ...stmt,
      in: cloneWithoutTopLevelLimitAndOrder(stmt.in) as WithStatementBinding,
    };
  }
  if (stmt.type === 'with recursive') {
    return {
      ...stmt,
      in: cloneWithoutTopLevelLimitAndOrder(stmt.in) as WithStatementBinding,
    };
  }
  if (stmt.type === 'select') {
    const rest = { ...stmt };
    delete rest.limit;
    delete rest.orderBy;
    return rest;
  }
  return stmt;
}

/**
 * Enforces a top-level LIMIT <= 500. Returns true if LIMIT was missing or rewritten.
 * For UNION queries, wraps in a bounded outer SELECT only if needed when serializing.
 */
function enforceTopLevelLimit(stmt: Statement): {
  limitRewritten: boolean;
  wrapUnion: boolean;
  appliedLimit: number;
} {
  if (stmt.type === 'with' || stmt.type === 'with recursive') {
    return enforceTopLevelLimit(stmt.in);
  }

  if (stmt.type === 'union' || stmt.type === 'union all') {
    return { limitRewritten: true, wrapUnion: true, appliedLimit: MAX_ROW_LIMIT };
  }

  if (stmt.type !== 'select') {
    throw new ValidationAbort('STATEMENT_NOT_ALLOWED', 'Only SELECT queries are allowed.');
  }

  if (!stmt.limit || !stmt.limit.limit) {
    stmt.limit = {
      ...(stmt.limit ?? {}),
      limit: { type: 'integer', value: MAX_ROW_LIMIT },
    };
    return { limitRewritten: true, wrapUnion: false, appliedLimit: MAX_ROW_LIMIT };
  }

  const limitExpr = stmt.limit.limit;
  if (limitExpr.type !== 'integer' && limitExpr.type !== 'numeric') {
    throw new ValidationAbort('INVALID_LIMIT', 'LIMIT must be a positive integer literal.');
  }

  if (!Number.isInteger(limitExpr.value) || limitExpr.value <= 0) {
    throw new ValidationAbort('INVALID_LIMIT', 'LIMIT must be a positive integer.');
  }

  if (limitExpr.value > MAX_ROW_LIMIT) {
    stmt.limit.limit = { type: 'integer', value: MAX_ROW_LIMIT };
    return { limitRewritten: true, wrapUnion: false, appliedLimit: MAX_ROW_LIMIT };
  }

  return { limitRewritten: false, wrapUnion: false, appliedLimit: limitExpr.value };
}

/**
 * Parses, validates, and rewrites a SQL string using pgsql-ast-parser.
 * Returns the serialized AST SQL on success so the caller executes exactly what was validated.
 */
export function validateSql(rawSql: string): SqlValidationResult {
  if (typeof rawSql !== 'string') {
    return fail('EMPTY_SQL', 'SQL must be a non-empty string.');
  }

  const trimmed = rawSql.trim();
  if (!trimmed) {
    return fail('EMPTY_SQL', 'SQL cannot be empty.');
  }

  if (trimmed.length > MAX_SQL_LENGTH) {
    return fail('SQL_TOO_LONG', `SQL exceeds maximum length of ${MAX_SQL_LENGTH} characters.`);
  }

  if (hasSqlCommentsOutsideLiterals(trimmed)) {
    return fail('COMMENTS_NOT_ALLOWED', 'SQL comments (-- or /* */) are not allowed.');
  }

  let statements: Statement[];
  try {
    statements = parse(trimmed);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unable to parse SQL statement.';
    return fail('PARSE_ERROR', message);
  }

  if (statements.length !== 1) {
    return fail('MULTIPLE_STATEMENTS', 'Exactly one SQL statement is required.');
  }

  const stmt = statements[0];
  if (!stmt) {
    return fail('EMPTY_SQL', 'No SQL statement found.');
  }

  if (
    stmt.type !== 'select' &&
    stmt.type !== 'union' &&
    stmt.type !== 'union all' &&
    stmt.type !== 'with' &&
    stmt.type !== 'with recursive'
  ) {
    return fail('STATEMENT_NOT_ALLOWED', `Statement type "${stmt.type}" is not allowed.`);
  }

  const ctx: WalkContext = {
    nodeCount: 0,
    cteAliases: new Set<string>(),
  };

  try {
    validateSelectStatement(stmt, ctx, 1);
    const unboundedStmt = cloneWithoutTopLevelLimitAndOrder(stmt);
    const unboundedSql = toSql.statement(unboundedStmt);
    const countSql = `SELECT COUNT(*)::int AS total_count FROM (${unboundedSql}) AS _count_subquery`;

    const { limitRewritten, wrapUnion, appliedLimit } = enforceTopLevelLimit(stmt);
    const serialized = toSql.statement(stmt);
    const finalSql = wrapUnion
      ? `SELECT * FROM (${serialized}) AS _bounded LIMIT ${MAX_ROW_LIMIT}`
      : serialized;

    return {
      ok: true,
      sql: finalSql,
      countSql,
      appliedLimit,
      limitRewritten,
    };
  } catch (error: unknown) {
    if (error instanceof ValidationAbort) {
      return fail(error.code, error.message);
    }
    const message = error instanceof Error ? error.message : 'SQL validation failed.';
    return fail('PARSE_ERROR', message);
  }
}
