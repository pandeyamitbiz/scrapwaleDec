import type { FastifyInstance } from 'fastify';
import { bad, pool } from '../db.js';
import { currentRule } from '../charges.js';
import { segmentOf } from './common.js';
import { resolvePlace } from './locale.js';

/** Scrap types with our price. For a pincode that is its zone's price; without one, the range across all zones. */
export function catalogRoutes(app: FastifyInstance) {
  app.get('/v1/customer/catalog', async (req) => {
    const q = req.query as Record<string, string>;
    const segment = segmentOf(q.segment);
    const pin = (q.pincode ?? '').trim();
    let zone: string | null = null, city: string | null = null, served = true;
    if (pin) {
      if (!/^[1-9][0-9]{5}$/.test(pin)) throw bad('A pincode has 6 digits.');
      zone = (await pool.query('select p.zone_id from pincodes p join zones z on z.id = p.zone_id where p.pincode = $1 and p.active and z.active', [pin])).rows[0]?.zone_id ?? null;
      if (!zone) {
        // No zone price for this pincode: show the price range of its city (or of every zone), and still take the order. An admin sets the final rate.
        const lat = Number(q.lat), lng = Number(q.lng);
        const place = await resolvePlace(pool, pin, Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null);
        city = place?.city ?? null;
        served = !!place;
      }
    }
    const query = (cityName: string | null) => pool.query(
      `select c.id as cid, c.name as cname, s.id, s.name, s.unit, min(p.paise)::int as low, max(p.paise)::int as high
         from subtypes s join categories c on c.id = s.category_id
         join prices p on p.subtype_id = s.id and p.segment = $1 and ($2::text is null or p.zone_id = $2)
         join zones z on z.id = p.zone_id and z.active and ($3::text is null or z.city = $3)
        where s.active and c.active
        group by c.id, c.name, c.sort, s.id, s.name, s.unit, s.sort order by c.sort, s.sort`, [segment, zone, cityName]);
    let rows = served ? (await query(city)).rows : [];
    if (!rows.length && city) rows = (await query(null)).rows; // a city with no zone prices yet: show the overall range
    // How much the zone price moved in the last week (only known for one zone).
    const moved = zone ? (await pool.query(
      `select distinct on (key) key, to_paise - coalesce(from_paise, to_paise) as d from price_history where key like $1 and at > now() - interval '7 days' order by key, id desc`,
      [`%|${zone}|${segment}`])).rows : [];
    const change = new Map(moved.map((m) => [String(m.key).split('|')[0], Number(m.d)]));
    const cats: { id: string; name: string; items: any[] }[] = [];
    for (const r of rows) {
      let c = cats.find((x) => x.id === r.cid);
      if (!c) cats.push((c = { id: r.cid, name: r.cname, items: [] }));
      c.items.push({ id: r.id, name: r.name, unit: r.unit, lowPaise: r.low, highPaise: r.high, changePaise: change.get(r.id) ?? 0 });
    }
    const rule = await currentRule(pool);
    return { pincode: pin || null, served: !pin || zone !== null || served, categories: cats,
      charges: { minOrderPaise: rule.minPaise, pickupPaise: rule.pickupPaise, otherPaise: rule.otherPaise, otherLabel: rule.otherLabel } };
  });
}
