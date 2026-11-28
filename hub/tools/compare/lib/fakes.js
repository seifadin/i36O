// Stand-ins for the outside services, so every run sees the same data and needs no network.

import { join } from 'node:path';
import { serveFile, serveJson } from './browser.js';

// --- Baserow (the app): table 1 sciences, 2 resources/config, 3 Quran index (lib/versions.js
// builds the app with these numbers). Four majors, each with two minors of its own and two
// under an intermediate, long enough names to wrap on a phone.
const MAJORS = [['العقيدة', 'Creed', 'Shield'], ['الفقه', 'Fiqh', 'Scale'], ['التفسير وعلوم القرآن', 'Tafsir', 'BookOpen'], ['الحديث وعلومه', 'Hadith', 'ScrollText']];
const sciences = [];
MAJORS.forEach(([ar, en, icon], m) => {
  for (let k = 0; k < 4; k++) {
    const id = sciences.length + 1;
    sciences.push({
      id, ScienceMinorId: id, ScienceMinor_Ar: `${ar} — مصدر ${k + 1}`, ScienceMinor_En: `${en} ${k + 1}`, ScienceMinorIcon: 'Book',
      ScienceIntermediateId: k < 2 ? null : 100 + m, ScienceIntermediate_Ar: k < 2 ? '' : `فرع من ${ar}`, ScienceIntermediate_En: '', ScienceIntermediateIcon: 'Library',
      ScienceMajorId: m + 1, ScienceMajor_Ar: ar, ScienceMajor_En: en, ScienceMajorIcon: icon,
      GooglePlayStore: '', HuaweiAppGallery: '', AppleAppStore: '', Web: 'https://example.org/', WebAppendix: k === 0 ? 'https://example.org/a' : ''
    });
  }
});
const TABLES = {
  1: sciences,
  2: [{ id: 1, CustomSearch: 'https://example.org/?q=', Huawei_CustomSearch: '', Translator: '', BotSearch: 'https://example.org/bot', Huawei_BotSearch: '',
    Google_VirtualKeyboard: 'https://example.org/k', Huawei_VirtualKeyboard: '', WebsiteStatus: '', Edition: '1', Version: '0.14.0', Revision: '1',
    inWebList: '', URIschemes: '', MdReader: 'https://i36o.web.app/md/?file=' }],
  3: []
};
export function baserow(route, url) {
  const m = url.pathname.match(/table\/(\d+)\//);
  const rows = (m && TABLES[m[1]]) || [];
  return serveJson(route, { count: rows.length, next: null, previous: null, results: rows });
}

// --- Daily Reflection: the verse, the hadith, the city search.
const VERSE = 'وَإِذَا سَأَلَكَ عِبَادِي عَنِّي فَإِنِّي قَرِيبٌ ۖ أُجِيبُ دَعْوَةَ الدَّاعِ إِذَا دَعَانِ ۖ فَلْيَسْتَجِيبُوا لِي وَلْيُؤْمِنُوا بِي لَعَلَّهُمْ يَرْشُدُونَ';
const TRANSLATION = {
  ar: 'تفسير ميسر: وإذا سألك عبادي عني فقل لهم: إني قريب منهم، أجيب دعوة الداعي إذا دعاني.',
  en: 'And when My servants ask you concerning Me, indeed I am near. I respond to the invocation of the supplicant when he calls upon Me.',
  other: 'Translation text of the verse for this language, long enough to wrap over two lines.'
};
const HADITH = {
  ar: { id: '2962', title: 'إنما الأعمال بالنيات', hadeeth: 'عن عمر بن الخطاب رضي الله عنه قال: سمعت رسول الله ﷺ يقول: «إنما الأعمال بالنيات، وإنما لكل امرئ ما نوى، فمن كانت هجرته إلى الله ورسوله فهجرته إلى الله ورسوله».', attribution: 'متفق عليه', grade: 'صحيح', reference: 'صحيح البخاري (1)\nصحيح مسلم (1907)' },
  other: { id: '2962', title: 'Actions are judged by intentions', hadeeth: '"Actions are judged by intentions, and every person will get what he intended."', attribution: 'Agreed upon', grade: 'Authentic' }
};
const CITIES = [
  { id: 361058, population: 3800000, name: 'الإسكندرية', admin1: 'الإسكندرية', country: 'مصر', country_code: 'EG', latitude: 31.2, longitude: 29.92, timezone: 'Africa/Cairo' },
  { id: 320392, population: 230000, name: 'الإسكندرونة', admin1: 'هاتاي', country: 'تركيا', country_code: 'TR', latitude: 36.58, longitude: 36.17, timezone: 'Europe/Istanbul' }
];
export const dayServices = {
  'api.alquran.cloud': (route, url) => {
    const edition = url.pathname.split(',')[1] || '';
    const tr = edition.startsWith('ar') ? TRANSLATION.ar : edition.startsWith('en') ? TRANSLATION.en : TRANSLATION.other;
    return serveJson(route, { data: [{ text: VERSE, surah: { name: 'سُورَةُ البَقَرَةِ', englishName: 'Al-Baqara', number: 2 }, numberInSurah: 186 }, { text: tr }] });
  },
  'hadeethenc.com': (route, url) => {
    if (url.pathname.includes('/categories/roots')) return serveJson(route, [{ id: '1', title: 'x', hadeeths_count: '1' }]);
    if (url.pathname.includes('/hadeeths/list')) return serveJson(route, { data: [{ id: '2962', title: 'x' }], meta: { total_items: 1, last_page: 1 } });
    return serveJson(route, url.searchParams.get('language') === 'ar' ? HADITH.ar : HADITH.other);
  },
  'geocoding-api.open-meteo.com': (route) => serveJson(route, { results: CITIES })
};

// The fixed moment Daily Reflection runs at: 2027-01-05 10:00 in Cairo, when the Isra event is "today".
export const DAY_CLOCK = { time: new Date('2027-01-05T08:00:00Z'), timezoneId: 'Africa/Cairo', locale: 'ar-EG' };

// The quran Worker (quran.i36o.workers.dev) for its i360 page: the page from the version's own
// files (v.quran), the Worker's two answers, and in the frame a stand-in for tanzil's Navigator
// (tanzil.net itself is never reached) showing سورة يس 36:12 — its `curr` and its title, the two
// things the page reads. The exegesis index holds سورة يس only, so another verse has none.
// down: 'health' — the lib site can't be read (tanzil's official embed instead, «تفسير» off);
// 'exegesis' — tanzil works but the index can't be read.
export const QURAN_EXEGESIS = Object.freeze([{ chapter: 36, verseMin: 1, verseMax: 83, url: 'https://example.org/exegesis/yasin', page: 5 }]);
const BANNER = 'iVBORw0KGgoAAAANSUhEUgAAAwAAAABICAAAAABkCc3OAAAApElEQVR42u3TAQkAAAgEMbV/sI9lDcEtwsF1Cv4aCTAAGAAMAAYAA4ABwABgADAAGAAMAAYAA4ABwABgADAAGAAMAAYAA4ABwABgADAAGAAMAAYAA4ABwABgADAAGAAMAAYAA4ABwABgADAAGAAMAAYAA4ABwABgADAAGAAMgAHAAGAAMAAYAAwABgADgAHAAGAAMAAYAAwABgADgAHAAGAAuG4BsXoBWOySz6cAAAAASUVORK5CYII=';
const TANZIL_STAND_IN = '<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>Ya-Sin [36:12] - Tanzil Quran Navigator</title></head>'
  + '<body style="margin:0;font:20px serif"><p>إِنَّا نَحْنُ نُحْيِي الْمَوْتَىٰ وَنَكْتُبُ مَا قَدَّمُوا وَآثَارَهُمْ</p>'
  + '<script>window.curr = { sura: 36, aya: 12 };</script></body></html>';
export function quranService(v, { down = null } = {}) {
  return {
    'quran.i36o.workers.dev': (route, url) => {
      if (url.pathname === '/i360/health') return down === 'health' ? serveJson(route, { ok: false, error: 'lib down' }, 503) : serveJson(route, { ok: true, pageVersion: '1.7.3', texts: 7, exegesis: '2025-03-30' });
      if (url.pathname === '/i360/exegesis') return down === 'exegesis' ? route.fulfill({ status: 503, body: 'down' }) : serveJson(route, QURAN_EXEGESIS);
      if (url.pathname.startsWith('/i360/')) return serveFile(route, join(v.quran, decodeURIComponent(url.pathname)));
      // tanzil's banner: a plain grey stand-in of its size (768 × 72), so the page lays it out as the real one.
      if (url.pathname.startsWith('/img/')) return route.fulfill({ status: 200, contentType: 'image/png', body: Buffer.from(BANNER, 'base64') });
      return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: TANZIL_STAND_IN });
    },
    // The official embed shown when the Worker can't serve tanzil: another site, so the page can't read it.
    'tanzil.net': (route) => route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: '<!DOCTYPE html><title>Tanzil</title><p>tanzil.net</p>' }),
    'example.org': (route) => route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: '<!DOCTYPE html><title>exegesis</title>' })
  };
}
