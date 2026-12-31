/* dar-hijri Worker — retrieval rules: when to ask Dar al-Ifta, what to keep,
   and what date to give for a civil date. No calendar arithmetic of its own:
   that is hijri/calc.js. Dependencies are passed in (fetch, KV, clock), so the
   rules run the same in the Worker and in the tests.

   The rules:
   - Days 3–27: Dar al-Ifta is not asked. Each day is the last confirmed date + 1
     (counting is certain up to day 29: every month has at least 29 days).
   - Days 28–2: a scheduled check (every 30 minutes, from CHECK_FROM_HOUR Cairo
     time) asks Dar al-Ifta until its date differs from yesterday's — its site
     keeps yesterday's Hijri date for part of the day — then stops for the day.
   - A reading is taken at once when it can follow the last confirmed date; any
     other (still within MAX_OFFSET of the calculator) only when a later check the
     same day reads it again, from FIRST_READ_HOUR: by then the site has changed
     day, so the same stale page read twice isn't taken.
   - A date taken before FIRST_READ_HOUR is read once more from then on: were the saved
     date a day behind, yesterday's page could follow it. Another date still shown at
     LAST_READ_HOUR replaces it (a wrong one shown for an hour or two doesn't), except a
     30th or a new month's: on the sighting night that can be tomorrow's, shown early.
     (On an ordinary evening the site doesn't move on: seen on 31 December 2026, up
     to 23:15.)
   - Until then (the blind period) +1 fills the gap, except the day after the 29th
     (the 30th or the 1st): that day is calculated and marked provisional.
   - With nothing saved yet (first deploy), the first reading waits until
     FIRST_READ_HOUR, so a stale page can't become the starting point.
   - Dar al-Ifta's date is Egypt's (Cairo's civil date); a visitor's date is answered
     only within one day of Cairo's, which covers every time zone.

   State, one KV key (STATE_KEY), written only when something but checkedAt changes:
     { anchor: {date, h}, previous: {date, h} | null, offset, checkedAt, error, pending?: {date, h}, evening? }
   anchor = the last date confirmed from Dar al-Ifta (date = Cairo civil date); pending =
   a reading that couldn't follow it, waiting to be read again; evening = the last Cairo
   date settled by a reading from FIRST_READ_HOUR on; checkedAt = the check that last wrote
   the state. */

import { fetchWithTimeout } from '../../src/net.js';
import { toWestern } from '../../src/digits.js';

const CAIRO = 'Africa/Cairo';
const STATE_KEY = 'state';
const CHECK_FROM_HOUR = 12;          // Cairo hour from which Dar al-Ifta is asked (days 28–2); set from observation
const FIRST_READ_HOUR = 21;          // by this hour the site has changed day, so a reading isn't stale: the earliest for
                                     // the first one (nothing saved) and for taking one that can't follow
const LAST_READ_HOUR = 23;           // another date read all evening replaces the day's own only from this hour
const MAX_OFFSET = 3;                // furthest Dar al-Ifta is accepted from the calculator, in days
const SITE = 'https://www.dar-alifta.org/en';
const API = 'https://di107.dar-alifta.org/api/HijriDate?langID=1';
const SITE_TIMEOUT_MS = 7000;
const API_TIMEOUT_MS = 3000;
const ASKED_GAP_MS = 5 * 60000;      // a check asked for by hand does nothing this soon after another
const HEADERS = { Accept: 'text/html,application/json,text/plain,*/*', 'User-Agent': 'Mozilla/5.0 (compatible; dar-hijri-worker)' };

const MONTHS_EN = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const MONTHS_AR = ['محرم', 'صفر', 'ربيع الأول', 'ربيع الآخر', 'جمادى الأولى', 'جمادى الآخرة', 'رجب', 'شعبان', 'رمضان', 'شوال', 'ذو القعدة', 'ذو الحجة'];

/* ---------- reading Dar al-Ifta ---------- */

// English month name as the site writes it ("Rabi' al-Awwal", "Jumada al-Ula", "Dhu-al-Hijjah") -> 1..12, 0 if unknown.
function hijriMonthNumber(name) {
  const n = String(name).toLowerCase().replace(/[^a-z]/g, '');
  if (n.includes('muharram')) return 1;
  if (n.includes('safar')) return 2;
  if (n.startsWith('rabi')) return /awwal|awal|ula|first/.test(n) ? 3 : 4;
  if (n.startsWith('jumad') || n.startsWith('jamad')) return /awwal|awal|ula|first/.test(n) ? 5 : 6;
  if (n.includes('rajab')) return 7;
  if (n.includes('shaban') || n.includes('shaaban')) return 8;
  if (n.includes('ramadan') || n.includes('ramadhan')) return 9;
  if (n.includes('shawwal')) return 10;
  if (/^(dhu|dhul|zu|zul)/.test(n)) return /hij/.test(n) ? 12 : (/q[ai]/.test(n) ? 11 : 0);
  return 0;
}

const toText = (html) => html
  .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
  .replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;|&#160;/g, ' ').replace(/&#0?39;|&rsquo;|&lsquo;/g, "'").replace(/&quot;|&ldquo;|&rdquo;/g, '"').replace(/&amp;/g, '&')
  .replace(/\s+/g, ' ').trim();

// "Hijri Date 8 Jumada al-Ula 1448 Gregorian Date Monday, 19 October 2026" -> { h, gregorian }.
// Only the part of the page around the header is cleaned (the whole page costs too much CPU).
function parseSite(html) {
  const at = html.indexOf('Hijri Date');
  if (at < 0) return null;
  const text = toText(html.slice(Math.max(0, at - 200), at + 3000));
  const m = /Hijri Date\s*["“]?\s*(\d{1,2})\s+([A-Za-z][A-Za-z'’\-\s]{2,30}?)\s+(1[3-6]\d\d)\s*["”]?\s*Gregorian Date\s*(?:[A-Za-z]+,?\s*)?(\d{1,2})\s+([A-Za-z]+)\s+(20\d\d)/i.exec(text);
  if (!m) return null;
  const month = hijriMonthNumber(m[2]), gm = MONTHS_EN.indexOf(m[5].toLowerCase()) + 1;
  if (!month || !gm) return null;
  return {
    h: { y: +m[3], m: month, d: +m[1] },
    gregorian: `${m[6]}-${String(gm).padStart(2, '0')}-${String(+m[4]).padStart(2, '0')}`
  };
}

// Dar al-Ifta's Arabic text, made comparable: Western digits (the shared toWestern, src/digits.js), no
// diacritics or tatweel, one form of alef, ya and ta marbuta, single spaces.
const normAr = (s) => toWestern(s)
  .replace(/[ً-ْـ]/g, '').replace(/[إأآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/\s+/g, ' ').trim();
const AR_MONTHS = (() => {
  const list = { 'ربيع الثاني': 4, 'جمادى الأول': 5, 'جمادى الثانية': 6, 'جمادى الآخر': 6 };
  MONTHS_AR.forEach((name, i) => { list[name] = i + 1; });
  const out = {};
  Object.keys(list).forEach((k) => { out[normAr(k)] = list[k]; });
  return out;
})();

// The API's text, "8 جمادى الأولى 1448" (possibly quoted) -> { h, gregorian: null }. It carries no Gregorian date.
function parseApi(text) {
  const m = normAr(String(text).replace(/^"+|"+$/g, '')).match(/(\d{1,2})\s+(.+?)\s+(\d{4})/);
  if (!m) return null;
  const month = AR_MONTHS[normAr(m[2])];
  return month ? { h: { y: +m[3], m: month, d: +m[1] }, gregorian: null } : null;
}

/* ---------- the rules ---------- */

function cairoHour(now) {
  return parseInt(new Intl.DateTimeFormat('en-GB', { timeZone: CAIRO, hour: '2-digit', hourCycle: 'h23' }).format(now), 10);
}

// Whether `next` can be the date n days after `from`: every month has 29 or 30 days.
function follows(from, n, next) {
  const months = (next.y - from.y) * 12 + next.m - from.m;
  if (months === 0) return next.d - from.d === n;
  const length = n - next.d + from.d;                                    // of the months passed, together
  const first = from.d === 30 ? 30 : 29;
  return months > 0 && length >= first + (months - 1) * 29 && length <= months * 30;
}

const sameDate = (a, b) => a.y === b.y && a.m === b.m && a.d === b.d;
const laterMonth = (a, b) => (a.y - b.y) * 12 + a.m - b.m > 0;           // a's month comes after b's

// When each KV's Dar al-Ifta was last asked: an unchanged answer writes nothing, so the state
// doesn't say. Kept as long as this copy of the Worker runs.
const askedAt = new WeakMap();

function createSource({ calc, fetch, kv }) {
  if (!calc || !fetch || !kv) throw new Error('createSource: calc, fetch and kv are required');

  // The passed-in fetch, with a time limit for the whole answer, its text included (src/net.js,
  // shared with the hub pages).
  const get = (url, ms) => fetchWithTimeout(url, { timeout: ms, fetch, headers: HEADERS, redirect: 'follow' }, (r) => {
    if (!r.ok) throw new Error(`status ${r.status}`);
    return r.text();
  });

  // Dar al-Ifta's date as shown now: the site first (it also shows its Gregorian date), then the API.
  async function readDar(cairoToday) {
    const attempts = [];
    try {
      const p = parseSite(await get(SITE, SITE_TIMEOUT_MS));
      if (!p) throw new Error('date not found in page');
      if (p.gregorian !== cairoToday) throw new Error(`page shows ${p.gregorian}, Cairo is on ${cairoToday}`);
      return { reading: p.h, via: 'site', attempts };
    } catch (e) { attempts.push(`site: ${why(e)}`); }
    try {
      const p = parseApi(await get(API, API_TIMEOUT_MS));
      if (!p) throw new Error('unexpected format');
      return { reading: p.h, via: 'api', attempts };
    } catch (e) { attempts.push(`api: ${why(e)}`); }
    return { reading: null, via: null, attempts };
  }

  async function readState() {
    const raw = await kv.get(STATE_KEY);
    if (!raw) return { anchor: null, previous: null, offset: null, checkedAt: null, error: null };
    try { return JSON.parse(raw); } catch (e) { return { anchor: null, previous: null, offset: null, checkedAt: null, error: 'unreadable state' }; }
  }

  // The Hijri date of a civil date from the confirmed dates alone; null when counting can't tell.
  function counted(state, date) {
    for (const a of [state.anchor, state.previous]) {
      if (!a) continue;
      const diff = calc.diffDays(a.date, date);
      if (diff >= 0) { const h = calc.countForward(a.h, diff); if (h) return h; }
      else if (a.h.d + diff >= 1) return { y: a.h.y, m: a.h.m, d: a.h.d + diff };   // earlier in the same month
    }
    return null;
  }

  // What a scheduled run should do today: nothing, or ask Dar al-Ifta.
  function needsCheck(state, cairoToday, now) {
    if (!state.anchor) return true;
    if (state.anchor.date === cairoToday) return state.evening !== cairoToday && cairoHour(now) >= FIRST_READ_HOUR;   // confirmed today: only read once more in the evening
    const today = counted(state, cairoToday);
    return !today || today.d >= 28 || today.d <= 2;
  }

  // Everything in the state that answers or later checks depend on.
  const kept = (state) => JSON.stringify({ ...state, checkedAt: null });

  // One run: scheduled (every 30 minutes) or `asked` for by hand. Returns what happened, for the
  // log and the tests.
  async function check(now, { asked = false } = {}) {
    const cairoToday = calc.todayIn(CAIRO, now);
    const state = await readState();
    if (!needsCheck(state, cairoToday, now)) return { action: 'none', cairoToday };
    const last = Math.max(askedAt.get(kv) || 0, Date.parse(state.checkedAt) || 0);
    if (asked && now.getTime() - last < ASKED_GAP_MS) return { action: 'recent', cairoToday };

    // Before the check hour the blind period's +1 stands; with nothing to compare with, wait longer.
    const yesterday = counted(state, calc.addDays(cairoToday, -1));
    if (cairoHour(now) < (yesterday ? CHECK_FROM_HOUR : FIRST_READ_HOUR)) return { action: 'wait', cairoToday };

    askedAt.set(kv, now.getTime());
    const before = kept(state);
    const { reading, via, attempts } = await readDar(cairoToday);
    const evening = cairoHour(now) >= FIRST_READ_HOUR;
    const again = state.anchor && state.anchor.date === cairoToday;      // today's date, read once more
    const readTwice = cairoHour(now) >= (again ? LAST_READ_HOUR : FIRST_READ_HOUR) && !(again && reading.d === 30) && state.pending && state.pending.date === cairoToday && sameDate(state.pending.h, reading || {});
    let result;
    if (!reading || !calc.isHijri(reading)) {
      state.error = attempts.join('; ') || 'no reading';
      result = { action: 'failed', cairoToday, error: state.error };
    } else if (calc.offsetFor(cairoToday, reading, MAX_OFFSET) === null) {
      state.error = `implausible date ${reading.d}/${reading.m}/${reading.y}`;
      result = { action: 'rejected', cairoToday, error: state.error };
    } else if (again && (sameDate(reading, state.anchor.h) || laterMonth(reading, state.anchor.h))) {
      delete state.pending;
      state.evening = cairoToday;
      state.error = null;
      result = { action: 'verified', cairoToday, via };
    } else if (!again && yesterday && sameDate(reading, yesterday)) {
      delete state.pending;
      state.error = null;
      result = { action: 'unchanged', cairoToday, via };                // Dar al-Ifta hasn't moved to today yet
    } else if (state.anchor && !follows(state.anchor.h, calc.diffDays(state.anchor.date, cairoToday), reading) && !readTwice) {
      state.pending = { date: cairoToday, h: reading };
      state.error = `${reading.d}/${reading.m}/${reading.y} ${again ? 'isn\'t' : 'can\'t follow'} ${state.anchor.h.d}/${state.anchor.h.m}/${state.anchor.h.y}: waiting to read it again`;
      result = { action: 'doubted', cairoToday, via, h: reading };
    } else {
      delete state.pending;
      if (!again) state.previous = state.anchor;
      if (evening) state.evening = cairoToday;
      state.anchor = { date: cairoToday, h: reading };
      state.offset = calc.offsetFor(cairoToday, reading, MAX_OFFSET);
      state.error = null;
      result = { action: 'confirmed', cairoToday, via, h: reading };
    }
    if (kept(state) !== before) await kv.put(STATE_KEY, JSON.stringify({ ...state, checkedAt: now.toISOString() }));
    return result;
  }

  // The answer for a visitor's civil date: { date, h, source, provisional } or { error }.
  async function answer(date, now) {
    if (!calc.parseYMD(date)) return { error: 'date must be YYYY-MM-DD' };
    const cairoToday = calc.todayIn(CAIRO, now);
    if (Math.abs(calc.diffDays(cairoToday, date)) > 1) return { error: 'date must be within one day of Cairo\'s date' };
    const state = await readState();
    const h = counted(state, date);
    if (h) return { date, h, source: calc.SOURCES.DAR, provisional: false };
    // Not known yet: the calculator, shifted by Dar al-Ifta's last known offset.
    return { date, h: calc.fromCivil(date, state.offset || 0), source: calc.SOURCES.CALC, provisional: !!state.anchor };
  }

  return { check, answer, readState, readDar };
}

const why = (e) => (e && e.name === 'AbortError') ? 'timeout' : ((e && e.message) || 'failed');

export { createSource, parseSite, parseApi, hijriMonthNumber, CAIRO, STATE_KEY, CHECK_FROM_HOUR, FIRST_READ_HOUR, MAX_OFFSET, SITE, API };
