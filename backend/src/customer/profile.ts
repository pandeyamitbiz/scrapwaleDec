import { randomInt } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { HttpError, bad, pool, tx, type Db } from '../db.js';
import { MAX_FILE_BYTES, saveFile } from '../vendor/files.js';
import { km } from '../geo.js';
import { resolvePlace } from './locale.js';
import { body, newId, phoneLabel, profilesOf, requireProfile, segmentOf, text } from './common.js';

const GSTIN = /^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z0-9]Z[A-Z0-9]$/;
const PAN = /^[A-Z]{5}\d{4}[A-Z]$/;
const DOCS = { gst: 'cust_gst', pan: 'cust_pan' } as const;
const KYC_OUT: Record<string, string> = { NA: 'none', Pending: 'pending', Approved: 'approved', Rejected: 'rejected' };

async function me(db: Db, userId: string) {
  const rows = await profilesOf(db, userId);
  const hh = rows.find((r) => r.segment === 'Household');
  return {
    name: hh?.name ?? '',
    /** The 4-digit PIN the customer gives the vendor after being paid. Fixed for life. */
    pin: ((hh ?? rows[0])?.pin as string | undefined) ?? null,
    profiles: rows.map((r) => ({
      id: r.id as string, segment: r.segment as string, kyc: KYC_OUT[r.kyc as string] ?? 'none', kycReason: (r.kyc_reason as string | null) ?? null,
    })),
  };
}

/** The preset reasons the customer app offers when deleting an account (code -> text the admin sees). */
export const DELETE_REASONS: Record<string, string> = {
  not_using: 'Not using the app any more',
  no_vendor: 'No vendor came to my area',
  low_rate: 'Rates are too low',
  bad_experience: 'Had a bad experience',
  privacy: 'Privacy concern',
  other: 'Other',
};

export function profileRoutes(app: FastifyInstance) {
  app.get('/v1/customer/me', async (req) => me(pool, req.appUser!.userId));

  /** Creates the profile for a segment. Household also sets or changes the customer's name. */
  app.post('/v1/customer/profile', async (req) => tx(async (db) => {
    const b = body(req), segment = segmentOf(b.segment), u = req.appUser!;
    const mine = await profilesOf(db, u.userId);
    if (mine.some((r) => r.status !== 'Active')) throw new HttpError(403, 'Your account is blocked. Please contact support.', 'blocked');
    const name = text(b.name, 60);
    if (segment === 'Household' && name.length < 2) throw bad('Enter your name.');
    const existing = mine.find((r) => r.segment === segment);
    if (existing) {
      if (segment === 'Household') await db.query('update customers set name = $2 where id = $1', [existing.id, name]);
    } else {
      const display = segment === 'Household' ? name : (mine[0]?.name || 'New business');
      await db.query(
        `insert into customers (id, name, phone, segment, city, kyc, user_id, pin) values ($1,$2,$3,$4,$5,$6,$7,$8)`,
        // One fixed PIN per phone number: a second profile reuses the first one's.
        [newId('C'), display, phoneLabel(u.phone), segment, mine[0]?.city ?? '', 'NA', u.userId, mine[0]?.pin ?? String(randomInt(0, 10000)).padStart(4, '0')]);
    }
    return me(db, u.userId);
  }));

  app.addContentTypeParser(['image/jpeg', 'image/png', 'application/pdf', 'application/octet-stream'], { parseAs: 'buffer', bodyLimit: MAX_FILE_BYTES }, (_req, b, done) => done(null, b));
  /** A business document, as the raw file in the body. Replaces the earlier upload of the same kind. */
  app.post('/v1/customer/files/:kind', { bodyLimit: MAX_FILE_BYTES }, async (req) => {
    const kind = DOCS[(req.params as any).kind as keyof typeof DOCS];
    if (!kind) throw bad('Unknown document.');
    const data = req.body as Buffer;
    if (!Buffer.isBuffer(data) || !data.length) throw bad('Choose a file to upload.');
    const u = req.appUser!;
    const recent = (await pool.query(`select count(*)::int as n from vendor_uploads where user_id = $1 and uploaded_at > now() - interval '1 day'`, [u.userId])).rows[0].n;
    if (recent >= 30) throw new HttpError(429, 'Too many uploads today. Please try again tomorrow.', 'rate_limited');
    const id = newId('F');
    const f = await saveFile(u.userId, id, data);
    await pool.query('insert into vendor_uploads (id, user_id, kind, file_name, mime, size_kb, path) values ($1,$2,$3,$4,$5,$6,$7)', [id, u.userId, kind, `${kind}.${f.ext}`, f.mime, f.sizeKb, f.path]);
    return {};
  });

  /** Industry approval request: business details plus the two documents uploaded just before. */
  app.post('/v1/customer/kyc', async (req) => tx(async (db) => {
    const b = body(req), u = req.appUser!;
    const profile = await requireProfile(db, req, 'Industry', true);
    if (profile.kyc === 'Pending') throw new HttpError(409, 'Your details are already with our team.', 'already_submitted');
    if (profile.kyc === 'Approved') throw new HttpError(409, 'Your business is already approved.', 'already_submitted');
    const biz = text(b.biz, 120), type = text(b.type, 40), owner = text(b.owner, 80), gst = text(b.gst, 20).toUpperCase(), pan = text(b.pan, 12).toUpperCase();
    if (!biz || !owner || !type) throw bad('Enter the business name, type and owner.');
    if (!GSTIN.test(gst)) throw bad('Enter a valid GSTIN.');
    if (!PAN.test(pan)) throw bad('Enter a valid PAN.');
    const addr = (await db.query('select id from customer_addresses where id = $1 and customer_id = $2 and deleted_at is null', [text(b.addressId, 40), profile.id])).rows[0];
    if (!addr) throw bad('Pick your business address.');
    const have = (await db.query(`select distinct kind from vendor_uploads where user_id = $1 and kind in ('cust_gst','cust_pan') and assignment_id is null`, [u.userId])).rows.map((r) => r.kind);
    if (have.length < 2) throw new HttpError(400, 'Add your GST certificate and PAN card.', 'missing_docs');
    await db.query(
      `insert into customer_kyc (customer_id, biz, biz_type, owner, gstin, pan, address_id) values ($1,$2,$3,$4,$5,$6,$7)
       on conflict (customer_id) do update set biz = excluded.biz, biz_type = excluded.biz_type, owner = excluded.owner, gstin = excluded.gstin, pan = excluded.pan,
         address_id = excluded.address_id, submitted_at = now(), review_by = null, review_at = null`, [profile.id, biz, type, owner, gst, pan, addr.id]);
    await db.query(`update customers set kyc = 'Pending', kyc_reason = null, name = $2 where id = $1`, [profile.id, biz]);
    return me(db, u.userId);
  }));

  // ---- addresses -------------------------------------------------------
  const addressRow = (a: any, segment: string, area: string, city: string) => ({
    id: a.id as string, segment, label: a.label as string, line: a.line as string, pincode: a.pincode as string, area, city, isDefault: a.is_default as boolean,
    house: (a.house as string | null) ?? null, floor: (a.floor as string | null) ?? null, landmark: (a.landmark as string | null) ?? null,
    lat: a.lat as number, lng: a.lng as number,
  });
  app.get('/v1/customer/addresses', async (req) => {
    const rows = (await pool.query(
      `select a.*, c.segment, coalesce(p.area, a.area) as area, coalesce(p.city, a.city) as city from customer_addresses a join customers c on c.id = a.customer_id left join pincodes p on p.pincode = a.pincode
        where c.user_id = $1 and a.deleted_at is null order by a.created_at, a.id`, [req.appUser!.userId])).rows;
    return { addresses: rows.map((r) => addressRow(r, r.segment, r.area ?? `Pincode ${r.pincode}`, r.city ?? '')) };
  });

  app.post('/v1/customer/addresses', async (req) => tx(async (db) => {
    const b = body(req), segment = segmentOf(b.segment);
    const profile = await requireProfile(db, req, segment, true);
    const label = text(b.label, 30), line = text(b.line, 200), pin = text(b.pincode, 6);
    if (!label) throw bad('Pick a name for this address.');
    if (line.length < 3) throw bad('Enter the house or flat and street.');
    // An address is accepted at any pincode of an active city, whether or not we know the pincode, have a zone or a vendor there.
    // Orders without a zone or vendor go to an admin to assign by hand.
    const pinLat = Number(b.lat), pinLng = Number(b.lng);
    const inIndia = Number.isFinite(pinLat) && Number.isFinite(pinLng) && pinLat > 6 && pinLat < 38 && pinLng > 68 && pinLng < 98;
    const p = await resolvePlace(db, pin, inIndia ? { lat: pinLat, lng: pinLng } : null);
    if (!p) throw new HttpError(422, 'We do not pick up from this pincode yet.', 'not_served');
    if ((await db.query('select count(*)::int as n from customer_addresses where customer_id = $1 and deleted_at is null', [profile.id])).rows[0].n >= 10) throw bad('You can save up to 10 addresses.');
    const first = !(await db.query('select 1 from customer_addresses where customer_id = $1 and deleted_at is null', [profile.id])).rowCount;
    const id = newId('A');
    // The pin the customer dropped on the map is required: it must be in India and, for a pincode with a known centre, within 80 km (rural pincodes cover a wide area) of it.
    const good = inIndia && (p.lat === null || p.lng === null || km({ lat: pinLat, lng: pinLng }, { lat: p.lat, lng: p.lng }) <= 80);
    if (!good) throw new HttpError(400, 'Pick the pickup spot on the map. Search for a place or move the pin to your door.', 'pin_required');
    await db.query(
      'insert into customer_addresses (id, customer_id, label, line, pincode, lat, lng, is_default, house, floor, landmark, city, area) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)',
      [id, profile.id, label, line, pin, pinLat, pinLng, first, text(b.house, 60) || null, text(b.floor, 30) || null, text(b.landmark, 80) || null, p.city, p.area]);
    if (!profile.city) await db.query('update customers set city = $2 where id = $1', [profile.id, p.city]);
    const a = (await db.query('select * from customer_addresses where id = $1', [id])).rows[0];
    return addressRow(a, segment, p.area, p.city);
  }));

  /** Edit a saved address: same checks as adding one. Pickups already booked keep the address they were booked with. */
  app.post('/v1/customer/addresses/:id', async (req) => tx(async (db) => {
    const b = body(req);
    const a = (await db.query(
      `select a.*, c.segment from customer_addresses a join customers c on c.id = a.customer_id where a.id = $1 and c.user_id = $2 and a.deleted_at is null for update of a`,
      [String((req.params as any).id), req.appUser!.userId])).rows[0];
    if (!a) throw new HttpError(404, 'Address not found.', 'not_found');
    const label = text(b.label, 30), line = text(b.line, 200), pin = text(b.pincode, 6);
    if (!label) throw bad('Pick a name for this address.');
    if (line.length < 3) throw bad('Enter the house or flat and street.');
    const pinLat = Number(b.lat), pinLng = Number(b.lng);
    const inIndia = Number.isFinite(pinLat) && Number.isFinite(pinLng) && pinLat > 6 && pinLat < 38 && pinLng > 68 && pinLng < 98;
    const p = await resolvePlace(db, pin, inIndia ? { lat: pinLat, lng: pinLng } : null);
    if (!p) throw new HttpError(422, 'We do not pick up from this pincode yet.', 'not_served');
    const good = inIndia && (p.lat === null || p.lng === null || km({ lat: pinLat, lng: pinLng }, { lat: p.lat, lng: p.lng }) <= 80);
    if (!good) throw new HttpError(400, 'Pick the pickup spot on the map. Search for a place or move the pin to your door.', 'pin_required');
    await db.query(
      'update customer_addresses set label=$2, line=$3, pincode=$4, lat=$5, lng=$6, house=$7, floor=$8, landmark=$9, city=$10, area=$11 where id=$1',
      [a.id, label, line, pin, pinLat, pinLng, text(b.house, 60) || null, text(b.floor, 30) || null, text(b.landmark, 80) || null, p.city, p.area]);
    if (b.makeDefault === true && !a.is_default) {
      await db.query('update customer_addresses set is_default = false where customer_id = $1', [a.customer_id]);
      await db.query('update customer_addresses set is_default = true where id = $1', [a.id]);
    }
    const out = (await db.query('select * from customer_addresses where id = $1', [a.id])).rows[0];
    return addressRow(out, a.segment, p.area, p.city);
  }));

  app.post('/v1/customer/addresses/:id/delete', async (req) => tx(async (db) => {
    const a = (await db.query(
      `select a.* from customer_addresses a join customers c on c.id = a.customer_id where a.id = $1 and c.user_id = $2 and a.deleted_at is null for update of a`,
      [String((req.params as any).id), req.appUser!.userId])).rows[0];
    if (!a) throw new HttpError(404, 'Address not found.', 'not_found');
    await db.query('update customer_addresses set deleted_at = now(), is_default = false where id = $1', [a.id]);
    if (a.is_default) {
      await db.query(
        `update customer_addresses set is_default = true where id = (select id from customer_addresses where customer_id = $1 and deleted_at is null order by created_at, id limit 1)`, [a.customer_id]);
    }
    return {};
  }));

  /** Account deletion: asks our team to erase the data, with the reason the person gave. Needs no pickup in progress. */
  app.post('/v1/customer/account/delete', async (req) => tx(async (db) => {
    const u = req.appUser!;
    const open = (await db.query(
      `select 1 from orders o join customers c on c.id = o.customer_id where c.user_id = $1 and o.status not in ('Completed','Cancelled') limit 1`, [u.userId])).rowCount;
    if (open) throw new HttpError(409, 'Finish or cancel your pickups in progress first.', 'active_orders');
    const name = (await profilesOf(db, u.userId))[0]?.name || u.phone;
    const b = body(req);
    const code = text(b.reason, 100);
    const reason = DELETE_REASONS[code] ?? code; // a preset code from the app, or older free text
    await db.query(`insert into deletions (id, who, phone, app, verified, reason, note) values ($1,$2,$3,'Customer',true,$4,$5)`,
      [newId('D'), name, phoneLabel(u.phone), reason, text(b.note, 300)]);
    await db.query('update refresh_tokens set revoked_at = now() where user_id = $1 and revoked_at is null', [u.userId]);
    return {};
  }));
}
