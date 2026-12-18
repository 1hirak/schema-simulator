#!/usr/bin/env node
/**
 * Schema Simulator — zero-dependency static server + optional URL fetch API.
 *
 *   npm start            → http://127.0.0.1:8787
 *   PORT=9000 npm start  → http://127.0.0.1:9000
 *
 * GET /api/fetch?url=https://example.com/page
 *   → 200 { html, finalUrl }
 */

import http from 'node:http';
import path from 'node:path';
import { readFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SITE_DIR = path.join(__dirname, 'site');

export const FETCH_TIMEOUT_MS = 15_000;
export const MAX_BYTES = 3 * 1024 * 1024;
const USER_AGENT = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 SchemaSimulator/1.0 (+https://github.com/1hirak/schema-simulator)';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
};

function sendJson(res, status, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...extraHeaders,
  });
  res.end(body);
}

function sendText(res, status, text, extraHeaders = {}) {
  res.writeHead(status, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Content-Length': Buffer.byteLength(text),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...extraHeaders,
  });
  res.end(text);
}

function isHtmlContentType(contentType) {
  const base = String(contentType || '').split(';')[0].trim().toLowerCase();
  return base === 'text/html' || base === 'application/xhtml+xml';
}

function charsetFromContentType(contentType) {
  const match = /charset\s*=\s*"?([^";\s]+)"?/i.exec(String(contentType || ''));
  return match ? match[1].trim().toLowerCase() : 'utf-8';
}

function decodeBody(buffer, contentType) {
  const charset = charsetFromContentType(contentType);
  try {
    return new TextDecoder(charset, { fatal: false }).decode(buffer);
  } catch {
    return new TextDecoder('utf-8', { fatal: false }).decode(buffer);
  }
}

async function readLimitedBody(response) {
  const lengthHeader = response.headers.get('content-length');
  if (lengthHeader) {
    const declared = Number(lengthHeader);
    if (Number.isFinite(declared) && declared > MAX_BYTES) {
      const error = new Error(`The page is larger than the ${Math.round(MAX_BYTES / (1024 * 1024))} MB limit (Content-Length: ${declared} bytes).`);
      error.statusCode = 413;
      throw error;
    }
  }
  if (!response.body) {
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length > MAX_BYTES) {
      const error = new Error(`The page is larger than the ${Math.round(MAX_BYTES / (1024 * 1024))} MB limit.`);
      error.statusCode = 413;
      throw error;
    }
    return buffer;
  }

  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > MAX_BYTES) {
        const error = new Error(`The page is larger than the ${Math.round(MAX_BYTES / (1024 * 1024))} MB limit.`);
        error.statusCode = 413;
        try { await reader.cancel(); } catch { /* ignore */ }
        throw error;
      }
      chunks.push(Buffer.from(value));
    }
  } finally {
    try { reader.releaseLock(); } catch { /* ignore */ }
  }
  return Buffer.concat(chunks, total);
}

/**
 * Fetch a public HTML page server-side and return { html, finalUrl }.
 * Throws Errors carrying a `statusCode` for expected failure modes.
 */
export async function fetchPage(rawUrl) {
  let target;
  try {
    target = new URL(String(rawUrl || '').trim());
  } catch {
    const error = new Error('The url parameter must be a valid absolute URL.');
    error.statusCode = 400;
    throw error;
  }
  if (target.protocol !== 'http:' && target.protocol !== 'https:') {
    const error = new Error('Only http:// and https:// URLs are supported.');
    error.statusCode = 400;
    throw error;
  }

  let response;
  try {
    response = await fetch(target.href, {
      method: 'GET',
      redirect: 'follow',
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5',
        'Accept-Language': 'en-GB,en;q=0.9',
        'Accept-Encoding': 'gzip, deflate, br',
        'Cache-Control': 'no-cache',
      },
    });
  } catch (cause) {
    const name = cause && cause.name;
    if (name === 'TimeoutError' || name === 'AbortError') {
      const error = new Error(`Timed out after ${FETCH_TIMEOUT_MS / 1000} seconds while fetching the URL.`);
      error.statusCode = 504;
      throw error;
    }
    const detail = cause && cause.cause && (cause.cause.code || cause.cause.message);
    const error = new Error(`Could not reach the URL${detail ? ` (${detail})` : ''}.`);
    error.statusCode = 502;
    throw error;
  }

  const finalUrl = response.url || target.href;
  const contentType = response.headers.get('content-type') || '';

  if (!response.ok) {
    const error = new Error(`The page returned HTTP ${response.status}${response.statusText ? ` ${response.statusText}` : ''}.`);
    error.statusCode = 502;
    throw error;
  }
  if (!isHtmlContentType(contentType)) {
    const error = new Error(`The URL returned ${contentType ? contentType.split(';')[0] : 'no content-type'}, not an HTML page. Only HTML pages can be previewed from a URL.`);
    error.statusCode = 415;
    throw error;
  }

  let buffer;
  try {
    buffer = await readLimitedBody(response);
  } catch (cause) {
    if (cause && cause.statusCode) throw cause;
    const name = cause && cause.name;
    if (name === 'TimeoutError' || name === 'AbortError') {
      const error = new Error(`Timed out after ${FETCH_TIMEOUT_MS / 1000} seconds while reading the page.`);
      error.statusCode = 504;
      throw error;
    }
    const error = new Error(`Could not read the page body${cause && cause.message ? `: ${cause.message}` : '.'}`);
    error.statusCode = 502;
    throw error;
  }

  return { html: decodeBody(buffer, contentType), finalUrl };
}

async function handleFetchApi(req, res, requestUrl) {
  if (req.method !== 'GET') {
    sendJson(res, 405, { error: 'Method not allowed. Use GET /api/fetch?url=…' }, { Allow: 'GET' });
    return;
  }
  const rawUrl = requestUrl.searchParams.get('url');
  if (!rawUrl) {
    sendJson(res, 400, { error: 'Missing required "url" query parameter. Example: /api/fetch?url=https://example.com/' });
    return;
  }
  if (rawUrl.length > 4096) {
    sendJson(res, 400, { error: 'The url parameter is too long.' });
    return;
  }
  try {
    const { html, finalUrl } = await fetchPage(rawUrl);
    sendJson(res, 200, { html, finalUrl });
  } catch (error) {
    sendJson(res, error.statusCode || 502, { error: error.message || 'Could not fetch the URL.' });
  }
}

async function serveStatic(req, res, requestUrl) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    sendText(res, 405, 'Method not allowed.', { Allow: 'GET, HEAD' });
    return;
  }
  let pathname;
  try {
    pathname = decodeURIComponent(requestUrl.pathname);
  } catch {
    sendText(res, 400, 'Bad request.');
    return;
  }
  if (pathname.includes('\0')) {
    sendText(res, 400, 'Bad request.');
    return;
  }
  if (pathname === '/' || pathname === '') pathname = '/index.html';
  const relative = pathname.replace(/^\/+/, '');
  let filePath = path.resolve(SITE_DIR, relative);
  if (filePath !== SITE_DIR && !filePath.startsWith(SITE_DIR + path.sep)) {
    sendText(res, 403, 'Forbidden.');
    return;
  }

  try {
    let info = await stat(filePath);
    if (info.isDirectory()) {
      filePath = path.join(filePath, 'index.html');
      info = await stat(filePath);
    }
    if (!info.isFile()) {
      sendText(res, 404, 'Not found.');
      return;
    }
    const data = await readFile(filePath);
    const ext = path.extname(filePath).toLowerCase();
    const headers = {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Content-Length': data.length,
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
    };
    res.writeHead(200, headers);
    if (req.method === 'HEAD') res.end();
    else res.end(data);
  } catch (error) {
    if (error && (error.code === 'ENOENT' || error.code === 'ENOTDIR')) {
      sendText(res, 404, 'Not found.');
    } else if (error && error.code === 'EACCES') {
      sendText(res, 403, 'Forbidden.');
    } else {
      sendText(res, 500, 'Internal server error.');
    }
  }
}

export function createServer() {
  return http.createServer(async (req, res) => {
    let requestUrl;
    try {
      requestUrl = new URL(req.url || '/', 'http://localhost');
    } catch {
      sendText(res, 400, 'Bad request.');
      return;
    }
    try {
      if (requestUrl.pathname === '/api/fetch') {
        await handleFetchApi(req, res, requestUrl);
        return;
      }
      await serveStatic(req, res, requestUrl);
    } catch (error) {
      if (!res.headersSent) sendJson(res, 500, { error: error && error.message ? error.message : 'Internal server error.' });
      else try { res.end(); } catch { /* ignore */ }
    }
  });
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isMain) {
  const envPort = process.env.PORT === undefined ? '' : String(process.env.PORT).trim();
  const parsedPort = envPort === '' ? 8787 : Number(envPort);
  const port = Number.isInteger(parsedPort) && parsedPort >= 0 && parsedPort <= 65535 ? parsedPort : 8787;
  const host = process.env.HOST || '127.0.0.1';
  const server = createServer();
  server.on('error', (error) => {
    if (error && error.code === 'EADDRINUSE') {
      console.error(`Port ${port} is already in use. Try another port: PORT=8788 npm start`);
    } else {
      console.error(`Server error: ${error && error.message ? error.message : error}`);
    }
    process.exitCode = 1;
  });
  server.listen(port, host, () => {
    const address = server.address();
    const actualPort = address && typeof address === 'object' ? address.port : port;
    console.log(`Schema Simulator running at http://${host}:${actualPort}/`);
    console.log(`Local URL fetch API: http://${host}:${actualPort}/api/fetch?url=https://example.com/`);
  });
  const shutdown = () => server.close(() => process.exit(0));
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}
