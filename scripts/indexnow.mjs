#!/usr/bin/env node
/*
 * يرسل روابط الصفحات العامة إلى IndexNow (Bing و Yandex و Seznam و Naver وغيرها) مجاناً.
 * يعمل تلقائياً من GitHub Actions بعد كل push على main (انظر .github/workflows/indexnow.yml)،
 * ويمكن تشغيله يدوياً:  node scripts/indexnow.mjs
 *
 * المفتاح ليس سراً: يجب أن يكون منشوراً في الملف /<KEY>.txt على الموقع نفسه.
 */
import { PUBLIC_PAGES, DEFAULT_ORIGIN } from '../src/seo.mjs';

const KEY = 'f3584752e4feded1a36ec6aab10ab44c';
const ORIGIN = (process.env.SITE_ORIGIN || DEFAULT_ORIGIN).replace(/\/+$/, '');
const host = new URL(ORIGIN).host;
const urlList = PUBLIC_PAGES.map(p => ORIGIN + p.path);
const sleep = ms => new Promise(r => setTimeout(r, ms));

// انتظر حتى يصبح ملف المفتاح منشوراً (بعد اكتمال النشر على Cloudflare).
let ready = false;
for (let i = 0; i < 12 && !ready; i++) {
  try {
    const r = await fetch(`${ORIGIN}/${KEY}.txt`, { cache: 'no-store' });
    ready = r.ok && (await r.text()).trim() === KEY;
  } catch {}
  if (!ready) { console.log('Waiting for the key file to be published…'); await sleep(15000); }
}
if (!ready) { console.error(`Key file ${ORIGIN}/${KEY}.txt is not reachable; nothing submitted.`); process.exit(1); }

const res = await fetch('https://api.indexnow.org/indexnow', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json; charset=utf-8' },
  body: JSON.stringify({ host, key: KEY, keyLocation: `${ORIGIN}/${KEY}.txt`, urlList }),
});
console.log(`IndexNow: HTTP ${res.status} for ${urlList.length} URLs`);
urlList.forEach(u => console.log('  ' + u));
// 200 = تم الاستلام، 202 = تم الاستلام وجارٍ التحقق من المفتاح.
if (res.status !== 200 && res.status !== 202) { console.error(await res.text()); process.exit(1); }
