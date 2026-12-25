import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ITEM_TYPES, RELS, type Item, type ItemDetail, type LinkView, type NewLink, type Rel, type Source } from '../../../shared/types.ts';
import { api, enc, v1 } from '../api.ts';
import { agentBrief, evidenceOf, issueUrl } from '../brief.ts';
import { AttrInput, attrValue, NewItemForm } from '../forms.tsx';
import { date, isHttp, words } from '../format.ts';
import { Markdown } from '../markdown.tsx';
import { attr, ATTRS, itemPath, relLabel, sourcePath, TYPE_META } from '../meta.ts';
import { Card, Empty, ErrorText, Field, KindBadge, Loaded, Modal, Page, StatusSelect, TypeBadge, useAction, useLoad } from '../ui.tsx';
import { useClient } from './ClientShell.tsx';

export function ItemPage() {
  const { id = '' } = useParams();
  const item = useLoad(() => api.get<ItemDetail>(v1(`/items/${enc(id)}`)), id);
  return <Loaded from={item}>{(i) => <Detail key={i.id} item={i} reload={item.reload} />}</Loaded>;
}

function Detail({ item, reload }: { item: ItemDetail; reload: () => void }) {
  const { slug, refresh } = useClient();
  const navigate = useNavigate();
  const [dialog, setDialog] = useState<'iterate' | 'demo' | 'delete' | null>(null);
  const patch = async (change: Record<string, unknown>) => {
    await api.patch(v1(`/items/${enc(item.id)}`), change);
    reload();
  };
  const version = Number(item.attrs.version) || 1;
  // An iteration still goes after the same problems.
  const sameProblems: NewLink[] = item.links_out.filter((l) => l.rel === 'addresses' && l.to_item).map((l) => ({ rel: 'addresses', to_item: l.to_item!.id }));

  return (
    <Page title={item.title}
      intro={
        <span className="row">
          <TypeBadge type={item.type} />
          <StatusSelect item={item} onChange={(status) => patch({ status })} />
          {item.score !== undefined && <span className="score" title="Score: impact × confidence ÷ effort">{item.score.toFixed(1)}</span>}
          <Link to={`/c/${slug}/${TYPE_META[item.type].route}`}>All {TYPE_META[item.type].many.toLowerCase()}</Link>
          <span className="small">{item.created_by && `by ${item.created_by} · `}updated {date(item.updated_at)}</span>
        </span>
      }
      actions={
        <>
          {item.type === 'idea' && <button className="btn" onClick={() => setDialog('iterate')}>New iteration</button>}
          {item.type === 'idea' && <button className="btn" onClick={() => setDialog('demo')}>Add demo</button>}
          <button className="btn danger" onClick={() => setDialog('delete')}>Delete</button>
        </>
      }>
      <div className="split">
        <div className="stack">
          <Body item={item} onSave={patch} />
          <Evidence item={item} reload={reload} />
          <Related item={item} reload={reload} />
        </div>
        <div className="stack">
          <Actions item={item} onSave={patch} />
          <Fields key={item.updated_at} item={item} onSave={patch} />
        </div>
      </div>
      {dialog === 'iterate' && (
        <Modal title="New iteration" onClose={() => setDialog(null)}>
          <NewItemForm slug={slug} type="idea" submitLabel="Create iteration"
            prefill={{ title: item.title, body: item.body, attrs: { impact: item.attrs.impact, effort: item.attrs.effort, confidence: item.attrs.confidence, version: version + 1 } }}
            links={[{ rel: 'iterates', to_item: item.id }, ...sameProblems]}
            onCancel={() => setDialog(null)}
            onCreated={(made) => { setDialog(null); refresh(); navigate(itemPath(slug, made.id)); }} />
        </Modal>
      )}
      {dialog === 'demo' && (
        <Modal title="Add demo" onClose={() => setDialog(null)}>
          <NewItemForm slug={slug} type="demo" prefill={{ title: `Demo: ${item.title}`, attrs: { version } }}
            links={[{ rel: 'implements', to_item: item.id }]}
            onCancel={() => setDialog(null)}
            onCreated={(made) => { setDialog(null); refresh(); navigate(itemPath(slug, made.id)); }} />
        </Modal>
      )}
      {dialog === 'delete' && <ConfirmDelete item={item} onClose={() => setDialog(null)} onDeleted={() => { refresh(); navigate(`/c/${slug}/${TYPE_META[item.type].route}`); }} />}
    </Page>
  );
}

function ConfirmDelete({ item, onClose, onDeleted }: { item: ItemDetail; onClose: () => void; onDeleted: () => void }) {
  const action = useAction();
  return (
    <Modal title={`Delete “${item.title}”?`} onClose={onClose}>
      <p>The {TYPE_META[item.type].one.toLowerCase()} and its links are removed. Sources are kept. This cannot be undone.</p>
      <ErrorText>{action.error}</ErrorText>
      <div className="row end">
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn danger solid" disabled={action.busy} onClick={() => void action.run(async () => { await api.delete(v1(`/items/${enc(item.id)}`)); onDeleted(); })}>Delete</button>
      </div>
    </Modal>
  );
}

type Save = (change: Record<string, unknown>) => Promise<void>;

function Body({ item, onSave }: { item: ItemDetail; onSave: Save }) {
  const [draft, setDraft] = useState<{ title: string; body: string } | null>(null);
  const action = useAction();
  return (
    <Card title="Details" actions={!draft && <button className="btn small" onClick={() => setDraft({ title: item.title, body: item.body })}>Edit</button>}>
      {draft ? (
        <form className="form" onSubmit={(e) => { e.preventDefault(); void action.run(async () => { await onSave({ title: draft.title.trim(), body: draft.body }); setDraft(null); }); }}>
          <Field label="Title" wide><input required value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} /></Field>
          <Field label="Details (markdown)" wide><textarea rows={12} autoFocus value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} /></Field>
          <div className="form-foot">
            <ErrorText>{action.error}</ErrorText>
            <div className="row">
              <button className="btn primary" disabled={action.busy}>Save</button>
              <button type="button" className="btn" onClick={() => setDraft(null)}>Cancel</button>
            </div>
          </div>
        </form>
      ) : item.body ? <Markdown text={item.body} /> : <Empty>No details yet.</Empty>}
    </Card>
  );
}

function Fields({ item, onSave }: { item: ItemDetail; onSave: Save }) {
  const specs = ATTRS[item.type];
  const known = new Set(specs.map((s) => s.name));
  const rest = Object.fromEntries(Object.entries(item.attrs).filter(([k, v]) => !known.has(k) && v !== null));
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(specs.map((s) => [s.name, attr(item, s.name)])));
  const [json, setJson] = useState(() => (Object.keys(rest).length ? JSON.stringify(rest, null, 2) : ''));
  const action = useAction();

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void action.run(async () => {
      let extra: unknown = {};
      try {
        extra = json.trim() ? JSON.parse(json) : {};
      } catch {
        throw new Error('The other attributes are not valid JSON.');
      }
      if (!extra || typeof extra !== 'object' || Array.isArray(extra)) throw new Error('The other attributes must be a JSON object.');
      // PATCH merges, so anything emptied has to be sent as null.
      const attrs: Record<string, unknown> = { ...Object.fromEntries(Object.keys(rest).map((k) => [k, null])), ...(extra as object) };
      for (const spec of specs) {
        const v = values[spec.name]!;
        if (v.trim()) attrs[spec.name] = attrValue(spec, v);
        else if (spec.name in item.attrs) attrs[spec.name] = null;
      }
      await onSave({ attrs });
    });
  };

  return (
    <Card title="Fields">
      <form className="form one" onSubmit={submit}>
        {specs.map((s) => <AttrInput key={s.name} spec={s} value={values[s.name]!} onChange={(v) => setValues((o) => ({ ...o, [s.name]: v }))} />)}
        <details className="wide" open={specs.length === 0}>
          <summary>Other attributes (JSON)</summary>
          <textarea className="mono" rows={5} aria-label="Other attributes as JSON" placeholder="{}" value={json} onChange={(e) => setJson(e.target.value)} />
        </details>
        <div className="form-foot">
          <ErrorText>{action.error}</ErrorText>
          <button className="btn" disabled={action.busy}>Save fields</button>
        </div>
      </form>
    </Card>
  );
}

function Actions({ item, onSave }: { item: ItemDetail; onSave: Save }) {
  const [agent, setAgent] = useState('');
  const [copied, setCopied] = useState(false);
  const [manual, setManual] = useState<string | null>(null);
  const [issue, setIssue] = useState('');
  const action = useAction();
  const assignee = attr(item, 'assignee');
  const repo = typeof item.client.attrs.github_repo === 'string' ? item.client.attrs.github_repo.trim() : '';
  const validRepo = /^[\w.-]+\/[\w.-]+$/.test(repo);
  const issueLink = attr(item, 'issue_url');
  const assign = (who: string | null) => action.run(() => onSave({ attrs: { assignee: who } }));

  const copy = async () => {
    const brief = agentBrief(item);
    try {
      await navigator.clipboard.writeText(brief);
      setCopied(true);
    } catch {
      setManual(brief);
    }
  };

  return (
    <Card title="Actions">
      <div className="stack">
        <div>
          <p className="small">Assigned to <strong>{assignee || 'no one'}</strong></p>
          <div className="row">
            <button className="btn small" disabled={assignee === 'joe' || action.busy} onClick={() => void assign('joe')}>Assign to joe</button>
            {assignee && <button className="btn small" disabled={action.busy} onClick={() => void assign(null)}>Unassign</button>}
          </div>
          <form className="row nowrap-row" onSubmit={(e) => { e.preventDefault(); if (agent.trim()) void assign(agent.trim()).then((ok) => ok && setAgent('')); }}>
            <input className="grow" aria-label="Agent name" placeholder="Agent name" value={agent} onChange={(e) => setAgent(e.target.value)} />
            <button className="btn small" disabled={!agent.trim() || action.busy}>Assign</button>
          </form>
        </div>
        <div className="row">
          <button className="btn primary" onClick={() => void copy()}>Copy agent brief</button>
          {copied && <span className="ok small" role="status">Copied.</span>}
        </div>
        {isHttp(issueLink) && <p><a href={issueLink} target="_blank" rel="noopener noreferrer">GitHub issue ↗</a></p>}
        {validRepo && (
          <div>
            <button className="btn" onClick={() => window.open(issueUrl(repo, item, window.location.href), '_blank', 'noopener,noreferrer')}>Create GitHub issue</button>
            <form className="row nowrap-row" onSubmit={(e) => {
              e.preventDefault();
              void action.run(async () => {
                if (!isHttp(issue)) throw new Error('Paste the full issue address, starting with https://.');
                await onSave({ attrs: { issue_url: issue.trim() } });
                setIssue('');
              });
            }}>
              <input className="grow" aria-label="Issue URL" placeholder="Paste the issue URL" value={issue} onChange={(e) => setIssue(e.target.value)} />
              <button className="btn small" disabled={!issue.trim() || action.busy}>Save link</button>
            </form>
          </div>
        )}
        <ErrorText>{action.error}</ErrorText>
      </div>
      {manual !== null && (
        <Modal title="Agent brief" onClose={() => setManual(null)}>
          <p className="muted">The browser would not copy it. Select all and copy.</p>
          <textarea className="mono" rows={16} readOnly autoFocus value={manual} onFocus={(e) => e.target.select()} />
        </Modal>
      )}
    </Card>
  );
}

function Unlink({ link, reload }: { link: LinkView; reload: () => void }) {
  const action = useAction();
  return (
    <>
      <button type="button" className="btn small quiet" disabled={action.busy} aria-label="Remove this link"
        onClick={() => { if (window.confirm('Remove this link?')) void action.run(async () => { await api.delete(v1(`/links/${enc(link.id)}`)); reload(); }); }}>
        Remove
      </button>
      <ErrorText>{action.error}</ErrorText>
    </>
  );
}

function Evidence({ item, reload }: { item: ItemDetail; reload: () => void }) {
  const { slug } = useClient();
  const [adding, setAdding] = useState(false);
  const links = evidenceOf(item);
  return (
    <Card title={`Evidence (${links.length})`} actions={!adding && <button className="btn small" onClick={() => setAdding(true)}>Add evidence</button>}>
      {adding && <AddEvidence item={item} onClose={() => setAdding(false)} onAdded={() => { setAdding(false); reload(); }} />}
      {links.length === 0 ? <Empty>Nothing supports this yet.</Empty> : (
        <ul className="rows">
          {links.map((l) => {
            const to = l.to_source ? sourcePath(slug, l.to_source.id) : l.to_item ? itemPath(slug, l.to_item.id) : '';
            return (
              <li key={l.id}>
                <figure className="evidence">
                  {l.quote && <blockquote className="quote-block">{l.quote}</blockquote>}
                  <figcaption className="row">
                    {l.to_source && <KindBadge kind={l.to_source.kind} />}
                    {l.to_item && <TypeBadge type={l.to_item.type} />}
                    <Link to={to} state={{ link: l.id }}>{l.to_source?.title ?? l.to_item?.title}</Link>
                    {l.locator && <span className="muted small">{l.locator}</span>}
                    {isHttp(l.to_source?.uri) && <a className="small" href={l.to_source!.uri!} target="_blank" rel="noopener noreferrer">original ↗</a>}
                    <span className="grow" />
                    <Unlink link={l} reload={reload} />
                  </figcaption>
                  {l.note && <p className="muted small">{l.note}</p>}
                </figure>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

/** Type a few letters, pick one. */
function Picker<T extends { id: string; title: string }>({ label, options, picked, onPick, badge }: {
  label: string; options: T[] | undefined; picked: T | null; onPick: (t: T | null) => void; badge: (t: T) => React.ReactNode;
}) {
  const [query, setQuery] = useState('');
  if (picked)
    return (
      <div className="field wide">
        <span>{label}</span>
        <div className="row">{badge(picked)}<strong>{picked.title}</strong><button type="button" className="btn small" onClick={() => onPick(null)}>Change</button></div>
      </div>
    );
  const needle = query.trim().toLowerCase();
  const found = (options ?? []).filter((o) => !needle || o.title.toLowerCase().includes(needle)).slice(0, 8);
  return (
    <div className="field wide">
      <label><span>{label}</span><input type="search" autoFocus placeholder="Type to search…" value={query} onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (found[0]) onPick(found[0]); } }} /></label>
      {!options ? <small className="muted">Loading…</small> : found.length === 0 ? <small className="muted">Nothing matches.</small> : (
        <ul className="picker">
          {found.map((o) => <li key={o.id}><button type="button" onClick={() => onPick(o)}>{badge(o)}<span>{o.title}</span></button></li>)}
        </ul>
      )}
    </div>
  );
}

function AddEvidence({ item, onClose, onAdded }: { item: ItemDetail; onClose: () => void; onAdded: () => void }) {
  const { slug } = useClient();
  const sources = useLoad(() => api.get<{ sources: Source[] }>(v1(`/clients/${enc(slug)}/sources?limit=500`)), slug);
  const [picked, setPicked] = useState<Source | null>(null);
  const [quote, setQuote] = useState('');
  const [locator, setLocator] = useState('');
  const action = useAction();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void action.run(async () => {
      if (!picked) throw new Error('Pick a source first.');
      const link: NewLink = { rel: 'evidence', to_source: picked.id, quote: quote.trim() || undefined, locator: locator.trim() || undefined };
      await api.post(v1(`/items/${enc(item.id)}/links`), link);
      onAdded();
    });
  };
  return (
    <form className="form sub" onSubmit={submit}>
      <Picker label="Source" options={sources.data?.sources} picked={picked} onPick={setPicked} badge={(s) => <KindBadge kind={s.kind} />} />
      <ErrorText>{sources.error}</ErrorText>
      <Field label="Quote (the exact words)" wide><textarea rows={3} value={quote} onChange={(e) => setQuote(e.target.value)} /></Field>
      <Field label="Where (page, heading…)"><input value={locator} onChange={(e) => setLocator(e.target.value)} /></Field>
      <div className="form-foot">
        <ErrorText>{action.error}</ErrorText>
        <div className="row">
          <button className="btn primary" disabled={action.busy || !picked}>Add evidence</button>
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
        </div>
      </div>
    </form>
  );
}

function Related({ item, reload }: { item: ItemDetail; reload: () => void }) {
  const { slug } = useClient();
  const [adding, setAdding] = useState(false);
  const groups = new Map<string, { link: LinkView; other: LinkView['from'] | null; source: LinkView['to_source'] }[]>();
  const put = (label: string, row: { link: LinkView; other: LinkView['from'] | null; source: LinkView['to_source'] }) =>
    groups.set(label, [...(groups.get(label) ?? []), row]);
  for (const l of item.links_out) if (l.rel !== 'evidence') put(relLabel(l.rel, 'out'), { link: l, other: l.to_item, source: l.to_source });
  for (const l of item.links_in) put(relLabel(l.rel, 'in'), { link: l, other: l.from, source: null });

  return (
    <Card title="Related" actions={!adding && <button className="btn small" onClick={() => setAdding(true)}>Add link</button>}>
      {adding && <AddLink item={item} onClose={() => setAdding(false)} onAdded={() => { setAdding(false); reload(); }} />}
      {groups.size === 0 ? <Empty>Not linked to anything yet.</Empty> : [...groups].map(([label, rows]) => (
        <div key={label} className="group">
          <h3>{label}</h3>
          <ul className="rows">
            {rows.map(({ link, other, source }) => (
              <li key={link.id} className="row">
                {other && <><TypeBadge type={other.type} /><Link className="grow" to={itemPath(slug, other.id)}>{other.title}</Link><span className="muted small">{words(other.status)}</span></>}
                {source && <><KindBadge kind={source.kind} /><Link className="grow" to={sourcePath(slug, source.id)}>{source.title}</Link></>}
                <Unlink link={link} reload={reload} />
              </li>
            ))}
          </ul>
        </div>
      ))}
    </Card>
  );
}

/** The kind of link that usually leaves each type. */
const USUAL: Partial<Record<ItemDetail['type'], Rel>> = { idea: 'addresses', demo: 'implements', task: 'for', fact: 'answers', person: 'about' };

function AddLink({ item, onClose, onAdded }: { item: ItemDetail; onClose: () => void; onAdded: () => void }) {
  const { slug } = useClient();
  const items = useLoad(() => api.get<{ items: Item[] }>(v1(`/clients/${enc(slug)}/items?limit=500`)), slug);
  const [rel, setRel] = useState<Rel>(USUAL[item.type] ?? 'relates');
  const [picked, setPicked] = useState<Item | null>(null);
  const action = useAction();
  const options = items.data?.items.filter((i) => i.id !== item.id && ITEM_TYPES.includes(i.type));
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void action.run(async () => {
      if (!picked) throw new Error('Pick an item first.');
      await api.post(v1(`/items/${enc(item.id)}/links`), { rel, to_item: picked.id } satisfies NewLink);
      onAdded();
    });
  };
  return (
    <form className="form sub" onSubmit={submit}>
      <Field label="Relationship">
        <select value={rel} onChange={(e) => setRel(e.target.value as Rel)}>
          {RELS.filter((r) => r !== 'evidence').map((r) => <option key={r} value={r}>{relLabel(r, 'out')}</option>)}
        </select>
      </Field>
      <Picker label="Item" options={options} picked={picked} onPick={setPicked} badge={(i) => <TypeBadge type={i.type} />} />
      <ErrorText>{items.error}</ErrorText>
      <div className="form-foot">
        <ErrorText>{action.error}</ErrorText>
        <div className="row">
          <button className="btn primary" disabled={action.busy || !picked}>Add link</button>
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
        </div>
      </div>
    </form>
  );
}
