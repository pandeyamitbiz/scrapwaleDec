import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { repo } from '../data/repo';
import type { Category, PriceMatrix, Segment, Zone } from '../data/types';
import { applyPercent, priceKey } from '../data/pricing';
import { rupees, when } from '../format';
import { Badge, Modal } from '../components/ui';

const SEGMENTS: Segment[] = ['Household', 'Industry'];
const items = (cats: Category[]) => cats.filter((c) => c.active !== false).flatMap((c) => c.subtypes.filter((s) => s.active !== false).map((s) => ({ ...s, category: c.name, categoryId: c.id })));

/** Every active zone, segment and item that has no price. Customers in that zone cannot book the item. */
export function missingPrices(cats: Category[], zones: Zone[], P: PriceMatrix) {
  const all = items(cats);
  return zones.filter((z) => z.active).flatMap((zone) => SEGMENTS.map((segment) => ({
    zone, segment, missing: all.filter((s) => P[priceKey(s.id, zone.id, segment)] === undefined),
  }))).filter((r) => r.missing.length > 0);
}

export function MissingView({ cats, zones, P, onFix }: { cats: Category[]; zones: Zone[]; P: PriceMatrix; onFix(zoneId: string, segment: Segment): void }) {
  const rows = missingPrices(cats, zones, P);
  const total = rows.reduce((a, r) => a + r.missing.length, 0);
  if (total === 0) return <div className="banner ok" role="status">Every active zone has a price for every item, for both segments.</div>;
  return (
    <>
      <div className="banner err" role="status" style={{ marginBottom: 12 }}>
        <strong>{total} {total === 1 ? 'price is' : 'prices are'} missing</strong> in {new Set(rows.map((r) => r.zone.id)).size} active zones. Customers there cannot book those items.
      </div>
      <div className="tablewrap">
        <table>
          <thead><tr><th>Zone</th><th>Segment</th><th className="right">Missing</th><th>Items</th><th /></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={`${r.zone.id}|${r.segment}`}>
                <td>{r.zone.name}<div className="muted small">{r.zone.city}</div></td>
                <td>{r.segment}</td>
                <td className="right"><Badge tone="bad">{r.missing.length}</Badge></td>
                <td className="small">{r.missing.map((s) => s.name).join(', ')}</td>
                <td className="right"><button className="btn sm" onClick={() => onFix(r.zone.id, r.segment)}>Set prices</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="hint" style={{ marginTop: 8 }}>Paused zones are not listed. "Set prices" opens that zone in the matrix. To fill a whole zone at once, use "Copy prices".</div>
    </>
  );
}

function ZoneSelect({ id, label, zones, value, onChange }: { id: string; label: string; zones: Zone[]; value: string; onChange(v: string): void }) {
  return (
    <div className="field grow"><label htmlFor={id}>{label}</label>
      <select id={id} className="input" value={value} onChange={(e) => onChange(e.target.value)}>
        {repo.catalog.cities().map((c) => <optgroup key={c} label={c}>{zones.filter((z) => z.city === c).map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}</optgroup>)}
      </select></div>
  );
}

/** Copy prices from one zone and segment to another. Shows what will change before anything is saved. */
export function CopyDialog({ zones, P, zoneId, segment, onDone, onClose }: {
  zones: Zone[]; P: PriceMatrix; zoneId: string; segment: Segment; onDone(msg: string): Promise<void>; onClose(): void;
}) {
  const other = zones.find((z) => z.id !== zoneId)?.id ?? zoneId;
  const [from, setFrom] = useState({ zoneId: other, segment });
  const [to, setTo] = useState({ zoneId, segment });
  const [overwrite, setOverwrite] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const same = from.zoneId === to.zoneId && from.segment === to.segment;
  let add = 0, change = 0, keep = 0;
  if (!same) for (const [k, v] of Object.entries(P)) {
    const [sub, z, seg] = k.split('|');
    if (z !== from.zoneId || seg !== from.segment) continue;
    const old = P[priceKey(sub, to.zoneId, to.segment)];
    if (old === undefined) add++; else if (old === v) keep++; else if (overwrite) change++; else keep++;
  }
  async function go() {
    setBusy(true); setErr('');
    try {
      const r = await repo.catalog.copyPrices(from, to, overwrite);
      await onDone(`Copied. ${r.added} added, ${r.updated} changed, ${r.skipped} left as they were.`); onClose();
    } catch (e) { setErr((e as Error).message); setBusy(false); }
  }
  return (
    <Modal title="Copy prices" onClose={onClose}>
      <div className="row">
        <ZoneSelect id="cf" label="From zone" zones={zones} value={from.zoneId} onChange={(v) => setFrom({ ...from, zoneId: v })} />
        <div className="field"><label htmlFor="cfs">Segment</label>
          <select id="cfs" className="input" value={from.segment} onChange={(e) => setFrom({ ...from, segment: e.target.value as Segment })}>{SEGMENTS.map((s) => <option key={s}>{s}</option>)}</select></div>
      </div>
      <div className="row">
        <ZoneSelect id="ct" label="To zone" zones={zones} value={to.zoneId} onChange={(v) => setTo({ ...to, zoneId: v })} />
        <div className="field"><label htmlFor="cts">Segment</label>
          <select id="cts" className="input" value={to.segment} onChange={(e) => setTo({ ...to, segment: e.target.value as Segment })}>{SEGMENTS.map((s) => <option key={s}>{s}</option>)}</select></div>
      </div>
      <label className="row small"><input type="checkbox" checked={overwrite} onChange={(e) => setOverwrite(e.target.checked)} /> Replace prices the target already has (otherwise only empty prices are filled)</label>
      {same ? <div className="banner err">Pick a different zone or segment to copy to.</div>
        : <div className="banner info" role="status">{add} will be added, {change} will change, {keep} stay as they are.</div>}
      {err && <div className="banner err" role="alert">{err}</div>}
      <div className="actions"><button className="btn" onClick={onClose} disabled={busy}>Cancel</button>
        <button className="btn primary" onClick={go} disabled={busy || same || add + change === 0}>{busy ? 'Copying...' : 'Copy prices'}</button></div>
    </Modal>
  );
}

type Scope = 'cell' | 'zone' | 'city' | 'all';

/** Raise or lower many prices by a percent, with a before and after preview. */
export function BulkDialog({ cats, zones, P, zone, segment, onDone, onClose }: {
  cats: Category[]; zones: Zone[]; P: PriceMatrix; zone: Zone; segment: Segment; onDone(msg: string): Promise<void>; onClose(): void;
}) {
  const [scope, setScope] = useState<Scope>('cell');
  const [cat, setCat] = useState('');
  const [pct, setPct] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const n = Number(pct);
  const valid = pct.trim() !== '' && Number.isFinite(n) && n !== 0 && n >= -90 && n <= 500;
  const zoneSet = scope === 'all' ? zones : scope === 'city' ? zones.filter((z) => z.city === zone.city) : [zone];
  const segSet = scope === 'cell' || scope === 'city' || scope === 'all' ? [segment] : SEGMENTS;
  const subs = items(cats).filter((s) => !cat || s.categoryId === cat);
  const rows = zoneSet.flatMap((z) => segSet.flatMap((seg) => subs.map((s) => ({ z, seg, s, key: priceKey(s.id, z.id, seg) }))))
    .filter((r) => P[r.key] !== undefined)
    .map((r) => ({ ...r, old: P[r.key], next: valid ? applyPercent(P[r.key], n) : P[r.key] }))
    .filter((r) => r.next !== r.old);
  async function go() {
    setBusy(true); setErr('');
    try {
      const r = await repo.catalog.bulkChange(rows.map((x) => x.key), n, note);
      await onDone(`Changed ${r.changed} prices by ${n > 0 ? '+' : ''}${n}%. Orders already placed keep their price.`); onClose();
    } catch (e) { setErr((e as Error).message); setBusy(false); }
  }
  return (
    <Modal title="Change prices by a percent" onClose={onClose}>
      <div className="row">
        <div className="field grow"><label htmlFor="bs">Which prices</label>
          <select id="bs" className="input" value={scope} onChange={(e) => setScope(e.target.value as Scope)}>
            <option value="cell">{zone.name}, {segment}</option>
            <option value="zone">{zone.name}, both segments</option>
            <option value="city">All {zone.city} zones, {segment}</option>
            <option value="all">Every zone, {segment}</option>
          </select></div>
        <div className="field grow"><label htmlFor="bc">Scrap</label>
          <select id="bc" className="input" value={cat} onChange={(e) => setCat(e.target.value)}>
            <option value="">All scrap</option>{cats.filter((c) => c.active !== false).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
        <div className="field"><label htmlFor="bp">Percent (+ or -)</label>
          <input id="bp" className="input" style={{ width: 110 }} inputMode="decimal" placeholder="e.g. 5 or -3" value={pct} onChange={(e) => setPct(e.target.value)} autoFocus /></div>
      </div>
      <div className="field"><label htmlFor="bn">Reason (kept in the price history)</label><input id="bn" className="input" value={note} onChange={(e) => setNote(e.target.value)} /></div>
      {pct.trim() !== '' && !valid && <div className="banner err" role="alert">Enter a percent between -90 and 500, not 0.</div>}
      {valid && (
        <div className="stack">
          <div className="banner info" role="status">{rows.length === 0 ? 'No price would change.' : `${rows.length} prices will change. Rounded to the nearest 50 paise.`}</div>
          {rows.length > 0 && (
            <div className="tablewrap" style={{ maxHeight: 220, overflow: 'auto' }}>
              <table>
                <thead><tr><th>Zone</th><th>Item</th><th className="right">Now</th><th className="right">After</th></tr></thead>
                <tbody>{rows.slice(0, 60).map((r) => (
                  <tr key={r.key}><td>{r.z.name}{scope === 'zone' ? <span className="muted small"> {r.seg}</span> : null}</td><td>{r.s.name}</td><td className="right">{rupees(r.old)}</td><td className="right">{rupees(r.next)}</td></tr>
                ))}</tbody>
              </table>
            </div>
          )}
          {rows.length > 60 && <div className="hint">Showing the first 60 of {rows.length}.</div>}
        </div>
      )}
      {err && <div className="banner err" role="alert">{err}</div>}
      <div className="actions"><button className="btn" onClick={onClose} disabled={busy}>Cancel</button>
        <button className="btn primary" onClick={go} disabled={busy || !valid || rows.length === 0}>{busy ? 'Changing...' : `Change ${rows.length} prices`}</button></div>
    </Modal>
  );
}

/** Every change to one price: when, who, old to new, and where it came from. */
export function HistoryDialog({ priceKeyStr, title, onClose }: { priceKeyStr: string; title: string; onClose(): void }) {
  const { data, error, isLoading } = useQuery({ queryKey: ['priceHistory', priceKeyStr], queryFn: () => repo.catalog.priceHistory(priceKeyStr) });
  return (
    <Modal title={`Price history: ${title}`} onClose={onClose}>
      {error && <div className="banner err" role="alert">{(error as Error).message}</div>}
      {isLoading && <div className="muted">Loading...</div>}
      {data && data.length === 0 && <div className="muted">No changes recorded yet. This price has not been edited since history started.</div>}
      {data && data.length > 0 && (
        <div className="tablewrap" style={{ maxHeight: 320, overflow: 'auto' }}>
          <table>
            <thead><tr><th>When</th><th>Who</th><th className="right">Change</th><th>How</th></tr></thead>
            <tbody>{data.map((h, i) => (
              <tr key={i}>
                <td>{when(h.at)}</td><td className="small">{h.by}</td>
                <td className="right">{h.fromPaise === undefined ? 'set to' : `${rupees(h.fromPaise)} to`} <strong>{rupees(h.toPaise)}</strong></td>
                <td className="small">{h.how}{h.note ? <div className="muted">{h.note}</div> : null}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      <div className="actions"><button className="btn" onClick={onClose}>Close</button></div>
    </Modal>
  );
}
