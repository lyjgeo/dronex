'use client';

type AboutVisualField = {
  id: string;
  group: string;
  label: string;
  kind: "text" | "href" | "image";
  path: number[];
  value: string;
  altValue?: string;
  imageKey?: string;
  state?: "hidden" | "deleted" | "";
};


function getAboutVisualGroupName(element: Element | null): string {
  if (!element) return "页面其他内容";

  if (element.closest("nav.sqsb")) return "DX Shield 保障卡片";

  const jack = element.closest("section#jack-li");
  if (jack) return "Meet Victor Li";

  const section = element.closest("section");
  if (section) {
    const heading = section.querySelector("h2, h3");
    return heading?.textContent?.trim().slice(0, 70) || "页面内容区块";
  }

  const formatter = element.closest(".rte-formatter");
  if (formatter) {
    let current: Element | null = element;

    while (current && current !== formatter) {
      let previous = current.previousElementSibling;

      while (previous) {
        if (/^H[23]$/.test(previous.tagName)) {
          const heading = previous.textContent?.trim();
          if (heading) return heading.slice(0, 70);
        }
        previous = previous.previousElementSibling;
      }

      current = current.parentElement;
    }

    return "页面介绍";
  }

  if (element.tagName === "H1") return "页面主标题";

  return "页面其他内容";
}

function getAboutVisualGroupTargets(
  template: HTMLTemplateElement,
  group: string
): Element[] {
  const targets = new Set<Element>();

  const elements = Array.from(
    template.content.querySelectorAll("*")
  );

  for (const element of elements) {
    if (getAboutVisualGroupName(element) !== group) continue;

    const shield = element.closest("nav.sqsb");
    if (shield) {
      targets.add(shield);
      continue;
    }

    const section = element.closest("section");
    if (section) {
      targets.add(section);
      continue;
    }

    const formatter = element.closest(".rte-formatter");
    if (formatter) {
      let target = element;

      while (
        target.parentElement &&
        target.parentElement !== formatter
      ) {
        target = target.parentElement;
      }

      targets.add(target);
      continue;
    }

    const block = element.closest(
      "p,h1,h2,h3,h4,h5,li,ul,ol,table,blockquote,figure,article,div"
    );

    targets.add(block || element);
  }

  const result = Array.from(targets);

  return result.filter(
    (target) =>
      !result.some(
        (other) => other !== target && other.contains(target)
      )
  );
}

function getAboutVisualGroupState(
  html: string,
  group: string
): string {
  if (typeof document === "undefined") return "";

  const template = document.createElement("template");
  template.innerHTML = html;

  const targets = getAboutVisualGroupTargets(template, group);

  for (const target of targets) {
    const state = target.getAttribute("data-dx-editor-state");
    if (state === "deleted" || state === "hidden") return state;
  }

  return "";
}

function setAboutVisualGroupState(
  html: string,
  group: string,
  status: "hidden" | "deleted" | ""
): string {
  if (typeof document === "undefined") return html;

  const template = document.createElement("template");
  template.innerHTML = html;

  const targets = getAboutVisualGroupTargets(template, group);

  if (!targets.length) {
    throw new Error(
      "没有找到板块「" + group + "」，未修改内容。"
    );
  }

  for (const target of targets) {
    if (status) {
      target.setAttribute("data-dx-editor-state", status);
    } else {
      target.removeAttribute("data-dx-editor-state");
    }
  }

  return template.innerHTML;
}

function setAboutVisualFieldState(
  html: string,
  field: AboutVisualField,
  status: "hidden" | "deleted" | ""
): string {
  if (typeof document === "undefined") return html;
  const template = document.createElement("template");
  template.innerHTML = html;
  let current: Node = template.content;
  for (const index of field.path) {
    const child = current.childNodes[index];
    if (!child) return html;
    current = child;
  }
  let target: Element | null = null;
  if ((field.kind === "href" || field.kind === "image") && current.nodeType === Node.ELEMENT_NODE) {
    target = current as Element;
  } else if (field.kind === "text" && current.nodeType === Node.TEXT_NODE) {
    const parent = current.parentElement;
    if (parent?.hasAttribute("data-dx-editor-item")) {
      target = parent;
    } else {
      const wrapper = document.createElement("span");
      wrapper.setAttribute("data-dx-editor-item", "true");
      current.parentNode?.insertBefore(wrapper, current);
      wrapper.appendChild(current);
      target = wrapper;
    }
  }
  if (!target) return html;
  if (status) target.setAttribute("data-dx-editor-state", status);
  else target.removeAttribute("data-dx-editor-state");
  return template.innerHTML;
}

function getAboutVisualFields(html: string): AboutVisualField[] {
  if (typeof document === "undefined") return [];

  const template = document.createElement("template");
  template.innerHTML = html;

  const getPath = (node: Node): number[] => {
    const result: number[] = [];
    let current: Node | null = node;
    while (current && current !== template.content) {
      const parent: Node | null = current.parentNode;
      if (!parent) return [];
      result.unshift(Array.prototype.indexOf.call(parent.childNodes, current));
      current = parent;
    }
    return current === template.content ? result : [];
  };

  const getGroup = (element: Element | null): string =>
    getAboutVisualGroupName(element);

  const fields: AboutVisualField[] = [];
  const walker = document.createTreeWalker(
    template.content,
    NodeFilter.SHOW_TEXT,
    {
      acceptNode(node) {
        const value = node.nodeValue || "";
        const parent = node.parentElement;
        if (!value.trim() || !parent) return NodeFilter.FILTER_REJECT;
        if (parent.closest("script, style, svg, noscript, template")) {
          return NodeFilter.FILTER_REJECT;
        }
        return NodeFilter.FILTER_ACCEPT;
      }
    }
  );

  let node: Node | null;
  let textIndex = 0;
  while ((node = walker.nextNode())) {
    const value = node.nodeValue || "";
    const parent = node.parentElement;
    if (!parent) continue;
    const group = getGroup(parent);
    const label = value.trim().replace(/\s+/g, " ").slice(0, 64);
    fields.push({
      id: "text-" + getPath(node).join("-"),
      group,
      label: label || "文字内容 " + (++textIndex),
      kind: "text",
      path: getPath(node),
      value,
      state: parent.closest("[data-dx-editor-state]")?.getAttribute("data-dx-editor-state") === "hidden"
        ? "hidden"
        : parent.closest("[data-dx-editor-state]")?.getAttribute("data-dx-editor-state") === "deleted"
          ? "deleted"
          : ""
    });
  }

  template.content.querySelectorAll("a[href]").forEach((anchor) => {
    const value = anchor.getAttribute("href") || "";
    const text = anchor.textContent?.trim().replace(/\s+/g, " ") || "";
    fields.push({
      id: "href-" + getPath(anchor).join("-"),
      group: getGroup(anchor),
      label: "链接地址：" + (text.slice(0, 48) || "未命名链接"),
      kind: "href",
      path: getPath(anchor),
      value,
      state: anchor.getAttribute("data-dx-editor-state") === "hidden"
        ? "hidden"
        : anchor.getAttribute("data-dx-editor-state") === "deleted"
          ? "deleted"
          : ""
    });
  });

  template.content.querySelectorAll("img").forEach((image) => {
    const imagePath = getPath(image);
    const imageKey = image.getAttribute("data-dx-image-id") || "img-" + imagePath.join("-");
    const src = image.getAttribute("src") || "";
    const alt = image.getAttribute("alt") || "";
    fields.push({
      id: "image-" + imageKey,
      imageKey,
      group: getGroup(image),
      label: "图片：" + (alt.trim().slice(0, 48) || src.split("/").filter(Boolean).at(-1) || "未命名图片"),
      kind: "image",
      path: imagePath,
      value: src,
      altValue: alt,
      state: image.closest("[data-dx-editor-state]")?.getAttribute("data-dx-editor-state") === "hidden"
        ? "hidden"
        : image.closest("[data-dx-editor-state]")?.getAttribute("data-dx-editor-state") === "deleted"
          ? "deleted"
          : ""
    });
  });

  return fields;
}

function buildAboutVisualHtml(
  html: string,
  fields: AboutVisualField[]
): string {
  if (typeof document === "undefined") return html;

  const template = document.createElement("template");
  template.innerHTML = html;

  for (const field of fields) {
    let current: Node = template.content;
    let valid = true;

    for (const index of field.path) {
      const child = current.childNodes[index];
      if (!child) {
        valid = false;
        break;
      }
      current = child;
    }

    if (!valid) continue;

    if (field.kind === "href" && current.nodeType === Node.ELEMENT_NODE) {
      (current as Element).setAttribute("href", field.value);
    } else if (field.kind === "image" && current.nodeType === Node.ELEMENT_NODE) {
      const image = current as HTMLImageElement;
      const previousSrc = image.getAttribute("src") || "";
      image.setAttribute("src", field.value);
      image.setAttribute("alt", field.altValue || "");
      if (field.imageKey) image.setAttribute("data-dx-image-id", field.imageKey);
      if (previousSrc !== field.value) {
        image.removeAttribute("srcset");
        image.removeAttribute("sizes");
      }
    } else if (field.kind === "text" && current.nodeType === Node.TEXT_NODE) {
      current.nodeValue = field.value;
    }
  }

  return template.innerHTML;
}

function siteImageKey(pagePath: string, localKey: string): string {
  const value = pagePath + "|" + localKey;
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return "img-" + (hash >>> 0).toString(16).padStart(8, "0");
}

async function syncSiteImageRegistry(html: string, pagePath: string, sectionId = ""): Promise<void> {
  const images = getAboutVisualFields(html).filter((field) => field.kind === "image");
  if (!images.length) return;
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error("Supabase 尚未配置，图片登记未同步。");
  const rows = images.map((image) => ({
    image_key: siteImageKey(pagePath, (sectionId || image.group) + "|" + (image.imageKey || image.id)),
    page_path: pagePath,
    section_id: sectionId || image.group,
    image_url: image.value,
    alt_text: image.altValue || "",
    image_role: "content",
  }));
  const { error } = await supabase.from("site_images").upsert(rows, { onConflict: "image_key" });
  if (error) throw error;
}




import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import productData from '../../../data/products/index.json';
import collectionData from '../../../data/collections/index.json';
import articleData from '../../../data/articles/index.json';
import blogData from '../../../data/source/blog.json';
import pageData from '../../../data/pages/index.json';
import policyData from '../../../data/policies/index.json';
import homeData from '../../../data/source/home.json';
import { stripInactiveMarketplaceContent } from '../../lib/strip-inactive-marketplace-content';
import { saveHomeSectionSource, savePageSource } from '../../lib/admin/source-editor-client';
import { useAdmin } from '../admin-provider';
import { AdminPageHeader } from './ui';

type SourcePageForm = { title: string; metaTitle: string; description: string; contentHtml: string };

type ProductRecord = {
  handle: string;
  title: string;
  path?: string;
  description?: string;
  contentHtml?: string;
  metaTitle?: string;
  metaDescription?: string;
  collectionHandles?: string[];
};

type CollectionRecord = {
  handle: string;
  path: string;
  title: string;
  metaTitle?: string;
  description?: string;
  contentHtml?: string;
  introHtml?: string;
  productHandles?: string[];
};

type ContentRecord = {
  handle?: string;
  path: string;
  title?: string;
  metaTitle?: string;
  description?: string;
  contentHtml: string;
};

type HomeRecord = {
  path: string;
  title?: string;
  description?: string;
  contentHtml: string;
};

type EditorKind = 'page' | 'product' | 'collection' | 'article' | 'policy' | 'blog-index' | 'home-module' | 'hero' | 'utility';

type DirectoryNode = {
  id: string;
  label: string;
  path?: string;
  kind?: EditorKind;
  source?: ContentRecord;
  moduleId?: string;
  children?: DirectoryNode[];
  reference?: boolean;
};

const products = (productData as ProductRecord[]).map((product) => ({
  ...product,
  title: stripInactiveMarketplaceContent(product.title),
  description: product.description ? stripInactiveMarketplaceContent(product.description) : product.description,
  metaTitle: product.metaTitle ? stripInactiveMarketplaceContent(product.metaTitle) : product.metaTitle,
  metaDescription: product.metaDescription ? stripInactiveMarketplaceContent(product.metaDescription) : product.metaDescription,
  contentHtml: product.contentHtml ? stripInactiveMarketplaceContent(product.contentHtml) : product.contentHtml,
}));
const collections = (collectionData as CollectionRecord[]).map((collection) => ({
  ...collection,
  title: stripInactiveMarketplaceContent(collection.title),
  metaTitle: stripInactiveMarketplaceContent(collection.metaTitle),
  description: collection.description ? stripInactiveMarketplaceContent(collection.description) : collection.description,
  contentHtml: collection.contentHtml ? stripInactiveMarketplaceContent(collection.contentHtml) : collection.contentHtml,
  introHtml: collection.introHtml ? stripInactiveMarketplaceContent(collection.introHtml) : collection.introHtml,
}));
const articles = (articleData as ContentRecord[]).map((article) => ({
  ...article,
  title: stripInactiveMarketplaceContent(article.title),
  metaTitle: stripInactiveMarketplaceContent(article.metaTitle),
  publishedLabel: article.publishedLabel ? stripInactiveMarketplaceContent(article.publishedLabel) : article.publishedLabel,
  description: stripInactiveMarketplaceContent(article.description),
  contentHtml: stripInactiveMarketplaceContent(article.contentHtml),
}));
const blogIndex = blogData as ContentRecord;
const pages = (pageData as ContentRecord[]).map((page) => ({
  ...page,
  title: stripInactiveMarketplaceContent(page.title),
  metaTitle: stripInactiveMarketplaceContent(page.metaTitle),
  description: stripInactiveMarketplaceContent(page.description),
  contentHtml: stripInactiveMarketplaceContent(page.contentHtml),
}));
const policies = (policyData as ContentRecord[]).map((policy) => ({
  ...policy,
  title: stripInactiveMarketplaceContent(policy.title),
  metaTitle: stripInactiveMarketplaceContent(policy.metaTitle),
  description: stripInactiveMarketplaceContent(policy.description),
  contentHtml: stripInactiveMarketplaceContent(policy.contentHtml),
}));
const rawHome = homeData as HomeRecord;
const home = {
  ...rawHome,
  title: stripInactiveMarketplaceContent(rawHome.title),
  description: stripInactiveMarketplaceContent(rawHome.description),
  contentHtml: stripInactiveMarketplaceContent(rawHome.contentHtml),
};

const homepageModules = [
  ['sq-kit-picks', '商品套装精选'],
  ['sq-hero', 'Thermal imaging · Public safety'],
  ['sq-compare', '无人机对比指南'],
  ['shop-by-model', '按型号选购'],
  ['featured-payloads', '精选载荷'],
  ['find-accessories', '配件推荐'],
  ['solutions', '行业解决方案'],
  ['guides', 'Guides & Insights'],
  ['meet-jack-li', 'Meet Victor Li'],
  ['sq-trust', '购买信任说明'],
  ['drone-finder', 'Drone Finder'],
] as const;

const collectionGroups: Array<{ id: string; label: string; handles: string[] }> = [
  {
    id: 'drones',
    label: 'Drones',
    handles: [
      'dji-matrice-5t',
      'dji-matrice-400-series',
      'dji-matrice-4-series',
      'dji-matrice-4e',
      'dji-matrice-4t',
      'dji-matrice-4td',
      'autel-drones',
      'drones',
    ],
  },
  { id: 'batteries', label: 'Batteries & Charging', handles: ['batteries'] },
  { id: 'docks', label: 'Docks', handles: ['dji-matrice-5td-dock-4-al2d-as2d'] },
  {
    id: 'payloads',
    label: 'Payloads',
    handles: ['lidar-mapping-payloads', 'thermal-public-safety-payloads', 'payloads'],
  },
  { id: 'accessories', label: 'Accessories', handles: ['accessories'] },
  {
    id: 'rtk-mapping',
    label: 'RTK & Mapping',
    handles: ['surveying-mapping-drones'],
  },
  {
    id: 'solutions',
    label: 'Solutions',
    handles: ['inspection-drones', 'public-safety-drones', 'search-rescue-drones'],
  },
];

const collectionParentByHandle = new Map<string, string>();
for (const group of collectionGroups) {
  for (const handle of group.handles) collectionParentByHandle.set(handle, group.id);
}


type MeetVictorForm = {
  eyebrow: string;
  title: string;
  intro1: string;
  intro2BeforeLink: string;
  linkText: string;
  linkHref: string;
  intro2AfterLink: string;
  buttonText: string;
  buttonHref: string;
};

const emptyMeetVictorForm: MeetVictorForm = {
  eyebrow: '',
  title: '',
  intro1: '',
  intro2BeforeLink: '',
  linkText: '',
  linkHref: '',
  intro2AfterLink: '',
  buttonText: '',
  buttonHref: '',
};

function parseMeetVictorForm(html: string): MeetVictorForm | null {
  const template = document.createElement('template');
  template.innerHTML = html;

  const section = template.content.querySelector('section#meet-jack-li');
  if (!section) return null;

  const eyebrow = section.querySelector('.sq-head .sq-eyebrow');
  const title = section.querySelector('.sq-head h2');
  const paragraphs = Array.from(
    section.querySelectorAll(':scope > p'),
  );
  const button = section.querySelector(':scope > a.sq-btn');
  const link = paragraphs[1]?.querySelector('a[href]');

  if (!eyebrow || !title || paragraphs.length < 2 || !button || !link) {
    return null;
  }

  const secondParagraph = paragraphs[1];
  let before = '';
  let after = '';
  let foundLink = false;

  for (const node of Array.from(secondParagraph.childNodes)) {
    if (node === link) {
      foundLink = true;
      continue;
    }
    if (foundLink) {
      after += node.textContent ?? '';
    } else {
      before += node.textContent ?? '';
    }
  }

  return {
    eyebrow: eyebrow.textContent ?? '',
    title: title.textContent ?? '',
    intro1: paragraphs[0].textContent ?? '',
    intro2BeforeLink: before,
    linkText: link.textContent ?? '',
    linkHref: link.getAttribute('href') ?? '',
    intro2AfterLink: after,
    buttonText: button.textContent ?? '',
    buttonHref: button.getAttribute('href') ?? '',
  };
}

function buildMeetVictorHtml(
  originalHtml: string,
  form: MeetVictorForm,
): string | null {
  const template = document.createElement('template');
  template.innerHTML = originalHtml;

  const section = template.content.querySelector('section#meet-jack-li');
  if (!section) return null;

  const eyebrow = section.querySelector('.sq-head .sq-eyebrow');
  const title = section.querySelector('.sq-head h2');
  const paragraphs = Array.from(
    section.querySelectorAll(':scope > p'),
  );
  const button = section.querySelector(':scope > a.sq-btn');
  const link = paragraphs[1]?.querySelector('a[href]');

  if (!eyebrow || !title || paragraphs.length < 2 || !button || !link) {
    return null;
  }

  eyebrow.textContent = form.eyebrow;
  title.textContent = form.title;
  paragraphs[0].textContent = form.intro1;

  const linkClone = (link.cloneNode(false)) as HTMLAnchorElement;
  linkClone.textContent = form.linkText;
  linkClone.setAttribute('href', form.linkHref);

  const secondParagraph = paragraphs[1];
  secondParagraph.replaceChildren(
    document.createTextNode(form.intro2BeforeLink),
    linkClone,
    document.createTextNode(form.intro2AfterLink),
  );

  button.textContent = form.buttonText;
  button.setAttribute('href', form.buttonHref);

  return section.outerHTML;
}

function extractHomepageSection(sectionId: string): string {
  if (typeof window === 'undefined') return '';
  const parsed = new DOMParser().parseFromString(home.contentHtml, 'text/html');
  const element = sectionId === 'sq-hero'
    ? parsed.querySelector<HTMLElement>('section.sq-hero')
    : parsed.getElementById(sectionId);
  return element?.outerHTML ?? '';
}

function makePageForm(source: ContentRecord, override?: SourcePageForm): SourcePageForm {
  return {
    title: override?.title?.trim() ? override.title : source.title ?? '',
    metaTitle: override?.metaTitle?.trim() ? override.metaTitle : source.metaTitle ?? '',
    description: override?.description?.trim() ? override.description : source.description ?? '',
    contentHtml: override?.contentHtml?.trim() ? override.contentHtml : source.contentHtml,
  };
}

function makeCollectionForm(source: CollectionRecord, override?: SourcePageForm): SourcePageForm {
  return {
    title: override?.title?.trim() ? override.title : source.title ?? '',
    metaTitle: override?.metaTitle?.trim() ? override.metaTitle : source.metaTitle ?? '',
    description: override?.description?.trim() ? override.description : source.description ?? '',
    contentHtml: override?.contentHtml?.trim() ? override.contentHtml : source.introHtml ?? source.contentHtml ?? '',
  };
}

function makeProductForm(source: ProductRecord, override?: SourcePageForm): SourcePageForm {
  return {
    title: override?.title?.trim() ? override.title : source.title ?? '',
    metaTitle: override?.metaTitle?.trim() ? override.metaTitle : source.metaTitle ?? '',
    description: override?.description?.trim() ? override.description : source.metaDescription ?? '',
    contentHtml: override?.contentHtml?.trim() ? override.contentHtml : source.contentHtml ?? '',
  };
}

function buildDirectory(): DirectoryNode[] {
  const productByHandle = new Map(products.map((product) => [product.handle, product]));
  const collectionNodes = new Map<string, DirectoryNode>();
  const assignedProducts = new Set<string>();

  for (const collection of collections) {
    collectionNodes.set(collection.handle, {
      id: `collection:${collection.handle}`,
      label: collection.title,
      path: collection.path,
      kind: 'collection',
      source: {
        path: collection.path,
        title: collection.title,
        metaTitle: collection.metaTitle,
        description: collection.description,
        contentHtml: collection.introHtml ?? collection.contentHtml ?? '',
      },
      children: [],
    });
  }

  for (const group of collectionGroups) {
    const groupNode: DirectoryNode = {
      id: `group:${group.id}`,
      label: group.label,
      children: [],
    };
    for (const handle of group.handles) {
      const collectionNode = collectionNodes.get(handle);
      if (!collectionNode) continue;
      const collection = collections.find((item) => item.handle === handle);
      const handles = collection?.productHandles ?? [];
      for (const productHandle of handles) {
        if (assignedProducts.has(productHandle)) continue;
        const product = productByHandle.get(productHandle);
        if (!product) continue;
        assignedProducts.add(productHandle);
        collectionNode.children?.push({
          id: `product:${product.handle}`,
          label: product.title,
          path: `/products/${product.handle}`,
          kind: 'product',
          source: {
            path: `/products/${product.handle}`,
            title: product.title,
            metaTitle: product.metaTitle,
            description: product.metaDescription,
            contentHtml: product.contentHtml ?? '',
          },
        });
      }
      groupNode.children?.push(collectionNode);
    }
    if (groupNode.children?.length) {
      const allProductsNode = group.id === 'drones'
        ? null
        : undefined;
      void allProductsNode;
      productGroups.push(groupNode);
    }
  }

  for (const product of products) {
    if (assignedProducts.has(product.handle)) continue;
    unassignedProducts.push({
      id: `product:${product.handle}`,
      label: product.title,
      path: `/products/${product.handle}`,
      kind: 'product',
      source: {
        path: `/products/${product.handle}`,
        title: product.title,
        metaTitle: product.metaTitle,
        description: product.metaDescription,
        contentHtml: product.contentHtml ?? '',
      },
    });
  }

  const collectionGroupNodes = productGroups;
  const allProducts: DirectoryNode = collectionNodes.get('all') ?? {
    id: 'collection:all',
    label: '全部商品',
    path: '/collections/all',
    kind: 'collection',
    source: {
      path: '/collections/all',
      title: '全部商品',
      contentHtml: '',
    },
  };

  const supportPages = pages
    .filter((page) => page.path !== '/pages/sq-shield')
    .map((page) => ({
      id: `page:${page.path}`,
      label: page.title || page.path,
      path: page.path,
      kind: 'page' as const,
      source: page,
      children: page.path === '/pages/about-sq-drones' ? [{ id: 'page-anchor:jack-li', label: 'Meet Victor Li', path: '/pages/about-sq-drones#jack-li', kind: 'utility' as const }] : undefined,
    }));

  const shield = pages.find((page) => page.path === '/pages/sq-shield');
  const supportChildren: DirectoryNode[] = [
    {
      id: 'support:pages',
      label: '普通内容页面',
      children: supportPages,
    },
    {
      id: 'support:guides',
      label: 'Guides & Insights',
      path: '/blogs/guides',
      kind: 'blog-index',
      source: blogIndex,
      children: articles.map((article) => ({
        id: `article:${article.path}`,
        label: article.title || article.path,
        path: article.path,
        kind: 'article',
        source: article,
      })),
    },
    {
      id: 'support:policies',
      label: 'Policies',
      children: policies.map((policy) => ({
        id: `policy:${policy.path}`,
        label: policy.title || policy.path,
        path: policy.path,
        kind: 'policy',
        source: policy,
      })),
    },
  ];

  if (shield) {
    supportChildren.push({
      id: 'support:shield-shortcut',
      label: 'DX Shield（快捷入口）',
      path: shield.path,
      kind: 'page',
      source: shield,
      reference: true,
    });
  }

  const solutionCollections = collections
    .filter((collection) => !collectionParentByHandle.has(collection.handle))
    .map((collection) => collectionNodes.get(collection.handle))
    .filter((node): node is DirectoryNode => Boolean(node));

  return [
    {
      id: 'home',
      label: '首页',
      path: '/',
      children: [
        {
          id: 'home:modules',
          label: '首页模块',
          children: homepageModules.map(([moduleId, label]) => ({
            id: `home-module:${moduleId}`,
            label,
            path: '/',
            kind: 'home-module',
            moduleId,
          })),
        },
      ],
    },
    {
      id: 'products',
      label: '商品',
      children: [
        allProducts,
        ...collectionGroupNodes,
        ...(solutionCollections.length
          ? [{ id: 'products:other-collections', label: '其他分类', children: solutionCollections }]
          : []),
        ...(unassignedProducts.length
          ? [{ id: 'products:other-products', label: '其他商品', children: unassignedProducts }]
          : []),
      ],
    },
    {
      id: 'support',
      label: 'Support',
      children: supportChildren,
    },
    ...(shield
      ? [{
          id: 'dx-shield',
          label: 'DX Shield',
          children: [{
            id: `page:${shield.path}`,
            label: shield.title || 'DX Shield Lifecycle Protection',
            path: shield.path,
            kind: 'page' as const,
            source: shield,
          }],
        }]
      : []),
    {
      id: 'other',
      label: '其他功能页面',
      children: [
        { id: 'utility:cart', label: 'Cart', path: '/cart', kind: 'utility' },
        { id: 'utility:search', label: 'Search', path: '/search', kind: 'utility' },
      ],
    },
  ];
}

const productGroups: DirectoryNode[] = [];
const unassignedProducts: DirectoryNode[] = [];

function flattenDirectory(
  nodes: DirectoryNode[],
  ancestors: string[] = [],
  seenIds: Set<string> = new Set(),
): Array<{ node: DirectoryNode; label: string }> {
  const result: Array<{ node: DirectoryNode; label: string }> = [];

  for (const node of nodes) {
    const label = [...ancestors, node.label].join(' / ');

    // 同一个目录节点只显示一次，避免 React key 重复。
    if (node.kind && node.path && !seenIds.has(node.id)) {
      seenIds.add(node.id);
      result.push({ node, label });
    }

    if (node.children?.length) {
      result.push(
        ...flattenDirectory(
          node.children,
          [...ancestors, node.label],
          seenIds,
        ),
      );
    }
  }

  return result;
}

function EditorField({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <label className="dx-admin-field">
      <span>{label}</span>
      {children}
    </label>
  );
}

export function AdminPageEditor() {
  const { state, isLoaded, clearLegacyHomepageSection, clearLegacyPageOverride } = useAdmin();
  const legacyMigrationAttempted = useRef(new Set<string>());

  const directory = useMemo(() => buildDirectory(), []);
  const selectableItems = useMemo(() => flattenDirectory(directory), [directory]);
  const [selected, setSelected] = useState<DirectoryNode | null>(null);
  const [siteOrigin, setSiteOrigin] = useState("");
  const [urlSearch, setUrlSearch] = useState('');
  const [urlSearchMessage, setUrlSearchMessage] = useState('');
  const [fuzzySearchEnabled, setFuzzySearchEnabled] = useState(false);

  const searchByUrl = () => {
    const value = urlSearch.trim();
    if (!value) {
      setUrlSearchMessage('请输入页面网址。');
      return;
    }

    let target: URL;
    try {
      const input = value.startsWith('/')
        ? value
        : value.includes('://')
          ? value
          : 'https://' + value;
      target = new URL(input, window.location.origin);
    } catch {
      if (!fuzzySearchEnabled) {
        setUrlSearchMessage('网址格式不正确。');
        return;
      }
      target = new URL('/', window.location.origin);
    }

    const normalizePath = (path: string) => {
      let result = path;
      while (result.length > 1 && result.endsWith('/')) {
        result = result.slice(0, -1);
      }
      return result;
    };
    const targetPath = normalizePath(target.pathname);
    const targetHash = target.hash;

    const exactMatch = selectableItems.find(({ node }) => {
      const optionPath = node.moduleId ? '/#' + node.moduleId : node.path;
      if (!optionPath) return false;
      const candidate = new URL(optionPath, window.location.origin);
      return normalizePath(candidate.pathname) === targetPath
        && candidate.hash === targetHash;
    });

    const rawNeedle = value.toLocaleLowerCase().trim();
    const pathNeedle = value.startsWith('/') || value.includes('://')
      ? (normalizePath(target.pathname) + target.hash).toLocaleLowerCase()
      : '';
    const fuzzyNeedles = [rawNeedle, pathNeedle]
      .map((item) => item.trim())
      .filter((item) => item.length >= 2);

    const match = exactMatch ?? (fuzzySearchEnabled
      ? selectableItems.find(({ node, label }) => {
          const optionPath = node.moduleId ? '/#' + node.moduleId : node.path;
          const searchable = [label, node.label, node.path, node.moduleId, optionPath]
            .filter((item): item is string => Boolean(item))
            .map((item) => item.toLocaleLowerCase());
          return fuzzyNeedles.some((needle) =>
            searchable.some((item) => item.includes(needle))
          );
        })
      : undefined);

    if (!match) {
      setUrlSearchMessage('未找到该页面。');
      return;
    }

    setSelected(match.node);
    setUrlSearchMessage('');
  };

  useEffect(() => {
    setSiteOrigin(window.location.origin);
  }, []);
  const [form, setForm] = useState<SourcePageForm>({
    title: '',
    metaTitle: '',
    description: '',
    contentHtml: '',
  });
  const [moduleHtml, setModuleHtml] = useState('');
  const [moduleInitialHtml, setModuleInitialHtml] = useState('');
  const [meetVictorForm, setMeetVictorForm] = useState<MeetVictorForm>({ ...emptyMeetVictorForm });
  const [advancedModuleEdited, setAdvancedModuleEdited] = useState(false);

  const [aboutVisualFields, setAboutVisualFields] = useState<AboutVisualField[]>([]);
  const [moduleVisualFields, setModuleVisualFields] = useState<AboutVisualField[]>([]);

  useEffect(() => {
    if (selected?.kind && selected.kind !== "home-module" && selected.kind !== "hero" && selected.kind !== "utility") {
      setAboutVisualFields(getAboutVisualFields(form.contentHtml));
    } else {
      setAboutVisualFields([]);
    }
  }, [selected?.id, selected?.kind, form.contentHtml]);

  useEffect(() => {
    if (selected?.kind === "home-module" && selected.moduleId) {
      setModuleVisualFields(getAboutVisualFields(moduleHtml));
    } else {
      setModuleVisualFields([]);
    }
  }, [selected?.id, selected?.kind, selected?.moduleId, moduleHtml]);

  const updateAboutVisualField = (id: string, value: string, altValue?: string) => {
    const next = aboutVisualFields.map((field) =>
      field.id === id ? { ...field, value, ...(altValue !== undefined ? { altValue } : {}) } : field
    );
    setAboutVisualFields(next);
    setForm((current) => ({
      ...current,
      contentHtml: buildAboutVisualHtml(current.contentHtml, next)
    }));
  };

  const updateModuleVisualField = (id: string, value: string, altValue?: string) => {
    const next = moduleVisualFields.map((field) =>
      field.id === id ? { ...field, value, ...(altValue !== undefined ? { altValue } : {}) } : field
    );
    setModuleVisualFields(next);
    setModuleHtml((current) => buildAboutVisualHtml(current, next));
  };


  const selectedPath = selected?.path ?? '';
  const savedOverride = selectedPath ? state.pageOverrides[selectedPath] : undefined;
  const savedModuleOverride = selected?.moduleId ? state.homepageSectionOverrides[selected.moduleId] : undefined;

  useEffect(() => {
    if (!isLoaded || !selected) return;
    if (selected.kind === 'home-module' && selected.moduleId) {
      const savedHtml = savedModuleOverride?.contentHtml;
      const html = typeof savedHtml === 'string' && savedHtml.trim() ? savedHtml : extractHomepageSection(selected.moduleId);
      setModuleHtml(html);
      setModuleInitialHtml(html);
      setAdvancedModuleEdited(false);
      if (selected.moduleId === 'meet-jack-li') setMeetVictorForm(parseMeetVictorForm(html) ?? { ...emptyMeetVictorForm });
      if (savedModuleOverride) {
        const migrationKey = `home-module:${selected.moduleId}`;
        if (!legacyMigrationAttempted.current.has(migrationKey)) {
          legacyMigrationAttempted.current.add(migrationKey);
          if (typeof savedHtml === 'string' && savedHtml.trim()) {
            void saveHomeSectionSource(selected.moduleId, savedHtml)
              .then(() => clearLegacyHomepageSection(selected.moduleId as string))
              .then(() => window.location.reload())
              .catch((error: unknown) => { legacyMigrationAttempted.current.delete(migrationKey); window.alert(error instanceof Error ? error.message : '旧首页模块迁移失败。'); });
          } else {
            void clearLegacyHomepageSection(selected.moduleId)
              .then(() => window.location.reload())
              .catch((error: unknown) => { legacyMigrationAttempted.current.delete(migrationKey); window.alert(error instanceof Error ? error.message : '旧首页模块配置清理失败。'); });
          }
        }
        return;
      }
      return;
    }
    if (selected.kind === 'hero') {
      setModuleHtml('');
      return;
    }
    const source = selected.source;
    if (!source) {
      setForm({ title: selected.label, metaTitle: '', description: '', contentHtml: '' });
      return;
    }
    if (savedOverride) {
      const migrationKey = `page:${selectedPath}`;
      if (!legacyMigrationAttempted.current.has(migrationKey)) {
        legacyMigrationAttempted.current.add(migrationKey);
        const legacyHasValues = Object.values(savedOverride).some((value) => typeof value === 'string' && value.trim().length > 0);
        if (legacyHasValues) {
          const legacyForm = selected.kind === 'collection'
            ? makeCollectionForm(source as CollectionRecord, savedOverride)
            : selected.kind === 'product'
              ? makeProductForm(source as ProductRecord, savedOverride)
              : makePageForm(source, savedOverride);
          setForm(legacyForm);
          void savePageSource(selected.kind as 'page' | 'product' | 'collection' | 'article' | 'policy' | 'blog-index', selectedPath, legacyForm)
            .then(() => clearLegacyPageOverride(selectedPath))
            .then(() => window.location.reload())
            .catch((error: unknown) => { legacyMigrationAttempted.current.delete(migrationKey); window.alert(error instanceof Error ? error.message : '旧页面内容迁移失败。'); });
        } else {
          void clearLegacyPageOverride(selectedPath)
            .then(() => window.location.reload())
            .catch((error: unknown) => { legacyMigrationAttempted.current.delete(migrationKey); window.alert(error instanceof Error ? error.message : '旧页面配置清理失败。'); });
        }
      }
      return;
    }
    const next = selected.kind === 'collection'
      ? makeCollectionForm(source as CollectionRecord, savedOverride)
      : selected.kind === 'product'
        ? makeProductForm(source as ProductRecord, savedOverride)
        : makePageForm(source, savedOverride);
    setForm(next);
  }, [isLoaded, selected, selectedPath, savedOverride, savedModuleOverride, clearLegacyHomepageSection, clearLegacyPageOverride]);

  if (!isLoaded) {
    return <div className="dx-admin-loading"><span /><p>正在读取源码目录…</p></div>;
  }

  const original = selected?.source
    ? selected.kind === 'collection'
      ? makeCollectionForm(selected.source as CollectionRecord)
      : selected.kind === 'product'
        ? makeProductForm(selected.source as ProductRecord)
        : makePageForm(selected.source)
    : null;

  const dirty = selected?.kind === 'home-module'
    ? selected.moduleId === 'meet-jack-li'
      ? advancedModuleEdited
        ? moduleHtml !== moduleInitialHtml
        : JSON.stringify(meetVictorForm) !== JSON.stringify(parseMeetVictorForm(moduleInitialHtml) ?? emptyMeetVictorForm)
      : Boolean(savedModuleOverride) || moduleHtml !== (selected.moduleId ? extractHomepageSection(selected.moduleId) : '')
    : Boolean(selectedPath && original && (Boolean(savedOverride) || JSON.stringify(form) !== JSON.stringify(
        selected?.kind === 'collection'
          ? makeCollectionForm(selected.source as CollectionRecord, savedOverride)
          : selected?.kind === 'product'
            ? makeProductForm(selected.source as ProductRecord, savedOverride)
            : selected?.source
              ? makePageForm(selected.source, savedOverride)
              : original,
      )));

  const save = async () => {
    if (!selected) return;
    try {
      let saveResult: Awaited<ReturnType<typeof saveHomeSectionSource>>;
      let imageRegistrySource: string | null = null;
      let imageRegistryPath = selectedPath;
      let imageRegistrySection = selected.moduleId ?? '';
      if (selected.kind === 'home-module' && selected.moduleId) {
        let html = moduleHtml;
        if (selected.moduleId === 'meet-jack-li' && !advancedModuleEdited) {
          const built = buildMeetVictorHtml(moduleInitialHtml || moduleHtml, meetVictorForm);
          if (!built) {
            window.alert('无法识别 Meet Victor Li 模块的原始结构，本次没有保存任何修改。');
            return;
          }
          html = built;
        }
        imageRegistrySource = html;
        imageRegistryPath = '/';
        saveResult = await saveHomeSectionSource(selected.moduleId, html);
        if (savedModuleOverride) await clearLegacyHomepageSection(selected.moduleId);
      } else if (selectedPath && selected.kind !== 'hero' && selected.kind !== 'utility') {
        imageRegistrySource = form.contentHtml;
        saveResult = await savePageSource(selected.kind as 'page' | 'product' | 'collection' | 'article' | 'policy' | 'blog-index', selectedPath, form);
        if (savedOverride) await clearLegacyPageOverride(selectedPath);
      } else {
        return;
      }
      let imageRegistryWarning = '';
      if (imageRegistrySource !== null && imageRegistryPath) {
        try {
          await syncSiteImageRegistry(imageRegistrySource, imageRegistryPath, imageRegistrySection);
        } catch (registryError) {
          imageRegistryWarning = '\n\n注意：页面源码已保存，但图片登记未能同步到 Supabase：' + (registryError instanceof Error ? registryError.message : '未知错误');
        }
      }
      window.alert((saveResult.mode === 'github'
        ? `源码已提交到 GitHub：${saveResult.repository}/${saveResult.branch}\n提交：${saveResult.commit ?? '成功'}\n页面将重新加载。`
        : `源码已写入本地文件：${saveResult.file}\n备份：${saveResult.backup ?? '已生成'}\n页面将重新加载。`) + imageRegistryWarning);
      window.location.reload();
    } catch (error) {
      window.alert(error instanceof Error ? error.message : '源码保存失败。没有切换到覆盖配置保存。');
    }
  };

  const reset = () => {
    if (!dirty || !window.confirm('放弃当前尚未保存的修改？已保存的源码不会被回退。')) return;
    window.location.reload();
  };

  const canEdit = selected
    && selected.kind !== 'hero'
    && selected.kind !== 'utility'
    && (selected.kind === 'home-module' || Boolean(selected.source));

  return (
    <>
      <AdminPageHeader
        eyebrow="网站内容管理"
        title="页面装修"
        description="从网站现有页面目录中选择内容进行编辑。每个页面和首页模块独立保存，不会覆盖其他页面。"
        actions={
          <button className="dx-admin-button" type="button" disabled={!dirty || !canEdit} onClick={save}>
            保存当前内容
          </button>
        }
      />
      <div className="dx-admin-save-status" role="note">保存会直接修改对应的源码数据文件：本机开发环境写入本地项目并自动备份；线上环境提交到 GitHub 的 DRONEX 源码仓库。</div>

      <div className="dx-page-editor-layout">
        <aside className="dx-admin-card dx-page-tree" style={{ padding: 20 }}>
          <div className="dx-page-tree-heading">
            <strong>选择编辑内容</strong>
            <span>{selectableItems.length} 项内容</span>
          </div>
          <div className='dx-page-url-search' style={{ marginTop: 16, marginBottom: 16 }}>
            <EditorField label='页面网址搜索'>
              <input
                type='text'
                value={urlSearch}
                placeholder='输入完整网址或站内路径'
                onChange={(event) => {
                  setUrlSearch(event.target.value);
                  setUrlSearchMessage('');
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    searchByUrl();
                  }
                }}
              />
            </EditorField>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 10, fontSize: 13, cursor: 'pointer' }}>
              <input
                type='checkbox'
                checked={fuzzySearchEnabled}
                onChange={(event) => {
                  setFuzzySearchEnabled(event.target.checked);
                  setUrlSearchMessage('');
                }}
              />
              <span>启用模糊搜索</span>
            </label>
            <button
              type='button'
              className='dx-admin-button is-secondary'
              style={{ marginTop: 10, width: '100%' }}
              onClick={searchByUrl}
            >
              搜索并打开编辑
            </button>
            {urlSearchMessage && (
              <p role='status' style={{ marginTop: 8, fontSize: 12, color: '#b45309' }}>
                {urlSearchMessage}
              </p>
            )}
          </div>
          <EditorField label="网站内容">
            <select
              value={selected?.id ?? ''}
              onChange={(event) => {
                const item = selectableItems.find(
                  (entry) => entry.node.id === event.target.value,
                );
                setSelected(item?.node ?? null);
              }}
            >
              <option value="">请选择页面或内容…</option>
              {selectableItems.map((item) => {
                const optionPath = item.node.moduleId ? "/#" + item.node.moduleId : item.node.path;
                const optionUrl = siteOrigin && optionPath ? new URL(optionPath, siteOrigin).href : "";
                return (
                  <option key={item.node.id} value={item.node.id}>
                    {optionUrl ? item.label + " - " + optionUrl : item.label}
                  </option>
                );
              })}
            </select>
          </EditorField>
        </aside>

        <section className="dx-admin-card dx-admin-form-card dx-page-editor-panel" style={{ padding: 20 }}>
          {!selected ? (
            <div className="dx-page-editor-empty">
              <strong>选择要编辑的内容</strong>
              <p>请先从上方下拉菜单选择页面、商品、分类、文章或首页模块。</p>
            </div>
          ) : selected.kind === 'hero' ? (
            <div className="dx-page-editor-empty">
              <strong>Hero 主视觉</strong>
              <p>Hero 使用现有专用配置编辑器，避免与首页 HTML 模块内容相互覆盖。</p>
              <a className="dx-admin-button" href="/admin">返回后台首页</a>
            </div>
          ) : selected.kind === 'utility' ? (
            <div className="dx-page-editor-empty">
              <strong>{selected.label}</strong>
              <p>{selected.id === 'page-anchor:jack-li' ? '此快捷入口用于打开 About DRONEX 页面中的 Meet Victor Li 区块，不会修改首页独立模块。' : '这是网站功能入口，不提供整页 HTML 替换。'}</p>
              <a className="dx-admin-button is-secondary" href={selected.path} target="_blank" rel="noreferrer">打开前台页面</a>
            </div>
          ) : selected.kind === 'home-module' ? (
            <>
              <div className="dx-page-editor-panel-heading">
                <div>
                  <strong>{selected.label}</strong>
                  <small>首页独立模块 · #{selected.moduleId}</small>
                </div>
                <a className="dx-admin-button is-secondary" href="/" target="_blank" rel="noreferrer">打开首页</a>
              </div>
              {selected.moduleId === 'meet-jack-li' ? (
                <>
                  <div className="dx-admin-settings-fields">
                    <EditorField label="眉题 / Eyebrow">
                      <input value={meetVictorForm.eyebrow} onChange={(event) => setMeetVictorForm((current) => ({ ...current, eyebrow: event.target.value }))} />
                    </EditorField>
                    <EditorField label="主标题">
                      <input value={meetVictorForm.title} onChange={(event) => setMeetVictorForm((current) => ({ ...current, title: event.target.value }))} />
                    </EditorField>
                    <EditorField label="第一段介绍">
                      <textarea rows={4} value={meetVictorForm.intro1} onChange={(event) => setMeetVictorForm((current) => ({ ...current, intro1: event.target.value }))} />
                    </EditorField>
                    <EditorField label="第二段介绍（DX Shield 链接前）">
                      <textarea rows={3} value={meetVictorForm.intro2BeforeLink} onChange={(event) => setMeetVictorForm((current) => ({ ...current, intro2BeforeLink: event.target.value }))} />
                    </EditorField>
                    <EditorField label="DX Shield 链接文字">
                      <input value={meetVictorForm.linkText} onChange={(event) => setMeetVictorForm((current) => ({ ...current, linkText: event.target.value }))} />
                    </EditorField>
                    <EditorField label="DX Shield 链接地址">
                      <input value={meetVictorForm.linkHref} onChange={(event) => setMeetVictorForm((current) => ({ ...current, linkHref: event.target.value }))} />
                    </EditorField>
                    <EditorField label="第二段介绍（DX Shield 链接后）">
                      <textarea rows={3} value={meetVictorForm.intro2AfterLink} onChange={(event) => setMeetVictorForm((current) => ({ ...current, intro2AfterLink: event.target.value }))} />
                    </EditorField>
                    <EditorField label="按钮文字">
                      <input value={meetVictorForm.buttonText} onChange={(event) => setMeetVictorForm((current) => ({ ...current, buttonText: event.target.value }))} />
                    </EditorField>
                    <EditorField label="按钮跳转地址">
                      <input value={meetVictorForm.buttonHref} onChange={(event) => setMeetVictorForm((current) => ({ ...current, buttonHref: event.target.value }))} />
                    </EditorField>
                  </div>
                  <details style={{ marginTop: 20 }}>
                    <summary style={{ cursor: 'pointer', fontWeight: 600 }}>高级 HTML 编辑（可选）</summary>
                    <small>仅在需要直接调整 HTML 结构时使用。修改这里后，将以高级 HTML 内容保存。</small>
                    <textarea
                      rows={24}
                      spellCheck={false}
                      value={moduleHtml}
                      onChange={(event) => {
                        setModuleHtml(event.target.value);
                        setAdvancedModuleEdited(true);
                      }}
                      style={{ width: '100%', minHeight: 420, marginTop: 12, fontFamily: 'Consolas, monospace', fontSize: 12, lineHeight: 1.55, whiteSpace: 'pre', overflowX: 'auto' }}
                    />
                  </details>
                </>
              ) : (
                <div className="space-y-4">
                  <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900">
                    <div className="font-semibold">首页模块逐项可视化编辑</div>
                    <div className="mt-1">可直接修改文字、链接和图片地址及替代文字；保留原有 HTML 结构、样式及模块布局。板块隐藏或软删除后仍可恢复。</div>
                    <div className="mt-2 text-xs">已识别 {moduleVisualFields.length} 个文字/链接/图片项目 · HTML {moduleHtml.length.toLocaleString('en-US')} 个字符</div>
                  </div>
                  {moduleVisualFields.length === 0 ? (
                    <div className="rounded-lg border p-4 text-sm text-gray-500">当前模块暂未识别到可编辑内容，可使用下方高级 HTML 编辑。</div>
                  ) : (
                    <div className="space-y-3">
                      {Array.from(new Set(moduleVisualFields.map((field) => field.group))).map((group) => (
                        <details key={group} open className="rounded-lg border bg-white">
                          <summary className="cursor-pointer px-4 py-3 font-semibold">
                            {group}
                            <span className="ml-2 text-xs font-normal text-gray-500">{moduleVisualFields.filter((field) => field.group === group).length} 项</span>
                          </summary>
                          <div className="flex flex-wrap items-center gap-2 border-t px-4 py-3">
                            {getAboutVisualGroupState(moduleHtml, group) === "hidden" ? (
                              <span className="text-xs text-amber-700">已隐藏</span>
                            ) : getAboutVisualGroupState(moduleHtml, group) === "deleted" ? (
                              <span className="text-xs text-red-700">已软删除</span>
                            ) : (
                              <span className="text-xs text-green-700">显示中</span>
                            )}
                            {getAboutVisualGroupState(moduleHtml, group) ? (
                              <button type="button" className="rounded border px-3 py-1.5 text-xs" onClick={() => setModuleHtml((current) => setAboutVisualGroupState(current, group, ""))}>恢复显示</button>
                            ) : (
                              <>
                                <button type="button" className="rounded border px-3 py-1.5 text-xs" onClick={() => setModuleHtml((current) => setAboutVisualGroupState(current, group, "hidden"))}>隐藏板块</button>
                                <button type="button" className="rounded border border-red-300 px-3 py-1.5 text-xs text-red-700" onClick={() => {
                                  if (!window.confirm("软删除「" + group + "」？原内容会保留，可以恢复。")) return;
                                  setModuleHtml((current) => setAboutVisualGroupState(current, group, "deleted"));
                                }}>删除板块</button>
                              </>
                            )}
                          </div>
                          <div className="space-y-3 border-t p-4">
                            {moduleVisualFields.filter((field) => field.group === group).map((field) => (
                              <div key={field.id} className="space-y-1">
                                <label className="block text-sm font-medium text-gray-700">{field.label}</label>
                                <div className="flex flex-wrap items-center gap-2">
                                  {field.state === "hidden" ? <span className="text-xs text-amber-700">已隐藏</span> : field.state === "deleted" ? <span className="text-xs text-red-700">已软删除</span> : <span className="text-xs text-green-700">显示中</span>}
                                  {field.state ? (
                                    <button type="button" className="rounded border px-2 py-1 text-xs" onClick={() => setModuleHtml((current) => setAboutVisualFieldState(current, field, ""))}>恢复此项</button>
                                  ) : (
                                    <>
                                      <button type="button" className="rounded border px-2 py-1 text-xs" onClick={() => setModuleHtml((current) => setAboutVisualFieldState(current, field, "hidden"))}>隐藏此项</button>
                                      <button type="button" className="rounded border border-red-300 px-2 py-1 text-xs text-red-700" onClick={() => {
                                        if (!window.confirm("软删除此项内容？原内容会保留，可以恢复。")) return;
                                        setModuleHtml((current) => setAboutVisualFieldState(current, field, "deleted"));
                                      }}>删除此项</button>
                                    </>
                                  )}
                                </div>
                                {field.kind === "image" ? (
                                  <div className="space-y-2">
                                    <label className="block text-xs text-gray-600">图片地址</label>
                                    <input type="text" value={field.value} onChange={(event) => updateModuleVisualField(field.id, event.target.value)} className="w-full rounded-md border px-3 py-2 text-sm" />
                                    <label className="block text-xs text-gray-600">图片替代文字</label>
                                    <input type="text" value={field.altValue || ""} onChange={(event) => updateModuleVisualField(field.id, field.value, event.target.value)} className="w-full rounded-md border px-3 py-2 text-sm" />
                                    {field.value ? <img src={field.value} alt={field.altValue || ""} className="max-h-40 max-w-full rounded border object-contain" /> : null}
                                  </div>
                                ) : field.kind === "href" ? (
                                  <input type="text" value={field.value} onChange={(event) => updateModuleVisualField(field.id, event.target.value)} className="w-full rounded-md border px-3 py-2 text-sm" />
                                ) : field.value.length > 100 || field.value.includes("\n") ? (
                                  <textarea value={field.value} onChange={(event) => updateModuleVisualField(field.id, event.target.value)} rows={Math.min(6, Math.max(2, field.value.split("\n").length + 1))} className="w-full rounded-md border px-3 py-2 text-sm" />
                                ) : (
                                  <input type="text" value={field.value} onChange={(event) => updateModuleVisualField(field.id, event.target.value)} className="w-full rounded-md border px-3 py-2 text-sm" />
                                )}
                              </div>
                            ))}
                          </div>
                        </details>
                      ))}
                    </div>
                  )}
                  <details className="rounded-lg border">
                    <summary className="cursor-pointer px-4 py-3 text-sm font-medium">高级 HTML 编辑（可选）</summary>
                    <div className="p-3">
                      <textarea rows={26} spellCheck={false} value={moduleHtml} onChange={(event) => setModuleHtml(event.target.value)} style={{ width: '100%', minHeight: 480, fontFamily: 'Consolas, monospace', fontSize: 12, lineHeight: 1.55, whiteSpace: 'pre', overflowX: 'auto' }} />
                      <p className="mt-2 text-xs text-gray-500">修改 HTML 后，可视化字段会自动重新识别。</p>
                    </div>
                  </details>
                </div>
              )}
              <div className="dx-admin-settings-actions">
                <button className="dx-admin-button" type="button" disabled={!dirty} onClick={save}>保存模块</button>
                <button className="dx-admin-button is-secondary" type="button" disabled={!dirty} onClick={reset}>放弃未保存修改</button>
              </div>
            </>
          ) : (
            <>
              <div className="dx-page-editor-panel-heading">
                <div>
                  <strong>{selected.label}</strong>
                  <small>{selectedPath}</small>
                </div>
                <a className="dx-admin-button is-secondary" href={selectedPath} target="_blank" rel="noreferrer">打开前台页面</a>
              </div>
              <div className="dx-admin-settings-fields">
                <EditorField label="页面标题">
                  <input value={form.title} maxLength={300} onChange={(event) => setForm((current) => ({ ...current, title: event.target.value }))} />
                </EditorField>
                <EditorField label="SEO 标题">
                  <input value={form.metaTitle} maxLength={300} onChange={(event) => setForm((current) => ({ ...current, metaTitle: event.target.value }))} />
                </EditorField>
                <EditorField label="SEO 描述">
                  <textarea rows={3} maxLength={2000} value={form.description} onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))} />
                </EditorField>

                {selected.kind !== "home-module" && selected.kind !== "hero" && selected.kind !== "utility" ? (
                  <div className="space-y-4">
                    <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900">
                      <div className="font-semibold">页面可视化编辑</div>
                      <div className="mt-1">
                        直接修改页面文字、链接和图片，原有页面结构、样式和布局会保留。
                      </div>
                      <div className="mt-2 text-xs">
                        已识别 {aboutVisualFields.length} 个文字/链接/图片项目 · HTML {form.contentHtml.length.toLocaleString()} 个字符
                      </div>
                    </div>

                    {aboutVisualFields.length === 0 ? (
                      <div className="rounded-lg border p-4 text-sm text-gray-500">
                        当前页面暂未识别到可编辑内容。可以使用下方高级 HTML 编辑。
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {Array.from(new Set(aboutVisualFields.map((field) => field.group))).map((group) => (
                          <details key={group} open className="rounded-lg border bg-white">
                            <summary className="cursor-pointer px-4 py-3 font-semibold">
                              {group}
                              <span className="ml-2 text-xs font-normal text-gray-500">
                                {aboutVisualFields.filter((field) => field.group === group).length} 项
                              </span>
                            </summary>
                            <div className="flex flex-wrap items-center gap-2 border-t px-4 py-3">
                              {getAboutVisualGroupState(form.contentHtml, group) === "hidden" ? (
                                <span className="text-xs text-amber-700">已隐藏</span>
                              ) : getAboutVisualGroupState(form.contentHtml, group) === "deleted" ? (
                                <span className="text-xs text-red-700">已软删除</span>
                              ) : (
                                <span className="text-xs text-green-700">显示中</span>
                              )}
                              {getAboutVisualGroupState(form.contentHtml, group) ? (
                                <button
                                  type="button"
                                  className="rounded border px-3 py-1.5 text-xs"
                                  onClick={() => setForm((current) => ({
                                    ...current,
                                    contentHtml: setAboutVisualGroupState(current.contentHtml, group, "")
                                  }))}
                                >
                                  恢复显示
                                </button>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    className="rounded border px-3 py-1.5 text-xs"
                                    onClick={() => setForm((current) => ({
                                      ...current,
                                      contentHtml: setAboutVisualGroupState(current.contentHtml, group, "hidden")
                                    }))}
                                  >
                                    隐藏板块
                                  </button>
                                  <button
                                    type="button"
                                    className="rounded border border-red-300 px-3 py-1.5 text-xs text-red-700"
                                    onClick={() => {
                                      if (!window.confirm("软删除「" + group + "」？原内容会保留，可以恢复。")) return;
                                      setForm((current) => ({
                                        ...current,
                                        contentHtml: setAboutVisualGroupState(current.contentHtml, group, "deleted")
                                      }));
                                    }}
                                  >
                                    删除板块
                                  </button>
                                </>
                              )}
                            </div>
                            <div className="space-y-3 border-t p-4">
                              {aboutVisualFields.filter((field) => field.group === group).map((field) => (
                                <div key={field.id} className="space-y-1">
                                  <label className="block text-sm font-medium text-gray-700">
                                    {field.label}
                                  </label>
                                  {field.kind === "image" ? (
                                    <div className="space-y-2">
                                      <label className="block text-xs text-gray-600">图片地址</label>
                                      <input
                                        type="text"
                                        value={field.value}
                                        onChange={(event) => updateAboutVisualField(field.id, event.target.value)}
                                        className="w-full rounded-md border px-3 py-2 text-sm"
                                      />
                                      <label className="block text-xs text-gray-600">图片替代文字</label>
                                      <input
                                        type="text"
                                        value={field.altValue || ""}
                                        onChange={(event) => updateAboutVisualField(field.id, field.value, event.target.value)}
                                        className="w-full rounded-md border px-3 py-2 text-sm"
                                      />
                                      {field.value ? <img src={field.value} alt={field.altValue || ""} className="max-h-40 max-w-full rounded border object-contain" /> : null}
                                    </div>
                                  ) : field.kind === "href" ? (
                                    <input
                                      type="text"
                                      value={field.value}
                                      onChange={(event) => updateAboutVisualField(field.id, event.target.value)}
                                      className="w-full rounded-md border px-3 py-2 text-sm"
                                    />
                                  ) : field.value.length > 100 || field.value.includes("\n") ? (
                                    <textarea
                                      value={field.value}
                                      onChange={(event) => updateAboutVisualField(field.id, event.target.value)}
                                      rows={Math.min(6, Math.max(2, field.value.split("\n").length + 1))}
                                      className="w-full rounded-md border px-3 py-2 text-sm"
                                    />
                                  ) : (
                                    <input
                                      type="text"
                                      value={field.value}
                                      onChange={(event) => updateAboutVisualField(field.id, event.target.value)}
                                      className="w-full rounded-md border px-3 py-2 text-sm"
                                    />
                                  )}
                                </div>
                              ))}
                            </div>
                          </details>
                        ))}
                      </div>
                    )}

                    <details className="rounded-lg border">
                      <summary className="cursor-pointer px-4 py-3 text-sm font-medium">
                        高级 HTML 编辑（可选）
                      </summary>
                      <div className="p-3">
                        <textarea
                          value={form.contentHtml}
                          onChange={(event) => setForm((current) => ({
                            ...current,
                            contentHtml: event.target.value
                          }))}
                          rows={18}
                          spellCheck={false}
                          className="w-full rounded-md border px-3 py-2 font-mono text-xs"
                        />
                        <p className="mt-2 text-xs text-gray-500">
                          修改 HTML 后，可视化字段会自动重新识别。
                        </p>
                      </div>
                    </details>
                  </div>
                ) : (
                  <EditorField label={selected.kind === "collection" ? "分类介绍 HTML" : "正文 HTML"}>
                    <textarea
                      value={form.contentHtml}
                      onChange={(event) => setForm((current) => ({
                        ...current,
                        contentHtml: event.target.value
                      }))}
                      rows={18}
                      spellCheck={false}
                      className="w-full rounded-md border px-3 py-2 font-mono text-xs"
                    />
                  </EditorField>
                )}

              </div>
              <div className="dx-admin-settings-actions">
                <button className="dx-admin-button" type="button" disabled={!dirty} onClick={save}>保存内容</button>
                <button className="dx-admin-button is-secondary" type="button" disabled={!dirty} onClick={reset}>放弃未保存修改</button>
              </div>
            </>
          )}
        </section>
      </div>
    </>
  );
}
