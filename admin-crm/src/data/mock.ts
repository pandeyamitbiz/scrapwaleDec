import type {
  AuditEntry, Category, City, Customer, NotificationTemplate, Role, TemplateChannel, Deletion, FeePlan, Lead, Order, OrderEvent, OrderItem, OrderStatus,
  Payment, PriceChange, PriceMatrix, KycDoc, Rating, Segment, Settings, Staff, SubState, Vendor, KycStatus, Zone,
} from './types';
import { assignZone, km, nearestHubs } from './zones';

// Small deterministic PRNG so the mock data is the same on every reload.
let seed = 42;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
const pick = <T,>(a: T[]): T => a[Math.floor(rnd() * a.length)];
const int = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));

const NOW = new Date('2026-11-12T10:30:00+05:30').getTime();
const ago = (min: number) => new Date(NOW - min * 60000).toISOString();

const cities = ['Delhi', 'Noida', 'Gurugram', 'Ghaziabad', 'Faridabad'];
const areas: Record<string, string[]> = {
  Delhi: ['Rohini', 'Dwarka', 'Laxmi Nagar', 'Saket'], Noida: ['Sector 18', 'Sector 62', 'Sector 50'],
  Gurugram: ['DLF Phase 3', 'Sector 56', 'Sohna Road'], Ghaziabad: ['Indirapuram', 'Vaishali'],
  Faridabad: ['Sector 15', 'NIT'],
};
const firstNames = ['Aarav', 'Neha', 'Rohit', 'Sunita', 'Imran', 'Pooja', 'Vikas', 'Anjali', 'Deepak', 'Farhan', 'Meera', 'Sanjay', 'Kavita', 'Arjun', 'Ritu'];
const lastNames = ['Sharma', 'Verma', 'Khan', 'Gupta', 'Singh', 'Yadav', 'Mehta', 'Chauhan', 'Jain', 'Malik'];
const person = () => `${pick(firstNames)} ${pick(lastNames)}`;
const phone = () => `+91 9${int(100, 999)}${int(10000, 99999)}`;

export const categories: Category[] = [
  { id: 'paper', name: 'Paper', subtypes: [{ id: 'newspaper', name: 'Newspaper' }, { id: 'cardboard', name: 'Cardboard' }, { id: 'books', name: 'Books and copies' }] },
  { id: 'plastic', name: 'Plastic', subtypes: [{ id: 'pet', name: 'PET bottles' }, { id: 'hard-plastic', name: 'Hard plastic' }] },
  { id: 'metal', name: 'Metal', subtypes: [{ id: 'iron', name: 'Iron' }, { id: 'aluminium', name: 'Aluminium' }, { id: 'copper', name: 'Copper' }, { id: 'steel', name: 'Steel' }] },
  { id: 'ewaste', name: 'E-waste', subtypes: [{ id: 'cables', name: 'Cables and wires' }, { id: 'batteries', name: 'Batteries' }] },
];

const defaultRate: Record<string, number> = {
  newspaper: 1400, cardboard: 900, books: 1200, pet: 1000, 'hard-plastic': 800,
  iron: 3000, aluminium: 11000, copper: 52000, steel: 4000, cables: 18000, batteries: 7500,
};

// ---- zones: circles (centre + radius) inside each city. Some overlap on purpose. ----
const CITY_CENTRE: Record<string, { lat: number; lng: number }> = {
  Delhi: { lat: 28.6139, lng: 77.209 }, Noida: { lat: 28.5355, lng: 77.391 }, Gurugram: { lat: 28.4595, lng: 77.0266 },
  Ghaziabad: { lat: 28.6692, lng: 77.4538 }, Faridabad: { lat: 28.4089, lng: 77.3178 },
};
const z = (city: string, name: string, lat: number, lng: number, radiusKm: number, priority: number): Zone =>
  ({ id: `${city}-${name}`.toLowerCase().replace(/\s+/g, '-'), city, name, lat, lng, radiusKm, priority, active: true });
export const zones: Zone[] = [
  z('Delhi', 'Rohini', 28.7041, 77.1025, 6, 1), z('Delhi', 'Dwarka', 28.5921, 77.046, 6, 1),
  z('Delhi', 'Laxmi Nagar', 28.6304, 77.2773, 5, 1), z('Delhi', 'Saket', 28.5245, 77.2066, 5, 1),
  z('Noida', 'Sector 18', 28.57, 77.3219, 4, 1), z('Noida', 'Sector 62', 28.627, 77.3649, 4, 1), z('Noida', 'Sector 50', 28.571, 77.368, 3.5, 2),
  z('Gurugram', 'DLF Phase 3', 28.493, 77.094, 4, 1), z('Gurugram', 'Sector 56', 28.424, 77.107, 4, 1), z('Gurugram', 'Sohna Road', 28.403, 77.04, 5, 1),
  z('Ghaziabad', 'Indirapuram', 28.646, 77.369, 4, 1), z('Ghaziabad', 'Vaishali', 28.645, 77.34, 3, 2),
  z('Faridabad', 'Sector 15', 28.395, 77.315, 4, 1), z('Faridabad', 'NIT', 28.38, 77.31, 3, 2),
];
const cityFactor: Record<string, number> = { Delhi: 1, Noida: 0.98, Gurugram: 1.06, Ghaziabad: 0.97, Faridabad: 0.96 };
export const priceMatrix: PriceMatrix = {};
for (const zn of zones) for (const c of categories) for (const s of c.subtypes) {
  for (const seg of ['Household', 'Industry'] as Segment[]) {
    priceMatrix[`${s.id}|${zn.id}|${seg}`] = Math.round(defaultRate[s.id] * cityFactor[zn.city] * (seg === 'Industry' ? 1.08 : 1) / 50) * 50;
  }
}
// Overlapping zones with different prices: the admin screen warns about these.
priceMatrix['newspaper|noida-sector-50|Household'] = 1450;
priceMatrix['iron|noida-sector-50|Industry'] = 3300;
priceMatrix['newspaper|gurugram-dlf-phase-3|Household'] = 1500;
priceMatrix['copper|ghaziabad-vaishali|Household'] = 51000;

export const feePlans: FeePlan[] = [
  { id: 'plan-m', name: 'Monthly', kind: 'Subscription', period: 'Monthly', pricePaise: 49900, requirement: 'Compulsory', active: true },
  { id: 'plan-a', name: 'Annual', kind: 'Subscription', period: 'Annual', pricePaise: 499900, requirement: 'Optional', active: true },
  { id: 'plan-r', name: 'Registration', kind: 'One-time', period: 'Once', pricePaise: 99900, requirement: 'Free', active: false },
];

export const settings: Settings = {
  'trial_days': '30', 'grace_days': '3', 'reminder_days': '7,3,1,0',
  'price_hold_min': '30', 'offer_timeout_s': '45', 'radius_steps_km': '3,5,8', 'max_offers_per_step': '5',
  'customer_cancel_until': 'Assigned', 'review_account_enabled': 'false', 'maintenance_banner': '',
};

// ---- vendors ----
const shopWords = ['Kabadi', 'Traders', 'Recyclers', 'Scrap House', 'Metals', 'Enterprises', 'Waste Co'];
const subStates: SubState[] = ['Trial', 'Active', 'Active', 'Grace', 'Expired', 'Active'];
export const vendors: Vendor[] = Array.from({ length: 22 }, (_, i) => {
  const city = pick(cities);
  const kyc: KycStatus = i < 5 ? 'Pending' : i === 5 ? 'Rejected' : 'Approved';
  const sub = kyc === 'Approved' ? pick(subStates) : 'Trial';
  const owner = person();
  return {
    id: `V${1001 + i}`, shop: `${owner.split(' ')[1]} ${pick(shopWords)}`, owner, phone: phone(), city,
    gstin: rnd() > 0.5 ? `07AAAPA${int(1000, 9999)}A1Z${int(1, 9)}` : undefined,
    kyc, kycReason: kyc === 'Rejected' ? 'Shop photo is blurred. Please upload a clear photo.' : undefined,
    online: kyc === 'Approved' && sub !== 'Expired' && rnd() > 0.4, sub, planName: sub === 'Free' ? 'Free' : 'Monthly',
    planEnds: ago(-int(1, 25) * 1440), rating: Math.round((3.6 + rnd() * 1.3) * 10) / 10,
    completed: kyc === 'Approved' ? int(0, 140) : 0, cancelRate: int(0, 12),
    categories: categories.filter(() => rnd() > 0.4).map((c) => c.name).concat(['Paper']).slice(0, 3),
    segments: rnd() > 0.5 ? ['Household'] : ['Household', 'Industry'], radiusKm: pick([3, 5, 8, 10]),
    joinedAt: ago(int(2, 90) * 1440),
    lat: CITY_CENTRE[city].lat + (((i * 37) % 21) - 10) / 220, lng: CITY_CENTRE[city].lng + (((i * 53) % 21) - 10) / 220,
    kycDocs: [],
  };
});
// KYC files. Placeholders only: the real files live in private storage and open through short-lived links.
vendors.forEach((v, i) => {
  const up = (k: number) => ago((((i * 3 + k) % 9) + 2) * 1440 + 60);
  v.kycDocs = [
    { id: `${v.id}-aadhaar`, kind: 'Aadhaar (owner)', fileName: 'aadhaar-front.jpg', mime: 'image/jpeg', sizeKb: 180 + ((i * 17) % 120), uploadedAt: up(1) },
    { id: `${v.id}-pan`, kind: 'PAN (owner)', fileName: 'pan.jpg', mime: 'image/jpeg', sizeKb: 120 + ((i * 23) % 90), uploadedAt: up(2) },
    { id: `${v.id}-shop`, kind: 'Shop photo', fileName: 'shop-front.jpg', mime: 'image/jpeg', sizeKb: 260 + ((i * 29) % 130), uploadedAt: up(3) },
    ...(v.gstin ? [{ id: `${v.id}-gst`, kind: 'GST certificate', fileName: 'gst-certificate.pdf', mime: 'application/pdf', sizeKb: 90 + ((i * 11) % 60), uploadedAt: up(4) }] : []),
  ];
});

const demoSuspended = vendors.find((v) => v.kyc === 'Approved' && v.sub === 'Active');
if (demoSuspended) { demoSuspended.online = false; demoSuspended.suspended = { reason: 'Customers reported short weight on three pickups.', by: 'Super Admin', at: ago(3 * 1440) }; }

// ---- customers ----
export const customers: Customer[] = Array.from({ length: 40 }, (_, i) => {
  const segment: Segment = rnd() > 0.8 ? 'Industry' : 'Household';
  return {
    id: `C${5001 + i}`, name: person(), phone: phone(), segment, city: pick(cities), orders: int(0, 14),
    kyc: segment === 'Industry' ? pick<KycStatus>(['Approved', 'Approved', 'Pending', 'Rejected']) : 'NA',
    joinedAt: ago(int(1, 80) * 1440), status: i === 7 ? 'Suspended' : 'Active',
  };
});

// ---- orders ----
const ORDER_FLOW: OrderStatus[] = ['Searching', 'Assigned', 'Enroute', 'Arrived', 'Verifying', 'Completed'];
const stateMix: OrderStatus[] = [
  'Searching', 'Searching', 'NoVendorFound', 'Assigned', 'Enroute', 'Arrived', 'Verifying', 'Disputed',
  'Completed', 'Completed', 'Completed', 'Completed', 'Completed', 'Completed', 'Cancelled', 'Scheduled',
];
const allItems = categories.flatMap((c) => c.subtypes.map((s) => ({ c: c.name, s })));

function buildOrder(i: number): Order {
  const status = stateMix[i % stateMix.length];
  const customer = customers[i % customers.length];
  const city = customer.city;
  const created = int(10, 9000);
  const area = pick(areas[city]);
  // Every 32nd order is placed from outside all zones: it is accepted and waits for an admin.
  const outside = i % 32 === 1;
  const home = zones.find((x) => x.city === city && x.name === area)!;
  const c0 = CITY_CENTRE[city];
  const pin = outside ? { lat: c0.lat + 0.3, lng: c0.lng + 0.3 }
    : { lat: home.lat + (((i * 29) % 17) - 8) / 400, lng: home.lng + (((i * 31) % 17) - 8) / 400 };
  const asg = assignZone(zones, pin);
  const items: OrderItem[] = Array.from({ length: int(1, 3) }, () => {
    const it = pick(allItems);
    const kg = int(3, 60);
    const done = status === 'Completed' || status === 'Verifying' || status === 'Disputed';
    return {
      category: it.c, subtype: it.s.name, estKg: kg,
      actualKg: done ? Math.max(1, kg + int(-4, 5)) : undefined,
      ratePaise: asg.zone ? priceMatrix[`${it.s.id}|${asg.zone.id}|${customer.segment}`] : 0,
    };
  });
  const est = items.reduce((a, x) => a + x.estKg * x.ratePaise, 0);
  const tot = items.every((x) => x.actualKg !== undefined)
    ? items.reduce((a, x) => a + (x.actualKg ?? 0) * x.ratePaise, 0) : undefined;
  const hasVendor = !['Searching', 'NoVendorFound', 'Scheduled', 'Cancelled'].includes(status);
  const v = hasVendor ? vendors[5 + (i % (vendors.length - 5))] : undefined;
  const reached = ORDER_FLOW.indexOf(status === 'Disputed' ? 'Verifying' : status);
  const events: OrderEvent[] = ['Created', ...ORDER_FLOW.slice(0, Math.max(reached + 1, 1)).slice(1).map((s) => `Status: ${s}`)].map((t, k) => ({
    id: i * 10 + k, type: t, actor: k === 0 ? 'Customer' : k === 1 && hasVendor ? 'System (matching)' : 'Vendor',
    at: ago(Math.max(created - k * 12, 1)),
  }));
  if (status === 'NoVendorFound') events.push({ id: i * 10 + 8, type: 'No vendor found after last radius step', actor: 'System (matching)', at: ago(Math.max(created - 20, 1)) });
  if (status === 'Cancelled') events.push({ id: i * 10 + 8, type: 'Cancelled', actor: 'Customer', at: ago(Math.max(created - 8, 1)) });
  if (status === 'Disputed') events.push({ id: i * 10 + 9, type: 'Disputed by customer', actor: 'Customer', at: ago(Math.max(created - 40, 1)), note: 'Weight looks lower than what I saw.' });
  return {
    id: `SW-${24100 + i}`, customer: customer.name, customerId: customer.id, phone: customer.phone,
    segment: customer.segment, city, area: outside ? 'Outside all zones' : area, status, vendorId: v?.id, vendor: v?.shop,
    createdAt: ago(created), slot: status === 'Scheduled' ? 'Tomorrow, 10:00 - 12:00' : 'ASAP',
    estimatePaise: est, totalPaise: tot, items, events,
    disputeReason: status === 'Disputed' ? 'Weight looks lower than what I saw.' : undefined,
    lat: pin.lat, lng: pin.lng, zoneId: asg.zone?.id, zoneName: asg.zone ? (asg.zone.city === city ? asg.zone.name : `${asg.zone.name} (${asg.zone.city})`) : undefined, zoneWhy: asg.why,
    handledBy: asg.zone ? 'Auto' : 'Admin', priceQuotedAt: ago(created + int(1, 25)),
    hubNote: status === 'Scheduled' ? (() => {
      const h = nearestHubs(vendors, pin)[0];
      return h ? `Will auto-assign to the nearest hub at slot time: ${h.vendor.shop}, ${km(h.vendor, pin).toFixed(1)} km away.` : 'No eligible hub near this pin. An admin will be told before the slot.';
    })() : undefined,
  };
}
export const orders: Order[] = Array.from({ length: 64 }, (_, i) => buildOrder(i)).sort(
  (a, b) => +new Date(b.createdAt) - +new Date(a.createdAt),
);

// ---- ratings (only for Completed orders; deterministic so the PRNG above is untouched) ----
const STARS = [5, 5, 4, 5, 3, 4, 5, 1, 2, 5, 4, 5, 1, 5, 4];
const GOOD = ['Came on time and weighed in front of me.', 'Very polite, fair weight.', 'Quick pickup, no fuss.', 'Good rate and honest weighing.'];
const MID = ['Okay, a little late.', 'Weight was fine, took long to arrive.'];
const BAD = ['Weighed less than I saw on my scale.', 'Came very late and did not call.'];
// A few that need a moderator: rude words, a phone number (taking deals off the platform), a rival shop, a fake-looking one.
const SPECIAL: Record<number, { stars: number; comment: string; report?: { by: string; reason: string } }> = {
  2: { stars: 1, comment: 'Idiot vendor, total cheat. Never use this useless fool.', report: { by: 'Vendor', reason: 'Abusive language' } },
  5: { stars: 5, comment: 'Great person. Call me directly on 98XXXXXX21 next time, I will give a better rate.', report: { by: 'System', reason: 'Phone number in comment (off-platform deal)' } },
  8: { stars: 1, comment: 'Go to Kumar Traders instead, they are much better than this shop.', report: { by: 'Vendor', reason: 'Names a rival shop' } },
  11: { stars: 1, comment: 'Worst. Worst. Worst. Worst.', report: undefined },
};
export const ratings: Rating[] = (() => {
  const out: Rating[] = [];
  orders.filter((o) => o.status === 'Completed' && o.vendorId).forEach((o, k) => {
    const sp = SPECIAL[k];
    const stars = sp?.stars ?? STARS[k % STARS.length];
    const comment = sp?.comment ?? (stars >= 4 ? GOOD[k % GOOD.length] : stars === 3 ? MID[k % MID.length] : BAD[k % BAD.length]);
    const at = new Date(+new Date(o.createdAt) + 3 * 3600000).toISOString();
    out.push({
      id: `R${8000 + k * 2}`, orderId: o.id, direction: 'Customer to vendor', fromName: o.customer, aboutName: o.vendor ?? '', vendorId: o.vendorId!,
      stars, comment, at, status: 'Visible', report: sp?.report,
    });
    if (k % 3 === 0) out.push({
      id: `R${8001 + k * 2}`, orderId: o.id, direction: 'Vendor to customer', fromName: o.vendor ?? '', aboutName: o.customer, vendorId: o.vendorId!,
      stars: 4 + (k % 2), comment: k % 2 ? 'Prepared the scrap well, paid on time.' : 'Easy pickup.', at, status: 'Visible',
    });
  });
  return out.sort((a, b) => +new Date(b.at) - +new Date(a.at));
})();
/** A vendor's shown rating = average of the stars on Visible and Comment-hidden ratings customers gave them. */
export function recomputeVendorRating(vendorId: string) {
  const v = vendors.find((x) => x.id === vendorId);
  const rs = ratings.filter((r) => r.vendorId === vendorId && r.direction === 'Customer to vendor' && r.status !== 'Removed');
  if (v && rs.length) v.rating = Math.round((rs.reduce((a, r) => a + r.stars, 0) / rs.length) * 10) / 10;
}
vendors.forEach((v) => recomputeVendorRating(v.id));

/** Stand-in for the signed file link: a drawn sample page, watermarked with who opened it. */
export function placeholderDoc(v: Vendor, d: KycDoc, viewer: string): string {
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const wm = Array.from({ length: 6 }, (_, i) => `<text x="${-40 + i * 150}" y="${120 + i * 70}" transform="rotate(-24 300 300)" font-size="20" fill="#000" opacity=".08">${esc(viewer)} ${esc(v.id)}</text>`).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="440" viewBox="0 0 640 440" font-family="Arial,sans-serif">
<rect width="640" height="440" fill="#f4f1ea"/><rect x="24" y="24" width="592" height="392" rx="10" fill="#fff" stroke="#c9c4b8"/>
<text x="48" y="70" font-size="22" font-weight="700" fill="#222">${esc(d.kind)}</text>
<text x="48" y="100" font-size="14" fill="#555">${esc(v.owner)}  ·  ${esc(v.shop)}</text>
<rect x="48" y="124" width="150" height="190" rx="6" fill="#e6e2d8"/><text x="123" y="224" font-size="13" fill="#888" text-anchor="middle">photo</text>
${[0, 1, 2, 3, 4].map((i) => `<rect x="222" y="${132 + i * 34}" width="${i === 4 ? 180 : 330}" height="12" rx="3" fill="#ddd8cc"/>`).join('')}
<text x="48" y="372" font-size="13" fill="#b42318" font-weight="700">SAMPLE ONLY. Not a real document.</text>
<text x="48" y="394" font-size="12" fill="#777">${esc(d.fileName)}  ·  ${d.sizeKb} KB</text>${wm}</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

// ---- payments ----
export const payments: Payment[] = Array.from({ length: 36 }, (_, i) => {
  const v = vendors[5 + (i % (vendors.length - 5))];
  const plan = i % 5 === 0 ? feePlans[1] : feePlans[0];
  const status: Payment['status'] = i === 3 ? 'Failed' : i === 9 ? 'Refunded' : 'Captured';
  return {
    id: `pay_${9000 + i}`, vendor: v.shop, plan: plan.name, amountPaise: plan.pricePaise,
    gstPaise: Math.round(plan.pricePaise * 0.18 / 1.18), status,
    invoice: status === 'Captured' ? `SW/26-27/${String(i + 1).padStart(4, '0')}` : undefined,
    at: ago(int(30, 60 * 24 * 40)), method: pick(['UPI', 'Card', 'Netbanking']),
  };
}).sort((a, b) => +new Date(b.at) - +new Date(a.at));

export const leads: Lead[] = Array.from({ length: 14 }, (_, i) => ({
  id: `L${300 + i}`, kind: i % 3 === 0 ? 'Vendor interest' : 'Contact', name: person(), phone: phone(),
  city: pick(cities), at: ago(int(20, 60 * 24 * 12)), status: pick(['New', 'New', 'Contacted', 'Closed'] as const),
  message: i % 3 === 0 ? 'I run a scrap shop and want to join as a vendor.' : pick(['What is the rate for copper?', 'Do you pick up from offices?', 'Pickup time for Sunday?']),
}));

export const deletions: Deletion[] = Array.from({ length: 6 }, (_, i) => ({
  id: `D${70 + i}`, who: person(), phone: phone(), app: pick(['Customer', 'Vendor', 'Web'] as const),
  requestedAt: ago(int(100, 60 * 24 * 20)), verified: i !== 4, status: (['Requested', 'Requested', 'In progress', 'Done', 'Requested', 'Done'] as const)[i],
}));

/** Newest first is done by the reader; entries are pushed in time order. */
export const priceHistory: PriceChange[] = [
  { key: 'newspaper|gurugram-dlf-phase-3|Household', at: ago(140), by: 'admin@scrapwale.test', fromPaise: 1400, toPaise: 1500, how: 'Edited by hand' },
];

export const audit: AuditEntry[] = [
  { id: 1, at: ago(12), actor: 'ops@scrapwale.test', action: 'Manual dispatch', target: 'SW-24103 to V1012' },
  { id: 2, at: ago(55), actor: 'kyc@scrapwale.test', action: 'KYC approved', target: 'V1008' },
  { id: 3, at: ago(140), actor: 'admin@scrapwale.test', action: 'Price changed', target: 'newspaper Gurugram Household 1400 to 1500' },
  { id: 4, at: ago(300), actor: 'kyc@scrapwale.test', action: 'KYC file viewed', target: 'V1004 GST certificate' },
  { id: 5, at: ago(1500), actor: 'finance@scrapwale.test', action: 'Refund', target: 'pay_9009, Rs 499, duplicate charge' },
];

// ---- staff (mock login) ----
const all = [
  'orders.view', 'orders.dispatch', 'orders.disputes', 'ratings.moderate', 'vendors.view', 'vendors.kyc', 'customers.view', 'catalog.edit',
  'pricing.edit', 'templates.edit', 'plans.edit', 'payments.view', 'payments.refund', 'leads.view', 'deletions.manage', 'audit.view',
  'health.view', 'settings.edit', 'roles.edit',
] as const;
export const staff: Staff[] = [
  { email: 'admin@scrapwale.test', name: 'Admin', role: 'Super Admin', permissions: [...all] },
  { email: 'ops@scrapwale.test', name: 'Ops Lead', role: 'Operations', permissions: ['orders.view', 'orders.dispatch', 'orders.disputes', 'ratings.moderate', 'vendors.view', 'customers.view', 'leads.view', 'health.view'] },
  { email: 'kyc@scrapwale.test', name: 'KYC Reviewer', role: 'KYC reviewer', permissions: ['vendors.view', 'vendors.kyc', 'customers.view'] },
  { email: 'finance@scrapwale.test', name: 'Finance', role: 'Finance', permissions: ['payments.view', 'payments.refund', 'plans.edit', 'vendors.view'] },
];
const T = (id: string, event: string, audience: 'Customer' | 'Vendor', channel: TemplateChannel, variables: string[],
  titleEn: string, bodyEn: string, titleHi: string, bodyHi: string, active = true): NotificationTemplate =>
  ({ id, event, audience, channel, variables, titleEn, bodyEn, titleHi, bodyHi, active, updatedAt: ago(60 * 24 * 6), updatedBy: 'admin@scrapwale.test' });
export const templates: NotificationTemplate[] = [
  T('order-searching', 'Pickup requested', 'Customer', 'Push', ['order_id'], 'Finding a vendor', 'We are finding a vendor near you for order {order_id}.', 'वेंडर ढूँढ रहे हैं', 'ऑर्डर {order_id} के लिए आपके पास वेंडर ढूँढ रहे हैं।'),
  T('order-assigned', 'Vendor accepted', 'Customer', 'Push', ['order_id', 'vendor_shop'], 'Vendor is on the way', '{vendor_shop} accepted order {order_id}.', 'वेंडर मिल गया', '{vendor_shop} ने ऑर्डर {order_id} स्वीकार कर लिया है।'),
  T('order-arrived', 'Vendor arrived', 'Customer', 'Push', ['vendor_shop'], 'Vendor has arrived', '{vendor_shop} is at your door.', 'वेंडर पहुँच गया', '{vendor_shop} आपके दरवाज़े पर है।'),
  T('order-completed', 'Pickup completed', 'Customer', 'Push', ['order_id', 'total'], 'Pickup done', 'Order {order_id} is complete. The vendor pays you {total}.', 'पिकअप पूरा', 'ऑर्डर {order_id} पूरा हुआ। वेंडर आपको {total} देगा।'),
  T('order-no-vendor', 'No vendor found', 'Customer', 'Push', ['order_id'], 'No vendor yet', 'We could not find a vendor for order {order_id}. Please try again.', 'अभी वेंडर नहीं मिला', 'ऑर्डर {order_id} के लिए वेंडर नहीं मिला। कृपया फिर कोशिश करें।'),
  T('offer-new', 'New pickup offer', 'Vendor', 'Push', ['area', 'distance_km', 'est_total'], '{est_total} pickup, {distance_km} km', 'New pickup in {area}. Accept within 45 seconds.', 'नया पिकअप', '{area} में नया पिकअप। 45 सेकंड में स्वीकार करें।'),
  T('kyc-approved', 'KYC approved', 'Vendor', 'Push', ['shop'], 'You are approved', '{shop} is approved. Go online to get orders.', 'आप स्वीकृत हैं', '{shop} स्वीकृत हो गया है। ऑर्डर पाने के लिए ऑनलाइन जाएँ।'),
  T('kyc-rejected', 'KYC rejected', 'Vendor', 'Push', ['reason'], 'Please fix your details', 'Your KYC needs a change: {reason}', 'जानकारी सुधारें', 'आपके KYC में बदलाव चाहिए: {reason}'),
  T('plan-reminder', 'Fee plan reminder', 'Vendor', 'WhatsApp', ['days_left', 'plan', 'amount'], 'Plan ends soon', 'Your {plan} plan ends in {days_left} days. Renew for {amount} to keep getting orders.', 'प्लान जल्द खत्म होगा', 'आपका {plan} प्लान {days_left} दिन में खत्म होगा। ऑर्डर पाते रहने के लिए {amount} में रिन्यू करें।'),
  T('plan-expired', 'Fee plan expired', 'Vendor', 'WhatsApp', ['plan'], 'Plan has ended', 'Your {plan} plan has ended. You are offline until you renew.', 'प्लान खत्म हो गया', 'आपका {plan} प्लान खत्म हो गया है। रिन्यू करने तक आप ऑफलाइन रहेंगे।'),
  T('otp-login', 'Login code', 'Customer', 'WhatsApp', ['code'], 'Your Scrapwale code', '{code} is your Scrapwale code. Do not share it.', 'आपका Scrapwale कोड', '{code} आपका Scrapwale कोड है। इसे किसी को न बताएँ।'),
  T('delete-done', 'Account deleted', 'Customer', 'SMS', [], 'Account deleted', 'Your Scrapwale account and personal details have been removed.', 'अकाउंट हटाया गया', 'आपका Scrapwale अकाउंट और निजी जानकारी हटा दी गई है।', false),
];
export const cityList: City[] = cities.map((name) => ({ id: name.toLowerCase(), name, active: true }));
/** Staff added after the first four. `active` false = disabled. */
export const staffMeta: Record<string, { active: boolean; addedAt: string; authenticatorResetAt?: string }> =
  Object.fromEntries(staff.map((s) => [s.email, { active: true, addedAt: ago(60 * 24 * 40) }]));
export const roles: Role[] = staff.map((s) => ({
  id: s.role.toLowerCase().replace(/\s+/g, '-'), name: s.role, permissions: [...s.permissions], locked: s.role === 'Super Admin', members: 1,
}));
export const MOCK_PASSWORD = 'admin123';
export const MOCK_TOTP = '123456';
export const mockNow = NOW;
