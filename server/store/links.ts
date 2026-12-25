import type { z } from 'zod';
import type { LinkView } from '../../shared/types';
import type { Queryable, Row } from '../db';
import { badRequest, notFound } from '../http/errors';
import type { newLink } from '../http/validate';
import { redactValue } from '../ingest/redact';
import { json, mustBeId, record, UUID, type Ctx } from './common';

const SELECT = `
  SELECT l.id, l.rel, l.quote, l.locator, l.note, l.created_at,
         f.id AS f_id, f.type AS f_type, f.title AS f_title, f.status AS f_status,
         t.id AS t_id, t.type AS t_type, t.title AS t_title, t.status AS t_status,
         s.id AS s_id, s.kind AS s_kind, s.title AS s_title, s.uri AS s_uri
  FROM links l
  JOIN items f ON f.id = l.from_item
  LEFT JOIN items t ON t.id = l.to_item
  LEFT JOIN sources s ON s.id = l.to_source`;

function view(r: Row): LinkView {
  const { id, rel, quote, locator, note, created_at } = json<LinkView>(r);
  return {
    id, rel, quote, locator, note, created_at,
    from: { id: r.f_id, type: r.f_type, title: r.f_title, status: r.f_status },
    to_item: r.t_id ? { id: r.t_id, type: r.t_type, title: r.t_title, status: r.t_status } : null,
    to_source: r.s_id ? { id: r.s_id, kind: r.s_kind, title: r.s_title, uri: r.s_uri } : null,
  };
}

/** `column` is from our code, never from a request. */
export async function linksWhere(q: Queryable, column: 'l.id' | 'l.from_item' | 'l.to_item' | 'l.to_source', id: string): Promise<LinkView[]> {
  return (await q.query(`${SELECT} WHERE ${column} = $1 ORDER BY l.created_at, l.id`, [id])).map(view);
}

async function exists(q: Queryable, table: 'items' | 'sources', id: string, clientId: string): Promise<boolean> {
  return UUID.test(id) && (await q.query(`SELECT 1 FROM ${table} WHERE id = $1 AND client_id = $2`, [id, clientId])).length > 0;
}

export async function createLink(ctx: Ctx, clientId: string, fromItem: string, input: z.infer<typeof newLink>): Promise<string> {
  if (Boolean(input.to_item) === Boolean(input.to_source)) throw badRequest('A link needs exactly one of to_item and to_source.');
  const [from] = await ctx.q.query<{ title: string }>('SELECT title FROM items WHERE id = $1 AND client_id = $2', [fromItem, clientId]);
  if (!from) throw notFound('No such item to link from.');
  if (input.to_item && !(await exists(ctx.q, 'items', input.to_item, clientId))) throw badRequest('to_item is not an item of this client.');
  if (input.to_item === fromItem) throw badRequest('An item cannot link to itself.');
  if (input.to_source && !(await exists(ctx.q, 'sources', input.to_source, clientId))) {
    throw badRequest('to_source is not a source of this client.');
  }
  const safe = redactValue({ quote: input.quote, locator: input.locator, note: input.note }, { count: 0 });
  const [row] = await ctx.q.query<{ id: string }>(
    `INSERT INTO links (client_id, from_item, to_item, to_source, rel, quote, locator, note, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
    [
      clientId, fromItem, input.to_item ?? null, input.to_source ?? null, input.rel,
      safe.quote || null, safe.locator || null, safe.note || null, ctx.actor,
    ],
  );
  await record(ctx, 'create', 'link', row!.id, clientId, `Linked "${from.title}" (${input.rel})`);
  return row!.id;
}

/** A link from an existing item. */
export async function addLink(ctx: Ctx, itemId: string, input: z.infer<typeof newLink>): Promise<LinkView> {
  const [item] = await ctx.q.query<{ client_id: string }>('SELECT client_id FROM items WHERE id = $1', [mustBeId(itemId)]);
  if (!item) throw notFound('No such item.');
  const id = await createLink(ctx, item.client_id, itemId, input);
  return (await linksWhere(ctx.q, 'l.id', id))[0]!;
}

export async function deleteLink(ctx: Ctx, id: string): Promise<void> {
  const [row] = await ctx.q.query<{ client_id: string; rel: string }>('DELETE FROM links WHERE id = $1 RETURNING client_id, rel', [mustBeId(id)]);
  if (!row) throw notFound('No such link.');
  await record(ctx, 'delete', 'link', id, row.client_id, `Removed a link (${row.rel})`);
}
