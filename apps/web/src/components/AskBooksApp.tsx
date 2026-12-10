'use client';

import { MAX_QUESTION_LENGTH, type QueryResponse } from '@ask-your-books/shared';
import { BookOpen } from 'lucide-react';
import { useState } from 'react';
import { AskBooksApiError, submitQuestion, type FriendlyErrorKind } from '@/lib/api';
import { ErrorBanner } from './ErrorBanner';
import { HistoryPanel, type HistoryItem } from './HistoryPanel';
import { QuestionForm } from './QuestionForm';
import { ResultView } from './ResultView';

const MAX_HISTORY_ITEMS = 10;

export function AskBooksApp() {
  const [question, setQuestion] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [activeResult, setActiveResult] = useState<QueryResponse | null>(null);
  const [activeHistoryId, setActiveHistoryId] = useState<string | null>(null);
  const [errorState, setErrorState] = useState<{ kind: FriendlyErrorKind; message: string } | null>(
    null,
  );
  // Session-only history in React state (no localStorage)
  const [history, setHistory] = useState<HistoryItem[]>([]);

  async function handleAsk(rawQuestion: string) {
    const trimmed = rawQuestion.trim();
    if (!trimmed) {
      setErrorState({
        kind: 'validation',
        message: 'Please enter an accounting question before submitting.',
      });
      return;
    }
    if (trimmed.length > MAX_QUESTION_LENGTH) {
      setErrorState({
        kind: 'validation',
        message: `Question must be ${MAX_QUESTION_LENGTH} characters or fewer.`,
      });
      return;
    }

    setIsLoading(true);
    setErrorState(null);

    try {
      const response = await submitQuestion(trimmed);
      const itemId = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const entry: HistoryItem = { id: itemId, question: trimmed, result: response };

      setActiveResult(response);
      setActiveHistoryId(itemId);
      setHistory((prev) => [entry, ...prev].slice(0, MAX_HISTORY_ITEMS));
    } catch (error: unknown) {
      if (error instanceof AskBooksApiError) {
        setErrorState({ kind: error.kind, message: error.friendlyMessage });
      } else {
        setErrorState({
          kind: 'server',
          message: 'Something went wrong while running your question. Please try again.',
        });
      }
    } finally {
      setIsLoading(false);
    }
  }

  function handleSelectHistory(item: HistoryItem) {
    setQuestion(item.question);
    setActiveResult(item.result);
    setActiveHistoryId(item.id);
    setErrorState(null);
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-10">
      <header className="mb-6 flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm dark:bg-indigo-500">
          <BookOpen className="h-5 w-5" aria-hidden="true" />
        </div>
        <div>
          <h1 className="text-xl font-bold tracking-tight text-zinc-900 sm:text-2xl dark:text-zinc-50">
            Ask Your Books
          </h1>
          <p className="text-xs text-zinc-500 sm:text-sm dark:text-zinc-400">
            Plain-English answers, tables, and charts from your accounting ledger
          </p>
        </div>
      </header>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <main className="space-y-5 lg:col-span-8">
          <QuestionForm
            question={question}
            isLoading={isLoading}
            onQuestionChange={setQuestion}
            onSubmit={(q) => void handleAsk(q)}
          />

          {errorState && (
            <ErrorBanner
              kind={errorState.kind}
              message={errorState.message}
              onSelectExample={(example) => {
                setQuestion(example);
                void handleAsk(example);
              }}
            />
          )}

          {activeResult && <ResultView key={activeHistoryId ?? 'current'} result={activeResult} />}
        </main>

        <div className="lg:col-span-4">
          <HistoryPanel items={history} activeId={activeHistoryId} onSelect={handleSelectHistory} />
        </div>
      </div>
    </div>
  );
}
