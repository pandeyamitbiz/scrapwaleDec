import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { repo } from '../data/repo';
import type { CustomerCoupon } from '../data/types';
import { rupees, when } from '../format';
import { Badge, ErrorBox, Modal, Skeleton } from '../components/ui';

/** Bonus coupons for customers. The vendor pays the bonus to the customer with the scrap money; Scrapwale pays nothing. */
export function CustomerCoupons() {
  const qc = useQueryClient();
  const [edit, setEdit] = useState<CustomerCoupon | null>(null);
  const [seeing, setSeeing] = useState<CustomerCoupon | null>(null);
  const { data, error, isLoading, refetch } = useQuery({ queryKey: ['customer-coupons'], queryFn: () => repo.customerCoupons.list() });
  if (error) return <ErrorBox error={error} retry={() => refetch()} />;
  if (isLoading || !data) return <Skeleton n={5} />;
  const state = (c: CustomerCoupon) => !c.active ? ['Inactive', 'mute'] as const : c.validTo && c.validTo < new Date().toISOString().slice(0, 10) ? ['Expired', 'bad'] as const
    : c.used + c.inUse >= c.maxUses ? ['Used up', 'warn'] as const : ['Live', 'good'] as const;
  const blank: CustomerCoupon = { id: '', code: '', bonusPaise: 5000, minValuePaise: 0, categoryIds: [], categories: [], maxUses: 100, used: 0, inUse: 0, validFrom: '', active: true, note: '', createdBy: '', createdAt: '' };
  return (
    <>
      <div className="row" style={{ justifyContent: 'space-between', margin: '8px 0' }}>
        <div className="hint">The bonus is extra money the <b>vendor</b> pays the customer along with the scrap money. Scrapwale pays nothing. The vendor sees it in their app once the scrap is weighed.</div>
        <button className="btn primary" onClick={() => setEdit(blank)}>New customer coupon</button>
      </div>
      <div className="tablewrap">
        <table>
          <thead><tr><th>Code</th><th className="right">Bonus</th><th>When it counts</th><th className="right">Used</th><th>Valid until</th><th>Status</th><th>Note</th><th /></tr></thead>
          <tbody>
            {data.map((c) => { const [label, tone] = state(c); return (
              <tr key={c.id}>
                <td className="mono">{c.code}</td><td className="right">{rupees(c.bonusPaise)}</td>
                <td className="small">{c.minValuePaise > 0 ? `Scrap worth ${rupees(c.minValuePaise)} or more` : 'Any pickup'}{c.categories.length > 0 && <div className="muted">Only {c.categories.join(', ')}</div>}</td>
                <td className="right">{c.used} / {c.maxUses}{c.inUse > 0 && <div className="muted small">{c.inUse} on open pickups</div>}</td>
                <td>{c.validTo ?? <span className="muted">No end date</span>}</td><td><Badge tone={tone}>{label}</Badge></td>
                <td className="small">{c.note}<div className="muted">{c.createdBy}, {when(c.createdAt)}</div></td>
                <td className="right"><div className="row" style={{ justifyContent: 'flex-end' }}>
                  <button className="btn sm" onClick={() => setSeeing(c)}>Who used it</button>
                  <button className="btn sm" onClick={() => setEdit(c)}>Edit</button></div></td>
              </tr>); })}
            {data.length === 0 && <tr><td colSpan={8} className="empty">No customer coupons yet.</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="hint" style={{ marginTop: 8 }}>A coupon is used up only when the pickup is completed and the scrap earns the bonus. A cancelled pickup, or scrap below the minimum, leaves it free to use again. Each customer can use a coupon once.</div>
      {edit && <Dialog coupon={edit} onClose={() => setEdit(null)} onDone={async () => { await qc.invalidateQueries(); }} />}
      {seeing && <Used coupon={seeing} onClose={() => setSeeing(null)} />}
    </>
  );
}

function Dialog({ coupon, onClose, onDone }: { coupon: CustomerCoupon; onClose(): void; onDone(): Promise<void> }) {
  const isNew = coupon.id === '';
  const locked = coupon.used + coupon.inUse > 0;
  const cats = useQuery({ queryKey: ['categories'], queryFn: () => repo.catalog.categories() });
  const [c, setC] = useState({ code: coupon.code, bonus: String(coupon.bonusPaise / 100), min: String(coupon.minValuePaise / 100), maxUses: String(coupon.maxUses), validTo: coupon.validTo ?? '', active: coupon.active, note: coupon.note, categoryIds: coupon.categoryIds });
  const [err, setErr] = useState('');
  const toggle = (id: string) => setC({ ...c, categoryIds: c.categoryIds.includes(id) ? c.categoryIds.filter((x) => x !== id) : [...c.categoryIds, id] });
  async function go() {
    try {
      await repo.customerCoupons.save({ id: isNew ? `cc-${Date.now().toString(36)}` : coupon.id, code: c.code.trim().toUpperCase(), bonusPaise: Math.round(Number(c.bonus) * 100), minValuePaise: Math.round(Number(c.min || 0) * 100),
        categoryIds: c.categoryIds, maxUses: Number(c.maxUses), validTo: c.validTo || undefined, active: c.active, note: c.note });
      await onDone(); onClose();
    } catch (e) { setErr((e as Error).message); }
  }
  return (
    <Modal title={isNew ? 'New customer coupon' : `Edit ${coupon.code}`} onClose={onClose}>
      <div className="field"><label htmlFor="ccc">Code</label><input id="ccc" className="input mono" value={c.code} onChange={(e) => setC({ ...c, code: e.target.value })} autoFocus={isNew} />
        <span className="hint">4 to 20 letters or numbers. Customers type it when booking.</span></div>
      <div className="row">
        <div className="field grow"><label htmlFor="ccb">Bonus (₹)</label><input id="ccb" className="input" inputMode="numeric" value={c.bonus} disabled={locked} onChange={(e) => setC({ ...c, bonus: e.target.value })} /></div>
        <div className="field grow"><label htmlFor="ccm">Scrap must be worth at least (₹)</label><input id="ccm" className="input" inputMode="numeric" value={c.min} disabled={locked} onChange={(e) => setC({ ...c, min: e.target.value })} />
          <span className="hint">0 = any pickup.</span></div>
      </div>
      <div className="field"><label>Only for these categories (none ticked = all scrap)</label>
        <div className="row" style={{ flexWrap: 'wrap' }}>{(cats.data ?? []).map((k) => (
          <label key={k.id} className="row small"><input type="checkbox" disabled={locked} checked={c.categoryIds.includes(k.id)} onChange={() => toggle(k.id)} /> {k.name}</label>))}</div>
        <span className="hint">With categories ticked, the minimum is counted on those categories only.{locked && ' Fixed once a customer has used it or holds it.'}</span></div>
      <div className="row">
        <div className="field grow"><label htmlFor="ccu">Max customers</label><input id="ccu" className="input" inputMode="numeric" value={c.maxUses} onChange={(e) => setC({ ...c, maxUses: e.target.value })} /></div>
        <div className="field grow"><label htmlFor="ccv">Valid until (optional)</label><input id="ccv" className="input" type="date" value={c.validTo} onChange={(e) => setC({ ...c, validTo: e.target.value })} /></div>
      </div>
      <div className="field"><label htmlFor="ccn">Note for the team</label><input id="ccn" className="input" value={c.note} onChange={(e) => setC({ ...c, note: e.target.value })} /></div>
      <label className="row small"><input type="checkbox" checked={c.active} onChange={(e) => setC({ ...c, active: e.target.checked })} /> Active</label>
      {err && <div className="banner err" role="alert">{err}</div>}
      <div className="actions"><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" onClick={go}>Save coupon</button></div>
    </Modal>
  );
}

function Used({ coupon, onClose }: { coupon: CustomerCoupon; onClose(): void }) {
  const { data, error } = useQuery({ queryKey: ['customer-coupon-used', coupon.id], queryFn: () => repo.customerCoupons.uses(coupon.id) });
  return (
    <Modal title={`Who used ${coupon.code}`} onClose={onClose}>
      {error ? <ErrorBox error={error} /> : !data ? <Skeleton n={3} /> : data.length === 0 ? <div className="muted">Nobody yet.</div> : (
        <table><thead><tr><th>Customer</th><th>Pickup</th><th className="right">Bonus</th><th>When</th></tr></thead>
          <tbody>{data.map((r) => <tr key={r.id}><td>{r.customer}<div className="muted small">{r.customerId}</div></td><td className="mono">{r.orderId}</td><td className="right">{rupees(r.bonusPaise)}</td><td>{when(r.at)}</td></tr>)}</tbody></table>
      )}
      <div className="actions"><button className="btn" onClick={onClose}>Close</button></div>
    </Modal>
  );
}
