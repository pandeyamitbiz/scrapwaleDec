// Price matrix and vendor rates, built to scale to hundreds of cities and zones: pick a city, then a zone, then work on that one zone.
// Nothing here loads every price at once; each call reads one page of cities or zones, or the items of one zone.
import { audit } from '../db.js';
import { h, paged, need, type Ctx, type Handler } from '../rpc.js';
import { applyPercent, setCell } from './catalog.js';

const SEGMENTS = ['Household', 'Industry'];
/** Active items in active categories: the ones a customer can book. */
const ACTIVE_ITEMS = `select s.id from subtypes s join categories c on c.id = s.category_id where s.active and c.active`;
const activeItemCount = async (ctx: Ctx) => Number((await ctx.db.query(`select count(*) n from (${ACTIVE_ITEMS}) i`)).rows[0].n);

/** Price cells of one scope, for the percent change preview and apply. */
async function scopeRows(ctx: Ctx, sc: { kind: string; zoneId?: string; city?: string; segment?: string; categoryId?: string }) {
  need(['zone', 'city', 'all'].includes(sc?.kind), 'Pick which prices to change.');
  need(sc.segment === 'both' || SEGMENTS.includes(sc.segment ?? ''), 'Pick a segment.');
  const params: unknown[] = [], where = [`s.id in (${ACTIVE_ITEMS})`];
  if (sc.kind === 'zone') { need(sc.zoneId, 'Pick a zone.'); params.push(sc.zoneId); where.push(`pr.zone_id = $${params.length}`); }
  if (sc.kind === 'city') { need(sc.city, 'Pick a city.'); params.push(sc.city); where.push(`z.city = $${params.length}`); }
  if (sc.segment !== 'both') { params.push(sc.segment); where.push(`pr.segment = $${params.length}`); }
  if (sc.categoryId) { params.push(sc.categoryId); where.push(`s.category_id = $${params.length}`); }
  return (await ctx.db.query(
    `select pr.subtype_id, pr.zone_id, pr.segment, pr.paise, z.name as zone, z.city, s.name as item
       from prices pr join zones z on z.id = pr.zone_id join subtypes s on s.id = pr.subtype_id where ${where.join(' and ')} order by z.city, z.name, s.sort`, params)).rows;
}

export const prices: Record<string, Handler> = {
  /** Page of cities with how many price cells are still empty. Missing = zones that are on x items x 2 segments, minus prices set. */
  'prices.cities': h('pricing.edit', async (ctx, p) => {
    const items = await activeItemCount(ctx);
    const where = p.filters?.missing === 'yes' ? [`t.priced < t.active_zones * 2 * ${items}`] : [];
    const out = await paged(ctx, {
      select: '*', from: `(select c.id, c.name, c.active,
          (select count(*) from zones z where z.city = c.name)::int as zones,
          (select count(*) from zones z where z.city = c.name and z.active)::int as active_zones,
          (select count(*) from prices pr join zones z on z.id = pr.zone_id where z.city = c.name and z.active and pr.subtype_id in (${ACTIVE_ITEMS}))::int as priced
         from cities c) t`,
      where, search: ['t.name'], sorts: { name: 't.name', zones: 't.zones' }, defaultSort: 't.name',
      map: (rows) => rows.map((r) => ({ id: r.id as string, name: r.name as string, active: r.active as boolean, zones: r.zones as number, activeZones: r.active_zones as number,
        missing: Math.max(0, r.active_zones * 2 * items - r.priced) as number })),
    }, p);
    return { ...out, items };
  }),
  'prices.zones': h('pricing.edit', async (ctx, city: string, p) => {
    const items = await activeItemCount(ctx);
    const where = p.filters?.missing === 'yes' ? [`(t.hh < ${items} or t.ind < ${items})`] : [];
    const count = (seg: string) => `(select count(*) from prices pr where pr.zone_id = z.id and pr.segment = '${seg}' and pr.subtype_id in (${ACTIVE_ITEMS}))::int`;
    const out = await paged(ctx, {
      select: '*', from: `(select z.id, z.name, z.city, z.active, (select count(*) from pincodes x where x.zone_id = z.id)::int as pins, ${count('Household')} as hh, ${count('Industry')} as ind
         from zones z where z.city = $1) t`,
      params: [city], where, search: ['t.name'], sorts: { name: 't.name', pins: 't.pins' }, defaultSort: 't.name',
      map: (rows) => rows.map((r) => ({ id: r.id as string, name: r.name as string, city: r.city as string, active: r.active as boolean, pincodes: r.pins as number,
        householdSet: r.hh as number, industrySet: r.ind as number })),
    }, p);
    return { ...out, items };
  }),
  /** Everything the price screen of one zone needs: our prices and what vendors there quote. Keyed by item id. */
  'prices.zone': h('pricing.edit', async (ctx, zoneId: string, segment: string) => {
    need(SEGMENTS.includes(segment), 'Pick a segment.');
    const zone = (await ctx.db.query('select id, city, name, active from zones where id = $1', [zoneId])).rows[0];
    need(zone, 'Zone not found.');
    const own = (await ctx.db.query('select subtype_id, paise from prices where zone_id = $1 and segment = $2', [zoneId, segment])).rows;
    const q = (await ctx.db.query(
      `select pl.subtype_id, round(avg(pl.paise))::int as avg, min(pl.paise)::int as lo, max(pl.paise)::int as hi, count(distinct pl.vendor_id)::int as n
         from vendor_price_list pl where pl.vendor_id in (select sp.vendor_id from vendor_service_pincodes sp join pincodes p on p.pincode = sp.pincode where p.zone_id = $1) group by pl.subtype_id`, [zoneId])).rows;
    return {
      zone: { id: zone.id, city: zone.city, name: zone.name, active: zone.active },
      prices: Object.fromEntries(own.map((r) => [r.subtype_id, r.paise])),
      quotes: Object.fromEntries(q.map((r) => [r.subtype_id, { avgPaise: r.avg, minPaise: r.lo, maxPaise: r.hi, vendors: r.n }])),
    };
  }),
  /** Zones of a city, ids and names only, for pickers (copy from / to). */
  'prices.zoneNames': h('pricing.edit', async (ctx, city: string) =>
    (await ctx.db.query('select id, name, active from zones where city = $1 order by name', [city])).rows.map((r) => ({ id: r.id as string, name: r.name as string, active: r.active as boolean }))),
  'prices.copyPreview': h('pricing.edit', async (ctx, from: { zoneId: string; segment: string }, to: { zoneId: string; segment: string }, overwrite: boolean) => {
    need(!(from.zoneId === to.zoneId && from.segment === to.segment), 'Pick a different zone or segment to copy to.');
    const r = (await ctx.db.query(
      `select count(*) filter (where t.paise is null)::int as add, count(*) filter (where t.paise is not null and t.paise <> f.paise and $5)::int as change,
              count(*) filter (where t.paise is not null and (t.paise = f.paise or not $5))::int as keep
         from prices f left join prices t on t.subtype_id = f.subtype_id and t.zone_id = $3 and t.segment = $4 where f.zone_id = $1 and f.segment = $2`,
      [from.zoneId, from.segment, to.zoneId, to.segment, !!overwrite])).rows[0];
    return r as { add: number; change: number; keep: number };
  }),
  'prices.bulkPreview': h('pricing.edit', async (ctx, sc, percent: number) => {
    need(Number.isFinite(percent) && percent !== 0 && percent >= -90 && percent <= 500, 'Percent must be between -90 and 500, and not 0.');
    const changing = (await scopeRows(ctx, sc)).map((r) => ({ ...r, next: applyPercent(r.paise, percent) })).filter((r) => r.next !== r.paise);
    return { count: changing.length, zones: new Set(changing.map((r) => r.zone_id)).size,
      sample: changing.slice(0, 40).map((r) => ({ zone: r.zone, city: r.city, item: r.item, segment: r.segment, nowPaise: r.paise, nextPaise: r.next })) };
  }),
  'prices.bulkApply': h('pricing.edit', async (ctx, sc, percent: number, note: string) => {
    need(Number.isFinite(percent) && percent !== 0 && percent >= -90 && percent <= 500, 'Percent must be between -90 and 500, and not 0.');
    let changed = 0;
    for (const r of await scopeRows(ctx, sc)) {
      const next = applyPercent(r.paise, percent);
      if (next === r.paise) continue;
      await setCell(ctx, r.subtype_id, r.zone_id, r.segment, next, `Bulk ${percent > 0 ? '+' : ''}${percent}%`, note?.trim() || undefined);
      changed++;
    }
    const where = sc.kind === 'zone' ? `zone ${sc.zoneId}` : sc.kind === 'city' ? `city ${sc.city}` : 'every zone';
    await audit(ctx.db, ctx.actor, 'Prices changed in bulk', `${percent > 0 ? '+' : ''}${percent}% on ${changed} prices, ${where}, ${sc.segment}${note?.trim() ? `: ${note.trim()}` : ''}`);
    return { changed };
  }),

  // ---- vendor rates: what vendors say they pay, grouped by the zones their service pincodes fall in ----
  'vrates.cities': h(['pricing.edit', 'vendors.view'], (ctx, p) => paged(ctx, {
    select: '*', from: `(select c.id, c.name,
        (select count(distinct sp.vendor_id) from vendor_service_pincodes sp join pincodes x on x.pincode = sp.pincode where x.city = c.name)::int as vendors,
        (select count(distinct pl.vendor_id) from vendor_price_list pl join vendor_service_pincodes sp on sp.vendor_id = pl.vendor_id join pincodes x on x.pincode = sp.pincode where x.city = c.name)::int as with_rates
       from cities c) t`,
    where: p.filters?.has === 'yes' ? ['t.vendors > 0'] : [], search: ['t.name'], sorts: { name: 't.name', vendors: 't.vendors' }, defaultSort: 't.name',
    map: (rows) => rows.map((r) => ({ id: r.id as string, name: r.name as string, vendors: r.vendors as number, withRates: r.with_rates as number })),
  }, p)),
  'vrates.zones': h(['pricing.edit', 'vendors.view'], (ctx, city: string, p) => paged(ctx, {
    select: '*', from: `(select z.id, z.name, z.city,
        (select count(distinct sp.vendor_id) from vendor_service_pincodes sp join pincodes x on x.pincode = sp.pincode where x.zone_id = z.id)::int as vendors,
        (select count(distinct pl.vendor_id) from vendor_price_list pl join vendor_service_pincodes sp on sp.vendor_id = pl.vendor_id join pincodes x on x.pincode = sp.pincode where x.zone_id = z.id)::int as with_rates
       from zones z where z.city = $1) t`,
    params: [city], where: p.filters?.has === 'yes' ? ['t.vendors > 0'] : [], search: ['t.name'], sorts: { name: 't.name', vendors: 't.vendors' }, defaultSort: 't.name',
    map: (rows) => rows.map((r) => ({ id: r.id as string, name: r.name as string, city: r.city as string, vendors: r.vendors as number, withRates: r.with_rates as number })),
  }, p)),
  /** The vendor rate per item in one zone (average, lowest, highest, how many vendors) next to our price. */
  'vrates.zone': h(['pricing.edit', 'vendors.view'], async (ctx, zoneId: string, segment: string) => {
    need(SEGMENTS.includes(segment), 'Pick a segment.');
    const zone = (await ctx.db.query('select id, city, name from zones where id = $1', [zoneId])).rows[0];
    need(zone, 'Zone not found.');
    const rows = (await ctx.db.query(
      `select pl.subtype_id, round(avg(pl.paise))::int as avg, min(pl.paise)::int as lo, max(pl.paise)::int as hi, count(distinct pl.vendor_id)::int as n, max(pr.paise)::int as ours
         from vendor_price_list pl left join prices pr on pr.subtype_id = pl.subtype_id and pr.zone_id = $1 and pr.segment = $2
        where pl.vendor_id in (select sp.vendor_id from vendor_service_pincodes sp join pincodes p on p.pincode = sp.pincode where p.zone_id = $1) group by pl.subtype_id`, [zoneId, segment])).rows;
    const ours = (await ctx.db.query('select subtype_id, paise from prices where zone_id = $1 and segment = $2', [zoneId, segment])).rows;
    return { zone, ours: Object.fromEntries(ours.map((r) => [r.subtype_id, r.paise])),
      rates: Object.fromEntries(rows.map((r) => [r.subtype_id, { avgPaise: r.avg, minPaise: r.lo, maxPaise: r.hi, vendors: r.n }])) };
  }),
  /** Every vendor in a zone with their price per item, for a side by side table. `rates[subtypeId][vendorId]` = paise. */
  'vrates.compare': h(['pricing.edit', 'vendors.view'], async (ctx, zoneId: string, segment: string) => {
    need(SEGMENTS.includes(segment), 'Pick a segment.');
    const zone = (await ctx.db.query('select id, city, name from zones where id = $1', [zoneId])).rows[0];
    need(zone, 'Zone not found.');
    const inZone = `exists (select 1 from vendor_service_pincodes sp join pincodes x on x.pincode = sp.pincode where sp.vendor_id = v.id and x.zone_id = $1) and $2 = any(v.segments)`;
    const total = (await ctx.db.query(`select count(*)::int as n from vendors v where ${inZone} and exists (select 1 from vendor_price_list pl where pl.vendor_id = v.id)`, [zoneId, segment])).rows[0].n as number;
    const vs = (await ctx.db.query(
      `select v.id, v.shop, v.owner, v.kyc, v.sub, v.rating, (select count(*)::int from vendor_price_list pl where pl.vendor_id = v.id) as items
         from vendors v where ${inZone} and exists (select 1 from vendor_price_list pl where pl.vendor_id = v.id) order by v.rating desc, v.id limit 40`, [zoneId, segment])).rows;
    const ours = (await ctx.db.query('select subtype_id, paise from prices where zone_id = $1 and segment = $2', [zoneId, segment])).rows;
    const rows = (await ctx.db.query('select vendor_id, subtype_id, paise from vendor_price_list where vendor_id = any($1)', [vs.map((v) => v.id)])).rows;
    const rates: Record<string, Record<string, number>> = {};
    for (const r of rows) (rates[r.subtype_id] ??= {})[r.vendor_id] = r.paise;
    return { zone, ours: Object.fromEntries(ours.map((r) => [r.subtype_id, r.paise])), total,
      vendors: vs.map((v) => ({ id: v.id, shop: v.shop, owner: v.owner, kyc: v.kyc, sub: v.sub, rating: Number(v.rating), items: v.items })), rates };
  }),
  /** Which vendors quote one item in one zone, and at what rate. */
  'vrates.item': h(['pricing.edit', 'vendors.view'], (ctx, zoneId: string, subtypeId: string, p) => paged(ctx, {
    select: '*', from: `(select v.id, v.shop, v.owner, v.phone, v.kyc, v.sub, pl.paise, pl.updated_at from vendor_price_list pl join vendors v on v.id = pl.vendor_id
        where pl.subtype_id = $1 and exists (select 1 from vendor_service_pincodes sp join pincodes x on x.pincode = sp.pincode where sp.vendor_id = v.id and x.zone_id = $2)) t`,
    params: [subtypeId, zoneId], search: ['t.shop', 't.owner', 't.id'], sorts: { paise: 't.paise', shop: 't.shop' }, defaultSort: 't.paise desc, t.id',
    map: (rows) => rows.map((r) => ({ id: r.id as string, shop: r.shop as string, owner: r.owner as string, phone: r.phone as string, kyc: r.kyc as string, sub: r.sub as string,
      paise: r.paise as number, updatedAt: new Date(r.updated_at).toISOString() })),
  }, p)),
};
