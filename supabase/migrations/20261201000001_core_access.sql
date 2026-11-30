-- Migration 1: staff access core. Review before applying. Not applied anywhere yet.
-- Roles and permissions are data. Permission is read from these tables on every call, never from the JWT.

create extension if not exists postgis;
create extension if not exists pg_trgm;
create extension if not exists citext;

-- ---------- roles ----------
create table public.roles (
  id          text primary key,
  name        text not null unique,
  locked      boolean not null default false,        -- Super Admin is locked
  created_at  timestamptz not null default now()
);

create table public.role_permissions (
  role_id     text not null references public.roles(id) on delete cascade,
  permission  text not null,
  primary key (role_id, permission)
);

-- ---------- staff (one row per auth user who may use the CRM) ----------
create table public.staff (
  user_id     uuid primary key references auth.users(id) on delete cascade,
  email       citext not null unique,
  name        text not null,
  role_id     text not null references public.roles(id),
  active      boolean not null default true,         -- false: next call is refused
  added_at    timestamptz not null default now()
);

-- ---------- permission check ----------
create or replace function public.has_permission(p text)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.staff s
    join public.role_permissions rp on rp.role_id = s.role_id
    where s.user_id = auth.uid() and s.active and rp.permission = p
  );
$$;

-- Who am I and what may I do (replaces repo.me()).
create or replace function public.staff_me()
returns table (email citext, name text, role text, permissions text[])
language sql stable security definer
set search_path = public
as $$
  select s.email, s.name, r.name,
         coalesce(array(select permission from public.role_permissions where role_id = r.id order by 1), '{}')
  from public.staff s join public.roles r on r.id = s.role_id
  where s.user_id = auth.uid() and s.active;
$$;

-- ---------- audit log (append only) ----------
create table public.audit_log (
  id          bigint generated always as identity primary key,
  at          timestamptz not null default now(),
  actor_id    uuid references auth.users(id),
  actor_email text,
  action      text not null,
  target      text,
  detail      jsonb not null default '{}'::jsonb
);
create index audit_log_at_idx on public.audit_log (at desc);

-- Call from any admin SQL function, inside the same transaction as the change.
create or replace function public.write_audit(p_action text, p_target text, p_detail jsonb default '{}')
returns void
language sql security definer
set search_path = public
as $$
  insert into public.audit_log (actor_id, actor_email, action, target, detail)
  select auth.uid(), (select email from public.staff where user_id = auth.uid()), p_action, p_target, p_detail;
$$;

-- ---------- platform settings ----------
create table public.platform_settings (
  key         text primary key,
  value       jsonb not null,
  updated_at  timestamptz not null default now()
);

-- ---------- row level security ----------
alter table public.roles             enable row level security;
alter table public.role_permissions  enable row level security;
alter table public.staff             enable row level security;
alter table public.audit_log         enable row level security;
alter table public.platform_settings enable row level security;

create policy roles_read   on public.roles            for select using (public.has_permission('roles.edit'));
create policy rperm_read   on public.role_permissions for select using (public.has_permission('roles.edit'));
create policy staff_read   on public.staff            for select using (public.has_permission('roles.edit') or user_id = auth.uid());
create policy audit_read   on public.audit_log        for select using (public.has_permission('audit.view'));
create policy settings_read on public.platform_settings for select using (public.has_permission('settings.edit'));
-- No insert/update/delete policies: writes go through security-definer functions that also call write_audit().
-- audit_log has no write policy at all, so it cannot be edited or deleted from the API.

-- ---------- seed: permissions from admin-crm/src/data/types.ts ----------
insert into public.roles (id, name, locked) values ('super_admin', 'Super Admin', true);
insert into public.role_permissions (role_id, permission)
select 'super_admin', p from unnest(array[
  'orders.view','orders.dispatch','orders.disputes','ratings.moderate',
  'vendors.view','vendors.kyc','customers.view',
  'catalog.edit','pricing.edit','templates.edit','plans.edit','payments.view','payments.refund',
  'leads.view','deletions.manage','audit.view','health.view','settings.edit','roles.edit'
]) as p;

-- First Super Admin: after creating the user in Supabase Auth, run once (replace values):
--   insert into public.staff (user_id, email, name, role_id) values ('<auth user uuid>', 'you@example.com', 'Amit', 'super_admin');
