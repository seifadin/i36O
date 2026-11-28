// scripts/css.js: the pages' CSS as built — comments left out (licence credits kept), and the shared
// stylesheet without the components a page doesn't use; and the built pages themselves.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { COMPONENTS, componentOf, pruneUnused, stripComments } from '../scripts/css.js';

const HUB = path.join(import.meta.dirname, '..');
const BUILT = { reader: '../public/md/index.html', cse: '../public/cse/index.html', day: '../public/day/index.html', quran: 'quran/site/i360/index.html' };
const read = (rel) => fs.readFileSync(path.join(HUB, rel), 'utf8');
const stylesOf = (html) => [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join('\n');

test('page CSS: comments are left out, a /*! credit stays', () => {
  assert.equal(stripComments('/* a */\n.a { b: c; } /* d\n e */\n/*! Icons: Lucide */\n\n\n.f { g: h; }'), '.a { b: c; }\n/*! Icons: Lucide */\n.f { g: h; }');
});

test('page CSS: a class belongs to the component whose name is its longest start', () => {
  assert.equal(componentOf('i360-btn-ghost-menu'), 'i360-btn-ghost');
  assert.equal(componentOf('i360-btn-sm'), 'i360-btn');
  assert.equal(componentOf('i360-chip-box'), 'i360-chip');
  assert.equal(componentOf('i360-page'), null);
  assert.equal(componentOf('i360-btnx'), null);
});

test('page CSS: the rules of components a page doesn\'t name are left out; the rest, @media and keyframes follow', () => {
  const css = [
    '.toolbar { a: b; }',
    '.i360-chip, .i360-chip[type] { c: d; }',
    '.i360-chip-box { e: f; }',
    ':is(.i360-btn, .i360-chip):focus-visible { g: h; }',
    '.i360-fab { animation: i360-spin 1s; }',
    '@keyframes i360-spin { from { x: y; } }',
    '@keyframes i360-other { from { x: y; } }',
    '.i360-progress { animation: i360-other 1s; }',
    '@media (prefers-reduced-motion: reduce) { .i360-fab { k: l; } }',
    '@media print { .i360-chip { m: n; } }',
    '.i360-page mark { o: p; }',
  ].join('\n');
  const out = pruneUnused(css, '<button class="i360-chip" type="button"><span class="i360-chip-box"></span></button>');
  assert.equal(out, [
    '.toolbar { a: b; }',
    '.i360-chip, .i360-chip[type] { c: d; }',
    '.i360-chip-box { e: f; }',
    ':is(.i360-btn, .i360-chip):focus-visible { g: h; }',
    '@media print {\n.i360-chip { m: n; }\n}',
    '.i360-page mark { o: p; }',
  ].join('\n'));
  assert.match(pruneUnused(css, "fromMarkup(`<button class=\"i360-fab i360-fab-${corner}\">`)"), /@keyframes i360-spin/, 'a builder in the script uses its component; its keyframes stay');
  assert.doesNotMatch(pruneUnused(css, 'i360-chip-box'), /\.i360-chip\b/, 'a longer class doesn\'t name its component');
});

test('page CSS: every class of the shared stylesheet that looks like a component\'s is one of the listed components', () => {
  const css = stripComments(read('src/page-chrome.css'));
  const unknown = [...new Set([...css.matchAll(/\.(i360-[a-z0-9-]+)/g)].map((m) => m[1]))].filter((c) => c !== 'i360-page' && !componentOf(c));
  assert.deepEqual(unknown, [], 'add the component to COMPONENTS in scripts/css.js (an unlisted one is never left out, but never listed either)');
  for (const c of COMPONENTS) assert.match(css, new RegExp(`\\.${c}(?![\\w-])`), `${c}: listed, but page-chrome.css has no rule for it`);
});

test('built pages: no comments in their styles but the licence credits; every component they write has its rules', () => {
  for (const [page, rel] of Object.entries(BUILT)) {
    const html = read(rel);
    const css = stylesOf(html);
    const comments = [...css.matchAll(/\/\*[\s\S]*?\*\//g)].map((m) => m[0]).filter((c) => !c.startsWith('/*!'));
    assert.deepEqual(comments, [], `${page}: a comment in its styles`);
    assert.match(css, /\/\*! Icons: Lucide/, `${page}: the Lucide credit`);
    const markup = html.replace(/<style[^>]*>[\s\S]*?<\/style>/g, '');
    const written = new Set([...markup.matchAll(/\bclass="([^"]*)"/g)].flatMap((m) => m[1].split(/\s+/)).map(componentOf).filter(Boolean));
    for (const c of written) assert.match(css, new RegExp(`\\.${c}(?![\\w-])`), `${page}: writes ${c} but its rules were left out`);
  }
});
