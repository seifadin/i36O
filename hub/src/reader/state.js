// The Reader: the book's state, the search's state, the page's elements, the connection icon
// and small helpers — what every other part of the Reader reads.
import { READER as LOCALES } from '../locales.js';
import * as LibCopy from '../lib-copy.js';
import * as BookFormat from '../book-format.js';
import * as i360Theme from '../../theme/site/theme-loader.js';
import { $, setLabel } from '../page-chrome.js';
import { createStore } from '../storage.js';
import { fetchWithTimeout } from '../net.js';
import * as ICON from 'i360:icons';
import { CLASS } from '../components.js';

/* ================================================================
   State and elements
   ================================================================ */
const state = {
  format: 'ocr',          // 'ocr' | 'legacy' | 'plain'
  pages: [],              // { kind, vol, label, num, md }
  sheets: [],             // matching <article> elements
  searchReady: true,      // false while a book is being prepared (setSearchReady, pages.js)
  volumes: [],            // distinct volume labels, in book order
  repeats: new Set(),     // printed numbers a volume has twice: named by place in the file (rules.js)
  detectedDir: 'rtl',
  dir: 'rtl',
  zoom: 1,
  multiVolume: false,
  notices: [],
  currentIdx: 0,
  numerals: 'western',    // the shared i360 choice: 'western' 0123 | 'arabic' ٠١٢٣ | 'persian' ۰۱۲۳ — display only
  libSource: null,        // the catalog entry when the book is our copy from the lib site
  libBooks: 0,            // how many books its archive.org item holds (for the scan link)
  bookLink: null,         // the book's own address, for the public link (null for a file from the device)
  fileName: null,         // a file from the device: its name, named in its citation
  built: 0,               // pages whose text is built so far (buildSheets)
  textScale: 1,
  bookKey: null,          // identifies the open book (saved position, bookmarks)
  panelTab: 'contents'
};
const search = {
  indexes: {}, matches: [], current: -1, timer: 0, query: '',
  exact: false,           // match diacritics and letter forms exactly
  word: false,            // whole word only
  listOpen: false
};

const toolbar = $('toolbar');
const tbEnd = toolbar.querySelector(`.${CLASS.toolbarEnd}`);
const pagesWrapper = $('pages-wrapper');
const viewerContainer = $('viewer-container');
const pageNumInput = $('page-num-input');
const totalPagesLabel = $('total-pages');
const pagePos = $('page-pos');
const volSelect = $('vol-select');
const lblOf = $('lbl-of');
const btnPanel = $('btn-panel');
const btnZoomIn = $('btn-zoom-in');
const btnZoomOut = $('btn-zoom-out');
const btnFitWidth = $('btn-fit-width');
const btnFitPage = $('btn-fit-page');
const btnTextSmaller = $('btn-text-smaller');
const btnTextLarger = $('btn-text-larger');
const btnNavLeft = $('btn-nav-left');
const btnNavRight = $('btn-nav-right');
const btnDirToggle = $('btn-dir-toggle');
const btnNumerals = $('btn-numerals');
const btnTheme = $('btn-theme');
const btnScan = $('btn-scan');
const btnBookmark = $('btn-bookmark');
const btnReading = $('btn-reading');
const btnExitReading = $('btn-exit-reading');
const btnMore = $('btn-more');
const moreMenu = $('more-menu');
const btnSearchToggle = $('btn-search-toggle');
const searchPopup = $('search-popup');
const searchInput = $('search-input');
const searchCount = $('search-count');
const btnSearchPrev = $('btn-search-prev');
const btnSearchNext = $('btn-search-next');
const btnSearchList = $('btn-search-list');
const btnSearchClose = $('btn-search-close');
const optDiacritics = $('opt-diacritics');
const optWord = $('opt-word');
const searchResults = $('search-results');
const sidePanel = $('side-panel');
const tabContents = $('tab-contents');
const tabBookmarks = $('tab-bookmarks');
const btnCopyLink = $('btn-copy-link');
const btnCopyCitation = $('btn-copy-citation');
const btnPanelClose = $('btn-panel-close');
const panelBody = $('panel-body');
const toastEl = $('toast');
const statusIcon = $('status-icon');
const btnOpenFile = $('btn-open-file');
const tbTitle = $('book-title');
const progressEl = $('progress');
const btnClose = $('btn-close');
const fileInput = $('file-input');
const missingPagesBanner = $('missing-pages-banner');
const missingPagesText = $('missing-pages-text');
const emptyStateEl = $('empty-state');

// The interface follows the book's direction: Arabic for a right-to-left book, else English.
const lang = () => (state.dir === 'rtl' ? 'ar' : 'en');
const t = () => LOCALES[lang()];

/* Connection icon: green while the lib site can be reached, red while it can't, live.
   The browser's own online/offline signal isn't enough: Android's WebView never changes
   it unless the app declares ACCESS_NETWORK_STATE, and
   Wi-Fi without internet reads as online. So the page also asks the lib site itself —
   one small no-cache request for latest.json — when it opens, when it comes back to the
   front, every 30 s while it's visible, when the browser reports a change, and when a
   book download fails. The browser saying "offline" is believed at once. */
const CONNECTION_CHECK_MS = 30000;
const CONNECTION_TIMEOUT_MS = 8000;
let online = navigator.onLine !== false;
let connectionCheck = null;

function checkConnection() {
  if (connectionCheck) return connectionCheck;
  connectionCheck = fetchWithTimeout(`${LibCopy.LIB}latest.json`, { timeout: CONNECTION_TIMEOUT_MS, cache: 'no-store' })
    .then(() => true, () => false)   // any answer means the network works
    .then((ok) => { online = ok; })
    .finally(() => { connectionCheck = null; updateConnection(); });
  return connectionCheck;
}

function updateConnection() {
  const label = online ? t().online : t().offline;
  statusIcon.innerHTML = `${online ? ICON.online : ICON.offline}<span class="status-text"></span>`;
  statusIcon.firstElementChild.classList.add('icon');   // its size (page-chrome.css)
  statusIcon.lastChild.textContent = label;
  statusIcon.classList.toggle('offline', !online);
  setLabel(statusIcon, label);
}

/* ================================================================
   Small helpers
   ================================================================ */
// Shared with the CSE indexer: src/book-format.js (BookFormat).
const { toWestern, stripComments, hasVisibleContent, parseBook, splitFootnotes } = BookFormat;


const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));

// Settings and positions live in this browser only (src/storage.js: when storage is off, the
// reader just doesn't remember).
const { get: storeGet, set: storeSet } = createStore('i360reader.');

// Digits as the reader shows them; the file itself is never changed.
function fmtNum(s) {
  return i360Theme.toNumerals(String(s), state.numerals);
}

function detectDirection(text) {
  const sample = text.length > 200000 ? text.slice(0, 200000) : text;
  const arabic = (sample.match(/[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/g) || []).length;
  const latin = (sample.match(/[A-Za-z\u00C0-\u024F]/g) || []).length;
  if (latin > arabic) return 'ltr';
  return 'rtl';
}


// What this part hooks up as the page loads; main.js calls it, in the page's order.
function wireState() {
  window.addEventListener('online', () => { void checkConnection(); });
  window.addEventListener('offline', () => { online = false; updateConnection(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void checkConnection(); });
  setInterval(() => { if (!document.hidden) void checkConnection(); }, CONNECTION_CHECK_MS);
}

// Search is off while a book is being prepared («please wait»), and with no book open (nothing to
// search, and its box would cover the empty page's message) — as the page arrows are.
const searchOff = () => !state.searchReady || state.sheets.length === 0;

// With no book open, the empty page's message shows, and search is off.
function showWhetherEmpty() {
  emptyStateEl.hidden = state.sheets.length > 0;
  btnSearchToggle.disabled = searchOff();
}

export { btnBookmark, btnClose, btnCopyCitation, btnCopyLink, btnDirToggle, btnExitReading, btnFitPage, btnFitWidth, btnMore, btnNavLeft, btnNavRight, btnNumerals, btnOpenFile, btnPanel, btnPanelClose, btnReading, btnScan, btnSearchClose, btnSearchList, btnSearchNext, btnSearchPrev, btnSearchToggle, btnTextLarger, btnTextSmaller, btnTheme, btnZoomIn, btnZoomOut, checkConnection, detectDirection, emptyStateEl, fileInput, fmtNum, hasVisibleContent, lang, lblOf, missingPagesBanner, missingPagesText, moreMenu, nextFrame, optDiacritics, optWord, pageNumInput, pagePos, pagesWrapper, panelBody, parseBook, progressEl, search, searchCount, searchInput, searchPopup, searchOff, searchResults, showWhetherEmpty, sidePanel, splitFootnotes, state, storeGet, storeSet, stripComments, t, tabBookmarks, tabContents, tbEnd, tbTitle, toWestern, toastEl, toolbar, totalPagesLabel, updateConnection, viewerContainer, volSelect, wireState };
