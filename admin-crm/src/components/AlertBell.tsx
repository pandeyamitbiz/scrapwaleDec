import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { API, repo } from '../data/repo';

const SOUND_KEY = 'crmAlertSound';
let ctx: AudioContext | null = null;

/** A short two-tone beep. Browsers only allow sound after the person has clicked on the page once, so a failure is silent. */
function beep() {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    [880, 1175, 880].forEach((f, i) => {
      const o = ctx!.createOscillator(), g = ctx!.createGain(), t = ctx!.currentTime + i * 0.22;
      o.frequency.value = f; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.3, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
      o.connect(g).connect(ctx!.destination); o.start(t); o.stop(t + 0.2);
    });
  } catch { /* no sound */ }
}

interface Toast { id: number; orderId: string; where: string }

/**
 * Header bell for orders that need a vendor picked by hand. The count and list come from the server (`alerts.list`);
 * the live stream only triggers a refresh, a toast and a beep, so a dropped connection never loses an alert.
 */
export function AlertBell() {
  const qc = useQueryClient();
  const [live, setLive] = useState(false);
  const [open, setOpen] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [sound, setSound] = useState(() => localStorage.getItem(SOUND_KEY) !== 'off');
  const soundRef = useRef(sound);
  soundRef.current = sound;
  const { data } = useQuery({ queryKey: ['alerts'], queryFn: () => repo.alerts.list(), refetchInterval: live ? 60000 : 20000 });
  const count = data?.count ?? 0;

  useEffect(() => {
    const es = new EventSource(`${API}/v1/admin/stream`, { withCredentials: true });
    es.onopen = () => setLive(true);
    es.onerror = () => setLive(false); // the browser reconnects by itself; the list keeps polling meanwhile
    es.addEventListener('alert', (e) => {
      const a = JSON.parse((e as MessageEvent).data) as { orderId: string; area?: string; pincode?: string };
      const t = { id: Date.now() + Math.random(), orderId: a.orderId, where: [a.area, a.pincode].filter(Boolean).join(' ') };
      setToasts((x) => [t, ...x].slice(0, 3));
      if (soundRef.current) beep();
      void qc.invalidateQueries({ queryKey: ['alerts'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
      void qc.invalidateQueries({ predicate: (q) => q.queryKey[0] === 'orders' });
    });
    return () => es.close();
  }, [qc]);

  // Unlock sound on the first click anywhere, and show the count in the tab title.
  useEffect(() => {
    const unlock = () => { try { ctx ??= new AudioContext(); void ctx.resume(); } catch { /* none */ } };
    window.addEventListener('click', unlock, { once: true });
    return () => window.removeEventListener('click', unlock);
  }, []);
  useEffect(() => {
    const base = document.title.replace(/^\(\d+\) /, '');
    document.title = count ? `(${count}) ${base}` : base;
  }, [count]);

  return (
    <>
      <span className="alertbell">
        <button className="btn sm" aria-label={`Orders needing a vendor: ${count}`} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          <span aria-hidden>🔔</span>{count ? <span className="count">{count}</span> : null}
          <span className={`livedot ${live ? 'on' : ''}`} title={live ? 'Live' : 'Reconnecting'} />
        </button>
        {open && (
          <div className="alertmenu card" role="dialog" aria-label="Orders needing a vendor">
            <div className="row"><strong className="grow">Needs a vendor</strong>
              <label className="small row"><input type="checkbox" checked={sound} onChange={(e) => { setSound(e.target.checked); localStorage.setItem(SOUND_KEY, e.target.checked ? 'on' : 'off'); }} /> Sound</label></div>
            {!data?.items.length && <div className="muted small" style={{ padding: '8px 0' }}>Nothing waiting. New orders with no vendor will show here and ring.</div>}
            {data?.items.map((a) => (
              <Link key={a.orderId} to={`/orders/${a.orderId}`} className="alertitem" onClick={() => setOpen(false)}>
                <span className="mono">{a.orderId}</span>
                <span className="small">{[a.area, a.pincode, a.city].filter(Boolean).join(', ')}</span>
                <span className="muted small">{new Date(a.at).toLocaleTimeString()} · {a.status === 'Scheduled' ? `scheduled ${a.slot}` : 'no vendor yet'}</span>
              </Link>
            ))}
          </div>
        )}
      </span>
      <div className="alerttoasts" aria-live="assertive">
        {toasts.map((t) => (
          <div key={t.id} className="banner err toast">
            <strong>New order needs a vendor</strong>
            <div className="small">{t.orderId}{t.where ? ` · ${t.where}` : ''}</div>
            <div className="row"><Link className="btn sm primary" to={`/orders/${t.orderId}`} onClick={() => setToasts((x) => x.filter((y) => y.id !== t.id))}>Assign now</Link>
              <button className="btn sm" onClick={() => setToasts((x) => x.filter((y) => y.id !== t.id))}>Dismiss</button></div>
          </div>
        ))}
      </div>
    </>
  );
}
