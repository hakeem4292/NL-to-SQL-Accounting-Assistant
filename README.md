# ask-your-books

Natural-language-to-SQL assistant for accounting data (Phase 1: project setup, PostgreSQL schema, read-only database role, deterministic seed data, API skeleton, and web shell).

## Prerequisites

- Node.js 22+
- `pnpm` 10+
- Docker & Docker Compose

## Setup

1. **Create your local environment file** (`.env` is gitignored and must never be committed):

   ```bash
   cp .env.example .env
   ```

   Update `AI_READONLY_PASSWORD` in `.env` if desired (both `DATABASE_URL` and `AI_READONLY_DATABASE_URL` expand variables from `.env`).

2. **Install dependencies:**

   ```bash
   pnpm install
   ```

3. **Start PostgreSQL 16** (exposed on `localhost:5433` by default to avoid conflicting with a local PostgreSQL service on `5432`):

   ```bash
   pnpm db:up
   ```

4. **Run database migrations and configure the `ai_readonly` role password:**

   ```bash
   pnpm db:migrate
   ```

5. **Seed 12 months of deterministic INR accounting data:**

   ```bash
   pnpm db:seed
   ```

6. **Start the development servers (API on `:3001`, Web on `:3000`):**

   ```bash
   pnpm dev
   ```

   Check API health:

   ```bash
   curl http://localhost:3001/health
   ```

## Running Tests

> **Note:** Integration tests in `apps/api/test/readonly-role.spec.ts` connect to the live PostgreSQL container as `ai_readonly` and admin. Make sure `pnpm db:up` and `pnpm db:migrate` have been run before running tests.

```bash
pnpm test
```

Other workspace checks:

```bash
pnpm typecheck
pnpm lint
pnpm build
```

## Architecture Note

- **Monorepo (`pnpm` workspaces):** `apps/api` (NestJS + TypeScript) handles database access and API endpoints; `apps/web` (Next.js App Router + Tailwind CSS) hosts the frontend UI.
- **Dual Database Connections (`apps/api/src/database`):**
  - **Admin (`PrismaService`):** Connects via `DATABASE_URL` for schema migrations, seeding, and administrative operations.
  - **Read-Only (`AI_READONLY_POOL`):** A separate raw `pg.Pool` connecting via `AI_READONLY_DATABASE_URL` as the `ai_readonly` PostgreSQL role.
- **Defense-in-Depth Read-Only Isolation:**
  - The `ai_readonly` role is created idempotently in a SQL migration without a hardcoded password (its password is set from `AI_READONLY_PASSWORD` via `apps/api/prisma/set-readonly-password.ts`).
  - Default `PUBLIC` privileges on schema `public` are revoked; `ai_readonly` receives `USAGE` on `public` and `SELECT` exclusively on `accounts`, `customers`, `invoices`, `invoice_items`, `payments`, and `expenses` (no access to `_prisma_migrations` or other schemas).
  - Both role-level defaults and `pg.Pool` connection options enforce `default_transaction_read_only = on` and a 5-second `statement_timeout`.
