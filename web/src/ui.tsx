import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { STATUSES, type Item, type ItemType, type SourceKind } from '../../shared/types.ts';
import { messageOf } from './api.ts';
import { words } from './format.ts';
import { TYPE_META } from './meta.ts';

/** Loads something for a screen. `key` changes reload it from scratch. */
export function useLoad<T>(load: () => Promise<T>, key = '') {
  const [state, setState] = useState<{ key: string; data?: T; error?: string }>({ key });
  const [round, setRound] = useState(0);
  const loadRef = useRef(load);
  loadRef.current = load;
  useEffect(() => {
    let live = true;
    loadRef.current().then(
      (data) => live && setState({ key, data }),
      // Keep what is on screen if a refresh fails.
      (e) => live && setState((s) => (s.key === key && s.data !== undefined ? s : { key, error: messageOf(e) })),
    );
    return () => void (live = false);
  }, [key, round]);
  const reload = useCallback(() => setRound((r) => r + 1), []);
  const current: { data?: T; error?: string } = state.key === key ? state : {};
  return { data: current.data, error: current.error, reload };
}

export function Loaded<T>({ from, children }: { from: { data?: T; error?: string; reload: () => void }; children: (data: T) => ReactNode }) {
  if (from.data !== undefined) return <>{children(from.data)}</>;
  if (from.error)
    return (
      <div className="state" role="alert">
        <p>{from.error}</p>
        <button className="btn" onClick={from.reload}>Try again</button>
      </div>
    );
  return <div className="state" role="status">Loading…</div>;
}

export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = useCallback(async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError('');
    try {
      await action();
      return true;
    } catch (e) {
      setError(messageOf(e));
      return false;
    } finally {
      setBusy(false);
    }
  }, []);
  return { busy, error, run };
}

export const ErrorText = ({ children }: { children: ReactNode }) =>
  children ? <p className="error" role="alert">{children}</p> : null;

export function Page({ title, intro, actions, children }: { title: string; intro?: ReactNode; actions?: ReactNode; children: ReactNode }) {
  useEffect(() => {
    document.title = `${title} · Clientelligence`;
  }, [title]);
  return (
    <>
      <header className="page-head">
        <div className="grow">
          <h1>{title}</h1>
          {intro && <div className="muted">{intro}</div>}
        </div>
        {actions && <div className="row">{actions}</div>}
      </header>
      {children}
    </>
  );
}

export function Card({ title, actions, children, className = '' }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`card ${className}`}>
      {(title || actions) && (
        <div className="card-head">
          {title && <h2>{title}</h2>}
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}

export const Empty = ({ children }: { children: ReactNode }) => <p className="empty">{children}</p>;

export const TypeBadge = ({ type }: { type: ItemType }) => <span className={`badge t-${type}`}>{TYPE_META[type].one}</span>;
export const KindBadge = ({ kind }: { kind: SourceKind }) => <span className={`badge k-${kind}`}>{words(kind)}</span>;
export const Badge = ({ tone = 'plain', children }: { tone?: string; children: ReactNode }) => <span className={`badge ${tone}`}>{children}</span>;

export function Severity({ value }: { value: unknown }) {
  const n = Math.min(5, Math.max(0, Math.round(Number(value) || 0)));
  if (!n) return <span className="muted small">no severity</span>;
  return (
    <span className={`dots sev-${n}`} role="img" aria-label={`Severity ${n} of 5`} title={`Severity ${n} of 5`}>
      {[1, 2, 3, 4, 5].map((i) => <i key={i} className={i <= n ? 'on' : ''} />)}
    </span>
  );
}

export const EvidenceCount = ({ n }: { n: number }) => (
  <span className={`evidence-count ${n ? '' : 'none'}`} title={`${n} piece${n === 1 ? '' : 's'} of evidence`}>
    {n} evidence
  </span>
);

export function StatusSelect({ item, onChange }: { item: Pick<Item, 'type' | 'status' | 'title'>; onChange: (status: string) => Promise<unknown> }) {
  const action = useAction();
  return (
    <span className="status-wrap">
      <select className={`status s-${item.status}`} aria-label={`Status of ${item.title}`} value={item.status} disabled={action.busy}
        onChange={(e) => { const next = e.target.value; void action.run(() => onChange(next)); }}>
        {STATUSES[item.type].map((s) => <option key={s} value={s}>{words(s)}</option>)}
      </select>
      <ErrorText>{action.error}</ErrorText>
    </span>
  );
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const dialog = ref.current!;
    const opener = document.activeElement as HTMLElement | null;
    dialog.showModal();
    return () => {
      dialog.close();
      opener?.focus?.();
    };
  }, []);
  return (
    <dialog ref={ref} aria-labelledby={id} onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <div className="card-head">
        <h2 id={id}>{title}</h2>
        <button type="button" className="btn small" onClick={onClose}>Close</button>
      </div>
      {children}
    </dialog>
  );
}

export function Field({ label, wide, children }: { label: string; wide?: boolean; children: ReactNode }) {
  return (
    <label className={`field ${wide ? 'wide' : ''}`}>
      <span>{label}</span>
      {children}
    </label>
  );
}
