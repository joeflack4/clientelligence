#!/usr/bin/env node
// Clientelligence from the command line. No dependencies.
import { execFileSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';

const HELP = `ci: Clientelligence from the command line

  ci clients
  ci add-client <name> [--slug s] [--stage s] [--summary text] [--attrs json]
  ci overview <client>
  ci search <client> <words...>
  ci sources <client> [--kind k] [--parent id|none]
  ci source <id> [--raw]
  ci add-source <client> --kind k --title t [--uri u] (--file path | --text t)
                [--origin o] [--parent id] [--author a] [--authored-at date]
                [--content-kind verbatim|notes] [--sensitivity public|internal|confidential] [--by name]
  ci items <client> [--type t] [--status s] [--assignee a] [--q words]
  ci item <id>
  ci add-item <client> --type t --title t [--body b | --body-file f] [--status s] [--attrs json]
              [--evidence sourceId:"quote"]...
  ci update-item <id> [--title t] [--body b | --body-file f] [--status s] [--attrs json] [--assignee a]
  ci link <fromItemId> --rel r (--to-item id | --to-source id) [--quote q] [--locator l] [--note n]
  ci tasks [--assignee a] [--status s] [--all]
  ci import <client> <file.json>
  ci export <client>
  ci issue <itemId> [--repo owner/name] [--force] [--allow-public]

Add --json for machine output.
Settings: CI_URL and CI_TOKEN, or {"url": "...", "token": "..."} in ~/.config/clientelligence/config.json`;

const MAX_FILE = 10 * 1024 * 1024;
const TEXT_TYPES = {
  txt: 'text/plain', md: 'text/markdown', markdown: 'text/markdown', csv: 'text/csv', tsv: 'text/tab-separated-values',
  json: 'application/json', yaml: 'application/yaml', yml: 'application/yaml', xml: 'application/xml', html: 'text/html',
  htm: 'text/html', eml: 'message/rfc822', vtt: 'text/vtt', srt: 'text/plain', log: 'text/plain', js: 'text/javascript',
  ts: 'text/plain', py: 'text/plain', sql: 'text/plain', ics: 'text/calendar', vcf: 'text/vcard',
};
const FILE_TYPES = {
  pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp',
  svg: 'image/svg+xml', heic: 'image/heic', zip: 'application/zip', mp3: 'audio/mpeg', m4a: 'audio/mp4', mp4: 'video/mp4',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};

const OPTIONS = Object.fromEntries([
  ...['slug', 'stage', 'summary', 'attrs', 'kind', 'title', 'uri', 'file', 'text', 'origin', 'parent', 'author', 'authored-at',
    'captured-by', 'by', 'content-kind', 'sensitivity', 'mime', 'type', 'status', 'assignee', 'q', 'body', 'body-file', 'rel', 'to-item',
    'to-source', 'quote', 'locator', 'note', 'repo'].map((n) => [n, { type: 'string' }]),
  ...['json', 'raw', 'all', 'force', 'allow-public', 'help'].map((n) => [n, { type: 'boolean' }]),
  ['evidence', { type: 'string', multiple: true }],
]);

class Fail extends Error {}
const fail = (message) => {
  throw new Fail(message);
};

function settings() {
  let file = {};
  const configPath = path.join(homedir(), '.config', 'clientelligence', 'config.json');
  try {
    file = JSON.parse(readFileSync(configPath, 'utf8'));
  } catch (err) {
    // The parse error could quote the file, which holds the token.
    if (err.code !== 'ENOENT') fail(`Cannot read ${configPath} as JSON.`);
  }
  const url = process.env.CI_URL || file.url;
  const token = process.env.CI_TOKEN || file.token;
  if (!url || !token) fail(`Set CI_URL and CI_TOKEN, or put "url" and "token" in ${configPath}.`);
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    fail('CI_URL is not an address.');
  }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname);
  if (parsed.protocol !== 'https:' && !local) fail('CI_URL must use https, so that the token is not sent in the clear.');
  return { base: url.replace(/\/+$/, ''), token: String(token).trim() };
}

async function request(method, route, body) {
  const { base, token } = settings();
  let res;
  try {
    res = await fetch(`${base}/api/v1${route}`, {
      method,
      redirect: 'error',
      headers: { Authorization: `Bearer ${token}`, ...(body && { 'Content-Type': 'application/json' }) },
      ...(body && { body: JSON.stringify(body) }),
    });
  } catch (err) {
    // Only the cause code: fetch errors can quote headers.
    fail(`Cannot reach ${base} (${err.cause?.code ?? 'request failed'}).`);
  }
  if (!res.ok) {
    const answer = await res.json().catch(() => null);
    fail(`${res.status}: ${answer?.error ?? res.statusText}`);
  }
  return res;
}
const api = async (method, route, body) => {
  const res = await request(method, route, body);
  return res.status === 204 ? null : res.json();
};

const enc = encodeURIComponent;
const query = (values) => {
  const q = new URLSearchParams(Object.entries(values).filter(([, v]) => v !== undefined && v !== ''));
  return q.size ? `?${q}` : '';
};

/** Stored text is untrusted: keep terminal control codes off the screen. */
const clean = (s) => String(s ?? '').replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, '');
const line = (s, max = 80) => {
  const flat = clean(s).replace(/\s+/g, ' ');
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
};
function table(rows, columns) {
  if (!rows.length) return '(none)';
  const cells = [columns.map(([name]) => name), ...rows.map((r) => columns.map(([, get]) => line(get(r))))];
  const widths = columns.map((_, i) => Math.max(...cells.map((c) => c[i].length)));
  return cells.map((c) => c.map((v, i) => v.padEnd(widths[i])).join('  ').trimEnd()).join('\n');
}

const itemColumns = [
  ['id', (i) => i.id], ['type', (i) => i.type], ['status', (i) => i.status],
  ['ev', (i) => i.evidence_count], ['title', (i) => i.title],
];
const sourceColumns = [['id', (s) => s.id], ['kind', (s) => s.kind], ['cited', (s) => s.citations], ['title', (s) => s.title]];

function linkLine(l, direction) {
  const other = direction === 'out' ? (l.to_item ?? l.to_source) : l.from;
  const what = other.type ?? `source/${other.kind}`;
  return `  ${l.rel} ${direction === 'out' ? '→' : '←'} [${what}] ${line(other.title)} (${other.id})${l.quote ? `\n      "${line(l.quote, 200)}"` : ''}`;
}

function showItem(i) {
  return [
    `${i.type} · ${i.status}${i.score === undefined ? '' : ` · score ${i.score}`} · ${i.client.slug}`,
    clean(i.title), `id ${i.id}`,
    ...(Object.keys(i.attrs).length ? [`attrs ${clean(JSON.stringify(i.attrs))}`] : []),
    ...(i.body ? ['', clean(i.body)] : []),
    ...(i.links_out.length ? ['', 'Links from this:', ...i.links_out.map((l) => linkLine(l, 'out'))] : []),
    ...(i.links_in.length ? ['', 'Links to this:', ...i.links_in.map((l) => linkLine(l, 'in'))] : []),
  ].join('\n');
}

function showOverview(o) {
  const section = (title, items) => (items.length ? [``, `## ${title}`, table(items, itemColumns)] : []);
  return [
    `# ${clean(o.client.name)} (${o.client.slug}) · ${o.client.stage}`,
    clean(o.client.summary),
    ...section('Top problems', o.top_problems), ...section('Key facts', o.key_facts), ...section('Top ideas', o.top_ideas),
    ...section('Demos', o.demos), ...section('Open tasks', o.open_tasks), ...section('Open questions', o.open_questions),
    ...section('Briefs', o.briefs),
    '', '## Recent', table(o.recent, [['at', (e) => e.at.slice(0, 16)], ['who', (e) => e.actor], ['what', (e) => e.summary]]),
  ].join('\n');
}

function jsonFlag(value, name) {
  if (value === undefined) return undefined;
  try {
    const parsed = JSON.parse(value);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
  } catch {
    // Reported below.
  }
  return fail(`--${name} must be a JSON object.`);
}

const bodyFrom = (f) => (f['body-file'] ? readFileSync(f['body-file'], 'utf8') : f.body);

/** Text files go as text; everything else as the file itself. */
function fileSource(file, mimeFlag) {
  if (statSync(file).size > MAX_FILE) fail('Files can be at most 10 MB.');
  const data = readFileSync(file);
  const ext = path.extname(file).slice(1).toLowerCase();
  const isText = !data.includes(0) && (ext in TEXT_TYPES || mimeFlag?.startsWith('text/') || !(ext in FILE_TYPES));
  if (isText) {
    try {
      const content_text = new TextDecoder('utf-8', { fatal: true }).decode(data);
      return { content_text, mime: mimeFlag ?? TEXT_TYPES[ext] ?? 'text/plain', blob_name: path.basename(file) };
    } catch {
      // Not UTF-8: send the bytes.
    }
  }
  return { blob_base64: data.toString('base64'), mime: mimeFlag ?? FILE_TYPES[ext] ?? TEXT_TYPES[ext] ?? 'application/octet-stream', blob_name: path.basename(file) };
}

function evidenceLink(value) {
  const match = /^([0-9a-f-]{36})(?::([\s\S]*))?$/i.exec(value) ?? fail(`--evidence is sourceId:"quote".`);
  return { rel: 'evidence', to_source: match[1], ...(match[2] && { quote: match[2] }) };
}

async function createIssue(id, f) {
  const item = await api('GET', `/items/${enc(id)}`);
  if (!['problem', 'idea', 'task'].includes(item.type)) fail('Issues are made from a problem, idea or task.');
  if (item.attrs.issue_url && !f.force) fail(`This already has an issue: ${clean(item.attrs.issue_url)} (--force makes another).`);
  const repo = f.repo ?? item.client.attrs.github_repo ?? fail('Give --repo owner/name, or set github_repo on the client.');
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) fail('--repo is owner/name.');

  const gh = (args, input) => {
    try {
      return execFileSync('gh', args, { input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).trim();
    } catch (err) {
      return fail(`gh failed: ${clean(err.stderr || err.message).trim()}`);
    }
  };
  // Issues carry client information, so a public repository has to be asked for.
  if (!f['allow-public'] && gh(['repo', 'view', repo, '--json', 'visibility', '--jq', '.visibility']) === 'PUBLIC') {
    fail(`${repo} is public, and this issue would contain client information. Use a private repository, or --allow-public.`);
  }

  // A bare @name in an issue notifies that GitHub user, and stored text is not ours to trust.
  const quiet = (s) => String(s).replace(/(^|[^\w`])@(?=[A-Za-z0-9])/g, '$1@\u200b');
  const evidence = item.links_out.filter((l) => l.rel === 'evidence');
  const related = [
    ...item.links_out.filter((l) => l.rel !== 'evidence' && l.to_item).map((l) => `- ${l.rel}: ${l.to_item.title} (${l.to_item.type})`),
    ...item.links_in.map((l) => `- ${l.from.type} "${l.from.title}" ${l.rel} this`),
  ];
  const body = quiet([
    item.body || '_No description._',
    '',
    `**Client:** ${item.client.name} · **Type:** ${item.type} · **Status:** ${item.status}`,
    ...(evidence.length ? ['', '## Evidence', ...evidence.map((l) => {
      const to = l.to_source ?? l.to_item;
      return `- ${l.quote ? `"${l.quote.replace(/\s+/g, ' ')}" — ` : ''}${to.title}${l.locator ? ` (${l.locator})` : ''}`;
    })] : []),
    ...(related.length ? ['', '## Related', ...related] : []),
    '',
    `Clientelligence item \`${item.id}\` (\`ci item ${item.id}\`).`,
  ].join('\n'));
  const output = gh(['issue', 'create', '--repo', repo, '--title', quiet(item.title), '--body-file', '-'], body);
  const url = output.split('\n').findLast((l) => l.startsWith('https://')) ?? fail('gh did not answer with an issue address.');
  await api('PATCH', `/items/${enc(id)}`, { attrs: { issue_url: url } });
  return { issue_url: url };
}

async function run(argv) {
  const { values: f, positionals } = parseArgs({ args: argv, options: OPTIONS, allowPositionals: true });
  const [command, ...args] = positionals;
  if (!command || command === 'help' || f.help) return console.log(HELP);
  const need = (value, name) => value ?? fail(`Missing ${name}. See: ci help`);
  const arg = (i, name) => need(args[i], `<${name}>`);
  const print = (data, human) => console.log(f.json ? JSON.stringify(data, null, 2) : human(data));

  switch (command) {
    case 'clients':
      return print(await api('GET', '/clients'), (d) => table(d.clients, [
        ['slug', (c) => c.slug], ['stage', (c) => c.stage], ['sources', (c) => c.counts.sources],
        ['problems', (c) => c.counts.problem], ['ideas', (c) => c.counts.idea], ['name', (c) => c.name],
      ]));
    case 'add-client':
      return print(await api('POST', '/clients', { name: arg(0, 'name'), slug: f.slug, stage: f.stage, summary: f.summary, attrs: jsonFlag(f.attrs, 'attrs') }),
        (c) => `Added ${c.slug}`);
    case 'overview':
      return print(await api('GET', `/clients/${enc(arg(0, 'client'))}/overview`), showOverview);
    case 'search': {
      const slug = arg(0, 'client');
      need(args[1], '<words>');
      return print(await api('GET', `/clients/${enc(slug)}/search${query({ q: args.slice(1).join(' ') })}`), (d) =>
        d.hits.map((h) => `${h.kind}/${h.type}  ${h.id}  ${line(h.title)}\n    ${line(h.snippet, 200)}`).join('\n') || '(none)');
    }
    case 'sources':
      return print(await api('GET', `/clients/${enc(arg(0, 'client'))}/sources${query({ kind: f.kind, parent: f.parent, q: f.q })}`),
        (d) => table(d.sources, sourceColumns));
    case 'source': {
      const id = enc(arg(0, 'id'));
      if (f.raw) {
        const res = await request('GET', `/sources/${id}/raw`);
        const data = Buffer.from(await res.arrayBuffer());
        if (process.stdout.isTTY && !res.headers.get('content-type')?.startsWith('text/')) {
          fail('This is a binary file. Redirect it: ci source <id> --raw > file');
        }
        return process.stdout.write(process.stdout.isTTY ? clean(data.toString('utf8')) : data);
      }
      return print(await api('GET', `/sources/${id}`), (s) => [
        `${s.kind} · ${s.sensitivity} · ${s.content_kind}`, clean(s.title), `id ${s.id}`,
        ...[['uri', s.uri], ['origin', s.origin], ['author', s.author], ['authored', s.authored_at],
          ['captured', `${s.captured_at} by ${s.captured_by}`], ['parent', s.parent && `${s.parent.title} (${s.parent.id})`],
          ['file', s.has_blob && `${s.blob_name ?? 'unnamed'} ${s.mime ?? ''} ${s.size} bytes (--raw)`]]
          .filter(([, v]) => v).map(([k, v]) => `${k}: ${line(v, 200)}`),
        ...(s.children.length ? ['', 'Found in this:', table(s.children, sourceColumns)] : []),
        ...(s.cited_by.length ? ['', 'Cited by:', ...s.cited_by.map((l) => linkLine(l, 'in'))] : []),
        '', clean(s.content_text),
      ].join('\n'));
    }
    case 'add-source': {
      const slug = arg(0, 'client');
      if (!f.file === (f.text === undefined)) fail('Give exactly one of --file and --text.');
      const content = f.file ? fileSource(f.file, f.mime) : { content_text: f.text, mime: f.mime };
      const source = {
        kind: need(f.kind, '--kind'), title: need(f.title, '--title'), uri: f.uri, origin: f.origin, parent_id: f.parent,
        author: f.author, authored_at: f['authored-at'], captured_by: f.by ?? f['captured-by'], content_kind: f['content-kind'],
        sensitivity: f.sensitivity, ...content,
      };
      return print(await api('POST', `/clients/${enc(slug)}/sources`, source), (r) =>
        `${r.duplicate ? 'Already had' : 'Added'} ${r.source.id}${r.redactions ? ` (${r.redactions} secrets masked)` : ''}`);
    }
    case 'items':
      return print(await api('GET', `/clients/${enc(arg(0, 'client'))}/items${query({ type: f.type, status: f.status, assignee: f.assignee, q: f.q })}`),
        (d) => table(d.items, itemColumns));
    case 'item':
      return print(await api('GET', `/items/${enc(arg(0, 'id'))}`), showItem);
    case 'add-item': {
      const item = {
        type: need(f.type, '--type'), title: need(f.title, '--title'), body: bodyFrom(f), status: f.status,
        attrs: jsonFlag(f.attrs, 'attrs'), links: f.evidence?.map(evidenceLink),
      };
      return print(await api('POST', `/clients/${enc(arg(0, 'client'))}/items`, item), (i) => `Added ${i.id}`);
    }
    case 'update-item': {
      const attrs = jsonFlag(f.attrs, 'attrs');
      const patch = {
        title: f.title, body: bodyFrom(f), status: f.status,
        attrs: f.assignee === undefined ? attrs : { ...attrs, assignee: f.assignee || null },
      };
      if (Object.values(patch).every((v) => v === undefined)) fail('Nothing to change.');
      return print(await api('PATCH', `/items/${enc(arg(0, 'id'))}`, patch), (i) => `Updated ${i.id} (${i.status})`);
    }
    case 'link': {
      const link = { rel: need(f.rel, '--rel'), to_item: f['to-item'], to_source: f['to-source'], quote: f.quote, locator: f.locator, note: f.note };
      return print(await api('POST', `/items/${enc(arg(0, 'from'))}/links`, link), (l) => `Linked ${l.id}`);
    }
    case 'tasks': {
      const status = f.status ?? (f.all ? undefined : 'todo,doing,blocked');
      return print(await api('GET', `/tasks${query({ assignee: f.assignee, status })}`), (d) => table(d.items, [
        ['id', (i) => i.id], ['client', (i) => i.client_slug], ['status', (i) => i.status],
        ['assignee', (i) => i.attrs.assignee], ['due', (i) => i.attrs.due], ['title', (i) => i.title],
      ]));
    }
    case 'import': {
      const slug = arg(0, 'client');
      let bundle;
      try {
        bundle = JSON.parse(readFileSync(arg(1, 'file.json'), 'utf8'));
      } catch (err) {
        fail(`Cannot read the bundle: ${err.code ?? 'not JSON'}`);
      }
      return print(await api('POST', `/clients/${enc(slug)}/import`, bundle), (r) =>
        `Imported ${r.sources} sources (${r.duplicates} already there), ${r.items} items, ${r.links} links`);
    }
    case 'export':
      return console.log(JSON.stringify(await api('GET', `/clients/${enc(arg(0, 'client'))}/export`), null, 2));
    case 'issue':
      return print(await createIssue(arg(0, 'itemId'), f), (r) => r.issue_url);
    default:
      return fail(`Unknown command "${clean(command)}". See: ci help`);
  }
}

run(process.argv.slice(2)).catch((err) => {
  console.error(err instanceof Fail || err.code?.startsWith?.('ERR_PARSE_ARGS') || err.code === 'ENOENT' ? err.message : err.stack);
  process.exitCode = 1;
});
