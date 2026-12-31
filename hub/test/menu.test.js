// wireMenu (src/menu.js), the one menu behaviour of the pages and the app: opening and closing by its
// button, a tap outside, Escape first by capture, focus in and back, and dispose. A small stand-in for
// the page's elements and document: the behaviour needs only listeners, contains, focus and attributes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { wireMenu } from '../src/menu.js';

function element(name, children = []) {
  const listeners = {};
  const el = {
    name, children, hidden: false, style: {}, box: { left: 10, right: 110 }, getBoundingClientRect: () => el.box, attrs: {}, offsetParent: {}, focused: false,
    addEventListener: (type, fn) => { (listeners[type] ||= []).push(fn); },
    removeEventListener: (type, fn) => { listeners[type] = (listeners[type] || []).filter((f) => f !== fn); },
    dispatch: (type, e = {}) => (listeners[type] || []).forEach((fn) => fn({ target: el, stopPropagation() { e.stopped = true; }, ...e })),
    setAttribute: (k, v) => { el.attrs[k] = v; },
    contains: (t) => t === el || children.some((c) => c === t || c.contains?.(t)),
    querySelectorAll: () => children,
    focus: () => { focusedNow = el; }
  };
  return el;
}
let focusedNow = null;
function page() {
  const docListeners = { click: [], keydown: [], focusin: [] };
  globalThis.document = {
    documentElement: { clientWidth: 320 },
    addEventListener: (type, fn) => docListeners[type].push(fn),
    removeEventListener: (type, fn) => { docListeners[type] = docListeners[type].filter((f) => f !== fn); },
    click: (target) => docListeners.click.forEach((fn) => fn({ target })),
    focusOn: (target) => docListeners.focusin.forEach((fn) => fn({ target })),
    key: (key) => { const e = { key, stopped: false, stopPropagation() { e.stopped = true; } }; docListeners.keydown.forEach((fn) => fn(e)); return e; },
    listeners: docListeners
  };
  const item = element('item');
  const menu = element('menu', [item]);
  menu.hidden = true;
  const button = element('button');
  return { button, menu, item, doc: globalThis.document };
}

test('menu: the button opens it, focus goes to its first control, and toggles it closed with focus back', () => {
  const { button, menu, item } = page();
  const toggles = [];
  wireMenu(button, menu, { onToggle: (open) => toggles.push(open) });
  button.dispatch('click');
  assert.equal(menu.hidden, false);
  assert.equal(button.attrs['aria-expanded'], 'true');
  assert.equal(focusedNow, item);
  button.dispatch('click');
  assert.equal(menu.hidden, true);
  assert.equal(button.attrs['aria-expanded'], 'false');
  assert.equal(focusedNow, button);
  assert.deepEqual(toggles, [true, false]);
});

test('menu: a tap outside closes it (focus stays), a tap inside doesn\'t', () => {
  const { button, menu, item, doc } = page();
  wireMenu(button, menu);
  button.dispatch('click');
  focusedNow = null;
  doc.click(item);
  assert.equal(menu.hidden, false);
  doc.click({});
  assert.equal(menu.hidden, true);
  assert.equal(focusedNow, null);
});

test('menu: a tap on something the tap itself removed from the page (a row dropped) doesn\'t close it', () => {
  const { button, menu, doc } = page();
  wireMenu(button, menu);
  button.dispatch('click');
  doc.click({ isConnected: false });
  assert.equal(menu.hidden, false);
});

test('menu: Escape closes it first and is used up; with it closed, Escape passes', () => {
  const { button, menu, doc } = page();
  wireMenu(button, menu);
  button.dispatch('click');
  const e = doc.key('Escape');
  assert.equal(menu.hidden, true);
  assert.equal(e.stopped, true);
  assert.equal(focusedNow, button);
  assert.equal(doc.key('Escape').stopped, false);
});

test('menu: focus() chooses where focus goes; close() closes it; dispose() takes every listener off', () => {
  const { button, menu, doc } = page();
  const chosen = element('chosen');
  const m = wireMenu(button, menu, { focus: () => chosen });
  button.dispatch('click');
  assert.equal(focusedNow, chosen);
  m.close();
  assert.equal(menu.hidden, true);
  m.dispose();
  assert.deepEqual([doc.listeners.click.length, doc.listeners.keydown.length, doc.listeners.focusin.length], [0, 0, 0]);
  button.dispatch('click');
  assert.equal(menu.hidden, true, 'the button no longer opens it');
});

test('menu: focus that moves on past it (Tab) closes it and stays where it went, also by way of the browser\'s own bar; within it, it stays open', () => {
  const { button, menu, item, doc } = page();
  wireMenu(button, menu);
  button.dispatch('click');
  focusedNow = null;
  doc.focusOn(item);
  doc.focusOn(button);
  menu.dispatch('focusout', { relatedTarget: null });   // to the browser's bar, or another window
  assert.equal(menu.hidden, false);
  doc.focusOn(element('after'));
  assert.equal(menu.hidden, true);
  assert.equal(button.attrs['aria-expanded'], 'false');
  assert.equal(focusedNow, null, 'focus is not pulled back');
  button.dispatch('click');
  doc.focusOn(element('before'));
  assert.equal(menu.hidden, true, 'backwards too');
});

test('menu: one that would pass the screen\'s side is moved in, measured at each opening', () => {
  const { button, menu } = page();
  wireMenu(button, menu);
  for (const [box, moved] of [[{ left: -227, right: 61 }, 'calc(227px + var(--i360-space-sm))'], [{ left: 100, right: 400 }, 'calc(-80px - var(--i360-space-sm))'], [{ left: 0, right: 320 }, '']]) {
    menu.box = box;
    button.dispatch('click');
    assert.equal(menu.style.translate, moved);
    button.dispatch('click');
  }
});
