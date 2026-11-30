import type { Vendor, Zone } from './types';

export interface Point { lat: number; lng: number }

/** Straight-line distance in km (haversine). */
export function km(a: Point, b: Point): number {
  const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}
const f1 = (n: number) => n.toFixed(1);

export interface Assignment { zone?: Zone; why: string; inside: { zone: Zone; km: number }[] }

/**
 * Which zone prices a pickup pin? One rule, no exceptions:
 * 1. inside exactly one zone -> that zone
 * 2. inside several -> nearest centre wins
 * 3. same distance (within 50 m) -> lower priority number wins
 * 4. inside none -> no zone; an admin handles the order
 */
export function assignZone(zones: Zone[], p: Point): Assignment {
  const live = zones.filter((z) => z.active);
  const inside = live.map((zone) => ({ zone, km: km(zone, p) })).filter((x) => x.km <= x.zone.radiusKm).sort((a, b) => a.km - b.km);
  if (inside.length === 0) {
    const near = live.map((zone) => ({ zone, km: km(zone, p) })).sort((a, b) => a.km - b.km)[0];
    return { inside, why: near ? `Outside every zone. Nearest is ${near.zone.name}, ${f1(near.km)} km from its centre.` : 'There are no active zones.' };
  }
  if (inside.length === 1) return { zone: inside[0].zone, inside, why: `Inside ${inside[0].zone.name} only (${f1(inside[0].km)} km from centre).` };
  const tied = inside.filter((x) => x.km - inside[0].km < 0.05);
  if (tied.length > 1) {
    const win = [...tied].sort((a, b) => a.zone.priority - b.zone.priority)[0];
    return { zone: win.zone, inside, why: `Inside ${inside.length} zones at the same distance. ${win.zone.name} has the lower priority number.` };
  }
  return { zone: inside[0].zone, inside, why: `Inside ${inside.length} zones. ${inside[0].zone.name} is nearest (${f1(inside[0].km)} km vs ${f1(inside[1].km)} km).` };
}

/** Vendors who may take an order: KYC approved, subscription active (trial counts), and the pin is inside their service radius. Nearest hub first. */
export function nearestHubs(vendors: Vendor[], p: Point): { vendor: Vendor; km: number }[] {
  return vendors
    .filter((v) => v.kyc === 'Approved' && !v.suspended && (v.sub === 'Active' || v.sub === 'Trial'))
    .map((vendor) => ({ vendor, km: km(vendor, p) }))
    .filter((x) => x.km <= x.vendor.radiusKm)
    .sort((a, b) => a.km - b.km);
}
