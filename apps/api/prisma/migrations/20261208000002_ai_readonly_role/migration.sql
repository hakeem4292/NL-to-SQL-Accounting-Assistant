-- Create ai_readonly role idempotently without a hardcoded password.
-- Password is set from AI_READONLY_PASSWORD after migration via set-readonly-password.ts.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ai_readonly') THEN
    CREATE ROLE ai_readonly WITH
      LOGIN
      NOSUPERUSER
      NOCREATEDB
      NOCREATEROLE
      NOREPLICATION
      NOBYPASSRLS;
  END IF;
END
$$;

-- Revoke default privileges on public schema and its objects from PUBLIC
REVOKE ALL ON SCHEMA public FROM PUBLIC;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC;

-- Explicitly clear privileges for ai_readonly before granting least-privilege SELECT
REVOKE ALL ON SCHEMA public FROM ai_readonly;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM ai_readonly;

DO $$
BEGIN
  IF to_regclass('public._prisma_migrations') IS NOT NULL THEN
    REVOKE ALL ON TABLE "_prisma_migrations" FROM PUBLIC, ai_readonly;
  END IF;
END
$$;

-- Grant read-only schema usage and SELECT on the 6 accounting tables only
GRANT USAGE ON SCHEMA public TO ai_readonly;
GRANT SELECT ON TABLE
  "accounts",
  "customers",
  "invoices",
  "invoice_items",
  "payments",
  "expenses"
TO ai_readonly;

-- Enforce read-only transactions and 5-second statement timeout at the role level
ALTER ROLE ai_readonly SET default_transaction_read_only = on;
ALTER ROLE ai_readonly SET statement_timeout = '5s';
