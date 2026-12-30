// dates.js: the one place pages write dates.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { numericDate, dayFirstToNumeric, timestamp, gregorianLong, gregorianMonthNames, hijriLong, weekdayName, timeLeft, listSep } from '../src/dates.js';
import { parseYMD, todayIn } from '../hijri/calc.js';

const visible = (s) => s.replace(/[⁦⁩‎]/g, '');

test('numericDate: year-month-day, held in order in any direction and with any digits', () => {
  const s = numericDate(1448, 6, 5);
  assert.equal(visible(s), '1448-06-05');
  assert.ok(s.startsWith('⁦') && s.endsWith('⁩'), 'a left-to-right isolate');
  assert.equal((s.match(/‎-‎/g) || []).length, 2, 'a left-to-right mark on each side of each "-"');
  assert.equal(visible(numericDate(622, 7, 18)), '0622-07-18');
});

test('dayFirstToNumeric: every d-m-yyyy in a text becomes a held, year-first numericDate; nothing else changes', () => {
  const line = 'إصدار 0.14.0 @ 22-10-2026 م / 30-04-1448 هـ';
  const out = dayFirstToNumeric(line);
  assert.equal(visible(out), 'إصدار 0.14.0 @ 2026-10-22 م / 1448-04-30 هـ');
  assert.equal(out.split(numericDate(2026, 10, 22)).length, 2, 'held exactly as numericDate holds it');
  assert.ok(out.includes(numericDate(1448, 4, 30)));
  assert.equal(visible(dayFirstToNumeric('5-6-1448')), '1448-06-05');
  for (const plain of ['إصدار -', '0.14.0', '2026-10-22', '122-10-2026', '22-10-20261']) assert.equal(dayFirstToNumeric(plain), plain);
});

test('timestamp: plain ISO in UTC with the time, no direction marks', () => {
  assert.equal(timestamp(new Date(Date.UTC(2026, 10, 17, 21, 51))), '2026-11-17T21:51:00.000Z');
  assert.match(timestamp(), /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  assert.equal(visible(timestamp()), timestamp());
});

test('gregorianLong: the browser\'s long date, with the weekday, the second month name and the mark when asked', () => {
  const dt = new Date(Date.UTC(2026, 10, 15));
  assert.equal(gregorianLong(dt, 'en'), 'Sunday, November 15, 2026');
  assert.equal(gregorianLong(dt, 'en', { weekday: false }), 'November 15, 2026');
  assert.equal(gregorianLong(dt, 'ar', { second: 'ar-SY', mark: 'م' }), 'الأحد، 15 نوفمبر (تشرين الثاني) 2026 م');
  assert.match(gregorianLong(dt, 'ar'), /^الأحد، 15 نوفمبر 2026$/);
});

test('gregorianMonthNames: in the language, the second name in brackets when asked', () => {
  assert.equal(gregorianMonthNames('en')[0], 'January');
  assert.equal(gregorianMonthNames('ar', 'ar-SY')[0], 'يناير (كانون الثاني)');
  assert.equal(gregorianMonthNames('ar').length, 12);
});

test('hijriLong: day, month name, year; the weekday and the mark when asked', () => {
  const months = ['محرم', 'صفر', 'ربيع الأول', 'ربيع الآخر', 'جمادى الأولى', 'جمادى الآخرة'];
  assert.equal(hijriLong({ y: 1448, m: 6, d: 5 }, months), '5 جمادى الآخرة 1448');
  assert.equal(hijriLong({ y: 1448, m: 6, d: 5 }, months, { weekday: new Date(Date.UTC(2026, 10, 15)), lang: 'ar', mark: 'هـ' }), 'الأحد، 5 جمادى الآخرة 1448 هـ');
  assert.equal(weekdayName(new Date(Date.UTC(2026, 10, 15)), 'en'), 'Sunday');
  assert.equal(listSep('ur'), '، ');
  assert.equal(listSep('tr'), ', ');
});

test('a calendar day reads the same in every time zone', () => {
  const url = new URL('../src/dates.js', import.meta.url).href;
  const code = `import { gregorianLong, weekdayName } from ${JSON.stringify(url)};
    const d = new Date(Date.UTC(2026, 11, 31)); process.stdout.write(weekdayName(d, 'en') + ' | ' + gregorianLong(d, 'en', { weekday: false }));`;
  for (const TZ of ['Africa/Cairo', 'America/New_York', 'Pacific/Auckland']) {
    const out = execFileSync(process.execPath, ['--input-type=module', '-e', code], { env: { ...process.env, TZ }, encoding: 'utf8' });
    assert.equal(out, 'Thursday | December 31, 2026', TZ);
  }
});

test('today, just after midnight in Cairo, is written as Cairo\'s new day, not UTC\'s', () => {
  const today = parseYMD(todayIn('Africa/Cairo', new Date('2026-12-30T22:30:00Z')));
  assert.equal(`${weekdayName(today, 'en')} | ${gregorianLong(today, 'en', { weekday: false })}`, 'Thursday | December 31, 2026');
});

test('timeLeft: months and days in each language, with the right Arabic forms; the same day: nothing', () => {
  const day = (s) => new Date(`${s}T00:00:00Z`), from = day('2026-12-30');
  const ar = (to) => timeLeft(from, day(to), 'ar');
  assert.equal(ar('2026-12-30'), '');
  assert.equal(ar('2026-12-31'), 'يوم');
  assert.equal(ar('2027-01-01'), 'يومان');
  assert.equal(ar('2027-01-05'), '6 أيام');
  assert.equal(ar('2027-01-22'), '23 يومًا');
  assert.equal(ar('2027-01-30'), 'شهر');
  assert.equal(ar('2027-03-05'), 'شهران و6 أيام');
  assert.equal(ar('2027-04-08'), '3 أشهر و9 أيام');
  assert.equal(timeLeft(from, day('2027-03-05'), 'en'), '2 months and 6 days');
  assert.equal(timeLeft(from, day('2027-03-05'), 'tr'), '2 ay ve 6 gün');
  assert.equal(timeLeft(from, day('2027-03-05'), 'id'), '2 bulan dan 6 hari');
  assert.equal(timeLeft(from, day('2027-03-05'), 'ur'), '2 مہینے اور 6 دن');
  assert.equal(timeLeft(day('2027-02-28'), day('2027-03-31'), 'en'), '1 month', 'a month without that day ends on its last');
});

test('timeLeft goes down every day, month ends and leap years included', () => {
  const DAY = 864e5, size = (s) => { const n = (u) => Number((new RegExp(`(\\d+) ${u}`).exec(s) || [0, 0])[1]); return n('month') * 100 + n('day'); };
  for (const to of ['2027-01-31', '2027-03-31', '2027-02-28', '2028-02-29', '2028-03-31', '2027-05-28']) {
    const end = Date.parse(`${to}T00:00:00Z`);
    let last = Infinity;
    for (let k = 366; k >= 0; k--) {
      const now = size(timeLeft(new Date(end - k * DAY), new Date(end), 'en'));
      assert.ok(now < last, `${to}, ${k} days before`);
      last = now;
    }
    assert.equal(last, 0);
  }
});
