-- DRONEX migration 005: durable automatic DJI gallery repair worker
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

create table if not exists public.dji_gallery_repair_jobs (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references public.dji_import_batches(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  import_item_id uuid not null references public.dji_import_items(id) on delete cascade,
  status text not null default 'queued'
    check (status in ('queued', 'running', 'completed', 'failed')),
  attempts integer not null default 0 check (attempts >= 0),
  max_attempts integer not null default 4 check (max_attempts between 1 and 10),
  available_at timestamptz not null default now(),
  locked_at timestamptz,
  last_error jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  finished_at timestamptz,
  unique (batch_id, product_id)
);

create index if not exists dji_gallery_repair_jobs_ready_idx
  on public.dji_gallery_repair_jobs (available_at, created_at)
  where status = 'queued';

create index if not exists dji_gallery_repair_jobs_batch_idx
  on public.dji_gallery_repair_jobs (batch_id, status);

alter table public.dji_gallery_repair_jobs enable row level security;
revoke all on table public.dji_gallery_repair_jobs from anon, authenticated;
grant all on table public.dji_gallery_repair_jobs to service_role;

create unique index if not exists dji_import_batches_one_active_auto_repair_idx
  on public.dji_import_batches ((request_payload->>'action'))
  where status = 'running' and request_payload->>'action' = 'auto_repair';

do $$
begin
  if not exists (
    select 1 from vault.secrets where name = 'dji_gallery_worker_token'
  ) then
    perform vault.create_secret(
      gen_random_uuid()::text || gen_random_uuid()::text,
      'dji_gallery_worker_token',
      'Internal authentication token for the DRONEX DJI gallery repair worker',
      null
    );
  end if;
end;
$$;

grant usage on schema cron to postgres;
grant all privileges on all tables in schema cron to postgres;
revoke all on schema net from public, anon, authenticated;
revoke all on all tables in schema net from public, anon, authenticated;
grant usage on schema net to postgres;

create or replace function public.verify_dji_gallery_worker_token(p_token text)
returns boolean
language sql
security definer
set search_path = ''
as $$
  select coalesce(
    exists (
      select 1
      from vault.decrypted_secrets s
      where s.name = 'dji_gallery_worker_token'
        and s.decrypted_secret = p_token
    ),
    false
  );
$$;

revoke all on function public.verify_dji_gallery_worker_token(text) from public, anon, authenticated;
grant execute on function public.verify_dji_gallery_worker_token(text) to service_role;

create or replace function public.claim_dji_gallery_repair_jobs(p_limit integer default 1)
returns setof public.dji_gallery_repair_jobs
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.dji_gallery_repair_jobs j
  set status = 'failed',
      locked_at = null,
      finished_at = now(),
      last_error = jsonb_build_object(
        'code', 'WORKER_LEASE_EXPIRED',
        'message', 'The worker lease expired after the maximum number of attempts.'
      )
  where j.status = 'running'
    and j.locked_at < now() - interval '10 minutes'
    and j.attempts >= j.max_attempts;

  update public.dji_import_items i
  set status = 'failed',
      stage = 'worker_timeout',
      error_code = 'WORKER_LEASE_EXPIRED',
      error_message = 'The background worker stopped before completing this product.',
      error_detail = jsonb_build_object('code', 'WORKER_LEASE_EXPIRED'),
      finished_at = now()
  from public.dji_gallery_repair_jobs j
  where j.import_item_id = i.id
    and j.status = 'failed'
    and j.last_error->>'code' = 'WORKER_LEASE_EXPIRED'
    and i.status = 'running';

  update public.dji_gallery_repair_jobs j
  set status = 'queued',
      locked_at = null,
      available_at = now(),
      last_error = jsonb_build_object(
        'code', 'WORKER_LEASE_EXPIRED',
        'message', 'The interrupted task has been returned to the queue.'
      )
  where j.status = 'running'
    and j.locked_at < now() - interval '10 minutes'
    and j.attempts < j.max_attempts;

  return query
  with candidates as (
    select j.id
    from public.dji_gallery_repair_jobs j
    where j.status = 'queued'
      and j.available_at <= now()
    order by j.created_at asc
    for update skip locked
    limit least(greatest(coalesce(p_limit, 1), 1), 3)
  )
  update public.dji_gallery_repair_jobs j
  set status = 'running',
      attempts = j.attempts + 1,
      locked_at = now(),
      finished_at = null
  from candidates c
  where j.id = c.id
  returning j.*;
end;
$$;

revoke all on function public.claim_dji_gallery_repair_jobs(integer) from public, anon, authenticated;
grant execute on function public.claim_dji_gallery_repair_jobs(integer) to service_role;

do $$
declare
  existing_job record;
begin
  for existing_job in
    select jobid from cron.job where jobname = 'dji-gallery-repair-worker'
  loop
    perform cron.unschedule(existing_job.jobid);
  end loop;

  perform cron.schedule(
    'dji-gallery-repair-worker',
    '* * * * *',
    $cron$
      select net.http_post(
        url := 'https://kmsfbqjvbtzwukahpjmi.supabase.co/functions/v1/admin-import-dji-product-galleries',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'apikey', 'sb_publishable_aTXofjP_-pCxOnXsFUh4rQ_G7CMPTno',
          'Authorization', 'Bearer ' || (
            select decrypted_secret
            from vault.decrypted_secrets
            where name = 'dji_gallery_worker_token'
          )
        ),
        body := '{"action":"auto_repair_worker"}'::jsonb,
        timeout_milliseconds := 150000
      );
    $cron$
  );
end;
$$;
