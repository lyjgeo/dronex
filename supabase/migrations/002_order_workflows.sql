-- DRONEX V3 — Migration 002: trusted order workflows
-- Apply only after 001_initial_schema.sql has been applied to the dedicated DRONEX project.
-- These functions are callable only by service_role. Edge Functions must authenticate
-- customers/admins, validate guest tokens, and verify PayPal/TRON events before calling them.
-- Never expose a Supabase secret/service_role key in browser code.

begin;

-- All write workflows are server-side only. PUBLIC/anon/authenticated receive no EXECUTE.
-- PostgREST may expose the functions in public, but grants still restrict who can call them.

create or replace function public.dronex_create_order(
  p_customer jsonb,
  p_items jsonb,
  p_user_id uuid default null,
  p_guest_access_token_hash text default null,
  p_customer_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order_id uuid;
  v_order_number text;
  v_subtotal numeric(12,2) := 0;
  v_item jsonb;
  v_sku_id uuid;
  v_quantity integer;
  v_price numeric(12,2);
  v_stock integer;
  v_reserved integer;
  v_product_id uuid;
  v_product_name text;
  v_model text;
  v_sku_code text;
  v_variant text;
begin
  if p_customer is null or jsonb_typeof(p_customer) <> 'object' then
    raise exception 'Invalid customer details';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) < 1 or jsonb_array_length(p_items) > 50 then
    raise exception 'Order must contain between 1 and 50 item lines';
  end if;
  if p_user_id is null and coalesce(p_guest_access_token_hash, '') !~ '^[0-9a-f]{64}$' then
    raise exception 'A guest access token hash is required for guest orders';
  end if;
  if nullif(trim(p_customer->>'email'), '') is null
     or nullif(trim(p_customer->>'name'), '') is null
     or nullif(trim(p_customer->>'country'), '') is null
     or nullif(trim(p_customer->>'city'), '') is null
     or nullif(trim(p_customer->>'address_line1'), '') is null then
    raise exception 'Customer email, name, country, city and address are required';
  end if;

  -- Reject duplicate SKU lines so each order has one unambiguous quantity per SKU.
  if (
    select count(*) <> count(distinct (item->>'sku_id'))
    from jsonb_array_elements(p_items) as x(item)
  ) then
    raise exception 'Duplicate SKU lines are not allowed';
  end if;

  -- Lock each SKU/product while validating current price and availability.
  for v_item in select value from jsonb_array_elements(p_items)
  loop
    begin
      v_sku_id := (v_item->>'sku_id')::uuid;
      v_quantity := (v_item->>'quantity')::integer;
    exception when others then
      raise exception 'Each item requires a valid sku_id and integer quantity';
    end;
    if v_quantity < 1 or v_quantity > 100 then
      raise exception 'Item quantity must be between 1 and 100';
    end if;

    select s.price_usd, s.stock_on_hand, s.stock_reserved,
           p.id, p.name, p.model, s.sku_code, s.variant_name
      into v_price, v_stock, v_reserved,
           v_product_id, v_product_name, v_model, v_sku_code, v_variant
    from public.product_skus s
    join public.products p on p.id = s.product_id
    where s.id = v_sku_id
      and s.is_active
      and p.is_published
      and p.product_type = 'standard'
    for share of s, p;

    if not found then
      raise exception 'A selected SKU is unavailable';
    end if;
    if v_stock - v_reserved < v_quantity then
      raise exception 'Insufficient available stock for SKU %', v_sku_code;
    end if;
    v_subtotal := v_subtotal + (v_price * v_quantity);
  end loop;

  if v_subtotal <= 0 then
    raise exception 'Order subtotal must be greater than zero';
  end if;

  v_order_number := 'DX-' || to_char(now() at time zone 'UTC', 'YYYYMMDD') ||
                    '-' || upper(encode(extensions.gen_random_bytes(8), 'hex'));

  insert into public.orders (
    order_number, user_id, customer_email, customer_name, customer_phone,
    shipping_country, shipping_state, shipping_city, shipping_postal_code,
    shipping_address_line1, shipping_address_line2, currency,
    items_subtotal_usd, status, guest_access_token_hash, customer_note
  ) values (
    v_order_number, p_user_id,
    lower(trim(p_customer->>'email')), trim(p_customer->>'name'),
    nullif(trim(p_customer->>'phone'), ''),
    trim(p_customer->>'country'), nullif(trim(p_customer->>'state'), ''),
    trim(p_customer->>'city'), nullif(trim(p_customer->>'postal_code'), ''),
    trim(p_customer->>'address_line1'), nullif(trim(p_customer->>'address_line2'), ''),
    'USD', v_subtotal, 'awaiting_shipping_quote',
    case when p_user_id is null then p_guest_access_token_hash else null end,
    nullif(trim(coalesce(p_customer_note, '')), '')
  )
  returning id into v_order_id;

  for v_item in select value from jsonb_array_elements(p_items)
  loop
    v_sku_id := (v_item->>'sku_id')::uuid;
    v_quantity := (v_item->>'quantity')::integer;

    select s.price_usd, p.id, p.name, p.model, s.sku_code, s.variant_name
      into v_price, v_product_id, v_product_name, v_model, v_sku_code, v_variant
    from public.product_skus s
    join public.products p on p.id = s.product_id
    where s.id = v_sku_id;

    insert into public.order_items (
      order_id, product_id, sku_id, product_name_snapshot, model_snapshot,
      sku_code_snapshot, variant_snapshot, unit_price_usd, quantity, line_total_usd
    ) values (
      v_order_id, v_product_id, v_sku_id, v_product_name, v_model,
      v_sku_code, v_variant, v_price, v_quantity, v_price * v_quantity
    );
  end loop;

  insert into public.order_status_history(order_id, from_status, to_status, note)
  values (v_order_id, null, 'awaiting_shipping_quote', 'Order created');

  return v_order_id;
end;
$$;

create or replace function public.dronex_send_shipping_quote(
  p_order_id uuid,
  p_actor_id uuid,
  p_shipping_fee_usd numeric,
  p_valid_until timestamptz,
  p_carrier_quote_reference text default null,
  p_admin_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
  v_quote_id uuid;
  v_version integer;
begin
  if p_actor_id is null or not exists (
    select 1 from public.user_roles
    where user_id = p_actor_id and role in ('admin', 'super_admin')
  ) then
    raise exception 'Administrator permission required';
  end if;
  if p_shipping_fee_usd is null or p_shipping_fee_usd < 0 then
    raise exception 'Shipping fee must be zero or greater';
  end if;
  if p_valid_until is null or p_valid_until <= now() then
    raise exception 'Quote expiry must be in the future';
  end if;

  select * into v_order
  from public.orders
  where id = p_order_id
  for update;

  if not found or v_order.status not in ('awaiting_shipping_quote', 'shipping_quote_sent') then
    raise exception 'Order is not awaiting a shipping quote';
  end if;

  select coalesce(max(version), 0) + 1 into v_version
  from public.shipping_quotes where order_id = p_order_id;

  update public.shipping_quotes
  set status = 'superseded'
  where order_id = p_order_id and status in ('draft', 'sent');

  insert into public.shipping_quotes (
    order_id, version, shipping_fee_usd, carrier_quote_reference,
    admin_note, valid_until, status, created_by
  ) values (
    p_order_id, v_version, p_shipping_fee_usd, p_carrier_quote_reference,
    p_admin_note, p_valid_until, 'sent', p_actor_id
  ) returning id into v_quote_id;

  update public.orders
  set status = 'shipping_quote_sent',
      shipping_fee_usd = null,
      total_usd = null,
      accepted_quote_id = null,
      quote_expires_at = p_valid_until,
      stock_reserved_until = null
  where id = p_order_id;

  insert into public.order_status_history(order_id, from_status, to_status, changed_by, note)
  values (p_order_id, v_order.status, 'shipping_quote_sent', p_actor_id,
          'Shipping quote version ' || v_version || ' sent');

  return v_quote_id;
end;
$$;

create or replace function public.dronex_accept_shipping_quote(
  p_order_id uuid,
  p_quote_id uuid,
  p_reservation_minutes integer default 60
)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
  v_quote public.shipping_quotes%rowtype;
  v_item record;
  v_expires_at timestamptz;
  v_available integer;
begin
  if p_reservation_minutes is null or p_reservation_minutes < 15
     or p_reservation_minutes > 1440 then
    raise exception 'Reservation duration must be between 15 and 1440 minutes';
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found then raise exception 'Order not found'; end if;

  -- Idempotent retry after a successful acceptance.
  if v_order.status = 'awaiting_payment' and v_order.accepted_quote_id = p_quote_id
     and v_order.stock_reserved_until > now() then
    return v_order.stock_reserved_until;
  end if;

  if v_order.status <> 'shipping_quote_sent' then
    raise exception 'Order is not awaiting quote acceptance';
  end if;

  select * into v_quote
  from public.shipping_quotes
  where id = p_quote_id and order_id = p_order_id
  for update;

  if not found or v_quote.status <> 'sent' or v_quote.valid_until <= now() then
    raise exception 'Shipping quote is unavailable or expired';
  end if;

  v_expires_at := least(v_quote.valid_until, now() + make_interval(mins => p_reservation_minutes));

  -- Lock SKU rows in stable order to avoid deadlocks when orders contain multiple SKUs.
  for v_item in
    select oi.sku_id, sum(oi.quantity)::integer as quantity
    from public.order_items oi
    where oi.order_id = p_order_id
    group by oi.sku_id
    order by oi.sku_id
  loop
    perform 1 from public.product_skus s where s.id = v_item.sku_id for update;
    select stock_on_hand - stock_reserved into v_available
    from public.product_skus where id = v_item.sku_id;
    if v_available < v_item.quantity then
      raise exception 'Insufficient stock to accept this quote';
    end if;
  end loop;

  for v_item in
    select oi.sku_id, sum(oi.quantity)::integer as quantity
    from public.order_items oi
    where oi.order_id = p_order_id
    group by oi.sku_id
    order by oi.sku_id
  loop
    update public.product_skus
    set stock_reserved = stock_reserved + v_item.quantity
    where id = v_item.sku_id;

    insert into public.stock_reservations(order_id, sku_id, quantity, status, expires_at)
    values (p_order_id, v_item.sku_id, v_item.quantity, 'active', v_expires_at);
  end loop;

  update public.shipping_quotes
  set status = 'accepted'
  where id = p_quote_id;

  update public.shipping_quotes
  set status = 'superseded'
  where order_id = p_order_id and id <> p_quote_id and status in ('draft', 'sent');

  update public.orders
  set accepted_quote_id = p_quote_id,
      shipping_fee_usd = v_quote.shipping_fee_usd,
      total_usd = items_subtotal_usd + v_quote.shipping_fee_usd,
      quote_expires_at = v_quote.valid_until,
      stock_reserved_until = v_expires_at,
      status = 'awaiting_payment'
  where id = p_order_id;

  insert into public.order_status_history(order_id, from_status, to_status, note)
  values (p_order_id, 'shipping_quote_sent', 'awaiting_payment',
          'Customer accepted shipping quote version ' || v_quote.version);

  return v_expires_at;
end;
$$;

create or replace function public.dronex_release_expired_reservations(
  p_batch_size integer default 200
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reservation record;
  v_released integer := 0;
  v_order_status text;
begin
  if p_batch_size is null or p_batch_size < 1 or p_batch_size > 2000 then
    raise exception 'Batch size must be between 1 and 2000';
  end if;

  for v_reservation in
    select id, order_id, sku_id, quantity
    from public.stock_reservations
    where status = 'active' and expires_at <= now()
    order by expires_at, id
    limit p_batch_size
    for update skip locked
  loop
    update public.product_skus
    set stock_reserved = stock_reserved - v_reservation.quantity
    where id = v_reservation.sku_id
      and stock_reserved >= v_reservation.quantity;

    if not found then
      raise exception 'Reserved stock counter is inconsistent for reservation %', v_reservation.id;
    end if;

    update public.stock_reservations
    set status = 'expired'
    where id = v_reservation.id and status = 'active';

    if found then v_released := v_released + 1; end if;
  end loop;

  -- An order expires once no active reservation remains for it.
  for v_reservation in
    select distinct r.order_id
    from public.stock_reservations r
    join public.orders o on o.id = r.order_id
    where r.status = 'expired' and o.status = 'awaiting_payment'
      and not exists (
        select 1 from public.stock_reservations active_r
        where active_r.order_id = r.order_id and active_r.status = 'active'
      )
  loop
    update public.orders
    set status = 'expired'
    where id = v_reservation.order_id and status = 'awaiting_payment'
    returning status into v_order_status;

    if found then
      insert into public.order_status_history(order_id, from_status, to_status, note)
      values (v_reservation.order_id, 'awaiting_payment', 'expired',
              'Stock reservation expired before payment');
    end if;
  end loop;

  return v_released;
end;
$$;

create or replace function public.dronex_finalize_verified_payment(
  p_order_id uuid,
  p_provider text,
  p_amount_usd numeric,
  p_provider_reference text,
  p_verification_data jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
  v_payment_id uuid;
  v_existing_provider text;
  v_existing_reference text;
  v_reservation record;
begin
  if p_provider is null or p_provider not in ('paypal', 'usdt_trc20') then
    raise exception 'Unsupported payment provider';
  end if;
  if p_amount_usd is null or p_amount_usd <= 0 then
    raise exception 'Verified payment amount must be greater than zero';
  end if;
  if nullif(trim(coalesce(p_provider_reference, '')), '') is null then
    raise exception 'Verified provider reference is required';
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found then raise exception 'Order not found'; end if;

  select id, provider, provider_reference
    into v_payment_id, v_existing_provider, v_existing_reference
  from public.payments
  where order_id = p_order_id and status = 'succeeded'
  limit 1;

  if v_payment_id is not null then
    if v_existing_provider <> p_provider or v_existing_reference <> p_provider_reference then
      raise exception 'This order already has a different successful payment';
    end if;
    return v_payment_id;
  end if;

  if v_order.status <> 'awaiting_payment'
     or v_order.total_usd is null
     or round(p_amount_usd, 2) <> round(v_order.total_usd, 2) then
    raise exception 'Payment amount or order state does not match';
  end if;

  if v_order.stock_reserved_until is null or v_order.stock_reserved_until <= now() then
    raise exception 'Stock reservation has expired';
  end if;

  if not exists (
    select 1 from public.stock_reservations
    where order_id = p_order_id and status = 'active'
      and expires_at > now()
  ) then
    raise exception 'No active stock reservation exists';
  end if;

  -- Verify every order SKU has exactly the reserved quantity before consuming it.
  for v_reservation in
    select r.id, r.sku_id, r.quantity, r.expires_at,
           coalesce(oi.quantity, 0)::integer as ordered_quantity
    from public.stock_reservations r
    left join (
      select sku_id, sum(quantity)::integer as quantity
      from public.order_items where order_id = p_order_id group by sku_id
    ) oi on oi.sku_id = r.sku_id
    where r.order_id = p_order_id and r.status = 'active'
    order by r.sku_id
    for update of r
  loop
    if v_reservation.expires_at <= now()
       or v_reservation.quantity <> v_reservation.ordered_quantity then
      raise exception 'Stock reservation is invalid or expired';
    end if;

    update public.product_skus
    set stock_on_hand = stock_on_hand - v_reservation.quantity,
        stock_reserved = stock_reserved - v_reservation.quantity
    where id = v_reservation.sku_id
      and stock_on_hand >= v_reservation.quantity
      and stock_reserved >= v_reservation.quantity;

    if not found then
      raise exception 'Stock counters are inconsistent';
    end if;

    update public.stock_reservations
    set status = 'consumed'
    where id = v_reservation.id;
  end loop;

  -- Require a complete reservation set matching every order line.
  if exists (
    select 1
    from (
      select sku_id, sum(quantity)::integer as quantity
      from public.order_items where order_id = p_order_id group by sku_id
    ) oi
    where not exists (
      select 1 from public.stock_reservations r
      where r.order_id = p_order_id and r.sku_id = oi.sku_id
        and r.status = 'consumed' and r.quantity = oi.quantity
    )
  ) then
    raise exception 'Order reservation set is incomplete';
  end if;

  insert into public.payments(
    order_id, provider, amount_usd, status, provider_reference,
    idempotency_key, verified_at, verification_data
  ) values (
    p_order_id, p_provider, round(p_amount_usd, 2), 'succeeded', p_provider_reference,
    p_provider || ':' || p_provider_reference, now(),
    coalesce(p_verification_data, '{}'::jsonb)
  )
  returning id into v_payment_id;

  update public.orders
  set status = 'paid'
  where id = p_order_id;

  insert into public.order_status_history(order_id, from_status, to_status, note)
  values (p_order_id, 'awaiting_payment', 'paid',
          'Payment verified by trusted server: ' || p_provider);

  return v_payment_id;
end;
$$;

create or replace function public.dronex_resolve_guest_order(
  p_order_number text,
  p_raw_access_token text
)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select o.id
  from public.orders o
  where o.order_number = p_order_number
    and o.user_id is null
    and o.guest_access_token_hash =
      encode(extensions.digest(convert_to(p_raw_access_token, 'UTF8'), 'sha256'), 'hex')
  limit 1;
$$;

create or replace function public.dronex_create_military_inquiry(
  p_product_id uuid,
  p_customer_name text,
  p_customer_email text,
  p_customer_country text default null,
  p_message text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_inquiry_id uuid;
begin
  if nullif(trim(coalesce(p_customer_name, '')), '') is null
     or nullif(trim(coalesce(p_customer_email, '')), '') is null then
    raise exception 'Customer name and email are required';
  end if;

  if not exists (
    select 1 from public.products
    where id = p_product_id and is_published and product_type = 'military_display'
  ) then
    raise exception 'Military display product not found';
  end if;

  insert into public.product_inquiries(
    product_id, customer_name, customer_email, customer_country, message
  ) values (
    p_product_id, trim(p_customer_name), lower(trim(p_customer_email)),
    nullif(trim(coalesce(p_customer_country, '')), ''),
    nullif(trim(coalesce(p_message, '')), '')
  ) returning id into v_inquiry_id;

  return v_inquiry_id;
end;
$$;

-- Remove default PUBLIC execution from every privileged workflow.
revoke all on function public.dronex_create_order(jsonb, jsonb, uuid, text, text) from public, anon, authenticated;
revoke all on function public.dronex_send_shipping_quote(uuid, uuid, numeric, timestamptz, text, text) from public, anon, authenticated;
revoke all on function public.dronex_accept_shipping_quote(uuid, uuid, integer) from public, anon, authenticated;
revoke all on function public.dronex_release_expired_reservations(integer) from public, anon, authenticated;
revoke all on function public.dronex_finalize_verified_payment(uuid, text, numeric, text, jsonb) from public, anon, authenticated;
revoke all on function public.dronex_resolve_guest_order(text, text) from public, anon, authenticated;
revoke all on function public.dronex_create_military_inquiry(uuid, text, text, text, text) from public, anon, authenticated;

grant execute on function public.dronex_create_order(jsonb, jsonb, uuid, text, text) to service_role;
grant execute on function public.dronex_send_shipping_quote(uuid, uuid, numeric, timestamptz, text, text) to service_role;
grant execute on function public.dronex_accept_shipping_quote(uuid, uuid, integer) to service_role;
grant execute on function public.dronex_release_expired_reservations(integer) to service_role;
grant execute on function public.dronex_finalize_verified_payment(uuid, text, numeric, text, jsonb) to service_role;
grant execute on function public.dronex_resolve_guest_order(text, text) to service_role;
grant execute on function public.dronex_create_military_inquiry(uuid, text, text, text, text) to service_role;

commit;
