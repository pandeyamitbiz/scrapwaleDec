import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { repo } from '../data/repo';
import { useAuth } from '../auth';
import type { Vendor, Zone, ZoneResolution } from '../data/types';
import { km } from '../data/zones';
import { Badge, ErrorBox, Modal, PageHead, Skeleton } from '../components/ui';

const blank = (city: string): Zone => ({ id: '', city, name: '', lat: 0, lng: 0, radiusKm: 4, priority: 1, active: true });

export function ZonesPage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const [edit, setEdit] = useState<Zone | null>(null);
  const [city, setCity] = useState('');
  const [pin, setPin] = useState<{ lat: number; lng: number; n: number } | null>(null);
  const zones = useQuery({ queryKey: ['zones'], queryFn: () => repo.zones.list() });
  const vendors = useQuery({ queryKey: ['vendors-all'], queryFn: () => repo.vendors.list({ page: 1, pageSize: 200 }), enabled: can('vendors.view') });
  const prices = useQuery({ queryKey: ['prices'], queryFn: () => repo.catalog.prices() });
  if (zones.error || prices.error) return <ErrorBox error={zones.error ?? prices.error} />;
  if (!zones.data || !prices.data) return <Skeleton n={8} />;
  const Z = zones.data, P = prices.data;
  const rows = Z.filter((z) => !city || z.city === city);

  /** Zones whose circles touch this one, and how many of their prices differ. */
  const overlaps = (z: Zone) => Z.filter((o) => o.id !== z.id && o.city === z.city && o.active && km(z, o) < z.radiusKm + o.radiusKm).map((o) => {
    const keys = Object.keys(P).filter((k) => k.split('|')[1] === z.id);
    const diff = keys.filter((k) => { const [s, , seg] = k.split('|'); const other = P[`${s}|${o.id}|${seg}`]; return other !== undefined && other !== P[k]; }).length;
    return { zone: o, diff };
  });
  const priced = (z: Zone) => Object.keys(P).filter((k) => k.split('|')[1] === z.id).length;

  return (
    <>
      <PageHead title="Zones" sub="A zone is a circle in a city. Customers see only the prices of their own zone."
        actions={<button className="btn primary" onClick={() => setEdit(blank(city || 'Delhi'))}>New zone</button>} />
      <Checker pin={pin} />
      <div className="row" style={{ margin: '16px 0 8px' }}>
        <select className="input" aria-label="City" style={{ width: 180 }} value={city} onChange={(e) => setCity(e.target.value)}>
          <option value="">City: all</option>{repo.catalog.cities().map((c) => <option key={c}>{c}</option>)}
        </select>
      </div>
      {city ? <ZoneMap zones={Z.filter((z) => z.city === city)} hubs={(vendors.data?.rows ?? []).filter((v) => v.city === city)} pin={pin} onPick={(lat, lng) => setPin({ lat, lng, n: (pin?.n ?? 0) + 1 })} />
        : <div className="hint" style={{ marginBottom: 8 }}>Pick a city to see its zones on a map. Click the map to try a pickup pin there.</div>}
      <div className="tablewrap">
        <table>
          <thead><tr><th>Zone</th><th>City</th><th className="right">Radius</th><th className="right">Priority</th><th>Overlaps</th><th className="right">Prices set</th><th>Status</th><th /></tr></thead>
          <tbody>
            {rows.map((z) => {
              const ov = overlaps(z);
              return (
                <tr key={z.id}>
                  <td>{z.name}<div className="muted small mono">{z.lat.toFixed(3)}, {z.lng.toFixed(3)}</div></td>
                  <td>{z.city}</td><td className="right">{z.radiusKm} km</td><td className="right">{z.priority}</td>
                  <td>{ov.length === 0 ? <span className="muted">None</span> : ov.map((x) => (
                    <div key={x.zone.id}>{x.zone.name} {x.diff > 0 ? <Badge tone="warn">{x.diff} prices differ</Badge> : <Badge tone="good">same prices</Badge>}</div>
                  ))}</td>
                  <td className="right">{priced(z)}</td>
                  <td><Badge tone={z.active ? 'good' : 'mute'}>{z.active ? 'Active' : 'Paused'}</Badge></td>
                  <td className="right"><button className="btn sm" onClick={() => setEdit(z)}>Edit</button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="hint" style={{ marginTop: 8 }}>
        Where zones overlap, the nearest centre wins. Priority only breaks an exact tie (lower number wins). Overlapping zones with different prices are flagged so a customer near the edge is never a surprise.
      </div>
      {edit && <ZoneDialog zone={edit} zones={Z} onClose={() => setEdit(null)}
        onSave={async (z, copy) => { await repo.zones.save(z, copy); await qc.invalidateQueries({ queryKey: ['zones'] }); await qc.invalidateQueries({ queryKey: ['prices'] }); }} />}
    </>
  );
}

/** Try a pickup pin to see which zone, which rule, and which hubs would be used. */
function Checker({ pin }: { pin: { lat: number; lng: number; n: number } | null }) {
  const [lat, setLat] = useState('28.5705');
  const [lng, setLng] = useState('77.3400');
  const [res, setRes] = useState<ZoneResolution | null>(null);
  const [err, setErr] = useState('');
  async function run(a: number, b: number) {
    if (!Number.isFinite(a) || !Number.isFinite(b)) { setErr('Enter a latitude and a longitude.'); setRes(null); return; }
    setErr(''); setRes(await repo.zones.resolve(a, b));
  }
  const go = () => run(Number(lat), Number(lng));
  useEffect(() => { if (pin) { setLat(pin.lat.toFixed(4)); setLng(pin.lng.toFixed(4)); void run(pin.lat, pin.lng); } }, [pin?.n]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="card stack">
      <h2>Try a pickup pin</h2>
      <div className="row wrap">
        <div className="field"><label htmlFor="lat">Latitude</label><input id="lat" className="input" value={lat} onChange={(e) => setLat(e.target.value)} /></div>
        <div className="field"><label htmlFor="lng">Longitude</label><input id="lng" className="input" value={lng} onChange={(e) => setLng(e.target.value)} /></div>
        <button className="btn primary" onClick={go}>Check</button>
      </div>
      {err && <div className="banner err" role="alert">{err}</div>}
      {res && (
        <div className="stack" aria-label="Result">
          <div className={`banner ${res.zone ? 'ok' : 'err'}`}>
            {res.zone ? <><strong>{res.zone.name}, {res.zone.city}.</strong> {res.why}</> : <><strong>No zone.</strong> {res.why} The order is accepted and waits for an admin.</>}
          </div>
          {res.zone && <div className="hint">The customer sees this zone's prices and keeps them for {res.holdMin} minutes. Order placed later: re-quoted at the current price.</div>}
          <div className="small">
            <strong>Hubs that could take a scheduled pickup here</strong> (approved, active subscription, pin inside their radius):
            {res.hubs.length === 0 ? <span className="muted"> none. An admin is told.</span> : (
              <ol>{res.hubs.map((h, i) => <li key={h.vendor.id}>{h.vendor.shop}, {h.km.toFixed(1)} km{i === 0 ? ' (nearest, auto-assigned)' : ''}</li>)}</ol>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function ZoneDialog({ zone, zones, onSave, onClose }: { zone: Zone; zones: Zone[]; onSave(z: Zone, copyFrom?: string): Promise<void>; onClose(): void }) {
  const isNew = zone.id === '';
  const [z, setZ] = useState(zone);
  const [t, setT] = useState({ lat: String(zone.lat), lng: String(zone.lng), r: String(zone.radiusKm), p: String(zone.priority) });
  const [copy, setCopy] = useState('');
  const [err, setErr] = useState('');
  async function go() {
    const name = z.name.trim();
    const id = isNew ? `${z.city}-${name}`.toLowerCase().replace(/\s+/g, '-') : z.id;
    try { await onSave({ ...z, id, name, lat: Number(t.lat), lng: Number(t.lng), radiusKm: Number(t.r), priority: Number(t.p) }, isNew && copy ? copy : undefined); onClose(); }
    catch (e) { setErr((e as Error).message); }
  }
  return (
    <Modal title={isNew ? 'New zone' : `Edit ${zone.name}`} onClose={onClose}>
      <div className="row">
        <div className="field grow"><label htmlFor="zn">Name</label><input id="zn" className="input" value={z.name} onChange={(e) => setZ({ ...z, name: e.target.value })} autoFocus /></div>
        <div className="field grow"><label htmlFor="zc">City</label>
          <select id="zc" className="input" value={z.city} disabled={!isNew} onChange={(e) => setZ({ ...z, city: e.target.value })}>{repo.catalog.cities().map((c) => <option key={c}>{c}</option>)}</select></div>
      </div>
      <div className="row">
        <div className="field grow"><label htmlFor="zla">Centre latitude</label><input id="zla" className="input" inputMode="decimal" value={t.lat} onChange={(e) => setT({ ...t, lat: e.target.value })} /></div>
        <div className="field grow"><label htmlFor="zlo">Centre longitude</label><input id="zlo" className="input" inputMode="decimal" value={t.lng} onChange={(e) => setT({ ...t, lng: e.target.value })} /></div>
      </div>
      <div className="row">
        <div className="field grow"><label htmlFor="zr">Radius (km)</label><input id="zr" className="input" inputMode="decimal" value={t.r} onChange={(e) => setT({ ...t, r: e.target.value })} /></div>
        <div className="field grow"><label htmlFor="zp">Priority</label><input id="zp" className="input" inputMode="numeric" value={t.p} onChange={(e) => setT({ ...t, p: e.target.value })} />
          <span className="hint">Only used when two zones are exactly as near. Lower wins.</span></div>
      </div>
      {isNew && (
        <div className="field"><label htmlFor="zcp">Start with prices copied from</label>
          <select id="zcp" className="input" value={copy} onChange={(e) => setCopy(e.target.value)}>
            <option value="">Nothing (set every price myself)</option>{zones.map((x) => <option key={x.id} value={x.id}>{x.city} / {x.name}</option>)}</select>
          <span className="hint">Without prices, customers in this zone cannot book those items.</span></div>
      )}
      <label className="row small"><input type="checkbox" checked={z.active} onChange={(e) => setZ({ ...z, active: e.target.checked })} /> Active (a paused zone gets no new orders; pins in it fall to the next zone or to an admin)</label>
      {err && <div className="banner err" role="alert">{err}</div>}
      <div className="actions"><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" onClick={go}>Save zone</button></div>
    </Modal>
  );
}

const COLORS = ['#2e7d32', '#1565c0', '#ef6c00', '#6a1b9a', '#00838f', '#c62828'];

/** Flat map of one city: zone circles (to scale, km) and vendor hubs. Click to drop a pickup pin. */
function ZoneMap({ zones, hubs, pin, onPick }: { zones: Zone[]; hubs: Vendor[]; pin: { lat: number; lng: number } | null; onPick(lat: number, lng: number): void }) {
  const ref = useRef<SVGSVGElement>(null);
  if (zones.length === 0) return <div className="banner info" style={{ marginBottom: 8 }}>This city has no zones yet.</div>;
  const k = 111.2, lat0 = zones.reduce((a, z) => a + z.lat, 0) / zones.length, cx = Math.cos((lat0 * Math.PI) / 180);
  const minLng = Math.min(...zones.map((z) => z.lng - z.radiusKm / (k * cx))), maxLat = Math.max(...zones.map((z) => z.lat + z.radiusKm / k));
  const minLat = Math.min(...zones.map((z) => z.lat - z.radiusKm / k)), maxLng = Math.max(...zones.map((z) => z.lng + z.radiusKm / (k * cx)));
  const pad = 2, X = (lng: number) => (lng - minLng) * k * cx + pad, Y = (lat: number) => (maxLat - lat) * k + pad;
  const w = (maxLng - minLng) * k * cx + pad * 2, h = (maxLat - minLat) * k + pad * 2;
  function click(e: React.MouseEvent<SVGSVGElement>) {
    const svg = ref.current!, pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
    const p = pt.matrixTransform(svg.getScreenCTM()!.inverse());
    onPick(maxLat - (p.y - pad) / k, minLng + (p.x - pad) / (k * cx));
  }
  return (
    <div className="card" style={{ marginBottom: 8 }}>
      <svg ref={ref} viewBox={`0 0 ${w} ${h}`} style={{ width: '100%', maxHeight: 420, cursor: 'crosshair', background: 'var(--color-bg-subtle)', borderRadius: 6 }}
        role="img" aria-label="Zone map. Click to try a pickup pin." onClick={click}>
        {zones.map((z, i) => (
          <g key={z.id} opacity={z.active ? 1 : 0.35}>
            <circle cx={X(z.lng)} cy={Y(z.lat)} r={z.radiusKm} fill={COLORS[i % COLORS.length]} fillOpacity={0.18} stroke={COLORS[i % COLORS.length]} strokeWidth={0.15} />
            <circle cx={X(z.lng)} cy={Y(z.lat)} r={0.25} fill={COLORS[i % COLORS.length]} />
            <text x={X(z.lng)} y={Y(z.lat) - 0.5} fontSize={1.1} textAnchor="middle" fill="var(--color-text)">{z.name}</text>
          </g>
        ))}
        {hubs.map((v) => <rect key={v.id} x={X(v.lng) - 0.3} y={Y(v.lat) - 0.3} width={0.6} height={0.6} fill="var(--color-text-muted)"><title>{v.shop}</title></rect>)}
        {pin && <g><circle cx={X(pin.lng)} cy={Y(pin.lat)} r={0.5} fill="#d32f2f" stroke="#fff" strokeWidth={0.15} /></g>}
      </svg>
      <div className="hint">Circles are drawn to scale. Squares are vendor hubs. The red dot is the pin you tried.</div>
    </div>
  );
}
