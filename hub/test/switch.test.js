// setSwitch and wireSwitch (src/switch.js), the shared switch's behaviour on the pages: the track
// moves it one stop and wraps; a two-way switch's sides are radios (a tap chooses one, an arrow key
// moves to the other with focus); the chosen side is the one in the tab order; the label renames it.
// A small stand-in for the switch's elements: the behaviour needs only listeners, data-…, attributes
// and focus. The builder's own markup and refusals are checked here too.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setSwitch, wireSwitch } from '../src/switch.js';
import { CLASS, toggleSwitch } from '../src/components.js';

let focusedNow = null;
function element(cls, data = {}) {
  const listeners = {};
  const el = {
    cls, dataset: { ...data }, attrs: {}, tabIndex: 0, title: '',
    addEventListener: (type, fn) => { (listeners[type] ||= []).push(fn); },
    fire: (type, e = {}) => { const ev = { prevented: false, preventDefault() { ev.prevented = true; }, ...e }; (listeners[type] || []).forEach((fn) => fn(ev)); return ev; },
    setAttribute: (k, v) => { el.attrs[k] = v; },
    focus: () => { focusedNow = el; }
  };
  return el;
}
function sw(states, position) {
  const track = element(CLASS.switchTrack);
  const sides = states === 2 ? [element(CLASS.switchSide, { side: '0' }), element(CLASS.switchSide, { side: '1' })] : [];
  const whole = element('i360-switch', { states: String(states), position: String(position) });
  whole.querySelector = (sel) => (sel === `.${CLASS.switchTrack}` ? track : sides.find((s) => sel === `[data-side="${s.dataset.side}"]`));
  whole.querySelectorAll = (sel) => (sel === `.${CLASS.switchSide}` ? sides : []);
  setSwitch(whole, position);
  return { whole, track, sides };
}
const chosen = ({ sides }) => sides.map((s) => [s.attrs['aria-checked'], s.tabIndex]);

test('switch: two-way — the track flips it; the chosen side is checked and the one in the tab order', () => {
  const s = sw(2, 0), seen = [];
  wireSwitch(s.whole, (p) => { seen.push(p); });
  assert.deepEqual(chosen(s), [['true', 0], ['false', -1]]);
  s.track.fire('click');
  assert.equal(s.whole.dataset.position, '1');
  assert.deepEqual(chosen(s), [['false', -1], ['true', 0]]);
  s.track.fire('click');
  assert.equal(s.whole.dataset.position, '0');
  assert.deepEqual(seen, [1, 0]);
});

test('switch: two-way — a tap on a side chooses it; on the chosen one, nothing happens', () => {
  const s = sw(2, 0), seen = [];
  wireSwitch(s.whole, (p) => { seen.push(p); });
  s.sides[0].fire('click');
  assert.deepEqual(seen, [], 'the side already chosen');
  s.sides[1].fire('click');
  assert.equal(s.whole.dataset.position, '1');
  assert.deepEqual(seen, [1]);
});

test('switch: two-way — an arrow key moves to the other side, focus with it; other keys are left alone', () => {
  const s = sw(2, 1), seen = [];
  wireSwitch(s.whole, (p) => { seen.push(p); });
  assert.equal(s.sides[1].fire('keydown', { key: 'Enter' }).prevented, false);
  for (const key of ['ArrowRight', 'ArrowDown']) {
    const from = s.sides.find((x) => x.attrs['aria-checked'] === 'true');
    assert.equal(from.fire('keydown', { key }).prevented, true);
    assert.equal(focusedNow, s.sides.find((x) => x.attrs['aria-checked'] === 'true'));
    assert.notEqual(focusedNow, from);
  }
  assert.deepEqual(seen, [0, 1]);
});

test('switch: a returned label renames it — the radio group (two-way), the track\'s tooltip and name (three-way)', () => {
  const two = sw(2, 0);
  wireSwitch(two.whole, () => 'المذهب');
  two.track.fire('click');
  assert.equal(two.whole.attrs['aria-label'], 'المذهب');
  const three = sw(3, 0), seen = [];
  wireSwitch(three.whole, (p) => { seen.push(p); return ['جوجل', 'هواوي', 'آبل'][p]; });
  for (let i = 0; i < 3; i++) three.track.fire('click');
  assert.deepEqual(seen, [1, 2, 0], 'one stop per tap, wrapping round');
  assert.equal(three.track.title, 'جوجل');
  assert.equal(three.track.attrs['aria-label'], 'جوجل');
});

test('switch: the builder writes what the helpers read — a radio group of two sides, the chosen one in the tab order, the track hidden', () => {
  const html = toggleSwitch({ states: 2, position: 1, labelledby: 'madhab-label', sides: [{ text: 'الجمهور' }, { text: 'الحنفي' }], id: 'school' });
  assert.match(html, /^<span class="i360-switch" id="school" role="radiogroup" aria-labelledby="madhab-label" data-states="2" data-position="1">/);
  assert.match(html, new RegExp(`<button class="${CLASS.switchSide}" type="button" role="radio" aria-checked="false" tabindex="-1" data-side="0">الجمهور</button>`));
  assert.match(html, new RegExp(`<button class="${CLASS.switchSide}" type="button" role="radio" aria-checked="true" tabindex="0" data-side="1">الحنفي</button>`));
  assert.match(html, new RegExp(`<button class="${CLASS.switchTrack}" type="button" tabindex="-1" aria-hidden="true">`));
  assert.match(toggleSwitch({ states: 2, label: 'فتح المصادر', sides: [{ icon: '<svg></svg>', name: 'أندرويد' }, { icon: '<svg></svg>', name: 'ويب' }] }), /role="radio" aria-label="أندرويد"/);
});

test('switch: labels \'chosen\' marks the whole; both sides stay radios (the unseen one for screen readers and the keyboard)', () => {
  const html = toggleSwitch({ states: 2, position: 0, label: 'فتح المصادر', labels: 'chosen', sides: [{ icon: '<svg></svg>', name: 'أندرويد' }, { icon: '<svg></svg>', name: 'ويب' }] });
  assert.match(html, /^<span class="i360-switch" role="radiogroup" aria-label="فتح المصادر" data-states="2" data-labels="chosen" data-position="0">/);
  assert.equal((html.match(/role="radio"/g) || []).length, 2);
  assert.doesNotMatch(toggleSwitch({ states: 2, label: 'x', labels: 'both', sides: [{ text: 'أ' }, { text: 'ب' }] }), /data-labels/, 'both: the default, unmarked');
});

test('switch: the builder refuses what can\'t work', () => {
  const sides = [{ text: 'أ' }, { text: 'ب' }];
  const refuses = (a, why) => assert.throws(() => toggleSwitch(a), undefined, why);
  refuses({ states: 4, label: 'x', sides }, 'two or three states');
  refuses({ states: 2, position: 2, label: 'x', sides }, 'a stop past the last');
  refuses({ states: 2, sides }, 'no name');
  refuses({ states: 2, label: 'x', labelledby: 'y', sides }, 'both names: read twice');
  refuses({ states: 2, label: 'x', sides: [{ text: 'أ' }] }, 'one side');
  refuses({ states: 2, label: 'x', sides: [{ icon: '<svg></svg>' }, { text: 'ب' }] }, 'an icon side without its name');
  refuses({ states: 2, label: 'x', sides, disabled: true }, 'disabled');
  refuses({ states: 3, label: 'x' }, 'a three-way switch without its icon');
  refuses({ states: 2, label: 'x', sides, labels: 'one' }, 'labels: both or chosen');
  refuses({ states: 3, label: 'x', icon: '<svg></svg>', labels: 'chosen' }, 'labels is a two-way switch\'s');
});
