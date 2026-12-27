const FULL_NAME_PATTERN = /jack(?:\s|%20|\+|&nbsp;|&#160;|&#x20;)+li/gi;
const BRAND_PATTERN = /sq(?:\s|%20|\+|&nbsp;|&#160;|&#x20;)+drones/gi;
const CONTACT_EMAIL_PATTERN = /(?:jackli|victorli)@skyquestuav\.com/gi;

/** Apply user-requested visible branding without renaming legacy route slugs. */
export function replaceBrandText(value) {
  return value
    .replace(FULL_NAME_PATTERN, 'Victor Li')
    .replace(/lijack/gi, 'Victor Li')
    .replace(/jackli/gi, 'victorli')
    .replace(/Jack|JACK/g, 'Victor')
    .replace(BRAND_PATTERN, 'DRONEX')
    .replace(CONTACT_EMAIL_PATTERN, 'sales@dronexchina.com')
    .replace(
      /DRONEX is a brand of SkyQuest UAV Tech Inc\., a U\.S\. company based in Chino Hills, California\./gi,
      'Dronex China based in Hong Kong.',
    )
    .replace(/a U\.S\. company based in Chino Hills, California/gi, 'Dronex China based in Hong Kong')
    .replace(
      /Sold by <strong>SkyQuest UAV Tech Inc\.<\/strong>, a U\.S\. company/gi,
      'Sold by <strong>DRONEX</strong> · Dronex China based in Hong Kong',
    )
    .replace(
      /Location:\s*Chino Hills, California(?:,\s*USA)?/gi,
      'Location: Dronex China based in Hong Kong',
    )
    .replace(
      /(<br\s*\/?>\s*)Chino Hills, California(?:,\s*(?:USA|United States))?/gi,
      '$1Dronex China based in Hong Kong',
    )
    .replace(/·\s*Chino Hills, California/g, '· Dronex China based in Hong Kong')
    .replace(/,\s*Chino Hills, California, United States/g, ', Dronex China based in Hong Kong')
    .replace(/\bSQ\b/g, 'DX');
}

export function applyBranding(value) {
  if (typeof value === 'string') return replaceBrandText(value);
  if (Array.isArray(value)) return value.map(applyBranding);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, applyBranding(item)]));
  }
  return value;
}

export function replaceFooterBranding(value) {
  return value.replace(/\s*\(by SkyQuest UAV Tech Inc\.\)/gi, '');
}

export function replaceHeaderLogo(value) {
  const logo = '<img src="/dronex-logo.webp" alt="DRONEX - Home" width="72" height="72" class="header-logo__image dronex-header-logo" style="--header-logo-image-width:72px;--header-logo-image-width-mobile:56px;--header-logo-image-height:72px;--header-logo-image-height-mobile:56px;">';
  const withInitialMenuMode = value.replace(
    /<header-component\b(?![^>]*\bdata-menu-style=)/,
    '<header-component data-menu-style="menu"',
  );
  return withInitialMenuMode.replace(/<img\b(?=[^>]*class="header-logo__image")[^>]*>/g, logo);
}
