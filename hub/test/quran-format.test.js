import test from 'node:test';
import assert from 'node:assert/strict';
import * as Q from '../src/quran-format.js';

test('the surahs: 114 names and verse counts, adding up to every verse of a text', () => {
  assert.equal(Q.SURAH_NAMES.length, 114);
  assert.equal(Q.SURAH_VERSES.length, 114);
  assert.equal(Q.SURAH_VERSES.reduce((a, b) => a + b, 0), Q.VERSES);
  assert.deepEqual([Q.SURAH_NAMES[0], Q.SURAH_NAMES[1], Q.SURAH_NAMES[13], Q.SURAH_NAMES[113]], ['الفاتحة', 'البقرة', 'إبراهيم', 'الناس']);
  assert.deepEqual([Q.SURAH_VERSES[0], Q.SURAH_VERSES[1], Q.SURAH_VERSES[113]], [7, 286, 6]);
  assert.ok(Q.SURAH_NAMES.every((n) => /^[ء-ي ]+$/u.test(n)), 'plain Arabic letters, no marks');
});

test('a verse\'s place as its surah and verse', () => {
  assert.deepEqual(Q.verseRef(0), { sura: 1, aya: 1 });
  assert.deepEqual(Q.verseRef(6), { sura: 1, aya: 7 });
  assert.deepEqual(Q.verseRef(7), { sura: 2, aya: 1 });
  assert.deepEqual(Q.verseRef(261), { sura: 2, aya: 255 });
  assert.deepEqual(Q.verseRef(Q.VERSES - 1), { sura: 114, aya: 6 });
  assert.equal(Q.verseRef(Q.VERSES), null);
});
