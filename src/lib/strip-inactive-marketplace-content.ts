/**
 * Removes inactive marketplace badges, links, and references from customer-facing
 * source HTML. The original imported source records remain untouched.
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
    .replace(/\\s*<li\\b[^>]*>[\\s\\S]*?\\b(?:Alaska|Hawaii)\\b[\\s\\S]*?<\\/li>/gi, '')
    .replace(/\\s*<p\\b[^>]*>[\\s\\S]*?\\b(?:Alaska|Hawaii)\\b[\\s\\S]*?<\\/p>/gi, '')
    .replace(/\\s*<h[1-6]\\b[^>]*>[\\s\\S]*?\\b(?:Alaska|Hawaii)\\b[\\s\\S]*?<\\/h[1-6]>/gi, '')
    .replace(/\\b(?:Alaska|Hawaii)\\b[^.!?]*(?:[.!?]|$)/gi, '')
    .replace(/[^.!?]*\\b(?:Alaska|Hawaii)\\b[^.!?]*(?:[.!?]|$)/gi, '');
}
