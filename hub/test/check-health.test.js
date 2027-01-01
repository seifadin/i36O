// The daily health check (scripts/check-health.js), against stand-in services: every check
// answering, each kind of failure, the retries, the warnings, and that a failure is the exit code.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { run, CHECKS, cairoToday } from '../scripts/check-health.js';
import { VERSION as CALC_VERSION } from '../hijri/calc.js';
import { reply } from './helpers.js';

const HTML = { 'Content-Type': 'text/html; charset=utf-8' };

// Every service answering well; `over` replaces the answer for a URL that includes its key.
function services(over = {}) {
  const calls = [];
  const fetch = async (url, init = {}) => {
    calls.push({ url, init });
    for (const [part, answer] of Object.entries(over)) if (url.includes(part)) return typeof answer === 'function' ? answer(url, init) : answer;
    if (url.startsWith('https://i36o.web.app/')) return reply(200, '<!doctype html>', HTML);
    if (url === 'https://theme.i36o.workers.dev/theme.css') return reply(200, ':root{}', { 'Content-Type': 'text/css' });
    if (url.startsWith('https://dar-hijri.i36o.workers.dev/?date=')) {
      return reply(200, { date: url.slice(-10), h: { y: 1448, m: 6, d: 5 }, source: 'dar', provisional: false, v: CALC_VERSION });
    }
    if (url === 'https://quran.i36o.workers.dev/i360/health') return reply(200, { ok: true, pageVersion: '1.7.3', texts: 120, exegesis: '2025-03-30' });
    if (url === 'https://lib.i36o.workers.dev/quran/manifest.json') return reply(200, { texts: {} });
    if (url.startsWith('https://api.baserow.io/api/database/rows/table/193270/')) return reply(200, { results: [{ Edition: '12' }], next: null });
    if (url === 'https://i360-e.web.app/day/') return reply(301, '', { Location: 'https://i36o.web.app/day/' });
    return reply(404, 'unexpected ' + url);
  };
  return { fetch, calls };
}

async function check(over, key = 'read-only-key') {
  const s = services(over);
  const lines = [];
  const failures = await run({ fetch: s.fetch, key, now: new Date('2026-11-29T08:00:00Z'), log: (l) => lines.push(l) });
  return { failures, lines, calls: s.calls };
}
const hostOf = (call) => new URL(call.url).host;
const line = (lines, name) => lines.find((l) => l.slice(2).startsWith(name));

test('health check: every service answering → no failures, one line each and a summary', async () => {
  const { failures, lines, calls } = await check();
  assert.equal(failures, 0);
  assert.equal(lines.length, CHECKS.length + 1);
  for (const l of lines.slice(0, -1)) assert.equal(l[0], '✓', l);
  assert.equal(line(lines, 'Hijri Worker'), '✓ Hijri Worker — 5-6-1448');
  assert.equal(line(lines, 'Quran Worker'), '✓ Quran Worker — 120 texts');
  assert.equal(lines.at(-1), `All ${CHECKS.length} checks answered.`);
  // The Hijri Worker is asked for Cairo's day; Baserow with the key; the forwarder without following it.
  assert.ok(calls.some((c) => c.url === 'https://dar-hijri.i36o.workers.dev/?date=2026-11-29'));
  assert.equal(calls.find((c) => hostOf(c) === 'api.baserow.io').init.headers.Authorization, 'Token read-only-key');
  assert.equal(calls.find((c) => hostOf(c) === 'i360-e.web.app').init.redirect, 'manual');
});

test('health check: a service answering 5xx is tried again, then counted as a failure', async () => {
  const { failures, lines, calls } = await check({ 'theme.css': reply(503, 'down') });
  assert.equal(failures, 1);
  assert.equal(line(lines, 'Theme site'), '✗ Theme site — HTTP 503');
  assert.equal(calls.filter((c) => c.url.includes('theme.css')).length, 3);
  assert.equal(lines.at(-1), `1 of ${CHECKS.length} checks failed.`);
});

test('health check: a 404 is final (not tried again); a page that isn\'t HTML fails', async () => {
  const { failures, lines, calls } = await check({ '/md/': reply(404, 'gone'), '/cse/': reply(200, '{}', { 'Content-Type': 'application/json' }) });
  assert.equal(failures, 2);
  assert.equal(line(lines, 'Reader'), '✗ Reader — HTTP 404');
  assert.equal(calls.filter((c) => c.url.endsWith('/md/')).length, 1);
  assert.match(line(lines, 'CSE'), /^✗ CSE — not HTML/);
});

test('health check: one slow answer then a good one is not an alarm', async () => {
  let n = 0;
  const { failures } = await check({ 'i36o.web.app/day/': () => (++n === 1 ? Promise.reject(new TypeError('fetch failed')) : reply(200, '<!doctype html>', HTML)) });
  assert.equal(failures, 0);
  assert.equal(n, 2);
});

test('health check: the Hijri Worker — down fails; a calculated date or an outdated calc.js only warns', async () => {
  const down = await check({ 'dar-hijri': reply(500, 'down') });
  assert.equal(down.failures, 1);
  assert.match(line(down.lines, 'Hijri Worker'), /^✗ Hijri Worker — status 500/);
  const calc = await check({ 'dar-hijri': (url) => reply(200, { date: url.slice(-10), h: { y: 1448, m: 6, d: 5 }, source: 'calc', provisional: false, v: CALC_VERSION }) });
  assert.equal(calc.failures, 0);
  assert.equal(line(calc.lines, 'Hijri Worker'), '✱ Hijri Worker — calculated date (Dar al-Ifta not reached)');
  const old = await check({ 'dar-hijri': (url) => reply(200, { date: url.slice(-10), h: { y: 1448, m: 6, d: 5 }, source: 'dar', provisional: false, v: CALC_VERSION - 1 }) });
  assert.equal(old.failures, 0);
  assert.match(line(old.lines, 'Hijri Worker'), /^✱ Hijri Worker — its calc\.js differs/);
});

test('health check: the quran Worker unwell, lib gone, Baserow empty, a forwarder pointing elsewhere — each fails', async () => {
  const { failures, lines } = await check({
    '/i360/health': reply(503, { ok: false, error: 'lib manifest: HTTP 500' }),
    'manifest.json': reply(404, 'gone'),
    'api.baserow.io': reply(200, { results: [], next: null }),
    'i360-e.web.app': reply(301, '', { Location: 'https://example.com/' })
  });
  assert.equal(failures, 4);
  assert.equal(line(lines, 'Quran Worker'), '✗ Quran Worker — HTTP 503');
  assert.equal(line(lines, 'lib site'), '✗ lib site — HTTP 404');
  assert.equal(line(lines, 'Baserow'), '✗ Baserow — i360dbc has no row');
  assert.equal(line(lines, 'Forwarder'), '✗ Forwarder — 301 → https://example.com/');
  const sick = await check({ '/i360/health': reply(200, { ok: false, error: 'no texts' }) });
  assert.equal(line(sick.lines, 'Quran Worker'), '✗ Quran Worker — no texts');
});

test('health check: without BASEROW_KEY the Baserow check is skipped with a warning, never a failure', async () => {
  const { failures, lines, calls } = await check({}, '');
  assert.equal(failures, 0);
  assert.equal(line(lines, 'Baserow'), '✱ Baserow — skipped: BASEROW_KEY not set');
  assert.ok(!calls.some((c) => hostOf(c) === 'api.baserow.io'));
});

test('health check: the Hijri day is Cairo\'s, not UTC\'s', () => {
  assert.equal(cairoToday(new Date('2026-11-28T22:30:00Z')), '2026-11-29');
  assert.equal(cairoToday(new Date('2026-11-28T21:30:00Z')), '2026-11-28');
});
