// Settings kept on this device (localStorage), as JSON, under a page's own key prefix. Never
// throws: storage can be off or full (private browsing, blocked site data) — the page then just
// doesn't remember. Shared by the hub pages (bundled into each by scripts/build.js) and the i360إ
// app (imported as '@i360/storage'; its types come from the JSDoc below).

/**
 * @typedef {object} Store
 * @property {<T>(key: string, fallback: T) => T} get  the saved value, or `fallback` when there is
 *   none, it isn't JSON, or storage can't be read
 * @property {(key: string, value: unknown) => void} set
 * @property {(key: string) => void} remove
 */

/** @param {string} [prefix] @returns {Store} */
export function createStore(prefix = '') {
  return {
    get(key, fallback) {
      try {
        const v = localStorage.getItem(prefix + key);
        return v ? JSON.parse(v) : fallback;
      } catch { return fallback; }
    },
    set(key, value) {
      try { localStorage.setItem(prefix + key, JSON.stringify(value)); } catch { /* not remembered */ }
    },
    remove(key) {
      try { localStorage.removeItem(prefix + key); } catch { /* nothing to forget */ }
    }
  };
}

/** The Reader's public address from Baserow (i360dbc's MdReader): written by the app, read by the
 * Reader for "copy link" (ARCHITECTURE.md §5). */
export const MD_READER_KEY = 'i360.mdReader';

/** The names the i360إ app saves its own values under (its store has no prefix,
 * src/lib/deviceStorage.ts), written once for the app and the comparison tools. Never rename one:
 * what devices saved under the old name would be lost. */
export const APP_KEYS = Object.freeze({
  privacy: 'i360Privacy',                // the privacy notice was closed (App.tsx)
  otaFailureSeen: 'i360OtaFailureSeen',  // the update failure already shown (otaFailureNotice.ts)
  feedbackMailto: 'i360FeedbackMailto',  // the report address, for the crash screen (dataCache.tsx)
  cacheSciences: 'i360CacheSciences',    // the sciences, kept between starts (dataCache.tsx)
  cacheQuran: 'i360CacheQuran',          // the exegesis index, kept between starts (dataCache.tsx)
  cacheResource: 'i360CacheResource',    // the settings (i360dbc), used only when loading fails (savedData.ts)
  edition: 'i360Edition',                // the last i360dbc Edition, Version and Revision seen
  version: 'i360Version',                // (dataCache.tsx: a change shows its notice)
  revision: 'i360Revision',
  favourites: 'i360Favourites',          // the starred resources, by ScienceMinor_En (store/favourites.tsx)
  errorLog: 'i360ErrorLog'               // the last few errors, for «الأخطاء الأخيرة» (lib/errorLog.ts)
});
