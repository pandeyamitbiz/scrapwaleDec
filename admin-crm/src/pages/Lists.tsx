import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { repo } from '../data/repo';
import { useAuth } from '../auth';
import type { AuditEntry, Customer, Deletion, Lead, Payment } from '../data/types';
import { ago, rupees, when } from '../format';
import { DataTable, type Column } from '../components/DataTable';
import { Badge, ConfirmDialog, KycBadge, PageHead } from '../components/ui';

export function CustomersPage() {
  const cols: Column<Customer>[] = [
    { key: 'id', header: 'ID', sortable: true, render: (c) => <span className="mono">{c.id}</span> },
    { key: 'name', header: 'Name', sortable: true, render: (c) => <>{c.name}<div className="muted small">{c.phone}</div></> },
    { key: 'segment', header: 'Segment', render: (c) => c.segment },
    { key: 'city', header: 'City', render: (c) => c.city },
    { key: 'kyc', header: 'Industry KYC', render: (c) => <KycBadge s={c.kyc} /> },
    { key: 'orders', header: 'Orders', sortable: true, className: 'right', render: (c) => c.orders },
    { key: 'status', header: 'Status', render: (c) => <Badge tone={c.status === 'Active' ? 'good' : 'bad'}>{c.status}</Badge> },
    { key: 'joinedAt', header: 'Joined', sortable: true, render: (c) => <span className="muted small">{when(c.joinedAt)}</span> },
  ];
  return (
    <>
      <PageHead title="Customers" sub="Household and Industry profiles" />
      <DataTable name="customers" columns={cols} fetch={(p) => repo.customers.list(p)} searchPlaceholder="Search name, phone or ID"
        filters={[
          { key: 'segment', label: 'Segment', options: ['Household', 'Industry'] },
          { key: 'kyc', label: 'KYC', options: ['Pending', 'Approved', 'Rejected'] },
          { key: 'city', label: 'City', options: repo.catalog.cities() },
        ]} />
    </>
  );
}

export function PaymentsPage() {
  const { staff, can } = useAuth();
  const [refund, setRefund] = useState<Payment | null>(null);
  const [tick, setTick] = useState(0);
  const cols: Column<Payment>[] = [
    { key: 'id', header: 'Payment', render: (p) => <span className="mono">{p.id}</span> },
    { key: 'vendor', header: 'Vendor', render: (p) => p.vendor },
    { key: 'plan', header: 'Plan', render: (p) => p.plan },
    { key: 'amountPaise', header: 'Amount', sortable: true, className: 'right', render: (p) => <>{rupees(p.amountPaise)}<div className="muted small">GST {rupees(p.gstPaise)}</div></> },
    { key: 'status', header: 'Status', render: (p) => <Badge tone={p.status === 'Captured' ? 'good' : p.status === 'Failed' ? 'bad' : 'mute'}>{p.status}</Badge> },
    { key: 'invoice', header: 'Invoice', render: (p) => p.invoice ? <span className="mono">{p.invoice}</span> : <span className="muted">-</span> },
    { key: 'at', header: 'Date', sortable: true, render: (p) => <span className="muted small">{when(p.at)}</span> },
    { key: 'act', header: '', className: 'right', render: (p) => can('payments.refund') && p.status === 'Captured'
      ? <button className="btn sm" onClick={(e) => { e.stopPropagation(); setRefund(p); }}>Refund</button> : null },
  ];
  return (
    <>
      <PageHead title="Payments and invoices" sub="Vendor fee payments only. Scrapwale never handles the scrap payment." />
      <DataTable name="payments" refreshKey={tick} columns={cols} fetch={(p) => repo.payments.list(p)} searchPlaceholder="Search vendor, payment or invoice"
        filters={[{ key: 'status', label: 'Status', options: ['Captured', 'Failed', 'Refunded'] }, { key: 'plan', label: 'Plan', options: ['Monthly', 'Annual'] }]} />
      {refund && <ConfirmDialog title={`Refund ${rupees(refund.amountPaise)} to ${refund.vendor}?`} danger confirmLabel="Refund" reasonLabel="Reason (kept in the audit log)" reasonRequired
        onConfirm={async (r) => { await repo.payments.refund(refund.id, r, staff?.email ?? ''); setTick((t) => t + 1); }} onClose={() => setRefund(null)} />}
    </>
  );
}

export function LeadsPage() {
  const qc = useQueryClient();
  const [tick, setTick] = useState(0);
  const set = async (id: string, s: Lead['status']) => { await repo.leads.setStatus(id, s); setTick((t) => t + 1); await qc.invalidateQueries({ queryKey: ['leads'] }); };
  const cols: Column<Lead>[] = [
    { key: 'kind', header: 'Type', render: (l) => <Badge tone={l.kind === 'Vendor interest' ? 'info' : 'mute'}>{l.kind}</Badge> },
    { key: 'name', header: 'Who', render: (l) => <>{l.name}<div className="muted small">{l.phone} · {l.city}</div></> },
    { key: 'message', header: 'Message', render: (l) => l.message },
    { key: 'at', header: 'Received', sortable: true, render: (l) => <span className="muted small">{ago(l.at)}</span> },
    { key: 'status', header: 'Status', render: (l) => (
      <select className="input" style={{ height: 26 }} aria-label={`Status for ${l.name}`} value={l.status} onChange={(e) => set(l.id, e.target.value as Lead['status'])}>
        <option>New</option><option>Contacted</option><option>Closed</option>
      </select>) },
  ];
  return (
    <>
      <PageHead title="Website leads" sub="From the contact and vendor-interest forms" />
      <DataTable name="leads" refreshKey={tick} columns={cols} fetch={(p) => repo.leads.list(p)} searchPlaceholder="Search leads"
        filters={[{ key: 'kind', label: 'Type', options: ['Contact', 'Vendor interest'] }, { key: 'status', label: 'Status', options: ['New', 'Contacted', 'Closed'] }]} />
    </>
  );
}

export function DeletionsPage() {
  const { staff } = useAuth();
  const [target, setTarget] = useState<Deletion | null>(null);
  const [tick, setTick] = useState(0);
  const cols: Column<Deletion>[] = [
    { key: 'who', header: 'Person', render: (d) => <>{d.who}<div className="muted small">{d.phone}</div></> },
    { key: 'app', header: 'From', render: (d) => d.app },
    { key: 'requestedAt', header: 'Requested', sortable: true, render: (d) => <span className="muted small">{ago(d.requestedAt)}</span> },
    { key: 'verified', header: 'Phone verified', render: (d) => <Badge tone={d.verified ? 'good' : 'warn'}>{d.verified ? 'Yes' : 'Not yet'}</Badge> },
    { key: 'status', header: 'Status', render: (d) => <Badge tone={d.status === 'Done' ? 'good' : d.status === 'In progress' ? 'info' : 'warn'}>{d.status}</Badge> },
    { key: 'act', header: '', className: 'right', render: (d) => d.status !== 'Done' && (
      <button className="btn sm" onClick={() => setTarget(d)}>{d.status === 'Requested' ? 'Start' : 'Mark done'}</button>) },
  ];
  return (
    <>
      <PageHead title="Deletion requests" sub="Target: finish within 30 days. Never delete before the phone is verified." />
      <DataTable name="deletions" refreshKey={tick} columns={cols} fetch={(p) => repo.deletions.list(p)} searchPlaceholder="Search name or phone"
        filters={[{ key: 'status', label: 'Status', options: ['Requested', 'In progress', 'Done'] }, { key: 'app', label: 'From', options: ['Customer', 'Vendor', 'Web'] }]} />
      {target && <ConfirmDialog title={target.status === 'Requested' ? 'Start deletion?' : 'Mark deletion done?'} confirmLabel="Yes, continue"
        danger={target.status !== 'Requested'} body={`${target.who}: profile, addresses, devices and KYC files are removed or anonymised. Orders needed for accounts are kept without personal details.`}
        onConfirm={async () => { await repo.deletions.advance(target.id, staff?.email ?? ''); setTick((t) => t + 1); }} onClose={() => setTarget(null)} />}
    </>
  );
}

export function AuditPage() {
  const cols: Column<AuditEntry>[] = [
    { key: 'at', header: 'When', render: (a) => <span className="muted small">{when(a.at)}</span> },
    { key: 'actor', header: 'Who', render: (a) => a.actor },
    { key: 'action', header: 'Action', render: (a) => a.action },
    { key: 'target', header: 'Details', render: (a) => a.target },
  ];
  return (
    <>
      <PageHead title="Audit log" sub="Every admin change and KYC file view. Cannot be edited." />
      <DataTable name="audit" columns={cols} fetch={(p) => repo.audit.list(p)} searchPlaceholder="Search who, action or details" />
    </>
  );
}
