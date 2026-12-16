import { Fragment, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { repo } from '../data/repo';
import type { FeePlan, PlanUsage, Segment } from '../data/types';
import { rupees } from '../format';
import { Badge, ErrorBox, Modal, PageHead, Skeleton } from '../components/ui';
import { BulkDialog, CopyDialog, HistoryDialog, MissingView, missingPrices } from './PriceTools';

/** Our price per kg for one zone. Vendors' own quotes sit beside it for our records only. Stored as paise. */
export function PriceMatrixPage() {
  const qc = useQueryClient();
  const [segment, setSegment] = useState<Segment>('Household');
  const [zoneId, setZoneId] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [tab, setTab] = useState<'matrix' | 'missing'>('matrix');
  const [dialog, setDialog] = useState<'copy' | 'bulk' | null>(null);
  const [history, setHistory] = useState<{ key: string; title: string } | null>(null);
  const cats = useQuery({ queryKey: ['categories'], queryFn: () => repo.catalog.categories() });
  const prices = useQuery({ queryKey: ['prices'], queryFn: () => repo.catalog.prices() });
  const zones = useQuery({ queryKey: ['zones'], queryFn: () => repo.zones.list() });
  const quotes = useQuery({ queryKey: ['vendorQuotes'], queryFn: () => repo.catalog.vendorQuotes() });
  const err = cats.error ?? prices.error ?? zones.error ?? quotes.error;
  if (err) return <ErrorBox error={err} />;
  if (!cats.data || !prices.data || !zones.data || !quotes.data) return <Skeleton n={8} />;
  const P = prices.data, Q = quotes.data;
  const zone = zones.data.find((z) => z.id === zoneId) ?? zones.data[0];
  // A fresh install has no zones yet, and everything below needs one.
  if (!zone) return (
    <>
      <PageHead title="Price matrix" sub="Our price per kg for each zone and scrap item." />
      <div className="empty">No zones yet. Add a <Link to="/cities">city</Link>, then a zone under <Link to="/pincodes">Pincodes and zones</Link>, and set prices here.</div>
    </>
  );
  const missingCount = missingPrices(cats.data, zones.data, P).reduce((a, r) => a + r.missing.length, 0);
  const refresh = async (text: string) => { setMsg({ ok: true, text }); await qc.invalidateQueries({ queryKey: ['prices'] }); await qc.invalidateQueries({ queryKey: ['priceHistory'] }); };

  async function save(sub: string, raw: string) {
    const key = `${sub}|${zone.id}|${segment}`;
    const rupee = Number(raw);
    if (raw.trim() === '') { setMsg({ ok: false, text: 'Price cannot be empty. Prices are never 0.' }); await qc.invalidateQueries({ queryKey: ['prices'] }); return; }
    if (!Number.isFinite(rupee) || rupee <= 0) { setMsg({ ok: false, text: 'Price must be more than 0.' }); await qc.invalidateQueries({ queryKey: ['prices'] }); return; }
    const paise = Math.round(rupee * 100);
    if (P[key] === paise) return;
    try { await repo.catalog.setPrice(key, paise); setMsg({ ok: true, text: 'Saved. New quotes use this price; orders already placed keep theirs.' }); await qc.invalidateQueries({ queryKey: ['prices'] }); }
    catch (e) { setMsg({ ok: false, text: (e as Error).message }); }
  }

  return (
    <>
      <PageHead title="Price matrix" sub="Our price per kg for each zone and scrap item. This is the only price customers see and vendors pay." />
      <div className="row" role="tablist" style={{ marginBottom: 12 }}>
        <button role="tab" aria-selected={tab === 'matrix'} className={`btn ${tab === 'matrix' ? 'primary' : ''}`} onClick={() => setTab('matrix')}>Matrix</button>
        <button role="tab" aria-selected={tab === 'missing'} className={`btn ${tab === 'missing' ? 'primary' : ''}`} onClick={() => setTab('missing')}>
          Missing prices {missingCount > 0 && <Badge tone="bad">{missingCount}</Badge>}</button>
      </div>
      {tab === 'missing' ? <MissingView cats={cats.data} zones={zones.data} P={P} onFix={(z, s) => { setZoneId(z); setSegment(s); setTab('matrix'); }} /> : <>
      <div className="row wrap" style={{ marginBottom: 12 }}>
        <div className="field"><label htmlFor="s">Segment</label>
          <select id="s" className="input" value={segment} onChange={(e) => setSegment(e.target.value as Segment)}><option>Household</option><option>Industry</option></select></div>
        <div className="field"><label htmlFor="z">Zone</label>
          <select id="z" className="input" value={zone.id} onChange={(e) => setZoneId(e.target.value)}>
            {repo.catalog.cities().map((c) => (
              <optgroup key={c} label={c}>{zones.data.filter((z) => z.city === c).map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}</optgroup>
            ))}
          </select></div>
        <div className="grow" />
        <button className="btn" onClick={() => setDialog('copy')}>Copy prices...</button>
        <button className="btn" onClick={() => setDialog('bulk')}>Change by %...</button>
      </div>
      <div className="row" style={{ marginBottom: 12 }}>
        {msg && <div className={`banner ${msg.ok ? 'ok' : 'err'}`} role="status">{msg.text}</div>}
      </div>
      <div className="tablewrap">
        <table className="matrix">
          <thead><tr><th>Scrap</th><th className="right">Our price ₹/kg ({zone.name})</th><th /><th className="right">Vendors quote (avg, record only)</th></tr></thead>
          <tbody>
            {cats.data.filter((c) => c.active !== false).map((c) => (
              <Fragment key={c.id}>
                <tr className="cat"><td colSpan={4}>{c.name}</td></tr>
                {c.subtypes.filter((s) => s.active !== false).map((s) => {
                  const own = P[`${s.id}|${zone.id}|${segment}`];
                  const q = Q[`${s.id}|${zone.id}`];
                  return (
                    <tr key={s.id}>
                      <td>{s.name}</td>
                      <td className="cell"><input className="input" aria-label={`${zone.name} price for ${s.name}`} placeholder="no price"
                        key={`${s.id}-${zone.id}-${segment}-${own}`} defaultValue={own ? own / 100 : ''} onBlur={(e) => e.target.value !== '' && save(s.id, e.target.value)} />
                        {!own && <div className="err small">Customers here cannot book this item yet.</div>}</td>
                      <td><button className="btn sm ghost" aria-label={`History of ${s.name} price in ${zone.name}`} onClick={() => setHistory({ key: `${s.id}|${zone.id}|${segment}`, title: `${s.name}, ${zone.name}, ${segment}` })}>History</button></td>
                      <td className="right muted">{q ? <>{rupees(q.avgPaise)} <span className="small">({q.vendors} vendors{own ? `, ${q.avgPaise >= own ? '+' : '-'}${rupees(Math.abs(q.avgPaise - own))}` : ''})</span></> : '-'}</td>
                    </tr>
                  );
                })}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      <div className="hint" style={{ marginTop: 8 }}>Edit a number and leave the box to save. Changes are written to the audit log. Vendor quotes never change what a customer sees.</div>
      </>}
      {dialog === 'copy' && <CopyDialog zones={zones.data} P={P} zoneId={zone.id} segment={segment} onDone={refresh} onClose={() => setDialog(null)} />}
      {dialog === 'bulk' && <BulkDialog cats={cats.data} zones={zones.data} P={P} zone={zone} segment={segment} onDone={refresh} onClose={() => setDialog(null)} />}
      {history && <HistoryDialog priceKeyStr={history.key} title={history.title} onClose={() => setHistory(null)} />}
    </>
  );
}

const blank: FeePlan = { id: '', name: '', kind: 'Subscription', period: 'Monthly', pricePaise: 0, requirement: 'Optional', active: true };

export function FeePlansPage() {
  const qc = useQueryClient();
  const [edit, setEdit] = useState<FeePlan | null>(null);
  const { data, error, isLoading } = useQuery({ queryKey: ['plans'], queryFn: () => repo.plans.list() });
  const usage = useQuery({ queryKey: ['plan-usage'], queryFn: () => repo.plans.usage() });
  if (error) return <ErrorBox error={error} />;
  if (isLoading || !data) return <Skeleton n={4} />;
  return (
    <>
      <PageHead title="Vendor fee plans" sub="The only way Scrapwale earns. Change a plan here, no code change needed."
        actions={<><Link className="btn" to="/subscriptions">Vendor subscriptions</Link><button className="btn primary" onClick={() => setEdit({ ...blank, id: `plan-${Date.now()}` })}>New plan</button></>} />
      <div className="tablewrap">
        <table>
          <thead><tr><th>Plan</th><th>Type</th><th>Period</th><th className="right">Price (incl. GST)</th><th>Vendors must pay?</th><th>Status</th><th className="right">Vendors on it</th><th /></tr></thead>
          <tbody>
            {data.map((p) => (
              <tr key={p.id}>
                <td>{p.name}</td><td>{p.kind}</td><td>{p.period}</td><td className="right">{rupees(p.pricePaise)}</td>
                <td>{p.requirement}</td><td><Badge tone={p.active ? 'good' : 'mute'}>{p.active ? 'On sale' : 'Hidden'}</Badge></td>
                <td className="right">{usage.data ? <Link to="/subscriptions">{usage.data[p.name]?.total ?? 0}</Link> : '-'}</td>
                <td className="right"><button className="btn sm" onClick={() => setEdit(p)}>Edit</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="hint" style={{ marginTop: 8 }}>Launch default: subscription only. Trial and grace days are in <Link to="/settings">Settings</Link> and are copied to each vendor when they start.</div>
      {edit && <PlanDialog plan={edit} usage={usage.data?.[edit.name]} onClose={() => setEdit(null)} onSave={async (p) => { await repo.plans.save(p); await qc.invalidateQueries(); }} />}
    </>
  );
}

function PlanDialog({ plan, usage, onSave, onClose }: { plan: FeePlan; usage?: PlanUsage; onSave(p: FeePlan): Promise<void>; onClose(): void }) {
  const [p, setP] = useState(plan);
  const [rupee, setRupee] = useState(String(plan.pricePaise / 100));
  const [err, setErr] = useState('');
  const [ack, setAck] = useState(false);
  // Warn only when an existing plan with vendors on it is being hidden, repriced or renamed.
  const vendors = plan.name ? usage?.total ?? 0 : 0;
  const newPaise = Math.round(Number(rupee) * 100);
  const changes = [
    plan.active && !p.active && 'hidden from sale',
    Number.isFinite(newPaise) && newPaise !== plan.pricePaise && `repriced from ${rupees(plan.pricePaise)} to ${rupees(newPaise)}`,
    p.name.trim() !== plan.name && `renamed to ${p.name.trim() || '(no name)'}`,
    (p.period !== plan.period || p.kind !== plan.kind) && 'given a different type or period',
  ].filter(Boolean) as string[];
  const warn = vendors > 0 && changes.length > 0;
  const states = usage ? Object.entries(usage.byState).map(([k, n]) => `${n} ${k}`).join(', ') : '';
  async function go() {
    const n = Number(rupee);
    if (!p.name.trim()) return setErr('Give the plan a name.');
    if (!Number.isFinite(n) || n < 0) return setErr('Price must be a number, 0 or more.');
    if (warn && !ack) return setErr(`Tick the box to confirm you know ${vendors} vendor${vendors === 1 ? ' is' : 's are'} on this plan.`);
    try { await onSave({ ...p, name: p.name.trim(), pricePaise: Math.round(n * 100) }); onClose(); } catch (e) { setErr((e as Error).message); }
  }
  return (
    <Modal title={plan.name ? `Edit ${plan.name}` : 'New plan'} onClose={onClose}>
      <div className="field"><label htmlFor="pn">Name</label><input id="pn" className="input" value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} autoFocus /></div>
      <div className="row">
        <div className="field grow"><label htmlFor="pk">Type</label>
          <select id="pk" className="input" value={p.kind} onChange={(e) => { const kind = e.target.value as FeePlan['kind']; setP({ ...p, kind, period: kind === 'One-time' ? 'Once' : 'Monthly' }); }}>
            <option>Subscription</option><option>One-time</option></select></div>
        <div className="field grow"><label htmlFor="pp">Period</label>
          <select id="pp" className="input" value={p.period} disabled={p.kind === 'One-time'} onChange={(e) => setP({ ...p, period: e.target.value as FeePlan['period'] })}>
            <option>Monthly</option><option>Annual</option><option>Once</option></select></div>
      </div>
      <div className="row">
        <div className="field grow"><label htmlFor="pr">Price in ₹, GST included</label><input id="pr" className="input" inputMode="decimal" value={rupee} onChange={(e) => setRupee(e.target.value)} /></div>
        <div className="field grow"><label htmlFor="pq">Vendors must pay?</label>
          <select id="pq" className="input" value={p.requirement} onChange={(e) => setP({ ...p, requirement: e.target.value as FeePlan['requirement'] })}>
            <option>Free</option><option>Compulsory</option><option>Optional</option></select></div>
      </div>
      <label className="row small"><input type="checkbox" checked={p.active} onChange={(e) => setP({ ...p, active: e.target.checked })} /> On sale (vendors can see and buy it)</label>
      {warn && <div className="banner err" role="alert">
        <b>{vendors} vendor{vendors === 1 ? ' is' : 's are'} on {plan.name}</b> ({states}). This plan will be {changes.join(' and ')}.
        {!p.active && plan.active && ' Vendors already on it stay on it, but nobody new can pick it.'}
        {p.name.trim() !== plan.name && ' Vendors on it move to the new name.'}{' '}
        <Link to="/subscriptions" onClick={onClose}>See who is on it</Link>
        <label className="row small" style={{ marginTop: 6 }}><input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} /> I know {vendors === 1 ? 'this vendor is' : 'these vendors are'} affected</label>
      </div>}
      {err && <div className="banner err" role="alert">{err}</div>}
      <div className="actions"><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" onClick={go}>Save plan</button></div>
    </Modal>
  );
}
