'use client';

import Link from 'next/link';
import {
  Check,
  Database,
  Download,
  ExternalLink,
  Globe2,
  HardDrive,
  KeyRound,
  RotateCcw,
  Save,
  ServerCog,
  ShieldCheck,
  Store,
} from 'lucide-react';
import { useState } from 'react';
import { useAdmin } from '../admin-provider';
import { AdminPageHeader, LocalModeNotice } from './ui';

export function AdminSettings() {
  const { isLoaded } = useAdmin();
  if (!isLoaded) return <div className="dx-admin-loading"><span /><p>正在读取店铺设置…</p></div>;
  return <AdminSettingsForm />;
}

function AdminSettingsForm() {
  const { state, updateSettings, resetAll, saveStatus, storageError } = useAdmin();
  const [settings, setSettings] = useState(state.settings);
  const dirty = JSON.stringify(settings) !== JSON.stringify(state.settings);

  const change = (key: keyof typeof settings, value: string) => {
    setSettings((current) => ({ ...current, [key]: value }));
  };

  const save = () => {
    updateSettings({
      ...settings,
      storeName: settings.storeName.trim() || 'DRONEX',
      supportEmail: settings.supportEmail.trim(),
      address: settings.address.trim(),
      announcement: settings.announcement.trim(),
    });
  };

  const exportState = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'dronex-admin-local-state.json';
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const clearLocalState = () => {
    if (!window.confirm('确定清除全部产品覆盖和店铺设置吗？首页装修配置会保留。云端数据也会同步恢复默认值，此操作不可撤销。')) return;
    resetAll();
    setSettings({
      storeName: 'DRONEX',
      supportEmail: 'sales@dronexchina.com',
      address: 'Dronex China based in Hong Kong',
      announcement: '',
    });
  };

  return (
    <>
      <AdminPageHeader eyebrow="店铺配置" title="设置" description="管理店铺信息、前台公告和共享数据。" actions={<button className="dx-admin-button" type="button" disabled={!dirty} onClick={save}><Save size={16} /> 保存设置</button>} />
      <LocalModeNotice />
      {saveStatus === 'saved' && !dirty && <div className="dx-admin-save-status is-saved" role="status"><Check size={16} /> 店铺设置已成功保存到当前数据源。</div>}
      {saveStatus === 'saving' && <div className="dx-admin-save-status" role="status">正在保存店铺设置…</div>}
      {saveStatus === 'error' && storageError && <div className="dx-admin__storage-error" role="alert">{storageError}</div>}
      <div className="dx-admin-settings-grid">
        <section className="dx-admin-card dx-admin-form-card">
          <div className="dx-admin-card__header"><div><h2>店铺信息</h2><p>保存后同步到前台和共享数据库。</p></div><Store size={20} /></div>
          <div className="dx-admin-settings-fields">
            <label className="dx-admin-field"><span>店铺名称</span><input value={settings.storeName} onChange={(event) => change('storeName', event.target.value)} maxLength={80} /></label>
            <label className="dx-admin-field"><span>公开联系邮箱</span><input type="email" value={settings.supportEmail} onChange={(event) => change('supportEmail', event.target.value)} required /></label>
            <label className="dx-admin-field"><span>公司地址</span><input value={settings.address} onChange={(event) => change('address', event.target.value)} maxLength={180} /></label>
            <label className="dx-admin-field"><span>前台公告</span><textarea value={settings.announcement} onChange={(event) => change('announcement', event.target.value)} placeholder="例如：New enterprise drone packages are now available." maxLength={240} rows={3} /><small>{settings.announcement.length} / 240 · 留空则不显示公告</small></label>
          </div>
          <div className="dx-admin-settings-actions"><button className="dx-admin-button" type="button" disabled={!dirty} onClick={save}>保存设置</button><Link className="dx-admin-button is-secondary" href="/" target="_blank" rel="noreferrer">前台预览 <ExternalLink size={15} /></Link></div>
        </section>

        <aside className="dx-admin-card dx-admin-announcement-preview">
          <div className="dx-admin-card__header"><div><h2>公告预览</h2><p>保存后在前台页头下方显示</p></div><Globe2 size={20} /></div>
          <div className="dx-admin-preview-browser"><div><i /><i /><i /><span>dronex storefront</span></div><header><img src="/dronex-logo.webp" alt="" width="44" height="44" /><strong>{settings.storeName || 'DRONEX'}</strong></header><aside>{settings.announcement || '公告留空时，前台不会显示此区域。'}</aside><main><span /><span /><span /></main></div>
        </aside>
      </div>

      <section className="dx-admin-card dx-admin-data-section">
        <div className="dx-admin-card__header"><div><h2>数据源与安全</h2><p>前台商品内容仍由本地内容目录提供，管理覆盖与店铺设置通过独立数据表共享。</p></div><Database size={21} /></div>
        <div className="dx-admin-data-sources">
          <article><HardDrive size={24} /><div><h3>浏览器本地缓存</h3><p>版本化键 <code>dronex-admin-state-v1</code>，用于离线回退与前台运行时同步，不作为云端主数据源。</p></div></article>
          <article className="is-active"><ServerCog size={24} /><div><h3>Supabase <span>共享数据源</span></h3><p>使用 <code>NEXT_PUBLIC_SUPABASE_URL</code> 与 <code>NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY</code>，管理员登录后可写入独立的店铺状态表。</p></div></article>
          <article><ShieldCheck size={24} /><div><h3>安全边界</h3><p>浏览器仅使用 Supabase Publishable Key；数据库 RLS 只允许现有 admin / super_admin 角色修改管理状态表。不会改写旧商品、订单和支付表。</p></div></article>
        </div>
      </section>

      <section className="dx-admin-card dx-admin-export-section">
        <div><Download size={23} /><div><h2>导出管理数据</h2><p>下载当前产品覆盖、店铺设置和首页装修配置的 JSON 备份。原始商品内容和旧数据库商品数据不会被修改。</p></div></div>
        <button className="dx-admin-button is-secondary" type="button" onClick={exportState}><Download size={16} /> 导出管理数据</button>
      </section>

      <section className="dx-admin-card dx-admin-reset-section">
        <div><KeyRound size={22} /><div><h2>重置店铺管理数据</h2><p>清除全部产品覆盖和店铺设置，恢复为默认 DRONEX 信息；首页装修配置会保留。</p></div></div>
        <button type="button" onClick={clearLocalState}><RotateCcw size={16} /> 重置全部管理数据</button>
      </section>
    </>
  );
}
