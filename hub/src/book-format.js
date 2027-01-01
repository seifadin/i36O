/* i360 book format — shared by the Markdown Reader and the i360 CSE indexer,
   so both read a book file the same way: the same pages, volumes, footnotes
   and displayed text.

   Covers the OCR engine's export format ([ص X] / [ج N ص X] page markers,
   footnotes below the page's last "---", hidden HTML comments), the older
   ==Start pN== format and plain Markdown, plus the safe Markdown rendering
   the Reader shows. No page or screen code here. An ES module (bundled into
   the Reader, imported by the indexer). The Markdown parser
   (marked) is passed in; its only import is the shared digit converter. */
import { toWestern } from './digits.js';
export const VERSION = 4;

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}


/* ================================================================
   Markdown rendering (safe)
   Book text never needs raw HTML, links or images, so:
   - HTML comments (running headers, notes) are removed before parsing;
   - any other raw HTML is shown as text, never run — except <br>, which
     the OCR engine uses for a line break inside a table cell;
   - "[" is escaped, also after a backslash, so "[القيامة: 22–23](5)" can't turn into a link; code,
     raw HTML and web addresses, where an escape would be seen, get it back as the book has it;
   - only bare http(s) URLs become links, never one to this computer or
     to the page's own address;
   - text nested deeper than MAX_NESTING, or that the parser fails on, is shown as it is written.
   In the book formats a list item keeps its printed number. A table is as wide as its longest row:
   Markdown would drop the cells past the header's.
   Line breaks: the OCR engine joins the printed lines of a paragraph
   into one line, so any single line break left in its export is a real
   printed line break (a name and its title, title-page and imprint lines,
   poetry). In OCR-format books it is shown as a line break. Other files
   follow standard Markdown, where a single line break is just a space.
   ================================================================ */
// A web address a book may link to: not this computer ("localhost", where the installed app lives)
// and not the address of the page showing the book.
function isOutsideLink(href) {
  if (!/^https?:\/\//i.test(href)) return false;
  let u;
  try { u = new URL(href); } catch { return false; }
  const host = u.hostname.replace(/\.$/, '');
  if (/^(?:(?:.+\.)?localhost|127(?:\.\d+){3}|0\.0\.0\.0|\[::1?\]|\[::(?:ffff:)?(?:7f[0-9a-f]{2}:[0-9a-f]{1,4}|0:0)\])$/i.test(host)) return false; // the last: an IPv4 one written as IPv6
  return u.origin !== globalThis.location?.origin;
}

const SAFE_RENDERER = {
  renderer: {
    // After a tag such as <kbd> or <code> the parser takes the text as escaped already; it isn't.
    text(token) { token.escaped = false; return false; },
    html(token) {
      if (/^<br\s*\/?>$/i.test(token.text.trim())) return '<br>';
      return escapeHtml(unprotected(token.text));
    },
    code(token) { token.text = unprotected(token.text); return false; },
    codespan(token) { token.text = unprotected(token.text); return false; },
    // Only a bare address gets here ("[" is escaped): its text is the address itself.
    link(token) {
      for (const each of token.tokens) each.text = unprotected(each.text);
      const href = unprotected(token.href), text = this.parser.parseInline(token.tokens);
      return isOutsideLink(href) ? `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${text}</a>` : text;
    },
    image(token) { return escapeHtml(token.text || ''); }
  }
};

// A table row's cells, as Markdown counts them, up to the last one with something in it.
const bars = (row) => row.trim().replace(/\\[^]/g, 'xx');               // an escaped bar is text
function cellsIn(row) {
  const cells = bars(row).replace(/^\|/, '').split('|');
  while (cells.length && !cells.at(-1).trim()) cells.pop();
  return cells.length;
}
const MAX_COLUMNS = 100, MAX_CELLS = 50000; // a wider table with more cells than this, or one that would gain so many, is shown as its lines are written

const WIDE_TABLES = {
  tokenizer: {
    table(src) {
      const columns = bars(src.slice(0, src.indexOf('\n') + 1)).split('|').length;
      if (columns > MAX_COLUMNS && columns * src.split(/\n[ \t]*\n/, 1)[0].split('\n').length > MAX_CELLS) return undefined;
      const { inlineQueue } = this.lexer, queued = inlineQueue.length;
      const table = this.constructor.prototype.table.call(this, src);
      if (!table) return undefined;
      const [head, line, ...rows] = table.raw.replace(/\n+$/, '').split('\n');
      const extra = rows.reduce((most, row) => Math.max(most, cellsIn(row)), 0) - table.header.length;
      if (extra <= 0) return table;
      inlineQueue.length = queued;       // the parser's list of texts still to read: this table's cells go out of it
      if (extra * rows.length > MAX_CELLS) return undefined;
      const wider = (row, cell) => `${row.trimEnd()}${bars(row).endsWith('|') ? '' : ' |'}${cell.repeat(extra)}`;
      const whole = this.constructor.prototype.table.call(this, [wider(head, '  |'), wider(line, '---|'), ...rows].join('\n'));
      return { ...whole, raw: table.raw };
    }
  }
};

// The text without its HTML comments; one that never ends is text.
function stripComments(s) {
  let out = '', at = 0;
  for (;;) {
    const open = s.indexOf('<!--', at), end = open < 0 ? -1 : s.indexOf('-->', open + 4);
    if (end < 0) return out + s.slice(at);
    out += s.slice(at, open);
    at = end + 3;
  }
}

// Marks a backslash protectMarkdown() added to one the book prints; no text has this character.
const ADDED = '\uFDD0';

function protectMarkdown(s) {
  return stripComments(s).replaceAll(ADDED, '')
    // A page shows many spaces as one, and the parser is slow on thousands.
    .replace(/[ \t]{500,}/g, (spaces) => spaces.slice(0, 500))
    // A backslash the book prints before it stays, escaped too: alone it would free the bracket.
    .replace(/\\+\[?|\[/g, (m) => (m.endsWith('[') ? `${m.slice(0, -1)}${m.length % 2 ? '' : `\\${ADDED}`}\\[` : m))
    // A "---" or "===" line right under text would turn that text into a
    // heading (setext). Book text never means that: keep it a separator.
    .replace(/([^\n])\n([ \t]*(?:-{3,}|={3,})[ \t]*)$/gm, '$1\n\n$2');
}

// The text as it was before protectMarkdown()'s backslashes.
const unprotected = (s) => s.replace(/\\\uFDD0\\\[|\\\[/g, '[');

// Book text's numbers are the book's own: each item of a numbered list shows the number printed
// on its line, not one Markdown counts on from the first ("3." then "8." stays 3 and 8).
const printedNumbers = (marked) => ({
  renderer: {
    listitem(item) {
      const html = marked.Renderer.prototype.listitem.call(this, item);
      const n = /^\s*(\d{1,9})[.)]/.exec(item.raw);
      return n ? html.replace(/^<li>/, `<li value="${Number(n[1])}">`) : html;
    }
  }
});

// Quotes or lists one inside the other, on one line or by indent (two spaces a level): past this many
// the parser slows down, then fails, at a depth that depends on the browser. Neither a rule (- - -, also
// inside a quote or an item) nor a line that only starts far from the margin is nesting: an indent counts
// only where as many lines as it has levels start with a mark.
const MAX_NESTING = 100;
const MARKER = '(?:>|(?:[-*+]|\\d{1,9}[.)])(?=[ \\t]))';
const DEEP_LINE = new RegExp(`^(?!(?:[ \\t]*(?:>|\\d{1,9}[.)])){0,9}[ \\t]*(?:(?:-[ \\t]*)+|(?:\\*[ \\t]*)+)$)(?:[ \\t]*${MARKER}){${MAX_NESTING}}`, 'm');
const FAR_LINE = new RegExp(`^(?:[ \\t]*>)*[ \\t]{${2 * MAX_NESTING}}[ \\t]*${MARKER}`, 'm');
const MARKED_LINE = new RegExp(`^[ \\t]*${MARKER}`, 'gm');
const tooDeep = (text) => DEEP_LINE.test(text) || (FAR_LINE.test(text) && text.match(MARKED_LINE).length > MAX_NESTING) || emphasisDepth(text) > MAX_NESTING;

// How many emphasis marks (*, _, ~) stand one inside the other, in pairs (a run of them: one level for each two);
// a mark that never closes counts for nothing. A paragraph of more than MAX_MARKS is too much for the parser at any depth.
const MAX_MARKS = 5000;
function emphasisDepth(text) {
  let deepest = 0, open = [], waiting = {}, marks = 0;
  for (const { 0: mark, index } of text.matchAll(/\*+|_+|~+|\n[ \t]*\n/g)) {
    const kind = mark[0], after = text[index + mark.length] ?? ' ';
    if (kind === '\n') { open = []; waiting = {}; marks = 0; continue; }      // a new paragraph
    if (++marks > MAX_MARKS) return Infinity;
    const opens = /\S/.test(after), closes = /\S/.test(text[index - 1] ?? ' ');
    if (closes && waiting[kind] && (!opens || kind !== '_' || /[\p{P}\p{S}]/u.test(after))) {
      let last, inside = 0;
      do { last = open.pop(); waiting[last.kind]--; inside = Math.max(inside, last.inside + (last.kind === kind ? last.levels : 0)); } while (last.kind !== kind);
      deepest = Math.max(deepest, inside);
      if (open.length) open.at(-1).inside = Math.max(open.at(-1).inside, inside);
    } else if (opens) { open.push({ kind, inside: 0, levels: Math.ceil(mark.length / 2) }); waiting[kind] = (waiting[kind] ?? 0) + 1; }
  }
  return deepest;
}

// marked: the marked library (import * as marked from 'marked').
// format: 'ocr' | 'legacy' | 'plain', from parseBook.
function createRenderer(marked) {
  const mdStandard = new marked.Marked({ gfm: true, breaks: false, async: false });
  const mdOcr = new marked.Marked({ gfm: true, breaks: true, async: false });
  mdStandard.use(SAFE_RENDERER);
  mdOcr.use(SAFE_RENDERER);
  const mdLegacy = new marked.Marked({ gfm: true, breaks: false, async: false });
  mdLegacy.use(SAFE_RENDERER);
  for (const each of [mdStandard, mdOcr, mdLegacy]) each.use(WIDE_TABLES);
  mdOcr.use(printedNumbers(marked));
  mdLegacy.use(printedNumbers(marked));
  const md = (format) => (format === 'ocr' ? mdOcr : format === 'legacy' ? mdLegacy : mdStandard);
  const asWritten = (s) => escapeHtml(stripComments(s).trim()).replace(/\n/g, '<br>');
  const draw = (s, parse, plain) => {
    try {
      const text = protectMarkdown(s);
      return tooDeep(text) ? plain() : parse(text).replaceAll(ADDED, '');
    } catch (e) { console.error('book text not formatted:', e); return plain(); }
  };
  return {
    block: (format, s) => draw(s, (text) => md(format).parse(text), () => `<p>${asWritten(s)}</p>\n`),
    inline: (format, s) => draw(s, (text) => md(format).parseInline(text), () => asWritten(s))
  };
}

/* ================================================================
   Parsing the book into pages
   ================================================================ */
// [ص 12] · [ص12] · [ص أ] · [ص -] · [ص-] · [ص ?] · [ص؟] · [ج 2 ص 12] — at the start of a line. After
// «ص» comes a space, a digit, "-" or a question mark, so a bracketed word ([صحيح], [صلى الله عليه وسلم]) and [ص: 24] stay text.
const PAGE_MARKER_RE = /^[ \t]*\[(?:ج[ \t]*([^\s\]]+)[ \t]+)?ص(?=[^\S\n]|[-?؟0-9\u0660-\u0669\u06F0-\u06F9])[ \t]*([^\]\n]*?)[ \t]*\]/gm;

function hasVisibleContent(s) {
  return stripComments(s).trim().length > 0;
}

function makePage(kind, vol, label, mdText) {
  const lab = toWestern(label.trim());
  return {
    kind,
    vol: vol == null ? null : toWestern(String(vol).trim()),
    label: lab,
    num: /^\d+$/.test(lab) ? parseInt(lab, 10) : null,
    md: mdText
  };
}

// { format: 'ocr' | 'legacy' | 'plain', pages: [{ kind, vol, label, num, md }] }
function parseBook(raw) {
  const text = raw.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');

  const marks = [...text.matchAll(PAGE_MARKER_RE)];
  if (marks.length > 0) {
    const pages = [];
    const lead = text.slice(0, marks[0].index);
    if (hasVisibleContent(lead)) pages.push(makePage('front', null, '', lead));
    marks.forEach((m, i) => {
      const start = m.index + m[0].length;
      const end = i + 1 < marks.length ? marks[i + 1].index : text.length;
      const label = m[2].trim();
      pages.push(makePage(label === '?' || label === '؟' ? 'untranscribed' : 'page', m[1], label === '؟' ? '?' : label, text.slice(start, end)));
    });
    return { format: 'ocr', pages };
  }

  // Older Gemini tool format: ==Start pN== … ==End pN==
  const legacy = [...text.matchAll(/==Start\s+p(\d+)==([\s\S]*?)==End\s+p\1==/gi)];
  if (legacy.length > 0) {
    const pages = legacy.map((m) => makePage('page', null, m[1], m[2]));
    pages.sort((a, b) => a.num - b.num);
    return { format: 'legacy', pages };
  }

  return { format: 'plain', pages: [makePage('page', null, '', text)] };
}

/* ================================================================
   Footnotes: plain text below the page's last "---", numbers as printed.
   A note starts with "(n)" (or "n-"); other lines continue the note.
   ================================================================ */
const NOTE_START_RE = /^\((\d{1,3})\)\s*([\s\S]*)$|^(\d{1,3})\s*[-–]\s+([\s\S]*)$/;

function toWesternNoteLine(line) {
  // Only the leading marker; the note text stays as printed.
  return line.replace(/^\(([\u0660-\u0669\u06F0-\u06F9]{1,3})\)/, (m, d) => `(${toWestern(d)})`);
}

// The numbers of the footnote markers in a text: "(5)" glued to its word, a run of them
// ("كلمة(1)(2)") taken whole. A verse number has a space before it. (No lookbehind: Safari 15.)
function gluedMarkers(text) {
  const found = [];
  for (const run of text.matchAll(/[^\s(]((?:\(\d{1,3}\))+)/g)) {
    let at = run.index + 1;
    for (const m of run[1].matchAll(/\((\d{1,3})\)/g)) found.push({ index: at + m.index, length: m[0].length, n: m[1] });
  }
  return found;
}

// { body, notes: [{ n, md }] } — n is null for a note with no number.
function splitFootnotes(mdText) {
  const lines = stripComments(mdText).split('\n');
  let sep = -1;
  for (let i = lines.length - 1; i >= 0; i--) {
    if (/^[ \t]*-{3,}[ \t]*$/.test(lines[i])) { sep = i; break; }
  }
  if (sep < 0) return { body: mdText, notes: [] };

  const after = lines.slice(sep + 1).map((l) => toWesternNoteLine(l.trim())).filter(Boolean);
  if (!after.some((l) => NOTE_START_RE.test(l))) return { body: mdText, notes: [] };

  const notes = [];
  let cur = null;
  for (const line of after) {
    const m = NOTE_START_RE.exec(line);
    if (m) {
      cur = { n: m[1] || m[3], md: m[2] != null ? m[2] : m[4] };
      notes.push(cur);
    } else if (cur) {
      cur.md += ' ' + line;
    } else {
      cur = { n: null, md: line };
      notes.push(cur);
    }
  }

  // If several notes were joined on one line, split at " (n+1) " — only where note n+1 follows in
  // order: the text above cites (n+1), glued to its word, and no line of its own starts that note.
  // Otherwise the "(n+1)" is part of the note's text (an issue or chapter number).
  const body = lines.slice(0, sep).join('\n');
  const cited = new Set(gluedMarkers(toWestern(body)).map((m) => String(Number(m.n))));
  const own = new Set(notes.filter((x) => x.n != null).map((x) => String(Number(x.n))));
  const out = [];
  for (const note of notes) {
    let rest = note;
    for (;;) {
      out.push(rest);
      if (rest.n == null) break;
      const next = String(parseInt(rest.n, 10) + 1);
      if (own.has(next) || !cited.has(next)) break;
      const re = new RegExp(`\\s\\(${next}\\)\\s`);
      const m = re.exec(rest.md);
      if (!m) break;
      const tail = { n: next, md: rest.md.slice(m.index + m[0].length) };
      rest.md = rest.md.slice(0, m.index);
      rest = tail;
    }
  }

  return { body, notes: out };
}

export { escapeHtml, toWestern, stripComments, hasVisibleContent, createRenderer, parseBook, gluedMarkers, splitFootnotes };
