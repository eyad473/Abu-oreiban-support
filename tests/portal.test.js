/*
 * End-to-end tests for the residents portal.
 * Runs the real page in Chromium against mocked API responses: no request ever
 * reaches the production server, and all data below is fictional.
 *
 *   npm install          (first time only: installs Playwright)
 *   npx playwright install chromium   (first time only)
 *   npm test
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
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.webmanifest': 'application/manifest+json' };

const now = Date.now();
const FAMILY = {
  name: 'أسرة تجريبية', count: 3, whatsappNumber: '970500000000',
  fields: { 'رقم هوية الأسرة': '100000001', 'المحافظة الأصلية': 'غزة', 'حالة السكن الأصلي': 'مدمر كلياً', 'نوع السكن الحالي': 'خيمة' },
  members: [
    { 'اسم الفرد': 'رب أسرة تجريبي', 'صلة القرابة': 'رب الأسرة', 'رقم الهوية': '100000001', 'تاريخ الميلاد': '1980-01-01' },
    // Health fields exactly as the Moood worker sends them (field names with «؟», values «نعم»/«لا»).
    { 'اسم الفرد': 'فرد تجريبي', 'صلة القرابة': 'ابن', 'رقم الهوية': '100000002', 'تاريخ الميلاد': '2010-01-01',
      'مرض مزمن؟': 'نعم', 'نوع المرض': 'ربو', 'إصابة؟': 'نعم', 'تفاصيل الإصابة': 'كسر في اليد', 'إعاقة؟': 'لا', 'حامل؟': 'لا', 'مرضعة؟': 'لا' },
  ],
};
const REQUESTS = [
  { ticketNo: 'T-1', subject: 'طلب تجريبي', requestType: 'استفسار', status: 'تم الرد', staffReply: 'رد تجريبي', createdAt: now - 5e8, updatedAt: now - 1e7 },
  { ticketNo: 'T-2', subject: 'شكوى تجريبية', requestType: 'شكوى', status: 'قيد المتابعة', createdAt: now - 2e8, updatedAt: now - 2e8 },
];
const AID = [
  { type: 'طرد غذائي', date: '2026-11-30', quantity: 1, unit: 'طرد' },
  { type: 'بطانية', date: '2026-12-03', quantity: 20, unit: 'لتر' },
  { type: 'طرد غذائي', date: '2026-10-14', quantity: 1, unit: 'طرد' },
];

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

/** Opens the portal; `session` restores a verified family session from mocked data. */
async function open({ session = true, colorScheme = 'light', viewport = { width: 390, height: 844 }, reducedMotion = 'no-preference', serviceWorkers = 'block' } = {}) {
  const context = await browser.newContext({ viewport, colorScheme, reducedMotion, serviceWorkers });
  const submitted = [];
  await context.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await context.route(API, route => {
    const url = route.request().url();
    let body = { ok: true };
    if (url.includes('/support/lookup')) body = { ok: true, family: FAMILY };
    else if (url.includes('/support/notifications')) body = { ok: true, items: REQUESTS };
    else if (url.includes('/support/distributions')) body = { ok: true, items: AID, updatedAt: new Date().toISOString() };
    else if (url.includes('/support/submit')) { submitted.push(JSON.parse(route.request().postData())); body = { ok: true, ticketNo: 'T-NEW', status: 'قيد المتابعة', message: 'تم استلام طلبك' }; }
    else if (url.includes('/announcements')) body = { ok: true, items: [] };
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });
  if (session) await context.addInitScript(key => localStorage.setItem(key, 'test-session'), SESSION_KEY);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/fonts\.g|ERR_FAILED/.test(m.text())) errors.push(m.text()); });
  await page.goto(baseURL);
  if (session) await page.waitForSelector('#portalMain:not(.hidden)');
  await page.waitForTimeout(600);
  return { context, page, errors, submitted };
}

test('login screen renders without errors and without the removed AI assistant', async () => {
  const { context, page, errors } = await open({ session: false });
  assert.ok(await page.isVisible('#portalGate'));
  assert.ok(await page.isVisible('#familyId'));
  assert.equal(await page.$('#aiAssistantCard'), null);
  assert.equal((await page.content()).includes('/api/ai/chat'), false);
  assert.deepEqual(errors, []);
  await context.close();
});

test('session restore opens the portal with correct counters', async () => {
  const { context, page, errors } = await open();
  await page.waitForTimeout(1200);
  assert.equal(await page.textContent('#homeFamilyCount'), '3');
  assert.equal(await page.textContent('#homeRequestCount'), '2');
  assert.match(await page.textContent('#homeLatestAidText'), /بطانية/);
  assert.deepEqual(errors, []);
  await context.close();
});

test('theme toggle switches to dark mode and is remembered', async () => {
  const { context, page } = await open();
  assert.equal(await page.getAttribute('html', 'data-theme'), 'light');
  await page.click('#portalHeader [data-theme-toggle]');
  assert.equal(await page.getAttribute('html', 'data-theme'), 'dark');
  await page.reload();
  assert.equal(await page.getAttribute('html', 'data-theme'), 'dark');
  const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  assert.notEqual(bg, 'rgb(255, 255, 255)');
  await context.close();
});

test('tabs switch panels and the indicator follows the active tab', async () => {
  for (const viewport of [{ width: 390, height: 844 }, { width: 1280, height: 900 }]) {
    const { context, page, errors } = await open({ viewport });
    for (const name of ['data', 'aid', 'request', 'notifications', 'home']) {
      await page.click(`.nav [data-tab="${name}"]`);
      await page.waitForTimeout(500);
      assert.ok(await page.isVisible(`#tab-${name}`), `${name} visible`);
      const diff = await page.evaluate(() => {
        const a = document.querySelector('.nav button.active').getBoundingClientRect();
        const i = document.querySelector('.nav-indicator').getBoundingClientRect();
        return Math.abs((a.left + a.width / 2) - (i.left + i.width / 2));
      });
      assert.ok(diff < 2, `indicator centred on ${name} (${diff}px)`);
    }
    const position = await page.evaluate(() => getComputedStyle(document.querySelector('.nav')).position);
    assert.equal(position, viewport.width < 900 ? 'fixed' : 'sticky');
    assert.deepEqual(errors, []);
    await context.close();
  }
});

test('request form: steps, validation, draft and submission', async () => {
  const { context, page, submitted, errors } = await open();
  await page.click('.nav [data-tab="request"]');
  await page.click('.req-type[data-type="شكوى"]');
  await page.waitForTimeout(400);
  assert.ok(await page.isVisible('.req-step[data-step="1"]'), 'choosing a type does not leave the page');
  await page.click('#reqNext');
  assert.ok(await page.isVisible('.req-step[data-step="2"]'));
  await page.click('#reqNext');
  assert.ok(await page.isVisible('.req-step[data-step="2"]'), 'blocked on empty fields');
  assert.notEqual(await page.textContent('#subjectError'), '');
  await page.fill('#subject', 'عنوان تجريبي');
  await page.fill('#message', 'تفاصيل تجريبية للطلب.');
  await page.waitForTimeout(700);
  assert.ok(await page.evaluate(() => !!localStorage.getItem('abuOreibanRequestDraft')), 'draft saved');
  await page.press('#subject', 'Enter');
  assert.ok(await page.isVisible('.req-step[data-step="3"]'), 'Enter moves to the review step');
  assert.equal(submitted.length, 0, 'nothing sent before the last step');
  assert.match(await page.textContent('#requestReview'), /عنوان تجريبي/);

  await page.reload();
  await page.waitForSelector('#portalMain:not(.hidden)');
  await page.waitForTimeout(400);
  assert.equal(await page.inputValue('#subject'), 'عنوان تجريبي', 'draft restored');

  await page.click('.nav [data-tab="request"]');
  await page.click('.req-type[data-type="شكوى"]');
  await page.click('#reqNext');
  await page.click('#reqNext');
  await page.click('#submitBtn');
  await page.waitForSelector('#ticketResult .ticket');
  assert.equal(submitted.length, 1);
  assert.equal(submitted[0].requestType, 'شكوى');
  assert.equal(submitted[0].subject, 'عنوان تجريبي');
  assert.equal(await page.evaluate(() => localStorage.getItem('abuOreibanRequestDraft')), null, 'draft cleared');
  assert.deepEqual(errors, []);
  await context.close();
});

test('health conditions from Moood records are shown in «بياناتي»', async () => {
  const { context, page } = await open();
  await page.click('.nav [data-tab="data"]');
  await page.waitForTimeout(400);
  const tags = await page.$$eval('.health-tag', els => els.map(e => e.textContent.replace(/\s+/g, ' ').trim()));
  assert.equal(tags.length, 2, JSON.stringify(tags));
  assert.ok(tags.some(t => t.includes('مرض مزمن') && t.includes('ربو')));
  assert.ok(tags.some(t => t.includes('إصابة') && t.includes('كسر في اليد')));
  await context.close();
});

test('family card flips and shows housing details on the back', async () => {
  const { context, page } = await open();
  await page.click('#familyCardFlip');
  assert.ok(await page.evaluate(() => document.getElementById('familyCardFlip').classList.contains('is-flipped')));
  assert.equal(await page.textContent('#cardBackGovernorate'), 'غزة');
  assert.equal(await page.textContent('#cardBackCurrent'), 'خيمة');
  await context.close();
});

test('aid chips filter the history and notifications show status tracks', async () => {
  const { context, page } = await open();
  await page.click('.nav [data-tab="aid"]');
  await page.waitForSelector('#aidKinds button');
  await page.click('#aidKinds button[data-v="clothes"]');
  assert.match(await page.textContent('#aidResultCount'), /1 من 3/);
  await page.click('.nav [data-tab="notifications"]');
  await page.waitForTimeout(600);
  assert.equal(await page.locator('.req-track').count(), 2);
  await context.close();
});

test('reduced motion: no tab animation is applied', async () => {
  const { context, page } = await open({ reducedMotion: 'reduce' });
  await page.click('.nav [data-tab="data"]');
  await page.waitForTimeout(200);
  assert.equal(await page.locator('.page-enter').count(), 0);
  await context.close();
});

test('switching tabs never widens or shifts the page sideways', async () => {
  const { context, page } = await open();
  await page.evaluate(() => window.scrollTo(0, 900));
  for (const name of ['data', 'aid', 'request', 'notifications', 'home', 'data']) {
    await page.click(`.nav [data-tab="${name}"]`);
    for (const wait of [40, 120, 300]) {
      await page.waitForTimeout(wait);
      const s = await page.evaluate(() => ({ x: window.scrollX, w: document.documentElement.scrollWidth, vw: window.innerWidth,
        hidden: [...document.querySelectorAll('#tab-' + document.querySelector('.nav button.active').dataset.tab + ' *')].filter(e => getComputedStyle(e).opacity === '0' && e.getClientRects().length && !e.closest('[aria-hidden="true"]')).length }));
      assert.equal(s.x, 0, `no horizontal scroll on ${name}`);
      assert.ok(s.w <= s.vw, `page not wider than the screen on ${name}`);
      if (wait === 300) assert.equal(s.hidden, 0, `all content visible on ${name}`);
    }
  }
  await context.close();
});

test('one page transition per tab switch: no repeated flashes and no visible scrolling', async () => {
  const { context, page } = await open();
  await page.setViewportSize({ width: 390, height: 600 }); // short screen, so the page is certain to scroll
  await page.click('.nav [data-tab="aid"]');
  await page.waitForTimeout(600);
  await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
  await page.waitForTimeout(100);
  const before = await page.evaluate(() => window.scrollY);
  assert.ok(before > 200, 'the page was scrolled down first');
  await page.click('.nav [data-tab="home"]');
  const s = await page.evaluate(() => {
    const panel = document.getElementById('tab-home');
    const running = [...panel.querySelectorAll('*')].filter(e => e.getClientRects().length &&
      !e.closest('[aria-hidden="true"]') && getComputedStyle(e).animationName !== 'none' && getComputedStyle(e).animationName !== '');
    return { y: window.scrollY, top: panel.getBoundingClientRect().top, panelAnim: getComputedStyle(panel).animationName,
      children: running.map(e => e.className + ':' + getComputedStyle(e).animationName) };
  });
  assert.equal(s.panelAnim, 'pageEnter', 'the page itself runs the single transition');
  assert.deepEqual(s.children.filter(c => !/sk|spin|pulse|track/i.test(c)), [], 'no nested entrance animations restart');
  assert.ok(s.top >= 0 && s.top < 40, `the new page starts at the top immediately (top=${s.top})`);
  await context.close();
});

test('offline: the cached shell still loads with styles and scripts', async () => {
  const { context, page } = await open({ session: false, serviceWorkers: 'allow' });
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.waitForTimeout(500);
  await context.setOffline(true);
  await page.reload();
  assert.ok(await page.isVisible('#portalGate'));
  const styled = await page.evaluate(() => getComputedStyle(document.querySelector('.gate-card')).borderRadius !== '0px');
  assert.ok(styled, 'stylesheets served from cache');
  assert.equal(await page.evaluate(() => typeof window.tab), 'function', 'scripts served from cache');
  await context.close();
});

test('the page enters from the side of its button, and quick taps leave the bar right', async () => {
  const { context, page, errors } = await open();
  const from = name => page.evaluate(n => { document.querySelector(`.nav [data-tab="${n}"]`).click(); return parseFloat(document.getElementById('tab-' + n).style.getPropertyValue('--from')); }, name);
  assert.ok(await from('data') < 0, 'data is at the left end');
  assert.ok(await from('aid') > 0);
  for (const n of ['notifications', 'home', 'data', 'aid', 'notifications']) { await from(n); await page.waitForTimeout(60); }
  await page.waitForTimeout(700);
  const off = await page.evaluate(() => { const c = e => { const r = e.getBoundingClientRect(); return r.left + r.width / 2; }; return Math.abs(c(document.querySelector('.nav-indicator')) - c(document.querySelector('.nav button.active'))); });
  assert.ok(off < 2, 'indicator under the open section');
  assert.equal(await page.locator('.nav-pop, .page-enter').count(), 0, 'nothing is left animating');
  assert.deepEqual(errors || [], []);
  await context.close();
});
