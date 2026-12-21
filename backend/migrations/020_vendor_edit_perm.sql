-- Admin can edit all vendor details. New permission vendors.edit; roles that could decide KYC keep working the same way.
insert into role_permissions (role_id, permission)
select role_id, 'vendors.edit' from role_permissions where permission = 'vendors.kyc'
on conflict do nothing;
