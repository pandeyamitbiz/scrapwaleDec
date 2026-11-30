import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { repo } from '../data/repo';
import { useAuth } from '../auth';
import type { Order } from '../data/types';
import { ago, rupees, when } from '../format';
import { DataTable, type Column } from '../components/DataTable';
import { Badge, ConfirmDialog, ErrorBox, Modal, OrderBadge, PageHead, Skeleton } from '../components/ui';

const STATUSES = ['Scheduled', 'Searching', 'Assigned', 'Enroute', 'Arrived', 'Verifying', 'Completed', 'Cancelled', 'NoVendorFound', 'Disputed'];

export function OrdersPage() {
  const nav = useNavigate();
  const cols: Column<Order>[] = [
    { key: 'id', header: 'Order', sortable: true, render: (o) => <span className="mono">{o.id}</span> },
    { key: 'customer', header: 'Customer', sortable: true, render: (o) => <>{o.customer}<div className="muted small">{o.segment}</div></> },
    { key: 'area', header: 'Area', render: (o) => <>{o.area}<div className="muted small">{o.city} · {o.zoneName ?? 'no zone'}</div></> },
    { key: 'status', header: 'Status', render: (o) => <><OrderBadge s={o.status} />{o.handledBy === 'Admin' && ['Searching', 'NoVendorFound', 'Scheduled'].includes(o.status) && <div><Badge tone="bad">Admin to handle</Badge></div>}</> },
    { key: 'vendor', header: 'Vendor', render: (o) => o.vendor ?? <span className="muted">-</span> },
    { key: 'createdAt', header: 'Placed', sortable: true, render: (o) => <span className="muted small">{ago(o.createdAt)}</span> },
    { key: 'amt', header: 'Amount', className: 'right', render: (o) => rupees(o.totalPaise ?? o.estimatePaise) },
  ];
  return (
    <>
      <PageHead title="Orders" sub="Search by order number, customer, vendor or phone" />
      <DataTable name="orders" columns={cols} fetch={(p) => repo.orders.list(p)} onRow={(o) => nav(`/orders/${o.id}`)}
        searchPlaceholder="Search orders"
        filters={[
          { key: 'status', label: 'Status', options: STATUSES },
          { key: 'segment', label: 'Segment', options: ['Household', 'Industry'] },
          { key: 'city', label: 'City', options: repo.catalog.cities() },
          { key: 'handledBy', label: 'Handled by', options: ['Admin', 'Auto'] },
        ]} />
    </>
  );
}

export function OrderDetailPage() {
  const { id = '' } = useParams();
  const { staff, can } = useAuth();
  const qc = useQueryClient();
  const [dlg, setDlg] = useState<'dispatch' | 'cancel' | 'dispute' | 'rates' | null>(null);
  const { data: o, error, isLoading, refetch } = useQuery({ queryKey: ['order', id], queryFn: () => repo.orders.get(id) });
  const actor = staff?.email ?? 'unknown';
  const done = async () => { await qc.invalidateQueries(); };

  if (error) return <ErrorBox error={error} retry={() => refetch()} />;
  if (isLoading || !o) return <Skeleton n={8} />;
  const needsVendor = ['Searching', 'NoVendorFound', 'Scheduled'].includes(o.status);
  const closed = ['Completed', 'Cancelled'].includes(o.status);

  return (
    <>
      <PageHead title={`Order ${o.id}`} sub={`${o.segment} · ${o.area}, ${o.city} · slot: ${o.slot}`}
        actions={<>
          {o.handledBy === 'Admin' && needsVendor && can('orders.dispatch') && <button className="btn" onClick={() => setDlg('rates')}>{o.estimatePaise ? 'Change rates' : 'Set rates'}</button>}
          {needsVendor && can('orders.dispatch') && <button className="btn primary" onClick={() => setDlg('dispatch')}>Send to a vendor</button>}
          {o.status === 'Disputed' && can('orders.disputes') && <button className="btn primary" onClick={() => setDlg('dispute')}>Resolve review</button>}
          {!closed && can('orders.dispatch') && <button className="btn danger" onClick={() => setDlg('cancel')}>Cancel order</button>}
        </>} />
      <p className="small"><Link to="/orders">← All orders</Link></p>

      {o.handledBy === 'Admin' && needsVendor && <div className="banner err" style={{ marginBottom: 16 }}>This pickup is outside every zone, so it was accepted but not sent to vendors. Choose a vendor by hand, agree the rate with the customer, or cancel it. {o.zoneWhy}</div>}
      {o.status === 'NoVendorFound' && <div className="banner err" style={{ marginBottom: 16 }}>No vendor accepted after the last search radius. Send it to a vendor by hand or cancel it.</div>}
      {o.status === 'Disputed' && <div className="banner err" style={{ marginBottom: 16 }}>Customer says: “{o.disputeReason}” Weights are locked until you decide.</div>}

      <div className="grid g2">
        <div className="stack">
          <div className="card">
            <h2>Status</h2>
            <dl className="kv">
              <dt>Status</dt><dd><OrderBadge s={o.status} /></dd>
              <dt>Customer</dt><dd>{o.customer} <span className="muted">· {o.phone}</span></dd>
              <dt>Vendor</dt><dd>{o.vendorId ? <Link to={`/vendors/${o.vendorId}`}>{o.vendor}</Link> : <span className="muted">Not assigned</span>}</dd>
              <dt>Placed</dt><dd>{when(o.createdAt)}</dd>
              <dt>Estimate</dt><dd>{rupees(o.estimatePaise)}</dd>
              <dt>Final total</dt><dd>{rupees(o.totalPaise)} <span className="hint">paid by the vendor to the customer</span></dd>
            </dl>
          </div>
          <div className="card">
            <h2>Why this price</h2>
            <dl className="kv">
              <dt>Zone</dt><dd>{o.zoneName ?? <span className="muted">None</span>}</dd>
              <dt>Rule used</dt><dd>{o.zoneWhy}</dd>
              <dt>Pickup pin</dt><dd className="mono">{o.lat.toFixed(4)}, {o.lng.toFixed(4)}</dd>
              {o.zoneId && <><dt>Price quoted</dt><dd>{when(o.priceQuotedAt)} <span className="hint">{Math.round((+new Date(o.createdAt) - +new Date(o.priceQuotedAt)) / 60000)} min before the order was placed</span></dd></>}
              {o.hubNote && <><dt>Scheduled pickup</dt><dd>{o.hubNote}</dd></>}
            </dl>
            <div className="hint">{o.zoneId ? 'The rates below are the zone prices the customer saw when booking. Later price changes do not touch this order.' : 'No zone price applies. Rates here are set by an admin for this order only.'}</div>
          </div>
          <div className="card">
            <h2>Scrap</h2>
            <table>
              <thead><tr><th>Item</th><th className="right">Est. kg</th><th className="right">Actual kg</th><th className="right">Rate / kg</th><th className="right">Line</th></tr></thead>
              <tbody>
                {o.items.map((it, i) => (
                  <tr key={i}>
                    <td>{it.subtype}<div className="muted small">{it.category}</div></td>
                    <td className="right">{it.estKg}</td><td className="right">{it.actualKg ?? '-'}</td>
                    <td className="right">{it.ratePaise ? rupees(it.ratePaise) : <span className="muted">no zone price</span>}</td><td className="right">{it.ratePaise ? rupees((it.actualKg ?? it.estKg) * it.ratePaise) : '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <div className="card">
          <h2>Timeline</h2>
          <ul className="timeline">
            {[...o.events].reverse().map((e) => (
              <li key={e.id}>
                <div>{e.type}</div>
                <div className="muted small">{e.actor} · {when(e.at)}</div>
                {e.note && <div className="small">“{e.note}”</div>}
              </li>
            ))}
          </ul>
        </div>
      </div>

      {dlg === 'dispatch' && <DispatchDialog order={o} actor={actor} onDone={done} onClose={() => setDlg(null)} />}
      {dlg === 'rates' && <RatesDialog order={o} actor={actor} onDone={done} onClose={() => setDlg(null)} />}
      {dlg === 'cancel' && (
        <ConfirmDialog title="Cancel this order?" danger confirmLabel="Cancel order" reasonLabel="Reason (the customer may be told)" reasonRequired
          body="This stops the search and cannot be undone." onConfirm={async (r) => { await repo.orders.cancel(o.id, r, actor); await done(); }} onClose={() => setDlg(null)} />
      )}
      {dlg === 'dispute' && <DisputeDialog id={o.id} actor={actor} onDone={done} onClose={() => setDlg(null)} />}
    </>
  );
}

function RatesDialog({ order, actor, onDone, onClose }: { order: Order; actor: string; onDone(): Promise<void>; onClose(): void }) {
  const [vals, setVals] = useState(order.items.map((it) => (it.ratePaise ? String(it.ratePaise / 100) : '')));
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');
  async function go() {
    const nums = vals.map(Number);
    if (vals.some((v, i) => v.trim() === '' || !Number.isFinite(nums[i]) || nums[i] <= 0)) { setErr('Every item needs a rate more than 0.'); return; }
    try { await repo.orders.setRates(order.id, nums.map((n) => Math.round(n * 100)), note, actor); await onDone(); onClose(); }
    catch (e) { setErr((e as Error).message); }
  }
  return (
    <Modal title="Set rates for this order" onClose={onClose}>
      <div className="hint">This pickup is outside every zone, so there is no zone price. Set the rate per kg for each item. It is saved on this order only and is not added to any zone.</div>
      {order.items.map((it, i) => (
        <div className="field" key={i}><label htmlFor={`r${i}`}>{it.subtype}, ₹ per kg ({it.estKg} kg est.)</label>
          <input id={`r${i}`} className="input" inputMode="decimal" value={vals[i]} onChange={(e) => setVals(vals.map((v, j) => (j === i ? e.target.value : v)))} /></div>
      ))}
      <div className="field"><label htmlFor="rn">How was this rate agreed? (kept in the order timeline)</label>
        <textarea id="rn" className="input" value={note} onChange={(e) => setNote(e.target.value)} /></div>
      {err && <div className="banner err" role="alert">{err}</div>}
      <div className="actions"><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" onClick={go}>Save rates</button></div>
    </Modal>
  );
}

function DispatchDialog({ order, actor, onDone, onClose }: { order: Order; actor: string; onDone(): Promise<void>; onClose(): void }) {
  const { data, error } = useQuery({ queryKey: ['eligible', order.id], queryFn: () => repo.orders.eligibleVendors(order.id) });
  const [pick, setPick] = useState('');
  const m = useMutation({ mutationFn: () => repo.orders.dispatch(order.id, pick, actor), onSuccess: async () => { await onDone(); onClose(); } });
  return (
    <Modal title="Send to a vendor" onClose={onClose}>
      <div className="hint">Only approved vendors with an active subscription (trial counts), in {order.city}, serving {order.segment}, are listed. Nearest first.</div>
      {error ? <ErrorBox error={error} /> : !data ? <Skeleton n={3} /> : data.length === 0 ? <div className="banner info">No eligible vendor in {order.city}. Try widening the vendor's service area or call a vendor.</div> : (
        <div className="stack" style={{ maxHeight: 280, overflow: 'auto', gap: 4 }} role="radiogroup" aria-label="Vendors">
          {data.map((v) => (
            <label key={v.id} className="row card" style={{ padding: 8, cursor: 'pointer', borderColor: pick === v.id ? 'var(--color-primary)' : undefined }}>
              <input type="radio" name="v" checked={pick === v.id} onChange={() => setPick(v.id)} />
              <span className="grow">{v.shop}<div className="muted small">{v.owner} · ★ {v.rating} · {v.radiusKm} km</div></span>
              <span className={`badge ${v.online ? 'good' : 'mute'}`}>{v.online ? 'Online' : 'Offline'}</span>
            </label>
          ))}
        </div>
      )}
      {m.error && <div className="banner err" role="alert">{(m.error as Error).message}</div>}
      <div className="actions">
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn primary" disabled={!pick || m.isPending} onClick={() => m.mutate()}>{m.isPending ? 'Sending...' : 'Send order'}</button>
      </div>
    </Modal>
  );
}

function DisputeDialog({ id, actor, onDone, onClose }: { id: string; actor: string; onDone(): Promise<void>; onClose(): void }) {
  const [outcome, setOutcome] = useState<'Accept vendor weights' | 'Accept customer claim'>('Accept vendor weights');
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');
  return (
    <Modal title="Resolve review" onClose={onClose}>
      <div className="field"><label htmlFor="o">Decision</label>
        <select id="o" className="input" value={outcome} onChange={(e) => setOutcome(e.target.value as typeof outcome)}>
          <option>Accept vendor weights</option><option>Accept customer claim</option>
        </select></div>
      <div className="field"><label htmlFor="n">Note (kept in the order timeline)</label>
        <textarea id="n" className="input" value={note} onChange={(e) => setNote(e.target.value)} /></div>
      {err && <div className="banner err" role="alert">{err}</div>}
      <div className="actions">
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn primary" onClick={async () => {
          if (!note.trim()) { setErr('Write a short note first.'); return; }
          try { await repo.orders.resolveDispute(id, outcome, note.trim(), actor); await onDone(); onClose(); } catch (e) { setErr((e as Error).message); }
        }}>Mark resolved</button>
      </div>
    </Modal>
  );
}
