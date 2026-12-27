'use client';

import Link from 'next/link';
import {
  ArrowRight,
  CheckCircle2,
  Circle,
  Database,
  ExternalLink,
  FileText,
  Globe2,
  Package,
  Pencil,
  Settings,
  ShoppingBag,
  Store,
  Tag,
} from 'lucide-react';
import { useMemo } from 'react';
import { applyProductOverride, formatMoney, isPublished } from '../../lib/admin/store';
import type { Product } from '../../lib/types';
import { useAdmin } from '../admin-provider';
import { AdminPageHeader, LocalModeNotice, StatusBadge } from './ui';

interface AdminOverviewProps {
  products: Product[];
  collectionCount: number;
  articleCount: number;
  contentPageCount: number;
}

export function AdminOverview({ products: sourceProducts, collectionCount, articleCount, contentPageCount }: AdminOverviewProps) {
  const { state } = useAdmin();
  const products = useMemo(() => sourceProducts.map((product) => (
    applyProductOverride(product, state.products[product.handle])
  )), [sourceProducts, state.products]);
  const activeProducts = sourceProducts.filter((product) => isPublished(state.products[product.handle])).length;
  const availableProducts = products.filter((product) => product.available && isPublished(state.products[product.handle])).length;
  const editCount = Object.keys(state.products).length;
  const variantCount = products.reduce((total, product) => total + product.variants.length, 0);
  const setupCount = editCount > 0 ? 2 : 1;
  const recentProducts = [...products].sort((a, b) => {
    const aEdited = state.products[a.handle] ? 1 : 0;
    const bEdited = state.products[b.handle] ? 1 : 0;
    return bEdited - aEdited;
  }).slice(0, 6);

  return (
    <>
      <AdminPageHeader
        eyebrow="DRONEX 工作台"
        title={`欢迎管理 ${state.settings.storeName || '你的商店'}`}
        description="管理真实目录、准备后续数据迁移，并直接预览前台变化。"
        actions={<><Link className="dx-admin-button is-secondary" href="/" target="_blank" rel="noreferrer"><Store size={16} /> 查看商店</Link><Link className="dx-admin-button" href="/admin/products"><Tag size={16} /> 管理产品</Link></>}
      />
      <LocalModeNotice />

      <section className="dx-admin-stats" aria-label="商店目录摘要">
        <article><div><span>活跃产品</span><strong>{activeProducts}</strong><small>共 {sourceProducts.length} 个本地产品</small></div><i><Package size={20} /></i></article>
        <article><div><span>可供货产品</span><strong>{availableProducts}</strong><small>{variantCount} 个真实变体</small></div><i><CheckCircle2 size={20} /></i></article>
        <article><div><span>内容集合</span><strong>{collectionCount}</strong><small>{articleCount} 篇文章 · {contentPageCount} 个页面</small></div><i><FileText size={20} /></i></article>
        <article><div><span>本地修改</span><strong>{editCount}</strong><small>{state.updatedAt ? '此浏览器已有保存记录' : '尚未修改产品'}</small></div><i><Pencil size={20} /></i></article>
      </section>

      <div className="dx-admin-overview-grid">
        <section className="dx-admin-card dx-admin-setup">
          <div className="dx-admin-card__header">
            <div><h2>商店准备指南</h2><p>先完成本地目录验证，再连接共享数据库和正式域名。</p></div>
            <span>{setupCount} / 4</span>
          </div>
          <div className="dx-admin-progress" aria-label={`已完成 ${setupCount} 项，共 4 项`}><i style={{ width: `${setupCount * 25}%` }} /></div>
          <div className="dx-admin-checklist">
            <article className="is-complete">
              <CheckCircle2 size={21} />
              <div><h3>本地目录已连接</h3><p>59 个原站产品、真实图片和变体已载入后台。</p></div>
              <span>已完成</span>
            </article>
            <article className={editCount > 0 ? 'is-complete' : ''}>
              {editCount > 0 ? <CheckCircle2 size={21} /> : <Circle size={21} />}
              <div><h3>编辑第一件产品</h3><p>调整标题、价格或供货状态，并在前台验证同步。</p></div>
              <Link href="/admin/products">选择产品 <ArrowRight size={15} /></Link>
            </article>
            <article>
              <Circle size={21} />
              <div><h3>连接 Supabase</h3><p>当前仅预留适配层，不会在浏览器暴露 Service Role Key。</p></div>
              <Link href="/admin/settings">查看设置 <ArrowRight size={15} /></Link>
            </article>
            <article>
              <Circle size={21} />
              <div><h3>部署并绑定域名</h3><p>完成数据库迁移后，将同一份目录数据部署到你的正式域名。</p></div>
              <span>待处理</span>
            </article>
          </div>
        </section>

        <aside className="dx-admin-card dx-admin-store-card">
          <div className="dx-admin-card__header"><div><h2>在线商店</h2><p>前台与后台共用本地覆盖数据</p></div><span className="dx-admin-live"><i /> 已连接</span></div>
          <div className="dx-admin-store-preview">
            <img src="/dronex-logo.webp" alt="DRONEX" width="76" height="76" />
            <div><strong>{state.settings.storeName}</strong><p>{state.settings.address}</p><span>{state.settings.supportEmail}</span></div>
          </div>
          <div className="dx-admin-store-facts">
            <p><span>目录</span><strong>{sourceProducts.length} 个产品</strong></p>
            <p><span>购物车</span><strong>本地演示</strong></p>
            <p><span>交易</span><strong>已禁用</strong></p>
          </div>
          <Link className="dx-admin-button is-secondary is-full" href="/" target="_blank" rel="noreferrer">打开前台 <ExternalLink size={15} /></Link>
        </aside>
      </div>

      <section className="dx-admin-card dx-admin-recent">
        <div className="dx-admin-card__header"><div><h2>产品目录</h2><p>修改过的产品会优先显示在这里。</p></div><Link href="/admin/products">查看全部 <ArrowRight size={15} /></Link></div>
        <div className="dx-admin-table-wrap">
          <table className="dx-admin-table">
            <thead><tr><th>产品</th><th>状态</th><th>类型</th><th>价格</th><th><span className="sr-only">操作</span></th></tr></thead>
            <tbody>{recentProducts.map((product) => (
              <tr key={product.id}>
                <td><Link className="dx-admin-product-cell" href={`/admin/products/${product.handle}`}>{product.featured_image ? <img src={product.featured_image} alt="" width="42" height="42" /> : <Package size={24} />}<span><strong>{product.title}</strong><small>{product.variants.length} 个变体</small></span></Link></td>
                <td><StatusBadge status={state.products[product.handle]?.status ?? 'active'} available={product.available} /></td>
                <td>{product.type || '未分类'}</td>
                <td>{formatMoney(product.price_min)}</td>
                <td><Link className="dx-admin-row-action" href={`/admin/products/${product.handle}`} aria-label={`编辑 ${product.title}`}><Pencil size={16} /></Link></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      </section>

      <section className="dx-admin-quick-links" aria-label="快捷入口">
        <Link href="/admin/orders"><ShoppingBag size={20} /><span><strong>订单</strong><small>查看本地购物车与订单边界</small></span><ArrowRight size={16} /></Link>
        <Link href="/admin/analytics"><Database size={20} /><span><strong>目录分析</strong><small>按品牌和类型检查真实产品数据</small></span><ArrowRight size={16} /></Link>
        <Link href="/admin/settings"><Settings size={20} /><span><strong>迁移设置</strong><small>导出本地修改并准备 Supabase 对接</small></span><ArrowRight size={16} /></Link>
        <Link href="/" target="_blank" rel="noreferrer"><Globe2 size={20} /><span><strong>前台预览</strong><small>验证桌面和移动端购物体验</small></span><ExternalLink size={16} /></Link>
      </section>
    </>
  );
}
