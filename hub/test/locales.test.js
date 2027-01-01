// The words (src/locales.js): every language of a page has the same ones, in the same shape, and no page,
// script or shared module writes interface text itself (the app's own files: src/lib/appText.test.ts).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import * as LOCALES from '../src/locales.js';
import { markupOf, stringsOf, withoutParts } from './helpers.js';

const SRC = join(import.meta.dirname, '../src');
const PAGES = ['APP', 'CSE', 'QURAN', 'READER', 'DAY'];

// Each word's shape: its path, its kind, what a function takes, a list's length, a text's {places}.
function shape(words, path = '') {
  return Object.keys(words).sort().flatMap((key) => {
    const v = words[key], at = path + key;
    if (Array.isArray(v)) return [`${at}: list of ${v.length}`];
    if (v && typeof v === 'object') return shape(v, `${at}.`);
    if (typeof v === 'function') return [`${at}: function of ${v.length}`];
    assert.ok(typeof v === 'string' && v.trim(), `${at} has no text`);
    return [`${at}: text ${[...new Set(v.match(/\{\w+\}/g))].sort().join(' ')}`.trim()];
  });
}

test('every language of a page has the same words, in the same shape', () => {
  for (const page of PAGES) {
    const [first, ...others] = Object.keys(LOCALES[page]);
    for (const lang of others) assert.deepEqual(shape(LOCALES[page][lang]), shape(LOCALES[page][first]), `${page}: ${lang} beside ${first}`);
  }
  assert.deepEqual(Object.keys(LOCALES.DAY).sort(), ['ar', 'en', 'id', 'tr', 'ur']);
  assert.deepEqual(Object.keys(LOCALES.MAKKAH_NAMES).sort(), Object.keys(LOCALES.DAY).sort(), 'Makkah in each of Daily Reflection\'s languages');
});

test('the comparison sees a word missing, added, renamed, or without its place', () => {
  const ar = { a: 'x', b: (n) => n, e: { h: 'y' }, m: ['1', '2'], t: 'بقي {time}' };
  for (const [what, en] of Object.entries({
    missing: { b: (n) => n, e: { h: 'y' }, m: ['1', '2'], t: '{time} left' },
    added: { ...ar, z: 'x' },
    'renamed inside': { ...ar, e: { g: 'y' } },
    'a shorter list': { ...ar, m: ['1'] },
    'another place': { ...ar, t: 'left {n}' },
    'a function without its number': { ...ar, b: () => 'x' }
  })) assert.notDeepEqual(shape(en), shape(ar), what);
  assert.throws(() => shape({ a: ' ' }), /a has no text/);
});

// Interface text: three Arabic letters together or more (a letter or two is a mark the code reads or
// writes: «ص», «هـ», the languages' short names).
const WORDS = /[\u0621-\u063a\u0641-\u064a\u0671-\u06d3]{3,}/;
// The words themselves, and the surahs' names, which are the Quran's data (SURAH_NAMES).
const WHERE_WORDS_LIVE = ['locales.js', 'quran-format.js'];

test('no hub page, script or shared module writes its words itself', () => {
  const scripts = readdirSync(SRC, { recursive: true }).filter((f) => f.endsWith('.js') && !WHERE_WORDS_LIVE.includes(f));
  assert.ok(scripts.length >= 25, `the scripts are found (${scripts.length})`);
  const found = scripts.flatMap((f) => stringsOf(readFileSync(join(SRC, f), 'utf8')).filter((s) => WORDS.test(s)).map((s) => `${f}: ${s}`));
  assert.deepEqual(found, [], 'src/locales.js holds the words');
});

// A page's HTML: its <title> and description (what a search engine or a share shows, read without its
// script) and each language's own name in the language list (lang="…") are written there; nothing else is.
const written = (html) => withoutParts(html, ({ comment, tag }) => (tag ? ['style', 'script', 'title', 'meta'].includes(tag)
  : !comment.startsWith('@@') || /^@@LIST_ITEM\b[^@]*\blang="[^@]*@@$/.test(comment)));

test('the parts of a page left out are the ones named, and nothing else', () => {
  for (const [html, left] of [['a<style>b</style>c<script>"</b>"</script>d', 'acd'], ['<STYLE>x</STYLE>a', 'a'], ['<script>"<!--"</script>a<!-- b -->', 'a<!-- b -->'], ['<!-- <style> -->a<style>b</style>', '<!-- <style> -->a'], ['<p class="<style>">a</p>', '<p class="<style>">a</p>']]) {
    assert.equal(markupOf(html), left, html);
  }
  assert.equal(markupOf('a<!-- <b> -->c<script>1</script>', { withoutComments: true }), 'ac');
  assert.equal(withoutParts('<div>a<div>b</div>c</div>d<meta x>e', ({ tag }) => ['div', 'meta'].includes(tag)), 'de');
});

test('no page source writes a word in its HTML', () => {
  const pages = readdirSync(SRC).filter((f) => f.endsWith('.src.html'));
  assert.equal(pages.length, 4);
  for (const f of pages) assert.equal((written(readFileSync(join(SRC, f), 'utf8')).match(new RegExp(`[^<>"]*${WORDS.source}[^<>"]*`)) || [''])[0], '', `${f}: use the WORD placeholder (scripts/build.js)`);
  assert.match(written('<!-- تعليق --><p>كلمة</p>'), WORDS);
  assert.match(written('<!--@@BUTTON text="بحث"@@-->'), WORDS, 'a builder\'s words too');
  assert.doesNotMatch(written('<title>القارئ</title><!--@@LIST_ITEM id="a" lang="ar" text="العربية"@@-->'), WORDS);
});
