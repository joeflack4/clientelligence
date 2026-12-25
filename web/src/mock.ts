// An in-browser stand-in for the API, used only with VITE_MOCK=1. Everything here is invented.
// State lives in memory, so a full page reload starts again (the sign-in is remembered).
import { ITEM_TYPES, STATUSES, type Client, type Event, type Item, type ItemType, type LinkView, type Rel, type Source } from '../../shared/types.ts';

type MockSource = Omit<Source, 'citations'> & { content_text: string };
type MockItem = Omit<Item, 'evidence_count' | 'score'>;
interface MockLink { id: string; client_id: string; from_item: string; to_item: string | null; to_source: string | null; rel: Rel; quote: string | null; locator: string | null; note: string | null; created_at: string }

let n = 0;
const id = (p: string) => `${p}-${++n}`;
const at = (day: number) => new Date(Date.UTC(2026, 10, day, 15)).toISOString();

const clients: Client[] = [{
  id: 'c-1', slug: 'demo-bakery', name: 'Harbor Lane Bakery', stage: 'investigating',
  summary: '## Where things stand\nA **two-shop bakery** taking cake orders by phone and paper. Weekends are the pain.\n\n- Orders get lost between the shops\n- No view of what to bake tomorrow\n- See the [sample site](https://example.com)',
  attrs: { github_repo: 'example/harbor-lane', links: [{ label: 'Website', url: 'https://example.com' }] },
  created_at: at(1), updated_at: at(20),
}];
const sources: MockSource[] = [];
const items: MockItem[] = [];
const links: MockLink[] = [];
const events: Event[] = [];

function log(action: string, entity: Event['entity'], entity_id: string, summary: string, actor = 'demo', when = new Date().toISOString()) {
  events.unshift({ id: id('e'), at: when, actor, action, entity, entity_id, client_id: 'c-1', summary });
}

function source(clientId: string, s: Partial<MockSource> & { title: string }): MockSource {
  const made: MockSource = {
    id: id('s'), client_id: clientId, kind: 'note', uri: null, origin: null, parent_id: null, author: null, authored_at: null,
    captured_at: at(10), captured_by: 'demo', content_kind: 'verbatim', mime: null, blob_name: null, has_blob: false,
    size: s.content_text?.length ?? 0, sha256: `${(n * 2654435761 >>> 0).toString(16).padStart(8, '0')}`.repeat(8), sensitivity: 'internal', attrs: {}, content_text: '', ...s,
  };
  sources.push(made);
  return made;
}
function item(clientId: string, type: ItemType, title: string, extra: Partial<MockItem> = {}): MockItem {
  const made: MockItem = { id: id('i'), client_id: clientId, type, title, body: '', status: STATUSES[type][0]!, attrs: {}, created_by: 'demo', created_at: at(12), updated_at: at(12 + (n % 8)), ...extra };
  items.push(made);
  return made;
}
function link(from: MockItem, rel: Rel, to: MockItem | MockSource, quote: string | null = null, locator: string | null = null) {
  const isItem = items.includes(to as MockItem);
  const made: MockLink = { id: id('l'), client_id: from.client_id, from_item: from.id, rel, to_item: isItem ? to.id : null, to_source: isItem ? null : to.id, quote, locator, note: null, created_at: at(14) };
  links.push(made);
  return made;
}

const email = source('c-1', {
  kind: 'email', title: 'Re: weekend orders', origin: 'forwarded to us by the owner', author: 'Dana Reyes', authored_at: at(3), uri: 'gmail://thread/demo',
  content_text: 'Hi,\n\nLast Saturday we lost two cake orders because the slip stayed at the Pier shop.\nEvery Friday night I spend about three hours adding up what to bake.\nWe would love customers to order online, but the menu changes every week.\n\nAlso <script>alert("not run")</script> should show as text.\n\nThanks,\nDana',
});
const form = source('c-1', { kind: 'image', title: 'Photo of the paper order slip', parent_id: email.id, origin: 'attached to the email', has_blob: true, blob_name: 'slip.jpg', mime: 'image/jpeg', size: 184000, content_kind: 'notes', content_text: 'A carbon-copy slip with name, pickup date and flavour. No shop field.' });
const site = source('c-1', { kind: 'web_page', title: 'Homepage', uri: 'https://example.com/', origin: 'linked from the email signature', parent_id: email.id, sensitivity: 'public', content_text: 'Harbor Lane Bakery. Two shops: Pier and Orchard Street. Call to order cakes, 48 hours notice.' });
source('c-1', { kind: 'meeting_note', title: 'First call', origin: 'typed during the call', content_kind: 'notes', sensitivity: 'confidential', content_text: 'Owner wants one list per morning. Budget is small. Staff use their own phones.' });

const p1 = item('c-1', 'problem', 'Cake orders get lost between the two shops', { status: 'validated', attrs: { severity: 5, who: 'Customers and counter staff', impact: 'Lost sales and apologies' }, body: 'Paper slips live where the call was taken.\n\n- Nobody at the other shop can see them\n- The slip has **no shop field**' });
const p2 = item('c-1', 'problem', 'Working out the bake list takes three hours every Friday', { attrs: { severity: 4, who: 'Owner' } });
const p3 = item('c-1', 'problem', 'No online ordering', { attrs: { severity: 2 } });
const f1 = item('c-1', 'fact', 'The bakery has two shops', { attrs: { category: 'operations', confidence: 1 } });
const f2 = item('c-1', 'fact', 'Cakes need 48 hours notice', { attrs: { category: 'policy', confidence: 0.9 } });
item('c-1', 'fact', 'Staff are comfortable using phones', { status: 'inferred', attrs: { category: 'people', confidence: 0.6 } });
const i1 = item('c-1', 'idea', 'Shared order board both shops can see', { status: 'picked', attrs: { impact: 5, effort: 2, confidence: 4, version: 1 }, body: 'A phone-friendly list of orders, filtered by pickup day.' });
const i2 = item('c-1', 'idea', 'Friday bake list built from the orders', { status: 'shortlisted', attrs: { impact: 4, effort: 3, confidence: 3 } });
item('c-1', 'idea', 'Full web shop with card payments', { status: 'rejected', attrs: { impact: 3, effort: 5, confidence: 2 } });
item('c-1', 'idea', 'Text customers when a cake is ready', { attrs: { impact: 2, effort: 2, confidence: 3 } });
const d1 = item('c-1', 'demo', 'Order board clickable demo', { status: 'live', attrs: { url: 'https://example.com/demo', version: '1', repo: 'example/order-board' } });
const t1 = item('c-1', 'task', 'Ask for a week of order slips', { attrs: { assignee: 'joe', kind: 'investigate', due: '2026-12-28' } });
const t2 = item('c-1', 'task', 'Build version 2 of the order board', { status: 'doing', attrs: { assignee: 'builder-agent', kind: 'build', issue_url: 'https://github.com/example/harbor-lane/issues/1' } });
const q1 = item('c-1', 'question', 'Who updates an order when a customer calls back?');
const person = item('c-1', 'person', 'Dana Reyes', { attrs: { role: 'Owner', email: 'dana@example.com' } });
item('c-1', 'org', 'Harbor Lane Bakery', { attrs: { url: 'https://example.com', launch: '2018' } });
const brief = item('c-1', 'brief', 'Week one findings', { status: 'current', attrs: { audience: 'Joe' }, body: '# Findings\nThe biggest problem is *lost orders*. A shared board is cheap to try.' });
item('c-1', 'decision', 'No payments in the first version', { body: 'Keeps the demo small; the till already takes cards.' });

link(p1, 'evidence', email, 'we lost two cake orders because the slip stayed at the Pier shop', 'second paragraph');
link(p1, 'evidence', form, 'No shop field');
link(p2, 'evidence', email, 'Every Friday night I spend about three hours adding up what to bake.');
link(p3, 'evidence', email, 'We would love customers to order online');
link(f1, 'evidence', site, 'Two shops: Pier and Orchard Street.');
link(f2, 'evidence', site, '48 hours notice');
link(i1, 'evidence', f1);
link(i1, 'addresses', p1);
link(i2, 'addresses', p2);
link(d1, 'implements', i1);
link(t1, 'for', p1);
link(t2, 'for', d1);
link(q1, 'about', person);
link(brief, 'relates', p1);
log('create', 'source', email.id, 'Added email "Re: weekend orders"', 'joe', at(10));
log('create', 'item', p1.id, 'Added problem "Cake orders get lost between the two shops"', 'research-agent', at(12));
log('update', 'item', i1.id, 'Picked idea "Shared order board both shops can see"', 'joe', at(18));

const score = (i: MockItem) => (Number(i.attrs.impact ?? 3) * Number(i.attrs.confidence ?? 3)) / Number(i.attrs.effort ?? 3);
const view = (i: MockItem): Item => ({ ...i, evidence_count: links.filter((l) => l.from_item === i.id && l.rel === 'evidence').length, ...(i.type === 'idea' ? { score: score(i) } : {}) });
const sourceView = ({ content_text: _, ...s }: MockSource): Source => ({ ...s, citations: links.filter((l) => l.to_source === s.id).length });
const mini = (i: MockItem) => ({ id: i.id, type: i.type, title: i.title, status: i.status });
function linkView(l: MockLink): LinkView {
  const to = items.find((i) => i.id === l.to_item);
  const s = sources.find((x) => x.id === l.to_source);
  return { id: l.id, rel: l.rel, quote: l.quote, locator: l.locator, note: l.note, created_at: l.created_at, from: mini(items.find((i) => i.id === l.from_item)!), to_item: to ? mini(to) : null, to_source: s ? { id: s.id, kind: s.kind, title: s.title, uri: s.uri } : null };
}
function clientView(c: Client): Client {
  const counts: NonNullable<Client['counts']> = { sources: sources.filter((s) => s.client_id === c.id).length };
  for (const t of ITEM_TYPES) counts[t] = items.filter((i) => i.client_id === c.id && i.type === t).length;
  return { ...c, counts };
}
function addLink(from: MockItem, body: any) {
  const to = body.to_item ? items.find((i) => i.id === body.to_item) : sources.find((s) => s.id === body.to_source);
  if (to) return link(from, body.rel, to, body.quote ?? null, body.locator ?? null);
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const missing = () => json({ error: 'Not found.' }, 404);
const KEY = 'ci-mock-session';

export async function mockFetch(path: string, init: RequestInit): Promise<Response> {
  const method = init.method ?? 'GET';
  const url = new URL(path, 'http://mock');
  const body: any = typeof init.body === 'string' ? JSON.parse(init.body) : {};
  const parts = url.pathname.split('/').filter(Boolean).slice(1);
  const q = url.searchParams;

  if (parts[0] === 'auth') {
    if (parts[1] === 'login') { sessionStorage.setItem(KEY, body.username); return json({}); }
    if (parts[1] === 'logout') { sessionStorage.removeItem(KEY); return json({}); }
    const user = sessionStorage.getItem(KEY);
    return user ? json({ user, kind: 'admin' }) : json({ error: 'Sign in first.' }, 401);
  }
  if (!sessionStorage.getItem(KEY)) return json({ error: 'Sign in first.' }, 401);
  const [, resource, key, sub] = parts; // parts[0] is "v1"

  if (resource === 'clients') {
    if (!key) {
      if (method === 'GET') return json({ clients: clients.map(clientView) });
      if (clients.some((c) => c.slug === body.slug)) return json({ error: 'That slug is taken.' }, 409);
      const made: Client = { id: id('c'), summary: '', attrs: {}, created_at: at(20), updated_at: at(20), ...body };
      clients.push(made);
      return json(made, 201);
    }
    const c = clients.find((x) => x.slug === key);
    if (!c) return missing();
    const mine = items.filter((i) => i.client_id === c.id);
    if (!sub) {
      if (method === 'PATCH') Object.assign(c, body, { attrs: { ...c.attrs, ...body.attrs } });
      return json(clientView(c));
    }
    if (sub === 'overview') {
      const of = (t: ItemType) => mine.filter((i) => i.type === t).map(view);
      return json({
        client: clientView(c),
        top_problems: of('problem').filter((i) => ['open', 'validated'].includes(i.status)).sort((a, b) => Number(b.attrs.severity) - Number(a.attrs.severity)).slice(0, 8),
        key_facts: of('fact').sort((a, b) => Number(b.attrs.confidence) - Number(a.attrs.confidence)).slice(0, 12),
        top_ideas: of('idea').filter((i) => i.status !== 'rejected').sort((a, b) => b.score! - a.score!).slice(0, 8),
        open_questions: of('question').filter((i) => i.status !== 'answered'),
        open_tasks: of('task').filter((i) => i.status !== 'done'),
        demos: of('demo'), briefs: of('brief'),
        recent: events.filter((e) => e.client_id === c.id).slice(0, 20),
      });
    }
    if (sub === 'sources') {
      if (method === 'GET') {
        const list = sources.filter((s) => s.client_id === c.id).map(sourceView);
        return json({ sources: list, total: list.length });
      }
      const { blob_base64, ...rest } = body;
      const made = source(c.id, { ...rest, has_blob: !!blob_base64 });
      log('create', 'source', made.id, `Added source "${made.title}"`);
      return json({ source: sourceView(made), duplicate: false, redactions: 0 }, 201);
    }
    if (sub === 'items') {
      if (method === 'GET') {
        const list = mine.filter((i) => !q.get('type') || i.type === q.get('type')).map(view);
        return json({ items: list, total: list.length });
      }
      const { links: newLinks = [], ...rest } = body;
      const made = item(c.id, rest.type, rest.title, { ...rest, created_at: new Date().toISOString(), updated_at: new Date().toISOString() });
      for (const l of newLinks) addLink(made, l);
      log('create', 'item', made.id, `Added ${made.type} "${made.title}"`);
      return json(view(made), 201);
    }
    if (sub === 'search') {
      const needle = (q.get('q') ?? '').toLowerCase();
      const snippet = (t: string) => { const i = t.toLowerCase().indexOf(needle); return t.slice(Math.max(0, i - 40), Math.max(0, i) + 100); };
      return json({
        hits: [
          ...mine.filter((i) => `${i.title} ${i.body}`.toLowerCase().includes(needle)).map((i) => ({ kind: 'item', id: i.id, type: i.type, title: i.title, snippet: snippet(i.body) })),
          ...sources.filter((s) => s.client_id === c.id && `${s.title} ${s.content_text}`.toLowerCase().includes(needle)).map((s) => ({ kind: 'source', id: s.id, type: s.kind, title: s.title, snippet: snippet(s.content_text) })),
        ],
      });
    }
  }
  if (resource === 'sources') {
    const s = sources.find((x) => x.id === key);
    if (!s) return missing();
    const parent = sources.find((x) => x.id === s.parent_id);
    return json({ ...sourceView(s), content_text: s.content_text, parent: parent ? { id: parent.id, title: parent.title, kind: parent.kind } : null, children: sources.filter((x) => x.parent_id === s.id).map(sourceView), cited_by: links.filter((l) => l.to_source === s.id).map(linkView) });
  }
  if (resource === 'items') {
    const i = items.find((x) => x.id === key);
    if (!i) return missing();
    if (sub === 'links') { addLink(i, body); return json({}, 201); }
    if (method === 'DELETE') {
      items.splice(items.indexOf(i), 1);
      for (let k = links.length - 1; k >= 0; k--) if (links[k]!.from_item === i.id || links[k]!.to_item === i.id) links.splice(k, 1);
      log('delete', 'item', i.id, `Deleted ${i.type} "${i.title}"`);
      return new Response(null, { status: 204 });
    }
    if (method === 'PATCH') {
      Object.assign(i, body, { attrs: { ...i.attrs, ...body.attrs }, updated_at: new Date().toISOString() });
      log('update', 'item', i.id, `Updated ${i.type} "${i.title}"`);
    }
    const c = clients.find((x) => x.id === i.client_id)!;
    return json({ ...view(i), client: { slug: c.slug, name: c.name, attrs: c.attrs }, links_out: links.filter((l) => l.from_item === i.id).map(linkView), links_in: links.filter((l) => l.to_item === i.id).map(linkView) });
  }
  if (resource === 'links') {
    const k = links.findIndex((l) => l.id === key);
    if (k >= 0) links.splice(k, 1);
    return new Response(null, { status: 204 });
  }
  return missing();
}
