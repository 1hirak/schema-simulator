import {
  parseHtml, parseJsonLd, buildGoogleModel, buildSocialModel, buildGraphModel, validateDocument,
  isReference, getTypes,
} from './parse.js';
import { buildDemos } from './demos.js';

/* -------------------------------------------------------------------------- */
/* State & helpers                                                            */
/* -------------------------------------------------------------------------- */

const state = {
  inputTab: 'url',
  view: 'google',
  serpMode: 'desktop',
  platform: 'facebook',
  jsonBlock: 0,
  jsonCompact: false,
  activeDemo: null,
  sourceLabel: '',
  demos: [],
  doc: null,
  google: null,
  social: null,
  graph: null,
  validation: null,
  reqSeq: 0,
};

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const reduceMotion = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function esc(value) {
  return String(value == null ? '' : value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function icon(name, extra = '') {
  return `<svg class="icon ${extra}" aria-hidden="true"><use href="#i-${name}"></use></svg>`;
}

function safeHttpUrl(value) {
  if (!value) return null;
  try {
    const url = new URL(String(value));
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

function safeImageUrl(value) {
  if (!value) return null;
  try {
    const url = new URL(String(value), document.baseURI);
    if (url.protocol === 'http:' || url.protocol === 'https:') return url.href;
    if (url.protocol === 'data:' && /^data:image\//i.test(String(value))) return String(value);
    return null;
  } catch {
    return null;
  }
}

function announce(message) {
  const region = $('#liveRegion');
  if (!region) return;
  region.textContent = '';
  window.setTimeout(() => { region.textContent = message; }, 20);
}

function hostLabel(url) {
  try {
    return new URL(url).hostname.replace(/^www\./i, '');
  } catch {
    return '';
  }
}

function formatPrice(price, currency) {
  if (price == null || price === '') return '';
  const number = Number(price);
  if (currency && Number.isFinite(number)) {
    try {
      return new Intl.NumberFormat('en-GB', { style: 'currency', currency, maximumFractionDigits: 2 }).format(number);
    } catch { /* fall through */ }
  }
  return currency ? `${price} ${currency}` : String(price);
}

function formatAvailability(value) {
  if (!value) return '';
  const map = {
    InStock: 'In stock', OutOfStock: 'Out of stock', PreOrder: 'Pre-order', PreSale: 'Pre-sale',
    LimitedAvailability: 'Limited availability', OnlineOnly: 'Online only', InStoreOnly: 'In store only',
    SoldOut: 'Sold out', BackOrder: 'Back order', Discontinued: 'Discontinued',
  };
  return map[value] || value;
}

function formatDate(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  try {
    return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(date);
  } catch {
    return String(value);
  }
}

function starsHtml(value, best = 5) {
  const max = Number(best) > 0 ? Number(best) : 5;
  const rating = Math.max(0, Math.min(Number(value) || 0, max));
  const pct = (rating / max) * 100;
  return `<span class="stars" style="--rating-pct:${pct.toFixed(1)}%" role="img" aria-label="Rated ${esc(value)} out of ${esc(max)}">★★★★★</span>`;
}

function initialsOf(value) {
  const clean = String(value || '').trim();
  return clean ? clean[0].toUpperCase() : 'S';
}

function byteLength(text) {
  return new TextEncoder().encode(String(text == null ? '' : text)).length;
}

/* -------------------------------------------------------------------------- */
/* Status area                                                                */
/* -------------------------------------------------------------------------- */

function showStatus(type, title, detailHtml = '') {
  const box = $('#sourceStatus');
  if (!box) return;
  const iconName = type === 'loading' ? 'spinner' : type === 'success' ? 'check-shield' : type === 'error' ? 'alert' : 'info';
  box.className = `status-box ${type}`;
  box.innerHTML = `<span class="status-icon" aria-hidden="true">${icon(iconName)}</span>
    <div class="status-body"><span class="status-title">${esc(title)}</span>${detailHtml ? `<div class="status-detail">${detailHtml}</div>` : ''}</div>`;
  box.hidden = false;
}

function hideStatus() {
  const box = $('#sourceStatus');
  if (!box) return;
  box.hidden = true;
  box.innerHTML = '';
}

function errorActions() {
  return `<div class="status-actions"><button type="button" class="btn small" data-goto-input="html">Paste HTML instead</button><button type="button" class="btn small ghost" data-goto-input="jsonld">Paste JSON-LD</button></div>`;
}

function setFetchLoading(loading) {
  const btn = $('#fetchBtn');
  if (!btn) return;
  btn.disabled = loading;
  btn.classList.toggle('loading', loading);
  const label = $('.btn-label', btn);
  if (label) label.textContent = loading ? 'Fetching…' : 'Fetch page';
}

function updateDemoButtons() {
  $$('.demo-btn').forEach(btn => {
    btn.setAttribute('aria-pressed', String(btn.dataset.demo === state.activeDemo));
  });
}

/* -------------------------------------------------------------------------- */
/* Input tabs & view tabs                                                     */
/* -------------------------------------------------------------------------- */

function setInputTab(tab, focus = false) {
  if (!['url', 'html', 'jsonld'].includes(tab)) tab = 'url';
  state.inputTab = tab;
  $$('.input-tab').forEach(btn => {
    const active = btn.dataset.inputTab === tab;
    btn.setAttribute('aria-selected', String(active));
    btn.tabIndex = active ? 0 : -1;
    if (active && focus) btn.focus();
  });
  $$('.input-panel').forEach(panel => {
    panel.hidden = panel.dataset.inputPanel !== tab;
  });
}

function setView(view, focusTab = false) {
  if (!['google', 'social', 'graph', 'json', 'validation'].includes(view)) view = 'google';
  state.view = view;
  $$('.view-tab').forEach(btn => {
    const active = btn.dataset.view === view;
    btn.setAttribute('aria-selected', String(active));
    btn.tabIndex = active ? 0 : -1;
    if (active && focusTab) btn.focus();
  });
  $$('.view-panel').forEach(panel => {
    panel.hidden = panel.dataset.viewPanel !== view;
  });
}

function wireTablist(tablist, attr, onSelect) {
  if (!tablist) return;
  const tabs = $$('[role="tab"]', tablist);
  tablist.addEventListener('click', (event) => {
    const tab = event.target.closest('[role="tab"]');
    if (!tab || !tablist.contains(tab)) return;
    onSelect(tab.dataset[attr], false);
  });
  tablist.addEventListener('keydown', (event) => {
    const current = document.activeElement;
    const index = tabs.indexOf(current);
    if (index < 0) return;
    let next = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (index + 1) % tabs.length;
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (index - 1 + tabs.length) % tabs.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = tabs.length - 1;
    if (next == null) return;
    event.preventDefault();
    onSelect(tabs[next].dataset[attr], true);
  });
}

/* -------------------------------------------------------------------------- */
/* Document loading                                                           */
/* -------------------------------------------------------------------------- */

function loadDocument(doc, { sourceLabel, activeDemo = null }) {
  state.doc = doc;
  state.sourceLabel = sourceLabel;
  state.activeDemo = activeDemo;
  state.google = buildGoogleModel(doc);
  state.social = buildSocialModel(doc);
  state.graph = buildGraphModel(doc);
  state.validation = validateDocument(doc);
  state.jsonBlock = 0;
  state.jsonCompact = false;
  updateDemoButtons();
  renderResultsHeader();
  renderGoogle();
  renderSocial();
  renderGraph();
  renderJson();
  renderValidation();
  const results = $('#results');
  results.hidden = false;
  setView(state.view);
}

function loadDemo(id, { initial = false } = {}) {
  const demo = state.demos.find(d => d.id === id) || state.demos[0];
  if (!demo) return;
  state.reqSeq += 1;
  setFetchLoading(false);
  const doc = parseHtml(demo.html, { sourceUrl: demo.sourceUrl });
  loadDocument(doc, { sourceLabel: `Demo · ${demo.label}`, activeDemo: demo.id });
  if (!initial) {
    showStatus('success', `Loaded the "${demo.label}" demo`, `${esc(demo.description)}. Switch views below to inspect the preview, graph, JSON-LD and validation.`);
    announce(`Loaded ${demo.label} demo`);
  }
}

function renderResultsHeader() {
  const { doc, google, validation, sourceLabel } = state;
  if (!doc) return;
  $('#docTitle').textContent = doc.title || '(untitled page)';
  $('#docSourceChip').textContent = sourceLabel || 'Document';

  const url = safeHttpUrl(doc.canonical) || safeHttpUrl(doc.sourceUrl);
  const link = $('#docUrl');
  if (url) {
    link.hidden = false;
    link.href = url;
    link.textContent = url;
  } else {
    link.hidden = true;
    link.removeAttribute('href');
    link.textContent = '';
  }

  const warningCount = doc.warnings.length;
  const blocks = doc.blocks.length;
  const totalBytes = doc.blocks.reduce((sum, block) => sum + byteLength(block.raw || ''), 0);
  const pageType = google.pageType || (google.pageNode ? getTypes(google.pageNode).join(' / ') : 'No page node');
  const chips = [
    `<span class="chip purple" title="Resolved page node type">${esc(pageType)}</span>`,
    `<span class="chip" title="Top-level nodes + nested inline nodes">${doc.nodes.length} node${doc.nodes.length === 1 ? '' : 's'}</span>`,
    `<span class="chip" title="JSON-LD script blocks">${blocks} JSON-LD block${blocks === 1 ? '' : 's'}</span>`,
    `<span class="chip ${warningCount ? 'warn' : 'good'}" title="Extraction and social metadata warnings">${warningCount} warning${warningCount === 1 ? '' : 's'}</span>`,
    `<span class="chip" title="Raw JSON-LD payload size">${totalBytes.toLocaleString('en-US')} bytes</span>`,
  ];
  $('#resultChips').innerHTML = chips.join('');

  const badge = $('#validationTabBadge');
  badge.textContent = `${validation.summary.passed}/${validation.summary.total}`;
  badge.className = `tab-badge ${validation.summary.failed === 0 ? 'good' : 'bad'}`;
  badge.title = validation.summary.failed === 0
    ? 'All validation checks passed'
    : `${validation.summary.failed} validation check(s) need attention`;
}

/* -------------------------------------------------------------------------- */
/* Google Search preview                                                      */
/* -------------------------------------------------------------------------- */

function serpBadgeClass(text) {
  const lower = String(text || '').toLowerCase();
  if (lower.includes('limited')) return 'limited';
  if (lower.includes('no special') || lower.includes('no rich-result')) return 'entity';
  if (lower.includes('itemlist') || lower.includes('offer markup')) return 'info';
  if (lower.includes('no rich-result types')) return 'none';
  return '';
}

function offerCardHtml(offer) {
  const price = formatPrice(offer.price != null ? offer.price : (offer.lowPrice != null || offer.highPrice != null
    ? `${offer.lowPrice ?? ''}${offer.highPrice != null && offer.highPrice !== offer.lowPrice ? `–${offer.highPrice}` : ''}`
    : null), offer.priceCurrency);
  const availability = formatAvailability(offer.availability);
  const url = safeHttpUrl(offer.url);
  return `<div class="offer-card">
    <div class="offer-card-top">
      <span class="offer-name">${esc(offer.name || offer.itemOffered || 'Offer')}</span>
      ${price ? `<span class="offer-price">${esc(price)}</span>` : ''}
    </div>
    ${offer.description ? `<p>${esc(offer.description)}</p>` : ''}
    <div class="tag-row">
      ${availability ? `<span class="chip good">${esc(availability)}</span>` : ''}
      ${offer.priceValidUntil ? `<span class="chip">Valid until ${esc(offer.priceValidUntil)}</span>` : ''}
      ${offer.seller ? `<span class="chip">Seller: ${esc(offer.seller)}</span>` : ''}
    </div>
    ${url ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(url)}</a>` : ''}
  </div>`;
}

function renderGoogle(focusSerp = false) {
  const panel = $('#view-google');
  const g = state.google;
  if (!g) return;
  const mobile = state.serpMode === 'mobile';
  const title = g.title || 'Untitled page';
  const description = g.description || 'No page title or meta description was found for this document.';
  const siteName = g.siteName || g.host || 'example.com';
  const serpLink = safeHttpUrl(g.canonical);
  const serpTitle = serpLink
    ? `<a class="serp-title" href="${esc(serpLink)}" target="_blank" rel="noopener noreferrer">${esc(title)}</a>`
    : `<span class="serp-title">${esc(title)}</span>`;
  const faviconUrl = safeImageUrl(g.favicon);
  const favicon = faviconUrl
    ? `<span class="serp-fav"><img src="${esc(faviconUrl)}" alt="" data-fallback-text="${esc(initialsOf(siteName))}"></span>`
    : `<span class="serp-fav" aria-hidden="true">${esc(initialsOf(siteName))}</span>`;
  const badgeItems = g.badges.length ? g.badges : ['No rich-result markup detected'];
  const badges = badgeItems.map(text => `<span class="serp-badge ${serpBadgeClass(text)}">${esc(text)}</span>`).join('');

  const serp = `<div class="serp ${mobile ? 'mobile' : ''}" aria-label="Google search result preview">
    <div class="serp-top">
      ${favicon}
      <div class="serp-top-text">
        <div class="serp-site">${esc(siteName)}</div>
        <div class="serp-url">${esc(g.displayUrl)}</div>
      </div>
      <span class="serp-menu" aria-hidden="true">⋮</span>
    </div>
    ${serpTitle}
    <div class="serp-desc">${esc(description)}</div>
    <div class="serp-badges">${badges}</div>
  </div>`;

  const eligibility = `<div class="card eligibility-card">
    <div class="rich-head">
      <span class="rich-icon" aria-hidden="true">${icon('info')}</span>
      <div class="rich-head-text">
        <h3>Google eligibility notes</h3>
        <div class="rich-sub">Honest notes on what each detected schema type can and cannot unlock in Google Search.</div>
      </div>
      <span class="chip purple">${esc(g.pageType || 'Page metadata')}</span>
    </div>
    <div class="eligibility-list">
      ${g.eligibility.map(item => `<div class="eligibility-item">
        <span class="status-chip ${esc(item.status)}">${esc(item.status === 'entity' ? 'entity / AEO' : item.status)}</span>
        <span class="note"><strong>${esc(item.label)}</strong>${esc(item.note)}</span>
      </div>`).join('')}
    </div>
  </div>`;

  const cards = [];

  if (g.faq && g.faq.questions.length) {
    cards.push(`<article class="card rich-card wide">
      <div class="rich-head">
        <span class="rich-icon" aria-hidden="true">?</span>
        <div class="rich-head-text">
          <h3>FAQPage <span class="chip purple">${g.faq.questions.length} question${g.faq.questions.length === 1 ? '' : 's'}</span></h3>
          <div class="rich-sub">Expandable Q&amp;A markup. Google limits FAQ rich results to authoritative government and health sites; it still helps AEO and entity understanding.</div>
        </div>
      </div>
      <div class="faq-list">
        ${g.faq.questions.map((qa, index) => `<details class="faq-item" ${index === 0 ? 'open' : ''}>
          <summary>${esc(qa.question || 'Untitled question')}</summary>
          <p>${esc(qa.answer || 'No accepted answer text was provided.')}</p>
        </details>`).join('')}
      </div>
    </article>`);
  }

  if (g.article) {
    const a = g.article;
    const image = a.image && a.image.url;
    const dims = a.image && a.image.width && a.image.height ? `${a.image.width}×${a.image.height}` : null;
    cards.push(`<article class="card rich-card">
      <div class="rich-head">
        <span class="rich-icon" aria-hidden="true">A</span>
        <div class="rich-head-text">
          <h3>${esc(a.type)} <span class="chip purple">Article rich result</span></h3>
          <div class="rich-sub">${esc(a.headline || 'Untitled article')}</div>
        </div>
      </div>
      <div class="article-byline">
        ${a.author ? `<span>By <strong>${esc(a.author)}</strong></span>` : '<span>Author missing</span>'}
        ${a.datePublished ? `<span>Published <time datetime="${esc(a.datePublished)}" title="${esc(a.datePublished)}">${esc(formatDate(a.datePublished))}</time></span>` : ''}
        ${a.dateModified ? `<span>Updated <time datetime="${esc(a.dateModified)}" title="${esc(a.dateModified)}">${esc(formatDate(a.dateModified))}</time></span>` : ''}
      </div>
      ${a.description ? `<p class="article-desc">${esc(a.description)}</p>` : ''}
      <dl class="kv">
        ${a.publisher && a.publisher.name ? `<dt>Publisher</dt><dd>${esc(a.publisher.name)}</dd>` : ''}
        ${a.articleSection ? `<dt>Section</dt><dd>${esc(a.articleSection)}</dd>` : ''}
        ${a.wordCount ? `<dt>Word count</dt><dd>${esc(a.wordCount)}</dd>` : ''}
        ${image ? `<dt>Image</dt><dd class="mono">${esc(image)}${dims ? ` (${esc(dims)})` : ''}</dd>` : ''}
        ${a.keywords ? `<dt>Keywords</dt><dd>${esc(a.keywords)}</dd>` : ''}
      </dl>
    </article>`);
  }

  if (g.product) {
    const p = g.product;
    const firstPrice = p.priceRange;
    const price = firstPrice ? formatPrice(firstPrice.price, firstPrice.currency) : null;
    const availability = firstPrice ? formatAvailability(firstPrice.availability) : '';
    const reviews = p.reviews.slice(0, 3);
    cards.push(`<article class="card rich-card">
      <div class="rich-head">
        <span class="rich-icon" aria-hidden="true">${icon('spark')}</span>
        <div class="rich-head-text">
          <h3>Product <span class="chip purple">Rich result eligible</span></h3>
          <div class="rich-sub">Offers, price and ratings can power shopping and product rich results.</div>
        </div>
      </div>
      <div class="product-top">
        <div>
          <div class="product-name">${esc(p.name || 'Untitled product')}</div>
          <div class="muted small">${[p.brand, p.sku ? `SKU ${p.sku}` : null, p.category].filter(Boolean).map(esc).join(' · ') || '&nbsp;'}</div>
        </div>
        <div class="price-box">
          ${price ? `<span class="price">${esc(price)}</span>` : '<span class="chip warn">No price</span>'}
          ${availability ? `<span class="avail-chip">${esc(availability)}</span>` : ''}
        </div>
      </div>
      ${p.rating && p.rating.value != null ? `<div class="rating-row">
        ${starsHtml(p.rating.value, p.rating.best)}
        <strong>${esc(p.rating.value)}</strong>
        <span>${p.rating.count != null ? `· ${esc(p.rating.count)} review${p.rating.count === 1 ? '' : 's'}` : ''}</span>
      </div>` : ''}
      ${p.description ? `<p class="article-desc">${esc(p.description)}</p>` : ''}
      <dl class="kv">
        ${p.sku ? `<dt>SKU</dt><dd>${esc(p.sku)}</dd>` : ''}
        ${p.category ? `<dt>Category</dt><dd>${esc(p.category)}</dd>` : ''}
        ${p.offers.length ? `<dt>Offers</dt><dd>${p.offers.length} offer${p.offers.length === 1 ? '' : 's'}${p.offers[0].priceValidUntil ? ` · price valid until ${esc(p.offers[0].priceValidUntil)}` : ''}</dd>` : '<dt>Offers</dt><dd class="muted">None declared</dd>'}
        ${p.url ? `<dt>URL</dt><dd class="mono">${esc(p.url)}</dd>` : ''}
      </dl>
      ${reviews.length ? `<div class="review-list">
        ${reviews.map(r => `<div class="review-item">
          ${r.name ? `<div class="review-name">${esc(r.name)}</div>` : ''}
          <div class="review-head">
            <strong>${esc(r.author)}</strong>
            ${r.rating != null ? `<span>${starsHtml(r.rating, 5)} ${esc(r.rating)}/5</span>` : ''}
            ${r.datePublished ? `<span>· ${esc(formatDate(r.datePublished))}</span>` : ''}
          </div>
          ${r.body ? `<p>${esc(r.body)}</p>` : ''}
        </div>`).join('')}
      </div>` : ''}
    </article>`);
  }

  if (g.service) {
    const s = g.service;
    const provider = s.provider
      ? [s.provider.name, s.provider.type].filter(Boolean).join(' · ') || s.provider.id
      : null;
    cards.push(`<article class="card rich-card wide">
      <div class="rich-head">
        <span class="rich-icon" aria-hidden="true">${icon('nodes')}</span>
        <div class="rich-head-text">
          <h3>Service <span class="chip purple">${esc(s.name || s.serviceType || 'Service')}</span></h3>
          <div class="rich-sub">Entity / AEO markup — no special Google rich result, but useful for understanding your services and offers.</div>
        </div>
      </div>
      ${s.description ? `<p class="article-desc">${esc(s.description)}</p>` : ''}
      <dl class="kv">
        ${s.serviceType ? `<dt>serviceType</dt><dd>${esc(s.serviceType)}</dd>` : ''}
        ${provider ? `<dt>provider</dt><dd>${esc(provider)}${s.provider.url ? ` · <span class="mono">${esc(s.provider.url)}</span>` : ''}</dd>` : ''}
        ${s.areaServed ? `<dt>areaServed</dt><dd>${esc(s.areaServed)}</dd>` : ''}
        ${s.audience ? `<dt>audience</dt><dd>${esc(s.audience)}</dd>` : ''}
        ${s.url ? `<dt>url</dt><dd class="mono">${esc(s.url)}</dd>` : ''}
      </dl>
      ${s.offers.length ? `<div class="diag-section-title" style="margin-top:.85rem">${esc(s.catalogName || 'OfferCatalog')} <span>${s.offers.length} offer${s.offers.length === 1 ? '' : 's'}</span></div>
        <div class="offer-grid">${s.offers.map(offerCardHtml).join('')}</div>` : ''}
    </article>`);
  }

  if (g.organization) {
    const o = g.organization;
    const logoUrl = safeImageUrl(o.logo);
    const logo = logoUrl
      ? `<span class="org-logo"><img src="${esc(logoUrl)}" alt="" data-fallback-text="${esc(initialsOf(o.name))}"></span>`
      : `<span class="org-logo" aria-hidden="true">${esc(initialsOf(o.name))}</span>`;
    cards.push(`<article class="card rich-card">
      <div class="rich-head">
        ${logo}
        <div class="rich-head-text">
          <h3>${esc(o.type)} <span class="chip info">Organization snapshot</span></h3>
          <div class="rich-sub">${esc(o.name || 'Organization')}${o.legalName ? ` · ${esc(o.legalName)}` : ''}</div>
        </div>
      </div>
      ${o.description ? `<p class="article-desc">${esc(o.description)}</p>` : ''}
      <dl class="kv">
        ${o.url ? `<dt>url</dt><dd class="mono">${esc(o.url)}</dd>` : ''}
        ${o.email ? `<dt>email</dt><dd>${esc(o.email)}</dd>` : ''}
        ${o.telephone ? `<dt>telephone</dt><dd>${esc(o.telephone)}</dd>` : ''}
        ${o.address ? `<dt>address</dt><dd>${esc(o.address)}</dd>` : ''}
        ${o.areaServed ? `<dt>areaServed</dt><dd>${esc(o.areaServed)}</dd>` : ''}
        ${o.priceRange ? `<dt>priceRange</dt><dd>${esc(o.priceRange)}</dd>` : ''}
        ${o.foundingDate ? `<dt>founded</dt><dd>${esc(o.foundingDate)}</dd>` : ''}
      </dl>
      ${o.knowsAbout.length ? `<div class="small muted" style="margin-top:.65rem">knowsAbout</div><ul class="pill-list">${o.knowsAbout.map(k => `<li>${esc(k)}</li>`).join('')}</ul>` : ''}
      ${o.sameAs.length ? `<div class="small muted" style="margin-top:.65rem">sameAs</div><div class="tag-row">${o.sameAs.map(link => {
        const safe = safeHttpUrl(link);
        return safe ? `<a class="chip info" href="${esc(safe)}" target="_blank" rel="noopener noreferrer">${esc(link.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, ''))}</a>` : `<span class="chip">${esc(link)}</span>`;
      }).join('')}</div>` : ''}
    </article>`);
  }

  for (const list of g.itemLists) {
    cards.push(`<article class="card rich-card wide">
      <div class="rich-head">
        <span class="rich-icon" aria-hidden="true">${icon('nodes')}</span>
        <div class="rich-head-text">
          <h3>${esc(list.type)} <span class="chip purple">${list.items.length} item${list.items.length === 1 ? '' : 's'}</span></h3>
          <div class="rich-sub">${esc(list.name || 'Ordered collection of items')} · carousel-style rich results may apply in specific contexts when valid.</div>
        </div>
      </div>
      <div class="item-grid">
        ${list.items.map(item => {
          const safe = safeHttpUrl(item.url);
          const inner = `<strong>${esc(item.name || item.url || `Item ${item.position}`)}</strong>${item.description ? `<span>${esc(item.description)}</span>` : ''}${safe ? `<span>${esc(safe)}</span>` : ''}`;
          return safe
            ? `<a class="item-card" href="${esc(safe)}" target="_blank" rel="noopener noreferrer" style="text-decoration:none">${inner}</a>`
            : `<div class="item-card">${inner}</div>`;
        }).join('')}
      </div>
    </article>`);
  }

  if (g.standaloneOffers.length) {
    cards.push(`<article class="card rich-card wide">
      <div class="rich-head">
        <span class="rich-icon" aria-hidden="true">${icon('spark')}</span>
        <div class="rich-head-text">
          <h3>Offer <span class="chip purple">${g.standaloneOffers.length} standalone</span></h3>
          <div class="rich-sub">Pricing nodes found at the top level of the graph.</div>
        </div>
      </div>
      <div class="offer-grid">${g.standaloneOffers.map(offerCardHtml).join('')}</div>
    </article>`);
  }

  panel.innerHTML = `
    <div class="toolbar google-toolbar">
      <div class="toolbar-text"><strong>Google-style search result</strong> · ${g.pageType ? `Built from the ${esc(g.pageType)} page node, breadcrumbs and metadata.` : 'Built from page metadata.'} Eligibility notes below are deliberately conservative.</div>
      <div class="toolbar-controls">
        <div class="seg" role="group" aria-label="Google result width">
          <button type="button" class="seg-btn" data-serp="desktop" aria-pressed="${!mobile}">Desktop</button>
          <button type="button" class="seg-btn" data-serp="mobile" aria-pressed="${mobile}">Mobile</button>
        </div>
      </div>
    </div>
    <div class="google-stage">${serp}</div>
    ${eligibility}
    ${cards.length ? `<div class="rich-grid">${cards.join('')}</div>` : ''}
  `;

  $$('[data-serp]', panel).forEach(btn => {
    btn.addEventListener('click', () => {
      state.serpMode = btn.dataset.serp;
      renderGoogle(true);
      announce(`${state.serpMode === 'mobile' ? 'Mobile' : 'Desktop'} Google preview`);
    });
  });
  if (focusSerp) {
    const active = $(`[data-serp="${state.serpMode}"]`, panel);
    if (active) active.focus();
  }
}

/* -------------------------------------------------------------------------- */
/* Social preview                                                             */
/* -------------------------------------------------------------------------- */

function socialImageInner(url, alt, label) {
  const safe = safeImageUrl(url);
  if (!safe) {
    return `<div class="img-fallback missing">${icon('image')}<strong>No preview image</strong><span class="fallback-url">Add an absolute og:image (1200×630) or twitter:image</span></div>`;
  }
  return `<img class="social-img" src="${esc(safe)}" alt="${esc(alt || label)}" loading="eager" referrerpolicy="no-referrer">`;
}

function replaceSocialImage(img) {
  if (!document.body.contains(img)) return;
  const holder = img.closest('.social-img-wrap');
  if (!holder) return;
  const url = img.getAttribute('src') || '';
  const fallback = document.createElement('div');
  fallback.className = 'img-fallback';
  fallback.innerHTML = `${icon('image')}<strong>Image could not be loaded</strong><span class="fallback-url">${esc(url)}</span>`;
  holder.replaceChildren(fallback);
  const note = $('[data-image-status]');
  if (note) {
    note.textContent = `Preview image failed to load in this browser. Check the URL is public, uses https, and allows hotlinking: ${url}`;
  }
  announce('Preview image failed to load.');
}

function renderSocial(focusPlatform = false) {
  const panel = $('#view-social');
  const social = state.social;
  if (!social) return;
  const platform = state.platform;
  const p = social.platforms[platform];
  const cardExplicit = state.doc.meta?.explicitTwitter?.card;

  let mockup = '';
  if (platform === 'facebook') {
    mockup = `<div class="fb-card" data-platform-card="facebook">
      <div class="fb-media social-img-wrap">${socialImageInner(p.image, p.imageAlt, 'Facebook link preview')}</div>
      <div class="fb-body">
        <div class="fb-domain">${esc(p.domain)}</div>
        <div class="fb-title">${esc(p.title)}</div>
        <div class="fb-desc">${esc(p.description)}</div>
      </div>
    </div>`;
  } else if (platform === 'x') {
    if (p.layout === 'summary') {
      mockup = `<div class="x-card summary" data-platform-card="x">
        <div class="x-square social-img-wrap">${socialImageInner(p.image, p.imageAlt, 'X summary card image')}</div>
        <div class="x-body">
          <div class="x-title">${esc(p.title)}</div>
          <div class="x-desc">${esc(p.description)}</div>
          <div class="x-domain">From ${esc(p.domain)}</div>
        </div>
      </div>`;
    } else {
      mockup = `<div class="x-card large" data-platform-card="x">
        <div class="x-media social-img-wrap">${socialImageInner(p.image, p.imageAlt, 'X large card image')}</div>
        <div class="x-body">
          <div class="x-title">${esc(p.title)}</div>
          <div class="x-desc">${esc(p.description)}</div>
          <div class="x-domain">From ${esc(p.domain)}</div>
        </div>
      </div>`;
    }
  } else {
    const source = p.source && p.source !== p.domain ? `${p.source} · ${p.domain}` : p.domain;
    mockup = `<div class="li-card" data-platform-card="linkedin">
      <div class="li-media social-img-wrap">${socialImageInner(p.image, p.imageAlt, 'LinkedIn link preview')}</div>
      <div class="li-body">
        <div class="li-title">${esc(p.title)}</div>
        <div class="li-desc">${esc(p.description)}</div>
        <div class="li-source">${esc(source)}</div>
      </div>
    </div>`;
  }

  const notes = {
    facebook: 'Rendered from Open Graph tags. Large link previews use a 1200×630 (1.91:1) image.',
    x: `Rendered from Twitter Card tags with Open Graph fallbacks. Effective card: ${p.card}${cardExplicit ? '' : ' (fallback)'} · ${p.layout === 'summary' ? 'square summary layout' : 'large image layout'}.`,
    linkedin: 'Rendered from Open Graph tags (title, description and image). Large previews use a 1.91:1 image.',
  };
  const cardChip = platform === 'x' ? `card: ${p.card}${cardExplicit ? '' : ' · fallback'}` : 'Open Graph';
  const img = social.image;
  const imgSource = img.source || 'none';
  const dimensions = img.width && img.height ? `${img.width} × ${img.height}` : 'Not declared';
  const imageInfo = `<div class="image-info">
    <div class="image-info-row">
      <span class="label">Image URL</span>
      <span class="value mono">${img.url ? esc(img.url) : '—'}</span>
      ${img.url ? `<span class="chip info">${esc(imgSource)}</span>` : ''}
    </div>
    <div class="image-info-row">
      <span class="label">Dimensions</span><span class="value">${esc(dimensions)}</span>
      <span class="label">Alt</span><span class="value">${img.alt ? esc(img.alt) : '—'}</span>
    </div>
    <div class="image-load-note" data-image-status role="status"></div>
  </div>`;

  const platformButtons = [
    ['facebook', 'Facebook'], ['x', 'X (Twitter)'], ['linkedin', 'LinkedIn'],
  ].map(([key, label]) => `<button type="button" class="pill-btn" data-platform="${key}" aria-pressed="${platform === key}">${label}</button>`).join('');

  const warningsHtml = social.warnings.length
    ? `<div class="diag-list">${social.warnings.map(w => `<div class="diag-item">${icon('alert')}<div>${esc(w.message)}</div></div>`).join('')}</div>`
    : `<div class="diag-ok">${icon('check-shield')}<div><strong>All social metadata checks passed.</strong> Explicit Open Graph and Twitter tags are present, the image dimensions suit a 1.91:1 card, and og:url matches the canonical URL.</div></div>`;

  const tagRows = social.tags.map(tag => `<tr>
    <td><span class="tag-key">${esc(tag.key)}</span></td>
    <td><span class="tag-val ${tag.value ? '' : 'empty'}">${tag.value ? esc(tag.value) : 'not set'}</span></td>
    <td><span class="tag-status ${esc(tag.status)}">${esc(tag.status)}</span></td>
  </tr>`).join('');

  panel.innerHTML = `
    <div class="toolbar">
      <div class="toolbar-text"><strong>Social card previews</strong> · Facebook and LinkedIn read Open Graph tags; X reads Twitter Card tags and falls back to Open Graph. Switch platforms to compare.</div>
      <div class="toolbar-controls">
        <div class="platform-pills" role="group" aria-label="Social platform">${platformButtons}</div>
      </div>
    </div>
    <div class="social-layout">
      <section class="card social-pane" aria-label="${esc(p.name)} preview">
        <div class="pane-head">
          <div>
            <h3>${esc(p.name)} preview</h3>
            <p>${esc(notes[platform])}</p>
          </div>
          <span class="chip ${platform === 'x' ? 'info' : 'purple'}">${esc(cardChip)}</span>
        </div>
        <div class="mockup-stage" data-platform="${platform}">
          ${mockup}
          ${imageInfo}
        </div>
      </section>
      <section class="card diag-pane" aria-label="Social metadata diagnostics">
        <div class="pane-head">
          <div>
            <h3>Social metadata diagnostics</h3>
            <p>Checks use explicit tags — fallbacks keep previews useful, but they never hide a missing tag.</p>
          </div>
        </div>
        <div class="diag-summary">
          <span class="chip ${social.warnings.length ? 'warn' : 'good'}">${social.warnings.length} warning${social.warnings.length === 1 ? '' : 's'}</span>
          <span class="chip">${social.summary.explicitTags} explicit tag${social.summary.explicitTags === 1 ? '' : 's'}</span>
          <span class="chip info">${social.summary.fallbackTags} fallback${social.summary.fallbackTags === 1 ? '' : 's'}</span>
          <span class="chip ${social.summary.missingTags ? 'warn' : ''}">${social.summary.missingTags} missing</span>
        </div>
        ${warningsHtml}
        <div class="diag-section-title">Open Graph &amp; Twitter tags <span>${social.summary.explicitTags} explicit · ${social.summary.fallbackTags} fallback · ${social.summary.missingTags} missing</span></div>
        <div class="table-scroll">
          <table class="tag-table">
            <thead><tr><th scope="col">Tag</th><th scope="col">Parsed value</th><th scope="col">Status</th></tr></thead>
            <tbody>${tagRows}</tbody>
          </table>
        </div>
      </section>
    </div>
  `;

  $$('[data-platform]', panel).forEach(btn => {
    if (!btn.classList.contains('pill-btn')) return;
    btn.addEventListener('click', () => {
      state.platform = btn.dataset.platform;
      renderSocial(true);
      announce(`${state.platform === 'x' ? 'X (Twitter)' : state.platform === 'linkedin' ? 'LinkedIn' : 'Facebook'} preview`);
    });
  });
  if (focusPlatform) {
    const active = $(`[data-platform="${state.platform}"].pill-btn`, panel);
    if (active) active.focus();
  }
}

/* -------------------------------------------------------------------------- */
/* Schema Graph                                                               */
/* -------------------------------------------------------------------------- */

function shortId(id) {
  if (typeof id !== 'string' || !id) return '';
  const base = state.doc?.canonical || state.doc?.sourceUrl || state.doc?.baseUrl;
  try {
    const origin = new URL(base).origin;
    if (id.startsWith(origin)) {
      const rest = id.slice(origin.length);
      return rest || '/';
    }
  } catch { /* ignore */ }
  return id;
}

function briefValue(value) {
  if (value == null) return '—';
  if (typeof value === 'string') return value.length > 150 ? `${value.slice(0, 147)}…` : value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) {
    if (value.length === 0) return '[]';
    if (value.every(v => typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean')) {
      const joined = value.map(String).join(', ');
      return joined.length > 150 ? `${joined.slice(0, 147)}…` : joined;
    }
    return `${value.length} item${value.length === 1 ? '' : 's'}`;
  }
  if (isReference(value)) return `→ ${value['@id']}`;
  if (value['@type']) {
    const extra = value.name || value.headline || value.text;
    return `${getTypes(value).join(' / ')}${extra ? ` · ${String(extra).slice(0, 80)}` : ''}`;
  }
  if (value['@id']) return `→ ${value['@id']}`;
  const json = JSON.stringify(value);
  return json.length > 120 ? `${json.slice(0, 117)}…` : json;
}

function nodeCardHtml(entry) {
  const node = entry.node || {};
  const props = Object.entries(node).filter(([key]) => !['@context', '@type', '@id'].includes(key));
  const shown = props.slice(0, 8);
  const propHtml = shown.map(([key, value]) => {
    if (isReference(value)) return `<dt>${esc(key)}</dt><dd class="ref-value">→ ${esc(shortId(value['@id']))}</dd>`;
    const cls = typeof value === 'string' && /^https?:\/\//i.test(value) ? ' class="mono"' : '';
    return `<dt>${esc(key)}</dt><dd${cls}>${esc(briefValue(value))}</dd>`;
  }).join('');
  const refHtml = entry.edges.map((edge) => {
    if (edge.kind === 'nested') {
      return `<button type="button" class="ref-link nested-ref" data-jump="${esc(edge.toKey || '')}" title="Nested ${esc(edge.prop)}">${esc(edge.prop)} → ${esc(edge.toLabel)}</button>`;
    }
    if (edge.resolved && edge.toKey) {
      return `<button type="button" class="ref-link" data-jump="${esc(edge.toKey)}" title="Reference via ${esc(edge.prop)}">${esc(edge.prop)} → ${esc(shortId(edge.toId || edge.to))}</button>`;
    }
    return `<span class="ref-link dangling-ref" title="Unresolved local reference">${esc(edge.prop)} → ${esc(edge.to)} (unresolved)</span>`;
  }).join('');

  return `<article class="node-card ${entry.topLevel ? 'top-level' : 'nested'}" data-node-key="${esc(entry.key)}" tabindex="-1" aria-label="${esc(`${entry.label}${entry.id ? ` ${entry.id}` : ''}`)}">
    <div class="node-head">
      <span class="node-type">${esc(entry.label)}</span>
      <span class="chip ${entry.topLevel ? 'purple' : 'info'}">${entry.topLevel ? 'top-level' : 'nested'}</span>
    </div>
    <div class="node-id ${entry.id ? '' : 'inline'}">${esc(entry.id || (entry.topLevel ? 'no @id' : 'inline node — no @id'))}</div>
    ${props.length ? `<dl class="node-props">${propHtml}</dl>` : '<p class="node-more">No additional properties.</p>'}
    ${props.length > shown.length ? `<p class="node-more">+${props.length - shown.length} more propert${props.length - shown.length === 1 ? 'y' : 'ies'} not shown</p>` : ''}
    ${refHtml ? `<div class="node-refs"><span>links:</span>${refHtml}</div>` : ''}
  </article>`;
}

function edgeRowHtml(edge) {
  const from = `${esc(edge.fromLabel)}${edge.fromId ? ` <span class="faint mono">${esc(shortId(edge.fromId))}</span>` : ''}`;
  let target;
  if (edge.resolved && edge.toKey) {
    target = `<button type="button" class="edge-btn" data-jump="${esc(edge.toKey)}">${esc(edge.toLabel)}${edge.toId ? ` <span class="mono">${esc(shortId(edge.toId))}</span>` : ''}</button>`;
  } else {
    target = `<span class="edge-target unresolved">${esc(edge.to)} — unresolved</span>`;
  }
  const kindClass = edge.kind === 'nested' ? 'nested' : (edge.resolved ? 'ref' : 'dangling');
  const kindLabel = edge.kind === 'nested' ? 'nested' : (edge.resolved ? 'reference' : 'dangling');
  return `<div class="edge-row">
    <span class="edge-node">${from}</span>
    <span class="edge-arrow" aria-hidden="true">→</span>
    <span class="edge-prop">${esc(edge.prop)}</span>
    <span class="edge-arrow" aria-hidden="true">→</span>
    ${target}
    <span class="edge-kind ${kindClass}">${kindLabel}</span>
  </div>`;
}

function highlightGraphNode(key) {
  const panel = $('#view-graph');
  if (!panel) return;
  const cards = $$('.node-card', panel);
  const targets = cards.filter(card => card.dataset.nodeKey === key);
  cards.forEach(card => card.classList.toggle('highlight', targets.includes(card)));
  if (!targets.length) return;
  targets[0].scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'center' });
  targets[0].focus({ preventScroll: true });
  const label = $('.node-type', targets[0])?.textContent || 'node';
  announce(`Highlighted ${label}`);
}

function renderGraph() {
  const panel = $('#view-graph');
  const gm = state.graph;
  if (!gm) return;
  const danglingCount = gm.edges.filter(e => e.kind === 'reference' && !e.resolved).length;
  const sections = [];
  if (gm.topLevel.length) {
    sections.push(`<section class="graph-section" aria-label="Top-level nodes">
      <h3 class="graph-section-title">Top-level nodes <span class="chip purple">${gm.topLevel.length} declared</span></h3>
      <div class="node-grid">${gm.topLevel.map(nodeCardHtml).join('')}</div>
    </section>`);
  }
  if (gm.nested.length) {
    sections.push(`<section class="graph-section" aria-label="Referenced and nested nodes">
      <h3 class="graph-section-title">Referenced &amp; nested nodes <span class="chip info">${gm.nested.length} embedded</span></h3>
      <div class="node-grid">${gm.nested.map(nodeCardHtml).join('')}</div>
    </section>`);
  }

  panel.innerHTML = `
    <div class="card graph-summary">
      <div class="chips">
        <span class="chip purple">${gm.stats.topLevel} top-level node${gm.stats.topLevel === 1 ? '' : 's'}</span>
        <span class="chip info">${gm.stats.nested} nested node${gm.stats.nested === 1 ? '' : 's'}</span>
        <span class="chip">${gm.stats.edges} connection${gm.stats.edges === 1 ? '' : 's'}</span>
        ${danglingCount ? `<span class="chip bad">${danglingCount} dangling reference${danglingCount === 1 ? '' : 's'}</span>` : '<span class="chip good">0 dangling references</span>'}
      </div>
      <div class="legend" aria-label="Graph legend">
        <span class="legend-item"><span class="legend-dot"></span>Top-level node</span>
        <span class="legend-item"><span class="legend-dot nested"></span>Nested node</span>
        <span class="legend-item"><span class="legend-dot ref"></span>Resolved reference</span>
      </div>
    </div>
    ${sections.length ? sections.join('') : '<div class="empty-state">No typed JSON-LD nodes were found in this document. Paste JSON-LD or HTML with schema.org markup to see a graph.</div>'}
    <div class="card edges-card">
      <div class="rich-head" style="margin-bottom:.65rem">
        <span class="rich-icon" aria-hidden="true">${icon('share')}</span>
        <div class="rich-head-text">
          <h3>Connections <span class="chip">${gm.edges.length} edge${gm.edges.length === 1 ? '' : 's'}</span></h3>
          <div class="rich-sub">Click any node name or link chip to highlight its card. <code>@id</code> references and nested embedded nodes are both shown.</div>
        </div>
      </div>
      ${gm.edges.length ? `<div class="edge-list">${gm.edges.map(edgeRowHtml).join('')}</div>` : '<div class="empty-state">No references or nested nodes yet.</div>'}
    </div>
  `;

  $$('[data-jump]', panel).forEach(btn => {
    btn.addEventListener('click', () => highlightGraphNode(btn.dataset.jump));
  });
}

/* -------------------------------------------------------------------------- */
/* JSON-LD viewer                                                             */
/* -------------------------------------------------------------------------- */

function highlightJson(value) {
  const text = String(value ?? '');
  const re = /("(?:\\.|[^"\\])*")(\s*:)?|\b(?:true|false)\b|\bnull\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g;
  let out = '';
  let last = 0;
  let match;
  while ((match = re.exec(text))) {
    out += esc(text.slice(last, match.index));
    if (match[1]) {
      if (match[2]) out += `<span class="j-key">${esc(match[1])}</span>${esc(match[2])}`;
      else out += `<span class="j-str">${esc(match[1])}</span>`;
    } else if (match[0] === 'true' || match[0] === 'false') {
      out += `<span class="j-bool">${match[0]}</span>`;
    } else if (match[0] === 'null') {
      out += `<span class="j-null">${match[0]}</span>`;
    } else {
      out += `<span class="j-num">${match[0]}</span>`;
    }
    last = match.index + match[0].length;
  }
  out += esc(text.slice(last));
  return out;
}

async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch { /* fall back */ }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  } catch {
    return false;
  }
}

function renderJson(focusSelector = null) {
  const panel = $('#view-json');
  const doc = state.doc;
  if (!doc) return;
  const blocks = doc.blocks;
  if (!blocks.length) {
    panel.innerHTML = `<div class="card json-panel"><div class="empty-state">No JSON-LD blocks were found in this document.</div></div>`;
    return;
  }
  if (state.jsonBlock < 0 || state.jsonBlock >= blocks.length) state.jsonBlock = 0;
  const block = blocks[state.jsonBlock];
  const valid = !block.error && block.data != null;
  const pretty = valid ? JSON.stringify(block.data, null, 2) : '';
  const compact = valid ? JSON.stringify(block.data) : '';
  const display = valid ? (state.jsonCompact ? compact : pretty) : (block.raw || '');
  const rawBytes = byteLength(block.raw || '');
  const displayBytes = byteLength(display);

  const blockPills = blocks.length > 1
    ? `<div class="block-pills" role="group" aria-label="JSON-LD block">${blocks.map((b, i) => `<button type="button" class="pill-btn" data-json-block="${i}" aria-pressed="${i === state.jsonBlock}">Block ${b.index} · ${byteLength(b.raw || '').toLocaleString('en-US')} B${b.error ? ' · invalid' : ''}</button>`).join('')}</div>`
    : `<span class="chip purple">Block ${block.index}</span>`;

  const errorHtml = valid
    ? ''
    : `<div class="callout error json-error">${icon('alert')}<div><strong>Block ${block.index} is not valid JSON.</strong> ${esc(block.error || 'The block could not be parsed.')}</div></div>`;

  const codeHtml = valid
    ? `<pre class="code-block" tabindex="0" aria-label="Formatted JSON-LD for block ${block.index}"><code>${highlightJson(display)}</code></pre>`
    : `<pre class="code-block json-raw" tabindex="0" aria-label="Raw JSON-LD for block ${block.index}"><code>${esc(display)}</code></pre>`;

  panel.innerHTML = `
    <div class="card json-panel">
      <div class="json-toolbar">
        <div class="json-toolbar-group">
          ${blockPills}
          ${valid ? `<div class="seg" role="group" aria-label="JSON formatting">
            <button type="button" class="seg-btn" data-json-format="pretty" aria-pressed="${!state.jsonCompact}">Pretty</button>
            <button type="button" class="seg-btn" data-json-format="compact" aria-pressed="${state.jsonCompact}">Compact</button>
          </div>
          <button type="button" class="btn small" id="copyJsonBtn">${icon('copy')} Copy</button>
          <span class="copy-status" id="copyStatus" role="status"></span>` : ''}
        </div>
        <div class="json-stats">
          <span class="chip">${display.length.toLocaleString('en-US')} chars</span>
          <span class="chip">${displayBytes.toLocaleString('en-US')} bytes</span>
          <span class="chip">${blocks.length} block${blocks.length === 1 ? '' : 's'}</span>
          <span class="chip">raw ${rawBytes.toLocaleString('en-US')} B</span>
        </div>
      </div>
      ${errorHtml}
      ${codeHtml}
    </div>
  `;

  $$('[data-json-block]', panel).forEach(btn => {
    btn.addEventListener('click', () => {
      state.jsonBlock = Number(btn.dataset.jsonBlock);
      renderJson(`[data-json-block="${state.jsonBlock}"]`);
      announce(`Showing JSON-LD block ${state.jsonBlock + 1}`);
    });
  });
  $$('[data-json-format]', panel).forEach(btn => {
    btn.addEventListener('click', () => {
      state.jsonCompact = btn.dataset.jsonFormat === 'compact';
      renderJson(`[data-json-format="${btn.dataset.jsonFormat}"]`);
      announce(`${state.jsonCompact ? 'Compact' : 'Pretty'} JSON-LD`);
    });
  });
  const copyBtn = $('#copyJsonBtn', panel);
  if (copyBtn) {
    copyBtn.addEventListener('click', async () => {
      const ok = await copyText(display);
      const status = $('#copyStatus', panel);
      if (status) {
        status.textContent = ok ? 'Copied ✓' : 'Copy failed — select the code manually';
        if (ok) window.setTimeout(() => { if (status.isConnected) status.textContent = ''; }, 2200);
      }
      announce(ok ? 'JSON-LD copied to clipboard' : 'Copy failed');
    });
  }
  if (focusSelector) {
    const target = $(focusSelector, panel);
    if (target) target.focus();
  }
}

/* -------------------------------------------------------------------------- */
/* Validation                                                                 */
/* -------------------------------------------------------------------------- */

function renderValidation() {
  const panel = $('#view-validation');
  const v = state.validation;
  const doc = state.doc;
  if (!v || !doc) return;
  const s = v.summary;
  const totalBytes = doc.blocks.reduce((sum, block) => sum + byteLength(block.raw || ''), 0);
  const groups = [
    ['structured-data', 'Structured data'],
    ['metadata', 'Page metadata'],
    ['type-specific', 'Type-specific checks'],
  ];
  const groupHtml = groups.map(([key, title]) => {
    const items = v.checks.filter(c => c.group === key);
    if (!items.length) return '';
    const passed = items.filter(c => c.ok).length;
    return `<div class="val-group">
      <h3 class="val-group-title"><span>${esc(title)}</span><span class="chip ${passed === items.length ? 'good' : 'bad'}">${passed}/${items.length} passed</span></h3>
      <div class="val-list">
        ${items.map(c => `<div class="val-item ${c.ok ? 'pass' : 'fail'}">
          <span class="val-icon" aria-hidden="true">${c.ok ? '✓' : '!'}</span>
          <div class="val-text">
            <span class="val-label">${esc(c.label)}</span>
            <span class="val-detail">${esc(c.detail)}</span>
          </div>
        </div>`).join('')}
      </div>
    </div>`;
  }).join('');

  const banner = s.ok
    ? `<div class="callout success val-banner">${icon('check-shield')}<div><strong>All checks passed.</strong> ${s.passed} of ${s.total} checks passed for this document.</div></div>`
    : `<div class="callout warn val-banner">${icon('alert')}<div><strong>${s.failed} of ${s.total} checks need attention.</strong> Review the failed items below — every check is generic schema.org or metadata guidance.</div></div>`;

  panel.innerHTML = `
    <div class="stat-grid">
      <div class="stat-card"><div class="num good">${s.passed}</div><div class="lab">checks passed</div></div>
      <div class="stat-card"><div class="num ${s.failed ? 'bad' : ''}">${s.failed}</div><div class="lab">checks failed</div></div>
      <div class="stat-card"><div class="num">${s.total}</div><div class="lab">total checks</div></div>
      <div class="stat-card"><div class="num">${doc.nodes.length}</div><div class="lab">nodes (incl. nested)</div></div>
      <div class="stat-card"><div class="num">${totalBytes.toLocaleString('en-US')}</div><div class="lab">JSON-LD bytes</div></div>
    </div>
    ${banner}
    <div class="card val-groups">
      ${groupHtml || '<div class="empty-state">No validation checks ran.</div>'}
    </div>
  `;
}

/* -------------------------------------------------------------------------- */
/* URL fetching                                                               */
/* -------------------------------------------------------------------------- */

async function directBrowserFetch(url) {
  let response;
  try {
    response = await fetch(url, {
      method: 'GET',
      redirect: 'follow',
      headers: { Accept: 'text/html,application/xhtml+xml,application/ld+json,application/json;q=0.9,*/*;q=0.5' },
    });
  } catch (error) {
    const err = new Error(error && error.message ? error.message : 'Network request failed.');
    err.kind = 'direct';
    throw err;
  }
  if (!response.ok) {
    const err = new Error(`The site responded with HTTP ${response.status}${response.statusText ? ` ${response.statusText}` : ''}.`);
    err.kind = 'direct';
    throw err;
  }
  const contentType = String(response.headers.get('content-type') || '').toLowerCase();
  const text = await response.text();
  const finalUrl = response.url || url;
  if (contentType.includes('application/ld+json') || contentType.includes('application/json')) {
    return { kind: 'jsonld', jsonld: text, finalUrl };
  }
  const htmlish = !contentType || contentType.includes('html') || contentType.includes('xml') || contentType.includes('text/plain');
  if (!htmlish) {
    const err = new Error(`The URL returned ${contentType.split(';')[0]}, not an HTML page.`);
    err.kind = 'direct';
    throw err;
  }
  return { kind: 'html', html: text, finalUrl };
}

function showCorsGuidance(detail) {
  showStatus('error', 'Direct browser fetch failed or was blocked by CORS', `
    <p>${esc(detail)}</p>
    <p>Static GitHub Pages hosting cannot read most cross-origin pages directly — the target site has to allow browser requests with CORS headers.</p>
    <ul>
      <li><strong>Paste HTML:</strong> open the page, view its source, copy the HTML into the <strong>Paste HTML</strong> tab.</li>
      <li><strong>Paste JSON-LD:</strong> copy the page's <code>application/ld+json</code> block into the <strong>Paste JSON-LD</strong> tab.</li>
      <li><strong>Run locally:</strong> run <code>npm start</code> and open <code>http://127.0.0.1:8787</code>. The bundled server fetches pages server-side with no CORS limits.</li>
    </ul>
    ${errorActions()}`);
}

function finishPageFetch(html, finalUrl, requestedUrl, sourceLabel, seq) {
  if (seq !== state.reqSeq) return;
  state.activeDemo = null;
  const doc = parseHtml(html, { sourceUrl: finalUrl || requestedUrl });
  loadDocument(doc, { sourceLabel });
  const hasMalformed = doc.blocks.some(b => b.error);
  const detail = `${esc(finalUrl || requestedUrl)} · ${doc.nodes.length} node${doc.nodes.length === 1 ? '' : 's'}, ${doc.blocks.length} JSON-LD block${doc.blocks.length === 1 ? '' : 's'}${doc.warnings.length ? `, ${doc.warnings.length} warning${doc.warnings.length === 1 ? '' : 's'}` : ''}.`;
  if (hasMalformed) showStatus('error', 'Page fetched, but a JSON-LD block could not be parsed', detail);
  else showStatus(doc.warnings.length ? 'info' : 'success', 'Fetched page', detail);
  announce('Page fetched and parsed');
}

async function handleFetchUrl(event) {
  if (event) event.preventDefault();
  const input = $('#urlInput');
  const raw = input.value.trim();
  let url;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new Error('protocol');
    url = parsed.href;
  } catch {
    showStatus('error', 'Enter a valid http(s) URL', 'Example: <code>https://example.com/page</code>. Only public http and https pages can be fetched.');
    input.focus();
    return;
  }

  const seq = ++state.reqSeq;
  state.activeDemo = null;
  updateDemoButtons();
  setFetchLoading(true);
  showStatus('loading', `Fetching ${url}`, 'Trying the local fetch endpoint <code>/api/fetch</code> first…');

  try {
    let apiResponse = null;
    try {
      apiResponse = await fetch(`/api/fetch?url=${encodeURIComponent(url)}`, { headers: { Accept: 'application/json' } });
    } catch {
      apiResponse = null;
    }
    if (seq !== state.reqSeq) return;

    if (apiResponse && apiResponse.ok) {
      let data = null;
      try { data = await apiResponse.json(); } catch { data = null; }
      if (seq !== state.reqSeq) return;
      if (data && typeof data.html === 'string') {
        finishPageFetch(data.html, data.finalUrl || url, url, 'URL fetch', seq);
        return;
      }
      // A 200 that is not our JSON API usually means a static host rewrote the path; fall through.
    } else if (apiResponse && ![404, 405, 410, 501].includes(apiResponse.status)) {
      let message = `The fetch endpoint returned HTTP ${apiResponse.status}.`;
      try {
        const errorBody = await apiResponse.json();
        if (errorBody && errorBody.error) message = errorBody.error;
      } catch { /* keep generic message */ }
      if (seq !== state.reqSeq) return;
      showStatus('error', 'Could not fetch that page', `${esc(message)}<p>Check the URL is public and returns an HTML page, or paste the HTML directly.</p>${errorActions()}`);
      return;
    }

    // Static hosting (GitHub Pages) returns 404/405 for /api/fetch: try a direct browser request.
    showStatus('loading', 'Local API unavailable — trying a direct browser fetch', `Requesting <code>${esc(url)}</code> from the browser. This only works when the target site allows CORS.`);
    let direct;
    try {
      direct = await directBrowserFetch(url);
    } catch (error) {
      if (seq !== state.reqSeq) return;
      showCorsGuidance(error && error.message ? error.message : 'The browser could not read the response.');
      return;
    }
    if (seq !== state.reqSeq) return;
    if (direct.kind === 'jsonld') {
      state.activeDemo = null;
      const doc = parseJsonLd(direct.jsonld, { sourceUrl: direct.finalUrl });
      loadDocument(doc, { sourceLabel: 'URL fetch · JSON-LD' });
      if (doc.blocks[0] && doc.blocks[0].error) showStatus('error', 'Fetched JSON, but it is not valid JSON-LD', `${esc(direct.finalUrl)} · ${esc(doc.blocks[0].error)}`);
      else showStatus('success', 'Fetched JSON-LD', `${esc(direct.finalUrl)} · ${doc.nodes.length} node${doc.nodes.length === 1 ? '' : 's'}.`);
      return;
    }
    finishPageFetch(direct.html, direct.finalUrl, url, 'URL fetch · direct', seq);
  } finally {
    if (seq === state.reqSeq) setFetchLoading(false);
  }
}

/* -------------------------------------------------------------------------- */
/* Paste handlers                                                             */
/* -------------------------------------------------------------------------- */

function handleParseHtml() {
  const html = $('#htmlInput').value;
  if (!html.trim()) {
    showStatus('error', 'Paste some HTML first', 'Copy the page source (including the <code>&lt;head&gt;</code>) into the box above.');
    $('#htmlInput').focus();
    return;
  }
  const baseRaw = $('#baseUrlInput').value.trim();
  let baseUrl;
  if (baseRaw) {
    try {
      const parsed = new URL(baseRaw);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new Error('protocol');
      baseUrl = parsed.href;
    } catch {
      showStatus('error', 'Base URL is not valid', 'Enter an absolute http(s) URL, or leave the base URL blank.');
      $('#baseUrlInput').focus();
      return;
    }
  }
  state.reqSeq += 1;
  setFetchLoading(false);
  const options = baseUrl ? { sourceUrl: baseUrl, baseUrl } : {};
  const doc = parseHtml(html, options);
  loadDocument(doc, { sourceLabel: 'Pasted HTML' });
  const malformed = doc.blocks.filter(b => b.error);
  if (malformed.length) {
    showStatus('error', `HTML parsed with ${malformed.length} malformed JSON-LD block${malformed.length === 1 ? '' : 's'}`, `Malformed block(s): ${malformed.map(b => `#${b.index}`).join(', ')}. Everything else was parsed normally — open the JSON-LD tab for details.`);
  } else {
    showStatus(doc.warnings.length ? 'info' : 'success', 'HTML parsed', `${doc.nodes.length} node${doc.nodes.length === 1 ? '' : 's'} across ${doc.blocks.length} JSON-LD block${doc.blocks.length === 1 ? '' : 's'}${doc.warnings.length ? ` · ${doc.warnings.length} warning${doc.warnings.length === 1 ? '' : 's'}` : ''}.`);
  }
  announce('HTML parsed');
}

function handleParseJsonLd() {
  const text = $('#jsonldInput').value;
  if (!text.trim()) {
    showStatus('error', 'Paste some JSON-LD first', 'Paste a JSON-LD object, an array, or a document with <code>@graph</code> into the box above.');
    $('#jsonldInput').focus();
    return;
  }
  state.reqSeq += 1;
  setFetchLoading(false);
  const doc = parseJsonLd(text);
  loadDocument(doc, { sourceLabel: 'Pasted JSON-LD' });
  const block = doc.blocks[0];
  if (block && block.error) {
    showStatus('error', 'Could not parse JSON-LD', `${esc(block.error)} Check the JSON-LD tab for the raw input and validation details.`);
  } else {
    showStatus(doc.warnings.length ? 'info' : 'success', 'JSON-LD parsed', `${doc.nodes.length} node${doc.nodes.length === 1 ? '' : 's'}${doc.title ? ` · inferred title “${esc(doc.title)}”` : ''}${doc.warnings.length ? ` · ${doc.warnings.length} warning${doc.warnings.length === 1 ? '' : 's'}` : ''}.`);
  }
  announce('JSON-LD parsed');
}

/* -------------------------------------------------------------------------- */
/* Initialisation                                                             */
/* -------------------------------------------------------------------------- */

function init() {
  const assetBase = new URL('assets/', document.baseURI).href;
  state.demos = buildDemos(assetBase);

  wireTablist($('.input-tabs'), 'inputTab', (tab, focus) => setInputTab(tab, focus));
  wireTablist($('.view-tabs'), 'view', (view, focus) => setView(view, focus));

  $$('.demo-btn').forEach(btn => {
    btn.addEventListener('click', () => loadDemo(btn.dataset.demo));
  });

  $('#urlForm').addEventListener('submit', handleFetchUrl);
  $('#parseHtmlBtn').addEventListener('click', handleParseHtml);
  $('#parseJsonBtn').addEventListener('click', handleParseJsonLd);
  $('#clearHtmlBtn').addEventListener('click', () => {
    $('#htmlInput').value = '';
    $('#baseUrlInput').value = '';
    hideStatus();
    $('#htmlInput').focus();
  });
  $('#clearJsonBtn').addEventListener('click', () => {
    $('#jsonldInput').value = '';
    hideStatus();
    $('#jsonldInput').focus();
  });

  // Buttons inside status guidance switch input tabs and focus the relevant field.
  $('#sourceStatus').addEventListener('click', (event) => {
    const target = event.target.closest('[data-goto-input]');
    if (!target) return;
    const tab = target.dataset.gotoInput;
    setInputTab(tab);
    hideStatus();
    if (tab === 'html') {
      $('#htmlInput').focus();
      $('#input-panel-html').scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'center' });
    } else if (tab === 'jsonld') {
      $('#jsonldInput').focus();
      $('#input-panel-jsonld').scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'center' });
    }
  });

  // Capture image load errors for social mockups and small icon/logo avatars.
  document.addEventListener('error', (event) => {
    const img = event.target;
    if (!(img instanceof HTMLImageElement)) return;
    if (img.classList.contains('social-img')) {
      replaceSocialImage(img);
      return;
    }
    if (img.dataset.fallbackText) {
      img.replaceWith(document.createTextNode(img.dataset.fallbackText));
    }
  }, true);

  updateDemoButtons();
  loadDemo('service', { initial: true });
}

init();
