#!/usr/bin/env node
// The guards' allow-list entries new in a commit (ARCHITECTURE.md §7, The hooks in detail; §8: an
// exception is a decision, never a fix). Every entry the guards allow is written, by the tests' own run,
// into the inventory hub/ALLOW-LISTS.md (hub/scripts/list-allow-lists.js; the push hook stops when it
// differs from the code), so a commit's new entries are read from that one file, never from the tests'
// code. An entry is its file, its list's name, its scope (when the list has scopes), its key and its
// allowed part; the reason never counts. An entry is new when the commit holds it more often than any of
// its parents does. An inventory this script can't read exactly is a doubt; the one being committed or
// pushed (the index, the push's tip) must also be the whole file list-allow-lists.js writes, while an
// earlier commit's, written by an older version of that script, counts for its entries alone (an entry
// hidden outside the block there is new in the commit that brings it in). A parent's is read leniently
// (what can't be read there counts as absent, so it can only make more entries new).
//
// The approval: the trailer `Allow-list-entry: <fingerprint>` (fingerprint(): the first 16 hex of the
// sha256 of the commit's new entries, sorted), written by the commit-msg hook when the maintainer commits
// with I360_ALLOW_ENTRY=1. It approves exactly those entries: a commit with new entries needs the one
// trailer that is their fingerprint, a commit with none needs no trailer; anything else stops. It records
// the maintainer's decision; it doesn't prove who made it (anyone can compute a fingerprint): only the
// maintainer commits, and agents can't (ADR 0077). A commit being made is read two ways, since its hooks
// can't tell an amend: against HEAD (and MERGE_HEAD) and, as an amend, against HEAD's parents; its message
// passes when it is right for either, and the push hook, which knows each commit's parents, judges it exactly.
//
//   node scripts/allow-list-entries.js --staged          the index against HEAD (and MERGE_HEAD, merging);
//       an amend keeping HEAD's approved entries passes (the commit-msg hook judges its message)
//   node scripts/allow-list-entries.js --message <file> [--approve]
//       the commit being made with its message (the commit-msg hook); --approve (I360_ALLOW_ENTRY=1)
//       writes the trailer: against HEAD, or as an amend when nothing is new against HEAD or the message
//       keeps HEAD's trailer
//   node scripts/allow-list-entries.js <commit>          a commit against its parents
//   node scripts/allow-list-entries.js --push <base> <tip>
//       every commit in base..tip (base '': the commits on no remote; '--root': every commit of tip's
//       history) whose new entries lack their fingerprint
//   exit 0: nothing new, or approved (--approve prints what it approved); 1: new entries not approved,
//   one per line, "<file>: <list> [<scope>] <key>" (--push: the commit's sha and a space first); 2: a
//   doubt, a wrong trailer or an error (its reason on stderr). The script checks its own lines: exit 1
//   only when every printed line is an entry line, so a hook trusts its exit code alone.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { INVENTORY, readInventory } from './list-allow-lists.js';

export const TRAILER = 'Allow-list-entry';

/** A reason the entries can't be read exactly. */
export class Doubt extends Error {}

// --- Reading versions from git.
const git = (args) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 });

// The inventory of a tree (a commit, or ':' the index): its entries. Strict: an inventory that can't be
// read exactly, or an unmerged one, is a doubt; `whole`: also a file other than list-allow-lists.js
// writes (the index, the push's tip). Lenient (a parent): absent or unreadable gives nothing, and its
// entries alone count (a file an older version of list-allow-lists.js wrote holds the same).
function treeEntries(rev, lenient, whole = !lenient) {
  if (rev === ':') {
    const stages = git(['ls-files', '-s', '--', INVENTORY]).split('\n').filter(Boolean);
    if (stages.some((l) => l.split(/\s+/)[2] !== '0')) throw new Doubt(`${INVENTORY}: unmerged in the index`);
    if (!stages.length) return [];
  }
  let text;
  try {
    text = git(['cat-file', 'blob', `${rev === ':' ? '' : rev}:${INVENTORY}`]);
  } catch {
    if (lenient || rev === ':') return [];
    // Absent at a commit: nothing is allowed there.
    try { git(["rev-parse", "-q", "--verify", `${rev}^{commit}`]); } catch { throw new Doubt(`${rev}: not a commit`); }
    return [];
  }
  try {
    return readInventory(text, { whole });
  } catch (e) {
    if (lenient) return [];
    throw new Doubt(`${INVENTORY}${rev === ':' ? ' (staged)' : ` at ${rev.slice(0, 12)}`}: ${e.message}`);
  }
}

// An entry's identity: its file, list, scope, key and allowed part (never its reason).
const id = (e) => JSON.stringify([e.file, e.list, e.scope, e.key, e.allowed]);
const count = (entries) => entries.reduce((m, e) => m.set(id(e), (m.get(id(e)) || 0) + 1), new Map());
export const line = (e) => `${e.file}: ${e.list} ${e.scope ? `${e.scope} ` : ''}${e.key}`;

/** The entries of `rev` (':' the index) held more often than in any of `parents`; `whole`: `rev`'s
 *  inventory must be the whole file list-allow-lists.js writes now (the commit being made or pushed). */
export function newEntries(rev, parents, whole = true) {
  const now = treeEntries(rev, false, whole);
  const most = new Map();
  for (const p of parents) for (const [k, n] of count(treeEntries(p, true))) most.set(k, Math.max(most.get(k) || 0, n));
  const out = [];
  for (const [k, n] of count(now)) {
    const extra = n - (most.get(k) || 0);
    if (extra > 0) out.push(...now.filter((e) => id(e) === k).slice(-extra));
  }
  return out;
}

/** The approval of exactly these entries: the first 16 hex of the sha256 of their sorted identities. */
export const fingerprint = (entries) => createHash('sha256').update(entries.map(id).sort().join('\n')).digest('hex').slice(0, 16);

// Right for these new entries: the one trailer that is their fingerprint, or none when there are none.
const rightFor = (entries, values) => (entries.length ? values.length === 1 && values[0] === fingerprint(entries) : values.length === 0);

const parentsOf = (commit) => git(['rev-list', '--parents', '-n', '1', commit]).trim().split(/\s+/).slice(1);
const valuesOf = (text) => text.split('\n').map((l) => l.match(new RegExp(`^${TRAILER}:\\s*(.*?)\\s*$`, 'i'))?.[1]).filter((v) => v !== undefined);
const commitValues = (commit) => git(['show', '-s', `--format=%(trailers:key=${TRAILER},valueonly)`, commit]).split('\n').map((v) => v.trim()).filter(Boolean);
const messageValues = (file) => valuesOf(git(['interpret-trailers', '--parse', file]));

// The commit being made, read against HEAD (and MERGE_HEAD) and, when HEAD exists and no merge is being
// concluded, as an amend against HEAD's parents: [{ entries }, { entries } | undefined], and HEAD's trailers.
function stagedReadings() {
  let head = '';
  try { head = git(['rev-parse', '-q', '--verify', 'HEAD^{commit}']).trim(); } catch { /* the first commit */ }
  let merging = '';
  try { merging = readFileSync(git(['rev-parse', '--git-path', 'MERGE_HEAD']).trim(), 'utf8'); } catch { /* not merging */ }
  const mergeHeads = merging.split('\n').map((s) => s.trim()).filter(Boolean);
  const plain = { entries: newEntries(':', [...(head ? [head] : []), ...mergeHeads]) };
  const amend = head && !mergeHeads.length ? { entries: newEntries(':', parentsOf(head)) } : undefined;
  return { plain, amend, headValues: head ? commitValues(head) : [] };
}

// The trailer for `entries` written into the message file, then read back.
function approve(file, entries, values) {
  if (!entries.length) throw new Doubt(`${TRAILER}: ${values.join(', ')} — the commit holds no new allow-list entry to approve: remove the trailer`);
  const fp = fingerprint(entries);
  git(['interpret-trailers', '--in-place', '--if-exists', 'replace', '--trailer', `${TRAILER}: ${fp}`, file]);
  const now = messageValues(file);
  if (now.length !== 1 || now[0] !== fp) throw new Doubt(`${TRAILER}: more than one in the message — leave none, and commit again`);
}

function main(argv) {
  const [mode, ...rest] = argv;
  let lines;
  let push = false;
  if (mode === '--staged' && !rest.length) {
    const { plain, amend, headValues } = stagedReadings();
    lines = amend?.entries.length && rightFor(amend.entries, headValues) ? [] : plain.entries.map(line);
  } else if (mode === '--message' && rest[0] && (rest.length === 1 || (rest.length === 2 && rest[1] === '--approve'))) {
    const [file, approving] = rest;
    const { plain, amend, headValues } = stagedReadings();
    const values = messageValues(file);
    if (approving) {
      const asAmend = amend && (!plain.entries.length || values.some((v) => headValues.includes(v)));
      const reading = asAmend ? amend : plain;
      if (!rightFor(reading.entries, values)) approve(file, reading.entries, values);
      lines = reading.entries.map(line);
      check(lines, false);
      for (const l of lines) console.log(l);
      return 0;
    }
    if (rightFor(plain.entries, values) || (amend && rightFor(amend.entries, values))) {
      lines = [];
    } else if (plain.entries.length) {
      lines = plain.entries.map(line);
    } else {
      // Nothing new against HEAD, so a trailer is there: right neither for that nor as an amend.
      const asAmend = amend?.entries.length ? `; as an amend: ${amend.entries.map(line).join('; ')}` : '';
      throw new Doubt(`${TRAILER}: ${values.join(', ')} isn't the fingerprint of this commit's new allow-list entries (none against HEAD${asAmend}). Only the commit-msg hook writes it, when the maintainer commits with I360_ALLOW_ENTRY=1`);
    }
  } else if (mode === '--push' && rest.length === 2 && rest[1]) {
    const [base, tip] = rest;
    push = true;
    const range = base === '--root' ? [tip] : base ? [`${base}..${tip}`] : [tip, '--not', '--remotes'];
    const commits = git(['rev-list', '--reverse', ...range]).split('\n').filter(Boolean);
    const stray = [];
    const tipSha = git(['rev-parse', '--verify', `${tip}^{commit}`]).trim();
    lines = commits.flatMap((c) => {
      const found = newEntries(c, parentsOf(c), c === tipSha);
      const values = commitValues(c);
      if (rightFor(found, values)) return [];
      if (!found.length) stray.push(`${c.slice(0, 12)}: ${TRAILER}: ${values.join(', ')} approves no new allow-list entry`);
      return found.map((e) => `${c.slice(0, 12)} ${line(e)}`);
    });
    if (stray.length) throw new Doubt(`${stray.join('\n')}\n  — remove the trailer (git rebase -i, reword)`);
  } else if (mode && !mode.startsWith('-') && !rest.length) {
    git(['rev-parse', '-q', '--verify', `${mode}^{commit}`]);
    lines = newEntries(mode, parentsOf(mode), false).map(line);
  } else {
    console.error('usage: node scripts/allow-list-entries.js --staged | --message <file> [--approve] | <commit> | --push <base> <tip>');
    return 2;
  }
  check(lines, push);
  for (const l of lines) console.log(l);
  return lines.length ? 1 : 0;
}

// The one place an entry line's form is written: every entry prints as one line of that form, or the run
// is a doubt (a key or file name holding a line break or another control character would print more, or
// other, lines than its entries, and a second line could pass for an entry).
function check(lines, push) {
  const form = new RegExp(`^${push ? '[0-9a-f]{12} ' : ''}[^\\s:]+: \\S`);
  const bad = lines.find((l) => /\p{Cc}/u.test(l) || !form.test(l));
  if (bad !== undefined) throw new Doubt(`an entry it can't print as one line (${JSON.stringify(bad)})`);
}

// Run as a command (also through a symlink, as the hooks' tests run it). Every error, a missing package
// included, exits 2.
if (process.argv[1] && realpathSync(resolve(process.argv[1])) === import.meta.filename) {
  let code;
  try {
    code = main(process.argv.slice(2));
  } catch (e) {
    console.error(e instanceof Doubt ? `allow-list entries: ${e.message}` : `allow-list entries couldn't be read: ${e.stderr?.trim() || e.message}`);
    code = 2;
  }
  process.exit(code);
}
