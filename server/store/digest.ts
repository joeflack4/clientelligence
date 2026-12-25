// Views across a client: the overview, search and export.
import type { Item, ItemType, Overview, SearchHit } from '../../shared/types';
import type { Queryable } from '../db';
import { getClient } from './clients';
import { json, listEvents, matching, params } from './common';
import { allItems, num } from './items';
import { listSources } from './sources';

type Compare = (a: Item, b: Item) => number;
const by = (...keys: ((i: Item) => number | string)[]): Compare => (a, b) => {
  for (const key of keys) {
    const [x, y] = [key(a), key(b)];
    if (x !== y) return x < y ? -1 : 1;
  }
  return 0;
};

export async function overview(q: Queryable, key: string): Promise<Overview> {
  const client = await getClient(q, key);
  const items = await allItems(q, client.id);
  const pick = (type: ItemType, keep: (i: Item) => boolean = () => true, order?: Compare) => {
    const found = items.filter((i) => i.type === type && keep(i));
    return order ? found.sort(order) : found;
  };
  const is = (...statuses: string[]) => (i: Item) => statuses.includes(i.status);
  const briefOrder = ['current', 'draft', 'superseded'];
  return {
    client,
    top_problems: pick('problem', is('open', 'validated'), by((i) => -num(i.attrs.severity, 0), (i) => -i.evidence_count)).slice(0, 8),
    key_facts: pick('fact', is('verified', 'inferred'), by((i) => -num(i.attrs.confidence, 0), (i) => -i.evidence_count)).slice(0, 12),
    top_ideas: pick('idea', (i) => i.status !== 'rejected', by((i) => -(i.score ?? 0), (i) => -i.evidence_count)).slice(0, 8),
    open_questions: pick('question', is('open', 'asked')),
    open_tasks: pick('task', (i) => i.status !== 'done', by((i) => String(i.attrs.due || '9999'), (i) => i.created_at)),
    demos: pick('demo'),
    briefs: pick('brief', undefined, by((i) => briefOrder.indexOf(i.status))),
    recent: await listEvents(q, client.id, 20),
  };
}

/** A short piece of the text around the first word found. */
export function snippet(body: string, query: string): string {
  const flat = body.replace(/\s+/g, ' ').trim();
  const lower = flat.toLowerCase();
  const at = query.toLowerCase().split(/\s+/).map((w) => w.replace(/^["'-]+|["']+$/g, ''))
    .filter(Boolean).map((w) => lower.indexOf(w)).filter((i) => i >= 0).sort((a, b) => a - b)[0] ?? 0;
  const start = Math.max(0, at - 60);
  return `${start ? '…' : ''}${flat.slice(start, start + 200)}${start + 200 < flat.length ? '…' : ''}`;
}

export async function search(q: Queryable, clientId: string, query: string, limit = 50): Promise<SearchHit[]> {
  if (!query.trim()) return [];
  const run = async (kind: SearchHit['kind'], table: string, typeColumn: string, haystack: string, body: string) => {
    const p = params();
    const where = `client_id = ${p.add(clientId)} AND ${matching(haystack, query, p.add)}`;
    const rows = await q.query<{ id: string; type: string; title: string; text: string; rank: number }>(
      `SELECT id, ${typeColumn} AS type, title, ${body} AS text,
         ts_rank(setweight(to_tsvector('english', title), 'A') || to_tsvector('english', left(${body}, 200000)),
                 websearch_to_tsquery('english', ${p.add(query)})) AS rank
       FROM ${table} WHERE ${where} ORDER BY rank DESC, title, id LIMIT ${p.add(limit)}`,
      p.values,
    );
    return rows.map((r) => ({ rank: r.rank, hit: { kind, id: r.id, type: r.type, title: r.title, snippet: snippet(r.text || r.title, query) } }));
  };
  const found = [
    ...(await run('item', 'items', 'type', `(title || ' ' || body)`, 'body')),
    ...(await run('source', 'sources', 'kind', `(title || ' ' || coalesce(uri, '') || ' ' || content_text)`, 'content_text')),
  ];
  return found.sort((a, b) => b.rank - a.rank).slice(0, limit).map((f) => f.hit);
}

/** Everything about a client except the files themselves. */
export async function exportClient(q: Queryable, key: string) {
  const client = await getClient(q, key);
  const { sources } = await listSources(q, client.id, { limit: 1_000_000 });
  const texts = await q.query<{ id: string; content_text: string }>('SELECT id, content_text FROM sources WHERE client_id = $1', [client.id]);
  const byId = new Map(texts.map((t) => [t.id, t.content_text]));
  const links = await q.query(
    `SELECT id, client_id, from_item, to_item, to_source, rel, quote, locator, note, created_by, created_at
     FROM links WHERE client_id = $1 ORDER BY created_at, id`,
    [client.id],
  );
  return {
    exported_at: new Date().toISOString(),
    client,
    sources: sources.map((s) => ({ ...s, content_text: byId.get(s.id) ?? '' })),
    items: await allItems(q, client.id),
    links: links.map((l) => json<Record<string, unknown>>(l)),
    events: await listEvents(q, client.id, 100_000),
  };
}
