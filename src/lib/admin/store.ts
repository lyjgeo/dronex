import type { Product, ProductVariant } from '../types';

export const ADMIN_STORAGE_KEY = 'dronex-admin-state-v1';
export const ADMIN_CHANGE_EVENT = 'dx:admin-state-change';

export type AdminProductStatus = 'active' | 'draft' | 'archived';

export interface AdminVariantOverride {
  price?: number;
  available?: boolean;
}

export interface AdminProductOverride {
  title?: string;
  status?: AdminProductStatus;
  available?: boolean;
  variants?: Record<string, AdminVariantOverride>;
}

export interface AdminStoreSettings {
  storeName: string;
  supportEmail: string;
  address: string;
  announcement: string;
}

export interface HomepageHeroLink {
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
  popularTitle: string;
  popularItems: HomepagePopularItem[];
  microLine1: string;
  microLine2: string;
  imageSrc: string;
  imageAlt: string;
}

export interface PageContentOverride {
  title: string;
  metaTitle: string;
  description: string;
  contentHtml: string;
}

export interface HomepageSectionOverride {
  contentHtml: string;
}

export interface AdminState {
  version: 1;
  products: Record<string, AdminProductOverride>;
  settings: AdminStoreSettings;
  homepage: HomepageHeroSettings | null;
  homepageSectionOverrides: Record<string, HomepageSectionOverride>;
  pageOverrides: Record<string, PageContentOverride>;
  updatedAt: string | null;
}

export interface AdminRepository {
  load: () => Promise<AdminState>;
  save: (state: AdminState) => Promise<void>;
}

export interface StorefrontVariantRecord {
  productId: number;
  variantId: number;
  handle: string;
  title: string;
  variantTitle: string;
  image: string | null;
  price: number;
  compareAtPrice: number | null;
  available: boolean;
}

export const defaultAdminSettings: AdminStoreSettings = {
  storeName: 'DRONEX',
  supportEmail: 'sales@dronexchina.com',
  address: 'Dronex China based in Hong Kong',
  announcement: '',
};

export const defaultHomepageHeroSettings: HomepageHeroSettings = {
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
  popularTitle: 'Popular:',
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
    homepageSectionOverrides: {},
    pageOverrides: {},
    updatedAt: null,
  };
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function sanitizeStatus(value: unknown): AdminProductStatus | undefined {
  return value === 'active' || value === 'draft' || value === 'archived' ? value : undefined;
}

function sanitizeProductOverride(value: unknown): AdminProductOverride | null {
  const record = asRecord(value);
  if (!record) return null;
  const override: AdminProductOverride = {};
  if (typeof record.title === 'string' && record.title.trim()) override.title = record.title.trim();
  const status = sanitizeStatus(record.status);
  if (status) override.status = status;
  if (typeof record.available === 'boolean') override.available = record.available;

  const variants = asRecord(record.variants);
  if (variants) {
    override.variants = {};
    for (const [variantId, variantValue] of Object.entries(variants)) {
      const variant = asRecord(variantValue);
      if (!variant) continue;
      const variantOverride: AdminVariantOverride = {};
      if (typeof variant.price === 'number' && Number.isFinite(variant.price) && variant.price >= 0) {
        variantOverride.price = Math.round(variant.price);
      }
      if (typeof variant.available === 'boolean') variantOverride.available = variant.available;
      override.variants[variantId] = variantOverride;
    }
  }
  return override;
}

function sanitizeHomepage(value: unknown): HomepageHeroSettings | null {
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
    popularTitle: text('popularTitle', 120),
    popularItems,
    microLine1: text('microLine1', 500),
    microLine2: text('microLine2', 500),
    imageSrc: text('imageSrc', 1000),
    imageAlt: text('imageAlt', 500),
  };
}

function sanitizeHomepageSectionOverrides(value: unknown): Record<string, HomepageSectionOverride> {
  const record = asRecord(value);
  const result: Record<string, HomepageSectionOverride> = {};
  if (!record) return result;
  for (const [sectionId, sectionValue] of Object.entries(record)) {
    if (!/^[a-zA-Z0-9_-]{1,120}$/.test(sectionId)) continue;
    const section = asRecord(sectionValue);
    if (!section || typeof section.contentHtml !== 'string') continue;
    result[sectionId] = { contentHtml: section.contentHtml };
  }
  return result;
}

function sanitizePageOverrides(value: unknown): Record<string, PageContentOverride> {
  const record = asRecord(value);
  const result: Record<string, PageContentOverride> = {};
  if (!record) return result;
  for (const [pagePath, pageValue] of Object.entries(record)) {
    if (!pagePath.startsWith('/') || pagePath.length > 500) continue;
    const page = asRecord(pageValue);
    if (!page || typeof page.contentHtml !== 'string') continue;
    result[pagePath] = {
      title: typeof page.title === 'string' ? page.title.slice(0, 300) : '',
      metaTitle: typeof page.metaTitle === 'string' ? page.metaTitle.slice(0, 300) : '',
      description: typeof page.description === 'string' ? page.description.slice(0, 2000) : '',
      contentHtml: page.contentHtml,
    };
  }
  return result;
}

export function sanitizeAdminState(value: unknown): AdminState {
  const fallback = createDefaultAdminState();
  const record = asRecord(value);
  if (!record) return fallback;

  const products = asRecord(record.products);
  if (products) {
    for (const [handle, productValue] of Object.entries(products)) {
      const override = sanitizeProductOverride(productValue);
      if (override) fallback.products[handle] = override;
    }
  }

  const settings = asRecord(record.settings);
  if (settings) {
    for (const key of ['storeName', 'supportEmail', 'address', 'announcement'] as const) {
      if (typeof settings[key] === 'string') fallback.settings[key] = settings[key];
    }
  }
  fallback.homepage = sanitizeHomepage(record.homepage);
  fallback.homepageSectionOverrides = sanitizeHomepageSectionOverrides(record.homepageSectionOverrides);
  fallback.pageOverrides = sanitizePageOverrides(record.pageOverrides);
  if (typeof record.updatedAt === 'string') fallback.updatedAt = record.updatedAt;
  return fallback;
}

export const localAdminRepository: AdminRepository = {
  async load() {
    try {
      const stored = window.localStorage.getItem(ADMIN_STORAGE_KEY);
      return stored ? sanitizeAdminState(JSON.parse(stored) as unknown) : createDefaultAdminState();
    } catch {
      return createDefaultAdminState();
    }
  },
  async save(state) {
    window.localStorage.setItem(ADMIN_STORAGE_KEY, JSON.stringify(state));
  },
};

export function getProductStatus(product: Product, override?: AdminProductOverride): AdminProductStatus {
  return override?.status ?? 'active';
}

export function applyProductOverride(product: Product, override?: AdminProductOverride): Product {
  if (!override) return product;
  const status = getProductStatus(product, override);
  const productAvailable = override.available ?? product.available;
  const variants: ProductVariant[] = product.variants.map((variant) => {
    const variantOverride = override.variants?.[String(variant.id)];
    return {
      ...variant,
      price: variantOverride?.price ?? variant.price,
      available: status === 'active'
        && productAvailable
        && (variantOverride?.available ?? variant.available),
    };
  });
  const prices = variants.map((variant) => variant.price);
  const priceMin = prices.length ? Math.min(...prices) : product.price_min;
  const priceMax = prices.length ? Math.max(...prices) : product.price_max;
  return {
    ...product,
    title: override.title ?? product.title,
    available: status === 'active' && productAvailable && variants.some((variant) => variant.available),
    price: variants[0]?.price ?? product.price,
    price_min: priceMin,
    price_max: priceMax,
    price_varies: priceMin !== priceMax,
    variants,
  };
}

export function applyStorefrontVariantOverride(
  record: StorefrontVariantRecord,
  override?: AdminProductOverride,
): StorefrontVariantRecord {
  if (!override) return record;
  const variantOverride = override.variants?.[String(record.variantId)];
  const published = (override.status ?? 'active') === 'active';
  return {
    ...record,
    title: override.title ?? record.title,
    price: variantOverride?.price ?? record.price,
    available: published
      && (override.available ?? true)
      && (variantOverride?.available ?? record.available),
  };
}

export function isPublished(override?: AdminProductOverride): boolean {
  return (override?.status ?? 'active') === 'active';
}

export function formatMoney(cents: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
  }).format(cents / 100);
}

export function formatStorefrontMoney(cents: number): string {
  return `${formatMoney(cents)} USD`;
}

export function toPriceInput(cents: number): string {
  return (cents / 100).toFixed(2);
}

export function fromPriceInput(value: string): number | null {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) return null;
  return Math.round(parsed * 100);
}
