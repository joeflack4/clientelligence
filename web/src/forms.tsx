import { useId, useState, type FormEvent } from 'react';
import { ITEM_TYPES, STATUSES, type Item, type ItemType, type NewItem, type NewLink } from '../../shared/types.ts';
import { api, enc, v1 } from './api.ts';
import { words } from './format.ts';
import { ATTRS, defaultStatus, TYPE_META, type AttrSpec } from './meta.ts';
import { ErrorText, Field, useAction } from './ui.tsx';

export function AttrInput({ spec, value, onChange }: { spec: AttrSpec; value: string; onChange: (v: string) => void }) {
  const list = useId();
  return (
    <Field label={spec.label} wide={spec.type === 'textarea'}>
      {spec.type === 'textarea' ? (
        <textarea rows={3} value={value} onChange={(e) => onChange(e.target.value)} />
      ) : spec.type === 'select' ? (
        <select value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">–</option>
          {value && !spec.options!.includes(value) && <option value={value}>{value}</option>}
          {spec.options!.map((o) => <option key={o} value={o}>{words(o)}</option>)}
        </select>
      ) : (
        <>
          <input type={spec.type ?? 'text'} min={spec.min} max={spec.max} step={spec.step ?? (spec.type === 'number' ? 'any' : undefined)}
            list={spec.suggestions ? list : undefined} value={value} onChange={(e) => onChange(e.target.value)} />
          {spec.suggestions && <datalist id={list}>{spec.suggestions.map((s) => <option key={s} value={s} />)}</datalist>}
        </>
      )}
    </Field>
  );
}

/** Text from the form back into the attribute's type. Severity and the idea scales are numbers. */
export function attrValue(spec: AttrSpec, text: string): unknown {
  const t = text.trim();
  const numeric = spec.type === 'number' || (spec.type === 'select' && spec.options!.every((o) => /^\d+$/.test(o)));
  return numeric && t !== '' && Number.isFinite(Number(t)) ? Number(t) : t;
}

export interface Prefill {
  title?: string;
  body?: string;
  attrs?: Record<string, unknown>;
}

export function NewItemForm({ slug, type: fixed, prefill = {}, links, onCreated, onCancel, submitLabel }: {
  slug: string;
  /** Leave out to let the person choose. */
  type?: ItemType;
  prefill?: Prefill;
  links?: NewLink[];
  onCreated: (item: Item) => void;
  onCancel: () => void;
  submitLabel?: string;
}) {
  const [type, setType] = useState<ItemType>(fixed ?? 'fact');
  const [title, setTitle] = useState(prefill.title ?? '');
  const [body, setBody] = useState(prefill.body ?? '');
  const [status, setStatus] = useState('');
  const [attrs, setAttrs] = useState<Record<string, string>>(() =>
    Object.fromEntries(Object.entries(prefill.attrs ?? {}).map(([k, v]) => [k, v === null || v === undefined ? '' : String(v)])),
  );
  const action = useAction();

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void action.run(async () => {
      const out: Record<string, unknown> = {};
      for (const spec of ATTRS[type]) if (attrs[spec.name]?.trim()) out[spec.name] = attrValue(spec, attrs[spec.name]!);
      const next: NewItem = { type, title: title.trim(), body, status: status || defaultStatus(type), attrs: out, links };
      onCreated(await api.post<Item>(v1(`/clients/${enc(slug)}/items`), next));
    });
  };

  return (
    <form className="form" onSubmit={submit}>
      {!fixed && (
        <Field label="Type">
          <select value={type} onChange={(e) => { setType(e.target.value as ItemType); setStatus(''); }}>
            {ITEM_TYPES.map((t) => <option key={t} value={t}>{TYPE_META[t].one}</option>)}
          </select>
        </Field>
      )}
      <Field label="Status">
        <select value={status || defaultStatus(type)} onChange={(e) => setStatus(e.target.value)}>
          {STATUSES[type].map((s) => <option key={s} value={s}>{words(s)}</option>)}
        </select>
      </Field>
      <Field label={type === 'person' || type === 'org' ? 'Name' : 'Title'} wide>
        <input required value={title} onChange={(e) => setTitle(e.target.value)} />
      </Field>
      <Field label="Details (markdown)" wide>
        <textarea rows={5} value={body} onChange={(e) => setBody(e.target.value)} />
      </Field>
      {ATTRS[type].map((spec) => (
        <AttrInput key={`${type}-${spec.name}`} spec={spec} value={attrs[spec.name] ?? ''} onChange={(v) => setAttrs((a) => ({ ...a, [spec.name]: v }))} />
      ))}
      <div className="form-foot">
        <ErrorText>{action.error}</ErrorText>
        <div className="row">
          <button className="btn primary" disabled={action.busy}>{action.busy ? 'Saving…' : (submitLabel ?? `Add ${TYPE_META[type].one.toLowerCase()}`)}</button>
          <button type="button" className="btn" onClick={onCancel}>Cancel</button>
        </div>
      </div>
    </form>
  );
}
