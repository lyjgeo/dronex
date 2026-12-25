-- DRONEX migration 006: official DJI sitemap-backed source discovery index
create table if not exists public.dji_official_sitemap_jobs (
  sitemap_url text primary key,
  status text not null default 'queued'
    check (status in ('queued', 'running', 'completed', 'failed')),
  attempts integer not null default 0 check (attempts >= 0),
  last_error jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz
);

create index if not exists dji_official_sitemap_jobs_ready_idx
  on public.dji_official_sitemap_jobs (status, created_at);

create table if not exists public.dji_official_source_index (
  url text primary key,
  sitemap_url text not null,
  host text not null,
  path text not null,
  indexed_at timestamptz not null default now()
);

create index if not exists dji_official_source_index_path_idx
  on public.dji_official_source_index (path);

alter table public.dji_official_sitemap_jobs enable row level security;
alter table public.dji_official_source_index enable row level security;
revoke all on table public.dji_official_sitemap_jobs from anon, authenticated;
revoke all on table public.dji_official_source_index from anon, authenticated;
grant all on table public.dji_official_sitemap_jobs to service_role;
grant all on table public.dji_official_source_index to service_role;

do $$
declare
  existing_job record;
begin
  for existing_job in
    select jobid from cron.job where jobname = 'dji-official-sitemap-indexer'
  loop
    perform cron.unschedule(existing_job.jobid);
  end loop;

  perform cron.schedule(
    'dji-official-sitemap-indexer',
    '* * * * *',
    $cron$
      select net.http_post(
        url := 'https://kmsfbqjvbtzwukahpjmi.supabase.co/functions/v1/admin-import-dji-product-galleries',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'apikey', 'sb_publishable_aTXofjP_-pCxOnXsFUh4rQ_GCMPTno',
          'Authorization', 'Bearer ' || (
            select decrypted_secret
            from vault.decrypted_secrets
            where name = 'dji_gallery_worker_token'
          )
        ),
        body := '{"action":"official_sitemap_worker"}'::jsonb,
        timeout_milliseconds := 150000
      );
    $cron$
  );
end;
$$;
