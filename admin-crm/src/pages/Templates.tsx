import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { repo } from '../data/repo';
import type { NotificationTemplate } from '../data/types';
import { ago } from '../format';
import { Badge, ErrorBox, PageHead, Skeleton } from '../components/ui';

const SAMPLE: Record<string, string> = {
  order_id: 'SW-24150', vendor_shop: 'Sharma Kabadi', total: '₹1,240', area: 'Rohini', distance_km: '2.4', est_total: '₹950',
  shop: 'Sharma Kabadi', reason: 'Shop photo is blurred', days_left: '3', plan: 'Monthly', amount: '₹499', code: '482913',
};
const fill = (s: string) => s.replace(/\{(\w+)\}/g, (_, k: string) => SAMPLE[k] ?? `{${k}}`);
const LIMIT = 100;

export function TemplatesPage() {
  const qc = useQueryClient();
  const { data, error, isLoading } = useQuery({ queryKey: ['templates'], queryFn: () => repo.templates.list() });
  const [sel, setSel] = useState('');
  const [aud, setAud] = useState('');
  const [ch, setCh] = useState('');
  const [draft, setDraft] = useState<NotificationTemplate | null>(null);
  const [editing, setEditing] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const cur = data?.find((t) => t.id === sel) ?? data?.[0];
  useEffect(() => { if (cur) { setSel(cur.id); setDraft({ ...cur }); setEditing(false); } }, [cur?.id, cur?.updatedAt]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => setMsg(null), [cur?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const rows = useMemo(() => data?.filter((t) => (!aud || t.audience === aud) && (!ch || t.channel === ch)) ?? [], [data, aud, ch]);

  if (error) return <ErrorBox error={error} />;
  if (isLoading || !data) return <Skeleton n={8} />;
  if (!cur) return <><PageHead title="Notification templates" sub="The words in every push, WhatsApp and SMS." /><div className="empty">No templates found. Ask the developer to run the latest database migration.</div></>;
  if (!draft) return <Skeleton n={8} />;
  const dirty = JSON.stringify({ ...draft, updatedAt: '', updatedBy: '' }) !== JSON.stringify({ ...cur, updatedAt: '', updatedBy: '' });
  const set = (p: Partial<NotificationTemplate>) => setDraft({ ...draft, ...p });

  async function save() {
    try { await repo.templates.save(draft!); await qc.invalidateQueries({ queryKey: ['templates'] }); setEditing(false); setMsg({ ok: true, text: 'Saved. New messages use this text straight away.' }); }
    catch (e) { setMsg({ ok: false, text: (e as Error).message }); }
  }

  // Called as a function (not used as <Lang/>) so the inputs keep focus between keystrokes.
  const renderLang = ({ label, tk, bk, lang }: { label: string; tk: 'titleEn' | 'titleHi'; bk: 'bodyEn' | 'bodyHi'; lang: string }) => {
    const n = draft[bk].length, long = draft.channel !== 'SMS' && n > LIMIT;
    return (
      <div className="card stack" lang={lang} key={lang}>
        <h2>{label}</h2>
        <div className="field"><label htmlFor={tk}>Title</label>
          <input id={tk} className="input" disabled={!editing} value={draft[tk]} onChange={(e) => set({ [tk]: e.target.value })} /></div>
        <div className="field"><label htmlFor={bk}>Message</label>
          <textarea id={bk} className="input" disabled={!editing} value={draft[bk]} onChange={(e) => set({ [bk]: e.target.value })} />
          <span className={long ? 'err' : 'hint'}>{n} characters{long ? `. Aim for under ${LIMIT}, one action only.` : ''}</span></div>
        {editing && draft.variables.length > 0 && (
          <div className="row wrap">
            <span className="hint">Insert:</span>
            {draft.variables.map((v) => <button key={v} type="button" className="btn sm" onClick={() => set({ [bk]: `${draft[bk]}{${v}}` })}>{`{${v}}`}</button>)}
          </div>
        )}
        <div className="banner info" aria-label="Preview">
          <strong>{fill(draft[tk])}</strong><div>{fill(draft[bk])}</div>
        </div>
      </div>
    );
  };

  return (
    <>
      <PageHead title="Notification templates" sub="The words in every push, WhatsApp and SMS. English and Hindi are both required."
        actions={editing ? <><button className="btn" onClick={() => { setDraft({ ...cur }); setEditing(false); setMsg(null); }}>Cancel</button><button className="btn primary" disabled={!dirty} onClick={save}>Save changes</button></> : <button className="btn primary" onClick={() => setEditing(true)}>Edit this template</button>} />
      <div className="grid" style={{ gridTemplateColumns: '320px 1fr' }}>
        <div className="tablewrap" style={{ alignSelf: 'start' }}>
          <div className="toolbar">
            <select className="input" aria-label="Audience" value={aud} onChange={(e) => setAud(e.target.value)}><option value="">Audience: all</option><option>Customer</option><option>Vendor</option></select>
            <select className="input" aria-label="Channel" value={ch} onChange={(e) => setCh(e.target.value)}><option value="">Channel: all</option><option>Push</option><option>WhatsApp</option><option>SMS</option></select>
          </div>
          <table>
            <tbody>
              {rows.map((t) => (
                <tr key={t.id} className="click" style={t.id === cur.id ? { background: 'var(--color-primary-subtle)' } : undefined} onClick={() => setSel(t.id)}>
                  <td>{t.event}<div className="muted small">{t.audience} · {t.channel}</div></td>
                  <td className="right">{!t.active && <Badge>Inactive</Badge>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length === 0 && <div className="empty">No templates match.</div>}
        </div>
        <div className="stack">
          <div className="card row wrap">
            <div className="grow"><h2>{cur.event}</h2><div className="muted small">{cur.audience} · {cur.channel} · last edited {ago(cur.updatedAt)} by {cur.updatedBy}</div></div>
            {editing ? <label className="row small"><input type="checkbox" checked={draft.active} onChange={(e) => set({ active: e.target.checked })} /> Active (send this message)</label> : <Badge tone={cur.active ? 'good' : 'mute'}>{cur.active ? 'Active' : 'Inactive'}</Badge>}
          </div>
          {!draft.active && <div className="banner info">Inactive: nothing is sent for this event.</div>}
          {cur.variables.includes('code') && <div className="banner info">Login code message. It must keep {'{code}'} and should never ask the user to share it.</div>}
          {msg && <div className={`banner ${msg.ok ? 'ok' : 'err'}`} role="status">{msg.text}</div>}
          <div className="grid g2">
            {renderLang({ label: 'English', tk: 'titleEn', bk: 'bodyEn', lang: 'en' })}
            {renderLang({ label: 'हिन्दी (Hindi)', tk: 'titleHi', bk: 'bodyHi', lang: 'hi' })}
          </div>
          <div className="hint">Previews use sample values. No Hinglish in money, KYC or deletion text. Variables in curly brackets are filled in when the message is sent.</div>
        </div>
      </div>
    </>
  );
}
