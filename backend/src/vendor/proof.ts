import { HttpError, type Db } from '../db.js';
import { km } from '../geo.js';
import { setting } from '../matching.js';

export interface Fix { lat: number; lng: number; accuracyM: number; at: Date; distanceM: number | null }

/** How close the vendor must be to the customer's pin, in metres. Admin can tune it with the `pickup_radius_m` setting. */
export const radiusM = (db: Db) => setting(db, 'pickup_radius_m', 300);
const MAX_ACCURACY_M = 150;
const MAX_AGE_MS = 10 * 60_000;

/**
 * Reads a location the app sent ({lat, lng, accuracyM, at, mocked}) and checks it against the order's pin.
 * Throws a plain-language error the vendor sees when it is missing, stale, fake or too far away.
 * `distanceM` is null only when the order has no pin to compare with; the proof is still stored for the admin.
 */
export async function nearOrder(db: Db, raw: any, order: { lat: number | null; lng: number | null }, maxAgeMs = MAX_AGE_MS): Promise<Fix> {
  const lat = Number(raw?.lat), lng = Number(raw?.lng), acc = Number(raw?.accuracyM ?? 0);
  if (!raw || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180 || (lat === 0 && lng === 0))
    throw new HttpError(422, 'We could not read your location. Turn on location and try again.', 'location_needed');
  if (raw.mocked === true) throw new HttpError(422, 'A fake location app is on. Turn it off and try again.', 'mock_location');
  const at = new Date(raw.at ?? Date.now());
  if (Number.isNaN(at.getTime()) || Math.abs(Date.now() - at.getTime()) > maxAgeMs)
    throw new HttpError(422, 'Your location is out of date. Please try again.', 'location_stale');
  if (!(acc >= 0) || acc > MAX_ACCURACY_M)
    throw new HttpError(422, 'Your GPS signal is weak. Move to an open spot and try again.', 'location_weak');
  if (order.lat === null || order.lng === null || order.lat === undefined || order.lng === undefined)
    return { lat, lng, accuracyM: acc, at, distanceM: null };
  const distanceM = Math.round(km({ lat, lng }, { lat: order.lat, lng: order.lng }) * 1000);
  const allowed = await radiusM(db);
  // A weak fix gets a little room, but never more than its own error.
  if (distanceM - acc > allowed) {
    const far = distanceM >= 1000 ? `${(distanceM / 1000).toFixed(1)} km` : `${Math.round(distanceM / 10) * 10} m`;
    throw new HttpError(422, `You are about ${far} from the customer's address. Go to the address and try again.`, 'too_far');
  }
  return { lat, lng, accuracyM: acc, at, distanceM };
}
