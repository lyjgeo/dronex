'use client';

import Link from 'next/link';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Download,
  ExternalLink,
  Package,
  Pencil,
  RotateCcw,
  Search,
  Store,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  applyProductOverride,
  formatMoney,
  isPublished,
  type AdminProductStatus,
} from '../../lib/admin/store';
import type { Product } from '../../lib/types';
import { useAdmin } from '../admin-provider';
import { AdminPageHeader, EmptyState, LocalModeNotice, StatusBadge } from './ui';

const PAGE_SIZE = 12;
type ProductFilter = 'all' | 'active' | 'draft' | 'archived' | 'unavailable';

export function AdminProducts({ products: sourceProducts, initialQuery = '' }: { products: Product[]; initialQuery?: string }) {
  const { state, updateProduct } = useAdmin();
  const [query, setQuery] = useState(initialQuery);
  const [filter, setFilter] = useState<ProductFilter>('all');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const resolvedProducts = useMemo(() => sourceProducts.map((product) => (
    applyProductOverride(product, state.products[product.handle])
  )), [sourceProducts, state.products]);

  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return resolvedProducts.filter((product) => {
      const override = state.products[product.handle];
      const status = override?.status ?? 'active';
      if (filter === 'active' && status !== 'active') return false;
      if (filter === 'draft' && status !== 'draft') return false;
      if (filter === 'archived' && status !== 'archived') return false;
      if (filter === 'unavailable' && product.available) return false;
      if (!normalized) return true;
      const skus = product.variants.map((variant) => variant.sku ?? '').join(' ');
      return `${product.title} ${product.vendor} ${product.type} ${skus}`.toLowerCase().includes(normalized);
    });
  }, [filter, query, resolvedProducts, state.products]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const visible = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const allVisibleSelected = visible.length > 0 && visible.every((product) => selected.has(product.handle));
  const counts = {
    all: sourceProducts.length,
    active: sourceProducts.filter((product) => isPublished(state.products[product.handle])).length,
    draft: sourceProducts.filter((product) => state.products[product.handle]?.status === 'draft').length,
    archived: sourceProducts.filter((product) => state.products[product.handle]?.status === 'archived').length,
    unavailable: resolvedProducts.filter((product) => !product.available).length,
  };

  const changeFilter = (next: ProductFilter) => {
    setFilter(next);
    setPage(1);
    setSelected(new Set());
  };

  const toggleVisible = () => {
    const next = new Set(selected);
    if (allVisibleSelected) visible.forEach((product) => next.delete(product.handle));
    else visible.forEach((product) => next.add(product.handle));
    setSelected(next);
  };

  const setBulkStatus = (status: AdminProductStatus) => {
    selected.forEach((handle) => updateProduct(handle, { status }));
    setSelected(new Set());
  };

  const exportCatalog = () => {
    const payload = filtered.map((product) => ({
      ...product,
      adminStatus: state.products[product.handle]?.status ?? 'active',
    }));
    const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'dronex-local-catalog.json';
    anchor.click();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <AdminPageHeader
        eyebrow="目录管理"
        title="产品"
        description={`${sourceProducts.length} 个真实产品 · ${sourceProducts.reduce((total, product) => total + product.variants.length, 0)} 个变体`}
        actions={<><button className="dx-admin-button is-secondary" type="button" onClick={exportCatalog}><Download size={16} /> 导出当前结果</button><Link className="dx-admin-button" href="/collections/all" target="_blank" rel="noreferrer"><Store size={16} /> 查看前台目录</Link></>}
      />
      <LocalModeNotice />
      <section className="dx-admin-card dx-admin-products-card">
        <div className="dx-admin-product-tabs" role="tablist" aria-label="产品状态筛选">
          {([
            ['all', '全部'], ['active', '活跃'], ['draft', '草稿'], ['archived', '已归档'], ['unavailable', '缺货'],
          ] as Array<[ProductFilter, string]>).map(([value, label]) => (
            <button key={value} type="button" role="tab" aria-selected={filter === value} className={filter === value ? 'is-active' : ''} onClick={() => changeFilter(value)}>
              {label}<span>{counts[value]}</span>
            </button>
          ))}
        </div>
        <div className="dx-admin-product-tools">
          <label><Search size={17} /><input type="search" value={query} onChange={(event) => { setQuery(event.target.value); setPage(1); }} placeholder="搜索标题、品牌、类型或 SKU" aria-label="搜索产品目录" /></label>
          {(query || filter !== 'all') && <button type="button" onClick={() => { setQuery(''); changeFilter('all'); }}><RotateCcw size={15} /> 清除筛选</button>}
        </div>
        {selected.size > 0 && (
          <div className="dx-admin-bulk-bar">
            <strong>已选择 {selected.size} 项</strong>
            <button type="button" onClick={() => setBulkStatus('active')}><CheckCircle2 size={15} /> 设为活跃</button>
            <button type="button" onClick={() => setBulkStatus('draft')}>转为草稿</button>
            <button type="button" onClick={() => setBulkStatus('archived')}>归档</button>
            <button type="button" onClick={() => setSelected(new Set())}>取消选择</button>
          </div>
        )}
        {visible.length ? (
          <div className="dx-admin-table-wrap">
            <table className="dx-admin-table dx-admin-products-table">
              <thead><tr><th className="is-checkbox"><input type="checkbox" checked={allVisibleSelected} onChange={toggleVisible} aria-label="选择本页全部产品" /></th><th>产品</th><th>状态</th><th>供货</th><th>变体</th><th>价格</th><th><span className="sr-only">操作</span></th></tr></thead>
              <tbody>{visible.map((product) => {
                const override = state.products[product.handle];
                return (
                  <tr key={product.id} className={selected.has(product.handle) ? 'is-selected' : ''}>
                    <td className="is-checkbox"><input type="checkbox" checked={selected.has(product.handle)} onChange={() => { const next = new Set(selected); if (next.has(product.handle)) next.delete(product.handle); else next.add(product.handle); setSelected(next); }} aria-label={`选择 ${product.title}`} /></td>
                    <td><Link className="dx-admin-product-cell" href={`/admin/products/${product.handle}`}>{product.featured_image ? <img src={product.featured_image} alt="" width="46" height="46" /> : <Package size={25} />}<span><strong>{product.title}</strong><small>{product.vendor}</small></span></Link></td>
                    <td><StatusBadge status={override?.status ?? 'active'} available={product.available} /></td>
                    <td><span className={`dx-admin-availability${product.available ? ' is-available' : ''}`}><i />{product.available ? '有货' : '缺货'}</span></td>
                    <td>{product.variants.length}</td>
                    <td><strong>{product.price_min !== product.price_max ? '起价 ' : ''}{formatMoney(product.price_min)}</strong></td>
                    <td><div className="dx-admin-row-actions"><Link href={`/products/${product.handle}`} target="_blank" rel="noreferrer" aria-label={`在前台查看 ${product.title}`}><ExternalLink size={16} /></Link><Link href={`/admin/products/${product.handle}`} aria-label={`编辑 ${product.title}`}><Pencil size={16} /></Link></div></td>
                  </tr>
                );
              })}</tbody>
            </table>
          </div>
        ) : <EmptyState title="没有符合条件的产品" description="调整搜索词或状态筛选后再试。" action={<button className="dx-admin-button is-secondary" type="button" onClick={() => { setQuery(''); changeFilter('all'); }}>查看全部产品</button>} />}
        <footer className="dx-admin-table-footer">
          <span>显示 {filtered.length ? (currentPage - 1) * PAGE_SIZE + 1 : 0}–{Math.min(currentPage * PAGE_SIZE, filtered.length)}，共 {filtered.length} 项</span>
          <div><button type="button" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)} aria-label="上一页"><ArrowLeft size={16} /></button><span>{currentPage} / {pageCount}</span><button type="button" disabled={currentPage >= pageCount} onClick={() => setPage(currentPage + 1)} aria-label="下一页"><ArrowRight size={16} /></button></div>
        </footer>
      </section>
    </>
  );
}
