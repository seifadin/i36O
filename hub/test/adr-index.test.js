// The decision records' index (docs/adr/README.md, written by scripts/list-adrs.js) is read from the
// records: these tests keep every record readable and the committed index current.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { records, problems, adrIndex, OUT } from '../scripts/list-adrs.js';

test('decision records: each has its number, title, date, status, topic and four sections', () => {
  assert.deepEqual(problems(), []);
});

test('decision records: docs/adr/README.md is up to date (else run `npm run adrs` in hub/)', () => {
  assert.equal(fs.readFileSync(OUT, 'utf8'), adrIndex(), 'docs/adr/README.md is out of date: run `npm run adrs` in hub/');
});

test('decision records: a bar or a backslash in a title stays in its own cell', () => {
  const index = adrIndex([{ ...records()[0], title: 'a | b \\| c' }]);
  assert.ok(index.includes('[a \\| b \\\\\\| c]('), index);
});

test('decision records: a broken record is reported', () => {
  const good = records()[0];
  const broken = { ...good, number: '0009', status: 'Maybe', topic: 'nowhere', text: good.text.replace('\n## Alternatives\n', '\n') };
  const found = problems([broken]).join('\n');
  for (const part of ['expected number 0001', 'Status', 'Topic "nowhere"', '## Alternatives']) assert.match(found, new RegExp(part));
});
