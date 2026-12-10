// selectOne, arrowKeys and reveal (src/states.js), the shared states on the pages: one chosen among
// its siblings and the one in the tab order; the arrow keys, Home and End among them (across in the
// reading direction for tabs, up and down for a list), choosing as they go only for tabs, and never
// reaching the page's own keys; a reveal shown or not. A small stand-in for the elements: the
// behaviour needs only children, attributes, focus, listeners and the list's direction.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { arrowKeys, reveal, selectOne } from '../src/states.js';

function item(id) {
  const el = { id, attrs: {}, tabIndex: 0, hidden: false, clicks: 0, setAttribute: (k, v) => { el.attrs[k] = v; }, focus: () => { globalThis.document.activeElement = el; }, click: () => { el.clicks++; } };
  return el;
}
function list(n, dir = 'rtl') {
  const listeners = [];
  const l = { children: Array.from({ length: n }, (_, i) => item(`i${i}`)), dir, addEventListener: (type, fn) => { if (type === 'keydown') listeners.push(fn); } };
  l.children.forEach((c) => { c.parentElement = l; });
  l.press = (key) => { const e = { key, prevented: false, stopped: false, preventDefault() { e.prevented = true; }, stopPropagation() { e.stopped = true; } }; listeners.forEach((fn) => fn(e)); return e; };
  return l;
}
globalThis.document = { activeElement: null };
globalThis.getComputedStyle = (el) => ({ direction: el.dir });
const focused = () => globalThis.document.activeElement.id;

test('states: selectOne — the one chosen, selected and in the tab order; its siblings not', () => {
  const l = list(3);
  selectOne(l.children[1]);
  assert.deepEqual(l.children.map((c) => [c.attrs['aria-selected'], c.tabIndex]), [['false', -1], ['true', 0], ['false', -1]]);
});

test('states: arrowKeys on tabs — in right-to-left ← is the next one, choosing as it goes; Home, End; the page\'s keys never see it', () => {
  const l = list(3, 'rtl');
  arrowKeys(l, { select: true });
  l.children[0].focus();
  const e = l.press('ArrowLeft');
  assert.equal(focused(), 'i1');
  assert.equal(l.children[1].clicks, 1, 'chosen as focus moves');
  assert.ok(e.prevented && e.stopped, 'the page\'s own ← (the Reader turns a page) doesn\'t see it');
  l.press('ArrowRight'); assert.equal(focused(), 'i0');
  l.press('End'); assert.equal(focused(), 'i2');
  l.press('ArrowLeft'); assert.equal(focused(), 'i2', 'the last stays the last');
  l.press('Home'); assert.equal(focused(), 'i0');
  const other = l.press('ArrowDown');
  assert.ok(!other.prevented && !other.stopped, 'up and down are left to the page on tabs');
});

test('states: arrowKeys on a list — ↑ ↓ move focus only (Enter or a tap chooses); left to right too; hidden ones skipped', () => {
  const l = list(4, 'ltr');
  l.children[2].hidden = true;
  arrowKeys(l, { vertical: true });
  l.children[1].focus();
  l.press('ArrowDown');
  assert.equal(focused(), 'i3', 'past the hidden one');
  assert.equal(l.children.reduce((n, c) => n + c.clicks, 0), 0, 'nothing chosen');
  l.press('ArrowUp'); assert.equal(focused(), 'i1');
  const across = l.press('ArrowRight');
  assert.ok(!across.prevented, 'across is left alone on a list');
  globalThis.document.activeElement = null;
  assert.ok(!l.press('ArrowDown').prevented, 'focus outside the list: nothing');
});

test('states: reveal — shown and not, by data-shown', () => {
  const attrs = new Set();
  const el = { toggleAttribute: (k, on) => { if (on) attrs.add(k); else attrs.delete(k); } };
  reveal(el, true); assert.ok(attrs.has('data-shown'));
  reveal(el, false); assert.ok(!attrs.has('data-shown'));
});
