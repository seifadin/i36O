// A button's pop-up menu, one behaviour for the hub pages (re-exported by page-chrome.js: the bar's ⋮,
// Daily Reflection's languages, the CSE's sciences) and the app (@i360/menu: the favourites list). The
// button opens and closes it; a tap outside both closes it, and so does Escape, before anything else
// Escape does on the page (one press, one thing). Opening moves keyboard focus into it — to `focus()`'s
// answer, else its first visible control; closing by Escape or by the button puts focus back on the
// button. `onToggle(open)`: the caller's own work as it opens or closes. Returns close(focusButton)
// for the caller's other reasons to close it (a choice made), and dispose() to take its listeners off
// (a component that goes away; a page never needs it).
/**
 * @param {HTMLElement} button
 * @param {HTMLElement} menu
 * @param {{ focus?: () => (HTMLElement | null), onToggle?: (open: boolean) => void }} [options]
 * @returns {{ close: (focusButton?: boolean) => void, dispose: () => void }}
 */
export function wireMenu(button, menu, { focus = () => null, onToggle = () => {} } = {}) {
  const isOpen = () => !menu.hidden;
  const set = (open, focusButton) => {
    if (isOpen() === open) return;
    menu.hidden = !open;
    button.setAttribute('aria-expanded', open ? 'true' : 'false');
    onToggle(open);
    if (open) {
      const first = [...menu.querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled]), a[href]')].find((c) => c.offsetParent);
      const target = focus() || first;
      if (target) target.focus();
    } else if (focusButton) button.focus();
  };
  const onButton = () => set(!isOpen(), true);
  // A tap's target already taken off the page (a row the tap itself removed) was inside, not outside.
  const onOutside = (e) => { if (isOpen() && e.target.isConnected !== false && !menu.contains(e.target) && !button.contains(e.target)) set(false, false); };
  // Capture: ahead of every other Escape on the page, which then doesn't see this one.
  const onEscape = (e) => {
    if (e.key !== 'Escape' || !isOpen()) return;
    e.stopPropagation();
    set(false, true);
  };
  button.addEventListener('click', onButton);
  document.addEventListener('click', onOutside);
  document.addEventListener('keydown', onEscape, true);
  return {
    close: (focusButton = false) => set(false, focusButton),
    dispose: () => {
      button.removeEventListener('click', onButton);
      document.removeEventListener('click', onOutside);
      document.removeEventListener('keydown', onEscape, true);
    }
  };
}
