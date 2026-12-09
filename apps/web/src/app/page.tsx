export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col justify-center px-6 py-16">
      <span className="text-xs font-semibold uppercase tracking-widest text-zinc-500">
        Phase 1 Skeleton
      </span>
      <h1 className="mt-2 text-3xl font-bold tracking-tight text-zinc-900">Ask Your Books</h1>
      <p className="mt-3 text-base text-zinc-600">
        Natural-language-to-SQL assistant for accounting data. Database schema, read-only PostgreSQL
        role, and API health endpoint are configured.
      </p>
    </main>
  );
}
