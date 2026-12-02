import * as m from './mock';
import type {
  AuditEntry, Category, City, NotificationTemplate, Role, Customer, Dashboard, Deletion, FeePlan, PlanUsage, Health, Lead, ListParams, Order,
  InvoiceView, OrderStatus, Page, CopyPricesResult, PriceChange, Segment, CorrectedLine, DisputeOutcome, EligibleVendor, Payment, Permission, PriceMatrix, Rating, Settings, Staff, StaffMember, AuditFilterOptions, Vendor, Zone, ZoneResolution,
} from './types';
import { waitingSince } from './types';
import { assignZone, km, nearestHubs } from './zones';
import { applyPercent } from './pricing';

/**
 * The CRM talks only to this interface. Today it is backed by in-memory mock data;
 * No method takes an actor: the session knows who is calling, as the server does from the JWT.
 * Later a generated HTTP client for api.thescrapwale.com replaces `mockRepo` without touching pages.
 */
export interface Repo {
  login(email: string, password: string): Promise<{ needsTotp: true }>;
  /** Finishes sign-in. The repo then holds the session (mock: a fake token; real client: the JWT). */
  verifyTotp(email: string, code: string): Promise<Staff>;
  /** Who is signed in and what they may do right now. Permissions always come from here, never from browser storage. */
  me(): Promise<Staff>;
  logout(): Promise<void>;
  dashboard(): Promise<Dashboard>;
  orders: {
    list(p: ListParams): Promise<Page<Order>>;
    get(id: string): Promise<Order>;
    /** Contract rule 3: KYC Approved, Active or Trial, segment, same city, pin inside the vendor's radius. Nearest first. */
    eligibleVendors(id: string): Promise<EligibleVendor[]>;
    dispatch(id: string, vendorId: string): Promise<void>;
    /** Admin sets per-kg rates (paise, one per item in order) on an order that has no zone price. Only before a vendor is assigned. */
    setRates(id: string, ratesPaise: number[], note: string): Promise<void>;
    cancel(id: string, reason: string): Promise<void>;
    /** Completes a disputed order. 'Set corrected weights' needs `lines` (one per item); the other outcomes keep the lines as they are. */
    resolveDispute(id: string, outcome: DisputeOutcome, note: string, lines?: CorrectedLine[]): Promise<void>;
  };
  vendors: {
    list(p: ListParams): Promise<Page<Vendor>>;
    get(id: string): Promise<Vendor>;
    /** Approve needs every file reviewed OK. Reject needs a reason and is allowed from any state, including Approved (papers expired). A rejected vendor goes offline. */
    decideKyc(id: string, decision: 'Approved' | 'Rejected', reason: string): Promise<void>;
    /** Mark one KYC file OK, or "needs a new photo" (note required). Clears the earlier verdict when `ok` is null. */
    reviewDoc(vendorId: string, docId: string, ok: boolean | null, note?: string): Promise<void>;
    /** Suspend needs a reason and an Approved vendor. Reinstate needs none. Does not touch the fee plan. */
    setSuspended(id: string, suspended: boolean, reason?: string): Promise<void>;
    /** Admin sets the service radius (0.5 to 50 km). Audited with old and new value. */
    setRadius(id: string, radiusKm: number): Promise<void>;
    /** Ask for a short-lived link to one KYC file. Every call is written to the audit log. */
    openDoc(vendorId: string, docId: string): Promise<{ url: string; mime: string; expiresAt: string }>;
  };
  ratings: {
    list(p: ListParams): Promise<Page<Rating>>;
    /** How many ratings each filter option would show, for the filter labels. */
    counts(): Promise<{ all: number; by: Record<'report' | 'stars' | 'status' | 'direction', Record<string, number>> }>;
    /** keep = dismiss a report; hide-comment = stars stay, words hidden; remove = stars and words out; restore = back to visible. */
    moderate(id: string, action: 'keep' | 'hide-comment' | 'remove' | 'restore', note: string): Promise<void>;
  };
  customers: { list(p: ListParams): Promise<Page<Customer>> };
  catalog: {
    categories(): Promise<Category[]>;
    prices(): Promise<PriceMatrix>;
    setPrice(key: string, paise: number): Promise<void>;
    /** Copy every price of one zone and segment onto another. `overwrite` false only fills prices the target does not have yet. */
    copyPrices(from: { zoneId: string; segment: Segment }, to: { zoneId: string; segment: Segment }, overwrite: boolean): Promise<CopyPricesResult>;
    /** Raise or lower many prices by a percent (-90 to 500). Rounded to 50 paise. Prices that would not change are left alone. */
    bulkChange(keys: string[], percent: number, note: string): Promise<{ changed: number }>;
    /** Every change to one price cell, newest first. */
    priceHistory(key: string): Promise<PriceChange[]>;
    /** What vendors told us they pay, per `${subtypeId}|${zoneId}`. For our records only. */
    vendorQuotes(): Promise<Record<string, { avgPaise: number; vendors: number }>>;
    cities(): string[];
    allCities(): Promise<City[]>;
    saveCategory(c: { id: string; name: string; active?: boolean }): Promise<void>;
    saveSubtype(catId: string, s: { id: string; name: string; active?: boolean }): Promise<void>;
    saveCity(c: City): Promise<void>;
  };
  zones: {
    list(): Promise<Zone[]>;
    save(z: Zone, copyPricesFrom?: string): Promise<void>;
    /** Try a pickup pin: which zone, why, and which hubs could take it. */
    resolve(lat: number, lng: number): Promise<ZoneResolution>;
  };
  templates: { list(): Promise<NotificationTemplate[]>; save(t: NotificationTemplate): Promise<void> };
  roles: { list(): Promise<Role[]>; save(r: Role): Promise<void>; remove(id: string): Promise<void> };
  plans: {
    list(): Promise<FeePlan[]>;
    /** Saving a plan under a new name moves the vendors on it to the new name. Price, name and on-sale changes are audited as old to new. */
    save(p: FeePlan): Promise<void>;
    /** Vendors per plan name, so a screen can warn before a plan is hidden or repriced. */
    usage(): Promise<Record<string, PlanUsage>>;
    /** Every vendor with their plan and plan state. Filters: `sub` (plan state), `planName`. */
    subscribers(p: ListParams): Promise<Page<Vendor>>;
    /** Moves one vendor to another plan that is on sale. The plan state and end date stay as they are; a suspension is untouched. Needs a reason. */
    changeVendorPlan(vendorId: string, planId: string, reason: string): Promise<void>;
    /** Adds 1 to 90 days to a vendor who is in Trial. Needs a reason. Not allowed in any other plan state. */
    extendTrial(vendorId: string, days: number, reason: string): Promise<void>;
  };
  payments: {
    /** Filters: status, plan (a fee plan name), from and to (yyyy-mm-dd, both days included). */
    list(p: ListParams): Promise<Page<Payment>>;
    refund(id: string, reason: string): Promise<void>;
    /** Names of all fee plans, for the Plan filter. */
    planNames(): Promise<string[]>;
    /** One captured or refunded payment with the vendor's GSTIN, for the invoice view. */
    invoice(id: string): Promise<InvoiceView>;
  };
  leads: { list(p: ListParams): Promise<Page<Lead>>; setStatus(id: string, s: Lead['status']): Promise<void> };
  deletions: { list(p: ListParams): Promise<Page<Deletion>>; advance(id: string): Promise<void> };
  /** Staff accounts. Needs `roles.edit`. The last active Super Admin can never be disabled or moved to another role. */
  staff: {
    list(): Promise<StaffMember[]>;
    /** Adds a staff member (`email` is new) or edits name and role (`email` exists). */
    save(s: { email: string; name: string; role: string }): Promise<void>;
    setActive(email: string, active: boolean): Promise<void>;
    resetAuthenticator(email: string): Promise<void>;
  };
  audit: {
    /** Filters: `actor`, `action` (exact), `from` and `to` (yyyy-mm-dd). `q` searches actor, action and details. */
    list(p: ListParams): Promise<Page<AuditEntry>>;
    /** Who and what appear in the log, for the filter boxes. */
    options(): Promise<AuditFilterOptions>;
    /** Every row that matches the filters (no paging) as CSV text. The export itself is written to the log. */
    exportCsv(p: Pick<ListParams, 'q' | 'filters'>): Promise<{ fileName: string; csv: string; rows: number }>;
  };
  health(): Promise<Health>;
  settings: { get(): Promise<Settings>; save(s: Settings): Promise<void> };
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

// ---- mock session and permissions (stand-ins for the JWT and `has_permission` on the server) ----
const TOKEN_KEY = 'sw_mock_token';
let token: string | null = (() => { try { return sessionStorage.getItem(TOKEN_KEY); } catch { return null; } })();
function setToken(t: string | null) {
  token = t;
  try { if (t) sessionStorage.setItem(TOKEN_KEY, t); else sessionStorage.removeItem(TOKEN_KEY); } catch { /* ignore */ }
}
const isActive = (email: string) => m.staffMeta[email]?.active !== false;
const isSuperAdmin = (s: { role: string }) => m.roles.find((r) => r.name === s.role)?.locked === true;
const activeSuperAdmins = () => m.staff.filter((s) => isActive(s.email) && isSuperAdmin(s));
const memberCount = (roleName: string) => m.staff.filter((s) => s.role === roleName).length;
/** The signed-in staff member, with permissions read fresh from their role on every call. */
function current(): Staff {
  const s = token ? m.staff.find((x) => x.email === token) : undefined;
  if (!s) { setToken(null); throw new Error('Please sign in again.'); }
  if (!isActive(s.email)) { setToken(null); throw new Error('This account has been disabled. Ask a Super Admin.'); }
  const role = m.roles.find((r) => r.name === s.role);
  return { ...s, permissions: role ? [...role.permissions] : [] };
}
/** Throws unless the caller holds at least one of the permissions. Returns the caller's email, for the audit log. */
function need(...perms: Permission[]): string {
  const s = current();
  if (!perms.some((p) => s.permissions.includes(p))) throw new Error('You do not have permission to do this. Ask a Super Admin.');
  return s.email;
}
/** For methods that are not `async`: a refused call comes back as a rejected promise, like a 403. */
function gate<T>(perms: Permission | Permission[], f: (actor: string) => Promise<T>): Promise<T> {
  try { return f(need(...(Array.isArray(perms) ? perms : [perms]))); } catch (e) { return Promise.reject(e); }
}

/** Contract rule 3 (ADMIN_API.md). Used both to list vendors and to re-check at dispatch time. */
function eligibleFor(o: Order): EligibleVendor[] {
  return m.vendors
    .filter((v) => v.kyc === 'Approved' && !v.suspended && (v.sub === 'Active' || v.sub === 'Trial') && v.segments.includes(o.segment) && v.city === o.city)
    .map((v) => ({ ...v, distanceKm: km(v, o) }))
    .filter((v) => v.distanceKm <= v.radiusKm)
    .sort((a, b) => a.distanceKm - b.distanceKm);
}

const rupeeText = (paise: number) => `₹${paise / 100}`;
let evSeq = 100000;
const nowIso = () => new Date().toISOString();
/** Audit rows after the actor, action and date filters. `listFrom` then applies search, sort and paging. */
function auditRows(p: Pick<ListParams, 'filters'>): AuditEntry[] {
  const f = p.filters ?? {};
  const from = f.from ? new Date(f.from + 'T00:00:00+05:30').getTime() : -Infinity;
  const to = f.to ? new Date(f.to + 'T23:59:59.999+05:30').getTime() : Infinity;
  return m.audit.filter((a) => (!f.actor || a.actor === f.actor) && (!f.action || a.action === f.action) && +new Date(a.at) >= from && +new Date(a.at) <= to);
}
const istStamp = (iso: string) => new Date(+new Date(iso) + 330 * 60000).toISOString().slice(0, 19).replace('T', ' ');
function log(actor: string, action: string, target: string) {
  m.audit.unshift({ id: m.audit.length + 1, at: nowIso(), actor, action, target });
}
/** Writes one price and records it in the price history. */
function setCell(actor: string, key: string, paise: number, how: string, note?: string) {
  const old = m.priceMatrix[key];
  m.priceMatrix[key] = paise;
  m.priceHistory.push({ key, at: nowIso(), by: actor, fromPaise: old, toPaise: paise, how, note });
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
    if (!isActive(s.email)) throw new Error('This account has been disabled. Ask a Super Admin.');
    return delay({ needsTotp: true as const });
  },
  async verifyTotp(email, code) {
    const s = m.staff.find((x) => x.email === email.trim().toLowerCase());
    if (!s || code !== m.MOCK_TOTP) throw new Error('That code is not right. Try again.');
    if (!isActive(s.email)) throw new Error('This account has been disabled. Ask a Super Admin.');
    setToken(s.email);
    return delay(current());
  },
  // async, so a signed-out caller gets a rejected promise (auth.tsx shows the sign-in screen) instead of a synchronous throw during render
  me: async () => delay(current(), 40),
  async logout() { setToken(null); return delay(undefined, 20); },
  async dashboard() {
    need('orders.view', 'vendors.view');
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
    list: (p) => gate('orders.view', () => delay(listFrom(m.orders, p, ['id', 'customer', 'vendor', 'phone', 'area'], ['status', 'segment', 'city', 'handledBy']))),
    get: (id) => gate('orders.view', () => delay(find(m.orders, id))),
    async eligibleVendors(id) {
      need('orders.dispatch');
      const o = find(m.orders, id);
      return delay(eligibleFor(o));
    },
    async dispatch(id, vendorId) {
      const actor = need('orders.dispatch');
      const o = find(m.orders, id), v = find(m.vendors, vendorId);
      if (!['Searching', 'NoVendorFound', 'Scheduled'].includes(o.status)) throw new Error('This order already has a vendor.');
      if (!eligibleFor(o).some((x) => x.id === v.id)) throw new Error('This vendor can no longer take this order (approval, plan, segment, city or service radius). Pick another vendor.');
      o.status = 'Assigned'; o.vendorId = v.id; o.vendor = v.shop;
      addEvent(o, `Manual dispatch to ${v.shop}`, actor);
      log(actor, 'Manual dispatch', `${o.id} to ${v.id}`);
      return delay(undefined);
    },
    async setRates(id, rates, note) {
      const actor = need('orders.dispatch');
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
    async cancel(id, reason) {
      const actor = need('orders.dispatch');
      const o = find(m.orders, id);
      if (['Completed', 'Cancelled'].includes(o.status)) throw new Error('This order is already closed.');
      o.status = 'Cancelled'; addEvent(o, 'Cancelled by admin', actor, reason);
      log(actor, 'Order cancelled', `${o.id}: ${reason}`);
      return delay(undefined);
    },
    async resolveDispute(id, outcome, note, lines) {
      const actor = need('orders.disputes');
      const o = find(m.orders, id);
      if (o.status !== 'Disputed') throw new Error('This order is not under review.');
      if (!note.trim()) throw new Error('Write a short note first.');
      const totalBeforePaise = o.totalPaise;
      if (outcome === 'Set corrected weights') {
        if (!lines || lines.length !== o.items.length) throw new Error('Give the corrected weight and rate for every item.');
        if (lines.some((l) => !(l.actualKg > 0) || !Number.isFinite(l.actualKg) || !Number.isInteger(l.ratePaise) || l.ratePaise <= 0)) throw new Error('Every item needs a weight and a rate more than 0.');
        o.items.forEach((it, i) => { it.actualKg = lines[i].actualKg; it.ratePaise = lines[i].ratePaise; });
        o.totalPaise = lines.reduce((a, l) => a + Math.round(l.actualKg * l.ratePaise), 0);
      }
      o.status = 'Completed';
      o.resolution = { outcome, note, by: actor, at: nowIso(), totalBeforePaise, totalPaise: o.totalPaise ?? 0 };
      addEvent(o, `Dispute resolved: ${outcome}`, actor, note);
      log(actor, 'Dispute resolved', `${o.id}: ${outcome}${outcome === 'Set corrected weights' ? `, total now ${o.totalPaise}` : ''}`);
      return delay(undefined);
    },
  },
  vendors: {
    /** Filters: kyc, sub, city, status (Suspended / Not suspended). With no sort chosen: Pending first, longest waiting first, then newest joiners. */
    list: (p) => gate('vendors.view', () => {
      let rows = m.vendors;
      const st = p.filters?.status;
      if (st === 'Suspended') rows = rows.filter((v) => v.suspended);
      else if (st === 'Not suspended') rows = rows.filter((v) => !v.suspended);
      if (!p.sort) {
        rows = [...rows].sort((a, b) => (a.kyc === 'Pending' ? 0 : 1) - (b.kyc === 'Pending' ? 0 : 1)
          || (a.kyc === 'Pending' && b.kyc === 'Pending' ? waitingSince(a).localeCompare(waitingSince(b)) : b.joinedAt.localeCompare(a.joinedAt)));
      }
      return delay(listFrom(rows, p, ['id', 'shop', 'owner', 'phone'], ['kyc', 'sub', 'city']));
    }),
    get: (id) => gate('vendors.view', () => delay(find(m.vendors, id))),
    async decideKyc(id, decision, reason) {
      const actor = need('vendors.kyc');
      const v = find(m.vendors, id);
      if (decision === 'Rejected' && !reason.trim()) throw new Error('Give a reason so the vendor knows what to fix.');
      if (decision === 'Approved') {
        if (v.kycDocs.length === 0) throw new Error('This vendor has not uploaded any files yet.');
        const open = v.kycDocs.filter((d) => d.review?.ok !== true).map((d) => d.kind);
        if (open.length) throw new Error(`Mark every file OK first. Still open: ${open.join(', ')}.`);
      }
      if (v.kyc === decision) throw new Error(`This vendor is already ${decision.toLowerCase()}.`);
      const wasApproved = v.kyc === 'Approved';
      v.kyc = decision; v.kycReason = decision === 'Rejected' ? reason : undefined;
      if (decision === 'Rejected') v.online = false;
      log(actor, wasApproved ? 'KYC withdrawn' : `KYC ${decision.toLowerCase()}`, id);
      return delay(undefined);
    },
    async reviewDoc(vendorId, docId, ok, note) {
      const actor = need('vendors.kyc');
      const v = find(m.vendors, vendorId);
      const d = v.kycDocs.find((x) => x.id === docId);
      if (!d) throw new Error('That file is not on this vendor.');
      if (ok === false && !note?.trim()) throw new Error('Say what is wrong with this file so the vendor can fix it.');
      d.review = ok === null ? undefined : { ok, note: ok ? undefined : note!.trim(), by: actor, at: nowIso() };
      log(actor, ok === null ? 'KYC file review cleared' : ok ? 'KYC file marked OK' : 'KYC file needs new photo', `${v.id} ${d.kind}`);
      return delay(undefined, 80);
    },
    async setSuspended(id, suspended, reason) {
      const actor = need('vendors.kyc');
      const v = find(m.vendors, id);
      if (suspended) {
        if (v.kyc !== 'Approved') throw new Error('Only an approved vendor can be suspended.');
        if (v.suspended) throw new Error('This vendor is already suspended.');
        if (!reason?.trim()) throw new Error('Give a reason for the suspension.');
        v.suspended = { reason: reason.trim(), by: actor, at: nowIso() };
        v.online = false;
      } else {
        if (!v.suspended) throw new Error('This vendor is not suspended.');
        v.suspended = undefined;
      }
      log(actor, suspended ? 'Vendor suspended' : 'Vendor reinstated', id);
      return delay(undefined);
    },
    async setRadius(id, radiusKm) {
      const actor = need('vendors.kyc');
      const v = find(m.vendors, id);
      if (!(radiusKm >= 0.5 && radiusKm <= 50)) throw new Error('Radius must be between 0.5 and 50 km.');
      const old = v.radiusKm;
      v.radiusKm = radiusKm;
      log(actor, 'Vendor radius changed', `${v.id}: ${old} km to ${radiusKm} km`);
      return delay(undefined);
    },
    async openDoc(vendorId, docId) {
      const actor = need('vendors.kyc');
      const v = find(m.vendors, vendorId);
      const d = v.kycDocs.find((x) => x.id === docId);
      if (!d) throw new Error('That file is not on this vendor.');
      log(actor, 'KYC file viewed', `${v.id} ${d.kind}`);
      return delay({ url: m.placeholderDoc(v, d, actor), mime: 'image/svg+xml', expiresAt: new Date(Date.now() + 5 * 60000).toISOString() }, 200);
    },
  },
  ratings: {
    async counts() {
      need('ratings.moderate');
      const by = { report: {} as Record<string, number>, stars: {} as Record<string, number>, status: {} as Record<string, number>, direction: {} as Record<string, number> };
      const bump = (o: Record<string, number>, k: string) => { o[k] = (o[k] ?? 0) + 1; };
      for (const r of m.ratings) {
        if (r.report && r.status === 'Visible') bump(by.report, 'Waiting for a decision');
        bump(by.stars, String(r.stars)); bump(by.status, r.status); bump(by.direction, r.direction);
      }
      return delay({ all: m.ratings.length, by });
    },
    async list(p) {
      need('ratings.moderate');
      const f = p.filters ?? {};
      let rows = m.ratings;
      if (f.report === 'Waiting for a decision') rows = rows.filter((r) => r.report && r.status === 'Visible');
      return delay(listFrom(rows, p, ['orderId', 'fromName', 'aboutName', 'comment'], ['status', 'direction', 'stars']));
    },
    async moderate(id, action, note) {
      const actor = need('ratings.moderate');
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
  customers: { list: (p) => gate('customers.view', () => delay(listFrom(m.customers, p, ['id', 'name', 'phone'], ['segment', 'city', 'kyc', 'status']))) },
  catalog: {
    categories: () => gate(['catalog.edit', 'pricing.edit'], () => delay(m.categories)),
    prices: () => gate('pricing.edit', () => delay({ ...m.priceMatrix })),
    async setPrice(key, paise) {
      const actor = need('pricing.edit');
      if (!Number.isInteger(paise) || paise <= 0) throw new Error('Price must be more than 0.');
      const old = m.priceMatrix[key];
      setCell(actor, key, paise, 'Edited by hand');
      log(actor, 'Price changed', `${key.replaceAll('|', ' ')} ${old ?? 'none'} to ${paise}`);
      return delay(undefined, 40);
    },
    async copyPrices(from, to, overwrite) {
      const actor = need('pricing.edit');
      if (from.zoneId === to.zoneId && from.segment === to.segment) throw new Error('Pick a different zone or segment to copy to.');
      if (!m.zones.some((z) => z.id === from.zoneId) || !m.zones.some((z) => z.id === to.zoneId)) throw new Error('Pick a zone.');
      const out = { added: 0, updated: 0, skipped: 0 };
      const how = `Copied from ${from.zoneId} ${from.segment}`;
      for (const [k, v] of Object.entries({ ...m.priceMatrix })) {
        const [sub, zone, seg] = k.split('|');
        if (zone !== from.zoneId || seg !== from.segment) continue;
        const target = `${sub}|${to.zoneId}|${to.segment}`, old = m.priceMatrix[target];
        if (old === v) { out.skipped++; continue; }
        if (old !== undefined && !overwrite) { out.skipped++; continue; }
        setCell(actor, target, v, how);
        if (old === undefined) out.added++; else out.updated++;
      }
      log(actor, 'Prices copied', `${from.zoneId} ${from.segment} to ${to.zoneId} ${to.segment}: ${out.added} added, ${out.updated} changed, ${out.skipped} left as they were${overwrite ? '' : ' (kept existing)'}`);
      return delay(out, 60);
    },
    async bulkChange(keys, percent, note) {
      const actor = need('pricing.edit');
      if (!Number.isFinite(percent) || percent === 0 || percent < -90 || percent > 500) throw new Error('Percent must be between -90 and 500, and not 0.');
      let changed = 0;
      for (const k of keys) {
        const old = m.priceMatrix[k];
        if (old === undefined) continue;
        const next = applyPercent(old, percent);
        if (next === old) continue;
        setCell(actor, k, next, `Bulk ${percent > 0 ? '+' : ''}${percent}%`, note.trim() || undefined);
        changed++;
      }
      log(actor, 'Prices changed in bulk', `${percent > 0 ? '+' : ''}${percent}% on ${changed} prices${note.trim() ? `: ${note.trim()}` : ''}`);
      return delay({ changed }, 60);
    },
    priceHistory: (key) => gate('pricing.edit', () => delay(m.priceHistory.filter((h) => h.key === key).map((h) => ({ ...h })).reverse())),
    async vendorQuotes() {
      need('pricing.edit');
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
    async saveCategory(c) {
      const actor = need('catalog.edit');
      const name = c.name.trim();
      if (!name) throw new Error('Give the category a name.');
      if (m.categories.some((x) => x.id !== c.id && x.name.toLowerCase() === name.toLowerCase())) throw new Error('A category with this name exists.');
      const i = m.categories.findIndex((x) => x.id === c.id);
      if (i >= 0) { m.categories[i].name = name; m.categories[i].active = c.active; } else m.categories.push({ ...c, name, subtypes: [], active: true });
      log(actor, i >= 0 ? 'Category edited' : 'Category added', name);
      return delay(undefined, 60);
    },
    async saveSubtype(catId, s) {
      const actor = need('catalog.edit');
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
    async saveCity(c) {
      const actor = need('catalog.edit');
      const name = c.name.trim();
      if (!name) throw new Error('Give the city a name.');
      if (m.cityList.some((x) => x.id !== c.id && x.name.toLowerCase() === name.toLowerCase())) throw new Error('This city already exists.');
      const i = m.cityList.findIndex((x) => x.id === c.id);
      if (i >= 0) m.cityList[i] = { ...c, name }; else m.cityList.push({ ...c, name });
      log(actor, i >= 0 ? 'City edited' : 'City added', name);
      return delay(undefined, 60);
    },
    allCities: () => gate(['catalog.edit', 'pricing.edit'], () => delay([...m.cityList])),
  },
  zones: {
    list: () => gate('pricing.edit', () => delay(m.zones.map((z) => ({ ...z })))),
    async save(z, copyFrom) {
      const actor = need('pricing.edit');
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
        if (copyFrom) for (const [k, v] of Object.entries({ ...m.priceMatrix })) {
          const [sub, zone, seg] = k.split('|');
          if (zone === copyFrom) setCell(actor, `${sub}|${z.id}|${seg}`, v, `Copied from ${copyFrom} (new zone)`);
        }
      }
      log(actor, i >= 0 ? 'Zone edited' : 'Zone added', `${z.city} / ${name}, ${z.radiusKm} km${copyFrom ? `, prices copied from ${copyFrom}` : ''}`);
      return delay(undefined, 60);
    },
    async resolve(lat, lng) {
      need('pricing.edit');
      const p = { lat, lng };
      const a = assignZone(m.zones, p);
      return delay({ ...a, holdMin: Number(m.settings.price_hold_min) || 30, hubs: nearestHubs(m.vendors, p).slice(0, 5) });
    },
  },
  templates: {
    list: () => gate('templates.edit', () => delay(m.templates.map((t) => ({ ...t })))),
    async save(t) {
      const actor = need('templates.edit');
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
    list: () => gate('roles.edit', () => delay(m.roles.map((r) => ({ ...r, permissions: [...r.permissions], members: memberCount(r.name) })))),
    async save(r) {
      const actor = need('roles.edit');
      const cur = m.roles.find((x) => x.id === r.id);
      if (cur?.locked) throw new Error('Super Admin always has every permission and cannot be changed.');
      const name = r.name.trim();
      if (!name) throw new Error('Give the role a name.');
      if (m.roles.some((x) => x.id !== r.id && x.name.toLowerCase() === name.toLowerCase())) throw new Error('A role with this name exists.');
      if (cur) {
        // Staff point at a role by name, so a rename must move them with it.
        for (const s of m.staff) if (s.role === cur.name) s.role = name;
        cur.name = name; cur.permissions = [...r.permissions];
      } else m.roles.push({ ...r, name, members: 0, locked: false });
      log(actor, cur ? 'Role changed' : 'Role added', `${name}: ${r.permissions.length} permissions`);
      return delay(undefined);
    },
    async remove(id) {
      const actor = need('roles.edit');
      const r = find(m.roles, id);
      if (r.locked) throw new Error('Super Admin cannot be deleted.');
      const n = memberCount(r.name);
      if (n > 0) throw new Error(`${n} staff still have this role. Move them to another role first.`);
      m.roles.splice(m.roles.indexOf(r), 1);
      log(actor, 'Role deleted', r.name);
      return delay(undefined);
    },
  },
  plans: {
    list: () => gate('plans.edit', () => delay([...m.feePlans])),
    async save(p) {
      const actor = need('plans.edit');
      if (p.pricePaise < 0) throw new Error('Price cannot be negative.');
      const i = m.feePlans.findIndex((x) => x.id === p.id);
      if (i >= 0) {
        const old = m.feePlans[i];
        const diff = ([
          ['name', old.name, p.name], ['type', old.kind, p.kind], ['period', old.period, p.period],
          ['price', rupeeText(old.pricePaise), rupeeText(p.pricePaise)], ['must pay', old.requirement, p.requirement],
          ['on sale', old.active ? 'yes' : 'no', p.active ? 'yes' : 'no'],
        ] as const).filter(([, a, b]) => a !== b).map(([k, a, b]) => `${k} ${a} to ${b}`);
        if (p.name !== old.name) m.vendors.forEach((v) => { if (v.planName === old.name) v.planName = p.name; });
        m.feePlans[i] = p;
        log(actor, 'Fee plan saved', `${old.name}: ${diff.length ? diff.join(', ') : 'no change'}`);
      } else {
        m.feePlans.push(p);
        log(actor, 'Fee plan created', `${p.name}: ${rupeeText(p.pricePaise)} ${p.period}`);
      }
      return delay(undefined);
    },
    usage: () => gate('plans.edit', () => {
      const out: Record<string, PlanUsage> = {};
      for (const v of m.vendors) {
        const u = (out[v.planName] ??= { total: 0, byState: {} });
        u.total++; u.byState[v.sub] = (u.byState[v.sub] ?? 0) + 1;
      }
      return delay(out, 60);
    }),
    subscribers: (p) => gate('plans.edit', () => delay(listFrom(m.vendors, p, ['id', 'shop', 'owner', 'phone'], ['sub', 'planName']))),
    async changeVendorPlan(vendorId, planId, reason) {
      const actor = need('plans.edit');
      const v = find(m.vendors, vendorId);
      const plan = find(m.feePlans, planId);
      if (v.sub === 'Free') throw new Error('This vendor is on the free tier and has no plan to change.');
      if (plan.kind !== 'Subscription') throw new Error('Only a subscription plan can be given to a vendor.');
      if (!plan.active) throw new Error(`${plan.name} is hidden. Put it on sale first, or pick another plan.`);
      if (plan.name === v.planName) throw new Error(`This vendor is already on ${plan.name}.`);
      if (!reason.trim()) throw new Error('Give a reason. It is kept in the audit log.');
      const from = v.planName;
      v.planName = plan.name;
      log(actor, 'Vendor plan changed', `${v.id}: ${from} to ${plan.name} (${v.sub}), ${reason.trim()}`);
      return delay(undefined);
    },
    async extendTrial(vendorId, days, reason) {
      const actor = need('plans.edit');
      const v = find(m.vendors, vendorId);
      if (v.sub !== 'Trial') throw new Error(`Only a vendor in Trial can get more trial days. This one is ${v.sub}.`);
      if (!Number.isInteger(days) || days < 1 || days > 90) throw new Error('Extend by a whole number of days, 1 to 90.');
      if (!reason.trim()) throw new Error('Give a reason. It is kept in the audit log.');
      const from = v.planEnds ?? new Date(m.mockNow).toISOString();
      v.planEnds = new Date(+new Date(from) + days * 86400000).toISOString();
      log(actor, 'Trial extended', `${v.id}: +${days} days, now ends ${v.planEnds.slice(0, 10)}, ${reason.trim()}`);
      return delay(undefined);
    },
  },
  payments: {
    list: (p) => gate('payments.view', () => {
      const from = p.filters?.from ? new Date(p.filters.from + 'T00:00:00+05:30').getTime() : -Infinity;
      const to = p.filters?.to ? new Date(p.filters.to + 'T23:59:59.999+05:30').getTime() : Infinity;
      const inRange = m.payments.filter((x) => +new Date(x.at) >= from && +new Date(x.at) <= to);
      return delay(listFrom(inRange, p, ['id', 'vendor', 'invoice'], ['status', 'plan']));
    }),
    planNames: () => gate('payments.view', () => delay([...new Set([...m.feePlans.map((f) => f.name), ...m.payments.map((x) => x.plan)])])),
    invoice: (id) => gate('payments.view', () => {
      const payment = find(m.payments, id);
      if (!payment.invoice) throw new Error('This payment has no invoice because it did not go through.');
      const v = m.vendors.find((x) => x.shop === payment.vendor);
      return delay({ payment, vendor: v ? { id: v.id, shop: v.shop, owner: v.owner, city: v.city, gstin: v.gstin } : null });
    }),
    async refund(id, reason) {
      const actor = need('payments.refund');
      const pay = find(m.payments, id);
      if (pay.status !== 'Captured') throw new Error('Only captured payments can be refunded.');
      if (!reason.trim()) throw new Error('A refund needs a reason.');
      pay.status = 'Refunded'; log(actor, 'Refund', `${id}, ${reason}`);
      return delay(undefined);
    },
  },
  leads: {
    list: (p) => gate('leads.view', () => delay(listFrom(m.leads, p, ['name', 'phone', 'message'], ['kind', 'status', 'city']))),
    async setStatus(id, s) { need('leads.view'); find(m.leads, id).status = s; return delay(undefined, 40); },
  },
  deletions: {
    list: (p) => gate('deletions.manage', () => delay(listFrom(m.deletions, p, ['who', 'phone'], ['status', 'app']))),
    async advance(id) {
      const actor = need('deletions.manage');
      const d = find(m.deletions, id);
      if (!d.verified) throw new Error('The phone is not verified yet. Do not delete.');
      d.status = d.status === 'Requested' ? 'In progress' : 'Done';
      log(actor, 'Deletion ' + d.status.toLowerCase(), id);
      return delay(undefined);
    },
  },
  staff: {
    list: () => gate('roles.edit', () => delay(m.staff.map((s) => ({
      email: s.email, name: s.name, role: s.role, active: isActive(s.email),
      addedAt: m.staffMeta[s.email]?.addedAt ?? nowIso(), authenticatorResetAt: m.staffMeta[s.email]?.authenticatorResetAt,
    })))),
    async save({ email, name, role }) {
      const actor = need('roles.edit');
      const mail = email.trim().toLowerCase();
      const nm = name.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) throw new Error('Enter a valid work email.');
      if (!nm) throw new Error('Enter the staff member\'s name.');
      const newRole = m.roles.find((r) => r.name === role);
      if (!newRole) throw new Error('Pick a role from the list.');
      const cur = m.staff.find((s) => s.email === mail);
      if (!cur) {
        m.staff.push({ email: mail, name: nm, role: newRole.name, permissions: [] });
        m.staffMeta[mail] = { active: true, addedAt: nowIso() };
        log(actor, 'Staff added', `${mail} as ${newRole.name}`);
        return delay(undefined);
      }
      if (cur.role !== newRole.name) {
        if (mail === actor) throw new Error('You cannot change your own role. Ask another Super Admin.');
        if (isSuperAdmin(cur) && isActive(mail) && activeSuperAdmins().length <= 1) throw new Error('This is the last Super Admin. Make another person a Super Admin first.');
      }
      const diff: string[] = [];
      if (cur.role !== newRole.name) diff.push(`role ${cur.role} to ${newRole.name}`);
      if (cur.name !== nm) diff.push(`name ${cur.name} to ${nm}`);
      cur.name = nm; cur.role = newRole.name;
      log(actor, 'Staff edited', `${mail}: ${diff.length ? diff.join(', ') : 'no change'}`);
      return delay(undefined);
    },
    async setActive(email, active) {
      const actor = need('roles.edit');
      const s = find(m.staff.map((x) => ({ ...x, id: x.email })), email);
      const cur = m.staff.find((x) => x.email === s.email)!;
      if (!active) {
        if (cur.email === actor) throw new Error('You cannot disable your own account.');
        if (isSuperAdmin(cur) && isActive(cur.email) && activeSuperAdmins().length <= 1) throw new Error('This is the last Super Admin. Make another person a Super Admin first.');
      }
      (m.staffMeta[cur.email] ??= { active: true, addedAt: nowIso() }).active = active;
      log(actor, active ? 'Staff enabled' : 'Staff disabled', cur.email);
      return delay(undefined);
    },
    async resetAuthenticator(email) {
      const actor = need('roles.edit');
      const cur = m.staff.find((x) => x.email === email);
      if (!cur) throw new Error(`Not found: ${email}`);
      (m.staffMeta[cur.email] ??= { active: true, addedAt: nowIso() }).authenticatorResetAt = nowIso();
      log(actor, 'Authenticator reset', `${cur.email}. They set up a new one at next sign-in.`);
      return delay(undefined);
    },
  },
  audit: {
    list: (p) => gate('audit.view', () => delay(listFrom(auditRows(p), p, ['actor', 'action', 'target']))),
    options: () => gate('audit.view', () => delay({ actors: [...new Set(m.audit.map((a) => a.actor))].sort(), actions: [...new Set(m.audit.map((a) => a.action))].sort() })),
    exportCsv: (p) => gate('audit.view', (actor) => {
      const rows = listFrom(auditRows(p), { ...p, page: 1, pageSize: Number.MAX_SAFE_INTEGER, sort: { key: 'at', dir: 'desc' } }, ['actor', 'action', 'target']).rows;
      const cell = (v: string) => {
        const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v; // stop spreadsheets running a cell as a formula
        return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
      };
      const csv = ['When (IST),Who,Action,Details', ...rows.map((a) => [istStamp(a.at), a.actor, a.action, a.target].map(cell).join(','))].join('\r\n');
      log(actor, 'Audit log exported', `${rows.length} rows${p.filters?.from || p.filters?.to ? `, ${p.filters?.from || 'start'} to ${p.filters?.to || 'now'}` : ''}`);
      return delay({ fileName: `audit-log-${nowIso().slice(0, 10)}.csv`, csv, rows: rows.length });
    }),
  },
  async health() {
    need('health.view');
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
    get: () => gate('settings.edit', () => delay({ ...m.settings })),
    async save(s) {
      const actor = need('settings.edit');
      for (const k of ['trial_days', 'grace_days', 'price_hold_min', 'offer_timeout_s', 'max_offers_per_step']) {
        if (!/^\d+$/.test(s[k] ?? '')) throw new Error(`${k.replaceAll('_', ' ')} must be a whole number.`);
      }
      Object.assign(m.settings, s); log(actor, 'Settings changed', Object.keys(s).join(', '));
      return delay(undefined);
    },
  },
};

export const repo: Repo = mockRepo;
