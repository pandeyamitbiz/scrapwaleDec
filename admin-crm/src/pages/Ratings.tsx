import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { repo } from '../data/repo';
import { useAuth } from '../auth';
import type { Rating, RatingPerson, RatingStatus } from '../data/types';
import { when } from '../format';
import { DataTable, type Column } from '../components/DataTable';
import { PersonFilter } from '../components/PersonFilter';
import { Badge, ConfirmDialog, Modal, PageHead } from '../components/ui';

type Act = 'keep' | 'hide-comment' | 'remove' | 'restore';

/** What a vendor is asked about a customer (keys are stored with each rating). */
const PARAM_LABEL: Record<string, string> = { behaviour: 'Polite and respectful', ready: 'Scrap ready on time', accuracy: 'Scrap matched the booking', payment: 'Smooth payment and PIN', access: 'Easy to find and reach' };
const stars = (n: number) => '★'.repeat(n) + '☆'.repeat(5 - n);
const statusTone: Record<RatingStatus, 'good' | 'warn' | 'bad'> = { Visible: 'good', 'Comment hidden': 'warn', Removed: 'bad' };

/** Which actions make sense for a rating in its current state. */
function actionsFor(r: Rating): Act[] {
  if (r.status === 'Removed') return ['restore'];
  if (r.status === 'Comment hidden') return ['remove', 'restore'];
  return r.report ? ['keep', 'hide-comment', 'remove'] : ['hide-comment', 'remove'];
}
const LABEL: Record<Act, string> = { keep: 'Keep it', 'hide-comment': 'Hide comment', remove: 'Remove rating', restore: 'Restore' };

export function RatingsPage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const [sel, setSel] = useState<Rating | null>(null);
  const [act, setAct] = useState<Act | null>(null);
  const [tick, setTick] = useState(0);
  const [vendor, setVendor] = useState<RatingPerson | null>(null);
  const [customer, setCustomer] = useState<RatingPerson | null>(null);
  const who = { vendorId: vendor?.id ?? '', customerId: customer?.id ?? '' };
  const counts = useQuery({ queryKey: ['ratings-counts', tick, who], queryFn: () => repo.ratings.counts(who) });
  const c = counts.data;
  /** Adds " (n)" to each option once the counts have loaded. */
  const withCounts = (key: 'report' | 'stars' | 'status' | 'direction', label: string, options: string[]) => ({
    key, label, options,
    labels: c ? { '': `${label}: all (${c.all})`, ...Object.fromEntries(options.map((o) => [o, `${o} (${c.by[key][o] ?? 0})`])) } : undefined,
  });
  const vendorLink = (r: Rating, name: string) => <Link to={`/vendors/${r.vendorId}`} onClick={(e) => e.stopPropagation()}>{name}</Link>;

  const cols: Column<Rating>[] = [
    { key: 'stars', header: 'Stars', sortable: true, render: (r) => <span style={r.stars <= 2 ? { color: 'var(--color-danger-text)' } : undefined} aria-label={`${r.stars} of 5`}>{stars(r.stars)}</span> },
    { key: 'comment', header: 'Comment', render: (r) => (
      <span style={r.status !== 'Visible' ? { opacity: 0.6 } : undefined}>
        {r.status === 'Visible' ? r.comment : <i>{r.status === 'Removed' ? 'Removed by a moderator' : 'Comment hidden'}</i>}
      </span>) },
    { key: 'who', header: 'From → about', render: (r) => <>{r.direction === 'Vendor to customer' ? vendorLink(r, r.fromName) : r.fromName} → {r.direction === 'Customer to vendor' ? vendorLink(r, r.aboutName) : r.aboutName}<div className="muted small">{r.direction}</div></> },
    { key: 'orderId', header: 'Order', render: (r) => <span className="mono">{r.orderId}</span> },
    { key: 'at', header: 'Date', sortable: true, render: (r) => <span className="muted small">{when(r.at)}</span> },
    { key: 'status', header: 'Status', render: (r) => (
      <span className="row">
        <Badge tone={statusTone[r.status]}>{r.status}</Badge>
        {r.report && r.status === 'Visible' && <Badge tone="bad">Reported</Badge>}
      </span>) },
  ];

  const body: Record<Act, string> = {
    keep: 'The report is closed and the rating stays as it is.',
    'hide-comment': 'The words are hidden from everyone. The stars still count in the average.',
    remove: `The stars and the words are both out. ${sel?.direction === 'Customer to vendor' ? `${sel.aboutName}'s average is worked out again without it.` : ''}`,
    restore: 'The rating goes back to normal and counts again.',
  };

  return (
    <>
      <PageHead title="Ratings" sub="Ratings are never deleted. Hiding or removing keeps the record and the reason." />
      <div className="row" style={{ marginBottom: 8 }}><PersonFilter kind="vendor" value={vendor} onPick={setVendor} /><PersonFilter kind="customer" value={customer} onPick={setCustomer} /></div>
      {/* Picking a person shows all their ratings, not only the reported ones, so the table starts again without the report filter. */}
      <DataTable key={vendor || customer ? 'person' : 'queue'} name="ratings" refreshKey={tick} columns={cols} fetch={(p) => repo.ratings.list(p)} onRow={(r) => setSel(r)}
        searchPlaceholder="Search order, name or comment"
        initialFilters={vendor || customer ? {} : { report: 'Waiting for a decision' }}
        pinned={who} onClear={() => { setVendor(null); setCustomer(null); }}
        filters={[
          withCounts('report', 'Reports', ['Waiting for a decision']),
          withCounts('stars', 'Stars', ['1', '2', '3', '4', '5']),
          withCounts('status', 'Status', ['Visible', 'Comment hidden', 'Removed']),
          withCounts('direction', 'Direction', ['Customer to vendor', 'Vendor to customer']),
        ]}
        empty={vendor || customer ? 'No ratings match these filters.' : 'Nothing waiting. Clear the filter to see every rating.'} />

      {sel && !act && (
        <Modal title={`Rating on ${sel.orderId}`} onClose={() => setSel(null)}>
          <dl className="kv">
            <dt>Stars</dt><dd><span aria-label={`${sel.stars} of 5`}>{stars(sel.stars)}</span> <Badge tone={statusTone[sel.status]}>{sel.status}</Badge></dd>
            <dt>From</dt><dd>{sel.direction === 'Vendor to customer' ? vendorLink(sel, sel.fromName) : sel.fromName}</dd>
            <dt>About</dt><dd>{sel.direction === 'Customer to vendor' ? vendorLink(sel, sel.aboutName) : sel.aboutName} <span className="muted small">({sel.direction})</span></dd>
            <dt>When</dt><dd>{when(sel.at)}</dd>
            <dt>Order</dt><dd><Link to={`/orders/${sel.orderId}`}>{sel.orderId}</Link></dd>
          </dl>
          {sel.params && <dl className="kv">{Object.entries(sel.params).map(([k, n]) => <span key={k} style={{ display: 'contents' }}><dt>{PARAM_LABEL[k] ?? k}</dt><dd><span aria-label={`${n} of 5`}>{stars(n)}</span></dd></span>)}</dl>}
          <div className="card" style={{ margin: '12px 0' }}>{sel.comment || <span className="muted">No comment.</span>}</div>
          {sel.report && <div className="banner err">Reported by {sel.report.by}: {sel.report.reason}</div>}
          {sel.moderation && <div className="hint">{sel.status} by {sel.moderation.by} on {when(sel.moderation.at)}. Reason: {sel.moderation.note}</div>}
          <div className="actions">
            <button className="btn" onClick={() => setSel(null)}>Close</button>
            {can('ratings.moderate')
              ? actionsFor(sel).map((a) => (
                <button key={a} className={`btn ${a === 'remove' ? 'danger' : a === 'keep' || a === 'restore' ? 'primary' : ''}`} onClick={() => setAct(a)}>{LABEL[a]}</button>))
              : <span className="muted small">Your role cannot moderate ratings.</span>}
          </div>
        </Modal>
      )}
      {sel && act && (
        <ConfirmDialog title={`${LABEL[act]}?`} body={body[act]} confirmLabel={LABEL[act]} danger={act === 'remove'}
          reasonLabel={act === 'keep' || act === 'restore' ? 'Note (optional)' : 'Reason (kept in the audit log)'} reasonRequired={act === 'hide-comment' || act === 'remove'}
          onConfirm={async (r) => { await repo.ratings.moderate(sel.id, act, r); setTick((t) => t + 1); await qc.invalidateQueries(); setSel(null); }}
          onClose={() => setAct(null)} />
      )}
    </>
  );
}
