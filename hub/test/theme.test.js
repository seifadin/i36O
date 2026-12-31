import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import { mixOklab, check, fallbackCss, themeBlocks, THEME_CSS } from '../theme/fallbacks.js';

const SITE = path.join(import.meta.dirname, '..', 'theme', 'site');
const css = fs.readFileSync(THEME_CSS, 'utf8');

test('OKLab mixing matches CSS color-mix', () => {
  assert.equal(mixOklab('#FAF7F2', 'black', 5), '#EAE7E2');   // the first frame value (2026-10-17)
  assert.equal(mixOklab('#FAF7F2', 'black', 2.5), '#F2EFEA');  // the frame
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

test('theme.css: a page with no data-theme gets the dark theme\'s colours on a device in dark mode', () => {
  const again = /@media \(prefers-color-scheme: dark\) \{\s*:root:not\(\[data-theme\]\) \{([^{}]*)\}\s*\}/;
  const colours = (body) => [...body.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([\w-]+)\s*:\s*([^;]+);/g)].map(d => [d[1], d[2]]);
  const second = colours(again.exec(css)[1]);
  assert.deepEqual(second, colours(/\n\[data-theme="dark"\] \{([^{}]*)\}/.exec(css)[1]));
  assert.ok(second.length > 40);
  assert.equal(css.match(/prefers-color-scheme/g).length, 1, 'one block for the device: another would change its colours unseen');
  assert.deepEqual(themeBlocks(css).map(b => b.selector.replace(/\s+/g, ' ')), [':root, [data-theme="light"]', '[data-theme="sepia"]', '[data-theme="dark"]'], 'one block per theme');
  // After the derived light colours, which have the same weight
  assert.ok(css.search(again) > css.indexOf('@supports (color: color-mix'));
  // A dark colour changed in its own block makes the second stale, and --write updates it
  const text = `--i360-text: ${second.find(([k]) => k === '--i360-text')[1]};`;
  const edited = css.replace(text, '--i360-text: #123456;');
  assert.equal(check(edited).results.at(-1).ok, false);
  assert.equal(check(edited).fixed, css.replaceAll(text, '--i360-text: #123456;'));
});

// The values set once, in the light block: fonts, sizes, spacing, shapes, motion, layers (ARCHITECTURE.md §8).
const SET_ONCE = /^--i360-(font|toolbar-h$|text-size|line-height|line-width|bar-width|space-|gap$|tap-min$|cell-padding$|radius-|toolbar-shadow$|popup-shadow$|icon-size|content-width$|disabled-opacity$|speed|layer-)/;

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
  // block, not swap: no reflow when Amiri arrives (ARCHITECTURE.md §8)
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

// --- botpress.css: every text of the bot readable on its background (WCAG 2.2, 1.4.3: at least 4.5) ---

const CONTRAST = 4.5;
const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [dark, light] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (light + 0.05) / (dark + 0.05);
};

// The webchat's own text and background pairs, read from its stylesheet (v3.7, 2026-12-27): a part's text
// colour, then what it stands on, each as "Botpress's exact selector: the variable it gives it" ("fixed" where
// Botpress writes a colour of its own, so botpress.css must set it). botpress.css's own rule for that selector,
// where it has one, comes before the variable; a place in (brackets) follows its variable alone. Icons are held
// to the same number, but for the location pin (a picture) and the notification's sign (the notification's colour).
const BOT_PAIRS = [
  ['.bpContainer: --bpGray-900', '.bpContainer: --bpGray-1'],
  ['.bpNotificationContainer: fixed', '.bpNotificationContainer: --bpGray-1'],
  ['.bpNotificationTitle: --bpGray-900', '.bpNotificationContainer: --bpGray-1'],
  ['.bpNotificationDescription: --bpGray-800', '.bpNotificationContainer: --bpGray-1'],
  ['.bpNotificationCloseIcon:hover: --bpGray-700', '.bpNotificationContainer: --bpGray-1'],
  // The box you type in
  ['.bpComposerInput: --bpGray-900', '.bpComposerContainer: --bpGray-50'],
  ['.bpComposerInput::placeholder: --bpGray-500', '.bpComposerContainer: --bpGray-50'],
  ['.bpComposerContainer[data-disabled="true"]: --bpGray-500', '.bpComposerContainer[data-disabled="true"]: --bpGray-100'],
  ['.bpComposerUploadButton: --bpGray-600', '.bpComposerContainer: --bpGray-50'],
  ['.bpComposerVoiceButton: --bpGray-600', '.bpComposerContainer: --bpGray-50'],
  ['.bpComposerVoiceButton: --bpGray-600', '.bpComposerVoiceButton:hover: --bpGray-100'],
  ['(the listening microphone, its pulse at rest): --bpGray-600', '(the same): --bpPrimary-100'],
  ['(the listening microphone, its pulse at full): --bpGray-800', '(the same): --bpPrimary-400'],
  ['.bpComposerContainer[data-disabled="false"] .bpComposerUploadButton:hover: --bpGray-700', '.bpComposerContainer[data-disabled="false"] .bpComposerUploadButton:hover: --bpGray-100'],
  ['.bpDropzoneOverlay: fixed', '.bpDropzoneOverlay: fixed'],
  ['.bpComposerUploadButtonIcon: --bpGray-800', '.bpComposerUploadButtonIcon: --bpGray-100'],
  ['.bpComposerContainer[data-disabled="false"] .bpComposerUploadButtonIcon:hover: --bpGray-700', '.bpComposerContainer[data-disabled="false"] .bpComposerUploadButtonIcon:hover: --bpGray-200'],
  ['.bpComposerSendButton: --send-button-text', '.bpComposerSendButton: --send-button-bg'],
  ['.bpComposerSendButton: --send-button-text', '.bpComposerContainer[data-disabled="false"] .bpComposerSendButton:hover: --send-button-bg-hover'],
  ['.bpComposerFooter: --bpGray-400', '.bpContainer: --bpGray-1'],
  ['.bpComposerFooter:hover a: --bpGray-500', '.bpContainer: --bpGray-1'],
  ['.bpComposerInputLoader: --bpGray-600', '.bpComposerContainer: --bpGray-50'],
  ['.bpComposerFileIcon: --bpPrimary-600', '.bpComposerFileIconWrapper: --bpPrimary-100'],
  ['.bpComposerFileName: --bpGray-900', '.bpComposerFileAttachement: --bpGray-1'],
  ['.bpComposerFileExtension: --bpGray-600', '.bpComposerFileAttachement: --bpGray-1'],
  ['.bpComposerFileAttachement[data-status="error"] .bpComposerFileExtension: --bpError', '.bpComposerFileAttachement: --bpGray-1'],
  ['.bpComposerFileRemoveIcon: --bpGray-600', '.bpComposerFileRemoveIcon: --bpGray-100'],
  ['.bpComposerFileErrorIcon: --bpError', '.bpComposerFileErrorIcon: --bpGray-1'],
  // Header, floating button, start page; the share page's top bar
  ['div:has(> div > [data-sidebar="trigger"]): --bpGray-900', 'div:has(> div > [data-sidebar="trigger"]): --bpGray-1'],
  ['div:has(> div > [data-sidebar="trigger"]) button:hover: --bpGray-900', 'div:has(> div > [data-sidebar="trigger"]) button:hover: --bpGray-100'],
  // …and its sidebar, the list of conversations
  ['[data-sidebar][data-sidebar="sidebar"]: fixed', '[data-sidebar][data-sidebar="sidebar"]: fixed'],
  ['[data-sidebar][data-sidebar="group-label"]: fixed', '[data-sidebar][data-sidebar="sidebar"]: fixed'],
  ['[data-sidebar][data-sidebar="menu-button"]:hover: fixed', '[data-sidebar][data-sidebar="menu-button"]:hover: fixed'],
  ['[data-sidebar][data-sidebar="menu-button"][data-active="true"]: fixed', '[data-sidebar][data-sidebar="menu-button"][data-active="true"]: fixed'],
  ['.bpHeaderContentTitle: --header-title', '.bpHeaderContainer: --header-bg'],
  ['.bpHeaderContentTitle: --header-title', '.bpHeaderContainer:not([data-disabled]) .bpHeaderContentContainer:hover: --header-bg-hover'],
  ['.bpHeaderContentDescription: --header-description', '.bpHeaderContainer: --header-bg'],
  ['.bpHeaderContentDescription: --header-description', '.bpHeaderContainer:not([data-disabled]) .bpHeaderContentContainer:hover: --header-bg-hover'],
  ['.bpHeaderContentActionsIcons: --header-description', '.bpHeaderContentActionsIcons:hover: --header-hover-dark'],
  ['(the open header, its lines): --header-description', '.bpHeaderContainer: --header-bg'],
  ['(the open header, a line pointed at): --header-title', '.bpHeaderContainer: --header-bg'],
  ['(the open header, its icons): --header-description-icon', '.bpHeaderContainer: --header-bg'],
  ['(the open header, its links): --header-description-link', '.bpHeaderContainer: --header-bg'],
  ['.bpHeaderContentAvatarFallback: --header-avatar-text', '.bpHeaderContentAvatarFallback: --header-avatar-bg'],
  ['(the floating button\'s icon): --fab-icon', '.bpFabContainer: --fab-bg'],
  ['(the floating button\'s icon): --fab-icon', '.bpFabContainer:hover: --fab-bg-hover'],
  ['.bpMessageAvatarFallback: --bpPrimary-50', '.bpMessageAvatarFallback: --bpPrimary-600'],
  ['.bpMessageListMarqueeAvatarFallback: --bpPrimary-50', '.bpMessageListMarqueeAvatarFallback: --bpPrimary-600'],
  // Messages
  ['.bpMessageListContainer: --bpGray-900', '.bpMessageListContainer: --bpGray-1'],
  ...['.bpContainer: --bpGray-1', '.bpMessageListContainer: --bpGray-1'].flatMap(list => [
    ['.bpMessageListMarqueeTitle: --bpGray-800', list],
    ['.bpMessageListMarqueeDescription: --bpGray-500', list],
    ['.bpMessageContainer[data-direction="system"]: --bpGray-800', list],
    ['.bpMessageDeliveryStatusLabel: --bpGray-600', list],
    ['.bpMessageListHeaderMessage: --bpGray-600', list]
  ]),
  ['(the scroll-down arrow): --bpGray-500', '.bpMessageListContainer .bpMessageListScrollDownButton: --bpGray-100'],
  ['(the scroll-down arrow): --bpGray-500', '.bpMessageListContainer .bpMessageListScrollDownButton:hover: --bpGray-200'],
  ['(the typing dots): --bpGray-800', '.bpTypingIndicatorContainer: --bpGray-100'],
  ['(the typing dots): --bpGray-400', '.bpTypingIndicatorContainer: --bpGray-100'],
  ...['incoming: --bpGray-100', 'outgoing: --message-bg'].flatMap((d) => {
    const [side, bg] = d.split(': ');
    const bubble = `.bpMessageBlocksBubble[data-direction="${side}"]`;
    const code = side === 'outgoing' ? '.bpMessageContainer[data-direction="outgoing"] .bpMessageBlocksTextCode: --bpPrimary-400' : '.bpMessageBlocksTextCode: --bpGray-300';
    const block = side === 'outgoing' ? '.bpMessageContainer[data-direction="outgoing"] .bpMessageBlocksTextCodeBlock: --bpPrimary-50' : '.bpMessageBlocksTextCodeBlock: --bpGray-50';
    return [
      [`${bubble}: ${side === 'outgoing' ? '--message-text' : '--bpGray-900'}`, `${bubble}: ${bg}`],
      ['.bpMessageBlocksTextLink: --bpPrimary-600', `${bubble}: ${bg}`],
      ...[1, 2, 3, 4].map(n => [`.bpMessageBlocksTextHeading${n}: --bpGray-900`, `${bubble}: ${bg}`]),
      ['.bpMessageBlocksTextCode: --bpGray-900', code],
      ['.bpMessageBlocksTextCode: --bpGray-900', block],
      ['.bpMessageBlocksTextCodeBlock: --bpGray-900', block],
      [block.replace(/--.*/, '--bpGray-950'), block],
      ['(a list\'s bullets): --bpGray-800', `${bubble}: ${bg}`],
      ['(a list\'s numbers; bullets in your message): --bpPrimary-950', `${bubble}: ${bg}`]
    ];
  }),
  ['.bpMessageBlocksTextTableHeader: --bpGray-900', '.bpMessageBlocksTextTableHeader: --bpGray-100'],
  ['.bpMessageBlocksTextLink: --bpPrimary-600', '.bpMessageBlocksTextTableHeader: --bpGray-100'],
  ['.bpMessageBlocksTextCodeBlockContainer: --bpGray-900', '.bpMessageBlocksTextCodeBlockContainer: --bpGray-50'],
  ['.bpMessageBlocksTextCodeBlockTitle: --bpGray-900', '.bpMessageBlocksTextCodeBlockTitle: --bpGray-200'],
  ['.bpMessageBlocksTextCodeBlockCopyIcon: --bpGray-800', '.bpMessageBlocksTextCodeBlockTitle: --bpGray-200'],
  ['.bpMessageBlocksTextCodeBlockCopyIcon: --bpGray-800', '.bpMessageBlocksTextCodeBlockCopyIcon:hover: --bpGray-300'],
  ['.bpMessageBlocksBubbleFeedbackIcon: --bpGray-500', '.bpMessageBlocksBubbleFeedbackContainer: --bpGray-1'],
  ['.bpMessageBlocksBubbleFeedbackIcon[data-selected="true"]: --bpPrimary-600', '.bpMessageBlocksBubbleFeedbackContainer: --bpGray-1'],
  ['.bpMessageBlocksBubbleFeedbackFormSubmitButton: --bpGray-1', '.bpMessageBlocksBubbleFeedbackFormSubmitButton: --bpPrimary-600'],
  // What a message offers: buttons, lists, files, places
  ['.bpMessageBlocksButton: --button-text', '.bpMessageBlocksButton: --button-bg'],
  ['.bpMessageBlocksButton: --button-text', '.bpMessageBlocksButton:hover: --button-bg-hover'],
  ['.bpMessageBlocksButton[data-activated]:disabled: --button-text', '.bpMessageBlocksButton[data-activated]:disabled: --button-bg'],
  ['.bpMessageBlocksButton[data-group-activated]: --bpGray-600', '.bpMessageBlocksButton[data-group-activated]: --bpGray-100'],
  ['.bpMessageBlocksCarouselBackButton: --bpGray-100', '.bpMessageBlocksCarouselBackButton: --bpGray-300'],
  ['.bpMessageBlocksCarouselNextButton: --bpGray-100', '.bpMessageBlocksCarouselNextButton: --bpGray-300'],
  ['.bpMessageBlocksCarouselBackButton:hover: --bpGray-1', '.bpMessageBlocksCarouselBackButton:hover: --bpGray-400'],
  ['.bpMessageBlocksCarouselNextButton:hover: --bpGray-1', '.bpMessageBlocksCarouselNextButton:hover: --bpGray-400'],
  ['.bpMessageBlocksDropdownButtonContainer: --bpGray-900', '.bpMessageBlocksDropdownButtonContainer: --bpGray-1'],
  ['.bpMessageBlocksDropdownButtonContainer[data-disabled="true"]: --bpGray-700', '.bpMessageBlocksDropdownButtonContainer: --bpGray-1'],
  ['.bpMessageBlocksDropdownContentItem: --bpGray-800', '.bpMessageBlocksDropdownContentContainer: --bpGray-1'],
  ['.bpMessageBlocksDropdownContentItem:hover: --bpGray-900', '.bpMessageBlocksDropdownContentItem:hover: --bpGray-100'],
  ['.bpMessageBlocksFileContainer: --bpGray-900', '.bpMessageBlocksFileContainer: --bpGray-100'],
  ['.bpMessageBlocksFileContainer:hover: --bpGray-950', '.bpMessageBlocksFileContainer:hover: --bpGray-200'],
  ['.bpMessageBlocksFileIcon: --bpPrimary-800', '.bpMessageBlocksFileContainer: --bpGray-100'],
  ['.bpMessageBlocksFileIcon: --bpPrimary-800', '.bpMessageBlocksFileContainer:hover: --bpGray-200'],
  ['.bpMessageBlocksImageImage[data-error="true"]: --bpGray-200', '.bpContainer: --bpGray-1'],
  ['.bpMessageBlocksLocationTitle: --bpGray-900', '.bpMessageBlocksLocationContainer: --bpGray-100'],
  ['.bpMessageBlocksLocationTitle: --bpGray-900', '.bpMessageBlocksLocationContainer:hover: --bpGray-200'],
  ['.bpMessageBlocksLocationContainer:hover: --bpGray-950', '.bpMessageBlocksLocationContainer:hover: --bpGray-200'],
  // Dialogs, errors, the preview, the list of conversations
  ['.bpModalTitle: --bpGray-900', '.bpModalContainer: --bpGray-50'],
  ['.bpModalContainer: --bpGray-900', '.bpModalContainer: --bpGray-50'],
  ['.bpModalContentContainer: --bpGray-900', '.bpModalContainer: --bpGray-50'],
  ['.bpModalDescription: --bpGray-600', '.bpModalContainer: --bpGray-50'],
  ['.bpReset ::placeholder: fixed', '.bpModalContainer: --bpGray-50'],
  ['.bpModalButtonConfirm: --message-text', '.bpModalButtonConfirm: --modal-submit-bg'],
  ['.bpModalButtonConfirm: --message-text', '.bpModalButtonConfirm:hover: --modal-submit-bg-hover'],
  ['.bpModalButtonCancel: --bpGray-900', '.bpModalButtonCancel: --bpGray-100'],
  ['.bpModalButtonCancel: --bpGray-900', '.bpModalButtonCancel:hover: --bpGray-200'],
  ['.bpErrorHeader: --error-header-text', '.bpErrorHeader: --error-header-bg'],
  ['.bpErrorHeaderActions: --error-header-text', '.bpErrorHeaderActions: --error-header-bg'],
  ['.bpErrorTitle: --error-content-title', '.bpErrorContainer: --bpGray-1'],
  ['.bpErrorMessage: --error-content-message', '.bpErrorContainer: --bpGray-1'],
  ['.bpErrorIcon: --error-content-icon', '.bpErrorContainer: --bpGray-1'],
  ['.bpErrorId: --bpGray-200', '.bpErrorContainer: --bpGray-1'],
  ['.bpMessagePreviewMessage: --bpGray-600', '.bpMessagePreviewContainer: --bpGray-1'],
  ['.bpMessagePreviewDescription: --bpGray-500', '.bpMessagePreviewContainer: --bpGray-1'],
  ['.bpMessagePreviewCloseButton: --bpGray-400', '.bpMessagePreviewContainer: --bpGray-1'],
  ['.bpMessagePreviewCloseButton:hover: --bpGray-600', '.bpMessagePreviewContainer: --bpGray-1'],
  ['.bpMessagePreviewAvatarFallback: --header-avatar-text', '.bpMessagePreviewAvatarFallback: --header-avatar-bg'],
  ['.bpConversationHistoryHeader: --header-title', '.bpConversationHistoryHeader: --header-bg'],
  ['.bpConversationHistoryNewConversationButton: --message-text', '.bpConversationHistoryNewConversationButton: --modal-submit-bg'],
  ['.bpConversationHistoryNewConversationButton: --message-text', '.bpConversationHistoryNewConversationButton:hover: --modal-submit-bg-hover'],
  ['.bpConversationHistoryNewConversationButton: --message-text', '.bpConversationHistoryNewConversationButton:active: --modal-submit-bg-hover'],
  ['.bpConversationHistoryLoaderContainer: --bpGray-400', '.bpContainer: --bpGray-1'],
  ['.bpConversationHistoryConversationAvatarFallback: --header-avatar-text', '.bpConversationHistoryConversationAvatarFallback: --header-avatar-bg'],
  ['.bpConversationHistoryConversationUserAvatarFallback: --bpGray-600', '.bpConversationHistoryConversationUserAvatarFallback: --bpGray-200'],
  ...['.bpContainer: --bpGray-1', '.bpConversationHistoryConversationContainer:hover: --bpGray-100', '.bpConversationHistoryConversationContainer[data-active]: --bpGray-200'].flatMap(row => [
    ['.bpConversationHistoryConversationName: --bpGray-800', row],
    ['.bpConversationHistoryConversationTimestamp: --bpGray-500', row],
    ['.bpConversationHistoryConversationChevron: --bpGray-400', row]
  ])
];

// The properties botpress.css may set beside its colours: none of them sets or fades a colour.
const BOT_PLAIN = new Set(['font-family', 'font-weight', 'line-height', 'text-align', 'unicode-bidi', 'direction', 'list-style-position',
  'padding', 'padding-inline-start', 'border', 'border-bottom', 'border-radius', 'border-collapse', 'overflow-x']);
const BOT_FIXED = { 'text-decoration': 'underline', opacity: '1', filter: 'none' };

// What is wrong with a botpress.css: a pair too close, in light or in dark, and anything the pairs can't judge. So the file is kept to
// plain rules (nothing nested, no @ rule but its import): Botpress's variables, all in one block, and colours by
// theme name, as color on a text of the pairs or background-color on a background of theirs.
const BOT_BLOCK = [':root', '.bpContainer', '.bpReset'];
function botLook(sheet, theme = css) {
  const [light, dark] = [':root', '[data-theme="dark"]'].map(s => themeBlocks(theme).find(b => b.selector.startsWith(s)).vars);
  const modes = { light, dark: { ...light, ...dark } };
  const plain = sheet.replace(/\/\*[\s\S]*?\*\//g, '').replace('@import url("theme.css");', '');
  const rules = {}, unjudged = [];
  const side = (i) => new Set(BOT_PAIRS.map(p => p[i].replace(/: (--[\w-]+|fixed)$/, '')).filter(s => !s.startsWith('(')));
  const named = { color: side(0), 'background-color': side(1) };
  const judged = (s, k, v) => (k.startsWith('--') ? !k.startsWith('--i360-') && BOT_BLOCK.includes(s) && v.endsWith(' !important')
    : !/[!"']/.test(v) && (named[k]?.has(s) || BOT_PLAIN.has(k) || BOT_FIXED[k] === v));
  const rest = plain.replace(/([^{}]+)\{([^{}]*)\}/g, (_, selectors, body) => {
    for (const s of selectors.split(',').map(x => x.trim())) {
      for (const d of body.split(';').map(x => x.trim()).filter(Boolean)) {
        const [k, v] = [d.slice(0, d.indexOf(':')).trim(), d.slice(d.indexOf(':') + 1).trim()];
        if (!judged(s, k, v)) unjudged.push(`${s} { ${d} }`);
        (rules[s] ||= {})[k] = v;
      }
    }
    return '';
  }).trim();
  if (rest) unjudged.push(`not a plain rule: ${rest}`);
  const colour = (mode, value) => {
    const hex = modes[mode][/^var\((--i360-[\w-]+)\)( !important)?$/.exec(value)?.[1]];
    assert.match(String(hex), /^#[0-9a-f]{6}$/i, `${value}: not a plain colour of the ${mode} theme`);
    return hex;
  };
  const of = (mode, place, property) => {
    const [, selector, variable] = /^(.*): (--[\w-]+|fixed)$/.exec(place);
    const value = rules[selector]?.[property] ?? rules[':root']?.[variable];
    assert.ok(value, `${place}: botpress.css sets no ${property} for it`);
    return colour(mode, value);
  };
  const tooClose = Object.keys(modes).flatMap(mode => BOT_PAIRS
    .map(([text, on]) => ({ text, on, ratio: contrast(of(mode, text, 'color'), of(mode, on, 'background-color')) }))
    .filter(p => p.ratio < CONTRAST).map(p => `${mode}: ${p.text} on ${p.on}: ${p.ratio.toFixed(2)}`));
  return { rules, tooClose, unjudged };
}

const botCss = fs.readFileSync(path.join(SITE, 'botpress.css'), 'utf8');

test('botpress.css: every text of the bot has enough contrast with its background', () => {
  assert.equal(contrast('#000000', '#ffffff'), 21);
  const { rules, tooClose, unjudged } = botLook(botCss);
  assert.deepEqual(tooClose, []);
  assert.deepEqual(unjudged, [], 'botpress.css holds a rule the pairs can\'t judge: see botLook()');
  // A link has the text's colour, so its line is what shows it.
  assert.equal(rules['.bpMessageBlocksTextLink']['text-decoration'], 'underline', 'a link must keep its line');
  // Botpress fades a file while it loads or after it failed.
  for (const part of ['Icon', 'Metadata', 'Name']) {
    const file = rules[`.bpComposerFileAttachement[data-status] .bpComposerFile${part}`];
    assert.deepEqual([file?.opacity, file?.filter], ['1', 'none'], `a file's ${part} must not fade`);
  }
});

test('botpress.css: its colours reach every part of the chat, over Botpress\'s own light or dark ones', () => {
  const { rules } = botLook(botCss);
  const variables = (s) => Object.entries(rules[s] || {}).filter(([k]) => k.startsWith('--'));
  assert.ok(variables(':root').length > 0);
  for (const s of ['.bpContainer', '.bpReset']) assert.deepEqual(variables(s), variables(':root'), `${s} must set them too`);
  for (const [k, v] of variables(':root')) assert.match(v, / !important$/, `${k}: Botpress's own value would win`);
});

test('botpress.css: the contrast guard sees text too close to its background', () => {
  const planted = (from, to, theme) => { assert.ok(botCss.includes(from), from); return botLook(botCss.replace(from, to), theme).tooClose.join('\n'); };
  assert.match(planted('--message-text: var(--i360-text)', '--message-text: var(--i360-bg)'), /outgoing.*--message-text/);
  // The button's text falls back to the text colour: planted on an accent of that same colour
  const [, text] = /--i360-text: ([^;]+);/.exec(css);
  const accentAsText = css.replace(/--i360-accent: [^;]+;/, `--i360-accent: ${text};`);
  assert.match(planted('.bpModalButtonConfirm,\n', '', accentAsText), /\.bpModalButtonConfirm: --message-text .*1\.00/);
  assert.match(planted('--bpGray-900: var(--i360-text)', '--bpGray-900: var(--i360-surface)'), /\.bpComposerInput: /);
  assert.match(planted('--bpPrimary-400: var(--i360-rule)', '--bpPrimary-400: var(--i360-text)'), /listening microphone.*1\.00/);
  assert.throws(() => planted('.bpDropzoneOverlay {', '.bpDropzone {'), /\.bpDropzoneOverlay: fixed: botpress\.css sets no color/);
  // In dark alone: a theme whose dark muted text is as dark as what it stands on
  const darkAt = css.indexOf('\n[data-theme="dark"] {');
  const [, hover] = /--i360-hover: ([^;]+);/.exec(css.slice(darkAt));
  const dimmed = botLook(botCss, css.slice(0, darkAt) + css.slice(darkAt).replace(/--i360-muted: [^;]+;/, `--i360-muted: ${hover};`)).tooClose;
  assert.ok(dimmed.length > 0 && dimmed.every(l => l.startsWith('dark: ')), dimmed.join('\n'));
  assert.match(planted('--bpPrimary-950: var(--i360-text)', '--bpPrimary-950: var(--i360-hover)'), /a list's numbers/);
  const faults = (sheet) => { const { tooClose, unjudged } = botLook(sheet); return tooClose.length + unjudged.length; };
  const now = faults(botCss);
  const bad = 'var(--i360-bg)';
  for (const rule of [`.bpModalContainer { background: ${bad}; }`, `.bpModalContainer { background-image: linear-gradient(${bad}, ${bad}); }`,
    '.bpModalTitle { background-color: var(--i360-text); }', `.bpModalContainer { color: ${bad}; }`, `.bpContainer .bpModalTitle { color: ${bad}; }`,
    `.bpModalTitle:hover { color: ${bad}; }`, `.bpComposerSendButton:hover { background-color: ${bad}; }`, `.bpModalTitle { COLOR: ${bad}; }`,
    `.bpModalTitle { color: ${bad} !important; }`, `.bpModalContainer { --bpGray-900: ${bad} !important; }`, '.bpModalTitle { opacity: 0.05; }',
    '.bpModalTitle { visibility: hidden; }', '.bpMessageBlocksTextLink:hover { text-decoration: none; }',
    `:root, .bpContainer, .bpReset { --i360-text: ${bad} !important; }`, `.bpModalTitle { font-family: "/*"; color: ${bad}; padding: "*/"; }`,
    `.bpMessageListContainer { background-color: var(--i360-text); color: ${bad}; }`,
    `.bpMessageBlocksFileContainer:hover { background-color: var(--i360-text); color: ${bad}; }`,
    `@media (max-width: 1px) { .bpModalTitle { color: ${bad}; } }`, `.bpModalTitle { color: ${bad}; &:hover { padding: 0; } }`]) {
    assert.ok(faults(`${botCss}\n${rule}`) > now, `let through: ${rule}`);
  }
});

test('theme.css: a text box\'s edge and a switch\'s track are seen in every theme (3:1), and text on the event tile is read (4.5:1)', () => {
  const themes = themeBlocks(css);
  assert.equal(themes.length, 3);
  for (const { selector, vars } of themes) {
    for (const on of ['--i360-bg', '--i360-input', '--i360-on-accent']) {
      assert.ok(contrast(vars['--i360-control-edge'], vars[on]) >= 3, `${selector}: the edge on ${on}`);
    }
  }
  assert.ok(contrast(themes[0].vars['--i360-muted'], themes[0].vars['--i360-event-bg']) >= 4.5);
  assert.ok(contrast('#CBD5E1', themes[0].vars['--i360-bg']) < 3, 'the line\'s own colour, used before, is too faint');
});

test('theme.css: every text colour is read on the page, and on the frame round it (4.5:1), and every card\'s icon on its tile (3:1), in every theme', () => {
  const TEXT = ['text', 'muted', 'link', 'quran', 'accent', 'danger', 'hadith', 'prayer', 'event', 'converter'];
  const themes = themeBlocks(css);
  // A tile's colour: as given, or a see-through one (rgba) laid on the page.
  const solid = (v = '', page) => {
    const [r, g, b, a] = (/^rgba\(([^)]*)\)$/.exec(v)?.[1] || '').split(',').map(Number);
    return a === undefined ? v : `#${[r, g, b].map((c, i) => Math.round(c * a + parseInt(page.slice(1 + 2 * i, 3 + 2 * i), 16) * (1 - a)).toString(16).padStart(2, '0')).join('')}`;
  };
  assert.equal(solid('rgba(0, 0, 0, 0.5)', '#ffffff'), '#808080');
  const faint = themes.flatMap(({ selector, vars }) => TEXT.flatMap((name) => [['bg', 4.5], ['frame', 4.5], ['input', 4.5], [`${name}-bg`, 3]]
    .filter(([on, least]) => vars[`--i360-${on}`] && contrast(vars[`--i360-${name}`], solid(vars[`--i360-${on}`], vars['--i360-bg'])) < least)
    .map(([on]) => `${selector}: ${name} on ${on}`)));
  assert.deepEqual(faint, []);
  assert.ok(contrast('#d97706', themes[0].vars['--i360-bg']) < 4.5, 'the hadith colour used before is too faint');
});
