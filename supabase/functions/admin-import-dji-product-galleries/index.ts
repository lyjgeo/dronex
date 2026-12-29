import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

type JsonObject = Record<string, unknown>;
type SupabaseClient = ReturnType<typeof createClient>;

type ImageProcessResult = {
  image: number;
  attempt_no: number;
  source_url: string;
  path: string | null;
  bytes: number | null;
  content_type: string | null;
  http_status: number | null;
  status: "uploaded" | "failed";
  stage: string;
  error?: JsonObject;
  audit_log_error?: JsonObject;
  audit_persisted: boolean;
};

function errorInfo(error: unknown): JsonObject {
  if (error instanceof Error) {
    const value = error as Error & { code?: string; status?: number; details?: unknown; hint?: unknown };
    return {
      name: value.name,
      message: value.message,
      ...(value.code ? { code: value.code } : {}),
      ...(value.status ? { status: value.status } : {}),
      ...(value.details ? { details: value.details } : {}),
      ...(value.hint ? { hint: value.hint } : {}),
    };
  }
  if (typeof error === "object" && error !== null) return Object.fromEntries(Object.entries(error));
  return { message: String(error) };
}

function errorCode(info: JsonObject): string {
  if (typeof info.code === "string") return info.code;
  if (typeof info.status === "number") return "HTTP_" + info.status;
  return "IMPORT_ERROR";
}

function asText(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function productSourceCandidates(product: { name: string; slug: string }): string[] {
  const name = String(product.name || "");
  const slug = String(product.slug || "").trim();
  const agrasMatch = name.match(/\b(T100|T70P|T55|T50|T25P|T25)\b/i);
  if (agrasMatch) return ["https://ag.dji.com/" + agrasMatch[1].toLowerCase()];
  const explicitSourceUrls: Record<string, string[]> = {
    "dji-acc-air-3-charging-hub": [
      "https://store.dji.com/uk/product/dji-air-3-battery-charging-hub?set_region=GB",
    ],
    "dji-air-3s-aircraft-propellers": [
      "https://store.dji.com/uk/product/dji-air-3-low-noise-propellers?set_region=GB",
    ],
    "dji-air-3s-nd-filter-set-nd8-32-128": [
      "https://store.dji.com/sg/product/dji-air-3s-nd-filters-set?set_region=SG&vid=173631",
    ],
    "dji-acc-air-3s-rc-n3-controller": [
      "https://store.dji.com/uk/product/dji-rc-n3-remote-controller?set_region=GB",
    ],
    "dji-acc-air-3s-battery": [
      "https://app-store.dji.com/uk/product/dji-air-3s-intelligent-flight-battery",
    ],
    "dji-al1-spotlight-matrice-4d": [
      "https://store.dji.com/ca/product/dji-al1-spotlight",
    ],
    "dji-ap100-parachute": [
      "https://enterprise.dji.com/ap100-parachute",
    ],
    "dji-as1-speaker-matrice-4d": [
      "https://store.dji.com/ch/product/dji-as1-speaker",
    ],
    "dji-acc-avata-2-battery": [
      "https://app-store.dji.com/product/dji-avata-2-intelligent-flight-battery",
    ],
    "dji-avata-2-nd-filter-set-nd8-16-32": [
      "https://app-store.dji.com/product/dji-avata-2-nd-filters-set-8-32",
    ],
    "dji-avata-2-spare-propellers-pair": [
      "https://store.dji.com/uk/product/dji-avata-2-propellers?vid=164931&set_region=GB",
    ],
    "dji-acc-avata-2-charging-hub": [
      "https://store.dji.com/uk/product/dji-avata-2-two-way-charging-hub?vid=164931&set_region=GB",
    ],
    "dji-avata-360": [
      "https://store.dji.com/ca/product/dji-avata-360?set_region=CA",
    ],
    "dji-avata-360-charging-hub": [
      "https://store.dji.com/uk/product/dji-avata-360-charging-hub?set_region=GB",
    ],
    "dji-avata-360-intelligent-flight-battery": [
      "https://store.dji.com/ca/product/dji-avata-360-intelligent-flight-battery?set_region=CA",
    ],
    "dji-bs100-intelligent-battery-station": [
      "https://store.dji.com/nl/product/bs100-intelligent-battery-station?set_region=NL",
    ],
    "dji-bs65-intelligent-battery-station": [
      "https://store.dji.com/uk/product/bs65-intelligent-battery-station?vid=141081&set_region=GB",
    ],
    "dji-cellular-dongle-2": [
      "https://store.dji.com/lt/product/dji-cellular-2?set_region=LT",
    ],
  };;
  if (explicitSourceUrls[slug]) return explicitSourceUrls[slug];
  const explicitAliases: Record<string, string> = {
    "dji-air-3s-65w-car-charger": "dji-65w-car-charger",
    "dji-acc-65w-portable-charger": "dji-65w-portable-charger",
    "dji-air-3-nd-filter-set-nd8-16-32-64": "dji-air-3-nd-filters-set-8-64",
  };
  const slugs = [explicitAliases[slug] || slug];
  if (!explicitAliases[slug] && slug.startsWith("dji-acc-")) slugs.push(slug.replace(/^dji-acc-/, "dji-"));
  const candidates: string[] = [];
  for (const value of slugs) {
    if (!value) continue;
    candidates.push("https://app-store.dji.com/product/" + encodeURIComponent(value));
    candidates.push("https://store.dji.com/product/" + encodeURIComponent(value));
  }
  return [...new Set(candidates)];
}

function extractDjiImageUrls(html: string): string[] {
  const normalized = html.replaceAll("\\/", "/").replaceAll("&amp;", "&");
  const matches = normalized.match(/(?:https?:)?\/\/[^"'\s<>]+/gi) || [];
  const urls: string[] = [];
  for (const match of matches) {
    const raw = match.startsWith("//") ? "https:" + match : match;
    try {
      const parsed = new URL(raw.replace(/[),;]+$/, ""));
      const host = parsed.hostname.toLowerCase();
      const trustedHost = /(^|\.)(djiits\.com|djicdn\.com|dji\.com)$/.test(host)
        && host !== "store.dji.com" && host !== "us.store.dji.com";
      const path = parsed.pathname.toLowerCase();
      const width = Number(parsed.searchParams.get("width") || 0);
      if (!trustedHost || !/\.(jpe?g|png|webp|avif)$/i.test(path)) continue;
      if (/favicon|logo|icon|avatar|placeholder|sprite/.test(path)) continue;
      if (width > 0 && width < 300) continue;
      urls.push(parsed.toString());
    } catch { /* Ignore malformed and non-image assets. */ }
  }
  return [...new Set(urls)].slice(0, 10);
}

function regionalSourceCandidates(candidates: string[]): string[] {
  const expanded = [...candidates];
  const regions = [
    { path: "uk", code: "GB" },
    { path: "ca", code: "CA" },
    { path: "sg", code: "SG" },
    { path: "nl", code: "NL" },
    { path: "de", code: "DE" },
    { path: "au", code: "AU" },
  ];
  for (const candidate of candidates) {
    try {
      const url = new URL(candidate);
      if ((url.hostname === "store.dji.com" || url.hostname === "app-store.dji.com")
        && /^\/(?:[a-z]{2}\/)?product\//.test(url.pathname)) {
        const productPath = url.pathname.replace(/^\/[a-z]{2}(?=\/product\/)/, "");
        for (const region of regions) {
          const regional = new URL(url.toString());
          regional.hostname = "store.dji.com";
          regional.pathname = "/" + region.path + productPath;
          regional.searchParams.set("set_region", region.code);
          expanded.push(regional.toString());
        }
      }
    } catch { /* Ignore malformed source candidates. */ }
  }
  return [...new Set(expanded)].slice(0, 14);
}


function isOfficialDjiHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return host === "dji.com" || host.endsWith(".dji.com") || host === "djicdn.com" || host.endsWith(".djicdn.com") || host === "djiits.com" || host.endsWith(".djiits.com");
}

function decodeHtmlText(value: string): string {
  return value
    .replace(/&amp;/gi, "&").replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'").replace(/&nbsp;/gi, " ")
    .replace(/&lt;/gi, "<").replace(/&gt;/gi, ">")
    .replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(Number(n)));
}

function parseOfficialAnchors(html: string, baseUrl: string): Array<{ url: string; text: string }> {
  const output: Array<{ url: string; text: string }> = [];
  const pattern = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(html)) !== null) {
    const href = match[1].match(/\bhref\s*=\s*["']([^"']+)["']/i)?.[1];
    if (!href) continue;
    const label = decodeHtmlText(match[2].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim());
    try {
      const url = new URL(href.replaceAll("\\/", "/").replaceAll("&amp;", "&"), baseUrl);
      if (url.protocol !== "https:" || !isOfficialDjiHost(url.hostname)) continue;
      url.hash = "";
      output.push({ url: url.toString(), text: label });
    } catch { /* Ignore malformed links. */ }
  }
  return output;
}

function sourceIdentityTokens(productName: string): string[] {
  const stop = new Set(["dji", "the", "for", "with", "and", "series", "buy", "official", "store", "intelligent", "flight", "station", "set"]);
  return (productName.toLowerCase().match(/[a-z0-9]+/g) || []).filter((token) => !stop.has(token));
}

function sourceTitleMatchesProduct(productName: string, sourceTitle: string, productSlug = ""): boolean {
  // Do not confuse an aircraft/device with an accessory bundle, care plan, or renewed offer
  // whose title happens to repeat the device model.
  const normalizedProductName = productName.toLowerCase();
  const normalizedSourceTitle = sourceTitle.toLowerCase();
  if (!/\bcare\b/.test(normalizedProductName) && /\bcare\b/.test(normalizedSourceTitle)) return false;
  if (!/\bcombo\b/.test(normalizedProductName) && /\bcombo\b/.test(normalizedSourceTitle)) return false;
  if (!/\b(refurbished|renewed)\b/.test(normalizedProductName) && /\b(refurbished|renewed)\b/.test(normalizedSourceTitle)) return false;
  if (!/\bworry[- ]free\b/.test(normalizedProductName) && /\bworry[- ]free\b/.test(normalizedSourceTitle)) return false;

  const exactTitleAliases: Record<string, string[]> = {
    "dji-al1-spotlight-matrice-4d": ["dji al1 spotlight"],
    "dji-as1-speaker-matrice-4d": ["dji as1 speaker"],
    "dji-csm-radar-matrice-350": ["dji csm radar", "csm radar"],
  };
  const normalizedTitle = sourceTitle.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  if ((exactTitleAliases[productSlug] || []).includes(normalizedTitle)) return true;

  const tokens = sourceIdentityTokens(productName);
  const titleTokens = new Set(sourceTitle.toLowerCase().match(/[a-z0-9]+/g) || []);
  if (!tokens.length) return false;

  // Numeric model identifiers and well-known DJI model abbreviations must all match.
  const modelTokens = tokens.filter((token) => /\d/.test(token) || ["csm", "rtk", "psdk", "ag"].includes(token));
  if (modelTokens.some((token) => !titleTokens.has(token))) return false;

  const meaningful = tokens.filter((token) => token.length >= 3 || modelTokens.includes(token));
  const matched = meaningful.filter((token) => titleTokens.has(token)).length;
  const required = Math.max(2, Math.ceil(meaningful.length * 0.7));
  return matched >= Math.min(required, meaningful.length);
}

function officialDirectorySeeds(product: { name: string; slug: string }): string[] {
  const name = product.name.toLowerCase();
  const seeds = [
    "https://www.dji.com/products",
    "https://www.dji.com/products/drones",
  ];
  if (/matrice|dock|zenmuse|d-rtk|rtk|flycart|manifold|csm|bs\d|db\d|c\d{4,}|ap100|enterprise/.test(name)) {
    seeds.push("https://www.dji.com/products/enterprise", "https://enterprise.dji.com/");
  }
  if (/agras|ag\b|agriculture|t\d{2,3}\b/.test(name)) seeds.push("https://ag.dji.com/");
  if (/ronin|inspire|cinema|professional/.test(name)) seeds.push("https://pro.dji.com/");
  if (/air|avata|flip|lito|mini|mavic|propeller|filter|charger|battery|remote|controller|mic|osmo/.test(name)) {
    seeds.push("https://store.dji.com/collections/all", "https://us.store.dji.com/collections/all");
  }
  return [...new Set(seeds)];
}

async function discoverOfficialDirectoryCandidates(product: { name: string; slug: string }): Promise<{ urls: string[]; attempts: Array<Record<string, unknown>> }> {
  // Search endpoints are excluded: DJI robots.txt disallows /search paths.
  const seeds = officialDirectorySeeds(product);
  const attempts: Array<Record<string, unknown>> = [];
  const links: Array<{ url: string; text: string }> = [];
  const responses = await Promise.all(seeds.map(async (seed) => {
    try {
      const response = await fetch(seed, {
        headers: { "Accept": "text/html,application/xhtml+xml", "User-Agent": "Mozilla/5.0 (compatible; DRONEXSourceDiscovery/1.0)" },
        redirect: "follow",
        signal: AbortSignal.timeout(6500),
      });
      if (!response.ok) {
        attempts.push({ url: seed, final_url: response.url, status: response.status });
        return;
      }
      const html = await response.text();
      attempts.push({ url: seed, final_url: response.url, status: response.status, html_bytes: new TextEncoder().encode(html).length });
      links.push(...parseOfficialAnchors(html, response.url));
    } catch (error) {
      attempts.push({ url: seed, status: "FETCH_ERROR", error: errorInfo(error) });
    }
  }));
  void responses;

  const ranked = links.map((link) => {
    const text = link.text + " " + new URL(link.url).pathname.replace(/[-_/]+/g, " ");
    const matched = sourceTitleMatchesProduct(product.name, text, product.slug);
    const path = new URL(link.url).pathname.toLowerCase();
    const productPath = /\/(product|products|[a-z0-9-]+)(\/|$)/.test(path)
      && !/\/(search|collections|list|category|support|news|blog|downloads?)(\/|$)/.test(path);
    return { ...link, matched, productPath };
  }).filter((item) => item.matched && item.productPath)
    .sort((a, b) => Number(b.productPath) - Number(a.productPath));
  return { urls: [...new Set(ranked.map((item) => item.url))].slice(0, 20), attempts };
}

async function findIndexedOfficialUrls(supabase: SupabaseClient, product: { name: string; slug: string }): Promise<string[]> {
  const parts = product.slug.toLowerCase().replace(/^dji-/, "").split("-").filter(Boolean);
  const phrases = new Set<string>();
  if (parts.length) phrases.add(parts.join("-"));
  // Search contiguous model/name fragments first. This prioritizes exact model identifiers
  // before broad tokens such as "rtk", "350", or "ag".
  for (let size = Math.min(5, parts.length); size >= 2; size--) {
    for (let start = 0; start + size <= parts.length; start++) {
      const phrase = parts.slice(start, start + size).join("-");
      if (phrase.length >= 5) phrases.add(phrase);
    }
  }
  const modelTokens = parts.filter((token) =>
    (/\d/.test(token) && token.length > 1) || ["csm", "rtk", "psdk", "ag"].includes(token)
  );
  const searchTerms = [
    ...phrases,
    ...modelTokens,
  ].slice(0, 24);

  const found: string[] = [];
  for (const term of searchTerms) {
    const { data, error } = await supabase.from("dji_official_source_index")
      .select("url,path").ilike("path", "%" + term + "%").limit(100);
    if (error) {
      if (String(error.code || "") === "42P01") return [];
      console.error("DJI official source index lookup failed", errorInfo(error));
      continue;
    }
    for (const row of data || []) {
      const url = String(row.url || "");
      try {
        const parsed = new URL(url);
        const path = parsed.pathname.toLowerCase();
        if (parsed.protocol === "https:" && isOfficialDjiHost(parsed.hostname)
          && !/(?:^|\/)(?:specs?|faq|downloads?|support|news|newsroom|blog|videos?|tutorials?|media|whitepaper|ecosystem|story|stories|solutions|case-studies)(?:\/|$)/i.test(path)) {
          found.push(url);
        }
      } catch { /* Ignore invalid indexed URLs. */ }
    }
  }
  // Rank indexed paths by how closely their product URL matches the complete
  // product name/slug. Sitemap order and broad terms such as "charging" or "rtk"
  // are not reliable relevance signals and can otherwise crowd out exact pages.
  const nameTokens = sourceIdentityTokens(product.name);
  const allTokens = [...new Set([...nameTokens, ...parts.filter((token) => token !== "acc")])];
  const modelTokensForRanking = allTokens.filter((token) =>
    /\d/.test(token) || ["csm", "rtk", "psdk", "ag"].includes(token)
  );
  const byCanonicalPath = new Map<string, { url: string; score: number; regionRank: number }>();
  for (const url of new Set(found)) {
    try {
      const parsed = new URL(url);
      const path = parsed.pathname.toLowerCase();
      const pathTokens = new Set(path.match(/[a-z0-9]+/g) || []);
      const modelMatches = modelTokensForRanking.filter((token) => pathTokens.has(token)).length;
      const nameMatches = nameTokens.filter((token) => pathTokens.has(token)).length;
      const isProductPath = /\/product\//.test(path);
      const score = modelMatches * 100 + nameMatches * 10 + (isProductPath ? 25 : 0);
      const localePath = path.replace(/^\/[a-z]{2}(?:-[a-z]{2})?(?=\/)/, "");
      const regionRank = /^\/uk\//.test(path) ? 12
        : /^\/sg\//.test(path) ? 11
        : /^\/ca\//.test(path) ? 10
        : /^\/nl\//.test(path) ? 9
        : /^\/de\//.test(path) ? 8
        : /^\/au\//.test(path) ? 7
        : /^\/hk-en\//.test(path) ? 6
        : /^\/hk\//.test(path) ? 5
        : 4;
      const previous = byCanonicalPath.get(localePath);
      if (!previous || score > previous.score || (score === previous.score && regionRank > previous.regionRank)) {
        byCanonicalPath.set(localePath, { url, score, regionRank });
      }
    } catch { /* Ignore malformed indexed URLs. */ }
  }
  return [...byCanonicalPath.values()]
    .sort((a, b) => b.score - a.score || b.regionRank - a.regionRank || a.url.localeCompare(b.url))
    .map((item) => item.url)
    .slice(0, 120);
}

async function runOfficialSitemapWorker(supabase: SupabaseClient): Promise<Record<string, unknown>> {
  const roots = [
    "https://www.dji.com/robots.txt",
    "https://enterprise.dji.com/robots.txt",
    "https://ag.dji.com/robots.txt",
    "https://store.dji.com/robots.txt",
    "https://us.store.dji.com/robots.txt",
    "https://app-store.dji.com/robots.txt",
    "https://pro.dji.com/robots.txt",
  ];
  const { data: existingJobs, error: jobsReadError } = await supabase
    .from("dji_official_sitemap_jobs").select("sitemap_url").limit(1);
  if (jobsReadError) return { ok: false, error: "Sitemap index migration 006 is not installed.", detail: errorInfo(jobsReadError) };

  const staleLease = new Date(Date.now() - 10 * 60 * 1000).toISOString();
  await supabase.from("dji_official_sitemap_jobs").update({
    status: "failed", started_at: null, finished_at: new Date().toISOString(),
    last_error: { code: "SITEMAP_WORKER_LEASE_EXPIRED", message: "The sitemap worker lease expired after three attempts." },
  }).eq("status", "running").gte("attempts", 3).lt("started_at", staleLease);
  await supabase.from("dji_official_sitemap_jobs").update({
    status: "queued", started_at: null,
    last_error: { code: "SITEMAP_WORKER_LEASE_EXPIRED", message: "The interrupted sitemap job was returned to the queue." },
  }).eq("status", "running").lt("attempts", 3).lt("started_at", staleLease);

  if (!existingJobs?.length) {
    const discoveredSitemaps = new Set<string>(["https://www.dji.com/sitemap.xml"]);
    await Promise.all(roots.map(async (root) => {
      try {
        const response = await fetch(root, { headers: { "User-Agent": "Mozilla/5.0 (compatible; DRONEXSourceDiscovery/1.0)" }, signal: AbortSignal.timeout(5000) });
        if (!response.ok) return;
        const body = await response.text();
        for (const line of body.split(/\r?\n/)) {
          const match = line.match(/^\s*Sitemap:\s*(https:\/\/\S+)/i);
          if (match) discoveredSitemaps.add(match[1].trim());
        }
      } catch { /* Other DJI subdomains may not publish robots.txt. */ }
    }));
    const rows = [...discoveredSitemaps].map((sitemap_url) => ({ sitemap_url, status: "queued" }));
    const { error } = await supabase.from("dji_official_sitemap_jobs").upsert(rows, { onConflict: "sitemap_url", ignoreDuplicates: true });
    if (error) return { ok: false, error: "Unable to queue DJI official sitemaps.", detail: errorInfo(error) };
  }

  const { data: jobs, error: claimError } = await supabase.from("dji_official_sitemap_jobs")
    .select("sitemap_url,attempts").eq("status", "queued").order("created_at", { ascending: true }).limit(4);
  if (claimError) return { ok: false, error: "Unable to read sitemap jobs.", detail: errorInfo(claimError) };
  if (!jobs?.length) {
    const [{ count: indexedCount }, { count: completedCount }, { count: queuedCount }] = await Promise.all([
      supabase.from("dji_official_source_index").select("url", { count: "exact", head: true }),
      supabase.from("dji_official_sitemap_jobs").select("sitemap_url", { count: "exact", head: true }).eq("status", "completed"),
      supabase.from("dji_official_sitemap_jobs").select("sitemap_url", { count: "exact", head: true }).eq("status", "queued"),
    ]);
    return { ok: true, processed: 0, indexed_urls: indexedCount || 0, completed_sitemaps: completedCount || 0, queued_sitemaps: queuedCount || 0, message: "No queued official sitemap jobs." };
  }

  const results: Array<Record<string, unknown>> = [];
  await Promise.all(jobs.map(async (job: Record<string, unknown>) => {
    const sitemapUrl = String(job.sitemap_url);
    await supabase.from("dji_official_sitemap_jobs").update({
      status: "running", attempts: Number(job.attempts || 0) + 1, started_at: new Date().toISOString(),
    }).eq("sitemap_url", sitemapUrl);
    try {
      const response = await fetch(sitemapUrl, {
        headers: { "Accept": "application/xml,text/xml,*/*", "User-Agent": "Mozilla/5.0 (compatible; DRONEXSourceDiscovery/1.0)" },
        redirect: "follow",
        signal: AbortSignal.timeout(18000),
      });
      if (!response.ok) throw new Error("Sitemap HTTP " + response.status);
      let bytes = new Uint8Array(await response.arrayBuffer());
      if (bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b) {
        const gzipBuffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
        const stream = new Blob([gzipBuffer]).stream().pipeThrough(new DecompressionStream("gzip"));
        bytes = new Uint8Array(await new Response(stream).arrayBuffer());
      }
      const xml = new TextDecoder().decode(bytes);
      const locs = [...xml.matchAll(/<loc>\s*([\s\S]*?)\s*<\/loc>/gi)].map((m) => decodeHtmlText(m[1].trim()));
      const childSitemaps: string[] = [];
      const pageRows: Array<{ url: string; sitemap_url: string; host: string; path: string }> = [];
      for (const loc of locs) {
        try {
          const parsed = new URL(loc);
          if (parsed.protocol !== "https:" || !isOfficialDjiHost(parsed.hostname)) continue;
          if (/\.xml(?:\.gz)?(?:$|\?)/i.test(parsed.pathname)) {
            childSitemaps.push(parsed.toString());
          } else {
            parsed.hash = "";
            pageRows.push({ url: parsed.toString(), sitemap_url: sitemapUrl, host: parsed.hostname, path: parsed.pathname.toLowerCase() });
          }
        } catch { /* Ignore malformed sitemap locations. */ }
      }
      for (let offset = 0; offset < pageRows.length; offset += 500) {
        const { error } = await supabase.from("dji_official_source_index").upsert(pageRows.slice(offset, offset + 500), { onConflict: "url", ignoreDuplicates: true });
        if (error) throw error;
      }
      if (childSitemaps.length) {
        const childRows = [...new Set(childSitemaps)].map((sitemap_url) => ({ sitemap_url, status: "queued" }));
        const { error } = await supabase.from("dji_official_sitemap_jobs").upsert(childRows, { onConflict: "sitemap_url", ignoreDuplicates: true });
        if (error) throw error;
      }
      await supabase.from("dji_official_sitemap_jobs").update({
        status: "completed", finished_at: new Date().toISOString(), last_error: {},
      }).eq("sitemap_url", sitemapUrl);
      results.push({ sitemap_url: sitemapUrl, status: "completed", page_urls: pageRows.length, child_sitemaps: childSitemaps.length });
    } catch (error) {
      const info = errorInfo(error);
      await supabase.from("dji_official_sitemap_jobs").update({
        status: Number(job.attempts || 0) + 1 >= 3 ? "failed" : "queued",
        last_error: info, finished_at: new Date().toISOString(),
      }).eq("sitemap_url", sitemapUrl);
      results.push({ sitemap_url: sitemapUrl, status: "failed", error: info });
    }
  }));

  const [{ count: indexedCount }, { count: queuedCount }, { count: completedCount }, { count: failedCount }] = await Promise.all([
    supabase.from("dji_official_source_index").select("url", { count: "exact", head: true }),
    supabase.from("dji_official_sitemap_jobs").select("sitemap_url", { count: "exact", head: true }).eq("status", "queued"),
    supabase.from("dji_official_sitemap_jobs").select("sitemap_url", { count: "exact", head: true }).eq("status", "completed"),
    supabase.from("dji_official_sitemap_jobs").select("sitemap_url", { count: "exact", head: true }).eq("status", "failed"),
  ]);
  return { ok: true, processed: results.length, results, indexed_urls: indexedCount || 0, queued_sitemaps: queuedCount || 0, completed_sitemaps: completedCount || 0, failed_sitemaps: failedCount || 0 };
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const authorization = req.headers.get("Authorization") || "";
  const bearerToken = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  const body = await req.json().catch(() => ({}));
  let action = asText(body.action) || "import";

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { persistSession: false } },
  );

  const { data: workerTokenValid, error: workerTokenError } = bearerToken
    ? await supabase.rpc("verify_dji_gallery_worker_token", { p_token: bearerToken })
    : { data: false, error: null };
  const isWorkerRequest = !workerTokenError && workerTokenValid === true;
  let authData: { user: { id: string } } | null = null;

  if (isWorkerRequest) {
    if (!["auto_repair_worker", "official_sitemap_worker", "source_discovery_test"].includes(action)) return json({ error: "Internal worker token cannot access this action." }, 403);
  } else {
    if (!bearerToken) return json({ error: "Unauthorized" }, 401);
    const { data, error: authError } = await supabase.auth.getUser(bearerToken);
    if (authError || !data.user) return json({ error: "Invalid administrator session" }, 401);
    authData = { user: { id: data.user.id } };

    const { data: roles, error: roleError } = await supabase
      .from("user_roles").select("role").eq("user_id", data.user.id);
    if (roleError) return json({ error: "Unable to verify administrator role", detail: errorInfo(roleError) }, 500);
    if (!(roles || []).some((item) => ["admin", "super_admin"].includes(item.role))) {
      return json({ error: "Admin access required" }, 403);
    }
  }

  if (action === "history") {
    const { data: batches, error: batchError } = await supabase
      .from("dji_import_batches").select("*").order("created_at", { ascending: false }).limit(30);
    if (batchError) return json({ error: "Unable to load import history", detail: errorInfo(batchError) }, 500);

    const batchIds = (batches || []).map((item) => item.id);
    if (!batchIds.length) return json({ batches: [] });

    const { data: items, error: itemError } = await supabase
      .from("dji_import_items").select("*").in("batch_id", batchIds).order("created_at", { ascending: true });
    if (itemError) return json({ error: "Unable to load import item history", detail: errorInfo(itemError) }, 500);

    const itemIds = (items || []).map((item) => item.id);
    let imageLogs: Record<string, unknown>[] = [];
    if (itemIds.length) {
      const { data, error } = await supabase
        .from("dji_import_image_logs").select("*").in("import_item_id", itemIds)
        .order("image_index", { ascending: true }).order("attempt_no", { ascending: true });
      if (error) return json({ error: "Unable to load image attempt history", detail: errorInfo(error) }, 500);
      imageLogs = data || [];
    }

    const logsByItem = new Map<string, Record<string, unknown>[]>();
    for (const log of imageLogs) {
      const key = String(log.import_item_id);
      const list = logsByItem.get(key) || [];
      list.push(log);
      logsByItem.set(key, list);
    }
    const itemsByBatch = new Map<string, Record<string, unknown>[]>();
    for (const item of items || []) {
      const key = String(item.batch_id);
      const list = itemsByBatch.get(key) || [];
      list.push({ ...item, images: logsByItem.get(String(item.id)) || [] });
      itemsByBatch.set(key, list);
    }
    return json({ batches: (batches || []).map((batch) => ({
      ...batch,
      items: itemsByBatch.get(String(batch.id)) || [],
    })) });
  }

  const DJI_BRAND_ID = "5e2bc68a-cec0-4fae-854f-2360f30e7545";
  let workerJob: Record<string, unknown> | null = null;

  if (action === "official_sitemap_worker") {
    if (!isWorkerRequest) return json({ error: "Internal worker authentication required." }, 403);
    return json(await runOfficialSitemapWorker(supabase));
  }

  if (action === "source_discovery_test") {
    const ids = Array.isArray(body.product_ids) ? body.product_ids.map(String).slice(0, 5) : [];
    if (!ids.length) return json({ error: "Provide one to five product_ids." }, 400);
    const { data: products, error } = await supabase.from("products")
      .select("id,name,slug").in("id", ids).eq("brand_id", DJI_BRAND_ID);
    if (error) return json({ error: "Unable to load test products.", detail: errorInfo(error) }, 500);
    const results = [];
    for (const product of products || []) {
      const indexed = await findIndexedOfficialUrls(supabase, { name: product.name, slug: product.slug });
      const directory = await discoverOfficialDirectoryCandidates({ name: product.name, slug: product.slug });
      const direct = productSourceCandidates({ name: product.name, slug: product.slug });
      const regionalDirect = regionalSourceCandidates(direct);
      const preferredDirect = direct.length === 1 ? direct : [];
      const fallbackDirect = direct.length > 1 ? regionalDirect : [];
      const regionalIndexed = indexed.slice(0, 8).flatMap((url) => regionalSourceCandidates([url]).slice(1));
      const candidates = [...new Set([
        ...preferredDirect, ...regionalIndexed, ...indexed, ...directory.urls, ...fallbackDirect, ...regionalDirect,
      ])].slice(0, 35);
      const attempts = [];
      let matched = null;
      for (const candidate of candidates) {
        try {
          const response = await fetch(candidate, {
            headers: { "Accept": "text/html,application/xhtml+xml", "User-Agent": "Mozilla/5.0 (compatible; DRONEXSourceDiscovery/1.0)" },
            redirect: "follow",
            signal: AbortSignal.timeout(6500),
          });
          if (!response.ok) {
            attempts.push({ url: candidate, final_url: response.url, status: response.status });
            continue;
          }
          const html = await response.text();
          const titleStart = html.toLowerCase().indexOf("<title");
          const titleEnd = titleStart >= 0 ? html.indexOf("</title>", titleStart) : -1;
          const title = titleEnd > titleStart
            ? decodeHtmlText(html.slice(html.indexOf(">", titleStart) + 1, titleEnd).replace(/<[^>]+>/g, "").trim())
            : "";
          attempts.push({ url: candidate, final_url: response.url, status: response.status, title, html_bytes: new TextEncoder().encode(html).length });
          if (sourceTitleMatchesProduct(product.name, title, product.slug)) {
            matched = { url: candidate, final_url: response.url, title, image_count: extractDjiImageUrls(html).length };
            break;
          }
        } catch (error) {
          attempts.push({ url: candidate, status: "FETCH_ERROR", error: errorInfo(error) });
        }
      }
      results.push({
        product_id: product.id, product: product.name, slug: product.slug,
        sitemap_candidates: indexed.length, directory_candidates: directory.urls.length,
        directory_attempts: directory.attempts, candidate_count: candidates.length,
        matched_source: matched, attempts,
      });
    }
    return json({ ok: true, discovery_only: true, results });
  }

  if (action === "auto_repair_worker") {
    if (!isWorkerRequest) return json({ error: "Worker authentication required." }, 403);
    const { data: claimedJobs, error: claimError } = await supabase.rpc(
      "claim_dji_gallery_repair_jobs",
      { p_limit: 1 },
    );
    if (claimError) return json({ error: "Unable to claim automatic repair task", detail: errorInfo(claimError) }, 500);
    if (!claimedJobs?.length) {
      const { data: activeBatches } = await supabase.from("dji_import_batches")
        .select("id,request_payload").eq("status", "running").limit(50);
      for (const batch of activeBatches || []) {
        if (asText((batch.request_payload as Record<string, unknown> | null)?.action) === "auto_repair") {
          try { await updateBatchSummary(String(batch.id)); } catch (error) {
            console.error("Unable to reconcile automatic repair batch", batch.id, errorInfo(error));
          }
        }
      }
      const { data: remainingBatches } = await supabase.from("dji_import_batches")
        .select("id,request_payload").eq("status", "running").limit(50);
      const hasActiveRepair = (remainingBatches || []).some((batch) =>
        asText((batch.request_payload as Record<string, unknown> | null)?.action) === "auto_repair"
      );
      if (!hasActiveRepair) {
        const { data: ownerBatch } = await supabase.from("dji_import_batches")
          .select("requested_by").order("created_at", { ascending: false }).limit(1).maybeSingle();
        if (ownerBatch?.requested_by) {
          authData = { user: { id: String(ownerBatch.requested_by) } };
          action = "auto_repair_start";
          body.force = false;
        } else {
          return json({ ok: true, processed: 0, message: "No failed products are available for automatic repair." });
        }
      } else {
        return json({ ok: true, processed: 0, message: "Repair jobs are queued or running." });
      }
    }
    if (claimedJobs?.length) {
      workerJob = claimedJobs[0] as Record<string, unknown>;
      action = "import";
      body.product_ids = [String(workerJob.product_id)];
    }
  }

  if (action === "auto_repair_start") {
    const { error: queueCheckError } = await supabase
      .from("dji_gallery_repair_jobs").select("id").limit(1);
    if (queueCheckError) {
      return json({
        error: "Automatic repair is not initialized yet. Execute migration 005 before starting background repair.",
        detail: errorInfo(queueCheckError),
      }, 503);
    }
    const { data: activeBatches, error: activeError } = await supabase
      .from("dji_import_batches").select("*").eq("status", "running")
      .order("created_at", { ascending: false }).limit(50);
    if (activeError) return json({ error: "Unable to check active repair batches", detail: errorInfo(activeError) }, 500);
    const activeBatch = (activeBatches || []).find((batch) =>
      asText((batch.request_payload as Record<string, unknown> | null)?.action) === "auto_repair"
    );
    if (activeBatch) {
      const { data: activeJobs, error: activeJobsError } = await supabase
        .from("dji_gallery_repair_jobs").select("product_id,status")
        .eq("batch_id", activeBatch.id);
      if (activeJobsError) return json({ error: "Unable to read active repair tasks", detail: errorInfo(activeJobsError) }, 500);
      return json({
        ok: true, already_running: true, batch_id: activeBatch.id,
        total_products: activeJobs?.length || activeBatch.total_products,
        product_ids: (activeJobs || []).map((job) => job.product_id),
      });
    }

    const { data: products, error: productsError } = await supabase
      .from("products").select("id,name,slug,product_type")
      .eq("brand_id", DJI_BRAND_ID).eq("product_type", "standard")
      .order("name", { ascending: true }).limit(500);
    if (productsError) return json({ error: "Unable to scan DJI products", detail: errorInfo(productsError) }, 500);
    const previousItems: Array<Record<string, unknown>> = [];
    for (let offset = 0; offset < 5000; offset += 1000) {
      const { data: page, error: previousError } = await supabase
        .from("dji_import_items").select("product_id,status,created_at,finished_at")
        .not("product_id", "is", null).order("created_at", { ascending: false })
        .range(offset, offset + 999);
      if (previousError) return json({ error: "Unable to scan previous DJI import results", detail: errorInfo(previousError) }, 500);
      previousItems.push(...(page || []));
      if (!page || page.length < 1000) break;
    }

    const latestByProduct = new Map<string, Record<string, unknown>>();
    for (const item of previousItems) {
      const id = String(item.product_id || "");
      if (id && !latestByProduct.has(id)) latestByProduct.set(id, item);
    }

    const repairHistory: Array<Record<string, unknown>> = [];
    for (let offset = 0; offset < 5000; offset += 1000) {
      const { data: page, error: historyError } = await supabase
        .from("dji_gallery_repair_jobs").select("product_id,status,created_at,finished_at")
        .order("created_at", { ascending: false }).range(offset, offset + 999);
      if (historyError) return json({ error: "Unable to inspect previous automatic repair attempts", detail: errorInfo(historyError) }, 500);
      repairHistory.push(...(page || []));
      if (!page || page.length < 1000) break;
    }
    const latestRepairByProduct = new Map<string, Record<string, unknown>>();
    for (const job of repairHistory) {
      const id = String(job.product_id || "");
      if (id && !latestRepairByProduct.has(id)) latestRepairByProduct.set(id, job);
    }

    const forceRepair = body.force === true;
    const failedProducts = (products || []).filter((product) => {
      const id = String(product.id);
      const latest = latestByProduct.get(id);
      if (!latest || !["failed", "partial"].includes(String(latest.status))) return false;
      if (forceRepair) return true;
      const previousRepair = latestRepairByProduct.get(id);
      if (!previousRepair) return true;
      const failureAt = Date.parse(String(latest.finished_at || latest.created_at || "")) || 0;
      const repairedAt = Date.parse(String(previousRepair.finished_at || previousRepair.created_at || "")) || 0;
      return failureAt > repairedAt;
    });
    if (!failedProducts.length) {
      return json({ ok: true, total_products: 0, product_ids: [], message: "No failed DJI products need automatic repair." });
    }

    const { data: batch, error: batchError } = await supabase.from("dji_import_batches").insert({
      requested_by: authData!.user.id,
      status: "running",
      total_products: failedProducts.length,
      request_payload: { action: "auto_repair", strategy: "automatic_regional_source_discovery", max_attempts: 4 },
      summary: { action: "auto_repair", status: "queued", total_products: failedProducts.length, queued: failedProducts.length },
    }).select("id").single();
    if (batchError || !batch) {
      if ((batchError as { code?: string } | null)?.code === "23505") {
        const { data: concurrentBatches } = await supabase.from("dji_import_batches")
          .select("*").eq("status", "running").order("created_at", { ascending: false }).limit(50);
        const concurrent = (concurrentBatches || []).find((row) =>
          asText((row.request_payload as Record<string, unknown> | null)?.action) === "auto_repair"
        );
        if (concurrent) {
          const { data: jobs } = await supabase.from("dji_gallery_repair_jobs")
            .select("product_id").eq("batch_id", concurrent.id);
          return json({
            ok: true, already_running: true, batch_id: concurrent.id,
            total_products: jobs?.length || concurrent.total_products,
            product_ids: (jobs || []).map((job) => job.product_id),
          });
        }
      }
      return json({ error: "Unable to create automatic repair batch", detail: errorInfo(batchError) }, 500);
    }

    const itemRows = failedProducts.map((product) => ({
      batch_id: batch.id,
      product_id: product.id,
      product_name: product.name,
      product_slug: product.slug,
      status: "running",
      stage: "queued",
      error_detail: { queued_for_automatic_repair: true },
    }));
    const { data: createdItems, error: itemInsertError } = await supabase
      .from("dji_import_items").insert(itemRows).select("id,product_id");
    if (itemInsertError || !createdItems || createdItems.length !== failedProducts.length) {
      await supabase.from("dji_import_batches").update({
        status: "failed", failed_products: failedProducts.length,
        summary: { action: "auto_repair", error: errorInfo(itemInsertError) },
        finished_at: new Date().toISOString(),
      }).eq("id", batch.id);
      return json({ error: "Unable to create automatic repair audit items", detail: errorInfo(itemInsertError) }, 500);
    }

    const jobRows = createdItems.map((item) => ({
      batch_id: batch.id,
      product_id: item.product_id,
      import_item_id: item.id,
      status: "queued",
      max_attempts: 4,
    }));
    const { error: jobInsertError } = await supabase.from("dji_gallery_repair_jobs").insert(jobRows);
    if (jobInsertError) {
      await supabase.from("dji_import_items").update({
        status: "failed", stage: "queue_create", error_code: "REPAIR_QUEUE_CREATE_FAILED",
        error_message: asText(errorInfo(jobInsertError).message), finished_at: new Date().toISOString(),
      }).eq("batch_id", batch.id);
      await supabase.from("dji_import_batches").update({
        status: "failed", failed_products: failedProducts.length,
        summary: { action: "auto_repair", error: errorInfo(jobInsertError) },
        finished_at: new Date().toISOString(),
      }).eq("id", batch.id);
      return json({ error: "Unable to enqueue automatic repair tasks", detail: errorInfo(jobInsertError) }, 500);
    }

    return json({
      ok: true, batch_id: batch.id, total_products: failedProducts.length,
      product_ids: failedProducts.map((product) => product.id),
      message: "All failed DJI products have been queued for background repair.",
    });
  }

  if (action === "source_discovery_status") {
    const [{ count: indexedCount, error: indexError }, { count: queuedCount }, { count: runningCount }, { count: completedCount }, { count: failedCount }] = await Promise.all([
      supabase.from("dji_official_source_index").select("url", { count: "exact", head: true }),
      supabase.from("dji_official_sitemap_jobs").select("sitemap_url", { count: "exact", head: true }).eq("status", "queued"),
      supabase.from("dji_official_sitemap_jobs").select("sitemap_url", { count: "exact", head: true }).eq("status", "running"),
      supabase.from("dji_official_sitemap_jobs").select("sitemap_url", { count: "exact", head: true }).eq("status", "completed"),
      supabase.from("dji_official_sitemap_jobs").select("sitemap_url", { count: "exact", head: true }).eq("status", "failed"),
    ]);
    if (indexError) return json({ error: "Official DJI source index is not initialized. Execute migration 006 first.", detail: errorInfo(indexError) }, 503);
    return json({
      initialized: true,
      indexed_urls: indexedCount || 0,
      sitemaps: { queued: queuedCount || 0, running: runningCount || 0, completed: completedCount || 0, failed: failedCount || 0 },
    });
  }

  if (action === "auto_repair_status") {
    let batch: Record<string, unknown> | null = null;
    const requestedBatchId = asText(body.batch_id);
    if (requestedBatchId) {
      const { data, error } = await supabase.from("dji_import_batches")
        .select("*").eq("id", requestedBatchId).maybeSingle();
      if (error) return json({ error: "Unable to read repair batch", detail: errorInfo(error) }, 500);
      batch = data;
    } else {
      const { data, error } = await supabase.from("dji_import_batches")
        .select("*").eq("status", "running").order("created_at", { ascending: false }).limit(50);
      if (error) return json({ error: "Unable to find active repair batch", detail: errorInfo(error) }, 500);
      batch = (data || []).find((row) =>
        asText((row.request_payload as Record<string, unknown> | null)?.action) === "auto_repair"
      ) || null;
    }
    if (!batch) return json({ active: false, status: "none" });
    const { data: jobs, error: jobsError } = await supabase
      .from("dji_gallery_repair_jobs").select("product_id,status,attempts,import_item_id")
      .eq("batch_id", batch.id);
    if (jobsError) return json({ error: "Unable to read repair job progress", detail: errorInfo(jobsError) }, 500);
    const allJobs = jobs || [];
    const counts = {
      total: allJobs.length,
      queued: allJobs.filter((job) => job.status === "queued").length,
      running: allJobs.filter((job) => job.status === "running").length,
      completed: allJobs.filter((job) => job.status === "completed").length,
      failed: allJobs.filter((job) => job.status === "failed").length,
    };
    return json({
      active: batch.status === "running", batch_id: batch.id, status: batch.status,
      counts, product_ids: allJobs.map((job) => job.product_id),
      summary: batch.summary || {},
    });
  }

  if (action === "probe_sources") {
    if (!authData) return json({ error: "Administrator authentication required" }, 401);
    const rawProbeIds: unknown[] = Array.isArray(body.product_ids) ? body.product_ids : [];
    if (!rawProbeIds.length || rawProbeIds.length > 20 || rawProbeIds.some((id) => typeof id !== "string")) {
      return json({ error: "Provide between 1 and 20 DJI product IDs for source probing." }, 400);
    }
    const productIds: string[] = [...new Set(rawProbeIds as string[])];
    if (!productIds.length || productIds.length > 20 || productIds.some((id) => typeof id !== "string")) {
      return json({ error: "Provide between 1 and 20 DJI product IDs for source probing." }, 400);
    }

    const { data: products, error: productError } = await supabase
      .from("products").select("id,name,slug,product_type")
      .eq("brand_id", DJI_BRAND_ID).in("id", productIds);
    if (productError) return json({ error: "Unable to load DJI products for source probing", detail: errorInfo(productError) }, 500);
    if ((products || []).length !== productIds.length) {
      return json({ error: "Some selected products are missing or are not DJI products." }, 400);
    }

    const { data: batch, error: batchError } = await supabase.from("dji_import_batches").insert({
      requested_by: authData.user.id,
      status: "running",
      total_products: products.length,
      request_payload: { action: "source_probe", product_ids: productIds, strategy: "existing_candidates_plus_uk_region" },
      summary: { action: "source_probe", status: "running" },
    }).select("id").single();
    if (batchError || !batch) {
      return json({ error: "Unable to create source probe audit record", detail: errorInfo(batchError) }, 500);
    }

    const results: Array<Record<string, unknown>> = [];
    for (const product of products || []) {
      const baseCandidates = productSourceCandidates({ name: product.name, slug: product.slug || "" });
      const candidates = regionalSourceCandidates(baseCandidates);
      const attempts: Array<Record<string, unknown>> = [];
      let matchedSource: string | null = null;
      let matchedTitle = "";
      for (const candidate of candidates) {
        try {
          const response = await fetch(candidate, {
            headers: {
              "Accept": "text/html,application/xhtml+xml",
              "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36",
            },
            redirect: "follow",
          });
          if (!response.ok) {
            attempts.push({ url: candidate, final_url: response.url, status: response.status });
            continue;
          }
          const html = await response.text();
          const titleStart = html.toLowerCase().indexOf("<title");
          const titleEnd = titleStart >= 0 ? html.indexOf("</title>", titleStart) : -1;
          const title = titleEnd > titleStart
            ? html.slice(html.indexOf(">", titleStart) + 1, titleEnd).replace(/<[^>]+>/g, "").trim()
            : "";
          const canonicalMatch = html.match(/<link\b[^>]*rel=["']canonical["'][^>]*href=["']([^"']+)["']/i)
            || html.match(/<link\b[^>]*href=["']([^"']+)["'][^>]*rel=["']canonical["']/i);
          const canonicalUrl = canonicalMatch?.[1] || "";
          const matches = sourceTitleMatchesProduct(product.name, title, product.slug || "");
          attempts.push({
            url: candidate,
            final_url: response.url,
            status: response.status,
            title,
            canonical_url: canonicalUrl,
            html_bytes: new TextEncoder().encode(html).length,
            matches_product: matches,
          });
          if (matches) {
            matchedSource = candidate;
            matchedTitle = title;
            break;
          }
        } catch (error) {
          attempts.push({ url: candidate, status: "FETCH_ERROR", error: errorInfo(error) });
        }
      }
      const homepageRedirect = attempts.some((attempt) =>
        typeof attempt.final_url === "string"
        && /(^|\.)us\.store\.dji\.com$/i.test(new URL(String(attempt.final_url)).hostname)
        && new URL(String(attempt.final_url)).pathname === "/"
      );
      results.push({
        product_id: product.id,
        product_name: product.name,
        product_slug: product.slug,
        status: matchedSource ? "matched" : "unmatched",
        recommended_source_url: matchedSource,
        source_title: matchedTitle || null,
        failure_reason: matchedSource ? null : homepageRedirect ? "REGION_REDIRECT_TO_US_HOME" : attempts.some((attempt) => attempt.status === 404) ? "OFFICIAL_PAGE_404_OR_NOT_FOUND" : "NO_VERIFIED_PRODUCT_PAGE",
        attempts,
      });
    }

    const matched = results.filter((result) => result.status === "matched").length;
    const summary = {
      action: "source_probe",
      strategy: "existing_candidates_plus_uk_region",
      matched,
      unmatched: results.length - matched,
      results,
    };
    const { error: updateBatchError } = await supabase.from("dji_import_batches").update({
      status: "completed",
      completed_products: products.length,
      partial_products: 0,
      failed_products: 0,
      summary,
      finished_at: new Date().toISOString(),
    }).eq("id", batch.id);
    if (updateBatchError) {
      return json({ error: "Source probing completed but audit record update failed", detail: errorInfo(updateBatchError), batch_id: batch.id, results }, 500);
    }
    return json({ batch_id: batch.id, total_products: results.length, matched, unmatched: results.length - matched, results });
  }

  if (action === "set_publication_bulk") {
    const rawProductIds: unknown[] = Array.isArray(body.product_ids) ? body.product_ids : [];
    if (!rawProductIds.length || rawProductIds.length > 500 || rawProductIds.some((id) => typeof id !== "string")) {
      return json({ error: "Provide between 1 and 500 DJI product IDs." }, 400);
    }
    const productIds: string[] = [...new Set(rawProductIds as string[])];
    if (typeof body.is_published !== "boolean") return json({ error: "Boolean is_published is required." }, 400);

    const { data: eligible, error: eligibleError } = await supabase
      .from("products").select("id,product_type")
      .eq("brand_id", DJI_BRAND_ID).in("id", productIds);
    if (eligibleError) return json({ error: "Unable to validate DJI products", detail: errorInfo(eligibleError) }, 500);
    if ((eligible || []).length !== productIds.length) return json({ error: "Some selected products are not DJI products." }, 400);
    if ((eligible || []).some((product) => product.product_type !== "standard")) {
      return json({ error: "Only standard DJI products can be published in this workspace." }, 400);
    }
    const [{ data: images, error: imagesError }, { data: downloadItems, error: downloadError }] = await Promise.all([
      supabase.from("product_images").select("product_id").in("product_id", productIds),
      supabase.from("dji_import_items").select("product_id,status")
        .in("product_id", productIds).order("created_at", { ascending: false }),
    ]);
    if (imagesError) return json({ error: "Unable to verify downloaded product galleries", detail: errorInfo(imagesError) }, 500);
    if (downloadError) return json({ error: "Unable to verify DJI download completion", detail: errorInfo(downloadError) }, 500);
    const withImages = new Set((images || []).map((row) => String(row.product_id)));
    const latestDownload = new Map<string, string>();
    for (const item of downloadItems || []) if (!latestDownload.has(String(item.product_id))) latestDownload.set(String(item.product_id), String(item.status));
    if (productIds.some((id) => !withImages.has(id) || (latestDownload.has(id) && latestDownload.get(id) !== "completed"))) {
      return json({ error: "Only products with a complete downloaded gallery can be published." }, 400);
    }

    const { data: updated, error: updateError } = await supabase
      .from("products").update({ is_published: body.is_published })
      .eq("brand_id", DJI_BRAND_ID).in("id", productIds)
      .select("id,name,is_published,product_type");
    if (updateError) return json({ error: "Unable to update DJI product publication status", detail: errorInfo(updateError) }, 500);
    return json({ ok: true, updated_count: (updated || []).length, products: updated || [] });
  }

  if (action === "set_publication") {
    const productId = asText(body.product_id);
    if (!productId || typeof body.is_published !== "boolean") {
      return json({ error: "product_id and boolean is_published are required." }, 400);
    }
    const { data: product, error: lookupError } = await supabase
      .from("products").select("id,name,is_published,product_type")
      .eq("id", productId).eq("brand_id", DJI_BRAND_ID).maybeSingle();
    if (lookupError) return json({ error: "Unable to load DJI product", detail: errorInfo(lookupError) }, 500);
    if (!product) return json({ error: "DJI product not found." }, 404);
    if (product.product_type !== "standard") return json({ error: "Only standard DJI products can be published." }, 400);
    const [{ data: image }, { data: latestItem, error: latestError }] = await Promise.all([
      supabase.from("product_images").select("id").eq("product_id", productId).limit(1).maybeSingle(),
      supabase.from("dji_import_items").select("status").eq("product_id", productId).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    ]);
    if (latestError) return json({ error: "Unable to verify DJI download status", detail: errorInfo(latestError) }, 500);
    if (!image || (latestItem && latestItem.status !== "completed")) {
      return json({ error: "Only products with a complete downloaded gallery can be published." }, 400);
    }
    const { data: updated, error } = await supabase.from("products")
      .update({ is_published: body.is_published }).eq("id", productId).eq("brand_id", DJI_BRAND_ID)
      .select("id,name,is_published,product_type").maybeSingle();
    if (error) return json({ error: "Unable to update product publication status", detail: errorInfo(error) }, 500);
    if (!updated) return json({ error: "DJI product not found." }, 404);
    return json({ ok: true, product: updated });
  }

  if (action === "list_products") {
    const { data: products, error: productError } = await supabase
      .from("products")
      .select("id,name,slug,is_published,product_type,cover_image_url")
      .eq("brand_id", DJI_BRAND_ID)
      .order("name", { ascending: true })
      .limit(500);
    if (productError) return json({ error: "Unable to load DJI product list", detail: errorInfo(productError) }, 500);

    const ids = (products || []).map((product) => product.id);
    if (!ids.length) return json({ products: [], max_batch_size: 20 });

    const [{ data: images, error: imageError }, { data: items, error: itemError }] = await Promise.all([
      supabase.from("product_images").select("product_id,storage_path").in("product_id", ids),
      supabase.from("dji_import_items")
        .select("id,batch_id,product_id,status,stage,source_image_count,uploaded_count,failed_count,error_code,error_message,created_at,finished_at")
        .in("product_id", ids).order("created_at", { ascending: false }),
    ]);
    if (imageError) return json({ error: "Unable to load downloaded product images", detail: errorInfo(imageError) }, 500);
    if (itemError) return json({ error: "Unable to load product download history", detail: errorInfo(itemError) }, 500);

    const imageCounts = new Map<string, number>();
    for (const image of images || []) imageCounts.set(String(image.product_id), (imageCounts.get(String(image.product_id)) || 0) + 1);
    const latestItems = new Map<string, Record<string, unknown>>();
    for (const item of items || []) if (!latestItems.has(String(item.product_id))) latestItems.set(String(item.product_id), item);

    const enriched = (products || []).map((product) => {
      const imageCount = imageCounts.get(String(product.id)) || 0;
      const latest = latestItems.get(String(product.id));
      const latestStatus = String(latest?.status || "");
      const downloaded = latest
        ? latestStatus === "completed"
        : imageCount > 0;
      const downloadStatus = downloaded ? "downloaded"
        : latestStatus === "partial" || latestStatus === "failed" ? "failed"
        : latestStatus === "running" && latest?.stage === "queued" ? "queued"
        : latestStatus === "running" ? "downloading"
        : "not_downloaded";
      return {
        ...product,
        image_count: imageCount,
        download_status: downloadStatus,
        latest_import_status: latestStatus || null,
        latest_batch_id: latest?.batch_id || null,
        latest_import_item_id: latest?.id || null,
        latest_import_finished_at: latest?.finished_at || null,
        source_image_count: Number(latest?.source_image_count || 0),
        uploaded_count: Number(latest?.uploaded_count || 0),
        failed_count: Number(latest?.failed_count || 0),
        error_code: latest?.error_code === "IMAGE_IMPORT_PARTIAL_FAILURE" ? "IMAGE_IMPORT_FAILED" : latest?.error_code || null,
        error_message: latest?.error_message || null,
        can_retry_images: Boolean(latest && Number(latest.source_image_count || 0) > 0 && Number(latest.failed_count || 0) > 0),
      };
    });
    return json({ products: enriched, max_batch_size: 20 });
  }

  async function processImage(
    itemId: string,
    product: { id: string; name: string; slug: string },
    imageIndex: number,
    sourceUrl: string,
    attemptNo: number,
    sourcePageUrl?: string,
  ) : Promise<ImageProcessResult> {
    const startedAt = new Date().toISOString();
    let stage = "download";
    let httpStatus: number | null = null;
    let contentType: string | null = null;
    let byteSize: number | null = null;
    let storagePath: string | null = null;
    let result: Omit<ImageProcessResult, "audit_log_error" | "audit_persisted">;

    try {
      if (!sourceUrl.startsWith("https://")) throw new Error("Image URL must use HTTPS.");
      const imageResponse = await fetch(sourceUrl, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36",
          "Accept": "image/webp,image/png,image/jpeg,*/*;q=0.8",
          "Referer": sourcePageUrl || "https://app-store.dji.com/",
        },
        signal: AbortSignal.timeout(6000),
      });
      httpStatus = imageResponse.status;
      if (!imageResponse.ok) {
        const error = new Error("Image source returned HTTP " + imageResponse.status) as Error & { status?: number; code?: string };
        error.status = imageResponse.status;
        error.code = "IMAGE_SOURCE_HTTP_ERROR";
        throw error;
      }
      contentType = (imageResponse.headers.get("content-type") || "").split(";")[0].toLowerCase();
      if (!["image/jpeg", "image/png", "image/webp", "image/avif"].includes(contentType)) {
        const error = new Error("Unsupported image content type: " + contentType) as Error & { code?: string };
        error.code = "UNSUPPORTED_IMAGE_CONTENT_TYPE";
        throw error;
      }
      const bytes = new Uint8Array(await imageResponse.arrayBuffer());
      byteSize = bytes.length;
      if (!bytes.length || bytes.length > 5 * 1024 * 1024) {
        const error = new Error("Image is empty or exceeds 5 MB.") as Error & { code?: string };
        error.code = "IMAGE_SIZE_INVALID";
        throw error;
      }
      const ext = contentType === "image/png" ? "png" : contentType === "image/webp" ? "webp" : contentType === "image/avif" ? "avif" : "jpg";
      storagePath = "dji-products/" + product.slug + "/gallery-" + String(imageIndex).padStart(2, "0") + "." + ext;

      stage = "storage_upload";
      const { error: uploadError } = await supabase.storage.from("product-images").upload(storagePath, bytes, {
        contentType, upsert: true, cacheControl: "31536000",
      });
      if (uploadError) throw uploadError;

      stage = "database_link";
      const { error: rowError } = await supabase.from("product_images").upsert({
        product_id: product.id,
        storage_path: storagePath,
        alt_text: product.name + " product image " + imageIndex,
        sort_order: imageIndex,
      }, { onConflict: "product_id,storage_path" });
      if (rowError) throw rowError;

      result = {
        image: imageIndex, attempt_no: attemptNo, source_url: sourceUrl,
        path: storagePath, bytes: byteSize, content_type: contentType,
        http_status: httpStatus, status: "uploaded", stage: "completed",
      };
    } catch (error) {
      const info = errorInfo(error);
      result = {
        image: imageIndex, attempt_no: attemptNo, source_url: sourceUrl,
        path: storagePath, bytes: byteSize, content_type: contentType,
        http_status: httpStatus, status: "failed", stage,
        error: info,
      };
    }

    const info = result.status === "failed" ? (result.error as JsonObject) : {};
    const { error: logError } = await supabase.from("dji_import_image_logs").insert({
      import_item_id: itemId,
      image_index: imageIndex,
      attempt_no: attemptNo,
      source_url: sourceUrl,
      storage_path: storagePath,
      status: result.status,
      stage: result.stage,
      http_status: httpStatus,
      content_type: contentType,
      byte_size: byteSize,
      error_code: result.status === "failed" ? errorCode(info) : null,
      error_message: result.status === "failed" ? asText(info.message) : null,
      error_detail: result.status === "failed" ? info : {},
      started_at: startedAt,
      finished_at: new Date().toISOString(),
    });
    if (logError) {
      return {
        ...result,
        audit_log_error: errorInfo(logError),
        audit_persisted: false,
      };
    }
    return { ...result, audit_persisted: true };
  }

  async function updateBatchSummary(batchId: string) {
    const { data: items, error } = await supabase
      .from("dji_import_items").select("status").eq("batch_id", batchId);
    if (error) throw error;
    const completed = (items || []).filter((item) => item.status === "completed").length;
    const failed = (items || []).filter((item) => item.status === "failed" || item.status === "partial").length;
    const partial = 0;
    const runningItems = (items || []).filter((item) => item.status === "running").length;
    const { data: jobs, error: jobsError } = await supabase
      .from("dji_gallery_repair_jobs").select("status").eq("batch_id", batchId);
    if (jobsError && !["42P01", "PGRST205"].includes(String((jobsError as { code?: string }).code || ""))) throw jobsError;
    const jobRows = jobs || [];
    const queuedJobs = jobRows.filter((job) => job.status === "queued" || job.status === "running").length;
    const total = Math.max((items || []).length, jobRows.length);
    const status = runningItems > 0 || queuedJobs > 0 ? "running" : failed > 0 ? "failed" : "completed";
    const summary = { total_products: total, completed, partial, failed, running: Math.max(runningItems, queuedJobs) };
    const { error: updateError } = await supabase.from("dji_import_batches").update({
      status, total_products: total, completed_products: completed,
      partial_products: partial, failed_products: failed,
      summary, finished_at: status === "running" ? null : new Date().toISOString(),
    }).eq("id", batchId);
    if (updateError) throw updateError;
    return { status, ...summary };
  }

  if (action === "retry_product") {
    const productId = asText(body.product_id);
    if (!productId) return json({ error: "product_id is required." }, 400);

    const { data: item, error: itemError } = await supabase
      .from("dji_import_items").select("*").eq("product_id", productId)
      .order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (itemError) return json({ error: "Unable to load latest product download record", detail: errorInfo(itemError) }, 500);
    if (!item) return json({ error: "No previous download record exists. Start a new download instead." }, 404);
    if (Number(item.source_image_count || 0) <= 0) {
      return json({ error: "No image URLs were discovered in the previous attempt. Start a new download batch to retry the official product page." }, 409);
    }

    const { data: logs, error: logsError } = await supabase
      .from("dji_import_image_logs").select("*").eq("import_item_id", item.id)
      .order("image_index", { ascending: true }).order("attempt_no", { ascending: false });
    if (logsError) return json({ error: "Unable to load image retry records", detail: errorInfo(logsError) }, 500);

    const latestByIndex = new Map<number, Record<string, unknown>>();
    for (const log of logs || []) {
      const index = Number(log.image_index);
      if (!latestByIndex.has(index)) latestByIndex.set(index, log);
    }
    const failedLogs = [...latestByIndex.values()].filter((log) => log.status === "failed");
    const product = { id: item.product_id, name: item.product_name || item.product_slug, slug: item.product_slug };
    const retryResults: ImageProcessResult[] = [];
    const alreadyUploaded = [...latestByIndex.values()].filter((log) => log.status === "uploaded").length;
    await supabase.from("dji_import_items").update({
      status: "running", stage: "image_processing",
      uploaded_count: alreadyUploaded, failed_count: 0,
    }).eq("id", item.id);
    for (const log of failedLogs) {
      retryResults.push(await processImage(
        String(item.id), product, Number(log.image_index), String(log.source_url),
        Number(log.attempt_no || 1) + 1, String(item.source_url || "https://app-store.dji.com/"),
      ));
      const currentUploaded = alreadyUploaded + retryResults.filter((result) => result.status === "uploaded").length;
      const currentFailed = retryResults.filter((result) => result.status === "failed").length;
      await supabase.from("dji_import_items").update({
        status: "running", stage: "image_processing",
        uploaded_count: currentUploaded, failed_count: currentFailed,
      }).eq("id", item.id);
    }

    const { data: refreshedLogs, error: refreshedError } = await supabase
      .from("dji_import_image_logs").select("image_index,status,attempt_no")
      .eq("import_item_id", item.id).order("attempt_no", { ascending: false });
    if (refreshedError) return json({ error: "Unable to verify retried images", detail: errorInfo(refreshedError) }, 500);
    const latest = new Map<number, Record<string, unknown>>();
    for (const log of refreshedLogs || []) {
      const index = Number(log.image_index);
      if (!latest.has(index)) latest.set(index, log);
    }
    const uploaded = [...latest.values()].filter((log) => log.status === "uploaded").length;
    const failed = Math.max(0, Number(item.source_image_count || 0) - uploaded);
    const status = failed === 0 ? "completed" : "failed";
    const { error: updateError } = await supabase.from("dji_import_items").update({
      uploaded_count: uploaded, failed_count: failed, status,
      stage: failed ? "image_processing" : "completed",
      error_code: failed ? "IMAGE_IMPORT_FAILED" : null,
      error_message: failed ? failed + " image(s) failed. See per-image attempt logs." : null,
      finished_at: new Date().toISOString(),
    }).eq("id", item.id);
    if (updateError) return json({ error: "Images retried but product status update failed", detail: errorInfo(updateError) }, 500);

    let summary;
    try { summary = await updateBatchSummary(String(item.batch_id)); }
    catch (error) { return json({ error: "Images retried but batch summary update failed", detail: errorInfo(error) }, 500); }
    return json({ ok: true, product_id: productId, retried_images: failedLogs.length, uploaded, failed, status, retry_results: retryResults, summary });
  }

  if (action === "retry_failed_images") {
    const batchId = asText(body.batch_id);
    if (!batchId) return json({ error: "batch_id is required." }, 400);

    const { data: items, error: itemsError } = await supabase
      .from("dji_import_items").select("*").eq("batch_id", batchId);
    if (itemsError) return json({ error: "Unable to load batch items", detail: errorInfo(itemsError) }, 500);
    if (!items?.length) return json({ error: "Import batch not found or has no items." }, 404);

    const itemIds = items.map((item) => item.id);
    const { data: logs, error: logsError } = await supabase
      .from("dji_import_image_logs").select("*").in("import_item_id", itemIds)
      .order("image_index", { ascending: true }).order("attempt_no", { ascending: false });
    if (logsError) return json({ error: "Unable to load failed image attempts", detail: errorInfo(logsError) }, 500);

    const latest = new Map<string, Record<string, unknown>>();
    for (const log of logs || []) {
      const key = String(log.import_item_id) + ":" + String(log.image_index);
      if (!latest.has(key)) latest.set(key, log);
    }

    const itemById = new Map(items.map((item) => [item.id, item]));
    const retryTargets = [...latest.values()].filter((log) => log.status === "failed");
    const retryResults: ImageProcessResult[] = [];

    for (const log of retryTargets) {
      const item = itemById.get(String(log.import_item_id));
      if (!item || !item.product_id || !item.product_slug) continue;
      const product = { id: item.product_id, name: item.product_name || item.product_slug, slug: item.product_slug };
      const attemptNo = Number(log.attempt_no || 1) + 1;
      retryResults.push(await processImage(
        String(item.id), product, Number(log.image_index), String(log.source_url), attemptNo,
        String(item.source_url || "https://app-store.dji.com/"),
      ));
    }

    for (const item of items) {
      if (Number(item.source_image_count || 0) <= 0) continue;
      const { data: itemLogs } = await supabase
        .from("dji_import_image_logs").select("*").eq("import_item_id", item.id)
        .order("attempt_no", { ascending: false });
      const latestByIndex = new Map<number, Record<string, unknown>>();
      for (const log of itemLogs || []) {
        const index = Number(log.image_index);
        if (!latestByIndex.has(index)) latestByIndex.set(index, log);
      }
      const uploaded = [...latestByIndex.values()].filter((log) => log.status === "uploaded").length;
      const failed = Math.max(0, Number(item.source_image_count || 0) - uploaded);
      const status = failed === 0 ? "completed" : "failed";
      await supabase.from("dji_import_items").update({
        uploaded_count: uploaded, failed_count: failed, status,
        stage: failed ? "image_processing" : "completed",
        error_code: failed ? "IMAGE_IMPORT_FAILED" : null,
        error_message: failed ? failed + " image(s) failed. See per-image attempt logs." : null,
        error_detail: failed ? { remaining_failed_images: [...latestByIndex.values()].filter((log) => log.status === "failed") } : {},
        finished_at: new Date().toISOString(),
      }).eq("id", item.id);
    }

    let summary;
    try {
      summary = await updateBatchSummary(batchId);
    } catch (error) {
      return json({ error: "Images retried but batch summary update failed", detail: errorInfo(error), retry_results: retryResults }, 500);
    }
    return json({
      batch_id: batchId,
      retried_images: retryTargets.length,
      retry_results: retryResults,
      summary,
      note: "Products that failed before image URLs were discovered must be rerun as a new import batch.",
    });
  }

  if (action !== "import") return json({ error: "Unsupported action." }, 400);

  const productIds = Array.isArray(body.product_ids) ? [...new Set(body.product_ids)].slice(0, 20) : [];
  if (!productIds.length || productIds.some((id) => typeof id !== "string")) {
    return json({ error: "Provide product_ids containing one to twenty product UUIDs." }, 400);
  }

  let batchId: string;
  if (workerJob) {
    batchId = String(workerJob.batch_id);
  } else {
    const { data: batch, error: batchInsertError } = await supabase.from("dji_import_batches").insert({
      requested_by: authData!.user.id,
      status: "running",
      total_products: productIds.length,
      request_payload: { product_ids: productIds, action: "import" },
    }).select("id").single();
    if (batchInsertError || !batch) {
      return json({ error: "Unable to create durable import batch record", detail: errorInfo(batchInsertError) }, 500);
    }
    batchId = batch.id;
  }

  const { data: products, error: productError } = await supabase
    .from("products").select("id,name,slug,brand_id")
    .in("id", productIds).eq("brand_id", DJI_BRAND_ID);

  if (productError) {
    const info = errorInfo(productError);
    if (workerJob) {
      await supabase.from("dji_import_items").update({
        status: "failed", stage: "product_lookup", error_code: errorCode(info),
        error_message: asText(info.message), error_detail: info,
        finished_at: new Date().toISOString(),
      }).eq("id", String(workerJob.import_item_id));
    } else {
      for (const productId of productIds) {
        await supabase.from("dji_import_items").insert({
          batch_id: batchId, product_id: productId, status: "failed",
          stage: "product_lookup", error_code: errorCode(info),
          error_message: asText(info.message), error_detail: info,
          finished_at: new Date().toISOString(),
        });
      }
      await supabase.from("dji_import_batches").update({
        status: "failed", failed_products: productIds.length,
        summary: { total_products: productIds.length, completed: 0, partial: 0, failed: productIds.length },
        finished_at: new Date().toISOString(),
      }).eq("id", batchId);
    }
    return json({ batch_id: batchId, error: "Unable to load DJI products", detail: info }, 500);
  }

  const byId = new Map((products || []).map((product) => [product.id, product]));
  const results = [];

  for (const productId of productIds) {
    const product = byId.get(productId);
    if (!product) {
      const info = { code: "DJI_PRODUCT_NOT_FOUND", message: "Product not found or not a DJI product." };
      if (workerJob) {
        await supabase.from("dji_import_items").update({
          status: "failed", stage: "product_lookup", error_code: errorCode(info),
          error_message: asText(info.message), error_detail: info,
          finished_at: new Date().toISOString(),
        }).eq("id", String(workerJob.import_item_id));
      } else {
        const { data: item } = await supabase.from("dji_import_items").insert({
          batch_id: batchId, product_id: productId, status: "failed",
          stage: "product_lookup", error_code: errorCode(info),
          error_message: asText(info.message), error_detail: info,
          finished_at: new Date().toISOString(),
        }).select("id").single();
        results.push({ product_id: productId, status: "failed", stage: "product_lookup", error: info, audit_item_id: item?.id || null });
      }
      continue;
    }

    const handle = String(product.slug || "").trim();
    const directSourceCandidates = productSourceCandidates({ name: product.name, slug: handle });
    const regionalCandidates = regionalSourceCandidates(directSourceCandidates);
    let sourceCandidates = [...regionalCandidates];
    let sourceUrl = sourceCandidates[0] || "";
    let sourceDiscovery: Record<string, unknown> = {};
    let item: Record<string, unknown> | null = null;
    let itemInsertError: unknown = null;
    if (workerJob) {
      const { data, error } = await supabase.from("dji_import_items").select("*")
        .eq("id", String(workerJob.import_item_id)).eq("batch_id", batchId).maybeSingle();
      item = data;
      itemInsertError = error;
      if (item) {
        await supabase.from("dji_import_items").update({
          status: "running", stage: "source_lookup", source_url: sourceUrl,
          error_code: null, error_message: null, error_detail: {},
          finished_at: null,
        }).eq("id", String(item.id));
      }
    } else {
      const { data, error } = await supabase.from("dji_import_items").insert({
        batch_id: batchId, product_id: product.id, product_name: product.name,
        product_slug: product.slug, source_url: sourceUrl, status: "running",
      }).select("*").single();
      item = data;
      itemInsertError = error;
    }
    if (itemInsertError || !item) {
      results.push({ product_id: product.id, product: product.name, status: "failed", stage: "audit_item_create", error: errorInfo(itemInsertError) });
      continue;
    }

    try {
      if (!handle) throw new Error("Product slug is missing; official source discovery cannot run.");
      const [indexedCandidates, directoryDiscovery] = await Promise.all([
        findIndexedOfficialUrls(supabase, { name: product.name, slug: handle }),
        discoverOfficialDirectoryCandidates({ name: product.name, slug: handle }),
      ]);
      const preferredDirect = directSourceCandidates.length === 1 ? directSourceCandidates : [];
      const fallbackDirect = directSourceCandidates.length > 1 ? regionalCandidates : [];
      const regionalIndexedCandidates = indexedCandidates.slice(0, 8)
        .flatMap((url) => regionalSourceCandidates([url]).slice(1));
      sourceCandidates = [...new Set([
        ...preferredDirect,
        ...regionalIndexedCandidates,
        ...indexedCandidates,
        ...directoryDiscovery.urls,
        ...fallbackDirect,
        ...regionalCandidates,
      ])].slice(0, 32);
      sourceDiscovery = {
        method: "official_sitemap_index+official_directory_search+known_url_fallback",
        indexed_candidate_count: indexedCandidates.length,
        directory_candidate_count: directoryDiscovery.urls.length,
        directory_attempts: directoryDiscovery.attempts,
        candidate_count: sourceCandidates.length,
      };
      if (!sourceCandidates.length) throw new Error("No official DJI source candidates were discovered.");
      const sourceAttempts: Array<{ url: string; final_url?: string; status: number | string; title?: string; canonical_url?: string; html_bytes?: number; error?: JsonObject }> = [];
      let html = "";
      let sourceTitle = "";
      let matchedSource = false;
      for (let offset = 0; offset < sourceCandidates.length && !matchedSource; offset += 4) {
        const batch = sourceCandidates.slice(offset, offset + 4);
        const fetched = await Promise.all(batch.map(async (candidate): Promise<{ candidate: string; attempt: Record<string, unknown>; html?: string; title?: string; matched: boolean }> => {
          try {
            const response = await fetch(candidate, {
              headers: {
                "Accept": "text/html,application/xhtml+xml",
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36",
              },
              redirect: "follow",
              signal: AbortSignal.timeout(6500),
            });
            if (!response.ok) return { candidate, attempt: { url: candidate, final_url: response.url, status: response.status }, matched: false };
            const candidateHtml = await response.text();
            const titleStart = candidateHtml.toLowerCase().indexOf("<title");
            const titleEnd = titleStart >= 0 ? candidateHtml.indexOf("</title>", titleStart) : -1;
            const candidateTitle = titleEnd > titleStart
              ? decodeHtmlText(candidateHtml.slice(candidateHtml.indexOf(">", titleStart) + 1, titleEnd).replace(/<[^>]+>/g, "").trim())
              : "";
            const canonicalMatch = candidateHtml.match(/<link\b[^>]*rel=["']canonical["'][^>]*href=["']([^"']+)["']/i)
              || candidateHtml.match(/<link\b[^>]*href=["']([^"']+)["'][^>]*rel=["']canonical["']/i);
            const attempt = {
              url: candidate, final_url: response.url, status: response.status, title: candidateTitle,
              canonical_url: canonicalMatch?.[1] || "",
              html_bytes: new TextEncoder().encode(candidateHtml).length,
            };
            return { candidate, attempt, html: candidateHtml, title: candidateTitle, matched: sourceTitleMatchesProduct(product.name, candidateTitle, product.slug) };
          } catch (error) {
            return { candidate, attempt: { url: candidate, status: "FETCH_ERROR", error: errorInfo(error) }, matched: false };
          }
        }));
        for (const result of fetched) {
          sourceAttempts.push(result.attempt as typeof sourceAttempts[number]);
          if (!matchedSource && result.matched && result.html) {
            try {
              const finalHost = new URL(String(result.attempt.final_url || result.candidate)).hostname;
              if (!isOfficialDjiHost(finalHost)) continue;
            } catch { continue; }
            sourceUrl = String(result.attempt.final_url || result.candidate);
            html = result.html;
            sourceTitle = result.title || "";
            matchedSource = true;
          }
        }
      }
      if (!matchedSource) {
        const mismatch = sourceAttempts.find((attempt) => typeof attempt.status === "number" && attempt.status >= 200 && attempt.status < 300 && attempt.title);
        const last = sourceAttempts[sourceAttempts.length - 1];
        const error = new Error(mismatch
          ? "DJI candidates returned pages for other products; no matching product title found. Attempts: " + JSON.stringify(sourceAttempts)
          : "No matching DJI official product page was found. Tried " + sourceAttempts.length + " official URL(s).") as Error & { status?: number; code?: string; details?: unknown };
        error.status = typeof last?.status === "number" ? last.status : 404;
        error.code = mismatch ? "DJI_SOURCE_PRODUCT_MISMATCH" : "DJI_SOURCE_PAGE_NOT_FOUND";
        error.details = { source_attempts: sourceAttempts };
        throw error;
      }
      const sourceImages = extractDjiImageUrls(html);
      await supabase.from("dji_import_items").update({
        source_url: sourceUrl, source_title: sourceTitle, source_image_count: sourceImages.length,
        error_detail: { source_discovery: sourceDiscovery, source_attempts: sourceAttempts },
      }).eq("id", String(item.id));
      if (!sourceImages.length) {
        const error = new Error("No DJI CDN product images were found in the official product page HTML.") as Error & { code?: string; details?: unknown };
        error.code = "DJI_SOURCE_IMAGES_NOT_FOUND";
        error.details = { matched_source_url: sourceUrl, source_title: sourceTitle, source_attempts: sourceAttempts };
        throw error;
      }

      const { data: priorImageLogs, error: priorLogsError } = await supabase
        .from("dji_import_image_logs").select("image_index,attempt_no,status,source_url")
        .eq("import_item_id", String(item.id)).order("attempt_no", { ascending: false });
      if (priorLogsError) throw priorLogsError;
      const latestLogByImage = new Map<number, Record<string, unknown>>();
      for (const log of priorImageLogs || []) {
        const imageIndex = Number(log.image_index);
        if (!latestLogByImage.has(imageIndex)) latestLogByImage.set(imageIndex, log);
      }

      const imageResults: Array<ImageProcessResult | { image: number; status: "uploaded"; skipped: true }> = [];
      for (const [index, sourceImage] of sourceImages.entries()) {
        const imageIndex = index + 1;
        const previous = latestLogByImage.get(imageIndex);
        if (previous?.status === "uploaded" && previous.source_url === sourceImage) {
          imageResults.push({ image: imageIndex, status: "uploaded", skipped: true });
        } else {
          const attemptNo = Number(previous?.attempt_no || 0) + 1;
          const imageResult = await processImage(String(item.id), {
            id: product.id, name: product.name, slug: product.slug,
          }, imageIndex, sourceImage, attemptNo, sourceUrl);
          imageResults.push(imageResult);
        }
        const uploadedSoFar = imageResults.filter((image) => image.status === "uploaded").length;
        const failedSoFar = imageResults.length - uploadedSoFar;
        await supabase.from("dji_import_items").update({
          status: "running", stage: "image_processing",
          uploaded_count: uploadedSoFar, failed_count: failedSoFar,
        }).eq("id", String(item.id));
      }

      const uploaded = imageResults.filter((image) => image.status === "uploaded").length;
      const failed = imageResults.length - uploaded;
      const status = failed === 0 ? "completed" : "failed";
      await supabase.from("dji_import_items").update({
        status, stage: failed ? "image_processing" : "completed",
        source_title: sourceTitle, source_image_count: sourceImages.length,
        uploaded_count: uploaded, failed_count: failed,
        error_code: failed ? "IMAGE_IMPORT_FAILED" : null,
        error_message: failed ? failed + " image(s) failed. See per-image attempt logs." : null,
        error_detail: failed ? { failed_images: imageResults.filter((image) => image.status === "failed") } : {},
        finished_at: new Date().toISOString(),
      }).eq("id", String(item.id));

      results.push({
        product_id: product.id, product: product.name, slug: product.slug,
        source_title: sourceTitle, source_url: sourceUrl,
        source_image_count: sourceImages.length, uploaded, failed, status,
        import_item_id: String(item.id), images: imageResults,
      });
    } catch (error) {
      const info = errorInfo(error);
      await supabase.from("dji_import_items").update({
        status: "failed", stage: "source_lookup",
        error_code: errorCode(info), error_message: asText(info.message),
        error_detail: { ...info, source_candidates: sourceCandidates, source_discovery: sourceDiscovery }, finished_at: new Date().toISOString(),
      }).eq("id", String(item.id));
      results.push({
        product_id: product.id, product: product.name, slug: product.slug,
        source_url: sourceUrl, status: "failed", stage: "source_lookup",
        import_item_id: String(item.id), error: info,
      });
    }
  }

  if (workerJob) {
    const jobId = String(workerJob.id);
    const importItemId = String(workerJob.import_item_id);
    const { data: finalItem, error: finalItemError } = await supabase
      .from("dji_import_items").select("status,error_code,error_message,error_detail")
      .eq("id", importItemId).maybeSingle();
    if (finalItemError || !finalItem) {
      return json({ error: "Worker could not verify the finished product record", detail: errorInfo(finalItemError) }, 500);
    }
    if (finalItem.status === "completed") {
      await supabase.from("dji_gallery_repair_jobs").update({
        status: "completed", locked_at: null, finished_at: new Date().toISOString(), last_error: {},
      }).eq("id", jobId);
    } else if (Number(workerJob.attempts || 0) < Number(workerJob.max_attempts || 4)) {
      const delayMinutes = Math.min(15, Math.pow(2, Number(workerJob.attempts || 1)));
      await supabase.from("dji_import_items").update({
        status: "running", stage: "queued", finished_at: null,
      }).eq("id", importItemId);
      await supabase.from("dji_gallery_repair_jobs").update({
        status: "queued",
        available_at: new Date(Date.now() + delayMinutes * 60 * 1000).toISOString(),
        locked_at: null,
        last_error: {
          code: finalItem.error_code || "AUTO_REPAIR_ATTEMPT_FAILED",
          message: finalItem.error_message || "The product will be retried automatically.",
          detail: finalItem.error_detail || {},
        },
      }).eq("id", jobId);
    } else {
      await supabase.from("dji_gallery_repair_jobs").update({
        status: "failed", locked_at: null, finished_at: new Date().toISOString(),
        last_error: {
          code: finalItem.error_code || "AUTO_REPAIR_MAX_ATTEMPTS",
          message: finalItem.error_message || "Automatic repair reached its retry limit.",
          detail: finalItem.error_detail || {},
        },
      }).eq("id", jobId);
    }
  }

  let summary;
  try {
    summary = await updateBatchSummary(batchId);
  } catch (error) {
    return json({
      batch_id: batchId, results,
      error: "Import finished but batch summary update failed",
      detail: errorInfo(error),
    }, 500);
  }

  if (workerJob) {
    const { data: jobState } = await supabase.from("dji_gallery_repair_jobs")
      .select("status,attempts").eq("id", String(workerJob.id)).maybeSingle();
    return json({
      ok: true, worker: true, batch_id: batchId,
      product_id: String(workerJob.product_id),
      job_status: jobState?.status || "unknown",
      attempts: jobState?.attempts || workerJob.attempts,
      summary,
      results,
    });
  }

  return json({
    batch_id: batchId,
    total_products: summary.total_products,
    completed: summary.completed,
    partial: summary.partial,
    failed: summary.failed,
    status: summary.status,
    results,
  });
});