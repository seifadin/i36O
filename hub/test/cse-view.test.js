import test from 'node:test';
import assert from 'node:assert/strict';
import * as CseView from '../src/cse-view.js';
import * as CseIndex from '../src/cse-index.js';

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
  assert.deepEqual(CseView.readAddress(`?q=abc&exact=1&data=${data}`, 'localhost', 'http:'), { q: 'abc', exact: true, word: false, data: 'http://localhost:8788/' });
  assert.equal(CseView.readAddress(`?q=abc&data=${data}`, 'i360-hub.web.app', 'https:').data, null);
  assert.equal(CseView.readAddress(`?q=abc&data=${data}`, 'localhost', 'https:').data, null, 'inside the Android app (https://localhost): not a test server');
  assert.equal(CseView.readAddress(`?q=abc&data=${data}`, 'localhost', 'capacitor:').data, null, 'inside the iOS app');
  assert.equal(CseView.readAddress('?data=javascript:alert(1)', 'localhost', 'http:').data, null);
  assert.equal(CseView.writeAddress({ q: 'ab c', exact: true, word: true }), '?q=ab+c&exact=1&word=1');
  assert.equal(CseView.writeAddress({ q: '', exact: true, word: true }), '');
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
