import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { repo } from '../data/repo';
import type { Vendor } from '../data/types';
import { day, rupees } from '../format';
import { DataTable, type Column } from '../components/DataTable';
import { Modal, PageHead, SubBadge, SuspendedBadge } from '../components/ui';

/** Moves one vendor to another plan that is on sale. The plan state and end date do not change. */
export function ChangePlanDialog({ vendor, onClose, onDone }: { vendor: Vendor; onClose(): void; onDone(): Promise<unknown> | void }) {
  const plans = useQuery({ queryKey: ['plans'], queryFn: () => repo.plans.list() });
  const options = (plans.data ?? []).filter((p) => p.kind === 'Subscription' && p.active);
  const [planId, setPlanId] = useState('');
  const [reason, setReason] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function go() {
    if (!planId) return setErr('Pick the new plan.');
    setBusy(true); setErr('');
    try { await repo.plans.changeVendorPlan(vendor.id, planId, reason); await onDone(); onClose(); }
    catch (e) { setErr((e as Error).message); setBusy(false); }
  }
  return (
    <Modal title={`Change plan for ${vendor.shop}`} onClose={onClose}>
      <p className="small">Now on <b>{vendor.planName}</b> <SubBadge s={vendor.sub} />{vendor.planEnds && <> until {day(vendor.planEnds)}</>}.
        The plan state and end date stay the same. {vendor.suspended && 'This vendor is suspended; that does not change.'}</p>
      <div className="field"><label htmlFor="cp-plan">New plan</label>
        <select id="cp-plan" className="input" value={planId} onChange={(e) => setPlanId(e.target.value)} autoFocus>
          <option value="">Choose a plan</option>
          {options.map((p) => <option key={p.id} value={p.id} disabled={p.name === vendor.planName}>{p.name} · {rupees(p.pricePaise)} {p.period.toLowerCase()}{p.name === vendor.planName ? ' (current)' : ''}</option>)}
        </select>
        <span className="hint">Only active plans are listed. Inactive plans cannot be given to a vendor.</span></div>
      <div className="field"><label htmlFor="cp-why">Reason (kept in the audit log)</label>
        <textarea id="cp-why" className="input" value={reason} onChange={(e) => setReason(e.target.value)} /></div>
      {err && <div className="banner err" role="alert">{err}</div>}
      <div className="actions"><button className="btn" onClick={onClose} disabled={busy}>Cancel</button>
        <button className="btn primary" onClick={go} disabled={busy}>{busy ? 'Working...' : 'Change plan'}</button></div>
    </Modal>
  );
}

/** Adds days to a trial. Only a vendor in Trial can be extended. */
export function ExtendTrialDialog({ vendor, onClose, onDone }: { vendor: Vendor; onClose(): void; onDone(): Promise<unknown> | void }) {
  const [days, setDays] = useState('7');
  const [reason, setReason] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const n = Number(days);
  async function go() {
    if (!/^\d+$/.test(days.trim())) return setErr('Days must be a whole number, 1 to 90.');
    setBusy(true); setErr('');
    try { await repo.plans.extendTrial(vendor.id, n, reason); await onDone(); onClose(); }
    catch (e) { setErr((e as Error).message); setBusy(false); }
  }
  const newEnd = vendor.planEnds && Number.isInteger(n) && n > 0 ? new Date(+new Date(vendor.planEnds) + n * 86400000).toISOString() : null;
  return (
    <Modal title={`Extend trial for ${vendor.shop}`} onClose={onClose}>
      <p className="small">Trial now ends {vendor.planEnds ? day(vendor.planEnds) : 'on an unknown date'}.{newEnd && <> It will end <b>{day(newEnd)}</b>.</>}</p>
      <div className="field"><label htmlFor="et-days">Extra days (1 to 90)</label>
        <input id="et-days" className="input" inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value)} autoFocus /></div>
      <div className="field"><label htmlFor="et-why">Reason (kept in the audit log)</label>
        <textarea id="et-why" className="input" value={reason} onChange={(e) => setReason(e.target.value)} /></div>
      {err && <div className="banner err" role="alert">{err}</div>}
      <div className="actions"><button className="btn" onClick={onClose} disabled={busy}>Cancel</button>
        <button className="btn primary" onClick={go} disabled={busy}>{busy ? 'Working...' : 'Extend trial'}</button></div>
    </Modal>
  );
}

export function SubscriptionsPage() {
  const qc = useQueryClient();
  const [dlg, setDlg] = useState<{ kind: 'plan' | 'trial'; v: Vendor } | null>(null);
  const plans = useQuery({ queryKey: ['plans'], queryFn: () => repo.plans.list() });
  const usage = useQuery({ queryKey: ['plan-usage'], queryFn: () => repo.plans.usage() });
  const refresh = () => qc.invalidateQueries();
  const cols: Column<Vendor>[] = [
    { key: 'shop', header: 'Vendor', sortable: true, render: (v) => <><Link to={`/vendors/${v.id}`} onClick={(e) => e.stopPropagation()}>{v.shop}</Link>
      <div className="muted small">{v.id} · {v.city}</div></> },
    { key: 'planName', header: 'Plan', sortable: true, render: (v) => v.planName },
    { key: 'sub', header: 'Plan state', render: (v) => <><SubBadge s={v.sub} /> {v.suspended && <SuspendedBadge />}</> },
    { key: 'start', header: 'Started', render: (v) => { const d = v.sub === 'Trial' ? v.trialStartedAt : v.planStartedAt ?? v.trialStartedAt; return d ? day(d) : '-'; } },
    { key: 'planEnds', header: 'Ends', sortable: true, render: (v) => v.planEnds ? day(v.planEnds) : v.sub === 'Trial' && v.kyc !== 'Approved' ? <span className="muted">Starts on KYC approval</span> : '-' },
    { key: 'act', header: '', className: 'right', render: (v) => (
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <button className="btn sm" disabled={v.sub === 'Free'} onClick={() => setDlg({ kind: 'plan', v })} aria-label={`Change plan for ${v.shop}`}>Change plan</button>
        <button className="btn sm" disabled={v.sub !== 'Trial' || (v.kyc !== 'Approved' && !v.trialStartedAt)} title={v.sub !== 'Trial' ? 'Only vendors in Trial can be extended' : v.kyc !== 'Approved' && !v.trialStartedAt ? 'The trial starts when KYC is approved' : undefined}
          onClick={() => setDlg({ kind: 'trial', v })} aria-label={`Extend trial for ${v.shop}`}>Extend trial</button>
      </div>) },
  ];
  const names = (plans.data ?? []).map((p) => p.name);
  return (
    <>
      <PageHead title="Vendor subscriptions" sub="Which plan each vendor is on, and where they are in it"
        actions={<Link className="btn" to="/plans">Fee plans</Link>} />
      <div className="hint" style={{ marginBottom: 8 }}>
        A suspension is separate: a suspended vendor keeps their plan and plan state. Trial and grace days are set in <Link to="/settings">Settings</Link>.
        {usage.data && <> On a plan now: {Object.entries(usage.data).map(([k, u]) => `${k} ${u.total}`).join(', ')}.</>}
      </div>
      <DataTable name="subscriptions" columns={cols} fetch={(p) => repo.plans.subscribers(p)}
        searchPlaceholder="Search shop, owner, phone or ID" refreshKey={plans.dataUpdatedAt}
        filters={[
          { key: 'planName', label: 'Plan', options: names },
          { key: 'sub', label: 'Plan state', options: ['Trial', 'Active', 'Grace', 'Expired', 'Free'] },
        ]} />
      {dlg?.kind === 'plan' && <ChangePlanDialog vendor={dlg.v} onClose={() => setDlg(null)} onDone={refresh} />}
      {dlg?.kind === 'trial' && <ExtendTrialDialog vendor={dlg.v} onClose={() => setDlg(null)} onDone={refresh} />}
    </>
  );
}
