import { useState, type FormEvent } from 'react';
import { repo } from '../data/repo';
import { Modal } from './ui';

export function ChangePassword({ onClose }: { onClose(): void }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault(); setErr('');
    if (next.length < 12) return setErr('Use at least 12 characters for the new password.');
    if (next !== again) return setErr('The two new passwords do not match.');
    setBusy(true);
    try { await repo.changePassword(current, next); setDone(true); }
    catch (x) { setErr((x as Error).message); }
    finally { setBusy(false); }
  }

  if (done) return (
    <Modal title="Password changed" onClose={onClose}>
      <div className="small">Use the new password next time. Your other sessions were signed out.</div>
      <div className="actions"><button className="btn primary" onClick={onClose}>Done</button></div>
    </Modal>
  );
  const field = (id: string, label: string, value: string, set: (v: string) => void, auto: string) => (
    <div className="field"><label htmlFor={id}>{label}</label>
      <input id={id} className="input" type="password" autoComplete={auto} value={value} onChange={(e) => set(e.target.value)} required /></div>
  );
  return (
    <Modal title="Change my password" onClose={onClose}>
      <form onSubmit={submit}>
        {field('pc', 'Current password', current, setCurrent, 'current-password')}
        {field('pn1', 'New password (12 or more characters)', next, setNext, 'new-password')}
        {field('pn2', 'New password again', again, setAgain, 'new-password')}
        {err && <div className="banner err" role="alert">{err}</div>}
        <div className="actions"><button type="button" className="btn" onClick={onClose} disabled={busy}>Cancel</button>
          <button className="btn primary" disabled={busy}>{busy ? 'Saving...' : 'Change password'}</button></div>
      </form>
    </Modal>
  );
}
