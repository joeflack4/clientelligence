import type { z } from 'zod';
import type { IngestResult, Source, SourceDetail } from '../../shared/types';
import { sha256 } from '../auth/sessions';
import type { Queryable, Row } from '../db';
import { badRequest, HttpError, notFound } from '../http/errors';
import { MAX_BLOB_BYTES, type newSource } from '../http/validate';
import { redact, redactValue } from '../ingest/redact';
import { json, matching, mustBeId, params, record, UUID, type Ctx } from './common';
import { linksWhere } from './links';

/** Everything but the text and the blob. */
const COLUMNS = `s.id, s.client_id, s.kind, s.title, s.uri, s.origin, s.parent_id, s.author, s.authored_at,
  s.captured_at, s.captured_by, s.content_kind, s.mime, s.blob_name, s.blob IS NOT NULL AS has_blob,
  coalesce(octet_length(s.blob), octet_length(s.content_text))::int AS size,
  s.sha256, s.sensitivity, s.attrs,
  (SELECT count(*) FROM links l WHERE l.to_source = s.id)::int AS citations`;

export interface SourceFilter { kind?: string; parent?: string; q?: string; limit?: number; offset?: number }

export async function listSources(q: Queryable, clientId: string, f: SourceFilter = {}): Promise<{ sources: Source[]; total: number }> {
  const p = params();
  const where = [`s.client_id = ${p.add(clientId)}`];
  if (f.kind) where.push(`s.kind = ${p.add(f.kind)}`);
  if (f.parent === 'none') where.push('s.parent_id IS NULL');
  else if (f.parent) where.push(`s.parent_id = ${p.add(mustBeId(f.parent))}`);
  if (f.q) where.push(matching(`(s.title || ' ' || coalesce(s.uri, '') || ' ' || s.content_text)`, f.q, p.add));
  const from = `FROM sources s WHERE ${where.join(' AND ')}`;
  const [{ n }] = (await q.query<{ n: number }>(`SELECT count(*)::int AS n ${from}`, p.values)) as [{ n: number }];
  const rows = await q.query(
    `SELECT ${COLUMNS} ${from} ORDER BY s.captured_at, s.id LIMIT ${p.add(f.limit ?? 500)} OFFSET ${p.add(f.offset ?? 0)}`,
    p.values,
  );
  return { sources: rows.map((r) => json<Source>(r)), total: n };
}

async function sourceRow(q: Queryable, id: string, extra = ''): Promise<Row> {
  const [row] = await q.query(`SELECT ${COLUMNS}${extra} FROM sources s WHERE s.id = $1`, [mustBeId(id)]);
  if (!row) throw notFound('No such source.');
  return row;
}

export async function getSource(q: Queryable, id: string): Promise<SourceDetail> {
  const source = json<Source & { content_text: string }>(await sourceRow(q, id, ', s.content_text'));
  const [parent] = source.parent_id
    ? await q.query<{ id: string; title: string; kind: Source['kind'] }>('SELECT id, title, kind FROM sources WHERE id = $1', [source.parent_id])
    : [];
  return {
    ...source,
    parent: parent ?? null,
    children: (await listSources(q, source.client_id, { parent: source.id, limit: 1000 })).sources,
    cited_by: await linksWhere(q, 'l.to_source', source.id),
  };
}

export async function getRaw(q: Queryable, id: string): Promise<{ data: Buffer; mime: string; name: string }> {
  const [row] = await q.query<{ title: string; mime: string | null; blob: Uint8Array | null; blob_name: string | null; content_text: string }>(
    'SELECT title, mime, blob, blob_name, content_text FROM sources WHERE id = $1',
    [mustBeId(id)],
  );
  if (!row) throw notFound('No such source.');
  if (row.blob) return { data: Buffer.from(row.blob), mime: row.mime ?? 'application/octet-stream', name: row.blob_name || row.title };
  return { data: Buffer.from(row.content_text, 'utf8'), mime: 'text/plain; charset=utf-8', name: `${row.title}.txt` };
}

const TEXT_MIME = /^(text\/|message\/|application\/(json|xml|xhtml\+xml|x-yaml|yaml|csv|javascript|x-ndjson)\b|[\w.+-]+\/[\w.+-]+\+(json|xml)\b)/i;

/** The text of a file that is plainly text, so that it can be redacted and searched. */
function readableText(data: Buffer, mime: string | undefined): string | null {
  if (data.includes(0)) return null;
  if (mime && !TEXT_MIME.test(mime) && mime !== 'application/octet-stream') return null;
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(data);
  } catch {
    // A declared text type in another encoding: read byte for byte, so that redaction still works.
    return mime && TEXT_MIME.test(mime) ? data.toString('latin1') : null;
  }
}

function decodeBlob(base64: string): Buffer {
  const clean = base64.replace(/^data:[^,]{0,200},/, '').replace(/\s+/g, '');
  if (!/^[A-Za-z0-9+/_-]*={0,2}$/.test(clean)) throw badRequest('blob_base64 is not base64.');
  const data = Buffer.from(clean, 'base64');
  if (data.length > MAX_BLOB_BYTES) throw new HttpError(413, 'Files can be at most 10 MB.');
  return data;
}

/**
 * Stores a raw source once. The same content for the same client is not stored again: the
 * existing source comes back with `duplicate: true`. Secrets are masked first, and the sha256
 * is of what is stored.
 */
export async function ingest(ctx: Ctx, clientId: string, input: z.infer<typeof newSource>): Promise<IngestResult> {
  const tally = { count: 0 };
  const { content_text: givenText = '', blob_base64, attrs = {}, ...meta } = input;
  const safe = redactValue(meta, tally);
  const safeAttrs = redactValue(attrs, tally);

  let blob = blob_base64 ? decodeBlob(blob_base64) : null;
  const cleaned = redact(givenText);
  tally.count += cleaned.count;
  let content = cleaned.text;
  if (blob) {
    const inside = readableText(blob, input.mime);
    if (inside !== null) {
      const result = redact(inside);
      if (result.count) {
        blob = Buffer.from(result.text, 'utf8');
        // The same secrets are usually in the given text too: report each once.
        tally.count += Math.max(0, result.count - cleaned.count);
      }
      if (!content) content = result.text.replaceAll('\0', '');
    }
  }
  if (Buffer.byteLength(content) > MAX_BLOB_BYTES) throw new HttpError(413, 'Text can be at most 10 MB.');

  if (input.parent_id) {
    const found = UUID.test(input.parent_id)
      && (await ctx.q.query('SELECT 1 FROM sources WHERE id = $1 AND client_id = $2', [input.parent_id, clientId])).length;
    if (!found) throw badRequest('parent_id is not a source of this client.');
  }

  const hash = sha256(blob ?? (content || JSON.stringify([safe.kind, safe.title, safe.uri ?? ''])));
  const [made] = await ctx.q.query<{ id: string }>(
    `INSERT INTO sources (client_id, kind, title, uri, origin, parent_id, author, authored_at, captured_by,
       content_text, content_kind, mime, blob, blob_name, sha256, sensitivity, attrs)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
     ON CONFLICT (client_id, sha256) DO NOTHING RETURNING id`,
    [
      clientId, safe.kind, safe.title, safe.uri || null, safe.origin || null, input.parent_id ?? null,
      safe.author || null, input.authored_at ? new Date(input.authored_at) : null, safe.captured_by || ctx.actor,
      content, safe.content_kind ?? 'verbatim', input.mime ?? null, blob, safe.blob_name || null, hash,
      safe.sensitivity ?? 'internal', JSON.stringify(safeAttrs),
    ],
  );
  const id = made?.id
    ?? (await ctx.q.query<{ id: string }>('SELECT id FROM sources WHERE client_id = $1 AND sha256 = $2', [clientId, hash]))[0]!.id;
  if (made) await record(ctx, 'create', 'source', id, clientId, `Added ${safe.kind.replace('_', ' ')}: ${safe.title}`);
  return { source: json<Source>(await sourceRow(ctx.q, id)), duplicate: !made, redactions: tally.count };
}
