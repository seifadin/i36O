// Guard for the shared values (ARCHITECTURE.md §8): sizes, spacing, corners, lines, shadows,
// speeds and colours come from the theme (--i360-…), never written into a page. What may stay fixed
// is listed below, each with its reason; a new fixed value fails here. To pass: use a theme value,
// or — only for a component's own size — add it to the list with why.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { stringsOf, exceptions } from './helpers.js';

const HUB = join(import.meta.dirname, '..');
const ROOT = join(HUB, '..');
const read = (p) => readFileSync(p, 'utf8');

// Fixed rem/px values allowed per file: component sizes, not shared values. Every page source and
// stylesheet is checked (STYLED, below), listed here or not: a new one starts with nothing allowed.
const ALLOWED = exceptions(import.meta.url, 'ALLOWED', {
  'src/page-chrome.css': {
    '2rem': [true, 'a toolbar button\'s height'],
    '1.85rem': [true, 'a button\'s narrowest width at the dense step'],
    '1.6rem': [true, 'a button\'s narrowest width at the densest step; a book page\'s ribbon height'],
    '0.9rem': [true, 'the option tick box; a book page\'s ribbon width'],
    '0.7rem': [true, 'the tick inside it'],
    '0px': [true, 'no status-bar inset for the bottom bar'],
    '1px': [true, 'the screen-reader-only box (.sr-only)'],
    '3rem': [true, 'a progress bar\'s narrowest; a book page\'s side margin at most (clamp)'],
    '1.5rem': [true, 'a book page\'s margins (clamp)'], '3.5rem': [true, 'a book page\'s top margin at most (clamp)'],
    '1.25rem': [true, 'a book page\'s side margin at least (clamp)'], '1rem': [true, 'a book page\'s bottom margin at least (clamp)']
  },
  'theme/site/botpress.css': {},
  'src/reader.src.html': {
    '15rem': [true, 'the narrowest page'], '14rem': [true, 'the title\'s widest'],
    '3.4rem': [true, 'page box width'], '5.5rem': [true, 'volume menu widest'], '2rem': [true, 'menu rows and small button heights'],
    '2.8rem': [true, 'page box when folded'], '2.4rem': [true, 'page box when dense'],
    '3.6rem': [true, 'volume menu when dense'], '22rem': [true, 'empty-state text and search results height'],
    '1.5rem': [true, 'the search pop-up\'s room at the screen\'s sides'],
    '8rem': [true, 'figure label narrowest'],
    '26rem': [true, 'search pop-up width'], '20rem': [true, 'side panel width']
  },
  'src/cse.src.html': { '1.5rem': [true, 'status line height (one line)'], '14rem': [true, 'science list narrowest'] },
  'src/quran.src.html': { '48rem': [true, 'tanzil\'s banner at most its own width (768 px)'] },
  'src/day.src.html': { '11rem': [true, 'language list narrowest'], '12rem': [true, 'the qibla dial'] }
});

// Every file whose styles are checked, found, not listed: the page sources (src/*.src.html), every
// stylesheet of the hub and the app — but theme.css, where the values are set.
const filesIn = (dir, test) => readdirSync(join(HUB, dir), { recursive: true }).filter((f) => test.test(f) && !f.includes('fonts/')).map((f) => join(dir, f));
const STYLED = [...filesIn('src', /\.src\.html$|\.css$/), ...filesIn('theme/site', /\.css$/).filter((f) => !f.endsWith('theme.css')),
  ...filesIn('../src', /\.css$/)].sort();

// Drop comments, print styles (they keep black on white for paper), and the light values built
// into var(--i360-…, value) for when theme.css hasn't arrived.
function plain(css) {
  css = css.replace(/\/\*[\s\S]*?\*\//g, '');
  for (let i = css.indexOf('@media print'); i !== -1; i = css.indexOf('@media print')) {
    let depth = 0, j = css.indexOf('{', i);
    for (; j < css.length; j++) { if (css[j] === '{') depth++; else if (css[j] === '}' && --depth === 0) break; }
    css = css.slice(0, i) + css.slice(j + 1);
  }
  return css.replace(/var\(--i360-[a-z0-9-]+,\s*((?:[^()]|\([^()]*\))+)\)/g, 'var()');
}
const styles = (file) => {
  const t = read(join(HUB, file));
  return plain(file.endsWith('.html') ? [...t.matchAll(/<style>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join('\n') : t);
};

// What a fixed value looks like: a colour, a rem/px size, a transition's own time.
const COLOUR = /#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/g;
const SIZE = /(?<![\w.-])\d*\.?\d+(?:rem|px)\b/g;
const SPEED = /transition[^;{}]*\b\d*\.?\d+m?s\b/g;

test('the checks see a planted value, and not a theme one or its built-in fallback', () => {
  const css = plain('.a { color: #fff; margin: 3px 1.5rem; transition: opacity 0.2s; } /* #000 4px */');
  assert.deepEqual([css.match(COLOUR), css.match(SIZE), css.match(SPEED)].map((m) => (m || []).length), [1, 2, 1]);
  const named = plain('.a { color: var(--i360-text, #0010CF); margin: var(--i360-space-sm, 0.5rem); transition: opacity var(--i360-speed); }');
  assert.deepEqual([named.match(COLOUR), named.match(SIZE), named.match(SPEED)], [null, null, null]);
});

test('every page and stylesheet is checked, and every listed one exists', () => {
  assert.ok(STYLED.length >= 7, `the styled files are found (${STYLED.join(', ')})`);
  assert.deepEqual(ALLOWED.scopes().filter((f) => !STYLED.includes(f)), [], 'listed in ALLOWED but not a styled file');
});

test('no fixed colours in the pages or any stylesheet', () => {
  for (const file of STYLED) {
    const found = styles(file).match(COLOUR) || [];
    assert.deepEqual(found, [], `${file}: use a theme colour (--i360-…)`);
  }
});

test('no fixed sizes but the listed component sizes', () => {
  for (const file of STYLED) {
    const found = [...new Set(styles(file).match(SIZE) || [])];
    ALLOWED.check(found, { scope: file, unlisted: `${file}: use a theme value, or list a component size in test/no-hardcoded.test.js`, unused: `${file}: no longer used — remove from the list` });
  }
  // Planted: a size not listed for its file fails, and so does a listed one the file no longer has.
  assert.throws(() => ALLOWED.check(['1.5rem', '14rem', '9rem'], { scope: 'src/cse.src.html', unlisted: 'planted' }), /planted/);
  assert.deepEqual(ALLOWED.unlisted(['1.5rem', '14rem', '9rem'], 'src/cse.src.html'), ['9rem']);
  assert.deepEqual(ALLOWED.unused(['1.5rem'], 'src/cse.src.html'), ['14rem']);
  assert.deepEqual(ALLOWED.unlisted(['1px'], 'src/new.css'), ['1px'], 'a file not listed has nothing allowed');
});

test('transitions use the theme\'s speeds', () => {
  for (const file of STYLED) {
    const found = styles(file).match(SPEED) || [];
    assert.deepEqual(found, [], `${file}: use --i360-speed / --i360-speed-quick`);
  }
});

test('the Tailwind configs offer only theme values', () => {
  const day = read(join(HUB, 'src/day.tailwind.js')).replace(/\/\/.*$/gm, '');
  assert.deepEqual(day.match(/['"`]\s*-?\d*\.?\d+(?:rem|px|em)|#[0-9a-fA-F]{3,8}\b|rgba?\(/g) || [], [], 'src/day.tailwind.js: v(\'…\') only');
  const app = plain(read(join(ROOT, 'tailwind.config.ts')).replace(/\/\/.*$/gm, ''));
  assert.deepEqual(app.match(/\d*\.?\d+(?:rem|px)\b|#[0-9a-fA-F]{3,8}\b|rgba?\(/g) || [], [], 'tailwind.config.ts: var(--i360-…, light value) only');
});

test('fixed sizes in class names are only the listed ones', () => {
  const ALLOWED_CLASSES = exceptions(import.meta.url, 'ALLOWED_CLASSES', {
    '-top-[9999px]': [true, 'off-screen measuring copies of the title (Home)'],
    '-left-[9999px]': [true, 'off-screen measuring copies of the title (Home)'],
    'h-[1.33em]': [true, 'the logo, relative to the title'], 'w-[1.33em]': [true, 'the logo, relative to the title']
  });
  // Every file that writes classes, found, not listed: the app's sources (not its tests), the page
  // sources and the page scripts.
  const files = [...filesIn('../src', /\.tsx?$/).filter((f) => !/\.test\.tsx?$/.test(f)), ...filesIn('src', /\.src\.html$|\.js$/)].map((f) => join(HUB, f));
  assert.ok(files.length >= 40, `the files are found (${files.length})`);
  const used = new Set();
  for (const f of files) {
    const all = (read(f).match(/[\w-]+-\[[^\]\s]*\]/g) || []).filter((c) => /\d(?:rem|px|em)\b|#[0-9a-fA-F]{3}|\b(?:rgb|hsl)a?\(/.test(plain(c)));
    all.forEach((c) => used.add(c));
    assert.deepEqual(ALLOWED_CLASSES.unlisted(all), [], `${f}: a theme value, or list it here`);
  }
  assert.deepEqual(ALLOWED_CLASSES.unused([...used]), [], 'no longer used — remove from the list');
  // Planted: an unlisted class fails, a listed one no longer written fails.
  assert.deepEqual(ALLOWED_CLASSES.unlisted(['h-[1.33em]', 'mt-[3px]']), ['mt-[3px]']);
  assert.deepEqual(ALLOWED_CLASSES.unused(['h-[1.33em]', 'w-[1.33em]', '-top-[9999px]']), ['-left-[9999px]']);
});

// The pages write values only through the stylesheets: no inline style="…" in a page source, and no page
// script or builder writes a fixed size or colour (a theme value's built-in fallback aside; Tailwind's
// own [...] classes are checked above). Computed values (`${w}px`) are theirs to write.
const SCRIPT_FIXED = /(?<![\w.-])\d*\.?\d+(?:rem|px)\b|#[0-9a-fA-F]{3,8}\b|\b(?:rgb|hsl)a?\(/g;
const fixedIn = (strings) => strings.flatMap((s) => s.replace(/var\(--i360-[a-z0-9-]+,\s*(?:[^()]|\([^()]*\))+\)/g, 'var()').replace(/[\w-]+-\[[^\]\s]*\]/g, '').match(SCRIPT_FIXED) || []);
const inlineStyles = (html) => html.replace(/<(style|script)\b[^>]*>[\s\S]*?<\/\1>/g, '').replace(/<!--[\s\S]*?-->/g, '').match(/<[a-z][^>]*\sstyle="[^"]*"/g) || [];

test('no inline style in a page source, no fixed value in a page script or builder', () => {
  for (const f of filesIn('src', /\.src\.html$/)) assert.deepEqual(inlineStyles(read(join(HUB, f))), [], `${f}: a class with its rule in the page's <style>`);
  const scripts = filesIn('src', /\.js$/);
  assert.ok(scripts.length >= 20, `the scripts are found (${scripts.length})`);
  for (const f of scripts) assert.deepEqual(fixedIn(stringsOf(read(join(HUB, f)))), [], `${f}: use a theme value (--i360-…)`);
});

test('the inline-style and script checks see a planted value', () => {
  assert.equal(inlineStyles('<div style="color:red"></div><!-- <p style="x"> --><script>"<b style=1>"</script>').length, 1);
  assert.deepEqual(fixedIn(stringsOf("el.style.top = '12px'; a = `1px solid #000`; b = 'var(--i360-x, 2px)'; c = `${w}px`; d = 'mt-[3px]';")), ['12px', '1px', '#000']);
});
