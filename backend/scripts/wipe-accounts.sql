-- ONE-OFF: erases every customer and vendor account and everything that hangs off them
-- (orders, items, ratings, payments, KYC records, addresses, devices, sign-in codes and sessions, leads, deletion requests).
-- KEEPS: staff and roles, cities/zones/pincodes, categories, prices, fee plans, coupons, templates, settings, secrets, audit log.
-- Cannot be undone. Take a backup first:  pg_dump -Fc scrapwale > before-wipe.dump
-- Run:  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f backend/scripts/wipe-accounts.sql
-- Then delete the uploaded files:  rm -rf "$UPLOAD_DIR"/*   (KYC photos, pickup photos)
begin;

select 'before' as step, (select count(*) from customers) customers, (select count(*) from vendors) vendors,
       (select count(*) from orders) orders, (select count(*) from users) users;

-- CASCADE reaches every table that references these three (orders, order_*, ratings, payments, vendor_*, customer_*,
-- coupon_redemptions, gateway_orders, setup_fee_orders, refresh_tokens, device_tokens, notifications).
truncate table customers, vendors, users restart identity cascade;
-- Tables with no foreign key to them.
-- Only tables that exist in this database (some are added by later migrations).
do $$
declare t text;
begin
  foreach t in array array['otp_challenges','notification_log','wa_outbox','whatsapp_optouts','deletions','phone_conflicts','push_outbox','device_tokens','notifications'] loop
    if to_regclass(t) is not null then execute format('truncate table %I restart identity cascade', t); end if;
  end loop;
end $$;
delete from leads;

select 'after' as step, (select count(*) from customers) customers, (select count(*) from vendors) vendors,
       (select count(*) from orders) orders, (select count(*) from users) users,
       (select count(*) from categories) categories_kept, (select count(*) from staff) staff_kept, (select count(*) from zones) zones_kept;

commit;
