// The support number shown in the customer and vendor apps (Call and WhatsApp). Settings key support_phone, stored as 91 + 10 digits.
import type { Db } from './db.js';
import { pool } from './db.js';

export async function supportPhone(db: Db = pool): Promise<string> {
  const v = ((await db.query(`select value from settings where key = 'support_phone'`)).rows[0]?.value ?? '').trim();
  return /^91[6-9]\d{9}$/.test(v) ? v : '';
}
