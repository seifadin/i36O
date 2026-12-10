// The shared states' helpers, for the pages (page-chrome.js passes them on): one chosen among its
// siblings, the arrow keys among them, and the animated reveal. Their own module, with nothing a page
// must load first, so test/states.test.js checks their behaviour.

// One chosen among its siblings — a tab (tabs in components.js), a list's option (role option):
// `item` becomes the chosen one, and the one in the tab order (the arrow keys move to the others).
export function selectOne(item) {
  for (const t of item.parentElement.children) {
    t.setAttribute('aria-selected', t === item ? 'true' : 'false');
    t.tabIndex = t === item ? 0 : -1;
  }
}

// The arrow keys in a tab list or a list of options (`list`): to the next or the previous one, Home
// and End to the first and the last; across for tabs (the next one in the reading direction: in
// right-to-left, ←), up and down for a list (`vertical`). `select`: moving also chooses (a tab), by a
// tap on it; otherwise only focus moves (an option is chosen by Enter or a tap).
export function arrowKeys(list, { vertical = false, select = false } = {}) {
  list.addEventListener('keydown', (e) => {
    const items = [...list.children].filter((x) => !x.hidden);
    const at = items.indexOf(document.activeElement);
    if (at < 0) return;
    const rtl = getComputedStyle(list).direction === 'rtl';
    const step = { Home: -Infinity, End: Infinity, ...(vertical ? { ArrowDown: 1, ArrowUp: -1 } : { ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1 }) }[e.key];
    if (step === undefined) return;
    e.preventDefault();
    e.stopPropagation();   // the page's own keys (the Reader turns pages on ← → Home End) don't see it
    const to = items[Math.max(0, Math.min(items.length - 1, at + step))];
    to.focus();
    if (select && to !== items[at]) to.click();
  });
}

// An animated reveal (an element marked data-reveal; its fade in page-chrome.css): shown or not.
export function reveal(el, on) {
  el.toggleAttribute('data-shown', !!on);
}
