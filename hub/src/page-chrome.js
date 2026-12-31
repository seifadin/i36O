// What the frame of every hub page shares (Daily Reflection, the Reader, the CSE;
// ARCHITECTURE.md §8): `$` and `el`, whether it runs inside the installed i360إ
// app, the ✕ that returns to the app's home, the theme and numerals buttons, a button's pop-up
// menu, labels, progress and status lines, and the toolbar that fits by measurement
// (fittingToolbar, src/toolbar.js; its style: src/page-chrome.css). Bundled into each page by
// scripts/build.js.
import * as i360Theme from '../theme/site/theme-loader.js';
import { CLASS } from './components.js';
import * as ICON from 'i360:icons';

// A page element by its id.
export const $ = (id) => document.getElementById(id);

// A new element with an optional class and text.
export function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

// An element from a shared component's markup (src/components.js), for a page's script.
export function fromMarkup(markup) {
  const t = document.createElement('template');
  t.innerHTML = markup;
  return t.content.firstElementChild;
}

// Inside the installed i360إ app: Capacitor's bridge is in every page it serves.
export const IN_APP = !!(window.Capacitor && typeof window.Capacitor.isNativePlatform === 'function' && window.Capacitor.isNativePlatform());

// In the app, ✕ returns to its home: back to it when the page was opened from it (the
// history stays home → this page, which the back button and the iOS edge swipe follow),
// else home in place of this page. stepsBack: how many history entries lead back to home
// (the CSE adds one per search it made). Outside the app, the ✕ stays hidden.
export function setupClose(button, stepsBack = () => 1) {
  if (!IN_APP) return;
  button.hidden = false;
  button.addEventListener('click', () => {
    let fromApp = false;
    try { fromApp = window.history.length > 1 && !!document.referrer && new URL(document.referrer).origin === window.location.origin; } catch { /* no referrer */ }
    if (fromApp) window.history.go(-stepsBack()); else window.location.replace('/index.html');
  });
}

// The theme and numerals buttons of every page (the app's are in its OSRow.tsx): drawn with the
// shared choices' icon or sample, tooltip and aria-label in the page's language (`lang`; Arabic
// when left out).
export function drawSettingsButtons(themeBtn, numeralsBtn, lang) {
  const theme = i360Theme.getChoice(), numerals = i360Theme.getNumerals();
  themeBtn.innerHTML = ICON.theme[theme];
  setLabel(themeBtn, i360Theme.themeLabel(theme, lang));
  numeralsBtn.textContent = i360Theme.NUMERALS_SAMPLE[numerals];
  setLabel(numeralsBtn, i360Theme.numeralsLabel(numerals, lang));
}

// Hooks them up: drawn now and again whenever either shared choice changes (here, or in another
// i360 page or tab); a tap cycles the choice. `lang` gives the page's language at each drawing; a
// page whose language changes draws them again itself (drawSettingsButtons). A page's own work for
// a change subscribes after this, so it runs once the buttons are drawn.
export function wireSettingsButtons(themeBtn, numeralsBtn, { lang = () => undefined } = {}) {
  const draw = () => drawSettingsButtons(themeBtn, numeralsBtn, lang());
  themeBtn.addEventListener('click', () => { i360Theme.cycle(); });
  numeralsBtn.addEventListener('click', () => { i360Theme.cycleNumerals(); });
  i360Theme.onChange(draw);
  i360Theme.onNumeralsChange(draw);
  draw();
}

// wireMenu (a button's pop-up menu) is its own module, shared with the app: menu.js. The switch's
// helpers too (switch.js), and the states' (states.js), so their behaviour is tested without a page.
export { wireMenu } from './menu.js';
export { setSwitch, wireSwitch } from './switch.js';
export { arrowKeys, reveal, selectOne } from './states.js';

// A control's tooltip and its name for screen readers, the same text.
export function setLabel(control, text) {
  control.title = text;
  control.setAttribute('aria-label', text);
}


// An on/off control's state (an option chip, a toggle button).
export function setPressed(control, on) {
  control.setAttribute('aria-pressed', on ? 'true' : 'false');
}

// A chip that opens a list (chip's menu in components.js): the pressed look while its list narrows
// something.
export function setChipOn(chip, on) {
  chip.toggleAttribute('data-on', !!on);
}

// A book's page (box('card', { variant: 'page' })): `near` — near the screen, drawn as it comes into
// view (far ones are skipped); `bookmarked` — its ribbon. Each left as it was when not given.
export function setSheet(sheet, { near, bookmarked } = {}) {
  if (near !== undefined) sheet.toggleAttribute('data-near', !!near);
  if (bookmarked !== undefined) sheet.toggleAttribute('data-bookmarked', !!bookmarked);
}

// A list row that ticks (listItem's check in components.js): true, false or 'mixed'.
export function setChecked(row, state) {
  row.setAttribute('aria-checked', state === 'mixed' ? 'mixed' : state ? 'true' : 'false');
}

// A progress row (progressRow() in components.js): `percent` (0–100) fills its bar, none shows the
// moving stripe (the total isn't known yet); `text` its words, `label` its name for screen readers.
// Shows the row; hide it with row.hidden = true.
export function setProgress(row, { percent = null, text = '', label = text } = {}) {
  row.hidden = false;
  row.classList.toggle(CLASS.progressIndeterminate, percent == null);
  row.querySelector('[data-progress-text]').textContent = text;
  row.querySelector('[data-progress-fill]').style.width = percent == null ? '' : `${percent}%`;
  if (percent == null) row.removeAttribute('aria-valuenow'); else row.setAttribute('aria-valuenow', String(percent));
  row.setAttribute('aria-label', label);
}

// A status line (statusLine() in components.js): its words — text or nodes; none hides the line
// unless it keeps its place — a retry button when `retry` gives its label and what a tap does, and
// the notice's look on a failure (`error`). Every page's status goes through here.
export function setStatus(line, { text = '', retry = null, error = false } = {}) {
  const words = line.querySelector('[data-status-text]'), button = line.querySelector('[data-retry]');
  words.replaceChildren(text);
  line.classList.toggle(CLASS.banner, error);
  button.hidden = !retry;
  button.textContent = retry ? retry.label : '';
  button.onclick = retry ? retry.onClick : null;
  if (!line.hasAttribute('data-status-keep')) line.hidden = !text && !retry;
}

// A toolbar that fits by measurement (src/toolbar.js), for the pages.
export { fittingToolbar } from './toolbar.js';
