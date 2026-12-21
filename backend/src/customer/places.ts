import type { FastifyInstance } from 'fastify';
import { HttpError, bad, pool } from '../db.js';
import { getSecret } from '../secrets.js';
import { text } from './common.js';
import { resolvePlace } from './locale.js';

const hits = new Map<string, number[]>();
function limit(user: string) {
  const now = Date.now(), recent = (hits.get(user) ?? []).filter((t) => now - t < 60_000);
  if (recent.length >= 60) throw new HttpError(429, 'Too many searches. Please wait a minute.', 'rate_limited');
  recent.push(now); hits.set(user, recent);
}

const part = (comps: any[], ...types: string[]) => {
  for (const t of types) { const c = comps.find((x) => x.types.includes(t)); if (c) return c.long_name as string; }
  return null;
};

/** One Google result, split into the pieces an address form wants. `served` says whether it is in an active city (any pincode there is accepted). */
async function shape(r: any) {
  const comps = (r.address_components ?? []) as any[];
  const pincode = part(comps, 'postal_code');
  const lat = r.geometry.location.lat as number, lng = r.geometry.location.lng as number;
  const place = pincode ? await resolvePlace(pool, pincode, { lat, lng }) : null;
  return {
    label: r.formatted_address as string,
    lat, lng,
    pincode,
    // The pieces Google knows. House, floor and landmark are what the customer adds.
    house: [part(comps, 'subpremise'), part(comps, 'street_number'), part(comps, 'premise')].filter(Boolean).join(', ') || null,
    street: part(comps, 'route'),
    locality: part(comps, 'sublocality_level_1', 'sublocality', 'neighborhood', 'sublocality_level_2'),
    city: part(comps, 'locality', 'administrative_area_level_2'),
    state: part(comps, 'administrative_area_level_1'),
    served: !!place, servedArea: place && place.source !== 'guess' ? place.area : null, servedCity: place?.city ?? null, district: place?.district ?? null,
  };
}

async function geocode(req: any, params: Record<string, string>) {
  limit(req.appUser!.userId);
  const key = await getSecret(pool, 'google_maps_key');
  if (!key) throw new HttpError(503, 'Address search is not set up yet.', 'maps_off');
  const url = `https://maps.googleapis.com/maps/api/geocode/json?${new URLSearchParams({ ...params, region: 'in', key })}`;
  let j: any;
  try { j = await (await fetch(url, { signal: AbortSignal.timeout(8000) })).json(); } catch { throw new HttpError(502, 'Address search is not available right now.', 'maps_failed'); }
  if (j.status === 'ZERO_RESULTS') return [];
  if (j.status !== 'OK') { req.log.error({ maps: j.status }); throw new HttpError(502, 'Address search is not available right now.', 'maps_failed'); }
  return j.results as any[];
}

/** Address search through Google, called from the server so the key never reaches the phone. Same key for both apps. */
export function placesRoutes(app: FastifyInstance, who: 'customer' | 'vendor') {
  app.get(`/v1/${who}/places`, async (req) => {
    const q = text((req.query as any).q, 120);
    if (q.length < 3) throw bad('Type at least 3 letters.');
    const found = await geocode(req, { address: q, components: 'country:IN' });
    return { results: await Promise.all(found.slice(0, 5).map(shape)) };
  });

  /** The address at a spot on the map: what the pin sits on, split into house, street, area, city and pincode. */
  app.get(`/v1/${who}/places/reverse`, async (req) => {
    const q = req.query as Record<string, string>;
    const lat = Number(q.lat), lng = Number(q.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < 6 || lat > 38 || lng < 68 || lng > 98) throw bad('That spot is outside India.');
    const found = await geocode(req, { latlng: `${lat},${lng}`, language: 'en' });
    if (!found.length) return { result: null };
    // Prefer a result that names a street or building over a bare district.
    const best = found.find((r) => r.types?.some((t: string) => ['street_address', 'premise', 'subpremise', 'route'].includes(t))) ?? found[0];
    const shaped = await shape(best);
    // The pin is where the customer put it, not the middle of the building Google snapped to.
    return { result: { ...shaped, lat, lng } };
  });
}
