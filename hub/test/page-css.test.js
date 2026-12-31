// scripts/css.js: the pages' CSS as built — comments left out (licence credits kept), and the shared
// stylesheet without the components a page doesn't use; and the built pages themselves.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as espree from 'espree';
import { selectAll } from 'css-select';
import { parseDocument } from 'htmlparser2';
import * as C from '../src/components.js';
import { COMPONENTS, componentOf, sharedClasses, PLACEMENT_PROPERTY, PLACEMENT_VARS, lookUtilities, FLOATING, FLOAT_PROPERTY, placeUtilities, pruneUnused, stripComments } from '../scripts/css.js';
import { placeholdersIn } from '../scripts/placeholders.js';
import { BUILT, stringsOf, exceptions, planted } from './helpers.js';

const HUB = path.join(import.meta.dirname, '..');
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
// fails too. Adding one is a decision, not a fix. An entry's allowed part is its properties, sorted, as the
// guard reports them.
// A custom property the shared stylesheet reads is a component's setting (--toolbar-bg…): a page sets only
// its placement amounts (scripts/css.js, PLACEMENT_VARS). A page's own custom properties are its own.
const COMPONENT_VARS = new Set([...read('src/page-chrome.css').matchAll(/var\((--[\w-]+)/g)].map((m) => m[1]).filter((v) => !v.startsWith('--i360-')));
const placement = (prop) => (prop.startsWith('--') ? !COMPONENT_VARS.has(prop) || PLACEMENT_VARS.includes(prop) : PLACEMENT_PROPERTY.test(prop));
const OWN_LOOK = exceptions(import.meta.url, 'OWN_LOOK', {
  cse: {},
  day: {},
  reader: {},
  quran: {}
});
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
// The classes a script gives a builder in its { class: … } or { 'head-class': … } option, read by ESLint's
// parser: every string in the value (a ternary's, a template's pieces); a function's parameter is followed
// to the strings its callers in the same file pass. A value it can't read (another variable, a call) is
// returned as `?name`, which the guards fail: give the class as a literal.
const CLASS_KEYS = new Set(['class', 'head-class']);
function classOptions(code) {
  const ast = espree.parse(code, { ecmaVersion: 'latest', sourceType: 'module' });
  const out = [];
  const children = (n) => Object.entries(n).filter(([k]) => k !== 'parent').flatMap(([, v]) => (Array.isArray(v) ? v : [v])).filter((x) => x && typeof x.type === 'string');
  const link = (n, parent) => { n.parent = parent; children(n).forEach((c) => link(c, n)); };
  link(ast, null);
  const all = [];
  const collect = (n) => { all.push(n); children(n).forEach(collect); };
  collect(ast);
  const strings = (n) => (n.type === 'Literal' ? (typeof n.value === 'string' ? [n.value] : [])
    : n.type === 'TemplateLiteral' ? n.quasis.map((q) => q.value.cooked) : children(n).flatMap(strings));
  // The strings a parameter receives: each call of its function, in this file, at its position.
  const fromCallers = (id) => {
    let fn = id.parent;
    while (fn && !/Function/.test(fn.type)) fn = fn.parent;
    const index = fn ? fn.params.findIndex((p) => p.type === 'Identifier' && p.name === id.name) : -1;
    const name = fn && (fn.id?.name || (fn.parent?.type === 'VariableDeclarator' ? fn.parent.id.name : null));
    if (index < 0 || !name) return null;
    return all.filter((c) => c.type === 'CallExpression' && c.callee.type === 'Identifier' && c.callee.name === name && c.arguments[index]).flatMap((c) => strings(c.arguments[index]));
  };
  const read = (v) => {
    if (v.type === 'Identifier') return v.name === 'undefined' ? [] : fromCallers(v) ?? [`?${v.name}`];
    if (v.type === 'ConditionalExpression') return [...read(v.consequent), ...read(v.alternate)];
    if (v.type === 'LogicalExpression') return [...read(v.left), ...read(v.right)];
    if (v.type === 'Literal') return typeof v.value === 'string' ? [v.value] : [];
    if (v.type === 'TemplateLiteral') return [...v.quasis.map((q) => q.value.cooked), ...v.expressions.flatMap(read)];
    return [`?${v.type}`];
  };
  for (const n of all) {
    if (n.type === 'Property' && CLASS_KEYS.has(n.key.name ?? n.key.value)) out.push(...read(n.value).flatMap((s) => (s.startsWith('?') ? [s] : s.split(/\s+/))).filter(Boolean));
  }
  return out;
}
const ownLook = (page) => looksOn(stylesOf(read(`src/${page}.src.html`)), onComponents(page), read(BUILT[page]));
// Whether a rule reaches an element: its subject names one of `targets` (a class or an #id, also of what the
// scripts draw later), or the whole selector, as a browser matches it, takes an element of the built page that
// `is` accepts: by its tag, an attribute, its place among others. What the built page isn't in at rest is left
// out of the selector: states (:hover…) and parts (::before), what a script opens, shows or sets on the page
// ([hidden], [aria-…], the root's language, direction and theme), and a class the page doesn't hold beside
// something it does (.menu.later). A selector that can't be read fails the guard.
const STATES = /::[\w-]+(\([^)]*\))?|:(hover|focus-visible|focus-within|focus|active|disabled|enabled|checked|indeterminate|target|open|placeholder-shown|modal|popover-open)(?![\w-])/g;
const SET_LATER = /\[(hidden|open|aria-[\w-]+|data-shown|data-reveal|dir|lang|data-theme)([~|^$*]?=\s*("[^"]*"|'[^']*'|[^\]]*))?\]/g;
const atRest = (sel, holds) => {
  let s = sel.replace(STATES, '').replace(SET_LATER, '')
    .replace(/(?<=[\w\])-])\.([\w-]+)/g, (c, name) => (holds(name) ? c : ''));
  for (let was = ''; was !== s;) {                                       // lists and brackets left empty
    was = s;
    s = s.replace(/([(,])\s*,/g, '$1').replace(/,\s*\)/g, ')').replace(/:(not|is|where|has)\(\s*\)/g, '');
  }
  return s.trim().replace(/\s*([>+~])\s*/g, '$1').replace(/(^|[\s>+~])(?=$|[>+~])/g, '$1*');
};
const reaches = (targets, html, is) => {
  const dom = html ? parseDocument(html) : null;
  const held = new Set([...(html || '').matchAll(/\bclass="([^"]*)"/g)].flatMap((m) => m[1].split(/\s+/)));
  return (sel) => {
    const subject = sel.split(/\s*[\s>+~]\s*(?![^(]*\))/).pop();
    if ([...subject.matchAll(/([.#])([\w-]+)/g)].some((c) => targets.has(c[1] === '#' ? `#${c[2]}` : c[2]))) return true;
    if (!dom || /::highlight\(/.test(sel)) return false;                 // the words a search found: the page's own content
    try { return selectAll(atRest(sel, (c) => held.has(c)), dom).some(is); }
    catch (e) { throw new Error(`${sel}: can't be read (${e.message})`, { cause: e }); }
  };
};
const classesOf = (el) => (el.attribs?.class || '').split(/\s+/).filter(Boolean);
// { selector: 'prop prop' } for each rule of `css` that `reached` takes, with the properties `kept` keeps.
function rulesOn(css, reached, kept) {
  const found = {};
  for (const m of stripComments(css).matchAll(/([^{}@]+)\{([^{}]*)\}/g)) {
    const props = m[2].split(';').map((d) => d.split(':').map((x) => x.trim())).filter(([k, v]) => k && kept(k, v)).map(([k]) => k);
    if (!props.length) continue;
    for (const sel of m[1].split(/,(?![^(]*\))/).map((s) => s.trim()).filter((s) => s && !/^(from|to|[\d.]+%)$/.test(s))) {
      if (reached(sel)) found[sel] = [...new Set([...(found[sel] || '').split(' ').filter(Boolean), ...props])].sort().join(' ');
    }
  }
  return found;
}
// A control is always a shared component (ARCHITECTURE.md §8), also one a script draws later: a rule on every
// button, box or list of a place, however it narrows them, is on a component, whatever the built page holds.
const CONTROL_TAG = '(button|input|select|textarea|details|summary|label)(?![\\w-])';
const ON_CONTROL = new RegExp(`^${CONTROL_TAG}|:(is|where)\\(([^)]*[\\s,>+~])?${CONTROL_TAG}`);
const EVERYTHING = /^\*?(\[[^\]]*\])*$/;                                 // *, or attributes alone
const onEveryControl = (sel) => {
  const subject = sel.split(/\s*[\s>+~]\s*(?![^(]*\))/).pop();
  return ON_CONTROL.test(subject) || (/^[*[]/.test(subject) && EVERYTHING.test(subject.replace(STATES, '')));
};
// Each rule on a shared component that sets more than placement; `html`: the built page.
function looksOn(css, targets, html) {
  const reached = reaches(targets, html, (el) => classesOf(el).some((c) => SHARED_CLASSES.has(c)));
  return rulesOn(css, (sel) => reached(sel) || onEveryControl(sel), (k) => !placement(k));
}

test('page CSS: every page has its built page here (BUILT)', () => {
  const pages = fs.readdirSync(path.join(HUB, 'src')).filter((f) => f.endsWith('.src.html')).map((f) => f.replace('.src.html', '')).sort();
  assert.deepEqual(Object.keys(BUILT).sort(), pages);
  assert.deepEqual(OWN_LOOK.scopes().sort(), pages);
});

test('page CSS: a page sets only placement on a shared component — its look is the component\'s', () => {
  for (const page of Object.keys(BUILT)) OWN_LOOK.check(ownLook(page), { scope: page, unlisted: `${page}: set the look in the component (page-chrome.css), or list it in OWN_LOOK with why` });
});

test('page CSS: the placement guard sees a planted look, on a component\'s class and on a page class on its element', () => {
  const targets = new Set(['i360-btn', 'my-btn']);
  assert.deepEqual(looksOn('.x .i360-btn { margin: 0; color: red; } .my-btn:hover { background: x; width: 1px; } .other { color: red; }', targets),
    { '.x .i360-btn': 'color', '.my-btn:hover': 'background' });
  assert.deepEqual(looksOn('.i360-btn .label { color: red; } .my-btn { gap: 0; --safe-level: 1; --my-own: 2; }', targets), {}, 'inside the component, or placement only');
  assert.deepEqual(looksOn('.toolbar { --toolbar-bg: red; } #b1 { padding: 0; }', new Set(['toolbar', '#b1'])), { '.toolbar': '--toolbar-bg', '#b1': 'padding' }, 'a component\'s own setting; by its id');
  assert.deepEqual(classOptions("x(resultRow({ class: 'hit two', href: '#' })); y({ 'class': 'z' });"), ['hit', 'two', 'z'], 'a page class given to a builder');
  assert.throws(() => OWN_LOOK.check({ '.x .i360-btn': 'color' }, { scope: 'cse', unlisted: 'planted' }), /planted/, 'a look not listed');
  const listed = planted('OWN_LOOK', { cse: { '.x .i360-btn': ['background color', 'a planted reason'] } });
  assert.deepEqual([listed.unlisted({ '.x .i360-btn': 'background color' }, 'cse'), listed.unlisted({ '.x .i360-btn': 'color' }, 'cse'), listed.unused({}, 'cse')],
    [[], ['.x .i360-btn: "color"'], ['.x .i360-btn']], 'its properties met, other properties, no longer there');
});

test('page CSS: the guards see a rule that reaches a component or a floating box without naming it', () => {
  const html = '<html><body><main id="m"><div class="row"><button class="i360-btn" type="button" data-x="1">a</button><a class="own" href="#">b</a></div>'
    + '<div class="wrap"><div class="i360-popup i360-popup-below" role="listbox"></div></div></main></body></html>';
  const none = new Set(), look = (css) => looksOn(css, none, html), place = (css) => placesOn(css, none, html);
  assert.deepEqual(look('#m button { color: red; } .row > :first-child:hover { background: x; } [data-x="1"] { padding: 0; } .row > a { color: red; } .row button { margin: 0; }'),
    { '#m button': 'color', '.row > :first-child:hover': 'background', '[data-x="1"]': 'padding' });
  assert.deepEqual(look('main :is(button, a):not(:hover)::before { color: red; }'), { 'main :is(button, a):not(:hover)::before': 'color' });
  assert.deepEqual(look('#later button { color: red; } #later input:focus { color: red; } #later * { color: red; } #later p { color: red; }'),
    { '#later button': 'color', '#later input:focus': 'color', '#later *': 'color' }, 'controls a script draws later');
  assert.deepEqual(look('#x button:not(.y) { color: red; } #x button:first-child { color: red; } #x button.mine { color: red; } #x :is(a, button) { color: red; } #x .buttons { color: red; }'),
    { '#x button:not(.y)': 'color', '#x button:first-child': 'color', '#x button.mine': 'color', '#x :is(a, button)': 'color' }, 'however it narrows them');
  assert.deepEqual(look('.row[hidden] > :first-child { color: red; } html[lang="ur"] .row > :first-child { color: red; } .row.later > :first-child { color: red; } .row:not([aria-busy="true"], :hover) > :first-child { color: red; } .own:is(:hover, :focus-visible) { color: red; }'),
    { '.row[hidden] > :first-child': 'color', 'html[lang="ur"] .row > :first-child': 'color', '.row.later > :first-child': 'color', '.row:not([aria-busy="true"], :hover) > :first-child': 'color' }, 'in a state the built page isn\'t in');
  assert.deepEqual(place('.wrap > div:not([hidden]) { top: 0; } html[dir="ltr"] .wrap > div { left: 0; } html[data-theme="dark"] .wrap.on > :first-child { z-index: 1; }'),
    { '.wrap > div:not([hidden])': 'top', 'html[dir="ltr"] .wrap > div': 'left', 'html[data-theme="dark"] .wrap.on > :first-child': 'z-index' });
  assert.deepEqual(looksOn('.i360-btn::highlight(search) { color: red; }', new Set(['i360-btn']), html), { '.i360-btn::highlight(search)': 'color' }, 'a component\'s own, by its class');
  assert.deepEqual(look('::highlight(search) { color: red; } @keyframes x { from { color: red; } 50% { color: red; } }'), {});
  assert.deepEqual(place('.wrap > div { top: 0; } [role="listbox"] { z-index: 3; width: 1rem; } .row { top: 0; }'), { '.wrap > div': 'top', '[role="listbox"]': 'z-index' });
  assert.deepEqual(holderPlaces('main > div:last-child { position: absolute; } main > div:first-child { position: absolute; }', none, html), { 'main > div:last-child': 'position' });
  assert.throws(() => look('.row:unheard-of { color: red; }'), /^Error: \.row:unheard-of: can't be read/, 'a selector it can\'t read is never passed over');
});

// Where a floating box sits is its builder's (ARCHITECTURE.md §8, Floating boxes): a page's rules on one —
// through its class, a page class on its element or its id, read from the built page — its inline style,
// and the Tailwind utilities its placeholder or a script gives it place nothing (scripts/css.js,
// FLOAT_PROPERTY, placeUtilities). No exceptions.
function onFloating(page) {
  const elements = [...read(BUILT[page]).matchAll(/<[a-z][\w-]*\b([^>]*)>/g)].map((m) => ({ cls: (/\bclass="([^"]*)"/.exec(m[1]) || [])[1], id: (/\bid="([^"]*)"/.exec(m[1]) || [])[1] }))
    .filter((e) => e.cls && e.cls.split(/\s+/).some((c) => FLOATING.includes(c)));
  return new Set([...elements.flatMap((e) => e.cls.split(/\s+/)), ...elements.filter((e) => e.id).map((e) => `#${e.id}`)]);
}
// Each rule on a floating box that places it; `html`: the built page.
const placesOn = (css, targets, html) => rulesOn(css, reaches(targets, html, (el) => classesOf(el).some((c) => FLOATING.includes(c))), (k) => FLOAT_PROPERTY.test(k));
const FLOATING_PLACEHOLDERS = new Set(['POPUP', 'TOAST', 'TOOLBAR_MENU']);
// The inline style on a floating box in the built page: { 'id or class': 'prop prop' } of what places it.
const inlinePlaces = (html) => Object.fromEntries([...html.matchAll(/<[a-z][\w-]*\b([^>]*)>/g)].map((m) => m[1])
  .filter((a) => ((/\bclass="([^"]*)"/.exec(a) || [])[1] || '').split(/\s+/).some((c) => FLOATING.includes(c)) && /\bstyle="/.test(a))
  .map((a) => [(/\bid="([^"]*)"/.exec(a) || /\bclass="([^"]*)"/.exec(a))[1], /\bstyle="([^"]*)"/.exec(a)[1].split(';').map((d) => d.split(':')[0].trim()).filter((p) => FLOAT_PROPERTY.test(p)).join(' ')])
  .filter(([, props]) => props));
// The classes a page script gives a floating box it builds itself (box('popup' | 'toast' | 'toolbarMenu', { class })).
const FLOATING_KINDS = new Set(Object.entries(C.BOXES).filter(([, k]) => FLOATING.includes(k.cls) || k.popup).map(([kind]) => kind));
function floatingClassOptions(code) {
  const out = [];
  const visit = (n) => {
    if (!n || typeof n.type !== 'string') return;
    if (n.type === 'CallExpression' && (n.callee.name === 'box' || n.callee.property?.name === 'box')
      && n.arguments[0]?.type === 'Literal' && FLOATING_KINDS.has(n.arguments[0].value) && n.arguments[1]) out.push(...classOptions(`x(${code.slice(n.arguments[1].start, n.arguments[1].end)})`));
    for (const [k, v] of Object.entries(n)) if (k !== 'parent') (Array.isArray(v) ? v : [v]).forEach((c) => c && typeof c === 'object' && visit(c));
  };
  visit(espree.parse(code, { ecmaVersion: 'latest', sourceType: 'module' }));
  return out;
}
// The element holding a floating box decides nothing of its place either: a page's own element around
// one (no shared class: a component around one is placed as itself) sets no position but relative (the
// box's positioned container), no side, inset, layer or transform. Read from the built page.
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
function floatingHolders(html, shared) {
  const holders = new Set();
  const stack = [];
  const body = html.replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/g, '').replace(/<!--[\s\S]*?-->/g, '');
  for (const m of body.matchAll(/<(\/?)([a-z][\w-]*)\b([^>]*?)(\/?)>/g)) {
    const [, close, tag, attrs] = m;
    if (close) { const i = stack.map((e) => e.tag).lastIndexOf(tag); if (i >= 0) stack.length = i; continue; }
    const cls = (/\bclass="([^"]*)"/.exec(attrs) || [])[1] || '', id = (/\bid="([^"]*)"/.exec(attrs) || [])[1];
    if (cls.split(/\s+/).some((c) => FLOATING.includes(c))) {
      const parent = stack[stack.length - 1];
      if (parent && !parent.cls.split(/\s+/).some((c) => shared.has(c))) {
        parent.cls.split(/\s+/).filter(Boolean).forEach((c) => holders.add(c));
        if (parent.id) holders.add(`#${parent.id}`);
      }
    }
    if (!VOID.has(tag) && !m[4]) stack.push({ tag, cls, id });
  }
  return holders;
}
const HOLDER_PROPERTY = /^(position|inset(-[a-z-]+)?|top|right|bottom|left|z-index|transform|translate|rotate|scale)$/;
const holdsFloating = (el) => !classesOf(el).some((c) => SHARED_CLASSES.has(c)) && (el.children || []).some((c) => classesOf(c).some((x) => FLOATING.includes(x)));
const holderPlaces = (css, targets, html) => rulesOn(css, reaches(targets, html, holdsFloating), (k, v) => HOLDER_PROPERTY.test(k) && !(k === 'position' && v === 'relative'));

test('page CSS: a page never places a floating box — its builder does', () => {
  for (const page of Object.keys(BUILT)) {
    const src = read(`src/${page}.src.html`);
    assert.deepEqual(placesOn(stylesOf(src), onFloating(page), read(BUILT[page])), {}, `${page}: name the box's place on its builder (place, edge), not in the page's CSS`);
    const given = placeholdersIn(src).filter((p) => FLOATING_PLACEHOLDERS.has(p.name)).flatMap((p) => placeUtilities(p.a.class || ''));
    const dir = path.join(HUB, 'src', page);
    for (const f of fs.existsSync(dir) ? fs.readdirSync(dir).filter((x) => x.endsWith('.js')) : []) given.push(...placeUtilities(floatingClassOptions(fs.readFileSync(path.join(dir, f), 'utf8')).join(' ')));
    assert.deepEqual(given, [], `${page}: name the box's place on its builder, not with Tailwind`);
    assert.deepEqual(holderPlaces(stylesOf(src), floatingHolders(read(BUILT[page]), SHARED_CLASSES), read(BUILT[page])), {}, `${page}: the element around a floating box may only be its positioned container (position: relative)`);
    assert.deepEqual(inlinePlaces(read(BUILT[page])), {}, `${page}: name the box's place on its builder, not in a style attribute`);
  }
});

test('page CSS: the floating guard sees a planted place, on its class, a page class on its element and its id', () => {
  const targets = new Set(['i360-popup', 'my-menu', '#m1']);
  assert.deepEqual(placesOn('.my-menu { position: absolute; min-width: 1rem; } html[dir="ltr"] .my-menu { left: 0; } #m1 { z-index: 2; inset-inline-start: 0; } .other { top: 0; } .my-menu .row { top: 0; }', targets),
    { '.my-menu': 'position', 'html[dir="ltr"] .my-menu': 'left', '#m1': 'inset-inline-start z-index' });
  assert.deepEqual(placesOn('.my-menu[hidden] { display: none; } .my-menu { width: 2rem; max-height: 70vh; gap: 0; }', targets), {}, 'its size and how its rows sit');
  assert.deepEqual(placeUtilities('absolute -top-7 left-1/2 -translate-x-1/2 start-0 z-20 md:fixed inset-x-0 bottom-[calc(1px)] [top:1px] w-max max-h-[60vh] mb-xs mx-auto overflow-y-auto [width:2px] [margin-top:1px]'),
    ['absolute', '-top-7', 'left-1/2', '-translate-x-1/2', 'start-0', 'z-20', 'md:fixed', 'inset-x-0', 'bottom-[calc(1px)]', '[top:1px]', 'mb-xs', 'mx-auto', '[margin-top:1px]']);
  assert.deepEqual(floatingClassOptions("x(C.box('popup', { place: 'below', class: 'absolute top-0' })); box('toast', { class: `m-sm ${a ? 'w-1' : ''}` }); box('card', { class: 'absolute' });"), ['absolute', 'top-0', 'm-sm', 'w-1'], 'a box a script builds');
  const built = '<div class="wrap" id="w"><div class="i360-popup i360-popup-below"></div></div><div class="toolbar"><div class="i360-popup i360-popup-bar toolbar-menu"></div></div><body><div class="i360-toast"></div>';
  const holders = floatingHolders(built, new Set(['toolbar', 'i360-popup', 'i360-toast']));
  assert.deepEqual([...holders].sort(), ['#w', 'wrap'], 'a page element around one, not a component');
  assert.deepEqual(holderPlaces('.wrap { position: relative; margin: 0; } #w { position: absolute; bottom: 100%; } .wrap > p { top: 0; }', holders), { '#w': 'bottom position' });
  assert.deepEqual([...FLOATING_KINDS].sort(), ['backdrop', 'popup', 'toast', 'toolbarMenu'], 'every floating kind, read from the builders');
  assert.deepEqual(inlinePlaces('<div class="i360-popup i360-popup-below" id="m" style="top: 0; width: 2rem; rotate: 1deg"></div><div class="x" style="top:0"></div><div class="i360-toast" style="max-width: 1rem"></div>'), { m: 'top rotate' }, 'an inline style on one');
});

// Tailwind looks a page gives a shared component — in its placeholder's class="…" or a builder's
// { class: … } — counted per utility (scripts/css.js, lookUtilities); a page's own classes aren't
// utilities. What may stay, each with its reason; a count no longer met fails too.
const TAILWIND_LOOK = exceptions(import.meta.url, 'TAILWIND_LOOK', {
  cse: {}, quran: {}, reader: {},
  day: {}
});
// A page that builds with Tailwind (src/<page>.tailwind.js) also styles some utilities in its own rules
// (Daily Reflection's .tracking-widest): there a look utility is never the page's own.
const TAILWIND_PAGES = new Set(fs.readdirSync(path.join(HUB, 'src')).filter((f) => f.endsWith('.tailwind.js')).map((f) => f.replace('.tailwind.js', '')));
// The look utilities a page source and its scripts give shared components, counted.
function looksGiven(src, scripts, tailwind) {
  let own = new Set([...stylesOf(src).matchAll(/\.([a-zA-Z][\w-]*)/g)].map((m) => m[1]));
  if (tailwind) own = new Set([...own].filter((c) => lookUtilities(c).length === 0));
  const given = placeholdersIn(src).flatMap(({ a }) => [a.class, a['head-class']]).filter((c) => typeof c === 'string');
  for (const code of scripts) given.push(classOptions(code).join(' '));
  return given.flatMap((c) => lookUtilities(c, own)).reduce((n, u) => ({ ...n, [u]: (n[u] || 0) + 1 }), {});
}
function tailwindLooks(page) {
  const dir = path.join(HUB, 'src', page);
  const scripts = fs.existsSync(dir) ? fs.readdirSync(dir).filter((x) => x.endsWith('.js')).map((f) => fs.readFileSync(path.join(dir, f), 'utf8')) : [];
  return looksGiven(read(`src/${page}.src.html`), scripts, TAILWIND_PAGES.has(page));
}

test('page CSS: a page gives a shared component only placement utilities, no Tailwind looks', () => {
  assert.deepEqual(TAILWIND_LOOK.scopes().sort(), Object.keys(BUILT).sort());
  for (const page of Object.keys(BUILT)) TAILWIND_LOOK.check(tailwindLooks(page), { scope: page, unlisted: `${page}: the look belongs in the component; give it only placement (m-, w-, flex, gap…), or list it in TAILWIND_LOOK with why` });
});

test('page CSS: every class a page script gives a builder is readable — a literal, or a parameter its callers fill with literals', () => {
  const scripts = fs.readdirSync(path.join(HUB, 'src'), { recursive: true }).filter((f) => f.endsWith('.js') && f !== 'components.js');
  for (const f of scripts) assert.deepEqual(classOptions(read(`src/${f}`)).filter((c) => c.startsWith('?')), [], `src/${f}: give the class as a literal`);
});

test('page CSS: the class reader follows a ternary, a template, a parameter to its callers, and a head class', () => {
  const code = "function small(cls, t) { return button({ class: cls, text: t }); } small('a b', 1); small(x ? 'c' : '', 2);\n"
    + "disclosure({ 'head-class': on ? 'd' : `e ${f}` }); listItem({ class: other }); box({ class: make() }); chip({ class: on ? 'g' : undefined });";
  assert.deepEqual(classOptions(code), ['a', 'b', 'c', 'd', 'e', '?f', '?other', '?CallExpression', 'g']);
});

test('page CSS: the Tailwind guard reads every placeholder\'s class and head class, and the scripts\' options', () => {
  const src = '<style>.own-x { a: 1 } .tracking-widest { b: 2 }</style><!--@@CARD class="mt-md p-md own-x"@@--><!--@@DISCLOSURE head-class="font-bold" class="text-sm" source-href="mailto:a@b"@@-->'
    + '<!--@@CARD class="tracking-widest"@@-->';
  assert.deepEqual(looksGiven(src, ["box('inset', { class: 'p-sm flex' });"], false), { 'p-md': 1, 'font-bold': 1, 'text-sm': 1, 'p-sm': 1 });
  assert.deepEqual(looksGiven(src, [], true), { 'p-md': 1, 'font-bold': 1, 'text-sm': 1, 'tracking-widest': 1 }, 'on a Tailwind page a styled utility is still a look');
});

test('page CSS: the Tailwind guard sees a planted look, through variants, and not placement', () => {
  assert.deepEqual(lookUtilities('flex mt-md w-full gap-sm items-center p-md hover:bg-x md:text-sm rounded-full own-text', new Set(['own-text'])), ['p-md', 'hover:bg-x', 'md:text-sm', 'rounded-full']);
  assert.deepEqual(lookUtilities('!p-md hover:!p-md p-md! [padding:4px] [margin:4px] from-red-500 divide-y delay-100 line-through tabular-nums blur-sm placeholder-x'),
    ['!p-md', 'hover:!p-md', 'p-md!', '[padding:4px]', 'from-red-500', 'divide-y', 'delay-100', 'line-through', 'tabular-nums', 'blur-sm', 'placeholder-x']);
  assert.deepEqual(lookUtilities('border-collapse flex-wrap -translate-x-1/2 scale-95 overflow-hidden break-inside-avoid [--safe-level:2]'), [], 'placement, table layout and transforms');
  assert.deepEqual(lookUtilities('[--toolbar-bg:red]'), ['[--toolbar-bg:red]'], 'a component\'s own setting');
  assert.throws(() => TAILWIND_LOOK.check({ 'p-md': 1 }, { scope: 'day', unlisted: 'planted' }), /planted/, 'a look not listed');
  const listed = planted('TAILWIND_LOOK', { day: { 'p-md': [2, 'a planted reason'] } });
  assert.deepEqual([listed.unlisted({ 'p-md': 2 }, 'day'), listed.unlisted({ 'p-md': 1 }, 'day'), listed.unused({}, 'day')], [[], ['p-md: 1'], ['p-md']], 'its count met, another count, no longer there');
});

// Shown or hidden is the HTML hidden attribute, never a class (ARCHITECTURE.md §8): a page class named
// for showing or hiding fails, in the page's styles, its markup or a page script (classList, a builder's
// { class: … }); an animated reveal uses the shared shown state. What may stay, per page, with its reason.
const SHOWN_CLASS = /^is-|(?:^|-)(?:show|shown|visible|invisible|active|open|opened|closed|hidden|hide|expanded|collapsed)(?:-|$)/;
const SHOWN_CLASSES = exceptions(import.meta.url, 'SHOWN_CLASSES', {
  cse: {}, quran: {},
  day: {},
  reader: {}
});
// The class names a page writes — its styles, its markup, and its scripts: classList's arguments,
// className = …, setAttribute('class', …), a builder's class option. A classList argument that isn't a
// literal is returned as `?…` (give the class as a literal, so a guard can read it).
function pageClassNames(html, scripts) {
  const found = new Set([...stylesOf(html).matchAll(/\.([a-zA-Z][\w-]*)/g)].map((m) => m[1]));
  for (const m of html.replace(/<(style|script)\b[^>]*>[\s\S]*?<\/\1>/g, '').matchAll(/\bclass="([^"]*)"/g)) m[1].split(/\s+/).forEach((c) => found.add(c));
  for (const code of scripts) {
    for (const m of code.matchAll(/classList\.(?:add|remove|toggle|contains|replace)\(\s*([^,)]*)/g)) {
      const arg = m[1].trim();
      if (/^(['"])[\w-]+\1$/.test(arg)) found.add(arg.slice(1, -1)); else if (arg) found.add(`?${arg}`);
    }
    for (const m of code.matchAll(/(?:\.className\s*=|setAttribute\(\s*['"]class['"]\s*,)\s*(['"`])([^'"`]*)\1/g)) m[2].split(/\s+/).forEach((c) => found.add(c));
    classOptions(code).forEach((c) => found.add(c));
  }
  return found;
}
const shownClasses = (html, scripts) => [...pageClassNames(html, scripts)].filter((c) => SHOWN_CLASS.test(c)).sort();
const computedClasses = (html, scripts) => [...pageClassNames(html, scripts)].filter((c) => c.startsWith('?')).sort();

const scriptsIn = (dir) => fs.readdirSync(dir).filter((x) => x.endsWith('.js')).map((f) => fs.readFileSync(path.join(dir, f), 'utf8'));

test('page CSS: no page shows or hides by a class — the hidden attribute does', () => {
  assert.deepEqual(SHOWN_CLASSES.scopes().sort(), Object.keys(BUILT).sort());
  for (const page of Object.keys(BUILT)) {
    const dir = path.join(HUB, 'src', page);
    const scripts = fs.existsSync(dir) ? scriptsIn(dir) : [];
    SHOWN_CLASSES.check(shownClasses(read(`src/${page}.src.html`), scripts), { scope: page, unlisted: `${page}: use the hidden attribute (or the shared shown state), or list it in SHOWN_CLASSES with why` });
    assert.deepEqual(computedClasses(read(`src/${page}.src.html`), scripts), [], `${page}: give classList its class as a literal`);
  }
});

// The strings a script gives a name: `NAME = 'a'`, `NAME = [ … ]`, `NAME = { … }`, or an option `name: 'a'`.
const namedStrings = (scripts, name) => scripts.flatMap((code) => [...code.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(new RegExp(`(?<![\\w$.])${name.replace(/\$/g, '\\$')}\\s*(?:=\\s*(?:Object\\.freeze\\()?([^;]*);|:\\s*('[^']*'))`, 'g'))]
  .flatMap((m) => [...(m[1] || m[2]).matchAll(/'([\w -]+)'/g)].flatMap((s) => s[1].split(/\s+/))));

// The scripts every page shares (src/*.js: the builders, the page helpers, menus, switches…): no list, so
// nothing is allowed there.
test('page CSS: no shared script shows or hides by a class either', () => {
  const shared = scriptsIn(path.join(HUB, 'src'));
  assert.ok(shared.length >= 20, `the shared scripts are found (${shared.length})`);
  assert.deepEqual(shownClasses('', shared), [], 'src/*.js: use the hidden attribute (or the shared shown state)');
  // A class given by name (CLASS.banner, DENSE[0]) is read where the name is set; the one that comes from a
  // page (a bar's fold flag) is that page's, whose own scripts name it.
  const named = computedClasses('', shared).map((c) => /^\?([A-Za-z_$][\w$]*)/.exec(c)?.[1]);
  const values = named.map((name) => namedStrings(shared, name));
  assert.deepEqual(named.filter((_, i) => !values[i].length), ['flag'], 'src/*.js: a class whose name can\'t be read');
  assert.deepEqual(values.flat().filter((c) => SHOWN_CLASS.test(c)), []);
  const flags = Object.keys(BUILT).flatMap((page) => { const dir = path.join(HUB, 'src', page); return fs.existsSync(dir) ? namedStrings(scriptsIn(dir), 'flag') : []; });
  assert.ok(flags.length > 0, 'the pages\' fold flags are found');
  assert.deepEqual(flags.filter((c) => SHOWN_CLASS.test(c)), []);
  assert.deepEqual(namedStrings(["const A = Object.freeze({ x: 'is-open' }); f({ flag: 'shown' });"], 'A'), ['is-open']);
  assert.deepEqual(namedStrings(["f({ flag: 'shown' });"], 'flag'), ['shown']);
});

test('page CSS: the shown-state guard sees a planted class in styles, markup and scripts', () => {
  assert.deepEqual(shownClasses('<style>.panel.open { x: 1 } .menu-visible { y: 1 }</style><p class="a is-shown">',
    ["el.classList.toggle('visible', on); x({ class: 'hidden mt-md' }); el.classList.add('opened'); el.classList.toggle('active-btn', on); el.className = 'b invisible'; el.setAttribute('class', 'expanded');"]),
    ['active-btn', 'expanded', 'hidden', 'invisible', 'is-shown', 'menu-visible', 'open', 'opened', 'visible']);
  assert.deepEqual(shownClasses('<p class="openable showcase reopen">', []), [], 'a state word inside a longer part is not one');
  assert.deepEqual(computedClasses('', ["el.classList.toggle(C, on); el.classList.add(`is-${s}`); el.classList.add('ok');"]), ['?C', '?`is-${s}`']);
  assert.throws(() => SHOWN_CLASSES.check(['open'], { scope: 'reader', unlisted: 'planted' }), /planted/, 'a class not listed');
  const listed = planted('SHOWN_CLASSES', { reader: { open: [true, 'a planted reason'] } });
  assert.deepEqual([listed.unlisted(['open'], 'reader'), listed.unused([], 'reader')], [[], ['open']], 'listed, and no longer there');
});

// Every guard's allow-list is declared through exceptions() (helpers.js): one entry shape, a reason each.
test('guards: an allow-list entry is [allowed, reason] — a literal and a reason — in one shape per list', () => {
  assert.throws(() => planted('X', { a: [true, ''] }), /X: a needs its reason/);
  assert.throws(() => planted('X', { f: { a: [1, ' '] } }), /X: f a needs its reason/);
  assert.throws(() => planted('X', { a: 'a reason' }), /an entry is \[allowed, reason\]/);
  assert.throws(() => planted('X', { a: [{ n: 1 }, 'a reason'] }), /its allowed part/);
  assert.throws(() => planted('X', { a: [false, 'a reason'] }), /its allowed part/);
  assert.throws(() => planted('X', { f: {}, a: [true, 'a reason'] }), /every entry is key/);
  assert.throws(() => planted('X', { f: {} }).keys(), /name one/);
  assert.deepEqual(planted('X', { a: [['p', 2], 'a reason'] }).unlisted({ a: ['p', 2] }), [], 'a list as the allowed part');
  // Only the list's own keys, read once: a scope or key behind a prototype (`__proto__: { … }`) allows
  // nothing, so the guard fails on what it would have hidden; neither does `in` reach Object's own names.
  const hidden = planted('X', { f: { a: [true, 'a reason'] }, __proto__: { g: { b: [true, 'a reason'] } } });
  assert.deepEqual(Object.keys(hidden.allowed('g')), []);
  assert.deepEqual(hidden.unlisted({ b: true }, 'g'), ['b']);
  assert.deepEqual(planted('X', { a: [true, 'a reason'] }).unlisted(['constructor', 'toString']), ['constructor', 'toString']);
  // Each entry is read once: a later change to the caller's arrays, or a getter's later answer, allows nothing new.
  const raw = { a: [1, 'a reason'], b: [['p'], 'a reason'] };
  const copied = planted('X', raw);
  raw.a[0] = 2; raw.b[0].push('q');
  assert.deepEqual(copied.unlisted({ a: 2, b: ['p', 'q'] }), ['a: 2', 'b: ["p","q"]']);
  let reads = 0;
  const changing = planted('X', { k: Object.defineProperty([undefined, 'a reason'], 0, { get: () => (++reads > 1 ? 9 : 1) }) });
  assert.deepEqual(changing.rows(), [['', 'k', 1]]);
  assert.deepEqual(changing.unlisted({ k: 9 }), ['k: 9']);
  assert.throws(() => planted('X', { a: [NaN, 'a reason'] }), /its allowed part/);
  assert.throws(() => { 'use strict'; changing.unlisted = () => []; }, TypeError, 'a list can\'t be given other checks');
});

// A real list names its file and, when the tests run with I360_ALLOW_LISTS_RECORD, writes its entries as
// they are at run time (what hub/ALLOW-LISTS.md is compared with); a planted one never does.
test('guards: a real allow-list is recorded with its file, a planted one never', () => {
  assert.throws(() => exceptions('page-css.test.js', 'X', {}), /X: declared as exceptions\(import\.meta\.url, 'X'/);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'allow-'));
  const before = process.env.I360_ALLOW_LISTS_RECORD;
  process.env.I360_ALLOW_LISTS_RECORD = dir;
  try {
    planted('P', { a: [true, 'a planted reason'] });
    exceptions(import.meta.url, 'X', { f: { a: [1, 'a reason'] }, g: {} });
  } finally {
    if (before === undefined) delete process.env.I360_ALLOW_LISTS_RECORD; else process.env.I360_ALLOW_LISTS_RECORD = before;
  }
  const recorded = fs.readdirSync(dir).map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));
  fs.rmSync(dir, { recursive: true, force: true });
  assert.deepEqual(recorded, [{ file: 'hub/test/page-css.test.js', list: 'X', rows: [['f', 'a', 1]] }]);
});

// No reason names a plan's labels (a sprint, a decision number, a person): the repo is public and the
// plans are private. Every reason the hub's guards hold, read by the parser (the app checks its own).
const PLAN_LABEL = /\b[Ss]print\b|\bD\d+\b|\bSeif\b|under review/;
test('guards: every allow-list reason says what replaces it, in public words', () => {
  const files = ['test/page-css.test.js', 'test/components.test.js', 'test/components-inventory.test.js', 'test/no-hardcoded.test.js'];
  const reasons = files.flatMap((f) => stringsOf(read(f)).filter((s) => /\bpending\b/.test(s)).map((s) => `${f}: ${s}`));
  assert.deepEqual(reasons.filter((r) => PLAN_LABEL.test(r)), []);
  assert.ok(PLAN_LABEL.test('after Sprint 2 (D3)'), 'the check sees a label');
  assert.deepEqual(stringsOf("const R = { a: [1, 'x — pending: merged'] };").filter((s) => /\bpending\b/.test(s)), ['x — pending: merged'], 'the collector finds a reason');
});
