// scripts/icons.js: every page icon is keyed by its meaning (src/icons.js) and drawn as the pinned
// Lucide draws it, nothing is left of Font Awesome, and the app and the hub pin the same Lucide.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import * as icons from '../scripts/icons.js';
import { ICON_SEMANTICS } from '../src/icons.js';
import { exceptions, planted } from './helpers.js';

const ROOT = path.join(import.meta.dirname, '..');
const FAKE = { x: [['path', { d: 'M18 6 6 18' }], ['path', { d: 'm6 6 12 12' }]], plus: [['path', { d: 'M5 12h14' }]] };
const X = '<path d="M18 6 6 18"></path><path d="m6 6 12 12"></path>';
const PLUS = '<path d="M5 12h14"></path>';
const MEANINGS = { close: 'x', add: 'plus', theme: { dark: 'x' } };

test('icons: every page icon has a meaning and is drawn exactly as the pinned Lucide draws its icon', () => {
  for (const rel of icons.PAGES) {
    const problems = icons.check(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
    assert.deepEqual(problems, [], `${rel}: ${problems.map(p => `line ${p.line}: ${p.problem}`).join('; ')} (fix: node scripts/icons.js --write)`);
  }
});

test('icons: the installed Lucide is the version package-lock.json pins', () => {
  assert.equal(JSON.parse(fs.readFileSync(path.join(ROOT, 'package-lock.json'), 'utf8')).packages['node_modules/lucide-static'].version, icons.version());
});

test('icons: the app (lucide-react) and the hub (lucide-static) pin the same Lucide, exactly', () => {
  // Read as files, so this runs where only the hub's packages are installed (the CSE index workflow).
  const hub = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).devDependencies['lucide-static'];
  const app = JSON.parse(fs.readFileSync(path.join(ROOT, '..', 'package.json'), 'utf8')).dependencies['lucide-react'];
  assert.match(hub, /^\d+\.\d+\.\d+$/, `hub/package.json: lucide-static "${hub}" is not an exact version (fix: npm run lucide -- <version>)`);
  assert.equal(app, hub, `package.json: lucide-react "${app}" ≠ hub/package.json: lucide-static "${hub}" (fix: npm run lucide -- <version>)`);
});

test('icons: a missing or unknown meaning, a name other than its meaning\'s, an unknown, visible or changed icon and Font Awesome are each reported', () => {
  const page = [
    `<svg data-icon="close" data-lucide="x" viewBox="0 0 24 24" aria-hidden="true">${X}</svg>`,
    `<svg data-icon="theme.dark" data-lucide="x" aria-hidden="true">${X}</svg>`,
    `<svg data-lucide="x" viewBox="0 0 24 24" aria-hidden="true">${X}</svg>`,
    `<svg data-icon="nope" data-lucide="x" aria-hidden="true">${X}</svg>`,
    `<svg data-icon="close" data-lucide="plus" aria-hidden="true">${PLUS}</svg>`,
    '<svg data-icon="add" data-lucide="no-such-icon" aria-hidden="true"></svg>',
    '<svg data-icon="close" data-lucide="x" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"></line></svg>',
    `<svg data-icon="close" data-lucide="x">${X}</svg>`,
    '<i class="fas fa-clock"></i>'
  ].join('\n');
  assert.deepEqual(icons.check(page, FAKE, MEANINGS).map(p => p.line), [3, 4, 5, 6, 7, 8, 9]);
  assert.equal(icons.check(page, FAKE, MEANINGS)[5].problem, '"close" is not hidden from screen readers (aria-hidden="true")');
  assert.match(icons.check(`<svg data-icon="close" data-lucide="x" viewBox="0 0 24 24" aria-hidden="true" stroke="red">${X}</svg>`, FAKE, MEANINGS)[0].problem, /carries attributes of its own/);
  assert.deepEqual(icons.check(`<svg data-icon="close" data-lucide="x" class="icon-inline" viewBox="0 0 24 24" aria-hidden="true">${X}</svg>`, FAKE, MEANINGS), []);
  assert.equal(icons.check(`<svg data-icon="add" data-lucide="plus" aria-hidden="true">${PLUS}</svg>`, { x: FAKE.x }, MEANINGS)[0].problem, '"plus" is not a Lucide icon');
  assert.equal(icons.check('<link href="…/font-awesome/6.0.0/css/all.min.css">', FAKE, MEANINGS).length, 1);
});

test('icons: --write sets the name from the meaning, hides it from screen readers and redraws, keeps the page\'s own attributes, leaves unknown meanings', () => {
  const page = '<svg data-icon="close" data-lucide="plus" class="icon" aria-hidden="true"><line x1="1"></line></svg> <svg data-icon="add" class="icon"></svg> <svg data-icon="nope" data-lucide="x"><b></b></svg>';
  assert.equal(icons.write(page, FAKE, MEANINGS),
    `<svg data-icon="close" data-lucide="x" class="icon" aria-hidden="true">${X}</svg> <svg data-icon="add" data-lucide="plus" class="icon" aria-hidden="true">${PLUS}</svg> <svg data-icon="nope" data-lucide="x"><b></b></svg>`);
});

test('icons: svgFor draws an icon whole from its meaning; an unknown meaning or icon throws', () => {
  assert.equal(icons.svgFor('close', FAKE, MEANINGS), `<svg data-icon="close" data-lucide="x" viewBox="0 0 24 24" aria-hidden="true">${X}</svg>`);
  assert.throws(() => icons.svgFor('nope', FAKE, MEANINGS), /not a meaning/);
  assert.throws(() => icons.svgFor('add', { x: FAKE.x }, MEANINGS), /is not a Lucide/);
});

test('icons: i360:icons exports every meaning drawn by svgFor (a group as an object), under its own name', async () => {
  const code = icons.iconModule(FAKE, MEANINGS);
  const mod = await import(`data:text/javascript,${encodeURIComponent(code)}`);
  assert.deepEqual(Object.keys(mod).sort(), ['add', 'close', 'theme']);
  assert.equal(mod.close, icons.svgFor('close', FAKE, MEANINGS));
  assert.deepEqual(mod.theme, { dark: icons.svgFor('theme.dark', FAKE, MEANINGS) });
  const real = await import(`data:text/javascript,${encodeURIComponent(icons.iconModule())}`);
  assert.ok(real.delete.startsWith('<svg data-icon="delete"'), 'a meaning that is a reserved word is still exported');
});

test('icons: no page script keeps a drawing of its own (they import them from i360:icons)', () => {
  const scripts = icons.PAGES.filter((rel) => rel.endsWith('.js') && rel !== 'src/components.js');
  for (const rel of scripts) assert.doesNotMatch(fs.readFileSync(path.join(ROOT, rel), 'utf8'), /<svg\b/, `${rel}: import the icon by meaning from 'i360:icons'`);
});

/* ---------------- One meaning, one icon; one icon, one meaning (src/icons.js) ----------------
   An object key holds one value, and ESLint's no-dupe-keys (js.configs.recommended) refuses a
   meaning written twice — so a meaning can't have two icons. These checks cover the other way
   round, and meanings that are the same idea under two names. */

// Words that mean the same here: a meaning made of the same words as another, after these, is
// the same meaning (word order and simple endings don't count). Add a word when a new near-twin
// slips through.
const SAME_WORDS = [
  ['delete', 'remove', 'trash', 'erase'],
  ['close', 'dismiss', 'exit', 'cancel', 'quit'],
  ['fail', 'failed', 'failure', 'error'],
  ['invalid', 'wrong', 'bad'],
  ['load', 'loading', 'busy', 'pending', 'progress'],
  ['check', 'checked', 'done', 'success', 'ok'],
  ['unavailable', 'offline', 'down', 'unreachable'],
  ['available', 'online', 'up', 'reachable'],
  ['menu', 'more', 'options'],
  ['copy', 'duplicate'],
  ['link', 'url'],
  ['contents', 'toc', 'index'],
  ['search', 'find', 'lookup'],
  ['not', 'no']
];
// Meanings that read alike but are different on purpose, each with its reason. An entry that
// no longer reads alike (renamed, removed) fails too, so the list stays true. A pair is written as the
// check names it: the two meanings in alphabetical order, " / " between them.
const DISTINCT = exceptions(import.meta.url, 'DISTINCT', {
  'available / online': [true, 'available: the app\'s data is fresh from its source (database-check); online: the device has a connection (globe-check)'],
  'offline / unavailable': [true, 'unavailable: the data source can\'t be reached while the device is online (database-x); offline: the device has no connection (globe-x)']
});

const flatMeanings = (meanings, prefix = '') => Object.entries(meanings).flatMap(([k, v]) =>
  typeof v === 'string' ? [{ name: prefix + k, icon: v }] : flatMeanings(v, `${prefix}${k}.`));

function sharedIcons(list) {
  const by = new Map();
  for (const { name, icon } of list) by.set(icon, [...(by.get(icon) || []), name]);
  return [...by].filter(([, names]) => names.length > 1).map(([icon, names]) => `${icon}: ${names.join(', ')}`);
}

const stem = (w) => w.replace(/(ing|ed|s)$/, '');
const canonical = (w) => {
  const group = SAME_WORDS.find((g) => g.some((x) => stem(x) === stem(w)));
  return group ? group[0] : stem(w);
};
const wordsOf = (name) => name.split('.').flatMap((part) => part.split(/(?=[A-Z])/)).map((w) => canonical(w.toLowerCase())).sort().join('+');
const pairKey = (a, b) => [a, b].sort().join(' / ');

function nearMeanings(list, distinct = DISTINCT) {
  const by = new Map();
  for (const { name } of list) by.set(wordsOf(name), [...(by.get(wordsOf(name)) || []), name]);
  const seen = [];
  for (const names of by.values()) {
    for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) seen.push(pairKey(names[i], names[j]));
  }
  return { near: distinct.unlisted(seen), unused: distinct.unused(seen) };
}

test('icons: no icon has two meanings (src/icons.js)', () => {
  assert.deepEqual(sharedIcons(flatMeanings(ICON_SEMANTICS)), [], 'one icon, one meaning: give one of them another icon');
});

test('icons: no two meanings are the same idea under two names, apart from the listed pairs (each with its reason)', () => {
  const { near, unused } = nearMeanings(flatMeanings(ICON_SEMANTICS));
  assert.deepEqual(near, [], 'these read as one meaning: merge them, or list the pair in DISTINCT with why they differ');
  assert.deepEqual(unused, [], 'listed in DISTINCT but no longer alike: remove the entry');
});

test('icons: the meaning checks report a shared icon, a reordered or reworded twin and a stale exception', () => {
  assert.deepEqual(sharedIcons(flatMeanings({ close: 'x', theme: { dark: 'x', light: 'sun' } })), ['x: close, theme.dark']);
  const twins = flatMeanings({ openFailed: 'a', failedOpen: 'b', deleteItem: 'c', removeItem: 'd', bookmark: 'e', bookmarks: 'f', zoomIn: 'g', zoomOut: 'h' });
  assert.deepEqual(nearMeanings(twins, planted('DISTINCT', {})).near, ['failedOpen / openFailed', 'deleteItem / removeItem', 'bookmark / bookmarks']);
  const listed = planted('DISTINCT', { 'offline / unavailable': [true, 'a reason'] });
  assert.deepEqual(nearMeanings(flatMeanings({ unavailable: 'a', offline: 'b' }), listed), { near: [], unused: [] });
  assert.deepEqual(nearMeanings(flatMeanings({ unavailable: 'a' }), listed).unused, ['offline / unavailable']);
});
