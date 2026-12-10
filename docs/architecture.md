# Architecture

**ask-your-books** is a TypeScript monorepo (`pnpm` workspaces) with three packages:

- `apps/web` — Next.js App Router + Tailwind CSS + Recharts answer-first frontend
- `apps/api` — NestJS backend handling LLM orchestration, AST SQL validation, and read-only PostgreSQL execution
- `packages/shared` — Shared TypeScript request, response, chart, and error types (`@ask-your-books/shared`)

## Query Pipeline

```mermaid
flowchart TD
  U["User Question (apps/web)"] --> I["Input Checks & Rate Limit (trim, <=300 chars, ThrottlerGuard)"]
  I --> L1["LLM SQL Generation (OpenAI-compatible SDK, temperature 0, JSON schema/object)"]
  L1 --> Z["Strict Zod Schema Check (LlmSqlOutputSchema)"]
  Z -->|"sql: null"| R422["422 UNANSWERABLE_QUESTION"]
  Z --> V["AST SQL Validator (pgsql-ast-parser, allowlists, no comments, LIMIT <= 500)"]
  V -->|Rejected| R400["400 QUERY_NOT_ALLOWED"]
  V -->|Validated AST SQL| DB["Read-Only Execution (ai_readonly pool, BEGIN READ ONLY, timeouts, 500 cap)"]
  DB -->|"Repairable PG error (max 1 retry)"| REP["LLM Repair -> Re-validate AST"]
  REP --> DB
  DB --> CNT["Optional COUNT(*) check if rows hit applied LIMIT"]
  CNT --> L2["LLM Answer Summary (no tools, <=50 sanitized rows, untrusted-data prompt)"]
  CNT --> CH["Server Chart Selector (stat / line / pie <=8 / bar / table fallback)"]
  L2 --> RES["JSON Response -> Answer, Chart, Table, Show Query, Footer"]
  CH --> RES
```

## Key Architectural Decisions

1. **Dual PostgreSQL Connections (`apps/api/src/database`):**
   - `PrismaService` (`DATABASE_URL`) is used exclusively for migrations, deterministic seeding, and health checks.
   - `AI_READONLY_POOL` (`AI_READONLY_DATABASE_URL`) is a raw `pg.Pool` running all AI-generated queries as `ai_readonly`.
2. **Execute Only AST-Serialized SQL:**
   - The database never executes raw text from the LLM. `validateSql` parses the query into an AST, validates every node recursively, rewrites `LIMIT` to `<= 500`, and serializes the sanitized AST back via `toSql.statement`.
3. **Server-Side Chart Verification:**
   - The LLM provides a `chart_type` hint (`bar`, `line`, `pie`, `stat`, `table`), and `selectChart` verifies it against actual columns and row counts (e.g., 1-row results become `stat` or `table`, never `bar`/`pie`; `line` requires ordered/date x-axis values; `pie` > 8 categories falls back to `bar`).
4. **Answer-First UI (`apps/web`):**
   - Renders the plain-English answer first, followed by the Recharts visualization, formatted INR/date table, optional truncation banner, collapsed _"Show query"_ toggle (SQL + explanation), and read-only footer.
