# Schema Simulator

**Preview structured data for Google Search and social cards.**

Schema Simulator is a free, open-source, zero-build workbench for inspecting JSON-LD and page metadata. Fetch a URL, paste HTML, or drop in raw JSON-LD, then see Google-style search and rich-result previews, social cards for Facebook, X and LinkedIn, a schema graph, the parsed JSON-LD and a generic validation report.

- **Live demo:** <https://1hirak.github.io/schema-simulator/>
- **Source:** <https://github.com/1hirak/schema-simulator>
- **License:** MIT · **Runtime dependencies:** none · **Build step:** none

![Google Search preview](docs/google-preview.png)

| Social card preview | Schema graph |
| --- | --- |
| ![Social media preview](docs/social-preview.png) | ![Schema graph](docs/graph.png) |

## Features

- **Google Search preview** — desktop and mobile Google-style results built from the page node, breadcrumbs, title, description, favicon and site name, plus rich-result cards for:
  - FAQPage (expandable Q&As, with an honest note that FAQ rich results are limited to authoritative government and health sites)
  - Article / BlogPosting / NewsArticle (author, dates, publisher, image, keywords)
  - Product (price, availability, rating stars, reviews)
  - Service + OfferCatalog (provider, area served, offers)
  - Organization / ProfessionalService snapshot (logo, address, contact details, `knowsAbout`, `sameAs`)
  - ItemList and standalone Offer
- **Social Media previews** — pixel-conscious mockups for Facebook, X (Twitter) and LinkedIn:
  - Facebook: large Open Graph card with 1.91:1 image, domain, title and description
  - X: `summary_large_image` card or `summary` square card
  - LinkedIn: large Open Graph card with image, title, description and source domain
  - Diagnostics for missing/weak metadata: missing `og:title`, `og:description`, `og:image`, `og:url`, `og:image:alt` or `twitter:card`; missing dimensions; images smaller than 1200×630 or with a ratio far from 1.91:1; titles over ~60 characters; descriptions over ~160 characters; `og:url` vs canonical mismatches
  - Tag table showing parsed Open Graph and Twitter tags with **explicit / fallback / missing** status, so fallbacks never hide missing markup
  - Failed or hotlink-blocked images show a clean placeholder with the attempted URL
- **Schema Graph** — top-level nodes and referenced/nested inline nodes as cards, with properties, clickable `@id` reference chips and a connections list. Clicking a reference highlights and scrolls to its target node.
- **JSON-LD viewer** — block selector for multiple blocks, pretty/compact toggle, syntax highlighting, copy button, character/byte counts, and clear error output for malformed blocks.
- **Validation** — generic checks with pass/fail items and summary stats:
  - valid JSON-LD blocks (reporting malformed block indexes), one block vs multiple, `schema.org` `@context`
  - unique `@id` values, dangling local `@id` references (external references ignored), empty arrays, payload size (50 KB budget)
  - title, meta description and canonical basics
  - type-specific recommended properties:
    - Organization / ProfessionalService (and common Organization subtypes): `name`, `url`, `logo`
    - Article family: `headline`, `author`, `datePublished`, `image`
    - FAQPage: questions with `acceptedAnswer.text`
    - BreadcrumbList: sequential positions and names
    - Product: `name`, `offers`
    - Service: `provider`, plus `areaServed` or `serviceType`
- **Three input modes** — URL, Paste HTML (with optional base URL) and Paste JSON-LD.
- **Three built-in demos** — Service page, Article page and Product page, each with realistic meta tags, Open Graph/Twitter cards, breadcrumbs and a local 1200×630 demo image.
- **Local-only parsing** — once a page is loaded, extraction, modelling and validation all run in your browser. No analytics, no accounts, no telemetry.
- **Accessible, responsive UI** — ARIA tabs with keyboard navigation, focus styles, reduced-motion support, 2-column desktop layouts and a single-column mobile layout tested down to 390px.

## Quick start

Requires **Node.js 20 or newer** (the included server uses built-in `fetch`). There is nothing to install.

```bash
git clone https://github.com/1hirak/schema-simulator.git
cd schema-simulator
npm start
```

Open <http://127.0.0.1:8787>.

```bash
PORT=9000 npm start   # use another port
npm test              # run the node:test suite (no dependencies)
```

The site in `site/` is completely static and can also be served by any static file server. The local Node server adds the optional `/api/fetch` endpoint.

## How URL fetching works: local vs hosted

| | Local (`npm start`) | Hosted on GitHub Pages |
| --- | --- | --- |
| Strategy | First calls same-origin `GET /api/fetch?url=…` on the bundled server | `/api/fetch` returns 404 on static hosting, so the app falls back to a direct browser `fetch(url)` |
| Target pages | Any public `http(s)` HTML page, with or without CORS headers | Only pages that send permissive CORS headers (for example `Access-Control-Allow-Origin: *`) |
| Limits | 15 second timeout, 3 MB response cap, redirects followed, browser-like User-Agent, non-`http(s)` URLs and non-HTML content rejected | Browser CORS and network limits apply; non-HTML responses are rejected |
| On failure | JSON error message from the server | Helpful CORS guidance with a **Paste HTML instead** shortcut and the local `npm start` workflow |

`GET /api/fetch?url=https://example.com/page` returns:

```json
{ "html": "<!doctype html>…", "finalUrl": "https://example.com/page" }
```

Notes:

- **Paste HTML**, **Paste JSON-LD** and the **built-in demos** work everywhere, including the static GitHub Pages site, with no server or CORS requirements.
- Many sites do not send CORS headers. On the hosted site those URLs will show the CORS guidance panel; run the tool locally with `npm start` to fetch them server-side without CORS restrictions.
- Only HTML pages are accepted by the URL fetchers. A JSON endpoint served with an `application/json` or `application/ld+json` content type works through the static direct-fetch fallback as JSON-LD input.

## Inputs and extraction

`site/assets/parse.js` is pure JavaScript with no DOM or Node-only dependencies, so the browser app and the tests share the exact same code.

- **URL** — fetches a page, parses the returned HTML and uses the final URL (after redirects) to resolve relative links.
- **Paste HTML** — parses an HTML string directly. An optional base URL resolves relative links when there is no canonical tag.
- **Paste JSON-LD** — accepts an object, an array or a `@graph`. Page title, description, canonical URL, breadcrumbs, images and social basics are inferred from schema properties and breadcrumbs where possible. Missing explicit social tags are still reported so you can see the gaps.

Extraction:

- `<title>`, meta description, canonical, favicon, `<base href>`, article meta (`article:published_time`, `article:modified_time`, `article:author`, `article:section`, `article:tag`)
- All `og:*` and `twitter:*` tags, tolerating any attribute order/casing, single/double/unquoted values, multiline tags and HTML entities
- All `<script type="application/ld+json">` blocks (case-insensitive type, attribute order, parameters such as `; charset=utf-8`); malformed blocks are recorded with their 1-based index and error instead of crashing
- Flattens `@graph` and arrays into one graph, collects nested typed inline nodes, resolves relative URLs against canonical / explicit base / `<base>` / final URL
- OG/Twitter fallbacks from page title, description, canonical and JSON-LD
- Exposes `parseHtml`, `parseJsonLd`, `extractHtml`, `buildGoogleModel`, `buildSocialModel`, `buildGraphModel`, `validateDocument` and `absolutizeUrl`

## Built-in demos

| Demo | What it includes |
| --- | --- |
| **Service page** | `ProfessionalService` + `WebSite` + `WebPage` + `ImageObject` + `Service` with `OfferCatalog` (four offers) + `FAQPage` (four Q&As) + `BreadcrumbList`, Open Graph/Twitter tags and `assets/demo-card.svg` |
| **Article page** | `Organization` + `WebSite` + `BlogPosting` with `Person` author and `ImageObject` + `FAQPage` + `BreadcrumbList` + article meta tags |
| **Product page** | `Organization` + `Product` + `Offer` + `AggregateRating` + two `Review` nodes + `BreadcrumbList` + Open Graph/Twitter tags |

All three demos parse with zero warnings and pass every validation check.

## Validation scope and honesty notes

- FAQ rich results are limited by Google to authoritative government and health sites. FAQ markup still helps answer engines and entity understanding, so the preview labels it **limited**.
- Breadcrumbs, Article and Product markup are rich-result eligible when valid.
- Organization, ProfessionalService and Service markup are entity / AEO markup: useful for understanding and trust, not a special Google rich result.
- Social previews are approximations for debugging metadata, not guarantees of how each platform renders a link. Image dimensions and ratios are checked against 1200×630 (1.91:1).

## Tests

```bash
npm test
```

The suite uses Node's built-in test runner with no dependencies:

- `tests/parse.test.mjs` — HTML/meta/OG/Twitter extraction with varied attribute order; multiple JSON-LD blocks, `@graph`, arrays and nested inline nodes; malformed JSON-LD indexes; relative URL resolution; JSON-LD-only parsing and inference; Google models for FAQ, Article, Product, BreadcrumbList, Service/OfferCatalog, Organization, ItemList and Offer; social warnings (missing image, small image, wrong ratio, missing dimensions, missing alt, long title/description, `og:url` mismatch, missing `twitter:card`); fallback tag statuses; validation checks (duplicate IDs, dangling local refs, empty arrays, missing Article author/image, FAQ missing answers, breadcrumb positions, Product offers, Service/Org properties, missing meta basics, missing context, oversized payload); graph model; all three demos.
- `tests/server.test.mjs` — static serving, `/api/fetch` redirect/HTML success, HTTP errors, non-HTML rejection, oversized response rejection and path traversal protection.

## Project structure

```text
.
├── .github/workflows/
│   ├── ci.yml                 # runs npm test on Node 22 and 24 for pushes/PRs
│   └── pages.yml              # deploys site/ to GitHub Pages on push to main
├── docs/                      # README screenshots
├── site/
│   ├── index.html             # static app shell (relative asset paths for Pages subpaths)
│   └── assets/
│       ├── app.js             # UI rendering, tabs, URL fetch fallback, social mockups
│       ├── demo-card.svg      # 1200×630 demo Open Graph image
│       ├── demos.js           # built-in HTML demo documents
│       ├── favicon.svg
│       ├── parse.js           # pure extraction, models and validation (browser + Node)
│       └── styles.css         # dark purple/blue responsive theme
├── tests/
│   ├── parse.test.mjs
│   └── server.test.mjs
├── LICENSE                    # MIT
├── package.json               # scripts: start, test; no dependencies
├── README.md
└── server.mjs                 # zero-dependency static server + /api/fetch
```

## License

[MIT](LICENSE) © 2026 Hirak Das.
