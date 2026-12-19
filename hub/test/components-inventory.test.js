// The components' inventory (hub/COMPONENTS.md, written by scripts/list-components.js) and the
// catalogue page (tools/catalogue/) are read from the code: these tests keep them complete and current.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { inventory, problems, pageClasses, ROWS, PAGES, OUT } from '../scripts/list-components.js';
import { catalogueHtml } from '../tools/catalogue/build-catalogue.js';
import { exceptions, planted } from './helpers.js';

test('components inventory: hub/COMPONENTS.md is up to date (else run `npm run components` in hub/)', () => {
  assert.equal(fs.readFileSync(OUT, 'utf8'), inventory(), 'hub/COMPONENTS.md is out of date: run `npm run components` in hub/');
});

test('components inventory: every placeholder and React twin belongs to a component, and every component has an example', () => {
  assert.deepEqual(problems(), []);
});

test('components catalogue: every shared component is shown, in each of the three themes', () => {
  const html = catalogueHtml();
  for (const row of ROWS) assert.ok(html.includes(`id="c-${row.replace(':', '-')}"`), `${row} missing from the catalogue`);
  for (const theme of ['light', 'sepia', 'dark']) assert.ok(html.includes(`data-theme="${theme}"`), theme);
  assert.doesNotMatch(html, /<!--@@/, 'a placeholder left in the catalogue');
});

// A piece one page builds is promoted to a builder when a second page needs it (ARCHITECTURE.md §8,
// Components and icons): a page class defined by two pages or more fails, but those listed with why.
const SHARED_OWN = exceptions(import.meta.url, 'SHARED_OWN', {});
function sharedOwn(classesByPage) {
  const pagesOf = {};
  for (const [page, classes] of Object.entries(classesByPage)) for (const c of classes) (pagesOf[c] ||= []).push(page);
  return Object.fromEntries(Object.entries(pagesOf).filter(([, pages]) => pages.length > 1));
}

test('components inventory: no page class is defined by two pages — it becomes a builder (or is listed with why)', () => {
  const shared = sharedOwn(Object.fromEntries(PAGES.map((p) => [p, pageClasses(p)])));
  SHARED_OWN.check(Object.keys(shared), { unlisted: `in two pages or more: ${JSON.stringify(shared)}` });
});

test('components inventory: the two-pages guard sees a planted shared class', () => {
  assert.deepEqual(sharedOwn({ a: ['x', 'y'], b: ['y'], c: ['y', 'z'] }), { y: ['a', 'b', 'c'] });
  assert.throws(() => SHARED_OWN.check(['y'], { unlisted: 'planted' }), /planted/, 'a shared class not listed');
  const listed = planted('SHARED_OWN', { y: [true, 'a planted reason'] });
  assert.deepEqual([listed.unlisted(['y']), listed.unused([])], [[], ['y']], 'a listed one no longer shared');
});
