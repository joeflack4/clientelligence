import { createContext, useContext, useEffect, useState } from 'react';
import { Link, NavLink, Route, Routes, useLocation, useParams } from 'react-router-dom';
import type { Client } from '../../../shared/types.ts';
import { api, enc, v1 } from '../api.ts';
import { NAV_TYPES, TYPE_META, typeOfRoute } from '../meta.ts';
import { Loaded, useLoad } from '../ui.tsx';
import { ItemList } from './ItemList.tsx';
import { ItemPage } from './ItemPage.tsx';
import { Overview } from './Overview.tsx';
import { Search } from './Search.tsx';
import { Settings } from './Settings.tsx';
import { SourcePage } from './SourcePage.tsx';
import { Sources } from './Sources.tsx';

interface Ctx {
  client: Client;
  slug: string;
  /** Call after adding or removing something, so the counts stay right. */
  refresh: () => void;
}
const ClientContext = createContext<Ctx | null>(null);
export const useClient = () => useContext(ClientContext)!;

export function ClientShell() {
  const { slug = '' } = useParams();
  const client = useLoad(() => api.get<Client>(v1(`/clients/${enc(slug)}`)), slug);
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  useEffect(() => {
    setOpen(false);
    window.scrollTo(0, 0);
  }, [pathname]);
  // Counts move as things are added and removed.
  const { reload } = client;
  useEffect(() => reload(), [pathname, reload]);
  const base = `/c/${slug}`;

  return (
    <Loaded from={client}>
      {(c) => (
        <ClientContext.Provider value={{ client: c, slug, refresh: reload }}>
          <div className="shell">
            <nav className={`side ${open ? 'open' : ''}`} aria-label="Client">
              <div className="side-head">
                <Link to={base} className="side-name">{c.name}</Link>
                <button className="btn small menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>{open ? 'Close' : 'Menu'}</button>
              </div>
              <div className="side-links">
                <NavLink to={base} end>Overview</NavLink>
                <NavLink to={`${base}/sources`}>Sources<span>{c.counts?.sources ?? 0}</span></NavLink>
                {NAV_TYPES.map((t) => (
                  <NavLink key={t} to={`${base}/${TYPE_META[t].route}`}>{TYPE_META[t].many}<span>{c.counts?.[t] ?? 0}</span></NavLink>
                ))}
                <NavLink to={`${base}/search`}>Search</NavLink>
                <NavLink to={`${base}/settings`}>Settings</NavLink>
                <Link to="/">All clients</Link>
              </div>
            </nav>
            <main className="main">
              <Routes>
                <Route index element={<Overview />} />
                <Route path="sources" element={<Sources />} />
                <Route path="sources/:id" element={<SourcePage />} />
                <Route path="item/:id" element={<ItemPage />} />
                <Route path="search" element={<Search />} />
                <Route path="settings" element={<Settings />} />
                <Route path=":type" element={<ListRoute />} />
                <Route path="*" element={<p>Nothing here.</p>} />
              </Routes>
            </main>
          </div>
        </ClientContext.Provider>
      )}
    </Loaded>
  );
}

function ListRoute() {
  const { type = '' } = useParams();
  const { slug } = useClient();
  const found = typeOfRoute(type);
  return found ? <ItemList key={`${slug}-${found}`} type={found} /> : <p>Nothing here.</p>;
}
