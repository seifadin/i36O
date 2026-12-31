import { CLASS } from './components.js';

/* ---------- A toolbar that fits by measurement (ARCHITECTURE.md §8) ----------
   A bar lists what it folds away when room runs out, in order: `fold`, one entry per level. Level n
   = the first n entries folded. fit() tries level 0, 1, 2… with every button at its narrowest
   (--toolbar-button-min, src/page-chrome.css) and keeps the first level whose row fits; then every
   button narrower than the bar is high widens, evenly, into the room left. Measured, never tied to
   screen widths, so it follows the language, labels, numerals and text size. An entry may:
     items: ['id', …]  move these (a group, a button…) to the slot `to` while folded, in this order,
                       and back to where the page has them while not
     to: 'name'        that slot: <template data-slot="name"> inside the bar (or its ⋮ menu)
     hide: [el, …]     hide these while folded, and
     show: [el, …]     show these only then: a row in the ⋮ menu standing in for a button on the bar, where
                       the elements can't be moved (the app's belong to React). Both the `hidden` attribute
     flag: 'name'      set this class on the bar while folded (for the page's own CSS: hide a title…)
     dense: 1 | 2      the bar's last levels: toolbar-dense, then toolbar-densest (src/page-chrome.css)
   A bar without `fold` only widens its buttons. For the pages (page-chrome.js passes it on) and the
   app's bottom bar (@i360/toolbar). */

// An element that takes part in the row: shown, and not floating over it (a menu, a popup).
function inRow(node) {
  if (node.hidden) return false;
  const cs = getComputedStyle(node);
  return cs.display !== 'none' && cs.position !== 'absolute' && cs.position !== 'fixed';
}

// Returns fit(); call it whenever the bar's width or contents change (at most once a frame).
/**
 * @param {{ bar: HTMLElement, fold?: { items?: string[], to?: string, hide?: HTMLElement[], show?: HTMLElement[], flag?: string, dense?: 1 | 2 }[] }} options
 * @returns {() => void}
 */
export function fittingToolbar({ bar, fold = [] }) {
  const DENSE = ['toolbar-dense', 'toolbar-densest'];
  // Each entry's changes, made once here: (folded) => void.
  const levels = fold.map(({ items = [], to, hide = [], show = [], flag, dense }) => {
    const changes = [];
    if (items.length) {
      const slot = bar.querySelector(`template[data-slot="${to}"]`);
      if (!slot) throw new Error(`toolbar: no slot "${to}"`);
      for (const id of items) {
        const item = document.getElementById(id);
        const home = document.createComment(id);   // where the page has it
        item.parentNode.insertBefore(home, item);
        changes.push((folded) => {
          if (folded) { if (item.nextSibling !== slot) slot.parentNode.insertBefore(item, slot); }
          else if (home.nextSibling !== item) home.parentNode.insertBefore(item, home.nextSibling);
        });
      }
    }
    for (const item of hide) changes.push((folded) => { item.hidden = folded; });
    for (const item of show) changes.push((folded) => { item.hidden = !folded; });
    if (flag) changes.push((folded) => bar.classList.toggle(flag, folded));
    if (dense) changes.push((folded) => bar.classList.toggle(DENSE[dense - 1], folded));
    return changes;
  });
  const done = levels.map(() => null);
  const setLevel = (level) => levels.forEach((changes, i) => {
    const folded = i < level;
    if (done[i] === folded) return;
    done[i] = folded;
    for (const change of changes) change(folded);
  });

  // The room left in the row (negative: it doesn't fit). A part that grows to fill the bar
  // counts its content (with its padding), not the room it was given.
  const roomLeft = () => {
    const cs = getComputedStyle(bar);
    const parts = [...bar.children].filter(inRow);
    let need = (parseFloat(cs.columnGap) || 0) * Math.max(0, parts.length - 1);
    for (const part of parts) {
      const ps = getComputedStyle(part);
      if (parseFloat(ps.flexGrow) > 0) {
        const range = document.createRange();
        range.selectNodeContents(part);
        need += range.getBoundingClientRect().width + parseFloat(ps.paddingLeft) + parseFloat(ps.paddingRight);
      } else need += part.getBoundingClientRect().width;
    }
    return bar.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - need;
  };

  const setWidth = (value) => bar.style.setProperty('--toolbar-button-w', value);

  // Every button narrower than the bar is high widens to one width, as far as the room allows:
  // the buttons' widths at their narrowest, filled up evenly from the narrowest one.
  const widen = (room) => {
    const buttons = [...bar.querySelectorAll(`.${CLASS.ghostButton}`)].filter((b) => b.offsetParent && !b.closest(`.${CLASS.toolbarMenu}`));
    if (!buttons.length || room <= 0) return;
    const narrow = buttons.map((b) => b.getBoundingClientRect().width).sort((a, b) => a - b);
    setWidth('var(--toolbar-h)');
    const widest = Math.min(...buttons.map((b) => b.getBoundingClientRect().width));
    let width = widest, sum = 0;
    for (let k = 0; k < narrow.length; k++) {
      sum += narrow[k];
      const even = (room + sum) / (k + 1);   // the first k + 1 buttons at one width
      if (k + 1 === narrow.length || even <= narrow[k + 1]) { width = Math.min(widest, even); break; }
    }
    // A tenth of a pixel less, so the widened row never overflows by a fraction.
    setWidth(`${Math.floor(width * 10) / 10}px`);
  };

  return function fit() {
    setWidth('var(--toolbar-button-min)');
    let room = 0;
    for (let level = 0; level <= levels.length; level++) {
      setLevel(level);
      room = roomLeft();
      if (room >= 0) break;
    }
    widen(room);
  };
}
