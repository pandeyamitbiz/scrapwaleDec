import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { repo } from '../data/repo';
import { useAuth } from '../auth';
import { waitingSince, type KycDoc, type Rating, type Vendor, type VendorPatch, type VendorPriceRow, type VendorTx, type VendorTxKind } from '../data/types';
import { DOC_KINDS, docLabel, kycView, whatsappLink } from '../data/kyc';
import { prepareKycFile } from '../data/image';
import { ago, day, rupees, when } from '../format';
import { DataTable, type Column } from '../components/DataTable';
import { ChangePlanDialog, ExtendTrialDialog } from './Subscriptions';
import { InvoiceModal } from './Lists';

import { Badge, ConfirmDialog, ErrorBox, KycBadge, Modal, OrderBadge, PageHead, PendingBadge, Skeleton, SubBadge, SuspendedBadge } from '../components/ui';

/** Setup fee state for one vendor. Waived covers vendors who joined before the fee and fees an admin forgave. */
function SetupFeeBadge({ v }: { v: Vendor }) {
  const f = v.setupFee;
  if (f.waived) return <Badge tone="mute">Waived</Badge>;
  if (f.paid) return <Badge tone="good" >Paid</Badge>;
  return f.amount > 0 ? <Badge tone="warn">Unpaid ₹{f.amount}</Badge> : <span className="muted">No fee</span>;
}

export function VendorsPage() {
  const nav = useNavigate();
  const cols: Column<Vendor>[] = [
    { key: 'id', header: 'ID', sortable: true, render: (v) => <span className="mono">{v.id}</span> },
    { key: 'shop', header: 'Shop', sortable: true, render: (v) => <>{v.shop}<div className="muted small">{v.owner} · {v.phone}</div></> },
    { key: 'city', header: 'City', sortable: true, render: (v) => v.city },
    { key: 'kyc', header: 'KYC', render: (v) => <KycBadge s={v.kyc} /> },
    { key: 'setupFee', header: 'Setup fee', render: (v) => <SetupFeeBadge v={v} /> },
    { key: 'pending', header: 'Orders', render: (v) => v.pending ? <PendingBadge /> : <span className="muted">-</span> },
    { key: 'age', header: 'Waiting', render: (v) => v.kyc === 'Pending' ? <span title={when(waitingSince(v))}>{ago(waitingSince(v))}</span> : <span className="muted">-</span> },
    { key: 'sub', header: 'Fee plan', render: (v) => <SubBadge s={v.sub} /> },
    { key: 'online', header: 'Now', render: (v) => v.suspended ? <SuspendedBadge /> : <Badge tone={v.online ? 'good' : 'mute'}>{v.online ? 'Online' : 'Offline'}</Badge> },
    { key: 'rating', header: 'Rating', sortable: true, className: 'right', render: (v) => `★ ${v.rating}` },
    { key: 'completed', header: 'Pickups', sortable: true, className: 'right', render: (v) => v.completed },
  ];
  return (
    <>
      <PageHead title="Vendors" sub="Pending KYC first, longest waiting at the top. Click a heading to sort instead." />
      <DataTable name="vendors" columns={cols} fetch={(p) => repo.vendors.list(p)} onRow={(v) => nav(`/vendors/${v.id}`)}
        searchPlaceholder="Search shop, owner, phone or ID"
        filters={[
          { key: 'kyc', label: 'KYC', options: ['Incomplete', 'Pending', 'Approved', 'Rejected'] },
          { key: 'pending', label: 'Pending (no new orders)', options: ['Yes', 'No'] },
          { key: 'setupFee', label: 'Setup fee', options: ['Paid', 'Waived', 'Unpaid'] },
          { key: 'status', label: 'Status', options: ['Suspended', 'Not suspended'] },
          { key: 'sub', label: 'Fee plan', options: ['Trial', 'Active', 'Grace', 'Expired', 'Free'] },
          { key: 'city', label: 'City', options: repo.catalog.cities() },
        ]} />
    </>
  );
}

/** Opens one KYC file through a short-lived link. Asking for the link is what writes the audit entry. */
function DocViewer({ vendorId, doc, onClose }: { vendorId: string; doc: KycDoc; onClose(): void }) {
  const [file, setFile] = useState<{ url: string; mime: string; expiresAt: string } | null>(null);
  const [err, setErr] = useState('');
  const [expired, setExpired] = useState(false);
  const [n, setN] = useState(0);
  const req = useRef<{ n: number; p: ReturnType<typeof repo.vendors.openDoc> } | null>(null);
  useEffect(() => {
    let live = true, t: ReturnType<typeof setTimeout> | undefined;
    setFile(null); setExpired(false); setErr('');
    // One request per open, even though React runs effects twice in development: a second request would write a second audit entry.
    if (!req.current || req.current.n !== n) req.current = { n, p: repo.vendors.openDoc(vendorId, doc.id) };
    req.current.p.then((f) => {
      if (!live) return;
      setFile(f);
      t = setTimeout(() => { setExpired(true); setFile(null); }, Math.max(0, +new Date(f.expiresAt) - Date.now()));
    }).catch((e) => live && setErr((e as Error).message));
    return () => { live = false; if (t) clearTimeout(t); };
  }, [vendorId, doc.id, n]);
  return (
    <Modal title={docLabel(doc.kind)} onClose={onClose}>
      {err && <div className="banner err" role="alert">{err}</div>}
      {!file && !err && !expired && <Skeleton n={3} />}
      {expired && <div className="banner">The link ran out after 5 minutes. Open the file again to keep reading it.</div>}
      {file && (file.mime === 'application/pdf'
        ? <iframe title={docLabel(doc.kind)} src={file.url} style={{ width: '100%', height: 420, border: 0 }} />
        : <img src={file.url} alt={`${docLabel(doc.kind)}, ${doc.fileName}`} style={{ width: '100%', borderRadius: 8 }} />)}
      <div className="hint" style={{ marginTop: 8 }}>This view was written to the audit log. Do not copy, forward or screenshot KYC files.</div>
      <div className="actions">
        {expired && <button className="btn" onClick={() => setN(n + 1)}>Open again</button>}
        <button className="btn primary" onClick={onClose}>Close</button>
      </div>
    </Modal>
  );
}

function FlagDialog({ doc, onSave, onClose }: { doc: KycDoc; onSave(note: string): Promise<unknown>; onClose(): void }) {
  return <ConfirmDialog title={`${docLabel(doc.kind)}: needs a new photo`} danger confirmLabel="Save" reasonLabel="What is wrong with this file? (the vendor will see this)" reasonRequired
    onConfirm={(r) => onSave(r)} onClose={onClose} />;
}

/** The reject reason starts from the files marked "needs a new photo", and the reviewer can edit it. */
function RejectDialog({ vendor, draft, onConfirm, onClose }: { vendor: Vendor; draft: string; onConfirm(reason: string): Promise<unknown>; onClose(): void }) {
  const [reason, setReason] = useState(draft);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const was = vendor.kyc === 'Approved';
  async function go() {
    if (!reason.trim()) { setErr('Please write a reason.'); return; }
    setBusy(true); setErr('');
    try { await onConfirm(reason.trim()); onClose(); } catch (e) { setErr((e as Error).message); setBusy(false); }
  }
  return (
    <Modal title={was ? 'Withdraw approval' : 'Reject KYC'} onClose={onClose}>
      {was && <div className="small">{vendor.shop} goes offline now and cannot get orders until they fix this and you approve again.</div>}
      <div className="field"><label>What should the vendor fix? (they will see this)</label>
        <textarea className="input" rows={4} value={reason} onChange={(e) => setReason(e.target.value)} autoFocus /></div>
      {!draft && <div className="hint">Tip: mark files as "New photo" first and this box fills itself.</div>}
      {err && <div className="banner err" role="alert">{err}</div>}
      <div className="actions">
        <button className="btn" onClick={onClose} disabled={busy}>Cancel</button>
        <button className="btn danger" onClick={go} disabled={busy}>{busy ? 'Working...' : was ? 'Withdraw approval' : 'Reject'}</button>
      </div>
    </Modal>
  );
}

/** The pincodes (of the shop's city) and scrap categories of this vendor. */
function ServiceDialog({ vendor, onDone, onClose }: { vendor: Vendor; onDone(): Promise<void>; onClose(): void }) {
  const city = vendor.city;
  const pins = useQuery({ queryKey: ['pincodes-for-vendor', city], queryFn: () => repo.pincodes.list({ page: 1, pageSize: 1000, filters: { city } }) });
  const cats = useQuery({ queryKey: ['categories'], queryFn: () => repo.catalog.categories() });
  const [picked, setSel] = useState<string[] | null>(null);
  const rows = pins.data?.rows ?? [];
  // One vendor, one city: anything ticked earlier outside the shop's city is dropped.
  const sel = picked ?? vendor.servicePincodes.filter((p) => rows.some((r) => r.pincode === p));
  const [catSel, setCatSel] = useState<string[]>(vendor.categories);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const toggle = (arr: string[], v: string) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
  async function go() {
    setBusy(true); setErr('');
    try {
      await repo.vendors.setServicePincodes(vendor.id, sel);
      await repo.vendors.setCategories(vendor.id, catSel);
      await onDone(); onClose();
    } catch (e) { setErr((e as Error).message); setBusy(false); }
  }
  return (
    <Modal title="Service area and categories" onClose={onClose}>
      <div className="small">Orders are offered by distance: the customer must be within the match radius of the shop (Settings), in any city or zone. The pincodes are for prices and records, and stay in the shop's city; to change the city, edit the shop pincode.</div>
      <h2>Pincodes in {city}</h2>
      {pins.error ? <ErrorBox error={pins.error} /> : !pins.data ? <Skeleton n={3} /> : (
        <div className="stack" style={{ maxHeight: 180, overflow: 'auto', gap: 2 }}>
          {rows.length === 0 && <div className="muted small">No pincodes in {city} yet. Add them under Pincodes.</div>}
          {rows.map((p) => <label key={p.pincode} className="row small"><input type="checkbox" checked={sel.includes(p.pincode)} onChange={() => setSel(toggle(sel, p.pincode))} /> <span className="mono">{p.pincode}</span> {p.area}</label>)}
        </div>
      )}
      <div className="muted small">{sel.length} pincode{sel.length === 1 ? '' : 's'} selected.</div>
      <div className="field"><label>Scrap categories this vendor buys</label>
        {cats.data ? cats.data.map((c) => <label key={c.id} className="row small"><input type="checkbox" checked={catSel.includes(c.name)} onChange={() => setCatSel(toggle(catSel, c.name))} /> {c.name}</label>) : <Skeleton n={2} />}
      </div>
      {err && <div className="banner err" role="alert">{err}</div>}
      <div className="actions">
        <button className="btn" onClick={onClose} disabled={busy}>Cancel</button>
        <button className="btn primary" onClick={go} disabled={busy || !pins.data}>{busy ? 'Working...' : 'Save'}</button>
      </div>
    </Modal>
  );
}

/** Admin edits every detail of a vendor. The shop address cannot be changed in the vendor app, so this is the only place it changes. */
function EditDetailsDialog({ vendor: v, onDone, onClose }: { vendor: Vendor; onDone(): Promise<void>; onClose(): void }) {
  const serveOf = (segs: string[]): 'household' | 'industry' | 'both' => (segs.length > 1 ? 'both' : segs[0] === 'Industry' ? 'industry' : 'household');
  const start = { shop: v.shop, owner: v.owner, phone: v.phone.replace(/\D/g, '').slice(-10), biz: v.biz ?? '', vendorType: v.vendorType ?? 'Individual', gstin: v.gstin ?? '',
    upiId: v.upiId ?? '', address: v.address ?? '', pincode: v.pincode ?? '', serve: serveOf(v.segments), lat: String(v.lat), lng: String(v.lng) };
  const [f, setF] = useState(start);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const set = (k: keyof typeof start) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  async function go() {
    const patch: Record<string, unknown> = {};
    for (const k of Object.keys(start) as (keyof typeof start)[]) {
      if (f[k] === start[k]) continue;
      patch[k] = k === 'lat' || k === 'lng' ? Number(f[k]) : f[k];
    }
    if (!Object.keys(patch).length) { setErr('Nothing changed.'); return; }
    setBusy(true); setErr('');
    try { await repo.vendors.update(v.id, patch as VendorPatch); await onDone(); onClose(); } catch (e) { setErr((e as Error).message); setBusy(false); }
  }
  const field = (k: keyof typeof start, label: string, extra?: { hint?: string; mono?: boolean }) => (
    <div className="field"><label htmlFor={`ev-${k}`}>{label}</label>
      <input id={`ev-${k}`} className={`input${extra?.mono ? ' mono' : ''}`} value={f[k]} onChange={set(k)} />
      {extra?.hint && <div className="hint">{extra.hint}</div>}</div>);
  return (
    <Modal title={`Edit ${v.shop}`} onClose={onClose}>
      <div className="small">Every change is written to the audit log. Only the fields you change are saved.</div>
      {field('shop', 'Shop name')}
      {field('owner', 'Owner name')}
      {field('phone', 'Mobile number (10 digits)', { mono: true, hint: 'This is how the vendor signs in. If you change it, they must sign in with the new number.' })}
      <div className="field"><label htmlFor="ev-type">Vendor type</label>
        <select id="ev-type" className="input" value={f.vendorType} onChange={set('vendorType')}><option>Individual</option><option>Business</option></select></div>
      {field('biz', 'Business name')}
      <div className="field"><label htmlFor="ev-serve">Buys from</label>
        <select id="ev-serve" className="input" value={f.serve} onChange={set('serve')}>
          <option value="household">Households</option><option value="industry">Industry (Business only)</option><option value="both">Households and industry (Business only)</option></select></div>
      {field('gstin', 'GSTIN (optional)', { mono: true })}
      {field('upiId', 'UPI ID (optional)')}
      <div className="field"><label htmlFor="ev-address">Shop address</label>
        <textarea id="ev-address" className="input" rows={3} value={f.address} onChange={set('address')} />
        <div className="hint">Vendors cannot change this in the app. They ask support, and you change it here.</div></div>
      {field('pincode', 'Shop pincode', { mono: true, hint: 'Must be a pincode we know. Changing it also moves the shop location and city to that pincode unless you edit the location below.' })}
      <div className="row" style={{ gap: 8 }}>
        <div className="field" style={{ flex: 1 }}><label htmlFor="ev-lat">Latitude</label><input id="ev-lat" className="input mono" value={f.lat} onChange={set('lat')} /></div>
        <div className="field" style={{ flex: 1 }}><label htmlFor="ev-lng">Longitude</label><input id="ev-lng" className="input mono" value={f.lng} onChange={set('lng')} /></div>
      </div>
      {err && <div className="banner err" role="alert">{err}</div>}
      <div className="actions">
        <button className="btn" onClick={onClose} disabled={busy}>Cancel</button>
        <button className="btn primary" onClick={go} disabled={busy}>{busy ? 'Working...' : 'Save'}</button>
      </div>
    </Modal>
  );
}

/** Edit the vendor's own price per item, in rupees. Clear a box to remove that price. */
function PriceListDialog({ vendor, rows, onDone, onClose }: { vendor: Vendor; rows: VendorPriceRow[]; onDone(): Promise<void>; onClose(): void }) {
  const init = Object.fromEntries(rows.map((r) => [r.subtypeId, r.vendorPaise ? String(r.vendorPaise / 100) : '']));
  const [vals, setVals] = useState<Record<string, string>>(init);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  async function go() {
    const out: { subtypeId: string; paise: number | null }[] = [];
    for (const r of rows) {
      const t = (vals[r.subtypeId] ?? '').trim();
      if (t === init[r.subtypeId]) continue;
      if (t === '') { out.push({ subtypeId: r.subtypeId, paise: null }); continue; }
      const n = Math.round(Number(t) * 100);
      if (!Number.isFinite(n) || n <= 0) { setErr(`Enter a price above 0 for ${r.subtype}, or clear it.`); return; }
      out.push({ subtypeId: r.subtypeId, paise: n });
    }
    if (!out.length) { setErr('Nothing changed.'); return; }
    setBusy(true); setErr('');
    try { await repo.vendors.setPriceList(vendor.id, out); await onDone(); onClose(); } catch (e) { setErr((e as Error).message); setBusy(false); }
  }
  return (
    <Modal title={`${vendor.shop}: price list`} onClose={onClose}>
      <div className="small">The price this vendor says they pay per unit, in rupees. Customers are quoted our zone price, not this.</div>
      <div className="stack" style={{ maxHeight: 340, overflow: 'auto', gap: 4 }}>
        {rows.map((r) => <div key={r.subtypeId} className="row small" style={{ justifyContent: 'space-between' }}>
          <label htmlFor={`pl-${r.subtypeId}`}>{r.subtype} <span className="muted">{r.category}</span></label>
          <input id={`pl-${r.subtypeId}`} className="input" style={{ width: 110 }} inputMode="decimal" placeholder="not set" value={vals[r.subtypeId] ?? ''}
            onChange={(e) => setVals({ ...vals, [r.subtypeId]: e.target.value })} /></div>)}
      </div>
      {err && <div className="banner err" role="alert">{err}</div>}
      <div className="actions">
        <button className="btn" onClick={onClose} disabled={busy}>Cancel</button>
        <button className="btn primary" onClick={go} disabled={busy}>{busy ? 'Working...' : 'Save'}</button>
      </div>
    </Modal>
  );
}

/** How many of each star the vendor has, counting what counts in the average (Visible and Comment hidden; not Removed). */
function StarsHistogram({ rows }: { rows: Rating[] }) {
  const counted = rows.filter((r) => r.status !== 'Removed');
  const n = counted.length;
  const per = [5, 4, 3, 2, 1].map((s) => ({ s, k: counted.filter((r) => r.stars === s).length }));
  const avg = n ? Math.round((counted.reduce((a, r) => a + r.stars, 0) / n) * 10) / 10 : 0;
  const removed = rows.length - n;
  if (rows.length === 0) return null;
  return (
    <div style={{ marginBottom: 12 }} aria-label="Stars histogram">
      <div style={{ marginBottom: 6 }}><b>★ {n ? avg : '-'}</b> <span className="muted small">from {n} rating{n === 1 ? '' : 's'}{removed ? `. ${removed} removed, not counted` : ''}</span></div>
      {per.map(({ s, k }) => (
        <div key={s} className="row small" style={{ gap: 8, marginBottom: 2 }}>
          <span style={{ width: 28 }}>{s} ★</span>
          <span style={{ flex: 1, maxWidth: 260, height: 10, background: 'var(--color-border, #e5e5e5)', borderRadius: 5, overflow: 'hidden' }}
            role="img" aria-label={`${k} of ${n} ratings have ${s} stars`}>
            <span style={{ display: 'block', height: '100%', width: n ? `${(k / n) * 100}%` : 0, background: s <= 2 ? 'var(--color-danger-text, #b3261e)' : 'var(--color-primary, #2e7d32)' }} />
          </span>
          <span className="muted" style={{ width: 28, textAlign: 'right' }}>{k}</span>
        </div>
      ))}
    </div>
  );
}

const TX_LABEL: Record<VendorTxKind, string> = {
  trial_started: 'Trial started', trial_extended: 'Trial extended', plan_extended: 'Subscription extended', customer_bonus: 'Customer bonus paid', plan_paid: 'Plan payment', setup_fee_paid: 'Setup fee payment', setup_fee_waived: 'Setup fee waived',
  payment_failed: 'Payment failed', refund: 'Refund', coupon: 'Coupon used', plan_changed: 'Plan changed', plan_grace: 'Plan ended, grace days', plan_expired: 'Plan expired',
};
const TX_KINDS = Object.keys(TX_LABEL) as VendorTxKind[];
const txTone = (k: VendorTxKind) => (k === 'plan_paid' || k === 'setup_fee_paid' ? 'good' : k === 'payment_failed' || k === 'plan_expired' ? 'bad' : k === 'refund' || k === 'plan_grace' ? 'warn' : k === 'customer_bonus' ? 'mute' : 'info');

/** Every trial, plan, payment, invoice, coupon and refund event of one vendor. */
function TransactionLog({ vendor }: { vendor: Vendor }) {
  const { can } = useAuth();
  const [invoice, setInvoice] = useState<string | null>(null);
  const cols: Column<VendorTx>[] = [
    { key: 'at', header: 'Date', sortable: true, render: (t) => <>{day(t.at)}<div className="muted small">{when(t.at).split(', ').pop()}</div></> },
    { key: 'kind', header: 'What happened', render: (t) => <><Badge tone={txTone(t.kind)}>{TX_LABEL[t.kind]}</Badge>{t.note && <div className="muted small">{t.note}</div>}{t.orderId && <div className="small"><Link to={`/orders/${t.orderId}`}>{t.orderId}</Link></div>}</> },
    { key: 'plan', header: 'Plan', render: (t) => t.plan ?? <span className="muted">-</span> },
    { key: 'amountPaise', header: 'Amount', sortable: true, className: 'right', render: (t) => t.amountPaise === undefined ? <span className="muted">-</span>
      : <>{t.kind === 'refund' ? '−' : ''}{rupees(t.amountPaise)}{t.gstPaise !== undefined && <div className="muted small">GST {rupees(t.gstPaise)}</div>}</> },
    { key: 'period', header: 'Covers', render: (t) => t.startsAt && t.endsAt ? <>{day(t.startsAt)} to {day(t.endsAt)}</> : t.endsAt ? <>until {day(t.endsAt)}</> : t.startsAt ? <>from {day(t.startsAt)}</> : <span className="muted">-</span> },
    { key: 'payment', header: 'Payment and invoice', render: (t) => !t.paymentId ? <span className="muted">-</span> : <>
      <span className="mono small">{t.paymentId}</span>{t.method?.includes('(test)') && <> <Badge tone="warn">Test</Badge></>}
      <div>{t.invoice ? (can('payments.view') ? <button className="btn sm ghost mono" aria-label={`View invoice ${t.invoice}`} onClick={() => setInvoice(t.paymentId!)}>{t.invoice}</button> : <span className="mono small">{t.invoice}</span>)
        : <span className="muted small">{t.kind === 'payment_failed' ? 'Not paid, no invoice' : 'No invoice'}</span>}</div></> },
    { key: 'actor', header: 'By', render: (t) => <span className="muted small">{t.actor}</span> },
  ];
  return <>
    <DataTable name={`vendor-tx-${vendor.id}`} refreshKey={`${vendor.sub}|${vendor.planEnds}|${vendor.planName}|${vendor.setupFee.paid}`} columns={cols} fetch={(p) => repo.vendors.transactions(vendor.id, p)} searchPlaceholder="Search payment, invoice or note"
      filters={[{ key: 'kind', label: 'Type', options: TX_KINDS, labels: TX_LABEL }]} empty="No transactions for this vendor yet." />
    {invoice && <InvoiceModal paymentId={invoice} onClose={() => setInvoice(null)} />}
  </>;
}

/** Which plan the vendor is on, when it started, when it ends and what that means today. */
function PlanCard({ v }: { v: Vendor }) {
  // Never paid and never on a coupon plan: whatever they have or had is the trial.
  const trial = v.sub === 'Trial' || (!v.planStartedAt && !!v.trialStartedAt);
  const start = trial ? v.trialStartedAt : v.planStartedAt;
  const waiting = v.sub === 'Trial' && !v.trialStartedAt && v.kyc !== 'Approved';
  const left = v.planEnds ? Math.ceil((+new Date(v.planEnds) - Date.now()) / 86400000) : null;
  const unknown = <span className="muted">Not recorded</span>;
  return (
    <dl className="kv">
      <dt>Plan</dt><dd>{trial ? 'Free trial' : v.planName} <SubBadge s={v.sub} /></dd>
      {v.sub === 'Free' ? <><dt>Validity</dt><dd>Free tier, does not expire</dd></> : waiting ? <><dt>Trial start</dt><dd className="muted">Starts when KYC is approved</dd></> : <>
        <dt>{trial ? 'Trial start' : 'Plan start'}</dt><dd>{start ? day(start) : unknown}</dd>
        <dt>Expiry</dt><dd>{v.planEnds ? day(v.planEnds) : unknown}</dd>
        <dt>Validity</dt><dd>{left === null ? unknown : left > 0 ? `${left} day${left === 1 ? '' : 's'} left`
          : v.sub === 'Expired' ? `Expired ${day(v.planEnds!)}. No new pickups until they renew.` : `Ended ${day(v.planEnds!)}. In grace days, still gets pickups.`}</dd></>}
      {!trial && v.trialStartedAt && <><dt>Trial started</dt><dd>{day(v.trialStartedAt)}</dd></>}
    </dl>
  );
}

/** Staff add or replace a KYC file for a vendor. Pictures are shrunk in the browser first. */
function UploadDocDialog({ vendor, onDone, onClose }: { vendor: Vendor; onDone(): Promise<void>; onClose(): void }) {
  const want = [...(vendor.kycGaps?.missing ?? []), ...(vendor.kycGaps?.redo ?? [])];
  const [kind, setKind] = useState(want[0] ?? DOC_KINDS[0]);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const has = vendor.kycDocs.some((d) => d.kind === kind);
  async function go() {
    if (!file) { setErr('Choose a file.'); return; }
    setBusy(true); setErr('');
    try { await repo.vendors.uploadDoc(vendor.id, kind, await prepareKycFile(file)); await onDone(); onClose(); } catch (e) { setErr((e as Error).message); setBusy(false); }
  }
  return (
    <Modal title={`Upload KYC file for ${vendor.shop}`} onClose={onClose}>
      <div className="field"><label htmlFor="ud-kind">Document</label>
        <select id="ud-kind" className="input" value={kind} onChange={(e) => setKind(e.target.value)}>{DOC_KINDS.map((k) => <option key={k} value={k}>{docLabel(k)}{want.includes(k) ? ' (needed)' : ''}</option>)}</select>
        {has && <div className="hint">This replaces the {docLabel(kind)} already here and clears its review.</div>}</div>
      <div className="field"><label htmlFor="ud-file">File (JPG, PNG or PDF)</label>
        <input id="ud-file" type="file" accept="image/jpeg,image/png,application/pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></div>
      <div className="hint">Your name is kept with the file and in the audit log.{(vendor.kyc === 'Incomplete' || vendor.kyc === 'Rejected') && ' When nothing is missing, KYC moves to Pending so you can review and approve it.'}</div>
      {err && <div className="banner err" role="alert">{err}</div>}
      <div className="actions"><button className="btn" onClick={onClose} disabled={busy}>Cancel</button>
        <button className="btn primary" onClick={go} disabled={busy}>{busy ? 'Uploading...' : 'Upload'}</button></div>
    </Modal>
  );
}

type Tab = 'orders' | 'ratings' | 'transactions' | 'pricelist';
/** Orders, ratings, transactions and prices for one vendor. A tab shows only if the signed-in role may see that data. */
function VendorTabs({ vendor, tab, setTab }: { vendor: Vendor; tab: Tab; setTab(t: Tab): void }) {
  const { can } = useAuth();
  const qc = useQueryClient();
  const [plOpen, setPlOpen] = useState(false);
  const tabs = [
    { key: 'orders' as const, label: 'Orders', ok: can('orders.view') },
    { key: 'ratings' as const, label: 'Ratings', ok: can('ratings.moderate') },
    { key: 'transactions' as const, label: 'Transactions', ok: can('payments.view') || can('plans.edit') },
    { key: 'pricelist' as const, label: 'Price list', ok: can('vendors.view') },
  ].filter((t) => t.ok);
  if (tabs.length === 0) return null;
  const active = tabs.some((t) => t.key === tab) ? tab : tabs[0].key;
  const all = { page: 1, pageSize: 200 };
  const orders = useQuery({ queryKey: ['vendor-orders', vendor.id], enabled: active === 'orders',
    queryFn: async () => (await repo.orders.list({ ...all, q: vendor.shop })).rows.filter((o) => o.vendorId === vendor.id) });
  const ratings = useQuery({ queryKey: ['vendor-ratings', vendor.id], enabled: active === 'ratings',
    queryFn: async () => (await repo.ratings.list({ ...all, filters: { direction: 'Customer to vendor', vendorId: vendor.id } })).rows });
  const plist = useQuery({ queryKey: ['vendor-pricelist', vendor.id], enabled: active === 'pricelist', queryFn: () => repo.vendors.priceList(vendor.id) });
  const q = active === 'orders' ? orders : active === 'ratings' ? ratings : plist;
  return (
    <div className="card" style={{ marginTop: 16 }}>
      <div className="row" role="tablist" aria-label="Vendor activity" style={{ marginBottom: 8 }}>
        {tabs.map((t) => <button key={t.key} role="tab" aria-selected={active === t.key} className={`btn sm ${active === t.key ? 'primary' : ''}`} onClick={() => setTab(t.key)}>{t.label}</button>)}
      </div>
      {active === 'ratings' && ratings.data && <StarsHistogram rows={ratings.data} />}
      {active === 'transactions' ? <TransactionLog vendor={vendor} /> : q.error ? <ErrorBox error={q.error} retry={() => q.refetch()} /> : q.isLoading || !q.data ? <Skeleton n={3} /> : (
        <table>
          {active === 'orders' && <>
            <thead><tr><th>Order</th><th>Customer</th><th>Status</th><th className="right">Total</th><th>Placed</th></tr></thead>
            <tbody>{orders.data?.map((o) => <tr key={o.id}>
              <td><Link to={`/orders/${o.id}`} className="mono">{o.id}</Link></td><td>{o.customer}</td><td><OrderBadge s={o.status} /></td>
              <td className="right">{rupees(o.totalPaise ?? o.estimatePaise)}</td><td>{when(o.createdAt)}</td></tr>)}</tbody></>}
          {active === 'ratings' && <>
            <thead><tr><th>Order</th><th>From</th><th>Stars</th><th>Comment</th><th>Status</th></tr></thead>
            <tbody>{ratings.data?.map((r) => <tr key={r.id}>
              <td><Link to={`/orders/${r.orderId}`} className="mono">{r.orderId}</Link></td><td>{r.fromName}</td><td>{'★'.repeat(r.stars)}{'☆'.repeat(5 - r.stars)}</td>
              <td>{r.status === 'Visible' ? r.comment : <span className="muted">Hidden</span>}</td><td>{r.status}</td></tr>)}</tbody></>}
          {active === 'pricelist' && <>
            <thead><tr><th>Item</th><th className="right">Vendor's own price / unit</th><th className="right">Our price / unit (vendor pays the customer)</th><th>Difference</th></tr></thead>
            <tbody>{plist.data?.map((r) => <tr key={r.subtypeId}>
              <td>{r.subtype}<div className="muted small">{r.category}</div></td>
              <td className="right">{r.vendorPaise ? rupees(r.vendorPaise) : <span className="muted">not set</span>}</td>
              <td className="right">{r.ourPaise ? rupees(r.ourPaise) : <span className="muted">no zone price</span>}</td>
              <td>{r.vendorPaise && r.ourPaise ? (r.ourPaise > r.vendorPaise ? <Badge tone="warn">we pay out {rupees(r.ourPaise - r.vendorPaise)} more</Badge> : r.ourPaise < r.vendorPaise ? <Badge tone="info">we pay out {rupees(r.vendorPaise - r.ourPaise)} less</Badge> : <Badge tone="good">same</Badge>) : <span className="muted">-</span>}</td></tr>)}</tbody></>}
        </table>
      )}
      {active === 'pricelist' && can('vendors.edit') && plist.data && <div style={{ marginTop: 8 }}><button className="btn sm" onClick={() => setPlOpen(true)}>Edit prices</button></div>}
      {plOpen && plist.data && <PriceListDialog vendor={vendor} rows={plist.data} onDone={async () => { await qc.invalidateQueries(); }} onClose={() => setPlOpen(false)} />}
      {active === 'pricelist' && <div className="hint" style={{ marginTop: 8 }}>The vendor sees this in the app under My price list. Our price is the one customers are quoted, shown for the first pincode this vendor serves. Only admins see other vendors' lists.</div>}
      {active !== 'transactions' && q.data && q.data.length === 0 && <div className="empty">Nothing yet for this vendor.</div>}
    </div>
  );
}

/** Says where the vendor's KYC stands, why, and what to do next. Shown on every vendor that is not approved. */
function KycPanel({ v, canDecide, onTake, onApprove, onReject }: { v: Vendor; canDecide: boolean; onTake(): void; onApprove(): void; onReject(): void }) {
  const k = kycView(v);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  async function remind() {
    setBusy(true); setMsg(null);
    try {
      const { phones } = await repo.vendors.remindKyc(v.id);
      setMsg(phones > 0 ? { ok: true, text: 'Reminder sent to the vendor app.' }
        : { ok: false, text: 'Saved in the vendor app inbox, but no phone of theirs gets notifications. Message them on WhatsApp too.' });
    } catch (e) { setMsg({ ok: false, text: (e as Error).message }); }
    setBusy(false);
  }
  return (
    <section className={`banner ${k.tone}`} style={{ marginBottom: 16 }} aria-label="KYC status">
      <b>{k.title}</b>
      {k.lines.map((l) => <div key={l} style={{ marginTop: 4, whiteSpace: 'pre-line' }}>{l}</div>)}
      {canDecide ? <div className="row" style={{ marginTop: 8 }}>
        {k.canTake && <button className="btn sm primary" onClick={onTake}>Take files for review</button>}
        <button className="btn sm primary" onClick={onApprove} disabled={!!k.approveBlock} title={k.approveBlock || undefined}>Approve KYC</button>
        <button className="btn sm danger" onClick={onReject} disabled={!!k.rejectBlock} title={k.rejectBlock || undefined}>Reject KYC</button>
        {k.canRemind && <button className="btn sm" onClick={remind} disabled={busy}>{busy ? 'Sending...' : 'Remind in app'}</button>}
        {k.canRemind && <a className="btn sm" style={{ display: 'inline-flex', alignItems: 'center' }} href={whatsappLink(v)} target="_blank" rel="noreferrer">Message on WhatsApp</a>}
      </div> : <div style={{ marginTop: 8 }}>Your role cannot approve or reject KYC. Ask a Super Admin for the KYC permission.</div>}
      {msg && <div role={msg.ok ? 'status' : 'alert'} style={{ marginTop: 8 }}>{msg.text}</div>}
    </section>
  );
}

export function VendorDetailPage() {
  const { id = '' } = useParams();
  const { can } = useAuth();
  const qc = useQueryClient();
  const [dlg, setDlg] = useState<'approve' | 'reject' | 'take' | 'suspend' | 'reinstate' | 'plan' | 'trial' | 'paid' | 'waive' | null>(null);
  const [doc, setDoc] = useState<KycDoc | null>(null);
  const [flag, setFlag] = useState<KycDoc | null>(null);
  const [del, setDel] = useState<KycDoc | null>(null);
  const [rowErr, setRowErr] = useState('');
  const [upOpen, setUpOpen] = useState(false);
  const [svcOpen, setSvcOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [tab, setTab] = useState<Tab>('orders');
  const { data: v, error, isLoading, refetch } = useQuery({ queryKey: ['vendor', id], queryFn: () => repo.vendors.get(id) });
  const done = async () => { await qc.invalidateQueries(); };
  if (error) return <ErrorBox error={error} retry={() => refetch()} />;
  if (isLoading || !v) return <Skeleton n={8} />;
  const suspended = !!v.suspended;
  const review = async (d: KycDoc, ok: boolean | null, note?: string) => {
    setRowErr('');
    try { await repo.vendors.reviewDoc(v.id, d.id, ok, note); await done(); } catch (e) { setRowErr((e as Error).message); }
  };
  const flagged = v.kycDocs.filter((d) => d.review?.ok === false);
  const feeDue = v.setupFee.amount > 0 && !v.setupFee.paid;
  const draftReason = flagged.map((d) => `${docLabel(d.kind)}: ${d.review?.note}`).join('\n');

  return (
    <>
      <PageHead title={v.shop} sub={`${v.id} · ${v.owner} · ${v.phone}`}
        actions={<>
          {can('vendors.kyc') && !v.setupFee.paid && v.setupFee.amount > 0 && <button className="btn" onClick={() => setDlg('waive')}>Mark setup fee paid / waive</button>}
          {can('vendors.kyc') && v.kyc === 'Approved' && <button className="btn danger" onClick={() => setDlg('reject')}>Withdraw approval</button>}
          {can('vendors.kyc') && v.kyc === 'Approved' && (suspended
            ? <button className="btn" onClick={() => setDlg('reinstate')}>Reinstate</button>
            : <button className="btn danger" onClick={() => setDlg('suspend')}>Suspend</button>)}
        </>} />
      <p className="small"><Link to="/vendors">← All vendors</Link></p>
      {v.kyc !== 'Approved' && <KycPanel v={v} canDecide={can('vendors.kyc')} onTake={() => setDlg('take')} onApprove={() => setDlg('approve')} onReject={() => setDlg('reject')} />}
      {feeDue && <div className="banner warn" style={{ marginBottom: 16 }}>Setup fee not paid: this vendor gets no new orders until the ₹{v.setupFee.amount} setup fee is paid or waived.{v.onboardingSkipped && ' The vendor chose to skip for now.'}</div>}
      {v.suspended && <div className="banner err" style={{ marginBottom: 16 }}>
        Suspended {when(v.suspended.at)} by {v.suspended.by}: {v.suspended.reason}. Their fee plan ({v.planName}, {v.sub}) is unchanged.</div>}
      <div className="grid g2">
        <div className="card">
          <div className="row" style={{ justifyContent: 'space-between' }}><h2>Shop</h2>{can('vendors.edit') && <button className="btn sm" onClick={() => setEditOpen(true)}>Edit details</button>}</div>
          <dl className="kv">
            <dt>KYC</dt><dd><KycBadge s={v.kyc} /> {v.suspended && <SuspendedBadge />} {v.pending && <PendingBadge />}</dd>
            <dt>Setup fee</dt><dd><SetupFeeBadge v={v} />{v.setupFee.paidAt && <span className="muted small"> paid {when(v.setupFee.paidAt)}</span>}</dd>
            <dt>Owner</dt><dd>{v.owner} · <span className="mono">{v.phone}</span></dd>
            <dt>Type</dt><dd>{v.vendorType ?? <span className="muted">Not set</span>}{v.biz ? ` · ${v.biz}` : ''}</dd>
            <dt>UPI</dt><dd>{v.upiId ?? <span className="muted">Not given</span>}</dd>
            <dt>Address</dt><dd>{v.address ?? <span className="muted">Not given</span>}{v.pincode && <span className="muted"> · {v.pincode}</span>}</dd>
            <dt>Location</dt><dd className="mono small">{v.lat.toFixed(5)}, {v.lng.toFixed(5)}{v.locApprox && <div><Badge tone="warn">Not pinned</Badge> <span className="muted">This is the middle of the pincode, so distances are only rough. Set the real spot with Edit details.</span></div>}</dd>
            <dt>City</dt><dd>{v.city}</dd>
            <dt>GSTIN</dt><dd>{v.gstin ?? <span className="muted">Not given</span>}</dd>
            <dt>Serves</dt><dd>{v.segments.join(' and ')}</dd>
            <dt>Takes</dt><dd>{v.categories.join(', ')}</dd>
            <dt>Pincodes</dt><dd>{v.servicePincodes.length ? <span className="mono">{v.servicePincodes.join(', ')}</span> : <span className="muted">None.</span>} {(can('vendors.edit') || can('vendors.kyc')) && <button className="btn sm" onClick={() => setSvcOpen(true)}>Change</button>}</dd>
            <dt>Joined</dt><dd>{when(v.joinedAt)}</dd>
          </dl>
          <div className="row" style={{ justifyContent: 'space-between', marginTop: 16 }}><h2>KYC files</h2>{can('vendors.kyc') && <button className="btn sm" onClick={() => setUpOpen(true)}>Upload file</button>}</div>
          <table>
            <tbody>
              {v.kycDocs.map((d) => (
                <tr key={d.id}>
                  <td>{docLabel(d.kind)}<div className="muted small">{d.fileName} · {d.sizeKb} KB · uploaded {when(d.uploadedAt)}{d.uploadedBy && ` by ${d.uploadedBy}`}</div>
                    {d.review && <div className="small" style={{ marginTop: 4 }}>
                      <Badge tone={d.review.ok ? 'good' : 'bad'}>{d.review.ok ? 'OK' : 'Needs a new photo'}</Badge>{' '}
                      <span className="muted">{d.review.by}, {when(d.review.at)}{d.review.note ? `: ${d.review.note}` : ''}</span></div>}</td>
                  <td className="right">{can('vendors.kyc')
                    ? <div className="row" style={{ justifyContent: 'flex-end' }}>
                        <button className="btn sm" onClick={() => setDoc(d)}>View</button>
                        <button className="btn sm" disabled={d.review?.ok === true} onClick={() => review(d, true)} aria-label={`Mark ${docLabel(d.kind)} OK`}>OK</button>
                        <button className="btn sm danger" onClick={() => setFlag(d)} aria-label={`Mark ${docLabel(d.kind)} as needing a new photo`}>New photo</button>
                        {d.review && <button className="btn sm" onClick={() => review(d, null)} aria-label={`Clear review of ${docLabel(d.kind)}`}>Clear</button>}
                        <button className="btn sm danger" onClick={() => setDel(d)} aria-label={`Delete ${docLabel(d.kind)} permanently`}>Delete</button>
                      </div>
                    : <span className="muted small">Needs KYC permission</span>}</td>
                </tr>
              ))}
              {v.kycDocs.length === 0 && <tr><td className="muted">{v.kycGaps?.unsent.length ? `Nothing sent for review yet. Uploaded but not sent: ${v.kycGaps.unsent.map(docLabel).join(', ')}.` : 'The vendor has not uploaded any files yet.'}</td></tr>}
            </tbody>
          </table>
          {rowErr && <div className="banner err" role="alert" style={{ marginTop: 8 }}>{rowErr}</div>}
          <div className="hint" style={{ marginTop: 10 }}>Files are private. Each view opens a link that stops working after 5 minutes, and is written to the audit log.</div>
        </div>
        <div className="card">
          <h2>Plan and validity</h2>
          <PlanCard v={v} />
          {can('plans.edit') && <div className="row" style={{ marginTop: 12 }}>
            <button className="btn sm" disabled={v.sub === 'Free'} onClick={() => setDlg('plan')}>Change plan</button>
            <button className="btn sm" disabled={v.sub !== 'Trial' || (v.kyc !== 'Approved' && !v.trialStartedAt)} title={v.sub !== 'Trial' ? 'Only vendors in Trial can be extended' : v.kyc !== 'Approved' && !v.trialStartedAt ? 'The trial starts when KYC is approved' : undefined} onClick={() => setDlg('trial')}>Extend trial</button>
            <button className="btn sm" disabled={v.sub === 'Trial' || v.sub === 'Free' || v.kyc !== 'Approved'} title={v.sub === 'Trial' ? 'In Trial: use Extend trial' : v.sub === 'Free' ? 'The free tier has no plan to extend' : v.kyc !== 'Approved' ? 'Only an approved vendor' : undefined} onClick={() => setDlg('paid')}>Extend subscription</button>
          </div>}
          <h2 style={{ marginTop: 16 }}>Performance</h2>
          <dl className="kv">
            <dt>Rating</dt><dd>★ {v.rating}</dd>
            <dt>Pickups done</dt><dd>{v.completed}</dd>
            <dt>Cancel rate</dt><dd>{v.cancelRate}%</dd>
            <dt>Status now</dt><dd><Badge tone={v.online ? 'good' : 'mute'}>{v.online ? 'Online' : 'Offline'}</Badge></dd>
          </dl>
        </div>
      </div>

      {dlg === 'plan' && <ChangePlanDialog vendor={v} onClose={() => setDlg(null)} onDone={done} />}
      {dlg === 'trial' && <ExtendTrialDialog vendor={v} onClose={() => setDlg(null)} onDone={done} />}
      {dlg === 'paid' && <ExtendTrialDialog paid vendor={v} onClose={() => setDlg(null)} onDone={done} />}
      <VendorTabs vendor={v} tab={tab} setTab={setTab} />
      {upOpen && <UploadDocDialog vendor={v} onDone={done} onClose={() => setUpOpen(false)} />}
      {editOpen && <EditDetailsDialog vendor={v} onDone={done} onClose={() => setEditOpen(false)} />}
      {svcOpen && <ServiceDialog vendor={v} onDone={done} onClose={() => setSvcOpen(false)} />}
      {doc && <DocViewer vendorId={v.id} doc={doc} onClose={() => setDoc(null)} />}
      {dlg === 'approve' && <ConfirmDialog title="Approve this vendor?" confirmLabel="Approve" body={`${v.shop} can go online and receive orders once their fee plan is in order.`}
        onConfirm={async () => { await repo.vendors.decideKyc(v.id, 'Approved', ''); await done(); }} onClose={() => setDlg(null)} />}
      {dlg === 'take' && <ConfirmDialog title="Take these files for review?" confirmLabel="Take for review"
        body={`${v.shop} uploaded every file but did not press send. The files move to the review list, KYC becomes Pending, and it is written to the audit log.`}
        onConfirm={async () => { await repo.vendors.takeKyc(v.id); await done(); }} onClose={() => setDlg(null)} />}
      {flag && <FlagDialog doc={flag} onSave={(note) => repo.vendors.reviewDoc(v.id, flag.id, false, note).then(done)} onClose={() => setFlag(null)} />}
      {del && <ConfirmDialog title={`Delete ${docLabel(del.kind)} permanently?`} danger confirmLabel="Delete file"
        body={<>The file <b>{del.fileName}</b> is erased and cannot be recovered. The vendor will see {docLabel(del.kind)} as missing and upload it again.{v.kyc !== 'Rejected' && ' Their KYC goes back to Rejected until they resubmit.'}</>}
        reasonLabel="Why is it being deleted? (the vendor sees this, and it is kept in the audit log)" reasonRequired
        onConfirm={async (r) => { await repo.vendors.deleteDoc(v.id, del.id, r); await done(); }} onClose={() => setDel(null)} />}
      {dlg === 'reject' && <RejectDialog vendor={v} draft={draftReason}
        onConfirm={async (r) => { await repo.vendors.decideKyc(v.id, 'Rejected', r); await done(); }} onClose={() => setDlg(null)} />}
      {dlg === 'suspend' && <ConfirmDialog title="Suspend this vendor?" danger confirmLabel="Suspend" body="They go offline now and stop getting orders. Their history and fee plan stay as they are."
        reasonLabel="Why are you suspending them? (kept in the audit log)" reasonRequired
        onConfirm={async (r) => { await repo.vendors.setSuspended(v.id, true, r); await done(); }} onClose={() => setDlg(null)} />}
      {dlg === 'waive' && <ConfirmDialog title={`Mark the ₹${v.setupFee.amount} setup fee as handled for ${v.shop}?`} confirmLabel="Mark as handled"
        body="Use this when the vendor paid you outside the app, or you are forgiving the fee. No money moves here. It is written to the audit log."
        onConfirm={async () => { await repo.vendors.waiveSetupFee(v.id); await done(); }} onClose={() => setDlg(null)} />}
      {dlg === 'reinstate' && <ConfirmDialog title="Reinstate this vendor?" confirmLabel="Reinstate"
        onConfirm={async () => { await repo.vendors.setSuspended(v.id, false); await done(); }} onClose={() => setDlg(null)} />}
    </>
  );
}
