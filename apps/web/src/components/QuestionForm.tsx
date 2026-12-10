'use client';

import { MAX_QUESTION_LENGTH } from '@ask-your-books/shared';
import { Loader2, Send } from 'lucide-react';
import type { FormEvent } from 'react';

export const EXAMPLE_QUESTIONS = [
  'Top 5 expense accounts in the last 5 months',
  'Compare revenue and expenses for the last 6 months',
  'Which invoices are overdue by more than 30 days?',
  'Total payments received this year',
] as const;

interface QuestionFormProps {
  question: string;
  isLoading: boolean;
  onQuestionChange: (value: string) => void;
  onSubmit: (question: string) => void;
}

export function QuestionForm({
  question,
  isLoading,
  onQuestionChange,
  onSubmit,
}: QuestionFormProps) {
  const trimmedLength = question.trim().length;
  const charCount = question.length;
  const isOverLimit = charCount > MAX_QUESTION_LENGTH;
  const canSubmit = !isLoading && trimmedLength > 0 && !isOverLimit;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSubmit) return;
    onSubmit(question.trim());
  }

  return (
    <section
      aria-label="Ask an accounting question"
      className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-900"
    >
      <form onSubmit={handleSubmit} className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor="accounting-question"
            className="text-sm font-medium text-zinc-700 dark:text-zinc-200"
          >
            Ask your books in plain English
          </label>
          <span
            aria-live="polite"
            className={`text-xs tabular-nums ${
              isOverLimit
                ? 'font-semibold text-red-600 dark:text-red-400'
                : charCount >= MAX_QUESTION_LENGTH - 30
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-zinc-500 dark:text-zinc-400'
            }`}
          >
            {charCount} / {MAX_QUESTION_LENGTH}
          </span>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            id="accounting-question"
            name="question"
            type="text"
            value={question}
            onChange={(e) => onQuestionChange(e.target.value)}
            placeholder="e.g. Top 5 expense accounts in the last 5 months"
            disabled={isLoading}
            aria-invalid={isOverLimit}
            className="w-full flex-1 rounded-xl border border-zinc-300 bg-zinc-50 px-4 py-2.5 text-sm text-zinc-900 placeholder-zinc-400 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30 disabled:opacity-60 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder-zinc-500 dark:focus:border-indigo-400 dark:focus:bg-zinc-900"
          />
          <button
            type="submit"
            disabled={!canSubmit}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-zinc-300 disabled:text-zinc-500 dark:bg-indigo-500 dark:hover:bg-indigo-400 dark:focus-visible:ring-offset-zinc-900 dark:disabled:bg-zinc-800 dark:disabled:text-zinc-500"
          >
            {isLoading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Analyzing…</span>
              </>
            ) : (
              <>
                <Send className="h-4 w-4" aria-hidden="true" />
                <span>Ask</span>
              </>
            )}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Try:</span>
          {EXAMPLE_QUESTIONS.map((example) => (
            <button
              key={example}
              type="button"
              disabled={isLoading}
              onClick={() => {
                onQuestionChange(example);
                onSubmit(example);
              }}
              className="rounded-full border border-zinc-200 bg-zinc-100 px-3 py-1 text-xs text-zinc-700 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:border-indigo-500 dark:hover:bg-indigo-950/60 dark:hover:text-indigo-300"
            >
              {example}
            </button>
          ))}
        </div>
      </form>
    </section>
  );
}
