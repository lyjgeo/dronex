/**
 * Removes inactive marketplace badges and retired return-policy claims from
 * customer-facing source HTML and metadata. Original large imported records
 * remain untouched; repository output is sanitized before rendering.
 */
export function stripInactiveMarketplaceContent(html: string | undefined): string {
  if (typeof html !== 'string') return '';
  return html
    .replace(/\s*<a\b(?=[^>]*\bsq-ebay\b)[\s\S]*?<\/a>\s*<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/\s*<section\b(?=[^>]*id=["']ebay-reviews["'])[\s\S]*?<\/section>/gi, '')
    .replace(/\s*<p\b[^>]*>\s*eBay\s*:[\s\S]*?<\/p>/gi, '')
    .replace(/I was a little nervous about spending this much money on eBay, but this seller made the entire process easy and reassuring\./gi, '')
    .replace(/25\+ year eBayer here\./gi, '')
    .replace(/One of the best eBay purchasing experiences so far!/gi, '')
    .replaceAll('+1 (626) 702-1560', '+86-17361220132')
    .replaceAll('16267021560', '8617361220132')
    .replaceAll('626-702-1560', '+86-17361220132')
    .replaceAll('California', 'HongKong')
    .replace(/\s*<li\b[^>]*>[\s\S]*?\b(?:Alaska|Hawaii)\b[\s\S]*?<\/li>/gi, '')
    .replace(/\s*<p\b[^>]*>[\s\S]*?\b(?:Alaska|Hawaii)\b[\s\S]*?<\/p>/gi, '')
    .replace(/\s*<h[1-6]\b[^>]*>[\s\S]*?\b(?:Alaska|Hawaii)\b[\s\S]*?<\/h[1-6]>/gi, '')
    .replace(/[^<>.!?]*\b(?:Alaska|Hawaii)\b[^<>.!?]*(?:[.!?]|$)/gi, '')
    // Remove the retired DX Shield return card, detail row and policy section.
    .replace(/\s*<a\b(?=[^>]*class=["'][^"']*\bsqsb-card\b)(?=[^>]*href=["'][^"']*sq-shield-returns)[^>]*>[\s\S]*?<\/a>/gi, '')
    .replace(/\s*<details\b(?=[^>]*id=["']sq-shield-returns["'])[^>]*>[\s\S]*?<\/details>/gi, '')
    .replace(/<h3[^>]*>\s*4\.\s*30-Day Unused Return Policy\s*<\/h3>[\s\S]*?(?=<h3[^>]*>\s*5\.\s*1-Year DX Hardware Warranty\s*<\/h3>)/gi, '')
    // Remove standalone paragraphs/list items that describe the retired offer.
    .replace(/\s*<(?:p|li)\b[^>]*>[\s\S]*?(?:30[- ]day(?:s)?[^<]{0,180}(?:unused|return)|unused[^<]{0,180}return|no restocking fee|restocking fee)[\s\S]*?<\/(?:p|li)>/gi, '')
    // Remove remaining metadata or plain-text references without disturbing unrelated coverage.
    .replace(/(?:,\s*)?(?:and\s+)?30[- ]day(?:s)?\s+(?:unused\s+)?returns?(?:\s+with\s+no\s+restocking\s+fee)?/gi, '')
    .replace(/no\s+restocking\s+fee/gi, '')
    .replace(/30[- ]day\s+unused\s+returns?/gi, '')
    .replace(/grid-template-columns:repeat\(4,minmax\(0,1fr\)\)/g, 'grid-template-columns:repeat(3,minmax(0,1fr))')
    .replace(/,\s*,/g, ',')
    .replace(/\s{2,}/g, ' ');
}
