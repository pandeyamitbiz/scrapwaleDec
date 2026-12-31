// The pickup invoice a customer downloads from the app once the order is completed.
// Made from the order each time it is asked for (nothing is stored), so it always matches what the app shows.
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import PDFDocument from 'pdfkit';
import type { Db } from '../db.js';

const FONTS = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'assets', 'fonts'); // Hind: Latin, Devanagari and the rupee sign

export interface InvoiceLine { name: string; qty: string; rate: string; amountPaise: number }
export interface Invoice {
  number: string; orderId: string; date: string; segment: string;
  customer: string; address: string;
  vendors: { shop: string; gstin: string | null; lines: InvoiceLine[] }[];
  /** Scrap value as weighed, before anything else. */
  valuePaise: number;
  /** Extra money from a customer coupon, paid by the vendor. 0 when there is none. */
  bonusPaise: number; couponCode: string | null;
  /** What the vendor kept for coming to the door (below the minimum order value). */
  pickupChargePaise: number; otherChargePaise: number; otherChargeLabel: string;
  /** A dispute can be settled at an amount that is not the sum of the parts. */
  adjustmentPaise: number;
  /** What the customer received. */
  totalPaise: number;
}

const rupee = (paise: number) => {
  const r = paise / 100;
  const sign = r < 0 ? '-' : '';
  return `${sign}₹${Math.abs(r).toLocaleString('en-IN', { minimumFractionDigits: Number.isInteger(Math.abs(r)) ? 0 : 2, maximumFractionDigits: 2 })}`;
};
const qty = (n: number, unit: string | null) => `${Number(n.toFixed(2))} ${unit === 'pc' ? 'pc' : (unit ?? 'kg')}`;
const istDate = (d: Date) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }).format(d);

/** null unless the order is completed. */
export async function loadInvoice(db: Db, orderId: string): Promise<Invoice | null> {
  const o = (await db.query(`select * from orders where id = $1 and status = 'Completed'`, [orderId])).rows[0];
  if (!o) return null;
  const rows = (await db.query(
    `select oi.subtype, oi.actual_kg, oi.rate_paise, oi.unit, a.id as aid, v.shop, v.gstin, t.paid_at
       from order_items oi join order_assignments a on a.id = oi.assignment_id join vendors v on v.id = a.vendor_id
       left join vendor_trips t on t.assignment_id = a.id
      where oi.order_id = $1 and oi.actual_kg > 0 order by a.rank, a.id, oi.idx`, [orderId])).rows;
  const vendors = new Map<number, Invoice['vendors'][number]>();
  let paidAt: Date | null = null, value = 0;
  for (const r of rows) {
    if (!vendors.has(r.aid)) vendors.set(r.aid, { shop: r.shop, gstin: r.gstin, lines: [] });
    const amount = Math.round(r.actual_kg * r.rate_paise);
    value += amount;
    vendors.get(r.aid)!.lines.push({ name: r.subtype, qty: qty(r.actual_kg, r.unit), rate: `${rupee(r.rate_paise)}/${r.unit ?? 'kg'}`, amountPaise: amount });
    if (r.paid_at && (!paidAt || r.paid_at > paidAt)) paidAt = r.paid_at;
  }
  // Columns added by later features read as 0 / null here, so the invoice works with or without them.
  const bonus = Number(o.bonus_paise ?? 0), pickup = Number(o.pickup_charge_paise ?? 0), other = Number(o.other_charge_paise ?? 0), total = Number(o.total_paise ?? 0);
  return {
    number: `INV-${o.id}`, orderId: o.id, date: istDate(paidAt ?? new Date()), segment: o.segment,
    customer: o.customer, address: [o.address_line, o.area, o.pincode].filter(Boolean).join(', '),
    vendors: [...vendors.values()], valuePaise: value, bonusPaise: bonus, couponCode: o.coupon_code ?? null,
    pickupChargePaise: pickup, otherChargePaise: other, otherChargeLabel: (o.other_charge_label as string | null)?.trim() || 'Other charge',
    adjustmentPaise: total - (value + bonus - pickup - other), totalPaise: total,
  };
}

export function invoicePdf(inv: Invoice): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 50, info: { Title: `Invoice ${inv.number}`, Author: 'Scrapwale' } });
    const parts: Buffer[] = [];
    doc.on('data', (b: Buffer) => parts.push(b)).on('end', () => resolve(Buffer.concat(parts))).on('error', reject);
    doc.registerFont('r', join(FONTS, 'Hind-Regular.ttf')).registerFont('b', join(FONTS, 'Hind-Bold.ttf'));
    const L = 50, R = 545, BOTTOM = 760, INK = '#1f2937', SOFT = '#6b7280', GREEN = '#0f7a5a';
    let y = 50;
    const room = (h: number) => { if (y + h > BOTTOM) { doc.addPage(); y = 50; } };
    const rule = (color = '#d1d5db') => { doc.moveTo(L, y).lineTo(R, y).lineWidth(1).strokeColor(color).stroke(); };
    /** A label on the left and an amount on the right. */
    const row = (label: string, amount: string, o: { bold?: boolean; color?: string } = {}) => {
      room(20);
      doc.font(o.bold ? 'b' : 'r').fontSize(o.bold ? 12 : 10).fillColor(o.color ?? INK).text(label, L, y, { width: 330 }).text(amount, 400, y, { width: 145, align: 'right' });
      y += o.bold ? 22 : 18;
    };

    doc.font('b').fontSize(22).fillColor(GREEN).text('Scrapwale', L, y);
    doc.font('b').fontSize(16).fillColor(INK).text('Pickup invoice', L, y + 4, { width: R - L, align: 'right' });
    y += 48;
    doc.font('r').fontSize(10).fillColor(INK);
    const facts = `Invoice no: ${inv.number}\nOrder ID: ${inv.orderId}\nDate: ${inv.date}\nProfile: ${inv.segment === 'Industry' ? 'Business (industry scrap)' : 'Household'}`;
    doc.text(facts, 345, y, { width: 200, align: 'right' });
    doc.font('b').text('Sold by (customer)', L, y).font('r').text(`${inv.customer}\n${inv.address}`, L, doc.y, { width: 280 });
    y = Math.max(doc.y, y + 60) + 18;

    for (const v of inv.vendors) {
      room(70);
      doc.font('b').fontSize(10).fillColor(INK).text(`Bought by (vendor): ${v.shop}${v.gstin ? `   GSTIN ${v.gstin}` : ''}`, L, y, { width: R - L });
      y = doc.y + 6;
      doc.fontSize(9).fillColor(SOFT).text('Item', L, y).text('Weight / qty', 270, y, { width: 80, align: 'right' }).text('Rate', 360, y, { width: 85, align: 'right' }).text('Amount', 455, y, { width: 90, align: 'right' });
      y += 16; rule(); y += 6;
      doc.font('r').fontSize(10).fillColor(INK);
      for (const l of v.lines) {
        const h = doc.heightOfString(l.name, { width: 210 });
        room(h + 6);
        doc.text(l.name, L, y, { width: 210 }).text(l.qty, 270, y, { width: 80, align: 'right' }).text(l.rate, 360, y, { width: 85, align: 'right' }).text(rupee(l.amountPaise), 455, y, { width: 90, align: 'right' });
        y += h + 6;
      }
      y += 12;
    }

    // What was paid, step by step.
    room(150);
    doc.font('b').fontSize(10).fillColor(INK).text('Payment summary', L, y);
    y += 18; rule(); y += 8;
    row('Scrap value (as weighed)', rupee(inv.valuePaise));
    if (inv.bonusPaise) row(inv.couponCode ? `Bonus coupon ${inv.couponCode} (paid by the vendor)` : 'Bonus coupon (paid by the vendor)', `+ ${rupee(inv.bonusPaise)}`, { color: GREEN });
    if (inv.pickupChargePaise) row('Pickup charge (small order)', `- ${rupee(inv.pickupChargePaise)}`);
    if (inv.otherChargePaise) row(inv.otherChargeLabel, `- ${rupee(inv.otherChargePaise)}`);
    if (inv.adjustmentPaise) row('Adjustment after review', `${inv.adjustmentPaise < 0 ? '-' : '+'} ${rupee(Math.abs(inv.adjustmentPaise))}`);
    y += 2; rule(INK); y += 8;
    row('Total paid to customer', rupee(inv.totalPaise), { bold: true });
    y += 14;
    room(40);
    doc.font('r').fontSize(9).fillColor(SOFT).text('The vendor pays the customer directly. Scrapwale arranges the pickup and is not the buyer or seller. This is a record of the pickup, not a GST tax invoice.', L, y, { width: R - L });
    doc.end();
  });
}
