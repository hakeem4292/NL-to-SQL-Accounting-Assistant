import type { QueryErrorBody, QueryResponse } from '@ask-your-books/shared';

export type FriendlyErrorKind = 'validation' | 'rate_limit' | 'unanswerable' | 'server';

export class AskBooksApiError extends Error {
  constructor(
    public readonly kind: FriendlyErrorKind,
    public readonly friendlyMessage: string,
  ) {
    super(friendlyMessage);
  }
}

const API_BASE_URL = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001').replace(
  /\/+$/,
  '',
);

/** Sends a natural-language accounting question to POST /query and maps errors safely. */
export async function submitQuestion(question: string): Promise<QueryResponse> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}/query`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
      },
      body: JSON.stringify({ question }),
    });
  } catch {
    throw new AskBooksApiError(
      'server',
      'Unable to reach the server right now. Please check that the API is running and try again.',
    );
  }

  if (response.ok) {
    return (await response.json()) as QueryResponse;
  }

  if (response.status === 429) {
    throw new AskBooksApiError('rate_limit', 'Too many requests, try again in a minute.');
  }

  if (response.status === 422) {
    throw new AskBooksApiError('unanswerable', "I can't answer that from this data.");
  }

  let body: Partial<QueryErrorBody> | null = null;
  try {
    body = (await response.json()) as Partial<QueryErrorBody>;
  } catch {
    body = null;
  }

  if (response.status === 400) {
    if (body?.code === 'INVALID_INPUT') {
      throw new AskBooksApiError(
        'validation',
        'Please enter a clear question (between 1 and 300 characters).',
      );
    }
    throw new AskBooksApiError('unanswerable', "I can't answer that from this data.");
  }

  throw new AskBooksApiError(
    'server',
    'Something went wrong while running your question. Please try again.',
  );
}
