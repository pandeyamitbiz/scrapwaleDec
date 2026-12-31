import { useState } from 'react';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { repo } from '../data/repo';
import type { RatingPerson } from '../data/types';
import { useDebounced } from './DataTable';

/** Filter box: type a name, ID or phone and pick one vendor or customer who has ratings. */
export function PersonFilter({ kind, value, onPick }: { kind: 'vendor' | 'customer'; value: RatingPerson | null; onPick(p: RatingPerson | null): void }) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const dq = useDebounced(q);
  const list = useQuery({ queryKey: ['rating-people', kind, dq], enabled: open, queryFn: () => repo.ratings.people(kind, dq), placeholderData: keepPreviousData });
  const label = kind === 'vendor' ? 'Vendor' : 'Customer';
  if (value) return (
    <span className="row" style={{ gap: 4 }}><span className="badge info">{label}: {value.name}</span>
      <button className="btn sm ghost" aria-label={`Remove ${kind} filter`} onClick={() => onPick(null)}>✕</button></span>);
  return (
    <span style={{ position: 'relative' }} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }} onKeyDown={(e) => { if (e.key === 'Escape') setOpen(false); }}>
      <input className="input" style={{ width: 170 }} placeholder={`${label}: all`} aria-label={`Filter by ${kind}`} value={q} onFocus={() => setOpen(true)} onChange={(e) => { setQ(e.target.value); setOpen(true); }} />
      {open && (
        <div className="card" style={{ position: 'absolute', zIndex: 20, top: '100%', left: 0, width: 280, maxHeight: 280, overflow: 'auto', padding: 4 }}>
          {list.error ? <div className="small" role="alert" style={{ padding: 8 }}>{(list.error as Error).message}</div>
            : !list.data ? <div className="muted small" style={{ padding: 8 }}>Loading...</div>
            : list.data.length === 0 ? <div className="muted small" style={{ padding: 8 }}>No {kind} with ratings matches.</div>
            : list.data.map((p) => (
              <button key={p.id} className="btn ghost" style={{ display: 'block', width: '100%', height: 'auto', textAlign: 'left', padding: '6px 8px' }} onClick={() => { onPick(p); setQ(''); setOpen(false); }}>
                {p.name}<div className="muted small">{p.id} · ending {p.last4} · {p.ratings} rating{p.ratings === 1 ? '' : 's'}</div></button>))}
        </div>)}
    </span>
  );
}
