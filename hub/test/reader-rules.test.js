// The Reader's decisions without a screen (src/reader/rules.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bookmarkIndex, latestOnly, pageHash, pageWidthFor, textProblem } from '../src/reader/rules.js';
import { repeatedLabels } from '../src/cse-index.js';

const P = (label, vol = null) => ({ label, vol });
// Front matter and body both numbered from 1.
const pages = [P('1'), P('2'), P('3'), P('1'), P('2'), P('3'), P('4')];
const book = { format: 'ocr', multiVolume: false, repeats: new Set(repeatedLabels(pages)) };

test('a repeated page number is named by its place; a unique one as before', () => {
  assert.equal(pageHash(pages[4], 4, book), '#n=5');
  assert.equal(pageHash(pages[1], 1, book), '#n=2');
  assert.equal(pageHash(pages[6], 6, book), '#p=4');
  const vols = [P('1', '1'), P('1', '2')];
  assert.equal(pageHash(vols[1], 1, { format: 'ocr', multiVolume: true, repeats: new Set(repeatedLabels(vols)) }), '#p=2%3A1');
  assert.equal(pageHash(P('-'), 2, book), '#n=3');
});

test('a bookmark opens the page it was saved on; one saved before a re-export follows its number', () => {
  assert.equal(bookmarkIndex(pages, { idx: 4, vol: null, label: '2' }), 4);
  assert.equal(bookmarkIndex(pages, { idx: 1, vol: null, label: '2' }), 1);
  assert.equal(bookmarkIndex(pages, { idx: 0, vol: null, label: '4' }), 6);
  assert.equal(bookmarkIndex(pages, { idx: 2, vol: null, label: '-' }), 2);
  assert.equal(bookmarkIndex(pages, { idx: 99, vol: null, label: '9' }), -1);
});

test('the page is never wider than the room, large text included', () => {
  assert.equal(pageWidthFor(366, 480, 1600), 366);
  assert.equal(pageWidthFor(366, 240, 800), 366);
  assert.equal(pageWidthFor(1200, 240, 800), 800);
  assert.equal(pageWidthFor(0, 240, 800), 240);
});

test('an empty or wrongly encoded file is named as such', () => {
  assert.equal(textProblem('\uFEFF \n\n'), 'emptyFile');
  const bytes = (...b) => new TextDecoder().decode(new Uint8Array(b));
  assert.equal(textProblem(bytes(0xC8, 0xD3, 0xE3, 0x20, 0xC7, 0xE1)), 'badEncoding');   // windows-1256
  assert.equal(textProblem(bytes(0xFF, 0xFE, 0x28, 0x06, 0x33, 0x06, 0x20, 0x00)), 'badEncoding');   // UTF-16
  assert.equal(textProblem('[ص 1]\n\tنص \uFFFD ' + 'كلمة '.repeat(100)), null);
});

test('only the book asked for last is wanted', () => {
  const ask = latestOnly();
  const first = ask();
  assert.ok(first());
  const second = ask();
  assert.ok(!first() && second());
});

test('a short file with a bad character or two still opens', () => {
  assert.equal(textProblem('caf\uFFFD ok'), null);
  assert.equal(textProblem('a\uFFFD b\u0000'), null);
  assert.equal(textProblem('\uFFFD\uFFFD\uFFFD abc'), 'badEncoding');
});
