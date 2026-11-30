export const rupees = (paise?: number) =>
  paise === undefined ? '-' : '₹' + (paise / 100).toLocaleString('en-IN', { minimumFractionDigits: paise % 100 ? 2 : 0, maximumFractionDigits: 2 });

const REF = new Date('2026-11-12T10:30:00+05:30').getTime();
export function when(iso: string) {
  const d = new Date(iso);
  return d.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
}
export function ago(iso: string) {
  const min = Math.round((Math.max(REF, Date.now() < REF ? REF : Date.now()) - +new Date(iso)) / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  if (min < 1440) return `${Math.floor(min / 60)} h ago`;
  return `${Math.floor(min / 1440)} d ago`;
}
