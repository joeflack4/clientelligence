import type { z } from 'zod';
import { ITEM_TYPES, type Client } from '../../shared/types';
import type { Queryable } from '../db';
import { badRequest, notFound } from '../http/errors';
import type { clientPatch, newClient } from '../http/validate';
import { redactValue } from '../ingest/redact';
import { json, record, UUID, type Ctx } from './common';

async function withCounts(q: Queryable, clients: Client[]): Promise<Client[]> {
  if (!clients.length) return clients;
  const ids = clients.map((c) => c.id);
  const rows = await q.query<{ client_id: string; kind: string; n: number }>(
    `SELECT client_id, type AS kind, count(*)::int AS n FROM items WHERE client_id = ANY($1) GROUP BY 1, 2
     UNION ALL SELECT client_id, 'sources', count(*)::int FROM sources WHERE client_id = ANY($1) GROUP BY 1`,
    [ids],
  );
  return clients.map((client) => {
    const counts: Record<string, number> = { sources: 0, ...Object.fromEntries(ITEM_TYPES.map((t) => [t, 0])) };
    for (const row of rows) if (row.client_id === client.id) counts[row.kind] = row.n;
    return { ...client, counts: counts as Client['counts'] };
  });
}

/** By slug or id, without counts. */
export async function findClient(q: Queryable, key: string): Promise<Client> {
  const [row] = await q.query(`SELECT * FROM clients WHERE ${UUID.test(key) ? 'id' : 'slug'} = $1`, [key.replaceAll('\0', '')]);
  if (!row) throw notFound('No such client.');
  return json<Client>(row);
}

export async function getClient(q: Queryable, key: string): Promise<Client> {
  return (await withCounts(q, [await findClient(q, key)]))[0]!;
}

export async function listClients(q: Queryable): Promise<Client[]> {
  const rows = await q.query('SELECT * FROM clients ORDER BY lower(name), id');
  return withCounts(q, rows.map((r) => json<Client>(r)));
}

const slugFrom = (name: string) =>
  name.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 60).replace(/^-+|-+$/g, '');

export async function createClient(ctx: Ctx, input: z.infer<typeof newClient>): Promise<Client> {
  const safe = redactValue(input, { count: 0 });
  const slug = input.slug ?? slugFrom(input.name);
  if (!slug) throw badRequest('slug: Give a short name of lowercase letters and numbers.');
  const [row] = await ctx.q.query<{ id: string }>(
    'INSERT INTO clients (slug, name, stage, summary, attrs) VALUES ($1,$2,$3,$4,$5) RETURNING id',
    [slug, safe.name, safe.stage ?? 'lead', safe.summary ?? '', JSON.stringify(safe.attrs ?? {})],
  );
  await record(ctx, 'create', 'client', row!.id, row!.id, `Added client ${safe.name}`);
  return getClient(ctx.q, row!.id);
}

/** Shallow merge; a key given as null is removed. */
export function mergeAttrs(old: Record<string, unknown>, patch: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries({ ...old, ...patch }).filter(([, v]) => v !== null));
}

export async function updateClient(ctx: Ctx, key: string, patch: z.infer<typeof clientPatch>): Promise<Client> {
  const old = await findClient(ctx.q, key);
  const safe = redactValue(patch, { count: 0 });
  await ctx.q.query(
    'UPDATE clients SET name = $1, stage = $2, summary = $3, attrs = $4, updated_at = clock_timestamp() WHERE id = $5',
    [
      safe.name ?? old.name, safe.stage ?? old.stage, safe.summary ?? old.summary,
      JSON.stringify(safe.attrs ? mergeAttrs(old.attrs, safe.attrs) : old.attrs), old.id,
    ],
  );
  const changed = safe.stage && safe.stage !== old.stage ? `stage: ${old.stage} → ${safe.stage}` : Object.keys(patch).join(', ');
  await record(ctx, 'update', 'client', old.id, old.id, `Updated ${safe.name ?? old.name} (${changed})`);
  return getClient(ctx.q, old.id);
}
