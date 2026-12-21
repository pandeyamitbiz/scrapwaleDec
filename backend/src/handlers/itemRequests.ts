import { randomBytes } from 'node:crypto';
import { audit, bad, notFound } from '../db.js';
import { h, need, type Handler } from '../rpc.js';
import { iso } from '../views.js';

const UNITS = ['kg', 'ton', 'pc', 'nos', 'pair', 'set', 'dozen', 'm', 'ft', 'l'];
const slug = (s: string) => s.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const view = (r: any) => ({
  id: r.id, vendorId: r.vendor_id, vendor: r.shop, phone: r.phone, name: r.name, categoryId: r.category_id ?? undefined, category: r.category ?? undefined,
  unit: r.unit, note: r.note, status: r.status, subtypeId: r.subtype_id ?? undefined, item: r.item ?? undefined, adminNote: r.admin_note ?? undefined,
  decidedBy: r.decided_by ?? undefined, decidedAt: iso(r.decided_at) ?? undefined, at: iso(r.created_at)!,
});
const SELECT = `select r.*, v.shop, v.phone, c.name as category, s.name as item from vendor_item_requests r join vendors v on v.id = r.vendor_id
  left join categories c on c.id = r.category_id left join subtypes s on s.id = r.subtype_id`;

/** Scrap items vendors ask for beyond the catalog. Categories and items are only ever created here, by the admin. */
export const itemRequests: Record<string, Handler> = {
  'itemRequests.list': h('catalog.edit', async (ctx, status?: string) => {
    const where = status && ['Pending', 'Approved', 'Mapped', 'Rejected'].includes(status) ? 'where r.status = $1' : '';
    const rows = (await ctx.db.query(`${SELECT} ${where} order by (r.status = 'Pending') desc, r.created_at desc limit 200`, where ? [status] : [])).rows;
    return rows.map(view);
  }),
  'itemRequests.pendingCount': h('catalog.edit', async (ctx) => ({ n: Number((await ctx.db.query(`select count(*) n from vendor_item_requests where status = 'Pending'`)).rows[0].n) })),
  /** Adds the item to the catalog in `categoryId` (admin's choice), and gives the vendor that category. Prices are set afterwards in Prices. */
  'itemRequests.approve': h('catalog.edit', async (ctx, id: string, d: { categoryId: string; name?: string; unit?: string; note?: string }) => {
    const r = (await ctx.db.query('select * from vendor_item_requests where id = $1 for update', [id])).rows[0];
    if (!r) throw notFound(id);
    need(r.status === 'Pending', 'This request was already answered.');
    const cat = (await ctx.db.query('select * from categories where id = $1', [d?.categoryId])).rows[0];
    need(cat, 'Pick a category.');
    const name = (d.name ?? r.name).trim(); need(name.length >= 2, 'Give the item a name.');
    const unit = d.unit ?? r.unit; need(UNITS.includes(unit), 'Pick a unit from the list.');
    need(!(await ctx.db.query('select 1 from subtypes where category_id = $1 and lower(name) = lower($2)', [cat.id, name])).rowCount, 'This item already exists in the category. Use "Same as existing item" instead.');
    const sid = `${slug(cat.name)}-${slug(name)}-${randomBytes(2).toString('hex')}`;
    await ctx.db.query('insert into subtypes (id, category_id, name, unit) values ($1,$2,$3,$4)', [sid, cat.id, name, unit]);
    await ctx.db.query('insert into vendor_categories (vendor_id, category_id) values ($1,$2) on conflict do nothing', [r.vendor_id, cat.id]);
    await ctx.db.query(`update vendor_item_requests set status = 'Approved', subtype_id = $2, category_id = $3, admin_note = $4, decided_by = $5, decided_at = now() where id = $1`, [id, sid, cat.id, d.note?.trim() || null, ctx.actor]);
    await audit(ctx.db, ctx.actor, 'Vendor item request approved', `${id}: ${cat.name} / ${name}`);
    return { subtypeId: sid };
  }),
  /** The item already exists under another name: point the request at it. */
  'itemRequests.map': h('catalog.edit', async (ctx, id: string, subtypeId: string, note?: string) => {
    const r = (await ctx.db.query('select * from vendor_item_requests where id = $1 for update', [id])).rows[0];
    if (!r) throw notFound(id);
    need(r.status === 'Pending', 'This request was already answered.');
    const s = (await ctx.db.query('select * from subtypes where id = $1', [subtypeId])).rows[0];
    need(s, 'Pick an existing item.');
    await ctx.db.query('insert into vendor_categories (vendor_id, category_id) values ($1,$2) on conflict do nothing', [r.vendor_id, s.category_id]);
    await ctx.db.query(`update vendor_item_requests set status = 'Mapped', subtype_id = $2, category_id = $3, admin_note = $4, decided_by = $5, decided_at = now() where id = $1`, [id, s.id, s.category_id, note?.trim() || null, ctx.actor]);
    await audit(ctx.db, ctx.actor, 'Vendor item request mapped', `${id}: ${r.name} = ${s.name}`);
  }),
  'itemRequests.reject': h('catalog.edit', async (ctx, id: string, note: string) => {
    const r = (await ctx.db.query('select * from vendor_item_requests where id = $1 for update', [id])).rows[0];
    if (!r) throw notFound(id);
    need(r.status === 'Pending', 'This request was already answered.');
    if (!note?.trim()) throw bad('Say why, so the vendor knows.');
    await ctx.db.query(`update vendor_item_requests set status = 'Rejected', admin_note = $2, decided_by = $3, decided_at = now() where id = $1`, [id, note.trim(), ctx.actor]);
    await audit(ctx.db, ctx.actor, 'Vendor item request rejected', `${id}: ${r.name}`);
  }),
};
