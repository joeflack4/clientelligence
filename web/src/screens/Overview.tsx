import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { STAGES, type Client, type Event, type Item, type ItemType, type Overview as Digest } from '../../../shared/types.ts';
import { api, enc, v1 } from '../api.ts';
import { date, words } from '../format.ts';
import { Markdown } from '../markdown.tsx';
import { attr, itemPath, sourcePath, TYPE_META } from '../meta.ts';
import { Badge, Card, Empty, ErrorText, EvidenceCount, Loaded, Page, Severity, useAction, useLoad } from '../ui.tsx';
import { useClient } from './ClientShell.tsx';

export function Overview() {
  const { client, slug, refresh } = useClient();
  const digest = useLoad(() => api.get<Digest>(v1(`/clients/${enc(slug)}/overview`)), slug);
  const action = useAction();
  const save = (patch: Partial<Client>) => action.run(async () => {
    await api.patch(v1(`/clients/${enc(slug)}`), patch);
    refresh();
    digest.reload();
  });
  const links = Array.isArray(client.attrs.links) ? (client.attrs.links as { label?: string; url?: string }[]) : [];

  return (
    <Page
      title={client.name}
      intro={links.length > 0 && (
        <span className="row">
          {links.map((l, i) => /^https?:\/\//i.test(l.url ?? '') && <a key={i} href={l.url} target="_blank" rel="noopener noreferrer">{l.label || l.url} ↗</a>)}
        </span>
      )}
      actions={
        <>
          <label className="inline">
            Stage
            <select value={client.stage} disabled={action.busy} onChange={(e) => void save({ stage: e.target.value as Client['stage'] })}>
              {STAGES.map((s) => <option key={s}>{s}</option>)}
            </select>
          </label>
          <Link className="btn" to={`/c/${slug}/settings`}>Settings</Link>
        </>
      }
    >
      <ErrorText>{action.error}</ErrorText>
      <Summary text={client.summary} onSave={(summary) => save({ summary })} />
      <h2 className="section-title">What matters most</h2>
      <Loaded from={digest}>
        {(d) => (
          <div className="overview">
            <Section slug={slug} type="problem" title="Top problems" items={d.top_problems} lead={(i) => <Severity value={i.attrs.severity} />} />
            <Section slug={slug} type="fact" title="Key facts" items={d.key_facts}
              meta={(i) => <><Badge tone={`s-${i.status}`}>{words(i.status)}</Badge>{attr(i, 'confidence') && <span>{Math.round(Number(i.attrs.confidence) * 100)}% sure</span>}</>} />
            <Section slug={slug} type="idea" title="Top ideas" items={d.top_ideas}
              lead={(i) => <span className="score" title="Score: impact × confidence ÷ effort">{i.score?.toFixed(1) ?? '–'}</span>}
              meta={(i) => <Badge tone={`s-${i.status}`}>{words(i.status)}</Badge>} />
            <Section slug={slug} type="question" title="Open questions" items={d.open_questions} />
            <Section slug={slug} type="task" title="Open tasks" items={d.open_tasks}
              meta={(i) => <><Badge tone={`s-${i.status}`}>{words(i.status)}</Badge><span>{attr(i, 'assignee') || 'unassigned'}</span>{attr(i, 'due') && <span>due {date(attr(i, 'due'))}</span>}</>} />
            <Section slug={slug} type="demo" title="Demos" items={d.demos}
              meta={(i) => <><Badge tone={`s-${i.status}`}>{words(i.status)}</Badge>{attr(i, 'version') && <span>v{attr(i, 'version')}</span>}</>} />
            <Section slug={slug} type="brief" title="Briefs" items={d.briefs} meta={(i) => <Badge tone={`s-${i.status}`}>{words(i.status)}</Badge>} />
            <Card title="Recent activity">
              {d.recent.length === 0 ? <Empty>Nothing yet.</Empty> : (
                <ul className="rows">
                  {d.recent.map((e) => <Activity key={e.id} slug={slug} event={e} />)}
                </ul>
              )}
            </Card>
          </div>
        )}
      </Loaded>
    </Page>
  );
}

function Activity({ slug, event: e }: { slug: string; event: Event }) {
  const to = e.entity === 'item' ? itemPath(slug, e.entity_id) : e.entity === 'source' ? sourcePath(slug, e.entity_id) : null;
  const gone = /delete|remove/i.test(e.action);
  return (
    <li className="entry">
      <span>{to && !gone ? <Link to={to}>{e.summary}</Link> : e.summary}</span>
      <span className="muted small">{e.actor} · {date(e.at)}</span>
    </li>
  );
}

function Section({ slug, type, title, items, lead, meta }: {
  slug: string; type: ItemType; title: string; items: Item[];
  lead?: (i: Item) => ReactNode; meta?: (i: Item) => ReactNode;
}) {
  return (
    <Card title={title} actions={<Link className="small" to={`/c/${slug}/${TYPE_META[type].route}`}>All {TYPE_META[type].many.toLowerCase()}</Link>}>
      {items.length === 0 ? <Empty>None yet.</Empty> : (
        <ul className="rows">
          {items.map((i) => (
            <li key={i.id}>
              <Link to={itemPath(slug, i.id)} className="entry">
                <span className="entry-main">{lead?.(i)}<span className="entry-title">{i.title}</span></span>
                <span className="entry-meta">{meta?.(i)}<EvidenceCount n={i.evidence_count} /></span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function Summary({ text, onSave }: { text: string; onSave: (t: string) => Promise<boolean> }) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <Card title="Summary" actions={draft === null && <button className="btn small" onClick={() => setDraft(text)}>Edit</button>}>
      {draft === null ? (
        text ? <Markdown text={text} /> : <Empty>No summary yet.</Empty>
      ) : (
        <form className="stack" onSubmit={(e) => { e.preventDefault(); void onSave(draft).then((ok) => ok && setDraft(null)); }}>
          <textarea aria-label="Summary (markdown)" rows={10} autoFocus value={draft} onChange={(e) => setDraft(e.target.value)} />
          <div className="row">
            <button className="btn primary">Save summary</button>
            <button type="button" className="btn" onClick={() => setDraft(null)}>Cancel</button>
          </div>
        </form>
      )}
    </Card>
  );
}
