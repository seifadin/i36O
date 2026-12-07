// The Quran data the CSE indexer publishes on the lib site and the quran Worker and the CSE page read
// (indexer/quran-data.js writes it, quran/worker/data.js serves tanzil's page from it, the CSE shows
// verse results from it): one copy, so they can't drift apart. The files themselves are named by the manifest.

// Verses in the Quran, the length of every published text.
export const VERSES = 6236;
// The Quran scripts tanzil offers (its own text types), each published as a text; translations
// come besides.
export const QURAN_TYPES = Object.freeze(['simple', 'simple-plain', 'simple-min', 'simple-clean', 'uthmani', 'uthmani-min']);
// Where on the lib site the manifest lies: what is published, each text's file.
export const MANIFEST_PATH = 'quran/manifest.json';

// The 114 surahs' Arabic names and verse counts, in order (Hafs, as tanzil's texts: VERSES in all),
// from quran-meta 7.0.0 (MIT; tanzil's metadata), checked against @kmaslesa/quran-metadata: the
// texts on lib carry only the verses, in order. The CSE's verse results name a verse with them.
export const SURAH_NAMES = Object.freeze([
  'الفاتحة', 'البقرة', 'آل عمران', 'النساء', 'المائدة', 'الأنعام', 'الأعراف', 'الأنفال',
  'التوبة', 'يونس', 'هود', 'يوسف', 'الرعد', 'إبراهيم', 'الحجر', 'النحل',
  'الإسراء', 'الكهف', 'مريم', 'طه', 'الأنبياء', 'الحج', 'المؤمنون', 'النور',
  'الفرقان', 'الشعراء', 'النمل', 'القصص', 'العنكبوت', 'الروم', 'لقمان', 'السجدة',
  'الأحزاب', 'سبإ', 'فاطر', 'يس', 'الصافات', 'ص', 'الزمر', 'غافر',
  'فصلت', 'الشورى', 'الزخرف', 'الدخان', 'الجاثية', 'الأحقاف', 'محمد', 'الفتح',
  'الحجرات', 'ق', 'الذاريات', 'الطور', 'النجم', 'القمر', 'الرحمن', 'الواقعة',
  'الحديد', 'المجادلة', 'الحشر', 'الممتحنة', 'الصف', 'الجمعة', 'المنافقون', 'التغابن',
  'الطلاق', 'التحريم', 'الملك', 'القلم', 'الحاقة', 'المعارج', 'نوح', 'الجن',
  'المزمل', 'المدثر', 'القيامة', 'الإنسان', 'المرسلات', 'النبإ', 'النازعات', 'عبس',
  'التكوير', 'الانفطار', 'المطففين', 'الانشقاق', 'البروج', 'الطارق', 'الأعلى', 'الغاشية',
  'الفجر', 'البلد', 'الشمس', 'الليل', 'الضحى', 'الشرح', 'التين', 'العلق',
  'القدر', 'البينة', 'الزلزلة', 'العاديات', 'القارعة', 'التكاثر', 'العصر', 'الهمزة',
  'الفيل', 'قريش', 'الماعون', 'الكوثر', 'الكافرون', 'النصر', 'المسد', 'الإخلاص',
  'الفلق', 'الناس'
]);
export const SURAH_VERSES = Object.freeze([
  7, 286, 200, 176, 120, 165, 206, 75, 129, 109, 123, 111, 43, 52, 99, 128, 111, 110, 98, 135,
  112, 78, 118, 64, 77, 227, 93, 88, 69, 60, 34, 30, 73, 54, 45, 83, 182, 88, 75, 85,
  54, 53, 89, 59, 37, 35, 38, 29, 18, 45, 60, 49, 62, 55, 78, 96, 29, 22, 24, 13,
  14, 11, 11, 18, 12, 12, 30, 52, 52, 44, 28, 28, 20, 56, 40, 31, 50, 40, 46, 42,
  29, 19, 36, 25, 22, 17, 19, 26, 30, 20, 15, 21, 11, 8, 8, 19, 5, 8, 8, 11,
  11, 8, 3, 9, 5, 4, 7, 3, 6, 3, 5, 4, 5, 6
]);

// A verse's place in a text (0 … VERSES − 1) as its surah and verse number ({ sura, aya }, from 1).
export function verseRef(index) {
  let i = index;
  for (let s = 0; s < SURAH_VERSES.length; s++) {
    if (i < SURAH_VERSES[s]) return { sura: s + 1, aya: i + 1 };
    i -= SURAH_VERSES[s];
  }
  return null;
}
