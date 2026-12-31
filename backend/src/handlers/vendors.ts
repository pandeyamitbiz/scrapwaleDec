import { randomInt } from 'node:crypto';
import { audit, bad, notFound } from '../db.js';
import { h, paged, need, rupees, type Handler } from '../rpc.js';
import { loadVendors, ratingFromRow } from '../views.js';
import { setting } from '../matching.js';
import { emitToVendor, vendorUser } from '../notifications/emit.js';
import { dataUrl, removeFile } from '../vendor/files.js';
import { docLabels, kycGaps, latestUploads } from '../vendor/kycGaps.js';
import { syncDocs } from '../vendor/profile.js';
import type { Vendor, VendorPriceRow } from '../../../admin-crm/src/data/types.js';

const GSTIN = /^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z0-9]Z[A-Z0-9]$/;
const UPI = /^[\w.\-]{2,}@[A-Za-z][A-Za-z0-9.\-]{1,}$/;
const SERVE: Record<string, string[]> = { household: ['Household'], industry: ['Industry'], both: ['Household', 'Industry'] };
const digits10 = (s: string) => s.replace(/\D/g, '').slice(-10);
/** Keeps secrets out of the audit log: phone, GSTIN and UPI show only their last 4 characters. */
const mask = (s: unknown) => { const t = String(s ?? ''); return t ? `...${t.slice(-4)}` : 'empty'; };

const getVendor = async (db: any, id: string): Promise<Vendor> => { const [v] = await loadVendors(db, 'v.id = $1', [id]); if (!v) throw notFound(id); return v; };

const vendorRow = async (db: any, id: string) => (await db.query('select * from vendors where id = $1', [id])).rows[0];

const placeholderDoc = (v: Vendor, d: { kind: string; fileName: string; sizeKb: number }, viewer: string) => {
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const wm = Array.from({ length: 6 }, (_, i) => `<text x="${-40 + i * 150}" y="${120 + i * 70}" transform="rotate(-24 300 300)" font-size="20" fill="#000" opacity=".08">${esc(viewer)} ${esc(v.id)}</text>`).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="440" viewBox="0 0 640 440" font-family="Arial,sans-serif"><rect width="640" height="440" fill="#f4f1ea"/><rect x="24" y="24" width="592" height="392" rx="10" fill="#fff" stroke="#c9c4b8"/><text x="48" y="70" font-size="22" font-weight="700" fill="#222">${esc(d.kind)}</text><text x="48" y="100" font-size="14" fill="#555">${esc(v.owner)}  ·  ${esc(v.shop)}</text><text x="48" y="372" font-size="13" fill="#b42318" font-weight="700">SAMPLE ONLY. File storage is not connected yet.</text><text x="48" y="394" font-size="12" fill="#777">${esc(d.fileName)}  ·  ${d.sizeKb} KB</text>${wm}</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
};

export const vendors: Record<string, Handler> = {
  /** Filters: kyc, sub, city, status (Suspended / Not suspended). Default order: Pending first, longest waiting first, then newest. */
  'vendors.list': h('vendors.view', (ctx, p) => {
    const where: string[] = [];
    if (p.filters?.status === 'Suspended') where.push('v.suspended_at is not null');
    else if (p.filters?.status === 'Not suspended') where.push('v.suspended_at is null');
    return paged(ctx, {
      select: 'v.id', from: 'vendors v', where,
      search: ['v.id', 'v.shop', 'v.owner', 'v.phone'],
      // setupFee: Paid / Waived / Unpaid. pending: Yes / No (no new orders until the fee is paid and KYC is in).
      filters: { kyc: 'v.kyc', sub: 'v.sub', city: 'v.city', planName: 'v.plan_name',
        setupFee: `case when v.setup_fee_paid_at is not null then 'Paid' when v.setup_fee_waived_at is not null then 'Waived' else 'Unpaid' end`,
        pending: `case when v.kyc not in ('Pending','Approved') or (v.setup_fee_paid_at is null and v.setup_fee_waived_at is null and coalesce((select value::numeric from settings where key = 'vendor_setup_fee' and value ~ '^[0-9]+$'), 0) > 0) then 'Yes' else 'No' end` },
      sorts: { shop: 'v.shop', rating: 'v.rating', completed: 'v.completed', joinedAt: 'v.joined_at', city: 'v.city', kyc: 'v.kyc', sub: 'v.sub', id: 'v.id' },
      defaultSort: `(v.kyc = 'Pending') desc, case when v.kyc = 'Pending' then (select min(uploaded_at) from vendor_kyc_docs d where d.vendor_id = v.id) end asc nulls last, v.joined_at desc, v.id`,
      map: async (rows) => { const vs = await loadVendors(ctx.db, 'v.id = any($1)', [rows.map((r) => r.id)]); return rows.map((r) => vs.find((v) => v.id === r.id)!); },
    }, p);
  }),
  'vendors.get': h('vendors.view', async (ctx, id) => {
    const v = await getVendor(ctx.db, id);
    return { ...v, kycGaps: await kycGaps(ctx.db, await vendorRow(ctx.db, id)) };
  }),
  'vendors.remindKyc': h('vendors.kyc', async (ctx, id: string) => {
    const v = await getVendor(ctx.db, id);
    need(v.kyc === 'Incomplete' || v.kyc === 'Rejected', 'This vendor has nothing to send right now.');
    const day = new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10); // India date
    const u = await vendorUser(ctx.db, id);
    const key = `kyc.reminder:${id}:${day}`;
    need(!u || !(await ctx.db.query('select 1 from notifications where user_id = $1 and dedupe_key = $2', [u, key])).rowCount, 'A reminder already went out today. Try again tomorrow, or message them on WhatsApp.');
    await emitToVendor(ctx.db, id, 'kyc.reminder', key);
    await audit(ctx.db, ctx.actor, 'KYC reminder sent', id);
    const phones = u ? (await ctx.db.query(`select count(*)::int as n from device_tokens where user_id = $1 and app = 'vendor' and revoked_at is null and push_enabled`, [u])).rows[0].n as number : 0;
    return { phones };
  }),
  /** For a vendor stuck at "Not sent" whose files did arrive (they closed the app, or sending failed half way). */
  'vendors.takeKyc': h('vendors.kyc', async (ctx, id: string) => {
    const row = (await ctx.db.query('select * from vendors where id = $1 for update', [id])).rows[0];
    if (!row) throw notFound(id);
    need(row.kyc === 'Incomplete' || row.kyc === 'Rejected', 'This vendor is already past this step.');
    const g = await kycGaps(ctx.db, row);
    need(!g.missing.length, `Still missing: ${docLabels(g.missing)}.`);
    need(!g.redo.length, `The vendor has not sent a new photo yet for: ${docLabels(g.redo)}.`);
    need(!g.needsUpi, 'UPI ID is missing. Add it with Edit details first.');
    need(g.unsent.length || row.kyc === 'Incomplete', 'The vendor has not uploaded anything new since the rejection.');
    await syncDocs(ctx.db, id, await latestUploads(ctx.db, row.phone));
    await ctx.db.query(`update vendors set kyc = 'Pending', kyc_reason = null, submitted_at = now() where id = $1`, [id]);
    await audit(ctx.db, ctx.actor, 'KYC files taken for review', id);
  }),
  'vendors.decideKyc': h('vendors.kyc', async (ctx, id: string, decision: 'Approved' | 'Rejected', reason: string) => {
    const v = await getVendor(ctx.db, id);
    need(decision === 'Approved' || decision === 'Rejected', 'Pick Approved or Rejected.');
    if (v.kyc === 'Incomplete') {
      const g = await kycGaps(ctx.db, await vendorRow(ctx.db, id));
      throw bad(`This vendor has not sent KYC yet.${g.missing.length ? ` Missing: ${docLabels(g.missing)}.` : ' Their files are uploaded: take them for review first.'}`);
    }
    if (decision === 'Rejected') need(reason?.trim(), 'Give a reason so the vendor knows what to fix.');
    if (decision === 'Approved') {
      need(v.kycDocs.length > 0, 'This vendor has not uploaded any files yet.');
      const open = v.kycDocs.filter((d) => d.review?.ok !== true).map((d) => d.kind);
      need(!open.length, `Mark every file OK first. Still open: ${open.join(', ')}.`);
    }
    need(v.kyc !== decision, `This vendor is already ${decision.toLowerCase()}.`);
    await ctx.db.query('update vendors set kyc = $2, kyc_reason = $3, online = case when $2 = \'Rejected\' then false else online end where id = $1',
      [id, decision, decision === 'Rejected' ? reason.trim() : null]);
    // The free trial starts the day the shop is approved.
    if (decision === 'Approved') await ctx.db.query(`update vendors set plan_ends = now() + make_interval(days => $2) where id = $1 and plan_ends is null and sub = 'Trial'`, [id, await setting(ctx.db, 'trial_days', 30)]);
    await audit(ctx.db, ctx.actor, v.kyc === 'Approved' ? 'KYC withdrawn' : `KYC ${decision.toLowerCase()}`, id);
    await emitToVendor(ctx.db, id, decision === 'Approved' ? 'kyc.approved' : 'kyc.rejected', `kyc:${id}:${decision}:${Date.now()}`);
  }),
  /** Marks the one-time setup fee as handled by hand (paid offline, or forgiven). */
  'vendors.waiveSetupFee': h('vendors.kyc', async (ctx, id: string) => {
    const v = await getVendor(ctx.db, id);
    need(!v.setupFee.paid, 'The setup fee is already settled for this vendor.');
    await ctx.db.query('update vendors set setup_fee_waived_at = now(), setup_fee_waived_by = $2 where id = $1', [id, ctx.actor]);
    await audit(ctx.db, ctx.actor, 'Setup fee waived', id);
  }),
  'vendors.reviewDoc': h('vendors.kyc', async (ctx, vendorId: string, docId: string, ok: boolean | null, note?: string) => {
    const v = await getVendor(ctx.db, vendorId);
    const d = v.kycDocs.find((x) => x.id === docId);
    need(d, 'That file is not on this vendor.');
    if (ok === false) need(note?.trim(), 'Say what is wrong with this file so the vendor can fix it.');
    await ctx.db.query('update vendor_kyc_docs set review_ok = $2, review_note = $3, review_by = $4, review_at = $5 where id = $1',
      [docId, ok, ok === false ? note!.trim() : null, ok === null ? null : ctx.actor, ok === null ? null : new Date()]);
    await audit(ctx.db, ctx.actor, ok === null ? 'KYC file review cleared' : ok ? 'KYC file marked OK' : 'KYC file needs new photo', `${vendorId} ${d!.kind}`);
  }),
  'vendors.setSuspended': h('vendors.kyc', async (ctx, id: string, suspended: boolean, reason?: string) => {
    const v = await getVendor(ctx.db, id);
    if (suspended) {
      need(v.kyc === 'Approved', 'Only an approved vendor can be suspended.');
      need(!v.suspended, 'This vendor is already suspended.');
      need(reason?.trim(), 'Give a reason for the suspension.');
      await ctx.db.query('update vendors set suspended_reason = $2, suspended_by = $3, suspended_at = now(), online = false where id = $1', [id, reason!.trim(), ctx.actor]);
    } else {
      need(v.suspended, 'This vendor is not suspended.');
      await ctx.db.query('update vendors set suspended_reason = null, suspended_by = null, suspended_at = null where id = $1', [id]);
    }
    await audit(ctx.db, ctx.actor, suspended ? 'Vendor suspended' : 'Vendor reinstated', id);
  }),
  /**
   * Admin edits any detail of a vendor: owner, shop, business, phone, type, GSTIN, UPI, address, home pincode, location and who they buy from.
   * Only fields present in `patch` change. Every changed field is written to the audit log as old to new (phone, GSTIN and UPI masked).
   * The shop address cannot be changed in the vendor app (they ask support), so this is the only place it changes.
   */
  'vendors.update': h('vendors.edit', async (ctx, id: string, patch: Record<string, any>) => {
    const { rows: [cur] } = await ctx.db.query('select * from vendors where id = $1 for update', [id]);
    if (!cur) throw notFound(id);
    patch = patch ?? {};
    const str = (k: string, max: number) => { const x = patch[k]; return x === undefined ? undefined : String(x ?? '').trim().slice(0, max); };
    const next: Record<string, any> = {};
    const shop = str('shop', 80), owner = str('owner', 80), biz = str('biz', 120), address = str('address', 240);
    if (shop !== undefined) { need(shop, 'Shop name cannot be empty.'); next.shop = shop; }
    if (owner !== undefined) { need(owner, 'Owner name cannot be empty.'); next.owner = owner; }
    if (address !== undefined) { need(address, 'Shop address cannot be empty.'); next.address = address; }
    if (biz !== undefined) next.biz_name = biz || null;
    if (patch.vendorType !== undefined) { need(patch.vendorType === 'Individual' || patch.vendorType === 'Business', 'Pick Individual or Business.'); next.vendor_type = patch.vendorType; }
    if (patch.gstin !== undefined) { const g = String(patch.gstin ?? '').trim().toUpperCase(); need(!g || GSTIN.test(g), 'Enter a valid GSTIN.'); next.gstin = g || null; }
    if (patch.upiId !== undefined) { const u = String(patch.upiId ?? '').trim(); need(!u || UPI.test(u), 'Enter a valid UPI ID.'); next.upi_id = u || null; }
    if (patch.serve !== undefined) { need(SERVE[patch.serve], 'Pick who this vendor buys from.'); next.segments = SERVE[patch.serve]; }
    if (patch.phone !== undefined) {
      const ten = digits10(String(patch.phone));
      need(/^[6-9]\d{9}$/.test(ten), 'Enter a valid 10 digit mobile number.');
      if (ten !== digits10(cur.phone)) {
        const taken = await ctx.db.query(`select id from vendors where id <> $1 and right(regexp_replace(phone, '\\D', '', 'g'), 10) = $2`, [id, ten]);
        need(!taken.rowCount, `That number already belongs to vendor ${taken.rows[0]?.id}.`);
        const cust = await ctx.db.query(`select id from customers where right(regexp_replace(phone, '\\D', '', 'g'), 10) = $1`, [ten]);
        need(!cust.rowCount, 'That number is a customer account. One number cannot be both.');
        next.phone = `+91 ${ten}`;
      }
    }
    if (patch.pincode !== undefined) {
      const pin = String(patch.pincode ?? '').trim();
      const { rows: [p] } = await ctx.db.query('select * from pincodes where pincode = $1', [pin]);
      need(p, 'Not a known pincode. Add it under Pincodes first.');
      next.pincode = pin;
      next.city = p.city;
      // The hub position follows the pincode centre unless a map position is given too.
      if (pin !== cur.pincode && patch.lat === undefined && patch.lng === undefined) { next.lat = p.lat; next.lng = p.lng; next.loc_approx = true; }
    }
    if (patch.lat !== undefined || patch.lng !== undefined) {
      const lat = Number(patch.lat ?? cur.lat), lng = Number(patch.lng ?? cur.lng);
      need(Number.isFinite(lat) && lat >= 6 && lat <= 38 && Number.isFinite(lng) && lng >= 68 && lng <= 98, 'The shop location must be a point in India.');
      next.lat = lat; next.lng = lng; next.loc_approx = false;
    }
    const vt = next.vendor_type ?? cur.vendor_type ?? 'Individual', seg: string[] = next.segments ?? cur.segments;
    need(!(vt === 'Individual' && seg.includes('Industry')), 'Only a Business vendor can buy from industry.');
    need(vt !== 'Business' || (next.biz_name ?? cur.biz_name), 'Enter the business name for a Business vendor.');

    const labels: Record<string, string> = { shop: 'shop', owner: 'owner', phone: 'phone', city: 'city', gstin: 'GSTIN', upi_id: 'UPI', address: 'address', pincode: 'pincode',
      biz_name: 'business name', vendor_type: 'type', segments: 'buys from', lat: 'latitude', lng: 'longitude', loc_approx: 'location is approximate' };
    const secret = new Set(['phone', 'gstin', 'upi_id']);
    const changes: string[] = [];
    for (const [k, nv] of Object.entries(next)) {
      const ov = cur[k];
      if (JSON.stringify(ov ?? null) === JSON.stringify(nv ?? null)) { delete next[k]; continue; }
      changes.push(`${labels[k]}: ${secret.has(k) ? `${mask(ov)} to ${mask(nv)}` : `${ov ?? 'empty'} to ${nv ?? 'empty'}`}`);
    }
    need(changes.length, 'Nothing changed.');
    const keys = Object.keys(next);
    await ctx.db.query(`update vendors set ${keys.map((k, i) => `${k} = $${i + 2}`).join(', ')} where id = $1`, [id, ...keys.map((k) => next[k])]);
    // One vendor, one city: moving the shop to another city drops the service pincodes of the old one.
    if (next.city) {
      const gone = (await ctx.db.query('delete from vendor_service_pincodes sp using pincodes p where sp.vendor_id = $1 and p.pincode = sp.pincode and p.city <> $2 returning sp.pincode', [id, next.city])).rows;
      if (gone.length) changes.push(`service pincodes of the old city removed: ${gone.map((r) => r.pincode).join(', ')}`);
    }
    await audit(ctx.db, ctx.actor, 'Vendor details edited', `${id}: ${changes.join('; ')}`);
    return getVendor(ctx.db, id);
  }),
  /** Sets or clears the vendor's own price for items. `paise` null removes the row. Audited per item. */
  'vendors.setPriceList': h('vendors.edit', async (ctx, id: string, rows: { subtypeId: string; paise: number | null }[]) => {
    await getVendor(ctx.db, id);
    need(Array.isArray(rows) && rows.length > 0 && rows.length <= 500, 'Nothing to save.');
    const names = new Map((await ctx.db.query('select id, name from subtypes where id = any($1)', [rows.map((r) => String(r.subtypeId))])).rows.map((r) => [r.id as string, r.name as string]));
    const old = new Map((await ctx.db.query('select subtype_id, paise from vendor_price_list where vendor_id = $1', [id])).rows.map((r) => [r.subtype_id as string, r.paise as number]));
    const changes: string[] = [];
    for (const r of rows) {
      const sid = String(r.subtypeId);
      need(names.has(sid), 'That item is not in the catalog.');
      const before = old.get(sid);
      if (r.paise === null) {
        if (before === undefined) continue;
        await ctx.db.query('delete from vendor_price_list where vendor_id = $1 and subtype_id = $2', [id, sid]);
        changes.push(`${names.get(sid)} ${rupees(before)} to none`);
      } else {
        need(Number.isInteger(r.paise) && r.paise > 0 && r.paise <= 10_000_000, 'Every price must be more than 0.');
        if (before === r.paise) continue;
        await ctx.db.query(`insert into vendor_price_list (vendor_id, subtype_id, paise) values ($1,$2,$3)
          on conflict (vendor_id, subtype_id) do update set paise = excluded.paise, updated_at = now()`, [id, sid, r.paise]);
        changes.push(`${names.get(sid)} ${before === undefined ? 'none' : rupees(before)} to ${rupees(r.paise)}`);
      }
    }
    need(changes.length, 'Nothing changed.');
    await audit(ctx.db, ctx.actor, 'Vendor price list edited', `${id}: ${changes.join('; ')}`);
  }),
  /** Takes a vendor online or offline for support. Going online still needs an approved, unsuspended vendor with a live plan. */
  'vendors.setOnline': h('vendors.edit', async (ctx, id: string, online: boolean) => {
    const v = await getVendor(ctx.db, id);
    need(v.online !== !!online, `This vendor is already ${online ? 'online' : 'offline'}.`);
    if (online) need(v.kyc === 'Approved' && !v.suspended && v.sub !== 'Expired', 'Only an approved vendor with a live plan can be set online.');
    await ctx.db.query('update vendors set online = $2 where id = $1', [id, !!online]);
    await audit(ctx.db, ctx.actor, online ? 'Vendor set online by admin' : 'Vendor set offline by admin', id);
  }),
  /** The pincodes this vendor says they serve, all in the shop's city. For prices and records: the radius decides who is offered an order. */
  'vendors.setServicePincodes': h(['vendors.edit', 'vendors.kyc'], async (ctx, id: string, pincodes: string[]) => {
    const v = await getVendor(ctx.db, id);
    const list = [...new Set((pincodes ?? []).map((p) => String(p).trim()).filter(Boolean))];
    const known = (await ctx.db.query('select pincode, city from pincodes where pincode = any($1)', [list])).rows;
    const unknown = list.filter((p) => !known.some((r) => r.pincode === p));
    need(!unknown.length, `Not a known pincode: ${unknown.slice(0, 5).join(', ')}. Add it under Pincodes first.`);
    const other = known.filter((r) => r.city !== v.city);
    need(!other.length, `This vendor's shop is in ${v.city}. A vendor works in one city only: remove ${other.slice(0, 5).map((r) => `${r.pincode} (${r.city})`).join(', ')}.`);
    await ctx.db.query('delete from vendor_service_pincodes where vendor_id = $1', [id]);
    for (const p of list) await ctx.db.query('insert into vendor_service_pincodes (vendor_id, pincode) values ($1,$2)', [id, p]);
    const added = list.filter((p) => !v.servicePincodes.includes(p)).length, removed = v.servicePincodes.filter((p) => !list.includes(p)).length;
    await audit(ctx.db, ctx.actor, 'Vendor service pincodes changed', `${id}: ${added} added, ${removed} removed, ${list.length} now`);
  }),
  'vendors.setCategories': h(['vendors.edit', 'vendors.kyc'], async (ctx, id: string, categoryNames: string[]) => {
    await getVendor(ctx.db, id);
    const cats = (await ctx.db.query('select id, name from categories where name = any($1)', [categoryNames ?? []])).rows;
    need(cats.length === new Set(categoryNames).size, 'Pick categories from the catalog.');
    await ctx.db.query('delete from vendor_categories where vendor_id = $1', [id]);
    for (const c of cats) await ctx.db.query('insert into vendor_categories (vendor_id, category_id) values ($1,$2)', [id, c.id]);
    await audit(ctx.db, ctx.actor, 'Vendor categories changed', `${id}: ${cats.map((c) => c.name).join(', ') || 'none'}`);
  }),
  /** The vendor's own list next to our pay-out price (their first service pincode's zone, Household). */
  'vendors.priceList': h('vendors.view', async (ctx, id: string): Promise<VendorPriceRow[]> => {
    await getVendor(ctx.db, id);
    const { rows } = await ctx.db.query(
      `select s.id, c.name as category, s.name as subtype, pl.paise as vendor_paise,
              (select pr.paise from prices pr join pincodes p on p.zone_id = pr.zone_id
                where pr.subtype_id = s.id and pr.segment = 'Household' and p.pincode in (select pincode from vendor_service_pincodes where vendor_id = $1)
                order by p.pincode limit 1) as our_paise
         from subtypes s join categories c on c.id = s.category_id
         left join vendor_price_list pl on pl.vendor_id = $1 and pl.subtype_id = s.id
        order by c.sort, s.sort`, [id]);
    return rows.map((r) => ({ subtypeId: r.id, category: r.category, subtype: r.subtype, vendorPaise: r.vendor_paise ?? undefined, ourPaise: r.our_paise ?? undefined }));
  }),
  /**
   * Permanently removes one KYC file (wrong or unreadable upload). The vendor's app then shows it as missing and they upload it again.
   * The matching app upload row goes too, otherwise the next submit would copy the same wrong file back. A pending or approved vendor
   * goes back to Rejected with the reason, so they can fix and resubmit.
   */
  'vendors.deleteDoc': h('vendors.kyc', async (ctx, vendorId: string, docId: string, reason: string) => {
    const v = await getVendor(ctx.db, vendorId);
    const d = v.kycDocs.find((x) => x.id === docId);
    need(d, 'That file is not on this vendor.');
    need(reason?.trim(), 'Write why you are deleting this file. The vendor sees it.');
    const file = (await ctx.db.query('select path from vendor_kyc_docs where id = $1', [docId])).rows[0];
    await ctx.db.query('delete from vendor_kyc_docs where id = $1', [docId]);
    // Older uploads of the same file go too, otherwise the next submit would bring one of them back instead of asking for a new photo.
    const old: { path: string }[] = file?.path ? (await ctx.db.query(
      `delete from vendor_uploads f using vendor_uploads cur where cur.path = $1 and f.user_id = cur.user_id and f.kind = cur.kind
          and f.assignment_id is null and f.uploaded_at <= cur.uploaded_at returning f.path`, [file.path])).rows : [];
    if (v.kyc !== 'Rejected') {
      await ctx.db.query(`update vendors set kyc = 'Rejected', kyc_reason = $2, online = false where id = $1`, [vendorId, `${d!.kind}: ${reason.trim()}. Please upload it again and submit.`]);
    }
    await audit(ctx.db, ctx.actor, 'KYC file deleted', `${vendorId} ${d!.kind} (${d!.fileName}): ${reason.trim()}`);
    for (const p of new Set([file?.path, ...old.map((x) => x.path)])) if (p) await removeFile(p);
  }),
  'vendors.openDoc': h('vendors.kyc', async (ctx, vendorId: string, docId: string) => {
    const v = await getVendor(ctx.db, vendorId);
    const d = v.kycDocs.find((x) => x.id === docId);
    need(d, 'That file is not on this vendor.');
    await audit(ctx.db, ctx.actor, 'KYC file viewed', `${v.id} ${d!.kind}`); // written before the link is returned
    const file = (await ctx.db.query('select path, mime from vendor_kyc_docs where id = $1', [docId])).rows[0];
    if (file?.path) return { url: await dataUrl(file.path, file.mime), mime: file.mime as string, expiresAt: new Date(Date.now() + 5 * 60000).toISOString() };
    // Demo rows have no file behind them.
    return { url: placeholderDoc(v, d!, ctx.actor), mime: 'image/svg+xml', expiresAt: new Date(Date.now() + 5 * 60000).toISOString() };
  }),
};

export const ratings: Record<string, Handler> = {
  'ratings.counts': h('ratings.moderate', async (ctx) => {
    const { rows } = await ctx.db.query('select stars, status, direction, (report_by is not null and status = \'Visible\') as reported from ratings');
    const by = { report: {} as Record<string, number>, stars: {} as Record<string, number>, status: {} as Record<string, number>, direction: {} as Record<string, number> };
    const bump = (o: Record<string, number>, k: string) => { o[k] = (o[k] ?? 0) + 1; };
    for (const r of rows) { if (r.reported) bump(by.report, 'Waiting for a decision'); bump(by.stars, String(r.stars)); bump(by.status, r.status); bump(by.direction, r.direction); }
    return { all: rows.length, by };
  }),
  'ratings.list': h('ratings.moderate', (ctx, p) => paged(ctx, {
    select: '*', from: 'ratings', where: p.filters?.report === 'Waiting for a decision' ? [`report_by is not null and status = 'Visible'`] : [],
    search: ['order_id', 'from_name', 'about_name', 'comment'], filters: { status: 'status', direction: 'direction', stars: 'stars' },
    sorts: { at: 'at', stars: 'stars' }, defaultSort: 'at desc, id', map: (rows) => rows.map(ratingFromRow),
  }, p)),
  'ratings.moderate': h('ratings.moderate', async (ctx, id: string, action: 'keep' | 'hide-comment' | 'remove' | 'restore', note: string) => {
    const r = (await ctx.db.query('select * from ratings where id = $1 for update', [id])).rows[0];
    if (!r) throw notFound(id);
    note = (note ?? '').trim();
    need(['keep', 'hide-comment', 'remove', 'restore'].includes(action), 'Unknown action.');
    if (action === 'hide-comment' || action === 'remove') need(note, 'Write a reason. It is kept in the audit log.');
    if (action === 'keep') await ctx.db.query('update ratings set report_by = null, report_reason = null where id = $1', [id]);
    else if (action === 'restore') await ctx.db.query(`update ratings set status = 'Visible', report_by = null, report_reason = null, mod_by = null, mod_at = null, mod_note = null where id = $1`, [id]);
    else await ctx.db.query('update ratings set status = $2, mod_by = $3, mod_at = now(), mod_note = $4 where id = $1', [id, action === 'hide-comment' ? 'Comment hidden' : 'Removed', ctx.actor, note]);
    // The shown rating is the average of customer stars that are not Removed. Comment hidden keeps the stars.
    await ctx.db.query(
      `update vendors v set rating = coalesce((select round(avg(stars)::numeric, 1) from ratings where vendor_id = v.id and direction = 'Customer to vendor' and status <> 'Removed'), v.rating) where v.id = $1`, [r.vendor_id]);
    const label = { keep: 'Rating report dismissed', 'hide-comment': 'Rating comment hidden', remove: 'Rating removed', restore: 'Rating restored' }[action];
    await audit(ctx.db, ctx.actor, label, `${id} on ${r.order_id}${note ? `: ${note}` : ''}`);
  }),
};

export const customers: Record<string, Handler> = {
  'customers.list': h('customers.view', (ctx, p) => paged(ctx, {
    select: '*', from: 'customers', search: ['id', 'name', 'phone'], filters: { segment: 'segment', city: 'city', kyc: 'kyc', status: 'status' },
    sorts: { name: 'name', orders: 'orders', joinedAt: 'joined_at', city: 'city' }, defaultSort: 'joined_at desc, id',
    map: (rows) => rows.map((r) => ({ id: r.id, name: r.name, phone: r.phone, segment: r.segment, city: r.city, orders: r.orders, kyc: r.kyc, joinedAt: new Date(r.joined_at).toISOString(), status: r.status, pin: r.pin })),
  }, p)),
  /** Gives the customer a new random 4-digit PIN (all profiles of that phone number share one). The old PIN stops working at once. */
  'customers.resetPin': h('customers.view', async (ctx, customerId: string) => {
    const c = (await ctx.db.query('select id, user_id from customers where id = $1 for update', [customerId])).rows[0];
    need(c, 'Customer not found.');
    const pin = String(randomInt(0, 10000)).padStart(4, '0');
    await ctx.db.query('update customers set pin = $2 where id = $1 or (user_id is not null and user_id = $3)', [customerId, pin, c.user_id]);
    await audit(ctx.db, ctx.actor, 'Customer PIN reset', customerId);
    return { pin };
  }),
  /** Industry customers waiting for approval, with what they sent. The CRM screen for this is not built yet. */
  'customers.kycQueue': h('vendors.kyc', async (ctx) => (await ctx.db.query(
    `select c.id, c.phone, k.biz, k.biz_type, k.owner, k.gstin, k.pan, k.submitted_at from customers c join customer_kyc k on k.customer_id = c.id
      where c.kyc = 'Pending' order by k.submitted_at`)).rows.map((r) => ({ id: r.id, phone: r.phone, biz: r.biz, type: r.biz_type, owner: r.owner, gstin: r.gstin, pan: r.pan, submittedAt: new Date(r.submitted_at).toISOString() }))),
  'customers.reviewKyc': h('vendors.kyc', async (ctx, id: string, approve: boolean, note?: string) => {
    const c = (await ctx.db.query('select id, kyc from customers where id = $1 for update', [id])).rows[0];
    if (!c) throw notFound(id);
    if (c.kyc !== 'Pending') throw bad('This customer is not waiting for approval.');
    if (!approve && !note?.trim()) throw bad('Say why, so the customer knows what to fix.');
    await ctx.db.query('update customers set kyc = $2, kyc_reason = $3 where id = $1', [id, approve ? 'Approved' : 'Rejected', approve ? null : note!.trim()]);
    await ctx.db.query('update customer_kyc set review_by = $2, review_at = now() where customer_id = $1', [id, ctx.actor]);
    await audit(ctx.db, ctx.actor, approve ? 'Customer business approved' : 'Customer business rejected', `${id}${note ? `: ${note}` : ''}`);
  }),
};
void bad;
