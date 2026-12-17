-- When the admin was told on WhatsApp that this order needs a vendor assigned by hand. Cleared when the order no longer needs an admin, so a later relapse alerts again.
alter table orders add column admin_alerted_at timestamptz;

create function orders_clear_admin_alert() returns trigger language plpgsql as $$
begin
  if old.needs_admin and not new.needs_admin then new.admin_alerted_at := null; end if;
  return new;
end $$;
create trigger orders_clear_admin_alert before update on orders for each row execute function orders_clear_admin_alert();
