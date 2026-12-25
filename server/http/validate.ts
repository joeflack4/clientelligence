// Input shapes, shared by the REST routes and the MCP tools.
import { z } from 'zod';
import { ITEM_TYPES, RELS, SOURCE_KINDS, STAGES } from '../../shared/types';

export const MAX_BLOB_BYTES = 10 * 1024 * 1024;

/** NUL cannot be stored in Postgres text, so it is refused up front. */
export const text = (max: number, min = 0) =>
  z.string().trim().min(min).max(max).refine((s) => !s.includes('\0'), 'Contains characters that cannot be stored.');

/** Stored exactly as given: source text is evidence, so it is not trimmed. */
const rawText = z.string().max(MAX_BLOB_BYTES).refine((s) => !s.includes('\0'), 'Contains characters that cannot be stored.');

const attrs = z
  .record(z.string(), z.unknown())
  .refine((v) => !JSON.stringify(v).includes('\\u0000'), 'Contains characters that cannot be stored.')
  .refine((v) => JSON.stringify(v).length <= 200_000, 'Too large.');

export const ref = text(200, 1);
export const slug = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,59}$/, 'Use lowercase letters, numbers, - or _.');
const date = text(100, 1).refine((s) => !Number.isNaN(Date.parse(s)), 'Not a date.');

export const newClient = z.object({
  name: text(200, 1),
  slug: slug.optional(),
  stage: z.enum(STAGES).optional(),
  summary: text(100_000).optional(),
  attrs: attrs.optional(),
});
export const clientPatch = newClient.omit({ slug: true }).partial();

export const newSource = z.object({
  kind: z.enum(SOURCE_KINDS),
  title: text(500, 1),
  uri: text(4000).optional(),
  origin: text(2000).optional(),
  parent_id: ref.optional(),
  author: text(500).optional(),
  authored_at: date.optional(),
  captured_by: text(200).optional(),
  content_text: rawText.optional(),
  content_kind: z.enum(['verbatim', 'notes']).optional(),
  mime: z.string().max(200).regex(/^[\w.+-]+\/[\w.+-]+(\s*;\s*[\w-]+=[\w."-]+)*$/, 'Not a media type.').optional(),
  blob_base64: z.string().max(Math.ceil(MAX_BLOB_BYTES / 3) * 4 + 200_000).optional(),
  blob_name: text(300).optional(),
  sensitivity: z.enum(['public', 'internal', 'confidential']).optional(),
  attrs: attrs.optional(),
});

export const newLink = z.object({
  rel: z.enum(RELS),
  to_item: ref.optional(),
  to_source: ref.optional(),
  quote: text(5000).optional(),
  locator: text(500).optional(),
  note: text(5000).optional(),
});

export const newItem = z.object({
  type: z.enum(ITEM_TYPES),
  title: text(500, 1),
  body: text(200_000).optional(),
  status: text(50, 1).optional(),
  attrs: attrs.optional(),
  links: z.array(newLink).max(200).optional(),
});

export const itemPatch = z.object({
  title: text(500, 1).optional(),
  body: text(200_000).optional(),
  status: text(50, 1).optional(),
  attrs: attrs.optional(),
});

export const importBundle = z.object({
  sources: z.array(newSource.extend({ ref: ref.optional(), parent_ref: ref.optional() })).max(500).optional(),
  items: z.array(newItem.omit({ links: true }).extend({ ref: ref.optional() })).max(2000).optional(),
  links: z.array(newLink.extend({ from: ref })).max(10_000).optional(),
});

const count = (fallback: number, max: number) => z.coerce.number().int().min(0).max(max).default(fallback);
export const paging = { q: text(500).optional(), limit: count(500, 1000), offset: count(0, 1_000_000) };
