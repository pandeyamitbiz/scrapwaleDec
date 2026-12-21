import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { join } from 'node:path';

/** One India Post office, as published in the All India Pincode Directory. */
export interface OfficeRow {
  pincode: string; office: string; type: string; delivery: boolean; district: string; state: string;
  region: string; division: string; circle: string; lat: number | null; lng: number | null;
}
export type SourceName = 'snapshot' | 'datagov';
export const SNAPSHOT_DATE = '2026-02-21';
export const DATAGOV_RESOURCE = '5c2f62fe-5afa-4119-a499-fec9d604d5bd';

/** India Post writes "DivReportingCircle" when a division reports straight to the circle; the circle is then the region. */
export const regionOf = (region: string, circle: string) => {
  const r = region.replace(/\s+/g, ' ').trim();
  return !r || /^DivReportingCircle$/i.test(r) ? circle.replace(/\s+/g, ' ').trim() : r;
};
const num = (s: unknown) => { const n = Number(s); return s === '' || s === null || s === undefined || !Number.isFinite(n) || n === 0 ? null : n; };

// ---- the snapshot file shipped in backend/data/india-post. Read once on demand, dropped again after 10 minutes. ----
let cache: Map<string, string[]> | null = null;
let dropTimer: NodeJS.Timeout | null = null;
export const snapshotPath = () => process.env.GEO_SNAPSHOT_PATH || join(import.meta.dirname, '..', '..', 'data', 'india-post', 'pincodes.tsv.gz');

/** Lines grouped by "STATE|DISTRICT". */
function snapshot(): Map<string, string[]> {
  if (!cache) {
    const text = gunzipSync(readFileSync(snapshotPath())).toString('utf8');
    const m = new Map<string, string[]>();
    let first = true;
    for (const line of text.split('\n')) {
      if (first) { first = false; continue; }
      if (!line) continue;
      const c = line.split('\t');
      const k = `${c[5]}|${c[4]}`;
      let a = m.get(k); if (!a) m.set(k, (a = []));
      a.push(line);
    }
    cache = m;
  }
  if (dropTimer) clearTimeout(dropTimer);
  dropTimer = setTimeout(() => { cache = null; dropTimer = null; }, 10 * 60_000);
  dropTimer.unref?.();
  return cache;
}
const parse = (line: string): OfficeRow => {
  const c = line.split('\t');
  return { pincode: c[0], office: c[1], type: c[2], delivery: c[3] === 'Delivery', district: c[4], state: c[5], region: regionOf(c[6], c[8]), division: c[7], circle: c[8], lat: num(c[9]), lng: num(c[10]) };
};

/** Every state and its districts, with India Post's spelling. */
export function sourceDistricts(): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const k of snapshot().keys()) {
    const [s, d] = k.split('|');
    let a = out.get(s); if (!a) out.set(s, (a = []));
    a.push(d);
  }
  for (const a of out.values()) a.sort();
  return out;
}

export function snapshotOffices(state: string, district: string): OfficeRow[] {
  return (snapshot().get(`${state}|${district}`) ?? []).map(parse);
}

/**
 * The same directory from the data.gov.in API (needs a free API key). Same columns as the snapshot.
 * Filters are exact, so pass India Post's own state and district spelling.
 */
export async function dataGovOffices(apiKey: string, state: string, district: string, fetchImpl: typeof fetch = fetch): Promise<OfficeRow[]> {
  const out: OfficeRow[] = [];
  for (let offset = 0; offset < 50_000; offset += 1000) {
    const u = new URL(`https://api.data.gov.in/resource/${DATAGOV_RESOURCE}`);
    u.searchParams.set('api-key', apiKey); u.searchParams.set('format', 'json');
    u.searchParams.set('limit', '1000'); u.searchParams.set('offset', String(offset));
    u.searchParams.set('filters[statename]', state); u.searchParams.set('filters[district]', district);
    const res = await fetchImpl(u, { signal: AbortSignal.timeout(20_000) });
    if (!res.ok) throw new Error(`data.gov.in answered ${res.status}.`);
    const body = await res.json() as { records?: Record<string, unknown>[]; total?: number };
    const recs = body.records ?? [];
    for (const r of recs) out.push({
      pincode: String(r.pincode ?? ''), office: String(r.officename ?? ''), type: String(r.officetype ?? ''),
      delivery: String(r.delivery ?? r.deliverystatus ?? '') === 'Delivery', district: String(r.district ?? district), state: String(r.statename ?? state),
      region: regionOf(String(r.regionname ?? ''), String(r.circlename ?? '')), division: String(r.divisionname ?? ''), circle: String(r.circlename ?? ''), lat: num(r.latitude), lng: num(r.longitude),
    });
    if (recs.length < 1000 || (body.total !== undefined && out.length >= Number(body.total))) break;
  }
  return out.filter((r) => /^[1-9][0-9]{5}$/.test(r.pincode));
}
