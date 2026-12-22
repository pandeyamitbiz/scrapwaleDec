// What still stands between a vendor and a KYC decision: files never sent, files to redo, and files that reached us but were never submitted.
import type { Db } from '../db.js';
import type { KycGaps } from '../../../admin-crm/src/data/types.js';

/** plans/whatsapp-auth-vendor-approval.md section 3. */
export function requiredDocs(type: string) {
  // Aadhaar (or other photo ID): id_proof is the front, id_proof_back the back. Both are required.
  const out = ['selfie', 'id_proof', 'id_proof_back', 'shop_photo'];
  // GST is optional for everyone: a certificate is only checked when the vendor chooses to send one.
  if (type === 'Business') out.push('pan', 'business_proof');
  return out;
}

const LABELS: Record<string, string> = {
  selfie: 'Selfie', id_proof: 'Aadhaar front', id_proof_back: 'Aadhaar back', shop_photo: 'Shop photo', pan: 'PAN card',
  business_proof: 'Business proof', gst_cert: 'GST certificate', scale_photo: 'Scale photo',
};
/** File kinds as staff read them. Same words as admin-crm/src/data/kyc.ts (the server cannot load CRM code at runtime). */
export const docLabels = (kinds: string[]) => kinds.map((k) => LABELS[k] ?? k).join(', ');

/** The newest upload of each KYC file kind made by the app user behind this vendor's mobile number. */
export async function latestUploads(db: Db, phone: string) {
  return (await db.query(
    `select distinct on (f.kind) f.* from vendor_uploads f join users u on u.id = f.user_id
      where right(u.phone, 10) = right(regexp_replace($1, '\\D', '', 'g'), 10) and f.assignment_id is null order by f.kind, f.uploaded_at desc`, [phone])).rows;
}

/** `v` is a vendors row. */
export async function kycGaps(db: Db, v: any): Promise<KycGaps> {
  const uploads = await latestUploads(db, v.phone);
  const sent = (await db.query('select kind, path, review_ok from vendor_kyc_docs where vendor_id = $1', [v.id])).rows;
  const isNew = (kind: string) => uploads.some((u) => u.kind === kind && !sent.some((d) => d.kind === kind && d.path === u.path));
  const missing = requiredDocs(v.vendor_type ?? 'Individual').filter((k) => !isNew(k) && !sent.some((d) => d.kind === k));
  const redo = sent.filter((d) => d.review_ok === false && !isNew(d.kind)).map((d) => d.kind as string);
  const needsUpi = v.vendor_type === 'Individual' && !v.upi_id;
  return {
    missing, redo, needsUpi,
    unsent: uploads.filter((u) => isNew(u.kind)).map((u) => u.kind as string),
    ready: !missing.length && !redo.length && !needsUpi,
  };
}
