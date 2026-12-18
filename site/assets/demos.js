/**
 * Built-in demo documents. They are stored as realistic HTML strings so the
 * hosted static site is useful even without the local fetch server.
 *
 * @param {string} assetBaseUrl Absolute URL of the `assets/` directory with trailing slash.
 */

const attr = (value) => String(value)
  .replaceAll('&', '&amp;')
  .replaceAll('"', '&quot;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;');

function renderDemoHtml({
  title, description, canonical, image, favicon, siteName = 'Northstar Studio',
  ogType = 'website', twitterSite, twitterCreator, articleMeta = '', jsonLd, body,
}) {
  return `<!doctype html>
<html lang="en-GB">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${attr(title)}</title>
  <meta name="description" content="${attr(description)}">
  <link rel="canonical" href="${attr(canonical)}">
  <link rel="icon" type="image/svg+xml" href="${attr(favicon)}">

  <meta property="og:title" content="${attr(title)}">
  <meta property="og:description" content="${attr(description)}">
  <meta property="og:type" content="${attr(ogType)}">
  <meta property="og:url" content="${attr(canonical)}">
  <meta property="og:site_name" content="${attr(siteName)}">
  <meta property="og:locale" content="en_GB">
  <meta property="og:image" content="${attr(image)}">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="Schema Simulator — preview structured data for Google Search and social cards">
  ${articleMeta}

  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${attr(title)}">
  <meta name="twitter:description" content="${attr(description)}">
  <meta name="twitter:image" content="${attr(image)}">
  <meta name="twitter:image:alt" content="Schema Simulator — preview structured data for Google Search and social cards">
  <meta name="twitter:site" content="${attr(twitterSite)}">
  <meta name="twitter:creator" content="${attr(twitterCreator)}">

  <script type="application/ld+json">
${JSON.stringify(jsonLd, null, 2)}
  </script>
</head>
<body>
  <main>
    <h1>${attr(title)}</h1>
    <p>${attr(description)}</p>
  </main>
</body>
</html>`;
}

export function buildDemos(assetBaseUrl) {
  const base = assetBaseUrl.endsWith('/') ? assetBaseUrl : `${assetBaseUrl}/`;
  const demoImage = `${base}demo-card.svg`;
  const demoFavicon = `${base}favicon.svg`;
  const siteRoot = 'https://northstar.example/';
  const organizationId = `${siteRoot}#organization`;
  const websiteId = `${siteRoot}#website`;

  const organization = {
    '@type': 'ProfessionalService',
    '@id': organizationId,
    name: 'Northstar Studio',
    legalName: 'Northstar Studio Ltd',
    url: siteRoot,
    logo: demoFavicon,
    image: demoImage,
    description: 'An independent web strategy studio helping ambitious teams build fast, findable and trustworthy websites.',
    email: 'hello@northstar.example',
    telephone: '+44 20 7946 0100',
    priceRange: '££',
    foundingDate: '2018-04-12',
    address: {
      '@type': 'PostalAddress',
      streetAddress: '18 Foundry Lane',
      addressLocality: 'Bristol',
      addressRegion: 'England',
      postalCode: 'BS1 4TR',
      addressCountry: 'GB',
    },
    areaServed: { '@type': 'Country', name: 'United Kingdom' },
    knowsAbout: ['Technical SEO', 'Structured data', 'Answer engine optimisation', 'Web performance'],
    sameAs: ['https://www.linkedin.com/company/northstar-studio', 'https://github.com/northstar-studio'],
  };

  const website = {
    '@type': 'WebSite',
    '@id': websiteId,
    url: siteRoot,
    name: 'Northstar Studio',
    description: 'Technical SEO, content strategy and web performance for ambitious teams.',
    inLanguage: 'en-GB',
    publisher: { '@id': organizationId },
  };

  /* ---------------------------------------------------------------------- */
  /* 1. Service page                                                         */
  /* ---------------------------------------------------------------------- */
  const serviceCanonical = `${siteRoot}services/technical-seo`;
  const serviceTitle = 'Technical SEO Services | Northstar Studio';
  const serviceDescription = 'Technical SEO audits, site architecture and structured data fixes that help search engines crawl, understand and rank your site.';
  const servicePageId = `${serviceCanonical}#webpage`;
  const serviceImageId = `${serviceCanonical}#primaryimage`;
  const serviceId = `${serviceCanonical}#service`;
  const serviceBreadcrumbId = `${serviceCanonical}#breadcrumb`;

  const serviceJsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      website,
      organization,
      {
        '@type': 'ImageObject',
        '@id': serviceImageId,
        url: demoImage,
        width: 1200,
        height: 630,
        caption: 'Schema Simulator — preview structured data for Google Search and social cards',
      },
      {
        '@type': 'WebPage',
        '@id': servicePageId,
        url: serviceCanonical,
        name: serviceTitle,
        description: serviceDescription,
        inLanguage: 'en-GB',
        isPartOf: { '@id': websiteId },
        about: { '@id': organizationId },
        primaryImageOfPage: { '@id': serviceImageId },
        breadcrumb: { '@id': serviceBreadcrumbId },
        mainEntity: { '@id': serviceId },
      },
      {
        '@type': 'Service',
        '@id': serviceId,
        name: 'Technical SEO',
        serviceType: 'Technical SEO',
        description: 'Hands-on technical SEO engagements that remove crawl barriers, clarify site architecture and ship structured data that search engines can trust.',
        url: serviceCanonical,
        provider: { '@id': organizationId },
        areaServed: { '@type': 'Country', name: 'United Kingdom' },
        audience: { '@type': 'BusinessAudience', audienceType: 'Growing B2B and ecommerce brands' },
        hasOfferCatalog: {
          '@type': 'OfferCatalog',
          '@id': `${serviceCanonical}#catalog`,
          name: 'Technical SEO engagements',
          itemListElement: [
            {
              '@type': 'Offer',
              name: 'SEO Discovery Audit',
              description: 'A prioritised technical audit covering crawling, indexing, Core Web Vitals and structured data.',
              price: '950',
              priceCurrency: 'GBP',
              availability: 'https://schema.org/InStock',
              url: `${serviceCanonical}#audit`,
              itemOffered: {
                '@type': 'Service',
                name: 'SEO Discovery Audit',
                serviceType: 'Technical SEO audit',
                description: 'A fixed-scope audit with a prioritised remediation roadmap.',
                provider: { '@id': organizationId },
                url: `${serviceCanonical}#audit`,
              },
            },
            {
              '@type': 'Offer',
              name: 'Site Architecture Sprint',
              description: 'Two-week sprint to simplify navigation, internal linking and URL structure.',
              price: '2400',
              priceCurrency: 'GBP',
              availability: 'https://schema.org/InStock',
              url: `${serviceCanonical}#architecture`,
              itemOffered: {
                '@type': 'Service',
                name: 'Site Architecture Sprint',
                serviceType: 'Information architecture',
                description: 'A clearer hierarchy that helps users and crawlers find important pages.',
                provider: { '@id': organizationId },
                url: `${serviceCanonical}#architecture`,
              },
            },
            {
              '@type': 'Offer',
              name: 'Structured Data Implementation',
              description: 'JSON-LD modelling, implementation and validation for priority templates.',
              price: '1800',
              priceCurrency: 'GBP',
              availability: 'https://schema.org/InStock',
              url: `${serviceCanonical}#structured-data`,
              itemOffered: {
                '@type': 'Service',
                name: 'Structured Data Implementation',
                serviceType: 'Structured data',
                description: 'Connected schema graphs for articles, products, services and FAQs.',
                provider: { '@id': organizationId },
                url: `${serviceCanonical}#structured-data`,
              },
            },
            {
              '@type': 'Offer',
              name: 'Migration Support',
              description: 'Hands-on SEO cover for replatforms and large site moves.',
              price: '3200',
              priceCurrency: 'GBP',
              availability: 'https://schema.org/InStock',
              url: `${serviceCanonical}#migration`,
              itemOffered: {
                '@type': 'Service',
                name: 'Migration Support',
                serviceType: 'SEO migration support',
                description: 'Pre-launch checks, redirect mapping and post-launch monitoring.',
                provider: { '@id': organizationId },
                url: `${serviceCanonical}#migration`,
              },
            },
          ],
        },
      },
      {
        '@type': 'FAQPage',
        '@id': `${serviceCanonical}#faq`,
        mainEntity: [
          {
            '@type': 'Question',
            name: 'How long does a technical SEO engagement usually take?',
            acceptedAnswer: {
              '@type': 'Answer',
              text: 'A discovery audit takes two to three weeks. Implementation sprints typically run for four to six weeks depending on engineering capacity and the number of templates involved.',
            },
          },
          {
            '@type': 'Question',
            name: 'Do you work with Shopify, WordPress and custom stacks?',
            acceptedAnswer: {
              '@type': 'Answer',
              text: 'Yes. We work directly with in-house engineers or your development agency, and we adapt recommendations to Shopify, WordPress, headless CMS setups and custom frameworks.',
            },
          },
          {
            '@type': 'Question',
            name: 'Can you implement the fixes yourselves?',
            acceptedAnswer: {
              '@type': 'Answer',
              text: 'We can. Most fixes are delivered as pull requests or theme changes, and every change is documented so your team can maintain it after the engagement.',
            },
          },
          {
            '@type': 'Question',
            name: 'How do you measure technical SEO results?',
            acceptedAnswer: {
              '@type': 'Answer',
              text: 'We agree baseline metrics before work begins: crawl health, index coverage, Core Web Vitals, template-level impressions and qualified organic conversions.',
            },
          },
        ],
      },
      {
        '@type': 'BreadcrumbList',
        '@id': serviceBreadcrumbId,
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: siteRoot },
          { '@type': 'ListItem', position: 2, name: 'Services', item: `${siteRoot}services` },
          { '@type': 'ListItem', position: 3, name: 'Technical SEO', item: serviceCanonical },
        ],
      },
    ],
  };

  const serviceHtml = renderDemoHtml({
    title: serviceTitle,
    description: serviceDescription,
    canonical: serviceCanonical,
    image: demoImage,
    favicon: demoFavicon,
    ogType: 'website',
    twitterSite: '@northstarstudio',
    twitterCreator: '@northstarstudio',
    jsonLd: serviceJsonLd,
    body: '<h1>Technical SEO Services</h1>',
  });

  /* ---------------------------------------------------------------------- */
  /* 2. Article page                                                         */
  /* ---------------------------------------------------------------------- */
  const articleCanonical = `${siteRoot}blog/practical-guide-to-structured-data`;
  const articleTitle = 'A Practical Guide to Structured Data | Northstar';
  const articleDescription = 'Learn how JSON-LD, rich results and social metadata work together, with a repeatable checklist for auditing any page.';
  const articlePageId = `${articleCanonical}#webpage`;
  const articleImageId = `${articleCanonical}#primaryimage`;
  const articleId = `${articleCanonical}#article`;
  const articleBreadcrumbId = `${articleCanonical}#breadcrumb`;
  const published = '2026-11-18T09:00:00+00:00';
  const modified = '2026-12-02T10:30:00+00:00';

  const articleJsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      website,
      {
        ...organization,
        '@type': 'Organization',
        description: 'An independent web strategy studio helping ambitious teams build fast, findable and trustworthy websites.',
      },
      {
        '@type': 'ImageObject',
        '@id': articleImageId,
        url: demoImage,
        width: 1200,
        height: 630,
        caption: 'Schema Simulator — preview structured data for Google Search and social cards',
      },
      {
        '@type': 'WebPage',
        '@id': articlePageId,
        url: articleCanonical,
        name: articleTitle,
        description: articleDescription,
        inLanguage: 'en-GB',
        isPartOf: { '@id': websiteId },
        about: { '@id': organizationId },
        primaryImageOfPage: { '@id': articleImageId },
        breadcrumb: { '@id': articleBreadcrumbId },
        mainEntity: { '@id': articleId },
      },
      {
        '@type': 'BlogPosting',
        '@id': articleId,
        headline: 'A Practical Guide to Structured Data',
        description: articleDescription,
        image: { '@id': articleImageId },
        author: {
          '@type': 'Person',
          '@id': `${siteRoot}team/maya-chen#person`,
          name: 'Maya Chen',
          jobTitle: 'Content Strategy Lead',
          url: `${siteRoot}team/maya-chen`,
        },
        publisher: { '@id': organizationId },
        datePublished: published,
        dateModified: modified,
        mainEntityOfPage: { '@id': articlePageId },
        keywords: 'structured data, JSON-LD, schema.org, rich results, social cards',
        articleSection: 'SEO',
        wordCount: 1850,
        inLanguage: 'en-GB',
        isAccessibleForFree: true,
      },
      {
        '@type': 'BreadcrumbList',
        '@id': articleBreadcrumbId,
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: siteRoot },
          { '@type': 'ListItem', position: 2, name: 'Blog', item: `${siteRoot}blog` },
          { '@type': 'ListItem', position: 3, name: 'Structured Data Guide', item: articleCanonical },
        ],
      },
      {
        '@type': 'FAQPage',
        '@id': `${articleCanonical}#faq`,
        mainEntity: [
          {
            '@type': 'Question',
            name: 'What is structured data?',
            acceptedAnswer: {
              '@type': 'Answer',
              text: 'Structured data is a standardised way of describing the people, places, products and content on a page so search engines and other machines can understand it without guessing.',
            },
          },
          {
            '@type': 'Question',
            name: 'Does JSON-LD affect Google rankings directly?',
            acceptedAnswer: {
              '@type': 'Answer',
              text: 'JSON-LD is not a direct ranking factor, but it helps search engines understand entities and can make a page eligible for rich results that improve click-through rates.',
            },
          },
          {
            '@type': 'Question',
            name: 'Should I add Open Graph and Twitter tags as well?',
            acceptedAnswer: {
              '@type': 'Answer',
              text: 'Yes. JSON-LD describes the page for search and answer engines, while Open Graph and Twitter tags control how the page looks when someone shares it on social platforms.',
            },
          },
        ],
      },
    ],
  };

  const articleMeta = `  <meta property="article:published_time" content="${published}">
  <meta property="article:modified_time" content="${modified}">
  <meta property="article:author" content="Maya Chen">
  <meta property="article:section" content="SEO">
  <meta property="article:tag" content="Structured data">
  <meta property="article:tag" content="JSON-LD">
`;

  const articleHtml = renderDemoHtml({
    title: articleTitle,
    description: articleDescription,
    canonical: articleCanonical,
    image: demoImage,
    favicon: demoFavicon,
    ogType: 'article',
    twitterSite: '@northstarstudio',
    twitterCreator: '@mayachen',
    articleMeta,
    jsonLd: articleJsonLd,
    body: '<article><h1>A Practical Guide to Structured Data</h1></article>',
  });

  /* ---------------------------------------------------------------------- */
  /* 3. Product page                                                         */
  /* ---------------------------------------------------------------------- */
  const productCanonical = `${siteRoot}shop/schema-audit-kit`;
  const productTitle = 'Schema Audit Kit | Northstar Studio';
  const productDescription = 'A practical kit of templates, checklists and review workflows for shipping clean JSON-LD and social metadata on every page.';
  const productPageId = `${productCanonical}#webpage`;
  const productImageId = `${productCanonical}#primaryimage`;
  const productId = `${productCanonical}#product`;
  const offerId = `${productCanonical}#offer`;
  const productBreadcrumbId = `${productCanonical}#breadcrumb`;

  const productJsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      website,
      {
        ...organization,
        '@type': 'Organization',
        description: 'An independent web strategy studio helping ambitious teams build fast, findable and trustworthy websites.',
      },
      {
        '@type': 'ImageObject',
        '@id': productImageId,
        url: demoImage,
        width: 1200,
        height: 630,
        caption: 'Schema Simulator — preview structured data for Google Search and social cards',
      },
      {
        '@type': 'WebPage',
        '@id': productPageId,
        url: productCanonical,
        name: productTitle,
        description: productDescription,
        inLanguage: 'en-GB',
        isPartOf: { '@id': websiteId },
        about: { '@id': organizationId },
        primaryImageOfPage: { '@id': productImageId },
        breadcrumb: { '@id': productBreadcrumbId },
        mainEntity: { '@id': productId },
      },
      {
        '@type': 'Product',
        '@id': productId,
        name: 'Schema Audit Kit',
        description: productDescription,
        image: { '@id': productImageId },
        brand: { '@type': 'Brand', name: 'Northstar Studio' },
        sku: 'NS-SAK-001',
        category: 'SEO tools',
        url: productCanonical,
        offers: {
          '@type': 'Offer',
          '@id': offerId,
          url: productCanonical,
          price: '49.00',
          priceCurrency: 'GBP',
          availability: 'https://schema.org/InStock',
          itemCondition: 'https://schema.org/NewCondition',
          priceValidUntil: '2027-12-31',
          seller: { '@id': organizationId },
        },
        aggregateRating: {
          '@type': 'AggregateRating',
          ratingValue: '4.8',
          reviewCount: '126',
          bestRating: '5',
          worstRating: '1',
        },
        review: [
          {
            '@type': 'Review',
            name: 'Worth it for the checklist alone',
            author: { '@type': 'Person', name: 'Priya Raman', jobTitle: 'SEO Manager' },
            reviewRating: { '@type': 'Rating', ratingValue: '5', bestRating: '5', worstRating: '1' },
            reviewBody: 'The review workflow caught three dangling @id references and a broken og:image on our pricing page in the first hour.',
            datePublished: '2026-11-04',
          },
          {
            '@type': 'Review',
            name: 'Clear, practical and easy to hand to developers',
            author: { '@type': 'Person', name: 'Tom Okafor', jobTitle: 'Head of Engineering' },
            reviewRating: { '@type': 'Rating', ratingValue: '4', bestRating: '5', worstRating: '1' },
            reviewBody: 'The templates are concise and the validation rules map cleanly onto our pull-request checks.',
            datePublished: '2026-11-21',
          },
        ],
      },
      {
        '@type': 'BreadcrumbList',
        '@id': productBreadcrumbId,
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: siteRoot },
          { '@type': 'ListItem', position: 2, name: 'Shop', item: `${siteRoot}shop` },
          { '@type': 'ListItem', position: 3, name: 'Schema Audit Kit', item: productCanonical },
        ],
      },
    ],
  };

  const productHtml = renderDemoHtml({
    title: productTitle,
    description: productDescription,
    canonical: productCanonical,
    image: demoImage,
    favicon: demoFavicon,
    ogType: 'product',
    twitterSite: '@northstarstudio',
    twitterCreator: '@northstarstudio',
    jsonLd: productJsonLd,
    body: '<h1>Schema Audit Kit</h1>',
  });

  return [
    {
      id: 'service',
      label: 'Service page',
      description: 'ProfessionalService + Service + OfferCatalog + FAQPage + BreadcrumbList',
      sourceUrl: serviceCanonical,
      html: serviceHtml,
    },
    {
      id: 'article',
      label: 'Article page',
      description: 'BlogPosting + author + ImageObject + FAQPage + BreadcrumbList',
      sourceUrl: articleCanonical,
      html: articleHtml,
    },
    {
      id: 'product',
      label: 'Product page',
      description: 'Product + Offer + AggregateRating + Review + BreadcrumbList',
      sourceUrl: productCanonical,
      html: productHtml,
    },
  ];
}
