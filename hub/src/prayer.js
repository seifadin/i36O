// Daily Reflection's calculations that need no page: prayer times (adhan-js, MIT, Batoul Apps) by the
// city's country, the next prayer, and the date converter. The time and the city are passed in, so
// test/prayer.test.js checks them without a browser.
import * as adhan from 'adhan';
import * as HijriCalc from '../hijri/calc.js';
import { toWestern } from './digits.js';
import { MAKKAH_NAMES } from './locales.js';

export const P_KEYS = ['Fajr', 'Sunrise', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'];
export const P_NEXT_KEYS = ['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'];   // Sunrise is shown but is not a prayer

/* The method by the city's country, from Adhan's own methods and recommendations (ARCHITECTURE.md §5);
   every other country: Muslim World League. */
export const METHOD_BY_COUNTRY = {
  Egyptian: 'EG SD LY SY LB IQ JO PS', UmmAlQura: 'SA YE BH OM', Dubai: 'AE', Kuwait: 'KW', Qatar: 'QA',
  Turkey: 'TR', Tehran: 'IR', Karachi: 'PK IN BD AF', Singapore: 'SG MY ID BN', MoonsightingCommittee: 'US CA GB'
};
const METHOD_OF = {};
Object.keys(METHOD_BY_COUNTRY).forEach(m => METHOD_BY_COUNTRY[m].split(' ').forEach(cc => { METHOD_OF[cc] = m; }));
export const methodFor = (cc) => METHOD_OF[cc] || 'MuslimWorldLeague';

// No usable device time zone: Makkah.
export const MAKKAH = { cc: 'SA', lat: 21.4225, lng: 39.8262, tz: 'Asia/Riyadh', n: MAKKAH_NAMES };

const KEYS = { Fajr: 'fajr', Sunrise: 'sunrise', Dhuhr: 'dhuhr', Asr: 'asr', Maghrib: 'maghrib', Isha: 'isha' };
const clock = (tz) => new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

// The day at a moment in the city's own time zone; adhan reads the date's year, month and day.
export function todayIn(tz, now = new Date()) {
  const [y, m, d] = HijriCalc.todayIn(tz, now).split('-').map(Number);
  return new Date(y, m - 1, d, 12);
}

/* Ramadan's Isha, in Saudi Arabia only: the Umm al-Qura calendar puts it 30 minutes later than the
   rest of the year (Adhan's METHODS.md leaves that to the caller). Ramadan is that calendar's, for the
   city's day. A device without it answers in another calendar: nothing is added then. */
const RAMADAN_ISHA = { cc: 'SA', minutes: 30 };
function inRamadan(date) {
  const f = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', { month: 'numeric', timeZone: 'UTC' });
  if (f.resolvedOptions().calendar !== 'islamic-umalqura') return false;
  const noon = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate(), 12));
  return f.formatToParts(noon).find(x => x.type === 'month').value === '9';
}

const DAY_MS = 86400000;
const valid = (d) => d instanceof Date && !isNaN(d);
const inOrder = (at) => P_KEYS.every((k, i) => valid(at[k]) && (i === 0 || at[k] > at[P_KEYS[i - 1]]));

// High latitudes: Adhan's own recommendation (its METHODS.md: a seventh of the night beyond 48°), for the
// south as for the north. Its recommended() looks at the north alone, and there Isha came after Fajr.
const nightRule = (lat) => (Math.abs(lat) > 48 ? adhan.HighLatitudeRule.SeventhOfTheNight : adhan.HighLatitudeRule.MiddleOfTheNight);

function adhanTimes(city, school, date, lat, resolution) {
  const coords = new adhan.Coordinates(lat, city.lng), params = adhan.CalculationMethod[methodFor(city.cc)]();
  params.madhab = school === 1 ? adhan.Madhab.Hanafi : adhan.Madhab.Shafi;
  params.highLatitudeRule = nightRule(lat);
  params.polarCircleResolution = resolution;
  if (city.cc === RAMADAN_ISHA.cc && inRamadan(date)) params.adjustments.isha += RAMADAN_ISHA.minutes;
  const t = new adhan.PrayerTimes(coords, date, params), at = {};
  P_KEYS.forEach(k => { at[k] = t[KEYS[k]]; });
  return at;
}

/* Where a day's six times come out missing or out of order, the rule of the Muslim World League's
   Fiqh Council (ninth session, 1406 AH): day and night are divided in the same proportions as at
   latitude 45 degrees of the city's hemisphere.
   - The city has a sunrise and a sunset that day: its own day (sunrise to Maghrib) and night (the
     rest of the 24 hours) are divided as 45 degrees' are.
   - The sun doesn't rise or set, so the decree names no day or night: the 24 hours are 45 degrees'
     whole day, placed at the city's own solar noon (45 degrees on the city's own meridian). The same
     where the city's day or night is so short that the proportions fall in one minute. */
const RULE_LATITUDE = 45;
function byProportion(own, ref) {
  const day = own.Maghrib - own.Sunrise, night = DAY_MS - day;
  const refDay = ref.Maghrib - ref.Sunrise, refNight = DAY_MS - refDay;
  const minute = (ms) => new Date(Math.round(ms / 60000) * 60000);
  const inDay = (k) => minute(+own.Sunrise + (ref[k] - ref.Sunrise) / refDay * day);
  return {
    Fajr: minute(own.Sunrise - (ref.Sunrise - ref.Fajr) / refNight * night), Sunrise: own.Sunrise,
    Dhuhr: inDay('Dhuhr'), Asr: inDay('Asr'), Maghrib: own.Maghrib,
    Isha: minute(+own.Maghrib + (ref.Isha - ref.Maghrib) / refNight * night)
  };
}

// One day's six moments in a city (`date`: its year, month and day); `rule`: the Council's was used.
// Which times are used is decided once for the day, from both madhabs together, so the madhab changes
// Asr alone: if either comes out wrong, or Hanafi's Asr before the standard one (Adhan can, where the
// sun stays very low), both take the rule.
export function dayTimes(city, school, date) {
  const method = methodFor(city.cc), madhab = school === 1 ? 1 : 0;
  const both = (lat, resolution) => [0, 1].map(s => adhanTimes(city, s, date, lat, resolution));
  const usual = both(city.lat, adhan.PolarCircleResolution.AqrabYaum);   // no sunrise/sunset: the nearest day with both
  if (usual.every(inOrder) && usual[1].Asr >= usual[0].Asr) return { at: usual[madhab], method, rule: null };
  const ref = both(city.lat >= 0 ? RULE_LATITUDE : -RULE_LATITUDE, adhan.PolarCircleResolution.Unresolved);
  const own = adhanTimes(city, madhab, date, city.lat, adhan.PolarCircleResolution.Unresolved);   // its sunrise and Maghrib
  if (valid(own.Sunrise) && valid(own.Maghrib) && own.Maghrib > own.Sunrise && own.Maghrib - own.Sunrise < DAY_MS) {
    const at = ref.map(r => byProportion(own, r));
    if (at.every(inOrder)) return { at: at[madhab], method, rule: 'proportion' };
  }
  return { at: ref[madhab], method, rule: 'whole day' };
}

// The same city for the calculation, whatever it is called.
export const cityKey = (c) => [c.cc, c.lat, c.lng, c.tz].join(' ');

// Times (prayerTimes) worked out for another city or madhab than these: to be worked out again.
export const outdated = (p, city, school) => p.city !== cityKey(city) || p.school !== school;

// Today's times in the city, as shown and as moments; with them the prayers of yesterday, today and
// tomorrow as moments, for the next one.
export function prayerTimes(city, school, now = new Date()) {
  const today = todayIn(city.tz, now);
  const [yesterday, shown, tomorrow] = [-1, 0, 1].map(i => dayTimes(city, school, new Date(today.getFullYear(), today.getMonth(), today.getDate() + i, 12)));
  const hm = clock(city.tz), timings = {};
  P_KEYS.forEach(k => { const d = shown.at[k]; timings[k] = valid(d) ? hm.format(d) : ''; });
  const prayers = [yesterday, shown, tomorrow].flatMap(d => P_NEXT_KEYS.filter(k => valid(d.at[k])).map(k => ({ key: k, at: d.at[k] })));
  return { timings, at: shown.at, prayers, tz: city.tz, city: cityKey(city), school, method: shown.method };
}

// The first prayer still ahead: moments compared, so an Isha or Maghrib after midnight counts.
export function nextPrayer(p, now = new Date()) {
  const ahead = p.prayers.filter(x => x.at > now).sort((a, b) => a.at - b.at)[0];
  return ahead ? ahead.key : 'Fajr';
}

/* ---------- The page left open ---------- */
// The Hijri date is asked for again only while it isn't Dar al-Ifta's: at once when the network comes
// back; on coming to the front, not sooner than the Worker's answer is kept (5 minutes); else every
// 30 minutes, as often as the Worker asks Dar al-Ifta.
const ASK_AGAIN_MS = { online: 0, visible: 5 * 60000, tick: 30 * 60000 };
export const askHijriAgain = (h, sinceMs, why) => (h.source !== HijriCalc.SOURCES.DAR || h.provisional) && sinceMs >= ASK_AGAIN_MS[why];

/* ---------- Choices and answers ---------- */
// The page's choices over a store (storage.js): one that storage can't keep (full, blocked) is held
// here for as long as the page is open; one it keeps is read from it, so another tab's change shows.
export function keptChoices(store) {
  const held = new Map();
  const get = (key, fallback) => (held.has(key) ? held.get(key) ?? fallback : store.get(key, fallback));
  return {
    get,
    set(key, value) {
      held.delete(key);
      if (value === null) store.remove(key); else store.set(key, value);
      if (JSON.stringify(store.get(key, null)) !== JSON.stringify(value)) held.set(key, value);
    }
  };
}

// The lists of the requests that answered; the first failure only when none did.
export async function answered(requests) {
  const results = await Promise.allSettled(requests);
  const ok = results.filter(r => r.status === 'fulfilled');
  if (!ok.length && results.length) throw results[0].reason;
  return ok.flatMap(r => r.value);
}

// Al Quran Cloud's two editions of one verse, with what the page reads from them.
export const isVerseAnswer = (r) => !!(r && Array.isArray(r.data) && r.data[0]?.text && r.data[0].surah && r.data[1]?.text);

/* ---------- The date converter's calculation ---------- */
const pad = n => String(n).padStart(2, '0');
export const civilOf = (y, m, d) => `${String(y).padStart(4, '0')}-${pad(m)}-${pad(d)}`;

// The year as typed, in any digit set; null when it isn't a whole number.
export function typedYear(text) {
  const v = toWestern(text).trim();
  return /^\d+$/.test(v) ? parseInt(v, 10) : null;
}

// Days in the chosen month: Hijri 1–30 (the calculation says which 30ths exist); Gregorian by
// month and year — with no year yet, or one past any calendar, the most that month ever has (a leap
// year is one of four).
export function monthDays(dir, month, year, now = new Date()) {
  if (dir !== 'g2h') return 30;
  if (!month) return 31;
  const last = yy => { const t = new Date(0); t.setUTCFullYear(yy, month, 0); return t.getUTCDate(); };
  if (year !== null && year >= 1 && last(year) > 0) return last(year);
  return Math.max(...[0, 1, 2, 3].map(i => last(now.getFullYear() + i)));
}

/* A date typed in one calendar (dir 'g2h' or 'h2g'; year as typed) converted with the day shift k:
   null while a field is empty; { error } with the key of its words; else { date, carry }: the civil
   day (a Date at UTC midnight) and the date in the other calendar. */
export function convert({ dir, d, m, y: text }, k) {
  const y = typedYear(text);
  if (String(text).trim() === '' || !d || !m) return null;
  if (y === null || y < 1) return { error: 'convRange' };
  if (dir === 'g2h') {
    const civil = civilOf(y, m, d), date = HijriCalc.parseYMD(civil);
    if (!date) return { error: 'convRange' };                       // past the four-digit years
    const h = HijriCalc.fromCivil(civil, k);
    if (!h || h.y < 1) return { error: 'convRange' };             // before 1 AH
    return { date, carry: h };
  }
  const h = { y, m, d }, civil = HijriCalc.toCivil(h, k);
  if (!civil) return { error: d === 30 && HijriCalc.toCivil({ ...h, d: 29 }, k) ? 'convNoDay' : 'convRange' };
  const date = HijriCalc.parseYMD(civil);
  if (!date) return { error: 'convRange' };                         // past the four-digit years
  return { date, carry: { y: date.getUTCFullYear(), m: date.getUTCMonth() + 1, d: date.getUTCDate() } };
}
