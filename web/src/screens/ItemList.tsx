import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { STATUSES, type Item, type ItemType } from '../../../shared/types.ts';
import { api, enc, v1 } from '../api.ts';
import { NewItemForm } from '../forms.tsx';
import { date, isHttp, words } from '../format.ts';
import { attr, itemPath, TYPE_META } from '../meta.ts';
import { Card, Empty, EvidenceCount, Loaded, Page, Severity, StatusSelect, useLoad } from '../ui.tsx';
import { useClient } from './ClientShell.tsx';

interface Column { label: string; cell: (i: Item) => ReactNode }

const out = (url: string, label: string) => (isHttp(url) ? <a href={url} target="_blank" rel="noopener noreferrer">{label} ↗</a> : url);
const text = (label: string, name: string): Column => ({ label, cell: (i) => attr(i, name) });

const COLUMNS: Record<ItemType, Column[]> = {
  problem: [{ label: 'Severity', cell: (i) => <Severity value={i.attrs.severity} /> }, text('Who', 'who')],
  idea: [
    text('Impact', 'impact'), text('Effort', 'effort'), text('Confidence', 'confidence'),
    { label: 'Score', cell: (i) => <span className="score">{i.score?.toFixed(1) ?? '–'}</span> },
  ],
  task: [
    text('Assignee', 'assignee'),
    { label: 'Kind', cell: (i) => words(attr(i, 'kind')) },
    { label: 'Due', cell: (i) => date(attr(i, 'due')) },
    { label: 'Issue', cell: (i) => attr(i, 'issue_url') && out(attr(i, 'issue_url'), 'issue') },
  ],
  demo: [{ label: 'URL', cell: (i) => attr(i, 'url') && out(attr(i, 'url'), 'open') }, text('Version', 'version')],
  person: [text('Role', 'role'), { label: 'Email', cell: (i) => attr(i, 'email') }],
  fact: [text('Category', 'category'), { label: 'Confidence', cell: (i) => attr(i, 'confidence') && `${Math.round(Number(i.attrs.confidence) * 100)}%` }],
  question: [text('Answer', 'answer')],
  org: [{ label: 'URL', cell: (i) => attr(i, 'url') && out(attr(i, 'url'), 'open') }, text('Launch', 'launch')],
  brief: [text('Audience', 'audience')],
  decision: [],
};

type Sort = { label: string; compare: (a: Item, b: Item) => number };
const num = (v: unknown) => (v === undefined || v === null || v === '' ? -Infinity : Number(v));
const BASE: Record<string, Sort> = {
  updated: { label: 'Recently updated', compare: (a, b) => b.updated_at.localeCompare(a.updated_at) },
  created: { label: 'Newest', compare: (a, b) => b.created_at.localeCompare(a.created_at) },
  title: { label: 'Title', compare: (a, b) => a.title.localeCompare(b.title) },
  evidence: { label: 'Most evidence', compare: (a, b) => b.evidence_count - a.evidence_count },
};
const EXTRA: Partial<Record<ItemType, Record<string, Sort>>> = {
  idea: { score: { label: 'Score', compare: (a, b) => num(b.score) - num(a.score) } },
  problem: { severity: { label: 'Severity', compare: (a, b) => num(b.attrs.severity) - num(a.attrs.severity) } },
  fact: { confidence: { label: 'Confidence', compare: (a, b) => num(b.attrs.confidence) - num(a.attrs.confidence) } },
  task: { due: { label: 'Due date', compare: (a, b) => (attr(a, 'due') || '9999').localeCompare(attr(b, 'due') || '9999') } },
};

export function ItemList({ type }: { type: ItemType }) {
  const { slug, refresh } = useClient();
  const meta = TYPE_META[type];
  const list = useLoad(() => api.get<{ items: Item[]; total: number }>(v1(`/clients/${enc(slug)}/items?type=${type}&limit=500`)), `${slug}-${type}`);
  const sorts = { ...EXTRA[type], ...BASE };
  const [status, setStatus] = useState('');
  const [query, setQuery] = useState('');
  const [assignee, setAssignee] = useState('');
  const [sort, setSort] = useState(Object.keys(sorts)[0]!);
  const [board, setBoard] = useState(false);
  const [adding, setAdding] = useState(false);

  const change = async (item: Item, next: string) => {
    await api.patch(v1(`/items/${enc(item.id)}`), { status: next });
    list.reload();
  };

  return (
    <Page title={meta.many} actions={
      <>
        {type === 'idea' && (
          <div className="toggle" role="group" aria-label="View">
            <button className={`btn small ${board ? '' : 'on'}`} aria-pressed={!board} onClick={() => setBoard(false)}>List</button>
            <button className={`btn small ${board ? 'on' : ''}`} aria-pressed={board} onClick={() => setBoard(true)}>Board</button>
          </div>
        )}
        <button className="btn primary" onClick={() => setAdding((a) => !a)}>New {meta.one.toLowerCase()}</button>
      </>
    }>
      {adding && (
        <Card title={`New ${meta.one.toLowerCase()}`}>
          <NewItemForm slug={slug} type={type} onCancel={() => setAdding(false)} onCreated={() => { setAdding(false); list.reload(); refresh(); }} />
        </Card>
      )}
      <Loaded from={list}>
        {({ items }) => {
          const needle = query.trim().toLowerCase();
          const people = [...new Set(items.map((i) => attr(i, 'assignee')).filter(Boolean))].sort();
          const shown = items
            .filter((i) => (board || !status || i.status === status)
              && (!needle || `${i.title}\n${i.body}\n${Object.values(i.attrs).join(' ')}`.toLowerCase().includes(needle))
              && (!assignee || (assignee === '-' ? !attr(i, 'assignee') : attr(i, 'assignee') === assignee)))
            .sort(sorts[sort]!.compare);
          return (
            <>
              <div className="filters">
                <input type="search" aria-label="Filter by text" placeholder="Filter…" value={query} onChange={(e) => setQuery(e.target.value)} />
                {!board && STATUSES[type].length > 1 && (
                  <label className="inline">Status
                    <select value={status} onChange={(e) => setStatus(e.target.value)}>
                      <option value="">All</option>
                      {STATUSES[type].map((s) => <option key={s} value={s}>{words(s)}</option>)}
                    </select>
                  </label>
                )}
                {type === 'task' && (
                  <label className="inline">Assignee
                    <select value={assignee} onChange={(e) => setAssignee(e.target.value)}>
                      <option value="">Anyone</option>
                      <option value="-">Unassigned</option>
                      {people.map((p) => <option key={p}>{p}</option>)}
                    </select>
                  </label>
                )}
                <label className="inline">Sort
                  <select value={sort} onChange={(e) => setSort(e.target.value)}>
                    {Object.entries(sorts).map(([k, s]) => <option key={k} value={k}>{s.label}</option>)}
                  </select>
                </label>
                <span className="muted small">{shown.length} of {items.length}</span>
              </div>
              {board ? (
                <div className="board">
                  {STATUSES[type].map((column) => {
                    const cards = shown.filter((i) => i.status === column);
                    return (
                      <section key={column} className="column" aria-label={words(column)}>
                        <h2>{words(column)} <span className="muted">{cards.length}</span></h2>
                        {cards.map((i) => (
                          <article key={i.id} className="card mini">
                            <Link to={itemPath(slug, i.id)} className="entry-title">{i.title}</Link>
                            <div className="entry-meta">
                              <span className="score" title="Score">{i.score?.toFixed(1) ?? '–'}</span>
                              <EvidenceCount n={i.evidence_count} />
                            </div>
                            <StatusSelect item={i} onChange={(next) => change(i, next)} />
                          </article>
                        ))}
                      </section>
                    );
                  })}
                </div>
              ) : shown.length === 0 ? (
                <Empty>{items.length ? 'Nothing matches these filters.' : `No ${meta.many.toLowerCase()} yet.`}</Empty>
              ) : (
                <table className="table">
                  <thead>
                    <tr>
                      <th>{type === 'person' || type === 'org' ? 'Name' : 'Title'}</th>
                      {STATUSES[type].length > 1 && <th>Status</th>}
                      {COLUMNS[type].map((c) => <th key={c.label}>{c.label}</th>)}
                      <th>Evidence</th>
                      <th>Updated</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map((i) => (
                      <tr key={i.id}>
                        <td className="title-cell"><Link to={itemPath(slug, i.id)}>{i.title}</Link></td>
                        {STATUSES[type].length > 1 && <td data-label="Status"><StatusSelect item={i} onChange={(next) => change(i, next)} /></td>}
                        {COLUMNS[type].map((c) => <td key={c.label} data-label={c.label}><span className="clip">{c.cell(i)}</span></td>)}
                        <td data-label="Evidence"><EvidenceCount n={i.evidence_count} /></td>
                        <td data-label="Updated" className="nowrap">{date(i.updated_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </>
          );
        }}
      </Loaded>
    </Page>
  );
}
