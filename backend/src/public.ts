import type { FastifyInstance } from 'fastify';
import { randomBytes } from 'node:crypto';
import { HttpError, pool } from './db.js';
import { CAN_RECEIVE } from './matching.js';

/** Public, no-login endpoints used by the landing site (scrapwale.tech). Read-only except the vendor interest form. */
const hits = new Map<string, number[]>();
function limit(key: string, max: number, windowMs: number) {
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= max) throw new HttpError(429, 'Too many tries. Please wait a few minutes and try again.', 'rate_limited');
  recent.push(now); hits.set(key, recent);
  if (hits.size > 5000) for (const [k, v] of hits) if (!v.some((t) => now - t < windowMs)) hits.delete(k);
}
const clean = (s: unknown, max: number) => String(s ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);

export function registerPublic(app: FastifyInstance) {
  /** Do we serve this pincode? Answers only yes/no, the area and city. It never names vendors. */
  app.get('/v1/public/pincode/:pin', async (req) => {
    limit(`pin:${req.ip}`, 60, 60_000);
    const pin = String((req.params as any).pin ?? '').trim();
    if (!/^[1-9][0-9]{5}$/.test(pin)) throw new HttpError(400, 'A pincode has 6 digits.', 'bad_pincode');
    const row = (await pool.query(
      `select p.pincode, p.area, p.city, c.active as c_active,
         exists (select 1 from vendors v join vendor_service_pincodes sp on sp.vendor_id = v.id
                 where sp.pincode = p.pincode and v.kyc = 'Approved' and v.suspended_at is null and v.sub = any($2)) as has_vendor
       from pincodes p join cities c on c.name = p.city where p.pincode = $1`, [pin, CAN_RECEIVE])).rows[0];
    // Any pincode in an active city is accepted. With no vendor yet it shows as coming soon and orders go to an admin.
    if (!row || !row.c_active) return { pincode: pin, status: 'not_served' };
    return { pincode: pin, area: row.area, city: row.city, status: row.has_vendor ? 'served' : 'coming_soon' };
  });

  /** Vendor interest form. Creates a lead for ops (see Leads in the admin CRM). */
  app.post('/v1/public/vendor-interest', async (req) => {
    limit(`lead:${req.ip}`, 5, 10 * 60_000);
    const b = (req.body ?? {}) as Record<string, unknown>;
    if (clean(b.website, 50)) return { ok: true }; // honeypot field: bots fill it, people never see it
    const name = clean(b.name, 80), phone = clean(b.phone, 20).replace(/[\s-]/g, '').replace(/^(\+91|91|0)(?=[6-9]\d{9}$)/, ''), city = clean(b.city, 60);
    const scrapTypes = clean(b.scrapTypes, 200);
    if (name.length < 2) throw new HttpError(400, 'Please enter your name.', 'bad_name');
    if (!/^[6-9][0-9]{9}$/.test(phone)) throw new HttpError(400, 'Enter a 10-digit mobile number.', 'bad_phone');
    if (city.length < 2) throw new HttpError(400, 'Please enter your city.', 'bad_city');
    const id = `L-${randomBytes(4).toString('hex')}`;
    await pool.query(`insert into leads (id, kind, name, phone, city, message) values ($1,'Vendor',$2,$3,$4,$5)`,
      [id, name, phone, city, scrapTypes ? `Web form. Scrap types: ${scrapTypes}` : 'Web form']);
    return { ok: true };
  });
}
