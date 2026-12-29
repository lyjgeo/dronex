-- Fix ambiguous output-column references in record_site_visit.
-- This migration preserves existing counters and function permissions.

create or replace function public.record_site_visit(p_visitor_hash text)
returns table (unique_visitors bigint, total_page_views bigint)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_inserted integer;
begin
  if p_visitor_hash is null
     or p_visitor_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid visitor identifier';
  end if;

  insert into public.site_visitor_hashes (visitor_hash)
  values (p_visitor_hash)
  on conflict (visitor_hash) do nothing;

  get diagnostics v_inserted = row_count;

  update public.site_visit_stats as stats
  set
    unique_visitors = stats.unique_visitors + v_inserted,
    total_page_views = stats.total_page_views + 1,
    updated_at = now()
  where stats.id = 1;

  return query
  select stats.unique_visitors, stats.total_page_views
  from public.site_visit_stats as stats
  where stats.id = 1;
end;
$$;

revoke all on function public.record_site_visit(text)
from public, authenticated, anon;

grant execute on function public.record_site_visit(text)
to anon;
