/* i360 CSE view — what the CSE page shows for a result: the source's name,
   the page label, the link to open, and the groups to list. No screen code
   here, so it can be tested in Node. An ES module (bundled into
   the CSE page). */
import { LIB_HOST } from './sites.js';
import { isLabel, labelKey, num, searchPage } from './cse-index.js';
import { CSE } from './locales.js';
import * as SearchCore from './search-core.js';
import { SURAH_NAMES, verseRef } from './quran-format.js';
import { dataIcon } from './components.js';
// The Reader on the same site as this page (i36o.web.app or the app's own copy).
// Always /md/index.html: inside the app, Capacitor's server answers /md/ with the app's
// home page (ARCHITECTURE.md §5).
const READER = '/md/index.html';
const RESULTS_PER_STEP = 20;

/* ---------------- Sources ---------------- */

// "archive:<item>/<file>" → { item, file }; null for other sources.
function archiveParts(id) {
  if (!id || !id.startsWith('archive:')) return null;
  const rest = id.slice('archive:'.length);
  const slash = rest.indexOf('/');
  if (slash < 0) return { item: rest, file: '' };
  return { item: rest.slice(0, slash), file: rest.slice(slash + 1) };
}

// How many files of each archive.org item are linked in Baserow
// (indexed or not), so a lone file shows its title only.
function itemFileCounts(catalog) {
  const counts = new Map();
  const ids = [...catalog.sources.map((s) => s.id), ...(catalog.unindexed || []).map((u) => u.id)];
  for (const id of new Set(ids)) {
    const a = archiveParts(id);
    if (a) counts.set(a.item, (counts.get(a.item) || 0) + 1);
  }
  return counts;
}

// A file name as a reader would write it: no "_djvu.txt" or extension,
// "_" and "-" as spaces.
function cleanFileName(file) {
  return file
    .replace(/_djvu\.txt$/i, '')
    .replace(/\.(pdf|txt|md|markdown|html?|epub|djvu)$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// { title, file }: file is set only when the item has more than one file.
function sourceName(source, counts) {
  const a = archiveParts(source.id);
  if (a) {
    const title = source.title || a.item;
    const file = (counts.get(a.item) || 0) > 1 && a.file ? cleanFileName(a.file) : null;
    return { title, file: file && file !== title ? file : null };
  }
  if (source.title) return { title: source.title, file: null };
  try {
    const u = new URL(source.url);
    return { title: decodeURIComponent(u.hostname + u.pathname).replace(/\/$/, ''), file: null };
  } catch { return { title: source.url, file: null }; }
}

/* ---------------- Pages ---------------- */

// "ص 804" (printed page), "ج 2 ص 804", "ص (804)" (position in the file,
// as the Reader shows it), or '' for a one-page source. lang 'en' (the Reader's
// citation of a left-to-right book): "p. 804", "vol. 2, p. 804", "p. (804)".
function pageLabel(hit, lang = 'ar') {
  const en = lang === 'en';
  const p = en ? 'p.' : 'ص';
  if (isLabel(hit.label)) {
    if (!hit.vol) return `${p} ${hit.label}`;
    return en ? `vol. ${hit.vol}, ${p} ${hit.label}` : `ج ${hit.vol} ${p} ${hit.label}`;
  }
  return hit.source.pageCount > 1 ? `${p} (${hit.local + 1})` : '';
}

// Characters a text fragment (#:~:text=) needs escaped.
const fragment = (s) => encodeURIComponent(s).replace(/-/g, '%2D').replace(/,/g, '%2C');

// The Reader at a page of a book, by its link (our copy is found from
// it): #p=<printed page> ("vol:page" in a multi-volume book), or #n=<position> — also for a printed
// number the volume has twice (the catalog's `repeats`), which would open the first of them.
function readerLink(link, hit) {
  const named = isLabel(hit.label) && !(hit.source.repeats || []).includes(labelKey(hit.vol, hit.label));
  const at = named ? `#p=${encodeURIComponent(hit.vol ? `${hit.vol}:${hit.label}` : hit.label)}` : `#n=${hit.local + 1}`;
  return `${READER}?file=${encodeURIComponent(link)}${at}`;
}

// Where a result opens. hitText: the matched text as written on the page.
// archive.org books and our own books: the Reader at that page (S5; the
// scan stays one tap away there). Articles: the original, at the match.
function resultLink(hit, query, hitText) {
  const s = hit.source;
  const a = archiveParts(s.id);
  if (a && s.type === 'djvu-txt') return readerLink((s.links && s.links[0]) || s.url, hit);
  let u;
  try { u = new URL(s.url); } catch { return s.url; }
  if (u.hostname === LIB_HOST && u.pathname.startsWith('/books/')) return readerLink(s.url, hit);
  if (s.type === 'pdf') return `${s.url.split('#')[0]}#page=${hit.local + 1}`;
  if (hitText && hitText.trim()) return `${s.url.split('#')[0]}#:~:text=${fragment(hitText.trim())}`;
  return s.url;
}

/* ---------------- Citations ----------------
   The Reader's «نسخ التوثيق»: a page named as the CSE names it (sourceName, pageLabel), so a
   citation and a search result always agree. */

// A catalog source's name as the CSE shows it: "title", or "title \ file" when its archive.org
// item holds several books. books: how many (LibCopy.itemBooks).
function bookName(source, books) {
  const a = archiveParts(source.id);
  const nm = sourceName(source, new Map(a ? [[a.item, books]] : []));
  return nm.file ? `${nm.title} \\ ${nm.file}` : nm.title;
}

// "<name>، ج 2 ص 804" ("<name>, vol. 2, p. 804" in English), then the page's public link on a new
// line when there is one; the name alone for a one-page source. hit: the page, as pageLabel takes
// it. digits: writes the page part's numbers as the reader shows them.
function citationText({ name, hit, lang = 'ar', link = null, digits = (s) => s }) {
  const page = pageLabel(hit, lang);
  const line = page ? `${name}${lang === 'en' ? ', ' : '، '}${digits(page)}` : name;
  return link ? `${line}\n${link}` : line;
}

/* ---------------- Groups ----------------
   The candidate pages, grouped as the app groups sciences: majors in ID
   order; inside a major, its units — one per ScienceIntermediate_Ar, plus
   one "direct" unit (name null) for rows without an intermediate — in ID
   order (an intermediate by its ID, the direct unit by its first minor's
   ID; IDs compared as numbers, as groupSciences() does). Each unit lists
   its candidate pages in order, source by source; the page confirms them
   a step at a time. A source used by several rows shows under each. */
function candidateGroups(searcher, gps) {
  const majors = new Map();
  for (const gp of gps) {
    const { source } = searcher.locate(gp);
    const rows = source.usedBy && source.usedBy.length ? source.usedBy : [{}];
    const seen = new Set();
    for (const u of rows) {
      const mk = u.majorId || '';
      const ik = u.intermediateId || '';
      if (!majors.has(mk)) majors.set(mk, { majorId: u.majorId, major: u.major || '—', units: new Map() });
      const M = majors.get(mk);
      if (!M.units.has(ik)) {
        M.units.set(ik, ik
          ? { name: u.intermediate || M.major, id: ik, order: num(ik), gps: [] }
          : { name: null, id: null, order: Infinity, gps: [] });
      }
      const U = M.units.get(ik);
      if (!ik) U.order = Math.min(U.order, num(u.minorId));
      if (seen.has(ik)) continue;   // the same unit twice for one page: list it once
      seen.add(ik);
      U.gps.push(gp);
    }
  }
  return [...majors.values()].sort((a, b) => num(a.majorId) - num(b.majorId)).map((M) => ({
    major: M.major,
    id: M.majorId || null,
    units: [...M.units.values()].sort((a, b) => a.order - b.order).map(({ name, id, gps: list }) => ({ name, id, gps: list }))
  }));
}

/* ---------------- The science filter ----------------
   The box under the search field: which sciences a search shows. The choice is a list of
   ScienceMajorId (as text), or null for all of them. */

// The sciences a search can show: every top-level science a catalog source is used by, in the
// app's order (IDs as numbers), each { id, name }.
function scienceList(catalog) {
  const seen = new Map();
  for (const s of (catalog && catalog.sources) || []) {
    for (const u of s.usedBy || []) {
      if (u.majorId == null || u.majorId === '') continue;
      const id = String(u.majorId);
      if (!seen.has(id)) seen.set(id, { id, name: u.major || '—' });
    }
  }
  return [...seen.values()].sort((a, b) => num(a.id) - num(b.id));
}

// A choice against the list: IDs it no longer has are dropped (a renumbered science); none left, or
// every science chosen, is null (all).
function pickSciences(ids, list) {
  if (!ids) return null;
  const known = new Set(list.map((s) => s.id));
  const kept = [...new Set(ids.map(String))].filter((id) => known.has(id));
  return kept.length === 0 || kept.length === list.length ? null : kept.sort((a, b) => num(a) - num(b));
}

// The closed box's words: «كل العلوم», the one science's name, «علمان», «3 علوم» (3–10) or
// «11 علمًا» (11 or more) — Arabic counting; the page writes the digits as its numerals.
function filterLabel(ids, list) {
  const words = CSE.ar;
  if (!ids) return words.allSciences;
  if (ids.length === 1) { const s = list.find((x) => x.id === ids[0]); return s ? s.name : words.allSciences; }
  return words.sciences(ids.length);
}

// The groups of the chosen sciences only (candidateGroups' majors); all of them when ids is null.
function keepSciences(majors, ids) {
  if (!ids) return majors;
  const chosen = new Set(ids);
  return majors.filter((M) => M.id != null && chosen.has(String(M.id)));
}

/* ---------------- Science icons ----------------
   A science's or group's icon, drawn from the catalog (its `icons`, written by the indexer:
   indexer/science-icons.js forCatalog) as the pages draw every Lucide icon. '' when it has none (or
   the catalog predates icons); `bad` (the badIcon, drawn) when Baserow names an icon Lucide doesn't
   have, as the app shows. Drawn by dataIcon() (src/components.js). */
function scienceIconSvg(icons, level, id, bad) {
  if (!icons || !icons[level] || id == null || !Object.hasOwn(icons[level], id)) return '';
  const key = icons[level][id];
  return (key && icons.drawings && dataIcon(key, icons.drawings[key])) || bad;
}

/* ---------------- Verse results ----------------
   The Quran's verses that match a search, above the books' results: tanzil's text (its «simple»,
   standard spelling with diacritics) searched with the books' rules — each verse fed to SearchCore
   as a page, as the searcher feeds a book's page. */

// The Quran's science (ScienceMajorId): its verses show when it is chosen, or all are.
const QURAN_SCIENCE = '1';
const showVerses = (sciences) => !sciences || sciences.includes(QURAN_SCIENCE);

// The verses as SearchCore pages, each knowing its place (built once per «مطابقة التشكيل» setting).
function versePages(verses, exact) {
  return verses.map((v, i) => Object.assign(searchPage([String(v).trim()], exact), { verse: i }));
}

// The matching verses, in the Quran's order: [{ index, sura, aya, count, snippet }].
function verseHits(pages, raw, { exact = false, word = false, snippetChars = 60 } = {}) {
  const q = SearchCore.normalizeQuery(raw, exact);
  const byVerse = new Map();
  for (const m of SearchCore.findMatches(pages, q, { word })) {
    const h = byVerse.get(m.page.verse);
    if (h) h.count++;
    else byVerse.set(m.page.verse, { index: m.page.verse, ...verseRef(m.page.verse), count: 1, snippet: SearchCore.snippet(m, snippetChars) });
  }
  return [...byVerse.values()];
}

// The verses go inside the Quran's science, as its first source («المصحف»): marked `verses` on its
// group (candidateGroups' majors), which is added — named as the filter names it, in its place by
// ID — when only verses matched.
function withVerses(majors, hasVerses, list) {
  if (!hasVerses) return majors;
  if (majors.some((M) => String(M.id) === QURAN_SCIENCE)) return majors.map((M) => (String(M.id) === QURAN_SCIENCE ? { ...M, verses: true } : M));
  const s = list.find((x) => x.id === QURAN_SCIENCE);
  return [...majors, { major: s ? s.name : CSE.ar.quran, id: QURAN_SCIENCE, units: [], verses: true }].sort((a, b) => num(a.id) - num(b.id));
}

// A verse as Daily Reflection names one: «سورة البقرة (2:255)».
const verseWhere = (h) => CSE.ar.verseWhere(SURAH_NAMES[h.sura - 1], h.sura, h.aya);

/* ---------------- Address ----------------
   ?q=…&exact=1&word=1&s=1,3 — a search that can be shared (s: the chosen sciences, by
   ScienceMajorId; none for all). ?data=… (another
   data address) is honoured only when the page runs on this computer over
   plain http (a test server) — not inside the app, whose own address is
   https://localhost on Android. */
function readAddress(search, hostname, protocol) {
  const p = new URLSearchParams(search);
  const local = protocol === 'http:' && (hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]');
  let data = null;
  if (local && p.get('data')) {
    try {
      const u = new URL(p.get('data'));
      if (u.protocol === 'http:' || u.protocol === 'https:') data = u.href.replace(/\/?$/, '/');
    } catch { data = null; }
  }
  const s = (p.get('s') || '').split(',').map((x) => x.trim()).filter(Boolean);
  return { q: p.get('q') || '', exact: p.get('exact') === '1', word: p.get('word') === '1', sciences: s.length ? s : null, data };
}

function writeAddress({ q, exact, word, sciences = null, data }) {
  const p = new URLSearchParams();
  if (q) p.set('q', q);
  if (q && exact) p.set('exact', '1');
  if (q && word) p.set('word', '1');
  if (q && sciences && sciences.length) p.set('s', sciences.join(','));
  if (data) p.set('data', data);
  const s = p.toString();
  return s ? `?${s}` : '';
}

export { LIB_HOST, READER, RESULTS_PER_STEP, itemFileCounts, cleanFileName, sourceName, pageLabel, resultLink, bookName, citationText, candidateGroups, scienceList, pickSciences, filterLabel, keepSciences, QURAN_SCIENCE, showVerses, versePages, verseHits, verseWhere, withVerses, scienceIconSvg, readAddress, writeAddress };
