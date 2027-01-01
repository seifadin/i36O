// i360 CSE — turning each kind of source into pages: [{ label, vol, paras }].
// A paragraph is a string; "\n" inside it is a printed line break.
//
// Book files (.md, _ocr.md) are read with src/book-format.js and rendered
// with the Reader's own Markdown rules, then cut into paragraphs the way the
// Reader's search does (one paragraph per text block, <br> as a line break),
// so the index holds exactly the text the Reader shows.
import * as marked from 'marked';
import { decodeHTML } from 'entities';
import zlib from 'node:zlib';
import * as BookFormat from '../src/book-format.js';
import { APP_ORIGIN } from '../src/sites.js';

// How the indexer names itself to the sites it reads: plainly to APIs, browser-like to page
// servers (some refuse a request that doesn't look like a browser's).
const USER_AGENT = `i360-cse-indexer/1.0 (+${APP_ORIGIN}/)`;
const BROWSER_LIKE_AGENT = `Mozilla/5.0 (compatible; i360-cse-indexer/1.0; +${APP_ORIGIN}/)`;

const renderer = BookFormat.createRenderer(marked);

/* ---------------- HTML → paragraphs (no DOM in Node) ---------------- */

// The Reader's text blocks (BLOCK_SEL) plus the usual web-page blocks.
const BLOCKS = new Set(['p', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'td', 'th', 'pre',
  'div', 'blockquote', 'dd', 'dt', 'caption', 'figcaption', 'section', 'article', 'header', 'footer', 'main', 'aside', 'nav', 'table', 'tr', 'ul', 'ol', 'dl', 'body']);
const SKIP = new Set(['script', 'style', 'noscript', 'template', 'head', 'svg', 'math', 'button', 'select', 'textarea']);
const VOID = new Set(['br', 'img', 'hr', 'input', 'meta', 'link', 'wbr', 'area', 'base', 'col', 'embed', 'source', 'track', 'param']);

// Character references as a browser reads them; &shy; (a soft hyphen) is left out.
const decodeEntities = (s) => decodeHTML(s.replace(/&shy;/g, ''));

// A tag's name and attributes, then its end. A value is read one way only (quoted, or else bare):
// two ways double the work for every attribute of a broken tag, without end.
const TAG_START = /<\/?([a-zA-Z][\w:-]*)((?:\s+[^\s=>/]+(?:\s*=\s*(?:"[^"]*"(?=[\s/>])|'[^']*'(?=[\s/>])|(?!"[^"]*"[\s/>]|'[^']*'[\s/>])[^\s>]+))?)*)/y;
const TAG = new RegExp(`${TAG_START.source}\\s*(\\/?)>`, 'y');

// skipClass: elements whose class list contains one of these are left out
// with everything inside them (e.g. Wikipedia's "edit" links).
function htmlToParas(html, { skipClass = [] } = {}) {
  const paras = [];
  const stack = [];        // open elements: { tag, block: the id of the text block it is in, skip }
  const opened = new Map(); // how many of each tag are open
  let nextId = 1;
  let cur = null;          // { block id, text }
  const blockId = () => stack.at(-1)?.block ?? 0;
  const skipping = () => stack.at(-1)?.skip ?? false;
  const flush = () => { if (cur && cur.text.trim()) paras.push(cur.text.replace(/[ \t]*\n[ \t]*/g, '\n').trim()); cur = null; };
  const addText = (t) => {
    const id = blockId();
    if (!cur || cur.id !== id) { flush(); cur = { id, text: '' }; }
    cur.text += t;
  };

  const lower = html.replace(/[A-Z]+/g, (s) => s.toLowerCase()); // not "İ", which becomes two characters
  const gone = new Set();  // ends not found from some place on: none is further on either
  const after = (end, from) => {
    const i = gone.has(end) ? -1 : lower.indexOf(end, from);
    if (i < 0) gone.add(end);
    return i < 0 ? -1 : i + end.length;
  };
  // Where the comment, CDATA section or doctype that starts at i ends; -1: none does.
  const aside = (i) => (lower.startsWith('<!--', i) ? after('-->', i + 4) : lower.startsWith('<![cdata[', i) ? after(']]>', i + 9) : lower.startsWith('<!doctype', i) ? after('>', i + 9) : -1);

  let last = 0;
  for (let i = html.indexOf('<'), next; i >= 0; i = html.indexOf('<', next)) {
    TAG.lastIndex = TAG_START.lastIndex = i;
    const m = TAG.exec(html), end = m ? TAG.lastIndex : aside(i);
    // A tag that never ends is text, up to the last "<" it was read past; an earlier one is inside an attribute.
    next = end >= 0 ? end : TAG_START.test(html) ? Math.max(i + 1, html.lastIndexOf('<', TAG_START.lastIndex - 1)) : i + 1;
    if (end < 0) continue;
    if (i > last && !skipping()) {
      // Whitespace in HTML text collapses; line breaks come only from <br>.
      const t = decodeEntities(html.slice(last, i).replace(/\s+/g, ' '));
      if (t.trim() || (cur && t)) addText(t);
    }
    last = end;
    if (!m) continue;                         // comment, CDATA, doctype
    const tag = m[1].toLowerCase();
    const closing = m[0][1] === '/';
    if (closing) {
      while (opened.get(tag)) {
        const el = stack.pop();
        opened.set(el.tag, opened.get(el.tag) - 1);
        if (el.tag === tag) break;
      }
      continue;
    }
    if (tag === 'br') { if (!skipping()) addText('\n'); continue; }
    if (VOID.has(tag) || m[3] === '/') continue;
    const cls = /\bclass\s*=\s*("([^"]*)"|'([^']*)')/i.exec(m[2] || '');
    const classes = cls ? (cls[2] || cls[3] || '').split(/\s+/) : [];
    stack.push({ tag, block: BLOCKS.has(tag) ? nextId++ : blockId(), skip: skipping() || SKIP.has(tag) || classes.some((c) => skipClass.includes(c)) });
    opened.set(tag, (opened.get(tag) ?? 0) + 1);
    if (SKIP.has(tag)) {
      // Raw-text elements: jump to their end tag.
      const close = after(`</${tag}`, last);
      next = last = close < 0 ? html.length : close - tag.length - 2;
    }
  }
  if (last < html.length && !skipping()) {
    const t = decodeEntities(html.slice(last).replace(/\s+/g, ' '));
    if (t.trim()) addText(t);
  }
  flush();
  return paras;
}

/* ---------------- Book files (.md, _ocr.md) ---------------- */

// The text the Reader shows for each page: the rendered body, then each
// footnote as "(n)" + its text (the Reader's note block).
function bookPages(raw) {
  const { format, pages } = BookFormat.parseBook(raw);
  return pages.map((p) => {
    const { body, notes } = format === 'plain' ? { body: p.md, notes: [] } : BookFormat.splitFootnotes(p.md);
    const paras = BookFormat.hasVisibleContent(body) ? htmlToParas(renderer.block(format, body)) : [];
    for (const note of notes) {
      const text = htmlToParas(`<div>${renderer.inline(format, note.md)}</div>`).join('\n');
      paras.push((note.n != null ? `(${note.n})` : '') + text);
    }
    return { label: format === 'plain' ? '' : p.label, vol: p.vol, kind: p.kind, paras };
  });
}

/* ---------------- Wikipedia, Wikisource (MediaWiki API) ---------------- */

// The article as one page, from the API's plain-text extract (clean text,
// no navigation boxes or edit links). "== Heading ==" lines lose their
// marks; every line is a paragraph. If a site has no plain-text extract,
// the rendered HTML is used, without edit links, references and the like.
async function wikimediaPages(fetchFn, src) {
  const api = `https://${src.lang}.${src.project}.org/w/api.php?format=json&formatversion=2&redirects=1`;
  const get = async (q) => {
    const res = await fetchFn(`${api}&${q}`, { headers: { 'User-Agent': USER_AGENT } });
    if (!res.ok) throw new Error(`${src.project} API HTTP ${res.status}`);
    return res.json();
  };
  const data = await get(`action=query&prop=extracts|info&explaintext=1&titles=${encodeURIComponent(src.title)}`);
  const page = data.query && data.query.pages && data.query.pages[0];
  if (!page || page.missing || page.invalid) throw new Error(`page not found on ${src.project}`);
  const fingerprint = page.lastrevid ? `rev:${page.lastrevid}` : null;
  let paras;
  if (typeof page.extract === 'string' && page.extract.trim()) {
    paras = page.extract.split('\n')
      .map((l) => l.replace(/^=+\s*(.*?)\s*=+$/, '$1').trim())
      .filter(Boolean);
  } else {
    const parsed = await get(`action=parse&prop=text&page=${encodeURIComponent(src.title)}`);
    if (!parsed.parse) throw new Error(`${src.project} API: ${parsed.error ? parsed.error.info : 'no page'}`);
    paras = htmlToParas(parsed.parse.text, { skipClass: ['mw-editsection', 'reference', 'toc', 'mw-references-wrap', 'navbox', 'noprint', 'mw-empty-elt'] });
  }
  return { pages: [{ label: '', vol: null, paras }], fingerprint, title: page.title };
}

/* ---------------- Google-translated Wikipedia links ----------------
   A link like en-wikipedia-org.translate.goog/wiki/Muslim_world?_x_tr_tl=ar
   is a Wikipedia article translated by Google in the browser, so a download
   gets the untranslated text. Instead, Wikipedia's own article in the
   target language (Arabic) is indexed: the source wiki is asked for its
   language link, then that article is read like any Wikipedia page. */

// { lang, project, title, target } for a translated Wikimedia link, else null.
function translatedWiki(url) {
  let u;
  try { u = new URL(url); } catch { return null; }
  const m = /^(.+)-(wikipedia|wikisource)-org\.translate\.goog$/i.exec(u.hostname);
  if (!m) return null;
  const parts = u.pathname.split('/').filter(Boolean);
  if (parts[0] !== 'wiki' || parts.length < 2) return null;
  return {
    lang: m[1].replace(/--/g, '-').replace(/\.m$/, ''),   // Google writes "-" in a host as "--"
    project: m[2].toLowerCase(),
    title: decodeURIComponent(parts.slice(1).join('/')).replace(/_/g, ' '),
    target: (u.searchParams.get('_x_tr_tl') || 'ar').split('-')[0]
  };
}

async function translatedWikiPages(fetchFn, src) {
  const t = translatedWiki(src.fetchUrl);
  const api = `https://${t.lang}.${t.project}.org/w/api.php?format=json&formatversion=2&redirects=1&action=query&prop=langlinks&lllang=${encodeURIComponent(t.target)}&titles=${encodeURIComponent(t.title)}`;
  const res = await fetchFn(api, { headers: { 'User-Agent': USER_AGENT } });
  if (!res.ok) throw new Error(`${t.project} API HTTP ${res.status}`);
  const data = await res.json();
  const page = data.query && data.query.pages && data.query.pages[0];
  if (!page || page.missing || page.invalid) throw new Error(`page not found on ${t.lang}.${t.project}.org`);
  const link = (page.langlinks || []).find((l) => l.lang === t.target);
  if (!link) throw new Error(`«${page.title}» has no ${t.target} version on ${t.project}; not indexed`);
  const got = await wikimediaPages(fetchFn, { lang: t.target, project: t.project, title: link.title });
  // Results link to the article the text comes from; Baserow's link is kept as listed.
  return { ...got, url: `https://${t.target}.${t.project}.org/wiki/${encodeURIComponent(got.title.replace(/ /g, '_'))}` };
}

/* ---------------- archive.org books ----------------
   archive.org keeps, beside each scan's _djvu.txt, the same text as
   _hocr_searchtext.txt.gz (one paragraph per line) with
   _hocr_pageindex.json.gz ([start, end, …] of every page in that text) and
   _page_numbers.json (the printed number of every page). That gives real
   pages with their printed numbers. Older scans without them are split
   into pages from _djvu.xml. Each item is stored on two servers (d1, d2):
   when a download fails, the other copy is tried. */

async function archiveMetadata(fetchFn, item) {
  const res = await fetchFn(`https://archive.org/metadata/${encodeURIComponent(item)}`, {});
  if (!res.ok) throw new Error(`archive.org metadata HTTP ${res.status}`);
  const meta = await res.json();
  if (!meta || !meta.metadata) throw new Error('archive.org item not found');
  return meta;
}

// Downloads one file of an item: archive.org first, then each storage server directly.
async function archiveFile(fetchFn, meta, item, name) {
  const path = name.split('/').map(encodeURIComponent).join('/');
  const urls = [`https://archive.org/download/${encodeURIComponent(item)}/${path}`];
  for (const host of [meta.d1, meta.d2, meta.server]) {
    if (host && meta.dir) {
      const u = `https://${host}${meta.dir}/${path}`;
      if (!urls.includes(u)) urls.push(u);
    }
  }
  const errors = [];
  for (const url of urls) {
    try {
      const res = await fetchFn(url, {});
      if (res.ok) return Buffer.from(await res.arrayBuffer());
      errors.push(`${new URL(url).host}: HTTP ${res.status}`);
    } catch (err) {
      const c = err && err.cause;
      errors.push(`${new URL(url).host}: ${c ? (c.code || c.message) : err.message}`);
    }
  }
  throw new Error(`${name} not downloaded (${errors.join('; ')})`);
}

// Printed page numbers, if the item has them for exactly these pages.
function pageLabels(pageNumbers, count) {
  const list = pageNumbers && Array.isArray(pageNumbers.pages) ? pageNumbers.pages : null;
  if (!list || list.length !== count) return null;
  return list.map((p) => (p && p.pageNumber != null ? BookFormat.toWestern(String(p.pageNumber).trim()) : ''));
}

// _djvu.xml → pages: one per OBJECT, a paragraph per PARAGRAPH, its lines
// joined by spaces (as in _hocr_searchtext).
function djvuXmlPages(xml) {
  const pages = [];
  for (const obj of xml.split(/<OBJECT\b/).slice(1)) {
    const body = obj.slice(0, obj.indexOf('</OBJECT>') >= 0 ? obj.indexOf('</OBJECT>') : obj.length);
    const paras = [];
    for (const par of body.split(/<PARAGRAPH\b/).slice(1)) {
      const lines = [];
      for (const line of par.split(/<LINE\b/).slice(1)) {
        const words = [...line.matchAll(/<WORD\b[^>]*>([\s\S]*?)<\/WORD>/g)].map((m) => decodeEntities(m[1]).trim()).filter(Boolean);
        if (words.length) lines.push(words.join(' '));
      }
      if (lines.length) paras.push(lines.join(' '));
    }
    pages.push(paras);
  }
  return pages;
}

// The change fingerprint of an archive.org file, from the item's metadata
// alone (no request to the storage server, which may be slow or down).
async function archiveFingerprint(fetchFn, src) {
  const meta = await archiveMetadata(fetchFn, src.item);
  const f = (Array.isArray(meta.files) ? meta.files : []).find((x) => x.name === src.file);
  if (!f) throw new Error(`file not in the item: ${src.file}`);
  return f.md5 ? `md5:${f.md5}` : (f.mtime ? `mtime:${f.mtime}` : null);
}

async function archivePages(fetchFn, src) {
  const meta = await archiveMetadata(fetchFn, src.item);
  const files = Array.isArray(meta.files) ? meta.files : [];
  const has = (name) => files.some((f) => f.name === name);
  const main = files.find((f) => f.name === src.file);
  if (!main) throw new Error(`file not in the item: ${src.file}`);
  const base = src.file.replace(/(_djvu\.txt|\.txt)$/i, '');
  const fingerprint = main.md5 ? `md5:${main.md5}` : (main.mtime ? `mtime:${main.mtime}` : null);
  const title = meta.metadata.title ? String(Array.isArray(meta.metadata.title) ? meta.metadata.title[0] : meta.metadata.title) : null;
  const get = (name) => archiveFile(fetchFn, meta, src.item, name);
  const pageNumbers = has(`${base}_page_numbers.json`) ? JSON.parse((await get(`${base}_page_numbers.json`)).toString('utf8')) : null;

  if (has(`${base}_hocr_searchtext.txt.gz`) && has(`${base}_hocr_pageindex.json.gz`)) {
    const text = zlib.gunzipSync(await get(`${base}_hocr_searchtext.txt.gz`)).toString('utf8');
    const index = JSON.parse(zlib.gunzipSync(await get(`${base}_hocr_pageindex.json.gz`)).toString('utf8'));
    const labels = pageLabels(pageNumbers, index.length);
    const pages = index.map((e, i) => ({
      label: labels ? labels[i] : '',
      vol: null,
      paras: text.slice(e[0], e[1]).split('\n').map((l) => l.trim()).filter(Boolean)
    }));
    return { pages, fingerprint, title, method: 'searchtext', labels: !!labels };
  }

  if (has(`${base}_djvu.xml`)) {
    const perPage = djvuXmlPages((await get(`${base}_djvu.xml`)).toString('utf8'));
    const labels = pageLabels(pageNumbers, perPage.length);
    return { pages: perPage.map((paras, i) => ({ label: labels ? labels[i] : '', vol: null, paras })), fingerprint, title, method: 'djvu.xml', labels: !!labels };
  }

  // Last resort: the text as one page, a paragraph per blank-line block.
  const raw = (await get(src.file)).toString('utf8');
  const paras = raw.split(/\n\s*\n/).map((p) => p.replace(/\s*\n\s*/g, ' ').trim()).filter(Boolean);
  return { pages: [{ label: '', vol: null, paras }], fingerprint, title, method: 'djvu.txt', labels: false };
}

/* ---------------- Any other web page ---------------- */

// Google's translation links (*.translate.goog) are translated in the
// browser by JavaScript: a download gets the untranslated page. Wikipedia
// and Wikisource ones are handled above (translatedWikiPages); others are refused.
const TRANSLATED_IN_BROWSER = /\.translate\.goog$/i;

async function webPages(fetchFn, src) {
  if (TRANSLATED_IN_BROWSER.test(new URL(src.fetchUrl).hostname)) {
    throw new Error('Google translates this page in the browser; a download gets the untranslated text (not indexed until decided)');
  }
  const res = await fetchFn(src.fetchUrl, { headers: { 'User-Agent': BROWSER_LIKE_AGENT } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const html = await res.text();
  const title = (/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html) || [])[1];
  const body = (/<body[\s\S]*<\/body>/i.exec(html) || [html])[0];
  return { pages: [{ label: '', vol: null, paras: htmlToParas(body) }], title: title ? decodeEntities(title.trim()) : null, fingerprint: res.headers.get('etag') ? `etag:${res.headers.get('etag')}` : null };
}

export { htmlToParas, bookPages, wikimediaPages, webPages, archivePages, archiveFingerprint, pageLabels, translatedWiki, translatedWikiPages };
