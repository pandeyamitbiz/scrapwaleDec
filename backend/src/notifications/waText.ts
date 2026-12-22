// Small text helpers for WhatsApp messages and the invoice.
import type { Lang } from '../whatsapp.js';

export const rupee = (paise: number) => `${paise < 0 ? '-' : ''}₹${(Math.abs(paise) / 100).toLocaleString('en-IN', { minimumFractionDigits: paise % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;
export const qty = (n: number, unit?: string | null) => `${Number(n)} ${unit ?? 'kg'}`;
export const istDate = (d: Date) => new Date(d).toLocaleDateString('en-GB', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric' });

/** Meta refuses values that are empty or hold line breaks, tabs or more than 4 spaces in a row. */
export function param(v: unknown, max = 200) {
  const t = String(v ?? '').replace(/\s+/g, ' ').trim();
  const c = [...t];
  return (c.length > max ? `${c.slice(0, max - 1).join('')}…` : t) || '-';
}

/** "Newspaper 10 kg, Iron 5 kg", cut to whole items when long. */
export function itemList(items: { subtype: string; kg: number; unit?: string | null }[], lang: Lang, max = 5) {
  const shown = items.slice(0, max).map((i) => `${i.subtype} ${qty(i.kg, i.unit)}`).join(', ');
  const more = items.length - max;
  return more > 0 ? `${shown} ${lang === 'hi' ? `और ${more} अन्य` : `and ${more} more`}` : shown;
}
export const slotText = (slot: string | null, lang: Lang) => (slot && slot !== 'ASAP' ? slot : lang === 'hi' ? 'जल्द से जल्द' : 'As soon as possible');
