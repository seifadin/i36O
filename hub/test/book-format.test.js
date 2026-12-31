// Tests for src/book-format.js in Node, as the CSE indexer will use it.
// The Reader's use of the same file is checked side by side in a browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as marked from 'marked';
import * as BF from '../src/book-format.js';

test('OCR export: page markers, volumes, front matter, untranscribed pages', () => {
  const book = '\uFEFFعنوان قبل الصفحات\n[ص 1]\nنص\n[ص -]\nبلا رقم\n[ص ?]\n<!-- لم تُنسخ -->\n[ج ٢ ص ١٢]\nجزء ثان\n';
  const r = BF.parseBook(book);
  assert.equal(r.format, 'ocr');
  assert.deepEqual(r.pages.map((p) => [p.kind, p.vol, p.label, p.num]), [
    ['front', null, '', null],
    ['page', null, '1', 1],
    ['page', null, '-', null],
    ['untranscribed', null, '?', null],
    ['page', '2', '12', 12]
  ]);
  assert.equal(r.pages[1].md.trim(), 'نص');
});

test('older ==Start pN== format is sorted by page; plain Markdown is one page', () => {
  const legacy = BF.parseBook('==Start p2==\nب\n==End p2==\n==Start p1==\nأ\n==End p1==');
  assert.equal(legacy.format, 'legacy');
  assert.deepEqual(legacy.pages.map((p) => p.num), [1, 2]);
  const plain = BF.parseBook('# عنوان\r\nنص');
  assert.equal(plain.format, 'plain');
  assert.equal(plain.pages.length, 1);
  assert.equal(plain.pages[0].md, '# عنوان\nنص');
});

test('footnotes: below the last ---, numbers as printed, joined notes split again', () => {
  const page = 'متن كلمة(1) وأخرى(2)\n\n---\n(١) الحاشية الأولى (2) الثانية\nتكملة الثانية\n<!-- ترويسة -->';
  const { body, notes } = BF.splitFootnotes(page);
  assert.equal(body.trim(), 'متن كلمة(1) وأخرى(2)');
  assert.deepEqual(notes, [{ n: '1', md: 'الحاشية الأولى' }, { n: '2', md: 'الثانية تكملة الثانية' }]);
  // a --- with no note after it is a separator, not footnotes
  assert.deepEqual(BF.splitFootnotes('أ\n\n---\nليس حاشية').notes, []);
});

test('rendering: comments hidden, no live HTML or links, <br> kept, OCR line breaks', () => {
  const r = BF.createRenderer(marked);
  const html = r.block('ocr', 'سطر أول\nسطر ثان <!-- مخفي --> <b>x</b> [القيامة: 22](5) https://a.org');
  assert.match(html, /سطر أول<br>سطر ثان/);
  assert.ok(!html.includes('مخفي'));
  assert.ok(html.includes('&lt;b&gt;x&lt;/b&gt;'), 'raw HTML shown as text');
  assert.ok(html.includes('[القيامة: 22](5)'), 'not turned into a link');
  assert.match(html, /<a href="https:\/\/a\.org" target="_blank" rel="noopener noreferrer">/);
  assert.match(r.block('ocr', '| أ |\n|---|\n| ب<br>ج |'), /ب<br>ج/);
  // standard Markdown: a single line break is a space
  assert.ok(!r.block('plain', 'أ\nب').includes('<br>'));
  // a --- right under text stays a separator, never a heading
  assert.ok(!/<h2>/.test(r.block('ocr', 'نص\n---')));
});

test('digits', () => {
  assert.equal(BF.toWestern('ص ١٢ و ۳۴'), 'ص 12 و 34');
  assert.equal(BF.escapeHtml('<a href="x">'), '&lt;a href=&quot;x&quot;&gt;');
});

test('a marker needs a space or a digit after «ص»; a bracketed word or [ص: 24] is text', () => {
  const markers = ['[ص 24]', '[ص7]', '[ص٧]', '[ج 2 ص 12]', '[ص xiv]', '[ص A-12]', '[ص أ]', '[ص -]', '[ص ?]'];
  assert.deepEqual(markers.map((m) => BF.parseBook(`${m}\nنص`).pages[0].label), ['24', '7', '7', '12', 'xiv', 'A-12', 'أ', '-', '?']);
  for (const text of ['[صحيح] رواه البخاري', '[صدق الله العظيم]', '[صلى الله عليه وسلم]', '[ص: 24]', '[ج 2 صحيح]']) {
    const r = BF.parseBook(`[ص 1]\nقال\n\n${text}`);
    assert.equal(r.pages.length, 1, text);
    assert.ok(r.pages[0].md.includes(text), text);
    assert.equal(BF.parseBook(text).format, 'plain', text);
  }
});

test('book formats keep the number printed on a list line; plain Markdown keeps standard lists', () => {
  const r = BF.createRenderer(marked);
  for (const format of ['ocr', 'legacy']) {
    const html = r.block(format, '3. ثالث\n\n8) ثامن\n\n- أ\n  5. فرع');
    assert.deepEqual([...html.matchAll(/<li value="(\d+)">/g)].map((m) => m[1]), ['3', '8', '5'], format);
  }
  assert.ok(!r.block('plain', '3. ثالث\n\n8. ثامن').includes('value='));
});

test('footnotes: a note citing «(2)» is one note unless note 2 is cited above and not written apart', () => {
  const notes = (s) => BF.splitFootnotes(s).notes.map((n) => [n.n, n.md]);
  assert.deepEqual(notes('متن كلمة(1)\n\n---\n(1) أخرجه في الباب (2) من كتابه'), [['1', 'أخرجه في الباب (2) من كتابه']]);
  assert.deepEqual(notes('متن كلمة(1) وأخرى(2)\n\n---\n(1) في الباب (2) منه\n(2) الثانية'), [['1', 'في الباب (2) منه'], ['2', 'الثانية']]);
  assert.deepEqual(notes('متن كلمة(١) وأخرى(٢)\n\n---\n(1) الأولى (2) الثانية'), [['1', 'الأولى'], ['2', 'الثانية']]);
});

test('no link to this computer or to the page\'s own address', (t) => {
  const r = BF.createRenderer(marked);
  globalThis.location = { origin: 'https://i36o.web.app' };
  t.after(() => { delete globalThis.location; });
  for (const url of ['https://localhost/x', 'http://localhost:8080/', 'https://127.0.0.1/', 'http://[::1]/', 'https://i36o.web.app/md/']) {
    assert.ok(!r.block('ocr', url).includes('<a '), url);
    assert.ok(!r.block('plain', `<${url}>`).includes('<a '), url);
  }
  assert.ok(r.block('ocr', 'https://archive.org/x').includes('<a '));
});

test('a marker may have "-" or a question mark right after «ص»; a lone letter is text', () => {
  const pages = BF.parseBook('[ص-]\nأ\n[ص?]\nب\n[ص؟]\nج\n[صأ]\n').pages;
  assert.deepEqual(pages.map((p) => [p.label, p.kind]), [['-', 'page'], ['?', 'untranscribed'], ['?', 'untranscribed']]);
});

test('markers glued in a run are all cited: joined notes split again', () => {
  const { notes } = BF.splitFootnotes('نص(1)(2)\n\n---\n(1) الأولى (2) الثانية');
  assert.deepEqual(notes.map((n) => [n.n, n.md]), [['1', 'الأولى'], ['2', 'الثانية']]);
  assert.deepEqual(BF.gluedMarkers('نص(1)(2) و (3) كلمة(4)').map((m) => [m.n, m.index]), [['1', 2], ['2', 5], ['4', 19]]);
});
