/*
 * Tests of the portal additions (js/portal-plus.js) against mocked API answers.
 * All data is fictional; no request reaches the production server.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const API = /moood\.eyad2000515\.workers\.dev/;
const SESSION_KEY = 'abuOreibanSupportSessionV2';
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2' };
const now = Date.now();
const FAMILY = { name: 'أسرة تجريبية', count: 2, whatsappNumber: '970500000000', fields: { 'رقم هوية الأسرة': '100000001' },
  members: [{ 'اسم الفرد': 'رب أسرة تجريبي', 'صلة القرابة': 'رب الأسرة', 'رقم الهوية': '100000001' }] };
const REQUESTS = [{
  ticketNo: '111111', subject: 'طلب تجريبي', requestType: 'استفسار', status: 'تم الرد', message: 'نص الطلب', staffReply: 'رد ثاني من الإدارة',
  repliedAt: now - 1e6, createdAt: now - 5e8, updatedAt: now - 1e6, attachments: [{ name: 'صورة.png', type: 'image/png', size: 100 }],
  messages: [
    { author: 'staff', body: 'رد أول من الإدارة', createdAt: now - 4e8, attachments: [] },
    { author: 'family', body: 'معلومة إضافية من الأسرة', createdAt: now - 3e8, attachments: [] },
    { author: 'staff', body: 'رد ثاني من الإدارة', createdAt: now - 1e6, attachments: [] },
  ],
}, { ticketNo: '222222', subject: 'طلب محلول', requestType: 'شكوى', status: 'تم الحل', message: 'x', staffReply: 'تم', createdAt: now - 6e8, updatedAt: now - 2e8, messages: [] }];

let server, baseURL, browser;
test.before(async () => {
  server = http.createServer((req, res) => {
    let file = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
    if (!file.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
    if (file.endsWith(path.sep) || file === ROOT) file = path.join(file, 'index.html');
    fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
      res.end(data);
    });
  }).listen(0);
  baseURL = `http://localhost:${server.address().port}/`;
  browser = await chromium.launch();
});
test.after(async () => { await browser?.close(); server?.close(); });

async function open({ userAgent, offline = false } = {}) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', ...(userAgent ? { userAgent } : {}) });
  const calls = [];
  const external = [];
  let apiDown = false;
  context.on('request', r => { const u = new URL(r.url()); if (!/localhost|moood\.eyad2000515/.test(u.hostname)) external.push(u.hostname); });
  await context.route(API, route => {
    if (apiDown) return route.abort('internetdisconnected');
    const url = route.request().url();
    const post = route.request().postData();
    calls.push({ path: new URL(url).pathname, body: post ? JSON.parse(post) : null });
    let body = { ok: true };
    if (url.includes('/support/lookup')) body = { ok: true, family: FAMILY };
    else if (url.includes('/support/notifications')) body = { ok: true, items: REQUESTS };
    else if (url.includes('/support/distributions')) body = { ok: true, items: [{ type: 'مياه', date: '2026-12-03', quantity: 20, unit: 'لتر' }] };
    else if (url.includes('/support/submit')) body = { ok: true, ticketNo: '333333', status: 'قيد المتابعة', message: 'تم استلام طلبك' };
    else if (url.includes('/support/reply')) body = { ok: true, status: 'قيد المراجعة' };
    else if (url.includes('/support/devices/revoke')) body = { ok: true, removed: 1 };
    else if (url.includes('/support/devices')) body = { ok: true, items: [{ id: 'a', device: 'Android · Chrome', lastSeen: now, current: true }, { id: 'b', device: 'iOS · Safari', lastSeen: now - 9e7, current: false }] };
    else if (url.includes('/announcements')) body = { ok: true, items: [] };
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });
  await context.addInitScript(key => { if (!localStorage.getItem(key)) localStorage.setItem(key, 'test-session'); }, SESSION_KEY);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(baseURL);
  await page.waitForSelector('#portalMain:not(.hidden)');
  await page.waitForTimeout(700);
  return { context, page, calls, errors, external, setApiDown: v => { apiDown = v; } };
}

test('no request leaves for Google Fonts or other outside hosts; fonts come from the site', async () => {
  const { context, page, external, errors } = await open();
  assert.deepEqual([...new Set(external)], []);
  const family = await page.evaluate(() => getComputedStyle(document.body).fontFamily);
  assert.match(family, /IBM Plex Sans Arabic/);
  assert.ok(await page.evaluate(() => document.fonts.check('16px "IBM Plex Sans Arabic"', 'مخيم')));
  assert.deepEqual(errors, []);
  await context.close();
});

test('a request shows the whole conversation, and the family can reply with a file', async () => {
  const { context, page, calls, errors } = await open();
  await page.click('.nav [data-tab="notifications"]');
  await page.click('[data-open-ticket="111111"]');
  const card = page.locator('.request-card', { has: page.locator('[data-open-ticket="111111"]') });
  const thread = await card.locator('.thread-msg').allTextContents();
  assert.equal(thread.length, 4);
  assert.match(thread[0], /نص الطلب/);
  assert.match(thread[0], /صورة\.png/);
  assert.match(thread[2], /معلومة إضافية من الأسرة/);
  assert.match(thread[3], /رد ثاني من الإدارة/);
  await card.locator('textarea').fill('ردّي على الإدارة');
  await card.locator('input[type=file]').setInputFiles({ name: 'وثيقة.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 test') });
  await card.locator('button[type=submit]').click();
  await page.waitForTimeout(500);
  const reply = calls.find(c => c.path === '/support/reply');
  assert.equal(reply.body.ticketNo, '111111');
  assert.equal(reply.body.message, 'ردّي على الإدارة');
  assert.equal(reply.body.attachments[0].name, 'وثيقة.pdf');
  assert.equal(reply.body.attachments[0].type, 'application/pdf');
  // A closed request has no reply box.
  await page.click('.note-head [data-open-ticket]');
  await page.click('[data-open-ticket="222222"]');
  const closed = page.locator('.request-card', { has: page.locator('[data-open-ticket="222222"]') });
  assert.equal(await closed.locator('.thread-reply').count(), 0);
  assert.match(await closed.textContent(), /هذا الطلب مغلق/);
  assert.deepEqual(errors, []);
  await context.close();
});

test('a reply being written survives the automatic refresh of the list', async () => {
  const { context, page } = await open();
  await page.click('.nav [data-tab="notifications"]');
  await page.click('[data-open-ticket="111111"]');
  const box = page.locator('.request-card', { has: page.locator('[data-open-ticket="111111"]') }).locator('textarea');
  await box.fill('نص لم يُرسل بعد');
  await page.evaluate(() => renderNotifications());
  assert.equal(await page.locator('.request-card', { has: page.locator('[data-open-ticket="111111"]') }).locator('textarea').inputValue(), 'نص لم يُرسل بعد');
  await context.close();
});

test('suggestions and complaints can be sent confidentially; other types cannot', async () => {
  const { context, page, calls, errors } = await open();
  await page.click('.nav [data-tab="request"]');
  await page.click('.req-type[data-type="اقتراح"]');
  await page.click('#reqNext');
  assert.ok(await page.isVisible('#confidentialWrap'));
  assert.match(await page.textContent('#confidentialWrap'), /يصل اسمك إلى إدارة المخيم فقط/);
  await page.check('#confidentialToggle');
  await page.fill('#subject', 'اقتراح تجريبي');
  await page.fill('#message', 'تفاصيل الاقتراح التجريبي');
  await page.click('#reqNext');
  await page.click('#submitBtn');
  await page.waitForTimeout(500);
  const sent = calls.find(c => c.path === '/support/submit');
  assert.equal(sent.body.requestType, 'اقتراح');
  assert.equal(sent.body.confidential, true);
  // An inquiry never carries the flag, even if the box was ticked before switching type.
  await page.evaluate(() => { document.getElementById('requestType').value = 'استفسار'; document.getElementById('requestType').dispatchEvent(new Event('change')); });
  assert.equal(await page.isVisible('#confidentialWrap'), false);
  assert.equal(await page.evaluate(() => requestIsConfidential()), false);
  assert.deepEqual(errors, []);
  await context.close();
});

test('devices: lists the family sessions and signs out the others', async () => {
  const { context, page, calls, errors } = await open();
  await page.click('.nav [data-tab="data"]');
  await page.waitForSelector('.device-list li');
  assert.equal(await page.locator('.device-list li').count(), 2);
  assert.match(await page.textContent('.device-list'), /هذا الجهاز/);
  await page.click('[data-revoke="others"]');
  await page.click('.ui-dialog [data-ok]');
  await page.waitForTimeout(400);
  assert.equal(calls.find(c => c.path === '/support/devices/revoke').body.id, 'others');
  assert.deepEqual(errors, []);
  await context.close();
});

test('offline: family data, requests and aid open from the encrypted copy on the device', async () => {
  const { context, page, setApiDown } = await open();
  await page.click('.nav [data-tab="aid"]');
  await page.waitForTimeout(500);
  // The saved copy is encrypted: the family name is not readable in IndexedDB.
  const raw = await page.evaluate(() => new Promise(res => { const r = indexedDB.open('abuOreibanVault'); r.onsuccess = () => { const t = r.result.transaction('kv').objectStore('kv').getAll(); t.onsuccess = () => res(JSON.stringify(t.result.map(x => x && x.data ? [...new Uint8Array(x.data)].map(b => String.fromCharCode(b)).join('') : ''))); }; }));
  assert.equal(raw.includes('أسرة تجريبية') || raw.includes('family'), false);
  // The server cannot be reached (the page itself still loads, as the service worker would serve it).
  setApiDown(true);
  await page.reload();
  await page.waitForSelector('#portalMain:not(.hidden)', { timeout: 15000 });
  assert.match(await page.textContent('#offlineDataBar'), /بدون إنترنت/);
  await page.click('.nav [data-tab="notifications"]');
  await page.waitForTimeout(400);
  assert.equal(await page.locator('.request-card').count(), 2);
  await page.click('.nav [data-tab="aid"]');
  await page.waitForTimeout(600);
  assert.match(await page.textContent('#tab-aid'), /مياه/);
  // Sign-out erases the copy.
  setApiDown(false);
  await page.click('#toggleAccess');
  await page.click('#logoutBtn');
  await page.waitForTimeout(500);
  const left = await page.evaluate(() => new Promise(res => { const r = indexedDB.open('abuOreibanVault'); r.onsuccess = () => { const t = r.result.transaction('kv').objectStore('kv').count(); t.onsuccess = () => res(t.result); }; }));
  assert.equal(left, 0);
  await context.close();
});

test('reading preferences are remembered on the device', async () => {
  const { context, page } = await open();
  await page.click('#toggleAccess');
  await page.click('#fontLarger');
  await page.click('#contrastToggle');
  await page.reload();
  await page.waitForSelector('#portalMain:not(.hidden)');
  assert.ok(await page.evaluate(() => document.body.classList.contains('high-contrast')));
  assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).fontSize), '16px');
  await context.close();
});

test('Android browsers see the app banner; the app itself does not', async () => {
  const android = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36';
  let { context, page } = await open({ userAgent: android });
  assert.equal(await page.getAttribute('.app-banner a', 'href'), 'https://distribution-lookup.eyad2000515.workers.dev/portal-app');
  await page.click('.app-banner button');
  await page.reload();
  await page.waitForSelector('#portalMain:not(.hidden)');
  assert.equal(await page.locator('.app-banner').count(), 0, 'closed banner stays closed');
  await context.close();
  ({ context, page } = await open({ userAgent: android + ' AbuOreibanPortalApp/1.1.0' }));
  assert.equal(await page.locator('.app-banner').count(), 0);
  await page.click('.nav [data-tab="data"]');
  assert.match(await page.textContent('#pushState'), /تطبيق البوابة/);
  await context.close();
});
