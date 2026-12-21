import type { Db } from '../db.js';
import { HttpError } from '../db.js';
import { km } from '../geo.js';
import { getSecret } from '../secrets.js';
import { ALIASES, CARVED, distance, displayName, norm, titleCase, type CarvedDistrict } from './districts.js';
import { dataGovOffices, snapshotOffices, sourceDistricts, SNAPSHOT_DATE, type OfficeRow, type SourceName } from './source.js';

const slug = (s: string) => s.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const fail = (m: string) => new HttpError(400, m, 'invalid');

/** A district as India Post knows it, or one of our carved districts. */
export interface ResolvedDistrict { state: string; stateName: string; name: string; sourceNames: string[]; carved?: CarvedDistrict }

/** India Post's state name for what the admin typed ("Haryana", "UP", "uttar pradesh"). */
export function resolveState(input: string): string {
  const all = [...sourceDistricts().keys()];
  const n = norm(input === 'UP' ? 'Uttar Pradesh' : input);
  const hit = all.find((s) => norm(s) === n);
  if (!hit) {
    const near = all.map((s) => ({ s, d: distance(norm(s), n) })).sort((a, b) => a.d - b.d)[0];
    throw fail(`No state called "${input}" in the India Post list.${near && near.d <= 3 ? ` Did you mean ${titleCase(near.s)}?` : ''}`);
  }
  return hit;
}

/** Match State > District to India Post's names. Throws with a "did you mean" when it cannot. */
export function resolveDistrict(stateInput: string, districtInput: string): ResolvedDistrict {
  const state = resolveState(stateInput);
  const n = norm(districtInput);
  const carved = CARVED.find((c) => c.state === state && norm(c.name) === n);
  if (carved) return { state, stateName: titleCase(state), name: carved.name, sourceNames: [...carved.from], carved };
  const names = sourceDistricts().get(state) ?? [];
  const alias = ALIASES[n];
  const hit = names.find((d) => d === alias) ?? names.find((d) => norm(d) === n);
  if (!hit) {
    const near = names.map((d) => ({ d, x: distance(norm(d), n) })).sort((a, b) => a.x - b.x)[0];
    throw fail(`India Post has no district "${districtInput}" in ${titleCase(state)}.${near && near.x <= 3 ? ` Did you mean ${displayName(near.d)}?` : ''}`);
  }
  return { state, stateName: titleCase(state), name: displayName(hit), sourceNames: [hit] };
}

/** "Narainpur S.O (Alwar)" -> "Narainpur". */
export const cleanOffice = (s: string) => s.replace(/\([^)]*\)/g, ' ').replace(/\s+(G\.?P\.?O|H\.?O|S\.?O|B\.?O|P\.?O)\.?(\s|$)/gi, ' ').replace(/\s+/g, ' ').trim();

export interface LibraryPincode {
  pincode: string; area: string; region: string; circle: string; division: string; lat: number | null; lng: number | null;
  offices: OfficeRow[]; delivery: boolean; origin: 'indiapost' | 'inferred'; note?: string;
}

const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2; };
const mostCommon = (xs: string[]) => { const m = new Map<string, number>(); for (const x of xs) if (x) m.set(x, (m.get(x) ?? 0) + 1); return [...m].sort((a, b) => b[1] - a[1])[0]?.[0] ?? ''; };
const inIndia = (lat: number | null, lng: number | null) => lat !== null && lng !== null && lat >= 6 && lat <= 38 && lng >= 68 && lng <= 98;

/** India Post has some points with latitude and longitude swapped, and some far outside their district. */
export function fixPoint<T extends { lat: number | null; lng: number | null }>(o: T): T {
  if (!inIndia(o.lat, o.lng) && inIndia(o.lng, o.lat)) return { ...o, lat: o.lng, lng: o.lat };
  return o;
}

/**
 * Post offices grouped into pincodes. Points more than 80 km from the middle of the district are dropped (India Post has
 * stray coordinates), then the centre is the average of the office points within 40 km of their median.
 */
export function groupPincodes(raw: OfficeRow[]): LibraryPincode[] {
  const fixed = raw.map(fixPoint);
  const good = fixed.filter((o) => inIndia(o.lat, o.lng)) as (OfficeRow & { lat: number; lng: number })[];
  const ref = good.length ? { lat: median(good.map((p) => p.lat)), lng: median(good.map((p) => p.lng)) } : null;
  const rows = fixed.map((o) => (ref && inIndia(o.lat, o.lng) && km(ref, o as { lat: number; lng: number }) > 80 ? { ...o, lat: null, lng: null } : o));
  const by = new Map<string, OfficeRow[]>();
  for (const r of rows) { let a = by.get(r.pincode); if (!a) by.set(r.pincode, (a = [])); a.push(r); }
  const rank = (t: string) => (t === 'HO' ? 0 : t === 'PO' || t === 'SO' ? 1 : 2);
  return [...by].sort((a, b) => a[0].localeCompare(b[0])).map(([pincode, offices]) => {
    const main = [...offices].sort((a, b) => rank(a.type) - rank(b.type) || a.office.localeCompare(b.office))[0];
    const pts = offices.filter((o) => inIndia(o.lat, o.lng)) as (OfficeRow & { lat: number; lng: number })[];
    let lat: number | null = null, lng: number | null = null;
    if (pts.length) {
      const mid = { lat: median(pts.map((p) => p.lat)), lng: median(pts.map((p) => p.lng)) };
      const near = pts.filter((p) => km(mid, p) <= 40);
      const use = near.length ? near : [mid];
      lat = Math.round((use.reduce((s, p) => s + p.lat, 0) / use.length) * 1e6) / 1e6;
      lng = Math.round((use.reduce((s, p) => s + p.lng, 0) / use.length) * 1e6) / 1e6;
    }
    return {
      pincode, area: titleCase(cleanOffice(main.office)) || `Pincode ${pincode}`, region: mostCommon(offices.map((o) => o.region)), circle: mostCommon(offices.map((o) => o.circle)),
      division: mostCommon(offices.map((o) => o.division)), lat, lng, offices, delivery: offices.some((o) => o.delivery), origin: 'indiapost' as const,
    };
  });
}

/** Pincodes of a district from the source, with carved districts applied both ways. */
export async function districtPincodes(db: Db, d: ResolvedDistrict, source: SourceName): Promise<{ pincodes: LibraryPincode[]; leftToChild: string[]; missingFromParent: string[] }> {
  let apiKey: string | null = null;
  if (source === 'datagov') {
    apiKey = (await getSecret(db, 'data_gov_in_key')) || process.env.DATA_GOV_IN_API_KEY || null;
    if (!apiKey) throw fail('Add a data.gov.in API key first, or load from the India Post file.');
  }
  const read = async (district: string) => (apiKey ? dataGovOffices(apiKey, d.state, district) : snapshotOffices(d.state, district));
  if (d.carved) {
    const want = d.carved.pincodes;
    const rows: OfficeRow[] = [];
    for (const parent of d.carved.from) rows.push(...(await read(parent)).filter((r) => want[r.pincode]));
    const pins = groupPincodes(rows).map((p) => ({ ...p, origin: 'inferred' as const, note: `${d.carved!.note} Taken from ${titleCase(p.offices[0].district)} (${want[p.pincode]}).` }));
    const found = new Set(pins.map((p) => p.pincode));
    return { pincodes: pins, leftToChild: [], missingFromParent: Object.keys(want).filter((p) => !found.has(p)) };
  }
  const rows: OfficeRow[] = [];
  for (const name of d.sourceNames) rows.push(...(await read(name)));
  // A pincode that a carved district takes over is left out of its parent.
  const taken = new Set(CARVED.filter((c) => c.state === d.state && c.from.some((f) => d.sourceNames.includes(f))).flatMap((c) => Object.keys(c.pincodes)));
  const all = groupPincodes(rows);
  return { pincodes: all.filter((p) => !taken.has(p.pincode)), leftToChild: all.filter((p) => taken.has(p.pincode)).map((p) => p.pincode), missingFromParent: [] };
}

export interface LoadReport {
  districtId: string; name: string; state: string; source: SourceName; pincodes: number; offices: number; inferred: number;
  noCentre: string[]; leftToChild: string[]; notFound: string[]; added: number; removed: number;
  /** Pincodes an admin changed by hand, left as they were. */
  keptManual: number;
}

/**
 * Loads (or reloads) one district into the library: state, regions, district, its pincodes and post offices.
 * Replaces that district's library rows only. Cities, zones, service pincodes and prices are never touched.
 */
export async function loadDistrict(db: Db, stateInput: string, districtInput: string, by: string, source: SourceName = 'snapshot'): Promise<LoadReport> {
  const d = resolveDistrict(stateInput, districtInput);
  const src = await districtPincodes(db, d, source);
  const { leftToChild, missingFromParent } = src;
  let pincodes = src.pincodes;
  if (!pincodes.length) throw fail(`No pincodes found for ${d.name}, ${d.stateName}.`);
  const stateId = slug(d.state), districtId = slug(`${d.state}-${d.name}`);
  await db.query('insert into geo_states (id, name) values ($1,$2) on conflict (id) do nothing', [stateId, d.stateName]);
  const regions = new Map<string, string>();
  for (const p of pincodes) for (const o of p.offices) if (o.region) regions.set(o.region, o.circle);
  for (const [name, circle] of regions)
    await db.query('insert into geo_regions (id, name, circle) values ($1,$2,$3) on conflict (id) do update set circle = coalesce(excluded.circle, geo_regions.circle)', [slug(name), name, circle || null]);
  const offices = pincodes.flatMap((p) => p.offices);
  await db.query(
    `insert into geo_districts (id, state_id, name, source_names, carved_from, pincode_count, office_count, source, loaded_at, loaded_by)
     values ($1,$2,$3,$4,$5,$6,$7,$8, now(), $9)
     on conflict (id) do update set source_names = excluded.source_names, carved_from = excluded.carved_from, pincode_count = excluded.pincode_count,
       office_count = excluded.office_count, source = excluded.source, loaded_at = now(), loaded_by = excluded.loaded_by`,
    [districtId, stateId, d.name, d.sourceNames, d.carved ? d.carved.from : [], pincodes.length, offices.length,
      source === 'datagov' ? 'data.gov.in API' : `India Post file ${SNAPSHOT_DATE}`, by]);
  const before = new Set((await db.query('select pincode from geo_pincodes where district_id = $1', [districtId])).rows.map((r) => r.pincode as string));
  // Rows an admin added, edited or moved are kept as they are; India Post's copy of those pincodes is not loaded over them.
  const manual = new Set((await db.query('select pincode from geo_pincodes where manual and (district_id = $1 or moved_from = $1)', [districtId])).rows.map((r) => r.pincode as string));
  pincodes = pincodes.filter((p) => !manual.has(p.pincode));
  await db.query('delete from geo_post_offices where district_id = $1', [districtId]);
  await db.query('delete from geo_pincodes where district_id = $1 and not manual', [districtId]);
  await db.query(
    `insert into geo_pincodes (pincode, district_id, area, region_id, division, lat, lng, offices, delivery, origin, note)
     select x.pincode, $1, x.area, nullif(x.region, ''), nullif(x.division, ''), x.lat, x.lng, x.offices, x.delivery, x.origin, x.note
       from unnest($2::text[], $3::text[], $4::text[], $5::text[], $6::float8[], $7::float8[], $8::int[], $9::bool[], $10::text[], $11::text[])
         as x(pincode, area, region, division, lat, lng, offices, delivery, origin, note)`,
    [districtId, pincodes.map((p) => p.pincode), pincodes.map((p) => p.area), pincodes.map((p) => (p.region ? slug(p.region) : '')), pincodes.map((p) => p.division),
      pincodes.map((p) => p.lat), pincodes.map((p) => p.lng), pincodes.map((p) => p.offices.length), pincodes.map((p) => p.delivery),
      pincodes.map((p) => p.origin), pincodes.map((p) => p.note ?? null)]);
  await db.query(
    `insert into geo_post_offices (pincode, name, district_id, kind, delivery, region_id, division, lat, lng)
     select x.pincode, x.name, $1, x.kind, x.delivery, nullif(x.region, ''), nullif(x.division, ''), x.lat, x.lng
       from unnest($2::text[], $3::text[], $4::text[], $5::bool[], $6::text[], $7::text[], $8::float8[], $9::float8[]) as x(pincode, name, kind, delivery, region, division, lat, lng)
     on conflict do nothing`,
    [districtId, offices.map((o) => o.pincode), offices.map((o) => o.office), offices.map((o) => o.type), offices.map((o) => o.delivery),
      offices.map((o) => (o.region ? slug(o.region) : '')), offices.map((o) => o.division), offices.map((o) => o.lat), offices.map((o) => o.lng)]);
  const total = (await db.query('select count(*)::int as n from geo_pincodes where district_id = $1', [districtId])).rows[0].n as number;
  await db.query('update geo_districts set pincode_count = $2 where id = $1', [districtId, total]);
  const now = new Set((await db.query('select pincode from geo_pincodes where district_id = $1', [districtId])).rows.map((r) => r.pincode as string));
  return {
    districtId, name: d.name, state: d.stateName, source, pincodes: total, offices: offices.length, keptManual: manual.size,
    inferred: pincodes.filter((p) => p.origin === 'inferred').length, noCentre: pincodes.filter((p) => p.lat === null).map((p) => p.pincode),
    leftToChild, notFound: missingFromParent, added: [...now].filter((p) => !before.has(p)).length, removed: [...before].filter((p) => !now.has(p)).length,
  };
}

export interface PincodeLookup {
  pincode: string; area: string; district: string; districtId: string; state: string; region: string | null; lat: number | null; lng: number | null;
  origin: string; offices: number; city: string | null; cityActive: boolean | null;
}
/** Exact lookup in the library. Several rows when a pincode sits in more than one district; the one linked to an active city first. */
export async function lookupPincode(db: Db, pincode: string): Promise<PincodeLookup[]> {
  const { rows } = await db.query(
    `select gp.pincode, gp.area, gp.lat, gp.lng, gp.origin, gp.offices, d.id as district_id, d.name as district, s.name as state, r.name as region,
            c.name as city, c.active as city_active
       from geo_pincodes gp join geo_districts d on d.id = gp.district_id join geo_states s on s.id = d.state_id
       left join geo_regions r on r.id = gp.region_id left join cities c on c.district_id = d.id
      where gp.pincode = $1 and gp.active order by c.active desc nulls last, gp.offices desc, d.name`, [String(pincode).trim()]);
  return rows.map((r) => ({
    pincode: r.pincode, area: r.area, district: r.district, districtId: r.district_id, state: r.state, region: r.region ?? null,
    lat: r.lat, lng: r.lng, origin: r.origin, offices: r.offices, city: r.city ?? null, cityActive: r.city_active ?? null,
  }));
}
