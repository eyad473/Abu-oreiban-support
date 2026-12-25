/* Login errors offer WhatsApp support with a ready message. Mocked API, fictional data. */
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const API = /moood\.eyad2000515\.workers\.dev/;
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript' };
let server, base, browser;
test.before(async () => {
  server = http.createServer((req, res) => {
    const p = decodeURIComponent(req.url.split('?')[0]);
    fs.readFile(path.join(ROOT, p === '/' ? 'index.html' : path.normalize(p)), (err, data) => {
      res.writeHead(err ? 404 : 200, { 'Content-Type': TYPES[path.extname(p === '/' ? '.html' : p)] || (p === '/' ? TYPES['.html'] : 'application/octet-stream') });
      res.end(err ? '' : data);
    });
  }).listen(0);
  base = `http://localhost:${server.address().port}/`;
  browser = await chromium.launch();
});
test.after(async () => { await browser?.close(); server?.close(); });

const QUESTIONS = { ok: true, challengeId: 'c', questions: [{ key: 'q1', label: 'ما سنة ميلاد فرد تجريبي؟' }, { key: 'q2', label: 'كم عدد أفراد الأسرة؟' }] };
async function open(answer, options = {}) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', ...options });
  await context.route(API, route => {
    const p = new URL(route.request().url()).pathname;
    const r = answer[p];
    if (r === 'offline') return route.abort();
    const [status, body] = r || [200, { ok: true, items: [] }];
    return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
  });
  const page = await context.newPage();
  await page.goto(base);
  return { page, context };
}
const lookup = async (page, id = '900000001') => { await page.fill('#familyId', id); await page.click('#lookupBtn'); };
const message = async page => {
  const url = new URL(await page.getAttribute('#loginHelpLink', 'href'));
  assert.equal(url.origin + url.pathname, 'https://wa.me/972567392571');
  const shown = await page.innerText('#loginHelp');
  assert.ok(!/\d{3}/.test(shown) && !shown.includes('تفاصيل المشكلة'), 'neither the number nor the message is shown on the page');
  return url.searchParams.get('text');
};

test('an ID error opens the support card with the on-screen error', async () => {
  const error = 'تعذّر بدء التحقق بهذه البيانات. تأكد من رقم الهوية أو تواصل مع مندوب المنطقة.';
  const { page, context } = await open({ '/support/challenge': [404, { ok: false, error }] });
  assert.equal(await page.isVisible('#loginHelp'), false, 'hidden before any error');
  await lookup(page);
  await page.waitForSelector('#loginHelp:visible');
  const text = await message(page);
  for (const part of ['900000001', 'إدخال رقم الهوية', error]) assert.ok(text.includes(part), part);
  assert.equal(await page.textContent('#lookupMsg'), error);
  await context.close();
});

test('wrong answers: questions and attempts are sent, answers never', async () => {
  const error = 'الإجابات غير صحيحة. راجع البيانات وحاول مجددًا.';
  const { page, context } = await open({ '/support/challenge': [200, QUESTIONS], '/support/verify': [403, { ok: false, error }] });
  await lookup(page);
  await page.fill('#q1', '1987'); await page.fill('#q2', '7654');
  for (const n of [1, 2]) {
    await page.click('#verifyBtn');
    await page.waitForFunction(n => decodeURIComponent(document.getElementById('loginHelpLink').href).includes('غير الصحيحة: ' + n) && !document.getElementById('loginHelp').hidden, n);
  }
  const text = await message(page);
  for (const part of [error, QUESTIONS.questions[0].label, QUESTIONS.questions[1].label, 'أسئلة التحقق']) assert.ok(text.includes(part), part);
  assert.ok(!text.includes('1987') && !text.includes('7654'), 'answers must not be in the message');
  await page.click('#restartBtn');
  assert.equal(await page.isVisible('#loginHelp'), false, 'going back clears the card');
  await context.close();
});

test('no connection: Arabic text on screen and in the message', async () => {
  const { page, context } = await open({ '/support/challenge': 'offline' });
  await lookup(page);
  await page.waitForSelector('#loginHelp:visible');
  assert.match(await page.textContent('#lookupMsg'), /تعذر الاتصال بالخادم/);
  assert.ok(!/fetch/i.test(await message(page)));
  await context.close();
});

test('failure while loading the family after correct answers names that stage', async () => {
  const { page, context } = await open({ '/support/challenge': [200, QUESTIONS], '/support/verify': [200, { ok: true, sessionToken: 's' }], '/support/lookup': [500, { ok: false }] });
  await lookup(page);
  await page.fill('#q1', '1987'); await page.fill('#q2', '2'); await page.click('#verifyBtn');
  await page.waitForSelector('#loginHelp:visible');
  assert.ok((await message(page)).includes('بعد نجاح التحقق'));
  await context.close();
});

test('the link opens WhatsApp in a new tab', async () => {
  const { page, context } = await open({ '/support/challenge': [404, { ok: false, error: 'خطأ' }] });
  await context.route(/wa\.me/, r => r.fulfill({ status: 200, body: 'wa' }));
  await lookup(page);
  const [popup] = await Promise.all([context.waitForEvent('page'), page.click('#loginHelpLink svg')]);
  assert.match(popup.url(), /^https:\/\/wa\.me\/972567392571\?text=/);
  await context.close();
});

test('expired questions return to the ID step with the reason and support card', async () => {
  const error = 'انتهت صلاحية الأسئلة. ابدأ من جديد.';
  const { page, context } = await open({ '/support/challenge': [200, QUESTIONS], '/support/verify': [410, { ok: false, error }] });
  await lookup(page);
  await page.fill('#q1', '1987'); await page.fill('#q2', '5');
  await page.click('#verifyBtn');
  await page.waitForSelector('#lookupForm:visible');
  assert.equal(await page.textContent('#gateStep'), 'الخطوة 1 من 2');
  assert.ok(await page.isVisible('#lookupMsg'));
  assert.equal(await page.textContent('#lookupMsg'), error);
  assert.ok(await page.isVisible('#loginHelp'));
  await context.close();
});

test('login scene: a star per digit, Arabic digits accepted, the tent lights with each answer', async () => {
  const { page, context } = await open({ '/support/challenge': [200, QUESTIONS] });
  const state = () => page.evaluate(() => ({ stars: document.querySelectorAll('#gateStars .on').length, lit: Number(document.getElementById('portalGate').style.getPropertyValue('--lit')), id: document.getElementById('familyId').value }));
  await page.locator('#familyId').pressSequentially('٩٠٠٠');
  assert.deepEqual([(await state()).id, (await state()).stars], ['9000', 4]);
  await page.locator('#familyId').pressSequentially('٠٠٠٠١');
  assert.deepEqual([(await state()).id, (await state()).stars], ['900000001', 9]);
  await page.click('#lookupBtn');
  await page.waitForSelector('#q1');
  const before = (await state()).lit;
  await page.fill('#q1', '٢٠١٠');
  assert.equal(await page.inputValue('#q1'), '2010');
  await page.fill('#q2', '5');
  assert.ok(before < 1 && (await state()).lit === 1);
  await page.click('#restartBtn');
  assert.ok((await state()).lit < before);
  await context.close();
});

test('questions: an incomplete answer costs no attempt, pasted dates and phones are reduced, focus moves on', async () => {
  let sent = 0;
  const questions = [{ key: 'a0', label: 'ما سنة ميلاد مريم (زوجة) المسجّلة في الكشف؟', kind: 'year' }, { key: 'a1', label: 'ما آخر أربعة أرقام من رقم الجوال المسجّل للأسرة؟', kind: 'last4' }];
  const { page, context } = await open({ '/support/challenge': [200, { ok: true, challengeId: 'c', questions }], '/support/verify': [403, { ok: false, error: 'إجابة واحدة على الأقل غير صحيحة.' }] });
  page.on('request', r => { if (r.url().endsWith('/support/verify') && r.method() === 'POST') sent++; });
  await lookup(page);
  await page.waitForSelector('#a0');
  await page.locator('#a0').pressSequentially('19');
  await page.click('#verifyBtn');
  assert.match(await page.textContent('.question.is-invalid .field-error'), /4 أرقام/);
  assert.equal(sent, 0);
  await page.locator('#a0').pressSequentially('85');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'a1', 'moves to the next question');
  await page.fill('#a0', '1985-05-20');
  assert.equal(await page.inputValue('#a0'), '1985');
  await page.fill('#a1', '0599123456');
  assert.equal(await page.inputValue('#a1'), '3456');
  assert.equal(await page.locator('.question.filled').count(), 2);
  await page.click('#verifyBtn');
  await page.waitForSelector('#loginHelp:visible');
  assert.equal(sent, 1);
  await context.close();
});

test('questions: the member count has plus and minus buttons', async () => {
  const { page, context } = await open({ '/support/challenge': [200, QUESTIONS] });
  await lookup(page);
  await page.waitForSelector('#q2');
  for (let i = 0; i < 3; i++) await page.click('[data-count="1"]');
  await page.click('[data-count="-1"]');
  assert.equal(await page.inputValue('#q2'), '2');
  await context.close();
});
