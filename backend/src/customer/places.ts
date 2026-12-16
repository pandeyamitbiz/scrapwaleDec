import type { FastifyInstance } from 'fastify';
import { HttpError, bad, pool } from '../db.js';
import { getSecret } from '../secrets.js';
import { text } from './common.js';

const hits = new Map<string, number[]>();
function limit(user: string) {
  const now = Date.now(), recent = (hits.get(user) ?? []).filter((t) => now - t < 60_000);
  if (recent.length >= 30) throw new HttpError(429, 'Too many searches. Please wait a minute.', 'rate_limited');
  recent.push(now); hits.set(user, recent);
}

/** Address search through Google, called from the server so the key never reaches the phone. Same key for both apps. */
export function placesRoutes(app: FastifyInstance, who: 'customer' | 'vendor') {
  app.get(`/v1/${who}/places`, async (req) => {
    const q = text((req.query as any).q, 120);
    if (q.length < 3) throw bad('Type at least 3 letters.');
    limit(req.appUser!.userId);
    const key = await getSecret(pool, 'google_maps_key');
    if (!key) throw new HttpError(503, 'Address search is not set up yet.', 'maps_off');
    const url = `https://maps.googleapis.com/maps/api/geocode/json?${new URLSearchParams({ address: q, components: 'country:IN', key })}`;
    let j: any;
    try { j = await (await fetch(url, { signal: AbortSignal.timeout(8000) })).json(); } catch { throw new HttpError(502, 'Address search is not available right now.', 'maps_failed'); }
    if (j.status === 'ZERO_RESULTS') return { results: [] };
    if (j.status !== 'OK') { req.log.error({ maps: j.status }); throw new HttpError(502, 'Address search is not available right now.', 'maps_failed'); }
    return {
      results: (j.results as any[]).slice(0, 5).map((r) => ({
        label: r.formatted_address as string, lat: r.geometry.location.lat as number, lng: r.geometry.location.lng as number,
        pincode: (r.address_components as any[]).find((c) => c.types.includes('postal_code'))?.long_name ?? null,
      })),
    };
  });
}
