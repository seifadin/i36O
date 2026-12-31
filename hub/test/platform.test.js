// openNewTab (src/platform.js): a blocked pop-up told apart from a tab that opened elsewhere.
import test from 'node:test';
import assert from 'node:assert/strict';
import { openNewTab } from '../src/platform.js';

const withWindow = (open, Capacitor, run) => {
  globalThis.window = { open };
  if (Capacitor) globalThis.Capacitor = Capacitor;
  try { return run(); } finally { delete globalThis.window; delete globalThis.Capacitor; }
};
const on = (platform) => ({ getPlatform: () => platform });

test('a new tab: opened, blocked (null, already closed, or thrown)', () => {
  const tab = { opener: 1, closed: false };
  assert.equal(withWindow(() => tab, null, () => openNewTab('https://x.org/')), true);
  assert.equal(tab.opener, null, 'the new page can\'t reach back');
  assert.equal(withWindow(() => null, null, () => openNewTab('https://x.org/')), false);
  assert.equal(withWindow(() => ({ closed: true }), null, () => openNewTab('https://x.org/')), false);
  assert.equal(withWindow(() => { throw new Error('sandboxed'); }, null, () => openNewTab('https://x.org/')), false);
});

test('inside the iPhone app null means Safari took the link; elsewhere it still means blocked', () => {
  assert.equal(withWindow(() => null, on('ios'), () => openNewTab('https://x.org/')), true);
  assert.equal(withWindow(() => null, on('android'), () => openNewTab('https://x.org/')), false);
  assert.equal(withWindow(() => null, on('web'), () => openNewTab('https://x.org/')), false);
});
