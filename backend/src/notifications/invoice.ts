// The pickup invoice sent to the customer on WhatsApp. Made from the order when it is needed; nothing is stored.
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import PDFDocument from 'pdfkit';
import type { Db } from '../db.js';
import { istDate, qty, rupee } from './waText.js';

const FONTS = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'assets', 'fonts'); // Hind: Latin, Devanagari and the rupee sign

export interface Invoice {
  number: string; orderId: string; date: string;
  customer: string; address: string;
  vendors: { shop: string; gstin: string | null; lines: { name: string; qty: string; rate: string; amountPaise: number }[] }[];
  totalPaise: number;
}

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
  let paidAt: Date | null = null;
  for (const r of rows) {
    if (!vendors.has(r.aid)) vendors.set(r.aid, { shop: r.shop, gstin: r.gstin, lines: [] });
    vendors.get(r.aid)!.lines.push({ name: r.subtype, qty: qty(r.actual_kg, r.unit), rate: `${rupee(r.rate_paise)}/${r.unit ?? 'kg'}`, amountPaise: Math.round(r.actual_kg * r.rate_paise) });
    if (r.paid_at && (!paidAt || r.paid_at > paidAt)) paidAt = r.paid_at;
  }
  return {
    number: `INV-${o.id}`, orderId: o.id, date: istDate(paidAt ?? new Date()), customer: o.customer,
    address: [o.address_line, o.area, o.pincode].filter(Boolean).join(', '), vendors: [...vendors.values()], totalPaise: o.total_paise ?? 0,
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

    doc.font('b').fontSize(22).fillColor(GREEN).text('Scrapwale', L, y);
    doc.font('b').fontSize(16).fillColor(INK).text('Pickup invoice', L, y + 4, { width: R - L, align: 'right' });
    y += 48;
    doc.font('r').fontSize(10).fillColor(INK);
    const facts = `Invoice no: ${inv.number}\nOrder: ${inv.orderId}\nDate: ${inv.date}`;
    const to = `${inv.customer}\n${inv.address}`;
    doc.text(facts, 345, y, { width: 200, align: 'right' });
    doc.font('b').text('Sold by (customer)', L, y).font('r').text(to, L, doc.y, { width: 280 });
    y = Math.max(doc.y, y + 50) + 18;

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
    room(90);
    // A dispute can be settled at an amount that is not the sum of the lines.
    const diff = inv.totalPaise - inv.vendors.flatMap((v) => v.lines).reduce((s, l) => s + l.amountPaise, 0);
    if (diff) { doc.font('r').text('Adjustment after review', L, y).text(rupee(diff), 455, y, { width: 90, align: 'right' }); y += 20; }
    rule(INK); y += 8;
    doc.font('b').fontSize(13).fillColor(INK).text('Total paid to customer', L, y).text(rupee(inv.totalPaise), 400, y, { width: 145, align: 'right' });
    y += 36;
    doc.font('r').fontSize(9).fillColor(SOFT).text('The vendor pays the customer directly. Scrapwale arranges the pickup and is not the buyer or seller. This is a record of the pickup, not a GST tax invoice.', L, y, { width: R - L });
    doc.end();
  });
}
