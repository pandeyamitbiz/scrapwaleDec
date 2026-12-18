import { useState, type ReactNode } from 'react';
import type { OrderStatus, SubState, KycStatus } from '../data/types';

type Tone = 'good' | 'warn' | 'bad' | 'info' | 'mute';

export function Badge({ tone = 'mute', children }: { tone?: Tone; children: ReactNode }) {
  return <span className={`badge ${tone}`}>{children}</span>;
}

const orderTone: Record<OrderStatus, Tone> = {
  Scheduled: 'mute', Searching: 'warn', Assigned: 'info', Enroute: 'info', Arrived: 'info', Verifying: 'warn',
  Completed: 'good', Cancelled: 'mute', NoVendorFound: 'bad', Disputed: 'bad',
};
export const OrderBadge = ({ s }: { s: OrderStatus }) => (
  <Badge tone={orderTone[s]}>{s === 'NoVendorFound' ? 'No vendor found' : s === 'Disputed' ? 'Under review' : s}</Badge>
);
export const KycBadge = ({ s }: { s: KycStatus | 'NA' }) =>
  s === 'NA' ? <span className="muted">-</span>
    : s === 'Incomplete' ? <Badge tone="mute">Not sent</Badge>
    : <Badge tone={s === 'Approved' ? 'good' : s === 'Pending' ? 'warn' : 'bad'}>{s}</Badge>;
/** The vendor gets no new orders until the setup fee is paid and KYC is in. */
export const PendingBadge = () => <Badge tone="warn">Pending</Badge>;
const subTone: Record<SubState, Tone> = { Trial: 'info', Active: 'good', Grace: 'warn', Expired: 'bad', Free: 'mute' };
export const SuspendedBadge = () => <Badge tone="bad">Suspended</Badge>;
export const SubBadge = ({ s }: { s: SubState }) => <Badge tone={subTone[s]}>{s}</Badge>;

export function PageHead({ title, sub, actions }: { title: string; sub?: string; actions?: ReactNode }) {
  return (
    <div className="page-head">
      <div><h1>{title}</h1>{sub && <div className="muted small">{sub}</div>}</div>
      <div className="row">{actions}</div>
    </div>
  );
}

export function Modal({ title, children, onClose }: { title: string; children: ReactNode; onClose(): void }) {
  return (
    <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()} onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title}>
        <h2>{title}</h2>
        {children}
      </div>
    </div>
  );
}

/** Confirm dialog with an optional required reason. Errors from onConfirm show inside the dialog. */
export function ConfirmDialog(props: {
  title: string; body?: ReactNode; confirmLabel: string; danger?: boolean;
  reasonLabel?: string; reasonRequired?: boolean; onConfirm(reason: string): Promise<unknown>; onClose(): void;
}) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  async function go() {
    if (props.reasonLabel && props.reasonRequired && !reason.trim()) { setErr('Please write a reason.'); return; }
    setBusy(true); setErr('');
    try { await props.onConfirm(reason.trim()); props.onClose(); }
    catch (e) { setErr((e as Error).message); setBusy(false); }
  }
  return (
    <Modal title={props.title} onClose={props.onClose}>
      {props.body && <div className="small">{props.body}</div>}
      {props.reasonLabel && (
        <div className="field"><label>{props.reasonLabel}</label>
          <textarea className="input" value={reason} onChange={(e) => setReason(e.target.value)} autoFocus /></div>
      )}
      {err && <div className="banner err" role="alert">{err}</div>}
      <div className="actions">
        <button className="btn" onClick={props.onClose} disabled={busy}>Cancel</button>
        <button className={`btn ${props.danger ? 'danger' : 'primary'}`} onClick={go} disabled={busy}>{busy ? 'Working...' : props.confirmLabel}</button>
      </div>
    </Modal>
  );
}

export const Skeleton = ({ n = 4 }: { n?: number }) => (
  <div className="stack" style={{ padding: 16 }}>
    {Array.from({ length: n }, (_, i) => <div key={i} className="skeleton" style={{ width: `${90 - i * 12}%` }} />)}
  </div>
);
export const ErrorBox = ({ error, retry }: { error: unknown; retry?(): void }) => (
  <div className="banner err row" role="alert">
    <span className="grow">{(error as Error)?.message ?? 'Something went wrong.'}</span>
    {retry && <button className="btn sm" onClick={retry}>Try again</button>}
  </div>
);
