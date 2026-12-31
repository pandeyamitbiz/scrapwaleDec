import type { FastifyInstance } from 'fastify';
import { audit, bad, HttpError, pool, tx, type Db } from '../db.js';
import { km } from '../geo.js';
import { radiusKm, setting } from '../matching.js';
import { redeemCoupon } from '../handlers/money.js';
import { body, findVendor, last10, newId, requireCanReceive, requireVendor, sweepSubscriptions, text } from './common.js';
import { dataUrl, MAX_FILE_BYTES, saveFile } from './files.js';
import { kycGaps, requiredDocs } from './kycGaps.js';
import { nearOrder } from './proof.js';
import { startCheckout } from '../payments.js';
import { activeKeys } from '../razorpay.js';
import { supportPhone } from '../support.js';
import { requireFeeCleared, setupFeeRupees, vendorFlags } from './setupFee.js';

export const DOC_KINDS = ['selfie', 'id_proof', 'id_proof_back', 'pan', 'shop_photo', 'gst_cert', 'business_proof', 'scale_photo'];
const SEGMENTS: Record<string, string[]> = { household: ['Household'], industry: ['Industry'], both: ['Household', 'Industry'] };
const serveOf = (segments: string[]) => (segments.length > 1 ? 'both' : segments[0] === 'Industry' ? 'industry' : 'household');
const GSTIN = /^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z0-9]Z[A-Z0-9]$/;
const UPI = /^[\w.\-]{2,}@[A-Za-z][A-Za-z0-9.\-]{1,}$/;

async function categoryIds(db: Db, ids: unknown) {
  const list = Array.isArray(ids) ? [...new Set(ids.map(String))] : [];
  const known = (await db.query('select id from categories where id = any($1) and active', [list])).rows.map((r) => r.id as string);
  if (!known.length || known.length !== list.length) throw bad('Pick at least one scrap type from the list.');
  return known;
}
async function pincodeRows(db: Db, pins: string[]) {
  const rows = (await db.query('select p.* from pincodes p join zones z on z.id = p.zone_id where p.pincode = any($1) and p.active and z.active', [pins])).rows;
  const missing = pins.filter((p) => !rows.some((r) => r.pincode === p));
  if (missing.length) throw bad(`We do not serve pincode ${missing.join(', ')} yet.`);
  return rows;
}
/** A vendor works in one city: the city of the shop. */
export function oneCity(rows: { pincode: string; city: string }[], city: string) {
  const other = rows.filter((r) => r.city !== city);
  if (other.length) throw bad(`Your shop is in ${city}, so you can only pick pincodes in ${city}. Remove ${other.slice(0, 5).map((r) => `${r.pincode} (${r.city})`).join(', ')}.`);
}
async function setList(db: Db, table: 'vendor_categories' | 'vendor_service_pincodes', col: 'category_id' | 'pincode', vendorId: string, values: string[]) {
  await db.query(`delete from ${table} where vendor_id = $1`, [vendorId]);
  for (const x of values) await db.query(`insert into ${table} (vendor_id, ${col}) values ($1,$2)`, [vendorId, x]);
}

/** Everything the app needs to decide which screen to show. */
async function me(db: Db, userId: string, v: any) {
  const uploads = (await db.query(
    `select distinct on (kind) kind, uploaded_at from vendor_uploads where user_id = $1 and assignment_id is null order by kind, uploaded_at desc`, [userId])).rows;
  const uploaded = uploads.map((u) => u.kind as string);
  if (!v) return { state: 'Draft', uploaded, setupFee: { amount: await setupFeeRupees(db), paid: false, paidAt: null, due: false }, kycComplete: false, onboardingSkipped: false, pending: true };
  const [cats, pins, docs, today] = await Promise.all([
    db.query('select vc.category_id from vendor_categories vc join categories c on c.id = vc.category_id where vc.vendor_id = $1 order by c.sort', [v.id]),
    db.query('select pincode from vendor_service_pincodes where vendor_id = $1 order by pincode', [v.id]),
    db.query('select kind, review_ok, review_note from vendor_kyc_docs where vendor_id = $1 order by uploaded_at', [v.id]),
    db.query(
      `select count(*)::int as n, coalesce(sum(t.total_paise), 0)::int as paise from vendor_trips t join order_assignments a on a.id = t.assignment_id
        where a.vendor_id = $1 and t.stage = 'done' and t.updated_at >= date_trunc('day', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata'`, [v.id]),
  ]);
  return {
    ...(await vendorFlags(db, v)),
    state: v.suspended_at ? 'Suspended' : (v.kyc as string),
    uploaded,
    // Exactly what is still needed before our team can decide, so the app can name it.
    kycGaps: await kycGaps(db, v),
    reason: v.suspended_reason ?? v.kyc_reason ?? null,
    vendor: {
      id: v.id, shop: v.shop, owner: v.owner, phone: last10(v.phone), biz: v.biz_name ?? '', gstin: v.gstin ?? '', address: v.address ?? '',
      pincode: v.pincode ?? '', upiId: v.upi_id ?? '', vendorType: v.vendor_type ?? 'Individual', serve: serveOf(v.segments), city: v.city,
      categories: cats.rows.map((r) => r.category_id as string), servicePincodes: pins.rows.map((r) => r.pincode as string),
      rating: Number(v.rating), completed: v.completed,
    },
    docs: docs.rows.map((d) => ({ kind: d.kind as string, ok: d.review_ok as boolean | null, note: d.review_note as string | null })),
    online: v.online as boolean,
    subscription: { state: v.sub as string, planName: v.plan_name as string, endsAt: v.plan_ends ? new Date(v.plan_ends).toISOString() : null },
    today: { pickups: today.rows[0].n as number, paidPaise: today.rows[0].paise as number },
  };
}

/** Sign-up submit, and resubmit after a rejection. One transaction: the vendor row, its lists and its files. */
async function submit(db: Db, userId: string, phone: string, b: Record<string, any>, existing: any) {
  if (existing && !['Rejected', 'Incomplete'].includes(existing.kyc)) throw new HttpError(409, existing.kyc === 'Pending' ? 'Your details are already with our team.' : 'Your shop is already approved.', 'already_submitted');
  const shop = text(b.shop, 80), owner = text(b.owner, 80), biz = text(b.biz, 120), gst = text(b.gstin, 20).toUpperCase(), address = text(b.address, 240);
  const serve = text(b.serve), type = text(b.vendorType), upi = text(b.upiId, 80), pincode = text(b.pincode, 6);
  if (!shop || !owner) throw bad('Enter the shop name and owner name.');
  if (!SEGMENTS[serve]) throw bad('Pick who you buy from.');
  if (type !== 'Individual' && type !== 'Business') throw bad('Pick Individual or Business.');
  if (type === 'Individual' && serve !== 'household') throw bad('Only a registered business can buy from industry.');
  if (type === 'Business' && !biz) throw bad('Enter the business name.');
  // GSTIN and UPI are optional (for a business). When given they must be valid.
  if (gst && !GSTIN.test(gst)) throw bad('Enter a valid GSTIN.');
  if (!address) throw bad('Enter the shop address.');
  if (upi && !UPI.test(upi)) throw bad('Enter a valid UPI ID.');
  const cats = await categoryIds(db, b.categories);
  const service = [...new Set((Array.isArray(b.servicePincodes) ? b.servicePincodes : []).map(String))] as string[];
  if (!service.length) throw bad('Pick at least one pincode you serve.');
  if (service.length > 100) throw bad('Pick up to 100 pincodes.');
  const rows = await pincodeRows(db, [...new Set([pincode, ...service])]);
  const home = rows.find((r) => r.pincode === pincode)!;
  oneCity(rows, home.city);

  const fresh = (await db.query(
    `select distinct on (kind) * from vendor_uploads where user_id = $1 and assignment_id is null order by kind, uploaded_at desc`, [userId])).rows;
  const old = existing ? (await db.query('select kind, path, review_ok from vendor_kyc_docs where vendor_id = $1', [existing.id])).rows : [];
  const missing = requiredDocs(type).filter((k) => !fresh.some((f) => f.kind === k) && !old.some((d) => d.kind === k));
  // A file the reviewer turned down has to be replaced, not sent again.
  const redo = old.filter((d) => d.review_ok === false && !fresh.some((f) => f.kind === d.kind && f.path !== d.path));
  // Sign-up no longer needs KYC: without every file the shop is saved as Incomplete and KYC is sent later (POST /v1/vendor/kyc).
  const complete = !missing.length && !redo.length && (type !== 'Individual' || !!upi);
  if (!complete && existing?.kyc === 'Rejected') {
    throw new HttpError(400, redo.length ? 'Upload a new photo for the files our team asked you to redo.' : 'Add all the required photos and documents.', 'missing_docs');
  }
  const status = complete ? 'Pending' : 'Incomplete';

  const id = existing?.id ?? newId('V');
  // The pin the vendor dropped on the map. Without one the middle of the pincode stands in, and the CRM shows that it is approximate.
  const pinLat = Number(b.lat), pinLng = Number(b.lng);
  const hasPin = b.lat != null && b.lng != null && Number.isFinite(pinLat) && Number.isFinite(pinLng) && pinLat > 6 && pinLat < 38 && pinLng > 68 && pinLng < 98;
  // A pin far from the shop's pincode means one of the two is wrong. Distances are measured from the pin, so ask instead of guessing.
  if (hasPin && km({ lat: pinLat, lng: pinLng }, home) > 40) throw bad(`The shop on the map is far from pincode ${pincode}. Move the pin or pick the right pincode.`);
  // Sent again without a pin (for example after a reinstall): the pin we already have still stands.
  const kept = !hasPin && existing?.pincode === pincode;
  const at = hasPin ? { lat: pinLat, lng: pinLng } : kept ? { lat: existing.lat, lng: existing.lng } : { lat: home.lat, lng: home.lng };
  const values = [id, shop, owner, home.city, gst || null, SEGMENTS[serve], at.lat, at.lng, type, biz || null, address, pincode, upi || null];
  if (existing) {
    // The phone number is never changed here: it is the vendor's login.
    await db.query(
      `update vendors set shop=$2, owner=$3, city=$4, gstin=$5, segments=$6, lat=$7, lng=$8, vendor_type=$9, biz_name=$10, address=$11, pincode=$12, upi_id=$13,
         kyc=$14, kyc_reason=null, submitted_at=case when $14 = 'Pending' then now() end where id=$1`, [...values, status]);
  } else {
    const plan = (await db.query(`select name from fee_plans where active and kind = 'Subscription' order by price_paise limit 1`)).rows[0]?.name ?? 'Trial';
    await db.query(
      `insert into vendors (id, shop, owner, city, gstin, segments, lat, lng, vendor_type, biz_name, address, pincode, upi_id, phone, sub, plan_name, kyc, submitted_at)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,'Trial',$15,$16, case when $16 = 'Pending' then now() end)`, [...values, `+91 ${last10(phone)}`, plan, status]);
  }
  await db.query('update vendors set loc_approx = $2 where id = $1', [id, !hasPin && (!kept || existing.loc_approx)]);
  await setList(db, 'vendor_categories', 'category_id', id, cats);
  await setList(db, 'vendor_service_pincodes', 'pincode', id, service);
  await syncDocs(db, id, fresh);
  await audit(db, `vendor ${id}`, existing ? 'Vendor resubmitted' : 'Vendor signed up', `${id}: KYC ${status}`);
}

/** Copies what the vendor uploaded onto the shop's verification files. An unchanged file keeps the reviewer's verdict. */
export async function syncDocs(db: Db, id: string, fresh: any[]) {
  for (const f of fresh) {
    const prev = (await db.query('select id, path from vendor_kyc_docs where vendor_id = $1 and kind = $2', [id, f.kind])).rows[0];
    if (prev?.path === f.path) continue; // unchanged: keep the reviewer's verdict
    if (prev) await db.query('delete from vendor_kyc_docs where id = $1', [prev.id]);
    await db.query('insert into vendor_kyc_docs (id, vendor_id, kind, file_name, mime, size_kb, uploaded_at, path) values ($1,$2,$3,$4,$5,$6,$7,$8)',
      [newId('D'), id, f.kind, f.file_name, f.mime, f.size_kb, f.uploaded_at, f.path]);
  }
}

/** KYC sent after sign-up (or after a rejection): files plus optional GSTIN and UPI. Moves the shop to Pending review. */
async function submitKyc(db: Db, userId: string, v: any, b: Record<string, any>) {
  if (v.kyc === 'Pending') throw new HttpError(409, 'Your details are already with our team.', 'already_submitted');
  if (v.kyc === 'Approved') throw new HttpError(409, 'Your shop is already approved.', 'already_submitted');
  const gst = b.gstin === undefined ? v.gstin ?? '' : text(b.gstin, 20).toUpperCase();
  const upi = b.upiId === undefined ? v.upi_id ?? '' : text(b.upiId, 80);
  if (gst && !GSTIN.test(gst)) throw bad('Enter a valid GSTIN.');
  if (upi && !UPI.test(upi)) throw bad('Enter a valid UPI ID.');
  if (v.vendor_type === 'Individual' && !upi) throw bad('Enter your UPI ID.');
  const fresh = (await db.query(
    `select distinct on (kind) * from vendor_uploads where user_id = $1 and assignment_id is null order by kind, uploaded_at desc`, [userId])).rows;
  const old = (await db.query('select kind, path, review_ok from vendor_kyc_docs where vendor_id = $1', [v.id])).rows;
  const missing = requiredDocs(v.vendor_type ?? 'Individual').filter((k) => !fresh.some((f) => f.kind === k) && !old.some((d) => d.kind === k));
  if (missing.length) throw new HttpError(400, 'Add all the required photos and documents.', 'missing_docs');
  const redo = old.filter((d) => d.review_ok === false && !fresh.some((f) => f.kind === d.kind && f.path !== d.path));
  if (redo.length) throw new HttpError(400, 'Upload a new photo for the files our team asked you to redo.', 'missing_docs');
  await db.query(`update vendors set gstin=$2, upi_id=$3, kyc='Pending', kyc_reason=null, submitted_at=now() where id=$1`, [v.id, gst || null, upi || null]);
  await syncDocs(db, v.id, fresh);
  await audit(db, `vendor ${v.id}`, 'Vendor sent KYC for review', v.id);
}

/** The preset reasons the vendor app offers when deleting an account (code -> text the admin sees). */
export const VENDOR_DELETE_REASONS: Record<string, string> = {
  few_orders: 'Not getting enough orders',
  plan_cost: 'Plan costs too much',
  closed_business: 'Closed or changed my business',
  hard_to_use: 'App is hard to use',
  other: 'Other',
};

export function profileRoutes(app: FastifyInstance) {
  // Signed in like the rest, so vendors still waiting for approval can use it too.
  app.get('/v1/vendor/support-phone', async () => ({ phone: await supportPhone() }));

  app.get('/v1/vendor/meta', async () => {
    const [cats, subs, pins, plans] = await Promise.all([
      pool.query('select id, name from categories where active order by sort'),
      pool.query('select id, category_id, name from subtypes where active order by sort'),
      // District and state come from the India Post library when the city is linked to it, so the app can group pincodes.
      pool.query(`select p.pincode, p.area, p.city, d.name as district, s.name as state from pincodes p join zones z on z.id = p.zone_id
                    left join cities c on c.name = p.city left join geo_districts d on d.id = c.district_id left join geo_states s on s.id = d.state_id
                   where p.active and z.active order by p.city, p.pincode`),
      pool.query(`select id, name, period, price_paise from fee_plans where active and kind = 'Subscription' order by price_paise`),
    ]);
    return {
      categories: cats.rows.map((c) => ({ id: c.id, name: c.name, subtypes: subs.rows.filter((s) => s.category_id === c.id).map((s) => ({ id: s.id, name: s.name })) })),
      pincodes: pins.rows,
      // How far from the shop a customer may be to ask this vendor for a pickup (set in CRM Settings).
      radiusKm: await radiusKm(pool),
      plans: plans.rows.map((p) => ({ id: p.id, name: p.name, period: p.period, pricePaise: p.price_paise })),
    };
  });

  app.get('/v1/vendor/me', async (req) => tx(async (db) => {
    await sweepSubscriptions(db);
    return me(db, req.appUser!.userId, await findVendor(db, req));
  }));

  app.addContentTypeParser(['image/jpeg', 'image/png', 'application/pdf', 'application/octet-stream'], { parseAs: 'buffer', bodyLimit: MAX_FILE_BYTES }, (_req, b, done) => done(null, b));
  /** Raw file in the body. `kind` is a verification document, or `pickup_photo` with ?assignmentId=. */
  app.post('/v1/vendor/files/:kind', { bodyLimit: MAX_FILE_BYTES }, async (req) => {
    const { kind } = req.params as { kind: string };
    const data = req.body as Buffer;
    if (!Buffer.isBuffer(data) || !data.length) throw bad('Choose a file to upload.');
    let assignmentId: number | null = null;
    let shot: Awaited<ReturnType<typeof nearOrder>> | null = null;
    if (kind === 'pickup_photo') {
      const v = await requireVendor(pool, req);
      assignmentId = Number((req.query as any).assignmentId);
      const own = Number.isInteger(assignmentId) ? (await pool.query(
        `select o.lat, o.lng from order_assignments a join orders o on o.id = a.order_id left join vendor_trips t on t.assignment_id = a.id
          where a.id = $1 and a.vendor_id = $2 and a.status = 'Accepted' and coalesce(t.stage, 'accepted') = 'arrived'`,
        [assignmentId, v.id])).rows[0] : undefined;
      if (!own) throw new HttpError(404, 'Pickup not found.', 'not_found');
      // Each scrap photo carries where and when it was taken, and must be taken at the customer's address.
      const q = req.query as any;
      shot = await nearOrder(pool, { lat: q.lat, lng: q.lng, accuracyM: q.acc, at: q.at, mocked: q.mocked === '1' }, own, 6 * 3600_000);
    } else if (!DOC_KINDS.includes(kind)) throw bad('Unknown document.');
    // Once the shop is approved its documents are view-only: they can no longer be replaced.
    const owner = kind === 'pickup_photo' ? null : await findVendor(pool, req);
    if (owner?.kyc === 'Approved') throw new HttpError(403, 'Your documents are verified and cannot be changed. Contact support if something is wrong.', 'kyc_locked');
    const recent = (await pool.query(`select count(*)::int as n from vendor_uploads where user_id = $1 and uploaded_at > now() - interval '1 day'`, [req.appUser!.userId])).rows[0].n;
    if (recent >= 100) throw new HttpError(429, 'Too many uploads today. Please try again tomorrow.', 'rate_limited');
    const id = newId('F');
    const f = await saveFile(req.appUser!.userId, id, data);
    await pool.query('insert into vendor_uploads (id, user_id, kind, assignment_id, file_name, mime, size_kb, path, lat, lng, accuracy_m, captured_at, distance_m) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)',
      [id, req.appUser!.userId, kind, assignmentId, `${kind}.${f.ext}`, f.mime, f.sizeKb, f.path, shot?.lat ?? null, shot?.lng ?? null, shot?.accuracyM ?? null, shot?.at ?? null, shot?.distanceM ?? null]);
    // A shop whose KYC is already with the team (Pending) can still swap a file: it replaces the one under review and clears its verdict.
    if (owner?.kyc === 'Pending') await tx(async (db) => {
      await syncDocs(db, owner.id, [{ kind, file_name: `${kind}.${f.ext}`, mime: f.mime, size_kb: f.sizeKb, uploaded_at: new Date(), path: f.path }]);
      await audit(db, `vendor ${owner.id}`, 'Vendor replaced a KYC file while pending', `${owner.id}: ${kind}`);
    });
    return { id, kind };
  });

  /** The vendor's own KYC file, for viewing in the app (any state). */
  app.get('/v1/vendor/kyc-docs/:kind', async (req) => {
    const { kind } = req.params as { kind: string };
    const v = await requireVendor(pool, req);
    const d = (await pool.query('select path, mime from vendor_kyc_docs where vendor_id = $1 and kind = $2', [v.id, kind])).rows[0];
    if (!d) throw new HttpError(404, 'Document not found.', 'not_found');
    return { url: await dataUrl(d.path, d.mime), mime: d.mime as string };
  });

  app.post('/v1/vendor/submit', async (req) => tx(async (db) => {
    // Serialises submits for one number so two taps cannot create two shops.
    await db.query('select pg_advisory_xact_lock(hashtext($1))', [req.appUser!.phone]);
    await submit(db, req.appUser!.userId, req.appUser!.phone, body(req), await findVendor(db, req, true));
    return me(db, req.appUser!.userId, await findVendor(db, req));
  }));

  /** KYC after sign-up: the files uploaded so far, plus optional GSTIN and UPI. */
  app.post('/v1/vendor/kyc', async (req) => tx(async (db) => {
    await db.query('select pg_advisory_xact_lock(hashtext($1))', [req.appUser!.phone]);
    await submitKyc(db, req.appUser!.userId, await requireVendor(db, req, true), body(req));
    return me(db, req.appUser!.userId, await findVendor(db, req));
  }));

  /** Edits after sign-up. Business name and GSTIN were checked; the address is locked, so changing them is flagged for the team. */
  app.post('/v1/vendor/profile', async (req) => tx(async (db) => {
    const v = await requireVendor(db, req, true);
    const b = body(req);
    // The mobile number is the login and never changes.
    if (b.phone !== undefined && last10(String(b.phone)) !== last10(v.phone)) throw new HttpError(400, 'Your mobile number cannot be changed.', 'phone_locked');
    const shop = text(b.shop, 80) || v.shop, owner = text(b.owner, 80) || v.owner;
    const biz = b.biz === undefined ? v.biz_name ?? '' : text(b.biz, 120), gst = b.gstin === undefined ? v.gstin ?? '' : text(b.gstin, 20).toUpperCase();
    // The shop address was pinned on the map and checked. Only support can move it.
    if (b.address !== undefined && text(b.address, 240) !== (v.address ?? '')) throw new HttpError(403, 'Your shop address cannot be changed here. Ask support.', 'address_locked');
    if (gst && !GSTIN.test(gst)) throw bad('Enter a valid GSTIN.');
    const changed = [biz !== (v.biz_name ?? '') && 'business name', gst !== (v.gstin ?? '') && 'GSTIN'].filter(Boolean);
    await db.query('update vendors set shop=$2, owner=$3, biz_name=$4, gstin=$5 where id=$1', [v.id, shop, owner, biz || null, gst || null]);
    if (changed.includes('GSTIN')) await db.query(`update vendor_kyc_docs set review_ok = null, review_note = null, review_by = null, review_at = null where vendor_id = $1 and kind = 'gst_cert'`, [v.id]);
    if (changed.length) await audit(db, `vendor ${v.id}`, 'Vendor edited checked details', `${v.id}: ${changed.join(', ')}`);
    return { recheck: changed.length > 0 };
  }));

  app.post('/v1/vendor/categories', async (req) => tx(async (db) => {
    const v = await requireVendor(db, req, true);
    await setList(db, 'vendor_categories', 'category_id', v.id, await categoryIds(db, body(req).categories));
    return {};
  }));

  app.post('/v1/vendor/service-pincodes', async (req) => tx(async (db) => {
    const v = await requireVendor(db, req, true);
    const raw = body(req).pincodes;
    const pins = [...new Set((Array.isArray(raw) ? raw : []).map(String))] as string[];
    if (!pins.length || pins.length > 100) throw bad('Pick between 1 and 100 pincodes.');
    oneCity(await pincodeRows(db, pins), v.city);
    await setList(db, 'vendor_service_pincodes', 'pincode', v.id, pins);
    return {};
  }));

  app.post('/v1/vendor/online', async (req) => tx(async (db) => {
    await sweepSubscriptions(db);
    const v = await requireVendor(db, req, true);
    const online = body(req).online === true;
    if (online) {
      requireCanReceive(v);
      await requireFeeCleared(db, v);
    }
    await db.query('update vendors set online = $2 where id = $1', [v.id, online]);
    return { online };
  }));

  /** The vendor's own list beside what Scrapwale pays the customer in their area. Money in paise per kg. */
  app.get('/v1/vendor/prices', async (req) => {
    const v = await requireVendor(pool, req);
    const segment = v.segments.includes('Household') ? 'Household' : 'Industry';
    const zone = (await pool.query(
      `select zone_id from pincodes where pincode = coalesce($2, (select min(pincode) from vendor_service_pincodes where vendor_id = $1))`, [v.id, v.pincode])).rows[0]?.zone_id;
    const { rows } = await pool.query(
      `select s.id as "subtypeId", s.name as subtype, s.unit, c.id as "categoryId", c.name as category, pl.paise as "vendorPaise", pr.paise as "ourPaise"
         from vendor_categories vc join categories c on c.id = vc.category_id join subtypes s on s.category_id = c.id and s.active
         left join vendor_price_list pl on pl.vendor_id = vc.vendor_id and pl.subtype_id = s.id
         left join prices pr on pr.subtype_id = s.id and pr.zone_id = $2 and pr.segment = $3
        where vc.vendor_id = $1 order by c.sort, s.sort`, [v.id, zone ?? null, segment]);
    return { prices: rows };
  });

  app.post('/v1/vendor/prices', async (req) => tx(async (db) => {
    const v = await requireVendor(db, req, true);
    const list = body(req).prices;
    if (!Array.isArray(list) || !list.length || list.length > 500) throw bad('Nothing to save.');
    for (const p of list) {
      const paise = Number(p?.paise);
      if (!Number.isInteger(paise) || paise <= 0 || paise > 10_000_000) throw bad('Every price must be more than 0.');
      const ok = (await db.query('select 1 from subtypes where id = $1 and active', [String(p.subtypeId)])).rowCount;
      if (!ok) throw bad('That scrap type is no longer in our list.');
      await db.query(
        `insert into vendor_price_list (vendor_id, subtype_id, paise) values ($1,$2,$3)
         on conflict (vendor_id, subtype_id) do update set paise = excluded.paise, updated_at = now()`, [v.id, String(p.subtypeId), paise]);
    }
    return {};
  }));

  /** Scrap the vendor buys that is not in our list. The admin decides: add it, point it at an existing item, or say no. */
  app.get('/v1/vendor/item-requests', async (req) => {
    const v = await requireVendor(pool, req);
    const { rows } = await pool.query(
      `select r.id, r.name, r.unit, r.note, r.status, r.admin_note, r.created_at, c.name as category, s.name as item
         from vendor_item_requests r left join categories c on c.id = r.category_id left join subtypes s on s.id = r.subtype_id
        where r.vendor_id = $1 order by r.created_at desc limit 50`, [v.id]);
    return { requests: rows.map((r) => ({ id: r.id, name: r.name, unit: r.unit, note: r.note, status: r.status, adminNote: r.admin_note, category: r.category, item: r.item, at: new Date(r.created_at).toISOString() })) };
  });
  app.post('/v1/vendor/item-requests', async (req) => tx(async (db) => {
    const v = await requireVendor(db, req, true);
    const b = body(req);
    const name = text(b.name, 80);
    if (name.length < 2) throw bad('Write the name of the scrap item.');
    const unit = ['kg', 'ton', 'pc', 'nos', 'pair', 'set', 'dozen', 'm', 'ft', 'l'].includes(b.unit) ? b.unit : 'kg';
    const categoryId = b.categoryId ? String(b.categoryId) : null;
    if (categoryId && !(await db.query('select 1 from categories where id = $1 and active', [categoryId])).rowCount) throw bad('Pick a category from the list.');
    const open = Number((await db.query(`select count(*) n from vendor_item_requests where vendor_id = $1 and status = 'Pending'`, [v.id])).rows[0].n);
    if (open >= 10) throw new HttpError(429, 'You already have 10 requests waiting. We will get back to you.', 'rate_limited');
    const dup = (await db.query(`select 1 from vendor_item_requests where vendor_id = $1 and status = 'Pending' and lower(name) = lower($2)`, [v.id, name])).rowCount;
    if (dup) throw new HttpError(409, 'You already asked for this item.', 'duplicate');
    const id = newId('IR');
    await db.query('insert into vendor_item_requests (id, vendor_id, name, category_id, unit, note) values ($1,$2,$3,$4,$5,$6)', [id, v.id, name, categoryId, unit, text(b.note, 300)]);
    return { id };
  }));

  app.get('/v1/vendor/subscription', async (req) => {
    await sweepSubscriptions(pool);
    const v = await requireVendor(pool, req);
    const pays = (await pool.query('select id, plan, amount_paise, gst_paise, status, invoice, at from payments where vendor_id = $1 order by at desc limit 50', [v.id])).rows;
    return {
      state: v.sub, planName: v.plan_name, endsAt: v.plan_ends ? new Date(v.plan_ends).toISOString() : null,
      startedAt: (v.plan_started_at ?? v.trial_started_at) ? new Date(v.plan_started_at ?? v.trial_started_at).toISOString() : null,
      trialDays: await setting(pool, 'trial_days', 30), paymentsAvailable: !!activeKeys(), testMode: activeKeys()?.mode === 'test',
      payments: pays.map((p) => ({ id: p.id, plan: p.plan, amountPaise: p.amount_paise, status: p.status, invoice: p.invoice, at: new Date(p.at).toISOString() })),
    };
  });

  /** Returns the web page to pay on. The plan only changes once Razorpay confirms the money. */
  app.post('/v1/vendor/subscription/checkout', async (req) => startCheckout(await requireVendor(pool, req), text(body(req).planId, 40)));

  app.post('/v1/vendor/subscription/coupon', async (req) => tx(async (db) => {
    const v = await requireVendor(db, req);
    const code = text(body(req).code, 40);
    if (!code) throw bad('Enter a coupon code.');
    return redeemCoupon(db, code, v.id, `vendor ${v.id}`);
  }));

  /** Help requests land in the CRM's Leads list, where staff already work. */
  app.get('/v1/vendor/support', async (req) => {
    const rows = (await pool.query(
      `select id, message, at, status from leads where kind = 'Contact' and right(regexp_replace(phone, '\\D', '', 'g'), 10) = $1 and message like '[Vendor app:%' order by at desc limit 50`,
      [last10(req.appUser!.phone)])).rows;
    return {
      tickets: rows.map((r) => {
        const m = /^\[Vendor app: (\w+)\] ([\s\S]*)$/.exec(r.message);
        return { id: r.id, topic: m?.[1] ?? 'other', message: m?.[2] ?? r.message, at: new Date(r.at).toISOString(), status: r.status };
      }),
    };
  });
  app.post('/v1/vendor/support', async (req) => {
    const b = body(req);
    const topic = ['plan', 'pickups', 'rates', 'kyc', 'other'].includes(b.topic) ? b.topic : 'other';
    const message = text(b.message, 1000);
    if (!message) throw bad('Write your message.');
    const v = await findVendor(pool, req);
    const open = (await pool.query(`select count(*)::int as n from leads where status = 'New' and right(regexp_replace(phone, '\\D', '', 'g'), 10) = $1`, [last10(req.appUser!.phone)])).rows[0].n;
    if (open >= 5) throw new HttpError(429, 'You already have requests waiting. We will get back to you.', 'rate_limited');
    const id = newId('L');
    await pool.query(`insert into leads (id, kind, name, phone, city, message) values ($1,'Contact',$2,$3,$4,$5)`,
      [id, v ? `${v.shop} (${v.id})` : 'Vendor signing up', `+91 ${last10(req.appUser!.phone)}`, v?.city ?? '', `[Vendor app: ${topic}] ${message}`]);
    return { id };
  });
  app.post('/v1/vendor/support/:id/close', async (req) => {
    const { id } = req.params as { id: string };
    const r = await pool.query(`update leads set status = 'Closed' where id = $1 and right(regexp_replace(phone, '\\D', '', 'g'), 10) = $2 and message like '[Vendor app:%'`, [id, last10(req.appUser!.phone)]);
    if (!r.rowCount) throw new HttpError(404, 'Request not found.', 'not_found');
    return {};
  });

  app.post('/v1/vendor/delete-request', async (req) => tx(async (db) => {
    const v = await findVendor(db, req, true);
    const phone = `+91 ${last10(req.appUser!.phone)}`;
    const b = body(req);
    const code = text(b.reason, 100);
    const reason = VENDOR_DELETE_REASONS[code] ?? code; // a preset code from the app, or older free text
    const note = text(b.note, 300);
    const open = (await db.query(`select 1 from deletions where phone = $1 and app = 'Vendor' and status <> 'Done'`, [phone])).rowCount;
    if (!open) await db.query(`insert into deletions (id, who, phone, app, verified, reason, note) values ($1,$2,$3,'Vendor',true,$4,$5)`, [newId('DEL'), v ? v.shop : 'Vendor signing up', phone, reason, note]);
    if (v) await db.query('update vendors set online = false where id = $1', [v.id]);
    return {};
  }));
}
