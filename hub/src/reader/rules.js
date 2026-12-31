// The Reader's decisions that need no screen, so the tests can run them in Node: how a page is
// named in links and bookmarks, the page's width, what's wrong with a file's text, and which of the
// books asked for is still wanted.
import { isLabel, labelKey } from '../cse-index.js';

// A page's name in the address: its printed number (#p=45, #p=2:45 in a multi-volume book), or its
// place in the file (#n=12) — in a plain book, for a page without a number, and for a number its
// volume has twice (`repeats`: repeatedLabels()), which would open the first of them.
export function pageHash(page, idx, { format, multiVolume, repeats }) {
  if (format === 'plain' || !isLabel(page.label) || repeats.has(labelKey(page.vol, page.label))) return `#n=${idx + 1}`;
  const v = multiVolume && page.vol != null ? `${page.vol}:${page.label}` : page.label;
  return `#p=${encodeURIComponent(v)}`;
}

// The page a saved bookmark means: the one at its saved place while that still has its printed
// number, else the first with that number (the book was exported again), else its saved place. -1: none.
export function bookmarkIndex(pages, b) {
  if (!b) return -1;
  const vol = b.vol == null ? null : b.vol;
  const has = (p) => !!p && p.label === b.label && p.vol === vol;
  if (isLabel(b.label)) {
    if (has(pages[b.idx])) return b.idx;
    const i = pages.findIndex(has);
    if (i >= 0) return i;
  }
  return typeof b.idx === 'number' && b.idx < pages.length ? b.idx : -1;
}

// The page's width in px: the widest it may be (max) in the room there is (avail). Never wider
// than the room, even where the narrowest width (min, which grows with large text) is.
export function pageWidthFor(avail, min, max) {
  const width = Math.max(min, Math.min(max, avail));
  return avail > 0 ? Math.min(avail, width) : width;
}

// Why a file's text can't be shown, as a notice's type, or null. Text read in the wrong encoding
// is full of U+FFFD and control characters: nearly one for every Arabic letter (Windows-1256), or
// for every letter and space (UTF-16). So more than one in a hundred, and more than two in all: a
// short file with a stray bad character or two still opens.
export function textProblem(text) {
  if (!text.replace(/\uFEFF/g, '').trim()) return 'emptyFile';
  const broken = (text.match(/\uFFFD|(?![\t\n\r\f\v])\p{Cc}/gu) || []).length;
  return broken > 2 && broken * 100 > text.length ? 'badEncoding' : null;
}

// One book at a time: each call of the returned function asks for a new one, and gives a test of
// whether it is still the one wanted.
export function latestOnly() {
  let asked = 0;
  return () => {
    const mine = ++asked;
    return () => mine === asked;
  };
}
