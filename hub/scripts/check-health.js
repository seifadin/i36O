#!/usr/bin/env node
// The daily health check (.github/workflows/health-check.yml): is every i360 service answering?
// Asks each one as a visitor would — the app's site and its three pages, the theme site, the
// Hijri Worker, the quran Worker, the lib site, Baserow's settings table and one forwarder — and
// prints one line each. Any failure ends with exit 1, so the workflow fails and GitHub emails.
// Nothing about any user is read or sent: these are our own addresses, asked from GitHub.
//
//   node scripts/check-health.js       needs BASEROW_KEY (the read-only token) for the Baserow check;
//                                       without it that check is skipped with a warning
//
// Each check is tried again after a passing failure (net.js retrying: network, timeout, 5xx, 429),
// so one slow answer is not an alarm. A warning (✱) is reported but doesn't fail the run.
import { APP_ORIGIN, THEME_ORIGIN, QURAN_ORIGIN, LIB, SITE_FORWARDERS } from '../src/sites.js';
import { fetchWithTimeout, retrying, httpError } from '../src/net.js';
import * as Hijri from '../hijri/client.js';
import * as inventory from '../indexer/inventory.js';
import { TABLE_RESOURCES } from '../indexer/quran-data.js';

const TIMEOUT_MS = 15000;      // a check, not a page: room for a slow cold start
const RETRIES = 2;
// The pause before a retry (then doubled); the hub's tests set I360_RETRY_BACKOFF_MS, as for the indexer.
const BACKOFF_MS = Number(process.env.I360_RETRY_BACKOFF_MS) || 2000;

// A page answers 200 with HTML.
const page = (url) => async ({ fetch }) => {
  const r = await fetch(url);
  if (!r.ok) throw httpError(r.status);
  if (!/text\/html/.test(r.headers.get('content-type') || '')) throw new Error(`not HTML: ${r.headers.get('content-type')}`);
  return { status: 'ok' };
};

/** @type {{ name: string, run: (ctx: any) => Promise<{ status: 'ok' | 'warn', note?: string }> }[]} */
const CHECKS = [
  { name: 'App', run: page(`${APP_ORIGIN}/`) },
  { name: 'Daily Reflection', run: page(`${APP_ORIGIN}/day/`) },
  { name: 'Reader', run: page(`${APP_ORIGIN}/md/`) },
  { name: 'CSE', run: page(`${APP_ORIGIN}/cse/`) },
  {
    name: 'Theme site',
    run: async ({ fetch }) => {
      const r = await fetch(`${THEME_ORIGIN}/theme.css`);
      if (!r.ok) throw httpError(r.status);
      if (!/text\/css/.test(r.headers.get('content-type') || '')) throw new Error(`not CSS: ${r.headers.get('content-type')}`);
      return { status: 'ok' };
    }
  },
  {
    // Through hijri/client.js, as the pages ask. It never fails — it falls back to its own
    // calculation, saying why in `error` — so: an error is a failure; a date the Worker itself
    // calculated (Dar al-Ifta not reached), or a Worker older than this calc.js, is a warning.
    name: 'Hijri Worker',
    run: async ({ fetch, today }) => {
      const a = await Hijri.get({ date: today, fetch, timeoutMs: TIMEOUT_MS });
      if (a.error) throw new Error(a.error);
      if (a.outdated) return { status: 'warn', note: 'its calc.js differs from the repo (republish it)' };
      if (a.source !== 'dar') return { status: 'warn', note: 'calculated date (Dar al-Ifta not reached)' };
      return { status: 'ok', note: `${a.h.d}-${a.h.m}-${a.h.y}${a.provisional ? ' (provisional)' : ''}` };
    }
  },
  {
    name: 'Quran Worker',
    run: async ({ fetch }) => {
      const r = await fetch(`${QURAN_ORIGIN}/i360/health`);
      if (!r.ok) throw httpError(r.status);
      const h = await r.json();
      if (!h.ok) throw new Error(h.error || 'not ok');
      return { status: 'ok', note: `${h.texts} texts` };
    }
  },
  {
    name: 'lib site',
    run: async ({ fetch }) => {
      const r = await fetch(`${LIB}quran/manifest.json`);
      if (!r.ok) throw httpError(r.status);
      await r.json();
      return { status: 'ok' };
    }
  },
  {
    // The settings table the app reads first (i360dbc), through the indexer's own reader.
    name: 'Baserow',
    run: async ({ fetch, key }) => {
      if (!key) return { status: 'warn', note: 'skipped: BASEROW_KEY not set' };
      const { rows } = await inventory.readRows(fetch, key, TABLE_RESOURCES, ['Edition']);
      if (!rows.length) throw new Error('i360dbc has no row');
      return { status: 'ok' };
    }
  },
  {
    // One old address still forwarding, path kept (hub/firebase.json; test/sites.test.js checks the rules).
    name: 'Forwarder',
    run: async ({ fetch }) => {
      const r = await fetch(`https://${SITE_FORWARDERS[0]}/day/`, { redirect: 'manual' });
      const to = r.headers.get('location') || '';
      if (r.status !== 301 || !to.startsWith(`${APP_ORIGIN}/day`)) throw new Error(`${r.status} → ${to || 'nowhere'}`);
      return { status: 'ok' };
    }
  }
];

// Today in Cairo, YYYY-MM-DD (the Hijri Worker's day).
function cairoToday(now) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(now).map((p) => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

/**
 * Runs every check; resolves to the number of failures.
 * @param {{ fetch?: typeof fetch, key?: string, now?: Date, log?: (line: string) => void, checks?: typeof CHECKS }} [options]
 */
async function run({ fetch: send = globalThis.fetch, key = process.env.BASEROW_KEY, now = new Date(), log = console.log, checks = CHECKS } = {}) {
  const fetch = (url, init = {}) => fetchWithTimeout(url, { ...init, timeout: TIMEOUT_MS, fetch: send });
  const ctx = { fetch, key, today: cairoToday(now) };
  let failures = 0;
  for (const check of checks) {
    let result;
    try {
      result = await retrying(() => check.run(ctx), { retries: RETRIES, backoff: BACKOFF_MS });
    } catch (e) {
      failures++;
      result = { status: 'fail', note: e?.name === 'AbortError' ? 'no answer in time' : (e?.message || String(e)) };
    }
    const mark = { ok: '✓', warn: '✱', fail: '✗' }[result.status];
    log(`${mark} ${check.name}${result.note ? ` — ${result.note}` : ''}`);
  }
  log(failures ? `${failures} of ${checks.length} checks failed.` : `All ${checks.length} checks answered.`);
  return failures;
}

export { run, CHECKS, cairoToday };

if (import.meta.url === `file://${process.argv[1]}`) {
  process.exitCode = (await run()) ? 1 : 0;
}
