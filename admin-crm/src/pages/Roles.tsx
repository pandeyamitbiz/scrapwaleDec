import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { repo } from '../data/repo';
import { useAuth } from '../auth';
import { PERMISSION_GROUPS, type Permission, type Role } from '../data/types';
import { Badge, ConfirmDialog, ErrorBox, Modal, PageHead, Skeleton } from '../components/ui';

export function RolesPage() {
  const { staff } = useAuth();
  const qc = useQueryClient();
  const { data, error, isLoading } = useQuery({ queryKey: ['roles'], queryFn: () => repo.roles.list() });
  const [sel, setSel] = useState('');
  const [draft, setDraft] = useState<Permission[]>([]);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [adding, setAdding] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const actor = staff?.email ?? '';

  const role = data?.find((r) => r.id === sel) ?? data?.[0];
  useEffect(() => { if (role) { setSel(role.id); setDraft(role.permissions); setMsg(null); } }, [role?.id, role?.permissions.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  if (error) return <ErrorBox error={error} />;
  if (isLoading || !data || !role) return <Skeleton n={6} />;

  const dirty = [...draft].sort().join() !== [...role.permissions].sort().join();
  const toggle = (p: Permission) => setDraft(draft.includes(p) ? draft.filter((x) => x !== p) : [...draft, p]);
  const refresh = () => qc.invalidateQueries({ queryKey: ['roles'] });

  async function save() {
    try { await repo.roles.save({ ...role!, permissions: draft }, actor); await refresh(); setMsg({ ok: true, text: 'Saved. Staff get the change the next time they sign in.' }); }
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
              <span>{r.name}</span><span className="small">{r.members}</span>
            </button>
          ))}
        </div>
        <div className="card stack">
          <div className="row">
            <h2 className="grow">{role.name} {role.locked && <Badge tone="info">Locked: all permissions</Badge>}</h2>
            {!role.locked && <button className="btn danger" onClick={() => setDeleting(true)}>Delete role</button>}
            <button className="btn primary" disabled={role.locked || !dirty} onClick={save}>Save changes</button>
          </div>
          {msg && <div className={`banner ${msg.ok ? 'ok' : 'err'}`} role="status">{msg.text}</div>}
          {PERMISSION_GROUPS.map((g) => (
            <fieldset key={g.group} style={{ border: '1px solid var(--color-border)', borderRadius: 'var(--radius-crm)', padding: '8px 12px' }}>
              <legend className="small muted">{g.group}</legend>
              <div className="grid g2" style={{ gap: 6 }}>
                {g.items.map((it) => (
                  <label key={it.key} className="row small">
                    <input type="checkbox" disabled={role.locked} checked={role.locked || draft.includes(it.key)} onChange={() => toggle(it.key)} /> {it.label}
                  </label>
                ))}
              </div>
            </fieldset>
          ))}
          <div className="hint">Seeing a page needs its "see" permission. Dangerous actions (refund, suspend, cancel) have their own permission.</div>
        </div>
      </div>
      {adding && <NewRole actor={actor} onClose={() => setAdding(false)} onDone={async (id) => { await refresh(); setSel(id); }} />}
      {deleting && <ConfirmDialog title={`Delete ${role.name}?`} danger confirmLabel="Delete role" body="This cannot be undone. A role with staff in it cannot be deleted."
        onConfirm={async () => { await repo.roles.remove(role.id, actor); setSel(''); await refresh(); }} onClose={() => setDeleting(false)} />}
    </>
  );
}

function NewRole({ actor, onClose, onDone }: { actor: string; onClose(): void; onDone(id: string): Promise<void> }) {
  const [name, setName] = useState('');
  const [err, setErr] = useState('');
  async function go() {
    const r: Role = { id: name.trim().toLowerCase().replace(/\s+/g, '-'), name, permissions: [], locked: false, members: 0 };
    try { await repo.roles.save(r, actor); await onDone(r.id); onClose(); } catch (e) { setErr((e as Error).message); }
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
