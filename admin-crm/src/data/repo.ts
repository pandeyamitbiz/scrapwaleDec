import * as m from './mock';
import type {
  AuditEntry, Category, City, NotificationTemplate, Role, Customer, Dashboard, Deletion, FeePlan, Health, Lead, ListParams, Order,
  OrderStatus, Page, Payment, PriceMatrix, Rating, Settings, Staff, Vendor, Zone, ZoneResolution,
} from './types';
import { assignZone, km, nearestHubs } from './zones';

/**
 * The CRM talks only to this interface. Today it is backed by in-memory mock data;
 * later a generated HTTP client for api.thescrapwale.com replaces `mockRepo` without touching pages.
 */
export interface Repo {
  login(email: string, password: string): Promise<{ needsTotp: true }>;
  verifyTotp(email: string, code: string): Promise<Staff>;
  dashboard(): Promise<Dashboard>;
  orders: {
    list(p: ListParams): Promise<Page<Order>>;
    get(id: string): Promise<Order>;
    eligibleVendors(id: string): Promise<Vendor[]>;
    dispatch(id: string, vendorId: string, actor: string): Promise<void>;
    /** Admin sets per-kg rates (paise, one per item in order) on an order that has no zone price. Only before a vendor is assigned. */
    setRates(id: string, ratesPaise: number[], note: string, actor: string): Promise<void>;
    cancel(id: string, reason: string, actor: string): Promise<void>;
    resolveDispute(id: string, outcome: 'Accept vendor weights' | 'Accept customer claim', note: string, actor: string): Promise<void>;
  };
  vendors: {
    list(p: ListParams): Promise<Page<Vendor>>;
    get(id: string): Promise<Vendor>;
    decideKyc(id: string, decision: 'Approved' | 'Rejected', reason: string, actor: string): Promise<void>;
    setSuspended(id: string, suspended: boolean, actor: string): Promise<void>;
    /** Ask for a short-lived link to one KYC file. Every call is written to the audit log. */
    openDoc(vendorId: string, docId: string, actor: string): Promise<{ url: string; mime: string; expiresAt: string }>;
  };
  ratings: {
    list(p: ListParams): Promise<Page<Rating>>;
    /** keep = dismiss a report; hide-comment = stars stay, words hidden; remove = stars and words out; restore = back to visible. */
    moderate(id: string, action: 'keep' | 'hide-comment' | 'remove' | 'restore', note: string, actor: string): Promise<void>;
  };
  customers: { list(p: ListParams): Promise<Page<Customer>> };
  catalog: {
    categories(): Promise<Category[]>;
    prices(): Promise<PriceMatrix>;
    setPrice(key: string, paise: number, actor: string): Promise<void>;
    /** What vendors told us they pay, per `${subtypeId}|${zoneId}`. For our records only. */
    vendorQuotes(): Promise<Record<string, { avgPaise: number; vendors: number }>>;
    cities(): string[];
    allCities(): Promise<City[]>;
    saveCategory(c: { id: string; name: string; active?: boolean }, actor: string): Promise<void>;
    saveSubtype(catId: string, s: { id: string; name: string; active?: boolean }, actor: string): Promise<void>;
    saveCity(c: City, actor: string): Promise<void>;
  };
  zones: {
    list(): Promise<Zone[]>;
    save(z: Zone, actor: string, copyPricesFrom?: string): Promise<void>;
    /** Try a pickup pin: which zone, why, and which hubs could take it. */
    resolve(lat: number, lng: number): Promise<ZoneResolution>;
  };
  templates: { list(): Promise<NotificationTemplate[]>; save(t: NotificationTemplate, actor: string): Promise<void> };
  roles: { list(): Promise<Role[]>; save(r: Role, actor: string): Promise<void>; remove(id: string, actor: string): Promise<void> };
  plans: { list(): Promise<FeePlan[]>; save(p: FeePlan, actor: string): Promise<void> };
  payments: { list(p: ListParams): Promise<Page<Payment>>; refund(id: string, reason: string, actor: string): Promise<void> };
  leads: { list(p: ListParams): Promise<Page<Lead>>; setStatus(id: string, s: Lead['status']): Promise<void> };
  deletions: { list(p: ListParams): Promise<Page<Deletion>>; advance(id: string, actor: string): Promise<void> };
  audit: { list(p: ListParams): Promise<Page<AuditEntry>> };
  health(): Promise<Health>;
  settings: { get(): Promise<Settings>; save(s: Settings, actor: string): Promise<void> };
}

const delay = <T,>(v: T, ms = 120) => new Promise<T>((r) => setTimeout(() => r(v), ms));

function listFrom<T extends object>(all: T[], p: ListParams, searchKeys: (keyof T)[], filterKeys: (keyof T)[] = []): Page<T> {
  let rows = all;
  if (p.q) {
    const q = p.q.toLowerCase();
    rows = rows.filter((r) => searchKeys.some((k) => String(r[k] ?? '').toLowerCase().includes(q)));
  }
  for (const k of filterKeys) {
    const v = p.filters?.[k as string];
    if (v) rows = rows.filter((r) => String(r[k]) === v);
  }
  if (p.sort) {
    const { key, dir } = p.sort;
    rows = [...rows].sort((a, b) => {
      const x = (a as Record<string, unknown>)[key], y = (b as Record<string, unknown>)[key];
      const c = typeof x === 'number' && typeof y === 'number' ? x - y : String(x ?? '').localeCompare(String(y ?? ''));
      return dir === 'asc' ? c : -c;
    });
  }
  const start = (p.page - 1) * p.pageSize;
  return { rows: rows.slice(start, start + p.pageSize), total: rows.length };
}

let evSeq = 100000;
const nowIso = () => new Date().toISOString();
function log(actor: string, action: string, target: string) {
  m.audit.unshift({ id: m.audit.length + 1, at: nowIso(), actor, action, target });
}
function addEvent(o: Order, type: string, actor: string, note?: string) {
  o.events.push({ id: ++evSeq, type, actor, at: nowIso(), note });
}
const find = <T extends { id: string }>(a: T[], id: string): T => {
  const r = a.find((x) => x.id === id);
  if (!r) throw new Error(`Not found: ${id}`);
  return r;
};

export const mockRepo: Repo = {
  async login(email, password) {
    const s = m.staff.find((x) => x.email === email.trim().toLowerCase());
    if (!s || password !== m.MOCK_PASSWORD) throw new Error('Email or password is wrong.');
    return delay({ needsTotp: true as const });
  },
  async verifyTotp(email, code) {
    const s = m.staff.find((x) => x.email === email.trim().toLowerCase());
    if (!s || code !== m.MOCK_TOTP) throw new Error('That code is not right. Try again.');
    const role = m.roles.find((r) => r.name === s.role);
    return delay({ ...s, permissions: role ? [...role.permissions] : s.permissions });
  },
  async dashboard() {
    const today = m.orders.filter((o) => m.mockNow - +new Date(o.createdAt) < 86400000);
    const count = (s: OrderStatus) => today.filter((o) => o.status === s).length;
    const days = ['Fri', 'Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu'];
    return delay({
      today: { orders: today.length, completed: count('Completed'), searching: count('Searching'), noVendor: count('NoVendorFound') },
      kycPending: m.vendors.filter((v) => v.kyc === 'Pending').length,
      disputes: m.orders.filter((o) => o.status === 'Disputed').length,
      needsAdmin: m.orders.filter((o) => o.handledBy === 'Admin' && ['Searching', 'NoVendorFound', 'Scheduled'].includes(o.status)).length,
      ratingReports: m.ratings.filter((r) => r.report && r.status === 'Visible').length,
      onlineVendors: m.vendors.filter((v) => v.online).length,
      expiringSubs: m.vendors.filter((v) => v.sub === 'Grace' || v.sub === 'Expired').length,
      weekOrders: days.map((day, i) => ({ day, orders: 14 + ((i * 7) % 11), completed: 9 + ((i * 5) % 8) })),
      recent: m.orders.slice(0, 6),
    });
  },
  orders: {
    list: (p) => delay(listFrom(m.orders, p, ['id', 'customer', 'vendor', 'phone', 'area'], ['status', 'segment', 'city'])),
    get: (id) => delay(find(m.orders, id)),
    async eligibleVendors(id) {
      const o = find(m.orders, id);
      return delay(m.vendors.filter((v) => v.kyc === 'Approved' && (v.sub === 'Active' || v.sub === 'Trial') && v.segments.includes(o.segment) && v.city === o.city)
        .sort((a, b) => km(a, o) - km(b, o)));
    },
    async dispatch(id, vendorId, actor) {
      const o = find(m.orders, id), v = find(m.vendors, vendorId);
      if (!['Searching', 'NoVendorFound', 'Scheduled'].includes(o.status)) throw new Error('This order already has a vendor.');
      o.status = 'Assigned'; o.vendorId = v.id; o.vendor = v.shop;
      addEvent(o, `Manual dispatch to ${v.shop}`, actor);
      log(actor, 'Manual dispatch', `${o.id} to ${v.id}`);
      return delay(undefined);
    },
    async setRates(id, rates, note, actor) {
      const o = find(m.orders, id);
      if (o.handledBy !== 'Admin') throw new Error('This order already has zone prices.');
      if (!['Searching', 'NoVendorFound', 'Scheduled'].includes(o.status)) throw new Error('Rates are locked once a vendor has the order.');
      if (rates.length !== o.items.length || rates.some((r) => !Number.isInteger(r) || r <= 0)) throw new Error('Every item needs a rate more than 0.');
      if (!note.trim()) throw new Error('Write how the rate was agreed, for example "agreed by phone".');
      o.items.forEach((it, i) => { it.ratePaise = rates[i]; });
      o.estimatePaise = o.items.reduce((a, x) => a + x.estKg * x.ratePaise, 0);
      addEvent(o, 'Rates set by admin (outside zones)', actor, note);
      log(actor, 'Order rates set by hand', `${o.id}: ${note}`);
      return delay(undefined);
    },
    async cancel(id, reason, actor) {
      const o = find(m.orders, id);
      if (['Completed', 'Cancelled'].includes(o.status)) throw new Error('This order is already closed.');
      o.status = 'Cancelled'; addEvent(o, 'Cancelled by admin', actor, reason);
      log(actor, 'Order cancelled', `${o.id}: ${reason}`);
      return delay(undefined);
    },
    async resolveDispute(id, outcome, note, actor) {
      const o = find(m.orders, id);
      if (o.status !== 'Disputed') throw new Error('This order is not under review.');
      o.status = 'Completed'; addEvent(o, `Dispute resolved: ${outcome}`, actor, note);
      log(actor, 'Dispute resolved', `${o.id}: ${outcome}`);
      return delay(undefined);
    },
  },
  vendors: {
    list: (p) => delay(listFrom(m.vendors, p, ['id', 'shop', 'owner', 'phone'], ['kyc', 'sub', 'city'])),
    get: (id) => delay(find(m.vendors, id)),
    async decideKyc(id, decision, reason, actor) {
      const v = find(m.vendors, id);
      if (decision === 'Rejected' && !reason.trim()) throw new Error('Give a reason so the vendor knows what to fix.');
      v.kyc = decision; v.kycReason = decision === 'Rejected' ? reason : undefined;
      log(actor, `KYC ${decision.toLowerCase()}`, id);
      return delay(undefined);
    },
    async setSuspended(id, suspended, actor) {
      const v = find(m.vendors, id);
      v.online = false; v.sub = suspended ? 'Expired' : 'Active';
      log(actor, suspended ? 'Vendor suspended' : 'Vendor reinstated', id);
      return delay(undefined);
    },
    async openDoc(vendorId, docId, actor) {
      const v = find(m.vendors, vendorId);
      const d = v.kycDocs.find((x) => x.id === docId);
      if (!d) throw new Error('That file is not on this vendor.');
      log(actor, 'KYC file viewed', `${v.id} ${d.kind}`);
      return delay({ url: m.placeholderDoc(v, d, actor), mime: 'image/svg+xml', expiresAt: new Date(Date.now() + 5 * 60000).toISOString() }, 200);
    },
  },
  ratings: {
    list(p) {
      const f = p.filters ?? {};
      let rows = m.ratings;
      if (f.report === 'Waiting for a decision') rows = rows.filter((r) => r.report && r.status === 'Visible');
      return delay(listFrom(rows, p, ['orderId', 'fromName', 'aboutName', 'comment'], ['status', 'direction', 'stars']));
    },
    async moderate(id, action, note, actor) {
      const r = find(m.ratings, id);
      if ((action === 'hide-comment' || action === 'remove') && !note.trim()) throw new Error('Write a reason. It is kept in the audit log.');
      if (action === 'keep') { r.report = undefined; }
      else {
        r.status = action === 'hide-comment' ? 'Comment hidden' : action === 'remove' ? 'Removed' : 'Visible';
        r.moderation = action === 'restore' ? undefined : { by: actor, at: nowIso(), note: note.trim() };
        if (action === 'restore') r.report = undefined;
      }
      m.recomputeVendorRating(r.vendorId);
      const label = { keep: 'Rating report dismissed', 'hide-comment': 'Rating comment hidden', remove: 'Rating removed', restore: 'Rating restored' }[action];
      log(actor, label, `${r.id} on ${r.orderId}${note.trim() ? `: ${note.trim()}` : ''}`);
      return delay(undefined);
    },
  },
  customers: { list: (p) => delay(listFrom(m.customers, p, ['id', 'name', 'phone'], ['segment', 'city', 'kyc', 'status'])) },
  catalog: {
    categories: () => delay(m.categories),
    prices: () => delay({ ...m.priceMatrix }),
    async setPrice(key, paise, actor) {
      if (!Number.isInteger(paise) || paise <= 0) throw new Error('Price must be more than 0.');
      const old = m.priceMatrix[key];
      m.priceMatrix[key] = paise;
      log(actor, 'Price changed', `${key.replaceAll('|', ' ')} ${old ?? 'none'} to ${paise}`);
      return delay(undefined, 40);
    },
    async vendorQuotes() {
      // Mock: a stable pretend average, a little under or over our price.
      const out: Record<string, { avgPaise: number; vendors: number }> = {};
      for (const [k, v] of Object.entries(m.priceMatrix)) {
        const [sub, zone, seg] = k.split('|');
        if (seg !== 'Household') continue;
        const h = [...k].reduce((a, c) => a + c.charCodeAt(0), 0);
        out[`${sub}|${zone}`] = { avgPaise: Math.round(v * (0.9 + (h % 15) / 100) / 50) * 50, vendors: 2 + (h % 5) };
      }
      return delay(out);
    },
    cities: () => m.cityList.filter((c) => c.active).map((c) => c.name),
    async saveCategory(c, actor) {
      const name = c.name.trim();
      if (!name) throw new Error('Give the category a name.');
      if (m.categories.some((x) => x.id !== c.id && x.name.toLowerCase() === name.toLowerCase())) throw new Error('A category with this name exists.');
      const i = m.categories.findIndex((x) => x.id === c.id);
      if (i >= 0) { m.categories[i].name = name; m.categories[i].active = c.active; } else m.categories.push({ ...c, name, subtypes: [], active: true });
      log(actor, i >= 0 ? 'Category edited' : 'Category added', name);
      return delay(undefined, 60);
    },
    async saveSubtype(catId, s, actor) {
      const cat = find(m.categories, catId);
      const name = s.name.trim();
      if (!name) throw new Error('Give the item a name.');
      if (cat.subtypes.some((x) => x.id !== s.id && x.name.toLowerCase() === name.toLowerCase())) throw new Error('This item already exists in the category.');
      const cur = cat.subtypes.find((x) => x.id === s.id);
      if (cur) { cur.name = name; cur.active = s.active; }
      else {
        cat.subtypes.push({ id: s.id, name, active: true });
      }
      log(actor, cur ? 'Scrap item edited' : 'Scrap item added', `${cat.name} / ${name}`);
      return delay(undefined, 60);
    },
    async saveCity(c, actor) {
      const name = c.name.trim();
      if (!name) throw new Error('Give the city a name.');
      if (m.cityList.some((x) => x.id !== c.id && x.name.toLowerCase() === name.toLowerCase())) throw new Error('This city already exists.');
      const i = m.cityList.findIndex((x) => x.id === c.id);
      if (i >= 0) m.cityList[i] = { ...c, name }; else m.cityList.push({ ...c, name });
      log(actor, i >= 0 ? 'City edited' : 'City added', name);
      return delay(undefined, 60);
    },
    allCities: () => delay([...m.cityList]),
  },
  zones: {
    list: () => delay(m.zones.map((z) => ({ ...z }))),
    async save(z, actor, copyFrom) {
      const name = z.name.trim();
      if (!name) throw new Error('Give the zone a name.');
      if (!m.cityList.some((c) => c.name === z.city)) throw new Error('Pick a city.');
      if (!(z.lat >= -90 && z.lat <= 90 && z.lng >= -180 && z.lng <= 180)) throw new Error('Centre must be a real latitude and longitude.');
      if (!(z.radiusKm >= 0.5 && z.radiusKm <= 50)) throw new Error('Radius must be between 0.5 and 50 km.');
      if (!Number.isInteger(z.priority) || z.priority < 1) throw new Error('Priority must be a whole number, 1 or more.');
      if (m.zones.some((x) => x.id !== z.id && x.city === z.city && x.name.toLowerCase() === name.toLowerCase())) throw new Error('This city already has a zone with that name.');
      const i = m.zones.findIndex((x) => x.id === z.id);
      if (i >= 0) m.zones[i] = { ...z, name };
      else {
        m.zones.push({ ...z, name });
        if (copyFrom) for (const [k, v] of Object.entries(m.priceMatrix)) {
          const [sub, zone, seg] = k.split('|');
          if (zone === copyFrom) m.priceMatrix[`${sub}|${z.id}|${seg}`] = v;
        }
      }
      log(actor, i >= 0 ? 'Zone edited' : 'Zone added', `${z.city} / ${name}, ${z.radiusKm} km${copyFrom ? `, prices copied from ${copyFrom}` : ''}`);
      return delay(undefined, 60);
    },
    async resolve(lat, lng) {
      const p = { lat, lng };
      const a = assignZone(m.zones, p);
      return delay({ ...a, holdMin: Number(m.settings.price_hold_min) || 30, hubs: nearestHubs(m.vendors, p).slice(0, 5) });
    },
  },
  templates: {
    list: () => delay(m.templates.map((t) => ({ ...t }))),
    async save(t, actor) {
      const cur = find(m.templates, t.id);
      for (const [lang, title, body] of [['English', t.titleEn, t.bodyEn], ['Hindi', t.titleHi, t.bodyHi]] as const) {
        if (!title.trim() || !body.trim()) throw new Error(`${lang} title and message are both needed.`);
        const used = [...(title + ' ' + body).matchAll(/\{(\w+)\}/g)].map((x) => x[1]);
        const bad = used.filter((v) => !cur.variables.includes(v));
        if (bad.length) throw new Error(`${lang} text uses {${bad[0]}}, which this message does not have. Allowed: ${cur.variables.map((v) => `{${v}}`).join(', ') || 'none'}.`);
        if (cur.variables.includes('code') && !body.includes('{code}')) throw new Error(`${lang} message must include {code}.`);
      }
      Object.assign(cur, { titleEn: t.titleEn.trim(), bodyEn: t.bodyEn.trim(), titleHi: t.titleHi.trim(), bodyHi: t.bodyHi.trim(), active: t.active, updatedAt: nowIso(), updatedBy: actor });
      log(actor, 'Template edited', `${cur.event} (${cur.channel})`);
      return delay(undefined);
    },
  },
  roles: {
    list: () => delay(m.roles.map((r) => ({ ...r, permissions: [...r.permissions] }))),
    async save(r, actor) {
      const cur = m.roles.find((x) => x.id === r.id);
      if (cur?.locked) throw new Error('Super Admin always has every permission and cannot be changed.');
      const name = r.name.trim();
      if (!name) throw new Error('Give the role a name.');
      if (m.roles.some((x) => x.id !== r.id && x.name.toLowerCase() === name.toLowerCase())) throw new Error('A role with this name exists.');
      if (cur) { cur.name = name; cur.permissions = [...r.permissions]; } else m.roles.push({ ...r, name, members: 0, locked: false });
      log(actor, cur ? 'Role changed' : 'Role added', `${name}: ${r.permissions.length} permissions`);
      return delay(undefined);
    },
    async remove(id, actor) {
      const r = find(m.roles, id);
      if (r.locked) throw new Error('Super Admin cannot be deleted.');
      if (r.members > 0) throw new Error(`${r.members} staff still have this role. Move them to another role first.`);
      m.roles.splice(m.roles.indexOf(r), 1);
      log(actor, 'Role deleted', r.name);
      return delay(undefined);
    },
  },
  plans: {
    list: () => delay([...m.feePlans]),
    async save(p, actor) {
      if (p.pricePaise < 0) throw new Error('Price cannot be negative.');
      const i = m.feePlans.findIndex((x) => x.id === p.id);
      if (i >= 0) m.feePlans[i] = p; else m.feePlans.push(p);
      log(actor, 'Fee plan saved', p.name);
      return delay(undefined);
    },
  },
  payments: {
    list: (p) => delay(listFrom(m.payments, p, ['id', 'vendor', 'invoice'], ['status', 'plan'])),
    async refund(id, reason, actor) {
      const pay = find(m.payments, id);
      if (pay.status !== 'Captured') throw new Error('Only captured payments can be refunded.');
      if (!reason.trim()) throw new Error('A refund needs a reason.');
      pay.status = 'Refunded'; log(actor, 'Refund', `${id}, ${reason}`);
      return delay(undefined);
    },
  },
  leads: {
    list: (p) => delay(listFrom(m.leads, p, ['name', 'phone', 'message'], ['kind', 'status', 'city'])),
    async setStatus(id, s) { find(m.leads, id).status = s; return delay(undefined, 40); },
  },
  deletions: {
    list: (p) => delay(listFrom(m.deletions, p, ['who', 'phone'], ['status', 'app'])),
    async advance(id, actor) {
      const d = find(m.deletions, id);
      if (!d.verified) throw new Error('The phone is not verified yet. Do not delete.');
      d.status = d.status === 'Requested' ? 'In progress' : 'Done';
      log(actor, 'Deletion ' + d.status.toLowerCase(), id);
      return delay(undefined);
    },
  },
  audit: { list: (p) => delay(listFrom(m.audit, p, ['actor', 'action', 'target'])) },
  async health() {
    const stuck = m.orders.filter((o) => ['Searching', 'NoVendorFound'].includes(o.status))
      .map((o) => ({ id: o.id, status: o.status, minutes: Math.round((m.mockNow - +new Date(o.createdAt)) / 60000) }))
      .filter((o) => o.minutes > 15);
    return delay({
      listenerAlive: true, queueDepth: 3, deadJobs: 1, failedPushes24h: 4, failedPayments24h: 1, stuckOrders: stuck.slice(0, 8),
      jobs: [
        { type: 'send_push', queued: 2, failed: 4, dead: 0 }, { type: 'send_whatsapp', queued: 1, failed: 0, dead: 1 },
        { type: 'match_next_vendor', queued: 0, failed: 0, dead: 0 }, { type: 'expire_offer', queued: 0, failed: 0, dead: 0 },
      ],
    });
  },
  settings: {
    get: () => delay({ ...m.settings }),
    async save(s, actor) {
      for (const k of ['trial_days', 'grace_days', 'price_hold_min', 'offer_timeout_s', 'max_offers_per_step']) {
        if (!/^\d+$/.test(s[k] ?? '')) throw new Error(`${k.replaceAll('_', ' ')} must be a whole number.`);
      }
      Object.assign(m.settings, s); log(actor, 'Settings changed', Object.keys(s).join(', '));
      return delay(undefined);
    },
  },
};

export const repo: Repo = mockRepo;
