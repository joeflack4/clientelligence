import { useState, type FormEvent } from 'react';
import { api, enc, v1 } from '../api.ts';
import { Card, ErrorText, Field, Page, useAction } from '../ui.tsx';
import { useClient } from './ClientShell.tsx';

type LinkEntry = { label: string; url: string };

export function Settings() {
  const { client, slug, refresh } = useClient();
  const [name, setName] = useState(client.name);
  const [repo, setRepo] = useState(typeof client.attrs.github_repo === 'string' ? client.attrs.github_repo : '');
  const [links, setLinks] = useState<LinkEntry[]>(() => (Array.isArray(client.attrs.links) ? (client.attrs.links as LinkEntry[]) : []));
  const [saved, setSaved] = useState(false);
  const action = useAction();
  const edit = (i: number, patch: Partial<LinkEntry>) => { setSaved(false); setLinks((l) => l.map((x, n) => (n === i ? { ...x, ...patch } : x))); };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setSaved(false);
    void action.run(async () => {
      const kept = links.filter((l) => l.url?.trim()).map((l) => ({ label: l.label?.trim() || l.url.trim(), url: l.url.trim() }));
      if (kept.some((l) => !/^https?:\/\//i.test(l.url))) throw new Error('Links must start with http:// or https://.');
      await api.patch(v1(`/clients/${enc(slug)}`), { name: name.trim(), attrs: { ...client.attrs, github_repo: repo.trim(), links: kept } });
      setLinks(kept);
      setSaved(true);
      refresh();
    });
  };

  return (
    <Page title="Settings">
      <Card>
        <form className="form" onSubmit={submit}>
          <Field label="Name"><input required value={name} onChange={(e) => { setName(e.target.value); setSaved(false); }} /></Field>
          <Field label="GitHub repository for issues (owner/name)">
            <input pattern="[A-Za-z0-9_.\-]+/[A-Za-z0-9_.\-]+" placeholder="owner/name" value={repo} onChange={(e) => { setRepo(e.target.value); setSaved(false); }} />
          </Field>
          <fieldset className="wide">
            <legend>Links</legend>
            {links.map((l, i) => (
              <div className="link-row" key={i}>
                <input aria-label={`Link ${i + 1} label`} placeholder="Label" value={l.label ?? ''} onChange={(e) => edit(i, { label: e.target.value })} />
                <input aria-label={`Link ${i + 1} URL`} type="url" placeholder="https://" value={l.url ?? ''} onChange={(e) => edit(i, { url: e.target.value })} />
                <button type="button" className="btn small" onClick={() => setLinks((all) => all.filter((_, n) => n !== i))}>Remove</button>
              </div>
            ))}
            <button type="button" className="btn small" onClick={() => setLinks((l) => [...l, { label: '', url: '' }])}>Add link</button>
          </fieldset>
          <div className="form-foot">
            <ErrorText>{action.error}</ErrorText>
            {saved && <p className="ok" role="status">Saved.</p>}
            <button className="btn primary" disabled={action.busy}>Save settings</button>
          </div>
        </form>
      </Card>
    </Page>
  );
}
