-- When the CRM live bell was told an order needs a vendor picked by hand (one alert per order, like admin_alerted_at for WhatsApp).
alter table orders add column crm_alerted_at timestamptz;
-- Orders already waiting when this ships must not all ring at once.
update orders set crm_alerted_at = now() where needs_admin;
