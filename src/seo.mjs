/*
 * منطق الـ Worker أمام ملفات البوابة الثابتة (يستورده src/worker.mjs، وتختبره tests/seo.test.mjs).
 *
 * - يحوّل http إلى https، وأي رابط بديل (ALIAS_HOSTS) إلى الرابط المعتمد SITE_ORIGIN بتحويل 301.
 * - يولّد robots.txt و sitemap.xml من قائمة الصفحات العامة PUBLIC_PAGES فقط.
 * - يضيف X-Robots-Tag: noindex, nofollow لكل ما ليس صفحة عامة: المسارات الخاصة (/api وما يشبه
 *   لوحات الإدارة)، الروابط التي تحمل معاملات (?...)، وكل استجابة خطأ (404 وغيرها).
 * - يضيف وسوم التحقق لـ Google Search Console و Bing من المتغيرات في wrangler.toml.
 *
 * لا يقرأ هذا الملف أي بيانات أسر ولا يتصل بقاعدة البيانات؛ بيانات الأسر تُطلب من واجهة Moood
 * بعد التحقق من الهوية داخل المتصفح فقط.
 */

export const DEFAULT_ORIGIN = 'https://abu-oreiban-support.eyad2000515.workers.dev';

/* الصفحات العامة الوحيدة التي تُفهرس وتظهر في sitemap.xml.
   عند تعديل محتوى صفحة حدّث تاريخ lastmod الخاص بها. */
export const PUBLIC_PAGES = [
  { path: '/', file: '/index.html', lastmod: '2026-12-10', changefreq: 'weekly', priority: '1.0' },
  { path: '/about', file: '/about.html', lastmod: '2026-12-10', changefreq: 'monthly', priority: '0.8' },
  { path: '/support', file: '/support.html', lastmod: '2026-12-10', changefreq: 'monthly', priority: '0.8' },
  { path: '/faq', file: '/faq.html', lastmod: '2026-12-10', changefreq: 'monthly', priority: '0.7' },
  { path: '/privacy', file: '/privacy.html', lastmod: '2026-12-10', changefreq: 'yearly', priority: '0.4' },
];

/* مسارات لا يجوز فهرستها أبداً (حتى لو أُضيفت مستقبلاً إلى هذا الموقع). */
export const PRIVATE_PATH = /^\/(api|admin|dashboard|panel|manage|management|staff|login|logout|auth|session|distributor|distributors|delegates?|mandoob|family|families|lookup|verify|update|token)(\/|$|\.)/i;

const ROBOTS_DISALLOW = ['/api/', '/admin', '/dashboard', '/panel', '/manage', '/staff', '/login', '/auth', '/distributor', '/mandoob'];

const NOINDEX = 'noindex, nofollow, noarchive';

function origin(env) {
  return String((env && env.SITE_ORIGIN) || DEFAULT_ORIGIN).replace(/\/+$/, '');
}

function isLocalHost(hostname) {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]' || hostname.endsWith('.localhost');
}

function redirect(location, status = 301) {
  return new Response(null, { status, headers: { Location: location, 'Cache-Control': 'public, max-age=3600' } });
}

// تطبيق أندرويد الرسمي للبوابة (android/). البصمة هي SHA-256 لشهادة مفتاح توقيع التطبيق.
// عند النشر على Google Play أضف بصمة «App signing key» من Play Console إلى ANDROID_CERT_SHA256 في wrangler.toml (مفصولة بفواصل).
export const ANDROID_PACKAGE = 'com.abuoreiban.portal';
export const ANDROID_CERT_SHA256 = ['64:7B:96:7D:AF:E3:0B:63:B1:1F:80:23:73:BE:56:C3:B7:82:40:B1:E0:DD:41:A8:69:E5:97:8E:81:AA:48:D5'];

export function assetLinks(env) {
  const extra = String((env && env.ANDROID_CERT_SHA256) || '').split(',').map(s => s.trim().toUpperCase()).filter(Boolean);
  const fingerprints = [...new Set([...ANDROID_CERT_SHA256, ...extra])];
  return [{
    relation: ['delegate_permission/common.handle_all_urls', 'delegate_permission/common.get_login_creds'],
    target: { namespace: 'android_app', package_name: ANDROID_PACKAGE, sha256_cert_fingerprints: fingerprints },
  }];
}

export function robotsTxt(env) {
  const base = origin(env);
  return [
    '# robots.txt — بوابة أهالي مخيم أبو عريبان',
    '# الصفحات العامة مسموحة. بيانات الأسر لا تظهر في أي رابط عام، والمسارات الخاصة تحمل noindex.',
    'User-agent: *',
    'Allow: /',
    ...ROBOTS_DISALLOW.map(p => `Disallow: ${p}`),
    '',
    `Sitemap: ${base}/sitemap.xml`,
    '',
  ].join('\n');
}

export function sitemapXml(env) {
  const base = origin(env);
  const urls = PUBLIC_PAGES.map(p => [
    '  <url>',
    `    <loc>${base}${p.path}</loc>`,
    `    <lastmod>${p.lastmod}</lastmod>`,
    `    <changefreq>${p.changefreq}</changefreq>`,
    `    <priority>${p.priority}</priority>`,
    '  </url>',
  ].join('\n'));
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`;
}

const escAttr = s => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/* تُدرج مكان التعليق <!--site-verification--> الموجود في رأس كل صفحة عامة. */
export function verificationTags(env) {
  const tags = [];
  const google = String((env && env.GOOGLE_SITE_VERIFICATION) || '').trim();
  const bing = String((env && env.BING_SITE_VERIFICATION) || '').trim();
  if (google) tags.push(`<meta name="google-site-verification" content="${escAttr(google)}">`);
  if (bing) tags.push(`<meta name="msvalidate.01" content="${escAttr(bing)}">`);
  return tags.join('\n');
}

const publicByPath = new Map(PUBLIC_PAGES.map(p => [p.path, p]));
const publicByFile = new Map(PUBLIC_PAGES.filter(p => p.path !== '/').map(p => [p.file, p]));

export function isPublicPage(pathname) {
  return publicByPath.has(pathname);
}

/* يقرّر هل يجب منع فهرسة الاستجابة. */
export function shouldNoindex(url, status, contentType) {
  if (PRIVATE_PATH.test(url.pathname)) return true;
  if (status >= 400) return true;
  const isHtml = /text\/html/i.test(contentType || '');
  if (isHtml && url.search) return true;           // روابط بمعاملات (رموز، معرّفات…) لا تُفهرس
  if (isHtml && !isPublicPage(url.pathname)) return true;
  return false;
}

function cacheControlFor(pathname, status, contentType) {
  if (status >= 400) return 'no-store';
  if (/^\/(favicon\.(ico|svg)|apple-touch-icon\.png)$/.test(pathname)) return 'public, max-age=604800';
  if (pathname === '/sw.js') return 'no-cache';
  if (/text\/html/i.test(contentType || '')) return 'public, max-age=0, must-revalidate';
  return null; // اترك افتراضي Cloudflare (ETag + إعادة تحقق)
}

export async function handle(request, env) {
  const url = new URL(request.url);
  const base = new URL(origin(env));

  // 1) HTTPS دائماً.
  if (url.protocol === 'http:' && !isLocalHost(url.hostname)) {
    url.protocol = 'https:';
    return redirect(url.toString());
  }

  // 2) توحيد الرابط: أي رابط بديل مذكور في ALIAS_HOSTS يُحوَّل إلى الرابط المعتمد.
  const aliases = String((env && env.ALIAS_HOSTS) || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
  if (aliases.includes(url.hostname.toLowerCase()) && url.hostname !== base.hostname) {
    return redirect(base.origin + url.pathname + url.search);
  }

  // ملفات الإعداد لا تُقدَّم للزوار.
  if (url.pathname === '/_headers' || url.pathname === '/_redirects') {
    return new Response('Not found', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'X-Robots-Tag': NOINDEX } });
  }

  // ربط تطبيق أندرويد بالموقع (Digital Asset Links): يجعل التطبيق يفتح البوابة بملء الشاشة بدون شريط عنوان.
  if (url.pathname === '/.well-known/assetlinks.json') {
    return new Response(request.method === 'HEAD' ? null : JSON.stringify(assetLinks(env)), {
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=3600', 'Access-Control-Allow-Origin': '*', 'X-Content-Type-Options': 'nosniff' },
    });
  }

  // ملف تحقق Google بطريقة «ملف HTML» يجب أن يُقدَّم بحالة 200 على رابطه الحرفي (بدون تحويل إلى رابط نظيف).
  if (/^\/google[0-9a-f]{8,}\.html$/.test(url.pathname)) {
    const clean = new URL(url.pathname.replace(/\.html$/, ''), url);
    const res = await env.ASSETS.fetch(new Request(clean.toString(), { method: request.method, headers: request.headers }));
    if (res.status === 200) {
      return new Response(request.method === 'HEAD' ? null : res.body, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' } });
    }
  }

  // 3) روابط HTML القديمة/المكررة إلى الرابط النظيف.
  if (url.pathname === '/index.html') return redirect(new URL('/' + url.search, url).toString());
  if (publicByFile.has(url.pathname)) return redirect(new URL(publicByFile.get(url.pathname).path + url.search, url).toString());
  if (url.pathname.length > 1 && url.pathname.endsWith('/') && publicByPath.has(url.pathname.replace(/\/+$/, ''))) {
    return redirect(new URL(url.pathname.replace(/\/+$/, '') + url.search, url).toString());
  }

  // 4) robots.txt و sitemap.xml.
  if (url.pathname === '/robots.txt' || url.pathname === '/sitemap.xml') {
    const isRobots = url.pathname === '/robots.txt';
    const body = isRobots ? robotsTxt(env) : sitemapXml(env);
    return new Response(request.method === 'HEAD' ? null : body, {
      headers: {
        'Content-Type': isRobots ? 'text/plain; charset=utf-8' : 'application/xml; charset=utf-8',
        'Cache-Control': 'public, max-age=3600',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  }

  // 5) لا توجد واجهة API ولا لوحة إدارة على هذا الرابط: 404 مع منع الفهرسة.
  if (PRIVATE_PATH.test(url.pathname)) {
    return new Response('Not found', {
      status: 404,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'X-Robots-Tag': NOINDEX, 'Cache-Control': 'no-store' },
    });
  }

  // 6) الملفات الثابتة (مع صفحة 404 الحقيقية عند عدم وجود الملف).
  const assetResponse = await env.ASSETS.fetch(request);
  return finalize(assetResponse, url, env, request.method);
}

async function finalize(response, url, env, method) {
  const contentType = response.headers.get('Content-Type') || '';
  const headers = new Headers(response.headers);
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  if (shouldNoindex(url, response.status, contentType)) headers.set('X-Robots-Tag', NOINDEX);
  const cache = cacheControlFor(url.pathname, response.status, contentType);
  if (cache) headers.set('Cache-Control', cache);

  const tags = verificationTags(env);
  if (tags && method === 'GET' && response.status === 200 && /text\/html/i.test(contentType) && isPublicPage(url.pathname)) {
    const html = (await response.text()).replace('<!--site-verification-->', tags);
    headers.delete('Content-Length');
    headers.delete('ETag');
    return new Response(html, { status: 200, headers });
  }
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
