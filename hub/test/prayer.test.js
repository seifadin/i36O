// hub/src/prayer.js: the day page's calculations, with a fixed moment and city — run with `npm test`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as adhan from 'adhan';
import * as P from '../src/prayer.js';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const DAY_CITIES = JSON.parse(readFileSync(join(import.meta.dirname, '../src/day-cities.json'), 'utf8'));
const CITIES = {
  cairo: { cc: 'EG', lat: 30.0444, lng: 31.2357, tz: 'Africa/Cairo' },
  makkah: P.MAKKAH,
  jakarta: { cc: 'ID', lat: -6.2088, lng: 106.8456, tz: 'Asia/Jakarta' },
  istanbul: { cc: 'TR', lat: 41.0082, lng: 28.9784, tz: 'Europe/Istanbul' },
  london: { cc: 'GB', lat: 51.5074, lng: -0.1278, tz: 'Europe/London' },
  oslo: { cc: 'NO', lat: 59.9139, lng: 10.7522, tz: 'Europe/Oslo' }
};
const noon = (ymd) => new Date(`${ymd}T12:00:00Z`);
const row = (city, ymd, school = 0) => Object.values(P.prayerTimes(city, school, noon(ymd)).timings).join(' ');

test('every listed country has its method; any other has the Muslim World League', () => {
  const expected = {
    Egyptian: 'EG SD LY SY LB IQ JO PS', UmmAlQura: 'SA YE BH OM', Dubai: 'AE', Kuwait: 'KW', Qatar: 'QA',
    Turkey: 'TR', Tehran: 'IR', Karachi: 'PK IN BD AF', Singapore: 'SG MY ID BN', MoonsightingCommittee: 'US CA GB'
  };
  for (const [method, list] of Object.entries(expected)) {
    for (const cc of list.split(' ')) assert.equal(P.methodFor(cc), method, cc);
  }
  assert.equal(P.methodFor('FR'), 'MuslimWorldLeague');
});

test('known times: Fajr, Sunrise, Dhuhr, Asr, Maghrib, Isha on 15 January 2027', () => {
  assert.equal(row(CITIES.cairo, '2027-01-15'), '05:21 06:52 12:05 14:58 17:17 18:39');
  assert.equal(row(CITIES.makkah, '2027-01-15'), '05:41 07:01 12:30 15:38 17:59 19:29');
  assert.equal(row(CITIES.jakarta, '2027-01-15'), '04:25 05:49 12:03 15:27 18:16 19:31');
  assert.equal(row(CITIES.istanbul, '2027-01-15'), '06:50 08:20 13:18 15:45 18:07 19:32');
  assert.equal(row(CITIES.london, '2027-01-15'), '06:20 08:00 12:15 14:02 16:23 17:53');
  assert.equal(row(CITIES.oslo, '2027-01-15'), '06:37 09:04 12:27 13:37 15:49 18:16');
});

test('the converter: both directions, any digits, and what it refuses', () => {
  const g = P.convert({ dir: 'g2h', d: 8, m: 2, y: '2027' }, 0);
  assert.deepEqual(P.convert({ dir: 'h2g', d: g.carry.d, m: g.carry.m, y: String(g.carry.y) }, 0).carry, { y: 2027, m: 2, d: 8 });
  assert.deepEqual(P.convert({ dir: 'g2h', d: 8, m: 2, y: '٢٠٢٧' }, 0), g);
  assert.equal(P.convert({ dir: 'g2h', d: 0, m: 2, y: '2027' }, 0), null);
  assert.deepEqual(P.convert({ dir: 'g2h', d: 1, m: 1, y: '12x' }, 0), { error: 'convRange' });
  assert.equal(P.monthDays('g2h', 2, 2028), 29);
  assert.equal(P.monthDays('h2g', 2, 1448), 30);
});

/* ---------- Ramadan's Isha: Saudi Arabia only, by the Umm al-Qura calendar ---------- */
const gap = (city, at) => { const t = P.prayerTimes(city, 0, at).at; return Math.round((t.Isha - t.Maghrib) / 60000); };

test('Makkah: Isha is 30 minutes later through Ramadan, and only then', () => {
  assert.equal(gap(P.MAKKAH, noon('2027-02-07')), 90, 'last day of Sha\'ban');
  assert.equal(gap(P.MAKKAH, noon('2027-02-08')), 120, '1 Ramadan');
  assert.equal(gap(P.MAKKAH, noon('2027-03-08')), 120, 'last day of Ramadan');
  assert.equal(gap(P.MAKKAH, noon('2027-03-09')), 90, '1 Shawwal');
  assert.equal(gap(P.MAKKAH, new Date('2027-02-07T22:00:00Z')), 120, 'already 8 February in Makkah');
});

test('Yemen, Bahrain, Oman and Qatar keep 90 minutes in Ramadan', () => {
  for (const c of [{ cc: 'YE', lat: 15.3694, lng: 44.191, tz: 'Asia/Aden' }, { cc: 'BH', lat: 26.2285, lng: 50.586, tz: 'Asia/Bahrain' },
    { cc: 'OM', lat: 23.588, lng: 58.3829, tz: 'Asia/Muscat' }, { cc: 'QA', lat: 25.2854, lng: 51.531, tz: 'Asia/Qatar' }]) {
    assert.equal(gap(c, noon('2027-02-20')), 90, c.cc);
  }
});

test('a device without the Umm al-Qura calendar adds nothing', () => {
  const Real = Intl.DateTimeFormat;
  Intl.DateTimeFormat = function (locale, options) {   // what an engine without it does: another calendar, silently
    return new Real(String(locale).replace('islamic-umalqura', 'gregory'), options);
  };
  try {
    assert.equal(gap(P.MAKKAH, noon('2027-02-20')), 90);
    assert.equal(gap(P.MAKKAH, noon('2027-09-20')), 90, 'the ninth Gregorian month is not Ramadan');
  } finally { Intl.DateTimeFormat = Real; }
});

/* ---------- The next prayer: by moment ---------- */
const ZURICH = { cc: 'CH', lat: 47.3769, lng: 8.5417, tz: 'Europe/Zurich' };
const REYKJAVIK = { cc: 'IS', lat: 64.1466, lng: -21.9426, tz: 'Atlantic/Reykjavik' };
const next = (city, iso) => P.nextPrayer(P.prayerTimes(city, 0, new Date(iso)), new Date(iso));

test('next prayer: an Isha or Maghrib after midnight is still ahead', () => {
  assert.equal(next(ZURICH, '2027-06-21T22:00:00+02:00'), 'Isha');
  assert.equal(next(ZURICH, '2027-06-22T00:01:00+02:00'), 'Isha', 'yesterday\'s Isha');
  assert.equal(next(ZURICH, '2027-06-22T00:30:00+02:00'), 'Fajr');
  assert.equal(next(REYKJAVIK, '2027-06-21T23:00:00Z'), 'Maghrib');
  assert.equal(next(REYKJAVIK, '2027-06-22T00:01:00Z'), 'Maghrib');
  assert.equal(next(CITIES.cairo, '2027-01-15T13:00:00+02:00'), 'Asr');
  assert.equal(next(CITIES.cairo, '2027-01-15T23:00:00+02:00'), 'Fajr');
});

/* ---------- The page left open ---------- */
test('the times know their city, so another city is seen', () => {
  const p = P.prayerTimes(CITIES.cairo, 0, noon('2027-01-15'));
  assert.equal(p.city, P.cityKey({ ...CITIES.cairo, name: 'another name for it' }));
  assert.notEqual(p.city, P.cityKey(CITIES.london));
});

test('times worked out with another city or madhab are seen as old', () => {
  const p = P.prayerTimes(CITIES.cairo, 0, noon('2027-01-15'));
  assert.equal(P.outdated(p, { ...CITIES.cairo }, 0), false);
  assert.equal(P.outdated(p, CITIES.cairo, 1), true, 'the madhab changed in another tab');
  assert.equal(P.outdated(p, CITIES.london, 0), true);
});

test('the Hijri date is asked for again only while unsettled, and not sooner than useful', () => {
  const min = 60000;
  const settled = { source: 'dar', provisional: false };
  for (const why of ['online', 'visible', 'tick']) assert.equal(P.askHijriAgain(settled, 999 * min, why), false, why);
  for (const h of [{ source: 'calc', provisional: false }, { source: 'calc', provisional: true }]) {
    assert.equal(P.askHijriAgain(h, 0, 'online'), true);
    assert.equal(P.askHijriAgain(h, 4 * min, 'visible'), false);
    assert.equal(P.askHijriAgain(h, 5 * min, 'visible'), true);
    assert.equal(P.askHijriAgain(h, 29 * min, 'tick'), false);
    assert.equal(P.askHijriAgain(h, 30 * min, 'tick'), true);
  }
});

/* ---------- Small answers ---------- */
test('a year past any calendar still lists the month\'s days', () => {
  const huge = P.typedYear('9'.repeat(200));
  assert.equal(P.monthDays('g2h', 2, huge), 29);
  assert.equal(P.monthDays('g2h', 1, huge), 31);
  assert.equal(P.monthDays('g2h', 2, 2027), 28);
});

test('a Hijri year past the calculation says out of range', () => {
  for (const y of ['9665', '9666', '10000', '14488', '٩٦٦٦']) {   // month 12 of 9666 is past 9999 CE
    const r = P.convert({ dir: 'h2g', d: 1, m: 12, y }, 0);
    if (y === '9665') assert.ok(r.date); else assert.deepEqual(r, { error: 'convRange' }, y);
  }
});

test('a choice stays when storage can\'t keep it, and follows storage when it can', () => {
  const full = P.keptChoices({ get: (k, fallback) => fallback, set() {}, remove() {} });
  full.set('lang', 'en');
  assert.equal(full.get('lang', 'ar'), 'en');
  full.set('lang', null);
  assert.equal(full.get('lang', 'ar'), 'ar');
  const map = new Map();
  const ok = P.keptChoices({ get: (k, fallback) => (map.has(k) ? map.get(k) : fallback), set: (k, v) => map.set(k, v), remove: (k) => map.delete(k) });
  ok.set('lang', 'en');
  map.set('lang', 'tr');                                  // another tab
  assert.equal(ok.get('lang', 'ar'), 'tr');
});

test('city search keeps the variants that answered, and fails only when all did', async () => {
  assert.deepEqual(await P.answered([Promise.resolve([1]), Promise.reject(new Error('500')), Promise.resolve([2])]), [1, 2]);
  await assert.rejects(P.answered([Promise.reject(new Error('500')), Promise.reject(new Error('502'))]), /500/);
});

test('a verse answer of another shape is not a verse', () => {
  const ayah = { text: 'x', surah: { number: 1 } };
  assert.equal(P.isVerseAnswer({ data: [ayah, ayah] }), true);
  for (const bad of [null, {}, { data: [] }, { data: 'x' }, { data: [ayah] }, { data: [{ text: 'x' }, ayah] }]) assert.equal(P.isVerseAnswer(bad), false, JSON.stringify(bad));
});

/* ---------- Six times, in order, everywhere ---------- */
const ORDER = P.P_KEYS;
const inOrder = (at) => ORDER.every((k, i) => at[k] && !isNaN(at[k]) && (i === 0 || at[k] > at[ORDER[i - 1]]));
function before(city, school, date) {       // Adhan with the page's settings and no rule of its own
  const coords = new adhan.Coordinates(city.lat, city.lng), params = adhan.CalculationMethod[P.methodFor(city.cc)]();
  params.madhab = school ? adhan.Madhab.Hanafi : adhan.Madhab.Shafi;
  params.highLatitudeRule = city.lat < -48 ? adhan.HighLatitudeRule.SeventhOfTheNight : adhan.HighLatitudeRule.recommended(coords);
  params.polarCircleResolution = adhan.PolarCircleResolution.AqrabYaum;
  const t = new adhan.PrayerTimes(coords, date, params);
  return { Fajr: t.fajr, Sunrise: t.sunrise, Dhuhr: t.dhuhr, Asr: t.asr, Maghrib: t.maghrib, Isha: t.isha };
}

test('every day of 2027, every default city, Tromsø and Murmansk, both madhabs', () => {
  const cities = [...Object.values(DAY_CITIES.zones), { cc: 'NO', lat: 69.65, lng: 18.96 }, { cc: 'RU', lat: 68.97, lng: 33.08 }];
  const wrong = [];
  for (const city of cities) {
    const ramadanIsha = city.cc === 'SA';
    for (const school of [0, 1]) {
      for (let i = 0; i < 365; i++) {
        const date = new Date(2027, 0, 1 + i, 12), at = P.dayTimes(city, school, date).at;
        if (!inOrder(at)) { wrong.push(`${city.lat},${city.lng} day ${i + 1} school ${school}`); continue; }
        const old = before(city, school, date);
        const pair = [before(city, 0, date), before(city, 1, date)];             // the rule is chosen for both madhabs together
        if (!pair.every(inOrder) || pair[1].Asr < pair[0].Asr) continue;
        for (const k of ORDER) if (!(ramadanIsha && k === 'Isha') && +at[k] !== +old[k]) wrong.push(`changed ${city.lat},${city.lng} day ${i + 1} ${k}`);
      }
    }
  }
  assert.deepEqual(wrong.slice(0, 10), [], `${wrong.length} wrong`);
});

test('Isha comes before the next day\'s Fajr on every day of 2027, every default city: the far south as the north', () => {
  const wrong = [];
  for (const [id, city] of Object.entries(DAY_CITIES.zones)) {
    for (let i = 0; i < 365; i++) {
      const isha = P.dayTimes(city, 0, new Date(2027, 0, 1 + i, 12)).at.Isha, fajr = P.dayTimes(city, 0, new Date(2027, 0, 2 + i, 12)).at.Fajr;
      if (isha >= fajr) wrong.push(`${id} day ${i + 1}`);
    }
  }
  assert.deepEqual(wrong.slice(0, 10), [], `${wrong.length} wrong`);
  const punta = P.prayerTimes({ ...DAY_CITIES.zones['America/Punta_Arenas'], tz: 'America/Punta_Arenas' }, 0, new Date('2027-01-05T15:00:00Z')).timings;
  assert.deepEqual([punta.Fajr, punta.Isha], ['04:24', '23:13']);
});

test('the madhab changes Asr alone, also where the Council\'s rule is used: it is chosen once for both', () => {
  const zone = (id) => DAY_CITIES.zones[id];
  const cities = [...Object.values(DAY_CITIES.zones), { cc: 'NO', lat: 69.65, lng: 18.96 }, { cc: 'RU', lat: 68.97, lng: 33.08 },
    zone('America/Inuvik'), zone('Arctic/Longyearbyen')];
  const wrong = [];
  for (const city of cities) {
    for (let i = 0; i < 365; i++) {
      const date = new Date(2027, 0, 1 + i, 12), a = P.dayTimes(city, 0, date), b = P.dayTimes(city, 1, date);
      const where = `${city.lat},${city.lng} day ${i + 1}`;
      if (a.rule !== b.rule) wrong.push(`${where} rule ${a.rule} / ${b.rule}`);
      for (const k of ORDER) if (k !== 'Asr' && +a.at[k] !== +b.at[k]) wrong.push(`${where} ${k}`);
      if (b.at.Asr < a.at.Asr) wrong.push(`${where} Hanafi Asr earlier`);
      if (!inOrder(a.at) || !inOrder(b.at)) wrong.push(`${where} order`);
    }
  }
  assert.deepEqual(wrong.slice(0, 10), [], `${wrong.length} wrong`);
});
