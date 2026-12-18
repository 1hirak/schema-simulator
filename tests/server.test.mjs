import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';

import { createServer, MAX_BYTES } from '../server.mjs';

function listen(server) {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve(server.address().port));
  });
}

function close(server) {
  return new Promise((resolve) => server.close(() => resolve()));
}

test('server serves site assets and the /api/fetch contract', async () => {
  const upstream = http.createServer((req, res) => {
    if (req.url === '/page') {
      res.writeHead(302, { Location: '/final' });
      res.end();
    } else if (req.url === '/final') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<!doctype html><html><head><title>Upstream</title><meta property="og:title" content="Upstream page"></head><body>ok</body></html>');
    } else if (req.url === '/pdf') {
      res.writeHead(200, { 'Content-Type': 'application/pdf' });
      res.end('%PDF-1.7');
    } else if (req.url === '/plain') {
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('just text');
    } else if (req.url === '/missing') {
      res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<h1>Not found</h1>');
    } else if (req.url === '/huge') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Length': String(MAX_BYTES + 10) });
      res.end('x');
    } else {
      res.writeHead(404);
      res.end();
    }
  });
  const app = createServer();
  const upstreamPort = await listen(upstream);
  const appPort = await listen(app);
  const base = `http://127.0.0.1:${appPort}`;
  const target = `http://127.0.0.1:${upstreamPort}`;

  try {
    // Static site.
    const indexRes = await fetch(`${base}/`);
    assert.equal(indexRes.status, 200);
    assert.match(indexRes.headers.get('content-type'), /text\/html/);
    assert.match(await indexRes.text(), /Schema Simulator/);

    const jsRes = await fetch(`${base}/assets/parse.js`);
    assert.equal(jsRes.status, 200);
    assert.match(jsRes.headers.get('content-type'), /javascript/);

    const headRes = await fetch(`${base}/assets/demo-card.svg`, { method: 'HEAD' });
    assert.equal(headRes.status, 200);
    assert.equal(headRes.headers.get('content-type'), 'image/svg+xml; charset=utf-8');
    assert.equal(await headRes.text(), '');

    const missingAsset = await fetch(`${base}/assets/nope.js`);
    assert.equal(missingAsset.status, 404);

    const traversal = await fetch(`${base}/..%2f..%2fpackage.json`);
    assert.ok([403, 404].includes(traversal.status), `traversal status ${traversal.status}`);
    assert.doesNotMatch(await traversal.text(), /"scripts"/);

    // API validation.
    const missing = await fetch(`${base}/api/fetch`);
    assert.equal(missing.status, 400);
    assert.match((await missing.json()).error, /Missing required "url"/);

    const badScheme = await fetch(`${base}/api/fetch?url=${encodeURIComponent('ftp://example.com/file')}`);
    assert.equal(badScheme.status, 400);
    assert.match((await badScheme.json()).error, /http:\/\/ and https:\/\//);

    const post = await fetch(`${base}/api/fetch?url=${encodeURIComponent(`${target}/final`)}`, { method: 'POST' });
    assert.equal(post.status, 405);
    assert.equal(post.headers.get('allow'), 'GET');

    // Successful fetch follows redirects and returns { html, finalUrl }.
    const okRes = await fetch(`${base}/api/fetch?url=${encodeURIComponent(`${target}/page`)}`);
    assert.equal(okRes.status, 200);
    assert.match(okRes.headers.get('content-type'), /application\/json/);
    const ok = await okRes.json();
    assert.equal(ok.finalUrl, `${target}/final`);
    assert.match(ok.html, /<title>Upstream<\/title>/);

    // Non-HTML content is rejected.
    const pdf = await fetch(`${base}/api/fetch?url=${encodeURIComponent(`${target}/pdf`)}`);
    assert.equal(pdf.status, 415);
    assert.match((await pdf.json()).error, /not an HTML page/);

    const plain = await fetch(`${base}/api/fetch?url=${encodeURIComponent(`${target}/plain`)}`);
    assert.equal(plain.status, 415);

    // Upstream non-OK and oversized responses.
    const notFound = await fetch(`${base}/api/fetch?url=${encodeURIComponent(`${target}/missing`)}`);
    assert.equal(notFound.status, 502);
    assert.match((await notFound.json()).error, /HTTP 404/);

    const huge = await fetch(`${base}/api/fetch?url=${encodeURIComponent(`${target}/huge`)}`);
    assert.equal(huge.status, 413);
    assert.match((await huge.json()).error, /larger than the 3 MB limit/);
  } finally {
    await close(app);
    await close(upstream);
  }
});
