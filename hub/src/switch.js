// The shared switch's helpers (toggleSwitch in components.js), for the pages (page-chrome.js passes
// them on); the app's twin (ToggleSwitch, src/components/shared.tsx) does the same in React. Their own
// module, with nothing a page must load first, so test/switch.test.js checks their behaviour.
import { CLASS, SWITCH_KEYS } from './components.js';

/**
 * A switch at `position`; `label` renames it (a two-way switch named by `label`: the choice it makes,
 * its radio group's name; one named by the words beside it is renamed with them; a three-way one: the choice made, its track's tooltip and name, as setLabel sets them). Left
 * as it was when not given.
 * @param {HTMLElement} sw @param {number} position @param {string} [label]
 */
export function setSwitch(sw, position, label) {
  sw.dataset.position = String(position);
  if (sw.dataset.states === '2') {
    for (const side of sw.querySelectorAll(`.${CLASS.switchSide}`)) {
      const chosen = side.dataset.side === String(position);
      side.setAttribute('aria-checked', chosen ? 'true' : 'false');
      side.tabIndex = chosen ? 0 : -1;
    }
    if (label) sw.setAttribute('aria-label', label);
  } else if (label) {
    const track = sw.querySelector(`.${CLASS.switchTrack}`);
    track.title = label;
    track.setAttribute('aria-label', label);
  }
}

/**
 * A switch at work: a tap on its track moves it one stop, wrapping round; on a two-way one, a tap on
 * a side chooses it, and an arrow key on the chosen side moves to the other (focus with it, as a radio
 * group's). `onChange(position)` does the page's own work (and may return a new label, as setSwitch
 * takes); a tap on the side already chosen does nothing.
 * @param {HTMLElement} sw @param {(position: number) => string | void} onChange
 */
export function wireSwitch(sw, onChange) {
  const go = (next) => { if (next !== Number(sw.dataset.position)) setSwitch(sw, next, onChange(next) || undefined); };
  sw.querySelector(`.${CLASS.switchTrack}`).addEventListener('click', () => go((Number(sw.dataset.position) + 1) % Number(sw.dataset.states)));
  if (sw.dataset.states !== '2') return;
  // A tap on the track leaves focus where it was (a mouse would otherwise focus it, hidden as it is).
  sw.querySelector(`.${CLASS.switchTrack}`).addEventListener('mousedown', (e) => e.preventDefault());
  for (const side of sw.querySelectorAll(`.${CLASS.switchSide}`)) {
    side.addEventListener('click', () => go(Number(side.dataset.side)));
    side.addEventListener('keydown', (e) => {
      if (!SWITCH_KEYS.includes(e.key)) return;
      e.preventDefault();
      const other = 1 - Number(side.dataset.side);
      go(other);
      sw.querySelector(`[data-side="${other}"]`).focus();
    });
  }
}
