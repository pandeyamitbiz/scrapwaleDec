import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { addMonths, financialYear, gstIncluded, validPayment, validWebhook } from '../src/razorpay.js';

const sign = (data: string, secret: string) => createHmac('sha256', secret).update(data).digest('hex');

describe('razorpay', () => {
  it('accepts only the checkout signature made with our key secret', () => {
    const good = sign('order_1|pay_1', 's');
    expect(validPayment('order_1', 'pay_1', good, 's')).toBe(true);
    expect(validPayment('order_1', 'pay_2', good, 's')).toBe(false);
    expect(validPayment('order_1', 'pay_1', good, '')).toBe(false);
    expect(validPayment('order_1', 'pay_1', undefined, 's')).toBe(false);
  });

  it('checks the webhook over the exact bytes', () => {
    expect(validWebhook(Buffer.from('{"a":1}'), sign('{"a":1}', 'w'), 'w')).toBe(true);
    expect(validWebhook(Buffer.from('{"a": 1}'), sign('{"a":1}', 'w'), 'w')).toBe(false);
  });

  it('takes GST out of the price and counts calendar months', () => {
    expect(gstIncluded(11800)).toBe(1800);
    expect(addMonths(new Date('2027-01-31T10:00:00Z'), 1).toISOString()).toBe('2027-02-28T10:00:00.000Z');
    expect(addMonths(new Date('2026-12-16T10:00:00Z'), 12).toISOString()).toBe('2027-12-16T10:00:00.000Z');
    expect(financialYear(new Date('2027-03-31T12:00:00Z'))).toBe('26-27');
    expect(financialYear(new Date('2027-04-01T00:00:00Z'))).toBe('27-28');
  });
});
