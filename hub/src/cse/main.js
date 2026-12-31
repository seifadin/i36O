// The i360 CSE page's script (src/cse.src.html), bundled into the page by scripts/build.js
// with the shared files it imports.
import * as i360Theme from '../../theme/site/theme-loader.js';
import * as SearchCore from '../search-core.js';
import * as CseIndex from '../cse-index.js';
import * as CseView from '../cse-view.js';
import { fetchWithTimeout } from '../net.js';
import { LIB } from '../sites.js';
import { $, IN_APP, el, fromMarkup, setChecked, setChipOn, setLabel, setPressed, setStatus, setupClose, wireMenu, wireSettingsButtons } from '../page-chrome.js';
import { CLASS, box as componentBox, button, disclosure, listItem, resultRow, statusLine } from '../components.js';
import * as ICON from 'i360:icons';
import { CSE as LOCALES } from '../locales.js';
import { numericDate } from '../dates.js';
import { MANIFEST_PATH, VERSES } from '../quran-format.js';
import { exegesisRows, findExegesisUrl } from '../exegesis.js';
import { APP_KEYS, createStore } from '../storage.js';

const DEFAULT_DATA = LIB;   // src/sites.js
const BRAND = '\u2066i360\u200Eإ\u2069';   // kept "i360إ" in Arabic text (left-to-right isolate)
const CONFIRM_BATCH = 8;   // candidate pages checked at once
const FIRST_VERSES = 3;   // verse results shown before «المزيد»
const QURAN_TIMEOUT_MS = 30000;   // a whole Quran file, on a slow phone network

const form = $('search-form'), input = $('q');
const btnExact = $('opt-exact'), btnWord = $('opt-word');
const btnNumerals = $('btn-numerals'), btnTheme = $('btn-theme');
const statusEl = $('status'), resultsEl = $('results'), aboutEl = $('about');
const barEl = $('bar-btns');
const btnSci = $('btn-sciences'), sciList = $('sci-list'), sciAll = $('sci-all'), sciRows = $('sci-rows');
const sciHint = $('sci-hint'), sciOk = $('sci-ok'), sciCancel = $('sci-cancel');

const T = LOCALES.ar;

const state = {
  numerals: 'western',
  exact: false,
  word: false,
  dataBase: DEFAULT_DATA,
  catalog: null,
  counts: null,
  searcher: null,
  scienceList: [],   // the sciences a search can show (CseView.scienceList), once the catalog is in
  sciences: null,    // the chosen ones (ScienceMajorId), or null for all
  run: 0          // the current search; older ones stop when it changes
};

/* ---------------- Numerals ---------------- */
// The shared i360 choice: 'western' 0123 | 'arabic' ٠١٢٣ | 'persian' ۰۱۲۳ (display only).
const fmt = (s) => i360Theme.toNumerals(s, state.numerals);
const fmtNum = (n) => fmt(Number(n).toLocaleString('en-US'));

// Re-draws every number on the page in the chosen numerals (the buttons redraw themselves:
// wireSettingsButtons, below).
function applyNumerals() {
  // The page and the header's name; not what the visitor typed.
  for (const root of [document.querySelector(`.${CLASS.title}`), document.querySelector('main')]) {
    i360Theme.convertNumerals(root, { skip: 'form', numerals: state.numerals });
  }
}

// A small outlined button (retry, more).
function smallButton(cls, text, onClick) {
  const b = fromMarkup(button({ class: cls, text, small: true }));
  b.addEventListener('click', onClick);
  return b;
}

/* ---------------- Status line ---------------- */
// Its look and behaviour: the shared status line (statusLine(), setStatus() in page-chrome.js).
function showStatus(text, { error = false, retry = null } = {}) {
  setStatus(statusEl, { text: text ? fmt(text) : '', error, retry: retry && { label: T.retry, onClick: retry } });
}

/* ---------------- Data ---------------- */
class BuildGone extends Error {}

async function fetchData(path, kind) {
  const fresh = path === 'latest.json' || path === MANIFEST_PATH;   // the files that name the others
  const options = fresh ? { cache: 'no-cache' } : {};
  const read = (res) => {
    if (res.status === 404 && path.startsWith('b/')) throw new BuildGone(path);
    if (!res.ok) throw new Error(`HTTP ${res.status} ${path}`);
    return kind === 'bin' ? res.arrayBuffer() : res.json();
  };
  // For the Quran's files the limit covers reading them too, so a stalled one ends in an error. For
  // the index it covers waiting for the answer only (src/net.js), not reading a big part of it.
  if (path.startsWith('quran/')) return fetchWithTimeout(state.dataBase + path, { ...options, timeout: QURAN_TIMEOUT_MS }, read);
  return read(await fetchWithTimeout(state.dataBase + path, options));
}

// Reads latest.json and, if the build changed, its catalog. Returns true when a new catalog was
// loaded. Callers that ask while it is being read (several open groups) share the one reading.
let catalogLoad = null;
function loadCatalog() {
  if (!catalogLoad) catalogLoad = readCatalog().finally(() => { catalogLoad = null; });
  return catalogLoad;
}

async function readCatalog() {
  const { buildId } = await fetchData('latest.json');
  if (state.catalog && state.catalog.buildId === buildId) return false;
  const catalog = await fetchData(`b/${buildId}/catalog.json`);
  state.catalog = catalog;
  state.counts = CseView.itemFileCounts(catalog);
  setupSciences();
  aboutEl.textContent = fmt(T.about(fmtNum(catalog.sources.length), fmtNum(catalog.pageCount), buildDate(catalog.builtAt)));
  return true;
}

// The build's date as year-month-day (2026-10-16), on this device's calendar day (dates.js keeps
// its order in Arabic text, with any digits).
function buildDate(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return numericDate(d.getFullYear(), d.getMonth() + 1, d.getDate());
}

/* ---------------- The science filter ----------------
   The chip under the search box opens the list of sciences. Ticks wait in the list until «موافق»
   applies them (and reruns the search on screen, as the two options do); «إلغاء», a tap outside, Esc
   or Back leave the applied choice as it was — the list is ticked afresh from it each time it opens. */
const TICKS = { off: ICON.tickOff, on: ICON.tickOn, mixed: ICON.tickMixed };
const sciRowsTicked = () => [...sciRows.children].filter((r) => r.getAttribute('aria-checked') === 'true');

function setupSciences() {
  state.scienceList = CseView.scienceList(state.catalog);
  state.sciences = CseView.pickSciences(state.sciences, state.scienceList);
  sciRows.textContent = '';
  for (const s of state.scienceList) {
    const icon = CseView.scienceIconSvg(state.catalog.icons, 'major', s.id, ICON.badIcon);
    const row = fromMarkup(listItem({ check: true, ticks: TICKS, icon: icon || undefined, text: s.name, 'data-id': s.id }));
    row.addEventListener('click', () => { setChecked(row, row.getAttribute('aria-checked') !== 'true'); syncSciAll(); });
    sciRows.append(row);
  }
  btnSci.disabled = state.scienceList.length === 0;
  showSciences();
}

// The closed chip: its words (CseView.filterLabel) and, while it narrows the search, the pressed look.
function showSciences() {
  btnSci.querySelector(`.${CLASS.chipLabel}`).textContent = fmt(CseView.filterLabel(state.sciences, state.scienceList));
  setChipOn(btnSci, !!state.sciences);
}

// «الكل» follows the rows: ticked, a dash (some) or empty; «موافق» needs at least one.
function syncSciAll() {
  const n = sciRowsTicked().length, all = sciRows.children.length;
  setChecked(sciAll, n === all ? true : n === 0 ? false : 'mixed');
  sciOk.disabled = n === 0;
  sciHint.hidden = n > 0;
}

function tickFromChoice() {
  const chosen = state.sciences && new Set(state.sciences);
  for (const r of sciRows.children) setChecked(r, !chosen || chosen.has(r.dataset.id));
  syncSciAll();
}

// The open list is no taller than the room below its top (a phone turned sideways), down to the
// style's floor: its max-height reads where that top is. Where the floor is more than that room, the
// page scrolls, at once, just far enough to show the list's end with its buttons; a list taller
// than the window shows from its start.
function fitSciList() {
  sciList.style.setProperty('--sci-top', `${Math.max(0, sciList.getBoundingClientRect().top)}px`);
  // A frame later: after the focus has gone into the list, which would scroll on its own.
  requestAnimationFrame(() => {
    if (sciList.hidden) return;
    const scroller = $('scroller');
    const list = sciList.getBoundingClientRect(), view = scroller.getBoundingClientRect();
    const toEnd = list.bottom - view.bottom;
    if (toEnd > 0) scroller.scrollTop += list.height > window.innerHeight ? Math.min(toEnd, list.top - view.top) : toEnd;
  });
}
window.addEventListener('resize', () => { if (!sciList.hidden) fitSciList(); });
const sciMenu = wireMenu(btnSci, sciList, { focus: () => sciAll, onToggle: (open) => { if (open) { tickFromChoice(); fitSciList(); } } });
// «الكل»: with a dash or empty it ticks every science; ticked, it unticks them all.
sciAll.addEventListener('click', () => {
  const on = sciAll.getAttribute('aria-checked') !== 'true';
  for (const r of sciRows.children) setChecked(r, on);
  syncSciAll();
});
sciOk.addEventListener('click', () => {
  state.sciences = CseView.pickSciences(sciRowsTicked().map((r) => r.dataset.id), state.scienceList);
  sciMenu.close(true);
  showSciences();
  if (input.value.trim()) search(input.value);
});
sciCancel.addEventListener('click', () => sciMenu.close(true));
// Keys in the list: the arrows move between «الكل» and the sciences, Space ticks (a row is a
// button), Enter is «موافق»; Esc (wireMenu) is «إلغاء».
sciList.addEventListener('keydown', (e) => {
  const rows = [sciAll, ...sciRows.children];
  const i = rows.indexOf(document.activeElement);
  if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && i !== -1) {
    e.preventDefault();
    rows[(i + (e.key === 'ArrowDown' ? 1 : rows.length - 1)) % rows.length].focus();
  } else if (e.key === 'Enter' && i !== -1) {
    e.preventDefault();
    if (!sciOk.disabled) sciOk.click();
  }
});

/* ---------------- The Quran's verses ----------------
   tanzil's «simple» text, from lib, once per visit: its file is named by its contents and cached for a
   year, so a device downloads it again only when tanzil changes it (the manifest, read fresh, names
   the file). Searched only when the Quran's science is chosen (or all are). */
const quran = { manifest: null, verses: null, pages: new Map(), rows: null };
const appStore = createStore();   // the app's own values (no prefix): this page shares its storage

async function quranManifest() {
  if (!quran.manifest) quran.manifest = await fetchData(MANIFEST_PATH);
  return quran.manifest;
}

async function verseMatches(q) {
  if (!quran.verses) {
    try {
      const m = await quranManifest();
      const entry = m.tanzil && m.tanzil.texts && m.tanzil.texts.simple;
      if (!entry) throw new Error('lib manifest: no «simple» text');
      const { verses } = await fetchData(entry.file);
      if (!Array.isArray(verses) || verses.length !== VERSES) throw new Error(`lib ${entry.file}: not ${VERSES} verses`);
      quran.verses = verses;
    } catch (err) {
      quran.manifest = null;   // a retry reads it again: the file it named may be gone
      throw err;
    }
  }
  if (!quran.pages.has(state.exact)) quran.pages.set(state.exact, CseView.versePages(quran.verses, state.exact));
  return CseView.verseHits(quran.pages.get(state.exact), q, { exact: state.exact, word: state.word });
}

// Where a verse opens: its exegesis (src/exegesis.js), as the app's search bar and the quran page
// find it. The index: the app's saved copy (dataCache.tsx keeps it, refreshed with i360dbc's
// Revision), else lib's — read as soon as verses are shown, so a tap can open its new tab at once.
let exegesisLoad = null;
function exegesisIndex() {
  if (quran.rows) return Promise.resolve(quran.rows);
  if (!exegesisLoad) {
    exegesisLoad = (async () => {
      const saved = appStore.get(APP_KEYS.cacheQuran, null);
      let rows = Array.isArray(saved) ? exegesisRows(saved) : [];
      if (!rows.length) {
        const m = await quranManifest();
        if (!m.exegesis) throw new Error('lib manifest: no exegesis index');
        const data = await fetchData(m.exegesis.file);
        if (!data || !Array.isArray(data.rows)) throw new Error(`lib ${m.exegesis.file}: no rows`);
        rows = data.rows;
      }
      quran.rows = rows;
      return rows;
    })().catch((err) => { exegesisLoad = null; throw err; });
  }
  return exegesisLoad;
}

// The verses inside the Quran's science, laid out as its other sources: «المصحف», the first verses,
// then «المزيد».
function makeVerseBlock(vhits) {
  const box = el('div', 'direct'), block = el('div', 'source'), head = el('div', 'source-name');
  const list = el('div'), foot = el('div', 'group-foot');
  head.append(el('span', '', `«${T.mushaf}»`));
  block.append(head, list);
  box.append(block, foot);
  let shown = 0;
  const step = () => {
    const n = shown === 0 ? FIRST_VERSES : CseView.RESULTS_PER_STEP;
    for (const h of vhits.slice(shown, shown + n)) list.append(verseRow(h));
    shown = Math.min(vhits.length, shown + n);
    foot.textContent = '';
    if (shown < vhits.length) foot.append(smallButton('', T.more, step));
    applyNumerals();
  };
  step();
  exegesisIndex().then((rows) => { for (const a of list.querySelectorAll('a[data-aya]')) setVerseLink(a, rows); }).catch(() => { /* a tap tries again */ });
  return box;
}

function verseRow(h) {
  const a = fromMarkup(resultRow({ href: '#', class: 'hit', where: CseView.verseWhere(h), more: h.count > 1 ? T.spots(h.count) : undefined, snippet: h.snippet }));
  a.dataset.sura = h.sura;
  a.dataset.aya = h.aya;
  a.title = T.openExegesis;
  a.addEventListener('click', (e) => openVerse(e, a));
  if (quran.rows) setVerseLink(a, quran.rows);
  return a;
}

// Opens like the books' outside results: the phone's browser overlay inside the app, a new tab on
// the web. A verse with no exegesis row stays as text.
function setVerseLink(a, rows) {
  const url = findExegesisUrl(rows, Number(a.dataset.sura), Number(a.dataset.aya));
  if (url) {
    a.href = url;
    a.dataset.ready = '1';
    if (!IN_APP) { a.target = '_blank'; a.rel = 'noopener noreferrer'; }
  } else {
    a.removeAttribute('href');
    a.dataset.ready = 'none';
    a.title = T.noExegesis;
  }
}

function openVerse(e, a) {
  if (a.dataset.ready === '1') { if (IN_APP) openOutside(e); return; }
  e.preventDefault();
  if (a.dataset.ready === 'none') return;
  // Tapped before the index arrived: open once it does.
  exegesisIndex().then((rows) => {
    setVerseLink(a, rows);
    if (a.dataset.ready !== '1') return;
    if (IN_APP) window.Capacitor.nativePromise('Browser', 'open', { url: a.href }).catch(() => { window.location.href = a.href; });
    else if (!window.open(a.href, '_blank', 'noopener')) window.location.href = a.href;
  }).catch(() => showStatus(T.exegesisError, { error: true }));
}

function newSearcher() {
  const base = `b/${state.catalog.buildId}/`;
  return CseIndex.createSearcher(state.catalog, (p) => fetchData(base + p, p.endsWith('.bin') ? 'bin' : 'json'));
}

/* ---------------- Address ---------------- */
function syncAddress(q, push) {
  const s = CseView.writeAddress({ q, exact: state.exact, word: state.word, sciences: state.sciences, data: state.dataBase === DEFAULT_DATA ? null : state.dataBase });
  const url = window.location.pathname + s;
  if (url === window.location.pathname + window.location.search) return;
  // Each entry carries how many searches deep it is in this page, so ✕ can step back
  // past all of them at once (stepsIn()).
  if (push) window.history.pushState({ i360cse: stepsIn() + 1 }, '', url); else window.history.replaceState(window.history.state, '', url);
}

function stepsIn() {
  const s = window.history.state;
  return s && typeof s.i360cse === 'number' && s.i360cse > 0 ? s.i360cse : 0;
}

// Result pages aren't for search engines; the home page is.
function setRobots(q) {
  let m = document.querySelector('meta[name="robots"]');
  if (q && !m) { m = document.createElement('meta'); m.name = 'robots'; m.content = 'noindex'; document.head.append(m); }
  if (!q && m) m.remove();
}

/* ---------------- Searching ---------------- */
async function search(raw, { push = false } = {}) {
  const run = ++state.run;
  const q = raw.trim();
  resultsEl.textContent = '';
  barEl.hidden = true;
  syncAddress(q, push);
  setRobots(q);
  document.title = T.docTitle(BRAND, q);
  if (!q) { showStatus(''); aboutEl.hidden = false; return; }
  aboutEl.hidden = true;
  if (SearchCore.normalizeQuery(q, false).length < CseIndex.MIN_QUERY) { showStatus(T.tooShort(CseIndex.MIN_QUERY)); return; }

  try {
    if (!state.catalog) { showStatus(T.loadingIndex); await loadCatalog(); }
    if (run !== state.run) return;
    showStatus(T.searching);
    await runSearch(run, q);
  } catch (err) {
    if (run !== state.run) return;
    if (err instanceof BuildGone) {
      // A new build was published while searching: load it and search again, once.
      try {
        if (await loadCatalog()) { if (run === state.run) await runSearch(run, q); return; }
      } catch { /* reported below */ }
    }
    resultsEl.textContent = '';
    showStatus(state.catalog ? T.searchError : T.loadError, { error: true, retry: () => search(input.value) });
  }
}

// The books' results show as soon as they are found; the Quran's verses, searched alongside, join
// them when they arrive. «لا نتائج» only once both were searched.
async function runSearch(run, q) {
  const searcher = newSearcher();   // one per search, so memory doesn't grow
  const opts = { exact: state.exact, word: state.word, snippetChars: 60, maxSnippets: 1 };
  const buildId = state.catalog.buildId;
  const verses = CseView.showVerses(state.sciences) ? verseMatches(q) : null;
  if (verses) verses.catch(() => { /* addVerses says so */ });
  const gps = await searcher.candidates(q);
  if (run !== state.run) return;
  resultsEl.textContent = '';
  expandedAll = false;

  const hits = new Map();   // gp → Promise<hit | null>, shared by groups that list the same source
  const found = gps.length ? CseView.keepSciences(CseView.candidateGroups(searcher, gps), state.sciences) : [];
  const ctx = { run, q, searcher, opts, hits, buildId, gps, found, majors: [], groups: [], verses: 0, vhits: [],
    versesState: verses ? 'pending' : 'done', note: null, searchAll: null, shown: false };
  for (const M of found) {
    const m = makeMajor(ctx, M);
    ctx.majors.push(m);
    resultsEl.append(m.el);
  }
  showOutcome(ctx);
  if (verses) await addVerses(ctx, verses);
}

// The status line and the bar over what is in so far.
function showOutcome(ctx) {
  if (ctx.majors.length === 0) {
    if (ctx.versesState === 'pending') return;   // still «جارٍ البحث…»
    // A search whose verses couldn't be searched isn't «no results»: its notice says so instead.
    const done = ctx.versesState === 'done';
    if (ctx.gps.length === 0) { showStatus(done ? T.noResults : ''); return; }
    // Found, but only outside the chosen sciences.
    showStatus(done ? T.noResultsIn : '');
    if (!ctx.searchAll) {
      ctx.searchAll = smallButton('search-all', T.searchAll, () => { state.sciences = null; showSciences(); search(input.value); });
      resultsEl.append(ctx.searchAll);
    }
    return;
  }
  barEl.hidden = false;
  updateSummary(ctx);
  applyNumerals();

  // Everything starts collapsed, so every science found shows at once; a group is
  // checked only when opened, so its count stays approximate («≈») until then. A science that is
  // the only one opens by itself (and a lone sub-group inside it — see makeMajor), when the results
  // first show: one the visitor has closed stays closed as the verses arrive or fail.
  if (!ctx.shown && ctx.majors.length === 1) ctx.majors[0].el.open = true;
  ctx.shown = true;
  syncToggleAll();
}

// Waits for the verses, then adds them; when they can't be searched, says so, with a retry.
async function addVerses(ctx, asked) {
  let vhits;
  try {
    vhits = await asked;
  } catch {
    if (ctx.run !== state.run) return;
    ctx.versesState = 'failed';
    const held = !!ctx.note && document.activeElement === ctx.note;   // a retry from the keyboard
    if (!ctx.note) {
      ctx.note = fromMarkup(statusLine({ part: 'verses', class: 'status' }));
      resultsEl.prepend(ctx.note);
    }
    setStatus(ctx.note, { text: T.versesError, error: true, retry: { label: T.retry, onClick: () => {
      ctx.versesState = 'pending';
      // The button goes while the verses are searched: the notice holds the focus till then.
      if (ctx.note.contains(document.activeElement)) { ctx.note.tabIndex = -1; ctx.note.focus(); }
      setStatus(ctx.note, { text: T.searching });
      if (ctx.majors.length === 0) showStatus(T.searching);
      addVerses(ctx, verseMatches(ctx.q));
    } } });
    showOutcome(ctx);
    if (held) ctx.note.querySelector('[data-retry]').focus();
    return;
  }
  if (ctx.run !== state.run) return;
  ctx.versesState = 'done';
  if (vhits.length) placeVerses(ctx, vhits);
  showOutcome(ctx);
  if (!ctx.note) return;
  // The notice goes: its focus moves to the control that follows it (the search box if none does).
  const held = document.activeElement === ctx.note;
  const next = ctx.note.nextElementSibling;
  ctx.note.remove();
  if (held) ((next && (next.matches('button') ? next : next.querySelector('summary, a[href], button'))) || input).focus();
}

// The verses go inside the Quran's science, which is added in its place when no book is in it.
function placeVerses(ctx, vhits) {
  ctx.vhits = vhits;
  ctx.verses = vhits.length;
  const all = CseView.withVerses(ctx.found, true, state.scienceList);
  const at = all.findIndex((M) => String(M.id) === CseView.QURAN_SCIENCE);
  if (ctx.found.length === all.length) {
    const m = ctx.majors[at];
    m.verses = vhits.length;
    m.body.prepend(makeVerseBlock(vhits));
    updateMajor(m);
    return;
  }
  if (ctx.searchAll) ctx.searchAll.remove();
  const open = expandedAll && allOpen();
  const m = makeMajor(ctx, all[at]);
  m.el.open = open;   // after «توسيع الكل», it arrives open as the others are
  resultsEl.insertBefore(m.el, ctx.majors[at] ? ctx.majors[at].el : null);
  ctx.majors.splice(at, 0, m);
}

// A science or a group: a shared disclosure (the app's science rows) — its icon from the catalog,
// its name, then its count. `body` holds its contents. Returns the box and its count.
const CHEVRONS = { closed: ICON.collapsed, open: ICON.expanded };
function makeDisclosure(level, name, iconLevel, id, body) {
  const icon = CseView.scienceIconSvg(state.catalog && state.catalog.icons, iconLevel, id, ICON.badIcon);
  const box = fromMarkup(disclosure({ level, text: name, icon: icon || undefined, count: true, chevrons: CHEVRONS, class: level === 1 ? 'major' : 'inter' }));
  box.append(body);
  return { box, count: box.querySelector('[data-disclosure-count]') };
}

function makeMajor(ctx, M) {
  // A science's groups, a line between each, as the app's rows.
  const body = fromMarkup(componentBox('rows', { class: 'major-body' }));
  const { box, count } = makeDisclosure(1, M.major, 'major', M.id, body);
  const m = { el: box, body, count, groups: [], verses: 0 };
  // The Quran's science: its verses first, as its source «المصحف».
  if (M.verses) { m.verses = ctx.vhits.length; body.append(makeVerseBlock(ctx.vhits)); }
  for (const U of M.units) {
    const g = makeGroup(ctx, U, m);
    m.groups.push(g);
    ctx.groups.push(g);
    body.append(g.el);
  }
  updateMajor(m);
  // Rows without an intermediate show as soon as the major opens; a sub-group that is the
  // only one inside it opens with it.
  box.addEventListener('toggle', () => {
    if (!box.open) return;
    if (m.groups.length === 1 && m.groups[0].details) m.groups[0].el.open = true;
    for (const g of m.groups) if (!g.details && g.next === 0 && !g.loading) loadMore(ctx, g);
  });
  return m;
}

// One unit: an intermediate (its own box that opens and closes) or the
// rows without one (directly in the major).
function makeGroup(ctx, U, m) {
  const list = el('div');
  const foot = el('div', 'group-foot');
  const details = U.name != null;
  let box, count = null;
  if (details) {
    const body = el('div', 'inter-body');
    body.append(list, foot);
    ({ box, count } = makeDisclosure(2, U.name, 'intermediate', U.id, body));
  } else {
    box = el('div', 'direct');
    box.append(list, foot);
  }
  const g = { el: box, details, count, list, foot, gps: U.gps, next: 0, shown: 0, done: false, loading: null, sources: new Map(), major: m };
  setCount(g);
  if (details) box.addEventListener('toggle', () => { if (box.open && g.next === 0 && !g.loading) loadMore(ctx, g); });
  return g;
}

function setCount(g) {
  if (g.count) {
    const n = g.done ? g.shown : g.gps.length;
    g.count.textContent = fmt(g.done ? fmtNum(n) : `≈ ${fmtNum(n)}`);
    g.count.title = g.done ? T.exactTitle : T.approxTitle;
  }
  // A group with no real match stays where it was opened and says so (drawFoot).
}

function updateMajor(m) {
  const exact = m.groups.every((g) => g.done);
  const n = m.verses + m.groups.reduce((a, g) => a + (g.done ? g.shown : g.gps.length), 0);   // a verse counts as a page
  m.count.textContent = fmt(exact ? fmtNum(n) : `≈ ${fmtNum(n)}`);
  m.count.title = exact ? T.exactTitle : T.approxTitle;
}

// Pages in several groups are counted once.
function updateSummary(ctx) {
  const pages = new Set();
  let exact = true;
  for (const g of ctx.groups) {
    if (!g.done) exact = false;
    for (const gp of g.gps) pages.add(gp);
  }
  if (exact) {
    let n = 0;
    for (const gp of pages) if (ctx.confirmed && ctx.confirmed.has(gp)) n++;
    if (n) showStatus(T.summary(fmtNum(n), fmtNum(ctx.groups.filter((g) => g.shown).length), true));
    else if (ctx.verses) showStatus(T.verses(fmtNum(ctx.verses)));   // the books had none after all; the verses stay
    else if (ctx.versesState === 'done') { showStatus(T.noResults); barEl.hidden = true; }
    else showStatus(ctx.versesState === 'pending' ? T.searching : '');   // the verses aren't in yet, or their notice says why
  } else {
    showStatus(T.summary(fmtNum(pages.size), fmtNum(ctx.groups.length), false));
  }
}

function confirmPage(ctx, gp) {
  if (!ctx.hits.has(gp)) {
    ctx.hits.set(gp, ctx.searcher.confirm([gp], ctx.q, ctx.opts).then((r) => {
      const hit = r[0] || null;
      if (hit) (ctx.confirmed || (ctx.confirmed = new Set())).add(gp);
      return hit;
    }, (err) => {
      ctx.hits.delete(gp);   // a retry checks the page again
      throw err;
    }));
  }
  return ctx.hits.get(gp);
}

// Shows the group's next step of results (about RESULTS_PER_STEP pages).
function loadMore(ctx, g) {
  if (g.loading || g.done) return g.loading;
  g.loading = (async () => {
    g.foot.textContent = T.checking;
    let added = 0;
    try {
      while (added < CseView.RESULTS_PER_STEP && g.next < g.gps.length) {
        const batch = g.gps.slice(g.next, g.next + CONFIRM_BATCH);
        const got = await Promise.all(batch.map((gp) => confirmPage(ctx, gp)));
        if (ctx.run !== state.run) return;
        // Stop at exactly one step; pages checked beyond it are kept for «المزيد».
        for (const hit of got) {
          if (added >= CseView.RESULTS_PER_STEP) break;
          g.next++;
          if (hit) { addHit(ctx, g, hit); added++; }
        }
      }
      g.done = g.next >= g.gps.length;
    } catch (err) {
      if (ctx.run !== state.run) return;
      if (err instanceof BuildGone) {
        // Search again only in another build: in the same one the file would be missing again.
        await loadCatalog().catch(() => { /* reported below */ });
        if (ctx.run !== state.run) return;
        if (state.catalog.buildId !== ctx.buildId) search(input.value); else showGroupError(ctx, g);
        return;
      }
      showGroupError(ctx, g);
      return;
    } finally {
      g.loading = null;
    }
    setCount(g);
    updateMajor(g.major);
    updateSummary(ctx);
    drawFoot(ctx, g);
    applyNumerals();
  })();
  return g.loading;
}

function drawFoot(ctx, g) {
  g.foot.textContent = '';
  if (g.done && g.shown === 0) { g.foot.textContent = T.noMatches; return; }
  if (g.done) return;
  g.foot.append(smallButton('', T.more, () => loadMore(ctx, g)));
}

function showGroupError(ctx, g) {
  g.foot.textContent = '';
  g.foot.append(T.searchError);
  const retry = smallButton('', T.retry, () => retryGroup(ctx, g, retry));
  g.foot.append(retry);
}

// Tries a group again. The button goes meanwhile, so focus that was on it waits on the group's foot,
// then moves to the first new result, else the foot's button, else the group's heading.
async function retryGroup(ctx, g, button) {
  const held = document.activeElement === button;
  if (held) { g.foot.tabIndex = -1; g.foot.focus(); }
  const before = g.list.querySelectorAll('a').length;
  await loadMore(ctx, g);
  if (!held) return;
  if (!g.foot.isConnected) { input.focus(); return; }   // searched again, in a new build
  if (document.activeElement !== g.foot) return;   // the visitor has moved on
  const next = g.list.querySelectorAll('a')[before] || g.foot.querySelector('button')
    || (g.details ? g.el : g.major.el).querySelector('summary');
  if (next) next.focus();
}

function sourceBlock(ctx, g, source) {
  if (g.sources.has(source.key)) return g.sources.get(source.key);
  const block = el('div', 'source');
  const head = el('div', 'source-name');
  const nm = CseView.sourceName(source, state.counts);
  head.append(el('span', '', `«${nm.title}»`));
  if (nm.file) head.append(el('span', 'sep', '\\'), el('span', 'file', `«${nm.file}»`));
  block.append(head);
  g.list.append(block);
  g.sources.set(source.key, block);
  return block;
}

// The phone's browser overlay (Custom Tabs / Safari sheet) through the app's Browser plugin,
// called over Capacitor's bridge (this page doesn't bundle the plugin's JavaScript). If
// that fails, an ordinary navigation: Capacitor hands an outside address to the phone's
// browser app.
function openOutside(e) {
  e.preventDefault();
  const url = e.currentTarget.href;
  Promise.resolve()
    .then(() => window.Capacitor.nativePromise('Browser', 'open', { url }))
    .catch(() => { window.location.href = url; });
}

function addHit(ctx, g, hit) {
  g.shown++;
  const block = sourceBlock(ctx, g, hit.source);
  const sn = hit.snippets[0];
  const link = CseView.resultLink(hit, ctx.q, sn ? sn.hit : '');
  const toReader = link.startsWith(CseView.READER);
  const label = CseView.pageLabel(hit);
  const a = fromMarkup(resultRow({ href: link, class: 'hit', where: label || undefined, more: hit.count > 1 ? T.spots(hit.count) : undefined,
    ...(sn ? { snippet: sn } : { text: '' }) }));
  if (IN_APP) {
    // Inside the app: the Reader in this same view (its ✕ and the back button return
    // here); anything else in the phone's browser overlay, like every resource in the app.
    if (!toReader) a.addEventListener('click', openOutside);
  } else {
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
  }
  a.title = toReader ? T.openReader : T.openTitle;
  block.append(a);
}

/* ---------------- Events ---------------- */
form.addEventListener('submit', (e) => {
  e.preventDefault();
  input.blur();
  search(input.value, { push: true });
});
btnExact.addEventListener('click', () => {
  state.exact = !state.exact; setPressed(btnExact, state.exact);
  if (input.value.trim()) search(input.value);
});
btnWord.addEventListener('click', () => {
  state.word = !state.word; setPressed(btnWord, state.word);
  if (input.value.trim()) search(input.value);
});
// Theme and numerals: the shared i360 choices, also followed when another app or tab changes them.
wireSettingsButtons(btnTheme, btnNumerals);
i360Theme.onNumeralsChange(({ numerals }) => {
  if (numerals === state.numerals) return;
  state.numerals = numerals;
  applyNumerals();
});
// One button for both: while any group is closed it offers «توسيع الكل», once all are open «طي الكل»
// — its icon and label say which, following groups opened or closed by hand too. Opening a group
// loads its first step of results, as a tap does.
const btnToggleAll = $('btn-toggle-all');
let expandedAll = false;   // «توسيع الكل» was the last of the two used in this search
const allOpen = () => { const ds = [...resultsEl.querySelectorAll('details')]; return ds.length > 0 && ds.every((d) => d.open); };
function syncToggleAll() {
  const open = allOpen();
  btnToggleAll.innerHTML = open ? ICON.collapseAll : ICON.expandAll;
  setLabel(btnToggleAll, open ? T.collapseAll : T.expandAll);
}
btnToggleAll.addEventListener('click', () => {
  const open = !allOpen();
  expandedAll = open;
  for (const d of resultsEl.querySelectorAll('details')) d.open = open;
  syncToggleAll();
});
resultsEl.addEventListener('toggle', syncToggleAll, true);   // toggle doesn't bubble: caught on its way down
window.addEventListener('popstate', () => { sciMenu.close(); fromAddress(); });

function fromAddress() {
  const a = CseView.readAddress(window.location.search, window.location.hostname, window.location.protocol);
  state.exact = a.exact; state.word = a.word;
  setPressed(btnExact, a.exact); setPressed(btnWord, a.word);
  // Checked against the list once the catalog is in (setupSciences); now, if it already is.
  state.sciences = state.scienceList.length ? CseView.pickSciences(a.sciences, state.scienceList) : a.sciences;
  if (state.scienceList.length) showSciences();
  input.value = a.q;
  search(a.q);
}

/* ---------------- Start ---------------- */
// Keys scroll the results, as they would scroll a normal page.
document.addEventListener('keydown', (e) => {
  const t = e.target;
  if (t === document.body && ['PageDown', 'PageUp', 'Home', 'End', 'ArrowDown', 'ArrowUp', ' '].includes(e.key)) $('scroller').focus({ preventScroll: true });
});

function init() {
  // In the app, ✕ returns to its home (src/page-chrome.js): back past this page's own
  // searches, to the page it was opened from.
  setupClose($('btn-close'), () => stepsIn() + 1);
  i360Theme.init();   // fresh theme.css in the background; the saved copy is already shown
  state.numerals = i360Theme.getNumerals();
  applyNumerals();
  const a = CseView.readAddress(window.location.search, window.location.hostname, window.location.protocol);
  if (a.data) state.dataBase = a.data;
  fromAddress();
  if (!a.q) {
    input.focus();
    // The index details under the search box.
    loadCatalog().then(applyNumerals).catch(() => { /* shown when a search is made */ });
  }
}
init();
