-- Defaults every environment needs (production too). Demo data lives in src/seed.ts, not here.
insert into roles (id, name, locked) values
  ('super-admin', 'Super Admin', true), ('operations', 'Operations', false), ('kyc-reviewer', 'KYC reviewer', false),
  ('finance', 'Finance', false), ('marketing', 'Marketing', false);
insert into role_permissions (role_id, permission) values
  ('operations','orders.view'),('operations','orders.dispatch'),('operations','orders.disputes'),('operations','ratings.moderate'),('operations','vendors.view'),('operations','customers.view'),('operations','leads.view'),('operations','health.view'),
  ('kyc-reviewer','vendors.view'),('kyc-reviewer','vendors.kyc'),('kyc-reviewer','vendors.edit'),('kyc-reviewer','customers.view'),
  ('finance','payments.view'),('finance','payments.refund'),('finance','plans.edit'),('finance','vendors.view'),
  ('marketing','coupons.manage'),('marketing','vendors.view'),('marketing','leads.view');
insert into settings (key, value) values
  ('trial_days','30'),('grace_days','3'),('reminder_days','7,3,1,0'),('price_hold_min','30'),('offer_timeout_s','300'),
  ('shortlist_size','3'),('max_split_vendors','3'),('customer_cancel_until','Assigned'),('review_account_enabled','false'),('maintenance_banner','');
