import type { ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';
import type { ApiError } from '../../shared/types';

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export const notFound = (message = 'Not found.') => new HttpError(404, message);
export const badRequest = (message: string) => new HttpError(400, message);
export const unauthorized = (message = 'Please sign in.') => new HttpError(401, message);
export const forbidden = (message: string) => new HttpError(403, message);

export const zodMessage = (err: ZodError) =>
  err.issues.map((i) => (i.path.length ? `${i.path.join('.')}: ${i.message}` : i.message)).join('; ');

/** The answer for an error we expect, or null for one we do not (never shown to the caller). */
export function classify(err: any): HttpError | null {
  if (err instanceof HttpError) return err;
  if (err instanceof ZodError) return badRequest(zodMessage(err));
  if (err?.type === 'entity.too.large') return new HttpError(413, 'The request is too large.');
  if (err?.code === '23505') return new HttpError(409, 'That value is already in use.');
  if (err?.code === '23503') return badRequest('It refers to something that does not exist, or is still in use.');
  // Text that Postgres cannot store, such as a NUL character.
  if (err?.code === '22021' || err?.code === '22P05') return badRequest('The text contains characters that cannot be stored.');
  const status = err?.status ?? err?.statusCode;
  if (status >= 400 && status < 500) return new HttpError(status, 'The request was not understood.');
  return null;
}

export const errorHandler: ErrorRequestHandler = (err, _req, res, next) => {
  if (res.headersSent) return next(err);
  const known = classify(err);
  // Only the message and stack: database errors can carry row values in other properties.
  if (!known) console.error(err instanceof Error ? err.stack : String(err));
  const body: ApiError = { error: known?.message ?? 'Something went wrong.' };
  if (known?.status === 401) res.setHeader('WWW-Authenticate', 'Bearer');
  res.status(known?.status ?? 500).json(body);
};
