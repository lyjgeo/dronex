const fs = require('fs');
const path = require('path');
const root = process.cwd();
const component = path.join(root, 'src/components/admin/website-builder.tsx');
const migration = path.join(root, 'supabase/migrations/009_website_builder_publication_security.sql');

if (!fs.existsSync(component) || !fs.existsSync(path.join(root, 'supabase/migrations/008_website_builder.sql'))) {
  console.error('错误：请在已完成 Website Builder 008 安装的 DRONEX 项目根目录运行。未修改文件。');
  process.exit(1);
}
let source = fs.readFileSync(component, 'utf8');
const start = source.indexOf('  const save = async (publish = false) => {');
const end = source.indexOf('\n  const createPage = async () => {', start);
if (start < 0 || end < 0) {
  console.error('错误：未找到预期的 save 函数，未修改文件。');
  process.exit(1);
}
const replacement = String.raw`  const save = async (publish = false) => {
    if (!supabase || !draft) return;
    if (!draft.title.trim() || !draft.slug.trim()) {
      setMessage('请填写页面标题和 URL 路径。');
      return;
    }
    setSaving(true); setMessage('');
    const { data: auth, error: authError } = await supabase.auth.getUser();
    if (authError || !auth.user) {
      setMessage('管理员登录状态失效，请重新登录。'); setSaving(false); return;
    }
    const content = draft.draft_content ?? blankContent();
    const normalizedSlug = draft.slug.trim().replace(/^\/+|\/+$/g, '');
    const row = {
      id: draft.id, slug: normalizedSlug,
      title: draft.title.trim(), page_type: draft.page_type,
      status: publish ? 'draft' : draft.status,
      draft_content: content,
      published_content: draft.published_content,
      updated_by: auth.user.id, updated_at: new Date().toISOString()
    };
    const { error } = await supabase.from('website_pages').upsert(row, { onConflict: 'id' });
    if (error) {
      setMessage('保存失败：' + error.message); setSaving(false); return;
    }
    if (publish) {
      const { error: publicError } = await supabase.from('website_page_publications').upsert({
        page_id: draft.id, slug: normalizedSlug, title: draft.title.trim(),
        content, published_by: auth.user.id, published_at: new Date().toISOString()
      }, { onConflict: 'page_id' });
      if (publicError) {
        setMessage('草稿已保存，但正式发布失败：' + publicError.message);
        setSaving(false); await loadPages(); return;
      }
      const { error: statusError } = await supabase.from('website_pages').update({
        status: 'published', published_content: content, updated_at: new Date().toISOString()
      }).eq('id', draft.id);
      if (statusError) {
        setMessage('发布内容已写入公开版本表，但页面状态更新失败：' + statusError.message);
        setSaving(false); await loadPages(); return;
      }
    }
    const { error: versionError } = await supabase.from('website_page_versions').insert({
      page_id: draft.id, snapshot: content, version_type: publish ? 'published' : 'draft',
      created_by: auth.user.id
    });
    if (versionError) {
      setMessage('页面已保存，但版本记录失败：' + versionError.message);
      setSaving(false); await loadPages(); return;
    }
    setMessage(publish ? '正式发布内容已保存到公开版本表；访客页面显示接入将在下一步完成。' : '草稿已保存。');
    setSaving(false);
    await loadPages();
  };
`;
const backupDir = path.join(root, '.website-builder-backup-009-' + new Date().toISOString().replace(/[:.]/g, '-'));
fs.mkdirSync(backupDir, { recursive: true });
fs.copyFileSync(component, path.join(backupDir, 'website-builder.tsx'));
source = source.slice(0, start) + replacement + source.slice(end);
fs.writeFileSync(component, source, 'utf8');

const sql = `-- DRONEX Website Builder - isolate public published content from private drafts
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
`;
if (fs.existsSync(migration)) {
  console.error('错误：009 迁移文件已存在。为避免覆盖，未创建 SQL 文件。组件已完成安全修正；请检查现有 009 文件。');
  process.exit(1);
}
fs.writeFileSync(migration, sql, 'utf8');
console.log('已更新 src/components/admin/website-builder.tsx');
console.log('已创建 supabase/migrations/009_website_builder_publication_security.sql');
console.log('原组件备份目录：' + path.relative(root, backupDir));
console.log('下一步：在 Supabase SQL Editor 执行 009 SQL，然后运行 pnpm ts-check。');
