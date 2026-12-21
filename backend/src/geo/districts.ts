/**
 * How our district names map to India Post's. India Post spells some districts its own way and has not yet moved
 * post offices into districts created recently, so a few districts are built from their parents' pincodes.
 */

/** Lower case, letters only, and spelling variants folded (kh/k, aa/a, ee/i, oo/u, w/v) so "Charkhi Dadri" = "CHARKI DADRI". */
export function norm(s: string): string {
  return s.toLowerCase().replace(/&/g, 'and').replace(/[^a-z]/g, '')
    .replace(/kh/g, 'k').replace(/gh/g, 'g').replace(/bh/g, 'b').replace(/dh/g, 'd').replace(/th/g, 't').replace(/sh/g, 's')
    .replace(/aa/g, 'a').replace(/ee/g, 'i').replace(/oo/g, 'u').replace(/w/g, 'v').replace(/y/g, 'i');
}

/** Other names people use, keyed by norm(name), pointing at India Post's district name. */
export const ALIASES: Record<string, string> = Object.fromEntries(([
  ['Gurgaon', 'GURUGRAM'], ['Mewat', 'NUH'], ['Noida', 'GAUTAM BUDDHA NAGAR'], ['Greater Noida', 'GAUTAM BUDDHA NAGAR'],
  ['Gautam Budh Nagar', 'GAUTAM BUDDHA NAGAR'], ['GB Nagar', 'GAUTAM BUDDHA NAGAR'], ['Narnaul', 'MAHENDRAGARH'],
  ['Allahabad', 'PRAYAGRAJ'], ['Faizabad', 'AYODHYA'], ['Prabuddh Nagar', 'SHAMLI'], ['Panchsheel Nagar', 'HAPUR'],
  ['Bagpat', 'BAGHPAT'], ['Sonepat', 'SONIPAT'], ['Dadri', 'CHARKI DADRI'],
] as const).map(([k, v]) => [norm(k), v]));

/** How we show a district when India Post's spelling is not the official one. Otherwise India Post's name in title case. */
export const DISPLAY: Record<string, string> = {
  'CHARKI DADRI': 'Charkhi Dadri', 'GAUTAM BUDDHA NAGAR': 'Gautam Buddha Nagar', 'SANT KABEER NAGAR': 'Sant Kabir Nagar',
};
export const titleCase = (s: string) => s.toLowerCase().replace(/(^|[\s-])([a-z])/g, (_m, a, b) => a + b.toUpperCase());
export const displayName = (sourceName: string) => DISPLAY[sourceName.toUpperCase()] ?? titleCase(sourceName);

/**
 * Districts that India Post does not list yet. Their pincodes are taken from the parent districts by the post office
 * that serves each pincode (the tehsil towns of the new district). Every pincode loaded this way is marked `inferred`
 * so an admin can check it, and is left out of the parent when the parent is loaded.
 * Pincodes of the parents that are not listed here stay with the parent.
 */
export interface CarvedDistrict { state: string; name: string; from: string[]; pincodes: Record<string, string>; note: string }
export const CARVED: CarvedDistrict[] = [
  {
    state: 'RAJASTHAN', name: 'Deeg', from: ['BHARATPUR'], note: 'Carved out of Bharatpur in 2023.',
    pincodes: {
      '321203': 'Deeg', '321022': 'Kaman', '321205': 'Nagar', '321204': 'Pahari', '321201': 'Kumher', '321202': 'Pengore (Kumher)',
      '321024': 'Sikri', '321206': 'Janoothar', '321023': 'Jurhera (Kaman)',
    },
  },
  {
    state: 'RAJASTHAN', name: 'Khairthal-Tijara', from: ['ALWAR'], note: 'Carved out of Alwar in 2023.',
    pincodes: {
      '301404': 'Khairthal', '301405': 'Kishangarh Bas', '301411': 'Tijara', '301702': 'Kotkasim', '301407': 'Mundawar',
      '301403': 'Harsoli', '301019': 'Bhiwadi', '301707': 'Tapukara',
    },
  },
  {
    state: 'RAJASTHAN', name: 'Kotputli-Behror', from: ['ALWAR', 'JAIPUR'], note: 'Carved out of Alwar and Jaipur in 2023.',
    pincodes: {
      '301701': 'Behror', '301714': 'Behror', '301402': 'Bansur', '301705': 'Neemrana', '301704': 'Mandhan', '301706': 'Shahjahanpur (Neemrana)',
      '301024': 'Narayanpur', '303108': 'Kotputli', '303102': 'Viratnagar', '303106': 'Paota', '303105': 'Nareda (Kotputli)', '303107': 'Pragpura (Paota)',
    },
  },
];

/** The NCR districts we load first (NCR Planning Board list), as people write them. Delhi is a separate state. */
export const NCR: { state: string; districts: string[] }[] = [
  { state: 'Haryana', districts: ['Bhiwani', 'Charkhi Dadri', 'Faridabad', 'Gurugram', 'Jhajjar', 'Jind', 'Karnal', 'Mahendragarh', 'Nuh', 'Palwal', 'Panipat', 'Rewari', 'Rohtak', 'Sonipat'] },
  { state: 'Uttar Pradesh', districts: ['Baghpat', 'Bulandshahr', 'Gautam Buddha Nagar', 'Ghaziabad', 'Hapur', 'Meerut', 'Muzaffarnagar', 'Shamli'] },
  { state: 'Rajasthan', districts: ['Alwar', 'Bharatpur', 'Deeg', 'Khairthal-Tijara', 'Kotputli-Behror'] },
];

/** Plain edit distance, for "did you mean" when a name does not match. */
export function distance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
