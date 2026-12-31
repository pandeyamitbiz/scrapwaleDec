import { km } from '../geo.js';

type Q = { query: (sql: string, args?: any[]) => Promise<{ rows: any[] }> };
export interface Place {
  pincode: string; city: string; area: string; known: boolean; lat: number | null; lng: number | null; zoneId: string | null;
  /** zone = our pincode row; library = India Post library (exact); guess = nearest pincode or first three digits (city not linked to a district yet). */
  source?: 'zone' | 'library' | 'guess'; district?: string; state?: string;
}

/**
 * Which active city a pincode belongs to. We accept pickups anywhere in an active city, even when the pincode has no row,
 * no zone or no vendor. Order of trust: the pincode row, then the India Post library (exact: pincode > district > city).
 * Only for a pincode the library does not hold (its district is not loaded yet) do we still guess: the nearest known
 * pincode to the map pin (within 60 km), then the city most of the pincodes with the same first three digits belong to.
 * Returns null when the city is switched off or cannot be worked out.
 */
export async function resolvePlace(db: Q, pincode: string, at?: { lat: number; lng: number } | null): Promise<Place | null> {
  // A pincode switched off in the library or in a zone is still accepted when its city is active. The order goes to an admin.
  const row = (await db.query(
    `select p.pincode, p.area, p.city, p.lat, p.lng, p.zone_id, c.active as c_active from pincodes p join cities c on c.name = p.city where p.pincode = $1`, [pincode])).rows[0];
  if (row) return row.c_active ? { pincode, city: row.city, area: row.area, known: true, lat: row.lat, lng: row.lng, zoneId: row.zone_id, source: 'zone' } : null;
  if (!/^[1-9][0-9]{5}$/.test(pincode)) return null;
  // Exact answer from the India Post library: the pincode's district is a city of ours. A pincode on a district border
  // can sit in two districts; the one that is an active city wins.
  const lib = (await db.query(
    `select gp.area, gp.lat, gp.lng, d.name as district, s.name as state, c.name as city, c.active
       from geo_pincodes gp join geo_districts d on d.id = gp.district_id join geo_states s on s.id = d.state_id
       left join cities c on c.district_id = d.id
      where gp.pincode = $1 order by c.active desc nulls last, gp.active desc, gp.offices desc`, [pincode])).rows;
  if (lib.length) {
    const hit = lib.find((r) => r.city && r.active);
    if (hit) return { pincode, city: hit.city, area: hit.area, known: false, lat: hit.lat, lng: hit.lng, zoneId: null, source: 'library', district: hit.district, state: hit.state };
    if (lib.some((r) => r.city)) return null; // the district is a city of ours, and it is switched off
    // No city is linked to this district. A city added before the library has no link: it is this one when it has the
    // district's name or already holds pincodes of the district. Anything else is a place we do not run.
    const own = (await db.query(
      `select c.name as city, gp.area, gp.lat, gp.lng, d.name as district, s.name as state
         from geo_pincodes gp join geo_districts d on d.id = gp.district_id join geo_states s on s.id = d.state_id
         join cities c on c.district_id is null and c.active and (lower(c.name) = lower(d.name) or exists (
           select 1 from pincodes p join geo_pincodes g on g.pincode = p.pincode where p.city = c.name and g.district_id = d.id))
        where gp.pincode = $1 order by (lower(c.name) = lower(d.name)) desc, c.name limit 1`, [pincode])).rows[0];
    return own ? { pincode, city: own.city, area: own.area, known: false, lat: own.lat, lng: own.lng, zoneId: null, source: 'library', district: own.district, state: own.state } : null;
  }
  if (at && Number.isFinite(at.lat) && Number.isFinite(at.lng)) {
    const near = (await db.query(
      `select p.city, p.lat, p.lng, c.active as c_active from pincodes p join cities c on c.name = p.city
        where p.lat between $1 and $2 and p.lng between $3 and $4`, [at.lat - 0.6, at.lat + 0.6, at.lng - 0.6, at.lng + 0.6])).rows
      .map((r) => ({ ...r, d: km(at, r) })).filter((r) => r.d <= 60).sort((a, b) => a.d - b.d)[0];
    if (near) return near.c_active ? { pincode, city: near.city, area: `Pincode ${pincode}`, known: false, lat: null, lng: null, zoneId: null, source: 'guess' } : null;
  }
  const byPrefix = (await db.query(
    `select p.city, c.active as c_active, count(*)::int as n from pincodes p join cities c on c.name = p.city
      where p.pincode like $1 group by p.city, c.active order by n desc, p.city limit 1`, [`${pincode.slice(0, 3)}%`])).rows[0];
  if (byPrefix?.c_active) return { pincode, city: byPrefix.city, area: `Pincode ${pincode}`, known: false, lat: null, lng: null, zoneId: null, source: 'guess' };
  return null;
}

/** Zone-less price: the lowest zone price in the city (or in all zones when the city has none), so the customer sees a safe estimate. */
export async function cityRate(db: Q, city: string | null, subtypeId: string, segment: string): Promise<number> {
  const r = (await db.query(
    `select min(p.paise)::int as paise from prices p join zones z on z.id = p.zone_id and z.active
      where p.subtype_id = $1 and p.segment = $2 and p.paise > 0 and ($3::text is null or z.city = $3)`, [subtypeId, segment, city])).rows[0]?.paise;
  if (r) return r;
  if (!city) return 0;
  return cityRate(db, null, subtypeId, segment);
}
