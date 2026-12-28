'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  BarChart3,
  Bell,
  ChevronRight,
  CircleHelp,
  ExternalLink,
  FileText,
  Home,
  Menu,
  PanelsTopLeft,
  Package,
  Search,
  Settings,
  ShoppingBag,
  Store,
  Tag,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { getSupabaseClient } from '../../lib/supabase/client';
import { hasDronexAdminRole } from '../../lib/admin/permissions';
import { isSupabaseConfigured } from '../../lib/supabase/config';
import productData from '../../../data/products/index.json';
import { applyProductOverride, formatMoney } from '../../lib/admin/store';
import type { Product } from '../../lib/types';
import { useAdmin } from '../admin-provider';

const products = productData as Product[];

interface NavigationItem {
  href: string;
  label: string;
  icon: LucideIcon;
}

const navigation: NavigationItem[] = [
  { href: '/admin', label: '主页', icon: Home },
  { href: '/admin/orders', label: '订单', icon: ShoppingBag },
  { href: '/admin/products', label: '产品', icon: Tag },
  { href: '/admin/customers', label: '客户', icon: Users },
  { href: '/admin/content', label: '内容', icon: FileText },
  { href: '/admin/homepage', label: '首页装修', icon: PanelsTopLeft },
  { href: '/admin/website', label: '页面装修', icon: PanelsTopLeft },
  { href: '/admin/analytics', label: '分析', icon: BarChart3 },
  { href: '/admin/settings', label: '设置', icon: Settings },
];

export function AdminShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { state, storageError, dataSource } = useAdmin();
  const [authStatus, setAuthStatus] = useState<'checking' | 'allowed' | 'unconfigured' | 'denied'>('checking');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (pathname === '/admin/login') return;
    if (!isSupabaseConfigured) {
      setAuthStatus('unconfigured');
      return;
    }
    let active = true;
    const verifyAdmin = async () => {
      const supabase = getSupabaseClient();
      if (!supabase) {
        if (active) setAuthStatus('unconfigured');
        return;
      }
      const { data: userData, error: userError } = await supabase.auth.getUser();
      if (userError || !userData.user) {
        if (active) router.replace('/admin/login');
        return;
      }
      const { data: roleRows, error: roleError } = await supabase
        .from('user_roles')
        .select('role')
        .eq('user_id', userData.user.id);
      if (!active) return;
      if (roleError || !hasDronexAdminRole(roleRows)) {
        setAuthStatus('denied');
        return;
      }
      setAuthStatus('allowed');
    };
    void verifyAdmin();
    return () => { active = false; };
  }, [pathname, router]);

  useEffect(() => {
    const handleKeyboard = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        searchRef.current?.focus();
      }
      if (event.key === 'Escape') {
        setQuery('');
        setNotificationsOpen(false);
        setMobileOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyboard);
    return () => window.removeEventListener('keydown', handleKeyboard);
  }, []);

  const results = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return [];
    return products
      .map((product) => applyProductOverride(product, state.products[product.handle]))
      .filter((product) => `${product.title} ${product.vendor} ${product.type}`.toLowerCase().includes(normalized))
      .slice(0, 6);
  }, [query, state.products]);

  if (pathname === '/admin/login') return <>{children}</>;
  if (authStatus !== 'allowed') {
    const message = authStatus === 'unconfigured'
      ? 'Supabase 尚未配置，后台管理入口已锁定。'
      : authStatus === 'denied'
        ? '当前账号没有 DRONEX 管理员权限。'
        : '正在验证管理员身份…';
    return <div className="dx-admin-auth-gate" role="status"><img src="/dronex-logo.webp" alt="DRONEX" width="64" height="64" /><h1>DRONEX Admin</h1><p>{message}</p>{authStatus !== 'checking' && <Link href="/admin/login">管理员登录</Link>}</div>;
  }

  return (
    <div className="dx-admin">
      <button
        className={`dx-admin__overlay${mobileOpen ? ' is-visible' : ''}`}
        type="button"
        aria-label="关闭管理导航"
        onClick={() => setMobileOpen(false)}
      />
      <aside className={`dx-admin__sidebar${mobileOpen ? ' is-open' : ''}`} aria-label="后台主导航">
        <div className="dx-admin__brand-row">
          <Link className="dx-admin__brand" href="/admin" onClick={() => setMobileOpen(false)}>
            <img src="/dronex-logo.webp" alt="" width="38" height="38" />
            <span>{state.settings.storeName || 'DRONEX'}</span>
            <small>ADMIN</small>
          </Link>
          <button className="dx-admin__mobile-close" type="button" onClick={() => setMobileOpen(false)} aria-label="关闭导航">
            <X size={19} />
          </button>
        </div>
        <nav className="dx-admin__nav">
          {navigation.map((item) => {
            const active = item.href === '/admin' ? pathname === item.href : pathname.startsWith(item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={active ? 'is-active' : ''}
                aria-current={active ? 'page' : undefined}
                onClick={() => setMobileOpen(false)}
              >
                <Icon size={18} strokeWidth={1.8} />
                <span>{item.label}</span>
                {item.href === '/admin/products' && <small>{products.length}</small>}
              </Link>
            );
          })}
        </nav>
        <div className="dx-admin__channel">
          <p>销售渠道</p>
          <Link href="/" target="_blank" rel="noreferrer">
            <Store size={18} />
            <span>在线商店</span>
            <ExternalLink size={14} />
          </Link>
        </div>
        <div className="dx-admin__sidebar-footer">
          <span><i /> {dataSource === 'supabase' ? '云端数据模式' : '本地数据回退'}</span>
          <p>{dataSource === 'supabase' ? 'Supabase 已连接' : 'Supabase 未连接'}</p>
          <Link href="/admin/settings"><Settings size={15} /> 数据与迁移设置</Link>
        </div>
      </aside>

      <div className="dx-admin__workspace">
        <header className="dx-admin__topbar">
          <button className="dx-admin__menu-button" type="button" onClick={() => setMobileOpen(true)} aria-label="打开管理导航">
            <Menu size={21} />
          </button>
          <div className="dx-admin__search-wrap">
            <Search size={17} />
            <input
              ref={searchRef}
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="搜索产品、SKU 或类型"
              aria-label="全局搜索产品"
            />
            <kbd>Ctrl K</kbd>
            {query.trim() && (
              <div className="dx-admin__search-results">
                <div className="dx-admin__search-caption">产品</div>
                {results.length ? results.map((product) => (
                  <Link key={product.id} href={`/admin/products/${product.handle}`} onClick={() => setQuery('')}>
                    {product.featured_image ? <img src={product.featured_image} alt="" width="36" height="36" /> : <Package size={22} />}
                    <span><strong>{product.title}</strong><small>{product.vendor} · {product.type}</small></span>
                    <b>{formatMoney(product.price_min)}</b>
                  </Link>
                )) : <p className="dx-admin__search-empty">没有匹配的产品</p>}
                <Link className="dx-admin__search-all" href={`/admin/products?q=${encodeURIComponent(query)}`} onClick={() => setQuery('')}>
                  查看全部结果 <ChevronRight size={15} />
                </Link>
              </div>
            )}
          </div>
          <div className="dx-admin__top-actions">
            <Link className="dx-admin__view-store" href="/" target="_blank" rel="noreferrer">
              <Store size={17} /><span>查看商店</span>
            </Link>
            <div className="dx-admin__notifications">
              <button type="button" aria-label="查看通知" aria-expanded={notificationsOpen} onClick={() => setNotificationsOpen((open) => !open)}>
                <Bell size={19} /><i />
              </button>
              {notificationsOpen && (
                <div className="dx-admin__notification-panel">
                  <strong>{dataSource === 'supabase' ? 'Supabase 云端数据已连接' : '本地数据回退模式'}</strong>
                  <p>{dataSource === 'supabase' ? '产品修改会保存到共享数据库。' : '当前产品修改保存在此浏览器中，尚未同步到共享数据库。'}</p>
                  <Link href="/admin/settings" onClick={() => setNotificationsOpen(false)}>查看迁移设置</Link>
                </div>
              )}
            </div>
            <Link className="dx-admin__help" href="/pages/contact" target="_blank" rel="noreferrer" aria-label="打开联系支持页面">
              <CircleHelp size={19} />
            </Link>
            <button className="dx-admin__avatar" type="button" aria-label="退出管理员账号" onClick={() => { void getSupabaseClient()?.auth.signOut().then(() => router.replace('/admin/login')); }}>退出</button>
          </div>
        </header>
        {storageError && <div className="dx-admin__storage-error" role="alert">{storageError}</div>}
        <main className="dx-admin__main" id="admin-content">{children}</main>
      </div>
    </div>
  );
}
