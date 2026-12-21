// Vendor rates, same shape as the price matrix: city, then zone, then the items of one zone with who quotes what.
import { Fragment, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { repo } from '../data/repo';
import { unitShort } from '../data/types';
import type { ZoneCompare } from '../data/repo';
import { rupees, when } from '../format';
import { Badge, ErrorBox, KycBadge, Modal, PageHead, Skeleton, SubBadge } from '../components/ui';
import { DataTable, useDebounced, type Column } from '../components/DataTable';
import { Crumbs, SegmentTabs, useSegment } from './PriceExplorer';

const HAS = [{ key: 'has', label: 'Vendors', options: ['yes'], labels: { '': 'All', yes: 'Only with vendors' } }];

export function RateCitiesPage() {
  const nav = useNavigate();
  const cols: Column<{ id: string; name: string; vendors: number; withRates: number }>[] = [
    { key: 'name', header: 'City', sortable: true, render: (c) => <Link to={`/vendor-rates/${encodeURIComponent(c.name)}`} onClick={(e) => e.stopPropagation()}>{c.name}</Link> },
    { key: 'vendors', header: 'Vendors serving it', sortable: true, className: 'right', render: (c) => c.vendors },
    { key: 'rates', header: 'With a price list', className: 'right', render: (c) => c.vendors === 0 ? <span className="muted">-</span> : <Badge tone={c.withRates === c.vendors ? 'good' : 'mute'}>{c.withRates} of {c.vendors}</Badge> },
  ];
  return (
    <>
      <PageHead title="Vendor rates" sub="What vendors say they pay, by city and zone. A vendor counts in every zone one of their service pincodes falls in. For our records only: customers never see these." />
      <DataTable name="vr-cities" columns={cols} pageSize={25} searchPlaceholder="Search city" filters={HAS} onRow={(c) => nav(`/vendor-rates/${encodeURIComponent(c.name)}`)} fetch={(p) => repo.vrates.cities(p)} />
    </>
  );
}

export function RateZonesPage() {
  const { city = '' } = useParams();
  const nav = useNavigate();
  const cols: Column<{ id: string; name: string; vendors: number; withRates: number }>[] = [
    { key: 'name', header: 'Zone', sortable: true, render: (z) => <Link to={`/vendor-rates/${encodeURIComponent(city)}/${z.id}`} onClick={(e) => e.stopPropagation()}>{z.name}</Link> },
    { key: 'vendors', header: 'Vendors serving it', sortable: true, className: 'right', render: (z) => z.vendors },
    { key: 'rates', header: 'With a price list', className: 'right', render: (z) => z.vendors === 0 ? <span className="muted">-</span> : <Badge tone={z.withRates === z.vendors ? 'good' : 'mute'}>{z.withRates} of {z.vendors}</Badge> },
  ];
  return (
    <>
      <Crumbs items={[{ label: 'Vendor rates', to: '/vendor-rates' }, { label: city }]} />
      <PageHead title={`${city} zones`} sub="Pick a zone to see vendor rates item by item." />
      <DataTable name={`vr-zones-${city}`} columns={cols} pageSize={25} searchPlaceholder="Search zone" filters={HAS} onRow={(z) => nav(`/vendor-rates/${encodeURIComponent(city)}/${z.id}`)} fetch={(p) => repo.vrates.zones(city, p)} />
    </>
  );
}

export function RateZonePage() {
  const { city = '', zoneId = '' } = useParams();
  const [segment, setSegment] = useSegment();
  const [q, setQ] = useState('');
  const dq = useDebounced(q);
  const [cat, setCat] = useState('');
  const [onlyRated, setOnlyRated] = useState(true);
  const [page, setPage] = useState(1);
  const [view, setView] = useState<'summary' | 'compare'>('compare');
  const [who, setWho] = useState<{ id: string; name: string } | null>(null);
  const cats = useQuery({ queryKey: ['categories'], queryFn: () => repo.catalog.categories() });
  const cmp = useQuery({ queryKey: ['vr-compare', zoneId, segment], queryFn: () => repo.vrates.compare(zoneId, segment), enabled: view === 'compare' });
  const zr = useQuery({ queryKey: ['vr-zone', zoneId, segment], queryFn: () => repo.vrates.zone(zoneId, segment) });
  const flat = useMemo(() => {
    if (!cats.data || !zr.data) return [];
    const needle = dq.trim().toLowerCase();
    return cats.data.filter((c) => c.active !== false && (!cat || c.id === cat))
      .flatMap((c) => c.subtypes.filter((s) => s.active !== false && (!needle || s.name.toLowerCase().includes(needle)) && (!onlyRated || zr.data!.rates[s.id])).map((s) => ({ c, s })));
  }, [cats.data, zr.data, dq, cat, onlyRated]);
  const err = cats.error ?? zr.error;
  if (err) return <ErrorBox error={err} />;
  if (!cats.data || !zr.data) return <Skeleton n={8} />;
  const { zone, ours, rates } = zr.data;
  const pages = Math.max(1, Math.ceil(flat.length / 60)), cur = Math.min(page, pages);
  const shown = flat.slice((cur - 1) * 60, cur * 60);
  let last = '';
  return (
    <>
      <Crumbs items={[{ label: 'Vendor rates', to: '/vendor-rates' }, { label: city, to: `/vendor-rates/${encodeURIComponent(city)}` }, { label: zone.name }]} />
      <PageHead title={`${zone.name}, ${city}`} sub="What vendors in this zone pay per unit, next to our price." actions={<Link className="btn" to={`/prices/${encodeURIComponent(city)}/${zone.id}`}>Our prices for this zone</Link>} />
      <div className="row wrap" style={{ marginBottom: 12 }}>
        <SegmentTabs value={segment} onChange={(s) => { setSegment(s); }} />
        <input className="input" style={{ width: 220 }} placeholder="Search item" aria-label="Search items" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
        <select className="input" aria-label="Category" value={cat} onChange={(e) => { setCat(e.target.value); setPage(1); }}>
          <option value="">All categories</option>{cats.data.filter((c) => c.active !== false).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
        <label className="row small"><input type="checkbox" checked={onlyRated} onChange={(e) => { setOnlyRated(e.target.checked); setPage(1); }} /> Only items a vendor has priced</label>
      </div>
      <div className="row" role="tablist" aria-label="View" style={{ marginBottom: 12 }}>
        <button role="tab" aria-selected={view === 'compare'} className={`btn sm ${view === 'compare' ? 'primary' : ''}`} onClick={() => setView('compare')}>Compare vendors</button>
        <button role="tab" aria-selected={view === 'summary'} className={`btn sm ${view === 'summary' ? 'primary' : ''}`} onClick={() => setView('summary')}>Summary per item</button>
      </div>
      {view === 'compare' && (cmp.error ? <ErrorBox error={cmp.error} /> : !cmp.data ? <Skeleton n={6} /> : (
        <CompareTable data={cmp.data} items={flat.map(({ c, s }) => ({ cat: c.name, id: s.id, name: s.name, unit: s.unit }))} />
      ))}
      {view === 'summary' && <div className="tablewrap">
        <table>
          <thead><tr><th>Item</th><th className="right">Our price ({segment})</th><th className="right">Vendor average</th><th className="right">Lowest</th><th className="right">Highest</th><th className="right">Vendors</th><th /></tr></thead>
          <tbody>
            {shown.map(({ c, s }) => {
              const r = rates[s.id], own = ours[s.id];
              const head = c.id !== last ? (last = c.id, <tr className="cat" key={`c-${c.id}`}><td colSpan={7}>{c.name}</td></tr>) : null;
              return <Fragment key={s.id}>{head}
                <tr><td>{s.name} <span className="muted small">per {unitShort(s.unit)}</span></td>
                  <td className="right">{own ? rupees(own) : <span className="muted">no price</span>}</td>
                  <td className="right">{r ? <>{rupees(r.avgPaise)}{own ? <span className="muted small"> ({r.avgPaise >= own ? '+' : '-'}{rupees(Math.abs(r.avgPaise - own))})</span> : null}</> : '-'}</td>
                  <td className="right">{r ? rupees(r.minPaise) : '-'}</td><td className="right">{r ? rupees(r.maxPaise) : '-'}</td><td className="right">{r?.vendors ?? 0}</td>
                  <td className="right">{r && <button className="btn sm" onClick={() => setWho({ id: s.id, name: s.name })}>Who</button>}</td></tr></Fragment>;
            })}
          </tbody>
        </table>
        {flat.length === 0 && <div className="empty">{onlyRated ? 'No vendor in this zone has priced an item yet. Untick the box to see every item.' : 'No items match.'}</div>}
        <div className="pager"><span>{flat.length} items</span><span className="row"><button className="btn sm" disabled={cur <= 1} onClick={() => setPage(cur - 1)}>Previous</button><span>Page {cur} of {pages}</span>
          <button className="btn sm" disabled={cur >= pages} onClick={() => setPage(cur + 1)}>Next</button></span></div>
      </div>}
      {who && <WhoDialog zoneId={zone.id} item={who} ours={ours[who.id]} onClose={() => setWho(null)} />}
    </>
  );
}

/** Items down the side, vendors across the top. Lowest price in a row is green, highest is amber; the first column is our own price. */
function CompareTable({ data, items }: { data: ZoneCompare; items: { cat: string; id: string; name: string; unit?: string }[] }) {
  const rows = items.filter((i) => data.rates[i.id]);
  let last = '';
  if (data.vendors.length === 0) return <div className="empty">No vendor with a price list serves this zone for this segment yet.</div>;
  return (
    <>
      {data.total > data.vendors.length && <div className="banner" style={{ marginBottom: 8 }}>Showing the {data.vendors.length} best-rated of {data.total} vendors with a price list.</div>}
      <div className="tablewrap" style={{ overflow: 'auto', maxHeight: '70vh' }}>
        <table>
          <thead><tr>
            <th style={{ position: 'sticky', left: 0, background: 'var(--color-surface, #fff)' }}>Item</th>
            <th className="right">Our price</th>
            {data.vendors.map((v) => <th key={v.id} className="right"><Link to={`/vendors/${v.id}`}>{v.shop}</Link>
              <div className="muted small" style={{ fontWeight: 400 }}>{v.owner} · ★ {v.rating}</div>
              <div style={{ fontWeight: 400 }}><KycBadge s={v.kyc as 'Approved'} /> <SubBadge s={v.sub as 'Active'} /></div></th>)}
          </tr></thead>
          <tbody>
            {rows.map((i) => {
              const r = data.rates[i.id], vals = Object.values(r), lo = Math.min(...vals), hi = Math.max(...vals), own = data.ours[i.id];
              const head = i.cat !== last ? (last = i.cat, <tr className="cat" key={`c-${i.cat}`}><td colSpan={2 + data.vendors.length}>{i.cat}</td></tr>) : null;
              return <Fragment key={i.id}>{head}<tr>
                <td style={{ position: 'sticky', left: 0, background: 'var(--color-surface, #fff)' }}>{i.name} <span className="muted small">per {unitShort(i.unit)}</span></td>
                <td className="right">{own ? <b>{rupees(own)}</b> : <span className="muted">no price</span>}</td>
                {data.vendors.map((v) => {
                  const p = r[v.id];
                  if (p === undefined) return <td key={v.id} className="right muted">-</td>;
                  const tone = vals.length > 1 && p === lo ? 'var(--color-success-text, #1b6e2d)' : vals.length > 1 && p === hi ? 'var(--color-warning-text, #8a5a00)' : undefined;
                  return <td key={v.id} className="right" style={{ color: tone, fontWeight: tone ? 600 : undefined }}
                    title={own ? `${p >= own ? '+' : '-'}${rupees(Math.abs(p - own))} against our price` : undefined}>{rupees(p)}</td>;
                })}
              </tr></Fragment>;
            })}
          </tbody>
        </table>
        {rows.length === 0 && <div className="empty">No item matches. Clear the search or category.</div>}
      </div>
      <div className="hint" style={{ marginTop: 8 }}>Green is the lowest rate in the row, amber the highest. A dash means that vendor has not priced the item. Hover a rate to see how far it is from our price.</div>
    </>
  );
}

function WhoDialog({ zoneId, item, ours, onClose }: { zoneId: string; item: { id: string; name: string }; ours?: number; onClose(): void }) {
  const cols: Column<{ id: string; shop: string; owner: string; kyc: string; sub: string; paise: number; updatedAt: string }>[] = [
    { key: 'shop', header: 'Vendor', sortable: true, render: (v) => <><Link to={`/vendors/${v.id}`}>{v.shop}</Link><div className="muted small">{v.owner}</div></> },
    { key: 'kyc', header: 'KYC', render: (v) => <KycBadge s={v.kyc as 'Approved'} /> },
    { key: 'sub', header: 'Plan', render: (v) => <SubBadge s={v.sub as 'Active'} /> },
    { key: 'paise', header: 'Their rate', sortable: true, className: 'right', render: (v) => <>{rupees(v.paise)}{ours ? <span className="muted small"> ({v.paise >= ours ? '+' : '-'}{rupees(Math.abs(v.paise - ours))})</span> : null}</> },
    { key: 'at', header: 'Updated', render: (v) => <span className="muted small">{when(v.updatedAt)}</span> },
  ];
  return (
    <Modal title={`Who quotes ${item.name}`} onClose={onClose}>
      <DataTable name={`vr-item-${zoneId}-${item.id}`} columns={cols} pageSize={10} searchPlaceholder="Search vendor" fetch={(p) => repo.vrates.item(zoneId, item.id, p)} />
      <div className="actions"><button className="btn" onClick={onClose}>Close</button></div>
    </Modal>
  );
}
