import { audit, bad, notFound } from '../db.js';
import { h, paged, need, type Ctx, type Handler } from '../rpc.js';
import { loadVendors, pincodeFromRow } from '../views.js';
import { radiusKm, setting, vendorsInRange } from '../matching.js';
import type { Category, Zone, ZoneResolution } from '../../../admin-crm/src/data/types.js';

const UNITS = ['kg', 'ton', 'pc', 'nos', 'pair', 'set', 'dozen', 'm', 'ft', 'l'];
const key = (s: string, z: string, seg: string) => `${s}|${z}|${seg}`;
/** New price after a percent change. Rounded to 50 paise (the step prices use), never below 50. */
export const applyPercent = (paise: number, percent: number) => Math.max(50, Math.round((paise * (1 + percent / 100)) / 50) * 50);

export async function setCell(ctx: Ctx, sub: string, zone: string, seg: string, paise: number, how: string, note?: string) {
  const old = (await ctx.db.query('select paise from prices where subtype_id=$1 and zone_id=$2 and segment=$3', [sub, zone, seg])).rows[0]?.paise as number | undefined;
  await ctx.db.query(
    `insert into prices (subtype_id, zone_id, segment, paise) values ($1,$2,$3,$4) on conflict (subtype_id, zone_id, segment) do update set paise = excluded.paise`, [sub, zone, seg, paise]);
  await ctx.db.query('insert into price_history (key, by, from_paise, to_paise, how, note) values ($1,$2,$3,$4,$5,$6)', [key(sub, zone, seg), ctx.actor, old ?? null, paise, how, note ?? null]);
  return old;
}
const slug = (s: string) => s.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** One spelling: no double or outer spaces, so "New  Delhi" and "New Delhi" are the same name. */
export const tidy = (s: string | undefined) => (s ?? '').trim().replace(/\s+/g, ' ');

/** Stops a delete while vendors have their shop there or a pickup there is still open. `vendorWhere` is on vendors v, `orderWhere` on orders. */
async function needFree(ctx: Ctx, what: string, vendorWhere: string | null, orderWhere: string | null, args: any[]) {
  if (vendorWhere) {
    const vs = (await ctx.db.query(`select v.shop from vendors v where ${vendorWhere} order by v.shop`, args)).rows.map((r) => r.shop as string);
    need(!vs.length, `${what} cannot be deleted: ${vs.length === 1 ? 'a vendor has a shop' : `${vs.length} vendors have their shop`} there (${vs.slice(0, 3).join(', ')}${vs.length > 3 ? ', ...' : ''}). Change the shop pincode of ${vs.length === 1 ? 'that vendor' : 'those vendors'} first, or switch it to Inactive.`);
  }
  if (orderWhere) {
    const os = (await ctx.db.query(`select id from orders where ${orderWhere} and status not in ('Completed','Cancelled') order by created_at`, args)).rows.map((r) => r.id as string);
    need(!os.length, `${what} cannot be deleted: ${os.length} ${os.length === 1 ? 'pickup is' : 'pickups are'} still open there (${os.slice(0, 3).join(', ')}${os.length > 3 ? ', ...' : ''}). Finish or cancel ${os.length === 1 ? 'it' : 'them'} first, or switch it to Inactive.`);
  }
}
/** Deletes zone pincodes and takes them off vendors' lists. Returns how many. */
async function dropPincodes(ctx: Ctx, where: string, args: any[]): Promise<number> {
  await ctx.db.query(`delete from vendor_service_pincodes where pincode in (select pincode from pincodes where ${where})`, args);
  return (await ctx.db.query(`delete from pincodes where ${where}`, args)).rowCount ?? 0;
}

async function zoneList(ctx: Ctx): Promise<Zone[]> {
  const { rows } = await ctx.db.query('select z.*, (select count(*) from pincodes p where p.zone_id = z.id)::int as n from zones z order by z.city, z.name');
  return rows.map((r) => ({ id: r.id, city: r.city, name: r.name, active: r.active, pincodeCount: r.n }));
}

export const catalog: Record<string, Handler> = {
  'catalog.categories': h(['catalog.edit', 'pricing.edit', 'vendors.kyc'], async (ctx): Promise<Category[]> => {
    const cs = (await ctx.db.query('select * from categories order by sort')).rows, ss = (await ctx.db.query('select * from subtypes order by sort')).rows;
    return cs.map((c) => ({ id: c.id, name: c.name, active: c.active, subtypes: ss.filter((s) => s.category_id === c.id).map((s) => ({ id: s.id, name: s.name, active: s.active, unit: s.unit })) }));
  }),
  'catalog.prices': h('pricing.edit', async (ctx) => {
    const out: Record<string, number> = {};
    for (const r of (await ctx.db.query('select * from prices')).rows) out[key(r.subtype_id, r.zone_id, r.segment)] = r.paise;
    return out;
  }),
  'catalog.setPrice': h('pricing.edit', async (ctx, k: string, paise: number) => {
    const [sub, zone, seg] = String(k).split('|');
    need(Number.isInteger(paise) && paise > 0, 'Price must be more than 0.');
    need(['Household', 'Industry'].includes(seg), 'Pick a segment.');
    need((await ctx.db.query('select 1 from subtypes where id=$1', [sub])).rowCount && (await ctx.db.query('select 1 from zones where id=$1', [zone])).rowCount, 'Pick a scrap item and a zone.');
    const old = await setCell(ctx, sub, zone, seg, paise, 'Edited by hand');
    await audit(ctx.db, ctx.actor, 'Price changed', `${sub} ${zone} ${seg} ${old ?? 'none'} to ${paise}`);
  }),
  'catalog.copyPrices': h('pricing.edit', async (ctx, from: { zoneId: string; segment: string }, to: { zoneId: string; segment: string }, overwrite: boolean) => {
    need(!(from.zoneId === to.zoneId && from.segment === to.segment), 'Pick a different zone or segment to copy to.');
    need((await ctx.db.query('select count(*)::int n from zones where id = any($1)', [[from.zoneId, to.zoneId]])).rows[0].n === 2, 'Pick a zone.');
    const out = { added: 0, updated: 0, skipped: 0 };
    const src = (await ctx.db.query('select subtype_id, paise from prices where zone_id=$1 and segment=$2', [from.zoneId, from.segment])).rows;
    for (const r of src) {
      const old = (await ctx.db.query('select paise from prices where subtype_id=$1 and zone_id=$2 and segment=$3', [r.subtype_id, to.zoneId, to.segment])).rows[0]?.paise;
      if (old === r.paise || (old !== undefined && !overwrite)) { out.skipped++; continue; }
      await setCell(ctx, r.subtype_id, to.zoneId, to.segment, r.paise, `Copied from ${from.zoneId} ${from.segment}`);
      if (old === undefined) out.added++; else out.updated++;
    }
    await audit(ctx.db, ctx.actor, 'Prices copied', `${from.zoneId} ${from.segment} to ${to.zoneId} ${to.segment}: ${out.added} added, ${out.updated} changed, ${out.skipped} left as they were${overwrite ? '' : ' (kept existing)'}`);
    return out;
  }),
  'catalog.bulkChange': h('pricing.edit', async (ctx, keys: string[], percent: number, note: string) => {
    need(Number.isFinite(percent) && percent !== 0 && percent >= -90 && percent <= 500, 'Percent must be between -90 and 500, and not 0.');
    let changed = 0;
    for (const k of keys ?? []) {
      const [sub, zone, seg] = k.split('|');
      const old = (await ctx.db.query('select paise from prices where subtype_id=$1 and zone_id=$2 and segment=$3', [sub, zone, seg])).rows[0]?.paise;
      if (old === undefined) continue;
      const next = applyPercent(old, percent);
      if (next === old) continue;
      await setCell(ctx, sub, zone, seg, next, `Bulk ${percent > 0 ? '+' : ''}${percent}%`, note?.trim() || undefined);
      changed++;
    }
    await audit(ctx.db, ctx.actor, 'Prices changed in bulk', `${percent > 0 ? '+' : ''}${percent}% on ${changed} prices${note?.trim() ? `: ${note.trim()}` : ''}`);
    return { changed };
  }),
  'catalog.priceHistory': h('pricing.edit', async (ctx, k: string) =>
    (await ctx.db.query('select * from price_history where key = $1 order by id desc', [k])).rows.map((r) => ({
      key: r.key, at: new Date(r.at).toISOString(), by: r.by, fromPaise: r.from_paise ?? undefined, toPaise: r.to_paise, how: r.how, note: r.note ?? undefined }))),
  /** What vendors in a zone say they pay, from their own stored price lists. Per `${subtypeId}|${zoneId}`. */
  'catalog.vendorQuotes': h('pricing.edit', async (ctx) => {
    const { rows } = await ctx.db.query(
      `select pl.subtype_id, p.zone_id, round(avg(pl.paise))::int as avg, count(distinct pl.vendor_id)::int as n
         from vendor_price_list pl join vendor_service_pincodes sp on sp.vendor_id = pl.vendor_id join pincodes p on p.pincode = sp.pincode
        group by pl.subtype_id, p.zone_id`);
    return Object.fromEntries(rows.map((r) => [`${r.subtype_id}|${r.zone_id}`, { avgPaise: r.avg, vendors: r.n }]));
  }),
  'catalog.allCities': h(['catalog.edit', 'pricing.edit', 'vendors.view', 'orders.view'], async (ctx) =>
    (await ctx.db.query(
      `select c.*, d.name as district, s.name as state, d.pincode_count from cities c left join geo_districts d on d.id = c.district_id
         left join geo_states s on s.id = d.state_id order by c.name`)).rows
      .map((c) => ({ id: c.id, name: c.name, active: c.active, districtId: c.district_id ?? null, district: c.district ?? null, state: c.state ?? null, pincodes: c.pincode_count ?? 0 }))),
  'catalog.saveCategory': h('catalog.edit', async (ctx, c: { id: string; name: string; active?: boolean }) => {
    const name = c.name?.trim(); need(name, 'Give the category a name.');
    need(!(await ctx.db.query('select 1 from categories where id <> $1 and lower(name) = lower($2)', [c.id, name])).rowCount, 'A category with this name exists.');
    const was = (await ctx.db.query('select active from categories where id = $1', [c.id])).rows[0] as { active: boolean } | undefined; const had = !!was;
    if (had) await ctx.db.query('update categories set name = $2, active = $3 where id = $1', [c.id, name, c.active ?? true]);
    else await ctx.db.query('insert into categories (id, name, active) values ($1,$2,$3)', [c.id, name, c.active ?? true]);
    await audit(ctx.db, ctx.actor, had ? 'Category edited' : 'Category added', name);
    await auditStatus(ctx, 'Category', name, was?.active, c.active ?? true);
  }),
  'catalog.saveSubtype': h('catalog.edit', async (ctx, catId: string, s: { id: string; name: string; active?: boolean; unit?: string }) => {
    const cat = (await ctx.db.query('select * from categories where id = $1', [catId])).rows[0]; if (!cat) throw notFound(catId);
    const name = s.name?.trim(); need(name, 'Give the item a name.');
    need(!(await ctx.db.query('select 1 from subtypes where category_id = $1 and id <> $2 and lower(name) = lower($3)', [catId, s.id, name])).rowCount, 'This item already exists in the category.');
    const unit = s.unit ?? 'kg'; need(UNITS.includes(unit), 'Pick a unit from the list.');
    const was = (await ctx.db.query('select active from subtypes where id = $1', [s.id])).rows[0] as { active: boolean } | undefined; const had = !!was;
    if (had) await ctx.db.query('update subtypes set name = $2, active = $3, unit = $4 where id = $1', [s.id, name, s.active ?? true, unit]);
    else await ctx.db.query('insert into subtypes (id, category_id, name, unit, active) values ($1,$2,$3,$4,$5)', [s.id, catId, name, unit, s.active ?? true]);
    await audit(ctx.db, ctx.actor, had ? 'Scrap item edited' : 'Scrap item added', `${cat.name} / ${name}`);
    await auditStatus(ctx, 'Scrap item', `${cat.name} / ${name}`, was?.active, s.active ?? true);
  }),
  'catalog.saveCity': h('catalog.edit', async (ctx, c: { id: string; name: string; active: boolean }) => {
    const name = tidy(c.name); need(name, 'Give the city a name.');
    need(!(await ctx.db.query('select 1 from cities where id <> $1 and lower(name) = lower($2)', [c.id, name])).rowCount, 'This city already exists.');
    const was = (await ctx.db.query('select name, active from cities where id = $1', [c.id])).rows[0] as { name: string; active: boolean } | undefined; const had = !!was;
    if (had) {
      await ctx.db.query('update cities set name = $2, active = $3 where id = $1', [c.id, name, c.active]);
      // Zones and pincodes follow a new name by themselves. These hold it as text, and matching compares it.
      if (was!.name !== name) for (const t of ['vendors', 'customers', 'customer_addresses', 'orders', 'leads']) await ctx.db.query(`update ${t} set city = $2 where city = $1`, [was!.name, name]);
    }
    else await ctx.db.query('insert into cities (id, name, active) values ($1,$2,$3)', [c.id, name, c.active]);
    await audit(ctx.db, ctx.actor, had ? 'City edited' : 'City added', name);
    await auditStatus(ctx, 'City', name, was?.active, c.active);
  }),

  /**
   * Delete a city with its zones, pincodes and prices. Refused while a vendor has a shop there or a pickup is still open.
   * Finished orders, customers and saved addresses keep the city's name as text. The India Post library is not touched.
   */
  'catalog.deleteCity': h('catalog.edit', async (ctx, id: string) => {
    const city = (await ctx.db.query('select * from cities where id = $1 for update', [id])).rows[0];
    if (!city) throw notFound(id);
    await needFree(ctx, city.name, 'v.city = $1', 'city = $1', [city.name]);
    const pins = await dropPincodes(ctx, 'city = $1', [city.name]);
    await ctx.db.query('delete from prices where zone_id in (select id from zones where city = $1)', [city.name]);
    const zones = (await ctx.db.query('delete from zones where city = $1', [city.name])).rowCount;
    await ctx.db.query('delete from cities where id = $1', [id]);
    await audit(ctx.db, ctx.actor, 'City deleted', `${city.name}${zones || pins ? `, with ${zones} zones and ${pins} pincodes` : ''}`);
  }),

  // ---- zones (price groups) and pincodes (the service unit) ----
  'zones.list': h(['pricing.edit', 'vendors.view'], (ctx) => zoneList(ctx)),
  'zones.save': h('pricing.edit', async (ctx, z: Zone, copyFrom?: string) => {
    const name = tidy(z.name); need(name, 'Give the zone a name.');
    need((await ctx.db.query('select 1 from cities where name = $1', [z.city])).rowCount, 'Pick a city.');
    need(!(await ctx.db.query('select 1 from zones where id <> $1 and city = $2 and lower(name) = lower($3)', [z.id, z.city, name])).rowCount, 'This city already has a zone with that name.');
    const was = (await ctx.db.query('select city, active from zones where id = $1', [z.id])).rows[0] as { city: string; active: boolean } | undefined; const had = !!was;
    need(!was || was.city === z.city, `This zone belongs to ${was?.city}. A zone cannot move to another city: make a new one there.`);
    if (had) await ctx.db.query('update zones set city = $2, name = $3, active = $4 where id = $1', [z.id, z.city, name, z.active]);
    else {
      await ctx.db.query('insert into zones (id, city, name, active) values ($1,$2,$3,$4)', [z.id, z.city, name, z.active]);
      if (copyFrom) for (const r of (await ctx.db.query('select subtype_id, segment, paise from prices where zone_id = $1', [copyFrom])).rows)
        await setCell(ctx, r.subtype_id, z.id, r.segment, r.paise, `Copied from ${copyFrom} (new zone)`);
    }
    await audit(ctx.db, ctx.actor, had ? 'Zone edited' : 'Zone added', `${z.city} / ${name}${copyFrom ? `, prices copied from ${copyFrom}` : ''}`);
    await auditStatus(ctx, 'Zone', `${z.city} / ${name}`, was?.active, z.active);
  }),
  /** Delete a zone and its prices. Its pincodes move to another zone of the city (`moveTo`), or are deleted with it. */
  'zones.delete': h('pricing.edit', async (ctx, id: string, moveTo?: string | null) => {
    const zone = (await ctx.db.query('select * from zones where id = $1 for update', [id])).rows[0];
    if (!zone) throw notFound(id);
    let pins = 0;
    if (moveTo) {
      const to = (await ctx.db.query('select city from zones where id = $1 and id <> $2', [moveTo, id])).rows[0];
      need(to && to.city === zone.city, `Pick another zone of ${zone.city}.`);
      await needFree(ctx, zone.name, null, 'zone_id = $1', [id]);
      pins = (await ctx.db.query('update pincodes set zone_id = $2 where zone_id = $1', [id, moveTo])).rowCount ?? 0;
    } else {
      await needFree(ctx, zone.name, 'v.pincode in (select pincode from pincodes where zone_id = $1)', 'zone_id = $1', [id]);
      pins = await dropPincodes(ctx, 'zone_id = $1', [id]);
    }
    await ctx.db.query('delete from prices where zone_id = $1', [id]);
    await ctx.db.query('delete from zones where id = $1', [id]);
    await audit(ctx.db, ctx.actor, 'Zone deleted', `${zone.city} / ${zone.name}: ${pins} pincodes ${moveTo ? `moved to ${moveTo}` : 'deleted with it'}`);
  }),
  /** Delete a pincode from its zone. It stays in the India Post library, so it can be added again, and its city still takes orders from it. */
  'pincodes.delete': h('pricing.edit', async (ctx, pincode: string) => {
    const p = (await ctx.db.query('select * from pincodes where pincode = $1 for update', [String(pincode)])).rows[0];
    if (!p) throw notFound(pincode);
    await needFree(ctx, `Pincode ${p.pincode}`, 'v.pincode = $1', null, [p.pincode]);
    await dropPincodes(ctx, 'pincode = $1', [p.pincode]);
    await audit(ctx.db, ctx.actor, 'Pincode deleted', `${p.pincode} ${p.area}, ${p.city}`);
  }),
  'pincodes.list': h(['pricing.edit', 'vendors.view'], (ctx, p) => paged(ctx, {
    select: '*', from: 'pincodes', search: ['pincode', 'area'], filters: { city: 'city', zoneId: 'zone_id', active: 'active' },
    sorts: { pincode: 'pincode', area: 'area', city: 'city' }, defaultSort: 'city, pincode', map: (rows) => rows.map(pincodeFromRow),
  }, p)),
  'pincodes.save': h('pricing.edit', async (ctx, p: { pincode: string; city: string; area: string; lat: number; lng: number; zoneId: string; active: boolean }, isNew?: boolean) => {
    if (isNew) {
      const has = (await ctx.db.query('select p.city, z.name from pincodes p join zones z on z.id = p.zone_id where p.pincode = $1', [p.pincode])).rows[0];
      need(!has, `Pincode ${p.pincode} is already in ${has?.city} / ${has?.name}. A pincode can be in one zone only: edit that one.`);
    }
    const was = (await ctx.db.query('select active from pincodes where pincode = $1', [p.pincode])).rows[0] as { active: boolean } | undefined;
    await savePincode(ctx, p);
    await audit(ctx.db, ctx.actor, 'Pincode saved', `${p.pincode} ${p.area}, ${p.city}`);
    await auditStatus(ctx, 'Pincode', `${p.pincode} ${p.area}`, was?.active, p.active);
  }),
  /** CSV with a header: pincode,city,area,lat,lng,zone. `zone` is the zone name inside that city. Nothing is saved if any row is wrong. */
  'pincodes.importCsv': h('pricing.edit', async (ctx, csv: string, dryRun: boolean) => {
    const lines = String(csv ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    need(lines.length >= 2, 'The file needs a header row and at least one pincode.');
    const head = lines[0].toLowerCase().split(',').map((x) => x.trim());
    for (const c of ['pincode', 'city', 'area', 'lat', 'lng', 'zone']) need(head.includes(c), `Missing column: ${c}.`);
    const errors: string[] = []; let added = 0, updated = 0;
    const parsed = lines.slice(1).map((l, i) => {
      const cells = l.split(',').map((x) => x.trim()); const row = Object.fromEntries(head.map((c, k) => [c, cells[k] ?? '']));
      return { n: i + 2, row };
    });
    const seen = new Set<string>();
    await ctx.db.query('savepoint imp');
    for (const { n, row } of parsed) {
      try {
        const zone = (await ctx.db.query('select id from zones where city = $1 and lower(name) = lower($2)', [row.city, row.zone])).rows[0];
        need(zone, `no zone "${row.zone}" in ${row.city}`);
        const existed = (await ctx.db.query('select city from pincodes where pincode = $1', [row.pincode])).rows[0];
        need(!seen.has(row.pincode), `pincode ${row.pincode} is in the file twice`); seen.add(row.pincode);
        need(!existed || existed.city === row.city, `pincode ${row.pincode} is already in ${existed?.city}`);
        await savePincode(ctx, { pincode: row.pincode, city: row.city, area: row.area, lat: Number(row.lat), lng: Number(row.lng), zoneId: zone.id, active: true });
        if (existed) updated++; else added++;
      } catch (e) { errors.push(`Row ${n}: ${(e as Error).message}`); }
    }
    if (errors.length || dryRun) { await ctx.db.query('rollback to savepoint imp'); return { added: errors.length ? 0 : added, updated: errors.length ? 0 : updated, errors, saved: false }; }
    await audit(ctx.db, ctx.actor, 'Pincodes imported', `${added} added, ${updated} changed`);
    return { added, updated, errors, saved: true };
  }),
  /** Try a pincode: its zone, and which vendors are in range of its centre and could take an order now, nearest first. */
  'pincodes.resolve': h(['pricing.edit', 'orders.view'], async (ctx, pincode: string): Promise<ZoneResolution> => {
    const row = (await ctx.db.query('select * from pincodes where pincode = $1', [String(pincode).trim()])).rows[0];
    const holdMin = await setting(ctx.db, 'price_hold_min', 30);
    if (!row) return { why: `Pincode ${pincode} is not in any zone. An order from here goes to an admin.`, holdMin, vendors: [] };
    const zone = (await zoneList(ctx)).find((z) => z.id === row.zone_id);
    const near = await vendorsInRange(ctx.db, row, { maxKm: await radiusKm(ctx.db) });
    const vs = await loadVendors(ctx.db, 'v.id = any($1)', [near.map((n) => n.id)]);
    const why = !row.active ? `Pincode ${row.pincode} is switched off.` : !zone?.active ? `Zone ${zone?.name} is switched off.` : `Pincode ${row.pincode} (${row.area}) is in zone ${zone?.name}.`;
    return { pincode: pincodeFromRow(row), zone, why, holdMin, vendors: near.map((n) => ({ vendor: vs.find((v) => v.id === n.id)!, km: Math.round(n.km * 10) / 10 })) };
  }),
};

/** Writes one audit line when something is switched on or off, so status changes are easy to find in the log. */
async function auditStatus(ctx: Ctx, kind: string, label: string, was: boolean | undefined, now: boolean) {
  if (was === undefined || was === now) return;
  await audit(ctx.db, ctx.actor, `${kind} ${now ? 'activated' : 'deactivated'}`, label);
}
async function savePincode(ctx: Ctx, p: { pincode: string; city: string; area: string; lat: number; lng: number; zoneId: string; active: boolean }) {
  need(/^[1-9][0-9]{5}$/.test(String(p.pincode)), 'A pincode is 6 digits.');
  need(p.area?.trim(), 'Give the area a name.');
  need(Number.isFinite(p.lat) && p.lat >= 6 && p.lat <= 38 && Number.isFinite(p.lng) && p.lng >= 68 && p.lng <= 98, 'Centre must be a real latitude and longitude in India.');
  const z = (await ctx.db.query('select city from zones where id = $1', [p.zoneId])).rows[0];
  need(z, 'Pick a zone.'); need(z.city === p.city, `Zone ${p.zoneId} belongs to ${z?.city}, not ${p.city}.`);
  const cur = (await ctx.db.query('select city from pincodes where pincode = $1', [p.pincode])).rows[0];
  if (cur && cur.city !== p.city) {
    await needFree(ctx, `Pincode ${p.pincode}`, 'v.pincode = $1', null, [p.pincode]).catch((e) => { throw bad((e as Error).message.replace('be deleted', `move to ${p.city}`).replace(', or switch it to Inactive', '')); });
    // Vendors of the old city cannot serve it any more: one vendor, one city.
    await ctx.db.query('delete from vendor_service_pincodes sp using vendors v where v.id = sp.vendor_id and sp.pincode = $1 and v.city <> $2', [p.pincode, p.city]);
  }
  // A city linked to a library district takes only that district's India Post pincodes. Rows saved before the link keep working.
  const district = (await ctx.db.query('select c.district_id, d.name from cities c join geo_districts d on d.id = c.district_id where c.name = $1', [p.city])).rows[0];
  if (district) {
    const inLib = (await ctx.db.query('select 1 from geo_pincodes where pincode = $1 and district_id = $2 and active', [p.pincode, district.district_id])).rowCount;
    const existed = (await ctx.db.query('select 1 from pincodes where pincode = $1 and city = $2', [p.pincode, p.city])).rowCount;
    if (!inLib && !existed) {
      const elsewhere = (await ctx.db.query('select d.name from geo_pincodes gp join geo_districts d on d.id = gp.district_id where gp.pincode = $1', [p.pincode])).rows.map((r) => r.name);
      throw bad(`Pincode ${p.pincode} is not in ${district.name} district by India Post${elsewhere.length ? `; it is in ${elsewhere.join(', ')}` : ''}.`);
    }
  }
  await ctx.db.query(
    `insert into pincodes (pincode, city, area, lat, lng, zone_id, active) values ($1,$2,$3,$4,$5,$6,$7)
     on conflict (pincode) do update set city=excluded.city, area=excluded.area, lat=excluded.lat, lng=excluded.lng, zone_id=excluded.zone_id, active=excluded.active`,
    [p.pincode, p.city, p.area.trim(), p.lat, p.lng, p.zoneId, p.active]);
}
export { slug, bad };
