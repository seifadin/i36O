import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import { mixOklab, check, fallbackCss, themeBlocks, THEME_CSS } from '../theme/fallbacks.js';

const SITE = path.join(import.meta.dirname, '..', 'theme', 'site');
const css = fs.readFileSync(THEME_CSS, 'utf8');

test('OKLab mixing matches CSS color-mix', () => {
  assert.equal(mixOklab('#FAF7F2', 'black', 5), '#EAE7E2');   // the first frame value (2026-10-17)
  assert.equal(mixOklab('#FAF7F2', 'black', 2.5), '#F2EFEA');  // the frame now (Seif, 2026-10-17)
  assert.equal(mixOklab('#ffffff', 'black', 0), '#FFFFFF');
  assert.equal(mixOklab('#123456', '#123456', 50), '#123456');
  assert.equal(mixOklab('#000', 'white', 100), '#FFFFFF');
  assert.throws(() => mixOklab('rgb(1,2,3)', 'black', 5), /Not a colour/);
});

test('theme.css: every plain-colour fallback is up to date', () => {
  const { results } = check(css);
  assert.ok(results.length >= 1);
  for (const r of results) assert.ok(r.ok, `${r.selector} ${r.name}: ${r.actual}, should be ${r.expected} — run node theme/fallbacks.js --write`);
});

// The values set once, in the light block: fonts, sizes, spacing, shapes, motion, layers (ARCHITECTURE.md §4).
const SET_ONCE = /^--i360-(font|toolbar-h$|text-size|line-height|line-width|bar-width|space-|gap$|cell-padding$|radius-|toolbar-shadow$|popup-shadow$|icon-size|content-width$|disabled-opacity$|speed|layer-)/;

test('theme.css: light, sepia and dark set the same colours', () => {
  const blocks = themeBlocks(css);
  const by = Object.fromEntries(blocks.map(b => [b.selector, b.vars]));
  const light = by[':root, [data-theme="light"]'];
  assert.ok(light && by['[data-theme="sepia"]'] && by['[data-theme="dark"]']);
  // Set once, for every theme (in the light block, which is also :root): the fonts and the sizes.
  const colours = Object.keys(light).filter(k => !SET_ONCE.test(k));
  for (const sel of ['[data-theme="sepia"]', '[data-theme="dark"]']) {
    assert.deepEqual(Object.keys(by[sel]).sort(), colours.slice().sort(), sel);
  }
  for (const b of blocks) for (const k of Object.keys(b.vars)) assert.match(k, /^--i360-/);
  // …and only there: sepia and dark never redefine a size.
  for (const sel of ['[data-theme="sepia"]', '[data-theme="dark"]']) {
    for (const k of Object.keys(by[sel])) assert.ok(!SET_ONCE.test(k), `${sel} sets ${k}, which is set once`);
  }
  // The set-once values are there, each once.
  for (const k of ['--i360-text-size', '--i360-text-size-xl', '--i360-line-height', '--i360-space-md', '--i360-gap', '--i360-radius-lg', '--i360-line-width', '--i360-toolbar-shadow', '--i360-icon-size', '--i360-content-width', '--i360-speed', '--i360-layer-dialog']) {
    assert.ok(k in light, `${k} missing from the light block`);
  }
});

test('a derived colour is set for its own theme only (never for every theme through a bare :root)', () => {
  const supports = /@supports[^{]*\{([\s\S]*?\})\s*\}/.exec(css)[1];
  for (const r of supports.matchAll(/([^{}]+)\{/g)) {
    for (const sel of r[1].split(',').map(x => x.trim())) {
      assert.ok(/data-theme/.test(sel), `"${sel}" matches every theme: it would replace sepia's and dark's own values`);
    }
  }
});

test('the fallback is variables only, with plain colours', () => {
  const fb = fallbackCss(css);
  assert.doesNotMatch(fb, /color-mix|@font-face|@supports|url\(/);
  assert.match(fb, /--i360-frame: #F2EFEA;/);
  assert.match(fb, /\[data-theme="dark"\] \{\n {2}color-scheme: dark;/);
});

test('fonts: every file theme.css names is there, in a versioned folder, with its licence', () => {
  const urls = [...css.matchAll(/url\(([^)]+)\)/g)].map(m => m[1].replace(/['"]/g, ''));
  assert.equal(urls.length, 8);
  const folders = new Set();
  for (const u of urls) {
    const m = /^fonts\/(amiri|amiri-quran)\/(\d+\.\d+\.\d+)\/[\w-]+\.woff2$/.exec(u);
    assert.ok(m, `${u}: fonts/<font>/<version>/ (cached for a year, so a new version needs a new folder)`);
    assert.ok(fs.existsSync(path.join(SITE, u)), u);
    folders.add(`fonts/${m[1]}/${m[2]}`);
  }
  assert.equal(folders.size, 2);
  for (const d of folders) {
    assert.match(fs.readFileSync(path.join(SITE, d, 'OFL.txt'), 'utf8'), /SIL Open Font License, Version 1\.1/);
  }
  assert.doesNotMatch(css, /KFGQPC/);
  // block, not swap: no reflow when Amiri arrives (ARCHITECTURE.md §3)
  const faces = css.match(/@font-face \{[^}]*\}/g);
  assert.equal(faces.length, 8);
  for (const f of faces) assert.match(f, /font-display: block;/);
});

test('_headers: CORS everywhere, theme files never cached stale, fonts immutable', () => {
  const h = fs.readFileSync(path.join(SITE, '_headers'), 'utf8');
  const rules = {};
  let cur;
  for (const line of h.split('\n')) {
    if (/^\S/.test(line) && !line.startsWith('#')) rules[cur = line.trim()] = [];
    else if (cur && line.trim() && !line.trim().startsWith('#')) rules[cur].push(line.trim());
  }
  assert.ok(rules['/*'].includes('Access-Control-Allow-Origin: *'));
  assert.ok(rules['/theme.css'].includes('Cache-Control: no-cache'));
  assert.ok(rules['/theme-loader.js'].includes('Cache-Control: no-cache'));
  assert.ok(rules['/net.js'].includes('Cache-Control: no-cache'));      // the loader imports it
  assert.ok(rules['/digits.js'].includes('Cache-Control: no-cache'));   // and this
  assert.ok(rules['/storage.js'].includes('Cache-Control: no-cache'));  // and this
  assert.ok(rules['/botpress.css'].includes('Cache-Control: no-cache'));
  assert.ok(rules['/fonts/*'].includes('Cache-Control: public, max-age=31536000, immutable'));
  const cc = Object.values(rules).filter(r => r.some(l => l.startsWith('Cache-Control')));
  assert.equal(cc.length, 7, 'Cache-Control set by one rule per path');
});

test('the theme site serves the real net.js, digits.js and storage.js: links to src/, which the loader imports', () => {
  for (const name of ['net.js', 'digits.js', 'storage.js']) {
    const link = path.join(import.meta.dirname, `../theme/site/${name}`);
    assert.ok(fs.lstatSync(link).isSymbolicLink(), `theme/site/${name} must be a symlink, not a copy`);
    assert.equal(fs.realpathSync(link), fs.realpathSync(path.join(import.meta.dirname, `../src/${name}`)));
  }
});

test('early.js and theme-loader.js agree on storage keys and themes', () => {
  const early = fs.readFileSync(path.join(import.meta.dirname, '..', 'theme', 'early.js'), 'utf8');
  const loader = fs.readFileSync(path.join(SITE, 'theme-loader.js'), 'utf8');
  const themes = /THEMES = (\[[^\]]+\])/.exec(loader)[1];
  assert.ok(early.includes(themes.replace(/^\[|\]$/g, '')), 'same themes, same order');
  assert.ok(loader.includes("CHOICE_KEY = 'i360.theme'") && early.includes("'i360.theme'"));
  assert.ok(loader.includes("CACHE_KEY = 'i360.theme.css'") && early.includes("'i360.theme.css'"));
  assert.ok(loader.includes("STYLE_ID = 'i360-theme'") && early.includes("'i360-theme'"));
});

test('a changed background makes its fallback stale, and --write fixes only that line', () => {
  const edited = css.replace('--i360-bg: #FAF7F2;', '--i360-bg: #FFFFFF;');
  const { results, fixed } = check(edited);
  assert.equal(results[0].ok, false);
  assert.equal(results[0].expected, mixOklab('#FFFFFF', 'black', 2.5));
  assert.equal(fixed.length, edited.length);
  assert.equal(fixed, edited.replace('--i360-frame: #F2EFEA;', `--i360-frame: ${results[0].expected};`));
  assert.ok(check(fixed).results.every(r => r.ok));
});

test('numerals: any digits to 0123, ٠١٢٣ or ۰۱۲۳; the cycle order; the built-in loader offers it', async () => {
  const store = {};
  globalThis.document = { documentElement: { getAttribute: () => null } };
  globalThis.window = { matchMedia: null };
  globalThis.localStorage = { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } };
  const m = await import(path.join(SITE, 'theme-loader.js'));
  assert.equal(m.toNumerals('ص 12، ٣٤، ۵۶ — 7:89', 'western'), 'ص 12، 34، 56 — 7:89');
  assert.equal(m.toNumerals('ص 12، ٣٤، ۵۶', 'arabic'), 'ص ١٢، ٣٤، ٥٦');
  assert.equal(m.toNumerals('ص 12، ٣٤، ۵۶', 'persian'), 'ص ۱۲، ۳۴، ۵۶');
  assert.deepEqual(m.NUMERALS, ['western', 'arabic', 'persian']);
  assert.equal(m.getNumerals(), 'western');
  const seen = [];
  m.onNumeralsChange(({ numerals }) => seen.push(numerals));
  m.cycleNumerals(); m.cycleNumerals(); m.cycleNumerals();
  assert.deepEqual(seen, ['arabic', 'persian', 'western']);
  assert.equal(store['i360.numerals'], '"western"');   // saved as JSON, like every i360 setting
  const built = fs.readFileSync(path.join(import.meta.dirname, '..', '..', 'public', 'md', 'index.html'), 'utf8');
  for (const k of ['getNumerals', 'setNumerals', 'cycleNumerals', 'onNumeralsChange', 'toNumerals']) assert.ok(built.includes(k), k);
});

// src/page-chrome.css builds the light values in as fallbacks (var(--i360-…, #hex)) for the app's first
// launch, before theme.css arrives: they must stay the theme's own light values.
test('page-chrome.css: its built-in fallbacks are the theme\'s light values', () => {
  const chrome = fs.readFileSync(path.join(import.meta.dirname, '..', 'src', 'page-chrome.css'), 'utf8');
  const light = themeBlocks(css).find((b) => b.selector === ':root, [data-theme="light"]').vars;
  // A fallback may hold one level of brackets itself (clamp(…), rgba(…)).
  const fallbacks = [...chrome.matchAll(/var\((--i360-[a-z0-9-]+),\s*((?:[^()]|\([^()]*\))+)\)/g)];
  assert.ok(fallbacks.length >= 5);
  for (const [, name, value] of fallbacks) {
    assert.ok(name in light, `${name} is not in theme.css`);
    assert.equal(value.trim().toLowerCase(), light[name].trim().toLowerCase(), `${name}: ${value} in page-chrome.css, ${light[name]} in theme.css`);
  }
});

// early.js runs first on every page and in the app: it removes any i360 value that isn't JSON (plain
// text from older versions), leaves JSON and other code's keys alone, then shows the saved theme.
test('early.js: i360 values that are not JSON are removed before anything reads them; the theme is read as JSON', () => {
  const early = fs.readFileSync(path.join(import.meta.dirname, '..', 'theme', 'early.js'), 'utf8');
  const run = (saved) => {
    const store = { ...saved }, attrs = {};
    const localStorage = {
      get length() { return Object.keys(store).length; },
      key: (i) => Object.keys(store)[i] ?? null,
      getItem: (k) => (k in store ? store[k] : null),
      removeItem: (k) => { delete store[k]; }
    };
    const el = () => ({ style: {}, appendChild() {} });
    const document = {
      documentElement: { getAttribute: () => null, setAttribute: (k, v) => { attrs[k] = v; } },
      head: { appendChild() {} }, createElement: () => ({ ...el(), noModule: false }), body: null, addEventListener() {}
    };
    const window = { matchMedia: () => ({ matches: false }), structuredClone() {} };
    new Function('localStorage', 'document', 'window', early)(localStorage, document, window);
    return { store, theme: attrs['data-theme'] };
  };
  const { store, theme } = run({
    'i360.theme': 'dark', 'i360.numerals': 'arabic', 'i360Version': '0.14.0', 'i360FeedbackMailto': 'mailto:a@example.org',
    'i360Edition': '12', 'i360Privacy': '1', 'i360CacheSciences': '[{"id":1}]', 'i360reader.pos': '{"p":3}',
    'otakit_override_channel': 'beta', 'th-v8': '"dark"'
  });
  assert.deepEqual(Object.keys(store).sort(), ['i360CacheSciences', 'i360Edition', 'i360Privacy', 'i360reader.pos', 'otakit_override_channel', 'th-v8']);
  assert.equal(theme, 'light');                                   // the plain 'dark' was removed: the system theme
  assert.equal(run({ 'i360.theme': '"sepia"' }).theme, 'sepia');   // JSON: shown before the first paint
});
