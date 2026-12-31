// The vendor transaction log: trial, plan, payment, invoice, coupon and refund events. Rows are only ever added.
import type { Db } from './db.js';
import type { VendorTxKind } from '../../admin-crm/src/data/types.js';

export interface LedgerRow {
  vendorId: string; kind: VendorTxKind; actor: string; plan?: string | null; amountPaise?: number; gstPaise?: number;
  paymentId?: string; invoice?: string | null; method?: string; startsAt?: Date | null; endsAt?: Date | null; note?: string; orderId?: string;
}
/** Write it in the same transaction as the change it describes. The same payment and kind is only logged once. */
export async function logVendorTx(db: Db, r: LedgerRow) {
  await db.query(
    `insert into vendor_transactions (vendor_id, kind, actor, plan, amount_paise, gst_paise, payment_id, invoice, method, starts_at, ends_at, note, order_id)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) on conflict (payment_id, kind) where payment_id is not null do nothing`,
    [r.vendorId, r.kind, r.actor, r.plan ?? null, r.amountPaise ?? null, r.gstPaise ?? null, r.paymentId ?? null, r.invoice ?? null, r.method ?? null, r.startsAt ?? null, r.endsAt ?? null, r.note ?? '', r.orderId ?? null]);
}
