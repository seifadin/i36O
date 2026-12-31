// Which kind of device a page runs on, from the browser's user agent, and opening a new tab. One
// copy, used by the i360إ app (imported as '@i360/platform': usePlatform.ts — where links open,
// which store; openResource.ts and the search bar — new tabs), the quran page (where an exegesis
// opens: a new tab on a desktop, the same view on a phone — the overlay the app opens it in has no
// tabs) and the Reader (the scan's page).

/** @typedef {'android' | 'ios' | 'web'} OSType */

/**
 * @param {string} [userAgent] the browser's (navigator.userAgent when left out)
 * @returns {OSType}
 */
export function detectOS(userAgent = globalThis.navigator ? globalThis.navigator.userAgent : '') {
  const ua = userAgent.toLowerCase();
  if (/iphone|ipad|ipod/.test(ua)) return 'ios';
  if (/android/.test(ua)) return 'android';
  return 'web';
}

/**
 * @param {string} [userAgent]
 * @returns {boolean}
 */
export function isDesktop(userAgent) {
  return detectOS(userAgent) === 'web';
}

// Inside the installed app on an iPhone or iPad (Capacitor's own global, set before any page script).
function inIosApp() {
  const cap = /** @type {{ Capacitor?: { getPlatform?: () => string } }} */ (globalThis).Capacitor;
  return Boolean(cap && typeof cap.getPlatform === 'function' && cap.getPlatform() === 'ios');
}

// A new tab, with a blocked pop-up told apart. Some browsers answer a blocked window.open() with a
// window that is already closed rather than with null, so .closed is checked too; a fully
// sandboxed frame (a preview with no allow-popups) makes window.open() throw instead, caught here
// so the tap still gets its feedback. The new page can't reach back into this one: window.opener
// is cleared ('noopener' would do that too, but makes window.open() return null, which is how a
// blocked pop-up is told apart). Inside the iPhone app a window that opens is Safari's, and the web view
// answers null for it, so there null is not a blocked pop-up. Callers with no feedback to give just ignore the answer.
/**
 * @param {string} url
 * @returns {boolean} whether the tab opened
 */
export function openNewTab(url) {
  try {
    const win = window.open(url, '_blank');
    if (!win) return inIosApp();
    try { win.opener = null; } catch { /* already another site's: nothing to clear */ }
    return !win.closed;
  } catch {
    return false;
  }
}
