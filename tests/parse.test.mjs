import test from 'node:test';
import assert from 'node:assert/strict';

import {
  extractHtml, parseHtml, parseJsonLd, buildGoogleModel, buildSocialModel, buildGraphModel,
  validateDocument, absolutizeUrl,
} from '../site/assets/parse.js';
import { buildDemos } from '../site/assets/demos.js';

/* -------------------------------------------------------------------------- */
/* Test helpers                                                               */
/* -------------------------------------------------------------------------- */

const escapeAttr = (value) => String(value)
  .replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

function pageHtml({
  title = 'Example page', description = 'A concise page description.', canonical = 'https://example.com/page',
  meta = '', ld = '',
} = {}) {
  const headTitle = title == null ? '' : `<title>${title}</title>`;
  const headDesc = description == null ? '' : `<meta name="description" content="${escapeAttr(description)}">`;
  const headCanonical = canonical == null ? '' : `<link rel="canonical" href="${escapeAttr(canonical)}">`;
  const script = ld === '' ? '' : `<script type="application/ld+json">${typeof ld === 'string' ? ld : JSON.stringify(ld)}</script>`;
  return `<!doctype html><html><head><meta charset="utf-8">${headTitle}${headDesc}${headCanonical}${meta}${script}</head><body><p>Body</p></body></html>`;
}

function metaList(entries) {
  return entries.map(([attribute, key, content]) => `<meta ${attribute}="${escapeAttr(key)}" content="${escapeAttr(content)}">`).join('\n');
}

function cleanSocialMetas({
  title = 'Example page title', description = 'A concise description of the page.',
  canonical = 'https://example.com/page', image = 'https://cdn.example.com/card.png',
  imageWidth = '1200', imageHeight = '630', imageAlt = 'A descriptive card alt',
  twitterCard = 'summary_large_image', ogUrl = canonical,
} = {}) {
  return metaList([
    ['property', 'og:title', title],
    ['property', 'og:description', description],
    ['property', 'og:image', image],
    ...(imageWidth != null ? [['property', 'og:image:width', imageWidth]] : []),
    ...(imageHeight != null ? [['property', 'og:image:height', imageHeight]] : []),
    ...(imageAlt != null ? [['property', 'og:image:alt', imageAlt]] : []),
    ['property', 'og:url', ogUrl],
    ['property', 'og:type', 'website'],
    ['property', 'og:site_name', 'Example'],
    ['property', 'og:locale', 'en_GB'],
    ['name', 'twitter:card', twitterCard],
    ['name', 'twitter:title', title],
    ['name', 'twitter:description', description],
    ['name', 'twitter:image', image],
    ['name', 'twitter:image:alt', imageAlt ?? 'A descriptive card alt'],
  ]);
}

function socialHtml(options = {}) {
  const title = options.title ?? 'Example page title';
  const description = options.description ?? 'A concise description of the page.';
  const canonical = options.canonical ?? 'https://example.com/page';
  const metas = options.metas ?? cleanSocialMetas({ title, description, canonical, ...options });
  return pageHtml({ title, description, canonical, meta: metas });
}

function checkById(result, id) {
  return result.checks.find(c => c.id === id);
}

/* -------------------------------------------------------------------------- */
/* 1. HTML extraction                                                         */
/* -------------------------------------------------------------------------- */

test('extractHtml reads title, meta, canonical, favicon, OG, Twitter and article tags with mixed attribute order/case', () => {
  const html = `<!doctype html>
  <html>
  <head>
    <TITLE>  Schema &amp; Search — Guide </TITLE>
    <meta content="A practical guide &amp; checklist." name="description">
    <link href="/blog/guide" rel="canonical">
    <link href="/assets/icon.png" rel="shortcut icon">
    <META CONTENT="https://cdn.example.com/og.png" PROPERTY="og:image">
    <meta property="og:title" content="OG Title &quot;Quoted&quot;">
    <meta property="og:description" content="OG description">
    <meta content="1200" property="og:image:width">
    <meta name="og:image:height" content="630">
    <meta property="og:image:alt" content="Card alt">
    <meta property="og:url" content="/blog/guide">
    <meta property="og:type" content="article">
    <meta property="og:site_name" content="Example Site">
    <meta property="og:locale" content="en_GB">
    <META NAME="twitter:card" content="summary_large_image">
    <meta content="Twitter title" name="twitter:title">
    <meta name="twitter:description" content="Twitter description">
    <meta name="twitter:image" content="/img/twitter.png">
    <meta name="twitter:site" content="@example">
    <meta property="article:published_time" content="2026-01-02T03:04:05Z">
    <meta property="article:modified_time" content="2026-02-03T04:05:06Z">
    <meta property="article:author" content="Maya Chen">
    <meta property="article:section" content="SEO">
    <meta name="article:tag" content="schema">
    <meta name="article:tag" content="seo">
    <script type="application/ld+json">{"@context":"https://schema.org","@type":"WebPage","name":"Page","url":"https://example.com/blog/guide"}</script>
    <SCRIPT data-x="1" TYPE="Application/LD+JSON; charset=utf-8">
      [
        {"@context":"https://schema.org","@type":"Organization","name":"Example Site","url":"https://example.com/"}
      ]
    </SCRIPT>
  </head>
  <body>
    <!-- <meta property="og:title" content="Commented out title"> -->
  </body>
  </html>`;

  const extraction = extractHtml(html);
  assert.equal(extraction.title, 'Schema & Search — Guide');
  assert.equal(extraction.metaDescription, 'A practical guide & checklist.');
  assert.equal(extraction.canonical, '/blog/guide');
  assert.equal(extraction.favicon, '/assets/icon.png');
  assert.equal(extraction.ogRaw['og:title'], 'OG Title "Quoted"');
  assert.equal(extraction.ogRaw['og:image'], 'https://cdn.example.com/og.png');
  assert.equal(extraction.twitterRaw['twitter:card'], 'summary_large_image');
  assert.equal(extraction.twitterRaw['twitter:site'], '@example');
  assert.equal(extraction.article.publishedTime, '2026-01-02T03:04:05Z');
  assert.equal(extraction.article.modifiedTime, '2026-02-03T04:05:06Z');
  assert.deepEqual(extraction.article.tags, ['schema', 'seo']);
  assert.equal(extraction.blocks.length, 2);
  assert.equal(extraction.blocks[0].index, 1);
  assert.equal(extraction.blocks[0].data['@type'], 'WebPage');
  assert.equal(extraction.blocks[0].error, null);
  assert.equal(extraction.blocks[1].index, 2);
  assert.equal(extraction.blocks[1].data[0]['@type'], 'Organization');
  assert.equal(extraction.metaTags.some(t => t.content === 'Commented out title'), false);

  const doc = parseHtml(html);
  assert.equal(doc.title, 'Schema & Search — Guide');
  assert.equal(doc.description, 'A practical guide & checklist.');
  assert.equal(doc.canonical, 'https://example.com/blog/guide');
  assert.equal(doc.sourceUrl, 'https://example.com/blog/guide');
  assert.equal(doc.favicon, 'https://example.com/assets/icon.png');
  assert.equal(doc.og.title, 'OG Title "Quoted"');
  assert.equal(doc.og.description, 'OG description');
  assert.equal(doc.og.image, 'https://cdn.example.com/og.png');
  assert.equal(doc.og.imageWidth, 1200);
  assert.equal(doc.og.imageHeight, 630);
  assert.equal(doc.og.imageAlt, 'Card alt');
  assert.equal(doc.og.url, 'https://example.com/blog/guide');
  assert.equal(doc.og.type, 'article');
  assert.equal(doc.og.siteName, 'Example Site');
  assert.equal(doc.og.locale, 'en_GB');
  assert.equal(doc.twitter.card, 'summary_large_image');
  assert.equal(doc.twitter.title, 'Twitter title');
  assert.equal(doc.twitter.description, 'Twitter description');
  assert.equal(doc.twitter.image, 'https://example.com/img/twitter.png');
  assert.equal(doc.twitter.site, '@example');
  assert.equal(doc.article.publishedTime, '2026-01-02T03:04:05Z');
  assert.equal(doc.article.author, 'Maya Chen');
  assert.deepEqual(doc.article.tags, ['schema', 'seo']);
  assert.equal(doc.meta.explicitOg.image, true);
  assert.equal(doc.meta.explicitOg.url, true);
  assert.equal(doc.blocks.length, 2);
  assert.equal(doc.graph.length, 2);
  assert.equal(doc.warnings.length, 0);
});

/* -------------------------------------------------------------------------- */
/* 2. Multiple blocks, @graph, arrays, malformed JSON-LD                      */
/* -------------------------------------------------------------------------- */

test('multiple JSON-LD blocks are merged from @graph and arrays; nested typed nodes are collected', () => {
  const block1 = {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'WebPage', '@id': 'https://example.com/page#webpage', url: 'https://example.com/page', about: { '@id': 'https://example.com/#org' } },
      { '@type': 'Organization', '@id': 'https://example.com/#org', name: 'Acme', url: 'https://example.com' },
    ],
  };
  const block2 = [
    { '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Home', item: 'https://example.com/' }] },
    {
      '@type': 'FAQPage',
      mainEntity: [{ '@type': 'Question', name: 'What is JSON-LD?', acceptedAnswer: { '@type': 'Answer', text: 'Linked data in JSON.' } }],
    },
  ];
  const html = pageHtml({
    ld: `${JSON.stringify(block1)}\n</script>\n<script type="application/ld+json">\n${JSON.stringify(block2)}\n</script>\n<script type="application/ld+json">\n{ "@type": "Thing", }\n`,
  });
  const doc = parseHtml(html, { sourceUrl: 'https://example.com/page' });

  assert.equal(doc.blocks.length, 3);
  assert.equal(doc.blocks[0].index, 1);
  assert.equal(doc.blocks[0].error, null);
  assert.equal(doc.blocks[1].index, 2);
  assert.equal(doc.blocks[1].error, null);
  assert.equal(doc.blocks[2].index, 3);
  assert.ok(doc.blocks[2].error);
  assert.equal(doc.blocks[2].data, null);
  assert.equal(doc.blocks[2].raw, '{ "@type": "Thing", }');

  const topTypes = doc.graph.map(n => n['@type']);
  assert.deepEqual(topTypes, ['WebPage', 'Organization', 'BreadcrumbList', 'FAQPage']);
  assert.equal(doc.graph.length, 4);
  assert.ok(doc.nodes.length >= 7);

  const nestedTypes = doc.nodes.slice(doc.graph.length).map(n => n['@type']);
  assert.ok(nestedTypes.includes('ListItem'));
  assert.ok(nestedTypes.includes('Question'));
  assert.ok(nestedTypes.includes('Answer'));
  const answer = doc.nodes.find(n => n['@type'] === 'Answer');
  assert.equal(answer.text, 'Linked data in JSON.');

  assert.ok(doc.warnings.some(w => /block 3/i.test(w) && /invalid/i.test(w)));
});

test('malformed JSON-LD blocks are recorded and validation reports their 1-based indexes', () => {
  const validOrg = {
    '@context': 'https://schema.org', '@type': 'Organization', '@id': 'https://example.com/#org',
    name: 'Acme', url: 'https://example.com/', logo: 'https://example.com/logo.png',
  };
  const html = pageHtml({
    canonical: 'https://example.com/',
    ld: `${JSON.stringify(validOrg)}</script><script type="application/ld+json">{ "bad": true, }`,
  });
  const doc = parseHtml(html, { sourceUrl: 'https://example.com/' });
  const result = validateDocument(doc);
  const validCheck = checkById(result, 'jsonld-valid');
  const singleCheck = checkById(result, 'single-block');
  assert.equal(validCheck.ok, false);
  assert.match(validCheck.detail, /#2/);
  assert.equal(singleCheck.ok, false);
  assert.match(singleCheck.detail, /2 JSON-LD blocks/);
  assert.equal(checkById(result, 'jsonld-present').ok, true);
  assert.equal(result.summary.ok, false);
});

/* -------------------------------------------------------------------------- */
/* 3. Relative URL resolution                                                 */
/* -------------------------------------------------------------------------- */

test('relative URLs resolve against canonical, explicit base, <base href>, and final URL', () => {
  assert.equal(absolutizeUrl('../img/og.png', 'https://example.com/guides/schema/'), 'https://example.com/guides/img/og.png');
  assert.equal(absolutizeUrl('mailto:hi@example.com', 'https://example.com/'), 'mailto:hi@example.com');
  assert.equal(absolutizeUrl('//cdn.example.com/a.png', 'https://example.com/'), 'https://cdn.example.com/a.png');

  const canonicalHtml = `<!doctype html><html><head>
    <link rel="canonical" href="https://example.com/guides/schema/">
    <meta property="og:image" content="../img/og.png">
    <meta property="og:url" content="/guides/schema/">
    <script type="application/ld+json">
    {"@context":"https://schema.org","@graph":[
      {"@type":"Organization","@id":"#org","name":"Org","url":"/about","logo":"logo.png"},
      {"@type":"WebPage","@id":"#webpage","url":"/guides/schema/","about":{"@id":"#org"},"mainEntity":{"@id":"#thing"}},
      {"@type":"Thing","@id":"#thing","name":"Thing","sameAs":["https://other.example/x"]}
    ]}
    </script></head></html>`;
  const doc = parseHtml(canonicalHtml, { sourceUrl: 'https://example.com/guides/schema/?utm_source=test' });

  assert.equal(doc.canonical, 'https://example.com/guides/schema/');
  assert.equal(doc.og.image, 'https://example.com/guides/img/og.png');
  assert.equal(doc.og.url, 'https://example.com/guides/schema/');
  const org = doc.graph.find(n => n['@type'] === 'Organization');
  const page = doc.graph.find(n => n['@type'] === 'WebPage');
  const thing = doc.graph.find(n => n['@type'] === 'Thing');
  assert.equal(org['@id'], 'https://example.com/guides/schema/#org');
  assert.equal((org.url), 'https://example.com/about');
  assert.equal(org.logo, 'https://example.com/guides/schema/logo.png');
  assert.equal(page.about['@id'], 'https://example.com/guides/schema/#org');
  assert.equal(page.mainEntity['@id'], 'https://example.com/guides/schema/#thing');
  assert.equal(thing['@id'], 'https://example.com/guides/schema/#thing');
  assert.equal(thing['@id'], page.mainEntity['@id']);
  assert.equal(doc.metaTags.find(t => t.key === 'og:url').content, '/guides/schema/');
  assert.equal(checkById(validateDocument(doc), 'dangling-refs').ok, true);

  const baseHtml = `<meta property="og:image" content="img/card.png">
    <script type="application/ld+json">
    {"@context":"https://schema.org","@type":"Organization","@id":"#org","name":"Base Org","url":"/home","logo":"https://base.example/logo.png"}
    </script>`;
  const baseDoc = parseHtml(baseHtml, { sourceUrl: 'https://fetched.example/path/page', baseUrl: 'https://base.example/docs/' });
  assert.equal(baseDoc.og.image, 'https://base.example/docs/img/card.png');
  assert.equal(baseDoc.graph[0]['@id'], 'https://base.example/docs/#org');
  assert.equal(baseDoc.graph[0].url, 'https://base.example/home');

  const finalUrlDoc = parseHtml('<meta property="og:image" content="img/card.png">', { sourceUrl: 'https://final.example/blog/post' });
  assert.equal(finalUrlDoc.og.image, 'https://final.example/blog/img/card.png');
  assert.equal(finalUrlDoc.sourceUrl, 'https://final.example/blog/post');

  const htmlBaseDoc = parseHtml('<base href="https://cdn.example.com/site/"><meta property="og:image" content="img/card.png">', { sourceUrl: 'https://final.example/page' });
  assert.equal(htmlBaseDoc.og.image, 'https://cdn.example.com/site/img/card.png');
});

/* -------------------------------------------------------------------------- */
/* 4. JSON-LD-only parsing                                                    */
/* -------------------------------------------------------------------------- */

test('parseJsonLd accepts JSON-LD only and infers page basics, breadcrumbs, social fallbacks, and FAQ', () => {
  const data = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebPage', '@id': 'https://example.com/guides/faq#webpage', url: 'https://example.com/guides/faq',
        name: 'Schema FAQ', description: 'Answers about schema.org markup.',
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: '/' },
          { '@type': 'ListItem', position: 2, name: 'Guides', item: '/guides' },
          { '@type': 'ListItem', position: 3, name: 'FAQ', item: '/guides/faq' },
        ],
      },
      {
        '@type': 'FAQPage',
        mainEntity: [{
          '@type': 'Question', name: 'What is a JSON-LD graph?',
          acceptedAnswer: { '@type': 'Answer', text: 'A set of connected nodes in one JSON-LD document.' },
        }],
      },
    ],
  };
  const rawInput = `\n  ${JSON.stringify(data, null, 2)}\n  `;
  const doc = parseJsonLd(rawInput);

  assert.equal(doc.blocks.length, 1);
  assert.equal(doc.blocks[0].index, 1);
  assert.equal(doc.blocks[0].error, null);
  assert.equal(doc.blocks[0].raw, JSON.stringify(data, null, 2));
  assert.deepEqual(doc.blocks[0].data, data);
  assert.equal(doc.sourceUrl, 'https://example.com/guides/faq');
  assert.equal(doc.canonical, 'https://example.com/guides/faq');
  assert.equal(doc.title, 'Schema FAQ');
  assert.equal(doc.description, 'Answers about schema.org markup.');
  assert.equal(doc.siteName, 'example.com');
  assert.equal(doc.graph.length, 3);
  assert.equal(doc.nodes.length, 8);
  assert.deepEqual(
    doc.nodes.slice(doc.graph.length).map(n => n['@type']).sort(),
    ['Answer', 'ListItem', 'ListItem', 'ListItem', 'Question'],
  );

  assert.equal(doc.og.title, 'Schema FAQ');
  assert.equal(doc.og.description, 'Answers about schema.org markup.');
  assert.equal(doc.og.url, 'https://example.com/guides/faq');
  assert.equal(doc.og.image, null);
  assert.equal(doc.twitter.card, 'summary');
  assert.equal(doc.meta.explicitOg.title, false);
  assert.ok(doc.warnings.some(w => /Missing og:title/.test(w)));
  assert.ok(doc.warnings.some(w => /Missing og:image/.test(w)));
  assert.ok(doc.warnings.some(w => /Missing twitter:card/.test(w)));

  const google = buildGoogleModel(doc);
  assert.equal(google.displayUrl, 'example.com › Guides › FAQ');
  assert.equal(google.breadcrumbs.items[0].url, 'https://example.com/');
  assert.equal(google.breadcrumbs.items[1].url, 'https://example.com/guides');
  assert.equal(google.breadcrumbs.items[2].url, 'https://example.com/guides/faq');
  assert.equal(google.faq.questions.length, 1);
  assert.equal(google.faq.questions[0].answer, 'A set of connected nodes in one JSON-LD document.');

  const social = buildSocialModel(doc);
  assert.equal(social.platforms.facebook.title, 'Schema FAQ');
  assert.equal(social.tags.find(t => t.key === 'og:title').status, 'fallback');
  assert.equal(social.tags.find(t => t.key === 'og:image').status, 'missing');
  assert.equal(social.tags.find(t => t.key === 'twitter:card').status, 'fallback');
  assert.equal(social.tags.find(t => t.key === 'twitter:card').value, 'summary');

  const validation = validateDocument(doc);
  assert.equal(validation.summary.failed, 0, JSON.stringify(validation.checks.filter(c => !c.ok)));
});

test('parseJsonLd accepts arrays and direct objects, and records invalid input without throwing', () => {
  const org = { '@type': 'Organization', name: 'Array Co', url: 'https://array.example/', logo: 'https://array.example/logo.png' };
  const arrDoc = parseJsonLd([{ '@context': 'https://schema.org', ...org }], { sourceUrl: 'https://array.example/about' });
  assert.equal(arrDoc.blocks[0].error, null);
  assert.equal(arrDoc.graph.length, 1);
  assert.equal(arrDoc.title, 'Array Co');
  assert.equal(arrDoc.canonical, 'https://array.example/');
  assert.equal(arrDoc.sourceUrl, 'https://array.example/about');
  assert.equal(arrDoc.og.title, 'Array Co');

  const objDoc = parseJsonLd({ '@context': 'https://schema.org', '@type': 'Organization', name: 'Object Co', url: 'https://object.example/' });
  assert.equal(objDoc.blocks[0].error, null);
  assert.equal(objDoc.title, 'Object Co');
  assert.equal(objDoc.canonical, 'https://object.example/');

  const badDoc = parseJsonLd('{ "@type": "Thing", }');
  assert.equal(badDoc.blocks[0].index, 1);
  assert.ok(badDoc.blocks[0].error);
  assert.equal(badDoc.nodes.length, 0);
  assert.equal(badDoc.blocks[0].raw, '{ "@type": "Thing", }');
  const badValidation = validateDocument(badDoc);
  assert.equal(checkById(badValidation, 'jsonld-valid').ok, false);
  assert.match(checkById(badValidation, 'jsonld-valid').detail, /#1/);
  assert.equal(checkById(badValidation, 'jsonld-present').ok, false);

  const scalarDoc = parseJsonLd('"just a string"');
  assert.match(scalarDoc.blocks[0].error, /object or array/i);
});

/* -------------------------------------------------------------------------- */
/* 5. Google Search model                                                     */
/* -------------------------------------------------------------------------- */

test('buildGoogleModel resolves page, breadcrumbs, FAQ, Article, Product, Service/OfferCatalog, Organization, ItemList and Offer', () => {
  const canonical = 'https://example.com/guides/schema';
  const graph = [
    {
      '@type': 'WebPage', '@id': `${canonical}#webpage`, url: canonical, name: 'Schema guide for teams',
      description: 'A practical guide to structured data.', breadcrumb: { '@id': `${canonical}#breadcrumb` },
      mainEntity: { '@id': `${canonical}#article` },
    },
    {
      '@type': 'BreadcrumbList', '@id': `${canonical}#breadcrumb`,
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://example.com/' },
        { '@type': 'ListItem', position: 2, name: 'Blog', item: 'https://example.com/blog' },
        { '@type': 'ListItem', position: 3, name: 'Guide', item: canonical },
      ],
    },
    {
      '@type': 'FAQPage', '@id': `${canonical}#faq`,
      mainEntity: [
        { '@type': 'Question', name: 'What is JSON-LD?', acceptedAnswer: { '@type': 'Answer', text: 'Linked data in JSON.' } },
        { '@type': 'Question', name: 'Why @graph?', acceptedAnswer: { '@type': 'Answer', text: 'To connect entities in one block.' } },
      ],
    },
    {
      '@type': 'BlogPosting', '@id': `${canonical}#article`, headline: 'Schema guide for teams',
      description: 'A practical guide to structured data.',
      author: { '@type': 'Person', name: 'Maya Chen', jobTitle: 'Content Lead' },
      datePublished: '2026-01-02T09:00:00Z', dateModified: '2026-02-03T10:00:00Z',
      image: { '@type': 'ImageObject', url: 'https://cdn.example.com/article.png', width: 1200, height: 630 },
      publisher: { '@type': 'Organization', name: 'Example Co' },
      mainEntityOfPage: { '@id': `${canonical}#webpage` }, keywords: 'schema, json-ld',
    },
    {
      '@type': 'Product', '@id': `${canonical}#product`, name: 'Schema Kit', description: 'Templates and checklists.',
      brand: { '@type': 'Brand', name: 'Example Co' }, sku: 'SKU-1', url: canonical,
      image: 'https://cdn.example.com/product.png',
      offers: { '@type': 'Offer', price: '49.00', priceCurrency: 'GBP', availability: 'https://schema.org/InStock', url: canonical },
      aggregateRating: { '@type': 'AggregateRating', ratingValue: '4.8', reviewCount: '126', bestRating: '5' },
      review: [{
        '@type': 'Review', name: 'Great kit', author: { '@type': 'Person', name: 'Priya' },
        reviewRating: { '@type': 'Rating', ratingValue: '5' }, reviewBody: 'Useful checklist.', datePublished: '2026-01-15',
      }],
    },
    {
      '@type': 'Service', '@id': `${canonical}#service`, name: 'Technical SEO', serviceType: 'Technical SEO',
      description: 'Hands-on technical SEO.', provider: { '@id': `${canonical}#org` },
      areaServed: { '@type': 'Country', name: 'United Kingdom' },
      hasOfferCatalog: {
        '@type': 'OfferCatalog', name: 'Engagements',
        itemListElement: [
          { '@type': 'Offer', name: 'SEO Audit', price: '950', priceCurrency: 'GBP', itemOffered: { '@type': 'Service', name: 'SEO Audit', serviceType: 'SEO audit', provider: { '@id': `${canonical}#org` } } },
          { '@type': 'Offer', name: 'Architecture Sprint', price: '2400', priceCurrency: 'GBP', itemOffered: { '@type': 'Service', name: 'Architecture Sprint', serviceType: 'Information architecture', provider: { '@id': `${canonical}#org` } } },
        ],
      },
    },
    {
      '@type': 'ProfessionalService', '@id': `${canonical}#org`, name: 'Example Co', legalName: 'Example Co Ltd',
      url: 'https://example.com/', logo: 'https://cdn.example.com/logo.png', description: 'A web studio.',
      email: 'hello@example.com', priceRange: '££',
      address: { '@type': 'PostalAddress', streetAddress: '1 High Street', addressLocality: 'Bristol', addressCountry: 'GB' },
      areaServed: { '@type': 'Country', name: 'United Kingdom' }, knowsAbout: ['SEO', 'Structured data'],
      sameAs: ['https://www.linkedin.com/company/example'],
    },
    {
      '@type': 'ItemList', '@id': `${canonical}#list`, name: 'Popular guides',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Guide A', item: 'https://example.com/a' },
        { '@type': 'ListItem', position: 2, name: 'Guide B', item: 'https://example.com/b' },
      ],
    },
    { '@type': 'Offer', '@id': `${canonical}#consult`, name: 'Free consultation', price: '0', priceCurrency: 'GBP' },
  ];
  const html = pageHtml({
    title: 'Schema guide for teams', description: 'A practical guide to structured data.', canonical,
    meta: metaList([
      ['property', 'og:site_name', 'Example Co'],
      ['property', 'og:title', 'Schema guide for teams'],
      ['property', 'og:description', 'A practical guide to structured data.'],
      ['property', 'og:image', 'https://cdn.example.com/card.png'],
      ['property', 'og:image:width', '1200'], ['property', 'og:image:height', '630'], ['property', 'og:image:alt', 'Card'],
      ['property', 'og:url', canonical],
      ['name', 'twitter:card', 'summary_large_image'],
    ]),
    ld: { '@context': 'https://schema.org', '@graph': graph },
  });
  const doc = parseHtml(html, { sourceUrl: canonical });
  const g = buildGoogleModel(doc);

  assert.equal(g.pageType, 'WebPage');
  assert.equal(g.title, 'Schema guide for teams');
  assert.equal(g.description, 'A practical guide to structured data.');
  assert.equal(g.siteName, 'Example Co');
  assert.equal(g.canonical, canonical);
  assert.equal(g.displayUrl, 'example.com › Blog › Guide');
  assert.equal(g.favicon, null);

  assert.equal(g.breadcrumbs.items.length, 3);
  assert.deepEqual(g.breadcrumbs.items.map(i => i.name), ['Home', 'Blog', 'Guide']);
  assert.equal(g.breadcrumbs.items[2].url, canonical);

  assert.equal(g.faq.questions.length, 2);
  assert.equal(g.faq.questions[0].question, 'What is JSON-LD?');
  assert.equal(g.faq.questions[1].answer, 'To connect entities in one block.');

  assert.equal(g.article.type, 'BlogPosting');
  assert.equal(g.article.headline, 'Schema guide for teams');
  assert.equal(g.article.author, 'Maya Chen');
  assert.equal(g.article.datePublished, '2026-01-02T09:00:00Z');
  assert.equal(g.article.dateModified, '2026-02-03T10:00:00Z');
  assert.equal(g.article.image.url, 'https://cdn.example.com/article.png');
  assert.equal(g.article.image.width, 1200);
  assert.equal(g.article.image.height, 630);
  assert.equal(g.article.publisher.name, 'Example Co');
  assert.equal(g.article.keywords, 'schema, json-ld');

  assert.equal(g.product.name, 'Schema Kit');
  assert.equal(g.product.brand, 'Example Co');
  assert.equal(g.product.priceRange.price, '49.00');
  assert.equal(g.product.priceRange.currency, 'GBP');
  assert.equal(g.product.priceRange.availability, 'InStock');
  assert.equal(g.product.offers.length, 1);
  assert.equal(g.product.rating.value, 4.8);
  assert.equal(g.product.rating.count, 126);
  assert.equal(g.product.reviews.length, 1);
  assert.equal(g.product.reviews[0].author, 'Priya');
  assert.equal(g.product.reviews[0].rating, 5);
  assert.equal(g.product.reviews[0].body, 'Useful checklist.');

  assert.equal(g.service.name, 'Technical SEO');
  assert.equal(g.service.provider.name, 'Example Co');
  assert.equal(g.service.provider.type, 'ProfessionalService');
  assert.equal(g.service.areaServed, 'United Kingdom');
  assert.equal(g.service.catalogName, 'Engagements');
  assert.equal(g.service.offers.length, 2);
  assert.equal(g.service.offers[0].name, 'SEO Audit');
  assert.equal(g.service.offers[0].price, '950');
  assert.equal(g.service.offers[1].price, '2400');

  assert.equal(g.organization.type, 'ProfessionalService');
  assert.equal(g.organization.isProfessionalService, true);
  assert.equal(g.organization.legalName, 'Example Co Ltd');
  assert.equal(g.organization.address, '1 High Street, Bristol, GB');
  assert.deepEqual(g.organization.knowsAbout, ['SEO', 'Structured data']);

  assert.equal(g.itemLists.length, 1);
  assert.equal(g.itemLists[0].name, 'Popular guides');
  assert.deepEqual(g.itemLists[0].items.map(i => [i.name, i.url]), [['Guide A', 'https://example.com/a'], ['Guide B', 'https://example.com/b']]);

  assert.equal(g.standaloneOffers.length, 1);
  assert.equal(g.standaloneOffers[0].name, 'Free consultation');

  const eligibility = Object.fromEntries(g.eligibility.map(e => [e.key, e]));
  assert.equal(eligibility.faq.status, 'limited');
  assert.equal(eligibility.breadcrumbs.status, 'eligible');
  assert.equal(eligibility.article.status, 'eligible');
  assert.equal(eligibility.product.status, 'eligible');
  assert.equal(eligibility.entity.status, 'entity');
  assert.equal(eligibility.itemlist.status, 'info');
  assert.equal(eligibility.offer.status, 'info');
  assert.ok(g.badges.some(b => /FAQ rich result limited to gov\/health sites/.test(b)));
  assert.ok(g.badges.includes('Breadcrumbs eligible'));
  assert.ok(g.badges.includes('Article rich result eligible'));
  assert.ok(g.badges.includes('Product rich result eligible'));
  assert.ok(g.badges.some(b => /Entity markup/.test(b)));
  assert.equal(g.counts.offers, 4);
});

test('buildGoogleModel reports no rich-result types honestly', () => {
  const doc = parseHtml(pageHtml({ ld: { '@context': 'https://schema.org', '@type': 'Thing', name: 'Just a thing' } }));
  const g = buildGoogleModel(doc);
  assert.equal(g.eligibility.length, 1);
  assert.equal(g.eligibility[0].key, 'none');
  assert.equal(g.faq, null);
  assert.equal(g.article, null);
  assert.equal(g.product, null);
  assert.equal(g.service, null);
  assert.equal(g.organization, null);
});

/* -------------------------------------------------------------------------- */
/* 6. Social model & diagnostics                                              */
/* -------------------------------------------------------------------------- */

test('buildSocialModel renders clean Facebook, X and LinkedIn platforms with explicit tag statuses', () => {
  const doc = parseHtml(socialHtml(), { sourceUrl: 'https://www.example.com/page' });
  const social = buildSocialModel(doc);

  assert.equal(social.warnings.length, 0);
  assert.equal(social.image.url, 'https://cdn.example.com/card.png');
  assert.equal(social.image.width, 1200);
  assert.equal(social.image.height, 630);
  assert.equal(social.image.source, 'og:image');

  assert.equal(social.platforms.facebook.domain, 'example.com');
  assert.equal(social.platforms.facebook.title, 'Example page title');
  assert.equal(social.platforms.facebook.description, 'A concise description of the page.');
  assert.equal(social.platforms.facebook.image, 'https://cdn.example.com/card.png');

  assert.equal(social.platforms.x.card, 'summary_large_image');
  assert.equal(social.platforms.x.layout, 'large');
  assert.equal(social.platforms.x.domain, 'example.com');
  assert.equal(social.platforms.x.title, 'Example page title');

  assert.equal(social.platforms.linkedin.domain, 'example.com');
  assert.equal(social.platforms.linkedin.image, 'https://cdn.example.com/card.png');
  assert.equal(social.platforms.linkedin.title, 'Example page title');

  const tag = key => social.tags.find(t => t.key === key);
  assert.equal(tag('og:title').status, 'explicit');
  assert.equal(tag('og:title').value, 'Example page title');
  assert.equal(tag('og:image:width').status, 'explicit');
  assert.equal(tag('og:image:width').value, '1200');
  assert.equal(tag('og:image').status, 'explicit');
  assert.equal(tag('og:image').value, 'https://cdn.example.com/card.png');
  assert.equal(tag('twitter:card').status, 'explicit');
  assert.equal(tag('twitter:site').status, 'missing');
  assert.equal(tag('og:image:alt').value, 'A descriptive card alt');
  assert.equal(social.summary.warnings, 0);
  assert.equal(social.summary.fallbackTags, 0);
  assert.equal(social.summary.missingTags, 2);

  const summaryDoc = parseHtml(socialHtml({ twitterCard: 'summary' }));
  const summarySocial = buildSocialModel(summaryDoc);
  assert.equal(summarySocial.platforms.x.card, 'summary');
  assert.equal(summarySocial.platforms.x.layout, 'summary');
});

test('social diagnostics flag missing OG image, missing twitter:card, missing dimensions/alt, small/wrong-ratio images, long text and URL mismatch', () => {
  // Missing image + missing twitter:card.
  const noImageMetas = metaList([
    ['property', 'og:title', 'Example page title'],
    ['property', 'og:description', 'A concise description of the page.'],
    ['property', 'og:url', 'https://example.com/page'],
  ]);
  const noImage = buildSocialModel(parseHtml(socialHtml({ metas: noImageMetas })));
  let codes = noImage.warnings.map(w => w.code);
  assert.ok(codes.includes('og-image-missing'));
  assert.ok(codes.includes('twitter-card-missing'));
  assert.equal(codes.includes('og-image-alt-missing'), false);
  assert.equal(noImage.platforms.facebook.image, null);
  assert.equal(noImage.platforms.x.card, 'summary');
  assert.equal(noImage.tags.find(t => t.key === 'og:image').status, 'missing');
  assert.equal(noImage.tags.find(t => t.key === 'twitter:card').status, 'fallback');
  assert.equal(noImage.tags.find(t => t.key === 'twitter:card').value, 'summary');

  // Small image with wrong ratio.
  const small = buildSocialModel(parseHtml(socialHtml({ imageWidth: '800', imageHeight: '400' })));
  codes = small.warnings.map(w => w.code);
  assert.ok(codes.includes('og-image-too-small'));
  assert.ok(codes.includes('og-image-ratio'));
  assert.match(small.warnings.find(w => w.code === 'og-image-too-small').message, /800×400/);

  // Large but wrong ratio.
  const ratio = buildSocialModel(parseHtml(socialHtml({ imageWidth: '1200', imageHeight: '900' })));
  codes = ratio.warnings.map(w => w.code);
  assert.equal(codes.includes('og-image-too-small'), false);
  assert.ok(codes.includes('og-image-ratio'));

  // Missing dimensions.
  const noDims = buildSocialModel(parseHtml(socialHtml({ imageWidth: null, imageHeight: null })));
  assert.ok(noDims.warnings.some(w => w.code === 'og-image-dimensions-missing'));
  assert.equal(noDims.warnings.some(w => w.code === 'og-image-ratio'), false);

  // Missing og:image:alt.
  const noAlt = buildSocialModel(parseHtml(socialHtml({ imageAlt: null, metas: cleanSocialMetas({ imageAlt: null }) })));
  assert.ok(noAlt.warnings.some(w => w.code === 'og-image-alt-missing'));
  assert.equal(noAlt.tags.find(t => t.key === 'og:image:alt').status, 'fallback');
  assert.equal(noAlt.tags.find(t => t.key === 'og:image:alt').value, 'A descriptive card alt');

  // Long title and description.
  const longTitle = 'A'.repeat(61);
  const longDescription = 'B'.repeat(161);
  const longDoc = parseHtml(socialHtml({
    title: longTitle, description: longDescription,
    metas: cleanSocialMetas({ title: longTitle, description: longDescription }),
  }));
  const longSocial = buildSocialModel(longDoc);
  assert.ok(longSocial.warnings.some(w => w.code === 'title-too-long' && /61 characters/.test(w.message)));
  assert.ok(longSocial.warnings.some(w => w.code === 'description-too-long' && /161 characters/.test(w.message)));
  assert.equal(longDoc.meta.explicitOg.title, true);

  // og:url vs canonical mismatch.
  const mismatch = buildSocialModel(parseHtml(socialHtml({ ogUrl: 'https://example.com/another-page' })));
  const mismatchWarning = mismatch.warnings.find(w => w.code === 'og-url-canonical-mismatch');
  assert.ok(mismatchWarning);
  assert.match(mismatchWarning.message, /another-page/);
  assert.match(mismatchWarning.message, /canonical/);

  // Missing og:title / description / url warnings.
  const bareMetas = metaList([['name', 'twitter:card', 'summary']]);
  const bare = buildSocialModel(parseHtml(socialHtml({ metas: bareMetas })));
  codes = bare.warnings.map(w => w.code);
  for (const expected of ['og-title-missing', 'og-description-missing', 'og-image-missing', 'og-url-missing']) {
    assert.ok(codes.includes(expected), `expected ${expected}`);
  }
});

test('social fallbacks use page title/description and Twitter image, but explicit gaps remain warned and tagged fallback', () => {
  const metas = metaList([
    ['property', 'og:url', 'https://example.com/page'],
    ['name', 'twitter:card', 'summary_large_image'],
    ['name', 'twitter:image', '/images/tw.png'],
  ]);
  const html = pageHtml({
    title: 'Fallback page title', description: 'Fallback page description.', canonical: 'https://example.com/page', meta: metas,
  });
  const doc = parseHtml(html, { sourceUrl: 'https://example.com/page' });
  const social = buildSocialModel(doc);
  const codes = social.warnings.map(w => w.code);

  assert.ok(codes.includes('og-title-missing'));
  assert.ok(codes.includes('og-description-missing'));
  assert.ok(codes.includes('og-image-missing'));
  assert.equal(codes.includes('twitter-card-missing'), false);

  assert.equal(doc.og.title, 'Fallback page title');
  assert.equal(doc.og.description, 'Fallback page description.');
  assert.equal(doc.og.image, 'https://example.com/images/tw.png');
  assert.equal(doc.og.imageSource, 'twitter');
  assert.equal(social.platforms.facebook.title, 'Fallback page title');
  assert.equal(social.platforms.facebook.image, 'https://example.com/images/tw.png');
  assert.equal(social.image.source, 'twitter:image');

  const tag = key => social.tags.find(t => t.key === key);
  assert.equal(tag('og:title').status, 'fallback');
  assert.equal(tag('og:title').value, 'Fallback page title');
  assert.equal(tag('og:description').status, 'fallback');
  assert.equal(tag('og:image').status, 'fallback');
  assert.equal(tag('og:image').value, 'https://example.com/images/tw.png');
  assert.equal(tag('twitter:image').status, 'explicit');
  assert.equal(tag('twitter:image').value, '/images/tw.png');
  assert.ok(social.summary.fallbackTags >= 3);
  assert.ok(doc.warnings.some(w => /Missing og:title/.test(w)));
});

/* -------------------------------------------------------------------------- */
/* 7. Demo documents                                                          */
/* -------------------------------------------------------------------------- */

test('all three built-in demos parse, validate, and render cleanly with zero failures and zero warnings', () => {
  const demos = buildDemos('https://demo.example/assets/');
  assert.equal(demos.length, 3);
  assert.deepEqual(demos.map(d => d.id), ['service', 'article', 'product']);

  for (const demo of demos) {
    const doc = parseHtml(demo.html, { sourceUrl: demo.sourceUrl });

    assert.equal(doc.title, doc.og.title, `${demo.id}: title matches og:title`);
    assert.equal(doc.description, doc.og.description, `${demo.id}: description matches og:description`);
    assert.ok(doc.title.length <= 60, `${demo.id}: title length ${doc.title.length}`);
    assert.ok(doc.description.length <= 160, `${demo.id}: description length ${doc.description.length}`);
    assert.equal(doc.canonical, demo.sourceUrl, `${demo.id}: canonical matches source`);
    assert.equal(doc.og.url, doc.canonical, `${demo.id}: og:url matches canonical`);
    assert.equal(doc.og.image, 'https://demo.example/assets/demo-card.svg');
    assert.equal(doc.og.imageWidth, 1200);
    assert.equal(doc.og.imageHeight, 630);
    assert.ok(doc.og.imageAlt && doc.og.imageAlt.length > 10);
    assert.equal(doc.favicon, 'https://demo.example/assets/favicon.svg');
    assert.equal(doc.blocks.length, 1);
    assert.equal(doc.blocks[0].error, null);
    assert.equal(doc.warnings.length, 0, `${demo.id}: warnings -> ${JSON.stringify(doc.warnings)}`);
    assert.equal(doc.meta.explicitOg.image, true);
    assert.equal(doc.meta.explicitTwitter.card, true);

    const graph = buildGraphModel(doc);
    assert.ok(graph.topLevel.length >= 6, `${demo.id}: top-level nodes`);
    assert.ok(graph.nested.length >= 1, `${demo.id}: nested nodes`);
    assert.ok(graph.edges.some(e => e.kind === 'reference' && e.resolved), `${demo.id}: resolved reference edge`);
    assert.ok(graph.edges.some(e => e.kind === 'nested'), `${demo.id}: nested edge`);
    assert.equal(graph.edges.filter(e => e.kind === 'reference' && !e.resolved).length, 0, `${demo.id}: no dangling edges`);

    const social = buildSocialModel(doc);
    assert.equal(social.warnings.length, 0, `${demo.id}: social warnings`);
    assert.equal(social.summary.warnings, 0);
    assert.equal(social.summary.fallbackTags, 0);
    assert.equal(social.platforms.facebook.image, 'https://demo.example/assets/demo-card.svg');
    assert.equal(social.platforms.x.card, 'summary_large_image');
    assert.equal(social.platforms.x.layout, 'large');
    assert.equal(social.platforms.linkedin.domain, 'northstar.example');
    assert.equal(social.tags.length, 17);

    const validation = validateDocument(doc);
    const failed = validation.checks.filter(c => !c.ok);
    assert.equal(validation.summary.failed, 0, `${demo.id}: failed checks -> ${JSON.stringify(failed)}`);
    assert.equal(validation.summary.ok, true);
    assert.ok(validation.summary.total >= 12);

    const google = buildGoogleModel(doc);
    assert.equal(google.siteName, 'Northstar Studio');
    assert.equal(google.pageType, 'WebPage');
    assert.equal(google.breadcrumbs.items.length, 3);
    assert.ok(google.organization && google.organization.name === 'Northstar Studio');
    assert.ok(google.badges.includes('Breadcrumbs eligible'));
    assert.ok(google.badges.some(b => /Entity markup/.test(b)));
    const elig = Object.fromEntries(google.eligibility.map(e => [e.key, e]));
    if (google.faq) assert.equal(elig.faq.status, 'limited');
    assert.equal(elig.breadcrumbs.status, 'eligible');

    if (demo.id === 'service') {
      assert.equal(google.faq.questions.length, 4);
      assert.equal(google.service.name, 'Technical SEO');
      assert.equal(google.service.offers.length, 4);
      assert.equal(google.service.provider.name, 'Northstar Studio');
      assert.equal(google.organization.type, 'ProfessionalService');
      assert.equal(google.organization.isProfessionalService, true);
      assert.equal(doc.article.publishedTime, null);
      assert.equal(google.article, null);
      assert.equal(google.product, null);
      assert.equal(google.displayUrl, 'northstar.example › Services › Technical SEO');
      assert.equal(google.counts.offers, 4);
      assert.ok(elig.entity);
    }

    if (demo.id === 'article') {
      assert.equal(google.article.type, 'BlogPosting');
      assert.equal(google.article.headline, 'A Practical Guide to Structured Data');
      assert.equal(google.article.author, 'Maya Chen');
      assert.equal(google.article.image.url, 'https://demo.example/assets/demo-card.svg');
      assert.equal(google.article.image.width, 1200);
      assert.equal(google.article.publisher.name, 'Northstar Studio');
      assert.equal(google.faq.questions.length, 3);
      assert.equal(google.product, null);
      assert.equal(google.service, null);
      assert.equal(google.displayUrl, 'northstar.example › Blog › Structured Data Guide');
      assert.equal(elig.article.status, 'eligible');
      assert.equal(doc.article.publishedTime, '2026-11-18T09:00:00+00:00');
      assert.equal(doc.article.modifiedTime, '2026-12-02T10:30:00+00:00');
      assert.equal(doc.article.author, 'Maya Chen');
      assert.deepEqual(doc.article.tags, ['Structured data', 'JSON-LD']);
    }

    if (demo.id === 'product') {
      assert.equal(google.product.name, 'Schema Audit Kit');
      assert.equal(google.product.brand, 'Northstar Studio');
      assert.equal(google.product.sku, 'NS-SAK-001');
      assert.equal(google.product.priceRange.price, '49.00');
      assert.equal(google.product.priceRange.currency, 'GBP');
      assert.equal(google.product.priceRange.availability, 'InStock');
      assert.equal(google.product.offers.length, 1);
      assert.equal(google.product.offers[0].seller, 'Northstar Studio');
      assert.equal(google.product.rating.value, 4.8);
      assert.equal(google.product.rating.count, 126);
      assert.equal(google.product.reviews.length, 2);
      assert.equal(google.product.reviews[0].author, 'Priya Raman');
      assert.equal(google.product.reviews[1].rating, 4);
      assert.equal(google.faq, null);
      assert.equal(google.article, null);
      assert.equal(google.displayUrl, 'northstar.example › Shop › Schema Audit Kit');
      assert.equal(elig.product.status, 'eligible');
    }
  }
});

/* -------------------------------------------------------------------------- */
/* 8. Graph model                                                             */
/* -------------------------------------------------------------------------- */

test('buildGraphModel separates top-level and nested nodes and builds resolved reference and nested edges', () => {
  const demo = buildDemos('https://demo.example/assets/')[0];
  const doc = parseHtml(demo.html, { sourceUrl: demo.sourceUrl });
  const gm = buildGraphModel(doc);

  assert.equal(gm.topLevel.length, doc.graph.length);
  assert.equal(gm.nested.length, doc.nodes.length - doc.graph.length);
  assert.equal(gm.nodes.length, doc.nodes.length);
  assert.ok(gm.byKey.has(gm.topLevel[0].key));

  const serviceEntry = gm.topLevel.find(e => e.types.includes('Service'));
  assert.ok(serviceEntry);
  assert.ok(serviceEntry.edges.some(e => e.kind === 'reference' && e.prop === 'provider' && e.resolved));
  assert.ok(serviceEntry.edges.some(e => e.kind === 'nested' && e.prop === 'hasOfferCatalog' && e.resolved));

  const providerEdge = gm.edges.find(e => e.from === serviceEntry.key && e.prop === 'provider' && e.kind === 'reference');
  assert.equal(providerEdge.to, 'https://northstar.example/#organization');
  assert.equal(providerEdge.toKey, 'https://northstar.example/#organization');
  assert.equal(providerEdge.resolved, true);
  assert.ok(gm.byKey.has(providerEdge.toKey));

  const nestedEdge = serviceEntry.edges.find(e => e.kind === 'nested');
  assert.equal(nestedEdge.toKey, nestedEdge.to);
  assert.ok(gm.byKey.has(nestedEdge.toKey));

  // Every nested entry has a unique key that a parent edge points to.
  for (const entry of gm.nested) {
    assert.ok(gm.edges.some(e => e.kind === 'nested' && e.toKey === entry.key), `nested node ${entry.label} should be connected`);
  }
});

/* -------------------------------------------------------------------------- */
/* 9. Validation                                                              */
/* -------------------------------------------------------------------------- */

test('validation passes for a minimal clean document', () => {
  const canonical = 'https://example.com/';
  const ld = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization', '@id': 'https://example.com/#org', name: 'Acme', url: 'https://example.com/',
        logo: { '@type': 'ImageObject', url: 'https://example.com/logo.png' },
      },
      { '@type': 'WebPage', '@id': 'https://example.com/#webpage', url: canonical, about: { '@id': 'https://example.com/#org' } },
    ],
  };
  const doc = parseHtml(pageHtml({ title: 'Acme home', description: 'Acme homepage.', canonical, ld }), { sourceUrl: canonical });
  const result = validateDocument(doc);
  assert.deepEqual(result.checks.filter(c => !c.ok), []);
  assert.equal(result.summary.ok, true);
  assert.equal(result.summary.failed, 0);
  assert.equal(result.summary.passed, result.summary.total);
  assert.equal(checkById(result, 'dangling-refs').ok, true);
  assert.match(checkById(result, 'dangling-refs').detail, /1 local reference/);
});

test('validation catches duplicate @id values, dangling local refs (but ignores external refs) and empty arrays', () => {
  const ld = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization', '@id': 'https://example.com/#org', name: 'Acme', url: 'https://example.com/',
        logo: 'https://example.com/logo.png', knowsAbout: [],
      },
      {
        '@type': 'Organization', '@id': 'https://example.com/#org', name: 'Acme Duplicate', url: 'https://example.com/',
        logo: 'https://example.com/logo.png',
      },
      {
        '@type': 'WebPage', '@id': 'https://example.com/#webpage', about: { '@id': 'https://example.com/#missing' },
        sameAs: [{ '@id': 'https://external.example/profile' }],
      },
    ],
  };
  const doc = parseHtml(pageHtml({ canonical: 'https://example.com/', ld }), { sourceUrl: 'https://example.com/' });
  const result = validateDocument(doc);

  const unique = checkById(result, 'unique-ids');
  assert.equal(unique.ok, false);
  assert.match(unique.detail, /https:\/\/example\.com\/#org/);

  const dangling = checkById(result, 'dangling-refs');
  assert.equal(dangling.ok, false);
  assert.match(dangling.detail, /https:\/\/example\.com\/#missing/);
  assert.doesNotMatch(dangling.detail, /external\.example/);

  const empty = checkById(result, 'empty-arrays');
  assert.equal(empty.ok, false);
  assert.match(empty.detail, /knowsAbout/);
});

test('validation checks type-specific recommended properties', () => {
  // Article missing author and image, with headline/datePublished present.
  const articleDoc = parseHtml(pageHtml({
    ld: {
      '@context': 'https://schema.org',
      '@type': 'BlogPosting', headline: 'Half-finished post', datePublished: '2026-01-01',
    },
  }));
  const articleCheck = validateDocument(articleDoc).checks.find(c => c.id.startsWith('article-properties-'));
  assert.equal(articleCheck.ok, false);
  assert.match(articleCheck.detail, /author/);
  assert.match(articleCheck.detail, /image/);
  assert.doesNotMatch(articleCheck.detail, /headline/);
  assert.doesNotMatch(articleCheck.detail, /datePublished/);

  // FAQPage with a missing acceptedAnswer.
  const faqDoc = parseHtml(pageHtml({
    ld: {
      '@context': 'https://schema.org', '@type': 'FAQPage',
      mainEntity: [
        { '@type': 'Question', name: 'Answered?', acceptedAnswer: { '@type': 'Answer', text: 'Yes.' } },
        { '@type': 'Question', name: 'Missing answer?' },
      ],
    },
  }));
  const faqCheck = validateDocument(faqDoc).checks.find(c => c.id.startsWith('faq-questions-'));
  assert.equal(faqCheck.ok, false);
  assert.match(faqCheck.detail, /Question 2/);
  assert.match(faqCheck.detail, /acceptedAnswer\.text/);
  assert.doesNotMatch(faqCheck.detail, /Question 1/);

  // BreadcrumbList out-of-order positions.
  const crumbDoc = parseHtml(pageHtml({
    ld: {
      '@context': 'https://schema.org', '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://example.com/' },
        { '@type': 'ListItem', position: 3, name: 'Gap', item: 'https://example.com/gap' },
        { '@type': 'ListItem', position: 2, name: 'Back', item: 'https://example.com/back' },
      ],
    },
  }));
  const crumbCheck = validateDocument(crumbDoc).checks.find(c => c.id.startsWith('breadcrumb-positions-'));
  assert.equal(crumbCheck.ok, false);
  assert.match(crumbCheck.detail, /position/);

  // Product missing offers.
  const productDoc = parseHtml(pageHtml({
    ld: { '@context': 'https://schema.org', '@type': 'Product', name: 'No offers product' },
  }));
  const productCheck = validateDocument(productDoc).checks.find(c => c.id.startsWith('product-properties-'));
  assert.equal(productCheck.ok, false);
  assert.match(productCheck.detail, /offers/);

  // Organization missing logo.
  const orgDoc = parseHtml(pageHtml({
    ld: { '@context': 'https://schema.org', '@type': 'Organization', name: 'No Logo Ltd', url: 'https://example.com/' },
  }));
  const orgCheck = validateDocument(orgDoc).checks.find(c => c.id.startsWith('org-properties-'));
  assert.equal(orgCheck.ok, false);
  assert.match(orgCheck.detail, /logo/);
  assert.doesNotMatch(orgCheck.detail, /name/);

  // Service missing provider and both areaServed/serviceType.
  const serviceDoc = parseHtml(pageHtml({
    ld: { '@context': 'https://schema.org', '@type': 'Service', name: 'Bare service' },
  }));
  const serviceCheck = validateDocument(serviceDoc).checks.find(c => c.id.startsWith('service-properties-'));
  assert.equal(serviceCheck.ok, false);
  assert.match(serviceCheck.detail, /provider/);
  assert.match(serviceCheck.detail, /areaServed or serviceType/);

  // A complete Service (provider + serviceType) passes.
  const goodServiceDoc = parseHtml(pageHtml({
    ld: {
      '@context': 'https://schema.org', '@type': 'Service', name: 'Complete service',
      provider: { '@type': 'Organization', name: 'Provider', url: 'https://example.com/', logo: 'https://example.com/logo.png' },
      serviceType: 'Consulting',
    },
  }));
  const goodServiceCheck = validateDocument(goodServiceDoc).checks.find(c => c.id.startsWith('service-properties-'));
  assert.equal(goodServiceCheck.ok, true);
});

test('validation flags missing meta basics, missing schema.org context, and oversized JSON-LD payloads', () => {
  const org = {
    '@context': 'https://schema.org', '@type': 'Organization', '@id': 'https://example.com/#org',
    name: 'Acme', url: 'https://example.com/', logo: 'https://example.com/logo.png',
  };
  const bareDoc = parseHtml(pageHtml({ title: null, description: null, canonical: null, ld: org }));
  const bareResult = validateDocument(bareDoc);
  assert.equal(checkById(bareResult, 'meta-title').ok, false);
  assert.equal(checkById(bareResult, 'meta-description').ok, false);
  assert.equal(checkById(bareResult, 'meta-canonical').ok, false);
  assert.equal(bareDoc.meta.hasTitle, false);
  assert.equal(bareDoc.meta.hasDescription, false);
  assert.equal(bareDoc.meta.hasCanonical, false);

  const noContextDoc = parseHtml(pageHtml({
    title: 'No context', description: 'A page.', canonical: 'https://example.com/',
    ld: { '@type': 'Organization', name: 'No Context', url: 'https://example.com/', logo: 'https://example.com/logo.png' },
  }));
  const noContextResult = validateDocument(noContextDoc);
  const contextCheck = checkById(noContextResult, 'schema-context');
  assert.equal(contextCheck.ok, false);
  assert.match(contextCheck.detail, /#1/);
  assert.equal(checkById(noContextResult, 'meta-title').ok, true);

  const bigDoc = parseHtml(pageHtml({
    canonical: 'https://example.com/', ld: {
      '@context': 'https://schema.org', '@type': 'Organization', name: 'Big Org', url: 'https://example.com/',
      logo: 'https://example.com/logo.png', description: 'x'.repeat(52_000),
    },
  }));
  const sizeCheck = checkById(validateDocument(bigDoc), 'schema-size');
  assert.equal(sizeCheck.ok, false);
  assert.match(sizeCheck.detail, /50,000/);
});
