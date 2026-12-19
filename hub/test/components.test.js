// Shared components are written once (src/components.js): no page writes their markup itself, the
// build writes each placeholder with the builder (scripts/placeholders.js), and every built page
// carries exactly the builder's structure.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import * as C from '../src/components.js';
import { writeComponents } from '../scripts/placeholders.js';
import { sharedClasses, classPattern } from '../scripts/css.js';
import { stringsOf, exceptions, planted } from './helpers.js';

const ROOT = path.join(import.meta.dirname, '..');
const SRC = path.join(ROOT, 'src');
const PAGES = fs.readdirSync(SRC).filter((f) => f.endsWith('.src.html'));
const BUILT = ['../public/md/index.html', '../public/cse/index.html', '../public/day/index.html', 'quran/site/i360/index.html'];
const SVG = (m) => `<svg data-icon="${m}" data-lucide="x" viewBox="0 0 24 24" aria-hidden="true"><path></path></svg>`;
const CHEVRONS = { closed: SVG('l'), open: SVG('d') };
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
// Markup outside the page's <style> and <script> (their text may name classes).
const markup = (html) => html.replace(/<(style|script)\b[^>]*>[\s\S]*?<\/\1>/g, '');

// Every shared component's class — its own, a part's, a modifier's: read from the shared stylesheet,
// plus the ones only a builder writes (CLASS), one list for every guard (scripts/css.js, sharedClasses).
// Only the builders write them; the page helpers (src/page-chrome.js) set the states listed below.
const CLASSES = sharedClasses(read('src/page-chrome.css'), C.CLASS);
const COMPONENT_CLASS = classPattern(CLASSES.filter((c) => c !== 'toolbar'));
// The states a page helper sets on a built component, per script: fittingToolbar's density steps.
const HELPER_STATES = exceptions(import.meta.url, 'HELPER_STATES', {
  'page-chrome.js': {
    'toolbar-dense': [true, 'fittingToolbar sets the toolbar\'s first dense step while its row doesn\'t fit (its style: page-chrome.css)'],
    'toolbar-densest': [true, 'fittingToolbar sets the toolbar\'s densest step while the first still doesn\'t fit (its style: page-chrome.css)']
  }
});
// A template piece ending in a component class's start, as `i360-btn-${kind}` would be built.
const CLASS_PREFIX = /(?<![\w-])(?:i360-[\w-]*|tb|toolbar)-$/;
// The string literals of a script (helpers.js, stringsOf) that name a component class, but `allowed`,
// or build one from a template.
function handWritten(code, allowed = []) {
  return stringsOf(code).filter((s) => CLASS_PREFIX.test(s) || [...s.matchAll(new RegExp(COMPONENT_CLASS.source, 'g'))].some((m) => !allowed.includes(m[1])));
}
// The bar itself, in a page's HTML (in a script, "toolbar" is also the Reader's id for it).
const BAR_CLASS = /(?<![\w-])toolbar(?![\w-])/;

test('components: no page writes a shared component itself — in its HTML each names its placeholder', () => {
  for (const page of PAGES) {
    const html = markup(fs.readFileSync(path.join(SRC, page), 'utf8'));
    const found = [...html.matchAll(/class="([^"]*)"/g)].map((m) => m[1].match(COMPONENT_CLASS) || m[1].match(BAR_CLASS)).filter(Boolean);
    assert.deepEqual(found.map((m) => m[1]), [], `${page}: hand-written component(s) — use their placeholders`);
  }
});

test('components: Daily Reflection writes no card header or status line itself — each names its placeholder', () => {
  const html = markup(fs.readFileSync(path.join(SRC, 'day.src.html'), 'utf8'));
  assert.doesNotMatch(html, /<h2\b/, 'a hand-written card header (<!--@@CARD_HEADER …@@-->)');
  assert.doesNotMatch(html, /data-status="/, 'a hand-written status line (<!--@@STATUS_LINE …@@-->)');
  const built = markup(read('../public/day/index.html'));
  assert.equal((built.match(/<h2 data-i18n="[a-zA-Z]+" class="text-base font-bold uppercase tracking-widest text-[a-z]+">/g) || []).length, 6, 'six card headers, all one size');
  assert.equal((built.match(/<div class="i360-status m[tb]-md" role="status" aria-live="polite" data-status="[a-z]+" hidden><span data-status-text><\/span><button class="i360-btn i360-btn-sm" type="button" data-retry hidden><\/button><\/div>/g) || []).length, 3, 'three status lines');
});

test('components: the CSE writes no status line itself, the quran page no announcer, the Reader no empty state', () => {
  for (const [page, re, what] of [['cse', /id="status"/, 'STATUS_LINE'], ['quran', /class="sr-only"/, 'ANNOUNCER'], ['reader', /id="empty-state"/, 'EMPTY_STATE']]) {
    assert.doesNotMatch(markup(fs.readFileSync(path.join(SRC, `${page}.src.html`), 'utf8')).replace(/<!--[\s\S]*?-->/g, ''), re, `${page}: write it as <!--@@${what} …@@-->`);
  }
});

test('components: no page script writes a shared component\'s class itself — it calls the builder (src/components.js)', () => {
  // day.tailwind.js names sr-only only to block Tailwind's own copy of it.
  const scripts = fs.readdirSync(SRC, { recursive: true }).filter((f) => f.endsWith('.js') && f !== 'components.js' && f !== 'day.tailwind.js');
  for (const rel of scripts) {
    const code = fs.readFileSync(path.join(SRC, rel), 'utf8');
    assert.deepEqual(handWritten(code, HELPER_STATES.keys(rel)), [], `src/${rel}: writes a component class by hand`);
    for (const state of HELPER_STATES.unused(stringsOf(code), rel)) assert.fail(`src/${rel}: no longer sets ${state} — remove it from HELPER_STATES`);
  }
  assert.deepEqual(HELPER_STATES.scopes().filter((f) => !scripts.includes(f)), [], 'HELPER_STATES names a script that isn\'t there');
  // Planted: a state not listed is written by hand; a listed one no longer set is reported.
  assert.deepEqual(handWritten("bar.classList.add('toolbar-sticky');", HELPER_STATES.keys('page-chrome.js')), ['toolbar-sticky']);
  assert.deepEqual(HELPER_STATES.unused(['toolbar-dense'], 'page-chrome.js'), ['toolbar-densest']);
});

// A page script (src/<page>/…) finds a component by its class (CLASS in components.js, for
// querySelector) but never makes one with it: an element given a component class through el(),
// className, classList or setAttribute('class') is built by hand, out of the guards' sight — a builder
// makes it (fromMarkup). The page helpers (page-chrome.js and its modules) set a component's states.
const BUILDS = /\bel\([^)]*\bCLASS\.\w+|\.className\s*=[^;\n]*\bCLASS\.\w+|\.classList\.(?:add|toggle|replace)\([^)]*\bCLASS\.\w+|setAttribute\(\s*['"]class['"][^)]*\bCLASS\.\w+/g;
const buildsComponent = (code) => [...code.matchAll(BUILDS)].map((m) => m[0]);

// A page script shows an animated reveal only through reveal() (page-chrome.js): never data-shown itself.
const SETS_SHOWN = /\b(?:setAttribute|toggleAttribute|removeAttribute)\(\s*['"]data-shown['"]|\bdataset\.shown\b/g;
const setsShown = (code) => [...code.matchAll(SETS_SHOWN)].map((m) => m[0]);

test('components: no page script makes a component from its class — a builder does', () => {
  const scripts = fs.readdirSync(SRC, { recursive: true }).filter((f) => f.endsWith('.js') && f.includes(path.sep));
  assert.ok(scripts.length >= 10, `the page scripts are read (${scripts.length})`);
  for (const rel of scripts) {
    const code = fs.readFileSync(path.join(SRC, rel), 'utf8');
    assert.deepEqual(buildsComponent(code), [], `src/${rel}: builds a component by hand — use its builder`);
    assert.deepEqual(setsShown(code), [], `src/${rel}: sets a reveal's state itself — use reveal()`);
  }
});

test('components: the reveal guard catches a planted case of each kind', () => {
  assert.deepEqual(setsShown("a.setAttribute('data-shown', ''); b.toggleAttribute(\"data-shown\", on); c.removeAttribute('data-shown'); d.dataset.shown = '';"),
    ["setAttribute('data-shown'", 'toggleAttribute("data-shown"', "removeAttribute('data-shown'", 'dataset.shown']);
  assert.deepEqual(setsShown("reveal(a, true); a.hasAttribute('data-shown');"), [], 'reveal(), and reading the state');
});

test('components: the make-by-hand guard catches a planted case of each kind', () => {
  assert.deepEqual(buildsComponent("const a = el('article', `page-sheet ${CLASS.card}`); b.className = 'x ' + CLASS.banner; c.classList.add(CLASS.card); d.setAttribute('class', CLASS.card);"),
    ["el('article', `page-sheet ${CLASS.card", ".className = 'x ' + CLASS.banner", '.classList.add(CLASS.card', "setAttribute('class', CLASS.card"]);
  assert.deepEqual(buildsComponent("x.querySelector(`.${CLASS.chipLabel}`); el('div', 'own');"), [], 'finding one, and a page\'s own element');
});

test('components: the class guard sees every shared class — a planted one of each kind is caught', () => {
  assert.ok(CLASSES.length >= 60, `the shared classes are read from page-chrome.css (${CLASSES.length})`);
  for (const c of CLASSES.filter((x) => x !== 'toolbar')) assert.deepEqual(handWritten(`el.className = '${c}';`), [c], c);
  assert.deepEqual(handWritten("el.className = 'i360-btnx search-btn';"), [], 'a longer or a page\'s own name is not a component class');
  assert.deepEqual(handWritten("// don't\nconst a = `<b>${x}</b>`; el.className = 'i360-chip'; /* it's */"), ['i360-chip'], 'a quote in a comment or a template doesn\'t hide one');
  assert.deepEqual(handWritten("bar.classList.add('toolbar-dense');", HELPER_STATES.keys('page-chrome.js')), [], 'a helper state, where it is allowed');
  assert.deepEqual(handWritten('el.className = `i360-btn-${kind}`;'), ['i360-btn-'], 'a class built from a template');
});

test('components: every built page\'s toolbar buttons, titles and dividers have the builders\' structure', () => {
  const BUTTON = /<button class="i360-btn-ghost(?: [a-z0-9-]+)*" type="button"(?: (?:id|title|aria-label|dir|aria-controls|aria-haspopup|aria-expanded|aria-pressed)="[^"]*")*(?: disabled)?(?: hidden)?>((?:<svg data-icon="[A-Za-z.]+" data-lucide="[a-z0-9-]+" viewBox="0 0 24 24" aria-hidden="true">[\s\S]*?<\/svg>)?(?:<span(?: id="[^"]*")?>[^<]*<\/span>)?(?:<svg[\s\S]*?<\/svg>)?)<\/button>/g;
  let buttons = 0;
  for (const rel of BUILT) {
    const html = markup(read(rel));
    const all = html.match(/<button class="i360-btn-ghost[\s\S]*?<\/button>/g) || [];
    const shaped = html.match(BUTTON) || [];
    assert.equal(shaped.length, all.length, `${rel}: a ghost button in another shape`);
    buttons += all.length;
    assert.equal((html.match(/class="tb-title"/g) || []).length, (html.match(/<h1 class="tb-title"/g) || []).length, `${rel}: a toolbar title that isn't the builder's <h1>`);
    assert.equal((html.match(/class="divider"/g) || []).length, (html.match(/<span class="divider" aria-hidden="true"><\/span>/g) || []).length, `${rel}: a divider in another shape`);
    assert.doesNotMatch(html, /<!--@@/, `${rel}: a placeholder left unfilled`);
    for (const m of html.matchAll(/<(\w+) class="((?:[^"]* )?i360-(chip|field-input|field|btn-ghost|btn|list-item|card|inset|popup|banner|toast)(?: [^"]*)?)"([^>]*)>/g)) {
      const [, tag, cls, kind, rest] = m;
      const where = `${rel}: ${m[0].slice(0, 100)}`;
      assert.ok(cls.startsWith(`i360-${kind}`), `${where} — the component's own class comes first`);
      if (kind === 'chip') assert.match(rest, /^ type="button"/, where);
      if (kind.startsWith('btn')) assert.match(rest, /^ type="(button|submit)"/, where);
      if (kind.startsWith('field') && tag === 'input') assert.match(rest, /^ (type="search" enterkeyhint="search" autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false"|type="text" inputmode="numeric" autocomplete="off")/, `${where} — a field kind's behaviour`);
    }
    for (const m of html.matchAll(/<button class="i360-chip([^"]*)"[^>]*>([\s\S]*?)<\/button>/g)) {
      if (/(?:^| )i360-chip-menu(?: |$)/.test(m[1])) {
        // A chip that opens a list: its label, then its icon.
        assert.match(m[2], /^<span class="i360-chip-label">[^<]*<\/span><span class="i360-chip-icon" aria-hidden="true"><svg [^>]*>[\s\S]*<\/svg><\/span>$/, `${rel}: a list chip in another shape`);
        continue;
      }
      assert.match(m[2], /^<span class="i360-chip-box"><\/span><span class="i360-chip-label"(?: data-i18n="[^"]+")?>[^<]*<\/span>$/, `${rel}: a chip in another shape`);
    }
  }
  assert.ok(buttons >= 30, `the pages' ghost buttons are found (${buttons})`);
});

test('components: each builder writes one fixed structure, attributes in one order, text escaped', () => {
  assert.equal(C.ghostButton({ hidden: true, 'aria-pressed': 'false', id: 'b', icon: SVG('close'), label: 'إغلاق "x"', class: 'extra' }),
    `<button class="i360-btn-ghost extra" type="button" id="b" title="إغلاق &quot;x&quot;" aria-label="إغلاق &quot;x&quot;" aria-pressed="false" hidden>${SVG('close')}</button>`);
  assert.equal(C.ghostButton({ id: 'e', dir: 'ltr', drawn: true }), '<button class="i360-btn-ghost" type="button" id="e" dir="ltr"></button>');
  assert.equal(C.ghostButton({ id: 'w', icon: SVG('openFile'), text: 'فتح <ملف>' }), `<button class="i360-btn-ghost" type="button" id="w">${SVG('openFile')}<span>فتح &lt;ملف></span></button>`);
  assert.equal(C.ghostButton({ id: 'm', menu: true, icon: SVG('dropdown'), 'text-id': 't', 'aria-controls': 'list' }),
    `<button class="i360-btn-ghost i360-btn-ghost-menu" type="button" id="m" aria-controls="list" aria-haspopup="true" aria-expanded="false"><span id="t"></span>${SVG('dropdown')}</button>`);
  assert.equal(C.button({ id: 'l', icon: SVG('exegesis'), text: 'تفسير <و>', 'text-id': 'll', disabled: true }),
    `<button class="i360-btn" type="button" id="l" disabled>${SVG('exegesis')}<span id="ll">تفسير &lt;و></span></button>`);
  assert.equal(C.button({ id: 's', icon: SVG('swap'), 'text-id': 'd' }), `<button class="i360-btn" type="button" id="s">${SVG('swap')}<span id="d"></span></button>`);
  assert.equal(C.settingsButtons(), '<button class="i360-btn-ghost" type="button" id="btn-theme"></button><button class="i360-btn-ghost numerals-btn" type="button" id="btn-numerals"></button>');
  assert.equal(C.toolbarTitle({ 'data-i18n': 'title', html: 'البحث في <bdi dir="ltr">i360</bdi>' }), '<h1 class="tb-title" data-i18n="title">البحث في <bdi dir="ltr">i360</bdi></h1>');
  assert.equal(C.divider(), '<span class="divider" aria-hidden="true"></span>');
  assert.equal(C.chip({ id: 'c', text: 'كلمة كاملة', title: 'تلميح', 'data-school': '1' }),
    '<button class="i360-chip" type="button" id="c" title="تلميح" aria-pressed="false" data-school="1"><span class="i360-chip-box"></span><span class="i360-chip-label">كلمة كاملة</span></button>');
  assert.equal(C.chip({ id: 'c', 'label-i18n': 'schoolStd' }), '<button class="i360-chip" type="button" id="c" aria-pressed="false"><span class="i360-chip-box"></span><span class="i360-chip-label" data-i18n="schoolStd"></span></button>');
  assert.equal(C.chip({ id: 'm', text: 'كل العلوم', menu: true, icon: '<svg d></svg>', 'aria-controls': 'l' }),
    '<button class="i360-chip i360-chip-menu" type="button" id="m" aria-controls="l" aria-haspopup="true" aria-expanded="false"><span class="i360-chip-label">كل العلوم</span><span class="i360-chip-icon" aria-hidden="true"><svg d></svg></span></button>',
    'a chip that opens a list: no tick box, its label then the dropdown');
  assert.throws(() => C.chip({ text: 'x', menu: true }), /its icon/);
  assert.equal(C.field({ kind: 'search', id: 'q', name: 'q', 'aria-label': 'نص', class: 'search-input' }),
    '<input class="i360-field i360-field-search search-input" type="search" enterkeyhint="search" autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false" id="q" name="q" aria-label="نص">');
  assert.equal(C.field({ kind: 'number', id: 'p' }), '<input class="i360-field" type="text" inputmode="numeric" autocomplete="off" id="p">');
  assert.equal(C.field({ kind: 'select', id: 's', hidden: true }), '<select class="i360-field" id="s" hidden></select>');
  assert.equal(C.button({ text: 'بحث', primary: true, type: 'submit', class: 'search-btn' }), '<button class="i360-btn i360-btn-primary search-btn" type="submit">بحث</button>');
  assert.equal(C.button({ id: 'e', icon: SVG('expandAll'), label: 'توسيع', small: true }), `<button class="i360-btn i360-btn-sm i360-btn-icon" type="button" id="e" title="توسيع" aria-label="توسيع">${SVG('expandAll')}</button>`);
  assert.equal(C.button({ small: true, text: '', 'data-retry': true }), '<button class="i360-btn i360-btn-sm" type="button" data-retry></button>');
  assert.equal(C.listItem({ id: 'l', lang: 'ur', 'data-lang': 'ur', text: 'اردو' }), '<button class="i360-list-item" type="button" id="l" lang="ur" data-lang="ur">اردو</button>');
  assert.equal(C.listItem({ href: '/md/?file=x&p=1', class: 'hit' }), '<a class="i360-list-item hit" href="/md/?file=x&amp;p=1"></a>');
  const ticks = { off: '<svg o></svg>', on: '<svg n></svg>', mixed: '<svg m></svg>' };
  assert.equal(C.listItem({ id: 's1', text: 'القرآن', check: true, ticks, icon: '<svg i></svg>' }),
    '<button class="i360-list-item i360-list-item-check" type="button" id="s1" role="checkbox" aria-checked="true">'
    + '<span class="i360-list-item-tick" aria-hidden="true"><svg data-tick="off" o></svg><svg data-tick="on" n></svg><svg data-tick="mixed" m></svg></span>'
    + '<span class="i360-list-item-icon" aria-hidden="true"><svg i></svg></span><span>القرآن</span></button>', 'a row that ticks: a checkbox, its three ticks, its icon');
  assert.match(C.listItem({ text: 'الكل', check: 'mixed', ticks }), /aria-checked="mixed"/);
  assert.match(C.listItem({ text: 'x', check: 'false', ticks }), /aria-checked="false"/);
  assert.throws(() => C.listItem({ text: 'x', check: true }), /three ticks/);
  assert.equal(C.box('card', { tag: 'section', class: 'major' }), '<section class="i360-card major"></section>');
  assert.equal(C.box('toast', { id: 't' }), '<div class="i360-toast" id="t" role="status" aria-live="polite"></div>');
  assert.equal(C.box('banner', { html: '<p>x</p>' }), '<div class="i360-banner" role="status"><p>x</p></div>');
  assert.equal(C.cardHeader({ tone: 'quran', icon: SVG('verse'), 'data-i18n': 'quranLabel', text: 'Quranic Verse', class: 'mb-md' }),
    '<div class="flex items-center gap-sm mb-md"><span class="bg-quran-bg text-quran p-sm rounded-lg"><svg class="icon" data-icon="verse" data-lucide="x" viewBox="0 0 24 24" aria-hidden="true"><path></path></svg></span><h2 data-i18n="quranLabel" class="text-base font-bold uppercase tracking-widest text-quran">Quranic Verse</h2></div>');
  assert.equal(C.statusLine({ part: 'prayer', class: 'mb-md' }), '<div class="i360-status mb-md" role="status" aria-live="polite" data-status="prayer" hidden><span data-status-text></span><button class="i360-btn i360-btn-sm" type="button" data-retry hidden></button></div>');
  assert.equal(C.statusLine({ id: 'status', keep: true }), '<div class="i360-status" id="status" role="status" aria-live="polite" data-status-keep><span data-status-text></span><button class="i360-btn i360-btn-sm" type="button" data-retry hidden></button></div>');
  assert.equal(C.announcer({ id: 'announce' }), '<span class="sr-only" id="announce" role="status" aria-live="polite"></span>');
  assert.equal(C.emptyState({ id: 'e', class: 'empty-state' }), '<div class="i360-empty empty-state" id="e"></div>');
  assert.equal(C.emptyState({ text: 'لا علامات <بعد>' }), '<div class="i360-empty">لا علامات &lt;بعد></div>');
  assert.throws(() => C.cardHeader({ tone: 'pink', icon: SVG('x'), text: 't' }), /needs a tone/);
  assert.equal(C.cardFooter({ tone: 'quran', part: 'quran', citation: true, reference: 'text', source: 'link', 'source-text': 'AlQuran.cloud', 'source-href': 'https://alquran.cloud/', class: 'mt-md' }),
    '<div class="border-t border-rule pt-md space-y-xs font-bold text-quran mt-md"><p data-target="quran-citation" class="text-base empty:hidden"></p><p data-target="quran-reference" class="text-sm empty:hidden"></p>'
    + '<p class="text-sm"><span data-i18n="sourceLabel">Source</span>: <a data-target="quran-link" href="https://alquran.cloud/" target="_blank" rel="noopener noreferrer" class="underline">AlQuran.cloud</a></p></div>');
  assert.equal(C.cardFooter({ tone: 'hadith', part: 'hadith', reference: 'details', 'reference-i18n': 'refsLabel', chevrons: CHEVRONS }),
    '<div class="border-t border-rule pt-md space-y-xs font-bold text-hadith"><details class="i360-disclosure i360-disclosure-inline text-sm has-[>p:empty]:hidden">'
    + '<summary class="i360-disclosure-head text-base"><span class="i360-disclosure-chevron" aria-hidden="true">' + SVG('l') + SVG('d') + '</span><span class="i360-disclosure-text" data-i18n="refsLabel"></span></summary>'
    + '<p data-target="hadith-reference" class="mt-sm whitespace-pre-line"></p></details></div>');
  assert.throws(() => C.cardFooter({ tone: 'hadith', part: 'hadith', reference: 'details', 'reference-i18n': 'refsLabel' }), /two chevrons/);
  assert.equal(C.cardFooter({ tone: 'converter', part: 'conv', source: 'text' }),
    '<div class="border-t border-rule pt-md space-y-xs font-bold text-converter"><p data-target="conv-source" class="text-sm empty:hidden"></p></div>');
  assert.throws(() => C.cardFooter({ tone: 'quran', part: 'q' }), /at least one row/);
  assert.throws(() => C.cardFooter({ tone: 'pink', part: 'q', citation: true }), /needs a tone/);
  assert.throws(() => C.cardFooter({ tone: 'quran', part: 'q', reference: 'details' }), /reference-i18n/);
  assert.throws(() => C.cardFooter({ tone: 'quran', part: 'q', source: 'link' }), /source-text and source-href/);
  assert.throws(() => C.cardFooter({ tone: 'quran', part: 'q', source: 'image' }), /"link" or "text"/);
  assert.throws(() => C.statusLine({}), /needs its part or id/);
  assert.throws(() => C.field({ kind: 'date' }), /search, number or select/);
  assert.throws(() => C.box('popup', { tag: 'section' }), /a popup is a div/);
  assert.throws(() => C.box('sidebar'), /no container/);
});

test('components: a floating box\'s place is its builder\'s — a pop-up names it, unless a dialog or a tooltip; a toast may rise above the bar', () => {
  assert.equal(C.box('popup', { place: 'below', id: 'l', class: 'lang-list', hidden: true }), '<div class="i360-popup i360-popup-below lang-list" id="l" hidden></div>');
  assert.equal(C.box('popup', { place: 'bar-end', role: 'search' }), '<div class="i360-popup i360-popup-bar-end" role="search"></div>');
  assert.equal(C.box('popup', { variant: 'dialog' }), '<div class="i360-popup i360-popup-dialog"></div>');
  assert.equal(C.box('popup', { tag: 'span', variant: 'tooltip', edge: 'end' }), '<span class="i360-popup i360-popup-tooltip i360-popup-end"></span>');
  assert.equal(C.box('toast', { place: 'above-bar' }), '<div class="i360-toast i360-toast-above-bar" role="status" aria-live="polite"></div>');
  assert.equal(C.box('toast'), '<div class="i360-toast" role="status" aria-live="polite"></div>');
  assert.throws(() => C.box('popup'), /names its place/);
  assert.throws(() => C.box('popup', { place: 'beside' }), /no place "beside"/);
  assert.throws(() => C.box('popup', { variant: 'dialog', place: 'below' }), /has its own place/);
  assert.throws(() => C.box('popup', { place: 'below', edge: 'end' }), /only a tooltip has an edge/);
  assert.throws(() => C.box('popup', { variant: 'tooltip', edge: 'start' }), /no edge "start"/);
  assert.throws(() => C.box('toast', { place: 'below' }), /no place "below"/);
  assert.throws(() => C.box('card', { place: 'below' }), /no place/);
  assert.doesNotMatch(C.box('popup', { place: 'above' }), /\bplace=/, 'the place is a class, not an attribute');
});

test('components: the toolbar and its parts — a header (the app\'s: a div), its variant its own modifier class', () => {
  assert.equal(C.box('toolbar', { variant: 'sticky', html: 'x' }), '<header class="toolbar toolbar-sticky">x</header>');
  assert.equal(C.box('toolbar', { id: 'toolbar' }), '<header class="toolbar" id="toolbar"></header>');
  assert.equal(C.box('toolbar', { tag: 'div', variant: 'bottom', class: 'justify-between' }), '<div class="toolbar toolbar-bottom justify-between"></div>');
  assert.throws(() => C.box('toolbar', { variant: 'floating' }), /no variant/);
  assert.throws(() => C.box('card', { variant: 'sticky' }), /no variant/);
  assert.equal(C.box('toolbarStart'), '<div class="tb-start"></div>');
  assert.equal(C.box('toolbarMain'), '<div class="tb-main"></div>');
  assert.equal(C.box('toolbarEnd'), '<div class="tb-end"></div>');
  assert.equal(C.box('toolbarGroup', { id: 'g' }), '<div class="tb-group" id="g"></div>');
  assert.equal(C.box('toolbarMenu', { id: 'm', hidden: true }), '<div class="i360-popup i360-popup-bar toolbar-menu" id="m" hidden></div>');
  assert.equal(writeComponents('<!--@@TOOLBAR variant="sticky"@@--><!--@@TOOLBAR_START@@-->s<!--@@/TOOLBAR_START@@--><!--@@TOOLBAR_MENU id="m" hidden@@--><!--@@TOOLBAR_GROUP id="g"@@-->x<!--@@/TOOLBAR_GROUP@@--><!--@@/TOOLBAR_MENU@@--><!--@@/TOOLBAR@@-->'),
    '<header class="toolbar toolbar-sticky"><div class="tb-start">s</div><div class="i360-popup i360-popup-bar toolbar-menu" id="m" hidden><div class="tb-group" id="g">x</div></div></header>');
  assert.throws(() => C.ghostButton({ id: 'g' }), /needs an icon, a text or both/);
  assert.throws(() => C.button({ id: 'b' }), /needs an icon, a text or both/);
  assert.throws(() => C.ghostButton({ id: 'm', menu: true, icon: SVG('x') }), /needs its text and aria-controls/);
  assert.equal(C.field({ kind: 'search', id: 'q', 'in-box': true }).slice(0, 34), '<input class="i360-field-input" ty');
  assert.equal(C.box('fieldBox', { class: 'search-input', html: 'x' }), '<div class="i360-field i360-field-search search-input">x</div>');
});

test('components: placeholders are written by the builders; build.js\'s own are left; mistakes stop the build', () => {
  const page = '<!--@@SETTINGS_BUTTONS@@--><!--@@DIVIDER@@--><!--@@GHOST_BUTTON id="b" icon="close" hidden@@--><!--@@TOOLBAR_TITLE id="t"@@--> اسم <!--@@/TOOLBAR_TITLE@@--><!--@@CSP@@-->';
  assert.equal(writeComponents(page, SVG),
    C.settingsButtons() + C.divider() + C.ghostButton({ id: 'b', icon: SVG('close'), hidden: true }) + '<h1 class="tb-title" id="t">اسم</h1><!--@@CSP@@-->');
  assert.equal(writeComponents('<!--@@BUTTON id="b" icon="openFile" text="Open file" text-id="l"@@-->', SVG), C.button({ id: 'b', icon: SVG('openFile'), text: 'Open file', 'text-id': 'l' }));
  assert.equal(writeComponents('<!--@@FIELD_BOX class="s"@@--><!--@@FIELD kind="search" id="q" in-box@@--><!--@@/FIELD_BOX@@-->', SVG), C.box('fieldBox', { class: 's', html: C.field({ kind: 'search', id: 'q', 'in-box': true }) }));
  assert.equal(writeComponents('<!--@@CARD id="c" class="glass"@@--><p><!--@@INSET@@--><!--@@CHIP id="o" text="t"@@--><!--@@/INSET@@--></p><!--@@/CARD@@-->', SVG),
    `<section class="i360-card glass" id="c"><p><div class="i360-inset">${C.chip({ id: 'o', text: 't' })}</div></p></section>`);
  assert.equal(writeComponents('<!--@@INSET@@-->a<!--@@INSET@@-->b<!--@@/INSET@@--><!--@@/INSET@@-->', SVG), '<div class="i360-inset">a<div class="i360-inset">b</div></div>');
  assert.equal(writeComponents('<!--@@BUTTON id="p" icon="pickDate"@@-->', SVG), C.button({ id: 'p', icon: SVG('pickDate') }));
  assert.throws(() => writeComponents('<!--@@GHOST_BUTON id="b"@@-->', SVG), /unknown component/);
  assert.throws(() => writeComponents('<!--@@CARD id="c"@@-->no end', SVG), /unknown component/);
  assert.throws(() => writeComponents('<!--@@GHOST_BUTTON id="b"@@-->', SVG), /needs an icon, a text or both/);
  assert.throws(() => writeComponents('<!--@@TOOLBAR_TITLE@@-->no end'), /unknown component/);
  assert.throws(() => writeComponents('<!--@@GHOST_BUTTON id="b" icon="noSuchMeaning"@@-->'), /not a meaning in src\/icons\.js/);
});

test('components: page-chrome.css has every comment closed, and the ghost button\'s rule is live (not inside a comment)', () => {
  const css = fs.readFileSync(path.join(SRC, 'page-chrome.css'), 'utf8');
  assert.equal((css.match(/\/\*/g) || []).length, (css.match(/\*\//g) || []).length, 'a comment is never closed');
  assert.match(css.replace(/\/\*[\s\S]*?\*\//g, ''), /\.i360-btn-ghost\s*\{/, '.i360-btn-ghost { … } is missing or commented out');
});

test('components: Daily Reflection\'s verse, hadith and converter cards end with the shared footer, nothing hand-written', () => {
  const html = fs.readFileSync(path.join(ROOT, 'src', 'day.src.html'), 'utf8');
  for (const part of ['quran', 'hadith', 'conv']) assert.match(html, new RegExp(`<!--@@CARD_FOOTER [^@]*part="${part}"`), part);
  assert.doesNotMatch(html, /border-t border-rule pt-md space-y-xs/, 'a footer written by hand');
  assert.doesNotMatch(html, /data-i18n="sourceLabel"/, 'a source line written by hand');
});

test('components: a disclosure — the browser\'s <details>, its heading a row (chevrons, icon, text, count), two levels or inline', () => {
  const head = (inner, cls = '') => `<summary class="i360-disclosure-head${cls}"><span class="i360-disclosure-chevron" aria-hidden="true">${SVG('l')}${SVG('d')}</span>${inner}</summary>`;
  assert.equal(C.disclosure({ text: 'العقيدة', chevrons: CHEVRONS }),
    `<details class="i360-disclosure i360-disclosure-1">${head('<span class="i360-disclosure-text">العقيدة</span>')}</details>`);
  assert.equal(C.disclosure({ level: 2, icon: SVG('i'), text: 'أصول <الدين>', count: true, open: true, id: 'g', class: 'inter', 'head-class': 'safe-sides', chevrons: CHEVRONS, html: '<p>x</p>' }),
    `<details class="i360-disclosure i360-disclosure-2 inter" id="g" open>${head(`<span class="i360-disclosure-icon" aria-hidden="true">${SVG('i')}</span><span class="i360-disclosure-text">أصول &lt;الدين></span><span class="i360-disclosure-count" data-disclosure-count></span>`, ' safe-sides')}<p>x</p></details>`);
  assert.equal(C.disclosure({ inline: true, 'text-i18n': 'refsLabel', chevrons: CHEVRONS }),
    `<details class="i360-disclosure i360-disclosure-inline">${head('<span class="i360-disclosure-text" data-i18n="refsLabel"></span>')}</details>`);
  assert.ok(C.disclosure({ level: '2', text: 'x', chevrons: CHEVRONS }).startsWith('<details class="i360-disclosure i360-disclosure-2"><summary'), 'a placeholder\'s level (text) works too');
  assert.throws(() => C.disclosure({ text: 'x' }), /two chevrons/);
  assert.throws(() => C.disclosure({ chevrons: CHEVRONS }), /needs its text/);
  assert.throws(() => C.disclosure({ level: 3, text: 'x', chevrons: CHEVRONS }), /level is 1 or 2/);
  assert.equal(C.box('rows', { id: 'results' }), '<div class="i360-rows" id="results"></div>');
});

test('components: an icon named by data (the sciences\') is drawn from Lucide\'s nodes, only its shapes, escaped', () => {
  assert.equal(C.dataIcon('book-open', [['path', { d: 'M12 7v14' }], ['circle', { cx: '12', cy: '12', r: '3' }]]),
    '<svg data-lucide="book-open" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 7v14"></path><circle cx="12" cy="12" r="3"></circle></svg>');
  assert.equal(C.dataIcon('x', [['script', { src: 'a' }], ['path', { d: '"><b>', onload: 'x', 'on-x': 'y' }]]),
    '<svg data-lucide="x" viewBox="0 0 24 24" aria-hidden="true"><path d="&quot;>&lt;b>"></path></svg>');
  assert.equal(C.dataIcon('Bad Name', [['path', { d: 'M0 0' }]]), '');
  assert.equal(C.dataIcon('x', []), '');
  assert.equal(C.dataIcon('x', null), '');
});

// A control written outside the builders — in a page's markup or a page script's text — fails, but the
// listed ones, each with its reason (an entry no longer met fails too). Adding one is a decision, not a
// fix (ARCHITECTURE.md §8, Components and icons).
const CONTROL = 'button|input|select|textarea|dialog|details|summary';
const OWN_CONTROLS = exceptions(import.meta.url, 'OWN_CONTROLS', {});
function ownControls(file, text) {
  const tags = [];
  if (file.endsWith('.html')) for (const m of markup(text).replace(/<!--[\s\S]*?-->/g, '').matchAll(new RegExp(`<(${CONTROL})\\b`, 'g'))) tags.push(m[1]);
  else {
    for (const s of stringsOf(text)) for (const m of s.matchAll(new RegExp(`<(${CONTROL})\\b`, 'g'))) tags.push(m[1]);
    for (const m of text.matchAll(new RegExp(`\\b(?:el|createElement)\\(\\s*['"](${CONTROL})['"]|\\btag:\\s*['"](${CONTROL})['"]`, 'g'))) tags.push(m[1] || m[2]);
  }
  return tags.reduce((n, t) => ({ ...n, [t]: (n[t] || 0) + 1 }), {});
}

test('components: every control comes from its builder — no page or page script writes a button, field, dialog or disclosure itself', () => {
  const files = fs.readdirSync(SRC, { recursive: true }).filter((f) => /\.(html|js)$/.test(f) && f !== 'components.js');
  for (const f of files) {
    const found = ownControls(f, fs.readFileSync(path.join(SRC, f), 'utf8'));
    OWN_CONTROLS.check(found, { scope: f, unlisted: `${f}: use the builders (button(), field(), disclosure()… or their placeholders), or list it in OWN_CONTROLS with why` });
  }
  assert.deepEqual(OWN_CONTROLS.scopes().filter((f) => !files.includes(f)), [], 'OWN_CONTROLS names a file that isn\'t there');
  assert.throws(() => C.box('card', { tag: 'details' }), /not a details/);
});

test('components: the controls guard sees a planted control of each kind', () => {
  for (const t of CONTROL.split('|')) {
    assert.deepEqual(ownControls('x.html', `<p><${t} id="a"></p><!-- <${t}> --><!--@@BUTTON id="b"@@-->`), { [t]: 1 }, `${t} in markup`);
    assert.deepEqual(ownControls('x.js', `// <${t}>\nconst h = \`<${t} class="x">\`; el('${t}');`), { [t]: 2 }, `${t} in a script`);
  }
  assert.throws(() => OWN_CONTROLS.check({ button: 1 }, { scope: 'x.html', unlisted: 'planted' }), /planted/, 'a control not listed');
  const listed = planted('OWN_CONTROLS', { 'x.html': { button: [2, 'a planted reason'] } });
  assert.deepEqual([listed.unlisted({ button: 2 }, 'x.html'), listed.unlisted({ button: 3 }, 'x.html'), listed.unused({}, 'x.html')], [[], ['button: 3'], ['button']], 'its count met, another count, no longer there');
});

test('components: a result row — where it is and what it says, stacked (search results) or inline (contents, bookmarks)', () => {
  assert.equal(C.resultRow({ href: '/md/x', class: 'hit', where: 'ص 1', more: 'مواضع: 3', snippet: { before: 'قال <', hit: 'العلم', after: '> نور' } }),
    '<a class="i360-list-item i360-result i360-result-stacked hit" href="/md/x"><span class="i360-result-where"><span>ص 1</span><span class="i360-result-more">مواضع: 3</span></span>'
    + '<span class="i360-result-text" dir="auto">قال &lt;<mark>العلم</mark>> نور</span></a>');
  assert.equal(C.resultRow({ snippet: { before: '', hit: 'x', after: '' } }),
    '<button class="i360-list-item i360-result i360-result-stacked" type="button"><span class="i360-result-text" dir="auto"><mark>x</mark></span></button>', 'no where: no line for it');
  assert.equal(C.resultRow({ layout: 'inline', level: 3, class: 'panel-item', text: 'فصل', where: 'ص 7' }),
    '<button class="i360-list-item i360-result i360-result-inline i360-result-level-3 panel-item" type="button"><span class="i360-result-text" dir="auto">فصل</span><span class="i360-result-where"><span>ص 7</span></span></button>');
  assert.throws(() => C.resultRow({ where: 'ص 1' }), /text or snippet/);
  assert.throws(() => C.resultRow({ layout: 'grid', text: 'x' }), /stacked or inline/);
  assert.throws(() => C.resultRow({ text: 'x', level: 1 }), /inline result row/);
  assert.throws(() => C.resultRow({ layout: 'inline', text: 'x', level: 5 }), /inline result row/);
  assert.equal(C.box('card', { tag: 'article', class: 'page-sheet' }), '<article class="i360-card page-sheet"></article>');
  assert.equal(C.CLASS.card, 'i360-card');
});

test('components: a progress row (its words and bar, filled by setProgress) and a floating button (an icon pinned to a corner)', () => {
  assert.equal(C.progressRow({ id: 'progress', class: 'progress safe-sides' }),
    '<div class="i360-progress progress safe-sides" id="progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" hidden><span class="i360-progress-text" data-progress-text></span>'
    + '<span class="i360-progress-track"><span class="i360-progress-fill" data-progress-fill></span></span></div>');
  assert.equal(C.floatingButton({ id: 'btn-exit-reading', icon: SVG('x'), class: 'exit-reading' }),
    `<button class="i360-fab i360-fab-top-end exit-reading" type="button" id="btn-exit-reading">${SVG('x')}</button>`);
  assert.equal(C.floatingButton({ icon: SVG('x'), corner: 'bottom-start', label: 'أعلى' }),
    `<button class="i360-fab i360-fab-bottom-start" type="button" title="أعلى" aria-label="أعلى">${SVG('x')}</button>`);
  assert.throws(() => C.floatingButton({ label: 'x' }), /needs its icon/);
  assert.throws(() => C.floatingButton({ icon: SVG('x'), corner: 'middle' }), /corner is top-end/);
});
