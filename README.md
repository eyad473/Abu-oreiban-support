# بوابة الدعم الفني للأهالي — مخيم أبو عريبان

هذا المجلد خاص بواجهة الأهالي فقط، وهو مناسب لمستودع GitHub مستقل وربطه بمشروع Cloudflare Pages مستقل.

## النشر
1. ارفع جميع الملفات الموجودة في هذا المجلد إلى جذر مستودع جديد، مثل `abu-oreiban-support-portal`.
2. أنشئ مشروع Cloudflare Pages واربطه بالمستودع.
3. اجعل مجلد البناء فارغًا (لا يوجد Build command) ومجلد الإخراج هو `/` أو الجذر حسب إعداد Cloudflare Pages.
4. الواجهة تتصل حاليًا بعنوان API: `https://moood.eyad2000515.workers.dev`.

## مهم
لن تعمل قراءة البيانات والتحقق وإرسال الطلبات حتى يتم نشر تحديث الـ Worker المرفق بشكل منفصل على الخادم الصحيح وربطه بقاعدة D1 الحالية. لا ترفع بيانات أسر أو أرقام هويات أو أرقام هواتف إلى هذا المستودع.

## بنية الملفات
```
index.html              الصفحة (الهيكل فقط)
css/base.css            التنسيقات الأساسية للبوابة
css/motion.css          الحركات والانتقالات وشريط التنقل السفلي
css/interactive.css     نموذج الطلب، بطاقة الأسرة، الخط الزمني، الإشعارات
css/dark-theme.css      ألوان الوضع الليلي — مولَّدة آليًا، لا تُعدَّل يدويًا
css/design-system.css   متغيرات التصميم (الألوان، الخطوط، الزوايا) للوضعين
js/app.js               منطق البوابة الأصلي (التحقق، الطلبات، المساعدات…)
js/motion.js            طبقة الحركة
js/interactive.js       الواجهة التفاعلية
js/theme.js             التبديل بين الوضع النهاري والليلي
src/                    الـ Worker: robots.txt و sitemap.xml و noindex والتحويلات (انظر قسم محركات البحث)
about/support/faq/privacy.html  الصفحات العامة، و 404.html صفحة الخطأ
sw.js                   عامل الخدمة: يخزّن ملفات الواجهة والخط للعمل دون إنترنت، ولا يخزّن بيانات الأسر
tools/, tests/          أدوات التطوير والاختبارات — لا تُنشر على الموقع (انظر .assetsignore)
```
لا توجد خطوة بناء: الملفات تُنشر كما هي.

## محركات البحث (SEO) والخصوصية
- الصفحات العامة الوحيدة: `/` و`/about` و`/support` و`/faq` و`/privacy`، وقائمتها في `PUBLIC_PAGES` داخل `src/seo.mjs` (ومنها يُولَّد `sitemap.xml`). عند تعديل صفحة حدّث `lastmod` الخاص بها.
- كل ما عداها (`/api/*`، مسارات الإدارة، الروابط بمعاملات، صفحات الخطأ) يحمل `X-Robots-Tag: noindex`.
- رموز التحقق من Google Search Console و Bing Webmaster: ضعها في `wrangler.toml` (`GOOGLE_SITE_VERIFICATION` و`BING_SITE_VERIFICATION`).
- الرابط المعتمد: `SITE_ORIGIN` في `wrangler.toml`. عند إضافة دومين خاص حدّثه، وضع الرابط القديم في `ALIAS_HOSTS`، وحدّث روابط `canonical` و`og:url` في ملفات HTML.
- IndexNow يعمل تلقائياً بعد كل push على main (`.github/workflows/indexnow.yml`)، أو يدوياً: `npm run indexnow`.
- لا تضع أي بيانات أسر في الصفحات العامة أو الوسوم الوصفية أو `sitemap.xml`.

## التطوير
- بعد أي تعديل على ملفات `css/`، أعد توليد ألوان الوضع الليلي:
  `npm run build:dark` (أو `python3 tools/build-dark-theme.py`)
- **بعد أي تعديل على `css/` أو `js/` شغّل `npm run build`** ثم ارفع ملفات `dist/` معها. الأمر يجمع الملفات ويضغطها، ويحدّث بصمات `?v=` في الصفحات و`VERSION` و`SHELL` في `sw.js` تلقائيًا. عند إضافة ملف جديد أضفه إلى القوائم في `tools/build.mjs`. يفشل CI إذا نسيت هذه الخطوة.
- الاختبارات الآلية تفتح البوابة في متصفح حقيقي مع بيانات وهمية، ولا تتصل بالخادم الفعلي:
  ```
  npm install
  npx playwright install chromium
  npm test
  ```
  تعمل الاختبارات تلقائيًا على GitHub مع كل رفع (`.github/workflows/test.yml`).
