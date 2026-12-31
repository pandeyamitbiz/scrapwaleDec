import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { repo } from '../data/repo';
import { useAuth } from '../auth';
import { unitShort } from '../data/types';
import type { CorrectedLine, DisputeOutcome, EligibleVendor, Order, OrderAssignment, PickupPhoto, ProofFix } from '../data/types';
import { ago, rupees, when } from '../format';
import { DataTable, type Column } from '../components/DataTable';
import { Badge, ConfirmDialog, ErrorBox, Modal, OrderBadge, PageHead, Skeleton } from '../components/ui';

const STATUSES = ['Scheduled', 'Searching', 'Assigned', 'Enroute', 'Arrived', 'Verifying', 'Completed', 'Cancelled', 'NoVendorFound', 'Disputed'];

export function OrdersPage() {
  const nav = useNavigate();
  const cols: Column<Order>[] = [
    { key: 'id', header: 'Order', sortable: true, render: (o) => <span className="mono">{o.id}</span> },
    { key: 'customer', header: 'Customer', sortable: true, render: (o) => <>{o.customer}<div className="muted small">{o.phone} · {o.segment}</div></> },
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
        searchPlaceholder="Customer mobile, name, order ID or area"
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
  const { can } = useAuth();
  const qc = useQueryClient();
  const [dlg, setDlg] = useState<'dispatch' | 'cancel' | 'dispute' | 'rates' | null>(null);
  const [removing, setRemoving] = useState<OrderAssignment | null>(null);
  const [busy, setBusy] = useState(false);
  const [rmsg, setRmsg] = useState<{ ok: boolean; text: string } | null>(null);
  const { data: o, error, isLoading, refetch } = useQuery({ queryKey: ['order', id], queryFn: () => repo.orders.get(id) });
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
          {needsVendor && can('orders.dispatch') && <button className="btn" disabled={busy} onClick={async () => { setBusy(true); setRmsg(null); try { const r = await repo.orders.rematch(o.id); await done(); setRmsg({ ok: true, text: `Matching ran again: ${r.offered} offer(s) sent${r.unassigned.length ? `, ${r.unassigned.length} item(s) still have no vendor` : ''}.` }); } catch (e) { setRmsg({ ok: false, text: (e as Error).message }); } finally { setBusy(false); } }}>Run matching again</button>}
          {needsVendor && can('orders.dispatch') && <button className="btn primary" onClick={() => setDlg('dispatch')}>Send to a vendor</button>}
          {o.status === 'Disputed' && can('orders.disputes') && <button className="btn primary" onClick={() => setDlg('dispute')}>Resolve review</button>}
          {!closed && can('orders.dispatch') && <button className="btn danger" onClick={() => setDlg('cancel')}>Cancel order</button>}
        </>} />
      <p className="small"><Link to="/orders">← All orders</Link></p>

      {o.handledBy === 'Admin' && needsVendor && <div className="banner err" style={{ marginBottom: 16 }}>This pickup has no zone price (its pincode is not in a zone, or an item has no price), so it was accepted but not sent to vendors. Choose a vendor by hand, agree the rate with the customer, or cancel it. {o.zoneWhy}</div>}
      {rmsg && <div className={`banner ${rmsg.ok ? 'info' : 'err'}`} role="status" style={{ marginBottom: 16 }}>{rmsg.text}</div>}
      {o.status === 'NoVendorFound' && o.handledBy !== 'Admin' && <div className="banner err" style={{ marginBottom: 16 }}>No active vendor serving pincode {o.pincode ?? '(none)'} could take this. Send it to a vendor by hand, run matching again after a vendor comes online, or cancel it.</div>}
      {o.needsAdmin && o.status === 'Searching' && o.handledBy !== 'Admin' && <div className="banner err" style={{ marginBottom: 16 }}>Some items have no vendor yet: {o.items.map((it, i) => ({ it, i })).filter(({ i }) => !o.assignments.some((a) => ['Offered', 'Accepted'].includes(a.status) && a.itemIdx.includes(i))).map(({ it }) => it.subtype).join(', ')}. Send them to a vendor by hand.</div>}
      {o.status === 'Disputed' && <div className="banner err" style={{ marginBottom: 16 }}>Customer says: “{o.disputeReason}” Weights are locked until you decide.</div>}

      <div className="grid g2">
        <div className="stack">
          <div className="card">
            <h2>Status</h2>
            <dl className="kv">
              <dt>Status</dt><dd><OrderBadge s={o.status} /></dd>
              <dt>Customer</dt><dd>{o.customer} <span className="muted">· {o.phone}</span></dd>
              <dt>Vendor</dt><dd>{o.vendorId ? <Link to={`/vendors/${o.vendorId}`}>{o.vendor}</Link> : <span className="muted">Not assigned</span>}{o.assignments.filter((a) => a.status === 'Accepted').length > 1 && <span className="hint"> split pickup</span>}</dd>
              <dt>Placed</dt><dd>{when(o.createdAt)}</dd>
              <dt>Estimate</dt><dd>{rupees(o.estimatePaise)}</dd>
              {o.couponCode && <><dt>Customer coupon</dt><dd><span className="mono">{o.couponCode}</span> {o.bonusPaise ? <>bonus {rupees(o.bonusPaise)} <span className="hint">paid by the vendor on top of the scrap money{o.bonusSettled ? '' : ', not final until the pickup is done'}</span></> : <span className="hint">{o.bonusSettled ? 'not earned, the scrap did not meet the coupon' : 'no bonus yet, decided when the scrap is weighed'}</span>}</dd></>}
              {o.charges && (o.charges.pickupPaise + o.charges.otherPaise > 0 ? <>
                <dt>Scrap value</dt><dd>{rupees(o.charges.valuePaise)} <span className="hint">below the minimum of {rupees(o.charges.minOrderPaise)}</span></dd>
                <dt>Pickup charge</dt><dd>− {rupees(o.charges.pickupPaise)} <span className="hint">kept by the vendor</span></dd>
                {o.charges.otherPaise > 0 && <><dt>{o.charges.otherLabel || 'Other charge'}</dt><dd>− {rupees(o.charges.otherPaise)} <span className="hint">kept by the vendor</span></dd></>}
                {o.totalPaise === undefined && <><dt>Customer gets</dt><dd>{rupees(o.charges.valuePaise - o.charges.pickupPaise - o.charges.otherPaise)} <span className="hint">estimate, set after weighing</span></dd></>}
              </> : <><dt>Pickup charge</dt><dd>None <span className="hint">order met the minimum of {rupees(o.charges.minOrderPaise)}</span></dd></>)}
              <dt>Final total</dt><dd>{rupees(o.totalPaise)} <span className="hint">paid by the vendor to the customer</span></dd>
              {(o.cancelReason || o.cancelNote) && <>
                <dt>Cancelled because</dt>
                <dd>{o.cancelReason ?? <span className="muted">No reason given</span>}
                  {o.cancelNote && <div className="small">“{o.cancelNote}”</div>}</dd>
              </>}
              {o.resolution && <>
                <dt>Review decision</dt>
                <dd>{o.resolution.outcome}
                  {o.resolution.outcome === 'Set corrected weights' && o.resolution.totalBeforePaise !== undefined && <span className="hint"> total changed from {rupees(o.resolution.totalBeforePaise)} to {rupees(o.resolution.totalPaise)}</span>}
                  <div className="muted small">{o.resolution.by} · {when(o.resolution.at)}</div>
                  <div className="small">“{o.resolution.note}”</div></dd>
              </>}
            </dl>
          </div>
          <div className="card">
            <h2>Why this price</h2>
            <dl className="kv">
              <dt>Zone</dt><dd>{o.zoneName ?? <span className="muted">None</span>}</dd>
              <dt>Rule used</dt><dd>{o.zoneWhy}</dd>
              <dt>Pincode</dt><dd>{o.pincode ?? <span className="muted">None</span>} <span className="muted mono small">{o.lat.toFixed(4)}, {o.lng.toFixed(4)}</span></dd>
              {o.zoneId && <><dt>Price quoted</dt><dd>{when(o.priceQuotedAt)} <span className="hint">{Math.round((+new Date(o.createdAt) - +new Date(o.priceQuotedAt)) / 60000)} min before the order was placed</span></dd></>}
              {o.hubNote && <><dt>Scheduled pickup</dt><dd>{o.hubNote}</dd></>}
            </dl>
            <div className="hint">{o.zoneId ? 'The rates below are the zone prices the customer saw when booking. Later price changes do not touch this order.' : 'No zone price applies. Rates here are set by an admin for this order only.'}</div>
          </div>
          <div className="card">
            <h2>Scrap</h2>
            <table>
              <thead><tr><th>Item</th><th>Vendor</th><th className="right">Est. qty</th><th className="right">Actual qty</th><th className="right">Rate / unit</th><th className="right">Line</th></tr></thead>
              <tbody>
                {o.items.map((it, i) => (
                  <tr key={i}>
                    <td>{it.subtype}<div className="muted small">{it.category}</div></td>
                    <td className="small">{(() => { const a = o.assignments.find((x) => x.id === it.assignmentId); return a ? <>{a.vendor} <span className={`badge ${a.status === 'Accepted' ? 'good' : 'warn'}`}>{a.status}</span></> : <span className="muted">none yet</span>; })()}</td>
                    <td className="right">{it.estKg} {unitShort(it.unit)}</td><td className="right">{it.actualKg !== undefined ? `${it.actualKg} ${unitShort(it.unit)}` : '-'}</td>
                    <td className="right">{it.ratePaise ? rupees(it.ratePaise) : <span className="muted">no zone price</span>}</td><td className="right">{it.ratePaise ? rupees((it.actualKg ?? it.estKg) * it.ratePaise) : '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <div className="stack">
        <div className="card">
          <h2>Vendors on this order</h2>
          {o.assignments.length === 0 ? <div className="muted small">No vendor has been offered this order yet.</div> : (
            <ul className="timeline">
              {o.assignments.map((a) => (
                <li key={a.id}>
                  <div><Link to={`/vendors/${a.vendorId}`}>{a.vendor}</Link> <span className={`badge ${a.status === 'Accepted' ? 'good' : a.status === 'Offered' ? 'warn' : 'mute'}`}>{a.status}</span> <span className="muted small">{a.source === 'Admin' ? 'sent by admin' : 'matching'}</span></div>
                  <div className="muted small">Items {a.itemIdx.length ? a.itemIdx.map((i) => o.items[i]?.subtype).join(', ') : 'none now'}{a.distanceKm !== undefined && ` · ${a.distanceKm} km from pickup`}{a.status === 'Offered' && a.expiresAt && ` · answer by ${when(a.expiresAt)}`}</div>
                  {['Offered', 'Accepted'].includes(a.status) && ['Searching', 'NoVendorFound', 'Scheduled', 'Assigned'].includes(o.status) && can('orders.dispatch') &&
                    <button className="btn sm" onClick={() => setRemoving(a)}>Remove vendor</button>}
                </li>
              ))}
            </ul>
          )}
        </div>
        <LocationChecks orderId={o.id} />
        <PickupPhotos orderId={o.id} />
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
      </div>

      {removing && <ConfirmDialog title={`Remove ${removing.vendor} from this order?`} danger confirmLabel="Remove vendor" reasonLabel="Reason (kept in the order timeline)" reasonRequired
        body="Their items go back to the pool. Run matching again or send them to another vendor." onConfirm={async (r) => { await repo.orders.unassign(removing.id, r); await done(); }} onClose={() => setRemoving(null)} />}
      {dlg === 'dispatch' && <DispatchDialog order={o} onDone={done} onClose={() => setDlg(null)} />}
      {dlg === 'rates' && <RatesDialog order={o} onDone={done} onClose={() => setDlg(null)} />}
      {dlg === 'cancel' && (
        <ConfirmDialog title="Cancel this order?" danger confirmLabel="Cancel order" reasonLabel="Reason (the customer may be told)" reasonRequired
          body="This stops the search and cannot be undone." onConfirm={async (r) => { await repo.orders.cancel(o.id, r); await done(); }} onClose={() => setDlg(null)} />
      )}
      {dlg === 'dispute' && <DisputeDialog order={o} onDone={done} onClose={() => setDlg(null)} />}
    </>
  );
}

/** Thumbnails of what the vendor photographed; a click shows one large. */
function PickupPhotos({ orderId }: { orderId: string }) {
  const [big, setBig] = useState<{ url: string; vendor: string } | null>(null);
  const { data, error, refetch } = useQuery({ queryKey: ['photos', orderId], queryFn: () => repo.orders.photos(orderId) });
  return (
    <div className="card">
      <h2>Pickup photos</h2>
      {error ? <ErrorBox error={error} retry={() => refetch()} />
        : !data ? <Skeleton n={2} />
        : data.length === 0 ? <div className="muted small">No photos yet. The vendor adds them when weighing the scrap.</div>
        : <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>{data.map((p) => (
          <div key={p.id} style={{ width: 120 }}>
            <Thumb orderId={orderId} photo={p} onOpen={setBig} />
            <Stamp photo={p} />
          </div>))}</div>}
      {big && <Modal title={`Photo from ${big.vendor}`} onClose={() => setBig(null)}><img src={big.url} alt={`Scrap photographed by ${big.vendor}`} style={{ maxWidth: '100%', maxHeight: '70vh' }} /></Modal>}
    </div>
  );
}

const mapLink = (lat: number, lng: number) => `https://www.google.com/maps?q=${lat},${lng}`;
const metres = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${m} m`);

/** The time and place stamped on a photo by the phone, with how far it was from the customer's address. */
function Stamp({ photo }: { photo: PickupPhoto }) {
  if (photo.lat == null || photo.lng == null) return <div className="muted small">No location saved</div>;
  return (
    <div className="small">
      <div>{when(photo.capturedAt ?? photo.uploadedAt)}</div>
      <div className="muted">{photo.distanceM != null ? `${metres(photo.distanceM)} from address` : 'Distance unknown'}</div>
      <a href={mapLink(photo.lat, photo.lng)} target="_blank" rel="noreferrer">{photo.lat.toFixed(5)}, {photo.lng.toFixed(5)}</a>
    </div>
  );
}

function FixRow({ label, fix, allowedM }: { label: string; fix: ProofFix | null; allowedM: number }) {
  if (!fix) return <tr><td>{label}</td><td colSpan={3} className="muted">Not recorded yet</td></tr>;
  const ok = fix.distanceM != null && fix.distanceM - (fix.accuracyM ?? 0) <= allowedM;
  return (
    <tr>
      <td>{label}</td><td>{when(fix.at)}</td>
      <td>{fix.distanceM == null ? <span className="muted">No pin to compare</span> : <><Badge tone={ok ? 'good' : 'warn'}>{ok ? 'At address' : 'Away from address'}</Badge> {metres(fix.distanceM)}</>}</td>
      <td><a href={mapLink(fix.lat, fix.lng)} target="_blank" rel="noreferrer">Map</a>{fix.accuracyM != null && <span className="muted small"> ±{Math.round(fix.accuracyM)} m</span>}</td>
    </tr>
  );
}

/** Where the vendor's phone was when they tapped Reached and Paid. */
function LocationChecks({ orderId }: { orderId: string }) {
  const { data, error, refetch } = useQuery({ queryKey: ['proof', orderId], queryFn: () => repo.orders.proof(orderId) });
  return (
    <div className="card">
      <h2>Location checks</h2>
      {error ? <ErrorBox error={error} retry={() => refetch()} />
        : !data ? <Skeleton n={2} />
        : data.trips.length === 0 ? <div className="muted small">No vendor has started this pickup yet.</div>
        : data.trips.map((t, i) => (
          <div key={i} style={{ marginBottom: 8 }}>
            <div><strong>{t.vendor}</strong> <span className="muted small">allowed within {metres(data.allowedM)}</span></div>
            <table className="table"><tbody>
              <FixRow label="Reached" fix={t.reached} allowedM={data.allowedM} />
              <FixRow label="Paid" fix={t.paid} allowedM={data.allowedM} />
            </tbody></table>
          </div>))}
    </div>
  );
}

function Thumb({ orderId, photo, onOpen }: { orderId: string; photo: PickupPhoto; onOpen(p: { url: string; vendor: string }): void }) {
  const { data, error } = useQuery({ queryKey: ['photo', orderId, photo.id], queryFn: () => repo.orders.openPhoto(orderId, photo.id), staleTime: Infinity });
  const label = `${photo.vendor}, ${when(photo.uploadedAt)}`;
  if (error) return <span className="muted small">A photo could not be loaded.</span>;
  if (!data) return <span className="muted small">Loading…</span>;
  return (
    <button type="button" title={label} onClick={() => onOpen({ url: data.url, vendor: photo.vendor })} style={{ padding: 0, border: 0, background: 'none', cursor: 'pointer' }}>
      <img src={data.url} alt={`Open photo: ${label}`} style={{ width: 96, height: 96, objectFit: 'cover', borderRadius: 8, display: 'block' }} />
    </button>
  );
}

function RatesDialog({ order, onDone, onClose }: { order: Order; onDone(): Promise<void>; onClose(): void }) {
  const [vals, setVals] = useState(order.items.map((it) => (it.ratePaise ? String(it.ratePaise / 100) : '')));
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');
  async function go() {
    const nums = vals.map(Number);
    if (vals.some((v, i) => v.trim() === '' || !Number.isFinite(nums[i]) || nums[i] <= 0)) { setErr('Every item needs a rate more than 0.'); return; }
    try { await repo.orders.setRates(order.id, nums.map((n) => Math.round(n * 100)), note); await onDone(); onClose(); }
    catch (e) { setErr((e as Error).message); }
  }
  return (
    <Modal title="Set rates for this order" onClose={onClose}>
      <div className="hint">This pickup is outside every zone, so there is no zone price. Set the rate per unit for each item. It is saved on this order only and is not added to any zone.</div>
      {order.items.map((it, i) => (
        <div className="field" key={i}><label htmlFor={`r${i}`}>{it.subtype}, ₹ per {unitShort(it.unit)} ({it.estKg} {unitShort(it.unit)} est.)</label>
          <input id={`r${i}`} className="input" inputMode="decimal" value={vals[i]} onChange={(e) => setVals(vals.map((v, j) => (j === i ? e.target.value : v)))} /></div>
      ))}
      <div className="field"><label htmlFor="rn">How was this rate agreed? (kept in the order timeline)</label>
        <textarea id="rn" className="input" value={note} onChange={(e) => setNote(e.target.value)} /></div>
      {err && <div className="banner err" role="alert">{err}</div>}
      <div className="actions"><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" onClick={go}>Save rates</button></div>
    </Modal>
  );
}

function DispatchDialog({ order, onDone, onClose }: { order: Order; onDone(): Promise<void>; onClose(): void }) {
  const { data, error } = useQuery({ queryKey: ['eligible', order.id], queryFn: () => repo.orders.eligibleVendors(order.id) });
  const [pick, setPick] = useState('');
  const [items, setItems] = useState<number[]>([]);
  const picked = data?.find((v) => v.id === pick);
  const choose = (v: EligibleVendor) => { setPick(v.id); setItems(v.coversIdx); };
  const m = useMutation({ mutationFn: () => repo.orders.assign(order.id, pick, items), onSuccess: async () => { await onDone(); onClose(); } });
  const open = order.items.map((_, i) => i).filter((i) => !order.assignments.some((a) => a.status === 'Accepted' && a.itemIdx.includes(i)));
  return (
    <Modal title="Send to a vendor" onClose={onClose}>
      <div className="hint">Listed: approved, not suspended, plan can take orders (trial and grace count), accepts {order.segment}, and buys at least one item still waiting. Nearest shop first, in any city; you can pick one outside the match radius. If nobody buys everything, send some items to one vendor, then the rest to another.</div>
      {error ? <ErrorBox error={error} /> : !data ? <Skeleton n={3} /> : data.length === 0 ? <div className="banner info">No vendor can take these items right now.</div> : (
        <div className="stack" style={{ maxHeight: 280, overflow: 'auto', gap: 4 }} role="radiogroup" aria-label="Vendors">
          {data.map((v) => (
            <label key={v.id} className="row card" style={{ padding: 8, cursor: 'pointer', borderColor: pick === v.id ? 'var(--color-primary)' : undefined }}>
              <input type="radio" name="v" checked={pick === v.id} onChange={() => choose(v)} />
              <span className="grow">{v.shop}<div className="muted small">{v.owner} · ★ {v.rating} · {v.city} · {v.distanceKm.toFixed(1)} km away{!v.inRadius && ' (outside the match radius)'}{v.locApprox && ' (shop not pinned, rough)'} · {v.coversAll ? 'buys all items' : `buys ${v.coversIdx.length} of ${open.length} items`}</div></span>
              <span className={`badge ${v.online ? 'good' : 'mute'}`}>{v.online ? 'Online' : 'Offline'}</span>
            </label>
          ))}
        </div>
      )}
      {picked && (
        <div className="field"><label>Items to send to {picked.shop}</label>
          {open.map((i) => (
            <label key={i} className="row small"><input type="checkbox" disabled={!picked.coversIdx.includes(i)} checked={items.includes(i)}
              onChange={(e) => setItems(e.target.checked ? [...items, i].sort() : items.filter((x) => x !== i))} /> {order.items[i].subtype} ({order.items[i].estKg} {unitShort(order.items[i].unit)}){!picked.coversIdx.includes(i) && <span className="muted"> not bought by this vendor</span>}</label>
          ))}
        </div>
      )}
      {picked && !picked.online && <div className="banner info" role="status">{picked.shop} is offline, so they may not see this order right away. You can still send it, then call them.</div>}
      {m.error && <div className="banner err" role="alert">{(m.error as Error).message}</div>}
      <div className="actions">
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn primary" disabled={!pick || !items.length || m.isPending} onClick={() => m.mutate()}>{m.isPending ? 'Sending...' : 'Send order'}</button>
      </div>
    </Modal>
  );
}

function DisputeDialog({ order, onDone, onClose }: { order: Order; onDone(): Promise<void>; onClose(): void }) {
  const [outcome, setOutcome] = useState<DisputeOutcome>('Accept vendor weights');
  const [kg, setKg] = useState(order.items.map((it) => String(it.actualKg ?? it.estKg)));
  const [rate, setRate] = useState(order.items.map((it) => String(it.ratePaise / 100)));
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const correcting = outcome === 'Set corrected weights';
  const lines: CorrectedLine[] = order.items.map((_, i) => ({ actualKg: Number(kg[i]), ratePaise: Math.round(Number(rate[i]) * 100) }));
  const linesOk = lines.every((l) => Number.isFinite(l.actualKg) && l.actualKg > 0 && Number.isFinite(l.ratePaise) && l.ratePaise > 0);
  const newTotal = linesOk ? lines.reduce((a, l) => a + Math.round(l.actualKg * l.ratePaise), 0) : undefined;
  const set = (arr: string[], fn: (v: string[]) => void, i: number, v: string) => fn(arr.map((x, j) => (j === i ? v : x)));
  async function go() {
    if (!note.trim()) { setErr('Write a short note first.'); return; }
    if (correcting && !linesOk) { setErr('Every item needs a weight and a rate more than 0.'); return; }
    setBusy(true); setErr('');
    try { await repo.orders.resolveDispute(order.id, outcome, note.trim(), correcting ? lines : undefined); await onDone(); onClose(); }
    catch (e) { setErr((e as Error).message); setBusy(false); }
  }
  return (
    <Modal title="Resolve review" onClose={onClose}>
      <div className="field"><label htmlFor="o">Decision</label>
        <select id="o" className="input" value={outcome} onChange={(e) => setOutcome(e.target.value as DisputeOutcome)}>
          <option>Accept vendor weights</option><option>Accept customer claim</option><option>Set corrected weights</option>
        </select></div>
      {correcting ? (
        <div className="field">
          <table>
            <thead><tr><th>Item</th><th className="right">Vendor qty</th><th className="right">Correct qty</th><th className="right">Rate ₹/unit</th><th className="right">Line</th></tr></thead>
            <tbody>
              {order.items.map((it, i) => (
                <tr key={i}>
                  <td>{it.subtype}</td>
                  <td className="right">{it.actualKg ?? '-'}</td>
                  <td className="right"><input aria-label={`Correct kg for ${it.subtype}`} className="input" style={{ width: 72 }} inputMode="decimal" value={kg[i]} onChange={(e) => set(kg, setKg, i, e.target.value)} /></td>
                  <td className="right"><input aria-label={`Rate per kg for ${it.subtype}`} className="input" style={{ width: 72 }} inputMode="decimal" value={rate[i]} onChange={(e) => set(rate, setRate, i, e.target.value)} /></td>
                  <td className="right">{linesOk ? rupees(Math.round(lines[i].actualKg * lines[i].ratePaise)) : '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="hint">New {order.charges ? 'scrap value' : 'total'}: <strong>{newTotal !== undefined ? rupees(newTotal) : '-'}</strong> (total was {rupees(order.totalPaise)}).{order.charges && ` If this is below ${rupees(order.charges.minOrderPaise)}, the pickup charge is taken off it.`} The order is completed with these lines and this total.</div>
        </div>
      ) : (
        <div className="hint">The order is completed as it stands, with a total of {rupees(order.totalPaise)}. To change a weight or rate, choose “Set corrected weights”.</div>
      )}
      <div className="field"><label htmlFor="n">Note (kept in the order timeline)</label>
        <textarea id="n" className="input" value={note} onChange={(e) => setNote(e.target.value)} /></div>
      {err && <div className="banner err" role="alert">{err}</div>}
      <div className="actions">
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn primary" disabled={busy} onClick={go}>{busy ? 'Saving...' : 'Mark resolved'}</button>
      </div>
    </Modal>
  );
}
