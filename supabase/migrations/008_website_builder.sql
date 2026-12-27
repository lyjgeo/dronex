-- DRONEX Website Builder - first usable version
-- Draft content is private to administrators. Published content is readable by visitors.

create table if not exists public.website_pages (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  page_type text not null default 'page' check (page_type in ('home', 'page')),
  status text not null default 'draft' check (status in ('draft', 'published')),
  draft_content jsonb not null default '{"version":1,"blocks":[]}'::jsonb,
  published_content jsonb,
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists website_pages_status_updated_idx
  on public.website_pages (status, updated_at desc);

create table if not exists public.website_page_versions (
  id bigint generated always as identity primary key,
  page_id uuid not null references public.website_pages(id) on delete cascade,
  snapshot jsonb not null,
  version_type text not null check (version_type in ('draft', 'published')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists website_page_versions_page_created_idx
  on public.website_page_versions (page_id, created_at desc);

alter table public.website_pages enable row level security;
alter table public.website_page_versions enable row level security;

drop policy if exists "Visitors read published website pages" on public.website_pages;
create policy "Visitors read published website pages"
  on public.website_pages for select to anon, authenticated
  using (status = 'published' and published_content is not null);

drop policy if exists "Admins read all website pages" on public.website_pages;
create policy "Admins read all website pages"
  on public.website_pages for select to authenticated
  using (public.is_dronex_admin());

drop policy if exists "Admins insert website pages" on public.website_pages;
create policy "Admins insert website pages"
  on public.website_pages for insert to authenticated
  with check (public.is_dronex_admin());

drop policy if exists "Admins update website pages" on public.website_pages;
create policy "Admins update website pages"
  on public.website_pages for update to authenticated
  using (public.is_dronex_admin())
  with check (public.is_dronex_admin());

drop policy if exists "Admins delete website pages" on public.website_pages;
create policy "Admins delete website pages"
  on public.website_pages for delete to authenticated
  using (public.is_dronex_admin());

drop policy if exists "Admins read website page versions" on public.website_page_versions;
create policy "Admins read website page versions"
  on public.website_page_versions for select to authenticated
  using (public.is_dronex_admin());

drop policy if exists "Admins insert website page versions" on public.website_page_versions;
create policy "Admins insert website page versions"
  on public.website_page_versions for insert to authenticated
  with check (public.is_dronex_admin());

grant select on public.website_pages to anon, authenticated;
grant insert, update, delete on public.website_pages to authenticated;
grant select, insert on public.website_page_versions to authenticated;
grant usage, select on sequence public.website_page_versions_id_seq to authenticated;
