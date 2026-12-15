/*
 * Builds the minified files the pages load (npm run build), after `npm run build:dark`.
 *
 *   dist/portal.css  fonts + base + motion + interactive + dark-theme + design-system (in that order)
 *   dist/pages.css   fonts + design-system + pages   (about, support, faq, privacy, 404)
 *   dist/*.js        each script minified on its own (they share globals, so they stay separate)
 *
 * Every page references dist files with ?v=<content hash>: browsers keep them for a year and
 * fetch again only when the content changes. sw.js gets the same list and a new cache name.
 * Edit the files in css/ and js/, never dist/. CI fails when dist/ is not what this produces.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { transform } from 'esbuild';

const root = new URL('..', import.meta.url).pathname;
const read = f => readFileSync(root + f, 'utf8');
const hash = s => createHash('sha256').update(s).digest('hex').slice(0, 10);
mkdirSync(root + 'dist', { recursive: true });

const bundles = {
  'dist/portal.css': ['css/fonts.css', 'css/base.css', 'css/motion.css', 'css/interactive.css', 'css/dark-theme.css', 'css/design-system.css', 'css/portal-plus.css'],
  'dist/pages.css': ['css/fonts.css', 'css/design-system.css', 'css/pages.css'],
};
const scripts = ['js/offline-vault.js', 'js/app.js', 'js/motion.js', 'js/interactive.js', 'js/portal-plus.js', 'js/theme.js'];
const versions = {};

for (const [out, files] of Object.entries(bundles)) {
  const src = files.map(read).join('\n');
  const { code } = await transform(src, { loader: 'css', minify: true, target: ['chrome90', 'safari14', 'firefox90'], legalComments: 'none', charset: 'utf8' });
  writeFileSync(root + out, code);
  versions[out] = hash(code);
}
for (const file of scripts) {
  const out = 'dist/' + file.slice(3).replace(/\.js$/, '.min.js');
  const { code } = await transform(read(file), { loader: 'js', minify: true, target: 'es2022', legalComments: 'none', charset: 'utf8' });
  writeFileSync(root + out, code);
  versions[out] = hash(code);
}

// Point every page at the current versions.
const pages = ['index.html', 'about.html', 'support.html', 'faq.html', 'privacy.html', '404.html'];
for (const page of pages) {
  let html = read(page);
  for (const [file, v] of Object.entries(versions)) {
    html = html.replace(new RegExp('/' + file.replace(/[.]/g, '\\.') + '(\\?v=[a-f0-9]+)?', 'g'), `/${file}?v=${v}`);
  }
  writeFileSync(root + page, html);
}

// Service worker: the files of the app shell and a cache name that changes with them.
let sw = read('sw.js');
const shell = ['/', '/manifest.webmanifest', '/dist/portal.css', ...scripts.map(f => '/dist/' + f.slice(3).replace(/\.js$/, '.min.js')),
  '/fonts/ibm-plex-sans-arabic-arabic-400.woff2', '/fonts/ibm-plex-sans-arabic-arabic-500.woff2',
  '/fonts/ibm-plex-sans-arabic-arabic-700.woff2'];
const swVersion = hash(JSON.stringify(versions));
sw = sw.replace(/const VERSION='[^']*';/, `const VERSION='build-${swVersion}';`)
  .replace(/const SHELL=\[[^\]]*\];/, `const SHELL=${JSON.stringify(shell)};`)
  .replace(/const ASSET_VERSIONS=\{[^}]*\};/, `const ASSET_VERSIONS=${JSON.stringify(Object.fromEntries(Object.entries(versions).map(([k, v]) => ['/' + k, v])))};`);
writeFileSync(root + 'sw.js', sw);

for (const [f, v] of Object.entries(versions)) console.log(f.padEnd(24), v, readFileSync(root + f).length, 'bytes');
