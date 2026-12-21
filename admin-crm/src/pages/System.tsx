import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { repo, type RazorpayModeStatus } from '../data/repo';
import type { Settings } from '../data/types';
import { Badge, ConfirmDialog, ErrorBox, OrderBadge, PageHead, Skeleton } from '../components/ui';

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
  { key: 'match_radius_km', label: 'Match radius (km)', hint: 'Automatic matching offers a pickup only to vendors this close to the customer. Further away needs an admin.', group: 'Matching' },
  { key: 'customer_wait_s', label: 'Customer wait (seconds)', hint: 'How long the customer app counts down while we find a vendor. After this the pickup goes to an admin. 600 is 10 minutes.', group: 'Matching' },
  { key: 'radius_steps_km', label: 'Radius steps (km)', hint: 'Comma separated, widest last.', group: 'Matching' },
  { key: 'max_offers_per_step', label: 'Max offers per step', hint: '', group: 'Matching' },
  { key: 'admin_whatsapp', label: 'Admin WhatsApp number', hint: 'Gets a WhatsApp message when an order has no available vendor and needs you to assign one. Indian mobile, 10 digits. Leave empty to turn off. Needs the approved template admin_order_needs_vendor.', group: 'Alerts' },
  { key: 'maintenance_banner', label: 'Maintenance banner', hint: 'Shown in both apps when not empty.', group: 'Apps' },
];

/** Google Maps key: typed once, stored encrypted on the server, only the last 4 characters are shown afterwards. */
/** How long a vendor has to accept a pickup before it moves to the next vendor. Only a Super Admin can change it. */
function OfferWindowCard() {
  const qc = useQueryClient();
  const { data, error } = useQuery({ queryKey: ['offer-timeout'], queryFn: () => repo.settings.getOfferTimeout() });
  const [v, setV] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => { if (data) setV(String(Math.round(data.seconds / 60 * 100) / 100)); }, [data]);
  if (error) return <ErrorBox error={error} />;
  const minutes = Number(v);
  const valid = v.trim() !== '' && Number.isFinite(minutes) && minutes >= 0.5 && minutes <= 30;
  const save = async () => {
    setBusy(true); setMsg(null);
    try { await repo.settings.setOfferTimeout(Math.round(minutes * 60)); setMsg({ ok: true, text: 'Saved. New offers use this window.' }); await qc.invalidateQueries({ queryKey: ['offer-timeout'] }); }
    catch (e) { setMsg({ ok: false, text: (e as Error).message }); } finally { setBusy(false); }
  };
  return (
    <div className="card stack">
      <h2>Offer window</h2>
      <div className="row" style={{ gap: 8 }}><span>Now:</span>{data ? <Badge tone="info">{data.seconds / 60} min ({data.seconds} s)</Badge> : <span className="muted">Loading</span>}</div>
      <div className="field"><label htmlFor="offerWindow">Minutes a vendor has to accept</label>
        <input id="offerWindow" className="input" inputMode="decimal" value={v} disabled={!data?.canEdit} onChange={(e) => setV(e.target.value)} />
        <span className="hint">After this time the pickup goes to the next nearest vendor. Between 0.5 and 30 minutes; the default is 5. {data && !data.canEdit ? 'Only a Super Admin can change this.' : 'Only Super Admins can change this.'}</span></div>
      {msg && <div className={`banner ${msg.ok ? 'ok' : 'err'}`} role="status">{msg.text}</div>}
      <div className="row"><button className="btn primary" disabled={busy || !data?.canEdit || !valid || Math.round(minutes * 60) === data?.seconds} onClick={() => void save()}>Save offer window</button></div>
    </div>
  );
}

/** The one-time fee a new vendor pays after sign-up. Saved on its own (not with Save settings) and audited. 0 means no fee. */
function SetupFeeCard() {
  const qc = useQueryClient();
  const { data, error } = useQuery({ queryKey: ['setup-fee'], queryFn: () => repo.settings.getSetupFee() });
  const [v, setV] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => { if (data) setV(String(data.amount)); }, [data]);
  if (error) return <ErrorBox error={error} />;
  const amount = Number(v);
  const valid = /^\d{1,6}$/.test(v.trim()) && amount <= 100000;
  const save = async (n: number) => {
    setBusy(true); setMsg(null);
    try {
      await repo.settings.setSetupFee(n);
      setMsg({ ok: true, text: n === 0 ? 'Saved. New vendors are not charged.' : `Saved. New vendors pay ₹${n} once.` });
      await qc.invalidateQueries({ queryKey: ['setup-fee'] });
    } catch (e) { setMsg({ ok: false, text: (e as Error).message }); } finally { setBusy(false); }
  };
  return (
    <div className="card stack">
      <h2>Vendor setup fee (one time)</h2>
      <div className="row" style={{ gap: 8 }}>
        <span>Now:</span>
        {data ? <Badge tone={data.amount > 0 ? 'info' : 'mute'}>{data.amount > 0 ? `₹${data.amount}` : 'No fee'}</Badge> : <span className="muted">Loading</span>}
      </div>
      <div className="field"><label htmlFor="setupFee">Amount in rupees</label>
        <input id="setupFee" className="input" inputMode="numeric" value={v} onChange={(e) => setV(e.target.value)} />
        <span className="hint">Paid once by each new vendor after sign-up, through Razorpay. Set 0 to skip charging. Vendors who joined earlier are never charged. Vendors who have not paid stay Pending and get no new orders.</span></div>
      {msg && <div className={`banner ${msg.ok ? 'ok' : 'err'}`} role="status">{msg.text}</div>}
      <div className="row" style={{ gap: 8 }}>
        <button className="btn primary" disabled={busy || !valid || (data && amount === data.amount)} onClick={() => save(amount)}>Save fee</button>
        <button className="btn" disabled={busy || data?.amount === 0} onClick={() => { setV('0'); save(0); }}>Set to 0 (no fee)</button>
      </div>
    </div>
  );
}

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

/** Firebase push: the service account JSON from Firebase (Project settings, Service accounts) is uploaded once, stored encrypted, and never shown again. */
function PushCard() {
  const qc = useQueryClient();
  const { data, error } = useQuery({ queryKey: ['push-status'], queryFn: () => repo.notifications.status(), refetchInterval: 30000 });
  const [busy, setBusy] = useState(false);
  const [phone, setPhone] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const run = async (fn: () => Promise<string>) => {
    setBusy(true);
    try { setMsg({ ok: true, text: await fn() }); await qc.invalidateQueries({ queryKey: ['push-status'] }); await qc.invalidateQueries({ queryKey: ['secrets'] }); }
    catch (e) { setMsg({ ok: false, text: (e as Error).message }); } finally { setBusy(false); }
  };
  const upload = (file: File | undefined) => file && run(async () => { await repo.secrets.set('fcm_service_account', await file.text()); return 'Key saved (encrypted). Push is on within a minute.'; });
  if (error) return <ErrorBox error={error} />;
  return (
    <div className="card stack">
      <h2>Push notifications (Firebase)</h2>
      <div className="hint">{data?.configured ? `On, project ${data.project}. ${data.devices} phones registered, ${data.sent24h} sent in 24 hours, ${data.failed24h} failed, ${data.queued} waiting.` : 'Off. Upload the Firebase service account key to turn push on for the customer and vendor apps.'}</div>
      <div className="field">
        <label htmlFor="fcmKey">{data?.configured ? 'Replace service account key' : 'Service account key (.json)'}</label>
        <input id="fcmKey" className="input" type="file" accept="application/json,.json" disabled={busy} onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ''; }} />
        <span className="hint">Stored encrypted on the server. It is never shown again and never sent to a phone.</span>
      </div>
      {data?.configured && (
        <div className="field">
          <label htmlFor="fcmTest">Send a test to a phone</label>
          <div className="row" style={{ gap: 8 }}>
            <input id="fcmTest" className="input" inputMode="numeric" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="10 digit mobile signed in to the app" />
            <button className="btn" disabled={busy || phone.replace(/\D/g, '').length < 10} onClick={() => run(async () => { const r = await repo.notifications.testPush(phone); return `Test sent to ${r.sent} app${r.sent > 1 ? 's' : ''}.`; })}>Send test</button>
          </div>
        </div>
      )}
      {msg && <div className={`banner ${msg.ok ? 'ok' : 'err'}`} role="status">{msg.text}</div>}
      {data?.configured && <div className="row"><button className="btn" disabled={busy} onClick={() => { if (confirm('Remove the Firebase key? Push will stop for everyone.')) run(async () => { await repo.secrets.set('fcm_service_account', ''); return 'Key removed.'; }); }}>Remove key</button></div>}
    </div>
  );
}

const SRC = { crm: 'saved in CRM', env: 'server file' } as const;

/** Razorpay Test or Live. The choice is stored on the server and applies to new vendor payments straight away. Only the last 4 characters of a key id are shown. */
function RazorpayCard() {
  const qc = useQueryClient();
  const { data, error } = useQuery({ queryKey: ['razorpay'], queryFn: () => repo.razorpay.status() });
  const [tab, setTab] = useState<'test' | 'live'>('test');
  const [f, setF] = useState({ keyId: '', keySecret: '', webhookSecret: '' });
  const [confirm, setConfirm] = useState<'test' | 'live' | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  if (error) return <ErrorBox error={error} />;
  if (!data) return <div className="card"><Skeleton n={3} /></div>;
  const s: RazorpayModeStatus = data[tab];
  const refresh = () => qc.invalidateQueries({ queryKey: ['razorpay'] });
  const saveKeys = async () => {
    setBusy(true);
    try { await repo.razorpay.setKeys(tab, f); setF({ keyId: '', keySecret: '', webhookSecret: '' }); setMsg({ ok: true, text: `${tab === 'live' ? 'Live' : 'Test'} keys saved (encrypted).` }); await refresh(); }
    catch (e) { setMsg({ ok: false, text: (e as Error).message }); } finally { setBusy(false); }
  };
  const line = (label: string, set: boolean, source: RazorpayModeStatus['keyIdSource'], hint?: string) =>
    <div className="row" style={{ justifyContent: 'space-between' }}><span>{label}</span>
      {set ? <span><Badge tone="good">{hint ? `Set, ends in ${hint}` : 'Set'}</Badge> <span className="muted small">{source ? SRC[source] : ''}</span></span> : <Badge tone="mute">Not set</Badge>}</div>;
  return (
    <div className="card stack">
      <h2>Razorpay payments</h2>
      <div className="row" style={{ gap: 8 }}>
        <span>Active now:</span> <Badge tone={data.mode === 'live' ? 'bad' : 'good'}>{data.mode === 'live' ? 'LIVE, real money' : 'TEST, no money moves'}</Badge>
      </div>
      <div className="row" style={{ gap: 8 }}>
        <button className="btn" disabled={data.mode === 'test' || !data.test.ready} onClick={() => setConfirm('test')}>Use Test</button>
        <button className="btn primary" disabled={data.mode === 'live' || !data.live.ready} onClick={() => setConfirm('live')}>Use Live</button>
      </div>
      <div className="hint">Applies to new vendor plan payments as soon as you confirm. A payment link opened in the other mode stops working, so vendors tap Pay again. {!data.live.ready && 'Live cannot be chosen until its keys are set.'}{!data.test.ready && ' Test cannot be chosen until its keys are set.'}</div>
      <div className="row" style={{ gap: 8 }} role="tablist">
        {(['test', 'live'] as const).map((m) => <button key={m} role="tab" aria-selected={tab === m} className={`btn sm ${tab === m ? 'primary' : ''}`} onClick={() => { setTab(m); setMsg(null); }}>{m === 'test' ? 'Test keys' : 'Live keys'}</button>)}
      </div>
      <div className="stack small">
        {line('Key id', !!s.keyIdHint, s.keyIdSource, s.keyIdHint)}
        {line('Key secret', s.secretSet, s.secretSource)}
        {line('Webhook secret', s.webhookSet, s.webhookSource)}
      </div>
      {data.keysUpdatedAt && <div className="hint">Keys last changed in the CRM {new Date(data.keysUpdatedAt).toLocaleString()} by {data.keysUpdatedBy}.</div>}
      <div className="field"><label htmlFor="rzId">Key id (rzp_{tab}_...)</label>
        <input id="rzId" className="input" autoComplete="off" value={f.keyId} onChange={(e) => setF({ ...f, keyId: e.target.value })} placeholder="Leave blank to keep the current one" /></div>
      <div className="field"><label htmlFor="rzSec">Key secret</label>
        <input id="rzSec" className="input" type="password" autoComplete="off" value={f.keySecret} onChange={(e) => setF({ ...f, keySecret: e.target.value })} placeholder="Leave blank to keep the current one" /></div>
      <div className="field"><label htmlFor="rzHook">Webhook secret</label>
        <input id="rzHook" className="input" type="password" autoComplete="off" value={f.webhookSecret} onChange={(e) => setF({ ...f, webhookSecret: e.target.value })} placeholder="Leave blank to keep the current one" />
        <span className="hint">Webhook address in Razorpay: https://api.scrapwale.tech/v1/webhooks/razorpay (events payment.captured, order.paid). Values saved here are stored encrypted and never shown again. They win over the server file.</span></div>
      {msg && <div className={`banner ${msg.ok ? 'ok' : 'err'}`} role="status">{msg.text}</div>}
      <div><button className="btn primary" disabled={busy || !(f.keyId || f.keySecret || f.webhookSecret)} onClick={saveKeys}>Save {tab} keys</button></div>
      {confirm && <ConfirmDialog title={confirm === 'live' ? 'Switch to LIVE payments?' : 'Switch to TEST payments?'} danger={confirm === 'live'} confirmLabel={`Use ${confirm}`}
        body={confirm === 'live' ? 'Vendors will pay real money, and each payment takes a number in the GST invoice series.' : 'Vendor payments become test payments. No money moves, but plans are still extended.'}
        onConfirm={async () => { await repo.razorpay.setMode(confirm); setMsg({ ok: true, text: `Now using ${confirm}.` }); await refresh(); }} onClose={() => setConfirm(null)} />}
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
          // The setup fee has its own card, so a stale copy here must never overwrite it.
          try { const { vendor_setup_fee: _fee, offer_timeout_s: _offer, ...rest } = s; await repo.settings.save(rest); setMsg({ ok: true, text: 'Saved.' }); } catch (e) { setMsg({ ok: false, text: (e as Error).message }); }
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
        <OfferWindowCard />
        <SetupFeeCard />
        <RazorpayCard />
        <MapsKeyCard />
        <PushCard />
      </div>
    </>
  );
}
