// ESLint for the hub's own JavaScript (run by npm test, so by the pre-push hook on every
// push that changes hub/). Every file is an ES module ("type": "module" in package.json),
// used by the pages (bundled by scripts/build.js), Node (the indexer, the build, the tests)
// and the Workers. theme/early.js is the one plain script: it is inlined into each page's
// <head> as it is.
import js from '@eslint/js';
import globals from 'globals';

// The list ESLint's own confusing-browser-globals package keeps (as in Create React App).
const CONFUSING_BROWSER_GLOBALS = ['addEventListener', 'blur', 'close', 'closed', 'confirm', 'defaultStatus', 'defaultstatus',
  'event', 'external', 'find', 'focus', 'frameElement', 'frames', 'history', 'innerHeight', 'innerWidth', 'length', 'location',
  'locationbar', 'menubar', 'moveBy', 'moveTo', 'name', 'onblur', 'onerror', 'onfocus', 'onload', 'onresize', 'onunload', 'open',
  'opener', 'opera', 'outerHeight', 'outerWidth', 'pageXOffset', 'pageYOffset', 'parent', 'print', 'removeEventListener',
  'resizeBy', 'resizeTo', 'screen', 'screenLeft', 'screenTop', 'screenX', 'screenY', 'scroll', 'scrollbars', 'scrollBy',
  'scrollTo', 'scrollX', 'scrollY', 'self', 'status', 'statusbar', 'stop', 'toolbar', 'top'];

// What browser code reaches only through a shared helper, as a global or as window.… / globalThis.….
const BY_HELPER = { fetch: 'Use fetchJson / fetchWithTimeout from net.js (timeouts, retries).', localStorage: 'Use storage.js (createStore).',
  sessionStorage: 'Use storage.js (createStore).' };
function byHelper(...allowed) {
  const names = Object.keys(BY_HELPER).filter((n) => !allowed.includes(n));
  return {
    'no-restricted-globals': ['error', ...CONFUSING_BROWSER_GLOBALS, ...names.map((name) => ({ name, message: BY_HELPER[name] }))],
    'no-restricted-properties': ['error', ...names.flatMap((property) => ['window', 'globalThis', 'self'].map((object) => ({ object, property, message: BY_HELPER[property] })))]
  };
}

export default [
  { ignores: ['node_modules/**', 'theme/site/fonts/**', 'indexer/out/**', 'indexer/work/**', 'indexer/dist/**', '.wrangler/**'] },
  js.configs.recommended,
  {
    files: ['**/*.js'],
    languageOptions: {
      ecmaVersion: 2024,
      sourceType: 'module',
      globals: { ...globals.browser, ...globals.node, ...globals.worker }
    },
    rules: {
      'no-unused-vars': ['error', { caughtErrors: 'none' }],
      // Browser globals that are easy to use by mistake (e.g. a missing import of the Reader's
      // own `toolbar` read window.toolbar instead): write window.… when one is really meant.
      'no-restricted-globals': ['error', ...CONFUSING_BROWSER_GLOBALS]
    }
  },
  { files: ['theme/early.js'], languageOptions: { ecmaVersion: 5, sourceType: 'script' } },
  // Browser code reaches the network and the device's storage only through the shared helpers: net.js
  // (timeouts, retries) and storage.js (ARCHITECTURE.md §8). Node code (the indexer, the scripts, the
  // tools) and the Workers are outside this. A flat config's later rule replaces an earlier one for the
  // same files, so the confusing globals are named again.
  {
    files: ['src/**/*.js', 'theme/site/**/*.js', 'theme/early.js', 'hijri/client.js', 'hijri/site/client.js'],
    rules: byHelper()
  },
  // The helpers themselves (their theme/ and hijri/ links are the same files), early.js (it runs before
  // any module, so before storage.js), and the Hijri client (it hands the global fetch to net.js).
  {
    files: ['src/net.js', 'theme/site/net.js', 'hijri/net.js', 'hijri/site/net.js', 'hijri/client.js', 'hijri/site/client.js'],
    rules: byHelper('fetch')
  },
  {
    files: ['src/storage.js', 'theme/site/storage.js', 'theme/early.js'],
    rules: byHelper('localStorage', 'sessionStorage')
  }
];
