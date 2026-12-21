import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { repo } from '../data/repo';
import type { ItemRequest } from '../data/types';
import { when } from '../format';
import { Badge, ErrorBox, Modal, PageHead, Skeleton } from '../components/ui';

const UNITS = ['kg', 'ton', 'pc', 'nos', 'pair', 'set', 'dozen', 'm', 'ft', 'l'];
const tone = { Pending: 'warn', Approved: 'good', Mapped: 'info', Rejected: 'bad' } as const;
type Mode = 'approve' | 'map' | 'reject';

/** Scrap items vendors asked for. Categories and items stay the admin's: approve it into a category, point it at an item we have, or say no. */
export function ItemRequestsPage() {
  const qc = useQueryClient();
  const [filter, setFilter] = useState<ItemRequest['status'] | ''>('Pending');
  const [sel, setSel] = useState<{ r: ItemRequest; mode: Mode } | null>(null);
  const { data, error, isLoading, refetch } = useQuery({ queryKey: ['item-requests', filter], queryFn: () => repo.itemRequests.list(filter || undefined) });
  const cats = useQuery({ queryKey: ['categories'], queryFn: () => repo.catalog.categories() });
  if (error) return <ErrorBox error={error} retry={() => refetch()} />;
  if (isLoading || !data) return <Skeleton n={5} />;
  return (
    <>
      <PageHead title="Vendor item requests" sub="Scrap items vendors want to buy that are not in our list. Approving adds the item to a category you choose; prices are then set in the price matrix." />
      <div className="row" style={{ marginBottom: 12 }}>
        <select className="input" aria-label="Status" value={filter} onChange={(e) => setFilter(e.target.value as ItemRequest['status'] | '')}>
          <option value="">All</option><option>Pending</option><option>Approved</option><option>Mapped</option><option>Rejected</option>
        </select>
      </div>
      {data.length === 0 ? <div className="empty">No requests{filter ? ` that are ${filter.toLowerCase()}` : ''}.</div> : (
        <div className="tablewrap"><table>
          <thead><tr><th>Item asked for</th><th>Vendor</th><th>Their note</th><th>Status</th><th>When</th><th /></tr></thead>
          <tbody>{data.map((r) => (
            <tr key={r.id}>
              <td><b>{r.name}</b><div className="muted small">per {r.unit}{r.category ? ` · they suggested ${r.category}` : ''}</div></td>
              <td><Link to={`/vendors/${r.vendorId}`}>{r.vendor}</Link><div className="muted small">{r.phone}</div></td>
              <td className="small">{r.note || <span className="muted">None</span>}</td>
              <td><Badge tone={tone[r.status]}>{r.status}</Badge>{r.status !== 'Pending' && <div className="muted small">{r.item ? `${r.category} / ${r.item}` : ''}{r.adminNote ? ` · ${r.adminNote}` : ''}<br />{r.decidedBy}, {when(r.decidedAt!)}</div>}</td>
              <td className="muted small">{when(r.at)}</td>
              <td className="right">{r.status === 'Pending' && <div className="row" style={{ justifyContent: 'flex-end' }}>
                <button className="btn sm primary" onClick={() => setSel({ r, mode: 'approve' })}>Add to catalog</button>
                <button className="btn sm" onClick={() => setSel({ r, mode: 'map' })}>Same as existing</button>
                <button className="btn sm danger" onClick={() => setSel({ r, mode: 'reject' })}>Reject</button></div>}</td>
            </tr>))}</tbody>
        </table></div>
      )}
      {sel && <Decide r={sel.r} mode={sel.mode} cats={cats.data ?? []} onClose={() => setSel(null)} onDone={async () => { setSel(null); await qc.invalidateQueries(); }} />}
    </>
  );
}

function Decide({ r, mode, cats, onClose, onDone }: { r: ItemRequest; mode: Mode; cats: { id: string; name: string; subtypes: { id: string; name: string }[] }[]; onClose(): void; onDone(): Promise<void> }) {
  const [name, setName] = useState(r.name);
  const [unit, setUnit] = useState(r.unit);
  const [cat, setCat] = useState(r.categoryId ?? '');
  const [item, setItem] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const go = async () => {
    setBusy(true); setErr('');
    try {
      if (mode === 'approve') await repo.itemRequests.approve(r.id, { categoryId: cat, name, unit, note });
      else if (mode === 'map') await repo.itemRequests.map(r.id, item, note);
      else await repo.itemRequests.reject(r.id, note);
      await onDone();
    } catch (e) { setErr((e as Error).message); setBusy(false); }
  };
  const ok = mode === 'approve' ? !!cat && name.trim().length >= 2 : mode === 'map' ? !!item : note.trim().length > 0;
  return (
    <Modal title={mode === 'approve' ? `Add "${r.name}" to the catalog` : mode === 'map' ? `"${r.name}" is an item we already have` : `Reject "${r.name}"`} onClose={onClose}>
      <div className="stack">
        {mode === 'approve' && <>
          <div className="field"><label htmlFor="irName">Item name</label><input id="irName" className="input" value={name} onChange={(e) => setName(e.target.value)} /></div>
          <div className="field"><label htmlFor="irCat">Category</label>
            <select id="irCat" className="input" value={cat} onChange={(e) => setCat(e.target.value)}><option value="">Choose a category</option>{cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
            <span className="hint">The vendor also starts buying this category.</span></div>
          <div className="field"><label htmlFor="irUnit">Unit</label><select id="irUnit" className="input" value={unit} onChange={(e) => setUnit(e.target.value)}>{UNITS.map((u) => <option key={u}>{u}</option>)}</select></div>
        </>}
        {mode === 'map' && <div className="field"><label htmlFor="irItem">Existing item</label>
          <select id="irItem" className="input" value={item} onChange={(e) => setItem(e.target.value)}><option value="">Choose an item</option>
            {cats.map((c) => <optgroup key={c.id} label={c.name}>{c.subtypes.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</optgroup>)}</select>
          <span className="hint">The vendor starts buying that item's category. Nothing new is added to the catalog.</span></div>}
        <div className="field"><label htmlFor="irNote">{mode === 'reject' ? 'Reason (the vendor sees this)' : 'Note to the vendor (optional)'}</label><input id="irNote" className="input" value={note} onChange={(e) => setNote(e.target.value)} /></div>
        {err && <div className="banner err" role="alert">{err}</div>}
        <div className="actions"><button className="btn" onClick={onClose}>Cancel</button>
          <button className={`btn ${mode === 'reject' ? 'danger' : 'primary'}`} disabled={busy || !ok} onClick={() => void go()}>{mode === 'approve' ? 'Add to catalog' : mode === 'map' ? 'Link it' : 'Reject'}</button></div>
      </div>
    </Modal>
  );
}
