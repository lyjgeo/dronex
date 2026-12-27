-- DRONEX migration 007: shared storefront admin state
-- This table is intentionally separate from the legacy products, orders and payments tables.

begin;

create table if not exists public.storefront_admin_state (
  singleton boolean primary key default true check (singleton = true),
  state jsonb not null default jsonb_build_object(
    'version', 1,
    'products', '{}'::jsonb,
    'settings', jsonb_build_object(
      'storeName', 'DRONEX',
      'supportEmail', 'sales@dronexchina.com',
      'address', 'Dronex China based in Hong Kong',
      'announcement', ''
    ),
    'updatedAt', null
  ),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

alter table public.storefront_admin_state enable row level security;

revoke all on table public.storefront_admin_state from public, anon, authenticated;
grant select on table public.storefront_admin_state to anon, authenticated;
grant insert, update on table public.storefront_admin_state to authenticated;

drop policy if exists "Public can read storefront admin state" on public.storefront_admin_state;
create policy "Public can read storefront admin state"
  on public.storefront_admin_state
  for select to anon, authenticated
  using (true);

drop policy if exists "Admins insert storefront admin state" on public.storefront_admin_state;
create policy "Admins insert storefront admin state"
  on public.storefront_admin_state
  for insert to authenticated
  with check ((select public.is_dronex_admin()));

drop policy if exists "Admins update storefront admin state" on public.storefront_admin_state;
create policy "Admins update storefront admin state"
  on public.storefront_admin_state
  for update to authenticated
  using ((select public.is_dronex_admin()))
  with check ((select public.is_dronex_admin()));

insert into public.storefront_admin_state (singleton)
values (true)
on conflict (singleton) do nothing;

comment on table public.storefront_admin_state is
  'Shared admin overrides and store settings for the DRONEX Next.js storefront; separate from legacy commerce records.';

commit;
