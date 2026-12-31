export type OrderStatus =
  | 'Scheduled' | 'Searching' | 'Assigned' | 'Enroute' | 'Arrived'
  | 'Verifying' | 'Completed' | 'Cancelled' | 'NoVendorFound' | 'Disputed';

export type Segment = 'Household' | 'Industry';
/** Incomplete = signed up without sending KYC yet. */
export type KycStatus = 'Incomplete' | 'Pending' | 'Approved' | 'Rejected';
export type SubState = 'Trial' | 'Active' | 'Grace' | 'Expired' | 'Free';

export interface OrderEvent { id: number; type: string; actor: string; at: string; note?: string }
export interface OrderItem { category: string; subtype: string; subtypeId?: string; estKg: number; actualKg?: number; ratePaise: number; assignmentId?: number; unit?: string }
export type AssignmentStatus = 'Offered' | 'Accepted' | 'Declined' | 'Expired' | 'Cancelled';
/** One vendor's share of an order. A split order has several; each carries its own items and status. */
export interface OrderAssignment { id: number; vendorId: string; vendor: string; status: AssignmentStatus; source: 'Auto' | 'Admin'; rank: number; distanceKm?: number; offeredAt: string; expiresAt?: string; decidedAt?: string; itemIdx: number[] }
export interface Order {
  id: string; customer: string; customerId: string; phone: string; segment: Segment;
  city: string; area: string; status: OrderStatus; vendorId?: string; vendor?: string;
  createdAt: string; slot: string; estimatePaise: number;
  /** What the customer receives, after charges. */
  totalPaise?: number;
  /** Set when a minimum order value applied to this order. The vendor keeps the charges. Zero amounts mean the order met the minimum. */
  /** The customer's bonus coupon. The vendor pays the bonus with the scrap money. Settled = the pickup is done and the coupon is used up. */
  couponCode?: string; bonusPaise?: number; bonusSettled?: boolean;
  charges?: { minOrderPaise: number; valuePaise: number; pickupPaise: number; otherPaise: number; otherLabel: string };
  items: OrderItem[]; events: OrderEvent[]; disputeReason?: string;
  /** Pickup pin and the price zone it was given. Rates above are a snapshot of this zone's price at booking. */
  lat: number; lng: number; pincode?: string; zoneId?: string; zoneName?: string; zoneWhy: string;
  assignments: OrderAssignment[];
  /** True when an admin has to act: no zone, no vendor found, or some items nobody has taken. */
  needsAdmin: boolean;
  handledBy: 'Auto' | 'Admin'; priceQuotedAt: string; hubNote?: string;
  /** Set when an admin closes a disputed order. The lines above then hold the corrected weights and rates. */
  resolution?: DisputeResolution;
  /** Set when the customer cancelled from the app: the reason they picked and an optional note. */
  cancelReason?: string; cancelNote?: string;
}
/** A photo the vendor took of the scrap while weighing it. */
export interface PickupPhoto {
  id: string; vendor: string; uploadedAt: string;
  /** Where and when the phone took it, and how far that was from the customer's pin (metres). Null on older photos. */
  lat?: number | null; lng?: number | null; accuracyM?: number | null; capturedAt?: string | null; distanceM?: number | null;
}
/** The vendor's phone position at one step of the pickup. */
export interface ProofFix { lat: number; lng: number; accuracyM: number | null; at: string; distanceM: number | null }
export interface OrderProof { allowedM: number; trips: { vendor: string; reached: ProofFix | null; paid: ProofFix | null }[] }
export type DisputeOutcome = 'Accept vendor weights' | 'Accept customer claim' | 'Set corrected weights';
export interface DisputeResolution { outcome: DisputeOutcome; note: string; by: string; at: string; totalBeforePaise?: number; totalPaise: number }
/** One corrected order line: actual kg and rate per kg (paise), in the same order as `Order.items`. */
export interface CorrectedLine { actualKg: number; ratePaise: number }
/** A vendor who may take an order, with straight-line distance from the pickup pin, and which order items they cover. */
export type EligibleVendor = Vendor & { distanceKm: number; coversIdx: number[]; coversAll: boolean; /** Within the match radius setting. */ inRadius: boolean };
/** A file the vendor uploaded for KYC. The file itself is private; the CRM asks for a short-lived link each time. */
export interface KycDoc { id: string; kind: string; fileName: string; mime: string; sizeKb: number; uploadedAt: string; /** Staff member who uploaded it for the vendor. */ uploadedBy?: string; review?: DocReview }
/** The reviewer's verdict on one KYC file. `ok: false` means the vendor must upload a new photo; `note` says why. */
export interface DocReview { ok: boolean; note?: string; by: string; at: string }
/** Set while an admin has suspended a vendor. Separate from the fee plan: a lapsed plan is `sub`, a suspension is this. */
export interface Suspension { reason: string; by: string; at: string }
export type RatingStatus = 'Visible' | 'Comment hidden' | 'Removed';
/**
 * One rating left after a completed order. `Comment hidden` keeps the stars in the average and hides only the words.
 * `Removed` drops both (fake or abusive ratings). Nothing is deleted, and every change is audited.
 */
export interface Rating {
  id: string; orderId: string; direction: 'Customer to vendor' | 'Vendor to customer';
  fromName: string; aboutName: string; vendorId: string; stars: number; comment: string; at: string;
  status: RatingStatus; report?: { by: string; reason: string };
  moderation?: { by: string; at: string; note: string };
  /** Vendor to customer only: each question 1 to 5 (behaviour, ready, accuracy, payment, access). */
  params?: Record<string, number>;
}
/** A vendor asking for a scrap item that is not in the catalog. Only the admin creates items. */
export interface ItemRequest {
  id: string; vendorId: string; vendor: string; phone: string; name: string; categoryId?: string; category?: string; unit: string; note: string;
  status: 'Pending' | 'Approved' | 'Mapped' | 'Rejected'; subtypeId?: string; item?: string; adminNote?: string; decidedBy?: string; decidedAt?: string; at: string;
}
/** What is still missing before a KYC decision. Kinds are file kinds such as `selfie` or `id_proof`. */
export interface KycGaps {
  /** Required files that never reached us. */ missing: string[];
  /** Files marked "needs a new photo" that the vendor has not replaced yet. */ redo: string[];
  /** Files the vendor uploaded without pressing "Send KYC for review", so they are not on the review list. */ unsent: string[];
  /** An individual has not given a UPI ID. */ needsUpi: boolean;
  /** Nothing is missing: the files only have to be sent for review. */ ready: boolean;
}
export interface Vendor {
  kycDocs: KycDoc[];
  id: string; shop: string; owner: string; phone: string; city: string; gstin?: string;
  /** Individual or Business. Older vendors may have none. */ vendorType?: 'Individual' | 'Business'; biz?: string; upiId?: string;
  /** Shop address as typed, and its home pincode. */ address?: string; pincode?: string;
  kyc: KycStatus; kycReason?: string; suspended?: Suspension; online: boolean; sub: SubState; planName: string;
  planEnds?: string;
  /** Set by the first KYC approval, never before it. Empty for older vendors with no record. */ trialStartedAt?: string;
  /** When the paid (or coupon) plan running now started. */ planStartedAt?: string;
  rating: number; completed: number; cancelRate: number;
  categories: string[]; segments: Segment[]; servicePincodes: string[]; joinedAt: string; /** The shop was never pinned on the map: lat/lng is the middle of its pincode. */ locApprox?: boolean;
  /** Hub (shop) location */ lat: number; lng: number;
  /** One-time setup fee. `amount` is the current fee in rupees; paid is also true when an admin waived it (or the vendor joined before the fee). */
  setupFee: { amount: number; paid: boolean; paidAt?: string; waived: boolean };
  kycComplete: boolean; onboardingSkipped: boolean;
  /** Only on `vendors.get`. */ kycGaps?: KycGaps;
  /** True while the vendor gets no new orders: setup fee unpaid, or KYC not sent. */
  pending: boolean;
}
export type VendorTxKind = 'trial_started' | 'trial_extended' | 'plan_extended' | 'plan_paid' | 'setup_fee_paid' | 'setup_fee_waived' | 'payment_failed' | 'refund' | 'coupon' | 'plan_changed' | 'plan_grace' | 'plan_expired' | 'customer_bonus';
/** One line of a vendor's transaction log. `startsAt` to `endsAt` is the time it covers. */
export interface VendorTx {
  id: number; at: string; kind: VendorTxKind; plan?: string; amountPaise?: number; gstPaise?: number; paymentId?: string; invoice?: string; method?: string;
  startsAt?: string; endsAt?: string; actor: string; note?: string; orderId?: string;
}
/** Fields an admin can change on a vendor. Leave a key out to keep it. */
export interface VendorPatch {
  shop?: string; owner?: string; phone?: string; biz?: string; vendorType?: 'Individual' | 'Business'; gstin?: string; upiId?: string;
  address?: string; pincode?: string; lat?: number; lng?: number; serve?: 'household' | 'industry' | 'both';
}
/** When the oldest KYC file was uploaded. For a Pending vendor this is how long they have been waiting. */
export const waitingSince = (v: Vendor) => v.kycDocs.map((d) => d.uploadedAt).sort()[0] ?? v.joinedAt;
export interface Customer {
  id: string; name: string; phone: string; segment: Segment; city: string;
  orders: number; kyc: KycStatus | 'NA'; joinedAt: string; status: 'Active' | 'Suspended';
  /** Fixed 4-digit PIN the customer gives the vendor to complete an order. */
  pin: string;
  /** Set while status is Suspended, which the CRM shows as Blocked. */
  blockedReason?: string; blockedBy?: string; blockedAt?: string;
}
/** Fields an admin can change on a customer. Leave a key out to keep it. */
export interface CustomerPatch { name?: string; phone?: string; city?: string }
/** A vendor or customer who has ratings, for the filter boxes. */
export interface RatingPerson { id: string; name: string; last4: string; ratings: number }
export interface Subtype { id: string; name: string; active?: boolean; unit?: string }
/** Units an item can be priced and counted in. */
export const UNITS: { code: string; label: string; short: string }[] = [
  { code: 'kg', label: 'Kilogram', short: 'kg' }, { code: 'ton', label: 'Tonne', short: 'tonne' }, { code: 'pc', label: 'Piece', short: 'pc' },
  { code: 'nos', label: 'Nos', short: 'nos' }, { code: 'pair', label: 'Pair', short: 'pair' }, { code: 'set', label: 'Set', short: 'set' },
  { code: 'dozen', label: 'Dozen', short: 'dozen' }, { code: 'm', label: 'Metre', short: 'm' }, { code: 'ft', label: 'Foot', short: 'ft' },
  { code: 'l', label: 'Litre', short: 'l' },
];
export const unitShort = (u?: string) => UNITS.find((x) => x.code === (u ?? 'kg'))?.short ?? 'kg';
export interface Category { id: string; name: string; subtypes: Subtype[]; active?: boolean }
/** A city is a district. When linked to the pincode library, `districtId` names it and its pincodes come from India Post. */
export interface City { id: string; name: string; active: boolean; districtId?: string | null; district?: string | null; state?: string | null; pincodes?: number }
/** Pincode library (India Post). */
export interface GeoLoadReport {
  districtId: string; name: string; state: string; source: 'snapshot' | 'datagov'; pincodes: number; offices: number; inferred: number;
  noCentre: string[]; leftToChild: string[]; notFound: string[]; added: number; removed: number; keptManual?: number;
}
export interface GeoDistrict {
  id: string; name: string; state: string; regions: string; pincodes: number; offices: number; inferred: number; carvedFrom: string[];
  source: string | null; loadedAt: string | null; loadedBy: string | null; city: { id: string; name: string; active: boolean } | null;
}
export interface GeoPincode {
  id: string; pincode: string; area: string; district: string; districtId: string; state: string; region: string; division: string;
  lat: number | null; lng: number | null; offices: number; delivery: boolean; origin: 'indiapost' | 'inferred' | 'manual'; note: string;
  city: string | null; zoneId: string | null; zoneName: string | null; /** Other districts that list this pincode too. */ alsoIn: string | null;
  /** Status, never deleted. `manual` = changed by an admin and kept when India Post data is loaded again. */
  active: boolean; manual: boolean; movedFrom: string | null; updatedBy: string | null; updatedAt: string | null;
}
export interface GeoLookup {
  pincode: string; area: string; district: string; districtId: string; state: string; region: string | null; lat: number | null; lng: number | null;
  origin: string; offices: number; city: string | null; cityActive: boolean | null;
}
/** A price group inside a city. Every pincode belongs to exactly one zone; prices are set per zone. */
export interface Zone { id: string; city: string; name: string; active: boolean; pincodeCount?: number }
/** The unit of service area: a 6-digit Indian pincode with a centre point (used for distance). */
export interface Pincode { pincode: string; city: string; area: string; lat: number; lng: number; zoneId: string; active: boolean }
export interface ZoneResolution {
  pincode?: Pincode; zone?: Zone; why: string; holdMin: number;
  /** Vendors who serve this pincode and could take an order now, nearest first. */
  vendors: { vendor: Vendor; km: number }[];
}
export interface Coupon {
  id: string; code: string; kind: 'vendor_subscription'; freeDays: number; maxUses: number; used: number;
  validFrom: string; validTo?: string; active: boolean; note: string; createdBy: string; createdAt: string;
}
/** A bonus coupon for customers: extra money the vendor pays the customer with the scrap money. Scrapwale pays nothing. */
export interface CustomerCoupon {
  id: string; code: string; bonusPaise: number; minValuePaise: number; categoryIds: string[]; categories: string[]; maxUses: number; used: number; inUse: number;
  validFrom: string; validTo?: string; active: boolean; note: string; createdBy: string; createdAt: string;
}
export interface CustomerCouponUse { id: number; couponCode: string; customerId: string; customer: string; orderId: string; bonusPaise: number; at: string }
export type CustomerTxKind = 'coupon_applied' | 'coupon_not_earned' | 'bonus_earned';
export interface CustomerTx { id: number; at: string; kind: CustomerTxKind; orderId?: string; couponCode?: string; amountPaise?: number; vendorId?: string; actor: string; note?: string }
export interface CouponRedemption { id: number; couponCode: string; vendorId: string; vendor: string; at: string; by: string; endsBefore?: string; endsAfter: string }
/** One row of a vendor's own price list, with what we pay-out price is in the vendor's first service pincode zone. */
export interface VendorPriceRow { subtypeId: string; category: string; subtype: string; vendorPaise?: number; ourPaise?: number }
export type TemplateChannel = 'Push' | 'WhatsApp' | 'SMS';
export interface NotificationTemplate {
  id: string; event: string; audience: 'Customer' | 'Vendor'; channel: TemplateChannel;
  variables: string[]; titleEn: string; bodyEn: string; titleHi: string; bodyHi: string;
  active: boolean; updatedAt: string; updatedBy: string;
}
export interface Role { id: string; name: string; permissions: Permission[]; locked: boolean; active: boolean; members: number }
/** key = `${subtypeId}|${zoneId}|${segment}`. Our price only; no fallback. Paise per kg. */
export type PriceMatrix = Record<string, number>;
/** One change to one price cell. `from` is empty when the price was first set. `how` says where the change came from. */
export interface PriceChange { key: string; at: string; by: string; fromPaise?: number; toPaise: number; how: string; note?: string }
export interface CopyPricesResult { added: number; updated: number; skipped: number }
export interface FeePlan {
  id: string; name: string; kind: 'Subscription' | 'One-time'; period: 'Monthly' | 'Quarterly' | 'Half-yearly' | 'Annual' | 'Once';
  pricePaise: number; requirement: 'Free' | 'Compulsory' | 'Optional'; active: boolean;
}
/** How many vendors are on one fee plan, in total and by plan state. Matched by plan name. */
export interface PlanUsage { total: number; byState: Partial<Record<SubState, number>> }
export interface Payment {
  id: string; vendor: string; plan: string; amountPaise: number; gstPaise: number;
  status: 'Captured' | 'Failed' | 'Refunded'; invoice?: string; at: string; method: string;
}
export interface InvoiceView { payment: Payment; vendor: { id: string; shop: string; owner: string; city: string; gstin?: string } | null }
export interface Lead { id: string; kind: 'Contact' | 'Vendor interest'; name: string; phone: string; city: string; message: string; at: string; status: 'New' | 'Contacted' | 'Closed' }
export interface Deletion { id: string; who: string; phone: string; app: 'Customer' | 'Vendor' | 'Web'; requestedAt: string; verified: boolean; status: 'Requested' | 'In progress' | 'Done'; reason: string; note: string }
export interface AuditEntry { id: number; at: string; actor: string; action: string; target: string }
export interface Health {
  listenerAlive: boolean; queueDepth: number; deadJobs: number; failedPushes24h: number;
  failedPayments24h: number; stuckOrders: { id: string; status: OrderStatus; minutes: number }[];
  jobs: { type: string; queued: number; failed: number; dead: number }[];
}
export interface Dashboard {
  today: { orders: number; completed: number; searching: number; noVendor: number };
  kycPending: number; disputes: number; needsAdmin: number; ratingReports: number; onlineVendors: number; expiringSubs: number;
  weekOrders: { day: string; orders: number; completed: number }[];
  recent: Order[];
}
export type Settings = Record<string, string>;

export interface ListParams {
  q?: string; filters?: Record<string, string>; page: number; pageSize: number;
  sort?: { key: string; dir: 'asc' | 'desc' };
}
export interface Page<T> { rows: T[]; total: number }

export type Permission =
  | 'orders.view' | 'orders.dispatch' | 'orders.disputes' | 'ratings.moderate'
  | 'vendors.view' | 'vendors.kyc' | 'vendors.edit' | 'customers.view' | 'customers.edit'
  | 'catalog.edit' | 'pricing.edit' | 'templates.edit' | 'plans.edit' | 'coupons.manage' | 'payments.view' | 'payments.refund'
  | 'leads.view' | 'deletions.manage' | 'audit.view' | 'health.view' | 'settings.edit' | 'roles.edit';

export const PERMISSION_GROUPS: { group: string; items: { key: Permission; label: string }[] }[] = [
  { group: 'Orders', items: [
    { key: 'orders.view', label: 'See orders' }, { key: 'orders.dispatch', label: 'Send to a vendor, cancel' },
    { key: 'orders.disputes', label: 'Resolve reviews' }, { key: 'ratings.moderate', label: 'Hide or remove ratings' }] },
  { group: 'People', items: [
    { key: 'vendors.view', label: 'See vendors' }, { key: 'vendors.kyc', label: 'Decide KYC, suspend' },
    { key: 'vendors.edit', label: 'Edit vendor details, address, prices' },
    { key: 'customers.view', label: 'See customers' }, { key: 'customers.edit', label: 'Edit or suspend customers' }] },
  { group: 'Catalog', items: [
    { key: 'catalog.edit', label: 'Edit scrap catalog and cities' }, { key: 'pricing.edit', label: 'Edit prices' }] },
  { group: 'Money', items: [
    { key: 'plans.edit', label: 'Edit fee plans' }, { key: 'coupons.manage', label: 'Vendor coupons (free subscription time)' }, { key: 'payments.view', label: 'See payments' },
    { key: 'payments.refund', label: 'Refund payments' }] },
  { group: 'Inbox and system', items: [
    { key: 'leads.view', label: 'Website leads' }, { key: 'deletions.manage', label: 'Deletion requests' },
    { key: 'templates.edit', label: 'Notification templates' }, { key: 'audit.view', label: 'Audit log' }, { key: 'health.view', label: 'System health' },
    { key: 'settings.edit', label: 'Settings' }, { key: 'roles.edit', label: 'Roles and permissions' }] },
];

export interface Staff { email: string; name: string; role: string; permissions: Permission[] }
/** One row on the Staff page. `active: false` means disabled: the person cannot sign in and an open session stops at the next call. */
export interface StaffMember { email: string; name: string; role: string; active: boolean; addedAt: string }
/** Filters for the audit log: who, what, and a date range (yyyy-mm-dd, India time). All optional. */
export interface AuditFilterOptions { actors: string[]; actions: string[] }
