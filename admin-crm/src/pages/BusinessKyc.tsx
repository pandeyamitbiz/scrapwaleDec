import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../auth';
import { repo } from '../data/repo';
import type { BusinessKyc } from '../data/types';
import { when } from '../format';
import { Badge, ConfirmDialog, ErrorBox, Modal, PageHead, Skeleton } from '../components/ui';

const tone = { Pending: 'warn', Approved: 'good', Rejected: 'bad' } as const;
const DOC = { gst: 'GST certificate', pan: 'PAN card' } as const;

/**
 * Business (Industry) customers asking to sell industry scrap. They send business details, GSTIN, PAN and the two documents from the app.
 * Until staff approve here they can look around but not book. Same permission as vendor KYC.
 */
export function BusinessKycPage() {
  const qc = useQueryClient();
  const { can } = useAuth();
  const [filter, setFilter] = useState<BusinessKyc['status'] | 'All'>('Pending');
  const [doc, setDoc] = useState<{ c: BusinessKyc; kind: 'gst' | 'pan' } | null>(null);
  const [decide, setDecide] = useState<{ c: BusinessKyc; approve: boolean } | null>(null);
  const { data, error, isLoading, refetch } = useQuery({ queryKey: ['business-kyc', filter], queryFn: () => repo.customers.kycQueue(filter) });
  if (error) return <ErrorBox error={error} retry={() => refetch()} />;
  if (isLoading || !data) return <Skeleton n={5} />;
  const mayDecide = can('vendors.kyc');
  const done = async () => { setDecide(null); await qc.invalidateQueries(); };
  return (
    <>
      <PageHead title="Business KYC" sub="Customers who asked to sell industry scrap. Check the details against the GST certificate and PAN card, then approve or send it back with a reason the customer sees in the app." />
      <div className="row" style={{ marginBottom: 12 }}>
        <select className="input" aria-label="Status" value={filter} onChange={(e) => setFilter(e.target.value as BusinessKyc['status'] | 'All')}>
          <option>Pending</option><option>Approved</option><option>Rejected</option><option>All</option>
        </select>
      </div>
      {data.length === 0 ? <div className="empty">{filter === 'Pending' ? 'Nobody is waiting for approval.' : `No ${filter === 'All' ? '' : `${filter.toLowerCase()} `}business requests.`}</div> : (
        <div className="tablewrap"><table>
          <thead><tr><th>Business</th><th>Owner and phone</th><th>GSTIN and PAN</th><th>Address</th><th>Documents</th><th>Status</th><th /></tr></thead>
          <tbody>{data.map((c) => (
            <tr key={c.id}>
              <td><b>{c.biz}</b><div className="muted small">{c.type} · sent {when(c.submittedAt)}</div></td>
              <td>{c.owner}<div className="muted small">{c.phone}</div></td>
              <td className="small"><span className="mono">{c.gstin}</span><br /><span className="mono">{c.pan}</span></td>
              <td className="small">{c.address || <span className="muted">None</span>}</td>
              <td><div className="row">{(['gst', 'pan'] as const).map((k) => c.docs[k]
                ? <button key={k} className="btn sm" onClick={() => setDoc({ c, kind: k })}>{k === 'gst' ? 'GST' : 'PAN'}</button>
                : <span key={k} className="muted small">{k === 'gst' ? 'GST' : 'PAN'} missing</span>)}</div></td>
              <td><Badge tone={tone[c.status]}>{c.status}</Badge>
                {c.status === 'Rejected' && c.reason && <div className="muted small">{c.reason}</div>}
                {c.reviewedBy && <div className="muted small">{c.reviewedBy}{c.reviewedAt ? `, ${when(c.reviewedAt)}` : ''}</div>}</td>
              <td className="right">{c.status === 'Pending' && mayDecide && <div className="row" style={{ justifyContent: 'flex-end' }}>
                <button className="btn sm primary" disabled={!c.docs.gst || !c.docs.pan} title={!c.docs.gst || !c.docs.pan ? 'A document is missing' : undefined} onClick={() => setDecide({ c, approve: true })}>Approve</button>
                <button className="btn sm danger" onClick={() => setDecide({ c, approve: false })}>Send back</button></div>}</td>
            </tr>))}</tbody>
        </table></div>
      )}
      {doc && <DocViewer c={doc.c} kind={doc.kind} onClose={() => setDoc(null)} />}
      {decide && (decide.approve
        ? <ConfirmDialog title={`Approve ${decide.c.biz}?`} confirmLabel="Approve" onConfirm={async () => { await repo.customers.reviewKyc(decide.c.id, true); await done(); }} onClose={() => setDecide(null)}
            body="The business can book industry scrap pickups straight away, and gets a notification in the app." />
        : <ConfirmDialog title={`Send ${decide.c.biz} back`} danger confirmLabel="Send back" reasonLabel="What should they fix? (the customer sees this in the app)" reasonRequired
            onConfirm={async (reason) => { await repo.customers.reviewKyc(decide.c.id, false, reason); await done(); }} onClose={() => setDecide(null)} />)}
    </>
  );
}

/** Opens one document through a short-lived link. Asking for the link is what writes the audit entry. */
function DocViewer({ c, kind, onClose }: { c: BusinessKyc; kind: 'gst' | 'pan'; onClose(): void }) {
  const [file, setFile] = useState<{ url: string; mime: string } | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    let live = true;
    repo.customers.openKycDoc(c.id, kind).then((f) => live && setFile(f)).catch((e) => live && setErr((e as Error).message));
    return () => { live = false; };
  }, [c.id, kind]);
  return (
    <Modal title={`${DOC[kind]}: ${c.biz}`} onClose={onClose}>
      {err && <div className="banner err" role="alert">{err}</div>}
      {!file && !err && <Skeleton n={3} />}
      {file && (file.mime === 'application/pdf'
        ? <iframe title={DOC[kind]} src={file.url} style={{ width: '100%', height: 420, border: 0 }} />
        : <img src={file.url} alt={DOC[kind]} style={{ width: '100%', borderRadius: 8 }} />)}
      <div className="hint" style={{ marginTop: 8 }}>This view was written to the audit log. Do not copy, forward or screenshot KYC files.</div>
      <div className="actions"><button className="btn primary" onClick={onClose}>Close</button></div>
    </Modal>
  );
}
