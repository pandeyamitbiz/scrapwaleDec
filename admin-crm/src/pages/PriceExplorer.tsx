// Price matrix for hundreds of cities and zones: pick a city, then a zone, then price that zone's items.
import { Fragment, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { repo, type BulkScope } from '../data/repo';
import { unitShort, type Category, type Segment } from '../data/types';
import { rupees } from '../format';
import { Badge, ErrorBox, Modal, PageHead, Skeleton } from '../components/ui';
import { DataTable, useDebounced, type Column } from '../components/DataTable';
import { HistoryDialog } from './PriceTools';

const SEGMENTS: Segment[] = ['Household', 'Industry'];

export function Crumbs({ items }: { items: { label: string; to?: string }[] }) {
  return (
    <nav className="small" aria-label="Where you are" style={{ marginBottom: 12 }}>
      {items.map((c, i) => <Fragment key={i}>{i > 0 && ' / '}{c.to ? <Link to={c.to}>{c.label}</Link> : <strong>{c.label}</strong>}</Fragment>)}
    </nav>
  );
}
export const SegmentTabs = ({ value, onChange }: { value: Segment; onChange(s: Segment): void }) => (
  <div className="row" role="tablist" aria-label="Segment">
    {SEGMENTS.map((s) => <button key={s} role="tab" aria-selected={value === s} className={`btn ${value === s ? 'primary' : ''}`} onClick={() => onChange(s)}>{s}</button>)}
  </div>
);
export function useSegment(): [Segment, (s: Segment) => void] {
  const [sp, setSp] = useSearchParams();
  const seg = sp.get('seg') === 'Industry' ? 'Industry' : 'Household';
  return [seg, (s) => setSp(s === 'Household' ? {} : { seg: s }, { replace: true })];
}

/** Step 1: every city, with how many prices are still missing. */
export function PriceCitiesPage() {
  const nav = useNavigate();
  const cols: Column<{ id: string; name: string; active: boolean; zones: number; activeZones: number; missing: number }>[] = [
    { key: 'name', header: 'City', sortable: true, render: (c) => <Link to={`/prices/${encodeURIComponent(c.name)}`} onClick={(e) => e.stopPropagation()}>{c.name}</Link> },
    { key: 'zones', header: 'Zones', sortable: true, className: 'right', render: (c) => c.zones },
    { key: 'missing', header: 'Prices missing', className: 'right', render: (c) => c.activeZones === 0 ? <span className="muted">No active zone</span> : c.missing > 0 ? <Badge tone="bad">{c.missing}</Badge> : <Badge tone="good">Complete</Badge> },
    { key: 'status', header: 'Status', render: (c) => <Badge tone={c.active ? 'good' : 'mute'}>{c.active ? 'Active' : 'Inactive'}</Badge> },
  ];
  return (
    <>
      <PageHead title="Price matrix" sub="Pick a city, then a zone. Our price is the only price customers see and vendors pay." />
      <DataTable name="pz-cities" columns={cols} pageSize={25} searchPlaceholder="Search city" onRow={(c) => nav(`/prices/${encodeURIComponent(c.name)}`)}
        filters={[{ key: 'missing', label: 'Missing prices', options: ['yes'], labels: { '': 'All cities', yes: 'Only cities with missing prices' } }]}
        fetch={(p) => repo.prices.cities(p)} empty="No cities yet. Add one under Cities." />
    </>
  );
}

/** Step 2: the zones of one city. */
export function PriceZonesPage() {
  const { city = '' } = useParams();
  const nav = useNavigate();
  const [items, setItems] = useState(0);
  const cols: Column<{ id: string; name: string; active: boolean; pincodes: number; householdSet: number; industrySet: number }>[] = [
    { key: 'name', header: 'Zone', sortable: true, render: (z) => <Link to={`/prices/${encodeURIComponent(city)}/${z.id}`} onClick={(e) => e.stopPropagation()}>{z.name}</Link> },
    { key: 'pins', header: 'Pincodes', sortable: true, className: 'right', render: (z) => z.pincodes },
    ...SEGMENTS.map((seg) => ({ key: seg, header: seg, className: 'right', render: (z: { householdSet: number; industrySet: number }) => {
      const set = seg === 'Household' ? z.householdSet : z.industrySet;
      return <Badge tone={set >= items ? 'good' : 'bad'}>{set} of {items} priced</Badge>;
    } })),
    { key: 'status', header: 'Status', render: (z) => <Badge tone={z.active ? 'good' : 'mute'}>{z.active ? 'Active' : 'Inactive'}</Badge> },
  ];
  return (
    <>
      <Crumbs items={[{ label: 'Price matrix', to: '/prices' }, { label: city }]} />
      <PageHead title={`${city} zones`} sub="Pick a zone to set prices for its items." actions={<Link className="btn" to="/pincodes">Manage zones</Link>} />
      <DataTable name={`pz-zones-${city}`} columns={cols} pageSize={25} searchPlaceholder="Search zone" onRow={(z) => nav(`/prices/${encodeURIComponent(city)}/${z.id}`)}
        filters={[{ key: 'missing', label: 'Missing prices', options: ['yes'], labels: { '': 'All zones', yes: 'Only zones with missing prices' } }]}
        fetch={(p) => repo.prices.zones(city, p).then((r) => { setItems(r.items); return r; })} empty="This city has no zones yet." />
    </>
  );
}

const PAGE = 60;
/** Step 3: one zone and one segment. Search, filter by category, page through the items. */
export function ZonePricesPage() {
  const { city = '', zoneId = '' } = useParams();
  const qc = useQueryClient();
  const [segment, setSegment] = useSegment();
  const [q, setQ] = useState('');
  const dq = useDebounced(q);
  const [cat, setCat] = useState('');
  const [onlyMissing, setOnlyMissing] = useState(false);
  const [page, setPage] = useState(1);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [dialog, setDialog] = useState<'copy' | 'bulk' | null>(null);
  const [history, setHistory] = useState<{ key: string; title: string } | null>(null);
  const cats = useQuery({ queryKey: ['categories'], queryFn: () => repo.catalog.categories() });
  const zp = useQuery({ queryKey: ['pz-zone', zoneId, segment], queryFn: () => repo.prices.zone(zoneId, segment) });
  const err = cats.error ?? zp.error;
  const rows = useMemo(() => {
    if (!cats.data || !zp.data) return [];
    const needle = dq.trim().toLowerCase();
    return cats.data.filter((c) => c.active !== false && (!cat || c.id === cat)).map((c) => ({
      c, subs: c.subtypes.filter((s) => s.active !== false && (!needle || s.name.toLowerCase().includes(needle) || c.name.toLowerCase().includes(needle)) && (!onlyMissing || !zp.data!.prices[s.id])),
    })).filter((g) => g.subs.length);
  }, [cats.data, zp.data, dq, cat, onlyMissing]);
  if (err) return <ErrorBox error={err} />;
  if (!cats.data || !zp.data) return <Skeleton n={8} />;
  const { zone, prices: P, quotes: Q } = zp.data;
  const flat = rows.flatMap((g) => g.subs.map((s) => ({ c: g.c, s })));
  const pages = Math.max(1, Math.ceil(flat.length / PAGE));
  const shown = flat.slice((Math.min(page, pages) - 1) * PAGE, Math.min(page, pages) * PAGE);
  const allItems = cats.data.filter((c) => c.active !== false).flatMap((c) => c.subtypes.filter((s) => s.active !== false));
  const missing = allItems.filter((s) => !P[s.id]).length;
  const refresh = async (text: string) => { setMsg({ ok: true, text }); await qc.invalidateQueries(); };

  async function save(sub: string, raw: string) {
    const rupee = Number(raw);
    if (raw.trim() === '') { setMsg({ ok: false, text: 'Price cannot be empty. Prices are never 0.' }); return; }
    if (!Number.isFinite(rupee) || rupee <= 0) { setMsg({ ok: false, text: 'Price must be more than 0.' }); await qc.invalidateQueries({ queryKey: ['pz-zone'] }); return; }
    const paise = Math.round(rupee * 100);
    if (P[sub] === paise) return;
    try { await repo.catalog.setPrice(`${sub}|${zone.id}|${segment}`, paise); setMsg({ ok: true, text: 'Saved. New quotes use this price; orders already placed keep theirs.' }); await qc.invalidateQueries({ queryKey: ['pz-zone'] }); }
    catch (e) { setMsg({ ok: false, text: (e as Error).message }); }
  }
  let lastCat = '';
  return (
    <>
      <Crumbs items={[{ label: 'Price matrix', to: '/prices' }, { label: city, to: `/prices/${encodeURIComponent(city)}` }, { label: zone.name }]} />
      <PageHead title={`${zone.name}, ${city}`} sub="Our price per unit for each scrap item in this zone."
        actions={<><button className="btn" onClick={() => setDialog('copy')}>Copy prices...</button><button className="btn" onClick={() => setDialog('bulk')}>Change by %...</button></>} />
      <div className="row wrap" style={{ marginBottom: 12 }}>
        <SegmentTabs value={segment} onChange={(s) => { setSegment(s); setPage(1); }} />
        <input className="input" style={{ width: 220 }} placeholder="Search item or category" aria-label="Search items" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
        <select className="input" aria-label="Category" value={cat} onChange={(e) => { setCat(e.target.value); setPage(1); }}>
          <option value="">All categories</option>{cats.data.filter((c) => c.active !== false).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
        <label className="row small"><input type="checkbox" checked={onlyMissing} onChange={(e) => { setOnlyMissing(e.target.checked); setPage(1); }} /> Only missing ({missing})</label>
      </div>
      {missing > 0 && <div className="banner err" role="status" style={{ marginBottom: 12 }}>{missing} of {allItems.length} items have no {segment} price here. Customers in this zone cannot book them yet.</div>}
      {msg && <div className={`banner ${msg.ok ? 'ok' : 'err'}`} role="status" style={{ marginBottom: 12 }}>{msg.text}</div>}
      <div className="tablewrap">
        <table className="matrix">
          <thead><tr><th>Scrap</th><th className="right">Our price ₹ per unit</th><th /><th className="right">Vendors quote here</th></tr></thead>
          <tbody>
            {shown.map(({ c, s }) => {
              const own = P[s.id], v = Q[s.id];
              const head = c.id !== lastCat ? (lastCat = c.id, <tr className="cat" key={`c-${c.id}`}><td colSpan={4}>{c.name}</td></tr>) : null;
              return (
                <Fragment key={s.id}>
                  {head}
                  <tr>
                    <td>{s.name} <span className="muted small">per {unitShort(s.unit)}</span></td>
                    <td className="cell"><input className="input" aria-label={`${zone.name} price for ${s.name}`} placeholder="no price"
                      key={`${s.id}-${zone.id}-${segment}-${own}`} defaultValue={own ? own / 100 : ''} onBlur={(e) => e.target.value !== '' && save(s.id, e.target.value)} />
                      {!own && <div className="err small">Not bookable yet.</div>}</td>
                    <td><button className="btn sm ghost" aria-label={`History of ${s.name} price`} onClick={() => setHistory({ key: `${s.id}|${zone.id}|${segment}`, title: `${s.name}, ${zone.name}, ${segment}` })}>History</button></td>
                    <td className="right muted">{v ? <>{rupees(v.avgPaise)} <span className="small">avg of {v.vendors} {v.vendors === 1 ? 'vendor' : 'vendors'}{own ? `, ${v.avgPaise >= own ? '+' : '-'}${rupees(Math.abs(v.avgPaise - own))}` : ''}</span></> : '-'}</td>
                  </tr>
                </Fragment>
              );
            })}
          </tbody>
        </table>
        {flat.length === 0 && <div className="empty">No items match.</div>}
        <div className="pager"><span>{flat.length} items</span>
          <span className="row"><button className="btn sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button><span>Page {Math.min(page, pages)} of {pages}</span>
            <button className="btn sm" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</button></span></div>
      </div>
      <div className="hint" style={{ marginTop: 8 }}>Edit a number and leave the box to save. Every change is written to the audit log. <Link to={`/vendor-rates/${encodeURIComponent(city)}/${zone.id}`}>See vendor rates for this zone</Link></div>
      {dialog === 'copy' && <CopyDialog city={city} zoneId={zone.id} segment={segment} onDone={refresh} onClose={() => setDialog(null)} />}
      {dialog === 'bulk' && <BulkDialog cats={cats.data} city={city} zoneId={zone.id} zoneName={zone.name} segment={segment} onDone={refresh} onClose={() => setDialog(null)} />}
      {history && <HistoryDialog priceKeyStr={history.key} title={history.title} onClose={() => setHistory(null)} />}
    </>
  );
}

/** City, then zone, picked from small lists. Zones load for the chosen city only. */
export function ZonePicker({ label, id, city, zoneId, onChange, skip }: { label: string; id: string; city: string; zoneId: string; onChange(city: string, zoneId: string): void; skip?: string }) {
  const cities = useQuery({ queryKey: ['pz-allcities'], queryFn: () => repo.catalog.allCities() });
  const zones = useQuery({ queryKey: ['pz-zonenames', city], queryFn: () => repo.prices.zoneNames(city), enabled: !!city });
  return (
    <div className="row grow">
      <div className="field grow"><label htmlFor={`${id}c`}>{label} city</label>
        <select id={`${id}c`} className="input" value={city} onChange={(e) => onChange(e.target.value, '')}>
          <option value="">Pick a city</option>{cities.data?.map((c: { id: string; name: string }) => <option key={c.id}>{c.name}</option>)}</select></div>
      <div className="field grow"><label htmlFor={`${id}z`}>Zone</label>
        <select id={`${id}z`} className="input" value={zoneId} disabled={!city} onChange={(e) => onChange(city, e.target.value)}>
          <option value="">Pick a zone</option>{zones.data?.filter((z) => z.id !== skip).map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}</select></div>
    </div>
  );
}

function CopyDialog({ city, zoneId, segment, onDone, onClose }: { city: string; zoneId: string; segment: Segment; onDone(msg: string): Promise<void>; onClose(): void }) {
  const [src, setSrc] = useState({ city, zoneId: '' });
  const [srcSeg, setSrcSeg] = useState<Segment>(segment);
  const [toSeg, setToSeg] = useState<Segment>(segment);
  const [overwrite, setOverwrite] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const from = { zoneId: src.zoneId, segment: srcSeg }, to = { zoneId, segment: toSeg };
  const same = from.zoneId === to.zoneId && from.segment === to.segment;
  const ready = !!src.zoneId && !same;
  const pv = useQuery({ queryKey: ['pz-copy', from, to, overwrite], queryFn: () => repo.prices.copyPreview(from, to, overwrite), enabled: ready });
  async function go() {
    setBusy(true); setErr('');
    try { const r = await repo.catalog.copyPrices(from, to, overwrite); await onDone(`Copied. ${r.added} added, ${r.updated} changed, ${r.skipped} left as they were.`); onClose(); }
    catch (e) { setErr((e as Error).message); setBusy(false); }
  }
  return (
    <Modal title="Copy prices into this zone" onClose={onClose}>
      <div className="row"><ZonePicker label="From" id="cp" city={src.city} zoneId={src.zoneId} skip={segment === srcSeg ? zoneId : undefined} onChange={(c, z) => setSrc({ city: c, zoneId: z })} />
        <div className="field"><label htmlFor="cps">Segment</label>
          <select id="cps" className="input" value={srcSeg} onChange={(e) => setSrcSeg(e.target.value as Segment)}>{SEGMENTS.map((s) => <option key={s}>{s}</option>)}</select></div></div>
      <div className="field"><label htmlFor="cts">Into this zone's segment</label>
        <select id="cts" className="input" value={toSeg} onChange={(e) => setToSeg(e.target.value as Segment)}>{SEGMENTS.map((s) => <option key={s}>{s}</option>)}</select></div>
      <label className="row small"><input type="checkbox" checked={overwrite} onChange={(e) => setOverwrite(e.target.checked)} /> Replace prices this zone already has (otherwise only empty prices are filled)</label>
      {same && <div className="banner err">Pick a different zone or segment to copy from.</div>}
      {ready && pv.data && <div className="banner info" role="status">{pv.data.add} will be added, {pv.data.change} will change, {pv.data.keep} stay as they are.</div>}
      {err && <div className="banner err" role="alert">{err}</div>}
      <div className="actions"><button className="btn" onClick={onClose} disabled={busy}>Cancel</button>
        <button className="btn primary" onClick={go} disabled={busy || !ready || !pv.data || pv.data.add + pv.data.change === 0}>{busy ? 'Copying...' : 'Copy prices'}</button></div>
    </Modal>
  );
}

function BulkDialog({ cats, city, zoneId, zoneName, segment, onDone, onClose }: {
  cats: Category[]; city: string; zoneId: string; zoneName: string; segment: Segment; onDone(msg: string): Promise<void>; onClose(): void;
}) {
  const [kind, setKind] = useState<'zone' | 'city' | 'all'>('zone');
  const [seg, setSeg] = useState<Segment | 'both'>(segment);
  const [cat, setCat] = useState('');
  const [pct, setPct] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const n = Number(pct), dn = useDebounced(n, 400);
  const valid = pct.trim() !== '' && Number.isFinite(n) && n !== 0 && n >= -90 && n <= 500;
  const scope: BulkScope = { kind, zoneId, city, segment: seg, categoryId: cat || undefined };
  const pv = useQuery({ queryKey: ['pz-bulk', scope, dn], queryFn: () => repo.prices.bulkPreview(scope, dn), enabled: valid && dn === n });
  async function go() {
    setBusy(true); setErr('');
    try { const r = await repo.prices.bulkApply(scope, n, note); await onDone(`Changed ${r.changed} prices by ${n > 0 ? '+' : ''}${n}%. Orders already placed keep their price.`); onClose(); }
    catch (e) { setErr((e as Error).message); setBusy(false); }
  }
  const wide = kind !== 'zone';
  return (
    <Modal title="Change prices by a percent" onClose={onClose}>
      <div className="row wrap">
        <div className="field grow"><label htmlFor="bs">Which prices</label>
          <select id="bs" className="input" value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
            <option value="zone">This zone ({zoneName})</option><option value="city">Every zone in {city}</option><option value="all">Every zone in every city</option></select></div>
        <div className="field"><label htmlFor="bg">Segment</label>
          <select id="bg" className="input" value={seg} onChange={(e) => setSeg(e.target.value as Segment | 'both')}><option value="Household">Household</option><option value="Industry">Industry</option><option value="both">Both</option></select></div>
        <div className="field grow"><label htmlFor="bc">Scrap</label>
          <select id="bc" className="input" value={cat} onChange={(e) => setCat(e.target.value)}><option value="">All scrap</option>{cats.filter((c) => c.active !== false).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
        <div className="field"><label htmlFor="bp">Percent (+ or -)</label>
          <input id="bp" className="input" style={{ width: 110 }} inputMode="decimal" placeholder="e.g. 5 or -3" value={pct} onChange={(e) => setPct(e.target.value)} autoFocus /></div>
      </div>
      <div className="field"><label htmlFor="bn">Reason (kept in the price history)</label><input id="bn" className="input" value={note} onChange={(e) => setNote(e.target.value)} /></div>
      {pct.trim() !== '' && !valid && <div className="banner err" role="alert">Enter a percent between -90 and 500, not 0.</div>}
      {valid && pv.data && (
        <div className="stack">
          <div className={`banner ${wide && pv.data.count > 0 ? 'err' : 'info'}`} role="status">
            {pv.data.count === 0 ? 'No price would change.' : `${pv.data.count} prices in ${pv.data.zones} ${pv.data.zones === 1 ? 'zone' : 'zones'} will change. Rounded to the nearest 50 paise.`}
          </div>
          {pv.data.sample.length > 0 && <div className="tablewrap" style={{ maxHeight: 220, overflow: 'auto' }}><table>
            <thead><tr><th>Zone</th><th>Item</th><th className="right">Now</th><th className="right">After</th></tr></thead>
            <tbody>{pv.data.sample.map((r, i) => <tr key={i}><td>{r.zone}<div className="muted small">{r.city} · {r.segment}</div></td><td>{r.item}</td><td className="right">{rupees(r.nowPaise)}</td><td className="right">{rupees(r.nextPaise)}</td></tr>)}</tbody></table></div>}
          {pv.data.count > pv.data.sample.length && <div className="hint">Showing the first {pv.data.sample.length} of {pv.data.count}.</div>}
        </div>
      )}
      {err && <div className="banner err" role="alert">{err}</div>}
      <div className="actions"><button className="btn" onClick={onClose} disabled={busy}>Cancel</button>
        <button className={`btn ${wide ? 'danger' : 'primary'}`} onClick={go} disabled={busy || !valid || !pv.data || pv.data.count === 0}>{busy ? 'Changing...' : `Change ${pv.data?.count ?? 0} prices`}</button></div>
    </Modal>
  );
}
