const fs = require('fs');
const path = require('path');

const root = process.cwd();
const required = ['package.json', 'src/components/admin/shell.tsx', 'src/lib/supabase/client.ts'];
for (const file of required) {
  if (!fs.existsSync(path.join(root, file))) {
    console.error(`错误：当前目录不是 DRONEX 项目，缺少 ${file}`);
    process.exit(1);
  }
}
const shellPath = path.join(root, 'src/components/admin/shell.tsx');
let shell = fs.readFileSync(shellPath, 'utf8');
const navAnchor = "  { href: '/admin/homepage', label: '首页装修', icon: PanelsTopLeft },";
const navEntry = "  { href: '/admin/website', label: '网站页面', icon: PanelsTopLeft },";
if (!shell.includes(navAnchor)) {
  if (!shell.includes(navEntry)) {
    console.error('错误：没有找到预期的后台导航位置。未修改任何文件。');
    process.exit(1);
  }
} else {
  shell = shell.replace(navAnchor, navAnchor + '\n' + navEntry);
}

const files = {
  'src/app/admin/website/page.tsx': `import { AdminWebsiteBuilder } from '../../../components/admin/website-builder';

export default function AdminWebsitePage() {
  return <AdminWebsiteBuilder />;
}
`,
  'src/components/admin/website-builder.tsx': String.raw`'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { getSupabaseClient } from '../../lib/supabase/client';

type BlockType = 'hero' | 'text' | 'image' | 'button' | 'faq' | 'contact' | 'products';
type WebsiteBlock = {
  id: string;
  type: BlockType;
  visible: boolean;
  title: string;
  text: string;
  imageUrl: string;
  buttonLabel: string;
  buttonHref: string;
  background: string;
  color: string;
  align: 'left' | 'center' | 'right';
};
type WebsiteContent = { version: 1; blocks: WebsiteBlock[] };
type WebsitePage = {
  id: string;
  slug: string;
  title: string;
  page_type: string;
  status: string;
  draft_content: WebsiteContent;
  published_content: WebsiteContent | null;
  updated_at?: string;
};

const blankContent = (): WebsiteContent => ({ version: 1, blocks: [] });
const newBlock = (type: BlockType): WebsiteBlock => ({
  id: crypto.randomUUID(), type, visible: true,
  title: type === 'hero' ? 'Your next mission starts here' : type === 'products' ? 'Featured products' : type === 'contact' ? 'Talk to our team' : 'New section',
  text: type === 'hero' ? 'Professional drones and UAV solutions for enterprise operations.' : 'Add your content here.',
  imageUrl: '', buttonLabel: type === 'hero' || type === 'contact' ? 'Contact sales' : 'Learn more',
  buttonHref: '/contact', background: type === 'hero' ? '#102b43' : '#ffffff',
  color: type === 'hero' ? '#ffffff' : '#17212b', align: 'left'
});

const blockNames: Record<BlockType, string> = {
  hero: '首屏横幅', text: '文字内容', image: '图片展示',
  button: '按钮', faq: '常见问题', contact: '联系信息', products: '产品展示'
};

export function AdminWebsiteBuilder() {
  const [pages, setPages] = useState<WebsitePage[]>([]);
  const [activeId, setActiveId] = useState('');
  const [draft, setDraft] = useState<WebsitePage | null>(null);
  const [selectedId, setSelectedId] = useState('');
  const [device, setDevice] = useState<'desktop' | 'mobile'>('desktop');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [dragId, setDragId] = useState('');

  const supabase = useMemo(() => getSupabaseClient(), []);
  const selectedBlock = draft?.draft_content.blocks.find((b) => b.id === selectedId) ?? null;

  const loadPages = useCallback(async () => {
    if (!supabase) {
      setMessage('Supabase 尚未配置，无法保存网站页面。');
      setLoading(false);
      return;
    }
    setLoading(true);
    const { data, error } = await supabase.from('website_pages')
      .select('id,slug,title,page_type,status,draft_content,published_content,updated_at')
      .order('updated_at', { ascending: false });
    if (error) {
      setMessage('读取失败：' + error.message + '。请先在 Supabase 执行 008 迁移。');
      setLoading(false);
      return;
    }
    const rows = (data ?? []) as WebsitePage[];
    setPages(rows);
    if (rows.length) {
      const first = rows.find((p) => p.id === activeId) ?? rows[0];
      setActiveId(first.id);
      setDraft({ ...first, draft_content: first.draft_content ?? blankContent() });
      setSelectedId(first.draft_content?.blocks?.[0]?.id ?? '');
    } else {
      setDraft(null);
    }
    setLoading(false);
  }, [supabase, activeId]);

  useEffect(() => { void loadPages(); }, []);

  const updateBlock = (patch: Partial<WebsiteBlock>) => {
    if (!draft || !selectedId) return;
    setDraft({ ...draft, draft_content: {
      ...draft.draft_content,
      blocks: draft.draft_content.blocks.map((b) => b.id === selectedId ? { ...b, ...patch } : b)
    }});
  };

  const addBlock = (type: BlockType) => {
    if (!draft) return;
    const block = newBlock(type);
    setDraft({ ...draft, draft_content: { ...draft.draft_content, blocks: [...draft.draft_content.blocks, block] } });
    setSelectedId(block.id);
  };

  const moveBlock = (id: string, targetId: string) => {
    if (!draft || id === targetId) return;
    const blocks = [...draft.draft_content.blocks];
    const from = blocks.findIndex((b) => b.id === id);
    const to = blocks.findIndex((b) => b.id === targetId);
    if (from < 0 || to < 0) return;
    const [item] = blocks.splice(from, 1);
    blocks.splice(to, 0, item);
    setDraft({ ...draft, draft_content: { ...draft.draft_content, blocks } });
  };

  const save = async (publish = false) => {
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
    const row = {
      id: draft.id, slug: draft.slug.trim().replace(/^\/+|\/+$/g, ''),
      title: draft.title.trim(), page_type: draft.page_type,
      status: publish ? 'published' : 'draft',
      draft_content: content,
      published_content: publish ? content : draft.published_content,
      updated_by: auth.user.id, updated_at: new Date().toISOString()
    };
    const { error } = await supabase.from('website_pages').upsert(row, { onConflict: 'id' });
    if (error) {
      setMessage('保存失败：' + error.message); setSaving(false); return;
    }
    const { error: versionError } = await supabase.from('website_page_versions').insert({
      page_id: draft.id, snapshot: content, version_type: publish ? 'published' : 'draft',
      created_by: auth.user.id
    });
    if (versionError) {
      setMessage('页面已保存，但版本记录失败：' + versionError.message);
      setSaving(false); await loadPages(); return;
    }
    setMessage(publish ? '已保存为正式发布版本。访客页面接入将在下一步完成。' : '草稿已保存。');
    setSaving(false);
    await loadPages();
  };

  const createPage = async () => {
    const id = crypto.randomUUID();
    const slug = 'page-' + Date.now().toString().slice(-7);
    const page: WebsitePage = {
      id, slug, title: '新建展示页面', page_type: 'page', status: 'draft',
      draft_content: blankContent(), published_content: null
    };
    setDraft(page); setActiveId(id); setSelectedId('');
    setMessage('已创建本地编辑草稿。编辑后点击“保存草稿”写入数据库。');
  };

  const deletePage = async () => {
    if (!supabase || !draft || !window.confirm('确定删除这个页面及其版本记录吗？')) return;
    const { error } = await supabase.from('website_pages').delete().eq('id', draft.id);
    if (error) { setMessage('删除失败：' + error.message); return; }
    setDraft(null); setActiveId(''); setSelectedId(''); setMessage('页面已删除。');
    await loadPages();
  };

  const duplicateBlock = () => {
    if (!draft || !selectedBlock) return;
    const copy = { ...selectedBlock, id: crypto.randomUUID(), title: selectedBlock.title + '（副本）' };
    const index = draft.draft_content.blocks.findIndex((b) => b.id === selectedId);
    const blocks = [...draft.draft_content.blocks];
    blocks.splice(index + 1, 0, copy);
    setDraft({ ...draft, draft_content: { ...draft.draft_content, blocks } });
    setSelectedId(copy.id);
  };

  const removeBlock = () => {
    if (!draft || !selectedId) return;
    const blocks = draft.draft_content.blocks.filter((b) => b.id !== selectedId);
    setDraft({ ...draft, draft_content: { ...draft.draft_content, blocks } });
    setSelectedId(blocks[0]?.id ?? '');
  };

  const moveSelected = (direction: -1 | 1) => {
    if (!draft || !selectedId) return;
    const blocks = [...draft.draft_content.blocks];
    const index = blocks.findIndex((b) => b.id === selectedId);
    const next = index + direction;
    if (index < 0 || next < 0 || next >= blocks.length) return;
    [blocks[index], blocks[next]] = [blocks[next], blocks[index]];
    setDraft({ ...draft, draft_content: { ...draft.draft_content, blocks } });
  };

  const inputStyle = { width: '100%', padding: '9px 10px', border: '1px solid #d8dee5', borderRadius: 7, background: '#fff', color: '#17212b' };
  const labelStyle = { display: 'block', fontSize: 12, color: '#5d6873', margin: '12px 0 5px' };
  const buttonStyle = { border: '1px solid #d8dee5', borderRadius: 7, padding: '8px 11px', background: '#fff', cursor: 'pointer', fontSize: 12 };

  if (loading) return <div className="dx-admin-loading"><span /><p>正在读取网站页面…</p></div>;

  return (
    <div style={{ color: '#17212b', minWidth: 0 }}>
      <style>{[
        '.wb-shell{display:grid;grid-template-columns:245px minmax(360px,1fr) 285px;gap:12px;min-height:calc(100vh - 145px);align-items:stretch}',
        '.wb-panel{background:#fff;border:1px solid #e1e6eb;border-radius:10px;min-width:0;overflow:hidden}',
        '.wb-head{padding:13px 14px;border-bottom:1px solid #e8edf1;font-weight:700;display:flex;align-items:center;justify-content:space-between;gap:8px}',
        '.wb-left{padding:12px;display:flex;flex-direction:column;gap:8px}',
        '.wb-block{border:1px solid #e0e5e9;border-radius:7px;padding:9px;background:#fff;cursor:pointer;text-align:left;width:100%;color:#25313b}',
        '.wb-block.active{border-color:#0874b9;background:#eef7fd}',
        '.wb-canvas-wrap{background:#e9edf1;padding:18px;overflow:auto;min-height:650px}',
        '.wb-canvas{margin:0 auto;background:white;min-height:620px;box-shadow:0 2px 12px #17212b18;transition:width .2s;width:100%;max-width:1100px}',
        '.wb-canvas.mobile{width:390px;max-width:100%}',
        '.wb-preview-block{position:relative;cursor:pointer;outline:2px solid transparent;outline-offset:-2px}',
        '.wb-preview-block.selected{outline-color:#0782ca}',
        '.wb-preview-block img{display:block;max-width:100%;height:auto;margin:12px auto}',
        '.wb-props{padding:13px;overflow:auto;max-height:calc(100vh - 160px)}',
        '.wb-toolbar{display:flex;flex-wrap:wrap;gap:7px;align-items:center}',
        '.wb-primary{background:#073b65;color:#fff;border:1px solid #073b65;border-radius:7px;padding:9px 13px;cursor:pointer;font-size:12px}',
        '.wb-muted{font-size:12px;color:#64717d}',
        '@media(max-width:1100px){.wb-shell{grid-template-columns:210px minmax(300px,1fr)}.wb-right{grid-column:1/-1}.wb-props{max-height:none}}',
        '@media(max-width:700px){.wb-shell{grid-template-columns:1fr}.wb-canvas-wrap{min-height:420px;padding:8px}.wb-canvas{min-height:420px}.wb-left{max-height:340px;overflow:auto}}',
      ].join('\n')}</style>
      <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:12,flexWrap:'wrap',marginBottom:14}}>
        <div><h1 style={{fontSize:23,margin:'0 0 4px'}}>网站页面</h1><div className="wb-muted">可视化编辑展示页面 · 草稿与正式版本分开保存</div></div>
        <div className="wb-toolbar">
          <button style={buttonStyle} onClick={createPage}>＋ 新建页面</button>
          <button style={buttonStyle} onClick={() => void loadPages()}>刷新</button>
          <button className="wb-primary" disabled={!draft || saving} onClick={() => void save(false)}>{saving ? '保存中…' : '保存草稿'}</button>
          <button className="wb-primary" disabled={!draft || saving} onClick={() => void save(true)}>发布版本</button>
        </div>
      </div>
      {message && <div style={{padding:'10px 12px',background:'#f0f6fa',border:'1px solid #d7e6ef',borderRadius:8,marginBottom:12,fontSize:13}}>{message}</div>}
      <div className="wb-shell">
        <section className="wb-panel">
          <div className="wb-head">页面与区块</div>
          <div className="wb-left">
            <label className="wb-muted">选择页面</label>
            <select style={inputStyle} value={draft?.id ?? ''} onChange={(e) => {
              const p = pages.find((item) => item.id === e.target.value);
              if (p) { setDraft({...p, draft_content:p.draft_content ?? blankContent()}); setActiveId(p.id); setSelectedId(p.draft_content?.blocks?.[0]?.id ?? ''); }
            }}>
              <option value="">选择页面…</option>
              {pages.map((p) => <option key={p.id} value={p.id}>{p.title} · /{p.slug}</option>)}
            </select>
            {draft && <>
              <label className="wb-muted">页面区块（拖动排序）</label>
              {draft.draft_content.blocks.map((b) => <button key={b.id} className={'wb-block' + (b.id === selectedId ? ' active' : '')}
                draggable onDragStart={() => setDragId(b.id)} onDragOver={(e) => e.preventDefault()}
                onDrop={() => { moveBlock(dragId,b.id); setDragId(''); }} onClick={() => setSelectedId(b.id)}>
                <span style={{fontWeight:600}}>{blockNames[b.type]}</span><span style={{display:'block',fontSize:11,color:'#71808c',marginTop:3}}>{b.title || '未命名区块'}{!b.visible ? ' · 已隐藏' : ''}</span>
              </button>)}
              <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:6,marginTop:6}}>
                {(Object.keys(blockNames) as BlockType[]).map((type) => <button key={type} style={buttonStyle} onClick={() => addBlock(type)}>＋ {blockNames[type]}</button>)}
              </div>
              {selectedBlock && <div style={{display:'grid',gridTemplateColumns:'repeat(3,1fr)',gap:5,marginTop:6}}>
                <button style={buttonStyle} onClick={() => moveSelected(-1)}>↑ 上移</button>
                <button style={buttonStyle} onClick={duplicateBlock}>复制</button>
                <button style={buttonStyle} onClick={removeBlock}>删除</button>
              </div>}
            </>}
            {!draft && <p className="wb-muted">还没有页面。点击右上角“新建页面”开始搭建。</p>}
          </div>
        </section>
        <section className="wb-panel">
          <div className="wb-head"><span>页面预览</span><div className="wb-toolbar">
            <button style={buttonStyle} onClick={() => setDevice('desktop')}>桌面</button>
            <button style={buttonStyle} onClick={() => setDevice('mobile')}>手机</button>
          </div></div>
          <div className="wb-canvas-wrap"><div className={'wb-canvas' + (device === 'mobile' ? ' mobile' : '')}>
            {draft && draft.draft_content.blocks.filter((b) => b.visible).map((b) => <div key={b.id} className={'wb-preview-block' + (b.id === selectedId ? ' selected' : '')}
              onClick={() => setSelectedId(b.id)} style={{background:b.background,color:b.color,textAlign:b.align,padding:b.type === 'hero' ? '76px 28px' : '32px 24px',minHeight:b.type === 'hero' ? 250 : 90}}>
              {b.type === 'image' && b.imageUrl && <img src={b.imageUrl} alt={b.title} />}
              {b.type === 'hero' && b.imageUrl && <div style={{margin:'-76px -28px 22px'}}><img src={b.imageUrl} alt="" style={{width:'100%',maxHeight:300,objectFit:'cover'}} /></div>}
              {b.title && <h2 style={{fontSize:b.type === 'hero' ? 34 : 23,margin:'0 0 12px',lineHeight:1.2}}>{b.title}</h2>}
              {b.text && <p style={{fontSize: b.type === 'hero' ? 17 : 14,lineHeight:1.7,whiteSpace:'pre-wrap',maxWidth:760,margin:b.align === 'center' ? '0 auto 15px' : '0 0 15px'}}>{b.text}</p>}
              {b.type === 'products' && <div style={{border:'1px dashed currentColor',padding:18,opacity:.7}}>产品展示区域 · 发布后将接入现有产品数据</div>}
              {b.type === 'faq' && <div style={{borderTop:'1px solid #ccd3d9',paddingTop:12}}>FAQ 内容区域</div>}
              {(b.type === 'hero' || b.type === 'button' || b.type === 'contact') && b.buttonLabel && <span style={{display:'inline-block',background:'#0874b9',color:'#fff',padding:'10px 18px',borderRadius:5,fontSize:13}}>{b.buttonLabel}</span>}
            </div>)}
            {draft && draft.draft_content.blocks.length === 0 && <div style={{padding:70,textAlign:'center',color:'#78838c'}}>从左侧添加第一个区块，开始设计页面。</div>}
            {!draft && <div style={{padding:70,textAlign:'center',color:'#78838c'}}>选择或新建一个页面</div>}
          </div></div>
        </section>
        <section className="wb-panel wb-right">
          <div className="wb-head">页面 / 区块属性</div>
          <div className="wb-props">
            {draft && <>
              <strong style={{fontSize:13}}>页面设置</strong>
              <label style={labelStyle}>页面标题</label>
              <input style={inputStyle} value={draft.title} onChange={(e) => setDraft({...draft,title:e.target.value})}/>
              <label style={labelStyle}>URL 路径（不含开头斜线）</label>
              <input style={inputStyle} value={draft.slug} onChange={(e) => setDraft({...draft,slug:e.target.value.replace(/^\/+/, '')})}/>
              <label style={labelStyle}>页面状态</label><div className="wb-muted">{draft.status === 'published' ? '已有正式发布版本' : '草稿'}</div>
              <hr style={{border:0,borderTop:'1px solid #e8edf1',margin:'18px 0'}}/>
              {selectedBlock ? <>
                <strong style={{fontSize:13}}>区块设置：{blockNames[selectedBlock.type]}</strong>
                <label style={labelStyle}>显示区块</label><input type="checkbox" checked={selectedBlock.visible} onChange={(e) => updateBlock({visible:e.target.checked})}/>
                <label style={labelStyle}>标题</label><input style={inputStyle} value={selectedBlock.title} onChange={(e) => updateBlock({title:e.target.value})}/>
                <label style={labelStyle}>正文</label><textarea style={{...inputStyle,minHeight:100,resize:'vertical'}} value={selectedBlock.text} onChange={(e) => updateBlock({text:e.target.value})}/>
                <label style={labelStyle}>图片 URL</label><input style={inputStyle} value={selectedBlock.imageUrl} onChange={(e) => updateBlock({imageUrl:e.target.value})} placeholder="https://…"/>
                <label style={labelStyle}>按钮文字</label><input style={inputStyle} value={selectedBlock.buttonLabel} onChange={(e) => updateBlock({buttonLabel:e.target.value})}/>
                <label style={labelStyle}>按钮链接</label><input style={inputStyle} value={selectedBlock.buttonHref} onChange={(e) => updateBlock({buttonHref:e.target.value})}/>
                <label style={labelStyle}>背景颜色</label><input style={{...inputStyle,height:38,padding:3}} type="color" value={/^#[0-9a-f]{6}$/i.test(selectedBlock.background) ? selectedBlock.background : '#ffffff'} onChange={(e) => updateBlock({background:e.target.value})}/>
                <label style={labelStyle}>文字颜色</label><input style={{...inputStyle,height:38,padding:3}} type="color" value={/^#[0-9a-f]{6}$/i.test(selectedBlock.color) ? selectedBlock.color : '#17212b'} onChange={(e) => updateBlock({color:e.target.value})}/>
                <label style={labelStyle}>文字对齐</label><select style={inputStyle} value={selectedBlock.align} onChange={(e) => updateBlock({align:e.target.value as WebsiteBlock['align']})}><option value="left">左对齐</option><option value="center">居中</option><option value="right">右对齐</option></select>
              </> : <p className="wb-muted">选择一个区块即可编辑属性。</p>}
              <hr style={{border:0,borderTop:'1px solid #e8edf1',margin:'18px 0'}}/>
              <button style={{...buttonStyle,width:'100%',color:'#a12d2d'}} onClick={() => void deletePage()}>删除当前页面</button>
            </>}
            {!draft && <p className="wb-muted">新建或选择页面后，在这里编辑页面和区块属性。</p>}
          </div>
        </section>
      </div>
    </div>
  );
}
`,
  'supabase/migrations/008_website_builder.sql': `-- DRONEX Website Builder - first usable version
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
`
};

const backupDir = path.join(root, '.website-builder-backup-' + new Date().toISOString().replace(/[:.]/g, '-'));
fs.mkdirSync(backupDir, { recursive: true });
const changed = [];
for (const [relative, content] of Object.entries(files)) {
  const target = path.join(root, relative);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  if (fs.existsSync(target)) {
    const backup = path.join(backupDir, relative);
    fs.mkdirSync(path.dirname(backup), { recursive: true });
    fs.copyFileSync(target, backup);
  }
  fs.writeFileSync(target, content, 'utf8');
  changed.push(relative);
}
if (shell !== fs.readFileSync(shellPath, 'utf8')) {
  const shellBackup = path.join(backupDir, 'src/components/admin/shell.tsx');
  fs.mkdirSync(path.dirname(shellBackup), { recursive: true });
  fs.copyFileSync(shellPath, shellBackup);
  fs.writeFileSync(shellPath, shell, 'utf8');
  changed.push('src/components/admin/shell.tsx');
}
console.log('Website Builder 第一阶段文件已写入：');
for (const f of changed) console.log(' - ' + f);
console.log('原文件备份目录：' + path.relative(root, backupDir));
console.log('下一步：先在 Supabase SQL Editor 执行 supabase/migrations/008_website_builder.sql，再运行 pnpm ts-check。');
