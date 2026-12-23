-- DRONEX V3 — Migration 001: initial schema
-- Apply only to the dedicated DRONEX Supabase project.
-- This migration creates the data model and baseline RLS. Business writes
-- (orders, quotes, reservations, payments, inquiries) must go through trusted
-- server-side handlers using the service role or narrowly scoped RPCs.
-- Never expose the service_role key to browsers.

begin;

create extension if not exists pgcrypto with schema extensions;

-- Common updated_at trigger.
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- Roles are assigned only by trusted server-side administration.
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  full_name text,
  phone text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.user_roles (
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('admin', 'super_admin')),
  created_at timestamptz not null default now(),
  primary key (user_id, role)
);

create or replace function public.is_dronex_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.user_roles ur
    where ur.user_id = (select auth.uid())
      and ur.role in ('admin', 'super_admin')
  );
$$;

revoke all on function public.is_dronex_admin() from public;
grant execute on function public.is_dronex_admin() to authenticated;

create table public.brands (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  description text,
  logo_url text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  parent_id uuid references public.categories(id) on delete set null,
  name text not null,
  slug text not null unique,
  description text,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid references public.brands(id) on delete set null,
  category_id uuid references public.categories(id) on delete set null,
  product_type text not null default 'standard'
    check (product_type in ('standard', 'military_display')),
  name text not null,
  slug text not null unique,
  model text,
  short_description text,
  description text,
  specifications jsonb not null default '{}'::jsonb,
  cover_image_url text,
  is_published boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.product_images (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  storage_path text not null,
  alt_text text,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  unique (product_id, storage_path)
);

create table public.product_skus (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete restrict,
  sku_code text not null unique,
  variant_name text,
  price_usd numeric(12,2) not null check (price_usd >= 0),
  compare_at_price_usd numeric(12,2) check (
    compare_at_price_usd is null or compare_at_price_usd >= 0
  ),
  stock_on_hand integer not null default 0 check (stock_on_hand >= 0),
  stock_reserved integer not null default 0 check (
    stock_reserved >= 0 and stock_reserved <= stock_on_hand
  ),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique,
  user_id uuid references auth.users(id) on delete set null,
  customer_email text not null,
  customer_name text not null,
  customer_phone text,
  shipping_country text not null,
  shipping_state text,
  shipping_city text not null,
  shipping_postal_code text,
  shipping_address_line1 text not null,
  shipping_address_line2 text,
  currency char(3) not null default 'USD' check (currency = 'USD'),
  items_subtotal_usd numeric(12,2) not null check (items_subtotal_usd >= 0),
  shipping_fee_usd numeric(12,2) check (
    shipping_fee_usd is null or shipping_fee_usd >= 0
  ),
  total_usd numeric(12,2) check (total_usd is null or total_usd >= 0),
  status text not null default 'awaiting_shipping_quote'
    check (status in (
      'awaiting_shipping_quote', 'shipping_quote_sent',
      'awaiting_quote_acceptance', 'awaiting_payment', 'paid',
      'processing', 'shipped', 'delivered', 'cancelled', 'expired',
      'refund_pending', 'refunded'
    )),
  accepted_quote_id uuid,
  quote_expires_at timestamptz,
  stock_reserved_until timestamptz,
  customer_note text,
  -- Hash of a high-entropy, one-time-issued guest access secret.
  -- Raw secret is shown/sent to the customer and never stored here.
  guest_access_token_hash text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete restrict,
  product_id uuid references public.products(id) on delete set null,
  sku_id uuid references public.product_skus(id) on delete set null,
  product_name_snapshot text not null,
  model_snapshot text,
  sku_code_snapshot text not null,
  variant_snapshot text,
  unit_price_usd numeric(12,2) not null check (unit_price_usd >= 0),
  quantity integer not null check (quantity > 0),
  line_total_usd numeric(12,2) not null check (line_total_usd >= 0),
  created_at timestamptz not null default now()
);

create table public.shipping_quotes (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete restrict,
  version integer not null check (version > 0),
  origin text not null default 'Hong Kong',
  shipping_fee_usd numeric(12,2) not null check (shipping_fee_usd >= 0),
  carrier_quote_reference text,
  admin_note text,
  valid_until timestamptz not null,
  status text not null default 'draft'
    check (status in ('draft', 'sent', 'accepted', 'rejected', 'expired', 'superseded')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (order_id, version)
);

alter table public.orders
  add constraint orders_accepted_quote_fk
  foreign key (accepted_quote_id) references public.shipping_quotes(id)
  on delete set null;

create table public.stock_reservations (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete restrict,
  sku_id uuid not null references public.product_skus(id) on delete restrict,
  quantity integer not null check (quantity > 0),
  status text not null default 'active'
    check (status in ('active', 'consumed', 'released', 'expired')),
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete restrict,
  provider text not null check (provider in ('paypal', 'usdt_trc20')),
  amount_usd numeric(12,2) not null check (amount_usd > 0),
  status text not null default 'pending'
    check (status in ('pending', 'processing', 'succeeded', 'failed', 'expired', 'refunded')),
  provider_reference text,
  idempotency_key text unique,
  verified_at timestamptz,
  verification_data jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Successful/refunded payment records remain unique per order. Failed attempts may be repeated.
create unique index payments_one_success_per_order
  on public.payments(order_id) where status in ('succeeded', 'refunded');
create unique index payments_provider_reference_unique
  on public.payments(provider, provider_reference)
  where provider_reference is not null;

create table public.shipments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete restrict,
  carrier_name text,
  tracking_number text,
  tracking_url text,
  shipped_at timestamptz,
  delivered_at timestamptz,
  admin_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.product_inquiries (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete restrict,
  customer_name text not null,
  customer_email text not null,
  customer_country text,
  message text,
  status text not null default 'new'
    check (status in ('new', 'contacted', 'in_progress', 'closed')),
  admin_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.order_status_history (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete restrict,
  from_status text,
  to_status text not null,
  changed_by uuid references auth.users(id) on delete set null,
  note text,
  created_at timestamptz not null default now()
);

-- Query indexes.
create index categories_parent_sort_idx on public.categories(parent_id, sort_order);
create index products_catalog_idx on public.products(is_published, product_type, sort_order);
create index products_brand_idx on public.products(brand_id);
create index products_category_idx on public.products(category_id);
create index product_images_product_sort_idx on public.product_images(product_id, sort_order);
create index product_skus_product_active_idx on public.product_skus(product_id, is_active);
create index orders_user_created_idx on public.orders(user_id, created_at desc);
create index orders_status_created_idx on public.orders(status, created_at desc);
create index orders_email_created_idx on public.orders(customer_email, created_at desc);
create index order_items_order_idx on public.order_items(order_id);
create index shipping_quotes_order_version_idx on public.shipping_quotes(order_id, version desc);
create index stock_reservations_expiry_idx on public.stock_reservations(status, expires_at);
create index payments_order_created_idx on public.payments(order_id, created_at desc);
create index shipments_order_idx on public.shipments(order_id);
create index inquiries_status_created_idx on public.product_inquiries(status, created_at desc);
create index order_status_history_order_created_idx
  on public.order_status_history(order_id, created_at desc);

-- updated_at triggers.
create trigger profiles_set_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();
create trigger brands_set_updated_at before update on public.brands
  for each row execute function public.set_updated_at();
create trigger categories_set_updated_at before update on public.categories
  for each row execute function public.set_updated_at();
create trigger products_set_updated_at before update on public.products
  for each row execute function public.set_updated_at();
create trigger product_skus_set_updated_at before update on public.product_skus
  for each row execute function public.set_updated_at();
create trigger orders_set_updated_at before update on public.orders
  for each row execute function public.set_updated_at();
create trigger payments_set_updated_at before update on public.payments
  for each row execute function public.set_updated_at();
create trigger shipments_set_updated_at before update on public.shipments
  for each row execute function public.set_updated_at();
create trigger product_inquiries_set_updated_at before update on public.product_inquiries
  for each row execute function public.set_updated_at();

-- RLS: enable on every public table. The default is deny.
alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.brands enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.product_images enable row level security;
alter table public.product_skus enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.shipping_quotes enable row level security;
alter table public.stock_reservations enable row level security;
alter table public.payments enable row level security;
alter table public.shipments enable row level security;
alter table public.product_inquiries enable row level security;
alter table public.order_status_history enable row level security;

-- Remove implicit client privileges, then grant only the required access.
revoke all on all tables in schema public from anon, authenticated;
grant select on public.brands, public.categories, public.products,
  public.product_images, public.product_skus to anon, authenticated;

grant select, insert, update on public.profiles to authenticated;
grant select on public.user_roles to authenticated;

-- Authenticated clients may read their own orders. All writes remain server-side.
grant select on public.orders, public.order_items, public.shipping_quotes,
  public.stock_reservations, public.payments, public.shipments,
  public.order_status_history to authenticated;

-- Admin table operations are granted to authenticated but restricted by RLS.
grant select, insert, update, delete on public.brands, public.categories,
  public.products, public.product_images, public.product_skus,
  public.orders, public.order_items, public.shipping_quotes,
  public.stock_reservations, public.payments, public.shipments,
  public.product_inquiries, public.order_status_history to authenticated;

-- Public catalog: published items only; SKUs only for standard sellable products.
create policy "Public can read active brands"
  on public.brands for select to anon, authenticated
  using (is_active);

create policy "Public can read active categories"
  on public.categories for select to anon, authenticated
  using (is_active);

create policy "Public can read published products"
  on public.products for select to anon, authenticated
  using (is_published);

create policy "Public can read images of published products"
  on public.product_images for select to anon, authenticated
  using (exists (
    select 1 from public.products p
    where p.id = product_id and p.is_published
  ));

create policy "Public can read active standard product SKUs"
  on public.product_skus for select to anon, authenticated
  using (
    is_active and exists (
      select 1 from public.products p
      where p.id = product_id
        and p.is_published
        and p.product_type = 'standard'
    )
  );

-- Customer profile and order reads.
create policy "Users read own profile"
  on public.profiles for select to authenticated
  using (id = (select auth.uid()));

create policy "Users create own profile"
  on public.profiles for insert to authenticated
  with check (id = (select auth.uid()));

create policy "Users update own profile"
  on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

create policy "Users read own role rows"
  on public.user_roles for select to authenticated
  using (user_id = (select auth.uid()));

create policy "Users read own account orders"
  on public.orders for select to authenticated
  using (user_id = (select auth.uid()));

create policy "Users read items of own orders"
  on public.order_items for select to authenticated
  using (exists (
    select 1 from public.orders o
    where o.id = order_id and o.user_id = (select auth.uid())
  ));

create policy "Users read quotes of own orders"
  on public.shipping_quotes for select to authenticated
  using (exists (
    select 1 from public.orders o
    where o.id = order_id and o.user_id = (select auth.uid())
  ));

create policy "Users read reservations of own orders"
  on public.stock_reservations for select to authenticated
  using (exists (
    select 1 from public.orders o
    where o.id = order_id and o.user_id = (select auth.uid())
  ));

create policy "Users read payments of own orders"
  on public.payments for select to authenticated
  using (exists (
    select 1 from public.orders o
    where o.id = order_id and o.user_id = (select auth.uid())
  ));

create policy "Users read shipments of own orders"
  on public.shipments for select to authenticated
  using (exists (
    select 1 from public.orders o
    where o.id = order_id and o.user_id = (select auth.uid())
  ));

create policy "Users read status history of own orders"
  on public.order_status_history for select to authenticated
  using (exists (
    select 1 from public.orders o
    where o.id = order_id and o.user_id = (select auth.uid())
  ));

-- user_roles has SELECT only for a user to inspect their own role rows.
-- Role assignment/revocation is intentionally unavailable through client APIs;
-- use a trusted server-side operation or the Supabase SQL Editor.

create policy "Admins manage brands"
  on public.brands for all to authenticated
  using ((select public.is_dronex_admin()))
  with check ((select public.is_dronex_admin()));

create policy "Admins manage categories"
  on public.categories for all to authenticated
  using ((select public.is_dronex_admin()))
  with check ((select public.is_dronex_admin()));

create policy "Admins manage products"
  on public.products for all to authenticated
  using ((select public.is_dronex_admin()))
  with check ((select public.is_dronex_admin()));

create policy "Admins manage product images"
  on public.product_images for all to authenticated
  using ((select public.is_dronex_admin()))
  with check ((select public.is_dronex_admin()));

create policy "Admins manage product SKUs"
  on public.product_skus for all to authenticated
  using ((select public.is_dronex_admin()))
  with check ((select public.is_dronex_admin()));

create policy "Admins manage orders"
  on public.orders for all to authenticated
  using ((select public.is_dronex_admin()))
  with check ((select public.is_dronex_admin()));

create policy "Admins manage order items"
  on public.order_items for all to authenticated
  using ((select public.is_dronex_admin()))
  with check ((select public.is_dronex_admin()));

create policy "Admins manage shipping quotes"
  on public.shipping_quotes for all to authenticated
  using ((select public.is_dronex_admin()))
  with check ((select public.is_dronex_admin()));

create policy "Admins manage stock reservations"
  on public.stock_reservations for all to authenticated
  using ((select public.is_dronex_admin()))
  with check ((select public.is_dronex_admin()));

create policy "Admins manage payments"
  on public.payments for all to authenticated
  using ((select public.is_dronex_admin()))
  with check ((select public.is_dronex_admin()));

create policy "Admins manage shipments"
  on public.shipments for all to authenticated
  using ((select public.is_dronex_admin()))
  with check ((select public.is_dronex_admin()));

create policy "Admins manage product inquiries"
  on public.product_inquiries for all to authenticated
  using ((select public.is_dronex_admin()))
  with check ((select public.is_dronex_admin()));

create policy "Admins manage order status history"
  on public.order_status_history for all to authenticated
  using ((select public.is_dronex_admin()))
  with check ((select public.is_dronex_admin()));

commit;
