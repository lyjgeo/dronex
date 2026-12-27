export interface ProductImage {
  src: string;
  alt?: string | null;
  width?: number;
  height?: number;
}

export interface ProductVariant {
  id: number;
  title: string;
  option1: string | null;
  option2: string | null;
  option3: string | null;
  sku: string | null;
  price: number;
  compare_at_price: number | null;
  available: boolean;
  featured_image?: ProductImage | null;
}

export interface ProductOption {
  name: string;
  position: number;
  values: string[];
}

export interface ProductMedia {
  id?: number;
  media_type?: string;
  alt?: string | null;
  src?: string;
  preview_image?: ProductImage;
  sources?: Array<{ url: string; format?: string; mime_type?: string }>;
}

export interface Product {
  id: number;
  handle: string;
  title: string;
  vendor: string;
  type: string;
  tags: string[];
  description: string;
  price: number;
  price_min: number;
  price_max: number;
  price_varies?: boolean;
  compare_at_price?: number | null;
  compare_at_price_min?: number;
  compare_at_price_max?: number;
  available: boolean;
  variants: ProductVariant[];
  options: ProductOption[];
  images: string[];
  featured_image: string | null;
  media: ProductMedia[];
  sourceUrl: string;
  metaTitle: string;
  metaDescription: string;
  pageTitle: string;
  contentHtml: string;
  imageCount: number;
  collectionHandles: string[];
  collections: string[];
}

export interface Collection {
  handle: string;
  path: string;
  title: string;
  metaTitle: string;
  description: string;
  image: string | null;
  productHandles: string[];
  contentHtml: string;
  introHtml: string;
  imageCount: number;
  sourceUrl: string;
}

export interface ContentPage {
  handle: string;
  path: string;
  title: string;
  metaTitle: string;
  description: string;
  publishedAt: string | null;
  publishedLabel: string | null;
  coverImage: string | null;
  contentHtml: string;
  imageCount: number;
  sourceUrl: string;
  relatedProductHandles?: string[];
}

export interface SourceDocument {
  path: string;
  title?: string;
  metaTitle?: string;
  description?: string;
  contentHtml: string;
}

export interface SiteLayoutSource {
  headerHtml: string;
  footerHtml: string;
}

export interface AssetRecord {
  sourceUrl: string;
  localPath: string;
  filename: string;
  status: 'downloaded' | 'missing' | 'pending';
  bytes: number;
  error: string | null;
}

export interface InventoryEntry {
  name: string;
  sourceUrl: string;
  path: string;
  type: 'home' | 'product' | 'collection' | 'article' | 'page' | 'policy' | 'blog' | 'utility';
  itemCount: number;
  imageCount: number;
  extracted: boolean;
  replicated: boolean;
  [key: string]: unknown;
}

export interface SiteInventory {
  generatedAt?: string;
  completedExtractionAt?: string;
  counts: Record<string, number>;
  pages: InventoryEntry[];
}
