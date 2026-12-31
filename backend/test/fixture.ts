import { pool, tx } from '../src/db.js';
import { migrate } from '../src/migrate.js';
import { hashPassword } from '../src/security.js';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** Small fixed world: one city, two pincodes in one zone, two categories, vendors at known distances from the pickup (28.5, 77.0). */
export async function reset() {
  await migrate();
  await pool.query('alter table audit_log drop constraint if exists no_audit');
  await pool.query('truncate app_secrets, customer_coupons, roles, vendors, coupons, cities, geo_states, geo_regions, categories, customers, fee_plans, notification_templates, leads, deletions, settings, audit_log, jobs, staff, payments, users, otp_challenges, notification_log, whatsapp_optouts restart identity cascade');
  await pool.query(readFileSync(join(import.meta.dirname, '..', 'migrations', '002_defaults.sql'), 'utf8'));
  await tx(async (db) => {
    await db.query(`insert into cities (id, name) values ('delhi','Delhi')`);
    await db.query(`insert into zones (id, city, name) values ('z1','Delhi','Rohini')`);
    await db.query(`insert into pincodes (pincode, city, area, lat, lng, zone_id) values ('110085','Delhi','Rohini 8',28.5,77.0,'z1'),('110086','Delhi','Rohini 24',28.6,77.1,'z1')`);
    await db.query(`insert into categories (id, name) values ('paper','Paper'),('metal','Metal'),('plastic','Plastic')`);
    await db.query(`insert into subtypes (id, category_id, name) values ('news','paper','Newspaper'),('iron','metal','Iron'),('pet','plastic','PET')`);
    for (const s of ['news', 'iron', 'pet']) for (const seg of ['Household', 'Industry']) await db.query(`insert into prices values ($1,'z1',$2,1000)`, [s, seg]);
    await db.query(`insert into customers (id, name, phone, segment, city) values ('C1','Asha','+91 90000 00001','Household','Delhi'),('C2','Firm','+91 90000 00002','Industry','Delhi')`);
    const pw = await hashPassword('pw-pw-pw-pw');
    await db.query(`insert into staff (email, name, role_id, password_hash) values ('admin@t.test','Admin','super-admin',$1),('ops@t.test','Ops','operations',$1),('mkt@t.test','Mkt','marketing',$1)`, [pw]);
  });
}
/** offsetLat: degrees north of the pickup point (1 degree = about 111 km), so bigger = farther. */
export async function addVendor(id: string, o: { offsetLat?: number; cats?: string[]; pins?: string[]; sub?: string; online?: boolean; kyc?: string; segments?: string[]; suspended?: boolean; city?: string } = {}) {
  await pool.query(
    `insert into vendors (id, shop, owner, phone, city, kyc, online, sub, plan_name, plan_ends, segments, lat, lng, suspended_at, suspended_reason, suspended_by)
     values ($1,$2,'Owner','+91 9',$10,$3,$4,$5,'Monthly', now() + interval '10 days', $6, $7, 77.0, $8, $9, 'admin')`,
    [id, `Shop ${id}`, o.kyc ?? 'Approved', o.online ?? true, o.sub ?? 'Active', o.segments ?? ['Household', 'Industry'], 28.5 + (o.offsetLat ?? 0.01), o.suspended ? new Date() : null, o.suspended ? 'x' : null, o.city ?? 'Delhi']);
  for (const c of o.cats ?? ['paper', 'metal', 'plastic']) await pool.query('insert into vendor_categories values ($1,$2)', [id, c]);
  for (const p of o.pins ?? ['110085']) await pool.query('insert into vendor_service_pincodes values ($1,$2)', [id, p]);
}
