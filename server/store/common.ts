import type { Event } from '../../shared/types';
import type { Queryable, Row } from '../db';
import { notFound } from '../http/errors';

/** A database handle (usually a transaction) and who is acting. */
export interface Ctx { q: Queryable; actor: string }

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** An id that cannot be one is simply not found. */
export function mustBeId(id: string): string {
  if (!UUID.test(id)) throw notFound();
  return id;
}

/** A database row as JSON: the column names are the contract's names. */
export function json<T>(row: Row): T {
  return Object.fromEntries(Object.entries(row).map(([k, v]) => [k, v instanceof Date ? v.toISOString() : v])) as T;
}

export async function record(
  { q, actor }: Ctx,
  action: string,
  entity: Event['entity'],
  entityId: string,
  clientId: string,
  summary: string,
): Promise<void> {
  await q.query('INSERT INTO events (actor, action, entity, entity_id, client_id, summary) VALUES ($1,$2,$3,$4,$5,$6)', [
    actor, action, entity, entityId, clientId, summary.slice(0, 300),
  ]);
}

export async function listEvents(q: Queryable, clientId: string | null, limit: number): Promise<Event[]> {
  const rows = await q.query(
    `SELECT id, at, actor, action, entity, entity_id, client_id, summary FROM events
     ${clientId ? 'WHERE client_id = $2' : ''} ORDER BY seq DESC LIMIT $1`,
    clientId ? [limit, clientId] : [limit],
  );
  return rows.map((r) => json<Event>(r));
}

/** A literal ILIKE pattern. */
export const like = (word: string) => `%${word.replace(/[\\%_]/g, '\\$&')}%`;

/**
 * The text filter used by lists and search: Postgres full-text search, or every word found as
 * typed (for part words, addresses and very long texts). `param` adds a value and returns its "$n".
 */
export function matching(haystack: string, q: string, param: (value: unknown) => string): string {
  const words = q.split(/\s+/).filter(Boolean).slice(0, 10);
  const full = `to_tsvector('english', left(${haystack}, 200000)) @@ websearch_to_tsquery('english', ${param(q)})`;
  const all = words.map((w) => `${haystack} ILIKE ${param(like(w))}`).join(' AND ');
  return `(${full}${all ? ` OR (${all})` : ''})`;
}

/** Collects query parameters in order. */
export function params() {
  const values: unknown[] = [];
  return { values, add: (value: unknown) => `$${values.push(value)}` };
}
