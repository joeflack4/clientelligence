import { useEffect, useState } from 'react';
import { Link, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import type { Me } from '../../shared/types.ts';
import { api, onSignedOut, RequestError } from './api.ts';
import { ClientsScreen } from './screens/Clients.tsx';
import { ClientShell } from './screens/ClientShell.tsx';
import { Login } from './screens/Login.tsx';
import { Loaded, useLoad } from './ui.tsx';

export function App() {
  const navigate = useNavigate();
  const location = useLocation();
  const here = location.pathname + location.search;

  useEffect(
    () => onSignedOut(() => {
      if (window.location.pathname !== '/login') {
        navigate('/login', { replace: true, state: { from: window.location.pathname + window.location.search } });
      }
    }),
    [navigate],
  );

  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="*" element={<SignedIn from={here} />} />
    </Routes>
  );
}

function SignedIn({ from }: { from: string }) {
  const [out, setOut] = useState(false);
  const me = useLoad<Me>(async () => {
    try {
      return await api.get<Me>('/api/auth/me', { quiet: true });
    } catch (e) {
      if (e instanceof RequestError && e.status === 401) setOut(true);
      throw e;
    }
  });
  const navigate = useNavigate();
  if (out) return <Navigate to="/login" replace state={{ from }} />;

  const signOut = async () => {
    await api.post('/api/auth/logout').catch(() => {});
    navigate('/login');
  };

  return (
    <Loaded from={me}>
      {(user) => (
        <>
          <header className="topbar">
            <Link to="/" className="wordmark"><img src="/favicon.svg" alt="" width="22" height="22" />Clientelligence</Link>
            <span className="grow" />
            <span className="muted small who">{user.user}</span>
            <button className="btn small" onClick={signOut}>Sign out</button>
          </header>
          <Routes>
            <Route path="/" element={<ClientsScreen />} />
            <Route path="/c/:slug/*" element={<ClientShell />} />
            <Route path="*" element={<main className="main"><p>Nothing here. <Link to="/">Back to clients</Link></p></main>} />
          </Routes>
        </>
      )}
    </Loaded>
  );
}
