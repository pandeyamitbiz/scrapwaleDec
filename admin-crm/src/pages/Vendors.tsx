import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { repo } from '../data/repo';
import { useAuth } from '../auth';
import type { KycDoc, Vendor } from '../data/types';
import { when } from '../format';
import { DataTable, type Column } from '../components/DataTable';
import { Badge, ConfirmDialog, ErrorBox, KycBadge, Modal, PageHead, Skeleton, SubBadge } from '../components/ui';

export function VendorsPage() {
  const nav = useNavigate();
  const cols: Column<Vendor>[] = [
    { key: 'id', header: 'ID', sortable: true, render: (v) => <span className="mono">{v.id}</span> },
    { key: 'shop', header: 'Shop', sortable: true, render: (v) => <>{v.shop}<div className="muted small">{v.owner} · {v.phone}</div></> },
    { key: 'city', header: 'City', sortable: true, render: (v) => v.city },
    { key: 'kyc', header: 'KYC', render: (v) => <KycBadge s={v.kyc} /> },
    { key: 'sub', header: 'Fee plan', render: (v) => <SubBadge s={v.sub} /> },
    { key: 'online', header: 'Now', render: (v) => <Badge tone={v.online ? 'good' : 'mute'}>{v.online ? 'Online' : 'Offline'}</Badge> },
    { key: 'rating', header: 'Rating', sortable: true, className: 'right', render: (v) => `★ ${v.rating}` },
    { key: 'completed', header: 'Pickups', sortable: true, className: 'right', render: (v) => v.completed },
  ];
  return (
    <>
      <PageHead title="Vendors" sub="Onboarding, KYC and fee plan status" />
      <DataTable name="vendors" columns={cols} fetch={(p) => repo.vendors.list(p)} onRow={(v) => nav(`/vendors/${v.id}`)}
        searchPlaceholder="Search shop, owner, phone or ID"
        filters={[
          { key: 'kyc', label: 'KYC', options: ['Pending', 'Approved', 'Rejected'] },
          { key: 'sub', label: 'Fee plan', options: ['Trial', 'Active', 'Grace', 'Expired', 'Free'] },
          { key: 'city', label: 'City', options: repo.catalog.cities() },
        ]} />
    </>
  );
}

/** Opens one KYC file through a short-lived link. Asking for the link is what writes the audit entry. */
function DocViewer({ vendorId, doc, actor, onClose }: { vendorId: string; doc: KycDoc; actor: string; onClose(): void }) {
  const [file, setFile] = useState<{ url: string; mime: string; expiresAt: string } | null>(null);
  const [err, setErr] = useState('');
  const [expired, setExpired] = useState(false);
  const [n, setN] = useState(0);
  const req = useRef<{ n: number; p: ReturnType<typeof repo.vendors.openDoc> } | null>(null);
  useEffect(() => {
    let live = true, t: ReturnType<typeof setTimeout> | undefined;
    setFile(null); setExpired(false); setErr('');
    // One request per open, even though React runs effects twice in development: a second request would write a second audit entry.
    if (!req.current || req.current.n !== n) req.current = { n, p: repo.vendors.openDoc(vendorId, doc.id, actor) };
    req.current.p.then((f) => {
      if (!live) return;
      setFile(f);
      t = setTimeout(() => { setExpired(true); setFile(null); }, Math.max(0, +new Date(f.expiresAt) - Date.now()));
    }).catch((e) => live && setErr((e as Error).message));
    return () => { live = false; if (t) clearTimeout(t); };
  }, [vendorId, doc.id, actor, n]);
  return (
    <Modal title={doc.kind} onClose={onClose}>
      {err && <div className="banner err" role="alert">{err}</div>}
      {!file && !err && !expired && <Skeleton n={3} />}
      {expired && <div className="banner">The link ran out after 5 minutes. Open the file again to keep reading it.</div>}
      {file && (file.mime === 'application/pdf'
        ? <iframe title={doc.kind} src={file.url} style={{ width: '100%', height: 420, border: 0 }} />
        : <img src={file.url} alt={`${doc.kind}, ${doc.fileName}`} style={{ width: '100%', borderRadius: 8 }} />)}
      <div className="hint" style={{ marginTop: 8 }}>This view was written to the audit log. Do not copy, forward or screenshot KYC files.</div>
      <div className="actions">
        {expired && <button className="btn" onClick={() => setN(n + 1)}>Open again</button>}
        <button className="btn primary" onClick={onClose}>Close</button>
      </div>
    </Modal>
  );
}

export function VendorDetailPage() {
  const { id = '' } = useParams();
  const { staff, can } = useAuth();
  const qc = useQueryClient();
  const [dlg, setDlg] = useState<'approve' | 'reject' | 'suspend' | 'reinstate' | null>(null);
  const [doc, setDoc] = useState<KycDoc | null>(null);
  const { data: v, error, isLoading, refetch } = useQuery({ queryKey: ['vendor', id], queryFn: () => repo.vendors.get(id) });
  const actor = staff?.email ?? 'unknown';
  const done = async () => { await qc.invalidateQueries(); };
  if (error) return <ErrorBox error={error} retry={() => refetch()} />;
  if (isLoading || !v) return <Skeleton n={8} />;
  const suspended = v.kyc === 'Approved' && v.sub === 'Expired' && !v.online;

  return (
    <>
      <PageHead title={v.shop} sub={`${v.id} · ${v.owner} · ${v.phone}`}
        actions={<>
          {can('vendors.kyc') && v.kyc !== 'Approved' && <button className="btn primary" onClick={() => setDlg('approve')}>Approve KYC</button>}
          {can('vendors.kyc') && v.kyc === 'Pending' && <button className="btn danger" onClick={() => setDlg('reject')}>Reject KYC</button>}
          {can('vendors.kyc') && v.kyc === 'Approved' && (suspended
            ? <button className="btn" onClick={() => setDlg('reinstate')}>Reinstate</button>
            : <button className="btn danger" onClick={() => setDlg('suspend')}>Suspend</button>)}
        </>} />
      <p className="small"><Link to="/vendors">← All vendors</Link></p>
      {v.kyc === 'Rejected' && <div className="banner err" style={{ marginBottom: 16 }}>Rejected: {v.kycReason}</div>}
      <div className="grid g2">
        <div className="card">
          <h2>Shop</h2>
          <dl className="kv">
            <dt>KYC</dt><dd><KycBadge s={v.kyc} /></dd>
            <dt>City</dt><dd>{v.city}</dd>
            <dt>GSTIN</dt><dd>{v.gstin ?? <span className="muted">Not given</span>}</dd>
            <dt>Serves</dt><dd>{v.segments.join(' and ')}</dd>
            <dt>Takes</dt><dd>{v.categories.join(', ')}</dd>
            <dt>Radius</dt><dd>{v.radiusKm} km</dd>
            <dt>Joined</dt><dd>{when(v.joinedAt)}</dd>
          </dl>
          <h2 style={{ marginTop: 16 }}>KYC files</h2>
          <table>
            <tbody>
              {v.kycDocs.map((d) => (
                <tr key={d.id}>
                  <td>{d.kind}<div className="muted small">{d.fileName} · {d.sizeKb} KB · uploaded {when(d.uploadedAt)}</div></td>
                  <td className="right">{can('vendors.kyc')
                    ? <button className="btn sm" onClick={() => setDoc(d)}>View</button>
                    : <span className="muted small">Needs KYC permission</span>}</td>
                </tr>
              ))}
              {v.kycDocs.length === 0 && <tr><td className="muted">No files uploaded yet.</td></tr>}
            </tbody>
          </table>
          <div className="hint" style={{ marginTop: 10 }}>Files are private. Each view opens a link that stops working after 5 minutes, and is written to the audit log.</div>
        </div>
        <div className="card">
          <h2>Fee plan and performance</h2>
          <dl className="kv">
            <dt>Plan</dt><dd>{v.planName} <SubBadge s={v.sub} /></dd>
            <dt>Valid until</dt><dd>{v.planEnds ? when(v.planEnds) : '-'}</dd>
            <dt>Rating</dt><dd>★ {v.rating}</dd>
            <dt>Pickups done</dt><dd>{v.completed}</dd>
            <dt>Cancel rate</dt><dd>{v.cancelRate}%</dd>
            <dt>Status now</dt><dd><Badge tone={v.online ? 'good' : 'mute'}>{v.online ? 'Online' : 'Offline'}</Badge></dd>
          </dl>
        </div>
      </div>

      {doc && <DocViewer vendorId={v.id} doc={doc} actor={actor} onClose={() => setDoc(null)} />}
      {dlg === 'approve' && <ConfirmDialog title="Approve this vendor?" confirmLabel="Approve" body={`${v.shop} can go online and receive orders once their fee plan is in order.`}
        onConfirm={async () => { await repo.vendors.decideKyc(v.id, 'Approved', '', actor); await done(); }} onClose={() => setDlg(null)} />}
      {dlg === 'reject' && <ConfirmDialog title="Reject KYC" danger confirmLabel="Reject" reasonLabel="What should the vendor fix? (they will see this)" reasonRequired
        onConfirm={async (r) => { await repo.vendors.decideKyc(v.id, 'Rejected', r, actor); await done(); }} onClose={() => setDlg(null)} />}
      {dlg === 'suspend' && <ConfirmDialog title="Suspend this vendor?" danger confirmLabel="Suspend" body="They go offline now and stop getting orders. Their history stays."
        onConfirm={async () => { await repo.vendors.setSuspended(v.id, true, actor); await done(); }} onClose={() => setDlg(null)} />}
      {dlg === 'reinstate' && <ConfirmDialog title="Reinstate this vendor?" confirmLabel="Reinstate"
        onConfirm={async () => { await repo.vendors.setSuspended(v.id, false, actor); await done(); }} onClose={() => setDlg(null)} />}
    </>
  );
}
