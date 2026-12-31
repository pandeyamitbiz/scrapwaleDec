import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { repo } from '../data/repo';
import type { Coupon } from '../data/types';
import { when } from '../format';
import { Badge, ErrorBox, Modal, PageHead, Skeleton } from '../components/ui';
import { CustomerCoupons } from './CustomerCoupons';

/** Two kinds: vendor coupons (free subscription time) and customer coupons (a bonus the vendor pays the customer). */
export function CouponsPage() {
  const [tab, setTab] = useState<'vendor' | 'customer'>('vendor');
  return <>
    <div className="row" role="tablist" style={{ marginBottom: 8 }}>
      <button role="tab" aria-selected={tab === 'vendor'} className={`btn ${tab === 'vendor' ? 'primary' : ''}`} onClick={() => setTab('vendor')}>Vendor coupons</button>
      <button role="tab" aria-selected={tab === 'customer'} className={`btn ${tab === 'customer' ? 'primary' : ''}`} onClick={() => setTab('customer')}>Customer coupons</button>
    </div>
    {tab === 'vendor' ? <VendorCoupons /> : <><PageHead title="Customer coupons" sub="A bonus on top of the scrap money, paid to the customer by the vendor" /><CustomerCoupons /></>}
  </>;
}

function VendorCoupons() {
  const qc = useQueryClient();
  const [edit, setEdit] = useState<Coupon | null>(null);
  const [give, setGive] = useState<Coupon | null>(null);
  const [seeing, setSeeing] = useState<Coupon | null>(null);
  const { data, error, isLoading, refetch } = useQuery({ queryKey: ['coupons'], queryFn: () => repo.coupons.list() });
  const refresh = async () => { await qc.invalidateQueries(); };
  if (error) return <ErrorBox error={error} retry={() => refetch()} />;
  if (isLoading || !data) return <Skeleton n={5} />;
  const state = (c: Coupon) => !c.active ? ['Inactive', 'mute'] as const : c.validTo && c.validTo < new Date().toISOString().slice(0, 10) ? ['Expired', 'bad'] as const : c.used >= c.maxUses ? ['Used up', 'warn'] as const : ['Live', 'good'] as const;
  return (
    <>
      <PageHead title="Vendor coupons" sub="A coupon gives a vendor free subscription time, for example one month. It does not change what customers are paid."
        actions={<button className="btn primary" onClick={() => setEdit({ id: '', code: '', kind: 'vendor_subscription', freeDays: 30, maxUses: 100, used: 0, validFrom: '', active: true, note: '', createdBy: '', createdAt: '' })}>New coupon</button>} />
      <div className="tablewrap">
        <table>
          <thead><tr><th>Code</th><th className="right">Free time</th><th className="right">Used</th><th>Valid until</th><th>Status</th><th>Note</th><th /></tr></thead>
          <tbody>
            {data.map((c) => { const [label, tone] = state(c); return (
              <tr key={c.id}>
                <td className="mono">{c.code}</td><td className="right">{c.freeDays} days</td><td className="right">{c.used} / {c.maxUses}</td>
                <td>{c.validTo ?? <span className="muted">No end date</span>}</td><td><Badge tone={tone}>{label}</Badge></td>
                <td className="small">{c.note}<div className="muted">{c.createdBy}, {when(c.createdAt)}</div></td>
                <td className="right"><div className="row" style={{ justifyContent: 'flex-end' }}>
                  <button className="btn sm" onClick={() => setGive(c)} disabled={label !== 'Live'}>Give to a vendor</button>
                  <button className="btn sm" onClick={() => setSeeing(c)}>Who used it</button>
                  <button className="btn sm" onClick={() => setEdit(c)}>Edit</button></div></td>
              </tr>); })}
            {data.length === 0 && <tr><td colSpan={7} className="empty">No coupons yet.</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="hint" style={{ marginTop: 8 }}>Free time is added after the vendor's current end date (or today, if the plan already ended). A vendor can use each coupon once, and only after KYC approval.</div>
      {edit && <CouponDialog coupon={edit} onClose={() => setEdit(null)} onDone={refresh} />}
      {give && <GiveDialog coupon={give} onClose={() => setGive(null)} onDone={refresh} />}
      {seeing && <UsedDialog coupon={seeing} onClose={() => setSeeing(null)} />}
    </>
  );
}

function CouponDialog({ coupon, onClose, onDone }: { coupon: Coupon; onClose(): void; onDone(): Promise<void> }) {
  const isNew = coupon.id === '';
  const [c, setC] = useState({ code: coupon.code, freeDays: String(coupon.freeDays), maxUses: String(coupon.maxUses), validTo: coupon.validTo ?? '', active: coupon.active, note: coupon.note });
  const [err, setErr] = useState('');
  async function go() {
    const code = c.code.trim().toUpperCase();
    try {
      await repo.coupons.save({ id: isNew ? `cp-${Date.now().toString(36)}` : coupon.id, code, freeDays: Number(c.freeDays), maxUses: Number(c.maxUses), validTo: c.validTo || undefined, active: c.active, note: c.note.trim() });
      await onDone(); onClose();
    } catch (e) { setErr((e as Error).message); }
  }
  return (
    <Modal title={isNew ? 'New vendor coupon' : `Edit ${coupon.code}`} onClose={onClose}>
      <div className="field"><label htmlFor="cc">Code</label><input id="cc" className="input mono" value={c.code} onChange={(e) => setC({ ...c, code: e.target.value })} autoFocus={isNew} />
        <span className="hint">4 to 20 letters or numbers. Vendors type it in the app.</span></div>
      <div className="row">
        <div className="field grow"><label htmlFor="cd">Free days</label><input id="cd" className="input" inputMode="numeric" value={c.freeDays} onChange={(e) => setC({ ...c, freeDays: e.target.value })} disabled={coupon.used > 0} />
          <span className="hint">{coupon.used > 0 ? 'Fixed once a vendor has used it.' : '30 = one month free.'}</span></div>
        <div className="field grow"><label htmlFor="cm">Max vendors</label><input id="cm" className="input" inputMode="numeric" value={c.maxUses} onChange={(e) => setC({ ...c, maxUses: e.target.value })} /></div>
      </div>
      <div className="field"><label htmlFor="cv">Valid until (optional)</label><input id="cv" className="input" type="date" value={c.validTo} onChange={(e) => setC({ ...c, validTo: e.target.value })} /></div>
      <div className="field"><label htmlFor="cn">Note for the team</label><input id="cn" className="input" value={c.note} onChange={(e) => setC({ ...c, note: e.target.value })} /></div>
      <label className="row small"><input type="checkbox" checked={c.active} onChange={(e) => setC({ ...c, active: e.target.checked })} /> Active</label>
      {err && <div className="banner err" role="alert">{err}</div>}
      <div className="actions"><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" onClick={go}>Save coupon</button></div>
    </Modal>
  );
}

function GiveDialog({ coupon, onClose, onDone }: { coupon: Coupon; onClose(): void; onDone(): Promise<void> }) {
  const [q, setQ] = useState('');
  const [pick, setPick] = useState('');
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  const res = useQuery({ queryKey: ['coupon-vendors', q], queryFn: () => repo.vendors.list({ q, filters: { kyc: 'Approved' }, page: 1, pageSize: 8 }) });
  async function go() {
    setErr('');
    try { const r = await repo.coupons.redeemFor(coupon.id, pick); setOk(`Done. The plan now ends ${when(r.endsAt)}.`); await onDone(); } catch (e) { setErr((e as Error).message); }
  }
  return (
    <Modal title={`Give ${coupon.code} (${coupon.freeDays} free days)`} onClose={onClose}>
      <div className="field"><label htmlFor="gv">Find an approved vendor</label><input id="gv" className="input" placeholder="Shop, owner, phone or ID" value={q} onChange={(e) => setQ(e.target.value)} autoFocus /></div>
      <div className="stack" style={{ gap: 4, maxHeight: 220, overflow: 'auto' }} role="radiogroup" aria-label="Vendors">
        {res.data?.rows.map((v) => (
          <label key={v.id} className="row card" style={{ padding: 8, cursor: 'pointer' }}>
            <input type="radio" name="gv" checked={pick === v.id} onChange={() => setPick(v.id)} />
            <span className="grow">{v.shop}<div className="muted small">{v.id} · {v.owner} · plan {v.planName} ({v.sub}){v.planEnds ? `, ends ${when(v.planEnds)}` : ''}</div></span>
          </label>
        ))}
        {res.data?.rows.length === 0 && <div className="muted small">No approved vendor matches.</div>}
      </div>
      {err && <div className="banner err" role="alert">{err}</div>}
      {ok && <div className="banner info" role="status">{ok}</div>}
      <div className="actions"><button className="btn" onClick={onClose}>{ok ? 'Close' : 'Cancel'}</button><button className="btn primary" disabled={!pick || !!ok} onClick={go}>Give free time</button></div>
    </Modal>
  );
}

function UsedDialog({ coupon, onClose }: { coupon: Coupon; onClose(): void }) {
  const { data, error } = useQuery({ queryKey: ['coupon-used', coupon.id], queryFn: () => repo.coupons.redemptions(coupon.id) });
  return (
    <Modal title={`Who used ${coupon.code}`} onClose={onClose}>
      {error ? <ErrorBox error={error} /> : !data ? <Skeleton n={3} /> : data.length === 0 ? <div className="muted">Nobody yet.</div> : (
        <table><thead><tr><th>Vendor</th><th>When</th><th>By</th><th>Plan ended</th><th>Now ends</th></tr></thead>
          <tbody>{data.map((r) => <tr key={r.id}><td>{r.vendor}<div className="muted small">{r.vendorId}</div></td><td>{when(r.at)}</td><td className="small">{r.by}</td><td>{r.endsBefore ? when(r.endsBefore) : '-'}</td><td>{when(r.endsAfter)}</td></tr>)}</tbody></table>
      )}
      <div className="actions"><button className="btn" onClick={onClose}>Close</button></div>
    </Modal>
  );
}
