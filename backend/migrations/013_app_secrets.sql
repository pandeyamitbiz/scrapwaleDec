-- Third-party keys set from the admin Settings page. Stored encrypted (AES-256-GCM); the value is never sent back to a browser.
create table app_secrets (
  name text primary key, ciphertext text not null, updated_at timestamptz not null default now(), updated_by text not null
);
