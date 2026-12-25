import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { SOURCE_KINDS, type IngestResult, type NewSource, type Source, type SourceKind } from '../../../shared/types.ts';
import { api, enc, v1 } from '../api.ts';
import { date, words } from '../format.ts';
import { sourcePath } from '../meta.ts';
import { Badge, Card, Empty, ErrorText, Field, KindBadge, Loaded, Page, useAction, useLoad } from '../ui.tsx';
import { useClient } from './ClientShell.tsx';

/** Parents before children, with depth. A child whose parent is not in the list sits at the top. */
function tree(sources: Source[]): { source: Source; depth: number }[] {
  const ids = new Set(sources.map((s) => s.id));
  const kids = new Map<string, Source[]>();
  for (const s of sources) {
    const key = s.parent_id && ids.has(s.parent_id) ? s.parent_id : '';
    kids.set(key, [...(kids.get(key) ?? []), s]);
  }
  const out: { source: Source; depth: number }[] = [];
  const seen = new Set<string>();
  const walk = (key: string, depth: number) => {
    for (const s of kids.get(key) ?? []) {
      if (seen.has(s.id)) continue;
      seen.add(s.id);
      out.push({ source: s, depth });
      walk(s.id, depth + 1);
    }
  };
  walk('', 0);
  for (const s of sources) if (!seen.has(s.id)) out.push({ source: s, depth: 0 });
  return out;
}

export function Sources() {
  const { slug, refresh } = useClient();
  const list = useLoad(() => api.get<{ sources: Source[]; total: number }>(v1(`/clients/${enc(slug)}/sources?limit=500`)), slug);
  const [kind, setKind] = useState('');
  const [adding, setAdding] = useState(false);
  const [notice, setNotice] = useState<{ text: string; id: string } | null>(null);

  return (
    <Page title="Sources" intro="The raw material, and where each piece came from."
      actions={<button className="btn primary" onClick={() => setAdding((a) => !a)}>Add source</button>}>
      {adding && (
        <AddSource
          slug={slug}
          sources={list.data?.sources ?? []}
          onCancel={() => setAdding(false)}
          onAdded={(r) => {
            setAdding(false);
            setNotice({
              id: r.source.id,
              text: `${r.duplicate ? 'Already here, nothing changed' : 'Added'}: ${r.source.title}${r.redactions ? ` (${r.redactions} secret${r.redactions === 1 ? '' : 's'} redacted)` : ''}`,
            });
            list.reload();
            refresh();
          }}
        />
      )}
      {notice && <p className="ok" role="status"><Link to={sourcePath(slug, notice.id)}>{notice.text}</Link></p>}
      <Loaded from={list}>
        {({ sources, total }) => {
          const shown = tree(kind ? sources.filter((s) => s.kind === kind) : sources);
          return (
            <>
              <div className="filters">
                <label className="inline">
                  Kind
                  <select value={kind} onChange={(e) => setKind(e.target.value)}>
                    <option value="">All</option>
                    {SOURCE_KINDS.map((k) => <option key={k} value={k}>{words(k)}</option>)}
                  </select>
                </label>
                <span className="muted small">{shown.length} of {total}</span>
              </div>
              {shown.length === 0 ? <Empty>No sources{kind ? ' of this kind' : ' yet'}.</Empty> : (
                <ul className="rows card tree">
                  {shown.map(({ source: s, depth }) => (
                    <li key={s.id} className={depth ? 'child' : ''} style={{ ['--depth' as string]: Math.min(depth, 5) }}>
                      <Link to={sourcePath(slug, s.id)} className="entry">
                        <span className="entry-main"><KindBadge kind={s.kind} /><span className="entry-title">{s.title}</span></span>
                        <span className="entry-meta">
                          {s.origin && <span>{s.origin}</span>}
                          {s.author && <span>{s.author}</span>}
                          <span>{date(s.authored_at ?? s.captured_at)}</span>
                          <span>{s.citations} citation{s.citations === 1 ? '' : 's'}</span>
                          <Badge tone={`sens-${s.sensitivity}`}>{s.sensitivity}</Badge>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </>
          );
        }}
      </Loaded>
    </Page>
  );
}

const MAX_BLOB = 10 * 1024 * 1024;

const base64 = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).replace(/^data:[^,]*,/, ''));
    reader.onerror = () => reject(new Error('Could not read the file.'));
    reader.readAsDataURL(file);
  });

function AddSource({ slug, sources, onAdded, onCancel }: { slug: string; sources: Source[]; onAdded: (r: IngestResult) => void; onCancel: () => void }) {
  const [v, setV] = useState({ kind: 'note', title: '', uri: '', origin: '', author: '', authored_at: '', parent_id: '', content_text: '', content_kind: 'verbatim', sensitivity: 'internal' });
  const [file, setFile] = useState<File | null>(null);
  const action = useAction();
  const set = (name: keyof typeof v) => (e: { target: { value: string } }) => setV((o) => ({ ...o, [name]: e.target.value }));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void action.run(async () => {
      if (file && file.size > MAX_BLOB) throw new Error('The file is larger than 10 MB.');
      if (!file && !v.content_text.trim() && !v.uri.trim()) throw new Error('Paste some text, pick a file or give a URI.');
      const next: NewSource = {
        kind: v.kind as SourceKind,
        title: v.title.trim() || file?.name || '',
        uri: v.uri.trim() || undefined,
        origin: v.origin.trim() || undefined,
        author: v.author.trim() || undefined,
        authored_at: v.authored_at ? new Date(`${v.authored_at}T12:00:00`).toISOString() : undefined,
        parent_id: v.parent_id || undefined,
        content_text: v.content_text || undefined,
        content_kind: v.content_kind as 'verbatim' | 'notes',
        sensitivity: v.sensitivity as NewSource['sensitivity'],
        ...(file ? { blob_base64: await base64(file), blob_name: file.name, mime: file.type || 'application/octet-stream' } : {}),
      };
      // Text files are readable and quotable, so keep their text too.
      if (file && !next.content_text && /^text\/|json$|\.(md|txt|csv|eml)$/i.test(`${file.type} ${file.name}`)) next.content_text = await file.text();
      onAdded(await api.post<IngestResult>(v1(`/clients/${enc(slug)}/sources`), next));
    });
  };

  return (
    <Card title="Add source">
      <form className="form" onSubmit={submit}>
        <Field label="Kind"><select value={v.kind} onChange={set('kind')}>{SOURCE_KINDS.map((k) => <option key={k} value={k}>{words(k)}</option>)}</select></Field>
        <Field label="Title"><input required={!file} value={v.title} onChange={set('title')} /></Field>
        <Field label="Where the original is (URI)"><input value={v.uri} onChange={set('uri')} /></Field>
        <Field label="How it reached us"><input placeholder="forwarded by email, crawled from homepage…" value={v.origin} onChange={set('origin')} /></Field>
        <Field label="Author"><input value={v.author} onChange={set('author')} /></Field>
        <Field label="Written on"><input type="date" value={v.authored_at} onChange={set('authored_at')} /></Field>
        <Field label="Found inside">
          <select value={v.parent_id} onChange={set('parent_id')}>
            <option value="">Nothing (top level)</option>
            {sources.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
          </select>
        </Field>
        <Field label="Sensitivity">
          <select value={v.sensitivity} onChange={set('sensitivity')}>
            <option>public</option><option>internal</option><option>confidential</option>
          </select>
        </Field>
        <Field label="Text" wide><textarea rows={7} value={v.content_text} onChange={set('content_text')} /></Field>
        <Field label="The text is">
          <select value={v.content_kind} onChange={set('content_kind')}>
            <option value="verbatim">the original, word for word</option>
            <option value="notes">our notes about it</option>
          </select>
        </Field>
        <Field label="Original file (up to 10 MB)"><input type="file" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></Field>
        <div className="form-foot">
          <ErrorText>{action.error}</ErrorText>
          <div className="row">
            <button className="btn primary" disabled={action.busy}>{action.busy ? 'Adding…' : 'Add source'}</button>
            <button type="button" className="btn" onClick={onCancel}>Cancel</button>
          </div>
        </div>
      </form>
    </Card>
  );
}
