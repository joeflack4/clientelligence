import { useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ITEM_TYPES, SOURCE_KINDS, type ItemType, type SearchHit, type SourceKind } from '../../../shared/types.ts';
import { api, enc, v1 } from '../api.ts';
import { itemPath, sourcePath } from '../meta.ts';
import { Card, Empty, KindBadge, Loaded, Page, TypeBadge, useLoad } from '../ui.tsx';
import { useClient } from './ClientShell.tsx';

export function Search() {
  const { slug } = useClient();
  const [params, setParams] = useSearchParams();
  const q = params.get('q')?.trim() ?? '';
  const [draft, setDraft] = useState(q);
  useEffect(() => setDraft(q), [q]);
  const hits = useLoad(
    () => (q ? api.get<{ hits: SearchHit[] }>(v1(`/clients/${enc(slug)}/search?q=${enc(q)}`)) : Promise.resolve({ hits: [] })),
    `${slug}?${q}`,
  );
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setParams(draft.trim() ? { q: draft.trim() } : {});
  };

  return (
    <Page title="Search">
      <form className="filters" onSubmit={submit} role="search">
        <input type="search" className="grow" aria-label="Search sources and items" placeholder="Search everything about this client" autoFocus value={draft} onChange={(e) => setDraft(e.target.value)} />
        <button className="btn primary">Search</button>
      </form>
      {q && (
        <Loaded from={hits}>
          {({ hits: found }) =>
            found.length === 0 ? <Empty>Nothing found for “{q}”.</Empty> : (
              <>
                {(['item', 'source'] as const).map((kind) => {
                  const group = found.filter((h) => h.kind === kind);
                  return group.length > 0 && (
                    <Card key={kind} title={`${kind === 'item' ? 'Items' : 'Sources'} (${group.length})`}>
                      <ul className="rows">
                        {group.map((h) => (
                          <li key={h.id}>
                            <Link className="entry" to={kind === 'item' ? itemPath(slug, h.id) : sourcePath(slug, h.id)}>
                              <span className="entry-main">
                                {kind === 'item' && (ITEM_TYPES as readonly string[]).includes(h.type) && <TypeBadge type={h.type as ItemType} />}
                                {kind === 'source' && (SOURCE_KINDS as readonly string[]).includes(h.type) && <KindBadge kind={h.type as SourceKind} />}
                                <span className="entry-title">{h.title}</span>
                              </span>
                              <span className="muted small">{h.snippet}</span>
                            </Link>
                          </li>
                        ))}
                      </ul>
                    </Card>
                  );
                })}
              </>
            )
          }
        </Loaded>
      )}
    </Page>
  );
}
