import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../auth';
import { repo } from '../data/repo';

export function Login() {
  const { signIn } = useAuth();
  const nav = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault(); setErr(''); setBusy(true);
    try {
      const r = await repo.login(email, password);
      signIn(r.staff); nav('/', { replace: true });
    } catch (x) { setErr((x as Error).message); }
    finally { setBusy(false); }
  }

  return (
    <div className="login">
      <form className="card" onSubmit={submit}>
        <div><h1>Scrapwale Admin</h1><div className="muted small">Staff sign in</div></div>
        <div className="field"><label htmlFor="e">Email</label>
          <input id="e" className="input" type="email" autoComplete="username" value={email} onChange={(x) => setEmail(x.target.value)} required autoFocus /></div>
        <div className="field"><label htmlFor="p">Password</label>
          <input id="p" className="input" type="password" autoComplete="current-password" value={password} onChange={(x) => setPassword(x.target.value)} required /></div>
        {err && <div className="banner err" role="alert">{err}</div>}
        <button className="btn primary" disabled={busy}>{busy ? 'Signing in...' : 'Sign in'}</button>
      </form>
    </div>
  );
}
