const fs = require('fs');
const path = require('path');

const root = process.cwd();
const files = [
  'src/lib/admin/store.ts',
  'src/components/admin-provider.tsx',
  'src/components/admin/shell.tsx',
  'src/components/source-page.tsx',
  'src/components/admin/settings.tsx',
  'src/components/admin/homepage.tsx',
  'src/app/admin/homepage/page.tsx',
  'src/components/homepage-hero-runtime.tsx',
];
for (const file of files.slice(0, 5)) {
  if (!fs.existsSync(path.join(root, file))) throw new Error(`缺少文件：${file}`);
}
for (const file of files.slice(5)) {
  if (fs.existsSync(path.join(root, file))) throw new Error(`目标新文件已存在，为避免覆盖，已停止：${file}`);
}
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const write = (f, value) => { const target = path.join(root, f); fs.mkdirSync(path.dirname(target), { recursive: true }); fs.writeFileSync(target, value, 'utf8'); };
const originals = new Map(files.slice(0, 5).map((f) => [f, read(f)]));
const backupTag = new Date().toISOString().replace(/[:.]/g, '-');
for (const [file, content] of originals) {
  const backup = `${file}.bak-homepage-editor-${backupTag}`;
  fs.copyFileSync(path.join(root, file), path.join(root, backup));
  console.log(`备份：${backup}`);
}
const replaceOnce = (source, before, after, label) => {
  const count = source.split(before).length - 1;
  if (count !== 1) throw new Error(`${label}：预期匹配 1 次，实际 ${count} 次；未执行后续写入。`);
  return source.replace(before, after);
};

let store = originals.get('src/lib/admin/store.ts');
store = replaceOnce(
  store,
  `export interface AdminState {
  version: 1;
  products: Record<string, AdminProductOverride>;
  settings: AdminStoreSettings;
  updatedAt: string | null;
}`,
  `export interface HomepageHeroLink {
  label: string;
  href: string;
}

export interface HomepagePopularItem {
  handle: string;
  label: string;
  href: string;
}

export interface HomepageHeroSettings {
  eyebrow: string;
  hiddenTitle: string;
  titleLine1: string;
  titleLine2: string;
  lead: string;
  buttons: HomepageHeroLink[];
  warrantyTitle: string;
  warrantyDescription: string;
  warrantyHref: string;
  popularItems: HomepagePopularItem[];
  microLine1: string;
  microLine2: string;
  imageSrc: string;
  imageAlt: string;
}

export interface AdminState {
  version: 1;
  products: Record<string, AdminProductOverride>;
  settings: AdminStoreSettings;
  homepage: HomepageHeroSettings | null;
  updatedAt: string | null;
}`,
  'AdminState 类型'
);
store = replaceOnce(
  store,
  `export function createDefaultAdminState(): AdminState {
  return {
    version: 1,
    products: {},
    settings: { ...defaultAdminSettings },
    updatedAt: null,
  };
}`,
  `export const defaultHomepageHeroSettings: HomepageHeroSettings = {
  eyebrow: 'Thermal imaging · Public safety',
  hiddenTitle: 'DRONEX – DJI Enterprise Drones in California Stock. ',
  titleLine1: 'DJI Matrice 4T',
  titleLine2: 'From $5,800',
  lead: 'In stock in California. Choose your batteries and accessories. Ships within 24 hours.',
  buttons: [
    { label: 'Shop Matrice 4T bundle', href: '/products/dji-matrice-4t-standard-bundle-1-5-batteries' },
    { label: 'Shop Matrice 400', href: '/collections/dji-matrice-400-series' },
    { label: 'Find your drone', href: '#drone-finder' },
  ],
  warrantyTitle: '1-Year DX Hardware Warranty',
  warrantyDescription: ' on drones and payloads. DX pays round-trip international shipping and customs.',
  warrantyHref: '/pages/sq-shield#sq-shield-warranty',
  popularItems: [
    { handle: 'dji-matrice-4t-standard-bundle-1-5-batteries', label: 'Matrice 4T standard bundle from $5,800', href: '/products/dji-matrice-4t-standard-bundle-1-5-batteries' },
    { handle: 'dji-matrice-400-rtk-aircraft-controller', label: 'Matrice 400 with controller and case (battery sold separately) from $8,500', href: '/products/dji-matrice-400-rtk-aircraft-controller' },
    { handle: 'dji-zenmuse-h30t-thermal-camera-payload-for-matrice-400-350-rtk-300-rtk', label: 'Zenmuse H30T $7,700', href: '/products/dji-zenmuse-h30t-thermal-camera-payload-for-matrice-400-350-rtk-300-rtk' },
    { handle: 'dji-zenmuse-l3-lidar-mapping-payload-for-matrice-400', label: 'Zenmuse L3 $13,000', href: '/products/dji-zenmuse-l3-lidar-mapping-payload-for-matrice-400' },
  ],
  microLine1: 'U.S. Warehouse Stock (24h Dispatch) · 12-Point Pre-Shipment QC · Ships from Chino Hills, CA · Save 3% with Wire/ACH',
  microLine2: 'International version, activated and unused. See the product listing for package contents and dispatch timing.',
  imageSrc: '/skyquest/images/sq-drones-home-hero-dji-matrice-lineup-v2-e9c9562152.jpg',
  imageAlt: 'DJI Matrice 4T, 4TD, 5T and 5TD thermal drones on hand at DRONEX, California',
};

export function createDefaultAdminState(): AdminState {
  return {
    version: 1,
    products: {},
    settings: { ...defaultAdminSettings },
    homepage: null,
    updatedAt: null,
  };
}`,
  '默认状态'
);
store = replaceOnce(
  store,
  `export function sanitizeAdminState(value: unknown): AdminState {`,
  `function sanitizeHomepage(value: unknown): HomepageHeroSettings | null {
  const record = asRecord(value);
  if (!record) return null;
  const fallback = defaultHomepageHeroSettings;
  const text = (key: keyof HomepageHeroSettings, max = 2000): string =>
    typeof record[key] === 'string' ? (record[key] as string).slice(0, max) : fallback[key] as string;
  const buttons = Array.isArray(record.buttons)
    ? record.buttons.slice(0, 3).map((item, index) => {
        const entry = asRecord(item);
        return {
          label: typeof entry?.label === 'string' ? entry.label.slice(0, 120) : fallback.buttons[index]?.label ?? '',
          href: typeof entry?.href === 'string' ? entry.href.slice(0, 500) : fallback.buttons[index]?.href ?? '/',
        };
      })
    : fallback.buttons.map((item) => ({ ...item }));
  while (buttons.length < 3) buttons.push({ ...fallback.buttons[buttons.length] });
  const popularItems = Array.isArray(record.popularItems)
    ? record.popularItems.slice(0, 8).map((item, index) => {
        const entry = asRecord(item);
        const defaultItem = fallback.popularItems[index] ?? { handle: '', label: '', href: '/' };
        return {
          handle: typeof entry?.handle === 'string' ? entry.handle.slice(0, 180) : defaultItem.handle,
          label: typeof entry?.label === 'string' ? entry.label.slice(0, 240) : defaultItem.label,
          href: typeof entry?.href === 'string' ? entry.href.slice(0, 500) : defaultItem.href,
        };
      })
    : fallback.popularItems.map((item) => ({ ...item }));
  return {
    eyebrow: text('eyebrow', 180),
    hiddenTitle: text('hiddenTitle', 300),
    titleLine1: text('titleLine1', 180),
    titleLine2: text('titleLine2', 180),
    lead: text('lead', 500),
    buttons,
    warrantyTitle: text('warrantyTitle', 180),
    warrantyDescription: text('warrantyDescription', 500),
    warrantyHref: text('warrantyHref', 500),
    popularItems,
    microLine1: text('microLine1', 500),
    microLine2: text('microLine2', 500),
    imageSrc: text('imageSrc', 1000),
    imageAlt: text('imageAlt', 500),
  };
}

export function sanitizeAdminState(value: unknown): AdminState {`,
  '首页配置清洗函数'
);
store = replaceOnce(
  store,
  `  if (typeof record.updatedAt === 'string') fallback.updatedAt = record.updatedAt;`,
  `  fallback.homepage = sanitizeHomepage(record.homepage);
  if (typeof record.updatedAt === 'string') fallback.updatedAt = record.updatedAt;`,
  '首页配置读取'
);

let provider = originals.get('src/components/admin-provider.tsx');
provider = replaceOnce(
  provider,
  `  type AdminStoreSettings,
} from '../lib/admin/store';`,
  `  type AdminStoreSettings,
  type HomepageHeroSettings,
} from '../lib/admin/store';`,
  'Provider 类型导入'
);
provider = replaceOnce(
  provider,
  `  updateSettings: (settings: AdminStoreSettings) => void;
  resetAll: () => void;`,
  `  updateSettings: (settings: AdminStoreSettings) => void;
  updateHomepage: (settings: HomepageHeroSettings) => void;
  resetHomepage: () => void;
  resetAll: () => void;`,
  'Provider context'
);
provider = replaceOnce(
  provider,
  `  const resetAll = useCallback(() => {
    commit(() => createDefaultAdminState());
  }, [commit]);`,
  `  const updateHomepage = useCallback((homepage: HomepageHeroSettings) => {
    commit((current) => ({ ...current, homepage }));
  }, [commit]);

  const resetHomepage = useCallback(() => {
    commit((current) => ({ ...current, homepage: null }));
  }, [commit]);

  const resetAll = useCallback(() => {
    commit((current) => ({
      ...createDefaultAdminState(),
      homepage: current.homepage,
    }));
  }, [commit]);`,
  'Provider 更新与重置函数'
);
provider = replaceOnce(
  provider,
  `    updateSettings,
    resetAll,
  }), [dataSource, isLoaded, resetAll, resetProduct, saveStatus, state, storageError, updateProduct, updateSettings]);`,
  `    updateSettings,
    updateHomepage,
    resetHomepage,
    resetAll,
  }), [dataSource, isLoaded, resetAll, resetHomepage, resetProduct, saveStatus, state, storageError, updateHomepage, updateProduct, updateSettings]);`,
  'Provider value'
);

let shell = originals.get('src/components/admin/shell.tsx');
shell = replaceOnce(
  shell,
  `  Menu,
  Package,`,
  `  Menu,
  PanelsTopLeft,
  Package,`,
  '后台图标导入'
);
shell = replaceOnce(
  shell,
  `  { href: '/admin/content', label: '内容', icon: FileText },
  { href: '/admin/analytics', label: '分析', icon: BarChart3 },`,
  `  { href: '/admin/content', label: '内容', icon: FileText },
  { href: '/admin/homepage', label: '首页装修', icon: PanelsTopLeft },
  { href: '/admin/analytics', label: '分析', icon: BarChart3 },`,
  '后台导航'
);

let sourcePage = originals.get('src/components/source-page.tsx');
sourcePage = replaceOnce(
  sourcePage,
  `import { StorefrontProductOverride } from './storefront-product-override';`,
  `import { StorefrontProductOverride } from './storefront-product-override';
import { HomepageHeroRuntime } from './homepage-hero-runtime';`,
  '首页运行时导入'
);
sourcePage = replaceOnce(
  sourcePage,
  `      {product && (
        <StorefrontProductOverride product={{`,
  `      <HomepageHeroRuntime />
      {product && (
        <StorefrontProductOverride product={{`,
  '首页运行时挂载'
);

let settings = originals.get('src/components/admin/settings.tsx');
settings = replaceOnce(
  settings,
  `if (!window.confirm('确定清除全部产品覆盖和店铺设置吗？云端数据也会同步恢复默认值，此操作不可撤销。')) return;`,
  `if (!window.confirm('确定清除全部产品覆盖和店铺设置吗？首页装修配置会保留。云端数据也会同步恢复默认值，此操作不可撤销。')) return;`,
  '重置确认文案'
);
settings = replaceOnce(
  settings,
  `<p>清除全部产品覆盖和店铺设置，恢复为默认 DRONEX 信息；云端连接时也会同步重置。</p>`,
  `<p>清除全部产品覆盖和店铺设置，恢复为默认 DRONEX 信息；首页装修配置会保留。</p>`,
  '重置说明'
);
settings = replaceOnce(
  settings,
  `下载当前产品覆盖和店铺设置的 JSON 备份。原始商品内容和旧数据库商品数据不会被修改。`,
  `下载当前产品覆盖、店铺设置和首页装修配置的 JSON 备份。原始商品内容和旧数据库商品数据不会被修改。`,
  '导出说明'
);

const homepageComponent = `'use client';

import { useEffect, useState } from 'react';
import productData from '../../../data/products/index.json';
import { defaultHomepageHeroSettings, type HomepageHeroSettings } from '../../lib/admin/store';
import type { Product } from '../../lib/types';
import { useAdmin } from '../admin-provider';
import { AdminPageHeader, LocalModeNotice } from './ui';

const products = productData as Product[];

export function AdminHomepage() {
  const { state, isLoaded, updateHomepage, resetHomepage, saveStatus, storageError } = useAdmin();
  const [form, setForm] = useState<HomepageHeroSettings>(() => structuredClone(defaultHomepageHeroSettings));
  const [initialized, setInitialized] = useState(false);

  useEffect(() => {
    if (isLoaded && !initialized) {
      setForm(structuredClone(state.homepage ?? defaultHomepageHeroSettings));
      setInitialized(true);
    }
  }, [initialized, isLoaded, state.homepage]);

  if (!isLoaded) return <div className="dx-admin-loading"><span /><p>正在读取首页配置…</p></div>;

  const update = <K extends keyof HomepageHeroSettings>(key: K, value: HomepageHeroSettings[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
  };
  const updateButton = (index: number, key: 'label' | 'href', value: string) => {
    setForm((current) => ({
      ...current,
      buttons: current.buttons.map((item, i) => i === index ? { ...item, [key]: value } : item),
    }));
  };
  const updatePopular = (index: number, key: 'handle' | 'label' | 'href', value: string) => {
    setForm((current) => ({
      ...current,
      popularItems: current.popularItems.map((item, i) => i === index ? { ...item, [key]: value } : item),
    }));
  };
  const addPopular = () => setForm((current) => ({
    ...current,
    popularItems: [...current.popularItems, { handle: '', label: '', href: '/products/' }].slice(0, 8),
  }));
  const removePopular = (index: number) => setForm((current) => ({
    ...current,
    popularItems: current.popularItems.filter((_, i) => i !== index),
  }));
  const save = () => {
    updateHomepage({
      ...form,
      buttons: form.buttons.slice(0, 3).map((item) => ({ label: item.label.trim(), href: item.href.trim() })),
      popularItems: form.popularItems.slice(0, 8).map((item) => ({ ...item, label: item.label.trim(), href: item.href.trim() })),
    });
  };
  const reset = () => {
    if (!window.confirm('恢复首页主视觉的原始内容？保存后前台将使用原始首页内容。')) return;
    resetHomepage();
    setForm(structuredClone(defaultHomepageHeroSettings));
  };
  const field = (label: string, value: string, onChange: (value: string) => void, maxLength = 500) => (
    <label className="dx-admin-field"><span>{label}</span><input value={value} onChange={(event) => onChange(event.target.value)} maxLength={maxLength} /></label>
  );
  const dirty = JSON.stringify(form) !== JSON.stringify(state.homepage ?? defaultHomepageHeroSettings);

  return (
    <>
      <AdminPageHeader
        eyebrow="首页内容管理"
        title="首页装修"
        description="编辑首页首屏主视觉内容、行动按钮、热门商品链接和展示图片。其他首页模块与布局不会被修改。"
        actions={<button className="dx-admin-button" type="button" disabled={!dirty} onClick={save}>保存首页装修</button>}
      />
      <LocalModeNotice />
      {saveStatus === 'saved' && <div className="dx-admin-save-status is-saved" role="status">首页配置已保存。</div>}
      {saveStatus === 'saving' && <div className="dx-admin-save-status" role="status">正在保存首页配置…</div>}
      {saveStatus === 'error' && storageError && <div className="dx-admin__storage-error" role="alert">{storageError}</div>}

      <section className="dx-admin-card dx-admin-form-card">
        <div className="dx-admin-card__header"><div><h2>主标题与介绍</h2><p>对应首页 Hero 左侧的主文案。</p></div></div>
        <div className="dx-admin-settings-fields">
          {field('眉题 / Eyebrow', form.eyebrow, (v) => update('eyebrow', v), 180)}
          {field('SEO 隐藏标题', form.hiddenTitle, (v) => update('hiddenTitle', v), 300)}
          {field('主标题第一行', form.titleLine1, (v) => update('titleLine1', v), 180)}
          {field('主标题第二行', form.titleLine2, (v) => update('titleLine2', v), 180)}
          {field('介绍文案', form.lead, (v) => update('lead', v), 500)}
        </div>
      </section>

      <section className="dx-admin-card dx-admin-form-card">
        <div className="dx-admin-card__header"><div><h2>行动按钮</h2><p>保留首页现有的三个按钮位置。</p></div></div>
        <div className="dx-admin-settings-fields">
          {form.buttons.map((button, index) => (
            <div key={index} className="dx-admin-settings-fields">
              <h3>按钮 {index + 1}</h3>
              {field('按钮文字', button.label, (v) => updateButton(index, 'label', v), 120)}
              {field('跳转地址', button.href, (v) => updateButton(index, 'href', v), 500)}
            </div>
          ))}
        </div>
      </section>

      <section className="dx-admin-card dx-admin-form-card">
        <div className="dx-admin-card__header"><div><h2>硬件保修说明</h2><p>编辑保修标题、说明文字和详情页链接。</p></div></div>
        <div className="dx-admin-settings-fields">
          {field('保修标题', form.warrantyTitle, (v) => update('warrantyTitle', v), 180)}
          {field('保修说明', form.warrantyDescription, (v) => update('warrantyDescription', v), 500)}
          {field('保修详情链接', form.warrantyHref, (v) => update('warrantyHref', v), 500)}
        </div>
      </section>

      <section className="dx-admin-card dx-admin-form-card">
        <div className="dx-admin-card__header"><div><h2>Popular 热门商品</h2><p>选择商品后可自动填入商品链接，也可以自行修改展示文字和地址。最多 8 项。</p></div></div>
        <div className="dx-admin-settings-fields">
          {form.popularItems.map((item, index) => (
            <div key={index} className="dx-admin-settings-fields">
              <h3>热门商品 {index + 1}</h3>
              <label className="dx-admin-field"><span>商品目录</span>
                <select value={item.handle} onChange={(event) => {
                  const selected = products.find((product) => product.handle === event.target.value);
                  setForm((current) => ({
                    ...current,
                    popularItems: current.popularItems.map((entry, i) => i === index
                      ? { ...entry, handle: event.target.value, href: event.target.value ? '/products/' + event.target.value : entry.href, label: selected?.title ?? entry.label }
                      : entry),
                  }));
                }}>
                  <option value="">自定义链接 / 未选择</option>
                  {products.map((product) => <option key={product.handle} value={product.handle}>{product.title}</option>)}
                </select>
              </label>
              {field('展示文字', item.label, (v) => updatePopular(index, 'label', v), 240)}
              {field('跳转地址', item.href, (v) => updatePopular(index, 'href', v), 500)}
              <button className="dx-admin-button is-secondary" type="button" onClick={() => removePopular(index)}>删除此商品</button>
            </div>
          ))}
          <button className="dx-admin-button is-secondary" type="button" disabled={form.popularItems.length >= 8} onClick={addPopular}>添加热门商品</button>
        </div>
      </section>

      <section className="dx-admin-card dx-admin-form-card">
        <div className="dx-admin-card__header"><div><h2>仓库与发货说明</h2><p>两行小字说明，保留原有排版。</p></div></div>
        <div className="dx-admin-settings-fields">
          {field('第一行', form.microLine1, (v) => update('microLine1', v), 500)}
          {field('第二行', form.microLine2, (v) => update('microLine2', v), 500)}
        </div>
      </section>

      <section className="dx-admin-card dx-admin-form-card">
        <div className="dx-admin-card__header"><div><h2>主视觉图片</h2><p>填写站内图片路径或完整图片 URL。</p></div></div>
        <div className="dx-admin-settings-fields">
          {field('图片地址', form.imageSrc, (v) => update('imageSrc', v), 1000)}
          {field('图片替代文字', form.imageAlt, (v) => update('imageAlt', v), 500)}
          {form.imageSrc && <img src={form.imageSrc} alt={form.imageAlt} style={{ display: 'block', width: '100%', maxWidth: 560, height: 'auto', borderRadius: 12 }} />}
        </div>
      </section>

      <div className="dx-admin-settings-actions">
        <button className="dx-admin-button" type="button" disabled={!dirty} onClick={save}>保存首页装修</button>
        <button className="dx-admin-button is-secondary" type="button" onClick={reset}>恢复原始首页内容</button>
        <a className="dx-admin-button is-secondary" href="/" target="_blank" rel="noreferrer">打开前台预览</a>
      </div>
    </>
  );
}
`;

const runtimeComponent = `'use client';

import { useEffect, useRef } from 'react';
import { useAdmin } from './admin-provider';

export function HomepageHeroRuntime() {
  const { state, isLoaded } = useAdmin();
  const originalHero = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!isLoaded) return;
    const hero = document.querySelector<HTMLElement>('.sq-source-fragment .sq-hero');
    if (!hero) return;
    if (!originalHero.current) originalHero.current = hero.cloneNode(true) as HTMLElement;
    if (!state.homepage) {
      if (hero.dataset.homepageCustomized === 'true' && originalHero.current) {
        hero.replaceWith(originalHero.current.cloneNode(true));
      }
      return;
    }
    const config = state.homepage;
    hero.dataset.homepageCustomized = 'true';
    const columns = hero.children;
    const copy = columns.item(0);
    const media = columns.item(1);
    if (!(copy instanceof HTMLElement) || !(media instanceof HTMLElement)) return;

    const eyebrow = copy.querySelector<HTMLElement>('.sq-eyebrow');
    if (eyebrow) eyebrow.textContent = config.eyebrow;

    const heading = copy.querySelector<HTMLElement>('h1');
    if (heading) {
      const hidden = document.createElement('span');
      hidden.className = 'visually-hidden';
      hidden.textContent = config.hiddenTitle;
      heading.replaceChildren(
        hidden,
        document.createTextNode(config.titleLine1),
        document.createElement('br'),
        document.createTextNode(config.titleLine2),
      );
    }

    const lead = copy.querySelector<HTMLElement>('.sq-lead');
    if (lead) lead.textContent = config.lead;

    const actions = copy.querySelector<HTMLElement>('.sq-actions');
    if (actions) {
      const oldButtons = Array.from(actions.querySelectorAll('a'));
      config.buttons.slice(0, 3).forEach((item, index) => {
        const anchor = oldButtons[index];
        if (!anchor) return;
        anchor.href = item.href;
        const label = Array.from(anchor.childNodes).find((node) => node.nodeType === Node.TEXT_NODE);
        if (label) label.textContent = item.label + ' ';
        else anchor.insertBefore(document.createTextNode(item.label + ' '), anchor.firstChild);
      });
    }

    const warranty = copy.querySelector<HTMLElement>('.sq-shield-hero');
    if (warranty) {
      warranty.href = config.warrantyHref;
      const span = warranty.querySelector('span');
      if (span) {
        const strong = span.querySelector('strong') ?? document.createElement('strong');
        strong.textContent = config.warrantyTitle;
        span.replaceChildren(strong, document.createTextNode(config.warrantyDescription));
      }
    }

    const popular = copy.querySelector<HTMLElement>('.sq-hero-popular');
    if (popular) {
      const strong = document.createElement('strong');
      strong.textContent = 'Popular: ';
      const nodes: Node[] = [strong];
      config.popularItems.forEach((item, index) => {
        if (index) nodes.push(document.createTextNode(' | '));
        const anchor = document.createElement('a');
        anchor.href = item.href;
        anchor.textContent = item.label;
        nodes.push(anchor);
      });
      popular.replaceChildren(...nodes);
    }

    const micro = copy.querySelector<HTMLElement>('.sq-micro');
    if (micro) {
      micro.replaceChildren(
        document.createTextNode(config.microLine1),
        document.createElement('br'),
        document.createTextNode(config.microLine2),
      );
    }

    const image = media.querySelector<HTMLImageElement>('img');
    if (image) {
      image.src = config.imageSrc;
      image.alt = config.imageAlt;
      image.removeAttribute('srcset');
      image.removeAttribute('sizes');
    }
  }, [isLoaded, state.homepage]);

  return null;
}
`;

const page = `import { AdminHomepage } from '../../../components/admin/homepage';

export default function AdminHomepagePage() {
  return <AdminHomepage />;
}
`;

write('src/lib/admin/store.ts', store);
write('src/components/admin-provider.tsx', provider);
write('src/components/admin/shell.tsx', shell);
write('src/components/source-page.tsx', sourcePage);
write('src/components/admin/settings.tsx', settings);
write('src/components/admin/homepage.tsx', homepageComponent);
write('src/components/homepage-hero-runtime.tsx', runtimeComponent);
write('src/app/admin/homepage/page.tsx', page);

console.log('\n首页装修编辑器文件已写入。');
console.log('下一步请运行：pnpm ts-check');
