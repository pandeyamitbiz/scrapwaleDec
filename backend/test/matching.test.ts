import { beforeEach, afterAll, describe, expect, it } from 'vitest';
import { pool, tx } from '../src/db.js';
import { addVendor, reset } from './fixture.js';
import { adminAssign, createOrder, expireOffers, matchOrder, respondOffer } from '../src/matching.js';

const place = (items: string[], o: { customerId?: string; pincode?: string } = {}) =>
  tx((db) => createOrder(db, { customerId: o.customerId ?? 'C1', items: items.map((subtypeId) => ({ subtypeId, estKg: 10 })), pincode: o.pincode ?? '110085', lat: 28.5, lng: 77.0 }));
const asg = async (id: string) => (await pool.query('select a.vendor_id, a.status, a.source, (select array_agg(idx order by idx) from order_items where assignment_id = a.id) as idx from order_assignments a where order_id = $1 order by a.id', [id])).rows;
const order = async (id: string) => (await pool.query('select * from orders where id = $1', [id])).rows[0];

beforeEach(reset);
afterAll(() => pool.end());

describe('pincode matching', () => {
  it('offers the nearest vendor who covers every item, ignoring a nearer vendor who covers only some', async () => {
    await addVendor('NEAR', { offsetLat: 0.01, cats: ['paper'] });
    await addVendor('MID', { offsetLat: 0.02 });
    await addVendor('FAR', { offsetLat: 0.05 });
    const id = await place(['news', 'iron']);
    const a = await asg(id);
    expect(a).toHaveLength(1);
    expect(a[0]).toMatchObject({ vendor_id: 'MID', status: 'Offered', idx: [0, 1] });
    expect((await order(id)).status).toBe('Searching');
  });
  it('prices from the zone and snapshots the rates and the zone on the order', async () => {
    await addVendor('V1');
    const id = await place(['news']);
    const o = await order(id);
    expect(o).toMatchObject({ pincode: '110085', zone_id: 'z1', handled_by: 'Auto', estimate_paise: 10000 });
    await pool.query('update prices set paise = 5000');
    expect((await order(id)).estimate_paise).toBe(10000);
  });
  it('first accept wins and moves the order to Assigned', async () => {
    await addVendor('V1');
    const id = await place(['news', 'iron']);
    await tx((db) => respondOffer(db, 1, true, 'Vendor'));
    const o = await order(id);
    expect(o).toMatchObject({ status: 'Assigned', vendor_id: 'V1', needs_admin: false });
  });
  it('a decline goes to the next nearest vendor and never back to the one who declined', async () => {
    await addVendor('A', { offsetLat: 0.01 }); await addVendor('B', { offsetLat: 0.02 });
    const id = await place(['news']);
    expect((await asg(id))[0].vendor_id).toBe('A');
    await tx((db) => respondOffer(db, 1, false, 'Vendor'));
    const a = await asg(id);
    expect(a.map((x) => [x.vendor_id, x.status])).toEqual([['A', 'Declined'], ['B', 'Offered']]);
    await tx((db) => respondOffer(db, 2, false, 'Vendor'));
    expect((await order(id))).toMatchObject({ status: 'NoVendorFound', needs_admin: true });
  });
  it('an offer that times out is expired and re-planned', async () => {
    await addVendor('A', { offsetLat: 0.01 }); await addVendor('B', { offsetLat: 0.02 });
    const id = await place(['news']);
    await pool.query(`update order_assignments set expires_at = now() - interval '1 second' where status = 'Offered'`);
    expect(await tx((db) => expireOffers(db))).toBe(1);
    const a = await asg(id);
    expect(a.map((x) => [x.vendor_id, x.status])).toEqual([['A', 'Expired'], ['B', 'Offered']]);
  });
  it('splits the order across vendors when nobody covers everything, and sends leftovers to an admin', async () => {
    await addVendor('PAPER', { offsetLat: 0.01, cats: ['paper'] });
    await addVendor('METAL', { offsetLat: 0.02, cats: ['metal'] });
    const id = await place(['news', 'iron', 'pet']);
    const a = await asg(id);
    expect(a.map((x) => [x.vendor_id, x.idx])).toEqual([['PAPER', [0]], ['METAL', [1]]]);
    expect(await order(id)).toMatchObject({ status: 'Searching', needs_admin: true }); // plastic (item 3) has nobody
    await tx(async (db) => { await respondOffer(db, 1, true, 'V'); await respondOffer(db, 2, true, 'V'); });
    // item 3 (plastic) has nobody, so the order is not Assigned and an admin must act
    expect(await order(id)).toMatchObject({ status: 'Searching', needs_admin: true });
    await addVendor('PLASTIC', { offsetLat: 0.03, cats: ['plastic'] });
    await tx((db) => adminAssign(db, id, 'PLASTIC', [], 'ops@t.test'));
    expect(await order(id)).toMatchObject({ status: 'Assigned', needs_admin: false });
  });
  it('limits a split to max_split_vendors', async () => {
    await pool.query(`update settings set value = '2' where key = 'max_split_vendors'`);
    await addVendor('P', { cats: ['paper'] }); await addVendor('M', { cats: ['metal'] }); await addVendor('L', { cats: ['plastic'] });
    const id = await place(['news', 'iron', 'pet']);
    expect((await asg(id)).length).toBe(2);
    expect((await order(id)).needs_admin).toBe(true);
  });
  it('skips vendors who are offline, suspended, not approved, lapsed or of the wrong segment', async () => {
    await addVendor('OFF', { online: false }); await addVendor('SUS', { suspended: true }); await addVendor('PEND', { kyc: 'Pending' });
    await addVendor('LAPSED', { sub: 'Expired' }); await addVendor('SEG', { segments: ['Household'] });
    const id = await place(['news'], { customerId: 'C2' }); // Industry customer
    expect(await asg(id)).toHaveLength(0);
    expect(await order(id)).toMatchObject({ status: 'NoVendorFound', needs_admin: true });
  });
  it('lets a Grace vendor receive orders, and a lapsed vendor finish an order they already hold', async () => {
    await addVendor('GRACE', { sub: 'Grace' });
    const id = await place(['news']);
    expect((await asg(id))[0].vendor_id).toBe('GRACE');
    await tx((db) => respondOffer(db, 1, true, 'Vendor'));
    await pool.query(`update vendors set sub = 'Expired'`);
    expect((await order(id)).status).toBe('Assigned');
    await pool.query(`update orders set status = 'Enroute' where id = $1`, [id]); // pickup continues; nothing in matching pulls the order back
    expect((await order(id)).vendor_id).toBe('GRACE');
  });
  it('offers an order from an unknown pincode of an active city to a vendor of that city', async () => {
    await addVendor('V1');
    const id = await place(['news'], { pincode: '999999' });
    expect(await order(id)).toMatchObject({ status: 'Searching', handled_by: 'Auto', zone_id: null, needs_admin: true });
    const offer = (await asg(id))[0];
    expect(offer.vendor_id).toBe('V1');
    await tx((db) => respondOffer(db, 1, true, 'Vendor'));
    expect(await order(id)).toMatchObject({ status: 'Assigned', needs_admin: false });
  });
  it('puts a scheduled pickup from an unknown pincode on the admin list at once', async () => {
    const id = await tx((db) => createOrder(db, { customerId: 'C1', pincode: '999999', lat: 28.5, lng: 77.0, slot: 'Tomorrow', items: [{ subtypeId: 'news', estKg: 5 }] }));
    expect(await order(id)).toMatchObject({ status: 'Scheduled', needs_admin: true });
  });
  it('sends an order from an unknown pincode to an admin when no vendor can take it', async () => {
    const id = await place(['news'], { pincode: '999999' });
    expect(await order(id)).toMatchObject({ status: 'NoVendorFound', needs_admin: true, zone_id: null });
  });
  it('rematch withdraws old offers and plans again', async () => {
    const id = await place(['news']);
    expect((await order(id)).status).toBe('NoVendorFound');
    await addVendor('LATE');
    await tx((db) => matchOrder(db, id, 'ops@t.test'));
    expect((await asg(id))[0]).toMatchObject({ vendor_id: 'LATE', status: 'Offered' });
  });
  it('admin cannot assign a vendor who does not cover the items', async () => {
    await addVendor('PAPER', { cats: ['paper'] });
    const id = await place(['iron']);
    await expect(tx((db) => adminAssign(db, id, 'PAPER', [], 'ops@t.test'))).rejects.toThrow(/no longer take/);
  });
});

describe('radius', () => {
  it('decides on its own: a vendor in range gets the offer without having ticked the pincode', async () => {
    await addVendor('NOPIN', { pins: [] });
    expect((await asg(await place(['news'])))[0].vendor_id).toBe('NOPIN');
  });
  it('crosses city borders: the nearest vendor in range wins whatever the city, and an admin can pick a far one there too', async () => {
    await addVendor('HOME', { offsetLat: 0.02 });
    await addVendor('NEXTDOOR', { city: 'Gurugram', offsetLat: 0.001, pins: [] });
    await addVendor('FARCITY', { city: 'Gurugram', offsetLat: 0.3, pins: [] });
    const id = await place(['news']);
    expect((await asg(id))[0].vendor_id).toBe('NEXTDOOR');
    await tx((db) => respondOffer(db, 1, false, 'Vendor')); await tx((db) => respondOffer(db, 2, false, 'Vendor'));
    expect((await asg(id)).map((x) => x.vendor_id)).toEqual(['NEXTDOOR', 'HOME']); // FARCITY is outside the radius
    await tx((db) => adminAssign(db, id, 'FARCITY', [], 'admin@t.test'));
    expect(await order(id)).toMatchObject({ status: 'Assigned', vendor_id: 'FARCITY' });
  });
  it('one offer that cannot be expired does not hold up the others', async () => {
    await addVendor('A'); await addVendor('B', { offsetLat: 0.02 });
    const stuck = await place(['news']), ok = await place(['news']);
    await pool.query(`update orders set status = 'Cancelled' where id = $1`, [stuck]);
    await pool.query(`update order_assignments set expires_at = now() - interval '1 second'`);
    await tx((db) => expireOffers(db));
    expect((await asg(ok)).map((x) => [x.vendor_id, x.status])).toEqual([['A', 'Expired'], ['B', 'Offered']]);
  });
  it('automatic matching only offers to vendors within the radius, and moves to the next one inside it', async () => {
    await addVendor('NEAR', { offsetLat: 0.02 }); // 2.2 km
    await addVendor('EDGE', { offsetLat: 0.044 }); // 4.9 km
    await addVendor('OUT', { offsetLat: 0.046 });  // 5.1 km
    const id = await place(['news']);
    expect((await asg(id))[0].vendor_id).toBe('NEAR');
    await tx((db) => respondOffer(db, 1, false, 'Vendor'));
    expect((await asg(id)).map((x) => [x.vendor_id, x.status])).toEqual([['NEAR', 'Declined'], ['EDGE', 'Offered']]);
    await tx((db) => respondOffer(db, 2, false, 'Vendor'));
    expect((await order(id))).toMatchObject({ status: 'NoVendorFound', needs_admin: true }); // OUT is too far
  });
  it('the radius is a setting, and an admin can still hand the order to a far vendor', async () => {
    await addVendor('OUT', { offsetLat: 0.15 });
    await pool.query(`insert into settings (key, value) values ('match_radius_km', '20') on conflict (key) do update set value = excluded.value`);
    expect((await asg(await place(['news'])))[0].vendor_id).toBe('OUT');
    await pool.query(`update settings set value = '5' where key = 'match_radius_km'`);
    const id = await place(['news']);
    expect((await order(id)).status).toBe('NoVendorFound');
    await tx((db) => adminAssign(db, id, 'OUT', [], 'admin@t.test'));
    expect((await order(id)).status).toBe('Assigned');
  });
});
