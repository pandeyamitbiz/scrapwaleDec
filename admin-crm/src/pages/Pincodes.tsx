import { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { repo } from '../data/repo';
import type { Pincode, Zone, ZoneResolution } from '../data/types';
import { DataTable, type Column } from '../components/DataTable';
import { Badge, ConfirmDialog, ErrorBox, Modal, PageHead, Skeleton } from '../components/ui';
import { SubBadge } from '../components/ui';
import { ZonePincodesDialog } from './Library';

const slug = (s: string) => s.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** Pincodes are the service unit. A zone is a price group: every pincode in it gets the same prices. */
export function PincodesPage() {
  const qc = useQueryClient();
  const [zoneEdit, setZoneEdit] = useState<Zone | null>(null);
  const [zonePins, setZonePins] = useState<Zone | null>(null);
  const [pinEdit, setPinEdit] = useState<Pincode | null>(null);
  const [zoneDel, setZoneDel] = useState<Zone | null>(null);
  const [pinDel, setPinDel] = useState<Pincode | null>(null);
  const [importing, setImporting] = useState(false);
  const [tick, setTick] = useState(0);
  const zones = useQuery({ queryKey: ['zones'], queryFn: () => repo.zones.list() });
  const prices = useQuery({ queryKey: ['prices'], queryFn: () => repo.catalog.prices() });
  const refresh = async () => { setTick((t) => t + 1); await qc.invalidateQueries(); };
  if (zones.error) return <ErrorBox error={zones.error} retry={() => zones.refetch()} />;
  if (!zones.data) return <Skeleton n={8} />;
  const Z = zones.data;
  const priced = (z: Zone) => Object.keys(prices.data ?? {}).filter((k) => k.split('|')[1] === z.id).length;
  const zoneName = (id: string) => Z.find((z) => z.id === id)?.name ?? id;

  type Row = Pincode & { id: string };
  const cols: Column<Row>[] = [
    { key: 'pincode', header: 'Pincode', sortable: true, render: (p) => <span className="mono">{p.pincode}</span> },
    { key: 'area', header: 'Area', sortable: true, render: (p) => p.area },
    { key: 'city', header: 'City', sortable: true, render: (p) => p.city },
    { key: 'zone', header: 'Zone (prices)', render: (p) => zoneName(p.zoneId) },
    { key: 'centre', header: 'Centre', render: (p) => <span className="muted small mono">{p.lat.toFixed(3)}, {p.lng.toFixed(3)}</span> },
    { key: 'active', header: 'Status', render: (p) => <Badge tone={p.active ? 'good' : 'mute'}>{p.active ? 'Active' : 'Inactive'}</Badge> },
    { key: 'edit', header: '', className: 'right', render: (p) => <><button className="btn sm" onClick={(e) => { e.stopPropagation(); setPinEdit(p); }}>Edit</button> <button className="btn sm danger" onClick={(e) => { e.stopPropagation(); setPinDel(p); }}>Delete</button></> },
  ];

  return (
    <>
      <PageHead title="Pincodes and zones" sub="Service areas are pincodes. A zone groups pincodes that share the same prices; add them from the pincode library of the city's district."
        actions={<>
          <button className="btn" onClick={() => setImporting(true)}>Import CSV</button>
          <button className="btn" onClick={() => setZoneEdit({ id: '', city: repo.catalog.cities()[0] ?? '', name: '', active: true })}>New zone</button>
          <button className="btn primary" onClick={() => setPinEdit({ pincode: '', city: repo.catalog.cities()[0] ?? '', area: '', lat: 0, lng: 0, zoneId: Z[0]?.id ?? '', active: true })}>New pincode</button>
        </>} />
      <Checker />
      <h2 style={{ margin: '20px 0 8px' }}>Zones</h2>
      <div className="tablewrap">
        <table>
          <thead><tr><th>Zone</th><th>City</th><th className="right">Pincodes</th><th className="right">Prices set</th><th>Status</th><th /></tr></thead>
          <tbody>
            {Z.map((z) => (
              <tr key={z.id}>
                <td>{z.name}</td><td>{z.city}</td><td className="right">{z.pincodeCount}</td><td className="right">{prices.data ? priced(z) : '-'}</td>
                <td><Badge tone={z.active ? 'good' : 'mute'}>{z.active ? 'Active' : 'Inactive'}</Badge></td>
                <td className="right"><button className="btn sm" onClick={() => setZonePins(z)}>Add pincodes</button> <button className="btn sm" onClick={() => setZoneEdit(z)}>Edit</button> <button className="btn sm danger" onClick={() => setZoneDel(z)}>Delete</button></td>
              </tr>
            ))}
            {Z.length === 0 && <tr><td colSpan={6} className="empty">No zones yet. Add a zone, then add pincodes to it.</td></tr>}
          </tbody>
        </table>
      </div>
      <h2 style={{ margin: '20px 0 8px' }}>Pincodes</h2>
      <DataTable name="pincodes" refreshKey={tick} columns={cols} fetch={(p) => repo.pincodes.list(p).then((r) => ({ total: r.total, rows: r.rows.map((x): Row => ({ ...x, id: x.pincode })) }))} searchPlaceholder="Search pincode or area"
        filters={[{ key: 'city', label: 'City', options: repo.catalog.cities() }, { key: 'zoneId', label: 'Zone', options: Z.map((z) => z.id), labels: Object.fromEntries([['', 'Zone: all'], ...Z.map((z) => [z.id, `${z.city} / ${z.name}`])]) }]} />
      {zonePins && <ZonePincodesDialog zone={zonePins} onClose={() => setZonePins(null)} onDone={refresh} />}
      {zoneEdit && <ZoneDialog zone={zoneEdit} zones={Z} onClose={() => setZoneEdit(null)} onDone={refresh} />}
      {pinEdit && <PincodeDialog pin={pinEdit} zones={Z} onClose={() => setPinEdit(null)} onDone={refresh} />}
      {zoneDel && <DeleteZoneDialog zone={zoneDel} zones={Z} onClose={() => setZoneDel(null)} onDone={refresh} />}
      {pinDel && <ConfirmDialog title={`Delete ${pinDel.pincode} ${pinDel.area}?`} danger confirmLabel="Delete pincode"
        body={<>It leaves zone {zoneName(pinDel.zoneId)} and every vendor's pincode list. While {pinDel.city} is active, orders from {pinDel.pincode} still come in, at the city's lowest price. It stays in the pincode library, so you can add it again.</>}
        onConfirm={async () => { await repo.pincodes.delete(pinDel.pincode); await refresh(); }} onClose={() => setPinDel(null)} />}
      {importing && <ImportDialog onClose={() => setImporting(false)} onDone={refresh} />}
    </>
  );
}

/** Deleting a zone asks what happens to its pincodes: move to another zone of the city, or delete with it. */
function DeleteZoneDialog({ zone, zones, onClose, onDone }: { zone: Zone; zones: Zone[]; onClose(): void; onDone(): Promise<void> }) {
  const others = zones.filter((z) => z.city === zone.city && z.id !== zone.id);
  const n = zone.pincodeCount ?? 0;
  const [to, setTo] = useState(n ? others[0]?.id ?? '' : '');
  return (
    <ConfirmDialog title={`Delete zone ${zone.name}?`} danger confirmLabel="Delete zone" onClose={onClose}
      body={<>
        <p>The zone and its prices are deleted for good. It is refused while a pickup in it is still open.</p>
        {n > 0 && <div className="field"><label htmlFor="zdel">Its {n} pincode{n === 1 ? '' : 's'}</label>
          <select id="zdel" className="input" value={to} onChange={(e) => setTo(e.target.value)}>
            {others.map((z) => <option key={z.id} value={z.id}>Move to {z.name}</option>)}
            <option value="">Delete with the zone</option></select></div>}
      </>}
      onConfirm={async () => { await repo.zones.delete(zone.id, to || null); await onDone(); }} />
  );
}

/** Type a pincode and see its zone and which vendors are in range. */
function Checker() {
  const [pin, setPin] = useState('');
  const [res, setRes] = useState<ZoneResolution | null>(null);
  const [err, setErr] = useState('');
  async function go() { setErr(''); setRes(null); try { setRes(await repo.pincodes.resolve(pin.trim())); } catch (e) { setErr((e as Error).message); } }
  return (
    <div className="card" style={{ marginTop: 16 }}>
      <h2>Try a pincode</h2>
      <div className="row">
        <input className="input" style={{ width: 160 }} inputMode="numeric" maxLength={6} placeholder="e.g. 110085" aria-label="Pincode to try" value={pin}
          onChange={(e) => setPin(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && go()} />
        <button className="btn" onClick={go} disabled={pin.trim().length !== 6}>Check</button>
      </div>
      {err && <div className="banner err" role="alert" style={{ marginTop: 8 }}>{err}</div>}
      {res && (
        <div style={{ marginTop: 8 }}>
          <div className={`banner ${res.zone && res.pincode?.active ? 'info' : 'err'}`}>{res.why}</div>
          {res.zone && <>
            <div className="small" style={{ margin: '8px 0 4px' }}>Vendors in range of the middle of this pincode (approved, plan can take orders), nearest first. A real order is measured from the customer's map pin:</div>
            {res.vendors.length === 0 ? <div className="muted small">None. An order from here would go to an admin.</div> : (
              <table><tbody>{res.vendors.map(({ vendor: v, km }) => (
                <tr key={v.id}><td>{v.shop}<div className="muted small">{v.owner} · {v.categories.join(', ')}</div></td><td>{km} km</td><td><SubBadge s={v.sub} /></td><td><Badge tone={v.online ? 'good' : 'mute'}>{v.online ? 'Online' : 'Offline'}</Badge></td></tr>
              ))}</tbody></table>
            )}
            <div className="hint">The customer's quote is held for {res.holdMin} minutes.</div>
          </>}
        </div>
      )}
    </div>
  );
}

function ZoneDialog({ zone, zones, onClose, onDone }: { zone: Zone; zones: Zone[]; onClose(): void; onDone(): Promise<void> }) {
  const isNew = zone.id === '';
  const [z, setZ] = useState(zone);
  const [copy, setCopy] = useState('');
  const [err, setErr] = useState('');
  async function go() {
    const name = z.name.trim();
    try { await repo.zones.save({ ...z, id: isNew ? slug(`${z.city}-${name}`) : z.id, name }, isNew && copy ? copy : undefined); await onDone(); onClose(); }
    catch (e) { setErr((e as Error).message); }
  }
  return (
    <Modal title={isNew ? 'New zone' : `Edit ${zone.name}`} onClose={onClose}>
      <div className="row">
        <div className="field grow"><label htmlFor="zn">Name</label><input id="zn" className="input" value={z.name} onChange={(e) => setZ({ ...z, name: e.target.value })} autoFocus /></div>
        <div className="field grow"><label htmlFor="zc">City</label>
          <select id="zc" className="input" value={z.city} disabled={!isNew} onChange={(e) => setZ({ ...z, city: e.target.value })}>{repo.catalog.cities().map((c) => <option key={c}>{c}</option>)}</select></div>
      </div>
      {isNew && (
        <div className="field"><label htmlFor="zcp">Start with prices copied from</label>
          <select id="zcp" className="input" value={copy} onChange={(e) => setCopy(e.target.value)}>
            <option value="">Nothing (set every price myself)</option>{zones.map((x) => <option key={x.id} value={x.id}>{x.city} / {x.name}</option>)}</select>
          <span className="hint">Without prices, customers in this zone cannot book those items.</span></div>
      )}
      <label className="row small"><input type="checkbox" checked={z.active} onChange={(e) => setZ({ ...z, active: e.target.checked })} /> Active (a paused zone gets no new orders; they go to an admin)</label>
      {err && <div className="banner err" role="alert">{err}</div>}
      <div className="actions"><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" onClick={go}>Save zone</button></div>
    </Modal>
  );
}

function PincodeDialog({ pin, zones, onClose, onDone }: { pin: Pincode; zones: Zone[]; onClose(): void; onDone(): Promise<void> }) {
  const isNew = pin.pincode === '';
  const [p, setP] = useState(pin);
  const [t, setT] = useState({ lat: String(pin.lat || ''), lng: String(pin.lng || '') });
  const [err, setErr] = useState('');
  const inCity = zones.filter((z) => z.city === p.city);
  async function go() {
    try { await repo.pincodes.save({ ...p, pincode: p.pincode.trim(), lat: Number(t.lat), lng: Number(t.lng) }, isNew); await onDone(); onClose(); }
    catch (e) { setErr((e as Error).message); }
  }
  return (
    <Modal title={isNew ? 'New pincode' : `Edit ${pin.pincode}`} onClose={onClose}>
      <div className="row">
        <div className="field grow"><label htmlFor="pc">Pincode</label><input id="pc" className="input mono" inputMode="numeric" maxLength={6} disabled={!isNew} value={p.pincode} onChange={(e) => setP({ ...p, pincode: e.target.value })} autoFocus={isNew} /></div>
        <div className="field grow"><label htmlFor="pa">Area name</label><input id="pa" className="input" value={p.area} onChange={(e) => setP({ ...p, area: e.target.value })} /></div>
      </div>
      <div className="row">
        <div className="field grow"><label htmlFor="pci">City</label>
          <select id="pci" className="input" value={p.city} onChange={(e) => setP({ ...p, city: e.target.value, zoneId: zones.find((z) => z.city === e.target.value)?.id ?? '' })}>{repo.catalog.cities().map((c) => <option key={c}>{c}</option>)}</select></div>
        <div className="field grow"><label htmlFor="pz">Zone (decides the prices)</label>
          <select id="pz" className="input" value={p.zoneId} onChange={(e) => setP({ ...p, zoneId: e.target.value })}>{inCity.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}</select></div>
      </div>
      <div className="row">
        <div className="field grow"><label htmlFor="pla">Centre latitude</label><input id="pla" className="input" inputMode="decimal" value={t.lat} onChange={(e) => setT({ ...t, lat: e.target.value })} /></div>
        <div className="field grow"><label htmlFor="plo">Centre longitude</label><input id="plo" className="input" inputMode="decimal" value={t.lng} onChange={(e) => setT({ ...t, lng: e.target.value })} /></div>
      </div>
      <div className="hint">The centre stands in for a shop that was never pinned on the map. Customers are always measured from their own pin.</div>
      <label className="row small"><input type="checkbox" checked={p.active} onChange={(e) => setP({ ...p, active: e.target.checked })} /> Active (an inactive pincode sends orders to an admin)</label>
      {err && <div className="banner err" role="alert">{err}</div>}
      <div className="actions"><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" onClick={go}>Save pincode</button></div>
    </Modal>
  );
}

function ImportDialog({ onClose, onDone }: { onClose(): void; onDone(): Promise<void> }) {
  const [csv, setCsv] = useState('pincode,city,area,lat,lng,zone\n');
  const [res, setRes] = useState<{ added: number; updated: number; errors: string[]; saved: boolean } | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  async function run(dry: boolean) {
    setBusy(true); setErr('');
    try { const r = await repo.pincodes.importCsv(csv, dry); setRes(r); if (r.saved) await onDone(); } catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  }
  return (
    <Modal title="Import pincodes from CSV" onClose={onClose}>
      <div className="hint">Columns: pincode, city, area, lat, lng, zone. The zone must already exist in that city. An existing pincode is updated; one that is already in another city is refused. If any row is wrong, nothing is saved.</div>
      <input ref={file} type="file" accept=".csv,text/csv" aria-label="Choose a CSV file" onChange={async (e) => { const f = e.target.files?.[0]; if (f) { setCsv(await f.text()); setRes(null); } }} />
      <textarea className="input mono" aria-label="CSV text" rows={8} value={csv} onChange={(e) => { setCsv(e.target.value); setRes(null); }} />
      {err && <div className="banner err" role="alert">{err}</div>}
      {res && (res.errors.length ? <div className="banner err" role="alert"><b>Nothing saved.</b> Fix these rows:<ul>{res.errors.slice(0, 10).map((x) => <li key={x}>{x}</li>)}</ul>{res.errors.length > 10 && `and ${res.errors.length - 10} more`}</div>
        : <div className="banner info" role="status">{res.saved ? 'Saved' : 'Looks good'}: {res.added} added, {res.updated} updated.</div>)}
      <div className="actions">
        <button className="btn" onClick={onClose}>{res?.saved ? 'Close' : 'Cancel'}</button>
        <button className="btn" disabled={busy} onClick={() => run(true)}>Check only</button>
        <button className="btn primary" disabled={busy || !!res?.saved} onClick={() => run(false)}>{busy ? 'Working...' : 'Import'}</button>
      </div>
    </Modal>
  );
}
