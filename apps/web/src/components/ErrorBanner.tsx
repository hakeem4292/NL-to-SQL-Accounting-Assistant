'use client';

import { AlertCircle, Clock, HelpCircle } from 'lucide-react';
import type { FriendlyErrorKind } from '@/lib/api';
import { EXAMPLE_QUESTIONS } from './QuestionForm';

interface ErrorBannerProps {
  kind: FriendlyErrorKind;
  message: string;
  onSelectExample: (question: string) => void;
}

export function ErrorBanner({ kind, message, onSelectExample }: ErrorBannerProps) {
  const Icon = kind === 'rate_limit' ? Clock : kind === 'unanswerable' ? HelpCircle : AlertCircle;

  const palette =
    kind === 'rate_limit'
      ? 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200'
      : kind === 'unanswerable'
        ? 'border-sky-200 bg-sky-50 text-sky-900 dark:border-sky-800/70 dark:bg-sky-950/40 dark:text-sky-200'
        : 'border-red-200 bg-red-50 text-red-900 dark:border-red-800/70 dark:bg-red-950/40 dark:text-red-200';

  return (
    <div
      role="alert"
      aria-live="polite"
      className={`rounded-2xl border p-4 text-sm shadow-sm ${palette}`}
    >
      <div className="flex items-start gap-3">
        <Icon className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
        <div className="min-w-0 flex-1 space-y-2">
          <p className="font-medium">{message}</p>
          {kind === 'unanswerable' && (
            <div className="space-y-1.5 pt-1">
              <p className="text-xs opacity-85">
                You can ask about customers, accounts, invoices, payments, or expenses — for
                example:
              </p>
              <div className="flex flex-wrap gap-2">
                {EXAMPLE_QUESTIONS.map((example) => (
                  <button
                    key={example}
                    type="button"
                    onClick={() => onSelectExample(example)}
                    className="rounded-full border border-sky-300 bg-white/80 px-3 py-1.5 text-left text-xs font-medium leading-snug text-sky-900 transition hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 dark:border-sky-700 dark:bg-sky-900/50 dark:text-sky-100 dark:hover:bg-sky-900"
                  >
                    {example}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
