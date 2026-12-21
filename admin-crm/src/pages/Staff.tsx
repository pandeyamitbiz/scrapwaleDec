import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { repo } from '../data/repo';
import { useAuth } from '../auth';
import type { StaffMember } from '../data/types';
import { Badge, ConfirmDialog, ErrorBox, Modal, PageHead, Skeleton } from '../components/ui';
import { when } from '../format';

export function StaffPage() {
  const qc = useQueryClient();
  const { staff: me, refresh: refreshMe } = useAuth();
  const staffQ = useQuery({ queryKey: ['staff'], queryFn: () => repo.staff.list() });
  const rolesQ = useQuery({ queryKey: ['roles'], queryFn: () => repo.roles.list() });
  const [editing, setEditing] = useState<StaffMember | 'new' | null>(null);
  const [toggling, setToggling] = useState<StaffMember | null>(null);
  const [resetting, setResetting] = useState<StaffMember | null>(null);

  const [pwFor, setPwFor] = useState<StaffMember | null>(null);
  const [temp, setTemp] = useState<{ name: string; password: string } | null>(null);

  if (staffQ.error) return <ErrorBox error={staffQ.error} retry={() => staffQ.refetch()} />;
  if (staffQ.isLoading || !staffQ.data || !rolesQ.data) return <Skeleton n={6} />;
  const roles = rolesQ.data;
  const superAdminRoles = new Set(roles.filter((r) => r.locked).map((r) => r.name));
  const activeSupers = staffQ.data.filter((s) => s.active && superAdminRoles.has(s.role)).length;
  const refresh = async () => { await Promise.all([qc.invalidateQueries({ queryKey: ['staff'] }), qc.invalidateQueries({ queryKey: ['roles'] }), qc.invalidateQueries({ queryKey: ['audit'] }), qc.invalidateQueries({ queryKey: ['audit-options'] })]); await refreshMe(); };
  const isLastSuper = (s: StaffMember) => s.active && superAdminRoles.has(s.role) && activeSupers <= 1;

  return (
    <>
      <PageHead title="Staff" sub="Who can sign in to this CRM, and their role. Every change is audited. A disabled person is signed out on their next action."
        actions={<button className="btn primary" onClick={() => setEditing('new')}>Add staff</button>} />
      <div className="tablewrap">
        <table>
          <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Added</th><th /></tr></thead>
          <tbody>
            {staffQ.data.map((s) => {
              const you = s.email === me?.email;
              return (
                <tr key={s.email}>
                  <td>{s.name} {you && <span className="muted small">(you)</span>}</td>
                  <td>{s.email}</td>
                  <td>{s.role}{isLastSuper(s) && <> <Badge tone="warn">Last Super Admin</Badge></>}</td>
                  <td>{s.active ? <Badge tone="good">Active</Badge> : <Badge tone="mute">Disabled</Badge>}
                    {s.authenticatorResetAt && <div className="muted small">Authenticator reset {when(s.authenticatorResetAt)}</div>}</td>
                  <td className="muted small">{when(s.addedAt)}</td>
                  <td>
                    <span className="row" style={{ justifyContent: 'flex-end' }}>
                      <button className="btn sm" onClick={() => setEditing(s)}>Edit</button>
                      <button className="btn sm" onClick={() => setResetting(s)}>Reset authenticator</button>
                      <button className="btn sm" disabled={you} title={you ? 'Use "Change my password" at the top' : undefined} onClick={() => setPwFor(s)}>Reset password</button>
                      <button className={`btn sm ${s.active ? 'danger' : ''}`} disabled={s.active && (you || isLastSuper(s))}
                        title={s.active && you ? 'You cannot disable your own account' : s.active && isLastSuper(s) ? 'The last Super Admin cannot be disabled' : undefined}
                        onClick={() => setToggling(s)}>{s.active ? 'Disable' : 'Enable'}</button>
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {editing && <StaffForm member={editing === 'new' ? null : editing} roleNames={roles.filter((r) => (!r.locked || superAdminRoles.has(me?.role ?? '')) && (r.active || (editing !== 'new' && editing.role === r.name))).map((r) => r.name)}
        lockRole={editing !== 'new' && (editing.email === me?.email || isLastSuper(editing))}
        onClose={() => setEditing(null)} onDone={refresh} />}
      {toggling && <ConfirmDialog title={toggling.active ? `Disable ${toggling.name}?` : `Enable ${toggling.name}?`} danger={toggling.active}
        confirmLabel={toggling.active ? 'Disable' : 'Enable'}
        body={toggling.active ? 'They are signed out on their next action and cannot sign in again until you enable them. Their past actions stay in the audit log.' : 'They can sign in again with their role as it is now.'}
        onConfirm={async () => { await repo.staff.setActive(toggling.email, !toggling.active); await refresh(); }} onClose={() => setToggling(null)} />}
      {resetting && <ConfirmDialog title={`Reset authenticator for ${resetting.name}?`} confirmLabel="Reset authenticator"
        body="They set up a new authenticator app the next time they sign in."
        onConfirm={async () => { await repo.staff.resetAuthenticator(resetting.email); await refresh(); }} onClose={() => setResetting(null)} />}
      {pwFor && <ConfirmDialog title={`Reset password for ${pwFor.name}?`} confirmLabel="Reset password"
        body="They are signed out now. You get a one-time password to give them."
        onConfirm={async () => { const r = await repo.staff.resetPassword(pwFor.email); setTemp({ name: pwFor.name, password: r.tempPassword }); await refresh(); }} onClose={() => setPwFor(null)} />}
      {temp && <Modal title="Password reset" onClose={() => setTemp(null)}>
        <div className="small">Give {temp.name} this one-time password. It is shown only now. Ask them to change it after signing in.</div>
        <div className="mono card" style={{ padding: 12, userSelect: 'all' }}>{temp.password}</div>
        <div className="actions"><button className="btn primary" onClick={() => setTemp(null)}>Done</button></div>
      </Modal>}
    </>
  );
}

function StaffForm({ member, roleNames, lockRole, onClose, onDone }: { member: StaffMember | null; roleNames: string[]; lockRole: boolean; onClose(): void; onDone(): Promise<void> }) {
  const [email, setEmail] = useState(member?.email ?? '');
  const [name, setName] = useState(member?.name ?? '');
  const [role, setRole] = useState(member?.role ?? roleNames.find((r) => r !== 'Super Admin') ?? roleNames[0] ?? '');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [temp, setTemp] = useState('');
  async function go() {
    setBusy(true); setErr('');
    try { const r = await repo.staff.save({ email, name, role }); await onDone(); if (r.tempPassword) setTemp(r.tempPassword); else onClose(); }
    catch (e) { setErr((e as Error).message); setBusy(false); }
  }
  if (temp) return (
    <Modal title="Staff added" onClose={onClose}>
      <div className="small">Give {name} this one-time password. It is shown only now. They set up their authenticator app at first sign-in.</div>
      <div className="mono card" style={{ padding: 12, userSelect: 'all' }}>{temp}</div>
      <div className="actions"><button className="btn primary" onClick={onClose}>Done</button></div>
    </Modal>
  );
  return (
    <Modal title={member ? `Edit ${member.name}` : 'Add staff'} onClose={onClose}>
      <div className="field"><label htmlFor="se">Work email</label>
        <input id="se" className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} disabled={!!member} autoFocus={!member} /></div>
      <div className="field"><label htmlFor="sn">Name</label>
        <input id="sn" className="input" value={name} onChange={(e) => setName(e.target.value)} autoFocus={!!member} /></div>
      <div className="field"><label htmlFor="sr">Role</label>
        <select id="sr" className="input" value={role} onChange={(e) => setRole(e.target.value)} disabled={lockRole}>
          {roleNames.map((r) => <option key={r} value={r}>{r}</option>)}
        </select>
        {lockRole && <div className="hint">This role cannot be changed here: it is your own, or the last Super Admin.</div>}
      </div>
      {err && <div className="banner err" role="alert">{err}</div>}
      <div className="actions"><button className="btn" onClick={onClose} disabled={busy}>Cancel</button>
        <button className="btn primary" onClick={go} disabled={busy}>{busy ? 'Saving...' : member ? 'Save' : 'Add staff'}</button></div>
    </Modal>
  );
}
