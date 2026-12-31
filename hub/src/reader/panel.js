// The Reader: the side panel (contents, bookmarks), reading mode, the toolbar's layout by
// measurement, and keyboard shortcuts.
import { oncePerFrame } from '../frame.js';
import { arrowKeys, el, fittingToolbar, fromMarkup, reveal, selectOne, setLabel, setPressed, wireMenu } from '../page-chrome.js';
import { emptyState, ghostButton, resultRow } from '../components.js';
import { READER_FOLD } from './fold.js';
import { PANEL_COVERS, ZOOM_STEP } from './constants.js';
import * as ICON from 'i360:icons';
import { btnCopyCitation, btnCopyLink, btnExitReading, btnMore, btnPanel, btnPanelClose, btnReading, fmtNum, moreMenu, nextFrame, panelBody, searchPopup, sidePanel, state, t, tabBookmarks, tabContents, tbEnd, toolbar, viewerContainer } from './state.js';
import { isBuilding, pageLabelText } from './pages.js';
import { bookmarkedSet, copyCitation, copyPageLink, removeBookmarkAt } from './position.js';
import { captureAnchor, remPx, restoreAnchor, setZoom } from './view.js';
import { goEdge, goPage, leftDelta, pinElement, scrollToSheet, updateCounter } from './nav.js';
import { closeSearch, openSearch } from './search.js';

/* ================================================================
   Side panel: contents (the book's headings) and bookmarks
   ================================================================ */
// On a small screen the panel covers the page: close it after a jump.
function panelCoversPage() {
  return sidePanel.getBoundingClientRect().width >= viewerContainer.clientWidth * PANEL_COVERS;
}

function openPanel() {
  closeMore();
  reveal(sidePanel, true);
  sidePanel.setAttribute('aria-hidden', 'false');
  btnPanel.setAttribute('aria-expanded', 'true');
  setPressed(btnPanel, true);
  renderPanel();
}

// Focus inside the closing panel goes to `focusTarget`, not back to the page's start.
function closePanel(focusTarget = btnPanel) {
  if (sidePanel.contains(document.activeElement)) focusTarget.focus({ preventScroll: true });
  reveal(sidePanel, false);
  sidePanel.setAttribute('aria-hidden', 'true');
  btnPanel.setAttribute('aria-expanded', 'false');
  setPressed(btnPanel, false);
}

async function jumpToElement(idx, target) {
  scrollToSheet(idx);
  if (target) {
    await nextFrame(); await nextFrame();
    const v = viewerContainer.getBoundingClientRect();
    viewerContainer.scrollTop += target.getBoundingClientRect().top - v.top - remPx(0.75);
    pinElement(target, remPx(0.75));
  }
  updateCounter(true);
  if (panelCoversPage()) {
    const chosen = target || state.sheets[idx];
    chosen.tabIndex = -1;   // focusable from the script only
    closePanel(chosen);
  }
}

// A contents or bookmark row (resultRow, inline): its text, then its page; `level` a heading's (1–4).
function panelItem(text, pageText, onClick, level) {
  const btn = fromMarkup(resultRow({ layout: 'inline', class: 'panel-item', text, where: pageText || undefined, level }));
  btn.addEventListener('click', onClick);
  return btn;
}

function emptyNote(text) {
  return fromMarkup(emptyState({ text }));
}

function pageSummary(idx) {
  const sheet = state.sheets[idx];
  const h = sheet && sheet.querySelector('.markdown-body h1, .markdown-body h2, .markdown-body h3, .markdown-body h4');
  const text = (h ? h.textContent : (sheet ? sheet.querySelector('.markdown-body').textContent : '')).replace(/\s+/g, ' ').trim();
  return text.length > 70 ? text.slice(0, 70) + '…' : text;
}

function renderPanel() {
  const tr = t();
  const tab = state.panelTab === 'contents' ? tabContents : tabBookmarks;
  selectOne(tab);
  panelBody.setAttribute('aria-labelledby', tab.id);   // the panel named by its chosen tab
  panelBody.textContent = '';

  if (state.sheets.length === 0) { panelBody.appendChild(emptyNote(tr.emptyHint)); return; }

  const ul = el('ul', 'panel-list');

  if (state.panelTab === 'contents') {
    state.sheets.forEach((sheet, idx) => {
      for (const h of sheet.querySelectorAll('.markdown-body h1, .markdown-body h2, .markdown-body h3, .markdown-body h4')) {
        const text = h.textContent.replace(/\s+/g, ' ').trim();
        if (!text) continue;
        const li = el('li');
        li.appendChild(panelItem(text, state.format === 'plain' ? '' : pageLabelText(state.pages[idx], tr),
          () => jumpToElement(idx, h), Number(h.tagName.slice(1))));
        ul.appendChild(li);
      }
    });
    if (!ul.firstChild) { panelBody.appendChild(emptyNote(tr.noHeadings)); return; }
  } else {
    const indices = [...bookmarkedSet()].sort((a, b) => a - b);
    for (const idx of indices) {
      const li = el('li', 'bm-row');
      const label = state.format === 'plain' ? fmtNum(idx + 1) : pageLabelText(state.pages[idx], tr);
      li.appendChild(panelItem(pageSummary(idx) || label, label, () => jumpToElement(idx, null)));
      const del = fromMarkup(ghostButton({ icon: ICON.delete }));
      setLabel(del, tr.removeBookmark);
      del.addEventListener('click', () => removeBookmarkAt(idx));
      li.appendChild(del);
      ul.appendChild(li);
    }
    if (!ul.firstChild) { panelBody.appendChild(emptyNote(tr.noBookmarks)); return; }
  }
  panelBody.appendChild(ul);
}

/* ================================================================
   Reading mode: toolbar hidden, full screen where the browser allows
   ================================================================ */
function enterReading() {
  const anchor = captureAnchor();
  closePanel(); closeSearch(); closeMore();
  document.body.classList.add('reading');
  restoreAnchor(anchor);
  const page = document.documentElement;
  if (page.requestFullscreen && !document.fullscreenElement) {
    page.requestFullscreen().catch(() => { /* not allowed here: the toolbar is hidden anyway */ });
  }
  btnExitReading.focus();
}

function exitReading() {
  if (!document.body.classList.contains('reading')) return;
  const anchor = captureAnchor();
  // Focus on the way out (or nowhere) goes back to the button that opened reading mode.
  const refocus = document.activeElement === btnExitReading || document.activeElement === document.body;
  document.body.classList.remove('reading');
  fitToolbar();
  restoreAnchor(anchor);
  if (refocus) (btnReading.offsetParent ? btnReading : btnMore).focus({ preventScroll: true });
  if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
}

/* ================================================================
   Toolbar layout by measurement: the levels are READER_FOLD (./fold.js)
   ================================================================ */
const fit = fittingToolbar({ bar: toolbar, fold: READER_FOLD });

// Measured before the browser paints, so the switch is never seen.
function fitToolbar() {
  if (!document.body.classList.contains('reading')) fit();
}

const queueFitToolbar = oncePerFrame(() => fitToolbar());

// The toolbar's ⋮ menu (wireMenu in page-chrome.js; hooked up in wirePanel); closed as the panel,
// search or «فتح ملف» opens.
let more = null;
function closeMore() {
  if (more) more.close();
}

/* ================================================================
   Keyboard shortcuts
   ================================================================ */

// What this part hooks up as the page loads; main.js calls it, in the page's order.
function wirePanel() {
  btnPanel.addEventListener('click', () => {
    if (sidePanel.hasAttribute('data-shown')) closePanel(); else openPanel();
  });
  btnPanelClose.addEventListener('click', () => closePanel());
  tabContents.addEventListener('click', () => { state.panelTab = 'contents'; renderPanel(); });
  arrowKeys(tabContents.parentElement, { select: true });   // ← → between the tabs, choosing as it goes
  tabBookmarks.addEventListener('click', () => { state.panelTab = 'bookmarks'; renderPanel(); });
  btnCopyLink.addEventListener('click', copyPageLink);
  btnCopyCitation.addEventListener('click', copyCitation);

  btnReading.addEventListener('click', enterReading);
  btnExitReading.addEventListener('click', exitReading);
  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement) exitReading();
  });

  // One pop-up at a time: ⋮ closes the search box, as opening search closes ⋮ (search.js).
  more = wireMenu(btnMore, moreMenu, { onToggle: (open) => { setPressed(btnMore, open); if (open && !searchPopup.hidden) closeSearch(); } });
  // Search, «فتح ملف» and «نسخ التوثيق», when they sit in the menu, close it as they act.
  moreMenu.addEventListener('click', (e) => {
    if (e.target.closest('#btn-search-toggle, #btn-open-file, #btn-copy-citation')) closeMore();
  });

  // Anything that can change the toolbar's width re-checks the fit.
  if (typeof ResizeObserver === 'function') {
    new ResizeObserver(queueFitToolbar).observe(toolbar);
    new ResizeObserver(queueFitToolbar).observe(tbEnd);
  }
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(queueFitToolbar);
  document.addEventListener('keydown', (e) => {
    const mod = e.ctrlKey || e.metaKey;
    const tag = e.target && e.target.tagName;
    const typing = tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || (e.target && e.target.isContentEditable);

    if (mod && !e.altKey) {
      const k = e.key.toLowerCase();
      if (k === 'f' && state.sheets.length > 0 && !isBuilding()) { e.preventDefault(); exitReading(); openSearch(); return; }
      if (k === '=' || k === '+') { e.preventDefault(); setZoom(state.zoom + ZOOM_STEP); return; }
      if (k === '-' || k === '_') { e.preventDefault(); setZoom(state.zoom - ZOOM_STEP); return; }
      if (k === '0') { e.preventDefault(); setZoom(1); return; }
      return;
    }

    if (e.key === 'Escape') {   // an open ⋮ menu has closed already (wireMenu)
      if (!searchPopup.hidden) { closeSearch(); return; }
      if (sidePanel.hasAttribute('data-shown')) { closePanel(); return; }
      exitReading();
      return;
    }

    if (typing || e.altKey) return;
    switch (e.key) {
      case 'ArrowLeft': e.preventDefault(); goPage(leftDelta()); break;
      case 'ArrowRight': e.preventDefault(); goPage(-leftDelta()); break;
      case 'PageDown': e.preventDefault(); goPage(1); break;
      case 'PageUp': e.preventDefault(); goPage(-1); break;
      case 'Home': e.preventDefault(); goEdge(false); break;
      case 'End': e.preventDefault(); goEdge(true); break;
      default: break;
    }
  });
}

export { closeMore, fitToolbar, queueFitToolbar, renderPanel, wirePanel };
