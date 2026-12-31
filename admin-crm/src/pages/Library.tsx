import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { repo } from '../data/repo';
import type { City, GeoDistrict, GeoLoadReport, GeoPincode, Zone } from '../data/types';
import { DataTable, type Column } from '../components/DataTable';
import { Badge, ConfirmDialog, ErrorBox, Modal, PageHead, Skeleton } from '../components/ui';
import { useAuth } from '../auth';
import { when } from '../format';

type LoadResult = GeoLoadReport | { name: string; state: string; error: string };

/** One line per district: how many pincodes came in, and anything an admin should check. */
export function ReportLines({ rows }: { rows: LoadResult[] }) {
  return (
    <table><tbody>{rows.map((r) => (
      <tr key={`${r.state}-${r.name}`}>
        <td>{r.name}<div className="muted small">{r.state}</div></td>
        {'error' in r ? <td colSpan={2}><Badge tone="bad">Not loaded</Badge> <span className="small">{r.error}</span></td> : <>
          <td className="right">{r.pincodes} pincodes<div className="muted small">{r.offices} post offices</div></td>
          <td className="small">
            {r.inferred > 0 && <div><Badge tone="warn">Check</Badge> {r.inferred} pincodes taken from the old district (India Post has not moved them yet).</div>}
            {r.leftToChild.length > 0 && <div className="muted">{r.leftToChild.length} pincodes now belong to a new district.</div>}
            {r.notFound.length > 0 && <div><Badge tone="warn">Missing</Badge> {r.notFound.join(', ')}</div>}
            {r.noCentre.length > 0 && <div className="muted">No map point in India Post data: {r.noCentre.join(', ')}</div>}
            {(r.added > 0 || r.removed > 0) && <div className="muted">{r.added} new, {r.removed} gone since last load.</div>}
            {!!r.keptManual && <div className="muted">{r.keptManual} pincodes changed by hand were kept as they are.</div>}
          </td>
        </>}
      </tr>
    ))}</tbody></table>
  );
}

/** State, then District, from the India Post list. */
function DistrictPicker({ state, district, onChange }: { state: string; district: string; onChange(state: string, district: string): void }) {
  const states = useQuery({ queryKey: ['geo-states'], queryFn: () => repo.geo.sourceStates(), staleTime: Infinity });
  const districts = useQuery({ queryKey: ['geo-src-districts', state], queryFn: () => repo.geo.sourceDistricts(state), enabled: !!state });
  return (
    <div className="row">
      <div className="field grow"><label htmlFor="gs">State</label>
        <select id="gs" className="input" value={state} onChange={(e) => onChange(e.target.value, '')}>
          <option value="">Pick a state</option>{states.data?.map((s) => <option key={s.name}>{s.name}</option>)}</select></div>
      <div className="field grow"><label htmlFor="gd">District</label>
        <select id="gd" className="input" value={district} disabled={!state} onChange={(e) => onChange(state, e.target.value)}>
          <option value="">{state ? 'Pick a district' : 'Pick a state first'}</option>
          {districts.data?.map((d) => <option key={d.name} value={d.name}>{d.name}{d.carved ? ' (new district)' : ''}{d.city ? ` - city ${d.city}` : d.districtId ? ' - loaded' : ''}</option>)}</select></div>
    </div>
  );
}

/** New city (= a district) or edit one. A new city loads its district's pincodes into the library. */
export function CityDialog({ city, onClose, onDone }: { city: City | null; onClose(): void; onDone(): Promise<unknown> }) {
  const isNew = !city;
  const [state, setState] = useState(city?.state ?? '');
  const [district, setDistrict] = useState(city?.district ?? '');
  const [name, setName] = useState(city?.name ?? '');
  const [active, setActive] = useState(city?.active ?? true);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<GeoLoadReport | null>(null);
  async function go() {
    setBusy(true); setErr('');
    try {
      if (isNew) {
        const r = await repo.geo.addCity({ state, district, name: name.trim() || undefined, active });
        await onDone();
        if (r.report) { setReport(r.report); setBusy(false); return; }
      } else {
        const n = name.trim();
        await repo.catalog.saveCity({ id: city.id, name: n, active });
        if (district && district !== city.district) {
          const r = await repo.geo.loadDistrict(state, district);
          await repo.geo.linkCity(city.id, r.districtId);
        } else if (!district && city.districtId) await repo.geo.linkCity(city.id, null);
        await onDone();
      }
      onClose();
    } catch (e) { setErr((e as Error).message); setBusy(false); }
  }
  if (report) return (
    <Modal title={`${report.name} added`} onClose={onClose}>
      <div className="banner info" role="status">Pincodes loaded from India Post. Build zones from them on the <Link to="/pincodes">Pincodes and zones</Link> page.</div>
      <ReportLines rows={[report]} />
      <div className="actions"><button className="btn primary" onClick={onClose}>Done</button></div>
    </Modal>
  );
  return (
    <Modal title={isNew ? 'New city' : `Edit ${city.name}`} onClose={onClose}>
      <div className="hint">A city is a district. Pick it from the India Post list; its pincodes are loaded into the pincode library.</div>
      <DistrictPicker state={state} district={district} onChange={(s, d) => { setState(s); setDistrict(d); if (isNew) setName(d); }} />
      <div className="field"><label htmlFor="cn">Name in the apps</label>
        <input id="cn" className="input" value={name} placeholder={district || 'Same as the district'} onChange={(e) => setName(e.target.value)} /></div>
      <label className="row small"><input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} /> Active (customers in this city can book; inactive keeps everything but takes no orders)</label>
      {!isNew && !city.districtId && <div className="hint">This city is not linked to a district yet. Its pincodes keep working; link it to check new pincodes against India Post.</div>}
      {err && <div className="banner err" role="alert">{err}</div>}
      <div className="actions"><button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn primary" disabled={busy || (isNew && !district) || (!isNew && !name.trim())} onClick={go}>{busy ? 'Loading pincodes...' : isNew ? 'Add city' : 'Save'}</button></div>
    </Modal>
  );
}

/** Cities (= districts) with their library link and status. */
export function CitiesPage() {
  const qc = useQueryClient();
  const [edit, setEdit] = useState<City | null | 'new'>(null);
  const [del, setDel] = useState<City | null>(null);
  const { data, error, isLoading } = useQuery({ queryKey: ['allCities'], queryFn: () => repo.catalog.allCities() });
  const refresh = () => qc.invalidateQueries();
  if (error) return <ErrorBox error={error} />;
  if (isLoading || !data) return <Skeleton n={4} />;
  return (
    <>
      <PageHead title="Cities" sub="A city is a district. Its pincodes come from the India Post pincode library; zones are built from them."
        actions={<><Link className="btn" to="/library">Pincode library</Link><button className="btn primary" onClick={() => setEdit('new')}>New city</button></>} />
      <div className="tablewrap">
        <table>
          <thead><tr><th>City</th><th>District (India Post)</th><th className="right">Library pincodes</th><th>Status</th><th /></tr></thead>
          <tbody>
            {data.map((c) => (
              <tr key={c.id}>
                <td>{c.name}</td>
                <td>{c.district ? <>{c.district}<div className="muted small">{c.state}</div></> : <span className="muted small">Not linked</span>}</td>
                <td className="right">{c.districtId ? <Link to={`/library?district=${encodeURIComponent(c.districtId)}`}>{c.pincodes}</Link> : '-'}</td>
                <td><Badge tone={c.active ? 'good' : 'mute'}>{c.active ? 'Active' : 'Inactive'}</Badge></td>
                <td className="right"><button className="btn sm" onClick={() => setEdit(c)}>Edit</button> <button className="btn sm danger" onClick={() => setDel(c)}>Delete</button></td>
              </tr>
            ))}
            {data.length === 0 && <tr><td colSpan={5} className="empty">No cities yet.</td></tr>}
          </tbody>
        </table>
      </div>
      {edit && <CityDialog city={edit === 'new' ? null : edit} onClose={() => setEdit(null)} onDone={refresh} />}
      {del && <ConfirmDialog title={`Delete ${del.name}?`} danger confirmLabel="Delete city"
        body={<>This deletes {del.name} with all its zones, pincodes and prices, for good. Customers there can no longer book. Finished orders are kept. It is refused while a vendor has a shop there or a pickup is still open; you can switch the city to Inactive instead.</>}
        onConfirm={async () => { await repo.catalog.deleteCity(del.id); await refresh(); }} onClose={() => setDel(null)} />}
    </>
  );
}

/** Search the India Post library and load districts into it. */
export function LibraryPage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const params = new URLSearchParams(window.location.search);
  const [tick, setTick] = useState(0);
  const [loading, setLoading] = useState<null | 'one' | 'ncr'>(null);
  const [report, setReport] = useState<LoadResult[] | null>(null);
  const [open, setOpen] = useState<GeoPincode | 'new' | null>(null);
  const [districtFilter] = useState(params.get('district') ?? '');
  const status = useQuery({ queryKey: ['geo-status', tick], queryFn: () => repo.geo.status() });
  const states = useQuery({ queryKey: ['geo-states'], queryFn: () => repo.geo.sourceStates(), staleTime: Infinity });
  const done = async (r: LoadResult[]) => { setReport(r); setTick((t) => t + 1); await qc.invalidateQueries({ queryKey: ['allCities'] }); };
  if (status.error) return <ErrorBox error={status.error} retry={() => status.refetch()} />;
  if (!status.data) return <Skeleton n={6} />;
  const S = status.data;

  const dcols: Column<GeoDistrict>[] = [
    { key: 'name', header: 'District', sortable: true, render: (d) => <>{d.name}{d.carvedFrom.length > 0 && <div className="muted small">New district, from {d.carvedFrom.map((x) => x.toLowerCase()).join(' and ')}</div>}</> },
    { key: 'state', header: 'State', sortable: true, render: (d) => d.state },
    { key: 'regions', header: 'Postal region', render: (d) => <span className="small">{d.regions}</span> },
    { key: 'pincodes', header: 'Pincodes', sortable: true, className: 'right', render: (d) => <>{d.pincodes}{d.inferred > 0 && <div><Badge tone="warn">{d.inferred} to check</Badge></div>}</> },
    { key: 'city', header: 'City', render: (d) => d.city ? <>{d.city.name} <Badge tone={d.city.active ? 'good' : 'mute'}>{d.city.active ? 'Active' : 'Inactive'}</Badge></> : <span className="muted small">No city</span> },
    { key: 'loadedAt', header: 'Loaded', sortable: true, render: (d) => <span className="small">{d.loadedAt ? when(d.loadedAt) : '-'}<div className="muted">{d.source}</div></span> },
  ];
  const pcols: Column<GeoPincode>[] = [
    { key: 'pincode', header: 'Pincode', sortable: true, render: (p) => <span className="mono">{p.pincode}</span> },
    { key: 'area', header: 'Area (main post office)', sortable: true, render: (p) => <>{p.area}<div className="muted small">{p.offices} post offices{p.delivery ? '' : ', no delivery'}</div></> },
    { key: 'district', header: 'District', sortable: true, render: (p) => <>{p.district}{p.alsoIn && <div className="muted small">Also listed in {p.alsoIn}</div>}</> },
    { key: 'state', header: 'State', sortable: true, render: (p) => <>{p.state}<div className="muted small">{p.region}</div></> },
    { key: 'zone', header: 'Zone', render: (p) => p.zoneName ? p.zoneName : <span className="muted small">{p.city ? 'Not in a zone' : 'No city'}</span> },
    { key: 'origin', header: 'Source', render: (p) => <>{p.origin === 'inferred' ? <span title={p.note}><Badge tone="warn">Check</Badge></span> : p.origin === 'manual' ? <Badge tone="info">Added by hand</Badge> : <Badge tone="good">India Post</Badge>}
      {p.manual && p.origin !== 'manual' && <div className="muted small">Changed by hand</div>}</> },
    { key: 'active', header: 'Status', render: (p) => <Badge tone={p.active ? 'good' : 'mute'}>{p.active ? 'Active' : 'Inactive'}</Badge> },
    { key: 'centre', header: 'Centre', render: (p) => p.lat === null ? <span className="muted small">None</span> : <span className="muted small mono">{p.lat.toFixed(3)}, {p.lng!.toFixed(3)}</span> },
  ];
  return (
    <>
      <PageHead title="Pincode library" sub={`India Post pincode directory (data.gov.in, ${S.snapshotDate}). ${S.districts} districts and ${S.pincodes} pincodes loaded.`}
        actions={can('catalog.edit') && <>
          <button className="btn" disabled={!!loading} onClick={() => setLoading('one')}>Load a district</button>
          <button className="btn primary" disabled={!!loading} onClick={async () => { setLoading('ncr'); try { await done(await repo.geo.loadNcr()); } catch (e) { setReport([{ name: 'NCR', state: '', error: (e as Error).message }]); } finally { setLoading(null); } }}>
            {loading === 'ncr' ? 'Loading NCR...' : 'Load NCR districts'}</button>
        </>} />
      <div className="hint">Loading a district replaces only its library rows. Cities, zones, zone pincodes and prices are never changed by a load.
        {S.apiKeySet ? ' A data.gov.in key is set, so a district can also be loaded live from the API.' : ' Live refresh from data.gov.in needs an API key (Settings).'}</div>
      <h2 style={{ margin: '20px 0 8px' }}>Pincodes</h2>
      <DataTable<GeoPincode> name="geo-pincodes" refreshKey={tick} columns={pcols} fetch={(p) => repo.geo.pincodes(p)} onRow={(r) => setOpen(r)}
        searchPlaceholder="Search pincode, area, district or state" initialFilters={districtFilter ? { districtId: districtFilter } : undefined}
        filters={[{ key: 'state', label: 'State', options: (states.data ?? []).map((s) => s.name) },
          { key: 'origin', label: 'Source', options: ['indiapost', 'inferred', 'manual'], labels: { '': 'Source: all', indiapost: 'India Post', inferred: 'To check (new districts)', manual: 'Added by hand' } },
          { key: 'active', label: 'Status', options: ['true', 'false'], labels: { '': 'Status: all', true: 'Active', false: 'Inactive' } },
          { key: 'manual', label: 'Changed by hand', options: ['true', 'false'], labels: { '': 'Changed by hand: all', true: 'Changed by hand', false: 'As published' } }]}
        toolbarExtra={() => can('catalog.edit') && <button className="btn" onClick={() => setOpen('new')}>Add pincode</button>} />
      <h2 style={{ margin: '20px 0 8px' }}>Districts</h2>
      <DataTable<GeoDistrict> name="geo-districts" refreshKey={tick} columns={dcols} fetch={(p) => repo.geo.districts(p)} searchPlaceholder="Search district, state or city"
        filters={[{ key: 'state', label: 'State', options: (states.data ?? []).map((s) => s.name) }]} empty="Nothing loaded yet. Load the NCR districts or one district." />
      {loading === 'one' && <LoadDialog apiKeySet={S.apiKeySet} onClose={() => setLoading(null)} onDone={(r) => done([r])} />}
      {report && <Modal title="Loaded" onClose={() => setReport(null)}><ReportLines rows={report} /><div className="actions"><button className="btn primary" onClick={() => setReport(null)}>Done</button></div></Modal>}
      {open && <PincodeDialog p={open === 'new' ? null : open} canEdit={can('catalog.edit')} onClose={() => setOpen(null)} onDone={async () => { setTick((t) => t + 1); await qc.invalidateQueries({ queryKey: ['allCities'] }); }} />}
    </>
  );
}

function LoadDialog({ apiKeySet, onClose, onDone }: { apiKeySet: boolean; onClose(): void; onDone(r: GeoLoadReport): Promise<void> }) {
  const [state, setState] = useState(''), [district, setDistrict] = useState('');
  const [source, setSource] = useState<'snapshot' | 'datagov'>('snapshot');
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  async function go() {
    setBusy(true); setErr('');
    try { const r = await repo.geo.loadDistrict(state, district, source); onClose(); await onDone(r); } catch (e) { setErr((e as Error).message); setBusy(false); }
  }
  return (
    <Modal title="Load a district" onClose={onClose}>
      <DistrictPicker state={state} district={district} onChange={(s, d) => { setState(s); setDistrict(d); }} />
      {apiKeySet && <div className="field"><label htmlFor="src">Load from</label>
        <select id="src" className="input" value={source} onChange={(e) => setSource(e.target.value as 'snapshot' | 'datagov')}>
          <option value="snapshot">India Post file shipped with the server</option><option value="datagov">data.gov.in API (live)</option></select></div>}
      {err && <div className="banner err" role="alert">{err}</div>}
      <div className="actions"><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={busy || !district} onClick={go}>{busy ? 'Loading...' : 'Load'}</button></div>
    </Modal>
  );
}

/** One library pincode: view first, Edit to change. Also adds a new one (p = null). Nothing is ever deleted; switch it off instead. */
function PincodeDialog({ p, canEdit, onClose, onDone }: { p: GeoPincode | null; canEdit: boolean; onClose(): void; onDone(): Promise<void> }) {
  const isNew = !p;
  const [editing, setEditing] = useState(isNew);
  const [f, setF] = useState({ pincode: p?.pincode ?? '', districtId: p?.districtId ?? '', area: p?.area ?? '', lat: p?.lat == null ? '' : String(p.lat), lng: p?.lng == null ? '' : String(p.lng), active: p?.active ?? true, note: p?.manual ? p.note : '' });
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false), [warn, setWarn] = useState('');
  const offices = useQuery({ queryKey: ['geo-offices', p?.pincode], queryFn: () => repo.geo.offices(p!.pincode), enabled: !!p });
  const districts = useQuery({ queryKey: ['geo-districts-all'], queryFn: () => repo.geo.districts({ page: 1, pageSize: 1000 }), enabled: editing });
  async function save() {
    setBusy(true); setErr('');
    try {
      const num = (v: string) => (v.trim() === '' ? null : Number(v));
      const r = await repo.geo.savePincode({ pincode: f.pincode.trim(), districtId: f.districtId, area: f.area, lat: num(f.lat), lng: num(f.lng), active: f.active, note: f.note }, p?.districtId);
      await onDone();
      if (r.warning) { setWarn(r.warning); setEditing(false); setBusy(false); return; }
      onClose();
    } catch (e) { setErr((e as Error).message); setBusy(false); }
  }
  return (
    <Modal title={isNew ? 'Add a pincode' : `${p.pincode} ${p.area}`} onClose={onClose}>
      {!editing && p && <>
        <div className="small">{p.district}, {p.state}{p.region ? ` · ${p.region}` : ''}{p.division ? ` · ${p.division}` : ''}</div>
        <div className="row small" style={{ marginTop: 6, gap: 8 }}>
          <Badge tone={p.active ? 'good' : 'mute'}>{p.active ? 'Active' : 'Inactive'}</Badge>
          {p.origin === 'inferred' && <Badge tone="warn">Check</Badge>}{p.manual && <Badge tone="info">Changed by hand</Badge>}
          <span className="muted">Centre {p.lat === null ? 'none' : `${p.lat.toFixed(4)}, ${p.lng!.toFixed(4)}`}</span>
        </div>
        {p.movedFrom && <div className="hint">Moved here from {p.movedFrom}. Loading that district again will not bring it back.</div>}
        {p.manual && p.updatedBy && <div className="hint">Last changed by {p.updatedBy}{p.updatedAt ? `, ${when(p.updatedAt)}` : ''}. Loading India Post data again keeps this change.</div>}
        {p.note && <div className="banner info" style={{ marginTop: 8 }}>{p.note}</div>}
        {warn && <div className="banner err" role="status">{warn}</div>}
        {offices.error && <ErrorBox error={offices.error} />}
        {offices.data && offices.data.length > 0 && <table style={{ marginTop: 8 }}><thead><tr><th>Post office</th><th>Type</th><th>District (India Post)</th><th>Delivery</th></tr></thead>
          <tbody>{offices.data.map((o) => <tr key={`${o.district}-${o.name}`}><td>{o.name}</td><td>{o.kind}</td><td>{o.district}</td><td>{o.delivery ? 'Yes' : 'No'}</td></tr>)}</tbody></table>}
        <div className="actions"><button className="btn" onClick={onClose}>Close</button>{canEdit && <button className="btn primary" onClick={() => setEditing(true)}>Edit</button>}</div>
      </>}
      {editing && <>
        <div className="hint">{isNew ? 'For a pincode India Post does not list yet.' : 'Your change is kept when India Post data is loaded again.'} Pincodes are never deleted: switch one off instead.</div>
        <div className="row">
          <div className="field grow"><label htmlFor="gpp">Pincode</label><input id="gpp" className="input mono" inputMode="numeric" maxLength={6} disabled={!isNew} value={f.pincode} onChange={(e) => setF({ ...f, pincode: e.target.value })} autoFocus={isNew} /></div>
          <div className="field grow"><label htmlFor="gpa">Area</label><input id="gpa" className="input" value={f.area} onChange={(e) => setF({ ...f, area: e.target.value })} /></div>
        </div>
        <div className="field"><label htmlFor="gpd">District</label>
          <select id="gpd" className="input" value={f.districtId} onChange={(e) => setF({ ...f, districtId: e.target.value })}>
            <option value="">Pick a loaded district</option>
            {districts.data?.rows.map((d) => <option key={d.id} value={d.id}>{d.name}, {d.state}</option>)}</select>
          {!isNew && f.districtId !== p.districtId && f.districtId && <span className="hint">Moves the pincode out of {p.district}.</span>}</div>
        <div className="row">
          <div className="field grow"><label htmlFor="gpla">Centre latitude</label><input id="gpla" className="input" inputMode="decimal" value={f.lat} onChange={(e) => setF({ ...f, lat: e.target.value })} /></div>
          <div className="field grow"><label htmlFor="gplo">Centre longitude</label><input id="gplo" className="input" inputMode="decimal" value={f.lng} onChange={(e) => setF({ ...f, lng: e.target.value })} /></div>
        </div>
        <div className="field"><label htmlFor="gpn">Note (why it changed)</label><input id="gpn" className="input" maxLength={300} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></div>
        <label className="row small"><input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /> Active (an inactive pincode cannot be added to a zone; if its city is active, orders still come in and show up for admin)</label>
        {err && <div className="banner err" role="alert">{err}</div>}
        <div className="actions">
          <button className="btn" onClick={() => (isNew ? onClose() : setEditing(false))}>Cancel</button>
          <button className="btn primary" disabled={busy || !f.districtId || f.pincode.trim().length !== 6 || !f.area.trim()} onClick={save}>{busy ? 'Saving...' : 'Save'}</button>
        </div>
      </>}
    </Modal>
  );
}

/** Pick library pincodes of the zone's district to add to the zone. */
export function ZonePincodesDialog({ zone, onClose, onDone }: { zone: Zone; onClose(): void; onDone(): Promise<unknown> }) {
  const cities = useQuery({ queryKey: ['allCities'], queryFn: () => repo.catalog.allCities() });
  const city = cities.data?.find((c) => c.name === zone.city);
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const pins = useQuery({
    queryKey: ['geo-zone-pins', city?.districtId], enabled: !!city?.districtId,
    queryFn: () => repo.geo.pincodes({ page: 1, pageSize: 1000, filters: { districtId: city!.districtId! }, sort: { key: 'pincode', dir: 'asc' } }),
  });
  useEffect(() => setPicked(new Set()), [zone.id]);
  async function go() {
    setBusy(true); setErr('');
    try {
      const r = await repo.zones.addPincodes(zone.id, [...picked]);
      await onDone();
      setMsg(`${r.added} added, ${r.moved} moved from another zone${r.same ? `, ${r.same} already here` : ''}.${r.approxCentre.length ? ` No India Post map point for ${r.approxCentre.join(', ')}: the middle of the district is used; set the centre on the pincode if you know it.` : ''}`);
      setPicked(new Set()); setBusy(false);
    } catch (e) { setErr((e as Error).message); setBusy(false); }
  }
  if (cities.data && !city?.districtId) return (
    <Modal title={`Add pincodes to ${zone.name}`} onClose={onClose}>
      <div className="banner err">{zone.city} is not linked to a district yet. Link it on the <Link to="/cities">Cities</Link> page first.</div>
      <div className="actions"><button className="btn" onClick={onClose}>Close</button></div>
    </Modal>
  );
  const rows = (pins.data?.rows ?? []).filter((p) => !q.trim() || p.pincode.includes(q.trim()) || p.area.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <Modal title={`Add pincodes to ${zone.city} / ${zone.name}`} onClose={onClose}>
      <div className="hint">Pincodes of {city?.district} from the India Post library. A pincode already in another zone moves to this one.</div>
      <input className="input" placeholder="Filter by pincode or area" aria-label="Filter pincodes" value={q} onChange={(e) => setQ(e.target.value)} />
      {pins.error && <ErrorBox error={pins.error} />}
      <div style={{ maxHeight: 360, overflow: 'auto', marginTop: 8 }}>
        {!pins.data ? <Skeleton n={4} /> : <table><tbody>{rows.map((p) => (
          <tr key={p.pincode}>
            <td><input type="checkbox" aria-label={`Pick ${p.pincode}`} checked={picked.has(p.pincode)} disabled={p.zoneId === zone.id}
              onChange={(e) => { const n = new Set(picked); e.target.checked ? n.add(p.pincode) : n.delete(p.pincode); setPicked(n); }} /></td>
            <td className="mono">{p.pincode}</td><td>{p.area}{p.origin === 'inferred' && <> <Badge tone="warn">Check</Badge></>}</td>
            <td className="small muted">{p.zoneId === zone.id ? 'In this zone' : p.zoneName ? `In ${p.zoneName}` : ''}</td>
          </tr>
        ))}</tbody></table>}
      </div>
      {msg && <div className="banner info" role="status">{msg}</div>}
      {err && <div className="banner err" role="alert">{err}</div>}
      <div className="actions">
        <button className="btn" onClick={onClose}>Close</button>
        <button className="btn" disabled={!rows.length} onClick={() => setPicked(new Set(rows.filter((p) => p.zoneId !== zone.id).map((p) => p.pincode)))}>Pick all shown</button>
        <button className="btn primary" disabled={busy || !picked.size} onClick={go}>{busy ? 'Adding...' : `Add ${picked.size || ''} to zone`}</button>
      </div>
    </Modal>
  );
}
