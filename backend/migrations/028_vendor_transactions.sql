-- When the trial and the paid plan really started. trial_started_at is only ever set by a KYC approval.
alter table vendors add column trial_started_at timestamptz;
alter table vendors add column plan_started_at timestamptz;

-- Everything that happened to a vendor's subscription and money, one row per event. Rows are added, never edited.
create table vendor_transactions (
  id bigserial primary key,
  vendor_id text not null references vendors(id) on delete cascade,
  at timestamptz not null default now(),
  kind text not null check (kind in ('trial_started','trial_extended','plan_paid','setup_fee_paid','setup_fee_waived','payment_failed','refund','coupon','plan_changed','plan_grace','plan_expired')),
  plan text,
  amount_paise int, gst_paise int, payment_id text, invoice text, method text,
  starts_at timestamptz, ends_at timestamptz,
  actor text not null, note text not null default ''
);
create index on vendor_transactions (vendor_id, at desc, id desc);
-- The payment page and the webhook can both report one payment.
create unique index vendor_transactions_payment on vendor_transactions (payment_id, kind) where payment_id is not null;

-- ---- Existing vendors: only what the records prove. Unknown dates stay empty. ----
update vendors v set trial_started_at = a.at
  from (select target, min(at) as at from audit_log where action = 'KYC approved' group by target) a
 where a.target = v.id and v.sub <> 'Free';
update vendors v set plan_started_at = coalesce(
    (select max(p.at) from payments p where p.vendor_id = v.id and p.status = 'Captured' and p.plan <> 'Setup fee'),
    (select max(r.at) from coupon_redemptions r where r.vendor_id = v.id and v.sub = 'Active'))
 where v.sub <> 'Trial' and v.sub <> 'Free';

insert into vendor_transactions (vendor_id, at, kind, plan, starts_at, actor, note)
  select id, trial_started_at, 'trial_started', 'Trial', trial_started_at, 'Earlier records', 'KYC approved' from vendors where trial_started_at is not null;
insert into vendor_transactions (vendor_id, at, kind, plan, amount_paise, gst_paise, payment_id, invoice, method, actor, note)
  select vendor_id, at, case when status = 'Failed' then 'payment_failed' when plan = 'Setup fee' then 'setup_fee_paid' else 'plan_paid' end,
         plan, amount_paise, gst_paise, id, invoice, method, 'Earlier records', '' from payments where vendor_id is not null;
insert into vendor_transactions (vendor_id, at, kind, plan, amount_paise, gst_paise, payment_id, invoice, method, actor, note)
  select p.vendor_id, coalesce(a.at, p.at), 'refund', p.plan, p.amount_paise, p.gst_paise, p.id, p.invoice, p.method, coalesce(a.actor, 'Earlier records'), ''
    from payments p left join lateral (select at, actor from audit_log where action = 'Refund' and target like p.id || ',%' order by at limit 1) a on true
   where p.vendor_id is not null and p.status = 'Refunded';
insert into vendor_transactions (vendor_id, at, kind, plan, starts_at, ends_at, actor, note)
  select r.vendor_id, r.at, 'coupon', v.plan_name, greatest(r.ends_before, r.at), r.ends_after, r.by, c.code || ', ' || c.free_days || ' free days'
    from coupon_redemptions r join coupons c on c.id = r.coupon_id join vendors v on v.id = r.vendor_id;
insert into vendor_transactions (vendor_id, at, kind, actor, note)
  select id, setup_fee_waived_at, 'setup_fee_waived', setup_fee_waived_by, '' from vendors
   where setup_fee_waived_at is not null and setup_fee_waived_by not like 'Migration%';

-- Set when staff uploaded the file for the vendor.
alter table vendor_kyc_docs add column uploaded_by text;

-- Editing customers is its own permission. Roles that can see customers and edit vendors get it.
insert into role_permissions (role_id, permission)
select a.role_id, 'customers.edit' from role_permissions a join role_permissions b on b.role_id = a.role_id and b.permission = 'vendors.edit'
 where a.permission = 'customers.view' on conflict do nothing;
