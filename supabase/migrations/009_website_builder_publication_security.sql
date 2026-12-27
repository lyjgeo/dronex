-- DRONEX Website Builder - isolate public published content from private drafts
create table if not exists public.website_page_publications (
  page_id uuid primary key references public.website_pages(id) on delete cascade,
  slug text not null unique,
  title text not null,
  content jsonb not null,
  published_by uuid references auth.users(id) on delete set null,
  published_at timestamptz not null default now()
);

create index if not exists website_page_publications_published_at_idx
  on public.website_page_publications (published_at desc);

alter table public.website_page_publications enable row level security;

drop policy if exists "Visitors read published website pages" on public.website_pages;
revoke select on public.website_pages from anon;
grant select on public.website_pages to authenticated;

drop policy if exists "Admins read all website pages" on public.website_pages;
create policy "Admins read all website pages"
  on public.website_pages for select to authenticated
  using (public.is_dronex_admin());

drop policy if exists "Visitors read published page content" on public.website_page_publications;
create policy "Visitors read published page content"
  on public.website_page_publications for select to anon, authenticated
  using (true);

drop policy if exists "Admins insert published page content" on public.website_page_publications;
create policy "Admins insert published page content"
  on public.website_page_publications for insert to authenticated
  with check (public.is_dronex_admin());

drop policy if exists "Admins update published page content" on public.website_page_publications;
create policy "Admins update published page content"
  on public.website_page_publications for update to authenticated
  using (public.is_dronex_admin())
  with check (public.is_dronex_admin());

drop policy if exists "Admins delete published page content" on public.website_page_publications;
create policy "Admins delete published page content"
  on public.website_page_publications for delete to authenticated
  using (public.is_dronex_admin());

grant select on public.website_page_publications to anon, authenticated;
grant insert, update, delete on public.website_page_publications to authenticated;
