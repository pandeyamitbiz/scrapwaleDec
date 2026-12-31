import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { repo } from '../data/repo';
import type { FeePlan, PlanUsage } from '../data/types';
import { rupees } from '../format';
import { Badge, ErrorBox, Modal, PageHead, Skeleton } from '../components/ui';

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
      <PageHead title="Subscription plans" sub="The only way Scrapwale earns. Put several plans on sale (monthly, quarterly, half-yearly, annual). A vendor holds one plan at a time."
        actions={<><Link className="btn" to="/subscriptions">Vendor subscriptions</Link><button className="btn primary" onClick={() => setEdit({ ...blank, id: `plan-${Date.now()}` })}>New plan</button></>} />
      <div className="tablewrap">
        <table>
          <thead><tr><th>Plan</th><th>Type</th><th>Period</th><th className="right">Price (incl. GST)</th><th>Vendors must pay?</th><th>Status</th><th className="right">Vendors on it</th><th /></tr></thead>
          <tbody>
            {data.map((p) => (
              <tr key={p.id}>
                <td>{p.name}</td><td>{p.kind}</td><td>{p.period}</td><td className="right">{rupees(p.pricePaise)}</td>
                <td>{p.requirement}</td><td><Badge tone={p.active ? 'good' : 'mute'}>{p.active ? 'Active' : 'Inactive'}</Badge></td>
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
    plan.active && !p.active && 'deactivated',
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
            <option>Monthly</option><option>Quarterly</option><option>Half-yearly</option><option>Annual</option><option>Once</option></select></div>
      </div>
      <div className="row">
        <div className="field grow"><label htmlFor="pr">Price in ₹, GST included</label><input id="pr" className="input" inputMode="decimal" value={rupee} onChange={(e) => setRupee(e.target.value)} /></div>
        <div className="field grow"><label htmlFor="pq">Vendors must pay?</label>
          <select id="pq" className="input" value={p.requirement} onChange={(e) => setP({ ...p, requirement: e.target.value as FeePlan['requirement'] })}>
            <option>Free</option><option>Compulsory</option><option>Optional</option></select></div>
      </div>
      <label className="row small"><input type="checkbox" checked={p.active} onChange={(e) => setP({ ...p, active: e.target.checked })} /> Active (vendors can see and buy it)</label>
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
