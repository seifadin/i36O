// fittingToolbar (src/toolbar.js): a bar folds level by level until its row fits, and unfolds again when
// there is room. The Reader's own levels against its page: reader-fold.test.js. A small stand-in for the
// page's elements: a row of parts with widths.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fittingToolbar } from '../src/toolbar.js';

globalThis.getComputedStyle = () => ({ display: 'flex', position: 'static', columnGap: '0', paddingLeft: '0', paddingRight: '0', flexGrow: '0' });
const part = (width, narrow = width) => ({ hidden: false, getBoundingClientRect: () => ({ width: bar.classes.has('toolbar-dense') ? narrow : width }) });
let bar;
function row(clientWidth, ...widths) {
  bar = { clientWidth, classes: new Set(), style: { setProperty() {} }, querySelectorAll: () => [], classList: { toggle: (name, on) => (on ? bar.classes.add(name) : bar.classes.delete(name)) } };
  bar.children = widths.map((w) => part(...[w].flat()));
  return bar.children;
}

test('an item is hidden and its row in the menu shown only while the bar has no room, one level at a time', () => {
  const [settings, sign, store] = row(300, 100, 100, 100);
  const settingsRow = { hidden: true }, storeRow = { hidden: true };
  const fit = fittingToolbar({ bar, fold: [{ hide: [settings], show: [settingsRow] }, { hide: [store], show: [storeRow] }] });
  const now = () => [settings, settingsRow, sign, store, storeRow].map((e) => !e.hidden);
  fit();
  assert.deepEqual(now(), [true, false, true, true, false], 'room for all');
  bar.clientWidth = 299; fit();
  assert.deepEqual(now(), [false, true, true, true, false], 'the first level only');
  bar.clientWidth = 150; fit();
  assert.deepEqual(now(), [false, true, true, false, true]);
  bar.clientWidth = 300; fit();
  assert.deepEqual(now(), [true, false, true, true, false], 'back as it was');
});

test('a dense level narrows the bar by its class, and goes with the room', () => {
  row(200, [150, 100], [150, 100]);
  const fit = fittingToolbar({ bar, fold: [{ dense: 1 }] });
  fit();
  assert.deepEqual([...bar.classes], ['toolbar-dense']);
  bar.clientWidth = 300; fit();
  assert.deepEqual([...bar.classes], []);
});
