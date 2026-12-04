// The generated part of CHANGELOG.md (scripts/write-changelog.js): its rules, and that the committed
// file is current — skipped in a shallow clone (the CSE index workflow's checkout has no history).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { render, headingOf, withGenerated, isCurrent, historyAvailable, START, END, SKIP, TRAILER_VALUES } from '../scripts/write-changelog.js';

const c = (hash, subject, trailer = '', date = '2026-12-10') => ({ hash, subject, trailer, date });
const never = () => false;

test('changelog: CHANGELOG.md is up to date (else run `npm run changelog` in hub/)', { skip: !historyAvailable() && 'no full history (shallow clone)' }, () => {
  assert.ok(isCurrent(), 'CHANGELOG.md is out of date: run `npm run changelog` in hub/');
});

test('changelog: feat is Added, fix is Fixed, a trailer moves or skips, other types never show', () => {
  assert.equal(headingOf(c('a1', 'feat(reader): «فتح ملف» opens a folder')), 'Added');
  assert.equal(headingOf(c('a2', 'fix(quran): «تفسير» says when the tab is blocked')), 'Fixed');
  assert.equal(headingOf(c('a3', 'feat: the bar is shorter', 'Changed')), 'Changed');
  assert.equal(headingOf(c('a4', 'feat(look): no sepia theme', 'Removed')), 'Removed');
  assert.equal(headingOf(c('a5', 'fix(data): a safer request', 'Security')), 'Security');
  assert.equal(headingOf(c('a6', 'fix(release): a hook fix', 'skip')), null);
  for (const t of ['docs', 'build', 'refactor', 'test', 'chore']) assert.equal(headingOf(c('a7', `${t}(repo): something`)), null);
  assert.equal(headingOf(c('a8', 'Release 0.14.0: Capacitor 8.5.3')), null);
  assert.equal(headingOf(c(SKIP[0].commit + '0000', 'fix(release): listed in changelog-skip.json')), null);
  assert.deepEqual(TRAILER_VALUES, ['Changed', 'Removed', 'Security', 'skip']);
});

test('changelog: sections by store version, newest first; entries newest first with their dates', () => {
  const commits = [c('b1', 'feat(day): one', '', '2026-12-05'), c('b2', 'fix(day): two', '', '2026-12-06'), c('b3', 'feat(cse): three', '', '2026-12-20')];
  const versions = [{ name: 'v0.15.0', hash: 'b2', date: '2026-12-07' }];
  const inV = (a, b) => b === 'b2' && ['b1', 'b2'].includes(a);
  const out = render(commits, versions, 'v0.15.0', inV);
  assert.equal(out, [
    '## [Unreleased] (since 0.15.0)', '', '### Added', '', '- three (2026-12-20)', '',
    '## [0.15.0] — 2026-12-07', '', '### Added', '', '- one (2026-12-05)', '', '### Fixed', '', '- two (2026-12-06)',
  ].join('\n'));
  assert.match(render([], [], 'v0.14.0', never), /^## \[Unreleased\] \(since 0\.14\.0\)\n\nNothing users notice yet\.$/);
});

test('changelog: the generated part goes under the first "---", above the record, and is replaced in place', () => {
  const file = '# Changelog\n\nIntro.\n\n---\n\n## [0.14.0] — 2026-10-22\n';
  const once = withGenerated(file, 'PART ONE');
  assert.ok(once.indexOf(START) < once.indexOf('PART ONE') && once.indexOf(END) < once.indexOf('## [0.14.0]'));
  const twice = withGenerated(once, 'PART TWO');
  assert.ok(twice.includes('PART TWO') && !twice.includes('PART ONE'));
  assert.equal(twice.split(START).length, 2);
  assert.throws(() => withGenerated('# no rule here\n', 'x'));
});
