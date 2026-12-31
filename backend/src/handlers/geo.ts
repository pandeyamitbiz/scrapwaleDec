import { audit, tx } from '../db.js';
import { tidy } from './catalog.js';
import { h, need, paged, type Ctx, type Handler } from '../rpc.js';
import { getSecret } from '../secrets.js';
import { loadDistrict, lookupPincode, resolveDistrict, type LoadReport } from '../geo/library.js';
import { CARVED, NCR, displayName, titleCase } from '../geo/districts.js';
import { sourceDistricts, SNAPSHOT_DATE, type SourceName } from '../geo/source.js';

const VIEW = ['catalog.edit', 'pricing.edit', 'vendors.view'] as const;
const slug = (s: string) => s.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** Loads every NCR district one by one. One district failing does not stop the others. */
export async function loadNcr(ctx: Pick<Ctx, 'db' | 'actor'>, source: SourceName = 'snapshot') {
  const out: (LoadReport | { name: string; state: string; error: string })[] = [];
  for (const { state, districts } of NCR) for (const d of districts) {
    await ctx.db.query('savepoint geo_one');
    try { out.push(await loadDistrict(ctx.db, state, d, ctx.actor, source)); await ctx.db.query('release savepoint geo_one'); }
    catch (e) { await ctx.db.query('rollback to savepoint geo_one'); out.push({ name: d, state, error: (e as Error).message }); }
  }
  return out;
}

/** Loads the NCR districts when the library is empty (first start after the migration). Returns a short summary, or null when it had rows already. */
export async function seedGeoIfEmpty() {
  return tx(async (db) => {
    await db.query('select pg_advisory_xact_lock(424242)');
    if ((await db.query('select 1 from geo_districts limit 1')).rowCount) return null;
    const r = await loadNcr({ db, actor: 'system (first start)' });
    const ok = r.filter((x) => !('error' in x)) as LoadReport[];
    await audit(db, 'system', 'Pincode library loaded', `NCR on first start: ${ok.length} districts, ${ok.reduce((s, x) => s + x.pincodes, 0)} pincodes`);
    return { districts: ok.length, pincodes: ok.reduce((s, x) => s + x.pincodes, 0), failed: r.filter((x) => 'error' in x).map((x) => x.name) };
  });
}

async function cityFor(ctx: Ctx, districtId: string) {
  return (await ctx.db.query('select id, name, active from cities where district_id = $1', [districtId])).rows[0] as { id: string; name: string; active: boolean } | undefined;
}

export const geo: Record<string, Handler> = {
  /** Where the library reads from, and whether the live data.gov.in API can be used. */
  'geo.status': h([...VIEW], async (ctx) => {
    const n = (await ctx.db.query('select count(*)::int as d, coalesce(sum(pincode_count), 0)::int as p from geo_districts')).rows[0];
    return { snapshotDate: SNAPSHOT_DATE, apiKeySet: !!((await getSecret(ctx.db, 'data_gov_in_key')) || process.env.DATA_GOV_IN_API_KEY), districts: n.d, pincodes: n.p };
  }),
  /** States in the India Post list, for the State picker. */
  'geo.sourceStates': h([...VIEW], async () => [...sourceDistricts().keys()].sort().map((s) => ({ name: titleCase(s) }))),
  /** Districts of one state, for the District picker: India Post's districts plus the new ones we build from their parents. */
  'geo.sourceDistricts': h([...VIEW], async (ctx, state: string) => {
    const s = [...sourceDistricts().keys()].find((x) => x.toLowerCase() === String(state ?? '').toLowerCase());
    need(s, 'Pick a state.');
    const names = [...(sourceDistricts().get(s!) ?? []).map(displayName), ...CARVED.filter((c) => c.state === s).map((c) => c.name)].sort();
    const loaded = (await ctx.db.query(
      `select d.id, d.name, c.name as city from geo_districts d left join cities c on c.district_id = d.id where d.state_id = $1`, [slug(s!)])).rows;
    return names.map((name) => {
      const l = loaded.find((r) => r.name === name);
      return { name, carved: CARVED.some((c) => c.state === s && c.name === name), districtId: l?.id ?? null, city: l?.city ?? null };
    });
  }),
  /** Loaded districts, a page at a time. Filters: state. */
  'geo.districts': h([...VIEW], (ctx, p) => paged(ctx, {
    select: `d.*, s.name as state, c.id as city_id, c.name as city, c.active as city_active,
             (select count(*) from geo_pincodes gp where gp.district_id = d.id and gp.origin = 'inferred')::int as inferred,
             (select string_agg(distinct r.name, ', ') from geo_pincodes gp join geo_regions r on r.id = gp.region_id where gp.district_id = d.id) as regions`,
    from: 'geo_districts d join geo_states s on s.id = d.state_id left join cities c on c.district_id = d.id',
    search: ['d.name', 's.name', 'c.name'], filters: { state: 's.name' },
    sorts: { name: 'd.name', state: 's.name', pincodes: 'd.pincode_count', loadedAt: 'd.loaded_at' }, defaultSort: 's.name, d.name',
    map: (rows) => rows.map((r) => ({
      id: r.id, name: r.name, state: r.state, regions: r.regions ?? '', pincodes: r.pincode_count, offices: r.office_count, inferred: r.inferred,
      carvedFrom: r.carved_from, source: r.source, loadedAt: r.loaded_at ? new Date(r.loaded_at).toISOString() : null, loadedBy: r.loaded_by,
      city: r.city_id ? { id: r.city_id, name: r.city, active: r.city_active } : null,
    })),
  }, p)),
  /** Library pincodes, a page at a time. Search: pincode, area, district, state. Filters: state, districtId, origin, active, manual ('true' / 'false'). */
  'geo.pincodes': h([...VIEW], (ctx, p) => paged(ctx, {
    select: `gp.*, (select string_agg(od.name, ', ' order by od.name) from geo_pincodes og join geo_districts od on od.id = og.district_id where og.pincode = gp.pincode and og.district_id <> gp.district_id and og.active) as also_in, d.name as district, s.name as state, r.name as region, z.zone_id, z.zone_name, c.name as city`,
    from: `geo_pincodes gp join geo_districts d on d.id = gp.district_id join geo_states s on s.id = d.state_id left join geo_regions r on r.id = gp.region_id
           left join cities c on c.district_id = d.id
           left join lateral (select p.zone_id, zz.name as zone_name from pincodes p join zones zz on zz.id = p.zone_id where p.pincode = gp.pincode) z on true`,
    search: ['gp.pincode', 'gp.area', 'd.name', 's.name'], filters: { state: 's.name', districtId: 'gp.district_id', origin: 'gp.origin', active: 'gp.active::text', manual: 'gp.manual::text' },
    sorts: { pincode: 'gp.pincode', area: 'gp.area', district: 'd.name', state: 's.name' }, defaultSort: 's.name, d.name, gp.pincode',
    map: (rows) => rows.map((r) => ({
      id: `${r.pincode}|${r.district_id}`, pincode: r.pincode, area: r.area, district: r.district, districtId: r.district_id, state: r.state, region: r.region ?? '', alsoIn: r.also_in ?? null,
      division: r.division ?? '', lat: r.lat, lng: r.lng, offices: r.offices, delivery: r.delivery, origin: r.origin, note: r.note ?? '',
      active: r.active, manual: r.manual, movedFrom: r.moved_from ?? null, updatedBy: r.updated_by ?? null, updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : null,
      city: r.city ?? null, zoneId: r.zone_id ?? null, zoneName: r.zone_name ?? null,
    })),
  }, p)),
  /** Post offices of one pincode. */
  'geo.offices': h([...VIEW], async (ctx, pincode: string) =>
    (await ctx.db.query(`select o.*, d.name as district from geo_post_offices o join geo_districts d on d.id = o.district_id where o.pincode = $1 order by o.kind, o.name`, [String(pincode)])).rows
      .map((r) => ({ name: r.name, kind: r.kind, delivery: r.delivery, district: r.district, lat: r.lat, lng: r.lng }))),
  /** Exact library lookup for one pincode: area, district, state, and which city it belongs to. */
  'geo.lookup': h([...VIEW, 'orders.view'], async (ctx, pincode: string) => {
    need(/^[1-9][0-9]{5}$/.test(String(pincode ?? '').trim()), 'A pincode has 6 digits.');
    return lookupPincode(ctx.db, String(pincode).trim());
  }),
  /** Load or reload one district (State > District). Replaces only that district's library rows. */
  'geo.loadDistrict': h('catalog.edit', async (ctx, state: string, district: string, source: SourceName = 'snapshot') => {
    need(['snapshot', 'datagov'].includes(source), 'Pick where to load from.');
    const r = await loadDistrict(ctx.db, state, district, ctx.actor, source);
    await audit(ctx.db, ctx.actor, 'Pincode library loaded', `${r.name}, ${r.state}: ${r.pincodes} pincodes (${r.added} new, ${r.removed} gone) from ${source}`);
    return r;
  }),
  /** Load all 27 NCR districts. */
  'geo.loadNcr': h('catalog.edit', async (ctx, source: SourceName = 'snapshot') => {
    const r = await loadNcr(ctx, source);
    await audit(ctx.db, ctx.actor, 'Pincode library loaded', `NCR: ${r.filter((x) => !('error' in x)).length} districts, ${r.reduce((s, x) => s + ('pincodes' in x ? x.pincodes : 0), 0)} pincodes`);
    return r;
  }),
  /**
   * New city = a district. Matches State > District to India Post, loads its pincodes into the library when needed,
   * and adds the city linked to it. An existing city with the same name and no district is linked instead.
   */
  'geo.addCity': h('catalog.edit', async (ctx, c: { state: string; district: string; name?: string; active: boolean }) => {
    const d = resolveDistrict(c.state, c.district);
    const districtId = slug(`${d.state}-${d.name}`);
    let report: LoadReport | null = null;
    if (!(await ctx.db.query('select 1 from geo_districts where id = $1', [districtId])).rowCount) report = await loadDistrict(ctx.db, c.state, c.district, ctx.actor);
    const taken = await cityFor(ctx, districtId);
    need(!taken, `${d.name} is already the city ${taken?.name}.`);
    const name = tidy(c.name) || d.name;
    const same = (await ctx.db.query('select id, district_id from cities where lower(name) = lower($1)', [name])).rows[0];
    need(!same || !same.district_id, `The city ${name} is already linked to another district.`);
    if (same) await ctx.db.query('update cities set district_id = $2, active = $3 where id = $1', [same.id, districtId, !!c.active]);
    else await ctx.db.query('insert into cities (id, name, active, district_id) values ($1,$2,$3,$4)', [slug(name), name, !!c.active, districtId]);
    await audit(ctx.db, ctx.actor, same ? 'City linked to district' : 'City added', `${name} = ${d.name}, ${d.stateName} (${c.active ? 'Active' : 'Inactive'})`);
    return { cityId: same?.id ?? slug(name), name, districtId, report };
  }),
  /** Link an existing city to a library district, or unlink it (null). The district must be loaded. */
  'geo.linkCity': h('catalog.edit', async (ctx, cityId: string, districtId: string | null) => {
    const city = (await ctx.db.query('select * from cities where id = $1', [cityId])).rows[0];
    need(city, 'Pick a city.');
    if (districtId) {
      const d = (await ctx.db.query('select name from geo_districts where id = $1', [districtId])).rows[0];
      need(d, 'Load that district into the library first.');
      const other = await cityFor(ctx, districtId);
      need(!other || other.id === cityId, `${d.name} is already the city ${other?.name}.`);
    }
    await ctx.db.query('update cities set district_id = $2 where id = $1', [cityId, districtId]);
    await audit(ctx.db, ctx.actor, districtId ? 'City linked to district' : 'City unlinked from district', `${city.name}${districtId ? ` = ${districtId}` : ''}`);
  }),
  /**
   * Add a pincode to the library by hand, or edit one: area, centre, Active or Inactive, note, and its district.
   * `from` is the district the pincode is in now (left out for a new one). Moving it to another district keeps it out of
   * the old district when India Post data is loaded again. Every hand change is kept on reload. Nothing is ever deleted.
   */
  'geo.savePincode': h('catalog.edit', async (ctx, p: { pincode: string; districtId: string; area: string; lat: number | null; lng: number | null; active: boolean; note?: string }, from?: string) => {
    const pin = String(p?.pincode ?? '').trim();
    need(/^[1-9][0-9]{5}$/.test(pin), 'A pincode has 6 digits.');
    const area = String(p.area ?? '').trim(); need(area.length >= 2 && area.length <= 80, 'Give the area a name.');
    const hasPoint = p.lat !== null && p.lat !== undefined && p.lng !== null && p.lng !== undefined;
    need(!hasPoint || (Number.isFinite(p.lat) && p.lat! >= 6 && p.lat! <= 38 && Number.isFinite(p.lng) && p.lng! >= 68 && p.lng! <= 98), 'Centre must be a real latitude and longitude in India, or left empty.');
    const to = (await ctx.db.query('select d.*, s.name as state from geo_districts d join geo_states s on s.id = d.state_id where d.id = $1', [p.districtId])).rows[0];
    need(to, 'Pick a district that is loaded in the library.');
    const note = String(p.note ?? '').trim().slice(0, 300) || null;
    let was: any = null;
    if (from) {
      was = (await ctx.db.query('select gp.*, d.name as district from geo_pincodes gp join geo_districts d on d.id = gp.district_id where gp.pincode = $1 and gp.district_id = $2', [pin, from])).rows[0];
      need(was, `Pincode ${pin} is not in that district.`);
    }
    if (!was || p.districtId !== from) need(!(await ctx.db.query('select 1 from geo_pincodes where pincode = $1 and district_id = $2', [pin, p.districtId])).rowCount, `Pincode ${pin} is already in ${to.name}.`);
    const lat = hasPoint ? Number(p.lat) : null, lng = hasPoint ? Number(p.lng) : null;
    if (!was) {
      await ctx.db.query(
        `insert into geo_pincodes (pincode, district_id, area, lat, lng, active, note, origin, manual, updated_by) values ($1,$2,$3,$4,$5,$6,$7,'manual',true,$8)`,
        [pin, p.districtId, area, lat, lng, !!p.active, note, ctx.actor]);
      await audit(ctx.db, ctx.actor, 'Library pincode added', `${pin} ${area}, ${to.name} (${p.active ? 'Active' : 'Inactive'})`);
    } else {
      const moved = p.districtId !== from;
      // Moving back to the district it first came from clears the mark.
      const movedFrom = moved ? (was.moved_from === p.districtId ? null : was.moved_from ?? from) : was.moved_from;
      await ctx.db.query(
        `update geo_pincodes set district_id = $3, area = $4, lat = $5, lng = $6, active = $7, note = $8, moved_from = $9, manual = true, updated_by = $10, updated_at = now()
          where pincode = $1 and district_id = $2`, [pin, from, p.districtId, area, lat, lng, !!p.active, note, movedFrom, ctx.actor]);
      const changes = [
        moved && `district ${was.district} to ${to.name}`, was.area !== area && `area "${was.area}" to "${area}"`,
        (was.lat !== lat || was.lng !== lng) && `centre ${was.lat ?? '-'},${was.lng ?? '-'} to ${lat ?? '-'},${lng ?? '-'}`,
        (was.note ?? null) !== note && 'note changed',
      ].filter(Boolean);
      if (changes.length) await audit(ctx.db, ctx.actor, 'Library pincode edited', `${pin}: ${changes.join('; ')}`);
      if (was.active !== !!p.active) await audit(ctx.db, ctx.actor, `Library pincode ${p.active ? 'activated' : 'deactivated'}`, `${pin} ${area}, ${to.name}`);
    }
    for (const d of new Set([p.districtId, from].filter(Boolean)))
      await ctx.db.query('update geo_districts set pincode_count = (select count(*) from geo_pincodes where district_id = $1) where id = $1', [d]);
    // A zone pincode in a city that is not this district's city now needs a look by hand.
    const zoneRow = (await ctx.db.query('select p.city, z.name as zone from pincodes p join zones z on z.id = p.zone_id where p.pincode = $1', [pin])).rows[0];
    const city = (await ctx.db.query('select name from cities where district_id = $1', [p.districtId])).rows[0]?.name ?? null;
    const warning = zoneRow && zoneRow.city !== city ? `Pincode ${pin} is still in zone ${zoneRow.zone} of ${zoneRow.city}. Move it on the Pincodes and zones page if it should change city.` : null;
    return { warning };
  }),
  /** Cities with the district they stand for. */
  'geo.cities': h([...VIEW], async (ctx) =>
    (await ctx.db.query(
      `select c.*, d.name as district, s.name as state, d.pincode_count from cities c left join geo_districts d on d.id = c.district_id
         left join geo_states s on s.id = d.state_id order by c.name`)).rows
      .map((r) => ({ id: r.id, name: r.name, active: r.active, districtId: r.district_id ?? null, district: r.district ?? null, state: r.state ?? null, pincodes: r.pincode_count ?? 0 }))),
  /**
   * Zones are built strictly from library pincodes. Adds pincodes to a zone: each must be a library pincode of the
   * zone's city district. Area and centre come from the library. A pincode in another zone of the city moves here.
   */
  'zones.addPincodes': h('pricing.edit', async (ctx, zoneId: string, pins: string[]) => {
    const zone = (await ctx.db.query('select z.*, c.district_id from zones z join cities c on c.name = z.city where z.id = $1', [zoneId])).rows[0];
    need(zone, 'Pick a zone.');
    need(zone.district_id, `Link ${zone.city} to its district first (Cities page), so its pincodes come from the library.`);
    const list = [...new Set((pins ?? []).map((p) => String(p).trim()))];
    need(list.length > 0 && list.length <= 500, 'Pick between 1 and 500 pincodes.');
    const lib = new Map((await ctx.db.query('select * from geo_pincodes where district_id = $1 and pincode = any($2) and active', [zone.district_id, list])).rows.map((r) => [r.pincode, r]));
    const bad = list.filter((p) => !lib.has(p));
    need(!bad.length, `Not active pincodes of ${zone.city} in the library: ${bad.slice(0, 10).join(', ')}${bad.length > 10 ? ` and ${bad.length - 10} more` : ''}.`);
    // India Post has no points for a few pincodes. They get the middle of the district until an admin sets a centre by hand.
    const mid = (await ctx.db.query('select avg(lat) as lat, avg(lng) as lng from geo_pincodes where district_id = $1 and lat is not null', [zone.district_id])).rows[0];
    const out = { added: 0, moved: 0, same: 0, movedFrom: [] as string[], approxCentre: [] as string[] };
    for (const p of list) {
      const g = lib.get(p)!;
      const was = (await ctx.db.query('select zone_id, city from pincodes where pincode = $1', [p])).rows[0];
      need(!was || was.city === zone.city, `Pincode ${p} is already in ${was?.city}.`);
      if (was?.zone_id === zoneId) { out.same++; continue; }
      const approx = g.lat === null || g.lng === null;
      if (approx && !was) out.approxCentre.push(p);
      await ctx.db.query(
        `insert into pincodes (pincode, city, area, lat, lng, zone_id, active) values ($1,$2,$3,$4,$5,$6,true)
         on conflict (pincode) do update set zone_id = excluded.zone_id`, [p, zone.city, g.area, approx ? Number(mid.lat) : g.lat, approx ? Number(mid.lng) : g.lng, zoneId]);
      if (was) { out.moved++; out.movedFrom.push(`${p} from ${was.zone_id}`); } else out.added++;
    }
    await audit(ctx.db, ctx.actor, 'Pincodes added to zone', `${zone.city} / ${zone.name}: ${out.added} added, ${out.moved} moved${out.moved ? ` (${out.movedFrom.join(', ')})` : ''}${out.approxCentre.length ? `; district centre used for ${out.approxCentre.join(', ')}` : ''}`);
    return out;
  }),
};
