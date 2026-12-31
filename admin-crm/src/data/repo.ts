import type { OrderProof, PickupPhoto,
  AuditEntry, Category, City, NotificationTemplate, Role, Customer, Dashboard, Deletion, FeePlan, PlanUsage, Health, Lead, ListParams, Order,
  InvoiceView, Page, CopyPricesResult, PriceChange, Segment, CorrectedLine, DisputeOutcome, EligibleVendor, Payment, PriceMatrix, Rating, Settings, Staff, StaffMember, AuditFilterOptions,
  Vendor, VendorPatch, VendorPriceRow, VendorTx, CustomerPatch, RatingPerson, Zone, Pincode, ZoneResolution, Coupon, CouponRedemption, CustomerCoupon, CustomerCouponUse, CustomerTx, ItemRequest,
  GeoDistrict, GeoLoadReport, GeoLookup, GeoPincode,
} from './types';

/**
 * The CRM talks only to this interface. `repo` (bottom of the file) sends every call to the admin API.
 * No method takes an actor: the server knows who is calling from the session cookie.
 */
export interface Repo {
  login(email: string, password: string): Promise<{ staff: Staff }>;
  /** Finishes sign-in. The repo then holds the session The session is an httpOnly cookie set by the server. */
  /** Who is signed in and what they may do right now. Permissions always come from here, never from browser storage. */
  me(): Promise<Staff>;
  logout(): Promise<void>;
  /** Your own password. Signs out your other sessions. */
  changePassword(current: string, next: string): Promise<void>;
  dashboard(): Promise<Dashboard>;
  orders: {
    photos(orderId: string): Promise<PickupPhoto[]>;
    proof(orderId: string): Promise<OrderProof>;
    openPhoto(orderId: string, photoId: string): Promise<{ url: string; mime: string }>;
    list(p: ListParams): Promise<Page<Order>>;
    get(id: string): Promise<Order>;
    /** Contract rule 3: KYC Approved, Active or Trial, segment, same city, pin inside the vendor's radius. Nearest first. */
    eligibleVendors(id: string): Promise<EligibleVendor[]>;
    /** Gives every item that still has no vendor to one vendor. */
    dispatch(id: string, vendorId: string): Promise<void>;
    /** Gives only these items (0-based positions) to one vendor. Use it again for the rest of a split pickup. */
    assign(id: string, vendorId: string, itemIdx: number[]): Promise<void>;
    /** Takes one vendor's share back before pickup starts. Needs a reason. */
    unassign(assignmentId: number, reason: string): Promise<void>;
    /** Runs automatic matching again: nearest eligible vendors, split if nobody covers everything. */
    rematch(id: string): Promise<{ offered: number; unassigned: number[] }>;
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
    /** Sends the vendor an app notification asking them to finish KYC. At most once a day. `phones` = how many phones it goes to (0 = message them another way). */
    remindKyc(id: string): Promise<{ phones: number }>;
    /** The vendor uploaded every file but never pressed send: puts those files on the review list and moves them to Pending. Audited. */
    takeKyc(id: string): Promise<void>;
    /** Mark one KYC file OK, or "needs a new photo" (note required). Clears the earlier verdict when `ok` is null. */
    reviewDoc(vendorId: string, docId: string, ok: boolean | null, note?: string): Promise<void>;
    /** Permanently deletes one wrong KYC file so the vendor can upload it again. Reason required, audited. A pending or approved vendor goes back to Rejected. */
    deleteDoc(vendorId: string, docId: string, reason: string): Promise<void>;
    /** Staff add or replace one KYC file for the vendor (JPG, PNG or PDF). `kyc` is the state after it: Pending once nothing is missing. Audited. */
    uploadDoc(vendorId: string, kind: string, file: Blob): Promise<{ kyc: string }>;
    /** Trial, plan, payment, invoice, coupon and refund log, newest first. Filter: `kind`. Needs payments.view or plans.edit. */
    transactions(vendorId: string, p: ListParams): Promise<Page<VendorTx>>;
    /** Suspend needs a reason and an Approved vendor. Reinstate needs none. Does not touch the fee plan. */
    setSuspended(id: string, suspended: boolean, reason?: string): Promise<void>;
    /** Edit any vendor detail. Only the fields given change; each change is audited old to new. Needs vendors.edit. Phone must be a free 10 digit number. */
    update(id: string, patch: VendorPatch): Promise<Vendor>;
    /** Set (paise) or clear (null) the vendor's own price per item. Audited. */
    setPriceList(id: string, rows: { subtypeId: string; paise: number | null }[]): Promise<void>;
    /** Support override: take a vendor online or offline. */
    setOnline(id: string, online: boolean): Promise<void>;
    /** The pincodes this vendor says they serve, all in the shop's city. The radius, not this list, decides who gets an order. */
    setServicePincodes(id: string, pincodes: string[]): Promise<void>;
    setCategories(id: string, categoryNames: string[]): Promise<void>;
    /** Marks the one-time setup fee as handled by hand (paid offline, or forgiven). Audited. */
    waiveSetupFee(id: string): Promise<void>;
    /** The vendor's own price list next to our pay-out price. */
    priceList(id: string): Promise<VendorPriceRow[]>;
    /** Ask for a short-lived link to one KYC file. Every call is written to the audit log. */
    openDoc(vendorId: string, docId: string): Promise<{ url: string; mime: string; expiresAt: string }>;
  };
  ratings: {
    /** Filters: report, stars, status, direction, vendorId, customerId. */
    list(p: ListParams): Promise<Page<Rating>>;
    /** Vendors or customers who have ratings, by name, ID or phone. At most 20, most rated first. */
    people(kind: 'vendor' | 'customer', q: string): Promise<RatingPerson[]>;
    /** How many ratings each filter option would show, for the filter labels. */
    counts(who?: { vendorId?: string; customerId?: string }): Promise<{ all: number; by: Record<'report' | 'stars' | 'status' | 'direction', Record<string, number>> }>;
    /** keep = dismiss a report; hide-comment = stars stay, words hidden; remove = stars and words out; restore = back to visible. */
    moderate(id: string, action: 'keep' | 'hide-comment' | 'remove' | 'restore', note: string): Promise<void>;
  };
  customers: {
    list(p: ListParams): Promise<Page<Customer>>;
    /** Coupons applied and bonuses earned by one customer, newest first. Filter: kind. */
    transactions(customerId: string, p: ListParams): Promise<Page<CustomerTx>>;
    /** Changes only the fields given. A new mobile number moves the person's sign-in, both profiles and open orders. Needs customers.edit. Audited. */
    update(id: string, patch: CustomerPatch): Promise<void>;
    /** Blocks or unblocks the person (both profiles and their sign-in). A reason is needed to block. Returns how many pickups are still open. Audited. */
    setBlocked(id: string, blocked: boolean, reason?: string): Promise<{ openOrders: number }>;
    /** Gives the customer a new random 4-digit order PIN (shared by both profiles of one number). The old PIN stops working at once. */
    resetPin(customerId: string): Promise<{ pin: string }>;
  };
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
    saveSubtype(catId: string, s: { id: string; name: string; active?: boolean; unit?: string }): Promise<void>;
    saveCity(c: City): Promise<void>;
    /** Deletes the city with its zones, pincodes and prices. Refused while a vendor has a shop there or a pickup is open. */
    deleteCity(id: string): Promise<void>;
  };
  /** Zones are price groups; each pincode belongs to one. */
  zones: {
    list(): Promise<Zone[]>;
    save(z: Zone, copyPricesFrom?: string): Promise<void>;
    /** Deletes the zone and its prices. Its pincodes move to `moveTo` (same city) or are deleted too. */
    delete(id: string, moveTo?: string | null): Promise<void>;
    /** Zones are built from library pincodes of the zone's city district. Area and centre come from the library; a pincode in another zone moves here. */
    addPincodes(zoneId: string, pincodes: string[]): Promise<{ added: number; moved: number; same: number; movedFrom: string[]; approxCentre: string[] }>;
  };
  /** Pincode library from India Post: State > District > Pincode, loaded one district at a time. */
  geo: {
    status(): Promise<{ snapshotDate: string; apiKeySet: boolean; districts: number; pincodes: number }>;
    sourceStates(): Promise<{ name: string }[]>;
    sourceDistricts(state: string): Promise<{ name: string; carved: boolean; districtId: string | null; city: string | null }[]>;
    districts(p: ListParams): Promise<Page<GeoDistrict>>;
    /** Search: pincode, area, district, state. Filters: state, districtId, origin. */
    pincodes(p: ListParams): Promise<Page<GeoPincode>>;
    offices(pincode: string): Promise<{ name: string; kind: string; delivery: boolean; district: string; lat: number | null; lng: number | null }[]>;
    lookup(pincode: string): Promise<GeoLookup[]>;
    loadDistrict(state: string, district: string, source?: 'snapshot' | 'datagov'): Promise<GeoLoadReport>;
    loadNcr(source?: 'snapshot' | 'datagov'): Promise<(GeoLoadReport | { name: string; state: string; error: string })[]>;
    /** New city = State > District. Loads the district's pincodes when needed and links the city to it. */
    addCity(c: { state: string; district: string; name?: string; active: boolean }): Promise<{ cityId: string; name: string; districtId: string; report: GeoLoadReport | null }>;
    linkCity(cityId: string, districtId: string | null): Promise<void>;
    /** Add (no `from`) or edit a library pincode; a different `districtId` than `from` moves it. Kept on reload; audited; never deleted. */
    savePincode(p: { pincode: string; districtId: string; area: string; lat: number | null; lng: number | null; active: boolean; note?: string }, from?: string): Promise<{ warning: string | null }>;
  };
  pincodes: {
    list(p: ListParams): Promise<Page<Pincode>>;
    /** `isNew` refuses a pincode that is already in a zone. */
    save(p: Pincode, isNew?: boolean): Promise<void>;
    delete(pincode: string): Promise<void>;
    /** CSV header: pincode,city,area,lat,lng,zone. Nothing is saved if any row is wrong. `dryRun` checks only. */
    importCsv(csv: string, dryRun: boolean): Promise<{ added: number; updated: number; errors: string[]; saved: boolean }>;
    /** Try a pincode: its zone, and which vendors are in range of its centre. */
    resolve(pincode: string): Promise<ZoneResolution>;
  };
  /** Vendor subscription coupons: free subscription time, made by marketing. No customer coupons exist. */
  coupons: {
    list(): Promise<Coupon[]>;
    save(c: Pick<Coupon, 'id' | 'code' | 'freeDays' | 'maxUses' | 'validTo' | 'active' | 'note'>): Promise<void>;
    redeemFor(couponId: string, vendorId: string): Promise<{ endsAt: string; freeDays: number }>;
    redemptions(couponId?: string): Promise<CouponRedemption[]>;
  };
  /** Customer bonus coupons (permission coupons.manage). Used up only when a pickup is completed. */
  customerCoupons: {
    list(): Promise<CustomerCoupon[]>;
    save(c: Pick<CustomerCoupon, 'id' | 'code' | 'bonusPaise' | 'minValuePaise' | 'categoryIds' | 'maxUses' | 'validTo' | 'active' | 'note'>): Promise<void>;
    uses(couponId?: string): Promise<CustomerCouponUse[]>;
  };
  templates: { list(): Promise<NotificationTemplate[]>; save(t: NotificationTemplate): Promise<void> };
  roles: { list(): Promise<Role[]>; save(r: Role): Promise<void>; /** Roles are switched off, never deleted. Refused while active staff hold the role. */ setActive(id: string, active: boolean): Promise<void> };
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
    /** Adds 1 to 365 days to a paid plan (Active or Grace), or restarts a lapsed one from today. Not for Trial or Free. Needs a reason; logged as a transaction. */
    extendSubscription(vendorId: string, days: number, reason: string): Promise<void>;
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
    /** A new staff member comes back with a one-time password. Show it once. */
    save(s: { email: string; name: string; role: string }): Promise<{ tempPassword?: string }>;
    setActive(email: string, active: boolean): Promise<void>;
    /** Returns a one-time password. Show it once. */
    resetPassword(email: string): Promise<{ tempPassword: string }>;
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
  settings: {
    get(): Promise<Settings>; save(s: Settings): Promise<void>;
    /** One-time vendor setup fee in rupees. 0 means no fee is charged. */
    getSetupFee(): Promise<{ amount: number }>; setSetupFee(amount: number): Promise<{ amount: number }>;
    /** Support phone shown in the apps (10 digit mobile, empty = none). Only a Super Admin can set it. */
    getSupportPhone(): Promise<{ phone: string; canEdit: boolean }>; setSupportPhone(phone: string): Promise<{ phone: string }>;
    /** How long a vendor has to accept an offer. Only a Super Admin can set it (canEdit says whether you are one). */
    getOfferTimeout(): Promise<{ seconds: number; canEdit: boolean }>; setOfferTimeout(seconds: number): Promise<{ seconds: number }>;
  };
  /** Scrap items vendors ask for. Approve adds the item to a category; map points it at an existing item. */
  itemRequests: {
    list(status?: ItemRequest['status']): Promise<ItemRequest[]>;
    pendingCount(): Promise<{ n: number }>;
    approve(id: string, d: { categoryId: string; name?: string; unit?: string; note?: string }): Promise<{ subtypeId: string }>;
    map(id: string, subtypeId: string, note?: string): Promise<void>;
    reject(id: string, note: string): Promise<void>;
  };
  /** Third-party keys. The value is sent once and never comes back; status only says whether a key is set. */
  secrets: { status(): Promise<Record<string, { set: boolean; hint?: string; updatedAt?: string; by?: string }>>; set(name: string, value: string): Promise<void> };
  prices: {
    cities(p: ListParams): Promise<Page<CityPriceRow> & { items: number }>;
    zones(city: string, p: ListParams): Promise<Page<ZonePriceRow> & { items: number }>;
    zone(zoneId: string, segment: Segment): Promise<ZonePrices>;
    zoneNames(city: string): Promise<{ id: string; name: string; active: boolean }[]>;
    copyPreview(from: { zoneId: string; segment: Segment }, to: { zoneId: string; segment: Segment }, overwrite: boolean): Promise<{ add: number; change: number; keep: number }>;
    bulkPreview(scope: BulkScope, percent: number): Promise<BulkPreview>;
    bulkApply(scope: BulkScope, percent: number, note: string): Promise<{ changed: number }>;
  };
  /** What vendors say they pay, by city then zone then item. Vendors count in a zone when one of their service pincodes is in it. */
  vrates: {
    cities(p: ListParams): Promise<Page<CityRateRow>>;
    zones(city: string, p: ListParams): Promise<Page<ZoneRateRow>>;
    zone(zoneId: string, segment: Segment): Promise<ZoneRates>;
    item(zoneId: string, subtypeId: string, p: ListParams): Promise<Page<ItemVendorRate>>;
    /** Every vendor serving the zone (who buys this segment) with their price for each item, to compare side by side. Capped at 40 vendors, best-rated first. */
    compare(zoneId: string, segment: Segment): Promise<ZoneCompare>;
  };
  /** Orders waiting for a vendor to be picked by hand. Feeds the header bell; the live stream (/v1/admin/stream) says when to ask again. */
  alerts: { list(): Promise<{ count: number; items: { orderId: string; area: string; pincode: string; city: string; status: string; slot: string; at: string }[] }> };
  /** Push notifications. Status never includes the key; testPush sends a test to the app signed in with that phone. */
  notifications: {
    status(): Promise<{ configured: boolean; project: string | null; devices: number; queued: number; sent24h: number; failed24h: number }>;
    testPush(phone: string): Promise<{ sent: number }>;
  };
  /** Razorpay. Status returns only the last 4 characters of a key id and whether each secret is set. Switching mode applies on the server at once. */
  razorpay: {
    status(): Promise<RazorpayStatus>;
    setMode(mode: 'test' | 'live'): Promise<void>;
    setKeys(mode: 'test' | 'live', v: { keyId?: string; keySecret?: string; webhookSecret?: string }): Promise<void>;
  };
}

// ---- price pages: city, then zone, then one zone's items. Nothing loads every price at once. ----
export interface CityPriceRow { id: string; name: string; active: boolean; zones: number; activeZones: number; missing: number }
export interface ZonePriceRow { id: string; name: string; city: string; active: boolean; pincodes: number; householdSet: number; industrySet: number }
export interface ZoneQuote { avgPaise: number; minPaise: number; maxPaise: number; vendors: number }
export interface ZonePrices { zone: { id: string; city: string; name: string; active: boolean }; prices: Record<string, number>; quotes: Record<string, ZoneQuote> }
export type BulkScope = { kind: 'zone' | 'city' | 'all'; zoneId?: string; city?: string; segment: Segment | 'both'; categoryId?: string };
export interface BulkPreview { count: number; zones: number; sample: { zone: string; city: string; item: string; segment: Segment; nowPaise: number; nextPaise: number }[] }
export interface CityRateRow { id: string; name: string; vendors: number; withRates: number }
export interface ZoneRateRow { id: string; name: string; city: string; vendors: number; withRates: number }
export interface ZoneRates { zone: { id: string; city: string; name: string }; ours: Record<string, number>; rates: Record<string, ZoneQuote> }
export interface CompareVendor { id: string; shop: string; owner: string; kyc: string; sub: string; rating: number; items: number }
export interface ZoneCompare { zone: { id: string; city: string; name: string }; ours: Record<string, number>; vendors: CompareVendor[]; total: number; rates: Record<string, Record<string, number>> }
export interface ItemVendorRate { id: string; shop: string; owner: string; phone: string; kyc: string; sub: string; paise: number; updatedAt: string }
export type RazorpaySource = 'crm' | 'env' | null;
export interface RazorpayModeStatus { keyIdHint?: string; keyIdSource: RazorpaySource; secretSet: boolean; secretSource: RazorpaySource; webhookSet: boolean; webhookSource: RazorpaySource; ready: boolean }
export interface RazorpayStatus { mode: 'test' | 'live'; test: RazorpayModeStatus; live: RazorpayModeStatus; keysUpdatedAt?: string; keysUpdatedBy?: string }


// ---- HTTP client for the admin API ----
export const API = (import.meta.env.VITE_API_URL as string | undefined) ?? 'http://localhost:8787';

async function post<T>(path: string, body: unknown, file?: Blob): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API}${path}`, {
      method: 'POST', credentials: 'include', headers: { 'content-type': file ? file.type : 'application/json', 'x-requested-with': 'scrapwale-admin' }, body: file ?? JSON.stringify(body ?? {}),
    });
  } catch {
    throw new Error('Cannot reach the server. Check your internet and try again.');
  }
  const text = await res.text();
  const data = text ? JSON.parse(text) : {};
  if (!res.ok) throw new Error(data.message ?? `The server answered ${res.status}.`);
  return data as T;
}
const call = async <T,>(name: string, ...args: unknown[]) => (await post<{ result: T }>(`/v1/admin/rpc/${name}`, { args })).result;

// Cities are needed synchronously by filter boxes, so they are loaded once at sign-in and kept here.
let cityNames: string[] = [];
async function loadCities() {
  try { cityNames = (await call<City[]>('catalog.allCities')).filter((c) => c.active).map((c) => c.name); } catch { cityNames = []; }
}
const namespace = (prefix: string) => new Proxy({}, { get: (_t, method: string) => (...args: unknown[]) => call(`${prefix}.${method}`, ...args) });

export const httpRepo = {
  login: (email: string, password: string) => post('/v1/admin/auth/login', { email, password }),
  async me() { const s = await post<Staff>('/v1/admin/auth/me', {}); if (!cityNames.length) await loadCities(); return s; },
  async changePassword(current: string, next: string) { await post('/v1/admin/auth/password', { current, next }); },
  async logout() { await post('/v1/admin/auth/logout', {}); cityNames = []; },
  dashboard: () => call<Dashboard>('dashboard'),
  health: () => call<Health>('health'),
  orders: namespace('orders'), vendors: new Proxy({}, { get: (_t, m: string) => (m === 'uploadDoc'
    ? async (id: string, kind: string, file: Blob) => (await post<{ result: { kyc: string } }>(`/v1/admin/vendors/${encodeURIComponent(id)}/kyc/${kind}`, null, file)).result
    : (...args: unknown[]) => call(`vendors.${m}`, ...args)) }), ratings: namespace('ratings'), customers: namespace('customers'),
  catalog: new Proxy({ cities: () => cityNames } as object, { get: (t, m: string) => (m === 'cities' ? (t as any).cities : (...args: unknown[]) => call(`catalog.${m}`, ...args)) }),
  zones: namespace('zones'), pincodes: namespace('pincodes'), coupons: namespace('coupons'), customerCoupons: namespace('customerCoupons'), templates: namespace('templates'), roles: namespace('roles'),
  plans: namespace('plans'), payments: namespace('payments'), leads: namespace('leads'), deletions: namespace('deletions'), staff: namespace('staff'),
  audit: namespace('audit'), itemRequests: namespace('itemRequests'), settings: namespace('settings'), secrets: namespace('secrets'), razorpay: namespace('razorpay'), notifications: namespace('notifications'), alerts: namespace('alerts'), prices: namespace('prices'), vrates: namespace('vrates'), geo: namespace('geo'),
} as unknown as Repo;

export const repo: Repo = httpRepo;
export type { Segment, Order, Vendor, Payment, Rating, Customer, Lead, Deletion, AuditEntry, EligibleVendor, CorrectedLine, DisputeOutcome, CopyPricesResult, PriceChange, PriceMatrix, Category, City, InvoiceView, Settings, StaffMember, AuditFilterOptions, Role, NotificationTemplate, FeePlan, PlanUsage };
