// The contract between the server, the web app, the CLI and agents. JSON uses these exact field names.

export const STAGES = ['lead', 'investigating', 'ideating', 'building', 'onboarding', 'active', 'paused', 'closed'] as const;
export type Stage = (typeof STAGES)[number];

export const SOURCE_KINDS = ['email', 'web_page', 'document', 'image', 'meeting_note', 'chat', 'transcript', 'repo', 'note', 'other'] as const;
export type SourceKind = (typeof SOURCE_KINDS)[number];

export const ITEM_TYPES = ['fact', 'problem', 'idea', 'demo', 'task', 'question', 'person', 'org', 'brief', 'decision'] as const;
export type ItemType = (typeof ITEM_TYPES)[number];

/** Allowed statuses per type. The first is the default. */
export const STATUSES: Record<ItemType, readonly string[]> = {
  fact: ['verified', 'inferred', 'disputed', 'stale'],
  problem: ['open', 'validated', 'addressed', 'dismissed'],
  idea: ['new', 'shortlisted', 'picked', 'building', 'demoed', 'rejected'],
  demo: ['planned', 'building', 'live', 'shown', 'retired'],
  task: ['todo', 'doing', 'blocked', 'done'],
  question: ['open', 'asked', 'answered'],
  person: ['active'],
  org: ['active'],
  brief: ['draft', 'current', 'superseded'],
  decision: ['made', 'reversed'],
};

export const RELS = ['evidence', 'addresses', 'implements', 'iterates', 'about', 'blocks', 'relates', 'answers', 'for'] as const;
export type Rel = (typeof RELS)[number];

export interface Client {
  id: string; slug: string; name: string; stage: Stage; summary: string;
  /** Known keys: github_repo ("owner/name", where issues go), links ({label,url}[]). */
  attrs: Record<string, unknown>;
  created_at: string; updated_at: string;
  /** On list and get. */
  counts?: { sources: number } & Partial<Record<ItemType, number>>;
}

/** List form. `content_text` and `children`/`cited_by` come only from GET /sources/:id. The blob only from /raw. */
export interface Source {
  id: string; client_id: string; kind: SourceKind; title: string;
  uri: string | null; origin: string | null; parent_id: string | null;
  author: string | null; authored_at: string | null;
  captured_at: string; captured_by: string | null;
  content_kind: 'verbatim' | 'notes';
  mime: string | null; blob_name: string | null; has_blob: boolean; size: number;
  sha256: string; sensitivity: 'public' | 'internal' | 'confidential';
  attrs: Record<string, unknown>;
  /** How many links point at this source. */
  citations: number;
}
export interface SourceDetail extends Source {
  content_text: string;
  parent: Pick<Source, 'id' | 'title' | 'kind'> | null;
  children: Source[];
  cited_by: LinkView[];
}

export interface Item {
  id: string; client_id: string; type: ItemType; title: string; body: string; status: string;
  attrs: Record<string, unknown>;
  created_by: string | null; created_at: string; updated_at: string;
  /** Number of `evidence` links going out. */
  evidence_count: number;
  /** Ideas only: impact × confidence ÷ effort (each defaults to 3). */
  score?: number;
  /** Only from GET /tasks, which spans clients. */
  client_slug?: string;
}
export interface ItemDetail extends Item {
  client: Pick<Client, 'slug' | 'name' | 'attrs'>;
  /** Links from this item. */
  links_out: LinkView[];
  /** Links to this item. */
  links_in: LinkView[];
}

/** A link with both ends resolved enough to show. */
export interface LinkView {
  id: string; rel: Rel; quote: string | null; locator: string | null; note: string | null; created_at: string;
  from: Pick<Item, 'id' | 'type' | 'title' | 'status'>;
  to_item: Pick<Item, 'id' | 'type' | 'title' | 'status'> | null;
  to_source: Pick<Source, 'id' | 'kind' | 'title' | 'uri'> | null;
}

export interface NewLink { rel: Rel; to_item?: string; to_source?: string; quote?: string; locator?: string; note?: string }
export interface NewItem { type: ItemType; title: string; body?: string; status?: string; attrs?: Record<string, unknown>; links?: NewLink[] }
export interface NewSource {
  kind: SourceKind; title: string; uri?: string; origin?: string; parent_id?: string;
  author?: string; authored_at?: string; captured_by?: string;
  content_text?: string; content_kind?: 'verbatim' | 'notes';
  mime?: string; blob_base64?: string; blob_name?: string;
  sensitivity?: 'public' | 'internal' | 'confidential'; attrs?: Record<string, unknown>;
}
/** POST /sources answers with the source and whether it already existed (same sha256). */
export interface IngestResult { source: Source; duplicate: boolean; redactions: number }

export interface Overview {
  client: Client;
  top_problems: Item[];   // by severity, open or validated, up to 8
  key_facts: Item[];      // by confidence then evidence, up to 12
  top_ideas: Item[];      // by score, not rejected, up to 8
  open_questions: Item[];
  open_tasks: Item[];
  demos: Item[];
  briefs: Item[];         // status current first
  recent: Event[];        // up to 20
}

export interface Event { id: string; at: string; actor: string; action: string; entity: 'client' | 'source' | 'item' | 'link'; entity_id: string; client_id: string | null; summary: string }

export interface SearchHit { kind: 'source' | 'item'; id: string; type: string; title: string; snippet: string }

/** Bulk import. `ref` is any caller-chosen string; links and parents may use refs or real ids. */
export interface ImportBundle {
  sources?: (NewSource & { ref?: string; parent_ref?: string })[];
  items?: (Omit<NewItem, 'links'> & { ref?: string })[];
  links?: { from: string; rel: Rel; to_item?: string; to_source?: string; quote?: string; locator?: string; note?: string }[];
}
export interface ImportResult { sources: number; duplicates: number; items: number; links: number; refs: Record<string, string> }

export interface Me { user: string; kind: 'admin' | 'token' }
export interface ApiError { error: string }
