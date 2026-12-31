import type { Vendor } from './types';

/** The file kind as the reviewer reads it. Aadhaar has two photos, front and back. */
const DOC_LABELS: Record<string, string> = {
  selfie: 'Selfie', id_proof: 'Aadhaar front', id_proof_back: 'Aadhaar back', shop_photo: 'Shop photo', pan: 'PAN card',
  business_proof: 'Business proof', gst_cert: 'GST certificate', scale_photo: 'Scale photo',
};
export const docLabel = (kind: string) => DOC_LABELS[kind] ?? kind;
/** Every kind of KYC file, in the order staff ask for them. */
export const DOC_KINDS = Object.keys(DOC_LABELS);
export const docLabels = (kinds: string[]) => kinds.map(docLabel).join(', ');

export interface KycView {
  tone: 'err' | 'warn' | 'ok';
  title: string;
  /** Plain sentences: why, and what happens next. */
  lines: string[];
  /** Why Approve is off. Empty when it can be pressed. */
  approveBlock: string;
  /** Why Reject is off. Empty when it can be pressed. */
  rejectBlock: string;
  /** Every file arrived but was never sent: the admin can take them for review. */
  canTake: boolean;
  /** The ball is in the vendor's court. */
  canRemind: boolean;
}

/** One place that decides what the CRM says about a vendor's KYC, and which actions are possible. */
export function kycView(v: Pick<Vendor, 'kyc' | 'kycReason' | 'kycDocs' | 'kycGaps'>): KycView {
  const g = v.kycGaps ?? { missing: [], redo: [], unsent: [], needsUpi: false, ready: false };
  const open = v.kycDocs.filter((d) => d.review?.ok !== true).map((d) => d.kind);
  const gaps = [
    g.missing.length > 0 && `Missing files: ${docLabels(g.missing)}.`,
    g.redo.length > 0 && `New photo still needed: ${docLabels(g.redo)}.`,
    g.needsUpi && 'UPI ID is missing (the vendor adds it with KYC, or you add it with Edit details).',
    g.unsent.length > 0 && `Uploaded but not sent for review: ${docLabels(g.unsent)}.`,
  ].filter((x): x is string => !!x);
  // Approve needs at least one file and every file marked OK.
  const notReviewed = !v.kycDocs.length ? 'There are no KYC files to approve.' : open.length ? `Mark every file OK first. Still open: ${docLabels(open)}.` : '';

  switch (v.kyc) {
    case 'Incomplete': {
      const why = 'The vendor has not sent KYC, so there is nothing to approve or reject yet.';
      return { tone: 'err', title: 'KYC not sent by the vendor', approveBlock: why, rejectBlock: why, canTake: g.ready, canRemind: true,
        lines: [why, ...gaps, g.ready ? 'Every file has arrived. Take them for review to get the approve and reject options.' : 'Approve and Reject open once the vendor sends everything from the vendor app, or you upload the missing files below.'] };
    }
    case 'Rejected':
      return { tone: 'err', title: 'KYC rejected, waiting for the vendor to fix it', approveBlock: g.missing.length ? `Missing files: ${docLabels(g.missing)}.` : notReviewed, rejectBlock: 'This vendor is already rejected.',
        canTake: g.ready && (g.unsent.length > 0 || v.kycDocs.some((d) => d.uploadedBy && !d.review)), canRemind: true, lines: [`Reason the vendor sees: ${v.kycReason || 'none was written.'}`, ...gaps] };
    case 'Pending':
      return { tone: 'warn', title: 'KYC waiting for your decision', approveBlock: notReviewed, rejectBlock: '', canTake: false, canRemind: false,
        lines: [notReviewed || 'Every file is marked OK. You can approve this vendor.', ...(g.missing.length ? [`Missing files: ${docLabels(g.missing)}. Reject KYC to ask for them.`] : [])] };
    default:
      return { tone: 'ok', title: 'KYC approved', lines: [], approveBlock: 'This vendor is already approved.', rejectBlock: '', canTake: false, canRemind: false };
  }
}

/** A WhatsApp chat with the vendor, with the list of what is needed already typed. */
export function whatsappLink(v: Pick<Vendor, 'phone' | 'owner' | 'kyc' | 'kycReason' | 'kycGaps'>) {
  const g = v.kycGaps;
  const need = [...(g?.missing ?? []), ...(g?.redo ?? [])].map((k) => `- ${docLabel(k)}`);
  if (g?.needsUpi) need.push('- UPI ID');
  const text = [`Hello ${v.owner}, your Scrapwale KYC is not complete, so your shop cannot get pickups yet.`,
    ...(v.kyc === 'Rejected' && v.kycReason ? [`Please fix: ${v.kycReason}`] : []),
    ...(need.length ? ['We still need:', ...need] : []), 'Please open the Scrapwale vendor app and send it for review.'].join('\n');
  return `https://wa.me/91${v.phone.replace(/\D/g, '').slice(-10)}?text=${encodeURIComponent(text)}`;
}
