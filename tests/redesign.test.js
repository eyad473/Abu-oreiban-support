/* Behaviour added with the redesigned portal. Mocked API, fictional data. */
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript' };
const KEY = 'abuOreibanSupportSessionV2';
const now = Date.now();
const FAMILY = { name: 'أسرة تجريبية', count: 2, whatsappNumber: '+970500000000', fields: { 'رقم هوية الأسرة': '100000001' },
  members: [{ 'اسم الفرد': 'رب أسرة', 'صلة القرابة': 'رب الأسرة', 'رقم الهوية': '100000001', 'تاريخ الميلاد': '1980-01-01' }, { 'اسم الفرد': 'فرد ثان', 'صلة القرابة': 'ابن', 'رقم الهوية': '100000002' }] };
const REQUESTS = [{ ticketNo: '1', subject: 'مفتوح', requestType: 'شكوى', status: 'قيد المتابعة', message: 'نص', createdAt: now, updatedAt: now, messages: [] },
  { ticketNo: '2', subject: 'منته', requestType: 'شكوى', status: 'مغلق', message: 'نص', createdAt: now - 9, updatedAt: now - 9, messages: [] }];
let server, base, browser;
test.before(async () => {
  server = http.createServer((q, r) => {
    let p = decodeURIComponent(q.url.split('?')[0]); if (p === '/') p = '/index.html';
    fs.readFile(path.join(ROOT, path.normalize(p)), (e, d) => { r.writeHead(e ? 404 : 200, { 'Content-Type': TYPES[path.extname(p)] || 'application/octet-stream' }); r.end(e ? '' : d); });
  }).listen(0);
  base = `http://localhost:${server.address().port}/`;
  browser = await chromium.launch();
});
test.after(async () => { await browser?.close(); server?.close(); });

async function open(options = {}) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', ...options });
  const state = { expired: false, calls: [], requests: structuredClone(REQUESTS), errors: [] };
  await context.route(/moood\.eyad2000515/, route => {
    const p = new URL(route.request().url()).pathname, post = route.request().postData();
    state.calls.push({ p, body: post ? JSON.parse(post) : null });
    if (state.expired && p.startsWith('/support/')) return route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'انتهت جلسة الدخول.' }) });
    const body = p === '/support/lookup' ? { ok: true, family: FAMILY } : p === '/support/notifications' ? { ok: true, items: state.requests }
      : p === '/support/submit' ? { ok: true, ticketNo: '9', message: 'تم' } : p === '/support/contact' ? { ok: true, whatsappNumber: '+970590000000' } : { ok: true, items: [] };
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });
  await context.addInitScript(k => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem(k, 't'); sessionStorage.setItem('seeded', '1'); } }, KEY);
  const page = await context.newPage();
  page.on('pageerror', e => state.errors.push(e.message));
  await page.goto(base);
  await page.waitForSelector('#portalMain:not(.hidden)');
  await page.waitForTimeout(400);
  return { context, page, state };
}

test('the back button returns to the previous section instead of leaving the portal', async () => {
  const { context, page, state } = await open();
  await page.click('.nav [data-tab="data"]');
  await page.click('.nav [data-tab="aid"]');
  await page.goBack();
  assert.ok(await page.isVisible('#tab-data'));
  await page.goBack();
  assert.ok(await page.isVisible('#tab-home'));
  await page.goForward();
  assert.ok(await page.isVisible('#tab-data'));
  assert.deepEqual(state.errors, []);
  await context.close();
});

test('an expired session returns to sign-in, says why, and keeps the draft', async () => {
  const { context, page, state } = await open();
  await page.click('[data-quick-type="شكوى"]');
  await page.fill('#subject', 'مسودة مهمة');
  await page.waitForTimeout(700);
  state.expired = true;
  await page.evaluate(() => refreshFamilyNotifications());
  await page.waitForSelector('#portalGate:not(.hidden)');
  assert.match(await page.textContent('#lookupMsg'), /انتهت جلسة الدخول/);
  assert.equal(await page.evaluate(k => localStorage.getItem(k), KEY), null);
  assert.match(await page.evaluate(() => localStorage.getItem('abuOreibanRequestDraft') || ''), /مسودة مهمة/);
  assert.equal(await page.textContent('#lookupForm') !== '', true);
  assert.deepEqual(state.errors, []);
  await context.close();
});

test('a home shortcut opens the request form on its type', async () => {
  const { context, page } = await open();
  await page.click('[data-quick-type="طلب مساعدة"]');
  await page.waitForSelector('.req-step[data-step="2"]:not(.hidden)');
  assert.equal(await page.inputValue('#requestType'), 'طلب مساعدة');
  await context.close();
});

test('a large phone photo is reduced on the device and sent', async () => {
  const { context, page, state } = await open();
  const png = Buffer.from(await page.evaluate(() => {
    const c = document.createElement('canvas'); c.width = 1400; c.height = 1000; const x = c.getContext('2d'), d = x.createImageData(1400, 1000);
    for (let i = 0; i < d.data.length; i++) d.data[i] = i % 4 === 3 ? 255 : (Math.sin(i / 900) * 90 + 128 + Math.random() * 40) | 0;
    x.putImageData(d, 0, 0); return c.toDataURL('image/png').split(',')[1];
  }), 'base64');
  assert.ok(png.length > 512 * 1024, 'the test picture is over the limit');
  await page.click('[data-quick-type="شكوى"]');
  await page.fill('#subject', 'عنوان'); await page.fill('#message', 'تفاصيل');
  await page.waitForTimeout(400);
  await page.click('#reqNext');
  await page.setInputFiles('#requestFiles', { name: 'IMG.png', mimeType: 'image/png', buffer: png });
  await page.waitForSelector('.request-file-item');
  await page.click('#submitBtn');
  await page.waitForSelector('#ticketResult .ticket');
  const [file] = state.calls.find(c => c.p === '/support/submit').body.attachments;
  assert.equal(file.type, 'image/jpeg');
  assert.ok(file.size > 0 && file.size <= 512 * 1024, String(file.size));
  await context.close();
});

test('a closed request is shown as finished, not in progress', async () => {
  const { context, page } = await open();
  await page.click('.nav [data-tab="notifications"]');
  const card = page.locator('.request-card', { hasText: 'منته' });
  assert.equal(await card.locator('.req-track li.current').textContent(), 'مغلق');
  await card.locator('[data-open-ticket]').click();
  assert.equal(await card.locator('.thread-reply').count(), 0);
  assert.match(await page.textContent('#requestTrackingSummary'), /طلبان، منها 1 مفتوحة/);
  await context.close();
});

test('typing a reply keeps focus and cursor when the list changes', async () => {
  const { context, page, state } = await open();
  await page.click('.nav [data-tab="notifications"]');
  await page.click('[data-open-ticket="1"]');
  await page.fill('#reply-1', 'أكتب الآن');
  await page.evaluate(() => document.getElementById('reply-1').setSelectionRange(3, 3));
  state.requests[1].status = 'تم الحل';
  await page.evaluate(() => refreshFamilyNotifications());
  assert.deepEqual(await page.evaluate(() => [document.activeElement.id, document.activeElement.value, document.activeElement.selectionStart]), ['reply-1', 'أكتب الآن', 3]);
  await context.close();
});

test('text size enlarges the whole interface, without sideways scrolling', async () => {
  const { context, page } = await open({ viewport: { width: 360, height: 740 } });
  const size = () => page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('.nav-label')).fontSize));
  const before = await size();
  await page.click('#toggleAccess'); await page.click('#fontLarger'); await page.click('#fontLarger'); await page.click('#closeAccess');
  assert.ok(await size() > before * 1.2);
  for (const t of ['home', 'data', 'request', 'aid', 'notifications']) {
    await page.click(`.nav [data-tab="${t}"]`);
    await page.waitForTimeout(350);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), t);
  }
  await context.close();
});

test('the family can change its WhatsApp number, or cancel', async () => {
  const { context, page, state } = await open();
  await page.click('.nav [data-tab="data"]');
  await page.click('[data-edit-whatsapp]');
  await page.click('#cancelWhatsappContact');
  await page.waitForSelector('.whatsapp-dialog', { state: 'hidden' });
  await page.click('[data-edit-whatsapp]');
  await page.fill('#whatsappLocal', '0590000000');
  await page.click('#saveWhatsappContact');
  await page.waitForFunction(() => document.querySelector('.family-whatsapp').textContent.includes('970590000000'));
  assert.equal(state.calls.find(c => c.p === '/support/contact').body.whatsappNumber, '+970590000000');
  await context.close();
});

test('text contrast is at least 4.5:1 in both themes on every section', async () => {
  for (const colorScheme of ['light', 'dark']) {
    const { context, page } = await open({ colorScheme, reducedMotion: 'reduce' });
    for (const t of ['home', 'data', 'request', 'aid', 'notifications', 'ticket']) {
      await page.click(t === 'ticket' ? '[data-open-ticket="1"]' : `.nav [data-tab="${t}"]`);
      await page.waitForTimeout(150);
      const bad = await page.evaluate(() => {
        const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
        const rgba = c => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); return [...cv.getImageData(0, 0, 1, 1).data]; };
        const lum = c => c.slice(0, 3).map(v => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((s, v, i) => s + v * [.2126, .7152, .0722][i], 0);
        const bg = e => { for (; e; e = e.parentElement) { const c = rgba(getComputedStyle(e).backgroundColor); if (c[3] > 200) return c; } return [255, 255, 255, 255]; };
        return [...document.querySelectorAll('body *')].filter(e => e.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && !e.disabled && [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())).map(e => {
          const a = lum(rgba(getComputedStyle(e).color)), b = lum(bg(e));
          return [(Math.max(a, b) + .05) / (Math.min(a, b) + .05), e.className || e.id || e.tagName, e.textContent.trim().slice(0, 25)];
        }).filter(x => x[0] < 4.5);
      });
      assert.deepEqual(bad, [], `${colorScheme} ${t}`);
    }
    await context.close();
  }
});

test('a fast tap on Next is not undone by the delayed step change', async () => {
  const { context, page } = await open();
  await page.click('.nav [data-tab="request"]');
  await page.evaluate(() => {
    document.querySelector('.req-type[data-type="اقتراح"]').click();
    document.getElementById('reqNext').click();
    document.getElementById('subject').value = 'عنوان سريع';
    document.getElementById('message').value = 'تفاصيل';
    document.getElementById('reqNext').click();
  });
  await page.waitForTimeout(500);
  assert.ok(await page.isVisible('#submitBtn'));
  await context.close();
});

test('home buttons for reading tools and sign-out do their job', async () => {
  const { context, page, state } = await open();
  await page.click('#tab-home .home-foot [data-proxy="toggleAccess"]');
  assert.ok(await page.isVisible('#accessPanel'));
  await page.click('#closeAccess');
  await page.click('#tab-home .home-foot [data-proxy="logoutBtn"]');
  await page.waitForSelector('#portalGate:not(.hidden)');
  assert.equal(await page.evaluate(k => localStorage.getItem(k), KEY), null);
  assert.deepEqual(state.errors, []);
  await context.close();
});

test('member cards: own health answers only, no housing fields, nothing for «لا»', async () => {
  const { context, page } = await open();
  const shown = await page.evaluate(() => {
    const housing = { 'المحافظة الأصلية': 'غزة', 'حالة المسكن الأصلي': 'مدمر', 'نوع السكن الحالي': 'خيمة' };
    const no = { 'مرض مزمن؟': 'لا', 'مرض مزمن?': 'لا', 'إصابة؟': 'لا', 'إعاقة؟': 'لا', 'حامل؟': 'لا', 'مرضعة؟': 'لا' };
    const m = (name, rel, extra) => ({ 'اسم الفرد': name, 'صلة القرابة': rel, 'رقم هوية الفرد': '1', 'الجنس': 'ذكر', ...housing, ...no, ...extra });
    const head = m('الأب', 'رب الأسرة', {});
    renderFamily({ name: 'الأب', count: 4, fields: head, members: [head,
      m('الأم', 'زوجة', { 'حامل؟': 'نعم', 'مرضعة؟': 'نعم' }),
      m('الابن', 'ابن', { 'إصابة؟': 'نعم', 'سبب الإصابة': 'قصف', 'تفاصيل الإصابة': 'كسر', 'إعاقة؟': 'نعم', 'نوع الإعاقة': 'حركية' }),
      m('البنت', 'ابنة', { 'مرض مزمن؟': 'لا', 'نوع المرض': 'سكري' })] });
    return { cards: [...document.querySelectorAll('.member-card')].map(c => ({ text: c.textContent, tags: [...c.querySelectorAll('.health-tag')].map(t => t.textContent.replace(/\s+/g, ' ').trim()) })),
      housing: document.querySelector('.housing-details').textContent, family: document.querySelector('#familyResult > .panel:last-child').textContent };
  });
  assert.deepEqual(shown.cards.map(c => c.tags), [[], ['حامل', 'مرضعة'], ['إعاقةالنوع: حركية', 'إصابةالسبب: قصف التفاصيل: كسر'.replace(' التفاصيل', 'التفاصيل')], []]);
  for (const c of shown.cards) assert.doesNotMatch(c.text, /المحافظة|السكن|المسكن|سكري/);
  for (const v of ['غزة', 'مدمر', 'خيمة']) assert.ok(shown.housing.includes(v), v);
  assert.doesNotMatch(shown.family, /صلة القرابة|الجنس/);
  await context.close();
});

test('monthly contribution is green when paid and red when it is not', async () => {
  const { context, page } = await open();
  const look = async status => {
    await context.unroute(/fund\/resident\/status/).catch(() => {});
    await context.route(/fund\/resident\/status/, r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, month: new URL(r.request().url()).searchParams.get('month'), status, requiredAgorot: 1000, paidAgorot: 0, remainingAgorot: 1000 }) }));
    await page.evaluate(() => loadResidentFund());
    await page.waitForSelector('#residentFund.fund-' + status);
    return page.evaluate(() => { const c = getComputedStyle(document.getElementById('residentFundStatus')).backgroundColor.match(/\d+/g).map(Number); return c[0] > c[1] ? 'red' : 'green'; });
  };
  assert.equal(await look('paid'), 'green');
  assert.equal(await look('unpaid'), 'red');
  await context.close();
});

test('welcome scene shows one star per member and a tap enters at once', async () => {
  const { context, page, state } = await open();
  await page.evaluate(() => { verifiedFamily = { count: 5, members: [] }; window.__entered = 0; showVerificationSuccess('أسرة').then(() => { window.__entered = 1; }); });
  assert.equal(await page.locator('#sceneStars .star').count(), 5);
  await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() => window.__entered), 0);
  await page.click('#verifyOverlay', { position: { x: 20, y: 20 } });
  assert.equal(await page.evaluate(() => window.__entered), 1);
  await page.waitForSelector('#verifyOverlay', { state: 'hidden' });
  assert.deepEqual(state.errors, []);
  await context.close();
});

test('the contribution card is drawn at once and keeps its place while its numbers load', async () => {
  const { context, page } = await open();
  let release; const gate = new Promise(r => { release = r; });
  await context.route(/fund\/resident\/status/, async r => { await gate; await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, month: new URL(r.request().url()).searchParams.get('month'), status: 'paid', requiredAgorot: 300, paidAgorot: 300, remainingAgorot: 0 }) }); });
  await page.reload();
  await page.waitForSelector('#portalMain:not(.hidden)');
  assert.ok(await page.isVisible('#residentFund.fund-loading'));
  const top = () => page.evaluate(() => document.querySelector('#residentFund').nextElementSibling.offsetTop);
  const before = await top();
  release();
  await page.waitForSelector('#residentFund.fund-paid:not(.fund-loading)');
  assert.ok(Math.abs(await top() - before) <= 2, `the page below moved by ${await top() - before}px`);
  await context.close();
});

test('sending a request: the scene waits for the server, shows the number, and leads to the request', async () => {
  const { context, page, state } = await open();
  await page.click('.nav [data-tab="request"]');
  await page.click('.req-type[data-type="طلب مساعدة"]');
  await page.click('#reqNext');
  await page.waitForSelector('#reqIdeas button');
  await page.click('#reqIdeas button >> nth=0');
  assert.notEqual(await page.inputValue('#subject'), '');
  await page.fill('#message', 'نص');
  await page.click('#reqNext');
  assert.match(await page.textContent('#messageError'), /أكثر/, 'the server needs at least five characters');
  await page.fill('#message', 'تفاصيل كافية');
  await page.click('#reqNext');
  let release; const gate = new Promise(r => { release = r; });
  await context.route(/support\/submit/, async r => { await gate; await r.fallback(); });
  await page.click('#submitBtn');
  await page.waitForSelector('#sentOverlay.show:not(.sent)');
  assert.match(await page.textContent('#sentTitle'), /جارٍ/);
  assert.equal(await page.locator('#ticketResult .ticket').count(), 0, 'no success before the server answers');
  const sceneTop = () => page.evaluate(() => Math.round(document.querySelector('.sent-scene').getBoundingClientRect().top));
  const before = await sceneTop();
  state.requests.unshift({ ticketNo: '9', subject: 'الجديد', requestType: 'طلب مساعدة', status: 'جديد', message: 'x', createdAt: Date.now(), updatedAt: Date.now(), messages: [] });
  release();
  await page.waitForSelector('#sentOverlay.sent');
  assert.equal(await sceneTop(), before, 'the scene stays in place when the answer arrives');
  assert.equal(await page.textContent('#ticketResult .ticket'), '9');
  await page.click('#sentFollow');
  await page.waitForSelector('#sentOverlay', { state: 'hidden' });
  await page.waitForFunction(() => { const c = [...document.querySelectorAll('.request-card')].find(x => x.textContent.includes('الجديد')); return c && c.querySelector('.request-detail'); });
  assert.deepEqual(state.errors, []);
  await context.close();
});

test('a failed send closes the scene and keeps what was written', async () => {
  const { context, page } = await open();
  await context.route(/support\/submit/, r => r.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'تعذر الإرسال الآن.' }) }));
  await page.click('[data-quick-type="شكوى"]');
  await page.fill('#subject', 'عنوان'); await page.fill('#message', 'تفاصيل');
  await page.waitForTimeout(400);
  await page.click('#reqNext');
  await page.click('#submitBtn');
  await page.waitForSelector('#submitMsg.show');
  assert.equal(await page.isVisible('#sentOverlay'), false);
  assert.equal(await page.inputValue('#message'), 'تفاصيل');
  await context.close();
});

test('on a small phone the whole type step, with Next, fits above the bottom bar', async () => {
  const { context, page } = await open({ viewport: { width: 360, height: 659 } });
  await page.click('.nav [data-tab="request"]');
  await page.waitForTimeout(500);
  const g = await page.evaluate(() => ({ next: document.getElementById('reqNext').getBoundingClientRect().bottom, nav: document.querySelector('.nav').getBoundingClientRect().top, tile: [...document.querySelectorAll('.req-type')].pop().getBoundingClientRect().bottom, nextTop: document.getElementById('reqNext').getBoundingClientRect().top }));
  assert.ok(g.next <= g.nav, `Next ends at ${g.next}, the bar starts at ${g.nav}`);
  assert.ok(g.tile <= g.nextTop, `the last tile (${g.tile}) is not covered by Next (${g.nextTop})`);
  await context.close();
});

test('the success sound follows the server answer and can be switched off', async () => {
  const { context, page, state } = await open();
  await page.evaluate(() => { window.__notes = 0; const o = AudioContext.prototype.createOscillator; AudioContext.prototype.createOscillator = function () { window.__notes++; return o.call(this); }; });
  const send = async () => {
    await page.click('.nav [data-tab="home"]');
    await page.click('[data-quick-type="شكوى"]');
    await page.fill('#subject', 'عنوان'); await page.fill('#message', 'تفاصيل');
    await page.click('#reqNext'); await page.click('#submitBtn');
    await page.waitForSelector('#sentOverlay.sent');
    await page.waitForTimeout(100);
    const n = await page.evaluate(() => window.__notes);
    await page.click('#sentDone');
    return n;
  };
  const first = await send();
  assert.ok(first > 0, 'plays');
  await page.click('#toggleAccess'); await page.click('#soundToggle'); await page.click('#closeAccess');
  assert.equal(await send(), first, 'silent after switching off');
  assert.deepEqual(state.errors, []);
  await context.close();
});

test('aid page: kinds, months, receipt sheet, and a note that starts a request', async () => {
  const { context, page, state } = await open();
  const items = [{ type: 'نقدي', date: '2026-12-10', quantity: 200, unit: 'ظرف', reference: 'R-1', beneficiaryType: 'عائلة', beneficiaryName: 'أسرة تجريبية' },
    { type: 'طرد غذائي', date: '2026-12-02', quantity: 1, unit: 'طرد', reference: 'R-2', details: 'كيلو ارز + زجاجة زيت <b>x</b> فقط لا غير ' },
    { type: 'طرد مأوى كامل', date: '2026-11-11', quantity: 1, unit: 'طرد', reference: 'R-3' }, { type: 'منديل صلاة', date: '2026-11-01', quantity: 1, unit: 'قطعة', reference: 'R-4', beneficiaryType: 'فرد', beneficiaryName: 'فرد ثان' }];
  await context.route(/support\/distributions/, r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, items, updatedAt: new Date().toISOString() }) }));
  await page.click('.nav [data-tab="aid"]'); await page.click('#aidRefresh');
  await page.waitForSelector('.aid-entry[data-kind="cash"]');
  assert.deepEqual(await page.$$eval('.aid-entry', b => b.map(x => x.dataset.kind)), ['cash', 'food', 'shelter', 'clothes']);
  assert.equal(await page.textContent('.aid-entry[data-kind="cash"] .aid-qty'), '200 ₪', 'cash is shown as an amount');
  assert.match(await page.textContent('.aid-entry[data-kind="clothes"]'), /فرد ثان/);
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('.aid-bars b')).color), 'rgb(255, 255, 255)', 'numbers are readable on the dark card');
  await page.click('.aid-bars [data-month="2026-11"]');
  assert.equal(await page.locator('.aid-entry').count(), 2);
  await page.click('#aidKinds [data-v="shelter"]');
  assert.match(await page.textContent('#aidResultCount'), /عرض 1 من 4/);
  await page.click('#aidReset');
  assert.equal(await page.locator('.aid-entry').count(), 4);
  await page.click('.aid-entry[data-kind="food"]');
  assert.deepEqual(await page.$$eval('#aidSheet li span', l => l.map(x => x.textContent)), ['كيلو ارز', 'زجاجة زيت <b>x</b>'], 'contents are split and shown as text');
  await page.click('#aidAsk');
  assert.ok(await page.isVisible('.req-step[data-step="2"]'));
  assert.equal(await page.evaluate(() => document.getElementById('aidSheet').open), false);
  assert.match(await page.inputValue('#message'), /R-2/);
  await page.fill('#message', 'نص كتبته بنفسي'); await page.click('.nav [data-tab="aid"]');
  await page.click('.aid-entry[data-kind="cash"]'); await page.click('#aidAsk');
  assert.match(await page.inputValue('#message'), /^نص كتبته بنفسي\n.*R-1/, 'an existing draft is kept');
  assert.deepEqual(state.errors, []);
  await context.close();
});

test('aid icons follow the written type, including types not used yet', async () => {
  const { context, page } = await open();
  const want = { 'شادر': 'tarp shelter', 'غطاء شتوي': 'blanket clothes', 'طقم شتوي': 'jacket clothes', 'بيض دجاج': 'eggs food', 'نقدي': 'cash cash', 'طرد غذائي': 'parcel food',
    'طرد خضار': 'veg food', 'طرد خضار ودجاج': 'veg food', 'قسيمة شرائية': 'voucher cash', 'مأوى': 'tent shelter', 'طرد مأوى كامل': 'tent shelter', 'مأوى ومستلزمات أخرى': 'tent shelter', 'منديل صلاة': 'prayer clothes',
    'طرد غذائي مع كيس جناحين ونصف كرتونة بيض': 'parcel food', 'طرد متنوع غذائي وخضروات وصدر دجاج': 'parcel food', 'حقيبة مدرسية وداخلها قرطاسية': 'bag school', 'ملابس شتوية': 'jacket clothes', 'كيلو سمك وكيلو ارز': 'fish food',
    'مياه شرب': 'water food', 'طرد صحي': 'soap care', 'حقيبة صحية': 'soap care', 'حفاضات أطفال': 'baby care', 'أدوية': 'pills care', 'ربطة خبز': 'bread food', 'لحوم أضاحي': 'meat food', 'فرشات إسفنج': 'mattress clothes', 'أحذية': 'shoes clothes',
    'كيس طحين': 'sack food', 'حليب أطفال': 'milk food', 'أدوات مطبخ': 'pot other', 'جرة غاز': 'fire other', 'وجبة ساخنة': 'meal food', 'شيء جديد': 'gift other' };
  const got = await page.evaluate(l => Object.fromEntries(l.map(t => { const k = aidKindOf({ type: t }); return [t, k[2] + ' ' + k[0]]; })), Object.keys(want));
  assert.deepEqual(got, want);
  assert.equal(await page.evaluate(() => aidKindOf({ type: 'اسم غير معروف', unit: 'خيمة' })[2]), 'tent', 'the unit helps when the name is unknown');
  assert.deepEqual(await page.evaluate(() => AID_RULES.filter(r => !AID_ART[r[0]] || !AID_KINDS.some(k => k[0] === r[1])).map(r => r[0])), []);
  await context.close();
});

test('home: the bar, tappable counters, long announcements folded, and the ring', async () => {
  const { context, page, state } = await open({ viewport: { width: 360, height: 659 } });
  await context.route(/\/announcements/, r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, items: [{ id: 1, title: 'طويل', body: 'سطر طويل من نص الإعلان.\n'.repeat(12), priority: 'عاجل', publishedAt: now }, { id: 2, title: 'قصير', body: 'نص قصير', publishedAt: now }] }) }));
  await context.route(/fund\/resident\/status/, r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, month: new URL(r.request().url()).searchParams.get('month'), status: 'partial', requiredAgorot: 300, paidAgorot: 100, remainingAgorot: 200 }) }));
  await page.reload();
  await page.waitForSelector('#residentFund.fund-partial');
  assert.equal(await page.textContent('#fundPercent'), '33%');
  assert.deepEqual(await page.$$eval('.nav button', b => b.map(x => x.dataset.tab)), ['home', 'aid', 'request', 'notifications', 'data']);
  assert.ok(['day', 'dusk', 'night'].includes(await page.getAttribute('#portalHeader', 'data-sky')));
  await page.waitForSelector('[data-more]');
  assert.equal(await page.locator('[data-more]').count(), 1, 'only the long one folds');
  const height = () => page.evaluate(() => document.querySelector('.announcement-item p').offsetHeight);
  const folded = await height();
  await page.click('[data-more]');
  assert.ok(await height() > folded * 2);
  await page.click('.home-stat:has(#homeFamilyCount)');
  assert.ok(await page.isVisible('#tab-data'));
  assert.deepEqual(state.errors, []);
  await context.close();
});

test('a family can choose the icon of an aid name, and go back to the automatic one', async () => {
  const { context, page, state } = await open();
  await context.route(/support\/distributions/, r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, items: [{ type: 'كرسي متحرك', date: '2026-12-10', quantity: 1, unit: 'قطعة', reference: 'R-1' }, { type: 'شادر', date: '2026-12-02', quantity: 1, unit: 'قطعة', reference: 'R-2' }], updatedAt: new Date().toISOString() }) }));
  const arts = () => page.$$eval('.aid-entry [data-art]', l => l.map(x => x.dataset.art));
  await page.reload(); await page.click('.nav [data-tab="aid"]'); await page.waitForSelector('.aid-entry');
  assert.deepEqual(await arts(), ['gift', 'tarp']);
  await page.click('.aid-entry >> nth=0'); await page.click('#aidIconEdit'); await page.click('[data-art-pick="pills"]');
  assert.equal(await page.getAttribute('#aidIconEdit [data-art]', 'data-art'), 'pills');
  await page.click('#aidSheetClose');
  assert.deepEqual(await arts(), ['pills', 'tarp']);
  await page.reload(); await page.click('.nav [data-tab="aid"]'); await page.waitForSelector('.aid-entry');
  assert.deepEqual(await arts(), ['pills', 'tarp'], 'remembered on this device');
  await page.click('.aid-entry >> nth=0'); await page.click('#aidIconEdit'); await page.click('[data-art-pick=""]'); await page.click('#aidSheetClose');
  assert.deepEqual(await arts(), ['gift', 'tarp']);
  assert.deepEqual(state.errors, []);
  await context.close();
});

test('notifications: counters filter, opening reads one request, and back returns to the same place', async () => {
  const { context, page, state } = await open({ viewport: { width: 360, height: 659 } });
  const day = 864e5, n = Date.now();
  state.requests = Array.from({ length: 12 }, (_, i) => ({ ticketNo: String(500 + i), subject: 'طلب ' + i, requestType: i % 2 ? 'شكوى' : 'استفسار', status: i < 2 ? 'تم الرد' : i < 5 ? 'جديد' : 'تم الحل', staffReply: i < 2 ? 'رد مهم' : '', message: 'نص ' + i, createdAt: n - i * day - 1000, updatedAt: n - i * day, messages: [] }));
  await page.evaluate(() => { readNotifications.clear(); markVisibleNotificationsRead(); });
  await page.evaluate(() => refreshFamilyNotifications());
  const count = id => page.evaluate(x => +document.getElementById(x).textContent, id);
  await page.click('.nav [data-tab="notifications"]');
  await page.waitForFunction(() => document.querySelectorAll('.request-card').length === 12);
  assert.deepEqual([await count('noteAll'), await count('notePending'), await count('noteDone')], [12, 5, 7]);
  const fresh = await count('noteUnread');
  assert.ok(fresh > 0, 'entering the page does not hide what is new');
  assert.equal(await page.textContent('.note-group h3'), 'اليوم');
  await page.click('[data-notice-filter="pending"]');
  assert.equal(await page.locator('.request-card:visible').count(), 5);
  await page.click('[data-notice-filter="all"]');
  await page.fill('#notificationSearch', 'رد مهم');
  assert.equal(await page.locator('.request-card:visible').count(), 2, 'the search reads replies too');
  await page.fill('#notificationSearch', '');
  await page.locator('[data-open-ticket="500"]').click();
  assert.equal(await count('noteUnread'), fresh - 1);
  await page.waitForSelector('.nav', { state: 'hidden' });
  const send = await page.locator('.thread-send').boundingBox();
  assert.ok(send.y + send.height <= 659, 'the reply box is on the screen');
  await page.evaluate(() => window.scrollTo({ top: 99999, behavior: 'instant' }));
  const box = await page.locator('.thread-reply').boundingBox();
  assert.ok(Math.abs(box.y + box.height - 659) <= 2, 'no empty strip under the reply box');
  await page.click('[data-quick-reply]');
  assert.equal(await page.inputValue('#reply-500'), 'شكرًا لكم');
  await page.goBack();
  await page.waitForSelector('.note-hero', { state: 'visible' });
  await page.locator('[data-open-ticket="509"]').scrollIntoViewIfNeeded();
  const y = await page.evaluate(() => scrollY);
  await page.locator('[data-open-ticket="509"]').click();
  await page.waitForSelector('.is-open');
  await page.click('.note-head [data-open-ticket]');
  await page.waitForSelector('.note-hero', { state: 'visible' });
  await page.waitForTimeout(400);
  assert.ok(Math.abs(await page.evaluate(() => scrollY) - y) < 40, 'the list is where it was');
  await page.locator('[data-open-ticket="509"]').click();
  await page.click('[data-follow-up]');
  assert.ok(await page.isVisible('#tab-request'));
  assert.match(await page.inputValue('#subject'), /509/);
  assert.equal(await page.inputValue('#requestType'), 'شكوى');
  assert.deepEqual(state.errors, []);
  await context.close();
});
