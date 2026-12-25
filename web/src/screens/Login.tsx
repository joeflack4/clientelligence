import { useEffect, useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { api } from '../api.ts';
import { ErrorText, Field, useAction } from '../ui.tsx';

export function Login() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const action = useAction();
  const navigate = useNavigate();
  const from = (useLocation().state as { from?: string } | null)?.from;
  useEffect(() => {
    document.title = 'Sign in · Clientelligence';
  }, []);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void action.run(async () => {
      await api.post('/api/auth/login', { username, password }, { quiet: true });
      // Only ever return to a path of this site.
      navigate(from && from.startsWith('/') && !from.startsWith('//') ? from : '/', { replace: true });
    });
  };

  return (
    <main className="signin">
      <form className="card form" onSubmit={submit}>
        <div className="wide">
          <h1 className="wordmark"><img src="/favicon.svg" alt="" width="28" height="28" />Clientelligence</h1>
          <p className="muted">What is known about each client, with the evidence behind it.</p>
        </div>
        <Field label="Username" wide><input required autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} /></Field>
        <Field label="Password" wide><input required type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
        <div className="form-foot">
          <ErrorText>{action.error}</ErrorText>
          <button className="btn primary" disabled={action.busy}>{action.busy ? 'Signing in…' : 'Sign in'}</button>
        </div>
      </form>
    </main>
  );
}
