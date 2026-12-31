// Scenarios for hijri/worker/source.js with a fake clock, a fake Dar al-Ifta and a
// fake KV — run with `npm test`. Dates follow Jumada al-Ula 1448 as Dar al-Ifta showed
// it (8 Jumada al-Ula = 2026-10-19), so the 29th falls on 2026-11-09.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as calc from '../hijri/calc.js';
import * as S from '../hijri/worker/source.js';

const EN = ['Muharram', 'Safar', "Rabi' al-Awwal", "Rabi' al-Akhir", 'Jumada al-Ula', 'Jumada al-Akhirah', 'Rajab', "Sha'ban", 'Ramadan', 'Shawwal', "Dhu al-Qi'dah", 'Dhu al-Hijjah'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

// A Cairo wall-clock time as an instant (Cairo is UTC+3 until 2026-10-29, then UTC+2).
function cairo(date, time) {
  for (const off of ['+03:00', '+02:00']) {
    const t = new Date(`${date}T${time}:00${off}`);
    const hh = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(t);
    if (calc.todayIn('Africa/Cairo', t) === date && hh === time) return t;
  }
  throw new Error(`no such Cairo time ${date} ${time}`);
}

// Dar al-Ifta's home page header, as the site prints it.
function page(h, gregorian) {
  const g = calc.parseYMD(gregorian);
  const day = new Intl.DateTimeFormat('en-GB', { weekday: 'long', timeZone: 'UTC' }).format(g);
  return `<html><body><nav>…</nav><div class="date">Hijri Date <span>"${h.d} ${EN[h.m - 1]} ${h.y}"</span>` +
    ` Gregorian Date <span>${day}, ${String(g.getUTCDate()).padStart(2, '0')} ${MONTHS[g.getUTCMonth()]} ${g.getUTCFullYear()}</span></div></body></html>`;
}

// The fake Dar al-Ifta: `show` decides what the site prints; the API always times out (as from Cloudflare).
function fakeDar(show) {
  const calls = [];
  const fetch = async (url) => {
    calls.push(url);
    if (url === S.SITE) {
      const s = show();
      if (s instanceof Error) throw s;
      if (typeof s === 'number') return { ok: false, status: s, text: async () => '' };
      return { ok: true, status: 200, text: async () => page(s.h, s.gregorian) };
    }
    const e = new Error('aborted'); e.name = 'AbortError'; throw e;
  };
  fetch.calls = calls;
  return fetch;
}

function fakeKV(initial) {
  const m = new Map(initial ? [[S.STATE_KEY, JSON.stringify(initial)]] : []);
  return { get: async (k) => (m.has(k) ? m.get(k) : null), put: async (k, v) => { m.set(k, v); }, map: m };
}

const J = (d) => ({ y: 1448, m: 5, d });                  // Jumada al-Ula 1448
const J2 = (d) => ({ y: 1448, m: 6, d });                 // Jumada al-Akhirah 1448
const state = (anchor, previous = null) => ({ anchor, previous, offset: -1, checkedAt: null, error: null });

test('reads the site header and the API text', () => {
  assert.deepEqual(S.parseSite(page(J(8), '2026-10-19')), { h: J(8), gregorian: '2026-10-19' });
  assert.deepEqual(S.parseApi('"8 جمادى الأولى 1448"'), { h: J(8), gregorian: null });
  assert.deepEqual(S.parseApi('٢٩ ذو الحجة ١٤٤٨').h, { y: 1448, m: 12, d: 29 });
  assert.equal(S.parseSite('<html>nothing here</html>'), null);
  for (const [name, n] of [["Rabi' al-Thani", 4], ['Jumada al-Ula', 5], ['Jumada al-Akhirah', 6], ['Dhu-al-Hijjah', 12], ["Dhu al-Qi'dah", 11], ["Sha'ban", 8]]) {
    assert.equal(S.hijriMonthNumber(name), n, name);
  }
});

test('first deploy: nothing is read before 21:00, then the reading becomes the anchor', async () => {
  const kv = fakeKV(), dar = fakeDar(() => ({ h: J(8), gregorian: '2026-10-19' }));
  const src = S.createSource({ calc, fetch: dar, kv });
  assert.equal((await src.check(cairo('2026-10-19', '13:00'))).action, 'wait');
  assert.equal(dar.calls.length, 0);
  const r = await src.check(cairo('2026-10-19', '21:00'));
  assert.equal(r.action, 'confirmed');
  const st = await src.readState();
  assert.deepEqual(st.anchor, { date: '2026-10-19', h: J(8) });
  assert.equal(st.offset, -1);                               // ICU islamic is one day ahead here
});

test('mid-month: Dar al-Ifta is never asked, each day is counted', async () => {
  const kv = fakeKV(state({ date: '2026-10-19', h: J(8) })), dar = fakeDar(() => { throw new Error('must not be asked'); });
  const src = S.createSource({ calc, fetch: dar, kv });
  for (const [date, d] of [['2026-10-20', 9], ['2026-10-25', 14], ['2026-11-06', 26]]) {
    assert.equal((await src.check(cairo(date, '13:00'))).action, 'none', date);
    assert.deepEqual(await src.answer(date, cairo(date, '01:00')), { date, h: J(d), source: 'dar', provisional: false });
  }
  assert.equal(dar.calls.length, 0);
});

test('day 28: the blind period counts, the check waits for the hour, a stale page is not taken', async () => {
  let shows = { h: J(27), gregorian: '2026-11-08' };          // the site still shows yesterday's Hijri date
  const kv = fakeKV(state({ date: '2026-11-07', h: J(27) })), dar = fakeDar(() => shows);
  const src = S.createSource({ calc, fetch: dar, kv });
  assert.deepEqual((await src.answer('2026-11-08', cairo('2026-11-08', '02:00'))).h, J(28));
  assert.equal((await src.check(cairo('2026-11-08', '10:00'))).action, 'wait');
  assert.equal(dar.calls.length, 0);
  assert.equal((await src.check(cairo('2026-11-08', '12:00'))).action, 'unchanged');
  shows = { h: J(28), gregorian: '2026-11-08' };
  const r = await src.check(cairo('2026-11-08', '12:30'));
  assert.equal(r.action, 'confirmed');
  assert.equal((await src.check(cairo('2026-11-08', '13:00'))).action, 'none');   // done for the day
  assert.equal(dar.calls.length, 2);
});

test('the day after the 29th: provisional until Dar al-Ifta decides, either way', async () => {
  for (const [decided, expect] of [[J2(1), J2(1)], [J(30), J(30)]]) {
    let shows = { h: J(29), gregorian: '2026-11-10' };
    const kv = fakeKV(state({ date: '2026-11-09', h: J(29) }, { date: '2026-11-08', h: J(28) }));
    const src = S.createSource({ calc, fetch: fakeDar(() => shows), kv });
    const before = await src.answer('2026-11-10', cairo('2026-11-10', '08:00'));
    assert.equal(before.source, 'calc');
    assert.equal(before.provisional, true);
    assert.deepEqual(before.h, calc.fromCivil('2026-11-10', -1));
    assert.equal((await src.check(cairo('2026-11-10', '12:00'))).action, 'unchanged');
    shows = { h: decided, gregorian: '2026-11-10' };
    assert.equal((await src.check(cairo('2026-11-10', '12:30'))).action, 'confirmed');
    assert.deepEqual(await src.answer('2026-11-10', cairo('2026-11-10', '13:00')), { date: '2026-11-10', h: expect, source: 'dar', provisional: false });
    assert.deepEqual((await src.answer('2026-11-09', cairo('2026-11-10', '13:00'))).h, J(29));   // a visitor still on the 9th
  }
});

test('after a 30th the 1st is counted; the check still runs (day 1 is in the window)', async () => {
  const kv = fakeKV(state({ date: '2026-11-10', h: J(30) })), dar = fakeDar(() => ({ h: J2(1), gregorian: '2026-11-11' }));
  const src = S.createSource({ calc, fetch: dar, kv });
  assert.deepEqual(await src.answer('2026-11-11', cairo('2026-11-11', '01:00')), { date: '2026-11-11', h: J2(1), source: 'dar', provisional: false });
  assert.equal((await src.check(cairo('2026-11-11', '12:00'))).action, 'confirmed');
});

test('failures and bad readings change nothing but the error', async () => {
  const cases = [
    [() => 503, 'failed'],
    [() => new TypeError('network'), 'failed'],
    [() => ({ h: J(28), gregorian: '2026-11-07' }), 'failed'],           // a cached page from yesterday
    [() => ({ h: { y: 1448, m: 8, d: 1 }, gregorian: '2026-11-08' }), 'rejected']   // months away from the calculator
  ];
  for (const [show, action] of cases) {
    const before = state({ date: '2026-11-07', h: J(27) });
    const kv = fakeKV(before), src = S.createSource({ calc, fetch: fakeDar(show), kv });
    const r = await src.check(cairo('2026-11-08', '12:00'));
    assert.equal(r.action, action);
    const st = await src.readState();
    assert.deepEqual(st.anchor, before.anchor);
    assert.ok(st.error);
    assert.deepEqual((await src.answer('2026-11-08', cairo('2026-11-08', '12:05'))).h, J(28));   // counting still serves
  }
});

test('answers only civil dates within a day of Cairo', async () => {
  const src = S.createSource({ calc, fetch: fakeDar(() => 500), kv: fakeKV(state({ date: '2026-10-19', h: J(8) })) });
  const now = cairo('2026-10-20', '01:30');                  // still the 19th in Los Angeles, the 20th in Jakarta
  assert.deepEqual((await src.answer('2026-10-19', now)).h, J(8));
  assert.deepEqual((await src.answer('2026-10-21', now)).h, J(10));
  assert.ok((await src.answer('2026-10-23', now)).error);
  assert.ok((await src.answer('20-10-2026', now)).error);
});

test('with nothing saved, answers are calculated and not marked provisional', async () => {
  const src = S.createSource({ calc, fetch: fakeDar(() => 500), kv: fakeKV() });
  const a = await src.answer('2026-10-19', cairo('2026-10-19', '10:00'));
  assert.deepEqual(a, { date: '2026-10-19', h: calc.fromCivil('2026-10-19'), source: 'calc', provisional: false });
});

// A KV that counts its writes.
function countingKV(initial) {
  const kv = fakeKV(initial), put = kv.put;
  kv.puts = 0;
  kv.put = async (k, v) => { kv.puts++; await put(k, v); };
  return kv;
}

test('a date that can\'t follow yesterday\'s is taken only when read again from 21:00 (no longer at the next check)', async () => {
  let shows = { h: J(30), gregorian: '2026-11-08' };          // yesterday was the 27th: today can't be the 30th
  const before = state({ date: '2026-11-07', h: J(27) });
  const kv = countingKV(before), src = S.createSource({ calc, fetch: fakeDar(() => shows), kv });
  for (const time of ['12:00', '12:30', '13:00', '20:30']) {   // the same stale page, again and again
    assert.equal((await src.check(cairo('2026-11-08', time))).action, 'doubted', time);
  }
  assert.equal(kv.puts, 1);
  assert.deepEqual((await src.readState()).anchor, before.anchor);
  assert.deepEqual((await src.answer('2026-11-08', cairo('2026-11-08', '20:35'))).h, J(28));
  shows = { h: J(29), gregorian: '2026-11-08' };              // another one at 21:00: not yet read twice
  assert.equal((await src.check(cairo('2026-11-08', '21:00'))).action, 'doubted');
  assert.equal((await src.check(cairo('2026-11-08', '21:30'))).action, 'confirmed');
  const after = await src.readState();
  assert.deepEqual(after.anchor, { date: '2026-11-08', h: J(29) });
  assert.equal(after.pending, undefined);
});

test('a correction read by day lands at the first evening check; a reading left waiting ends with its day', async () => {
  const pending = { date: '2026-11-07', h: J(30) };
  const kv = fakeKV({ ...state({ date: '2026-11-07', h: J(27) }), pending });
  const src = S.createSource({ calc, fetch: fakeDar(() => ({ h: J(30), gregorian: '2026-11-08' })), kv });
  assert.equal((await src.check(cairo('2026-11-08', '21:00'))).action, 'doubted');     // yesterday's doesn't count
  assert.equal((await src.check(cairo('2026-11-08', '21:30'))).action, 'confirmed');
  const kv2 = fakeKV(state({ date: '2026-11-07', h: J(27) }));
  const src2 = S.createSource({ calc, fetch: fakeDar(() => ({ h: J(29), gregorian: '2026-11-08' })), kv: kv2 });
  assert.equal((await src2.check(cairo('2026-11-08', '12:00'))).action, 'doubted');
  assert.equal((await src2.check(cairo('2026-11-08', '21:00'))).action, 'confirmed');
});

test('a next date is taken at once, also after Dar al-Ifta was out of reach for days', async () => {
  const kv = fakeKV(state({ date: '2026-11-05', h: J(25) }));
  const src = S.createSource({ calc, fetch: fakeDar(() => ({ h: J2(1), gregorian: '2026-11-11' })), kv });
  assert.equal((await src.check(cairo('2026-11-11', '21:00'))).action, 'confirmed');   // a 30-day month, six days on
});

test('a stalled answer ends at the time limit, and the API is tried', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const calls = [];
  const fetch = async (url) => { calls.push(url); return { ok: true, status: 200, text: () => new Promise(() => {}) }; };
  const src = S.createSource({ calc, fetch, kv: fakeKV(state({ date: '2026-11-07', h: J(27) })) });
  let result;
  src.check(cairo('2026-11-08', '12:00')).then((r) => { result = r; });
  for (let i = 0; i < 50 && !result; i++) { await new Promise((r) => setImmediate(r)); t.mock.timers.tick(1000); }
  assert.equal(result && result.action, 'failed');
  assert.deepEqual(calls, [S.SITE, S.API]);
});

test('an asked-for check does nothing minutes after another; a scheduled one always runs', async () => {
  const dar = fakeDar(() => ({ h: J(27), gregorian: '2026-11-08' }));   // unchanged: nothing to write
  const kv = countingKV(state({ date: '2026-11-07', h: J(27) }));
  const src = S.createSource({ calc, fetch: dar, kv });
  assert.equal((await src.check(cairo('2026-11-08', '12:00'), { asked: true })).action, 'unchanged');
  assert.equal((await src.check(cairo('2026-11-08', '12:02'), { asked: true })).action, 'recent');
  assert.equal(dar.calls.length, 1);
  assert.equal((await src.check(cairo('2026-11-08', '12:06'), { asked: true })).action, 'unchanged');
  assert.equal((await src.check(cairo('2026-11-08', '12:07'))).action, 'unchanged');
  assert.equal(dar.calls.length, 3);
  assert.equal(kv.puts, 0);
});

test('the state is written only when something in it changes', async () => {
  const kv = countingKV(state({ date: '2026-11-07', h: J(27) }));
  const src = S.createSource({ calc, fetch: fakeDar(() => 503), kv });
  await src.check(cairo('2026-11-08', '12:00'));
  await src.check(cairo('2026-11-08', '12:30'));               // the same failure again
  assert.equal(kv.puts, 1);
  assert.equal((await src.check(cairo('2026-11-08', '12:31'), { asked: true })).action, 'recent');   // remembered, though nothing was written for it
});

test('a saved date a day behind is put right the same evening, whenever the site changes its day', async () => {
  // Truly the 29th on 8 November; the saved date has the 27th on the 7th, so yesterday's page (the 28th) follows it.
  for (const change of ['11:00', '12:00', '14:00', '20:00']) {
    const kv = countingKV(state({ date: '2026-11-07', h: J(27) })), now = { time: '' };
    const dar = fakeDar(() => ({ h: J(now.time < change ? 28 : 29), gregorian: '2026-11-08' }));
    const src = S.createSource({ calc, fetch: dar, kv });
    for (let m = 12 * 60; m < 24 * 60; m += 30) {
      now.time = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
      await src.check(cairo('2026-11-08', now.time));
    }
    const after = await src.readState();
    assert.deepEqual(after.anchor, { date: '2026-11-08', h: J(29) }, `the site changes at ${change}`);
    assert.equal(after.pending, undefined);
    assert.ok(kv.puts <= 4, `${kv.puts} writes`);
    assert.deepEqual((await src.answer('2026-11-08', cairo('2026-11-08', '23:45'))).h, J(29));
  }
});

test('a 30th is taken the day it is shown, in a month calculated as 29 days too', async () => {
  const day = calc.toCivil({ y: 1448, m: 12, d: 1 }), h = (d) => ({ y: 1448, m: 11, d });
  const src = S.createSource({ calc, fetch: fakeDar(() => ({ h: h(30), gregorian: day })), kv: countingKV(state({ date: calc.addDays(day, -1), h: h(29) })) });
  assert.equal((await src.check(cairo(day, '12:00'))).action, 'confirmed');
  const answer = await src.answer(day, cairo(day, '12:30'));
  assert.deepEqual([answer.h, answer.provisional], [h(30), false]);
});

test('in the evening a new month is never taken as a correction: on the sighting night it can be tomorrow\'s', async () => {
  const kv = countingKV(state({ date: '2026-11-08', h: J(28) })), now = { time: '', date: '2026-11-09' };
  // Truly the 29th on 9 November and the 1st on the 10th; the site shows the new month from 20:00 on the 9th.
  const next = { y: 1448, m: 6, d: 1 };
  const dar = fakeDar(() => ({ h: now.date === '2026-11-09' && now.time < '20:00' ? J(29) : next, gregorian: now.date }));
  const src = S.createSource({ calc, fetch: dar, kv });
  for (now.date of ['2026-11-09', '2026-11-10']) for (let m = 12 * 60; m < 24 * 60; m += 30) {
    now.time = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
    await src.check(cairo(now.date, now.time));
    assert.deepEqual((await src.answer(now.date, cairo(now.date, now.time))).h, now.date === '2026-11-09' ? J(29) : next, `${now.date} ${now.time}`);
  }
});

test('in the evening a 30th isn\'t taken for the 29th either: it can be tomorrow\'s', async () => {
  const kv = countingKV(state({ date: '2026-11-08', h: J(28) })), now = { time: '', date: '' };
  const dar = fakeDar(() => ({ h: now.date === '2026-11-09' && now.time < '20:30' ? J(29) : J(30), gregorian: now.date }));
  const src = S.createSource({ calc, fetch: dar, kv });
  for (now.date of ['2026-11-09', '2026-11-10']) for (let m = 12 * 60; m < 24 * 60; m += 30) {
    now.time = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
    await src.check(cairo(now.date, now.time));
    assert.deepEqual((await src.answer(now.date, cairo(now.date, now.time))).h, now.date === '2026-11-09' ? J(29) : J(30), `${now.date} ${now.time}`);
  }
});

test('an evening reading that fails or can\'t be right changes nothing, and is tried again; a state kept by an earlier version too', async () => {
  let shows = null;
  const kv = countingKV(state({ date: '2026-11-08', h: J(28) }));            // without `evening`
  const src = S.createSource({ calc, fetch: fakeDar(() => { if (!shows) throw new Error('down'); return shows; }), kv });
  assert.equal((await src.check(cairo('2026-11-08', '21:00'))).action, 'failed');
  shows = { h: { y: 1448, m: 9, d: 1 }, gregorian: '2026-11-08' };
  assert.equal((await src.check(cairo('2026-11-08', '21:30'))).action, 'rejected');
  assert.deepEqual((await src.readState()).anchor, { date: '2026-11-08', h: J(28) });
  shows = { h: J(28), gregorian: '2026-11-08' };
  assert.equal((await src.check(cairo('2026-11-08', '22:00'))).action, 'verified');
  assert.equal((await src.check(cairo('2026-11-08', '22:30'))).action, 'none');
});

test('a right date is read once more in the evening, and then no more; an odd date shown for two hours then changes nothing', async () => {
  let shows = { h: J(28), gregorian: '2026-11-08' };
  const kv = countingKV(state({ date: '2026-11-07', h: J(27) })), dar = fakeDar(() => shows);
  const src = S.createSource({ calc, fetch: dar, kv });
  assert.equal((await src.check(cairo('2026-11-08', '12:00'))).action, 'confirmed');
  assert.equal((await src.check(cairo('2026-11-08', '20:30'))).action, 'none');
  shows = { h: J(30), gregorian: '2026-11-08' };
  assert.equal((await src.check(cairo('2026-11-08', '21:00'))).action, 'doubted');
  assert.deepEqual((await src.readState()).anchor.h, J(28));
  assert.equal((await src.check(cairo('2026-11-08', '21:30'))).action, 'doubted');
  assert.equal((await src.check(cairo('2026-11-08', '22:30'))).action, 'doubted');
  assert.deepEqual((await src.readState()).anchor.h, J(28));
  shows = { h: J(28), gregorian: '2026-11-08' };
  assert.equal((await src.check(cairo('2026-11-08', '23:00'))).action, 'verified');
  assert.equal((await src.check(cairo('2026-11-08', '23:30'))).action, 'none');
  assert.equal(dar.calls.length, 5);
  assert.deepEqual((await src.readState()).previous, { date: '2026-11-07', h: J(27) });
});
