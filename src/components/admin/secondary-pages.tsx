'use client';

import Link from 'next/link';
import {
  ArrowRight,
  BookOpen,
  ExternalLink,
  FileText,
  FolderOpen,
  LockKeyhole,
  Package,
  ShoppingBag,
  Store,
  UserRound,
} from 'lucide-react';
import { useMemo } from 'react';
import { applyProductOverride, formatMoney, isPublished } from '../../lib/admin/store';
import type { Product } from '../../lib/types';
import { useAdmin } from '../admin-provider';
import { useCart } from '../cart-provider';
import { AdminPageHeader, EmptyState, LocalModeNotice } from './ui';

export function AdminOrders() {
  const { lines, count, subtotal } = useCart();
  return (
    <>
      <AdminPageHeader eyebrow="销售管理" title="订单" description="这里不会生成演示订单或伪造成交额；只展示当前浏览器中真实存在的购物车。" actions={<Link className="dx-admin-button" href="/collections/all" target="_blank" rel="noreferrer"><Store size={16} /> 前往前台选购</Link>} />
      <LocalModeNotice />
      <section className="dx-admin-stats is-three"><article><div><span>真实订单</span><strong>0</strong><small>本地演示不创建订单</small></div><i><ShoppingBag size={20} /></i></article><article><div><span>购物车商品</span><strong>{count}</strong><small>{lines.length} 个购物车行</small></div><i><Package size={20} /></i></article><article><div><span>购物车小计</span><strong className="is-money">{formatMoney(subtotal)}</strong><small>不会扣款或提交支付</small></div><i><LockKeyhole size={20} /></i></article></section>
      <section className="dx-admin-card">
        {lines.length ? (
          <>
            <div className="dx-admin-card__header"><div><h2>当前本地购物车</h2><p>这是购物车内容，不是已提交订单。</p></div><span>{count} 件商品</span></div>
            <div className="dx-admin-table-wrap"><table className="dx-admin-table"><thead><tr><th>商品</th><th>变体</th><th>数量</th><th>单价</th><th>合计</th></tr></thead><tbody>{lines.map((line) => <tr key={line.key}><td><span className="dx-admin-product-cell">{line.image ? <img src={line.image} alt="" width="42" height="42" /> : <Package size={24} />}<span><strong>{line.title}</strong><small>{line.handle}</small></span></span></td><td>{line.variantTitle}</td><td>{line.quantity}</td><td>{formatMoney(line.price)}</td><td><strong>{formatMoney(line.price * line.quantity)}</strong></td></tr>)}</tbody></table></div>
          </>
        ) : <EmptyState icon={<ShoppingBag size={32} />} title="还没有订单或购物车商品" description="前台加入购物车的商品会显示在这里，但不会被包装成已支付订单。" action={<Link className="dx-admin-button is-secondary" href="/collections/all">打开产品目录</Link>} />}
      </section>
    </>
  );
}

export function AdminCustomers() {
  return (
    <>
      <AdminPageHeader eyebrow="客户关系" title="客户" description="此阶段没有客户账户系统，也不会采集或伪造客户资料。" />
      <LocalModeNotice />
      <section className="dx-admin-card"><EmptyState icon={<UserRound size={32} />} title="暂无客户数据" description="前台目前仅使用本地购物车，没有登录、结账或客户资料收集流程。接入 Supabase Auth 后，可在这里显示真实客户。" action={<Link className="dx-admin-button is-secondary" href="/admin/settings">查看后续迁移配置</Link>} /></section>
      <section className="dx-admin-card dx-admin-privacy-note"><LockKeyhole size={22} /><div><h2>默认隐私边界</h2><p>当前后台不请求客户姓名、地址、电话或付款信息。后续接入认证时，应同时配置行级安全策略和服务端权限校验。</p></div></section>
    </>
  );
}

interface ContentGroup {
  handle: string;
  title: string;
  path: string;
  count?: number;
}

export function AdminContent({ collections, articles, pages }: { collections: ContentGroup[]; articles: ContentGroup[]; pages: ContentGroup[] }) {
  return (
    <>
      <AdminPageHeader eyebrow="在线商店" title="内容" description="浏览现有集合、博客文章和独立页面；原始内容与前台路由保持一致。" actions={<Link className="dx-admin-button is-secondary" href="/blogs/guides" target="_blank" rel="noreferrer">查看博客 <ExternalLink size={15} /></Link>} />
      <section className="dx-admin-content-summary"><article><FolderOpen size={23} /><strong>{collections.length}</strong><span>产品集合</span></article><article><BookOpen size={23} /><strong>{articles.length}</strong><span>博客文章</span></article><article><FileText size={23} /><strong>{pages.length}</strong><span>独立页面</span></article></section>
      <ContentSection title="产品集合" description="集合产品数量来自原站结构化目录。" items={collections} basePath="/collections" />
      <ContentSection title="最新博客文章" description="保留原始发布内容、图片和 URL 层级。" items={articles.slice(0, 12)} basePath="" />
      <ContentSection title="独立页面" description="公司、联系方式、运输与售后等内容页面。" items={pages} basePath="" />
    </>
  );
}

function ContentSection({ title, description, items, basePath }: { title: string; description: string; items: ContentGroup[]; basePath: string }) {
  return (
    <section className="dx-admin-card dx-admin-content-list">
      <div className="dx-admin-card__header"><div><h2>{title}</h2><p>{description}</p></div><span>{items.length} 项</span></div>
      <div>{items.map((item) => <Link key={`${item.path}-${item.handle}`} href={item.path || `${basePath}/${item.handle}`} target="_blank" rel="noreferrer"><span><strong>{item.title}</strong><small>{item.path || `${basePath}/${item.handle}`}</small></span>{typeof item.count === 'number' && <b>{item.count} 个产品</b>}<ExternalLink size={15} /></Link>)}</div>
    </section>
  );
}

export function AdminAnalytics({ products: sourceProducts }: { products: Product[] }) {
  const { state } = useAdmin();
  const analytics = useMemo(() => {
    const products = sourceProducts.map((product) => applyProductOverride(product, state.products[product.handle]));
    const published = products.filter((product) => isPublished(state.products[product.handle]));
    const available = published.filter((product) => product.available);
    const prices = published.map((product) => product.price_min);
    const vendorCounts = new Map<string, number>();
    const typeCounts = new Map<string, number>();
    published.forEach((product) => {
      const vendor = product.vendor || '未标注品牌';
      const type = product.type || '未分类';
      vendorCounts.set(vendor, (vendorCounts.get(vendor) ?? 0) + 1);
      typeCounts.set(type, (typeCounts.get(type) ?? 0) + 1);
    });
    return {
      products,
      published,
      available,
      prices,
      vendors: [...vendorCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8),
      types: [...typeCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8),
    };
  }, [sourceProducts, state.products]);
  const { products, published, available, prices, vendors, types } = analytics;
  const averagePrice = prices.length ? Math.round(prices.reduce((total, price) => total + price, 0) / prices.length) : 0;
  const lowestPrice = prices.length ? Math.min(...prices) : 0;
  const highestPrice = prices.length ? Math.max(...prices) : 0;
  const maxVendor = Math.max(1, ...vendors.map((entry) => entry[1]));
  const maxType = Math.max(1, ...types.map((entry) => entry[1]));

  return (
    <>
      <AdminPageHeader eyebrow="目录洞察" title="分析" description="仅根据真实目录和本地修改计算，不展示虚构的流量、转化率或销售额。" actions={<Link className="dx-admin-button is-secondary" href="/admin/products">管理目录 <ArrowRight size={15} /></Link>} />
      <LocalModeNotice />
      <section className="dx-admin-stats"><article><div><span>已发布产品</span><strong>{published.length}</strong><small>总计 {products.length} 个产品</small></div><i><Package size={20} /></i></article><article><div><span>供货率</span><strong>{published.length ? Math.round(available.length / published.length * 100) : 0}%</strong><small>{available.length} 个可供货产品</small></div><i><Store size={20} /></i></article><article><div><span>平均起价</span><strong className="is-money">{formatMoney(averagePrice)}</strong><small>按产品起价算术平均</small></div><i><BarChartIcon /></i></article><article><div><span>价格范围</span><strong className="is-money is-range">{formatMoney(lowestPrice)} – {formatMoney(highestPrice)}</strong><small>基于当前本地目录</small></div><i><BarChartIcon /></i></article></section>
      <div className="dx-admin-analytics-grid"><AnalyticsBars title="按品牌分布" description="产品数量最多的品牌" entries={vendors} maximum={maxVendor} /><AnalyticsBars title="按产品类型分布" description="目录中的主要产品类型" entries={types} maximum={maxType} /></div>
      <section className="dx-admin-card dx-admin-chart-note"><LockKeyhole size={20} /><p>销售分析将在真实订单数据源接入后启用。当前页面刻意不包含演示销售曲线，以免与真实业务数据混淆。</p></section>
    </>
  );
}

function BarChartIcon() {
  return <Package size={20} />;
}

function AnalyticsBars({ title, description, entries, maximum }: { title: string; description: string; entries: Array<[string, number]>; maximum: number }) {
  return <section className="dx-admin-card dx-admin-bars"><div className="dx-admin-card__header"><div><h2>{title}</h2><p>{description}</p></div></div><div>{entries.map(([label, count]) => <article key={label}><p><span>{label}</span><strong>{count}</strong></p><div><i style={{ width: `${Math.max(4, count / maximum * 100)}%` }} /></div></article>)}</div></section>;
}
