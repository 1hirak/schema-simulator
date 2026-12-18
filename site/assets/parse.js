/**
 * Schema Simulator — pure extraction, modelling and validation helpers.
 *
 * This module has no DOM or Node-only dependencies so the exact same code
 * runs in the browser and in `node --test`.
 */

const SYNTHETIC_BASE = 'https://example.com/';
const SCHEMA_SIZE_BUDGET = 50_000;
const OG_RECOMMENDED = { width: 1200, height: 630, ratio: 1200 / 630, tolerance: 0.06 };
const PAGE_TYPES = [
  'WebPage', 'AboutPage', 'ContactPage', 'CollectionPage', 'ItemPage', 'ProfilePage',
  'FAQPage', 'SearchResultsPage', 'MedicalWebPage', 'CheckoutPage', 'RealEstateListing',
];
const ARTICLE_TYPES = new Set([
  'Article', 'BlogPosting', 'NewsArticle', 'TechArticle', 'ScholarlyArticle', 'Report',
  'SocialMediaPosting', 'LiveBlogPosting', 'AnalysisNewsArticle', 'OpinionNewsArticle',
  'ReviewNewsArticle', 'BackgroundNewsArticle', 'SatiricalArticle', 'AdvertiserContentArticle',
]);
const ORG_TYPES = new Set([
  'Organization', 'ProfessionalService', 'LocalBusiness', 'Corporation', 'NewsMediaOrganization',
  'OnlineStore', 'OnlineBusiness', 'EducationalOrganization', 'GovernmentOrganization', 'NGO',
  'MedicalOrganization', 'Restaurant', 'Store', 'SportsOrganization', 'PerformingGroup',
  'EntertainmentBusiness', 'FinancialService', 'LegalService', 'HomeAndConstructionBusiness',
  'FoodEstablishment', 'HealthAndBeautyBusiness', 'AutomotiveBusiness', 'TravelAgency',
]);
const URL_STRING_KEYS = new Set([
  '@id', 'url', 'item', 'image', 'logo', 'contentUrl', 'embedUrl', 'thumbnailUrl', 'sameAs',
  'mainEntityOfPage', 'isBasedOn', 'license', 'discussionUrl', 'hasMap', 'menu',
  'acquireLicensePage', 'usageInfo', 'urlTemplate', 'serviceUrl', 'follows', 'subjectOf',
]);

/* -------------------------------------------------------------------------- */
/* Small utilities                                                            */
/* -------------------------------------------------------------------------- */

const NAMED_ENTITIES = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', copy: '©', reg: '®',
  trade: '™', mdash: '—', ndash: '–', hellip: '…', rsquo: '’', lsquo: '‘', ldquo: '“',
  rdquo: '”', middot: '·', euro: '€', pound: '£', yen: '¥', times: '×', rarr: '→',
  larr: '←', bull: '•',
};

export function decodeEntities(value) {
  return String(value == null ? '' : value).replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]+);/gi, (match, code) => {
    if (code[0] === '#') {
      const num = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      if (Number.isFinite(num) && num > 0 && num <= 0x10ffff) {
        try { return String.fromCodePoint(num); } catch { return match; }
      }
      return match;
    }
    const named = NAMED_ENTITIES[code.toLowerCase()];
    return named === undefined ? match : named;
  });
}

function collapse(value) {
  return String(value == null ? '' : value).replace(/\s+/g, ' ').trim();
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function isReference(value) {
  return isPlainObject(value) && typeof value['@id'] === 'string' && Object.keys(value).length === 1;
}

function asArray(value) {
  if (value == null) return [];
  return Array.isArray(value) ? value : [value];
}

export function getTypes(node) {
  if (!isPlainObject(node)) return [];
  const raw = node['@type'];
  const list = Array.isArray(raw) ? raw : [raw];
  return list.filter(t => typeof t === 'string' && t.trim()).map(t => t.trim().replace(/^schema:/i, ''));
}

function hasAnyType(node, types) {
  const set = types instanceof Set ? types : new Set(types);
  return getTypes(node).some(t => set.has(t));
}

function nonEmpty(value) {
  return typeof value === 'string' ? value.trim().length > 0 : value != null;
}

function toNumber(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string') return null;
  const cleaned = value.trim().replace(',', '.');
  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

function byteLength(text) {
  return new TextEncoder().encode(String(text == null ? '' : text)).length;
}

/* -------------------------------------------------------------------------- */
/* URL helpers                                                                */
/* -------------------------------------------------------------------------- */

export function absolutizeUrl(value, base) {
  if (typeof value !== 'string') return value;
  const raw = value.trim();
  if (!raw) return '';
  // Absolute URLs and non-hierarchical schemes (mailto:, tel:, data:, urn:) are kept.
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(raw)) return raw;
  try {
    return new URL(raw, base || SYNTHETIC_BASE).href;
  } catch {
    return raw;
  }
}

function safeHttpUrl(value, base) {
  if (typeof value !== 'string' || !value.trim()) return null;
  const resolved = absolutizeUrl(value, base || SYNTHETIC_BASE);
  try {
    const url = new URL(resolved);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

function urlObject(value) {
  if (!value) return null;
  try {
    const u = new URL(String(value));
    return u.protocol === 'http:' || u.protocol === 'https:' ? u : null;
  } catch {
    return null;
  }
}

function hostOf(value, { stripWww = true } = {}) {
  const u = urlObject(value);
  if (!u) return '';
  const host = u.hostname.replace(/^www\./i, '');
  return stripWww ? host : u.hostname;
}

function comparableUrl(value) {
  const u = urlObject(value);
  if (!u) return String(value || '').trim();
  const path = u.pathname.replace(/\/+$/, '') || '/';
  return `${u.protocol}//${u.host}${path}${u.search}`;
}

function isLocalReference(refId, base) {
  if (typeof refId !== 'string' || !refId) return false;
  if (refId.startsWith('#')) return true;
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(refId)) return true;
  const refUrl = urlObject(refId);
  const baseUrl = urlObject(base);
  if (!refUrl || !baseUrl) return false;
  return refUrl.origin === baseUrl.origin;
}

function resolveUrlValue(value, base) {
  if (typeof value === 'string') return absolutizeUrl(value, base);
  if (Array.isArray(value)) return value.map(v => resolveUrlValue(v, base));
  if (isPlainObject(value)) return resolveJsonLdDeep(value, base);
  return value;
}

function resolveJsonLdDeep(value, base) {
  if (Array.isArray(value)) return value.map(v => resolveJsonLdDeep(v, base));
  if (!isPlainObject(value)) return value;
  const out = {};
  for (const [key, val] of Object.entries(value)) {
    if (key === '@context') out[key] = val;
    else if (URL_STRING_KEYS.has(key)) out[key] = resolveUrlValue(val, base);
    else out[key] = resolveJsonLdDeep(val, base);
  }
  return out;
}

/* -------------------------------------------------------------------------- */
/* HTML extraction (no DOM)                                                   */
/* -------------------------------------------------------------------------- */

export function parseAttributes(attrText) {
  const attrs = {};
  const re = /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let m;
  while ((m = re.exec(String(attrText || '')))) {
    const name = m[1].toLowerCase();
    const raw = m[2] ?? m[3] ?? m[4] ?? '';
    attrs[name] = decodeEntities(raw);
  }
  return attrs;
}

function stripScriptWrappers(raw) {
  let text = String(raw == null ? '' : raw).replace(/^\uFEFF/, '').trim();
  const comment = /^<!--([\s\S]*?)-->$/.exec(text);
  if (comment) text = comment[1].trim();
  const cdata = /^\/\*<!\[CDATA\[([\s\S]*?)\]\]>\*\/$/.exec(text) || /^<!\[CDATA\[([\s\S]*?)\]\]>$/.exec(text);
  if (cdata) text = cdata[1].trim();
  return text;
}

function parseBlockRaw(raw, index) {
  const clean = stripScriptWrappers(raw);
  if (!clean) return { index, raw: clean, data: null, error: 'Empty JSON-LD block.' };
  let data;
  try {
    data = JSON.parse(clean);
  } catch (err) {
    return { index, raw: clean, data: null, error: err && err.message ? err.message : 'Invalid JSON.' };
  }
  if (!isPlainObject(data) && !Array.isArray(data)) {
    return { index, raw: clean, data: null, error: 'JSON-LD must be a JSON object or array.' };
  }
  return { index, raw: clean, data, error: null };
}

/**
 * Extract metadata and JSON-LD blocks from an HTML string.
 * Attribute order, casing, quoting styles and multiline tags are all tolerated.
 */
export function extractHtml(html) {
  const source = String(html == null ? '' : html);

  // 1. Pull out scripts first so their contents never leak into tag parsing.
  const scripts = [];
  const scriptRanges = [];
  const scriptRe = /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi;
  let sm;
  while ((sm = scriptRe.exec(source))) {
    const attrs = parseAttributes(sm[1]);
    const type = String(attrs.type || '').split(';')[0].trim().toLowerCase();
    scripts.push({ attrs, type, raw: sm[2] });
    scriptRanges.push([sm.index, sm.index + sm[0].length]);
  }

  // 2. Blank scripts/styles/comments, then read tags from the remaining markup.
  let rest = source;
  for (const [start, end] of scriptRanges) {
    rest = rest.slice(0, start) + ' '.repeat(end - start) + rest.slice(end);
  }
  rest = rest.replace(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi, ' ');
  rest = rest.replace(/<!--[\s\S]*?-->/g, ' ');

  const titleMatch = /<title\b[^>]*>([\s\S]*?)<\/title\s*>/i.exec(rest);
  const rawTitle = titleMatch ? collapse(decodeEntities(titleMatch[1])) : '';

  const metaTags = [];
  const metaRe = /<meta\b([^>]*?)\/?>/gi;
  let mm;
  while ((mm = metaRe.exec(rest))) {
    const attrs = parseAttributes(mm[1]);
    const key = attrs.property || attrs.name || attrs.itemprop || attrs['http-equiv'];
    if (!key) continue;
    metaTags.push({
      key: String(key).trim().toLowerCase(),
      content: attrs.content === undefined ? '' : String(attrs.content),
    });
  }

  let canonical = '';
  let favicon = '';
  let baseHref = '';
  const linkRe = /<link\b([^>]*?)\/?>/gi;
  let lm;
  const icons = [];
  while ((lm = linkRe.exec(rest))) {
    const attrs = parseAttributes(lm[1]);
    const rel = String(attrs.rel || '').toLowerCase().split(/\s+/).filter(Boolean);
    const href = attrs.href ? String(attrs.href) : '';
    if (!href) continue;
    if (!canonical && rel.includes('canonical')) canonical = href;
    if (rel.some(r => r === 'icon' || r === 'apple-touch-icon' || r === 'apple-touch-icon-precomposed' || r === 'mask-icon')) {
      icons.push({ rel, href });
    }
  }
  const baseMatch = /<base\b([^>]*?)\/?>/i.exec(rest);
  if (baseMatch) {
    const attrs = parseAttributes(baseMatch[1]);
    if (attrs.href) baseHref = attrs.href;
  }
  const preferredIcon = icons.find(i => i.rel.includes('icon') && !i.rel.includes('apple-touch-icon')) || icons[0];
  favicon = preferredIcon ? preferredIcon.href : '';

  const firstValue = (predicate) => {
    const hit = metaTags.find(predicate);
    return hit ? hit.content : '';
  };
  const metaDescription = collapse(firstValue(t => t.key === 'description'));

  const ogRaw = {};
  const twitterRaw = {};
  const article = { publishedTime: '', modifiedTime: '', expirationTime: '', author: '', section: '', tags: [] };
  for (const tag of metaTags) {
    if (tag.key.startsWith('og:')) {
      if (!(tag.key in ogRaw)) ogRaw[tag.key] = tag.content;
    }
    if (tag.key.startsWith('twitter:')) {
      if (!(tag.key in twitterRaw)) twitterRaw[tag.key] = tag.content;
    }
    if (tag.key.startsWith('article:') || tag.key.startsWith('og:article:')) {
      const field = tag.key.replace(/^og:/, '').slice('article:'.length);
      if (field === 'published_time') article.publishedTime = tag.content;
      else if (field === 'modified_time') article.modifiedTime = tag.content;
      else if (field === 'expiration_time') article.expirationTime = tag.content;
      else if (field === 'author') article.author = tag.content;
      else if (field === 'section') article.section = tag.content;
      else if (field === 'tag') article.tags.push(tag.content);
    }
  }

  const ldScripts = scripts.filter(s => s.type === 'application/ld+json');
  const blocks = ldScripts.map((s, i) => parseBlockRaw(s.raw, i + 1));

  return {
    title: rawTitle,
    metaDescription,
    canonical,
    favicon,
    baseHref,
    metaTags,
    ogRaw,
    twitterRaw,
    article,
    blocks,
  };
}

/* -------------------------------------------------------------------------- */
/* JSON-LD graph flattening                                                   */
/* -------------------------------------------------------------------------- */

function flattenTopLevel(data) {
  const top = [];
  const visit = (item) => {
    if (Array.isArray(item)) {
      item.forEach(visit);
      return;
    }
    if (!isPlainObject(item)) return;
    if (Array.isArray(item['@graph'])) {
      const rest = { ...item };
      delete rest['@graph'];
      delete rest['@context'];
      if (Object.keys(rest).some(k => k !== '@id')) top.push(rest);
      item['@graph'].forEach(visit);
      return;
    }
    if (!isReference(item)) top.push(item);
  };
  visit(data);
  return top;
}

function collectInlineNodes(topLevel, topIds) {
  const inline = [];

  const visitObject = (object) => {
    for (const [key, value] of Object.entries(object)) {
      if (key === '@context' || key === '@type' || key === '@id') continue;
      visitChild(value);
    }
  };

  const visitChild = (value) => {
    if (Array.isArray(value)) {
      value.forEach(visitChild);
      return;
    }
    if (!isPlainObject(value) || isReference(value)) return;
    if (getTypes(value).length > 0) {
      const id = value['@id'];
      if (id && topIds.has(id)) return;
      inline.push(value);
      visitObject(value);
    } else {
      visitObject(value);
    }
  };

  for (const node of topLevel) visitObject(node);
  return inline;
}

function buildGraphFromBlocks(blocks, base) {
  const graph = [];
  const inline = [];
  const contexts = [];
  const resolvedBlockData = [];
  for (const block of blocks) {
    if (block.error || block.data == null) continue;
    if (isPlainObject(block.data) && '@context' in block.data) contexts.push(block.data['@context']);
    else if (Array.isArray(block.data)) {
      for (const item of block.data) if (isPlainObject(item) && '@context' in item) contexts.push(item['@context']);
    }
    const resolved = resolveJsonLdDeep(block.data, base);
    resolvedBlockData.push(resolved);
    graph.push(...flattenTopLevel(resolved));
  }
  const topIds = new Set(graph.map(n => n['@id']).filter(id => typeof id === 'string' && id));
  for (const resolved of resolvedBlockData) {
    const top = flattenTopLevel(resolved);
    inline.push(...collectInlineNodes(top, topIds));
  }
  return { graph, nodes: [...graph, ...inline], inline, contexts };
}

/* -------------------------------------------------------------------------- */
/* Document model                                                             */
/* -------------------------------------------------------------------------- */

function buildIdMap(nodes) {
  const map = new Map();
  for (const node of nodes || []) {
    if (isPlainObject(node) && typeof node['@id'] === 'string' && !map.has(node['@id'])) map.set(node['@id'], node);
  }
  return map;
}

function resolveRef(value, idMap) {
  if (isReference(value) && idMap && idMap.has(value['@id'])) return idMap.get(value['@id']);
  return value;
}

function textOf(value, idMap) {
  const v = resolveRef(value, idMap);
  if (v == null) return '';
  if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') return String(v);
  if (Array.isArray(v)) return v.map(item => textOf(item, idMap)).filter(Boolean).join(', ');
  if (isPlainObject(v)) {
    for (const key of ['name', 'headline', 'legalName', 'audienceType', 'text', 'label', 'alternateName', 'url', '@id']) {
      if (nonEmpty(v[key]) && typeof v[key] !== 'object') return String(v[key]).trim();
    }
  }
  return '';
}

function urlOf(value, idMap) {
  const v = resolveRef(value, idMap);
  if (v == null) return '';
  if (typeof v === 'string') return v.trim();
  if (Array.isArray(v)) {
    for (const item of v) {
      const found = urlOf(item, idMap);
      if (found) return found;
    }
    return '';
  }
  if (isPlainObject(v)) {
    for (const key of ['url', 'contentUrl', '@id']) {
      if (typeof v[key] === 'string' && v[key].trim()) return v[key].trim();
    }
  }
  return '';
}

function extractImage(value, idMap) {
  const v = resolveRef(value, idMap);
  if (v == null) return null;
  if (Array.isArray(v)) {
    for (const item of v) {
      const img = extractImage(item, idMap);
      if (img && img.url) return img;
    }
    return null;
  }
  if (typeof v === 'string') {
    return v.trim() ? { url: v.trim(), width: null, height: null, alt: null } : null;
  }
  if (isPlainObject(v)) {
    let url = '';
    if (typeof v.url === 'string') url = v.url.trim();
    else if (isPlainObject(v.url)) url = urlOf(v.url, idMap);
    if (!url && typeof v.contentUrl === 'string') url = v.contentUrl.trim();
    if (!url && typeof v['@id'] === 'string' && /^https?:/i.test(v['@id'])) url = v['@id'];
    if (!url) return null;
    return {
      url,
      width: toNumber(v.width),
      height: toNumber(v.height),
      alt: collapse(v.caption || v.name || v.description || '') || null,
    };
  }
  return null;
}

function selectPageNode(nodes) {
  for (const type of PAGE_TYPES) {
    const hit = nodes.find(n => getTypes(n).includes(type));
    if (hit) return hit;
  }
  return nodes.find(n => getTypes(n).some(t => /Page$/.test(t) && !ORG_TYPES.has(t))) || null;
}

function findFirst(nodes, types) {
  const list = asArray(types);
  return nodes.find(n => hasAnyType(n, list)) || null;
}

function isEmptyObjectOrMissing(value) {
  if (value == null) return true;
  if (Array.isArray(value)) return value.length === 0;
  if (typeof value === 'string') return value.trim() === '';
  if (isPlainObject(value)) return Object.keys(value).length === 0;
  return false;
}

function inferTitleFromNodes(nodes, idMap) {
  const pageNode = selectPageNode(nodes);
  const candidates = [];
  if (pageNode) candidates.push(pageNode.name, pageNode.headline);
  const article = findFirst(nodes, [...ARTICLE_TYPES]);
  if (article) candidates.push(article.headline, article.name);
  const product = findFirst(nodes, ['Product']);
  if (product) candidates.push(product.name);
  const service = nodes.find(n => getTypes(n).includes('Service'));
  if (service) candidates.push(service.name);
  const org = nodes.find(n => hasAnyType(n, ORG_TYPES));
  if (org) candidates.push(org.name, org.legalName);
  const website = findFirst(nodes, ['WebSite']);
  if (website) candidates.push(website.name);
  for (const value of candidates) {
    if (typeof value === 'string' && value.trim()) return collapse(value);
  }
  return '';
}

function inferDescriptionFromNodes(nodes, idMap) {
  const pageNode = selectPageNode(nodes);
  const candidates = [];
  if (pageNode) candidates.push(pageNode.description);
  const article = findFirst(nodes, [...ARTICLE_TYPES]);
  if (article) candidates.push(article.description, article.abstract);
  const product = findFirst(nodes, ['Product']);
  if (product) candidates.push(product.description);
  const service = nodes.find(n => getTypes(n).includes('Service'));
  if (service) candidates.push(service.description);
  const org = nodes.find(n => hasAnyType(n, ORG_TYPES));
  if (org) candidates.push(org.description);
  const website = findFirst(nodes, ['WebSite']);
  if (website) candidates.push(website.description);
  for (const value of candidates) {
    if (typeof value === 'string' && value.trim()) return collapse(value);
  }
  return '';
}

function inferCanonicalRaw(data) {
  if (data == null) return '';
  const nodes = flattenTopLevel(data).filter(isPlainObject);
  const pageNode = selectPageNode(nodes);
  const candidates = [];
  if (pageNode) {
    candidates.push(pageNode.url);
    if (isPlainObject(pageNode.mainEntityOfPage)) candidates.push(pageNode.mainEntityOfPage['@id'], pageNode.mainEntityOfPage.url);
    else candidates.push(pageNode.mainEntityOfPage);
    if (typeof pageNode['@id'] === 'string' && !pageNode['@id'].includes('#')) candidates.push(pageNode['@id']);
  }
  for (const node of nodes) {
    if (hasAnyType(node, [...ARTICLE_TYPES])) {
      candidates.push(node.url);
      if (isPlainObject(node.mainEntityOfPage)) candidates.push(node.mainEntityOfPage['@id'], node.mainEntityOfPage.url);
      else candidates.push(node.mainEntityOfPage);
    }
  }
  const product = findFirst(nodes, ['Product']);
  if (product) candidates.push(product.url);
  const service = nodes.find(n => getTypes(n).includes('Service'));
  if (service) candidates.push(service.url);
  const org = nodes.find(n => hasAnyType(n, ORG_TYPES));
  if (org) candidates.push(org.url);
  const website = findFirst(nodes, ['WebSite']);
  if (website) candidates.push(website.url);
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.trim()) return candidate.trim();
  }
  return '';
}

function inferImageFromNodes(nodes, idMap) {
  const pageNode = selectPageNode(nodes);
  const article = findFirst(nodes, [...ARTICLE_TYPES]);
  const product = findFirst(nodes, ['Product']);
  const service = nodes.find(n => getTypes(n).includes('Service'));
  const org = nodes.find(n => hasAnyType(n, ORG_TYPES));
  const website = findFirst(nodes, ['WebSite']);
  const candidates = [
    pageNode && pageNode.primaryImageOfPage,
    pageNode && pageNode.image,
    article && article.image,
    product && product.image,
    service && service.image,
    org && org.image,
    org && org.logo,
    website && website.image,
  ];
  for (const candidate of candidates) {
    if (candidate == null) continue;
    const img = extractImage(candidate, idMap);
    if (img && img.url) return img;
  }
  return null;
}

const OG_EXPLICIT_KEYS = [
  'title', 'description', 'image', 'imageWidth', 'imageHeight', 'imageAlt', 'url', 'type', 'siteName', 'locale',
];
const TWITTER_EXPLICIT_KEYS = ['card', 'title', 'description', 'image', 'imageAlt', 'site', 'creator'];

function explicitFlags(tags, present) {
  const flags = {};
  for (const key of tags) flags[key] = Boolean(present[key]);
  return flags;
}

function buildDocument({
  mode, sourceUrl, canonicalLink, pageBase, titleRaw, descriptionRaw, faviconRaw,
  ogRaw, twitterRaw, article, metaTags, graph, nodes, blocks, baseWarnings, explicitMeta,
}) {
  const idMap = buildIdMap(nodes);
  const pageNode = selectPageNode(nodes);
  const articleNode = findFirst(nodes, [...ARTICLE_TYPES]);
  const productNode = findFirst(nodes, ['Product']);
  const topServiceNode = graph.find(n => getTypes(n).includes('Service')) || null;
  const orgNode = graph.find(n => hasAnyType(n, ORG_TYPES)) || nodes.find(n => hasAnyType(n, ORG_TYPES)) || null;
  const websiteNode = findFirst(nodes, ['WebSite']);

  const rawTitle = collapse(titleRaw || '');
  const rawDescription = collapse(descriptionRaw || '');
  const inferredTitle = inferTitleFromNodes(nodes, idMap);
  const inferredDescription = inferDescriptionFromNodes(nodes, idMap);

  const explicitOg = {
    title: collapse(ogRaw['og:title'] || ''),
    description: collapse(ogRaw['og:description'] || ''),
    image: safeHttpUrl(ogRaw['og:image'], pageBase) || '',
    imageWidth: toNumber(ogRaw['og:image:width']),
    imageHeight: toNumber(ogRaw['og:image:height']),
    imageAlt: collapse(ogRaw['og:image:alt'] || ''),
    url: safeHttpUrl(ogRaw['og:url'], pageBase) || '',
    type: collapse(ogRaw['og:type'] || ''),
    siteName: collapse(ogRaw['og:site_name'] || ''),
    locale: collapse(ogRaw['og:locale'] || ''),
  };
  const explicitTw = {
    card: collapse(twitterRaw['twitter:card'] || '').toLowerCase(),
    title: collapse(twitterRaw['twitter:title'] || ''),
    description: collapse(twitterRaw['twitter:description'] || ''),
    image: safeHttpUrl(twitterRaw['twitter:image'] || twitterRaw['twitter:image:src'], pageBase) || '',
    imageWidth: toNumber(twitterRaw['twitter:image:width']),
    imageHeight: toNumber(twitterRaw['twitter:image:height']),
    imageAlt: collapse(twitterRaw['twitter:image:alt'] || ''),
    site: collapse(twitterRaw['twitter:site'] || ''),
    creator: collapse(twitterRaw['twitter:creator'] || ''),
  };

  // Page-level basics, with documented fallbacks for previews.
  const title = rawTitle || explicitOg.title || inferredTitle || '';
  const description = rawDescription || explicitOg.description || inferredDescription || '';

  const rawCanonicalLink = safeHttpUrl(canonicalLink, pageBase) || '';
  const jsonLdCanonicalRaw = inferCanonicalRaw({ '@graph': graph });
  const jsonLdCanonical = safeHttpUrl(jsonLdCanonicalRaw, pageBase) || '';
  const explicitOgUrl = explicitOg.url;
  const canonical = rawCanonicalLink || explicitOgUrl || jsonLdCanonical || null;

  const jsonImage = inferImageFromNodes(nodes, idMap);
  const effectiveImage = explicitOg.image || explicitTw.image || (jsonImage && jsonImage.url) || '';
  const effectiveImageWidth = explicitOg.image ? explicitOg.imageWidth : (explicitTw.image ? explicitTw.imageWidth : (jsonImage ? jsonImage.width : null));
  const effectiveImageHeight = explicitOg.image ? explicitOg.imageHeight : (explicitTw.image ? explicitTw.imageHeight : (jsonImage ? jsonImage.height : null));
  const effectiveImageAlt = explicitOg.imageAlt || explicitTw.imageAlt || (jsonImage && jsonImage.alt) || '';

  const host = hostOf(canonical || sourceUrl || pageBase);
  const siteName = explicitOg.siteName
    || (websiteNode && textOf(websiteNode.name, idMap))
    || (orgNode && textOf(orgNode.name, idMap))
    || host
    || '';

  const fallbackImageSrc = explicitOg.image ? 'og' : (explicitTw.image ? 'twitter' : (jsonImage ? 'jsonld' : null));

  const og = {
    title: explicitOg.title || title || '',
    description: explicitOg.description || description || '',
    image: effectiveImage || null,
    imageWidth: effectiveImageWidth,
    imageHeight: effectiveImageHeight,
    imageAlt: effectiveImageAlt || null,
    url: explicitOg.url || canonical || sourceUrl || null,
    type: explicitOg.type || (articleNode ? 'article' : 'website'),
    siteName: explicitOg.siteName || siteName || '',
    locale: explicitOg.locale || null,
    imageSource: fallbackImageSrc,
  };
  const twitter = {
    card: explicitTw.card || (effectiveImage ? 'summary_large_image' : 'summary'),
    title: explicitTw.title || og.title || '',
    description: explicitTw.description || og.description || '',
    image: explicitTw.image || effectiveImage || null,
    imageAlt: explicitTw.imageAlt || effectiveImageAlt || null,
    site: explicitTw.site || '',
    creator: explicitTw.creator || '',
    imageSource: explicitTw.image ? 'twitter' : (explicitOg.image ? 'og' : (jsonImage ? 'jsonld' : null)),
  };

  const meta = {
    mode,
    hasTitle: mode === 'jsonld' ? Boolean(title) : Boolean(rawTitle),
    hasDescription: mode === 'jsonld' ? Boolean(description) : Boolean(rawDescription),
    hasCanonical: mode === 'jsonld' ? Boolean(canonical) : Boolean(rawCanonicalLink),
    explicitOg: explicitFlags(OG_EXPLICIT_KEYS, {
      title: explicitOg.title, description: explicitOg.description, image: explicitOg.image,
      imageWidth: explicitOg.imageWidth != null, imageHeight: explicitOg.imageHeight != null,
      imageAlt: explicitOg.imageAlt, url: explicitOg.url, type: explicitOg.type,
      siteName: explicitOg.siteName, locale: explicitOg.locale,
    }),
    explicitTwitter: explicitFlags(TWITTER_EXPLICIT_KEYS, {
      card: explicitTw.card, title: explicitTw.title, description: explicitTw.description,
      image: explicitTw.image, imageAlt: explicitTw.imageAlt, site: explicitTw.site, creator: explicitTw.creator,
    }),
  };

  const doc = {
    sourceUrl: sourceUrl || canonical || null,
    baseUrl: pageBase,
    title,
    description,
    canonical,
    siteName,
    favicon: faviconRaw ? (absolutizeUrl(faviconRaw, pageBase) || null) : null,
    og,
    twitter,
    article: {
      publishedTime: article?.publishedTime || textOf(articleNode?.datePublished, idMap) || null,
      modifiedTime: article?.modifiedTime || textOf(articleNode?.dateModified, idMap) || null,
      author: article?.author || null,
      section: article?.section || textOf(articleNode?.articleSection, idMap) || null,
      tags: article?.tags || [],
    },
    graph,
    nodes,
    blocks,
    metaTags,
    meta,
    warnings: [],
  };
  doc.warnings = finalizeWarnings(doc, baseWarnings, explicitMeta);
  return doc;
}

function socialDiagnostics(doc) {
  const diagnostics = [];
  const explicitOg = doc.meta?.explicitOg || {};
  const explicitTw = doc.meta?.explicitTwitter || {};
  const add = (code, message, platform) => diagnostics.push({ code, severity: 'warning', message, platform: platform || 'social' });

  if (!explicitOg.title) add('og-title-missing', 'Missing og:title — Facebook and LinkedIn will fall back to the page title.', 'facebook');
  if (!explicitOg.description) add('og-description-missing', 'Missing og:description — social cards will fall back to the page description.', 'facebook');
  if (!explicitOg.image) add('og-image-missing', 'Missing og:image — social cards need an absolute 1200×630 image for a large preview.', 'facebook');
  if (!explicitOg.url) add('og-url-missing', 'Missing og:url — add the canonical URL so shares point to the right address.', 'facebook');

  if (explicitOg.image) {
    const hasBoth = explicitOg.imageWidth && explicitOg.imageHeight;
    const width = doc.og.imageWidth;
    const height = doc.og.imageHeight;
    if (!hasBoth || !(width > 0) || !(height > 0)) {
      add('og-image-dimensions-missing', 'og:image:width and og:image:height are not both set — add 1200 × 630 so platforms can render a large card without guessing.', 'facebook');
    } else {
      if (width < OG_RECOMMENDED.width || height < OG_RECOMMENDED.height) {
        add('og-image-too-small', `og:image is ${width}×${height}; recommended minimum is 1200×630 for large social cards.`, 'facebook');
      }
      const ratio = width / height;
      if (Math.abs(ratio - OG_RECOMMENDED.ratio) > OG_RECOMMENDED.tolerance) {
        add('og-image-ratio', `og:image is ${width}×${height} (${ratio.toFixed(2)}:1); recommended ratio is 1.91:1 (1200×630).`, 'facebook');
      }
    }
    if (!explicitOg.imageAlt) add('og-image-alt-missing', 'Missing og:image:alt — add descriptive alt text for accessibility and link previews.', 'facebook');
  }

  const titleLength = [...String(doc.og.title || '')].length;
  if (titleLength > 60) add('title-too-long', `og:title is ${titleLength} characters; social cards and search results often truncate after ~60.`, 'facebook');
  const descLength = [...String(doc.og.description || '')].length;
  if (descLength > 160) add('description-too-long', `og:description is ${descLength} characters; cards often truncate after ~160.`, 'linkedin');

  if (explicitOg.url && doc.canonical && doc.og.url && comparableUrl(doc.og.url) !== comparableUrl(doc.canonical)) {
    add('og-url-canonical-mismatch', `og:url (${doc.og.url}) does not match the canonical URL (${doc.canonical}).`, 'facebook');
  }
  if (!explicitTw.card) add('twitter-card-missing', 'Missing twitter:card — X will guess a card layout; set summary_large_image or summary explicitly.', 'x');
  return diagnostics;
}

function finalizeWarnings(doc, baseWarnings, explicitMeta) {
  const warnings = [...(baseWarnings || [])];
  if (explicitMeta) {
    if (!doc.meta.hasTitle) warnings.push('Missing <title> tag.');
    if (!doc.meta.hasDescription) warnings.push('Missing meta description.');
    if (!doc.meta.hasCanonical) warnings.push('Missing canonical link.');
  }
  warnings.push(...socialDiagnostics(doc).map(w => w.message));
  return [...new Set(warnings)];
}

function resolveBasesFromHtml(extraction, options) {
  const sourceUrl = safeHttpUrl(options.sourceUrl, undefined);
  const seedBase = sourceUrl || SYNTHETIC_BASE;
  const explicitBaseRaw = options.baseUrl ? absolutizeUrl(String(options.baseUrl).trim(), seedBase) : '';
  const explicitBase = explicitBaseRaw ? explicitBaseRaw : '';
  const htmlBase = extraction.baseHref ? absolutizeUrl(extraction.baseHref, explicitBase || sourceUrl || SYNTHETIC_BASE) : '';
  const canonical = extraction.canonical
    ? absolutizeUrl(extraction.canonical, explicitBase || htmlBase || sourceUrl || SYNTHETIC_BASE)
    : '';
  const pageBase = explicitBase || (safeHttpUrl(canonical) || '') || htmlBase || sourceUrl || SYNTHETIC_BASE;
  return { sourceUrl, explicitBase, htmlBase, canonical, pageBase };
}

/**
 * Parse an HTML document into the normalised model.
 * @param {string} html
 * @param {{ sourceUrl?: string, baseUrl?: string }} [options]
 */
export function parseHtml(html, options = {}) {
  const extraction = extractHtml(html);
  const { sourceUrl, canonical: resolvedCanonical, pageBase } = resolveBasesFromHtml(extraction, options);
  const { graph, nodes } = buildGraphFromBlocks(extraction.blocks, pageBase);

  const baseWarnings = [];
  if (extraction.blocks.length === 0) baseWarnings.push('No JSON-LD blocks found in the HTML.');
  for (const block of extraction.blocks) {
    if (block.error) baseWarnings.push(`JSON-LD block ${block.index} is invalid: ${block.error}`);
  }

  return buildDocument({
    mode: 'html',
    sourceUrl,
    canonicalLink: resolvedCanonical,
    pageBase,
    titleRaw: extraction.title,
    descriptionRaw: extraction.metaDescription,
    faviconRaw: extraction.favicon,
    ogRaw: extraction.ogRaw,
    twitterRaw: extraction.twitterRaw,
    article: extraction.article,
    metaTags: extraction.metaTags,
    graph,
    nodes,
    blocks: extraction.blocks,
    baseWarnings,
    explicitMeta: true,
  });
}

/**
 * Parse JSON-LD directly (object, array, or JSON string) without an HTML page.
 * @param {string|object|Array} input
 * @param {{ sourceUrl?: string, baseUrl?: string }} [options]
 */
export function parseJsonLd(input, options = {}) {
  let raw;
  let parsed;
  let error = null;
  if (typeof input === 'string') {
    raw = stripScriptWrappers(input);
  } else if (input !== null && typeof input === 'object') {
    raw = JSON.stringify(input, null, 2);
    parsed = input;
  } else {
    raw = String(input ?? '').trim();
    error = 'JSON-LD must be a JSON object or array.';
  }

  const blocks = [];
  if (!error) {
    if (typeof input === 'string') {
      if (!raw) {
        error = 'Empty JSON-LD input.';
      } else {
        try {
          parsed = JSON.parse(raw);
        } catch (err) {
          error = err && err.message ? err.message : 'Invalid JSON.';
        }
      }
    }
    if (!error && !isPlainObject(parsed) && !Array.isArray(parsed)) {
      error = 'JSON-LD must be a JSON object or array.';
      parsed = null;
    }
    blocks.push({ index: 1, raw, data: error ? null : parsed, error });
  } else {
    blocks.push({ index: 1, raw, data: null, error });
  }

  const sourceUrl = safeHttpUrl(options.sourceUrl, undefined);
  const explicitBaseRaw = options.baseUrl ? absolutizeUrl(String(options.baseUrl).trim(), sourceUrl || SYNTHETIC_BASE) : '';
  let pageBase = explicitBaseRaw || sourceUrl || SYNTHETIC_BASE;
  let canonical = null;

  if (!error) {
    const rawCanonical = inferCanonicalRaw(parsed);
    if (rawCanonical) {
      const resolved = absolutizeUrl(rawCanonical, explicitBaseRaw || sourceUrl || SYNTHETIC_BASE);
      canonical = safeHttpUrl(resolved, pageBase);
      if (!explicitBaseRaw && !sourceUrl && canonical) pageBase = canonical;
    }
  }

  const baseWarnings = [];
  if (error) baseWarnings.push(`JSON-LD block 1 is invalid: ${error}`);
  const { graph, nodes } = buildGraphFromBlocks(blocks, pageBase);

  const doc = buildDocument({
    mode: 'jsonld',
    sourceUrl,
    canonicalLink: canonical,
    pageBase,
    titleRaw: '',
    descriptionRaw: '',
    faviconRaw: '',
    ogRaw: {},
    twitterRaw: {},
    article: { publishedTime: '', modifiedTime: '', expirationTime: '', author: '', section: '', tags: [] },
    metaTags: [],
    graph,
    nodes,
    blocks,
    baseWarnings,
    explicitMeta: false,
  });
  if (!error) {
    if (!doc.title) doc.warnings.unshift('Could not infer a page title from the JSON-LD.');
    if (!doc.canonical) doc.warnings.unshift('Could not infer a canonical URL from the JSON-LD.');
  }
  return doc;
}

/* -------------------------------------------------------------------------- */
/* Google Search model                                                        */
/* -------------------------------------------------------------------------- */

function joinAddress(address, idMap) {
  const a = resolveRef(address, idMap);
  if (a == null) return '';
  if (typeof a === 'string') return collapse(a);
  if (Array.isArray(a)) return a.map(item => joinAddress(item, idMap)).filter(Boolean).join('; ');
  if (!isPlainObject(a)) return '';
  const country = a.addressCountry;
  const countryName = isPlainObject(country) ? (country.name || country['@id'] || '') : country;
  return [
    a.streetAddress, a.addressLocality, a.addressRegion, a.postalCode, countryName,
  ].filter(Boolean).map(v => String(v).trim()).filter(Boolean).join(', ');
}

function availabilityOf(value) {
  if (!value) return '';
  return String(value).replace(/^https?:\/\/schema\.org\//i, '').replace(/^schema:/i, '');
}

function normalizeOffer(offerRaw, idMap) {
  const offer = resolveRef(offerRaw, idMap);
  if (!isPlainObject(offer)) return null;
  const priceSpec = resolveRef(offer.priceSpecification, idMap);
  const prices = [];
  if (priceSpec && isPlainObject(priceSpec)) {
    if (priceSpec.price != null) prices.push(String(priceSpec.price));
    if (priceSpec.minPrice != null) prices.push(String(priceSpec.minPrice));
  }
  const itemOffered = resolveRef(offer.itemOffered, idMap);
  const seller = resolveRef(offer.seller, idMap);
  return {
    type: getTypes(offer).join(' / ') || 'Offer',
    name: collapse(offer.name || textOf(itemOffered, idMap) || ''),
    description: collapse(offer.description || (isPlainObject(itemOffered) ? textOf(itemOffered.description, idMap) : '') || ''),
    price: offer.price != null ? String(offer.price) : (priceSpec && priceSpec.price != null ? String(priceSpec.price) : null),
    priceCurrency: offer.priceCurrency || (priceSpec && priceSpec.priceCurrency) || null,
    lowPrice: offer.lowPrice != null ? String(offer.lowPrice) : null,
    highPrice: offer.highPrice != null ? String(offer.highPrice) : null,
    offerCount: offer.offerCount != null ? toNumber(offer.offerCount) : null,
    availability: availabilityOf(offer.availability) || null,
    priceValidUntil: offer.priceValidUntil || null,
    url: urlOf(offer.url, idMap) || (isPlainObject(itemOffered) ? urlOf(itemOffered.url, idMap) : '') || null,
    seller: seller ? textOf(seller, idMap) || null : null,
    itemOffered: itemOffered ? textOf(itemOffered, idMap) || null : null,
    itemOfferedType: isPlainObject(itemOffered) ? getTypes(itemOffered).join(' / ') || null : null,
  };
}

function normalizeOffers(value, idMap) {
  const list = asArray(resolveRef(value, idMap));
  const out = [];
  for (const item of list) {
    const offer = normalizeOffer(item, idMap);
    if (offer) out.push(offer);
  }
  return out;
}

function extractBreadcrumb(node, idMap) {
  if (!node) return { items: [] };
  const rawItems = asArray(resolveRef(node.itemListElement, idMap));
  const items = rawItems.map((raw, index) => {
    const entry = resolveRef(raw, idMap);
    if (!isPlainObject(entry)) return null;
    const pos = toNumber(entry.position);
    const itemVal = resolveRef(entry.item, idMap);
    let itemUrl = '';
    if (typeof itemVal === 'string') itemUrl = itemVal;
    else if (isPlainObject(itemVal)) itemUrl = urlOf(itemVal.url, idMap) || (typeof itemVal['@id'] === 'string' && !itemVal['@id'].includes('#') ? itemVal['@id'] : '');
    if (!itemUrl && typeof entry.item === 'string') itemUrl = entry.item;
    return {
      position: pos != null ? pos : index + 1,
      name: collapse(entry.name || (isPlainObject(itemVal) ? textOf(itemVal.name, idMap) : '') || ''),
      url: itemUrl || null,
      originalIndex: index,
    };
  }).filter(Boolean);
  items.sort((a, b) => (a.position - b.position) || (a.originalIndex - b.originalIndex));
  return { items: items.map(({ originalIndex, ...rest }) => rest) };
}

function extractFaq(node, idMap) {
  if (!node) return null;
  const questions = asArray(resolveRef(node.mainEntity, idMap)).map((raw) => {
    const q = resolveRef(raw, idMap);
    if (!isPlainObject(q)) return { question: collapse(String(raw ?? '')), answer: '' };
    const ans = resolveRef(q.acceptedAnswer, idMap);
    let answer = '';
    if (typeof ans === 'string') answer = ans;
    else if (isPlainObject(ans)) answer = collapse(ans.text || ans.name || '');
    return { question: collapse(q.name || q.headline || ''), answer };
  });
  return { type: getTypes(node).join(' / '), questions };
}

function extractArticle(node, idMap) {
  if (!node) return null;
  const authorsRaw = asArray(node.author).map(a => resolveRef(a, idMap));
  const authors = authorsRaw.map((a) => {
    if (typeof a === 'string') return { name: collapse(a), url: null, type: null };
    if (!isPlainObject(a)) return null;
    return {
      name: collapse(a.name || textOf(a, idMap) || ''),
      url: urlOf(a.url, idMap) || (typeof a['@id'] === 'string' && !a['@id'].includes('#') ? a['@id'] : null),
      type: getTypes(a).join(' / ') || null,
    };
  }).filter(Boolean);
  const publisher = resolveRef(node.publisher, idMap);
  const image = extractImage(node.image, idMap);
  return {
    type: getTypes(node).join(' / ') || 'Article',
    headline: collapse(node.headline || node.name || ''),
    description: collapse(node.description || node.abstract || ''),
    authors,
    author: authors.map(a => a.name).filter(Boolean).join(', '),
    datePublished: node.datePublished || null,
    dateModified: node.dateModified || null,
    image,
    publisher: publisher ? { name: textOf(publisher, idMap) || null, type: isPlainObject(publisher) ? getTypes(publisher).join(' / ') || null : null, logo: nameOfLogo(publisher, idMap) } : null,
    keywords: Array.isArray(node.keywords) ? node.keywords.join(', ') : (node.keywords || null),
    articleSection: node.articleSection || null,
    wordCount: node.wordCount != null ? toNumber(node.wordCount) : null,
    url: urlOf(node.url, idMap) || null,
    isAccessibleForFree: node.isAccessibleForFree ?? null,
  };
}

function nameOfLogo(value, idMap) {
  if (!isPlainObject(value)) return null;
  const v = resolveRef(value, idMap);
  if (!isPlainObject(v)) return null;
  const img = extractImage(v.logo, idMap);
  return img ? img.url : null;
}

function extractRating(ratingRaw, idMap) {
  const r = resolveRef(ratingRaw, idMap);
  if (!isPlainObject(r)) return null;
  return {
    value: toNumber(r.ratingValue),
    count: toNumber(r.ratingCount ?? r.reviewCount ?? r.ratingCount),
    reviewCount: toNumber(r.reviewCount),
    ratingCount: toNumber(r.ratingCount),
    best: toNumber(r.bestRating) ?? 5,
    worst: toNumber(r.worstRating) ?? 1,
  };
}

function extractProduct(node, idMap) {
  if (!node) return null;
  const offers = normalizeOffers(node.offers, idMap);
  const rating = extractRating(node.aggregateRating, idMap);
  const reviews = asArray(resolveRef(node.review, idMap)).map((raw) => {
    const r = resolveRef(raw, idMap);
    if (!isPlainObject(r)) return null;
    const reviewRating = extractRating(r.reviewRating, idMap);
    return {
      author: textOf(r.author, idMap) || 'Anonymous',
      rating: reviewRating ? reviewRating.value : null,
      body: collapse(r.reviewBody || r.description || ''),
      datePublished: r.datePublished || null,
      name: collapse(r.name || ''),
    };
  }).filter(Boolean);
  return {
    type: getTypes(node).join(' / ') || 'Product',
    name: collapse(node.name || ''),
    description: collapse(node.description || ''),
    image: extractImage(node.image, idMap),
    brand: textOf(node.brand, idMap) || null,
    sku: node.sku || node.mpn || node.gtin || null,
    category: node.category || null,
    url: urlOf(node.url, idMap) || null,
    offers,
    priceRange: priceRangeOf(offers),
    rating,
    reviews,
  };
}

function priceRangeOf(offers) {
  const first = offers.find(o => o.price != null || o.lowPrice != null || o.highPrice != null);
  if (!first) return null;
  if (first.price != null) return { price: first.price, currency: first.priceCurrency, availability: first.availability };
  if (first.lowPrice != null && first.highPrice != null && first.lowPrice !== first.highPrice) {
    return { price: `${first.lowPrice}–${first.highPrice}`, currency: first.priceCurrency, availability: first.availability };
  }
  return { price: first.lowPrice ?? first.highPrice, currency: first.priceCurrency, availability: first.availability };
}

function extractService(node, idMap) {
  if (!node) return null;
  const providerRaw = node.provider;
  const provider = resolveRef(providerRaw, idMap);
  const catalog = resolveRef(node.hasOfferCatalog, idMap);
  const offers = [];
  if (isPlainObject(catalog)) {
    for (const rawItem of asArray(resolveRef(catalog.itemListElement, idMap))) {
      const item = resolveRef(rawItem, idMap);
      if (!isPlainObject(item)) continue;
      const offered = resolveRef(item.itemOffered, idMap);
      if (getTypes(item).some(t => /Offer/.test(t)) || item.price != null || item.itemOffered) {
        const offer = normalizeOffer(item, idMap);
        if (offer) offers.push(offer);
      } else if (isPlainObject(offered)) {
        offers.push({
          type: getTypes(offered).join(' / ') || 'Service',
          name: collapse(offered.name || item.name || ''),
          description: collapse(offered.description || item.description || ''),
          price: null, priceCurrency: null, lowPrice: null, highPrice: null, offerCount: null,
          availability: null, priceValidUntil: null, url: urlOf(offered.url, idMap) || null,
          seller: null, itemOffered: null, itemOfferedType: null,
        });
      } else {
        offers.push({
          type: getTypes(item).join(' / ') || 'Offer',
          name: collapse(item.name || ''),
          description: collapse(item.description || ''),
          price: null, priceCurrency: null, lowPrice: null, highPrice: null, offerCount: null,
          availability: null, priceValidUntil: null, url: urlOf(item.url, idMap) || null,
          seller: null, itemOffered: null, itemOfferedType: null,
        });
      }
    }
  }
  if (offers.length === 0 && node.offers != null) offers.push(...normalizeOffers(node.offers, idMap));
  return {
    type: getTypes(node).join(' / ') || 'Service',
    name: collapse(node.name || ''),
    serviceType: textOf(node.serviceType, idMap) || null,
    description: collapse(node.description || ''),
    url: urlOf(node.url, idMap) || null,
    provider: providerRaw != null ? {
      id: isReference(providerRaw) ? providerRaw['@id'] : (isPlainObject(provider) && typeof provider['@id'] === 'string' ? provider['@id'] : null),
      name: textOf(provider, idMap) || null,
      type: isPlainObject(provider) ? getTypes(provider).join(' / ') || null : null,
      url: isPlainObject(provider) ? urlOf(provider.url, idMap) || null : null,
    } : null,
    areaServed: textOf(node.areaServed, idMap) || null,
    audience: textOf(node.audience, idMap) || null,
    catalogName: isPlainObject(catalog) ? collapse(catalog.name || '') || null : null,
    offers,
  };
}

function extractOrganization(node, idMap) {
  if (!node) return null;
  const types = getTypes(node);
  const logo = extractImage(node.logo, idMap);
  const image = extractImage(node.image, idMap);
  return {
    type: types.join(' / ') || 'Organization',
    isProfessionalService: types.includes('ProfessionalService'),
    name: collapse(node.name || ''),
    legalName: collapse(node.legalName || '') || null,
    url: urlOf(node.url, idMap) || null,
    logo: logo ? logo.url : null,
    image: image ? image.url : null,
    description: collapse(node.description || '') || null,
    email: node.email || null,
    telephone: node.telephone || null,
    priceRange: node.priceRange || null,
    address: joinAddress(node.address, idMap) || null,
    areaServed: textOf(node.areaServed, idMap) || null,
    knowsAbout: asArray(node.knowsAbout).map(k => textOf(k, idMap)).filter(Boolean),
    sameAs: asArray(node.sameAs).filter(s => typeof s === 'string'),
    foundingDate: node.foundingDate || null,
    founder: textOf(node.founder, idMap) || null,
  };
}

function extractItemList(node, idMap) {
  const entries = asArray(resolveRef(node.itemListElement, idMap)).map((raw, index) => {
    const entry = resolveRef(raw, idMap);
    if (!isPlainObject(entry)) return null;
    const item = resolveRef(entry.item, idMap);
    const name = collapse(entry.name || (isPlainObject(item) ? (item.name || item.headline) : '') || textOf(item, idMap) || '');
    let url = '';
    if (typeof entry.item === 'string' && !/^https?:/i.test(entry.item) && name && entry.item === name) url = '';
    else url = urlOf(entry.item, idMap) || urlOf(entry.url, idMap) || '';
    const desc = collapse(entry.description || (isPlainObject(item) ? item.description : '') || '');
    const position = toNumber(entry.position);
    return { name, url: url || null, description: desc || null, position: position != null ? position : index + 1, originalIndex: index };
  }).filter(Boolean);
  entries.sort((a, b) => (a.position - b.position) || (a.originalIndex - b.originalIndex));
  return {
    type: getTypes(node).join(' / ') || 'ItemList',
    name: collapse(node.name || '') || null,
    numberOfItems: toNumber(node.numberOfItems),
    items: entries.map(({ originalIndex, ...rest }) => rest),
  };
}

/**
 * Build the Google Search preview model from a parsed document.
 */
export function buildGoogleModel(doc) {
  const nodes = doc.nodes || doc.graph || [];
  const idMap = buildIdMap(nodes);
  const pageNode = selectPageNode(nodes);
  const breadcrumbNode = findFirst(nodes, ['BreadcrumbList']);
  const faqNode = findFirst(nodes, ['FAQPage']);
  const articleNode = findFirst(nodes, [...ARTICLE_TYPES]);
  const productNode = findFirst(nodes, ['Product']);
  const serviceNode = nodes.find(n => getTypes(n).includes('Service')) || null;
  const orgNode = nodes.find(n => hasAnyType(n, ORG_TYPES)) || null;
  const itemListNodes = nodes.filter(n => getTypes(n).includes('ItemList'));
  const standaloneOffers = (doc.graph || []).filter(n => getTypes(n).includes('Offer')).map(n => normalizeOffer(n, idMap)).filter(Boolean);

  const breadcrumbs = extractBreadcrumb(breadcrumbNode, idMap);
  const faq = extractFaq(faqNode, idMap);
  const article = extractArticle(articleNode, idMap);
  const product = extractProduct(productNode, idMap);
  const service = extractService(serviceNode, idMap);
  const organization = extractOrganization(orgNode, idMap);
  const itemLists = itemListNodes.map(n => extractItemList(n, idMap)).filter(l => l.items.length > 0);

  const canonical = doc.canonical || (pageNode ? urlOf(pageNode.url, idMap) : '') || doc.sourceUrl || null;
  const host = hostOf(canonical || doc.sourceUrl || doc.baseUrl) || 'example.com';
  const siteName = doc.siteName || host;
  let displayUrl = host;
  if (breadcrumbs.items.length) {
    let names = breadcrumbs.items.map(i => i.name).filter(Boolean);
    if (names.length > 1 && names[0].toLowerCase() === 'home') names = names.slice(1);
    if (names.length) displayUrl = `${host} › ${names.join(' › ')}`;
  } else {
    const u = urlObject(canonical || doc.sourceUrl);
    if (u) {
      const segments = u.pathname.split('/').filter(Boolean).map(seg => {
        try { return decodeURIComponent(seg); } catch { return seg; }
      });
      if (segments.length) displayUrl = `${host} › ${segments.join(' › ')}`;
    }
  }

  const title = doc.title || (pageNode ? textOf(pageNode.name, idMap) : '') || '';
  const description = doc.description || (pageNode ? textOf(pageNode.description, idMap) : '') || '';

  const eligibility = [];
  const badges = [];
  if (faq && faq.questions.length) {
    eligibility.push({
      key: 'faq', label: 'FAQ', status: 'limited',
      note: 'FAQ rich results are limited to authoritative government and health sites. FAQ markup still helps answer engines and entity understanding.',
    });
    badges.push('FAQ rich result limited to gov/health sites');
  }
  if (breadcrumbs.items.length) {
    eligibility.push({ key: 'breadcrumbs', label: 'Breadcrumbs', status: 'eligible', note: 'Breadcrumb rich results are eligible when the BreadcrumbList is valid.' });
    badges.push('Breadcrumbs eligible');
  }
  if (article) {
    eligibility.push({ key: 'article', label: 'Article', status: 'eligible', note: 'Article rich results are eligible when headline, author, datePublished and image are valid.' });
    badges.push('Article rich result eligible');
  }
  if (product) {
    eligibility.push({ key: 'product', label: 'Product', status: 'eligible', note: 'Product rich results and merchant listing experiences are eligible when offers, price and ratings are valid.' });
    badges.push('Product rich result eligible');
  }
  if (service || organization) {
    eligibility.push({ key: 'entity', label: 'Entity markup', status: 'entity', note: 'Organization and Service markup are entity / AEO markup — Google uses them to understand the entity, not to trigger a special rich result.' });
    badges.push('Entity markup (no special rich result)');
  }
  if (itemLists.length) {
    eligibility.push({ key: 'itemlist', label: 'ItemList', status: 'info', note: 'ItemList describes a collection; carousel-style experiences may apply in specific contexts when valid.' });
    badges.push('ItemList markup');
  }
  if (standaloneOffers.length) {
    eligibility.push({ key: 'offer', label: 'Offer', status: 'info', note: 'Standalone Offer nodes describe pricing; pair them with a Product or Service for richer experiences.' });
    badges.push('Offer markup');
  }
  if (eligibility.length === 0) {
    eligibility.push({ key: 'none', label: 'No rich-result types', status: 'info', note: 'No FAQPage, BreadcrumbList, Article, Product, Service, Organization or ItemList schema was found.' });
  }

  return {
    pageNode,
    pageType: pageNode ? getTypes(pageNode).join(' / ') : null,
    title,
    description,
    canonical,
    host,
    siteName,
    displayUrl,
    favicon: doc.favicon || null,
    breadcrumbs,
    faq,
    article,
    product,
    service,
    organization,
    itemLists,
    standaloneOffers,
    eligibility,
    badges,
    counts: {
      faq: faq ? faq.questions.length : 0,
      breadcrumbs: breadcrumbs.items.length,
      offers: (product ? product.offers.length : 0) + (service ? service.offers.length : 0) + standaloneOffers.length,
      itemLists: itemLists.length,
    },
  };
}

/* -------------------------------------------------------------------------- */
/* Social model                                                               */
/* -------------------------------------------------------------------------- */

function explicitTagsMap(doc) {
  const map = new Map();
  for (const tag of doc.metaTags || []) {
    if (!map.has(tag.key)) map.set(tag.key, tag.content);
  }
  return map;
}

export function buildSocialModel(doc) {
  const explicitOg = doc.meta?.explicitOg || {};
  const explicitTw = doc.meta?.explicitTwitter || {};
  const rawTags = explicitTagsMap(doc);
  const effectiveImage = doc.og.image || doc.twitter.image || null;
  const targetUrl = doc.og.url || doc.canonical || doc.sourceUrl || '';
  const domain = hostOf(targetUrl) || hostOf(doc.sourceUrl) || hostOf(doc.baseUrl) || 'example.com';
  const imageWidth = doc.og.imageWidth ?? doc.twitter.imageWidth ?? null;
  const imageHeight = doc.og.imageHeight ?? doc.twitter.imageHeight ?? null;
  const imageAlt = doc.og.imageAlt || doc.twitter.imageAlt || '';

  const platforms = {
    facebook: {
      name: 'Facebook',
      domain,
      url: targetUrl,
      title: doc.og.title || doc.title || 'Untitled page',
      description: doc.og.description || doc.description || '',
      image: effectiveImage,
      imageWidth,
      imageHeight,
      imageAlt,
      siteName: doc.og.siteName || doc.siteName || domain,
    },
    x: {
      name: 'X (Twitter)',
      domain,
      url: targetUrl,
      card: doc.twitter.card || 'summary',
      layout: doc.twitter.card === 'summary' ? 'summary' : 'large',
      title: doc.twitter.title || doc.og.title || doc.title || 'Untitled page',
      description: doc.twitter.description || doc.og.description || doc.description || '',
      image: doc.twitter.image || effectiveImage,
      imageWidth,
      imageHeight,
      imageAlt,
      site: doc.twitter.site || '',
      creator: doc.twitter.creator || '',
    },
    linkedin: {
      name: 'LinkedIn',
      domain,
      url: targetUrl,
      title: doc.twitter.title || doc.og.title || doc.title || 'Untitled page',
      description: doc.og.description || doc.description || '',
      image: effectiveImage,
      imageWidth,
      imageHeight,
      imageAlt,
      source: doc.og.siteName || doc.siteName || domain,
    },
  };

  // Diagnostics use explicit-tag flags so fallbacks never hide missing metadata.
  const diagnostics = socialDiagnostics(doc);
  const warnings = diagnostics;

  const normalizedTags = [
    ['og', 'og:title', 'title', doc.og.title],
    ['og', 'og:description', 'description', doc.og.description],
    ['og', 'og:image', 'image', doc.og.image],
    ['og', 'og:image:width', 'imageWidth', doc.og.imageWidth],
    ['og', 'og:image:height', 'imageHeight', doc.og.imageHeight],
    ['og', 'og:image:alt', 'imageAlt', doc.og.imageAlt],
    ['og', 'og:url', 'url', doc.og.url],
    ['og', 'og:type', 'type', doc.og.type],
    ['og', 'og:site_name', 'siteName', doc.og.siteName],
    ['og', 'og:locale', 'locale', doc.og.locale],
    ['twitter', 'twitter:card', 'card', doc.twitter.card],
    ['twitter', 'twitter:title', 'title', doc.twitter.title],
    ['twitter', 'twitter:description', 'description', doc.twitter.description],
    ['twitter', 'twitter:image', 'image', doc.twitter.image],
    ['twitter', 'twitter:image:alt', 'imageAlt', doc.twitter.imageAlt],
    ['twitter', 'twitter:site', 'site', doc.twitter.site],
    ['twitter', 'twitter:creator', 'creator', doc.twitter.creator],
  ];
  const tags = [];
  const seen = new Set();
  for (const [group, tagKey, flagKey, fallbackValue] of normalizedTags) {
    const flags = group === 'og' ? explicitOg : explicitTw;
    const isExplicit = Boolean(flags[flagKey]);
    let value = '';
    let status = 'missing';
    if (isExplicit && rawTags.has(tagKey)) {
      value = rawTags.get(tagKey);
      status = 'explicit';
    } else if (fallbackValue != null && fallbackValue !== '') {
      value = String(fallbackValue);
      status = 'fallback';
    }
    tags.push({ group, key: tagKey, value, status });
    seen.add(tagKey);
  }
  for (const [key, value] of rawTags) {
    if (seen.has(key)) continue;
    if (key.startsWith('og:')) tags.push({ group: 'og', key, value, status: 'explicit', extra: true });
    else if (key.startsWith('twitter:')) tags.push({ group: 'twitter', key, value, status: 'explicit', extra: true });
  }

  return {
    platforms,
    diagnostics,
    warnings,
    tags,
    image: {
      url: effectiveImage,
      width: imageWidth,
      height: imageHeight,
      alt: imageAlt,
      source: doc.og.imageSource === 'og' ? 'og:image' : (doc.og.imageSource === 'twitter' ? 'twitter:image' : (doc.og.imageSource === 'jsonld' ? 'JSON-LD' : null)),
    },
    summary: {
      warnings: diagnostics.length,
      explicitTags: tags.filter(t => t.status === 'explicit').length,
      fallbackTags: tags.filter(t => t.status === 'fallback').length,
      missingTags: tags.filter(t => t.status === 'missing').length,
    },
  };
}

/* -------------------------------------------------------------------------- */
/* Graph model                                                                */
/* -------------------------------------------------------------------------- */

export function buildGraphModel(doc) {
  const graph = doc.graph || [];
  const nodes = doc.nodes || graph;
  const entries = [];
  const entryByNode = new Map();
  const idToEntry = new Map();
  const byKey = new Map();

  nodes.forEach((node, index) => {
    const topLevel = index < graph.length;
    const id = isPlainObject(node) && typeof node['@id'] === 'string' && node['@id'] ? node['@id'] : null;
    const key = id || (topLevel ? `node:${index}` : `nested:${index - graph.length}`);
    const types = getTypes(node);
    const entry = { key, id, types, label: types.length ? types.join(' / ') : 'Node', topLevel, node, refs: [], edges: [] };
    entries.push(entry);
    if (isPlainObject(node)) entryByNode.set(node, entry);
    if (id && !idToEntry.has(id)) idToEntry.set(id, entry);
    if (!byKey.has(key)) byKey.set(key, entry);
  });

  const edges = [];
  const addEdge = (from, prop, value) => {
    if (Array.isArray(value)) {
      for (const item of value) addEdge(from, prop, item);
      return;
    }
    if (!isPlainObject(value)) return;
    if (isReference(value)) {
      const target = idToEntry.get(value['@id']) || null;
      const edge = {
        from: from.key, fromLabel: from.label, fromId: from.id,
        prop, kind: 'reference', to: value['@id'], toKey: target ? target.key : null,
        toLabel: target ? target.label : 'Unresolved reference', toId: target ? target.id : value['@id'],
        resolved: Boolean(target),
      };
      edges.push(edge);
      from.edges.push(edge);
      from.refs.push(edge);
      return;
    }
    const nested = entryByNode.get(value);
    if (nested) {
      const edge = {
        from: from.key, fromLabel: from.label, fromId: from.id,
        prop, kind: 'nested', to: nested.id || nested.key, toKey: nested.key,
        toLabel: nested.label, toId: nested.id, resolved: true,
      };
      edges.push(edge);
      from.edges.push(edge);
      return;
    }
    // Untyped wrapper object: keep looking for typed children and references inside.
    for (const [childKey, childValue] of Object.entries(value)) {
      if (childKey === '@context' || childKey === '@type') continue;
      addEdge(from, prop, childValue);
    }
  };

  for (const entry of entries) {
    const node = entry.node;
    if (!isPlainObject(node)) continue;
    for (const [prop, value] of Object.entries(node)) {
      if (prop === '@context' || prop === '@type' || prop === '@id') continue;
      addEdge(entry, prop, value);
    }
  }

  return {
    nodes: entries,
    topLevel: entries.filter(e => e.topLevel),
    nested: entries.filter(e => !e.topLevel),
    edges,
    byKey,
    stats: {
      topLevel: entries.filter(e => e.topLevel).length,
      nested: entries.filter(e => !e.topLevel).length,
      edges: edges.length,
      references: edges.filter(e => e.kind === 'reference').length,
      nestedEdges: edges.filter(e => e.kind === 'nested').length,
    },
  };
}

/* -------------------------------------------------------------------------- */
/* Validation                                                                 */
/* -------------------------------------------------------------------------- */

function hasSchemaContext(data) {
  const inspect = (ctx) => {
    if (typeof ctx === 'string') return /schema\.org/i.test(ctx);
    if (Array.isArray(ctx)) return ctx.some(inspect);
    if (isPlainObject(ctx)) return Object.values(ctx).some(inspect);
    return false;
  };
  if (Array.isArray(data)) return false;
  if (isPlainObject(data)) return inspect(data['@context']);
  return false;
}

function findEmptyArrays(value, path = '$', out = []) {
  if (Array.isArray(value)) {
    if (value.length === 0) out.push(path);
    else value.forEach((item, index) => findEmptyArrays(item, `${path}[${index}]`, out));
  } else if (isPlainObject(value)) {
    for (const [key, child] of Object.entries(value)) findEmptyArrays(child, `${path}.${key}`, out);
  }
  return out;
}

function collectReferences(value, out = []) {
  if (Array.isArray(value)) {
    value.forEach(item => collectReferences(item, out));
    return out;
  }
  if (!isPlainObject(value)) return out;
  if (isReference(value)) {
    out.push(value['@id']);
    return out;
  }
  for (const child of Object.values(value)) collectReferences(child, out);
  return out;
}

function detailList(items, max = 6) {
  const unique = [...new Set(items)];
  const shown = unique.slice(0, max).join('; ');
  return unique.length > max ? `${shown}; +${unique.length - max} more` : shown;
}

/**
 * Validate graph and metadata. Returns { checks, summary }.
 * Every check has { id, group, ok, label, detail }.
 */
export function validateDocument(doc) {
  const checks = [];
  const add = (id, group, ok, label, detail) => checks.push({ id, group, ok: Boolean(ok), label, detail });
  const blocks = Array.isArray(doc.blocks) ? doc.blocks : [];
  const nodes = Array.isArray(doc.nodes) ? doc.nodes : (Array.isArray(doc.graph) ? doc.graph : []);
  const graph = Array.isArray(doc.graph) ? doc.graph : nodes;
  const idMap = buildIdMap(nodes);
  const validBlocks = blocks.filter(b => b && !b.error && b.data != null);
  const malformed = blocks.filter(b => b && b.error);
  const idSet = new Set(nodes.map(n => isPlainObject(n) ? n['@id'] : null).filter(id => typeof id === 'string' && id));
  const bytes = blocks.reduce((sum, b) => sum + byteLength(b && b.raw != null ? b.raw : ''), 0);

  // Structural graph checks.
  add(
    'jsonld-present', 'structured-data', validBlocks.length > 0 && nodes.length > 0,
    'At least one valid JSON-LD node',
    validBlocks.length === 0
      ? (blocks.length ? 'No valid JSON-LD blocks were found.' : 'No JSON-LD blocks were found.')
      : (nodes.length ? `${validBlocks.length} valid block${validBlocks.length === 1 ? '' : 's'} containing ${nodes.length} node${nodes.length === 1 ? '' : 's'}.` : 'JSON-LD parsed but contains no nodes.'),
  );
  add(
    'jsonld-valid', 'structured-data', blocks.length > 0 && malformed.length === 0,
    'Every JSON-LD block is valid JSON',
    blocks.length === 0
      ? 'No JSON-LD blocks found.'
      : (malformed.length
        ? `Malformed block(s): ${malformed.map(b => `#${b.index}${b.error ? ` (${b.error})` : ''}`).join('; ')}.`
        : `${validBlocks.length} JSON-LD block${validBlocks.length === 1 ? '' : 's'} parsed without errors.`),
  );
  add(
    'single-block', 'structured-data', blocks.length === 1 && !blocks[0].error,
    'One JSON-LD block (or one @graph)',
    blocks.length === 0
      ? 'No JSON-LD block found.'
      : (blocks.length === 1
        ? (blocks[0].error ? 'The only JSON-LD block is malformed.' : 'One JSON-LD block found.')
        : `${blocks.length} JSON-LD blocks found. Multiple blocks are valid, but one @graph block is easier to maintain.`),
  );

  const missingContext = validBlocks.filter(b => !hasSchemaContext(b.data)).map(b => `#${b.index}`);
  add(
    'schema-context', 'structured-data', validBlocks.length > 0 && missingContext.length === 0,
    'Schema.org @context is declared',
    validBlocks.length === 0
      ? 'No valid JSON-LD block available to check.'
      : (missingContext.length
        ? `Block(s) without a schema.org @context: ${missingContext.join(', ')}.`
        : 'All JSON-LD blocks declare a schema.org context.'),
  );

  const ids = nodes.map(n => isPlainObject(n) ? n['@id'] : null).filter(id => typeof id === 'string' && id);
  const duplicateIds = [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))];
  add(
    'unique-ids', 'structured-data', duplicateIds.length === 0,
    'All @id values are unique',
    duplicateIds.length ? `Duplicate @id values: ${detailList(duplicateIds)}.` : `${idSet.size} unique @id value(s).`,
  );

  const base = doc.baseUrl || doc.canonical || doc.sourceUrl || SYNTHETIC_BASE;
  const refs = [...new Set(collectReferences(graph.length ? graph : nodes))];
  const dangling = refs.filter(ref => isLocalReference(ref, base) && !idSet.has(ref));
  const localRefCount = refs.filter(ref => isLocalReference(ref, base)).length;
  add(
    'dangling-refs', 'structured-data', dangling.length === 0,
    'Local @id references resolve inside the graph',
    dangling.length
      ? `Dangling local @id reference(s): ${detailList(dangling)}.`
      : `${localRefCount} local reference(s) checked; none dangling.`,
  );

  const emptyArrays = [];
  for (const block of validBlocks) findEmptyArrays(block.data, `block ${block.index}`, emptyArrays);
  add(
    'empty-arrays', 'structured-data', emptyArrays.length === 0,
    'No empty arrays in JSON-LD',
    emptyArrays.length ? `Empty array(s) at: ${detailList(emptyArrays)}.` : 'No empty arrays found.',
  );

  add(
    'schema-size', 'structured-data', bytes <= SCHEMA_SIZE_BUDGET,
    `JSON-LD payload within ${SCHEMA_SIZE_BUDGET.toLocaleString('en-US')} bytes`,
    `${bytes.toLocaleString('en-US')} raw JSON-LD bytes across ${blocks.length} block(s); budget is ${SCHEMA_SIZE_BUDGET.toLocaleString('en-US')} bytes.`,
  );

  // Metadata basics.
  const meta = doc.meta || {};
  const hasTitle = typeof meta.hasTitle === 'boolean' ? meta.hasTitle : Boolean(doc.title);
  const hasDescription = typeof meta.hasDescription === 'boolean' ? meta.hasDescription : Boolean(doc.description);
  const hasCanonical = typeof meta.hasCanonical === 'boolean' ? meta.hasCanonical : Boolean(doc.canonical);
  add('meta-title', 'metadata', hasTitle && Boolean(doc.title), 'Page title is present', doc.title ? `Title: ${doc.title}` : 'Add a descriptive <title> tag.');
  add('meta-description', 'metadata', hasDescription && Boolean(doc.description), 'Meta description is present', doc.description ? `${[...doc.description].length} characters` : 'Add a meta description.');
  add('meta-canonical', 'metadata', hasCanonical && Boolean(doc.canonical), 'Canonical URL is present', doc.canonical ? doc.canonical : 'Add a <link rel="canonical"> URL.');

  // Type-specific recommended properties.
  nodes.forEach((node, index) => {
    if (!isPlainObject(node)) return;
    const types = getTypes(node);
    if (!types.length) return;

    const orgType = types.find(t => ORG_TYPES.has(t));
    if (orgType) {
      const missing = [];
      if (!nonEmpty(node.name)) missing.push('name');
      if (!urlOf(node.url, idMap)) missing.push('url');
      if (!extractImage(node.logo, idMap)) missing.push('logo');
      add(
        `org-properties-${index}`, 'type-specific', missing.length === 0,
        `${orgType}: recommended properties (name, url, logo)`,
        missing.length ? `${textOf(node.name, idMap) || orgType} is missing: ${missing.join(', ')}.` : `${textOf(node.name, idMap) || orgType} has name, url and logo.`,
      );
    }

    const articleType = types.find(t => ARTICLE_TYPES.has(t));
    if (articleType) {
      const missing = [];
      if (!nonEmpty(node.headline)) missing.push('headline');
      if (isEmptyObjectOrMissing(resolveRef(node.author, idMap))) missing.push('author');
      if (!nonEmpty(node.datePublished)) missing.push('datePublished');
      if (!extractImage(node.image, idMap)) missing.push('image');
      add(
        `article-properties-${index}`, 'type-specific', missing.length === 0,
        `${articleType}: recommended properties (headline, author, datePublished, image)`,
        missing.length ? `${textOf(node.headline, idMap) || 'Article'} is missing: ${missing.join(', ')}.` : 'headline, author, datePublished and image are present.',
      );
    }

    if (types.includes('FAQPage')) {
      const questions = asArray(resolveRef(node.mainEntity, idMap));
      const problems = [];
      if (questions.length === 0) problems.push('mainEntity is missing or empty');
      questions.forEach((rawQuestion, i) => {
        const q = resolveRef(rawQuestion, idMap);
        if (!isPlainObject(q)) {
          problems.push(`Question ${i + 1} is not an object`);
          return;
        }
        if (!nonEmpty(q.name)) problems.push(`Question ${i + 1} is missing name`);
        const answer = resolveRef(q.acceptedAnswer, idMap);
        if (isEmptyObjectOrMissing(answer) || (isPlainObject(answer) && !nonEmpty(answer.text))) {
          problems.push(`Question ${i + 1} is missing acceptedAnswer.text`);
        }
      });
      add(
        `faq-questions-${index}`, 'type-specific', problems.length === 0,
        'FAQPage: questions with acceptedAnswer.text',
        problems.length ? `${problems.join('; ')}.` : `${questions.length} question(s) include accepted answers.`,
      );
    }

    if (types.includes('BreadcrumbList')) {
      const items = asArray(resolveRef(node.itemListElement, idMap));
      const problems = [];
      if (items.length === 0) problems.push('itemListElement is missing or empty');
      const positions = [];
      items.forEach((rawItem, i) => {
        const item = resolveRef(rawItem, idMap);
        if (!isPlainObject(item)) {
          problems.push(`Item ${i + 1} is not an object`);
          return;
        }
        const position = toNumber(item.position);
        positions.push(position);
        if (position == null) problems.push(`Item ${i + 1} is missing position`);
        else if (position !== i + 1) problems.push(`position ${position} found at index ${i + 1}`);
        if (!nonEmpty(item.name)) problems.push(`Item ${i + 1} is missing name`);
      });
      if (items.length > 0 && positions.some(p => p != null) && positions.every(p => p != null)) {
        const sequential = positions.every((p, i) => p === i + 1);
        if (!sequential && !problems.some(p => p.startsWith('position '))) {
          problems.push(`positions must be sequential 1..${items.length} (found ${positions.join(', ')})`);
        }
      }
      add(
        `breadcrumb-positions-${index}`, 'type-specific', problems.length === 0,
        'BreadcrumbList: sequential positions and names',
        problems.length ? `${problems.join('; ')}.` : `${items.length} breadcrumb item(s) use positions 1..${items.length}.`,
      );
    }

    if (types.includes('Product')) {
      const missing = [];
      if (!nonEmpty(node.name)) missing.push('name');
      const offers = asArray(resolveRef(node.offers, idMap)).filter(o => !isEmptyObjectOrMissing(o));
      if (offers.length === 0) missing.push('offers');
      add(
        `product-properties-${index}`, 'type-specific', missing.length === 0,
        'Product: recommended properties (name, offers)',
        missing.length ? `${textOf(node.name, idMap) || 'Product'} is missing: ${missing.join(', ')}.` : `${textOf(node.name, idMap) || 'Product'} has name and ${offers.length} offer(s).`,
      );
    }

    if (types.includes('Service')) {
      const missing = [];
      if (isEmptyObjectOrMissing(resolveRef(node.provider, idMap))) missing.push('provider');
      const hasArea = !isEmptyObjectOrMissing(resolveRef(node.areaServed, idMap)) && Boolean(textOf(node.areaServed, idMap));
      const hasType = !isEmptyObjectOrMissing(node.serviceType) && Boolean(textOf(node.serviceType, idMap));
      if (!hasArea && !hasType) missing.push('areaServed or serviceType');
      add(
        `service-properties-${index}`, 'type-specific', missing.length === 0,
        'Service: recommended properties (provider, areaServed or serviceType)',
        missing.length ? `${textOf(node.name, idMap) || 'Service'} is missing: ${missing.join(', ')}.` : `${textOf(node.name, idMap) || 'Service'} has a provider and a service area or type.`,
      );
    }
  });

  const passed = checks.filter(c => c.ok).length;
  const failed = checks.length - passed;
  return {
    checks,
    summary: { total: checks.length, passed, failed, ok: failed === 0 },
    total: checks.length,
    passed,
    failed,
  };
}
