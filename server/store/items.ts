import type { z } from 'zod';
import { STATUSES, type Item, type ItemDetail, type ItemType } from '../../shared/types';
import type { Queryable, Row } from '../db';
import { badRequest, notFound } from '../http/errors';
import type { itemPatch, newItem } from '../http/validate';
import { redactValue } from '../ingest/redact';
import { findClient, mergeAttrs } from './clients';
import { json, matching, mustBeId, params, record, type Ctx } from './common';
import { createLink, linksWhere } from './links';

const COLUMNS = `i.id, i.client_id, i.type, i.title, i.body, i.status, i.attrs, i.created_by, i.created_at, i.updated_at,
  (SELECT count(*) FROM links l WHERE l.from_item = i.id AND l.rel = 'evidence')::int AS evidence_count`;

/** A number from attrs, or the fallback. */
export const num = (value: unknown, fallback: number) => {
  const n = typeof value === 'string' && value.trim() ? Number(value) : value;
  return typeof n === 'number' && Number.isFinite(n) ? n : fallback;
};

export function toItem(row: Row): Item {
  const item = json<Item>(row);
  if (item.type === 'idea') {
    const { impact, effort, confidence } = item.attrs;
    const score = (num(impact, 3) * num(confidence, 3)) / (num(effort, 3) || 3);
    item.score = Math.round(score * 100) / 100;
  }
  return item;
}

export interface ItemFilter { type?: string; status?: string; assignee?: string; q?: string; limit?: number; offset?: number }

function filters(f: ItemFilter, p: ReturnType<typeof params>): string[] {
  const where: string[] = [];
  if (f.type) where.push(`i.type = ${p.add(f.type)}`);
  if (f.status) where.push(`i.status = ANY(${p.add(f.status.split(',').map((s) => s.trim()))})`);
  if (f.assignee) where.push(`i.attrs->>'assignee' = ${p.add(f.assignee)}`);
  if (f.q) where.push(matching(`(i.title || ' ' || i.body)`, f.q, p.add));
  return where;
}

export async function listItems(q: Queryable, clientId: string, f: ItemFilter = {}): Promise<{ items: Item[]; total: number }> {
  const p = params();
  const where = [`i.client_id = ${p.add(clientId)}`, ...filters(f, p)];
  const from = `FROM items i WHERE ${where.join(' AND ')}`;
  const [{ n }] = (await q.query<{ n: number }>(`SELECT count(*)::int AS n ${from}`, p.values)) as [{ n: number }];
  const rows = await q.query(
    `SELECT ${COLUMNS} ${from} ORDER BY i.created_at DESC, i.id LIMIT ${p.add(f.limit ?? 500)} OFFSET ${p.add(f.offset ?? 0)}`,
    p.values,
  );
  return { items: rows.map(toItem), total: n };
}

/** Every item of a client, newest first: for the overview and export. */
export async function allItems(q: Queryable, clientId: string): Promise<Item[]> {
  return (await q.query(`SELECT ${COLUMNS} FROM items i WHERE i.client_id = $1 ORDER BY i.created_at DESC, i.id`, [clientId])).map(toItem);
}

/** Tasks across clients, soonest due first. `client_slug` says whose each is. */
export async function listTasks(q: Queryable, f: ItemFilter = {}): Promise<{ items: Item[]; total: number }> {
  const p = params();
  const where = [...filters({ ...f, type: 'task' }, p)];
  const from = `FROM items i JOIN clients c ON c.id = i.client_id WHERE ${where.join(' AND ')}`;
  const [{ n }] = (await q.query<{ n: number }>(`SELECT count(*)::int AS n ${from}`, p.values)) as [{ n: number }];
  const rows = await q.query(
    `SELECT ${COLUMNS}, c.slug AS client_slug ${from}
     ORDER BY (i.status = 'done'), nullif(i.attrs->>'due', '') NULLS LAST, i.created_at, i.id
     LIMIT ${p.add(f.limit ?? 500)} OFFSET ${p.add(f.offset ?? 0)}`,
    p.values,
  );
  return { items: rows.map(toItem), total: n };
}

export async function getItem(q: Queryable, id: string): Promise<ItemDetail> {
  const [row] = await q.query(`SELECT ${COLUMNS} FROM items i WHERE i.id = $1`, [mustBeId(id)]);
  if (!row) throw notFound('No such item.');
  const item = toItem(row);
  const { slug, name, attrs } = await findClient(q, item.client_id);
  return {
    ...item,
    client: { slug, name, attrs },
    links_out: await linksWhere(q, 'l.from_item', item.id),
    links_in: await linksWhere(q, 'l.to_item', item.id),
  };
}

function checkStatus(type: ItemType, status: string): string {
  if (!STATUSES[type].includes(status)) throw badRequest(`status: A ${type} can be ${STATUSES[type].join(', ')}.`);
  return status;
}

/** Creates the row only; its links are added by the caller. */
export async function insertItem(ctx: Ctx, clientId: string, input: Omit<z.infer<typeof newItem>, 'links'>): Promise<string> {
  const safe = redactValue({ title: input.title, body: input.body ?? '', attrs: input.attrs ?? {} }, { count: 0 });
  const status = checkStatus(input.type, input.status ?? STATUSES[input.type][0]!);
  const [row] = await ctx.q.query<{ id: string }>(
    'INSERT INTO items (client_id, type, title, body, status, attrs, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id',
    [clientId, input.type, safe.title, safe.body, status, JSON.stringify(mergeAttrs({}, safe.attrs)), ctx.actor],
  );
  await record(ctx, 'create', 'item', row!.id, clientId, `Added ${input.type}: ${safe.title}`);
  return row!.id;
}

export async function createItem(ctx: Ctx, clientId: string, input: z.infer<typeof newItem>): Promise<ItemDetail> {
  const id = await insertItem(ctx, clientId, input);
  for (const link of input.links ?? []) await createLink(ctx, clientId, id, link);
  return getItem(ctx.q, id);
}

export async function updateItem(ctx: Ctx, id: string, patch: z.infer<typeof itemPatch>): Promise<ItemDetail> {
  const [old] = await ctx.q.query<{ client_id: string; type: ItemType; title: string; body: string; status: string; attrs: Record<string, unknown> }>(
    'SELECT client_id, type, title, body, status, attrs FROM items WHERE id = $1 FOR UPDATE',
    [mustBeId(id)],
  );
  if (!old) throw notFound('No such item.');
  const safe = redactValue({ title: patch.title, body: patch.body, attrs: patch.attrs }, { count: 0 });
  const status = patch.status === undefined ? old.status : checkStatus(old.type, patch.status);
  await ctx.q.query('UPDATE items SET title = $1, body = $2, status = $3, attrs = $4, updated_at = clock_timestamp() WHERE id = $5', [
    safe.title ?? old.title, safe.body ?? old.body, status,
    JSON.stringify(safe.attrs ? mergeAttrs(old.attrs, safe.attrs) : old.attrs), id,
  ]);
  const changes = [
    ...(status !== old.status ? [`${old.status} → ${status}`] : []),
    ...(safe.title !== undefined && safe.title !== old.title ? ['title'] : []),
    ...(safe.body !== undefined && safe.body !== old.body ? ['body'] : []),
    ...Object.keys(patch.attrs ?? {}),
  ];
  await record(ctx, 'update', 'item', id, old.client_id, `Updated ${old.type}: ${safe.title ?? old.title} (${changes.join(', ') || 'no change'})`);
  return getItem(ctx.q, id);
}

export async function deleteItem(ctx: Ctx, id: string): Promise<void> {
  const [row] = await ctx.q.query<{ client_id: string; type: string; title: string }>(
    'DELETE FROM items WHERE id = $1 RETURNING client_id, type, title',
    [mustBeId(id)],
  );
  if (!row) throw notFound('No such item.');
  await record(ctx, 'delete', 'item', id, row.client_id, `Deleted ${row.type}: ${row.title}`);
}
