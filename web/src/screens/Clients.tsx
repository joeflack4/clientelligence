import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { STAGES, type Client, type Stage } from '../../../shared/types.ts';
import { api, v1 } from '../api.ts';
import { date, slugify } from '../format.ts';
import { NAV_TYPES, TYPE_META } from '../meta.ts';
import { Badge, Card, Empty, ErrorText, Field, Loaded, Page, useAction, useLoad } from '../ui.tsx';

export function ClientsScreen() {
  const clients = useLoad(() => api.get<{ clients: Client[] }>(v1('/clients')));
  const [adding, setAdding] = useState(false);
  return (
    <main className="main">
      <Page title="Clients" actions={<button className="btn primary" onClick={() => setAdding((a) => !a)}>New client</button>}>
        {adding && <NewClient onCancel={() => setAdding(false)} />}
        <Loaded from={clients}>
          {({ clients: list }) =>
            list.length === 0 ? (
              <Empty>No clients yet. Add the first one.</Empty>
            ) : (
              <div className="grid">
                {list.map((c) => (
                  <Link key={c.id} to={`/c/${c.slug}`} className="card client-card">
                    <div className="card-head">
                      <h2>{c.name}</h2>
                      <Badge tone={`stage`}>{c.stage}</Badge>
                    </div>
                    <dl className="counts">
                      <div><dt>Sources</dt><dd>{c.counts?.sources ?? 0}</dd></div>
                      {NAV_TYPES.filter((t) => c.counts?.[t]).map((t) => (
                        <div key={t}><dt>{TYPE_META[t].many}</dt><dd>{c.counts![t]}</dd></div>
                      ))}
                    </dl>
                    <p className="muted small">Updated {date(c.updated_at)}</p>
                  </Link>
                ))}
              </div>
            )
          }
        </Loaded>
      </Page>
    </main>
  );
}

function NewClient({ onCancel }: { onCancel: () => void }) {
  const [name, setName] = useState('');
  const [slug, setSlug] = useState<string | null>(null);
  const [stage, setStage] = useState<Stage>('lead');
  const action = useAction();
  const navigate = useNavigate();
  const value = slug ?? slugify(name);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void action.run(async () => {
      const made = await api.post<Client>(v1('/clients'), { name: name.trim(), slug: value, stage });
      navigate(`/c/${made?.slug ?? value}`);
    });
  };

  return (
    <Card title="New client">
      <form className="form" onSubmit={submit}>
        <Field label="Name"><input required autoFocus value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Slug"><input required pattern="[a-z0-9]+(-[a-z0-9]+)*" title="Lowercase letters, numbers and hyphens" value={value} onChange={(e) => setSlug(e.target.value)} /></Field>
        <Field label="Stage">
          <select value={stage} onChange={(e) => setStage(e.target.value as Stage)}>
            {STAGES.map((s) => <option key={s}>{s}</option>)}
          </select>
        </Field>
        <div className="form-foot">
          <ErrorText>{action.error}</ErrorText>
          <div className="row">
            <button className="btn primary" disabled={action.busy}>Create</button>
            <button type="button" className="btn" onClick={onCancel}>Cancel</button>
          </div>
        </div>
      </form>
    </Card>
  );
}
