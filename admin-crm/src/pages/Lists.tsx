import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { repo } from '../data/repo';
import { useAuth } from '../auth';
import type { AuditEntry, Customer, CustomerPatch, CustomerTx, CustomerTxKind, Deletion, Lead, ListParams, Payment } from '../data/types';
import { ago, rupees, when } from '../format';
import { DataTable, type Column } from '../components/DataTable';
import { Badge, ConfirmDialog, ErrorBox, KycBadge, Modal, PageHead } from '../components/ui';

/** The customer's fixed completion PIN. Shown on demand because anyone who knows it can complete that customer's orders. */
function PinCell({ c, onReset }: { c: Customer; onReset(): void }) {
  const [show, setShow] = useState(false);
  return (
    <div className="row" style={{ gap: 6 }} onClick={(e) => e.stopPropagation()}>
      <span className="mono">{show ? c.pin : '••••'}</span>
      <button className="btn sm ghost" aria-label={`${show ? 'Hide' : 'Show'} order PIN of ${c.name}`} onClick={() => setShow(!show)}>{show ? 'Hide' : 'Show'}</button>
      <button className="btn sm" onClick={onReset}>Reset</button>
    </div>
  );
}

/** Admin edits one customer. The mobile number is how they sign in, so changing it is spelled out. */
function EditCustomerDialog({ c, onDone, onClose }: { c: Customer; onDone(): void; onClose(): void }) {
  const phone0 = c.phone.replace(/\D/g, '').slice(-10);
  const [name, setName] = useState(c.name);
  const [phone, setPhone] = useState(phone0);
  const [city, setCity] = useState(c.city);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const cities = repo.catalog.cities();
  async function go() {
    const patch: CustomerPatch = {};
    if (name.trim() !== c.name) patch.name = name.trim();
    if (phone.trim() !== phone0) patch.phone = phone.trim();
    if (city !== c.city) patch.city = city;
    if (!Object.keys(patch).length) { setErr('Nothing changed.'); return; }
    setBusy(true); setErr('');
    try { await repo.customers.update(c.id, patch); onDone(); onClose(); } catch (e) { setErr((e as Error).message); setBusy(false); }
  }
  return (
    <Modal title={`Edit ${c.name}`} onClose={onClose}>
      <div className="small">{c.id} · {c.segment}. Every change is written to the audit log.</div>
      <div className="field"><label htmlFor="ec-name">Name</label><input id="ec-name" className="input" value={name} onChange={(e) => setName(e.target.value)} autoFocus /></div>
      <div className="field"><label htmlFor="ec-phone">Mobile number (10 digits)</label><input id="ec-phone" className="input mono" inputMode="numeric" value={phone} onChange={(e) => setPhone(e.target.value)} />
        <div className="hint">This is how the customer signs in. If you change it, they are signed out and must use the new number. It also changes on their other profile and open orders.</div></div>
      <div className="field"><label htmlFor="ec-city">City</label>
        <select id="ec-city" className="input" value={city} onChange={(e) => setCity(e.target.value)}>
          {!cities.includes(c.city) && <option value={c.city}>{c.city || 'Not set'}</option>}{cities.map((x) => <option key={x}>{x}</option>)}</select></div>
      {err && <div className="banner err" role="alert">{err}</div>}
      <div className="actions"><button className="btn" onClick={onClose} disabled={busy}>Cancel</button>
        <button className="btn primary" onClick={go} disabled={busy}>{busy ? 'Working...' : 'Save'}</button></div>
    </Modal>
  );
}

export function CustomersPage() {
  const { can } = useAuth();
  const [edit, setEdit] = useState<Customer | null>(null);
  const [block, setBlock] = useState<Customer | null>(null);
  const [openLeft, setOpenLeft] = useState<{ c: Customer; n: number } | null>(null);
  const [reset, setReset] = useState<Customer | null>(null);
  const [txs, setTxs] = useState<Customer | null>(null);
  const [tick, setTick] = useState(0);
  const [newPin, setNewPin] = useState<string | null>(null);
  const cols: Column<Customer>[] = [
    { key: 'id', header: 'ID', sortable: true, render: (c) => <span className="mono">{c.id}</span> },
    { key: 'name', header: 'Name', sortable: true, render: (c) => <>{c.name}<div className="muted small">{c.phone}</div></> },
    { key: 'segment', header: 'Segment', render: (c) => c.segment },
    { key: 'city', header: 'City', render: (c) => c.city },
    { key: 'kyc', header: 'Industry KYC', render: (c) => <KycBadge s={c.kyc} /> },
    { key: 'orders', header: 'Orders', sortable: true, className: 'right', render: (c) => c.orders },
    { key: 'pin', header: 'Order PIN', render: (c) => <PinCell c={c} onReset={() => setReset(c)} /> },
    { key: 'status', header: 'Status', render: (c) => <><Badge tone={c.status === 'Active' ? 'good' : 'bad'}>{c.status === 'Active' ? 'Active' : 'Blocked'}</Badge>{c.blockedReason && <div className="muted small" title={c.blockedAt && `${c.blockedBy ?? ''} ${when(c.blockedAt)}`}>{c.blockedReason}</div>}</> },
    { key: 'joinedAt', header: 'Joined', sortable: true, render: (c) => <span className="muted small">{when(c.joinedAt)}</span> },
    { key: 'tx', header: '', className: 'right', render: (c) => <button className="btn sm" aria-label={`Transactions of ${c.name}`} onClick={() => setTxs(c)}>Transactions</button> },
    ...(can('customers.edit') ? [{ key: 'act', header: '', className: 'right', render: (c: Customer) => <div className="row" style={{ gap: 6, justifyContent: 'flex-end', flexWrap: 'nowrap' }}>
      <button className="btn sm" aria-label={`Edit ${c.name}`} onClick={() => setEdit(c)}>Edit</button>
      <button className={`btn sm ${c.status === 'Active' ? 'danger' : ''}`} aria-label={`${c.status === 'Active' ? 'Block' : 'Unblock'} ${c.name}`} onClick={() => setBlock(c)}>{c.status === 'Active' ? 'Block' : 'Unblock'}</button></div> }] : []),
  ];
  return (
    <>
      <PageHead title="Customers" sub="Household and Industry profiles" />
      <DataTable name="customers" refreshKey={tick} columns={cols} fetch={(p) => repo.customers.list(p)} searchPlaceholder="Search name, phone or ID"
        filters={[
          { key: 'segment', label: 'Segment', options: ['Household', 'Industry'] },
          { key: 'kyc', label: 'KYC', options: ['Pending', 'Approved', 'Rejected'] },
          { key: 'status', label: 'Status', options: ['Active', 'Suspended'], labels: { Suspended: 'Blocked' } },
          { key: 'city', label: 'City', options: repo.catalog.cities() },
        ]} />
      {block && (block.status === 'Active'
        ? <ConfirmDialog title={`Block ${block.name}?`} danger confirmLabel="Block customer" reasonLabel="Why are you blocking them? (kept in the audit log)" reasonRequired
          body="They are signed out, cannot sign in and cannot book pickups, on both their Household and Industry profiles. Pickups already booked carry on unless you cancel them from Orders."
          onConfirm={async (r) => { const { openOrders } = await repo.customers.setBlocked(block.id, true, r); if (openOrders) setOpenLeft({ c: block, n: openOrders }); setTick((t) => t + 1); }} onClose={() => setBlock(null)} />
        : <ConfirmDialog title={`Unblock ${block.name}?`} confirmLabel="Unblock customer" body={`They can sign in and book again.${block.blockedReason ? ` Blocked for: ${block.blockedReason}` : ''}`}
          onConfirm={async () => { await repo.customers.setBlocked(block.id, false); setTick((t) => t + 1); }} onClose={() => setBlock(null)} />)}
      {openLeft && <Modal title={`${openLeft.c.name} is blocked`} onClose={() => setOpenLeft(null)}>
        <p>{openLeft.n} open {openLeft.n === 1 ? 'pickup is' : 'pickups are'} still running. Search {openLeft.c.phone} in Orders to cancel {openLeft.n === 1 ? 'it' : 'them'}. If a pickup goes ahead, the customer cannot see their PIN in the app, so show it from this page.</p></Modal>}
      {txs && <CustomerTransactions customer={txs} onClose={() => setTxs(null)} />}
      {edit && <EditCustomerDialog c={edit} onDone={() => setTick((t) => t + 1)} onClose={() => setEdit(null)} />}
      {reset && <ConfirmDialog title={`Give ${reset.name} a new order PIN?`} confirmLabel="Reset PIN"
        body="The old PIN stops working at once. The customer sees the new one in their app. Use this only if the PIN was shared by mistake."
        onConfirm={async () => { const r = await repo.customers.resetPin(reset.id); setNewPin(r.pin); setTick((t) => t + 1); }} onClose={() => setReset(null)} />}
      {newPin && <Modal title="New order PIN" onClose={() => setNewPin(null)}><p className="mono" style={{ fontSize: 28 }}>{newPin}</p><p className="hint">The customer now sees this PIN in the app.</p></Modal>}
    </>
  );
}

const CTX_LABEL: Record<CustomerTxKind, string> = { coupon_applied: 'Coupon added to a pickup', coupon_not_earned: 'Coupon not earned', bonus_earned: 'Bonus earned' };

/** Coupons a customer added to pickups, and the bonuses they earned (paid to them by the vendor). */
function CustomerTransactions({ customer, onClose }: { customer: Customer; onClose(): void }) {
  const cols: Column<CustomerTx>[] = [
    { key: 'at', header: 'Date', sortable: true, render: (t) => <span className="small">{when(t.at)}</span> },
    { key: 'kind', header: 'What happened', render: (t) => <><Badge tone={t.kind === 'bonus_earned' ? 'good' : t.kind === 'coupon_not_earned' ? 'warn' : 'info'}>{CTX_LABEL[t.kind]}</Badge>{t.note && <div className="muted small">{t.note}</div>}</> },
    { key: 'couponCode', header: 'Coupon', render: (t) => t.couponCode ? <span className="mono">{t.couponCode}</span> : <span className="muted">-</span> },
    { key: 'orderId', header: 'Pickup', render: (t) => t.orderId ? <Link to={`/orders/${t.orderId}`}>{t.orderId}</Link> : <span className="muted">-</span> },
    { key: 'amountPaise', header: 'Bonus', sortable: true, className: 'right', render: (t) => t.amountPaise === undefined ? <span className="muted">-</span> : rupees(t.amountPaise) },
  ];
  return (
    <Modal title={`Transactions of ${customer.name}`} onClose={onClose}>
      <DataTable name={`customer-tx-${customer.id}`} columns={cols} fetch={(p) => repo.customers.transactions(customer.id, p)} searchPlaceholder="Search coupon or pickup"
        filters={[{ key: 'kind', label: 'Type', options: Object.keys(CTX_LABEL), labels: CTX_LABEL }]} empty="No coupons used yet." />
      <div className="actions"><button className="btn" onClick={onClose}>Close</button></div>
    </Modal>
  );
}

export function PaymentsPage() {
  const { can } = useAuth();
  const [refund, setRefund] = useState<Payment | null>(null);
  const [tick, setTick] = useState(0);
  const [invoice, setInvoice] = useState<string | null>(null);
  const plans = useQuery({ queryKey: ['payment-plan-names'], queryFn: () => repo.payments.planNames() });
  const cols: Column<Payment>[] = [
    { key: 'id', header: 'Payment', render: (p) => <span className="mono">{p.id}</span> },
    { key: 'vendor', header: 'Vendor', render: (p) => p.vendor },
    { key: 'plan', header: 'Plan', render: (p) => p.plan },
    { key: 'amountPaise', header: 'Amount', sortable: true, className: 'right', render: (p) => <>{rupees(p.amountPaise)}<div className="muted small">GST {rupees(p.gstPaise)}</div></> },
    { key: 'status', header: 'Status', render: (p) => <><Badge tone={p.status === 'Captured' ? 'good' : p.status === 'Failed' ? 'bad' : 'mute'}>{p.status}</Badge>{p.method.includes('(test)') && <> <Badge tone="warn">Test</Badge></>}</> },
    { key: 'invoice', header: 'Invoice', render: (p) => p.invoice
      ? <button className="btn sm ghost mono" aria-label={`View invoice ${p.invoice}`} onClick={() => setInvoice(p.id)}>{p.invoice}</button> : <span className="muted">-</span> },
    { key: 'at', header: 'Date', sortable: true, render: (p) => <span className="muted small">{when(p.at)}</span> },
    { key: 'act', header: '', className: 'right', render: (p) => can('payments.refund') && p.status === 'Captured'
      ? <button className="btn sm" onClick={(e) => { e.stopPropagation(); setRefund(p); }}>Refund</button> : null },
  ];
  return (
    <>
      <PageHead title="Payments and invoices" sub="Vendor fee payments only. Scrapwale never handles the scrap payment." />
      <DataTable name="payments" refreshKey={tick} columns={cols} fetch={(p) => repo.payments.list(p)} searchPlaceholder="Search vendor, payment or invoice"
        filters={[{ key: 'status', label: 'Status', options: ['Captured', 'Failed', 'Refunded'] }, { key: 'plan', label: 'Plan', options: plans.data ?? [] }]} dateRange />
      {invoice && <InvoiceModal paymentId={invoice} onClose={() => setInvoice(null)} />}
      {refund && <ConfirmDialog title={`Refund ${rupees(refund.amountPaise)} to ${refund.vendor}?`} danger confirmLabel="Refund" reasonLabel="Reason (kept in the audit log)" reasonRequired
        onConfirm={async (r) => { await repo.payments.refund(refund.id, r); setTick((t) => t + 1); }} onClose={() => setRefund(null)} />}
    </>
  );
}

export function InvoiceModal({ paymentId, onClose }: { paymentId: string; onClose(): void }) {
  const { data, error } = useQuery({ queryKey: ['invoice', paymentId], queryFn: () => repo.payments.invoice(paymentId) });
  const p = data?.payment, v = data?.vendor;
  const base = p ? p.amountPaise - p.gstPaise : 0;
  const half = p ? Math.round(p.gstPaise / 2) : 0;
  return (
    <Modal title="Invoice" onClose={onClose}>
      {error ? <ErrorBox error={error} /> : !p ? <div className="muted small">Loading...</div> : (
        <div className="stack small invoice">
          <div className="row"><strong className="mono grow">{p.invoice}</strong><Badge tone={p.status === 'Refunded' ? 'mute' : 'good'}>{p.status === 'Refunded' ? 'Refunded' : 'Paid'}</Badge></div>
          <div className="muted">Date {when(p.at)} · {p.method} · {p.id}</div>
          <div><strong>Billed to</strong><div>{v?.shop ?? p.vendor}{v && <span className="muted"> ({v.id}, {v.city})</span>}</div>
            <div>GSTIN: {v?.gstin ? <span className="mono">{v.gstin}</span> : <span className="muted">not given</span>}</div></div>
          <table>
            <tbody>
              <tr><td>{p.plan === 'Setup fee' ? 'One-time setup fee' : `${p.plan} plan`} (before GST)</td><td className="right">{rupees(base)}</td></tr>
              <tr><td>CGST 9%</td><td className="right">{rupees(half)}</td></tr>
              <tr><td>SGST 9%</td><td className="right">{rupees(p.gstPaise - half)}</td></tr>
              <tr><td><strong>Total</strong></td><td className="right"><strong>{rupees(p.amountPaise)}</strong></td></tr>
            </tbody>
          </table>
          <div className="muted">Sample data. The tax split is shown as CGST and SGST for every vendor until the real GST rules are added.</div>
        </div>
      )}
      <div className="actions no-print">
        <button className="btn" onClick={onClose}>Close</button>
        <button className="btn primary" disabled={!p} onClick={() => window.print()}>Print or save as PDF</button>
      </div>
    </Modal>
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
  const [target, setTarget] = useState<Deletion | null>(null);
  const [tick, setTick] = useState(0);
  const cols: Column<Deletion>[] = [
    { key: 'who', header: 'Person', render: (d) => <>{d.who}<div className="muted small">{d.phone}</div></> },
    { key: 'app', header: 'From', render: (d) => d.app },
    { key: 'reason', header: 'Reason', render: (d) => d.reason || d.note ? <>{d.reason || '—'}{d.note && <div className="muted small">“{d.note}”</div>}</> : <span className="muted small">Not given</span> },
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
        onConfirm={async () => { await repo.deletions.advance(target.id); setTick((t) => t + 1); }} onClose={() => setTarget(null)} />}
    </>
  );
}

export function AuditPage() {
  const opts = useQuery({ queryKey: ['audit-options'], queryFn: () => repo.audit.options() });
  const [exportMsg, setExportMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [exporting, setExporting] = useState(false);
  async function exportCsv(p: ListParams) {
    setExporting(true); setExportMsg(null);
    try {
      const out = await repo.audit.exportCsv({ q: p.q, filters: p.filters });
      const url = URL.createObjectURL(new Blob(['\ufeff' + out.csv], { type: 'text/csv;charset=utf-8' }));
      const a = document.createElement('a'); a.href = url; a.download = out.fileName; a.click(); URL.revokeObjectURL(url);
      setExportMsg({ ok: true, text: `Downloaded ${out.rows} rows. The export is written to this log.` });
    } catch (e) { setExportMsg({ ok: false, text: (e as Error).message }); }
    finally { setExporting(false); }
  }
  const cols: Column<AuditEntry>[] = [
    { key: 'at', header: 'When', render: (a) => <span className="muted small">{when(a.at)}</span> },
    { key: 'actor', header: 'Who', render: (a) => a.actor },
    { key: 'action', header: 'Action', render: (a) => a.action },
    { key: 'target', header: 'Details', render: (a) => a.target },
  ];
  return (
    <>
      <PageHead title="Audit log" sub="Every admin change and KYC file view. Cannot be edited." />
      {exportMsg && <div className={`banner ${exportMsg.ok ? 'ok' : 'err'}`} role="status">{exportMsg.text}</div>}
      <DataTable name="audit" columns={cols} fetch={(p) => repo.audit.list(p)} searchPlaceholder="Search details" dateRange
        filters={[{ key: 'actor', label: 'Who', options: opts.data?.actors ?? [] }, { key: 'action', label: 'Action', options: opts.data?.actions ?? [] }]}
        toolbarExtra={(p) => <button className="btn sm" disabled={exporting} onClick={() => exportCsv(p)}>{exporting ? 'Preparing...' : 'Export CSV'}</button>} />
    </>
  );
}
