import test from 'node:test';
import assert from 'node:assert/strict';
import * as CseView from '../src/cse-view.js';
import * as CseIndex from '../src/cse-index.js';
import { CSE } from '../src/locales.js';

const catalog = {
  sources: [
    { key: 'a', id: 'archive:IslamicKB/عقيدة-المسلم_djvu.txt', url: 'https://archive.org/stream/IslamicKB/x_djvu.txt', type: 'djvu-txt', title: '+العقيدة الإسلامية (السنية)', pageCount: 900, firstPage: 0, chunks: [0] },
    { key: 'b', id: 'archive:IslamicKB/04_موسوعة_الحضارة_djvu.txt', url: 'https://archive.org/stream/IslamicKB/y_djvu.txt', type: 'djvu-txt', title: '+العقيدة الإسلامية (السنية)', pageCount: 50, firstPage: 900, chunks: [0] },
    { key: 'c', id: 'archive:single/book_djvu.txt', url: 'https://archive.org/stream/single/book_djvu.txt', type: 'djvu-txt', title: 'كتاب واحد', pageCount: 10, firstPage: 950, chunks: [0] },
    { key: 'd', id: 'wikimedia:wikipedia:ar:مقادير شرعية', url: 'https://ar.wikipedia.org/wiki/مقادير_شرعية', type: 'wikipedia', title: 'مقادير شرعية', pageCount: 1, firstPage: 960, chunks: [0] },
    { key: 'e', id: 'url:https://lib.i36o.workers.dev/books/x_ocr.md', url: 'https://lib.i36o.workers.dev/books/x_ocr.md', type: 'md-ocr', title: null, pageCount: 30, firstPage: 961, chunks: [0] }
  ],
  unindexed: [{ id: 'archive:single/other_djvu.txt' }]
};
const counts = CseView.itemFileCounts(catalog);
const S = (k) => catalog.sources.find((s) => s.key === k);

test('item file counts include unindexed files', () => {
  assert.equal(counts.get('IslamicKB'), 2);
  assert.equal(counts.get('single'), 2);
});

test('source names: «item» \\ «file» only when the item has several files', () => {
  assert.deepEqual(CseView.sourceName(S('a'), counts), { title: '+العقيدة الإسلامية (السنية)', file: 'عقيدة المسلم' });
  assert.deepEqual(CseView.sourceName(S('b'), counts), { title: '+العقيدة الإسلامية (السنية)', file: '04 موسوعة الحضارة' });
  assert.deepEqual(CseView.sourceName(S('d'), counts), { title: 'مقادير شرعية', file: null });
  assert.deepEqual(CseView.sourceName(S('e'), counts), { title: 'lib.i36o.workers.dev/books/x_ocr.md', file: null });
  const lone = new Map([['single', 1]]);
  assert.deepEqual(CseView.sourceName(S('c'), lone), { title: 'كتاب واحد', file: null });
});

test('page labels: printed, volume, position, one-page source', () => {
  assert.equal(CseView.pageLabel({ source: S('a'), local: 803, label: '804', vol: null }), 'ص 804');
  assert.equal(CseView.pageLabel({ source: S('a'), local: 803, label: '804', vol: '2' }), 'ج 2 ص 804');
  assert.equal(CseView.pageLabel({ source: S('a'), local: 803, label: '', vol: null }), 'ص (804)');
  assert.equal(CseView.pageLabel({ source: S('a'), local: 0, label: '-', vol: null }), 'ص (1)');
  assert.equal(CseView.pageLabel({ source: S('d'), local: 0, label: '', vol: null }), '');
});

test('page labels in English (the Reader\'s citation of a left-to-right book)', () => {
  assert.equal(CseView.pageLabel({ source: S('a'), local: 803, label: '804', vol: null }, 'en'), 'p. 804');
  assert.equal(CseView.pageLabel({ source: S('a'), local: 803, label: '804', vol: '2' }, 'en'), 'vol. 2, p. 804');
  assert.equal(CseView.pageLabel({ source: S('a'), local: 11, label: '?', vol: null }, 'en'), 'p. (12)');
  assert.equal(CseView.pageLabel({ source: S('d'), local: 0, label: '', vol: null }, 'en'), '');
});

test('book names for citations: as the CSE shows them', () => {
  assert.equal(CseView.bookName(S('a'), 2), '+العقيدة الإسلامية (السنية) \\ عقيدة المسلم');
  assert.equal(CseView.bookName(S('c'), 1), 'كتاب واحد');
  assert.equal(CseView.bookName(S('d'), 0), 'مقادير شرعية');
});

test('citations: name, page, then the link on its own line', () => {
  const hit = { source: { pageCount: 900 }, local: 803, label: '804', vol: '2' };
  assert.equal(CseView.citationText({ name: 'كتاب', hit }), 'كتاب، ج 2 ص 804');
  assert.equal(CseView.citationText({ name: 'كتاب', hit, link: 'https://x/md/?file=y#p=2%3A804' }), 'كتاب، ج 2 ص 804\nhttps://x/md/?file=y#p=2%3A804');
  assert.equal(CseView.citationText({ name: 'Book', hit, lang: 'en' }), 'Book, vol. 2, p. 804');
  const arabic = (s) => s.replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]);
  assert.equal(CseView.citationText({ name: 'كتاب 3', hit, digits: arabic }), 'كتاب 3، ج ٢ ص ٨٠٤', 'only the page part changes digits');
  assert.equal(CseView.citationText({ name: 'صفحة', hit: { source: { pageCount: 1 }, local: 0, label: '' } }), 'صفحة');
});

test('result links', () => {
  assert.equal(CseView.resultLink({ source: S('a'), local: 12, label: '' }, 'قواعد الفقه'),
    `/md/index.html?file=${encodeURIComponent(S('a').url)}#n=13`, 'archive.org books open our copy in the Reader');
  assert.equal(CseView.resultLink({ source: S('a'), local: 12, label: '96' }, 'x'),
    `/md/index.html?file=${encodeURIComponent(S('a').url)}#p=96`);
  assert.equal(CseView.resultLink({ source: S('d'), local: 0, label: '' }, 'x', 'وزن-الدرهم, الشرعي'),
    `https://ar.wikipedia.org/wiki/مقادير_شرعية#:~:text=${encodeURIComponent('وزن')}%2D${encodeURIComponent('الدرهم')}%2C${encodeURIComponent(' الشرعي')}`);
  assert.equal(CseView.resultLink({ source: S('e'), local: 4, label: '17', vol: '2' }, 'x'),
    `/md/index.html?file=${encodeURIComponent(S('e').url)}#p=2%3A17`);
  assert.equal(CseView.resultLink({ source: S('e'), local: 4, label: '' }, 'x'),
    `/md/index.html?file=${encodeURIComponent(S('e').url)}#n=5`);
  assert.equal(CseView.resultLink({ source: { ...S('d'), type: 'pdf', url: 'https://x.org/a.pdf' }, local: 6, label: '' }, 'x'), 'https://x.org/a.pdf#page=7');
});

test('address: shared search, ?data only on this computer', () => {
  const data = encodeURIComponent('http://localhost:8788');
  assert.deepEqual(CseView.readAddress(`?q=abc&exact=1&data=${data}`, 'localhost', 'http:'), { q: 'abc', exact: true, word: false, sciences: null, data: 'http://localhost:8788/' });
  assert.equal(CseView.readAddress(`?q=abc&data=${data}`, 'i360-hub.web.app', 'https:').data, null);
  assert.equal(CseView.readAddress(`?q=abc&data=${data}`, 'localhost', 'https:').data, null, 'inside the Android app (https://localhost): not a test server');
  assert.equal(CseView.readAddress(`?q=abc&data=${data}`, 'localhost', 'capacitor:').data, null, 'inside the iOS app');
  assert.equal(CseView.readAddress('?data=javascript:alert(1)', 'localhost', 'http:').data, null);
  assert.equal(CseView.writeAddress({ q: 'ab c', exact: true, word: true }), '?q=ab+c&exact=1&word=1');
  assert.equal(CseView.writeAddress({ q: '', exact: true, word: true }), '');
});

test('address: the chosen sciences (?s=, by ScienceMajorId)', () => {
  assert.deepEqual(CseView.readAddress('?q=abc&s=1,3', 'i36o.web.app', 'https:').sciences, ['1', '3']);
  assert.equal(CseView.readAddress('?q=abc', 'i36o.web.app', 'https:').sciences, null);
  assert.equal(CseView.readAddress('?q=abc&s=', 'i36o.web.app', 'https:').sciences, null);
  assert.equal(CseView.writeAddress({ q: 'ab', exact: false, word: true, sciences: ['1', '3'] }), '?q=ab&word=1&s=1%2C3');
  assert.equal(CseView.writeAddress({ q: 'ab', exact: false, word: false, sciences: null }), '?q=ab');
  assert.equal(CseView.writeAddress({ q: '', exact: false, word: false, sciences: ['1'] }), '', 'no search, no choice in the address');
});

test('the science filter: the list, a choice against it, its label, the groups kept', () => {
  const cat = { sources: [
    { usedBy: [{ majorId: '10', major: 'ثقافة' }, { majorId: '2', major: 'الحديث' }] },
    { usedBy: [{ majorId: '1', major: 'القرآن' }] },
    { usedBy: [{ majorId: '2', major: 'الحديث' }, { majorId: '', major: '' }] },
    { usedBy: [] }
  ] };
  const list = CseView.scienceList(cat);
  assert.deepEqual(list, [{ id: '1', name: 'القرآن' }, { id: '2', name: 'الحديث' }, { id: '10', name: 'ثقافة' }], 'in ID order, as numbers; each science once');
  assert.deepEqual(CseView.scienceList(null), []);

  assert.equal(CseView.pickSciences(null, list), null);
  assert.deepEqual(CseView.pickSciences(['10', '1', '1'], list), ['1', '10'], 'sorted, once each');
  assert.deepEqual(CseView.pickSciences(['2', '99'], list), ['2'], 'a renumbered science is dropped');
  assert.equal(CseView.pickSciences(['99'], list), null, 'none left: all');
  assert.equal(CseView.pickSciences(['1', '2', '10'], list), null, 'every science: all');

  assert.equal(CseView.filterLabel(null, list), 'كل العلوم');
  assert.equal(CseView.filterLabel(['2'], list), 'الحديث');
  assert.equal(CseView.filterLabel(['1', '2'], list), 'علمان');
  const ids = (n) => Array.from({ length: n }, (_, i) => String(i + 1));
  assert.equal(CseView.filterLabel(ids(3), list), '3 علوم');
  assert.equal(CseView.filterLabel(ids(10), list), '10 علوم');
  assert.equal(CseView.filterLabel(ids(11), list), '11 علمًا');

  const majors = [{ id: '1', major: 'القرآن' }, { id: 2, major: 'الحديث' }, { id: null, major: '—' }];
  assert.equal(CseView.keepSciences(majors, null), majors);
  assert.deepEqual(CseView.keepSciences(majors, ['2']).map((M) => M.major), ['الحديث'], 'IDs compared as text');
});

test('candidate groups follow the app: majors and units in ID order (as numbers), rows without an intermediate directly under the major', () => {
  const cat = {
    sources: [
      { key: 's1', id: '1', firstPage: 0, pageCount: 3, chunks: [0], usedBy: [{ majorId: '10', major: 'ثقافة', intermediateId: '10.3', intermediate: 'سياسة', minorId: '10.3.1' }] },
      { key: 's2', id: '2', firstPage: 3, pageCount: 2, chunks: [0], usedBy: [
        { majorId: '2', major: 'الفقه', intermediateId: '2.10', intermediate: 'ب', minorId: '2.10.1' },
        { majorId: '2', major: 'الفقه', intermediateId: '2.2', intermediate: 'أ', minorId: '2.2.1' },
        { majorId: '2', major: 'الفقه', intermediateId: '2.2', intermediate: 'أ', minorId: '2.2.2' }] },
      { key: 's3', id: '3', firstPage: 5, pageCount: 2, chunks: [0], usedBy: [{ majorId: '2', major: 'الفقه', intermediateId: '', intermediate: '', minorId: '2.15' }] },
      { key: 's4', id: '4', firstPage: 7, pageCount: 1, chunks: [0], usedBy: [{ majorId: '1', major: 'القرآن', intermediateId: '', intermediate: '', minorId: '1.1' }] }
    ]
  };
  const searcher = CseIndex.createSearcher(cat, () => { throw new Error('no loading here'); });
  const g = CseView.candidateGroups(searcher, [0, 2, 3, 4, 5, 7]);
  assert.deepEqual(g.map((M) => M.major), ['القرآن', 'الفقه', 'ثقافة']);
  assert.deepEqual(g[0].units, [{ name: null, id: null, gps: [7] }], 'no intermediate: directly under the major');
  assert.deepEqual(g.map((M) => [M.id, M.units.map((U) => U.id)]), [['1', [null]], ['2', ['2.10', null, '2.2']], ['10', ['10.3']]], 'each science and group keeps its ID (its icon)');
  assert.deepEqual(g[1].units.map((U) => [U.name, U.gps]), [['ب', [3, 4]], [null, [5]], ['أ', [3, 4]]]);
  assert.deepEqual(g[1].units.map((U) => U.name), ['ب', null, 'أ'], '2.10 (=2.1) < 2.15 < 2.2, as numbers');
  assert.deepEqual(g[1].units[2].gps, [3, 4], 'a page used twice in one unit is listed once');
  assert.deepEqual(g[2].units[0].gps, [0, 2]);
});

test('a science\'s icon comes from the catalog: none when it has none (or an older catalog), the badIcon for a name Lucide lacks', () => {
  const icons = { major: { 1: 'search', 2: null, 3: 'gone' }, intermediate: {}, drawings: { search: [['circle', { cx: '1', cy: '1', r: '1' }]] } };
  assert.equal(CseView.scienceIconSvg(icons, 'major', '1', 'BAD'), '<svg data-lucide="search" viewBox="0 0 24 24" aria-hidden="true"><circle cx="1" cy="1" r="1"></circle></svg>');
  assert.equal(CseView.scienceIconSvg(icons, 'major', '2', 'BAD'), 'BAD', 'Baserow names an icon Lucide doesn\'t have');
  assert.equal(CseView.scienceIconSvg(icons, 'major', '3', 'BAD'), 'BAD', 'no drawing for it');
  assert.equal(CseView.scienceIconSvg(icons, 'major', '9', 'BAD'), '', 'no icon');
  assert.equal(CseView.scienceIconSvg(icons, 'intermediate', null, 'BAD'), '');
  assert.equal(CseView.scienceIconSvg(undefined, 'major', '1', 'BAD'), '', 'a catalog from before icons');
});

test('verse results: matched with the books\' rules, named as Daily Reflection names a verse', () => {
  const verses = Array.from({ length: 6236 }, () => 'نص');
  verses[0] = 'بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ';
  verses[261] = 'اللَّهُ لَا إِلَٰهَ إِلَّا هُوَ الْحَيُّ الْقَيُّومُ ۚ لَا تَأْخُذُهُ سِنَةٌ وَلَا نَوْمٌ ۚ لَهُ مَا فِي السَّمَاوَاتِ';
  verses[6235] = 'مِنَ الْجِنَّةِ وَالنَّاسِ';
  const pages = CseView.versePages(verses, false);
  const [h] = CseView.verseHits(pages, 'الحي القيوم');
  assert.deepEqual([h.index, h.sura, h.aya, h.count], [261, 2, 255, 1]);
  assert.equal(CseView.verseWhere(h), 'سورة البقرة (2:255)');
  assert.equal(h.snippet.hit, 'الْحَيُّ الْقَيُّومُ', 'the marks on the last letter stay inside the marked part');
  assert.ok(!/^\p{M}/u.test(h.snippet.after));
  assert.deepEqual(CseView.verseHits(pages, 'الله').map((x) => `${x.sura}:${x.aya}`), ['1:1', '2:255'], 'in the Quran\'s order, a verse once');
  assert.equal(CseView.verseHits(pages, 'لا', { word: true })[0].count, 2, 'its matches counted (لَا … لَا, not وَلَا)');
  assert.equal(CseView.verseHits(pages, 'الناس')[0].aya, 6, 'the last verse: 114:6');
  assert.deepEqual(CseView.verseHits(pages, 'ناس', { word: true }), [], '«كلمة كاملة»');
  assert.equal(CseView.verseHits(CseView.versePages(verses, true), 'الْحَيُّ', { exact: true }).length, 1, '«مطابقة التشكيل»');
  assert.equal(CseView.verseHits(CseView.versePages(verses, true), 'الْحَىُّ', { exact: true }).length, 0);

  assert.equal(CseView.showVerses(null), true, 'all sciences');
  assert.equal(CseView.showVerses(['1', '3']), true, 'the Quran chosen');
  assert.equal(CseView.showVerses(['2']), false);
});

test('verses go inside the Quran\'s science, added when only verses matched', () => {
  const list = [{ id: '1', name: 'القرآن' }, { id: '2', name: 'الحديث' }];
  const books = [{ id: '1', major: 'القرآن', units: [{ name: null }] }, { id: '2', major: 'الحديث', units: [] }];
  assert.equal(CseView.withVerses(books, false, list), books, 'no verses: unchanged');
  const both = CseView.withVerses(books, true, list);
  assert.deepEqual(both.map((M) => [M.id, !!M.verses, M.units.length]), [['1', true, 1], ['2', false, 0]], 'marked on the Quran\'s group, its books kept');
  const onlyHadith = CseView.withVerses([books[1]], true, list);
  assert.deepEqual(onlyHadith.map((M) => [M.id, M.major, !!M.verses]), [['1', 'القرآن', true], ['2', 'الحديث', false]], 'added, named as the filter names it, in ID order');
  assert.equal(CseView.withVerses([], true, [])[0].major, 'القرآن', 'a name even without the list');
});

test('a result on a page whose number repeats opens by its place in the file', () => {
  const source = { ...S('a'), links: [S('a').url], repeats: [':2', '2:5'] };
  const at = (label, vol, local) => CseView.resultLink({ source, label, vol, local }, 'q', '').split('#')[1];
  assert.equal(at('2', null, 4), 'n=5');
  assert.equal(at('3', null, 5), 'p=3');
  assert.equal(at('5', '2', 6), 'n=7');
  assert.equal(at('5', '1', 7), 'p=1%3A5');
});

test('the filter, the verse and the Quran\'s science are named by the page\'s words', () => {
  assert.equal(CseView.filterLabel(null, []), CSE.ar.allSciences);
  assert.equal(CseView.filterLabel(['1', '2', '3'], []), CSE.ar.sciences(3));
  assert.equal(CseView.verseWhere({ sura: 2, aya: 255 }), 'سورة البقرة (2:255)');
  assert.equal(CseView.withVerses([], true, [])[0].major, CSE.ar.quran);
});
