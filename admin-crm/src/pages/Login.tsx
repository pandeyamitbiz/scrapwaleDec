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
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault(); setErr(''); setBusy(true);
    try {
      if (step === 'password') { await repo.login(email, password); setStep('totp'); }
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
          <div className="field"><label htmlFor="c">6-digit code from your authenticator app</label>
            <input id="c" className="input" inputMode="numeric" maxLength={6} autoComplete="one-time-code" value={code} onChange={(x) => setCode(x.target.value)} required autoFocus /></div>
        )}
        {err && <div className="banner err" role="alert">{err}</div>}
        <button className="btn primary" disabled={busy}>{busy ? 'Checking...' : step === 'password' ? 'Continue' : 'Sign in'}</button>
        {import.meta.env.DEV && (
          <div className="banner info small">
            Dev mock mode only (not in the built app). Try admin@scrapwale.test, ops@, kyc@ or finance@scrapwale.test. Password admin123, code 123456.
          </div>
        )}
      </form>
    </div>
  );
}
