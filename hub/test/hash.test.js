// src/hash.js: the Reader's and the CSE indexer's fingerprint of a text. Its values are pinned: the
// indexer compares them with the ones the live build stored, and the Reader keys a device book's
// saved position by one — a change would rebuild every local book and lose those positions.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hashNumber, hashText } from '../src/hash.js';

test('hashText: FNV-1a in base 36, the values stored before it moved here', () => {
  assert.equal(hashText(''), 'ztntfp');
  assert.equal(hashText('abc'), '7aigaz');
  assert.equal(hashText('بسم الله'), 'sh0zgf');
  assert.equal(hashNumber('abc').toString(36), '7aigaz');
  assert.notEqual(hashText('abc'), hashText('abd'));
});
