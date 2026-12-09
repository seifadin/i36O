// scripts/css.js: the pages' CSS as built — comments left out (licence credits kept), and the shared
// stylesheet without the components a page doesn't use; and the built pages themselves.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as espree from 'espree';
import * as C from '../src/components.js';
import { COMPONENTS, componentOf, sharedClasses, pruneUnused, stripComments } from '../scripts/css.js';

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

// A page's own rules on a shared component — through its class, or a page class put on the component's
// element (read from the built page) — set only placement or how the page's own content sits inside it
// (ARCHITECTURE.md §8: "a page or component adds only placement … or a state class"); everything else
// is the component's. What may stay, per page and selector, each with its reason; an entry no longer met
// fails too. Adding one is a decision, not a fix.
const PLACEMENT = /^(margin(-[a-z-]+)?|(min-|max-)?(width|height|inline-size|block-size)|position|inset(-[a-z-]+)?|top|right|bottom|left|z-index|display|order|flex(-grow|-shrink|-basis)?|(align|justify|place)-self|grid-(area|column|row)(-[a-z]+)?|box-sizing|visibility|pointer-events|transform|translate|gap|row-gap|column-gap|align-items|justify-content|place-items|place-content|flex-direction|flex-wrap|flex-flow|overflow(-[xy])?)$/;
// A custom property the shared stylesheet reads is a component's setting (--toolbar-bg…): a page sets only
// these placement amounts of it. A page's own custom properties are its own.
const COMPONENT_VARS = new Set([...read('src/page-chrome.css').matchAll(/var\((--[\w-]+)/g)].map((m) => m[1]).filter((v) => !v.startsWith('--i360-')));
const PLACEMENT_VARS = new Set(['--safe-level', '--fab-start', '--fab-end', '--toolbar-row-w']);
const placement = (prop) => (prop.startsWith('--') ? !COMPONENT_VARS.has(prop) || PLACEMENT_VARS.has(prop) : PLACEMENT.test(prop));
const SIZES = 'pending: every control will size itself from its text';
const FADE = 'pending: the toast component will fade by itself';
const OPEN = 'under review';
const OWN_LOOK = {
  cse: { '.search-input': ['padding', SIZES], '.search-btn': ['padding', SIZES], '.hit': ['padding', `a result row's own padding — ${OPEN}`] },
  day: {
    '.conv-field .i360-field': ['padding line-height', SIZES], '.conv-pick .i360-btn': ['padding line-height', SIZES],
    '.day-card': ['padding opacity transition', `the cards' own padding and fade-in — ${OPEN}`], '.day-card.is-shown': ['opacity', `the cards' fade-in — ${OPEN}`]
  },
  reader: {
    '.text-size-btn': ['font-weight font-family', `the text-size buttons' bold «أ» — ${OPEN}`],
    '.page-input': ['font-size text-align', `size: ${SIZES}; the page number centred — ${OPEN}`], '.vol-select': ['font-size padding', SIZES], '.search-input': ['padding', SIZES],
    '.toast': ['opacity transition white-space', `fade: ${FADE}; one line — ${OPEN}`], '.toast.show': ['opacity', FADE],
    '#group-nav': ['direction', `the page navigation's left-to-right order — ${OPEN}`], '.tb-main > #group-nav': ['padding', `a toolbar group without its padding — ${OPEN}`],
    '#btn-bookmark[aria-pressed="true"]': ['background-color', `the bookmark button's own pressed look — ${OPEN}`],
    '.panel-item': ['padding', `a result row's own padding — ${OPEN}`], '.panel-empty': ['padding', `the empty state's own padding — ${OPEN}`]
  },
  quran: {}
};
const SHARED_CLASSES = new Set(sharedClasses(read('src/page-chrome.css'), C.CLASS));
// What reaches a shared component on a page: its classes, a page class on its element — in the built page,
// or given to a builder by the page's scripts ({ class: … }) — and the id of its element.
function onComponents(page) {
  const built = read(BUILT[page]);
  const lists = [...built.matchAll(/<[a-z][\w-]*\b([^>]*)>/g)].map((m) => ({ cls: (/\bclass="([^"]*)"/.exec(m[1]) || [])[1], id: (/\bid="([^"]*)"/.exec(m[1]) || [])[1] }))
    .filter((e) => e.cls && e.cls.split(/\s+/).some((c) => SHARED_CLASSES.has(c)));
  const targets = new Set([...SHARED_CLASSES, ...lists.flatMap((e) => e.cls.split(/\s+/)), ...lists.filter((e) => e.id).map((e) => `#${e.id}`)]);
  const dir = path.join(HUB, 'src', page);
  for (const f of fs.existsSync(dir) ? fs.readdirSync(dir).filter((x) => x.endsWith('.js')) : []) classOptions(fs.readFileSync(path.join(dir, f), 'utf8')).forEach((c) => targets.add(c));
  return targets;
}
// The classes a script gives in a { class: '…' } option (the builders'), read by ESLint's parser.
function classOptions(code) {
  const out = [];
  const walk = (node) => {
    if (!node || typeof node.type !== 'string') return;
    if (node.type === 'Property' && (node.key.name === 'class' || node.key.value === 'class') && node.value.type === 'Literal' && typeof node.value.value === 'string') out.push(...node.value.value.split(/\s+/).filter(Boolean));
    for (const v of Object.values(node)) (Array.isArray(v) ? v : [v]).forEach((x) => x && typeof x === 'object' && walk(x));
  };
  walk(espree.parse(code, { ecmaVersion: 'latest', sourceType: 'module' }));
  return out;
}
const ownLook = (page) => looksOn(stylesOf(read(`src/${page}.src.html`)), onComponents(page));
// { selector: 'prop prop' } for each rule of `css` whose subject names one of `targets` and sets more than placement.
function looksOn(css, targets) {
  const found = {};
  for (const m of stripComments(css).matchAll(/([^{}@]+)\{([^{}]*)\}/g)) {
    for (const sel of m[1].split(',').map((s) => s.trim())) {
      const subject = sel.split(/\s*[\s>+~]\s*/).pop();
      if (![...subject.matchAll(/([.#])([\w-]+)/g)].some((c) => targets.has(c[1] === '#' ? `#${c[2]}` : c[2]))) continue;
      const props = m[2].split(';').map((d) => d.split(':')[0].trim()).filter((p) => p && !placement(p));
      if (props.length) found[sel] = [...new Set([...(found[sel] || '').split(' ').filter(Boolean), ...props])].sort().join(' ');
    }
  }
  return found;
}

test('page CSS: every page has its built page here (BUILT)', () => {
  const pages = fs.readdirSync(path.join(HUB, 'src')).filter((f) => f.endsWith('.src.html')).map((f) => f.replace('.src.html', '')).sort();
  assert.deepEqual(Object.keys(BUILT).sort(), pages);
  assert.deepEqual(Object.keys(OWN_LOOK).sort(), pages);
});

test('page CSS: a page sets only placement on a shared component — its look is the component\'s', () => {
  for (const page of Object.keys(BUILT)) {
    const allowed = Object.fromEntries(Object.entries(OWN_LOOK[page]).map(([sel, [props]]) => [sel, props.split(' ').sort().join(' ')]));
    assert.deepEqual(ownLook(page), allowed, `${page}: set the look in the component (page-chrome.css), or list it in OWN_LOOK with why`);
  }
});

test('page CSS: the placement guard sees a planted look, on a component\'s class and on a page class on its element', () => {
  const targets = new Set(['i360-btn', 'my-btn']);
  assert.deepEqual(looksOn('.x .i360-btn { margin: 0; color: red; } .my-btn:hover { background: x; width: 1px; } .other { color: red; }', targets),
    { '.x .i360-btn': 'color', '.my-btn:hover': 'background' });
  assert.deepEqual(looksOn('.i360-btn .label { color: red; } .my-btn { gap: 0; --safe-level: 1; --my-own: 2; }', targets), {}, 'inside the component, or placement only');
  assert.deepEqual(looksOn('.toolbar { --toolbar-bg: red; } #b1 { padding: 0; }', new Set(['toolbar', '#b1'])), { '.toolbar': '--toolbar-bg', '#b1': 'padding' }, 'a component\'s own setting; by its id');
  assert.deepEqual(classOptions("x(resultRow({ class: 'hit two', href: '#' })); y({ 'class': 'z' });"), ['hit', 'two', 'z'], 'a page class given to a builder');
});
