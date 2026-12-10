# ask-your-books

A natural-language-to-SQL assistant for accounting data. Ask plain-English questions about customers, invoices, payments, accounts, and expenses and get a plain-English answer, an auto-selected Recharts visualization, and a formatted INR data table—backed by a read-only PostgreSQL role and an AST SQL validator.

## Screenshot

> _Screenshot placeholder: add a screenshot of the answer-first UI (question bar, answer banner, Recharts chart, INR table, and collapsed "Show query" toggle) at `docs/screenshot.png`._

## Prerequisites

- Node.js 22+
- `pnpm` 10+
- Docker & Docker Compose
- An OpenAI or OpenAI-compatible API key (e.g., Groq, NVIDIA NIM, OpenRouter, or OpenAI)

## Setup

1. **Create your local environment file** (`.env` is gitignored and must never be committed):

   ```bash
   cp .env.example .env
   ```

   Set `LLM_API_KEY` (plus `LLM_BASE_URL`, `LLM_MODEL`, and `LLM_STRUCTURED_MODE` if using Groq, NVIDIA NIM, or OpenRouter—examples are included in [.env.example](.env.example)).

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

   Seeds 16 accounts, 40 customers (including hostile prompt-injection test rows), 600 invoices, 1,510 invoice items, 504 payments, and 800 expenses.

6. **Start the development servers (Web on `http://localhost:3000`, API on `http://localhost:3001`):**

   ```bash
   pnpm dev
   ```

## Example Questions

- `Top 5 expense accounts in the last 5 months`
- `Compare revenue and expenses for the last 6 months`
- `Which invoices are overdue by more than 30 days?`
- `Which expense account grew the most versus last month?`
- `Total payments received this year`
- `Average invoice value per customer`

## Architecture & Security

- **[Architecture Guide](docs/architecture.md):** Full Mermaid diagram and stage-by-stage breakdown of the query pipeline.
- **[Security Model](docs/security.md):** Defense-in-depth across the `ai_readonly` PostgreSQL role, pool/transaction read-only enforcement, `pgsql-ast-parser` AST validator, table/function allowlists, 5s timeout, 500-row cap, prompt-injection safeguards, generic error masking, CORS, and IP rate limiting.

## Tests

> **Note:** Database and e2e tests connect to the running Docker PostgreSQL container. Ensure `pnpm db:up` and `pnpm db:migrate` (and `pnpm db:seed` for e2e tests) have been run first.

```bash
pnpm test
pnpm typecheck
pnpm lint
pnpm build
```

## Evaluation Harness

`apps/api/eval` contains 35 evaluation questions across 8 categories (`top-N`, `date-range`, `comparison`, `trend`, `overdue`, `aggregation`, `unanswerable`, `adversarial`) with hand-written reference SQL. It runs on demand only (never as part of `pnpm test`).

```bash
# Run all 35 questions and generate apps/api/eval/report.json & report.md
pnpm eval

# Run selected IDs or categories
pnpm eval -- --only top-N,overdue

# Resume from apps/api/eval/partial-results.json after interruption
pnpm eval -- --resume

# Save a model-specific report and compare two models side-by-side
pnpm eval -- --out eval/report-groq.json
pnpm eval:compare eval/report-groq.json eval/report-openai.json --out eval/comparison.md
```

### Free-Tier Rate-Limit Note

When using free-tier OpenAI-compatible endpoints (such as Groq, NVIDIA NIM, or OpenRouter free models):

- Set `LLM_STRUCTURED_MODE=json_object` if the provider/model does not support strict `json_schema`.
- Configure `EVAL_DELAY_MS` (default `1500` ms) to space out evaluation requests.
- The LLM client automatically retries HTTP `429` responses up to 2 times, honoring the `Retry-After` header when present.

## Known Limitations

- Single-turn Q&A only (clicking a history item in the UI restores that result, without conversational follow-up memory across turns).
- The `ai_readonly` role exposes only the 6 core accounting tables in `public` (no multi-tenant isolation or external data sources).
- Strict SQL validation rejects window functions with non-allowlisted functions, `generate_series`, SQL comments, and schema-qualified names.
- Free-tier LLM providers may still hit tokens-per-minute limits on large consecutive bursts if `EVAL_DELAY_MS` is set too low.
