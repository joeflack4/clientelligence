import type { ApiError } from '../../shared/types.ts';

export class RequestError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const listeners = new Set<() => void>();

/** Called when the server says the session has ended. */
export function onSignedOut(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

interface Options {
  /** A 401 here is an answer about the input (the sign-in form), not an ended session. */
  quiet?: boolean;
}

async function send(path: string, init: RequestInit): Promise<Response> {
  // Replaced at build time, so the mock never reaches a production bundle.
  if (import.meta.env.VITE_MOCK === '1') return (await import('./mock.ts')).mockFetch(path, init);
  return fetch(path, init);
}

async function request<T>(method: string, path: string, body?: unknown, options: Options = {}): Promise<T> {
  let res: Response;
  try {
    res = await send(path, {
      method,
      credentials: 'same-origin',
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new RequestError(0, 'Could not reach the server. Check your connection.');
  }
  if (res.ok) {
    if (res.status === 204) return undefined as T;
    try {
      return (await res.json()) as T;
    } catch {
      throw new RequestError(res.status, 'The server sent something unexpected.');
    }
  }
  const error: unknown = ((await res.json().catch(() => null)) as ApiError | null)?.error;
  if (res.status === 401 && !options.quiet) listeners.forEach((l) => l());
  const message = typeof error === 'string' ? error : (error as { message?: string } | undefined)?.message;
  throw new RequestError(res.status, message || 'Something went wrong.');
}

export const api = {
  get: <T>(path: string, options?: Options) => request<T>('GET', path, undefined, options),
  post: <T = unknown>(path: string, body?: unknown, options?: Options) => request<T>('POST', path, body, options),
  patch: <T = unknown>(path: string, body?: unknown) => request<T>('PATCH', path, body),
  delete: (path: string) => request<void>('DELETE', path),
};

export const messageOf = (error: unknown) => (error instanceof Error ? error.message : 'Something went wrong.');

export const v1 = (path: string) => `/api/v1${path}`;
export const enc = encodeURIComponent;
