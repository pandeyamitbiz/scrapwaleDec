import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../auth';
import { repo } from '../data/repo';

export function Login() {
  const { signIn } = useAuth();
  const nav = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'password' | 'totp'>('password');
  const [enroll, setEnroll] = useState<{ secret: string; otpauth: string } | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault(); setErr(''); setBusy(true);
    try {
      if (step === 'password') { const r = await repo.login(email, password);
        if (!r.needsTotp) { signIn(r.staff); nav('/', { replace: true }); }
        else { setEnroll(r.enroll ?? null); setStep('totp'); } }
      else { signIn(await repo.verifyTotp(email, code)); nav('/', { replace: true }); }
    } catch (x) { setErr((x as Error).message); }
    finally { setBusy(false); }
  }

  return (
    <div className="login">
      <form className="card" onSubmit={submit}>
        <div><h1>Scrapwale Admin</h1><div className="muted small">Staff sign in</div></div>
        {step === 'password' ? (
          <>
            <div className="field"><label htmlFor="e">Email</label>
              <input id="e" className="input" type="email" autoComplete="username" value={email} onChange={(x) => setEmail(x.target.value)} required autoFocus /></div>
            <div className="field"><label htmlFor="p">Password</label>
              <input id="p" className="input" type="password" autoComplete="current-password" value={password} onChange={(x) => setPassword(x.target.value)} required /></div>
          </>
        ) : (
          <div className="field">
            {enroll && <div className="banner info small" style={{ marginBottom: 8 }}>First sign-in: add this account to an authenticator app (Google Authenticator, Authy), using this key, then type the 6-digit code it shows.
              <div className="mono" style={{ wordBreak: 'break-all', marginTop: 6, userSelect: 'all' }}>{enroll.secret}</div></div>}
            <label htmlFor="c">6-digit code from your authenticator app</label>
            <input id="c" className="input" inputMode="numeric" maxLength={6} autoComplete="one-time-code" value={code} onChange={(x) => setCode(x.target.value)} required autoFocus /></div>
        )}
        {err && <div className="banner err" role="alert">{err}</div>}
        <button className="btn primary" disabled={busy}>{busy ? 'Checking...' : step === 'password' ? 'Continue' : 'Sign in'}</button>
      </form>
    </div>
  );
}
