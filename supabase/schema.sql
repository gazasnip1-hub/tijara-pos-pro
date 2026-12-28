-- Tijara POS PRO schema. Run in Supabase SQL Editor.
create extension if not exists pgcrypto;

create table if not exists public.licenses (
  id uuid primary key default gen_random_uuid(),
  license_key text not null unique,
  device_id text unique,
  is_active boolean not null default true,
  expires_at timestamptz,
  owner_name text,
  phone text,
  created_at timestamptz not null default now(),
  activated_at timestamptz,
  last_verified_at timestamptz
);

create table if not exists public.pos_backups (
  id uuid primary key default gen_random_uuid(),
  license_key text not null references public.licenses(license_key) on delete cascade,
  payload jsonb not null,
  created_at timestamptz not null default now()
);

alter table public.licenses enable row level security;
alter table public.pos_backups enable row level security;
-- No anon/authenticated direct access. Edge Functions use service role server-side.
revoke all on public.licenses from anon, authenticated;
revoke all on public.pos_backups from anon, authenticated;

create index if not exists idx_pos_backups_license_created
on public.pos_backups(license_key, created_at desc);
