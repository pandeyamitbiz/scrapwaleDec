import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { repo } from '../data/repo';
import { useAuth } from '../auth';
import { Badge, ErrorBox, Modal, PageHead, Skeleton } from '../components/ui';

const slug = (s: string) => s.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || `x-${Date.now()}`;

interface NameDialog { title: string; name: string; active?: boolean; showActive: boolean; save(name: string, active: boolean): Promise<void> }

function NameModal({ d, onClose }: { d: NameDialog; onClose(): void }) {
  const [name, setName] = useState(d.name);
  const [active, setActive] = useState(d.active ?? true);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function go() {
    setBusy(true); setErr('');
    try { await d.save(name, active); onClose(); } catch (e) { setErr((e as Error).message); setBusy(false); }
  }
  return (
    <Modal title={d.title} onClose={onClose}>
      <div className="field"><label htmlFor="nm">Name</label>
        <input id="nm" className="input" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && go()} autoFocus /></div>
      {d.showActive && (
        <label className="row small"><input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} /> Active (shown in the apps and price matrix)</label>
      )}
      {err && <div className="banner err" role="alert">{err}</div>}
      <div className="actions"><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={busy} onClick={go}>Save</button></div>
    </Modal>
  );
}

export function CatalogPage() {
  const { staff } = useAuth();
  const qc = useQueryClient();
  const [dlg, setDlg] = useState<NameDialog | null>(null);
  const { data, error, isLoading } = useQuery({ queryKey: ['categories'], queryFn: () => repo.catalog.categories() });
  const actor = staff?.email ?? '';
  const refresh = () => qc.invalidateQueries({ queryKey: ['categories'] });
  if (error) return <ErrorBox error={error} />;
  if (isLoading || !data) return <Skeleton n={6} />;

  return (
    <>
      <PageHead title="Scrap catalog" sub="Categories and the items customers pick. Items are hidden, never deleted, so old orders keep their names."
        actions={<button className="btn primary" onClick={() => setDlg({
          title: 'New category', name: '', showActive: false,
          save: async (n) => { await repo.catalog.saveCategory({ id: slug(n), name: n }, actor); await refresh(); },
        })}>New category</button>} />
      <div className="grid g2">
        {data.map((c) => (
          <div className="card" key={c.id} style={c.active === false ? { opacity: 0.65 } : undefined}>
            <div className="row" style={{ marginBottom: 8 }}>
              <h2 className="grow">{c.name} {c.active === false && <Badge>Hidden</Badge>}</h2>
              <button className="btn sm" onClick={() => setDlg({
                title: `Edit ${c.name}`, name: c.name, active: c.active !== false, showActive: true,
                save: async (n, a) => { await repo.catalog.saveCategory({ id: c.id, name: n, active: a }, actor); await refresh(); },
              })}>Edit</button>
            </div>
            <table>
              <tbody>
                {c.subtypes.map((s) => (
                  <tr key={s.id} style={s.active === false ? { opacity: 0.6 } : undefined}>
                    <td>{s.name}</td>
                    <td>{s.active === false && <Badge>Hidden</Badge>}</td>
                    <td className="right"><button className="btn sm ghost" onClick={() => setDlg({
                      title: `Edit ${s.name}`, name: s.name, active: s.active !== false, showActive: true,
                      save: async (n, a) => { await repo.catalog.saveSubtype(c.id, { id: s.id, name: n, active: a }, actor); await refresh(); await qc.invalidateQueries({ queryKey: ['prices'] }); },
                    })}>Edit</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <button className="btn sm" style={{ marginTop: 8 }} onClick={() => setDlg({
              title: `New item in ${c.name}`, name: '', showActive: false,
              save: async (n) => { await repo.catalog.saveSubtype(c.id, { id: `${c.id}-${slug(n)}`, name: n }, actor); await refresh(); await qc.invalidateQueries({ queryKey: ['prices'] }); },
            })}>Add item</button>
          </div>
        ))}
      </div>
      <div className="hint" style={{ marginTop: 8 }}>A new item has no price yet. Set its Default price in the <Link to="/prices">price matrix</Link> before customers can pick it.</div>
      {dlg && <NameModal d={dlg} onClose={() => setDlg(null)} />}
    </>
  );
}

export function CitiesPage() {
  const { staff } = useAuth();
  const qc = useQueryClient();
  const [dlg, setDlg] = useState<NameDialog | null>(null);
  const { data, error, isLoading } = useQuery({ queryKey: ['allCities'], queryFn: () => repo.catalog.allCities() });
  const actor = staff?.email ?? '';
  const refresh = () => qc.invalidateQueries();
  if (error) return <ErrorBox error={error} />;
  if (isLoading || !data) return <Skeleton n={4} />;
  return (
    <>
      <PageHead title="Cities" sub="Where Scrapwale takes orders. A city with no price override uses the Default price."
        actions={<button className="btn primary" onClick={() => setDlg({
          title: 'New city', name: '', showActive: false,
          save: async (n) => { await repo.catalog.saveCity({ id: slug(n), name: n, active: true }, actor); await refresh(); },
        })}>New city</button>} />
      <div className="tablewrap">
        <table>
          <thead><tr><th>City</th><th>Status</th><th /></tr></thead>
          <tbody>
            {data.map((c) => (
              <tr key={c.id}>
                <td>{c.name}</td>
                <td><Badge tone={c.active ? 'good' : 'mute'}>{c.active ? 'Active' : 'Paused'}</Badge></td>
                <td className="right"><button className="btn sm" onClick={() => setDlg({
                  title: `Edit ${c.name}`, name: c.name, active: c.active, showActive: true,
                  save: async (n, a) => { await repo.catalog.saveCity({ id: c.id, name: n, active: a }, actor); await refresh(); },
                })}>Edit</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {dlg && <NameModal d={dlg} onClose={() => setDlg(null)} />}
    </>
  );
}
