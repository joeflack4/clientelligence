import { beforeAll, describe, expect, it } from 'vitest';
import { DEMO_SLUG, demoBundle, seedDemo } from '../server/seed/demo';
import { agent, setup, type App } from './helpers';

let app: App;
let db: Awaited<ReturnType<typeof setup>>['db'];
beforeAll(async () => {
  ({ app, db } = await setup());
});

const api = () => agent(app);
const base = '/api/v1/clients/acme';
const card = '4111 1111 ' + '1111 1111';

describe('demo data', () => {
  it('is seeded once, with quotes that appear in their sources', async () => {
    await seedDemo(db);
    const [{ n }] = (await db.query(`SELECT count(*)::int AS n FROM clients`)) as [{ n: number }];
    expect(n).toBe(1);
    for (const link of demoBundle.links.filter((l) => l.quote)) {
      const source = demoBundle.sources.find((s) => s.ref === link.to_source)!;
      expect(source.content_text, link.quote).toContain(link.quote);
    }
    const out = (await api().get(`/api/v1/clients/${DEMO_SLUG}/export`)).body;
    expect(out.sources).toHaveLength(8);
    expect(out.sources.filter((s: any) => s.parent_id)).toHaveLength(4);
    const count = (type: string) => out.items.filter((i: any) => i.type === type).length;
    expect([count('problem'), count('idea'), count('demo'), count('task'), count('question'), count('person'), count('brief')])
      .toEqual([5, 6, 2, 6, 3, 2, 1]);
    expect(count('fact')).toBeGreaterThanOrEqual(12);
  });

  it('orders the overview', async () => {
    const o = (await api().get(`/api/v1/clients/${DEMO_SLUG}/overview`)).body;
    const severities = o.top_problems.map((p: any) => p.attrs.severity);
    expect(severities).toEqual([...severities].sort((a, b) => b - a));
    const scores = o.top_ideas.map((i: any) => i.score);
    expect(scores).toEqual([...scores].sort((a, b) => b - a));
    expect(scores[0]).toBe(12.5);
    expect(o.top_ideas.map((i: any) => i.status)).not.toContain('rejected');
    expect(o.key_facts).toHaveLength(12);
    expect(o.key_facts[0].attrs.confidence).toBe(1);
    expect(o.open_tasks.map((t: any) => t.status)).not.toContain('done');
    expect(o.open_tasks[0].attrs.due).toBe('2026-03-18');
    expect(o.open_questions).toHaveLength(2);
    expect(o.briefs[0].status).toBe('current');
    expect(o.recent).toHaveLength(20);
    expect(o.client.counts.sources).toBe(8);
  });

  it('lists tasks across clients for an assignee', async () => {
    const tasks = (await api().get('/api/v1/tasks?assignee=demo-agent&status=todo,doing')).body;
    expect(tasks.total).toBe(2);
    expect(tasks.items[0]).toMatchObject({ type: 'task', client_slug: DEMO_SLUG });
  });
});

describe('records', () => {
  it('creates, reads, updates and lists clients', async () => {
    const made = await api().post('/api/v1/clients', { name: 'Acme', attrs: { github_repo: 'o/r', keep: 1 } });
    expect(made.status).toBe(201);
    expect(made.body).toMatchObject({ slug: 'acme', stage: 'lead', counts: { sources: 0 } });
    expect((await api().post('/api/v1/clients', { name: 'Acme' })).status).toBe(409);
    expect((await api().post('/api/v1/clients', { name: '!!!' })).status).toBe(400);
    const patched = await api().patch(base, { stage: 'investigating', attrs: { keep: null, more: 2 } });
    expect(patched.body).toMatchObject({ stage: 'investigating', attrs: { github_repo: 'o/r', more: 2 } });
    expect(patched.body.attrs).not.toHaveProperty('keep');
    expect((await api().get('/api/v1/clients')).body.clients.map((c: any) => c.slug)).toContain('acme');
    expect((await api().get('/api/v1/clients/none')).status).toBe(404);
  });

  it('ingests once, redacts, and keeps the file', async () => {
    const source = { kind: 'email', title: 'Login details', content_text: `  Password: abc123\nCard ${card}\nHello  ` };
    const first = await api().post(`${base}/sources`, source);
    expect(first.status).toBe(201);
    expect(first.body).toMatchObject({ duplicate: false, redactions: 2 });
    expect(first.body.source).toMatchObject({ captured_by: 'writer-agent', has_blob: false, citations: 0 });
    expect(first.body.source).not.toHaveProperty('content_text');
    const again = await api().post(`${base}/sources`, { ...source, title: 'Sent twice' });
    expect([again.status, again.body.duplicate, again.body.source.id]).toEqual([200, true, first.body.source.id]);
    const read = (await api().get(`/api/v1/sources/${first.body.source.id}`)).body;
    expect(read.content_text).toBe('  Password: [REDACTED:password]\nCard [REDACTED:card]\nHello  ');
    const events = (await api().get('/api/v1/events?client=acme')).body.events;
    expect(events.filter((e: any) => e.entity === 'source')).toHaveLength(1);
  });

  it('redacts text files and serves every file as a sandboxed download', async () => {
    const html = '<script>alert(1)</script>\npassword: abc123\n';
    const made = await api().post(`${base}/sources`, {
      kind: 'web_page', title: 'Page', mime: 'text/html', blob_name: 'p"a\nge ü.html', blob_base64: Buffer.from(html).toString('base64'),
    });
    expect(made.body).toMatchObject({ redactions: 1, source: { has_blob: true, mime: 'text/html' } });
    const raw = await api().get(`/api/v1/sources/${made.body.source.id}/raw`);
    expect(raw.text).toBe('<script>alert(1)</script>\npassword: [REDACTED:password]\n');
    expect(raw.headers['content-disposition']).toMatch(/^attachment; filename="p_a ge _\.html"; filename\*=UTF-8''/);
    expect(raw.headers['x-content-type-options']).toBe('nosniff');
    expect(raw.headers['content-security-policy']).toContain('sandbox');

    const bytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 1, 2, 3]);
    const image = await api().post(`${base}/sources`, { kind: 'image', title: 'Dot', mime: 'image/png', blob_base64: bytes.toString('base64') });
    const got = await api().get(`/api/v1/sources/${image.body.source.id}/raw`).buffer(true).parse((res, done) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () => done(null, Buffer.concat(chunks)));
    });
    expect(Buffer.compare(got.body as Buffer, bytes)).toBe(0);

    const plain = await api().post(`${base}/sources`, { kind: 'note', title: 'Plain', content_text: 'just text' });
    const text = await api().get(`/api/v1/sources/${plain.body.source.id}/raw`);
    expect([text.text, text.headers['content-type']]).toEqual(['just text', 'text/plain; charset=utf-8']);
  });

  it('caps a file at 10 MB', async () => {
    const big = Buffer.alloc(10 * 1024 * 1024 + 1).toString('base64');
    expect((await api().post(`${base}/sources`, { kind: 'other', title: 'Big', blob_base64: big })).status).toBe(413);
    const ok = Buffer.alloc(2 * 1024 * 1024).toString('base64');
    expect((await api().post(`${base}/sources`, { kind: 'other', title: 'Fine', blob_base64: ok })).status).toBe(201);
    expect((await api().post(`${base}/items`, { type: 'fact', title: 'x', body: 'y'.repeat(2_000_000) })).status).toBe(413);
  });

  it('keeps items, statuses, attrs and links in both directions', async () => {
    const source = (await api().post(`${base}/sources`, { kind: 'note', title: 'S', content_text: 'we lose orders' })).body.source;
    const problem = await api().post(`${base}/items`, {
      type: 'problem', title: 'Lost orders', attrs: { severity: 4 },
      links: [{ rel: 'evidence', to_source: source.id, quote: 'lose orders', locator: 'line 1' }],
    });
    expect(problem.status).toBe(201);
    expect(problem.body).toMatchObject({ status: 'open', evidence_count: 1, created_by: 'writer-agent', client: { slug: 'acme' } });
    const idea = (await api().post(`${base}/items`, { type: 'idea', title: 'Fix', attrs: { impact: 5, effort: 2 } })).body;
    expect(idea.score).toBe(7.5);
    const link = await api().post(`/api/v1/items/${idea.id}/links`, { rel: 'addresses', to_item: problem.body.id });
    expect(link.status).toBe(201);

    const read = (await api().get(`/api/v1/items/${problem.body.id}`)).body;
    expect(read.links_out[0]).toMatchObject({ rel: 'evidence', quote: 'lose orders', to_source: { id: source.id, title: 'S' } });
    expect(read.links_in[0]).toMatchObject({ rel: 'addresses', from: { id: idea.id, title: 'Fix' } });
    const detail = (await api().get(`/api/v1/sources/${source.id}`)).body;
    expect(detail.citations).toBe(1);
    expect(detail.cited_by[0].from.title).toBe('Lost orders');

    const patched = await api().patch(`/api/v1/items/${problem.body.id}`, { status: 'validated', attrs: { who: 'all' } });
    expect(patched.body).toMatchObject({ status: 'validated', attrs: { severity: 4, who: 'all' } });
    expect((await api().patch(`/api/v1/items/${problem.body.id}`, { status: 'done' })).status).toBe(400);
    expect((await api().post(`${base}/items`, { type: 'task', title: 't', status: 'open' })).status).toBe(400);
    expect((await api().post(`/api/v1/items/${idea.id}/links`, { rel: 'relates' })).status).toBe(400);
    expect((await api().post(`/api/v1/items/${idea.id}/links`, { rel: 'relates', to_item: problem.body.id, to_source: source.id })).status).toBe(400);

    // Nothing crosses from one client to another, and a bad link leaves no item behind.
    const [other] = (await db.query(`SELECT i.id FROM items i JOIN clients c ON c.id = i.client_id WHERE c.slug = $1 LIMIT 1`, [DEMO_SLUG])) as [{ id: string }];
    expect((await api().post(`/api/v1/items/${idea.id}/links`, { rel: 'relates', to_item: other.id })).status).toBe(400);
    const failed = await api().post(`${base}/items`, { type: 'fact', title: 'Orphan', links: [{ rel: 'evidence', to_item: other.id }] });
    expect(failed.status).toBe(400);
    expect((await api().get(`${base}/items?q=Orphan`)).body.total).toBe(0);

    const list = (await api().get(`${base}/items?type=problem&status=validated`)).body;
    expect([list.total, list.items[0].title]).toEqual([1, 'Lost orders']);

    expect((await api().delete(`/api/v1/links/${link.body.id}`)).status).toBe(204);
    expect((await api().get(`/api/v1/items/${problem.body.id}`)).body.links_in).toEqual([]);
    expect((await api().delete(`/api/v1/items/${problem.body.id}`)).status).toBe(204);
    expect((await api().get(`/api/v1/items/${problem.body.id}`)).status).toBe(404);
    expect((await api().get(`/api/v1/sources/${source.id}`)).body.citations).toBe(0);
    expect((await api().get('/api/v1/items/not-an-id')).status).toBe(404);
  });

  it('redacts items and quotes too', async () => {
    const made = (await api().post(`${base}/items`, { type: 'fact', title: 'wifi', body: 'password: abc123', attrs: { password: 'abc123' } })).body;
    expect(JSON.stringify(made)).not.toContain('abc123');
  });

  it('imports with refs, all or nothing', async () => {
    const bundle = {
      sources: [
        { ref: 'child', parent_ref: 'mail', kind: 'document', title: 'Attachment', content_text: 'attached' },
        { ref: 'mail', kind: 'email', title: 'Mail', content_text: 'see attached' },
        { ref: 'copy', kind: 'email', title: 'Mail again', content_text: 'see attached' },
      ],
      items: [{ ref: 'p', type: 'problem', title: 'Imported problem' }, { ref: 'i', type: 'idea', title: 'Imported idea' }],
      links: [{ from: 'p', rel: 'evidence', to_source: 'copy' }, { from: 'i', rel: 'addresses', to_item: 'p' }],
    };
    const done = await api().post(`${base}/import`, bundle);
    expect(done.status).toBe(201);
    expect(done.body).toMatchObject({ sources: 2, duplicates: 1, items: 2, links: 2 });
    expect(done.body.refs.copy).toBe(done.body.refs.mail);
    const child = (await api().get(`/api/v1/sources/${done.body.refs.child}`)).body;
    expect(child.parent).toMatchObject({ id: done.body.refs.mail, title: 'Mail' });
    const mail = (await api().get(`/api/v1/sources/${done.body.refs.mail}`)).body;
    expect(mail.children.map((c: any) => c.id)).toEqual([done.body.refs.child]);
    const tree = (await api().get(`${base}/sources?parent=${done.body.refs.mail}`)).body;
    expect(tree.total).toBe(1);

    const before = (await api().get(`${base}/items`)).body.total;
    const bad = await api().post(`${base}/import`, { items: [{ type: 'fact', title: 'half' }], links: [{ from: 'nope', rel: 'relates', to_item: 'nope' }] });
    expect(bad.status).toBeGreaterThanOrEqual(400);
    expect((await api().get(`${base}/items`)).body.total).toBe(before);
    const loop = await api().post(`${base}/import`, { sources: [
      { ref: 'a', parent_ref: 'b', kind: 'note', title: 'a', content_text: 'a' },
      { ref: 'b', parent_ref: 'a', kind: 'note', title: 'b', content_text: 'b' },
    ] });
    expect(loop.status).toBe(400);
  });

  it('exports without files', async () => {
    const res = await api().get(`${base}/export`);
    expect(res.body.client.slug).toBe('acme');
    expect(res.body.sources.length).toBeGreaterThan(3);
    expect(res.text).not.toContain('"blob"');
    expect(res.text).not.toContain('blob_base64');
  });

  it('searches sources and items', async () => {
    const hits = (await api().get(`/api/v1/clients/${DEMO_SLUG}/search?q=retyping`)).body.hits;
    expect(new Set(hits.map((h: any) => h.kind))).toEqual(new Set(['item', 'source']));
    expect(hits[0].snippet.toLowerCase()).toContain('retyp');
    // A part of a word and an address are found by the plain match.
    expect((await api().get(`/api/v1/clients/${DEMO_SLUG}/search?q=croiss`)).body.hits.length).toBeGreaterThan(0);
    expect((await api().get(`/api/v1/clients/${DEMO_SLUG}/search?q=harborlane.example`)).body.hits.length).toBeGreaterThan(0);
    for (const q of ['%', "'; drop table items; --", '"unclosed', '']) {
      expect((await api().get(`/api/v1/clients/${DEMO_SLUG}/search?q=${encodeURIComponent(q)}`)).status).toBe(200);
    }
    expect((await api().get('/api/v1/clients/acme/search?q=retyping')).body.hits).toEqual([]);
  });
});
