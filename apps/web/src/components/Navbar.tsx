'use client';

import { BookOpen, Info, LayoutDashboard, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const NAV_ITEMS = [
  { href: '/', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/about', label: 'About Project', icon: Info },
] as const;

export function Navbar() {
  const pathname = usePathname();

  return (
    <header className="sticky top-0 z-30 border-b border-zinc-200/80 bg-white/85 backdrop-blur-md dark:border-zinc-800/80 dark:bg-zinc-950/85">
      <div className="mx-auto flex max-w-7xl flex-col gap-2.5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-3 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between gap-3">
          <Link
            href="/"
            className="group flex min-w-0 items-center gap-2.5 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 sm:gap-3"
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-sm transition group-hover:scale-105 sm:h-9 sm:w-9">
              <BookOpen className="h-4 w-4 sm:h-4.5 sm:w-4.5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="truncate text-sm font-bold tracking-tight text-zinc-900 sm:text-base dark:text-zinc-50">
                  Ask Your Books
                </span>
                <span className="inline-flex shrink-0 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-700 dark:border-emerald-800/70 dark:bg-emerald-950/60 dark:text-emerald-300">
                  Live
                </span>
              </div>
              <p className="hidden text-xs text-zinc-500 sm:block dark:text-zinc-400">
                AI Accounting Analytics Dashboard
              </p>
            </div>
          </Link>

          <div
            title="All AI-generated SQL executes on a read-only PostgreSQL role"
            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-zinc-200 bg-zinc-50 px-2 py-1 text-[11px] font-medium text-zinc-600 sm:hidden dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300"
          >
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>Read-Only</span>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <nav
            aria-label="Primary navigation"
            className="flex w-full items-center gap-1 rounded-xl border border-zinc-200 bg-zinc-100/80 p-1 sm:w-auto dark:border-zinc-800 dark:bg-zinc-900"
          >
            {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
              const isActive = href === '/' ? pathname === '/' : pathname.startsWith(href);
              return (
                <Link
                  key={href}
                  href={href}
                  aria-current={isActive ? 'page' : undefined}
                  className={`inline-flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 sm:flex-initial sm:text-sm ${
                    isActive
                      ? 'bg-white text-indigo-600 shadow-xs dark:bg-zinc-800 dark:text-indigo-400'
                      : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
                  <span>{label}</span>
                </Link>
              );
            })}
          </nav>

          <div
            title="All AI-generated SQL executes on a read-only PostgreSQL role"
            className="hidden items-center gap-1.5 whitespace-nowrap rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs font-medium text-zinc-600 md:inline-flex dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300"
          >
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>Read-Only SQL</span>
          </div>
        </div>
      </div>
    </header>
  );
}
