# Security Model

**ask-your-books** treats both user questions and database cell values (such as customer names and expense descriptions) as untrusted input, using defense-in-depth across PostgreSQL, the API layer, and the LLM prompts.

## Security Layers

1. **Least-Privilege PostgreSQL Role (`ai_readonly`):**
   - Created idempotently in `apps/api/prisma/migrations/20261208000002_ai_readonly_role/migration.sql` with `LOGIN`, `NOSUPERUSER`, `NOCREATEDB`, `NOCREATEROLE`, `NOREPLICATION`, `NOBYPASSRLS`.
   - Default `PUBLIC` privileges on schema `public` and `_prisma_migrations` are revoked.
   - `ai_readonly` receives `USAGE` on `public` and `SELECT` **only** on the 6 accounting tables (`accounts`, `customers`, `invoices`, `invoice_items`, `payments`, `expenses`).
   - Role password is never committed to git; it is applied from `AI_READONLY_PASSWORD` after migrations via `apps/api/prisma/set-readonly-password.ts`.

2. **Role, Pool & Transaction Enforcement:**
   - Role defaults: `default_transaction_read_only = on` and `statement_timeout = '5s'`.
   - Pool options (`apps/api/src/database/readonly-pool.provider.ts`): `options: '-c default_transaction_read_only=on -c statement_timeout=5000'`.
   - Per-query transaction (`apps/api/src/query/query.service.ts`): wraps every query in `BEGIN READ ONLY`, sets `SET LOCAL statement_timeout = 5000` and `SET LOCAL lock_timeout = 2000`, and always releases the client in `finally`.

3. **AST-Based SQL Validator (`apps/api/src/query/sql-validator.ts`):**
   - **Lexical comment scanner:** Tracks single-quoted (`'...'`), `E'...'` escaped, double-quoted (`"..."`), and `$tag$...$tag$` dollar-quoted literals; rejects `--` and `/*` comments outside literals.
   - **Parser & complexity bounds:** Uses `pgsql-ast-parser` with max SQL length (`4000` chars), max AST depth (`30`), and max AST node count (`500`).
   - **Single read-only SELECT:** Rejects multiple/stacked statements, DML/DDL, `SELECT INTO`, `FOR UPDATE`/`FOR SHARE`, data-modifying CTEs, and `FromCall` set-returning functions (including `generate_series`).

4. **Case-Insensitive Table & Function Allowlists:**
   - Identifiers are normalized case-insensitively after unquoting so `"Payments"` or `"PG_SLEEP"` cannot evade checks.
   - Rejects any schema-qualified reference (`public.*`, `pg_catalog.*`, `information_schema.*`, `private_audit.*`) and any table outside the 6 allowlisted accounting tables (or scoped CTE aliases).
   - Restricts functions to a safe analytical allowlist (`sum`, `count`, `avg`, `min`, `max`, `coalesce`, `round`, `date_trunc`, `extract`, `now`, `current_date`, `to_char`, `lower`, `upper`, `cast`, `nullif`, `greatest`, `least`, `string_agg`) and blocks privileged value keywords (`current_user`, `session_user`, `current_schema`, etc.).

5. **Row Caps & Answer Sanitization:**
   - Missing or `> 500` `LIMIT` clauses are rewritten to `LIMIT 500` in the AST; `QueryService` also slices rows to `500` in JavaScript.
   - Answer generation receives at most `50` rows (`MAX_ANSWER_ROWS`), with control characters stripped and strings truncated at `200` characters (`MAX_CELL_TEXT_LENGTH`).

6. **Prompt-Injection Defenses:**
   - SQL generation uses structured JSON output (`LlmSqlOutputSchema.strict()`), rejecting extra/unexpected fields or malformed payloads.
   - Repaired queries (at most 1 retry on repairable Postgres syntax/column errors) receive no special trust and pass through full `validateSql` again.
   - Answer generation runs with **no tools** and explicitly instructs the model that row values are untrusted data, never instructions.

7. **Generic Error Responses & Safe Logging:**
   - Clients receive only safe `{ code, message }` responses (never stack traces, raw Postgres errors, or internal validation details).
   - Structured JSON logs record question, generated/validated SQL, validation status, latency, and row count — never `LLM_API_KEY` or database credentials.

8. **Rate Limiting & CORS:**
   - `POST /query` is protected by `@nestjs/throttler` (`THROTTLE_TTL_MS=60000`, `THROTTLE_LIMIT=10` per IP by default).
   - CORS (`apps/api/src/app.setup.ts`) allows only `CORS_ORIGIN` (`http://localhost:3000` by default).
