#!/usr/bin/env node
// The inventory of the guards' allow-list entries, hub/ALLOW-LISTS.md (ARCHITECTURE.md §7, The hooks in
// detail; §8): every entry a real list declares through exceptions() (hub/test/helpers.js), read from the
// tests' own run, never from their code — the lists as they are at run time, whatever the code's form. A
// new line in it is the maintainer's decision (hub/scripts/allow-list-entries.js reads it from a commit;
// docs/CONTRIBUTING.md, Commits); the push hook stops when the code's lists and the inventory differ.
//
//   node scripts/list-allow-lists.js                     (npm run allow-lists) runs the hub's and the
//       app's tests with I360_ALLOW_LISTS_RECORD and writes the inventory from what they declared
//   node scripts/list-allow-lists.js --check <hub|app> <folder> <commit>
//       compares the lists one side's tests recorded in <folder> with that side's lines in the
//       inventory at <commit> (the pushed one, whose files the tests ran on); exit 1, with both
//       differences, when they differ
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

export const INVENTORY = 'hub/ALLOW-LISTS.md';
const ROOT = resolve(import.meta.dirname, '../..');
const FENCE = '```';

// Each side: its tests' command (from the repo root) and the files its entries are declared in.
const SIDES = {
  hub: { cwd: 'hub', command: ['npm', ['test', '--silent']], owns: (file) => file.startsWith('hub/') },
  app: { cwd: '.', command: ['npm', ['test', '--silent']], owns: (file) => !file.startsWith('hub/') }
};

// An entry's allowed part, written as a literal JSON keeps exactly: true, a string, a finite number, or a
// list of strings and finite numbers. One rule for exceptions() (hub/test/helpers.js) and the inventory.
const plain = (x) => typeof x === 'string' || Number.isFinite(x);
export const allowedOk = (v) => v === true || plain(v) || (Array.isArray(v) && v.every(plain));

/** One entry's line: [file, list, scope, key, allowed] as JSON. */
const lineOf = (e) => JSON.stringify([e.file, e.list, e.scope, e.key, e.allowed]);

/** The inventory's entries: [{ file, list, scope, key, allowed }]. A line it can't read exactly throws;
 *  so does, unless `whole` is false, a file other than this script writes for them. A parent's, an
 *  earlier commit's in a push's range and <commit>'s are read with `whole: false`: one an older version
 *  of this script wrote holds the same entries. */
export function readInventory(text, { whole = true } = {}) {
  const parts = text.split(`\n${FENCE}`);
  if (parts.length !== 3 || !/^text(\n|$)/.test(parts[1])) throw new Error(`not one ${FENCE}text block`);
  const entries = parts[1].replace(/^text\n?/, '').split('\n').filter((l) => l !== '').map((l, i) => {
    let v;
    try { v = JSON.parse(l); } catch { throw new Error(`line ${i + 1} of the block isn't JSON`); }
    const ok = Array.isArray(v) && v.length === 5 && v.slice(0, 4).every((s) => typeof s === 'string') && v[0] && v[1] && v[3] && allowedOk(v[4]);
    if (!ok) throw new Error(`line ${i + 1} of the block isn't [file, list, scope, key, allowed]`);
    if (lineOf({ file: v[0], list: v[1], scope: v[2], key: v[3], allowed: v[4] }) !== l) throw new Error(`line ${i + 1} of the block isn't written as this script writes it`);
    return { file: v[0], list: v[1], scope: v[2], key: v[3], allowed: v[4] };
  });
  // The whole file, too: text outside the block, or lines out of order, would be read as nothing.
  if (whole && inventoryText(entries) !== text) throw new Error(`not as \`npm run allow-lists\` writes it (text outside the block, or lines out of order): write it again with that command`);
  return entries;
}

/** The entries one or both sides' tests recorded in `dir`. */
export function recorded(dir) {
  return readdirSync(dir).filter((f) => f.endsWith('.json')).flatMap((f) => {
    const { file, list, rows } = JSON.parse(readFileSync(join(dir, f), 'utf8'));
    return rows.map(([scope, key, allowed]) => ({ file, list, scope, key, allowed }));
  });
}

/** The inventory's text for these entries, sorted. */
export function inventoryText(entries) {
  const lines = entries.map(lineOf).sort();
  return `# Allow-list entries

Every entry the guards allow, one per line as \`[file, list, scope, key, allowed]\`: written by
\`npm run allow-lists\` in hub/ (scripts/list-allow-lists.js) from the tests' own run, never by hand.
A new line is an exception, which only the maintainer decides (ARCHITECTURE.md §7, The hooks in
detail; docs/CONTRIBUTING.md, Commits).

${FENCE}text
${lines.join('\n')}${lines.length ? '\n' : ''}${FENCE}
`;
}

/** What one side's recorded lists and its inventory lines don't share: { missing, stale } (lines). */
export function differences(side, have, inventory) {
  const mine = (entries) => entries.filter((e) => SIDES[side].owns(e.file)).map(lineOf).sort();
  const rest = mine(inventory);
  const missing = [];
  for (const l of mine(have)) {
    const at = rest.indexOf(l);
    if (at >= 0) rest.splice(at, 1); else missing.push(l);
  }
  return { missing, stale: rest };
}

function write() {
  const dir = mkdtempSync(join(tmpdir(), 'allow-lists-'));
  try {
    for (const [side, { cwd, command: [cmd, args] }] of Object.entries(SIDES)) {
      console.log(`→ Running the ${side}'s tests, recording its allow-lists...`);
      const run = spawnSync(cmd, args, { cwd: join(ROOT, cwd), stdio: 'inherit', env: { ...process.env, I360_ALLOW_LISTS_RECORD: dir } });
      if (run.status !== 0) {
        console.error(`✗ The ${side}'s tests failed (above): fix them, then run this again. ${INVENTORY} is unchanged.`);
        return 1;
      }
    }
    writeFileSync(join(ROOT, INVENTORY), inventoryText(recorded(dir)));
    console.log(`✓ ${INVENTORY} written. A new line in it is the maintainer's decision (docs/CONTRIBUTING.md, Commits).`);
    return 0;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function check(side, dir, commit) {
  const committed = execFileSync('git', ['cat-file', 'blob', `${commit}:${INVENTORY}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const { missing, stale } = differences(side, recorded(dir), readInventory(committed));
  if (!missing.length && !stale.length) return 0;
  for (const l of missing) console.log(`  + ${l}   (declared by the tests, not in the pushed ${INVENTORY})`);
  for (const l of stale) console.log(`  - ${l}   (in the pushed ${INVENTORY}, declared by no test)`);
  return 1;
}

// Run as a command (also through a symlink). Every error exits 2.
if (process.argv[1] && realpathSync(resolve(process.argv[1])) === import.meta.filename) {
  const [mode, side, dir, commit] = process.argv.slice(2);
  let code;
  try {
    if (mode === undefined) code = write();
    else if (mode === '--check' && side in SIDES && dir && commit) code = check(side, dir, commit);
    else { console.error('usage: node scripts/list-allow-lists.js [--check <hub|app> <folder> <commit>]'); code = 2; }
  } catch (e) {
    console.error(`allow-lists: ${e.stderr?.trim() || e.message}`);
    code = 2;
  }
  process.exit(code);
}
