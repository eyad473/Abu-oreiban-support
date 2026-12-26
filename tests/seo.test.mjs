/*
 * SEO and privacy checks: Worker routing (robots, sitemap, noindex, redirects) and
 * the public HTML pages (meta tags, canonical, JSON-LD). No network access needed.
 *
 *   npm test
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { handle, PUBLIC_PAGES, DEFAULT_ORIGIN } from '../src/seo.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ORIGIN = DEFAULT_ORIGIN;
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');

/* Minimal stand-in for the Cloudflare assets binding: serves files from the repo,
   clean URLs for *.html, and 404.html with status 404. */
const ASSETS = {
  async fetch(request) {
    const { pathname } = new URL(request.url);
    const candidates = pathname === '/' ? ['index.html'] : [pathname.slice(1), pathname.slice(1) + '.html'];
    for (const c of candidates) {
      const file = path.join(ROOT, c);
      if (file.startsWith(ROOT) && fs.existsSync(file) && fs.statSync(file).isFile()) {
        const type = c.endsWith('.html') ? 'text/html; charset=utf-8' : c.endsWith('.txt') ? 'text/plain' : 'application/octet-stream';
        return new Response(fs.readFileSync(file), { status: 200, headers: { 'Content-Type': type } });
      }
    }
    return new Response(read('404.html'), { status: 404, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
  },
};
const ENV = { ASSETS, SITE_ORIGIN: ORIGIN, ALIAS_HOSTS: '', GOOGLE_SITE_VERIFICATION: '', BING_SITE_VERIFICATION: '' };
const get = (p, env = ENV, init) => handle(new Request(ORIGIN + p, init), env);

const PUBLIC_FILES = { '/': 'index.html', '/about': 'about.html', '/support': 'support.html', '/faq': 'faq.html', '/privacy': 'privacy.html' };

test('robots.txt: allows public pages, blocks /api/, points to the sitemap', async () => {
  const res = await get('/robots.txt');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('Content-Type'), /^text\/plain/);
  const body = await res.text();
  assert.match(body, /^Allow: \/$/m);
  assert.match(body, /^Disallow: \/api\/$/m);
  assert.match(body, new RegExp(`^Sitemap: ${ORIGIN}/sitemap.xml$`, 'm'));
});

test('sitemap.xml: only the public pages, absolute URLs with lastmod', async () => {
  const res = await get('/sitemap.xml');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('Content-Type'), /^application\/xml/);
  const body = await res.text();
  const locs = [...body.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
  assert.deepEqual(locs, PUBLIC_PAGES.map(p => ORIGIN + p.path));
  assert.equal((body.match(/<lastmod>\d{4}-\d\d-\d\d<\/lastmod>/g) || []).length, locs.length);
  for (const loc of locs) assert.doesNotMatch(loc, /api|admin|token|\?/i);
});

test('public pages: 200, indexable, unique title, description, canonical, OG, one H1', async () => {
  const titles = new Set();
  for (const [p, file] of Object.entries(PUBLIC_FILES)) {
    const res = await get(p);
    assert.equal(res.status, 200, p);
    assert.equal(res.headers.get('X-Robots-Tag'), null, `${p} must be indexable`);
    const html = await res.text();
    assert.equal(html, read(file), `${p} served from ${file}`);
    assert.match(html, /<html lang="ar" dir="rtl">/);
    assert.doesNotMatch(html, /<meta name="robots" content="[^"]*noindex/);
    const title = html.match(/<title>([^<]+)<\/title>/)[1];
    assert.match(title, /أبو عريبان/);
    assert.ok(!titles.has(title), `duplicate title ${title}`); titles.add(title);
    const desc = html.match(/<meta name="description" content="([^"]+)"/)[1];
    assert.ok(desc.length >= 110 && desc.length <= 165, `${p} description length ${desc.length}`);
    assert.ok(html.includes(`<link rel="canonical" href="${ORIGIN}${p}">`), `${p} canonical`);
    for (const prop of ['og:title', 'og:description', 'og:url', 'og:type', 'og:locale', 'og:site_name', 'og:image'])
      assert.match(html, new RegExp(`<meta property="${prop}" content="[^"]+"`), `${p} ${prop}`);
    assert.match(html, /<meta name="twitter:card" content="summary_large_image">/);
    assert.equal((html.match(/<h1[\s>]/g) || []).length, 1, `${p} must have exactly one h1`);
    assert.ok(html.includes('<!--site-verification-->'), `${p} verification placeholder`);
  }
});

test('JSON-LD is valid on every public page; home has WebSite + Organization, FAQ has FAQPage', async () => {
  const types = {};
  for (const [p, file] of Object.entries(PUBLIC_FILES)) {
    const blocks = [...read(file).matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(m => JSON.parse(m[1]));
    types[p] = blocks.map(b => b['@type']);
  }
  assert.deepEqual(types['/'], ['WebSite', 'Organization']);
  assert.ok(types['/faq'].includes('FAQPage'));
  const faq = [...read('faq.html').matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(m => JSON.parse(m[1])).find(b => b['@type'] === 'FAQPage');
  assert.ok(faq.mainEntity.length >= 6 && faq.mainEntity.length <= 10);
  for (const q of faq.mainEntity) assert.ok(read('faq.html').includes(`<h2>${q.name}</h2>`), 'FAQ schema matches visible questions');
});

test('private paths and errors carry X-Robots-Tag noindex', async () => {
  for (const p of ['/api/families', '/api/', '/admin', '/admin/login', '/dashboard', '/login', '/nope-123', '/?token=abc', '/about?id=1']) {
    const res = await get(p);
    assert.match(res.headers.get('X-Robots-Tag') || '', /noindex/, p);
  }
  assert.equal((await get('/api/families')).status, 404);
  const missing = await get('/this-page-does-not-exist');
  assert.equal(missing.status, 404, 'real 404 status');
  assert.match(await missing.text(), /<meta name="robots" content="noindex, nofollow">/);
});

test('redirects: http → https, duplicate URLs → clean canonical URL, alias host → canonical', async () => {
  let res = await handle(new Request(ORIGIN.replace('https:', 'http:') + '/faq'), ENV);
  assert.equal(res.status, 301); assert.equal(res.headers.get('Location'), ORIGIN + '/faq');
  res = await get('/index.html'); assert.equal(res.status, 301); assert.equal(res.headers.get('Location'), ORIGIN + '/');
  res = await get('/about.html'); assert.equal(res.status, 301); assert.equal(res.headers.get('Location'), ORIGIN + '/about');
  res = await get('/support/'); assert.equal(res.status, 301); assert.equal(res.headers.get('Location'), ORIGIN + '/support');
  res = await handle(new Request('https://old.example.org/faq?x=1'), { ...ENV, SITE_ORIGIN: ORIGIN, ALIAS_HOSTS: 'old.example.org' });
  assert.equal(res.status, 301); assert.equal(res.headers.get('Location'), ORIGIN + '/faq?x=1');
});

test('Google HTML verification file answers 200 at its literal URL', async () => {
  const res = await get('/google17777bc5c25a3d45.html');
  assert.equal(res.status, 200);
  assert.match(await res.text(), /google-site-verification: google17777bc5c25a3d45\.html/);
});

test('verification meta tags are injected only when configured', async () => {
  let html = await (await get('/')).text();
  assert.doesNotMatch(html, /google-site-verification"|msvalidate/);
  html = await (await get('/', { ...ENV, GOOGLE_SITE_VERIFICATION: 'g-123', BING_SITE_VERIFICATION: 'B456' })).text();
  assert.match(html, /<meta name="google-site-verification" content="g-123">/);
  assert.match(html, /<meta name="msvalidate.01" content="B456">/);
});

test('IndexNow key file is served and matches the submit script', async () => {
  const script = read('scripts/indexnow.mjs');
  const key = script.match(/const KEY = '([0-9a-f]{32})'/)[1];
  const res = await get(`/${key}.txt`);
  assert.equal(res.status, 200);
  assert.equal((await res.text()).trim(), key);
});

test('no family data in public pages or the sitemap', async () => {
  const pages = Object.values(PUBLIC_FILES).map(read).join('\n') + await (await get('/sitemap.xml')).text();
  // No national-ID-like or phone-like numbers (9+ digits) outside the IndexNow/Google tokens
  // and the ?v= build stamps (a hex hash that can happen to be all digits).
  const text = pages.replace(/google17777bc5c25a3d45|7123cttNb1dUYTMK9|\?v=[0-9a-f]{10}(?=")/g, '');
  assert.doesNotMatch(text.replace(/<svg[\s\S]*?<\/svg>/g, ''), /(?<![\w.#-])\d{9,}(?![\w.-])/);
});

test('assetlinks.json lets the portal Android app open portal links, with no redirect', async () => {
  const res = await get('/.well-known/assetlinks.json');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /application\/json/);
  const [entry] = await res.json();
  assert.deepEqual(entry.relation, ['delegate_permission/common.handle_all_urls']);
  assert.equal(entry.target.package_name, 'ps.abuoreiban.portal');
  assert.deepEqual(entry.target.sha256_cert_fingerprints, ['58:08:54:FC:1C:08:D3:7E:B8:4C:39:99:B8:D8:99:21:71:8D:8D:C8:7B:38:B2:35:B6:17:F8:0E:A7:EC:F2:9F']);
  const custom = await (await get('/.well-known/assetlinks.json', { ...ENV, ANDROID_CERT_SHA256: 'aa'.repeat(32) })).json();
  assert.equal(custom[0].target.sha256_cert_fingerprints[0], Array(32).fill('AA').join(':'));
});
