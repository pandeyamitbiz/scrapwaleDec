import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { repo } from '../data/repo';
import type { Settings } from '../data/types';
import { Badge, ErrorBox, OrderBadge, PageHead, Skeleton } from '../components/ui';

export function HealthPage() {
  const { data, error, isLoading, refetch, isFetching } = useQuery({ queryKey: ['health'], queryFn: () => repo.health(), refetchInterval: 30000 });
  if (error) return <ErrorBox error={error} retry={() => refetch()} />;
  if (isLoading || !data) return <Skeleton n={6} />;
  const stat = (n: number | string, l: string, bad = false) => <div className={`card stat ${bad ? 'bad' : ''}`}><div className="l">{l}</div><div className="n">{n}</div></div>;
  return (
    <>
      <PageHead title="System health" sub="Refreshes every 30 seconds" actions={<button className="btn" onClick={() => refetch()} disabled={isFetching}>Refresh</button>} />
      <div className="grid g4">
        <div className="card stat"><div className="l">Realtime listener</div><div style={{ marginTop: 8 }}><Badge tone={data.listenerAlive ? 'good' : 'bad'}>{data.listenerAlive ? 'Alive' : 'Down'}</Badge></div></div>
        {stat(data.queueDepth, 'Jobs waiting')}
        {stat(data.deadJobs, 'Dead jobs (gave up)', data.deadJobs > 0)}
        {stat(data.failedPushes24h, 'Failed pushes, 24 h', data.failedPushes24h > 0)}
        {stat(data.failedPayments24h, 'Failed payments, 24 h', data.failedPayments24h > 0)}
      </div>
      <div className="grid g2" style={{ marginTop: 16 }}>
        <div className="card">
          <h2>Orders stuck while searching</h2>
          {data.stuckOrders.length === 0 ? <div className="muted small">None. Good.</div> : (
            <table><tbody>
              {data.stuckOrders.map((o) => (
                <tr key={o.id}><td><Link to={`/orders/${o.id}`} className="mono">{o.id}</Link></td><td><OrderBadge s={o.status} /></td><td className="right muted small">{o.minutes} min</td></tr>
              ))}
            </tbody></table>
          )}
        </div>
        <div className="card">
          <h2>Background jobs</h2>
          <table>
            <thead><tr><th>Type</th><th className="right">Queued</th><th className="right">Failed</th><th className="right">Dead</th></tr></thead>
            <tbody>
              {data.jobs.map((j) => (
                <tr key={j.type}><td className="mono">{j.type}</td><td className="right">{j.queued}</td><td className="right">{j.failed}</td>
                  <td className="right">{j.dead ? <Badge tone="bad">{j.dead}</Badge> : 0}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}

const FIELDS: { key: string; label: string; hint: string; group: string }[] = [
  { key: 'trial_days', label: 'Free trial (days)', hint: 'Copied onto each vendor when their plan starts.', group: 'Vendor fees' },
  { key: 'grace_days', label: 'Grace period (days)', hint: 'After expiry the vendor can still work this long.', group: 'Vendor fees' },
  { key: 'reminder_days', label: 'Reminders (days before)', hint: 'Comma separated. 0 means on the day.', group: 'Vendor fees' },
  { key: 'price_hold_min', label: 'Price hold (minutes)', hint: 'A price shown to a customer is kept this long. If they place the order later, it is re-quoted at the current price.', group: 'Matching' },
  { key: 'offer_timeout_s', label: 'Offer timeout (seconds)', hint: 'How long a vendor has to accept.', group: 'Matching' },
  { key: 'radius_steps_km', label: 'Radius steps (km)', hint: 'Comma separated, widest last.', group: 'Matching' },
  { key: 'max_offers_per_step', label: 'Max offers per step', hint: '', group: 'Matching' },
  { key: 'maintenance_banner', label: 'Maintenance banner', hint: 'Shown in both apps when not empty.', group: 'Apps' },
];

/** Google Maps key: typed once, stored encrypted on the server, only the last 4 characters are shown afterwards. */
function MapsKeyCard() {
  const qc = useQueryClient();
  const { data, error } = useQuery({ queryKey: ['secrets'], queryFn: () => repo.secrets.status() });
  const [v, setV] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const cur = data?.google_maps_key;
  const save = async (value: string) => {
    setBusy(true);
    try { await repo.secrets.set('google_maps_key', value); setV(''); setMsg({ ok: true, text: value ? 'Key saved (encrypted).' : 'Key removed.' }); await qc.invalidateQueries({ queryKey: ['secrets'] }); }
    catch (e) { setMsg({ ok: false, text: (e as Error).message }); } finally { setBusy(false); }
  };
  if (error) return <ErrorBox error={error} />;
  return (
    <div className="card stack">
      <h2>Google Maps</h2>
      <div className="hint">{cur?.set ? `A key is set (ends in ${cur.hint}), updated ${cur.updatedAt ? new Date(cur.updatedAt).toLocaleString() : ''} by ${cur.by}.` : 'No key set yet. Address search in the customer app stays off until you add one.'}</div>
      <div className="field">
        <label htmlFor="mapsKey">{cur?.set ? 'Replace key' : 'API key'}</label>
        <input id="mapsKey" className="input" type="password" autoComplete="off" value={v} onChange={(e) => setV(e.target.value)} placeholder="Paste the Google API key" />
        <span className="hint">Stored encrypted. It is never shown again, and the phone never receives it: the server calls Google for the app.</span>
      </div>
      {msg && <div className={`banner ${msg.ok ? 'ok' : 'err'}`} role="status">{msg.text}</div>}
      <div className="row" style={{ gap: 8 }}>
        <button className="btn primary" disabled={busy || !v.trim()} onClick={() => save(v.trim())}>Save key</button>
        {cur?.set && <button className="btn" disabled={busy} onClick={() => { if (confirm('Remove the Google Maps key? Address search will stop.')) save(''); }}>Remove key</button>}
      </div>
    </div>
  );
}

export function SettingsPage() {
  const { data, error, isLoading } = useQuery({ queryKey: ['settings'], queryFn: () => repo.settings.get() });
  const [s, setS] = useState<Settings>({});
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => { if (data) setS(data); }, [data]);
  if (error) return <ErrorBox error={error} />;
  if (isLoading || !data) return <Skeleton n={8} />;
  const groups = [...new Set(FIELDS.map((f) => f.group))];
  return (
    <>
      <PageHead title="Settings" sub="Changes apply to new orders and new vendor plans. Each save is audited."
        actions={<button className="btn primary" onClick={async () => {
          try { await repo.settings.save(s); setMsg({ ok: true, text: 'Saved.' }); } catch (e) { setMsg({ ok: false, text: (e as Error).message }); }
        }}>Save settings</button>} />
      {msg && <div className={`banner ${msg.ok ? 'ok' : 'err'}`} role="status" style={{ marginBottom: 12 }}>{msg.text}</div>}
      <div className="grid g2">
        {groups.map((g) => (
          <div className="card stack" key={g}>
            <h2>{g}</h2>
            {FIELDS.filter((f) => f.group === g).map((f) => (
              <div className="field" key={f.key}>
                <label htmlFor={f.key}>{f.label}</label>
                <input id={f.key} className="input" value={s[f.key] ?? ''} onChange={(e) => setS({ ...s, [f.key]: e.target.value })} />
                {f.hint && <span className="hint">{f.hint}</span>}
              </div>
            ))}
          </div>
        ))}
        <MapsKeyCard />
      </div>
    </>
  );
}
