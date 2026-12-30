// i360 dates on screen: every page writes a date through these, so each form is made in one place.
// They return text with Western digits; the page's numerals setting converts the digits as it does
// everywhere else (the theme loader's watchNumerals). Calendar logic (Hijri ⇄ civil) lives in
// hijri/calc.js; this file only writes dates.

const LRI = '⁦', PDI = '⁩', LRM = '‎';
const pad2 = (n) => String(n).padStart(2, '0');

// The comma between two items in a language (Arabic and Urdu: «،»).
export const listSep = (lang) => (lang === 'ar' || lang === 'ur') ? '، ' : ', ';

// yyyy-mm-dd, year first, kept in that order in any text direction and with any digits. Why the
// invisible marks: in right-to-left text the parts would be reordered (2026-10-16 shown as
// 16-10-2026), so the date sits in a left-to-right isolate (LRI … PDI); and Arabic-Indic digits
// (٠١٢٣) are "Arabic numbers" to Unicode, between which a "-" takes the right-to-left direction
// even inside that isolate (Western and Persian digits are "European numbers" and join), so a
// left-to-right mark stands on each side of each "-".
export function numericDate(y, m, d) {
  return `${LRI}${String(y).padStart(4, '0')}${LRM}-${LRM}${pad2(m)}${LRM}-${LRM}${pad2(d)}${PDI}`;
}

// A text with every day-first date (d-m-yyyy, as the release hook writes them into Baserow's
// Version field: «إصدار 0.14.0 @ 22-10-2026 م / 30-04-1448 هـ») rewritten as numericDate, year
// first, so it keeps its order on screen like every other numeric date. Western digits only (the
// stored text's); the numerals setting converts them afterwards. No lookbehind in the pattern:
// Safari before 16.4 lacks it (hub/build-targets.json).
export function dayFirstToNumeric(text) {
  return String(text).replace(/(^|[^0-9])([0-9]{1,2})-([0-9]{1,2})-([0-9]{4})(?![0-9])/g,
    (all, before, d, m, y) => before + numericDate(+y, +m, +d));
}

// A moment as plain ISO 8601 in UTC, with the time (2026-11-17T21:51:00.000Z): for text that is
// copied or sent, not shown in Arabic text — the crash report. No direction marks (they would
// travel along unseen in a copy), already year first and left to right.
export const timestamp = (dt = new Date()) => dt.toISOString();

// Every Date below is a calendar day kept as UTC midnight (hijri/calc.js's parseYMD), so it reads the
// same in any time zone; "today" is the page's own day (todayIn), never `new Date()`.

// A Date's weekday in a language.
export function weekdayName(dt, lang) {
  return new Intl.DateTimeFormat(`${lang}-u-nu-latn`, { weekday: 'long', timeZone: 'UTC' }).format(dt);
}

// The month names of the Gregorian calendar in a language, from the browser; with `second` (a
// locale, e.g. 'ar-SY'), each followed by that locale's name in brackets: «يناير (كانون الثاني)».
export function gregorianMonthNames(lang, second = null) {
  const name = (loc) => new Intl.DateTimeFormat(`${loc}-u-ca-gregory-nu-latn`, { month: 'long', timeZone: 'UTC' });
  const main = name(lang), extra = second ? name(second) : null;
  return Array.from({ length: 12 }, (_, i) => {
    const at = new Date(0); at.setUTCMonth(i, 15);
    return extra ? `${main.format(at)} (${extra.format(at)})` : main.format(at);
  });
}

// A Gregorian date written out by the browser in a language: «الأحد، 15 نوفمبر 2026».
//   weekday   with the weekday (default)
//   second    a locale whose month name follows in brackets (the converter's Arabic: 'ar-SY')
//   mark      the calendar's mark at the end, after a space (the converter: «م», "CE")
export function gregorianLong(dt, lang, { weekday = true, second = null, mark = '' } = {}) {
  const opts = { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' };
  if (weekday) opts.weekday = 'long';
  const extra = second ? new Intl.DateTimeFormat(`${second}-u-ca-gregory-nu-latn`, { month: 'long', timeZone: 'UTC' }).format(dt) : null;
  const text = new Intl.DateTimeFormat(`${lang}-u-ca-gregory-nu-latn`, opts).formatToParts(dt)
    .map((p) => (p.type === 'month' && extra ? `${p.value} (${extra})` : p.value)).join('');
  return mark ? `${text} ${mark}` : text;
}

// A Hijri date written out: «5 جمادى الآخرة 1448». h = { y, m (1–12), d }; months = the page's
// month names in its language (the locales' `months`).
//   weekday   a Date whose weekday comes first, with `lang`'s comma («الأحد، 5 …»)
//   mark      the calendar's mark at the end, after a space («هـ», "AH")
export function hijriLong(h, months, { weekday = null, lang = 'ar', mark = '' } = {}) {
  const text = `${h.d} ${months[h.m - 1]} ${h.y}${mark ? ` ${mark}` : ''}`;
  return weekday ? `${weekdayName(weekday, lang)}${listSep(lang)}${text}` : text;
}

// The time from one day to a later one in a language, in Gregorian months and days: «شهران و6 أيام»,
// "2 months and 6 days"; the same day: ''. Whole months are counted back from the later day (a month
// without that day ends on its last), then the days left over, so it goes down every day.
export function timeLeft(from, to, lang) {
  const back = (n) => {
    const y = to.getUTCFullYear(), m = to.getUTCMonth() - n;
    return Date.UTC(y, m, Math.min(to.getUTCDate(), new Date(Date.UTC(y, m + 1, 0)).getUTCDate()));
  };
  let months = 0;
  while (back(months + 1) >= from.getTime()) months++;
  const days = Math.round((back(months) - from.getTime()) / 864e5);
  const part = (n, unit) => new Intl.NumberFormat(`${lang}-u-nu-latn`, { style: 'unit', unit, unitDisplay: 'long' }).format(n);
  return new Intl.ListFormat(lang, { type: 'conjunction' })
    .format([months && part(months, 'month'), days && part(days, 'day')].filter(Boolean));
}
