-- Vendor fixes: KYC after onboarding, one-time setup fee, fixed completion PIN, one role per mobile number.
-- Nothing here deletes or rewrites existing rows except the new columns it fills in.

-- 1. Vendors can finish onboarding with kyc = 'Incomplete' (no documents sent yet). Sending documents moves them to 'Pending'.
alter table vendors add column onboarding_skipped boolean not null default false;

-- 2. One-time setup fee. The amount is the settings key vendor_setup_fee (rupees, 0 or missing = no fee).
alter table vendors add column setup_fee_paid_at timestamptz;
alter table vendors add column setup_fee_paise int;
alter table vendors add column setup_fee_payment_id text;
alter table vendors add column setup_fee_waived_at timestamptz;
alter table vendors add column setup_fee_waived_by text;
-- Safe default for vendors that already exist: they joined before the fee, so they never owe it.
update vendors set setup_fee_waived_at = now(), setup_fee_waived_by = 'Migration 017 (existing vendor)';

create table setup_fee_orders (
  id text primary key,                 -- Razorpay order id
  token text not null unique,          -- unguessable key of the web checkout page the app opens
  vendor_id text not null references vendors(id),
  amount_paise int not null check (amount_paise > 0),
  mode text not null check (mode in ('test','live')),
  status text not null default 'Created' check (status in ('Created','Paid')),
  payment_id text, created_at timestamptz not null default now(), paid_at timestamptz
);
create index on setup_fee_orders (vendor_id, created_at);

-- 3. Completion PIN: fixed per customer, filled in for everyone who exists now. Profiles of one phone number share a PIN.
alter table customers add column pin text;
update customers set pin = lpad(floor(random() * 10000)::int::text, 4, '0');
update customers c set pin = f.pin from (
  select distinct on (user_id) user_id, pin from customers where user_id is not null order by user_id, joined_at, id
) f where c.user_id = f.user_id;
alter table customers alter column pin set not null;
alter table customers alter column pin set default lpad(floor(random() * 10000)::int::text, 4, '0');
alter table customers add constraint customers_pin_format check (pin ~ '^[0-9]{4}$');

-- Wrong-PIN counter and lock, per accepted pickup.
alter table vendor_trips add column pin_fails int not null default 0;
alter table vendor_trips add column pin_locked_until timestamptz;

-- 4. One role per mobile number. Existing clashes are only listed (npm run phones:check shows them), never changed.
create or replace function phone10(p text) returns text language sql immutable as $$ select right(regexp_replace(coalesce(p, ''), '\D', '', 'g'), 10) $$;

create table phone_conflicts (
  phone10 text primary key, customer_ids text[] not null, vendor_ids text[] not null, found_at timestamptz not null default now()
);
insert into phone_conflicts (phone10, customer_ids, vendor_ids)
  select phone10(c.phone), array_agg(distinct c.id), (select array_agg(v.id) from vendors v where phone10(v.phone) = phone10(c.phone))
    from customers c where exists (select 1 from vendors v where phone10(v.phone) = phone10(c.phone)) group by phone10(c.phone);

create function guard_phone_role() returns trigger language plpgsql as $$
begin
  if tg_table_name = 'vendors' and exists (select 1 from customers where phone10(phone) = phone10(new.phone)) then
    raise exception 'This number is already registered as a customer' using errcode = '23505';
  elsif tg_table_name = 'customers' and exists (select 1 from vendors where phone10(phone) = phone10(new.phone)) then
    raise exception 'This number is already registered as a vendor' using errcode = '23505';
  end if;
  return new;
end $$;
-- Runs for new rows and phone changes only, so an existing clash never blocks unrelated updates.
create trigger vendors_phone_role before insert or update of phone on vendors for each row execute function guard_phone_role();
create trigger customers_phone_role before insert or update of phone on customers for each row execute function guard_phone_role();
