'use client';

import Link from 'next/link';
import {
  ArrowLeft,
  Check,
  ExternalLink,
  ImageIcon,
  Package,
  RotateCcw,
  Save,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  fromPriceInput,
  toPriceInput,
  type AdminProductStatus,
  type AdminVariantOverride,
} from '../../lib/admin/store';
import type { Product } from '../../lib/types';
import { useAdmin } from '../admin-provider';
import { LocalModeNotice } from './ui';

interface VariantDraft {
  id: number;
  price: string;
  available: boolean;
}

export function AdminProductEditor({ product }: { product: Product }) {
  const { isLoaded } = useAdmin();
  if (!isLoaded) return <div className="dx-admin-loading"><span /><p>正在读取本地产品数据…</p></div>;
  return <AdminProductEditorForm key={product.handle} product={product} />;
}

function AdminProductEditorForm({ product }: { product: Product }) {
  const { state, updateProduct, resetProduct } = useAdmin();
  const override = state.products[product.handle];
  const persistedTitle = override?.title ?? product.title;
  const persistedStatus = override?.status ?? 'active';
  const persistedAvailable = override?.available ?? product.available;
  const [title, setTitle] = useState(persistedTitle);
  const [status, setStatus] = useState<AdminProductStatus>(persistedStatus);
  const [available, setAvailable] = useState(persistedAvailable);
  const [variants, setVariants] = useState<VariantDraft[]>(() => product.variants.map((variant) => ({
    id: variant.id,
    price: toPriceInput(override?.variants?.[String(variant.id)]?.price ?? variant.price),
    available: override?.variants?.[String(variant.id)]?.available ?? variant.available,
  })));
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const persistedVariants = useMemo(() => product.variants.map((variant) => ({
    id: variant.id,
    price: toPriceInput(override?.variants?.[String(variant.id)]?.price ?? variant.price),
    available: override?.variants?.[String(variant.id)]?.available ?? variant.available,
  })), [override, product.variants]);
  const dirty = title !== persistedTitle
    || status !== persistedStatus
    || available !== persistedAvailable
    || JSON.stringify(variants) !== JSON.stringify(persistedVariants);

  const description = useMemo(() => product.description
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim(), [product.description]);

  const updateVariant = (id: number, patch: Partial<VariantDraft>) => {
    setSaved(false);
    setVariants((current) => current.map((variant) => variant.id === id ? { ...variant, ...patch } : variant));
  };

  const save = () => {
    if (!title.trim()) {
      setError('产品标题不能为空。');
      return;
    }
    const variantOverrides: Record<string, AdminVariantOverride> = {};
    for (const variant of variants) {
      const price = fromPriceInput(variant.price);
      if (price === null) {
        setError('请输入有效的非负价格。');
        return;
      }
      variantOverrides[String(variant.id)] = { price, available: variant.available };
    }
    updateProduct(product.handle, {
      title: title.trim(),
      status,
      available,
      variants: variantOverrides,
    });
    setError(null);
    setSaved(true);
  };

  const restoreOriginal = () => {
    if (!window.confirm('确定清除此产品的所有本地修改并恢复原站数据吗？')) return;
    resetProduct(product.handle);
    setTitle(product.title);
    setStatus('active');
    setAvailable(product.available);
    setVariants(product.variants.map((variant) => ({ id: variant.id, price: toPriceInput(variant.price), available: variant.available })));
    setSaved(false);
    setError(null);
  };

  return (
    <>
      <div className="dx-admin-editor-top">
        <Link className="dx-admin-back" href="/admin/products" aria-label="返回产品列表"><ArrowLeft size={20} /></Link>
        <div><p>产品 / 编辑</p><h1>{persistedTitle}</h1></div>
        <div className="dx-admin-page-actions">
          <Link className="dx-admin-button is-secondary" href={`/products/${product.handle}`} target="_blank" rel="noreferrer">前台预览 <ExternalLink size={15} /></Link>
          <button className="dx-admin-button" type="button" disabled={!dirty && !saved} onClick={save}><Save size={16} /> 保存</button>
        </div>
      </div>
      <LocalModeNotice />
      {(saved || dirty || error) && (
        <div className={`dx-admin-save-status${error ? ' is-error' : saved && !dirty ? ' is-saved' : ''}`} role="status">
          {error ?? (saved && !dirty ? <><Check size={16} /> 修改已保存，前台会读取此版本。</> : '有尚未保存的修改')}
        </div>
      )}
      <form className="dx-admin-editor-grid" onSubmit={(event) => { event.preventDefault(); save(); }}>
        <div className="dx-admin-editor-main">
          <section className="dx-admin-card dx-admin-form-card">
            <div className="dx-admin-card__header"><div><h2>基本信息</h2><p>标题修改会同步到目录卡片和商品详情。</p></div></div>
            <label className="dx-admin-field"><span>产品标题</span><input value={title} onChange={(event) => { setTitle(event.target.value); setSaved(false); }} required maxLength={180} /></label>
            <div className="dx-admin-field"><span>原始描述</span><div className="dx-admin-description">{description}</div><small>本期保留原站描述；后续可通过 Supabase 内容表扩展富文本编辑。</small></div>
          </section>

          <section className="dx-admin-card dx-admin-form-card">
            <div className="dx-admin-card__header"><div><h2>媒体</h2><p>{product.images.length} 张已本地化图片，不使用替代商品图。</p></div></div>
            <div className="dx-admin-media-grid">
              {product.images.slice(0, 6).map((image, index) => <img key={image} src={image} alt={`${product.title} 图片 ${index + 1}`} width="180" height="180" />)}
              {!product.images.length && <div><ImageIcon size={28} /><span>暂无图片</span></div>}
            </div>
          </section>

          <section className="dx-admin-card dx-admin-form-card dx-admin-variant-card">
            <div className="dx-admin-card__header"><div><h2>变体、价格与供货</h2><p>价格以 USD 输入，以美分保存；原站未提供可核实的库存数量。</p></div><span>{variants.length} 个变体</span></div>
            <div className="dx-admin-table-wrap">
              <table className="dx-admin-table">
                <thead><tr><th>变体</th><th>SKU</th><th>价格（USD）</th><th>可供货</th></tr></thead>
                <tbody>{variants.map((draft, index) => {
                  const sourceVariant = product.variants[index];
                  return (
                    <tr key={draft.id}>
                      <td><strong>{sourceVariant.title === 'Default Title' ? '默认变体' : sourceVariant.title}</strong><small className="dx-admin-table-subline">ID {sourceVariant.id}</small></td>
                      <td>{sourceVariant.sku || '—'}</td>
                      <td><label className="dx-admin-price-input"><span>$</span><input type="number" min="0" step="0.01" value={draft.price} onChange={(event) => updateVariant(draft.id, { price: event.target.value })} aria-label={`${sourceVariant.title} 价格`} /></label></td>
                      <td><label className="dx-admin-switch"><input type="checkbox" checked={draft.available} onChange={(event) => updateVariant(draft.id, { available: event.target.checked })} /><i /><span>{draft.available ? '有货' : '缺货'}</span></label></td>
                    </tr>
                  );
                })}</tbody>
              </table>
            </div>
          </section>
        </div>

        <aside className="dx-admin-editor-side">
          <section className="dx-admin-card dx-admin-form-card">
            <h2>发布状态</h2>
            <label className="dx-admin-field"><span>状态</span><select value={status} onChange={(event) => { setStatus(event.target.value as AdminProductStatus); setSaved(false); }}><option value="active">活跃</option><option value="draft">草稿</option><option value="archived">已归档</option></select></label>
            <p className="dx-admin-field-help">草稿和归档产品会从本地前台目录中隐藏，直接访问时也无法加入购物车。</p>
          </section>
          <section className="dx-admin-card dx-admin-form-card">
            <h2>产品供货</h2>
            <label className="dx-admin-switch is-prominent"><input type="checkbox" checked={available} onChange={(event) => { setAvailable(event.target.checked); setSaved(false); }} /><i /><span>{available ? '允许销售此产品' : '整件产品设为缺货'}</span></label>
          </section>
          <section className="dx-admin-card dx-admin-form-card">
            <h2>产品组织</h2>
            <dl className="dx-admin-meta-list"><div><dt>品牌</dt><dd>{product.vendor || '—'}</dd></div><div><dt>类型</dt><dd>{product.type || '—'}</dd></div><div><dt>句柄</dt><dd>{product.handle}</dd></div><div><dt>集合</dt><dd>{product.collectionHandles.length}</dd></div></dl>
          </section>
          <section className="dx-admin-card dx-admin-form-card dx-admin-danger-zone">
            <h2>本地数据</h2><p>只清除此产品的修改，不影响其他产品或店铺设置。</p>
            <button type="button" onClick={restoreOriginal} disabled={!override}><RotateCcw size={15} /> 恢复原站数据</button>
          </section>
          <Link className="dx-admin-editor-store-link" href={`/products/${product.handle}`} target="_blank" rel="noreferrer"><Package size={17} /> 在前台检查此产品 <ExternalLink size={14} /></Link>
        </aside>
      </form>
    </>
  );
}
