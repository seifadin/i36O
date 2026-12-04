// Writes the generated part of CHANGELOG.md — what users got — from the `feat` and `fix` commit
// subjects since the hand-written record ended, grouped by store version (the `vX.Y.Z` tags), never
// typed by hand. The commit hook runs it on every commit, so a commit's own entry appears with the
// next commit (a commit can't list itself); test/changelog.test.js fails when the committed part
// differs from what this writes (it skips a shallow clone, which has no history to read).
//
//   npm run changelog              write it (history up to HEAD)
//   npm run changelog -- --check   only compare, for the history before HEAD (exit 1 if stale)
//
// Headings follow Keep a Changelog: `feat` → Added, `fix` → Fixed, unless the commit body ends with a
// `Changelog:` trailer — Changed, Removed or Security moves it, skip leaves it out (checked by
// scripts/commit-msg-hook.sh). Commits that predate the trailer and should be left out are in
// changelog-skip.json, each with its reason.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const REPO = join(import.meta.dirname, '..', '..');
export const OUT = join(REPO, 'CHANGELOG.md');
// The last commit the hand-written record covers (2026-11-30); generated entries start after it.
export const RECORD_END = 'cbea67ec';
export const SKIP = JSON.parse(readFileSync(join(import.meta.dirname, '..', 'changelog-skip.json'), 'utf8'));
export const TRAILER_VALUES = ['Changed', 'Removed', 'Security', 'skip'];
const ORDER = ['Added', 'Changed', 'Removed', 'Fixed', 'Security'];
export const START = '<!-- changelog:generated — written by hub/scripts/write-changelog.js from the commits; never edit by hand -->';
export const END = '<!-- changelog:record — the hand-written record, up to 2026-12-02, below -->';

const git = (...args) => execFileSync('git', args, { cwd: REPO, encoding: 'utf8' });

// The commits after the record up to `to`, oldest first: { hash, date, subject, trailer }.
export function readCommits(to = 'HEAD') {
  const raw = git('log', '--reverse', '--date=short',
    '--format=%H%x1f%ad%x1f%s%x1f%(trailers:key=Changelog,valueonly,separator=%x2c)%x1e', `${RECORD_END}..${to}`);
  return raw.split('\x1e').map((r) => r.trim()).filter(Boolean).map((r) => {
    const [hash, date, subject, trailer] = r.split('\x1f');
    return { hash, date, subject, trailer: (trailer || '').trim() };
  });
}

// The store versions after the record, oldest first: { name, hash, date }.
export function readVersions(to = 'HEAD') {
  const names = git('tag', '--list', 'v*', '--merged', to, '--sort=v:refname').split('\n').filter(Boolean);
  return names
    .filter((name) => /^v\d+\.\d+\.\d+$/.test(name))
    .map((name) => ({ name, hash: git('rev-list', '-n', '1', name).trim(), date: git('log', '-1', '--format=%ad', '--date=short', name).trim() }));
}

// Which heading an entry goes under, or null when it is left out.
export function headingOf({ hash, subject, trailer }) {
  if (SKIP.some((s) => hash.startsWith(s.commit))) return null;
  const type = subject.match(/^(feat|fix)(\([a-z]+\))?!?: /)?.[1];
  if (!type) return null;
  if (trailer === 'skip') return null;
  if (['Changed', 'Removed', 'Security'].includes(trailer)) return trailer;
  return type === 'feat' ? 'Added' : 'Fixed';
}

const entry = ({ subject, date }) => `- ${subject.replace(/^[a-z]+(\([a-z]+\))?!?: /, '')} (${date})`;

// The generated part, newest section first. `isAncestor(a, b)` tells whether commit a is in b's history.
export function render(commits, versions, latestVersion, isAncestor) {
  const sections = [];
  let rest = commits;
  for (const v of versions) {
    const mine = rest.filter((c) => isAncestor(c.hash, v.hash));
    rest = rest.filter((c) => !mine.includes(c));
    sections.unshift({ title: `## [${v.name.slice(1)}] — ${v.date}`, commits: mine });
  }
  sections.unshift({ title: `## [Unreleased]${latestVersion ? ` (since ${latestVersion.slice(1)})` : ''}`, commits: rest });
  const out = [];
  for (const s of sections) {
    out.push(s.title, '');
    const groups = {};
    for (const c of s.commits) {
      const h = headingOf(c);
      if (h) (groups[h] ||= []).push(entry(c));
    }
    const used = ORDER.filter((h) => groups[h]);
    if (!used.length) out.push('Nothing users notice yet.', '');
    for (const h of used) out.push(`### ${h}`, '', ...groups[h].reverse(), '');
  }
  return out.join('\n').trimEnd();
}

export function generated(to = 'HEAD') {
  const versions = readVersions(to);
  const latest = git('tag', '--list', 'v*', '--merged', to, '--sort=-v:refname').split('\n').find((t) => /^v\d+\.\d+\.\d+$/.test(t));
  const after = versions.filter((v) => isAfterRecord(v.hash));
  return render(readCommits(to), after, latest, (a, b) => isAncestorOf(a, b));
}

function isAncestorOf(a, b) {
  try { execFileSync('git', ['merge-base', '--is-ancestor', a, b], { cwd: REPO }); return true; } catch { return false; }
}
const isAfterRecord = (hash) => hash !== git('rev-parse', RECORD_END).trim() && isAncestorOf(RECORD_END, hash);

// CHANGELOG.md with its generated part replaced (inserted above the record on the first run).
export function withGenerated(file, part) {
  const block = `${START}\n\n${part}\n\n${END}`;
  if (file.includes(START)) return file.replace(new RegExp(`${escape(START)}[\\s\\S]*?${escape(END)}`), block);
  const at = file.indexOf('\n---\n');
  if (at < 0) throw new Error('CHANGELOG.md: no "---" line to put the generated part under');
  return `${file.slice(0, at + 5)}\n${block}\n${file.slice(at + 5)}`;
}
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// The history needed to generate: absent in a shallow clone (a CI checkout), where it can't be checked.
export function historyAvailable() {
  try {
    if (git('rev-parse', '--is-shallow-repository').trim() === 'true') return false;
    git('rev-parse', '--verify', '-q', `${RECORD_END}^{commit}`);
    return true;
  } catch { return false; }
}

// Current when it matches the history before HEAD (written by HEAD's own commit hook) or up to HEAD
// (written by hand after the commit).
export function isCurrent(file = readFileSync(OUT, 'utf8')) {
  return ['HEAD~1', 'HEAD'].some((to) => withGenerated(file, generated(to)) === file);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  if (process.argv.includes('--check')) {
    if (!historyAvailable()) {
      console.log('CHANGELOG.md not checked: no full history here (a shallow clone).');
    } else if (!isCurrent()) {
      console.error('CHANGELOG.md is out of date: run `npm run changelog` in hub/');
      process.exit(1);
    }
  } else {
    const file = readFileSync(OUT, 'utf8');
    const next = withGenerated(file, generated('HEAD'));
    if (next !== file) writeFileSync(OUT, next);
  }
}
