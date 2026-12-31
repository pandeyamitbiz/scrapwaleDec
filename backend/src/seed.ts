// Demo data for development and tests:  npm run seed   (wipes the database first; refuses to run in production)
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import type { PoolClient } from 'pg';
import { pool, tx } from './db.js';
import { migrate } from './migrate.js';
import { hashPassword } from './security.js';
import { createOrder, respondOffer, addEvent, adminAssign, refreshOrder } from './matching.js';
import { config } from './config.js';

let s = 42;
const rnd = () => ((s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296);
const pick = <T,>(a: T[]): T => a[Math.floor(rnd() * a.length)];
const int = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));
const first = ['Aarav', 'Neha', 'Rohit', 'Sunita', 'Imran', 'Pooja', 'Vikas', 'Anjali', 'Deepak', 'Farhan', 'Meera', 'Sanjay', 'Kavita', 'Arjun', 'Ritu'];
const last = ['Sharma', 'Verma', 'Khan', 'Gupta', 'Singh', 'Yadav', 'Mehta', 'Chauhan', 'Jain', 'Malik'];
const person = () => `${pick(first)} ${pick(last)}`;
const phone = () => `+91 9${int(100, 999)}${int(10000, 99999)}`;

const CITIES = ['Delhi', 'Noida', 'Gurugram', 'Ghaziabad', 'Faridabad'];
// [city, zone, [pincode, area, lat, lng]...]  Coordinates are approximate centres, good enough for distance ranking.
const ZONES: [string, string, [string, string, number, number][]][] = [
  ['Delhi', 'Rohini', [['110085', 'Rohini Sector 8', 28.7041, 77.1025], ['110086', 'Rohini Sector 24', 28.7230, 77.1170]]],
  ['Delhi', 'Dwarka', [['110075', 'Dwarka Sector 12', 28.5921, 77.046], ['110078', 'Dwarka Sector 3', 28.5990, 77.0630]]],
  ['Delhi', 'Laxmi Nagar', [['110092', 'Laxmi Nagar', 28.6304, 77.2773], ['110091', 'Mayur Vihar', 28.6080, 77.2960]]],
  ['Delhi', 'Saket', [['110017', 'Saket', 28.5245, 77.2066], ['110030', 'Chhatarpur', 28.5000, 77.1800]]],
  ['Noida', 'Sector 18', [['201301', 'Noida Sector 18', 28.57, 77.3219]]],
  ['Noida', 'Sector 62', [['201309', 'Noida Sector 62', 28.627, 77.3649]]],
  ['Noida', 'Sector 50', [['201304', 'Noida Sector 50', 28.571, 77.368]]],
  ['Gurugram', 'DLF Phase 3', [['122002', 'DLF Phase 3', 28.493, 77.094]]],
  ['Gurugram', 'Sector 56', [['122011', 'Gurugram Sector 56', 28.424, 77.107]]],
  ['Gurugram', 'Sohna Road', [['122018', 'Sohna Road', 28.403, 77.04]]],
  ['Ghaziabad', 'Indirapuram', [['201014', 'Indirapuram', 28.646, 77.369]]],
  ['Ghaziabad', 'Vaishali', [['201010', 'Vaishali', 28.645, 77.34]]],
  ['Faridabad', 'Sector 15', [['121007', 'Faridabad Sector 15', 28.395, 77.315]]],
  ['Faridabad', 'NIT', [['121001', 'NIT Faridabad', 28.38, 77.31]]],
];
const CATS: [string, string, [string, string, number][]][] = [
  ['paper', 'Paper', [['newspaper', 'Newspaper', 1400], ['cardboard', 'Cardboard', 900], ['books', 'Books and copies', 1200]]],
  ['plastic', 'Plastic', [['pet', 'PET bottles', 1000], ['hard-plastic', 'Hard plastic', 800]]],
  ['metal', 'Metal', [['iron', 'Iron', 3000], ['aluminium', 'Aluminium', 11000], ['copper', 'Copper', 52000], ['steel', 'Steel', 4000]]],
  ['ewaste', 'E-waste', [['cables', 'Cables and wires', 18000], ['batteries', 'Batteries', 7500]]],
];
const slug = (x: string) => x.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const mins = (m: number) => new Date(Date.now() - m * 60000);

async function seed(db: PoolClient) {
  for (const c of CITIES) await db.query('insert into cities (id, name) values ($1,$2)', [slug(c), c]);
  const zoneIds: Record<string, { id: string; city: string; pins: string[] }> = {};
  for (const [city, zone, pins] of ZONES) {
    const id = slug(`${city}-${zone}`);
    await db.query('insert into zones (id, city, name) values ($1,$2,$3)', [id, city, zone]);
    for (const [pin, area, lat, lng] of pins) await db.query('insert into pincodes (pincode, city, area, lat, lng, zone_id) values ($1,$2,$3,$4,$5,$6)', [pin, city, area, lat, lng, id]);
    zoneIds[id] = { id, city, pins: pins.map((p) => p[0]) };
  }
  for (const [cid, cname, subs] of CATS) {
    await db.query('insert into categories (id, name) values ($1,$2)', [cid, cname]);
    for (const [sid, sname] of subs) await db.query('insert into subtypes (id, category_id, name) values ($1,$2,$3)', [sid, cid, sname]);
  }
  const factor: Record<string, number> = { Delhi: 1, Noida: 0.98, Gurugram: 1.06, Ghaziabad: 0.97, Faridabad: 0.96 };
  for (const z of Object.values(zoneIds)) for (const [, , subs] of CATS) for (const [sid, , base] of subs) for (const seg of ['Household', 'Industry'])
    await db.query('insert into prices (subtype_id, zone_id, segment, paise) values ($1,$2,$3,$4)', [sid, z.id, seg, Math.round(base * factor[z.city] * (seg === 'Industry' ? 1.08 : 1) / 50) * 50]);

  await db.query(`insert into fee_plans values ('plan-m','Monthly','Subscription','Monthly',49900,'Compulsory',true),('plan-a','Annual','Subscription','Annual',499900,'Optional',true),('plan-r','Registration','One-time','Once',99900,'Free',false)`);
  for (const t of JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'seed-data', 'templates.json'), 'utf8')))
    await db.query('insert into notification_templates (id,event,audience,channel,variables,title_en,body_en,title_hi,body_hi,active,updated_by) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',
      [t.id, t.event, t.audience, t.channel, t.variables, t.titleEn, t.bodyEn, t.titleHi, t.bodyHi, t.active, t.updatedBy]);

  const pw = await hashPassword('admin123');
  for (const [email, name, role] of [['admin@scrapwale.test', 'Admin', 'super-admin'], ['ops@scrapwale.test', 'Ops Lead', 'operations'], ['kyc@scrapwale.test', 'KYC Reviewer', 'kyc-reviewer'],
    ['finance@scrapwale.test', 'Finance', 'finance'], ['marketing@scrapwale.test', 'Marketing', 'marketing']]) await db.query('insert into staff (email, name, role_id, password_hash) values ($1,$2,$3,$4)', [email, name, role, pw]);

  // ---- vendors: spread across cities, some cover few categories so split pickups happen ----
  const shopWords = ['Kabadi', 'Traders', 'Recyclers', 'Scrap House', 'Metals', 'Enterprises', 'Waste Co'];
  const cityPins = (city: string) => ZONES.filter((z) => z[0] === city).flatMap((z) => z[2]);
  const centre = (city: string) => { const p = cityPins(city); return { lat: p.reduce((a, x) => a + x[2], 0) / p.length, lng: p.reduce((a, x) => a + x[3], 0) / p.length }; };
  const subs = ['Trial', 'Active', 'Active', 'Grace', 'Expired', 'Active'];
  const vend: { id: string; city: string; sub: string; kyc: string; online: boolean; cats: string[] }[] = [];
  for (let i = 0; i < 22; i++) {
    const city = CITIES[i % 5], id = `V${1001 + i}`;
    const kyc = i < 5 ? 'Pending' : i === 5 ? 'Rejected' : 'Approved';
    const sub = kyc === 'Approved' ? pick(subs) : 'Trial';
    const owner = person(), c = centre(city);
    const online = kyc === 'Approved' && sub !== 'Expired' && rnd() > 0.15;
    const cats = i % 4 === 0 ? CATS.map((c2) => c2[0]) : CATS.map((c2) => c2[0]).filter(() => rnd() > 0.2);
    if (!cats.length) cats.push('paper');
    const gst = rnd() > 0.5 ? `07AAAPA${int(1000, 9999)}A1Z${int(1, 9)}` : null;
    await db.query(
      `insert into vendors (id, shop, owner, phone, city, gstin, kyc, kyc_reason, online, sub, plan_name, plan_ends, rating, completed, cancel_rate, segments, joined_at, lat, lng)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'Monthly',$11,$12,$13,$14,$15,$16,$17,$18)`,
      [id, `${owner.split(' ')[1]} ${pick(shopWords)}`, owner, phone(), city, gst, kyc, kyc === 'Rejected' ? 'Shop photo is blurred. Please upload a clear photo.' : null, online, sub,
        sub === 'Expired' ? mins(int(1, 10) * 1440) : new Date(Date.now() + int(1, 25) * 86400000), 3.6 + Math.round(rnd() * 13) / 10, kyc === 'Approved' ? int(0, 140) : 0, int(0, 12),
        rnd() > 0.5 ? ['Household'] : ['Household', 'Industry'], mins(int(2, 90) * 1440), c.lat + (((i * 37) % 21) - 10) / 220, c.lng + (((i * 53) % 21) - 10) / 220]);
    for (const k of cats) await db.query('insert into vendor_categories values ($1,$2)', [id, k]);
    const pins = cityPins(city).filter((_, k) => i % 3 !== 0 || (k + i) % 2 === 0);
    for (const p of (pins.length ? pins : cityPins(city).slice(0, 1))) await db.query('insert into vendor_service_pincodes values ($1,$2)', [id, p[0]]);
    // The vendor's own list: a little under or over our price.
    if (kyc === 'Approved') for (const [, , ss] of CATS) for (const [sid, , base] of ss) if (rnd() > 0.2)
      await db.query('insert into vendor_price_list (vendor_id, subtype_id, paise) values ($1,$2,$3)', [id, sid, Math.max(50, Math.round(base * (0.88 + rnd() * 0.2) / 50) * 50)]);
    const docs: [string, string, string][] = [['aadhaar', 'Aadhaar (owner)', 'aadhaar-front.jpg'], ['pan', 'PAN (owner)', 'pan.jpg'], ['shop', 'Shop photo', 'shop-front.jpg']];
    if (gst) docs.push(['gst', 'GST certificate', 'gst-certificate.pdf']);
    let k = 0;
    for (const [d, kind, file] of docs) {
      const reviewed = kyc === 'Approved';
      await db.query(`insert into vendor_kyc_docs (id, vendor_id, kind, file_name, mime, size_kb, uploaded_at, review_ok, review_by, review_at) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [`${id}-${d}`, id, kind, file, file.endsWith('pdf') ? 'application/pdf' : 'image/jpeg', 100 + ((i * 17 + k * 40) % 250), mins((((i * 3 + k) % 9) + 2) * 1440 + 60), reviewed ? true : null, reviewed ? 'kyc@scrapwale.test' : null, reviewed ? mins(1440) : null]);
      k++;
    }
    vend.push({ id, city, sub, kyc, online, cats });
  }
  const susp = vend.find((v) => v.kyc === 'Approved' && v.sub === 'Active');
  if (susp) await db.query(`update vendors set online = false, suspended_reason = 'Customers reported short weight on three pickups.', suspended_by = 'admin@scrapwale.test', suspended_at = $2 where id = $1`, [susp.id, mins(3 * 1440)]);

  const custs: { id: string; city: string }[] = [];
  for (let i = 0; i < 40; i++) {
    const segment = rnd() > 0.8 ? 'Industry' : 'Household', city = pick(CITIES), id = `C${5001 + i}`;
    await db.query('insert into customers (id, name, phone, segment, city, orders, kyc, joined_at, status) values ($1,$2,$3,$4,$5,0,$6,$7,$8)',
      [id, person(), phone(), segment, city, segment === 'Industry' ? pick(['Approved', 'Approved', 'Pending', 'Rejected']) : 'NA', mins(int(1, 80) * 1440), i === 7 ? 'Suspended' : 'Active']);
    custs.push({ id, city });
  }

  // ---- orders: created the way the customer API will, so matching really runs ----
  const mix = ['Searching', 'Searching', 'NoVendorFound', 'Assigned', 'Enroute', 'Arrived', 'Verifying', 'Disputed', 'Completed', 'Completed', 'Completed', 'Completed', 'Completed', 'Completed', 'Cancelled', 'Scheduled'];
  const allSubs = CATS.flatMap((c) => c[2].map((x) => x[0]));
  const completed: string[] = [];
  for (let i = 0; i < 64; i++) {
    const want = mix[i % mix.length], cust = custs[i % custs.length];
    const pins = cityPins(cust.city), p = pick(pins);
    const outside = want === 'NoVendorFound' || i % 32 === 1;
    const items = Array.from({ length: int(1, 3) }, () => ({ subtypeId: pick(allSubs), estKg: int(3, 60) }));
    const id = await createOrder(db, {
      customerId: cust.id, items, pincode: outside ? '110099' : p[0], lat: outside ? p[2] + 0.3 : p[2] + (((i * 29) % 17) - 8) / 400, lng: outside ? p[3] + 0.3 : p[3] + (((i * 31) % 17) - 8) / 400,
      area: outside ? 'Outside all zones' : undefined, slot: want === 'Scheduled' ? 'Tomorrow, 10:00 - 12:00' : undefined, actor: 'Customer',
    });
    if (want === 'Cancelled') {
      await db.query(`update order_assignments set status='Cancelled' where order_id=$1 and status='Offered'`, [id]);
      await db.query(`update orders set status='Cancelled', needs_admin=false where id=$1`, [id]); await addEvent(db, id, 'Cancelled', 'Customer');
    } else if (['Assigned', 'Enroute', 'Arrived', 'Verifying', 'Disputed', 'Completed'].includes(want)) {
      for (const a of (await db.query(`select id from order_assignments where order_id=$1 and status='Offered'`, [id])).rows) await respondOffer(db, a.id, true, 'Vendor');
      let st = (await db.query('select status from orders where id=$1', [id])).rows[0].status;
      if (st !== 'Assigned') { // nobody online covered it: an admin hands it over so the demo has a full set of states
        const left = (await db.query(`select idx from order_items oi where order_id=$1 and not exists (select 1 from order_assignments a where a.id = oi.assignment_id and a.status='Accepted')`, [id])).rows.map((r) => r.idx);
        const vs = (await db.query(`select id from vendors where kyc='Approved' and suspended_at is null and sub in ('Active','Trial','Grace') order by id`)).rows;
        for (const v of vs) { try { await adminAssign(db, id, v.id, [], 'ops@scrapwale.test'); break; } catch { /* try next */ } }
        void left; st = (await db.query('select status from orders where id=$1', [id])).rows[0].status;
      }
      if (st === 'Assigned' && want !== 'Assigned') {
        const flow = ['Enroute', 'Arrived', 'Verifying', 'Completed'];
        const target = want === 'Disputed' ? 'Verifying' : want;
        for (const f of flow) { await db.query('update orders set status=$2 where id=$1', [id, f]); await addEvent(db, id, `Status: ${f}`, 'Vendor'); if (f === target) break; }
        if (['Verifying', 'Completed'].includes(target)) {
          const its = (await db.query('select idx, est_kg, rate_paise from order_items where order_id=$1', [id])).rows; let tot = 0;
          for (const it of its) { const kg = Math.max(1, Number(it.est_kg) + int(-4, 5)); tot += Math.round(kg * it.rate_paise); await db.query('update order_items set actual_kg=$3 where order_id=$1 and idx=$2', [id, it.idx, kg]); }
          await db.query('update orders set total_paise=$2 where id=$1', [id, tot]);
        }
        if (want === 'Disputed') { await db.query(`update orders set status='Disputed', dispute_reason='Weight looks lower than what I saw.' where id=$1`, [id]); await addEvent(db, id, 'Disputed by customer', 'Customer', 'Weight looks lower than what I saw.'); }
        if (want === 'Completed') completed.push(id);
      }
    }
    await refreshOrder(db, id).catch(() => {});
    const age = int(10, 9000);
    await db.query('update orders set created_at = $2, price_quoted_at = $2 where id = $1', [id, mins(age)]);
    await db.query(`update order_events set at = $2::timestamptz + (id - (select min(id) from order_events where order_id=$1)) * interval '9 minutes' where order_id = $1`, [id, mins(age)]);
  }

  // ---- ratings on completed orders ----
  const STARS = [5, 5, 4, 5, 3, 4, 5, 1, 2, 5, 4, 5, 1, 5, 4];
  let rk = 0;
  for (const oid of completed) {
    const o = (await db.query('select * from orders where id=$1', [oid])).rows[0]; if (!o.vendor_id) continue;
    const stars = STARS[rk % STARS.length];
    const special = rk === 2 ? ['Idiot vendor, total cheat. Never use this useless fool.', 'Vendor', 'Abusive language'] : rk === 5 ? ['Great person. Call me directly on 98XXXXXX21 next time.', 'System', 'Phone number in comment (off-platform deal)'] : null;
    await db.query(`insert into ratings (id, order_id, direction, from_name, about_name, vendor_id, stars, comment, at, report_by, report_reason) values ($1,$2,'Customer to vendor',$3,$4,$5,$6,$7,$8,$9,$10)`,
      [`R${8000 + rk * 2}`, oid, o.customer, o.vendor, o.vendor_id, special ? 1 : stars, special ? special[0] : stars >= 4 ? 'Came on time and weighed in front of me.' : stars === 3 ? 'Okay, a little late.' : 'Weighed less than I saw on my scale.', new Date(+new Date(o.created_at) + 3 * 3600000), special?.[1] ?? null, special?.[2] ?? null]);
    if (rk % 3 === 0) await db.query(`insert into ratings (id, order_id, direction, from_name, about_name, vendor_id, stars, comment, at) values ($1,$2,'Vendor to customer',$3,$4,$5,5,'Easy pickup.',$6)`,
      [`R${8001 + rk * 2}`, oid, o.vendor, o.customer, o.vendor_id, new Date(+new Date(o.created_at) + 3 * 3600000)]);
    rk++;
  }
  await db.query(`update vendors v set rating = coalesce((select round(avg(stars)::numeric,1) from ratings where vendor_id = v.id and direction='Customer to vendor' and status <> 'Removed'), v.rating)`);

  const approved = vend.filter((v) => v.kyc === 'Approved');
  const shops = (await db.query('select id, shop from vendors')).rows;
  for (let i = 0; i < 36; i++) {
    const v = shops.find((x) => x.id === approved[i % approved.length].id)!, annual = i % 5 === 0, amt = annual ? 499900 : 49900, status = i === 3 ? 'Failed' : i === 9 ? 'Refunded' : 'Captured';
    await db.query('insert into payments values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)', [`pay_${9000 + i}`, v.id, v.shop, annual ? 'Annual' : 'Monthly', amt, Math.round(amt * 0.18 / 1.18), status,
      status === 'Captured' ? `SW/26-27/${String(i + 1).padStart(4, '0')}` : null, mins(int(30, 60 * 24 * 40)), pick(['UPI', 'Card', 'Netbanking'])]);
  }
  // Plan dates and the transaction log, by the same rules as real vendors: a trial only starts when KYC is approved.
  await db.query(`update vendors set plan_ends = null where kyc <> 'Approved' and sub = 'Trial'`);
  await db.query(`update vendors set trial_started_at = plan_ends - interval '30 days' where kyc = 'Approved' and sub = 'Trial'`);
  await db.query(`update vendors v set plan_started_at = (select max(at) from payments p where p.vendor_id = v.id and p.status = 'Captured') where sub not in ('Trial','Free')`);
  await db.query(`insert into vendor_transactions (vendor_id, at, kind, plan, starts_at, ends_at, actor, note) select id, trial_started_at, 'trial_started', 'Trial', trial_started_at, plan_ends, 'kyc@scrapwale.test', 'KYC approved' from vendors where trial_started_at is not null`);
  await db.query(`insert into vendor_transactions (vendor_id, at, kind, plan, amount_paise, gst_paise, payment_id, invoice, method, actor)
    select vendor_id, at, case status when 'Failed' then 'payment_failed' else 'plan_paid' end, plan, amount_paise, gst_paise, id, invoice, method, 'vendor ' || vendor_id from payments`);
  for (let i = 0; i < 14; i++) await db.query('insert into leads (id, kind, name, phone, city, message, at, status) values ($1,$2,$3,$4,$5,$6,$7,$8)',
    [`L${300 + i}`, i % 3 === 0 ? 'Vendor interest' : 'Contact', person(), phone(), pick(CITIES), i % 3 === 0 ? 'I run a scrap shop and want to join as a vendor.' : pick(['What is the rate for copper?', 'Do you pick up from offices?', 'Pickup time for Sunday?']), mins(int(20, 60 * 24 * 12)), pick(['New', 'New', 'Contacted', 'Closed'])]);
  const dst = ['Requested', 'Requested', 'In progress', 'Done', 'Requested', 'Done'];
  for (let i = 0; i < 6; i++) await db.query('insert into deletions (id, who, phone, app, requested_at, verified, status) values ($1,$2,$3,$4,$5,$6,$7)', [`D${70 + i}`, person(), phone(), pick(['Customer', 'Vendor', 'Web']), mins(int(100, 60 * 24 * 20)), i !== 4, dst[i]]);
  await db.query(`insert into coupons (id, code, free_days, max_uses, valid_to, note, created_by) values ('cp-1','WELCOME30',30,100,current_date + 90,'First month free for new vendors','marketing@scrapwale.test')`);
  await db.query(`insert into audit_log (actor, action, target, at) values ('ops@scrapwale.test','Manual dispatch','SW-24103 to V1012',$1),('kyc@scrapwale.test','KYC approved','V1008',$2),('finance@scrapwale.test','Refund','pay_9009, duplicate charge',$3)`, [mins(12), mins(55), mins(1500)]);
  await db.query(`select setval('order_seq', (select max(substring(id from 4)::int) from orders) + 1)`).catch(() => {});
}

if (config.production) { console.error('Refusing to seed a production database.'); process.exit(1); }
await migrate();
await pool.query('truncate roles, vendors, coupons, cities, categories, customers, fee_plans, notification_templates, leads, deletions, settings, audit_log, jobs, staff, payments restart identity cascade');
// Defaults wiped above: put them back by re-running migration 002's statements.
await pool.query(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations', '002_defaults.sql'), 'utf8'));
await tx(seed);
console.log('Seeded. Sign in as admin@scrapwale.test / admin123 (authenticator code: set DEV_FIXED_TOTP=123456).');
await pool.end();
