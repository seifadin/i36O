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

test('comments: each removed up to its own end; one that never ends stays text', () => {
  for (const [s, left] of [['', ''], ['أ', 'أ'], ['أ<!-- ب -->ج', 'أج'], ['<!--a--><!--b-->c', 'c'], ['<!-->x-->y', 'y'], ['<!--->x-->y', 'y'], ['<!---->y', 'y'],
    ['a<!-- b', 'a<!-- b'], ['a<!-- b --> c <!-- d', 'a c <!-- d'], ['<!<!-- a -->-- b -->', '<!-- b -->'], ['<!-- a\nb -->\nc', '\nc'], ['--><!--', '--><!--']]) {
    assert.equal(BF.stripComments(s), left, s);
  }
});

test('a bracket is never a link, whatever the book prints before it; a printed backslash is shown', () => {
  for (const [s, shown] of [['[نص](https://a.b/)', '[نص]('], ['\\[نص](https://a.b/)', '\\[نص]('], ['\\\\[نص](https://a.b/)', '\\[نص]('], ['\\\\\\[نص](https://a.b/)', '\\\\[نص](']]) {
    const html = BF.createRenderer(marked).block('ocr', s);
    assert.ok(html.startsWith(`<p>${shown}<a href="https://a.b/"`), `${s} → ${html}`);
  }
});

test('text built to be slow is quick; text nested too deep is shown as written', (t) => {
  const said = t.mock.method(console, 'error', () => {});
  const r = BF.createRenderer(marked);
  const steps = (n, before = '') => Array.from({ length: n }, (_, i) => `${before}${' '.repeat(2 * i)}- a`).join('\n');
  for (const s of ['*a '.repeat(10000), '_a'.repeat(10000), '*'.repeat(10000) + 'a', '~~a~'.repeat(10000), '<!--'.repeat(10000), '![a'.repeat(5000), '[``a'.repeat(5000), '\\'.repeat(100000), '>'.repeat(1500), '- '.repeat(1500) + 'a', '+ '.repeat(1500) + 'a', '- * '.repeat(750) + 'a', steps(800), steps(800, '> '), '*a **b '.repeat(1500) + 'x' + ' b** a*'.repeat(1500), '~~a _b '.repeat(1500) + 'x' + ' b_ a~~'.repeat(1500), '*a **b '.repeat(3000) + 'x' + ' b**c a*c'.repeat(3000), '*'.repeat(1500) + 'a' + '*'.repeat(1500), '*_~a'.repeat(40000), `أ${' '.repeat(150000)}ب`, 'أ\n# ب\n'.repeat(20000), 'أ | ب\n# ب\n'.repeat(12000), '| أ |\n|---|\n# ب\n'.repeat(9000), '| أ |\n|---|\n| 1 | 2 |\n***\n'.repeat(7000)]) {
    const start = performance.now();
    r.block('plain', s);
    assert.ok(performance.now() - start < 2000, `${s.slice(0, 12)}…: ${Math.round(performance.now() - start)} ms`);
  }
  const deep = '>'.repeat(20000);
  assert.equal(r.block('ocr', `<!-- x -->${deep} <b>أ</b>\nب`), `<p>${'&gt;'.repeat(20000)} &lt;b&gt;أ&lt;/b&gt;<br>ب</p>\n`);
  assert.match(r.block('ocr', `${'> '.repeat(20)}أ`), /^(<blockquote>\n){20}/, 'ordinary nesting is drawn');
  assert.match(r.block('ocr', '*ا **ب '.repeat(20) + 'x' + ' ب** ا*'.repeat(20)), /^<p>(<em>ا <strong>ب ){20}x/, 'ordinary emphasis is drawn');
  for (const s of ['*'.repeat(1500) + 'a' + '*'.repeat(1500), '*a ~~b '.repeat(150) + 'x' + ' b~~c a*c'.repeat(150), '*a **b '.repeat(150) + 'x' + ' b** a*'.repeat(150)]) assert.equal(r.block('ocr', s), `<p>${s}</p>\n`, 'emphasis nested too deep is shown as written');
  assert.match(r.block('ocr', '*ا '.repeat(300) + '**ب**'), /<strong>ب/, 'marks that never close are not nesting');
  assert.match(r.block('ocr', '**ا** '.repeat(300)), /<strong>ا/, 'nor are marks side by side');
  assert.match(r.block('ocr', steps(40)), /^(<ul>\n<li>a){2}/, 'an ordinary list is drawn');
  for (const rule of ['- '.repeat(150), `> ${'- '.repeat(150)}`, `1. ${'* '.repeat(150)}`]) assert.match(r.block('ocr', rule), /<hr>/, 'a long rule is a rule');
  assert.match(r.block('ocr', `**أ**\n\n${' '.repeat(205)}- ب`), /<strong>أ/, 'a line far from the margin is not nesting');
  assert.equal(said.mock.callCount(), 0, 'each is seen before the parser fails on it');
});

test('text the parser fails on is shown as written, and the error said', (t) => {
  const said = t.mock.method(console, 'error', () => {});
  const r = BF.createRenderer({ ...marked, Marked: class { use() {} parse() { throw new Error('x'); } parseInline() { throw new Error('x'); } } });
  assert.equal(r.block('ocr', 'أ **ب**\nج'), '<p>أ **ب**<br>ج</p>\n');
  assert.equal(r.inline('ocr', '<i>'), '&lt;i&gt;');
  assert.equal(said.mock.callCount(), 2);
});

test('a table row longer than its header keeps every cell', () => {
  const r = BF.createRenderer(marked);
  const cells = (s) => [...r.block('ocr', s).matchAll(/<t[hd]\b(?: [^>]*)?>([^<]*(?:<strong>[^<]*<\/strong>)?)<\/t[hd]>/g)].map((m) => m[1]);
  assert.deepEqual(cells('| أ | ب |\n|---|---|\n| 1 | 2 | **ثالث** |\n| 3 |'), ['أ', 'ب', '', '1', '2', '<strong>ثالث</strong>', '3', '', '']);
  assert.deepEqual(cells('أ | ب\n---|---\n1 | 2 | 3'), ['أ', 'ب', '', '1', '2', '3'], 'no bars at the ends');
  assert.deepEqual(cells('| أ |\n|---|\n| ا \\| ب | ج |'), ['أ', '', 'ا | ب', 'ج'], 'an escaped bar is text');
  assert.deepEqual(cells('| أ | ب |\n|---|---|\n| 1 | 2 || |'), ['أ', 'ب', '1', '2'], 'empty cells at the end add no column');
  assert.match(r.block('ocr', '- س\n\n  | أ |\n  |---|\n  | 1 | 2 |\n\nبعد'), /<li>[^]*<td>2<\/td>[^]*<\/ul>\n<p>بعد<\/p>/, 'in a list, and what follows it');
  const huge = `| أ |\n|---|\n${'| 1 |\n'.repeat(5000)}${'| 1 '.repeat(5000)}|آخر|`;
  for (const before of ['', 'أول\n', '- أول\n  ']) assert.match(r.block('ocr', `${before}${`| أ |\n|---|\n${'| 1 |\n'.repeat(600)}${'| 1 '.repeat(101)}|آخر|`.replaceAll('\n', before.startsWith('-') ? '\n  ' : '\n')}`), before ? /أول[^]*آخر/ : /آخر/, 'and nothing before it is lost');
  assert.match(r.block('ocr', `| أ | ب |\n|---|---|\n${'| 1 | 2 |\n'.repeat(26000)}`), /^<table>/, 'a long table of few columns is drawn');
  for (const s of [huge, `|${'  |'.repeat(1500)}\n|${'---|'.repeat(1500)}\n${'| آخر |\n'.repeat(1500)}`, `|${' آخر |'.repeat(3000)}\n|${'---|'.repeat(3000)}\n${'| 1 |\n'.repeat(3000)}`]) {
    assert.match(r.block('ocr', s), /آخر/, 'past the limit, as written');
    assert.doesNotMatch(r.block('ocr', s), /<table>/);
  }
});

test('code, raw HTML and web addresses show a bracket as the book has it', () => {
  const r = BF.createRenderer(marked);
  assert.equal(r.block('plain', '`[أ] \\[ب] \\\\[ج]` [د] \\[ه]'), '<p><code>[أ] \\[ب] \\\\[ج]</code> [د] \\[ه]</p>\n');
  assert.equal(r.block('plain', '    [القيامة: 3] \\[أ]'), '<pre><code>[القيامة: 3] \\[أ]\n</code></pre>\n');
  assert.equal(r.inline('ocr', '<i title="[أ]">'), '&lt;i title=&quot;[أ]&quot;&gt;');
  assert.equal(r.inline('ocr', 'http://a.b/?c[]=1&d=2'), '<a href="http://a.b/?c[]=1&amp;d=2" target="_blank" rel="noopener noreferrer">http://a.b/?c[]=1&amp;d=2</a>');
  assert.match(r.inline('ocr', 'http://a.b/?c=1&amp;d=2'), />http:\/\/a\.b\/\?c=1&amp;d=2<\/a>$/, 'a character written by its name is shown as itself');
});

test('raw HTML is text wherever it stands, also after a tag whose text the parser takes as escaped', () => {
  const r = BF.createRenderer(marked);
  for (const open of ['<kbd>', '<code>', '<pre>', '<script>', '<KBD>', 'x <kbd>', '<b>']) for (const bad of ['<img/src=x onerror=alert(1)>', '<meta/http-equiv=refresh content=0;url=//e.v>', '<style/x>', '<a/href=//e.v>نص</a>', '<form/action=//e.v>']) {
    for (const format of ['ocr', 'legacy', 'plain']) for (const html of [r.block(format, `${open}${bad}`), r.inline(format, `${open}${bad}`)]) {
      assert.doesNotMatch(html, /<(?!\/?(p|br)>)/, `${open}${bad} → ${html}`);
    }
  }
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
    const html = r.block(format, '3. ثالث\n\n8) ثامن\n\n- أ\n\n  5. فرع');
    assert.deepEqual([...html.matchAll(/<li value="(\d+)">/g)].map((m) => m[1]), ['3', '8', '5'], format);
    assert.match(r.block(format, '- أ\n  5. فرع'), /أ(<br>|\n)5\. فرع/, 'right under a line of text, not a list of its own (CommonMark): the number is shown all the same');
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
  for (const url of ['https://localhost/x', 'http://localhost:8080/', 'https://127.0.0.1/', 'http://[::1]/', 'http://[::ffff:127.0.0.1]/', 'http://[::ffff:7f00:2]/', 'http://[::ffff:0.0.0.0]/', 'http://[::127.0.0.1]/', 'https://i36o.web.app/md/']) {
    assert.ok(!r.block('ocr', url).includes('<a '), url);
    assert.ok(!r.block('plain', `<${url}>`).includes('<a '), url);
  }
  assert.ok(r.block('ocr', 'https://archive.org/x').includes('<a '));
  assert.ok(r.block('plain', '<http://[::ffff:8.8.8.8]/>').includes('<a '));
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
