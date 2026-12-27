'use client';

import { useEffect, useState } from 'react';
import productData from '../../../data/products/index.json';
import homeData from '../../../data/source/home.json';
import { defaultHomepageHeroSettings, type HomepageHeroSettings } from '../../lib/admin/store';
import { saveHomeSectionSource, saveHomeSource } from '../../lib/admin/source-editor-client';
import { getSupabaseClient } from '../../lib/supabase/client';
import type { Product } from '../../lib/types';
import { useAdmin } from '../admin-provider';
import { AdminPageHeader } from './ui';

const products = productData as Product[];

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

type SqKitPicksForm = { productName: string; productLinkText: string; productHref: string; buttonText: string; buttonHref: string };const emptySqKitPicksForm: SqKitPicksForm = { productName: '', productLinkText: '', productHref: '', buttonText: '', buttonHref: '' };function parseSqKitPicksHomepageHtml(html: string): SqKitPicksForm | null {  if (typeof DOMParser === 'undefined') return null;  const doc = new DOMParser().parseFromString(html, 'text/html');  const section = doc.querySelector('section#sq-kit-picks');  const detail = section?.querySelector('.sq5-strip a.sq5-detail[href]');  const strong = detail?.querySelector('strong');  const span = detail?.querySelector('span');  const contact = section?.querySelector('.sq5-strip a.sq5-contact[href]');  if (!section || !detail || !strong || !span || !contact) return null;  return { productName: strong.textContent ?? '', productLinkText: span.textContent ?? '', productHref: detail.getAttribute('href') ?? '', buttonText: contact.textContent ?? '', buttonHref: contact.getAttribute('href') ?? '' };}function buildSqKitPicksHomepageHtml(originalHtml: string, form: SqKitPicksForm): string | null {  if (typeof DOMParser === 'undefined') return null;  const doc = new DOMParser().parseFromString(originalHtml, 'text/html');  const section = doc.querySelector('section#sq-kit-picks');  const detail = section?.querySelector('.sq5-strip a.sq5-detail[href]');  const strong = detail?.querySelector('strong');  const span = detail?.querySelector('span');  const contact = section?.querySelector('.sq5-strip a.sq5-contact[href]');  if (!section || !detail || !strong || !span || !contact) return null;  strong.textContent = form.productName;  span.textContent = form.productLinkText;  detail.setAttribute('href', form.productHref);  contact.textContent = form.buttonText;  contact.setAttribute('href', form.buttonHref);  return section.outerHTML;}function parseMeetVictorHomepageHtml(html: string): { form: MeetVictorForm; hidden: boolean } | null {
  if (typeof DOMParser === 'undefined') return null;
  const parsed = new DOMParser().parseFromString(html, 'text/html');
  const section = parsed.querySelector('section#meet-jack-li');
  if (!section) return null;

  const eyebrow = section.querySelector('.sq-head .sq-eyebrow');
  const title = section.querySelector('.sq-head h2');
  const paragraphs = Array.from(section.querySelectorAll(':scope > p'));
  const button = section.querySelector(':scope > a.sq-btn');
  const link = paragraphs[1]?.querySelector('a[href]');
  if (!eyebrow || !title || paragraphs.length < 2 || !button || !link) return null;

  let before = '';
  let after = '';
  let foundLink = false;
  for (const node of Array.from(paragraphs[1].childNodes)) {
    if (node === link) {
      foundLink = true;
      continue;
    }
    if (foundLink) after += node.textContent ?? '';
    else before += node.textContent ?? '';
  }

  return {
    form: {
      eyebrow: eyebrow.textContent ?? '',
      title: title.textContent ?? '',
      intro1: paragraphs[0].textContent ?? '',
      intro2BeforeLink: before,
      linkText: link.textContent ?? '',
      linkHref: link.getAttribute('href') ?? '',
      intro2AfterLink: after,
      buttonText: button.textContent ?? '',
      buttonHref: button.getAttribute('href') ?? '',
    },
    hidden: section.getAttribute('data-dx-editor-state') === 'hidden',
  };
}

function buildMeetVictorHomepageHtml(
  originalHtml: string,
  form: MeetVictorForm,
  hidden: boolean,
): string | null {
  if (typeof DOMParser === 'undefined') return null;
  const parsed = new DOMParser().parseFromString(originalHtml, 'text/html');
  const section = parsed.querySelector('section#meet-jack-li');
  if (!section) return null;

  const eyebrow = section.querySelector('.sq-head .sq-eyebrow');
  const title = section.querySelector('.sq-head h2');
  const paragraphs = Array.from(section.querySelectorAll(':scope > p'));
  const button = section.querySelector(':scope > a.sq-btn');
  const link = paragraphs[1]?.querySelector('a[href]');
  if (!eyebrow || !title || paragraphs.length < 2 || !button || !link) return null;

  eyebrow.textContent = form.eyebrow;
  title.textContent = form.title;
  paragraphs[0].textContent = form.intro1;

  const linkClone = link.cloneNode(false) as HTMLAnchorElement;
  linkClone.textContent = form.linkText;
  linkClone.setAttribute('href', form.linkHref);
  paragraphs[1].replaceChildren(
    parsed.createTextNode(form.intro2BeforeLink),
    linkClone,
    parsed.createTextNode(form.intro2AfterLink),
  );

  button.textContent = form.buttonText;
  button.setAttribute('href', form.buttonHref);
  if (hidden) section.setAttribute('data-dx-editor-state', 'hidden');
  else section.removeAttribute('data-dx-editor-state');
  return section.outerHTML;
}



function mergeLegacyHomepageSection(homeHtml: string, sectionId: string, sectionHtml: string): string | null {
  if (!sectionHtml.trim()) return homeHtml;
  const doc = new DOMParser().parseFromString(homeHtml, 'text/html');
  const current = sectionId === 'sq-hero' ? doc.querySelector('section.sq-hero') : doc.getElementById(sectionId);
  const replacement = new DOMParser().parseFromString(sectionHtml, 'text/html').body.firstElementChild;
  if (!current || !replacement) return null;
  if (sectionId === 'sq-hero' ? !replacement.classList.contains('sq-hero') : replacement.id !== sectionId) return null;
  current.replaceWith(replacement);
  return doc.body.innerHTML;
}

function parseHomepageHeroHtml(html: string): HomepageHeroSettings | null {
  if (typeof DOMParser === 'undefined') return null;
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const hero = doc.querySelector<HTMLElement>('section.sq-hero');
  const copy = hero?.children.item(0);
  const media = hero?.children.item(1);
  if (!hero || !(copy instanceof HTMLElement) || !(media instanceof HTMLElement)) return null;

  const eyebrow = copy.querySelector<HTMLElement>('.sq-eyebrow');
  const heading = copy.querySelector<HTMLElement>('h1');
  const lead = copy.querySelector<HTMLElement>('.sq-lead');
  const actions = copy.querySelector<HTMLElement>('.sq-actions');
  const warranty = copy.querySelector<HTMLAnchorElement>('.sq-shield-hero');
  const popular = copy.querySelector<HTMLElement>('.sq-hero-popular');
  const micro = copy.querySelector<HTMLElement>('.sq-micro');
  const image = media.querySelector<HTMLImageElement>('img');
  if (!eyebrow || !heading || !lead || !actions || !warranty || !popular || !micro || !image) return null;

  const hidden = heading.querySelector<HTMLElement>('.visually-hidden');
  const visibleNodes = Array.from(heading.childNodes).filter((node) => node !== hidden);
  const breakIndex = visibleNodes.findIndex((node) => node.nodeType === Node.ELEMENT_NODE && (node as Element).tagName === 'BR');
  const titleLine1 = visibleNodes.slice(0, breakIndex < 0 ? visibleNodes.length : breakIndex).map((node) => node.textContent ?? '').join('').trim();
  const titleLine2 = breakIndex < 0 ? '' : visibleNodes.slice(breakIndex + 1).map((node) => node.textContent ?? '').join('').trim();
  const buttons = Array.from(actions.querySelectorAll<HTMLAnchorElement>('a')).slice(0, 3).map((anchor) => {
    const clone = anchor.cloneNode(true) as HTMLAnchorElement;
    clone.querySelectorAll('[aria-hidden="true"]').forEach((node) => node.remove());
    return { label: (clone.textContent ?? '').trim(), href: anchor.getAttribute('href') ?? '/' };
  });
  while (buttons.length < 3) buttons.push({ label: '', href: '/' });

  const warrantyStrong = warranty.querySelector('strong');
  const warrantyText = warranty.querySelector('span')?.textContent ?? '';
  const warrantyDescription = warrantyStrong ? warrantyText.replace(warrantyStrong.textContent ?? '', '') : warrantyText;
  const popularItems = Array.from(popular.querySelectorAll<HTMLAnchorElement>('a[href]')).map((anchor) => ({
    handle: anchor.getAttribute('href')?.split('/').filter(Boolean).at(-1) ?? '',
    label: anchor.textContent?.trim() ?? '',
    href: anchor.getAttribute('href') ?? '/',
  }));
  const microNodes = Array.from(micro.childNodes);
  const microBreak = microNodes.findIndex((node) => node.nodeType === Node.ELEMENT_NODE && (node as Element).tagName === 'BR');

  return {
    eyebrow: eyebrow.textContent ?? '',
    hiddenTitle: hidden?.textContent ?? '',
    titleLine1,
    titleLine2,
    lead: lead.textContent ?? '',
    buttons,
    warrantyTitle: warrantyStrong?.textContent ?? '',
    warrantyDescription,
    warrantyHref: warranty.getAttribute('href') ?? '/',
    popularTitle: popular.querySelector('strong')?.textContent?.trim() ?? 'Popular:',
    popularItems,
    microLine1: microNodes.slice(0, microBreak < 0 ? microNodes.length : microBreak).map((node) => node.textContent ?? '').join('').trim(),
    microLine2: microBreak < 0 ? '' : microNodes.slice(microBreak + 1).map((node) => node.textContent ?? '').join('').trim(),
    imageSrc: image.getAttribute('src') ?? '',
    imageAlt: image.getAttribute('alt') ?? '',
  };
}

function buildHomepageHeroHtml(originalHtml: string, form: HomepageHeroSettings): string | null {
  if (typeof DOMParser === 'undefined') return null;
  const doc = new DOMParser().parseFromString(originalHtml, 'text/html');
  const hero = doc.querySelector<HTMLElement>('section.sq-hero');
  const copy = hero?.children.item(0);
  const media = hero?.children.item(1);
  if (!hero || !(copy instanceof HTMLElement) || !(media instanceof HTMLElement)) return null;

  const eyebrow = copy.querySelector<HTMLElement>('.sq-eyebrow');
  const heading = copy.querySelector<HTMLElement>('h1');
  const lead = copy.querySelector<HTMLElement>('.sq-lead');
  const actions = copy.querySelector<HTMLElement>('.sq-actions');
  const warranty = copy.querySelector<HTMLAnchorElement>('.sq-shield-hero');
  const popular = copy.querySelector<HTMLElement>('.sq-hero-popular');
  const micro = copy.querySelector<HTMLElement>('.sq-micro');
  const image = media.querySelector<HTMLImageElement>('img');
  if (!eyebrow || !heading || !lead || !actions || !warranty || !popular || !micro || !image) return null;

  eyebrow.textContent = form.eyebrow;
  const hidden = heading.querySelector<HTMLElement>('.visually-hidden') ?? doc.createElement('span');
  hidden.className = 'visually-hidden';
  hidden.textContent = form.hiddenTitle;
  heading.replaceChildren(hidden, doc.createTextNode(form.titleLine1), doc.createElement('br'), doc.createTextNode(form.titleLine2));
  lead.textContent = form.lead;

  const buttons = Array.from(actions.querySelectorAll<HTMLAnchorElement>('a')).slice(0, 3);
  form.buttons.slice(0, 3).forEach((item, index) => {
    const anchor = buttons[index];
    if (!anchor) return;
    anchor.setAttribute('href', item.href);
    const textNode = Array.from(anchor.childNodes).find((node) => node.nodeType === Node.TEXT_NODE);
    if (textNode) textNode.nodeValue = `${item.label} `;
    else anchor.insertBefore(doc.createTextNode(`${item.label} `), anchor.firstChild);
  });

  warranty.setAttribute('href', form.warrantyHref);
  const warrantySpan = warranty.querySelector('span');
  if (warrantySpan) {
    const strong = warrantySpan.querySelector('strong') ?? doc.createElement('strong');
    strong.textContent = form.warrantyTitle;
    warrantySpan.replaceChildren(strong, doc.createTextNode(form.warrantyDescription));
  }

  const oldPopularLink = popular.querySelector('a[href]');
  const linkTemplate = oldPopularLink?.cloneNode(false) as HTMLAnchorElement | undefined;
  const strong = popular.querySelector('strong') ?? doc.createElement('strong');
  strong.textContent = form.popularTitle;
  const popularNodes: Node[] = [strong, doc.createTextNode(' ')];
  form.popularItems.slice(0, 8).forEach((item, index) => {
    if (index) popularNodes.push(doc.createTextNode(' | '));
    const anchor = linkTemplate?.cloneNode(false) as HTMLAnchorElement | undefined ?? doc.createElement('a');
    anchor.setAttribute('href', item.href);
    anchor.textContent = item.label;
    popularNodes.push(anchor);
  });
  popular.replaceChildren(...popularNodes);

  micro.replaceChildren(doc.createTextNode(form.microLine1), doc.createElement('br'), doc.createTextNode(form.microLine2));
  const previousImageSrc = image.getAttribute('src') ?? '';
  image.setAttribute('src', form.imageSrc);
  image.setAttribute('alt', form.imageAlt);
  if (form.imageSrc !== previousImageSrc) {
    image.removeAttribute('srcset');
    image.removeAttribute('sizes');
  }
  return hero.outerHTML;
}

export function AdminHomepage() {
  const { isLoaded, state, clearLegacyHomepage, clearLegacyHomepageMigration } = useAdmin();
  const [form, setForm] = useState<HomepageHeroSettings>(() => structuredClone(defaultHomepageHeroSettings));
  const [initialForm, setInitialForm] = useState<HomepageHeroSettings>(() => structuredClone(defaultHomepageHeroSettings));
  const [initialized, setInitialized] = useState(false);
  const [heroParseError, setHeroParseError] = useState(false);
  const [heroMigrationError, setHeroMigrationError] = useState('');
  const [meetVictorForm, setMeetVictorForm] = useState<MeetVictorForm>({ ...emptyMeetVictorForm });
  const [meetVictorInitialForm, setMeetVictorInitialForm] = useState<MeetVictorForm>({ ...emptyMeetVictorForm });
  const [meetVictorSourceHtml, setMeetVictorSourceHtml] = useState('');
  const [meetVictorHidden, setMeetVictorHidden] = useState(false);
  const [meetVictorInitialHidden, setMeetVictorInitialHidden] = useState(false);
  const [meetVictorInitialized, setMeetVictorInitialized] = useState(false);
  const [sqKitPicksForm, setSqKitPicksForm] = useState<SqKitPicksForm>({ ...emptySqKitPicksForm });
  const [sqKitPicksInitialForm, setSqKitPicksInitialForm] = useState<SqKitPicksForm>({ ...emptySqKitPicksForm });
  const [sqKitPicksSourceHtml, setSqKitPicksSourceHtml] = useState('');
  const [sqKitPicksInitialized, setSqKitPicksInitialized] = useState(false);
  const [sqKitPicksParseError, setSqKitPicksParseError] = useState(false);
  const [meetVictorParseError, setMeetVictorParseError] = useState(false);

  useEffect(() => {
    if (!isLoaded || initialized) return;
    setInitialized(true);

    const sourceForm = parseHomepageHeroHtml(homeData.contentHtml);
    if (!sourceForm) {
      setHeroParseError(true);
      return;
    }

    const legacySections = Object.entries(state.homepageSectionOverrides ?? {})
      .filter(([, override]) => typeof override.contentHtml === 'string' && override.contentHtml.trim().length > 0);
    let migratedHtml = homeData.contentHtml;

    const migratedSectionIds: string[] = [];
    for (const [sectionId, override] of legacySections) {
      const merged = mergeLegacyHomepageSection(migratedHtml, sectionId, override.contentHtml);
      if (!merged) continue;
      migratedHtml = merged;
      migratedSectionIds.push(sectionId);
    }

    // The old runtime skipped its Hero rewrite whenever a non-empty sq-hero override existed.
    // Otherwise, the saved homepage form was the visible Hero content and must be written into home.json.
    const migrateHomepageForm = Boolean(state.homepage) && !legacySections.some(([sectionId]) => sectionId === 'sq-hero');
    if (migrateHomepageForm && state.homepage) {
      const heroHtml = buildHomepageHeroHtml(migratedHtml, state.homepage);
      if (!heroHtml) {
        setHeroMigrationError('旧首页配置无法匹配当前 Hero 源码，已停止迁移，没有覆盖任何内容。');
        return;
      }
      const doc = new DOMParser().parseFromString(migratedHtml, 'text/html');
      const current = doc.querySelector('section.sq-hero');
      const replacement = new DOMParser().parseFromString(heroHtml, 'text/html').body.firstElementChild;
      if (!current || !replacement) {
        setHeroMigrationError('无法定位旧 Hero 配置对应的源码节点，已停止迁移。');
        return;
      }
      current.replaceWith(replacement);
      migratedHtml = doc.body.innerHTML;
    }

    const hasLegacyContent = migratedSectionIds.length > 0 || migrateHomepageForm;
    if (hasLegacyContent) {
      void saveHomeSource(migratedHtml)
        .then(() => clearLegacyHomepageMigration(migratedSectionIds, migrateHomepageForm || legacySections.some(([sectionId]) => sectionId === 'sq-hero')))
        .then(() => window.location.reload())
        .catch((error: unknown) => setHeroMigrationError(error instanceof Error ? error.message : '旧页面内容迁移失败。'));
      return;
    }

    setForm(sourceForm);
    setInitialForm(sourceForm);
  }, [isLoaded, initialized, state.homepage, state.homepageSectionOverrides, clearLegacyHomepageMigration]);

  useEffect(() => {
    if (!isLoaded || meetVictorInitialized) return;
    const legacy = state.homepageSectionOverrides?.['meet-jack-li']?.contentHtml ?? '';
    const sourceHtml = mergeLegacyHomepageSection(homeData.contentHtml, 'meet-jack-li', legacy);
    const parsed = sourceHtml ? parseMeetVictorHomepageHtml(sourceHtml) : null;
    if (!parsed) {
      setMeetVictorParseError(true);
      setMeetVictorInitialized(true);
      return;
    }
    setMeetVictorForm(parsed.form);
    setMeetVictorInitialForm(parsed.form);
    setMeetVictorSourceHtml(sourceHtml || homeData.contentHtml);
    setMeetVictorHidden(parsed.hidden);
    setMeetVictorInitialHidden(parsed.hidden);
    setMeetVictorInitialized(true);
  }, [isLoaded, meetVictorInitialized, state.homepageSectionOverrides]);

  useEffect(() => {
    if (!isLoaded || sqKitPicksInitialized) return;
    const legacy = state.homepageSectionOverrides?.['sq-kit-picks']?.contentHtml ?? '';
    const sourceHtml = mergeLegacyHomepageSection(homeData.contentHtml, 'sq-kit-picks', legacy);
    const parsed = sourceHtml ? parseSqKitPicksHomepageHtml(sourceHtml) : null;
    if (!parsed) {
      setSqKitPicksParseError(true);
      setSqKitPicksInitialized(true);
      return;
    }
    setSqKitPicksForm(parsed);
    setSqKitPicksInitialForm(parsed);
    setSqKitPicksSourceHtml(sourceHtml || homeData.contentHtml);
    setSqKitPicksInitialized(true);
  }, [isLoaded, sqKitPicksInitialized, state.homepageSectionOverrides]);

  if (!isLoaded) return <div className="dx-admin-loading"><span /><p>正在读取首页源码…</p></div>;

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
  const save = async () => {
    const html = buildHomepageHeroHtml(homeData.contentHtml, {
      ...form,
      buttons: form.buttons.slice(0, 3).map((item) => ({ label: item.label.trim(), href: item.href.trim() })),
      popularItems: form.popularItems.slice(0, 8).map((item) => ({ ...item, label: item.label.trim(), href: item.href.trim() })),
    });
    if (!html) {
      window.alert('无法识别首页 Hero 原始源码结构，本次没有写入任何文件。');
      return;
    }
    const doc = new DOMParser().parseFromString(homeData.contentHtml, 'text/html');
    const current = doc.querySelector('section.sq-hero');
    const replacement = new DOMParser().parseFromString(html, 'text/html').body.firstElementChild;
    if (!current || !replacement) {
      window.alert('无法定位首页 Hero 源码节点，本次没有保存。');
      return;
    }
    current.replaceWith(replacement);
    try {
      await saveHomeSectionSource('sq-hero', replacement.outerHTML);
      let registryWarning = '';
      const supabase = getSupabaseClient();
      if (supabase && form.imageSrc.trim()) {
        const { error: registryError } = await supabase.from('site_images').upsert({
          image_key: 'homepage-hero-image',
          page_path: '/',
          section_id: 'sq-hero',
          image_url: form.imageSrc.trim(),
          alt_text: form.imageAlt,
          image_role: 'hero',
        }, { onConflict: 'image_key' });
        if (registryError) registryWarning = '\\n图片登记同步失败：' + registryError.message;
      }
      if (state.homepage) await clearLegacyHomepage();
      window.alert('首页 Hero 源码已保存。' + registryWarning);
      window.location.reload();
    } catch (error) {
      window.alert(error instanceof Error ? error.message : '首页源码保存失败。');
    }
  };
  const reset = () => {
    if (window.confirm('放弃尚未保存的首页修改？已保存的源码不会被回退。')) window.location.reload();
  };
  const updateMeetVictor = (key: keyof MeetVictorForm, value: string) => {
    setMeetVictorForm((current) => ({ ...current, [key]: value }));
  };
  const saveMeetVictor = () => {
    const html = buildMeetVictorHomepageHtml(meetVictorSourceHtml || homeData.contentHtml, meetVictorForm, meetVictorHidden);
    if (!html) {
      window.alert('无法识别 Meet Victor Li 首页板块的原始结构，本次没有保存任何修改。');
      return;
    }
    const doc = new DOMParser().parseFromString(meetVictorSourceHtml || homeData.contentHtml, 'text/html');
    const current = doc.getElementById('meet-jack-li');
    const replacement = new DOMParser().parseFromString(html, 'text/html').body.firstElementChild;
    if (!current || !replacement) { window.alert('无法定位 Meet Victor Li 源码节点。'); return; }
    current.replaceWith(replacement);
    void saveHomeSectionSource('meet-jack-li', replacement.outerHTML).then(() => window.location.reload()).catch((error: unknown) => window.alert(error instanceof Error ? error.message : '源码保存失败。'));
    setMeetVictorInitialHidden(meetVictorHidden);
  };
  const toggleMeetVictorHiddenImmediately = (nextHidden: boolean) => {
    const html = buildMeetVictorHomepageHtml(
      meetVictorSourceHtml || homeData.contentHtml,
      meetVictorForm,
      nextHidden,
    );
    if (!html) {
      window.alert('无法识别 Meet Victor Li 首页板块的原始结构，本次没有更改隐藏状态。');
      return;
    }
    const doc = new DOMParser().parseFromString(meetVictorSourceHtml || homeData.contentHtml, 'text/html');
    const current = doc.getElementById('meet-jack-li');
    const replacement = new DOMParser().parseFromString(html, 'text/html').body.firstElementChild;
    if (!current || !replacement) { window.alert('无法定位 Meet Victor Li 源码节点。'); return; }
    current.replaceWith(replacement);
    void saveHomeSectionSource('meet-jack-li', replacement.outerHTML).then(() => window.location.reload()).catch((error: unknown) => window.alert(error instanceof Error ? error.message : '源码保存失败。'));
  };
  const resetMeetVictor = () => { if (window.confirm('放弃当前未保存的 Meet Victor Li 修改？')) window.location.reload(); };
  const updateSqKitPicks = (key: keyof SqKitPicksForm, value: string) => setSqKitPicksForm((current) => ({ ...current, [key]: value }));
  const saveSqKitPicks = () => {
    const sectionHtml = buildSqKitPicksHomepageHtml(sqKitPicksSourceHtml || homeData.contentHtml, sqKitPicksForm);
    if (!sectionHtml) { window.alert('无法识别 DJI Matrice 5T 联系栏结构，未保存。'); return; }
    const doc = new DOMParser().parseFromString(sqKitPicksSourceHtml || homeData.contentHtml, 'text/html');
    const current = doc.getElementById('sq-kit-picks');
    const replacement = new DOMParser().parseFromString(sectionHtml, 'text/html').body.firstElementChild;
    if (!current || !replacement) { window.alert('无法定位 DJI Matrice 5T 联系栏源码节点。'); return; }
    current.replaceWith(replacement);
    void saveHomeSectionSource('sq-kit-picks', replacement.outerHTML).then(() => window.location.reload()).catch((error: unknown) => window.alert(error instanceof Error ? error.message : '源码保存失败。'));
  };
  const resetSqKitPicks = () => { if (window.confirm('放弃当前未保存的 DJI Matrice 5T 联系栏修改？')) window.location.reload(); };  const field = (label: string, value: string, onChange: (value: string) => void, maxLength = 500) => (
    <label className="dx-admin-field"><span>{label}</span><input value={value} onChange={(event) => onChange(event.target.value)} maxLength={maxLength} /></label>
  );
  const dirty = JSON.stringify(form) !== JSON.stringify(initialForm);
  const meetVictorDirty = JSON.stringify(meetVictorForm) !== JSON.stringify(meetVictorInitialForm)
    || meetVictorHidden !== meetVictorInitialHidden;

  return (
    <>
      <AdminPageHeader
        eyebrow="首页内容管理"
        title="首页装修"
        description="直接编辑首页源码中的主视觉、Popular 商品、仓库说明及相关内容；保存会修改对应源码文件。"
        actions={<button className="dx-admin-button" type="button" disabled={!dirty || heroParseError} onClick={save}>保存首页装修</button>}
      />
      <div className="dx-admin-save-status" role="note">保存只更新当前编辑的首页模块，不会覆盖其他模块：本机开发环境写入本地源码并自动备份；线上环境提交对应源码文件到 GitHub。</div>

      <section className="dx-admin-card dx-admin-form-card" data-meet-victor-homepage-editor="true">
        <div className="dx-admin-card__header">
          <div><h2>Meet Victor Li（首页板块）</h2><p>编辑首页 Meet Victor Li 板块的文案、链接，或隐藏/恢复整个板块。</p></div>
        </div>
        {meetVictorParseError ? (
          <div className="dx-admin__storage-error" role="alert">无法读取首页 Meet Victor Li 板块的原始结构，未启用编辑，避免覆盖现有内容。</div>
        ) : (
          <>
            <div className="dx-admin-field" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 14, cursor: 'default' }}>
              <span>隐藏整个 Meet Victor Li 板块</span>
              <button
                type="button"
                role="switch"
                aria-checked={meetVictorHidden}
                aria-label="隐藏整个 Meet Victor Li 板块"
                onClick={() => toggleMeetVictorHiddenImmediately(!meetVictorHidden)}
                style={{
                  width: 54,
                  minWidth: 54,
                  height: 30,
                  padding: 3,
                  border: '1px solid var(--dx-admin-border, #cbd5e1)',
                  borderRadius: 999,
                  background: meetVictorHidden ? '#2563eb' : '#94a3b8',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: meetVictorHidden ? 'flex-end' : 'flex-start',
                  cursor: 'pointer',
                  transition: 'background 160ms ease',
                }}
              >
                <span style={{ width: 22, height: 22, borderRadius: '50%', background: '#fff', display: 'block', boxShadow: '0 1px 3px rgba(0,0,0,.22)' }} />
              </button>
              <span role="status" aria-live="polite" style={{ minWidth: 150, fontSize: 13, color: 'var(--dx-admin-muted, #64748b)' }}>
                {meetVictorHidden ? '已隐藏 · 自动保存' : '已显示 · 自动保存'}
              </span>
            </div>
            <div className="dx-admin-settings-fields">
              {field('眉题', meetVictorForm.eyebrow, (v) => updateMeetVictor('eyebrow', v), 180)}
              {field('标题', meetVictorForm.title, (v) => updateMeetVictor('title', v), 240)}
              {field('第一段介绍', meetVictorForm.intro1, (v) => updateMeetVictor('intro1', v), 1000)}
              {field('第二段：链接前文字', meetVictorForm.intro2BeforeLink, (v) => updateMeetVictor('intro2BeforeLink', v), 1000)}
              {field('第二段：链接文字', meetVictorForm.linkText, (v) => updateMeetVictor('linkText', v), 240)}
              {field('第二段：链接地址', meetVictorForm.linkHref, (v) => updateMeetVictor('linkHref', v), 1000)}
              {field('第二段：链接后文字', meetVictorForm.intro2AfterLink, (v) => updateMeetVictor('intro2AfterLink', v), 1000)}
              {field('按钮文字', meetVictorForm.buttonText, (v) => updateMeetVictor('buttonText', v), 180)}
              {field('按钮链接地址', meetVictorForm.buttonHref, (v) => updateMeetVictor('buttonHref', v), 1000)}
            </div>
            <div className="dx-admin-settings-actions">
              <button className="dx-admin-button" type="button" disabled={!meetVictorDirty} onClick={saveMeetVictor}>保存 Meet Victor Li 板块</button>
              <button className="dx-admin-button is-secondary" type="button" onClick={resetMeetVictor}>放弃未保存修改</button>
            </div>
          </>
        )}
      </section>
      <section className='dx-admin-card dx-admin-form-card' data-sq-kit-picks-editor='true'>        <div className='dx-admin-card__header'><div><h2>DJI Matrice 5T 联系栏</h2><p>单独编辑产品详情链接和 WhatsApp 联系按钮。</p></div></div>        {sqKitPicksParseError ? <div className='dx-admin__storage-error' role='alert'>无法读取 DJI Matrice 5T 联系栏原始结构，未启用编辑。</div> : <>          <div className='dx-admin-settings-fields'>            {field('产品名称', sqKitPicksForm.productName, v => updateSqKitPicks('productName', v), 240)}            {field('产品链接文字', sqKitPicksForm.productLinkText, v => updateSqKitPicks('productLinkText', v), 300)}            {field('产品链接地址', sqKitPicksForm.productHref, v => updateSqKitPicks('productHref', v), 2000)}            {field('WhatsApp 按钮文字', sqKitPicksForm.buttonText, v => updateSqKitPicks('buttonText', v), 180)}            {field('WhatsApp 完整链接（号码及预填消息）', sqKitPicksForm.buttonHref, v => updateSqKitPicks('buttonHref', v), 2000)}          </div>          <div className='dx-admin-settings-actions'>            <button className='dx-admin-button' type='button' disabled={JSON.stringify(sqKitPicksForm) === JSON.stringify(sqKitPicksInitialForm)} onClick={saveSqKitPicks}>保存 DJI Matrice 5T 联系栏</button>            <button className='dx-admin-button is-secondary' type='button' onClick={resetSqKitPicks}>放弃未保存修改</button>          </div>        </>}      </section>
      {heroParseError ? <div className="dx-admin__storage-error" role="alert">无法从首页真实源码读取 Hero 内容，编辑已停止，避免生成另一份覆盖配置。</div> : null}
      {heroMigrationError ? <div className="dx-admin__storage-error" role="alert">旧首页内容迁移失败：{heroMigrationError}</div> : null}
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
        <div className="dx-admin-card__header"><div><h2>Popular 热门商品</h2><p>标题、每个商品的展示文字及跳转地址均直接写入首页源码。最多 8 项。</p></div></div>
        <div className="dx-admin-settings-fields">
          {field('Popular 标题', form.popularTitle, (v) => update('popularTitle', v), 120)}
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
        <button className="dx-admin-button" type="button" disabled={!dirty || heroParseError} onClick={save}>保存首页装修</button>
        <button className="dx-admin-button is-secondary" type="button" onClick={reset}>放弃未保存修改</button>
        <a className="dx-admin-button is-secondary" href="/" target="_blank" rel="noreferrer">打开前台预览</a>
      </div>
    </>
  );
}
