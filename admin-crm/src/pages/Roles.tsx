import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { repo } from '../data/repo';
import { PERMISSION_GROUPS, type Permission, type Role } from '../data/types';
import { Badge, ConfirmDialog, ErrorBox, Modal, PageHead, Skeleton } from '../components/ui';

export function RolesPage() {
  const qc = useQueryClient();
  const { data, error, isLoading } = useQuery({ queryKey: ['roles'], queryFn: () => repo.roles.list() });
  const [sel, setSel] = useState('');
  const [draft, setDraft] = useState<Permission[]>([]);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState(false);
  const [toggling, setToggling] = useState(false);

  const role = data?.find((r) => r.id === sel) ?? data?.[0];
  useEffect(() => { if (role) { setSel(role.id); setDraft(role.permissions); setMsg(null); setEditing(false); } }, [role?.id, role?.permissions.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  if (error) return <ErrorBox error={error} />;
  if (isLoading || !data || !role) return <Skeleton n={6} />;

  const dirty = [...draft].sort().join() !== [...role.permissions].sort().join();
  const toggle = (p: Permission) => setDraft(draft.includes(p) ? draft.filter((x) => x !== p) : [...draft, p]);
  const refresh = () => qc.invalidateQueries({ queryKey: ['roles'] });

  async function save() {
    try { await repo.roles.save({ ...role!, permissions: draft }); await refresh(); setEditing(false); setMsg({ ok: true, text: 'Saved. Staff get the change on their next request, or when they return to the tab.' }); }
    catch (e) { setMsg({ ok: false, text: (e as Error).message }); }
  }

  return (
    <>
      <PageHead title="Roles and permissions" sub="What each kind of staff member can open and do. Every change is audited."
        actions={<button className="btn primary" onClick={() => setAdding(true)}>New role</button>} />
      <div className="grid" style={{ gridTemplateColumns: '240px 1fr' }}>
        <div className="card stack" style={{ gap: 4, alignSelf: 'start' }}>
          {data.map((r) => (
            <button key={r.id} className={`btn ${r.id === role.id ? 'primary' : 'ghost'}`} style={{ textAlign: 'left', justifyContent: 'space-between', display: 'flex' }} onClick={() => setSel(r.id)}>
              <span style={r.active ? undefined : { opacity: 0.6 }}>{r.name}{!r.active && ' (inactive)'}</span><span className="small">{r.members}</span>
            </button>
          ))}
        </div>
        <div className="card stack">
          <div className="row">
            <h2 className="grow">{role.name} {role.locked && <Badge tone="info">Locked: all permissions</Badge>} <Badge tone={role.active ? 'good' : 'mute'}>{role.active ? 'Active' : 'Inactive'}</Badge> {editing && <Badge tone="warn">Editing</Badge>}</h2>
            {!role.locked && !editing && <button className={`btn ${role.active ? 'danger' : ''}`} onClick={() => setToggling(true)}>{role.active ? 'Deactivate' : 'Activate'}</button>}
            {!role.locked && !editing && <button className="btn" onClick={() => setEditing(true)}>Edit permissions</button>}
            {editing && <button className="btn" onClick={() => { setEditing(false); setDraft(role.permissions); setMsg(null); }}>Cancel</button>}
            {editing && <button className="btn primary" disabled={!dirty} onClick={save}>Save changes</button>}
          </div>
          {msg && <div className={`banner ${msg.ok ? 'ok' : 'err'}`} role="status">{msg.text}</div>}
          {PERMISSION_GROUPS.map((g) => (
            <fieldset key={g.group} style={{ border: '1px solid var(--color-border)', borderRadius: 'var(--radius-crm)', padding: '8px 12px' }}>
              <legend className="small muted">{g.group}</legend>
              <div className="grid g2" style={{ gap: 6 }}>
                {g.items.map((it) => (
                  <label key={it.key} className="row small">
                    <input type="checkbox" disabled={role.locked || !editing} checked={role.locked || draft.includes(it.key)} onChange={() => toggle(it.key)} /> {it.label}
                  </label>
                ))}
              </div>
            </fieldset>
          ))}
          <div className="hint">Seeing a page needs its "see" permission. Dangerous actions (refund, suspend, cancel) have their own permission.</div>
        </div>
      </div>
      {adding && <NewRole onClose={() => setAdding(false)} onDone={async (id) => { await refresh(); setSel(id); }} />}
      {toggling && <ConfirmDialog title={`${role.active ? 'Deactivate' : 'Activate'} ${role.name}?`} danger={role.active} confirmLabel={role.active ? 'Deactivate' : 'Activate'}
        body={role.active ? 'Nobody new can be given this role. Roles are never deleted, so the history stays. A role with active staff cannot be deactivated.' : 'This role can be given to staff again.'}
        onConfirm={async () => { await repo.roles.setActive(role.id, !role.active); await refresh(); }} onClose={() => setToggling(false)} />}
    </>
  );
}

function NewRole({ onClose, onDone }: { onClose(): void; onDone(id: string): Promise<void> }) {
  const [name, setName] = useState('');
  const [err, setErr] = useState('');
  async function go() {
    const r: Role = { id: name.trim().toLowerCase().replace(/\s+/g, '-'), name, permissions: [], locked: false, active: true, members: 0 };
    try { await repo.roles.save(r); await onDone(r.id); onClose(); } catch (e) { setErr((e as Error).message); }
  }
  return (
    <Modal title="New role" onClose={onClose}>
      <div className="field"><label htmlFor="rn">Role name</label><input id="rn" className="input" value={name} onChange={(e) => setName(e.target.value)} autoFocus /></div>
      <div className="hint">It starts with no permissions. Tick what it needs after creating it.</div>
      {err && <div className="banner err" role="alert">{err}</div>}
      <div className="actions"><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" onClick={go}>Create</button></div>
    </Modal>
  );
}
