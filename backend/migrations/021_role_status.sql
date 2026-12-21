-- Roles are switched off, never deleted: staff history and the audit log keep pointing at the role.
alter table roles add column active boolean not null default true;
