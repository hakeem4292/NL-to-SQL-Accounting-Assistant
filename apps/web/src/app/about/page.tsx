import {
  ArrowLeft,
  ArrowRight,
  Check,
  Database,
  Lock,
  ShieldCheck,
  Terminal,
} from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'About — Ask Your Books',
  description:
    'Why Ask Your Books was built to replace manual accounting report hunting with fast, read-only natural-language SQL analytics.',
};

const WORKFLOW_PROBLEMS = [
  {
    problem: 'Jumping across report screens',
    detail:
      'Answering one cross-table question meant opening customers, invoices, payments, and expense logs separately.',
    solution: 'One plain-English question joins all 6 accounting tables automatically.',
  },
  {
    problem: 'Exporting data just to calculate totals',
    detail:
      'Comparing 6 months of revenue vs. expenses or checking month-over-month spikes required manual spreadsheets.',
    solution: 'PostgreSQL computes totals, growth, and INR formatting directly in milliseconds.',
  },
  {
    problem: 'Waiting on custom reports or SQL',
    detail:
      'Even simple ad-hoc checks slowed down daily reviews when a dedicated report view did not exist.',
    solution: 'Instant KPI cards, charts, CSV export, and inspectable SQL—without touching raw DBs.',
  },
] as const;

const PIPELINE_STEPS = [
  {
    num: '1',
    title: 'Validate input & rate limit',
    text: 'Enforces the 300-character cap and per-IP throttling before any model call.',
  },
  {
    num: '2',
    title: 'Generate structured SQL',
    text: 'An OpenAI-compatible model outputs strict JSON validated by Zod (no free-form SQL text).',
  },
  {
    num: '3',
    title: 'Parse & verify AST',
    text: 'pgsql-ast-parser blocks comments, DDL/DML, set-returning functions, and unapproved tables or functions.',
  },
  {
    num: '4',
    title: 'Execute on ai_readonly',
    text: 'Runs inside BEGIN READ ONLY with a 5-second timeout, 500-row cap, and at most one repair retry.',
  },
  {
    num: '5',
    title: 'Verify chart & summarize safely',
    text: 'Server checks the chart against returned columns, then summarizes up to 50 sanitized rows with no tools.',
  },
] as const;

const SECURITY_GUARDS = [
  'Least-privilege PostgreSQL role (ai_readonly) with SELECT only on 6 public tables',
  'No access to _prisma_migrations, private schemas, or pg_catalog auth tables',
  'Hostile prompt-injection test rows seeded to verify untrusted-data isolation',
  'Generic { code, message } errors—stack traces and DB credentials are never exposed',
] as const;

const SCHEMA_ROWS = [
  { table: 'accounts', rows: '16', notes: 'Chart of accounts (asset, liability, revenue, expense)' },
  { table: 'customers', rows: '40', notes: 'B2B customer directory and billing contacts' },
  { table: 'invoices', rows: '600', notes: 'Issue/due dates, statuses (draft, sent, paid, overdue), INR totals' },
  { table: 'invoice_items', rows: '1,510', notes: 'Line-item descriptions, quantities, and unit prices' },
  { table: 'payments', rows: '504', notes: 'Recorded INR payments by method (UPI, NEFT, RTGS, etc.)' },
  { table: 'expenses', rows: '800', notes: '12 months of categorized operating expenses by vendor' },
] as const;

const STACK = [
  'Next.js 15',
  'Tailwind CSS v4',
  'Recharts',
  'NestJS 11',
  'Prisma + PostgreSQL 16',
  'pgsql-ast-parser',
  'Zod',
] as const;

export default function AboutPage() {
  return (
    <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6 sm:py-10 lg:px-8">
      {/* Top Intro */}
      <header className="border-b border-zinc-200 pb-8 sm:pb-10 dark:border-zinc-800">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 transition hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back to Dashboard</span>
          </Link>
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Read-only PostgreSQL · INR Ledger</span>
          </span>
        </div>

        <h1 className="mt-5 max-w-3xl text-2xl font-bold tracking-tight text-zinc-900 sm:mt-6 sm:text-4xl dark:text-zinc-50">
          Built to stop hunting through accounting reports.
        </h1>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-zinc-600 sm:mt-4 sm:text-base dark:text-zinc-300">
          Ask Your Books turns plain-English financial questions into AST-validated PostgreSQL
          queries, live charts, and INR tables—so you get answers in seconds instead of exporting
          spreadsheets.
        </p>

        {/* Concrete Example Preview */}
        <div className="mt-8 overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-xs dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200/80 bg-zinc-50/80 px-4 py-2.5 dark:border-zinc-800 dark:bg-zinc-950/60">
            <div className="flex min-w-0 items-center gap-2 text-xs text-zinc-600 dark:text-zinc-300">
              <Terminal
                className="h-3.5 w-3.5 shrink-0 text-indigo-600 dark:text-indigo-400"
                aria-hidden="true"
              />
              <span className="shrink-0 font-medium">Example flow:</span>
              <span className="text-zinc-900 dark:text-zinc-100">
                &ldquo;Compare revenue and expenses for the last 6 months&rdquo;
              </span>
            </div>
            <Link
              href="/"
              className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-500 dark:text-indigo-400"
            >
              <span>Try it live</span>
              <ArrowRight className="h-3 w-3" aria-hidden="true" />
            </Link>
          </div>
          <div className="grid grid-cols-1 divide-y divide-zinc-200/80 md:grid-cols-12 md:divide-x md:divide-y-0 dark:divide-zinc-800">
            <div className="min-w-0 p-4 md:col-span-7">
              <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
                Validated SQL Output
              </p>
              <pre className="whitespace-pre-wrap break-words font-mono text-[11px] leading-relaxed text-zinc-700 dark:text-zinc-300">
                <code>{`WITH rev AS (SELECT date_trunc('month', paid_at)::date AS m, SUM(amount) AS revenue ...),
     exp AS (SELECT date_trunc('month', expense_date)::date AS m, SUM(amount) AS expense ...)
SELECT to_char(COALESCE(rev.m, exp.m), 'YYYY-MM') AS month,
       ROUND(COALESCE(rev.revenue, 0), 2) AS revenue,
       ROUND(COALESCE(exp.expense, 0), 2) AS expense
FROM rev FULL OUTER JOIN exp ON rev.m = exp.m ORDER BY month ASC`}</code>
              </pre>
            </div>
            <div className="flex min-w-0 flex-col justify-center gap-2 bg-zinc-50/40 p-4 md:col-span-5 dark:bg-zinc-950/30">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
                Dashboard Output
              </p>
              <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                Plain-English summary + KPI totals + 6-month multi-series line chart + CSV-ready
                INR table.
              </p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Executed on <code className="font-mono">ai_readonly</code> inside{' '}
                <code className="font-mono">BEGIN READ ONLY</code>.
              </p>
            </div>
          </div>
        </div>
      </header>

      {/* Motivation: Asymmetric Story + Clean Hairline List */}
      <section className="grid grid-cols-1 gap-6 border-b border-zinc-200 py-8 sm:gap-8 sm:py-10 lg:grid-cols-12 dark:border-zinc-800">
        <div className="min-w-0 lg:col-span-4">
          <h2 className="text-lg font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
            Why I built this
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
            While building my accounting software project, the hardest part wasn&apos;t storing the
            records—it was getting fast answers out of them. Finding the exact slice of data and
            running calculations across invoices, payments, and expenses took too many clicks and
            too much waiting.
          </p>
          <p className="mt-3 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
            Ask Your Books removes that friction while keeping the database strictly locked down.
          </p>
        </div>

        <div className="min-w-0 divide-y divide-zinc-200 rounded-2xl border border-zinc-200 bg-white lg:col-span-8 dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
          {WORKFLOW_PROBLEMS.map((item) => (
            <div key={item.problem} className="p-5">
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                {item.problem}
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                {item.detail}
              </p>
              <p className="mt-2.5 flex items-start gap-2 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                <Check className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{item.solution}</span>
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Pipeline & Security Side-by-Side */}
      <section className="grid grid-cols-1 gap-8 border-b border-zinc-200 py-8 sm:py-10 lg:grid-cols-12 lg:gap-10 dark:border-zinc-800">
        <div className="min-w-0 lg:col-span-7">
          <h2 className="text-lg font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
            How a question is processed
          </h2>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
            The database never executes raw LLM output—only AST-serialized SELECT queries.
          </p>

          <ol className="mt-6 space-y-5">
            {PIPELINE_STEPS.map((step) => (
              <li key={step.num} className="flex gap-4">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-indigo-200 bg-indigo-50 font-mono text-xs font-bold text-indigo-700 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300">
                  {step.num}
                </span>
                <div>
                  <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                    {step.title}
                  </h3>
                  <p className="mt-0.5 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                    {step.text}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </div>

        <aside className="min-w-0 lg:col-span-5">
          <div className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
            <div className="flex items-center gap-2">
              <Lock className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              <h2 className="text-sm font-bold text-zinc-900 dark:text-zinc-50">
                Guardrails &amp; Isolation
              </h2>
            </div>
            <ul className="mt-4 space-y-3">
              {SECURITY_GUARDS.map((guard) => (
                <li
                  key={guard}
                  className="flex items-start gap-2.5 text-xs leading-relaxed text-zinc-600 dark:text-zinc-300"
                >
                  <Check
                    className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"
                    aria-hidden="true"
                  />
                  <span>{guard}</span>
                </li>
              ))}
            </ul>
          </div>
        </aside>
      </section>

      {/* Ledger Data Table (fits the accounting domain cleanly) */}
      <section className="py-8 sm:py-10">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div className="flex items-center gap-2">
            <Database className="h-4 w-4 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
            <h2 className="text-lg font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
              Queryable Accounting Schema
            </h2>
          </div>
          <span className="text-xs text-zinc-500 dark:text-zinc-400">
            12 months of seeded INR data across 6 public tables
          </span>
        </div>

        <div className="mt-4 min-w-0 overflow-x-auto rounded-2xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
          <table className="min-w-full divide-y divide-zinc-200 text-sm dark:divide-zinc-800">
            <thead className="bg-zinc-50/80 dark:bg-zinc-950/50">
              <tr>
                <th className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  Table
                </th>
                <th className="px-4 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  Records
                </th>
                <th className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  Contents
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/80">
              {SCHEMA_ROWS.map((row) => (
                <tr key={row.table}>
                  <td className="whitespace-nowrap px-4 py-2.5 font-mono text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                    {row.table}
                  </td>
                  <td className="whitespace-nowrap px-4 py-2.5 text-right text-xs font-medium text-zinc-700 tabular-nums dark:text-zinc-300">
                    {row.rows}
                  </td>
                  <td className="px-4 py-2.5 text-xs text-zinc-600 dark:text-zinc-400">
                    {row.notes}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Quiet Footer */}
      <footer className="flex flex-col items-start justify-between gap-4 border-t border-zinc-200 pt-6 sm:flex-row sm:items-center dark:border-zinc-800">
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          Built with {STACK.join(' · ')}
        </p>
        <Link
          href="/"
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-indigo-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 sm:w-auto sm:py-2 sm:text-sm"
        >
          <span>Open Live Dashboard</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </footer>
    </main>
  );
}
