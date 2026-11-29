// The hub Workers the pre-push hook checks and publishes, one row each: its name in the
// released/<id> tag, how the hook names it, its address (from its owner), its wrangler config,
// its publish script in package.json and its check (run in hub/; a failure stops the push).
// Read by scripts/fingerprint.js (ARCHITECTURE.md §9).
import { THEME_ORIGIN, QURAN_ORIGIN } from '../src/sites.js';
import { WORKER as HIJRI_ORIGIN } from '../hijri/client.js';

/** @type {readonly { id: string, label: string, origin: string, config: string, publish: string, check: string }[]} */
export const WORKERS = Object.freeze([
  { id: 'theme', label: 'Theme', origin: THEME_ORIGIN, config: 'theme/wrangler.jsonc', publish: 'publish-theme', check: 'node theme/fallbacks.js' },
  { id: 'hijri', label: 'Hijri Worker', origin: HIJRI_ORIGIN, config: 'hijri/wrangler.jsonc', publish: 'publish-hijri', check: 'node --test test/hijri-*.test.js' },
  { id: 'quran', label: 'quran Worker', origin: QURAN_ORIGIN, config: 'quran/wrangler.jsonc', publish: 'publish-quran', check: 'node --test test/quran-worker.test.js' }
]);
