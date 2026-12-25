import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import type { LinkView, SourceDetail } from '../../../shared/types.ts';
import { api, enc, v1 } from '../api.ts';
import { NewItemForm } from '../forms.tsx';
import { bytes, date, isHttp } from '../format.ts';
import { itemPath, relLabel, sourcePath } from '../meta.ts';
import { Badge, Card, Empty, ErrorText, KindBadge, Loaded, Modal, Page, TypeBadge, useLoad } from '../ui.tsx';
import { useClient } from './ClientShell.tsx';

/** Where a quote sits in the text, ignoring case and differences in line wrapping. */
function find(text: string, quote: string): [number, number] | null {
  const parts = quote.trim().split(/\s+/).filter(Boolean).map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (!parts.length) return null;
  const m = new RegExp(parts.join('\\s+'), 'i').exec(text);
  return m ? [m.index, m.index + m[0].length] : null;
}

/** The text cut at every highlight edge, so overlapping quotes each keep their mark. */
function highlight(text: string, links: LinkView[]) {
  const ranges: { id: string; at: [number, number] }[] = [];
  for (const l of links) {
    const at = l.quote ? find(text, l.quote) : null;
    if (at) ranges.push({ id: l.id, at });
  }
  const cuts = [...new Set([0, text.length, ...ranges.flatMap((r) => r.at)])].sort((a, b) => a - b);
  const nodes: ReactNode[] = [];
  for (let i = 0; i + 1 < cuts.length; i++) {
    const [from, to] = [cuts[i]!, cuts[i + 1]!];
    const ids = ranges.filter((r) => r.at[0] <= from && r.at[1] >= to).map((r) => r.id);
    const piece = text.slice(from, to);
    nodes.push(ids.length ? <mark key={from} data-links={ids.join(' ')}>{piece}</mark> : piece);
  }
  return { nodes, found: new Set(ranges.map((r) => r.id)) };
}

export function SourcePage() {
  const { id = '' } = useParams();
  const { slug } = useClient();
  const source = useLoad(() => api.get<SourceDetail>(v1(`/sources/${enc(id)}`)), id);
  return <Loaded from={source}>{(s) => <Source key={s.id} source={s} slug={slug} reload={source.reload} />}</Loaded>;
}

function Source({ source: s, slug, reload }: { source: SourceDetail; slug: string; reload: () => void }) {
  const { refresh } = useClient();
  const block = useRef<HTMLPreElement>(null);
  const text = s.content_text ?? '';
  const { nodes, found } = useMemo(() => highlight(text, s.cited_by), [text, s.cited_by]);
  const selection = useSelection(block);
  const [quote, setQuote] = useState<string | null>(null);
  const [hint, setHint] = useState('');
  const navigate = useNavigate();
  const wanted = (useLocation().state as { link?: string } | null)?.link;

  const show = (linkId: string) => {
    const root = block.current;
    if (!root) return;
    root.querySelectorAll('mark.focus').forEach((m) => m.classList.remove('focus'));
    const marks = root.querySelectorAll(`mark[data-links~="${CSS.escape(linkId)}"]`);
    marks.forEach((m) => m.classList.add('focus'));
    marks[0]?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  };
  useEffect(() => {
    if (wanted) show(wanted);
  }, [wanted]);

  const addFact = () => {
    const picked = selection.current.trim();
    if (!picked) return setHint('Select some words in the text first.');
    setHint('');
    setQuote(picked);
  };

  return (
    <Page title={s.title} intro={<span className="row"><KindBadge kind={s.kind} /><Badge tone={`sens-${s.sensitivity}`}>{s.sensitivity}</Badge><Link to={`/c/${slug}/sources`}>All sources</Link></span>}
      actions={
        <>
          {s.has_blob && <a className="btn" href={v1(`/sources/${enc(s.id)}/raw`)} target="_blank" rel="noopener noreferrer">Open original</a>}
          {isHttp(s.uri) && <a className="btn" href={s.uri} target="_blank" rel="noopener noreferrer">Visit link ↗</a>}
        </>
      }>
      <div className="split">
        <div className="stack">
          <Card title={s.content_kind === 'notes' ? 'Our notes (the original is elsewhere)' : 'Original text'}
            actions={text && <button className="btn small primary" onMouseDown={(e) => e.preventDefault()} onClick={addFact}>Add fact from selection</button>}>
            <ErrorText>{hint}</ErrorText>
            {text ? <pre className="raw" ref={block} tabIndex={0}>{nodes}</pre> : <Empty>No text was captured{s.has_blob ? '. Open the original file.' : '.'}</Empty>}
          </Card>
          <Card title={`Cited by (${s.cited_by.length})`}>
            {s.cited_by.length === 0 ? <Empty>Nothing cites this yet.</Empty> : (
              <ul className="rows">
                {s.cited_by.map((l) => (
                  <li key={l.id} className="cite">
                    <div className="row">
                      <TypeBadge type={l.from.type} />
                      <Link to={itemPath(slug, l.from.id)}>{l.from.title}</Link>
                      {l.rel !== 'evidence' && <span className="muted small">{relLabel(l.rel, 'out')}</span>}
                    </div>
                    {l.quote && (
                      <button type="button" className="quote" onClick={() => show(l.id)} disabled={!found.has(l.id)}>
                        “{l.quote}”
                        <small>{[l.locator, found.has(l.id) ? 'show in text' : 'not found word for word in the text'].filter(Boolean).join(' · ')}</small>
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
        <div className="stack">
          <Card title="Provenance">
            <dl className="facts">
              <Row label="Kind">{s.kind.replace(/_/g, ' ')}</Row>
              <Row label="URI">{s.uri && (isHttp(s.uri) ? <a href={s.uri} target="_blank" rel="noopener noreferrer">{s.uri}</a> : <code>{s.uri}</code>)}</Row>
              <Row label="How it reached us">{s.origin}</Row>
              <Row label="Found inside">{s.parent && <Link to={sourcePath(slug, s.parent.id)}>{s.parent.title}</Link>}</Row>
              <Row label="Author">{s.author}</Row>
              <Row label="Written">{date(s.authored_at)}</Row>
              <Row label="Captured">{date(s.captured_at)}</Row>
              <Row label="Captured by">{s.captured_by}</Row>
              <Row label="Text is">{s.content_kind === 'notes' ? 'our notes' : 'verbatim'}</Row>
              <Row label="File">{s.blob_name && `${s.blob_name} (${[s.mime, bytes(s.size)].filter(Boolean).join(', ')})`}</Row>
              <Row label="Sensitivity">{s.sensitivity}</Row>
              <Row label="SHA-256"><code title={s.sha256}>{s.sha256.slice(0, 12)}</code></Row>
              {Object.entries(s.attrs ?? {}).map(([k, v]) => <Row key={k} label={k}>{typeof v === 'object' ? <code>{JSON.stringify(v)}</code> : String(v)}</Row>)}
            </dl>
          </Card>
          {s.children.length > 0 && (
            <Card title={`Found in this (${s.children.length})`}>
              <ul className="rows">
                {s.children.map((c) => <li key={c.id} className="row"><KindBadge kind={c.kind} /><Link to={sourcePath(slug, c.id)}>{c.title}</Link></li>)}
              </ul>
            </Card>
          )}
        </div>
      </div>
      {quote !== null && (
        <Modal title="New item from this quote" onClose={() => setQuote(null)}>
          <blockquote className="quote-block">{quote}</blockquote>
          <NewItemForm slug={slug} prefill={{ title: quote.replace(/\s+/g, ' ').slice(0, 120) }} links={[{ rel: 'evidence', to_source: s.id, quote }]}
            onCancel={() => setQuote(null)}
            onCreated={(item) => { setQuote(null); reload(); refresh(); navigate(itemPath(slug, item.id)); }} />
        </Modal>
      )}
    </Page>
  );
}

/** The last words selected inside the block. Kept because tapping a button clears the selection on phones. */
function useSelection(block: RefObject<HTMLElement | null>) {
  const last = useRef('');
  useEffect(() => {
    const read = () => {
      const sel = window.getSelection();
      const root = block.current;
      if (!sel || !root) return;
      if (!sel.isCollapsed && root.contains(sel.anchorNode) && root.contains(sel.focusNode)) last.current = sel.toString();
      else if (sel.anchorNode && root.contains(sel.anchorNode)) last.current = '';
    };
    document.addEventListener('selectionchange', read);
    return () => document.removeEventListener('selectionchange', read);
  }, [block]);
  return last;
}

const Row = ({ label, children }: { label: string; children: ReactNode }) =>
  children ? (<div><dt>{label}</dt><dd>{children}</dd></div>) : null;
