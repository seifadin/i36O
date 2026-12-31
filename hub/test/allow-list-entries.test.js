// scripts/list-allow-lists.js (the inventory hub/ALLOW-LISTS.md, written from the tests' own run),
// scripts/allow-list-entries.js and the hooks around it: a new line in the inventory stops the commit,
// the merge and the push unless the maintainer approved exactly it (its fingerprint); a moved or removed
// line, or a merge of an approved one, doesn't; an inventory the check can't read exactly is a doubt,
// which stops too. And the hooks as docs/CONTRIBUTING.md installs them: found in
// the main worktree, so a branch without scripts/ (`pages`) goes through them, and a push without `vite`
// (the released/ tags) passes untouched — nothing needs --no-verify.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fingerprint } from '../scripts/allow-list-entries.js';
import { differences, inventoryText, readInventory } from '../scripts/list-allow-lists.js';

const HUB = join(import.meta.dirname, '..');
const ROOT = join(HUB, '..');
const SCRIPT = join(HUB, 'scripts/allow-list-entries.js');
// Git's own variables (a hook's GIT_DIR, GIT_INDEX_FILE) would point the scratch repos at this one.
const ENV = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_') && k !== 'I360_ALLOW_ENTRY'));

// A scratch repo. git(…) and node(…) give { status, out } (stdout and stderr); ok(…) fails on a non-zero.
function scratch() {
  const dir = mkdtempSync(join(tmpdir(), 'allow-'));
  const spawn = (cmd, args, env = {}) => {
    const r = spawnSync(cmd, args, { cwd: dir, encoding: 'utf8', env: { ...ENV, ...env } });
    return { status: r.status, out: `${r.stdout}${r.stderr}`, stdout: r.stdout };
  };
  const git = (args, env) => spawn('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], env);
  const ok = (args, env) => { const r = git(args, env); assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.out}`); return r.out.trim(); };
  const put = (path, text) => { mkdirSync(dirname(join(dir, path)), { recursive: true }); writeFileSync(join(dir, path), text); };
  const check = (...args) => spawn('node', [SCRIPT, ...args]);
  const commit = (msg = 'test(repo): a change', env) => { ok(['add', '-A']); ok(['commit', '-qm', msg], env); return ok(['rev-parse', 'HEAD']); };
  ok(['init', '-q', '-b', 'vite']);
  return { dir, git, ok, put, check, commit, done: () => rmSync(dir, { recursive: true, force: true }) };
}

// The install lines of docs/CONTRIBUTING.md, run as written.
const INSTALL = readFileSync(join(ROOT, 'docs/CONTRIBUTING.md'), 'utf8').split('\n').filter((l) => l.startsWith("printf '#!/usr/bin/env bash"));

// A scratch repo with the real hooks installed by those lines, the hub's build and changelog stubbed out
// (their own tests cover them), commitlint and the docs checks' settings the repo's.
function hooked() {
  const r = scratch();
  mkdirSync(join(r.dir, 'scripts'), { recursive: true });
  for (const s of ['pre-commit-hook.sh', 'commit-msg-hook.sh', 'pre-push-hook.sh', 'prompt.sh', 'native-pattern.sh', 'fix-ci-scripts-exec-bit.sh', 'release-settings.sh', 'release-records.sh', 'pending-release.sh']) {
    symlinkSync(join(ROOT, 'scripts', s), join(r.dir, 'scripts', s));
  }
  mkdirSync(join(r.dir, 'hub/scripts'), { recursive: true });
  symlinkSync(SCRIPT, join(r.dir, 'hub/scripts/allow-list-entries.js'));
  symlinkSync(join(HUB, 'node_modules'), join(r.dir, 'hub/node_modules'));
  symlinkSync(join(HUB, '.commitlintrc.json'), join(r.dir, 'hub/.commitlintrc.json'));
  // The docs checks' own settings (the inventory is a staged .md file).
  for (const f of ['.markdownlint-cli2.jsonc', '.markdown-link-check.json']) symlinkSync(join(ROOT, f), join(r.dir, f));
  r.put('hub/package.json', '{ "scripts": { "build": "true" } }\n');
  r.put('hub/scripts/write-changelog.js', '\n');
  assert.equal(INSTALL.length, 3, 'CONTRIBUTING.md installs three hooks');
  for (const l of INSTALL) assert.equal(spawnSync('bash', ['-c', l], { cwd: r.dir, env: ENV }).status, 0, l);
  return r;
}

// The inventory as list-allow-lists.js writes it, for these entries of FILE: [list, key, allowed, scope].
const FILE = 'hub/test/x.test.js';
const INV = 'hub/ALLOW-LISTS.md';
const inv = (...entries) => inventoryText(entries.map(([list, key, allowed = true, scope = '', file = FILE]) => ({ file, list, scope, key, allowed })));
const BASE = inv(['A', '2rem', true, 'f.css'], ['A', '3rem', 1, 'f.css'], ['B', 'k', 'p']);
// The fingerprint of these entries of FILE, as the commit-msg hook writes it.
const fp = (...entries) => fingerprint(entries.map(([list, key, allowed = true, scope = '']) => ({ file: FILE, list, scope, key, allowed })));
// BASE with more entries of FILE.
const more = (...entries) => inv(['A', '2rem', true, 'f.css'], ['A', '3rem', 1, 'f.css'], ['B', 'k', 'p'], ...entries);
// The command's exit code and lines for the inventory `after` staged over `before` committed.
function staged(after, before = BASE) {
  const r = scratch();
  r.put(INV, before);
  r.commit();
  r.put(INV, after);
  r.ok(['add', '-A']);
  const { status, out } = r.check('--staged');
  r.done();
  return { status, out: out.trim() };
}

test('the inventory: written and read back exactly; the real one is current in form', () => {
  const entries = [{ file: FILE, list: 'A', scope: 'f.css', key: '2rem', allowed: true }, { file: 'src/x.test.ts', list: 'B', scope: '', key: 'k', allowed: ['p', 2] }];
  assert.deepEqual(readInventory(inventoryText(entries)), [entries[0], entries[1]].sort((a, b) => JSON.stringify(Object.values(a)).localeCompare(JSON.stringify(Object.values(b)))));
  assert.deepEqual(readInventory(inventoryText([])), []);
  const real = readFileSync(join(ROOT, INV), 'utf8');
  assert.equal(inventoryText(readInventory(real)), real, `${INV} is written as list-allow-lists.js writes it (run npm run allow-lists in hub/)`);
  const broken = (text, reason) => assert.throws(() => readInventory(text), reason);
  broken('# no block\n', /not one ```text block/);
  broken(BASE.replace('["hub', '{"hub'), /isn't JSON|isn't \[file/);
  broken(BASE.replace(',true]', ',false]'), /isn't \[file, list, scope, key, allowed\]/);
  broken(BASE.replace('","A","', '", "A","'), /isn't written as this script writes it/);
  broken(`${BASE}\n\`\`\`text\n\`\`\`\n`, /not one ```text block/);
  // Text outside the block, or lines out of order, would be read as nothing: the file as a whole is checked.
  const notWritten = /not as `npm run allow-lists` writes it/;
  broken(`${BASE}["${FILE}","B","","j",true]\n`, notWritten);
  broken(BASE.replace('# Allow-list entries', '# Allow-list entries\n\n["hub/test/x.test.js","B","","j",true]'), notWritten);
  const lines = BASE.split('\n');
  const first = lines.findIndex((l) => l.startsWith('['));
  [lines[first], lines[first + 1]] = [lines[first + 1], lines[first]];
  broken(lines.join('\n'), notWritten);
  broken(`${BASE}\n`, notWritten);
  broken(BASE.replace(/\n/g, '\r\n'), /not one ```text block/);
});

test('the push: an earlier commit an older list-allow-lists.js wrote counts for its entries; the tip must be the whole file', () => {
  const r = scratch();
  const older = BASE.replace('# Allow-list entries', '# The allow-list entries');
  r.put(INV, older);
  const first = r.commit(`test(repo): approved\n\nAllow-list-entry: ${fp(['A', '2rem', true, 'f.css'], ['A', '3rem', 1, 'f.css'], ['B', 'k', 'p'])}`);
  r.put(INV, BASE);
  const tip = r.commit();
  assert.deepEqual(r.check('--push', '--root', tip), { status: 0, out: '', stdout: '' }, 'an older file in history, the current one at the tip');
  r.put(INV, older);
  const back = r.commit();
  const p = r.check('--push', tip, back);
  assert.equal(p.status, 2, p.out);
  assert.match(p.out, /at [0-9a-f]{12}: not as `npm run allow-lists` writes it/, 'the tip in an older form stops');
  assert.equal(r.check('--push', '--root', first).status, 2, 'the same file, pushed as the tip, stops');
  assert.equal(r.check('--push', '', first).status, 2, 'the tip found in the form for commits on no remote too');
  r.done();
});

test('the push: an entry hidden outside the block in an earlier commit is new where the block brings it in', () => {
  const r = scratch();
  r.put(INV, BASE);
  r.commit(`test(repo): approved\n\nAllow-list-entry: ${fp(['A', '2rem', true, 'f.css'], ['A', '3rem', 1, 'f.css'], ['B', 'k', 'p'])}`);
  r.put(INV, `${BASE}["${FILE}","C","","j",true]\n`);
  r.commit();
  r.put(INV, more(['C', 'j']));
  const tip = r.commit();
  const p = r.check('--push', '--root', tip);
  assert.equal(p.status, 1, p.out);
  assert.equal(p.stdout.trim(), `${tip.slice(0, 12)} ${FILE}: C j`);
  r.done();
});

test('a side\'s recorded lists against the inventory: what each lacks', () => {
  const e = (key, file = FILE) => ({ file, list: 'A', scope: '', key, allowed: true });
  const have = [e('a'), e('b'), e('a'), e('x', 'src/y.test.ts')];
  const listed = [e('a'), e('c'), e('x', 'src/y.test.ts')];
  assert.deepEqual(differences('hub', have, listed), { missing: [JSON.stringify([FILE, 'A', '', 'b', true]), JSON.stringify([FILE, 'A', '', 'a', true])].sort(), stale: [JSON.stringify([FILE, 'A', '', 'c', true])] });
  assert.deepEqual(differences('app', have, listed), { missing: [], stale: [] });
});

test('a new line in the inventory is a new entry; a moved line, a removed one or none isn\'t', () => {
  assert.deepEqual(staged(BASE), { status: 0, out: '' });
  assert.deepEqual(staged(inv(['A', '2rem', true, 'f.css'], ['B', 'k', 'p'])), { status: 0, out: '' }, 'removed');
  assert.deepEqual(staged(inv(['A', '2rem', true, 'f.css'], ['A', '3rem', 2, 'f.css'], ['B', 'k', 'p'])), { status: 1, out: `${FILE}: A f.css 3rem` }, 'a changed allowed part');
  assert.deepEqual(staged(inv(['A', '2rem', true, 'f.css'], ['A', '3rem', 1, 'f.css'], ['B', 'k', 'p'], ['B', 'k', 'p'])), { status: 1, out: `${FILE}: B k` }, 'a copy');
  assert.deepEqual(staged(inv(['A', '2rem', true, 'f.css'], ['A', '3rem', 1, 'f.css'], ['B', 'k', 'p', '', 'hub/test/y.test.js'])), { status: 1, out: 'hub/test/y.test.js: B k' }, 'moved to another file: new there');
  assert.deepEqual(staged(BASE, ''), { status: 1, out: `${FILE}: A f.css 2rem\n${FILE}: A f.css 3rem\n${FILE}: B k` }, 'a parent without it holds nothing');
  assert.deepEqual(staged(BASE, BASE.replace('["hub', '{"hub')), { status: 1, out: `${FILE}: A f.css 2rem\n${FILE}: A f.css 3rem\n${FILE}: B k` }, 'a parent it can\'t read counts as holding nothing');
  // A parent an older version of list-allow-lists.js wrote (another header, another order) holds its entries.
  const older = BASE.replace('# Allow-list entries', '# The allow-list entries').split('\n');
  const first = older.findIndex((l) => l.startsWith('['));
  [older[first], older[first + 1]] = [older[first + 1], older[first]];
  assert.deepEqual(staged(BASE, older.join('\n')), { status: 0, out: '' }, 'a parent written another way');
});

test('an inventory it can\'t read exactly, or an entry it can\'t print as one line, is a doubt (exit 2)', () => {
  const doubt = (after, reason) => { const { status, out } = staged(after); assert.equal(status, 2, out); assert.match(out, reason); };
  doubt(BASE.replace('["hub', '{"hub'), /ALLOW-LISTS\.md \(staged\): line 1 of the block isn't JSON/);
  doubt(inv(['B', 'k\nhub/test/x.test.js: B j', 'p']), /an entry it can't print as one line/);
  doubt(inv(['B', 'k\r', 'p']), /an entry it can't print as one line/);
  doubt(`${BASE}["${FILE}","C","","j",true]\n`, /ALLOW-LISTS\.md \(staged\): not as `npm run allow-lists` writes it/);
});

test('the push compares the recorded lists with the pushed commit\'s inventory, never the file on disk', () => {
  const r = scratch();
  r.put(INV, BASE);
  const pushed = r.commit();
  const dir = mkdtempSync(join(tmpdir(), 'allow-rec-'));
  const record = (rows) => writeFileSync(join(dir, `${rows.length}.json`), JSON.stringify({ file: FILE, list: 'C', rows }));
  record([['', 'k', true]]);
  const check = () => spawnSync('node', [join(HUB, 'scripts/list-allow-lists.js'), '--check', 'hub', dir, pushed], { cwd: r.dir, encoding: 'utf8', env: ENV });
  // BASE's own entries recorded too, so the only difference is C k.
  writeFileSync(join(dir, 'base.json'), JSON.stringify({ file: FILE, list: 'A', rows: [['f.css', '2rem', true], ['f.css', '3rem', 1]] }));
  writeFileSync(join(dir, 'b.json'), JSON.stringify({ file: FILE, list: 'B', rows: [['', 'k', 'p']] }));
  let c = check();
  assert.equal(c.status, 1, c.stdout + c.stderr);
  assert.match(c.stdout, /\+ \["hub\/test\/x\.test\.js","C","","k",true\] {3}\(declared by the tests, not in the pushed hub\/ALLOW-LISTS\.md\)/);
  // The line written into the file on disk, never committed: still missing from what is pushed.
  r.put(INV, more(['C', 'k']));
  c = check();
  assert.equal(c.status, 1, 'an inventory left uncommitted doesn\'t count');
  r.commit();
  const fixed = spawnSync('node', [join(HUB, 'scripts/list-allow-lists.js'), '--check', 'hub', dir, 'HEAD'], { cwd: r.dir, encoding: 'utf8', env: ENV });
  assert.equal(fixed.status, 0, fixed.stdout + fixed.stderr);
  rmSync(dir, { recursive: true, force: true });
  r.done();
});

test('a fresh clone checks the whole history (--root), a GitHub-made commit included', () => {
  const r = scratch();
  r.put(INV, BASE);
  r.commit(`test(repo): approved\n\nAllow-list-entry: ${fp(['A', '2rem', true, 'f.css'], ['A', '3rem', 1, 'f.css'], ['B', 'k', 'p'])}`);
  r.put(INV, more(['C', 'k']));
  const web = r.commit('test(repo): made on GitHub, never through the hooks');
  r.put('notes.txt', 'a\n');
  r.commit();
  r.ok(['update-ref', 'refs/remotes/origin/vite', web]);
  assert.equal(r.check('--push', '', 'HEAD').status, 0, 'from the remote\'s tip alone it would be missed');
  assert.deepEqual(r.check('--push', '--root', 'HEAD').out.trim(), `${web.slice(0, 12)} ${FILE}: C k`);
  r.done();
});


test('the hooks: a new entry stops the commit; I360_ALLOW_ENTRY=1 approves exactly it; any other trailer stops', () => {
  const r = hooked();
  r.put(INV, BASE);
  r.commit('test(repo): the lists', { I360_ALLOW_ENTRY: '1' });
  const trailer = () => r.ok(['log', '-1', '--format=%(trailers:key=Allow-list-entry,valueonly)']);
  assert.equal(trailer(), fp(['A', '2rem', true, 'f.css'], ['A', '3rem', 1, 'f.css'], ['B', 'k', 'p']), 'the first commit: all its entries');
  r.put(INV, more(['C', 'k']));
  r.ok(['add', '-A']);
  let c = r.git(['commit', '-qm', 'test(repo): an entry']);
  assert.notEqual(c.status, 0);
  assert.match(c.out, /hub\/test\/x\.test\.js: C k\n.*New allow-list entries above — commit stopped/s);
  // The commit-msg hook judges alone too (the commit `git merge` makes runs no pre-commit).
  writeFileSync(join(r.dir, '.git/MSG'), 'test(repo): an entry\n');
  const alone = spawnSync('bash', ['scripts/commit-msg-hook.sh', '.git/MSG'], { cwd: r.dir, encoding: 'utf8', env: ENV });
  assert.equal(alone.status, 1);
  assert.match(alone.stdout, /C k\n.*without their approval — commit stopped/s);
  // Typed by hand: any value but the fingerprint stops, `approved` and another change's included.
  for (const typed of ['approved', fp(['C', 'j'])]) {
    writeFileSync(join(r.dir, '.git/MSG'), `test(repo): typed\n\nAllow-list-entry: ${typed}\n`);
    const t = spawnSync('bash', ['scripts/commit-msg-hook.sh', '.git/MSG'], { cwd: r.dir, encoding: 'utf8', env: ENV });
    assert.equal(t.status, 1, typed);
    assert.match(t.stdout, /C k\n.*without their approval/s, typed);
  }
  c = r.git(['commit', '-qm', 'test(repo): an entry'], { I360_ALLOW_ENTRY: '1' });
  assert.equal(c.status, 0, c.out);
  assert.equal(trailer(), fp(['C', 'k']));
  assert.equal(r.check('--push', 'HEAD~1', 'HEAD').status, 0, 'the push hook agrees');
  // An amend keeping the approved entries keeps its trailer; one adding another entry stops, and with
  // I360_ALLOW_ENTRY=1 gets the trailer recomputed.
  assert.equal(r.git(['commit', '--amend', '-qm', `test(repo): an entry, reworded\n\nAllow-list-entry: ${fp(['C', 'k'])}`]).status, 0);
  assert.equal(trailer(), fp(['C', 'k']));
  r.put(INV, more(['C', 'k'], ['C', 'j']));
  r.ok(['add', '-A']);
  assert.match(r.git(['commit', '--amend', '--no-edit']).out, /C j\n.*commit stopped/s);
  assert.equal(r.git(['commit', '--amend', '--no-edit'], { I360_ALLOW_ENTRY: '1' }).status, 0);
  assert.equal(trailer(), fp(['C', 'k'], ['C', 'j']));
  assert.equal(r.check('--push', 'HEAD~1', 'HEAD').status, 0);
  // An amend whose new message drops the trailer passes the commit (it reads as a commit adding nothing),
  // the push stops it, and the maintainer's amend approves it again.
  assert.equal(r.git(['commit', '--amend', '-qm', 'test(repo): an entry, a new message']).status, 0);
  assert.equal(r.check('--push', 'HEAD~1', 'HEAD').status, 1);
  assert.equal(r.git(['commit', '--amend', '--no-edit'], { I360_ALLOW_ENTRY: '1' }).status, 0);
  assert.equal(trailer(), fp(['C', 'k'], ['C', 'j']));
  // A trailer on a commit adding no entry stops: it approves nothing.
  r.put('notes.txt', 'a\n');
  r.ok(['add', '-A']);
  assert.match(r.git(['commit', '-qm', `test(repo): no entry\n\nAllow-list-entry: ${fp(['C', 'j'])}`]).out, /isn't the fingerprint of this commit's new allow-list entries \(none against HEAD; as an amend: .*C j; .*C k\)/);
  assert.equal(r.git(['commit', '-qm', 'test(repo): no entry']).status, 0);
  r.done();
});

test('the hooks: a merge bringing an approved entry passes; an evil merge adding one stops', () => {
  const r = hooked();
  r.put(INV, BASE);
  r.commit('test(repo): the lists', { I360_ALLOW_ENTRY: '1' });
  r.ok(['checkout', '-qb', 'side']);
  r.put(INV, more(['C', 'k']));
  r.commit('test(repo): approved on a branch', { I360_ALLOW_ENTRY: '1' });
  r.ok(['checkout', '-q', 'vite']);
  r.put('notes.txt', 'a\n');
  r.commit('test(repo): meanwhile');
  const merge = r.git(['merge', '--no-ff', '-m', 'build(repo): merge side', 'side']);
  assert.equal(merge.status, 0, `the commit-msg hook reads MERGE_HEAD: ${merge.out}`);
  assert.equal(r.check('HEAD').status, 0, 'the merge commit holds nothing new against its parents');
  // An evil merge: an entry neither side has, added while merging.
  r.ok(['reset', '-q', '--hard', 'HEAD~1']);
  r.ok(['merge', '--no-ff', '--no-commit', 'side']);
  r.put(INV, more(['C', 'k'], ['C', 'j']));
  r.ok(['add', '-A']);
  assert.match(r.git(['commit', '-qm', 'build(repo): merge side']).out, /C j\n.*commit stopped/s);
  assert.equal(r.git(['commit', '-qm', 'build(repo): merge side'], { I360_ALLOW_ENTRY: '1' }).status, 0);
  assert.deepEqual(r.check('HEAD').out.trim(), `${FILE}: C j`);
  r.done();
});

test('the push: every pushed commit\'s new entries need their fingerprint, exactly', () => {
  const r = scratch();
  r.put(INV, BASE);
  const base = r.commit();
  r.put(INV, more(['C', 'k']));
  const approved = r.commit(`test(repo): approved\n\nAllow-list-entry: ${fp(['C', 'k'])}`);
  r.put(INV, more(['C', 'k'], ['C', 'j']));
  const picked = r.commit('test(repo): cherry-picked, never through the commit hooks');
  r.put('notes.txt', 'a\n');
  r.commit();
  assert.deepEqual(r.check('--push', base, approved), { status: 0, out: '', stdout: '' }, 'an approved commit');
  const { status, out } = r.check('--push', base, 'HEAD');
  assert.deepEqual({ status, out: out.trim() }, { status: 1, out: `${picked.slice(0, 12)} ${FILE}: C j` });
  // A new branch (no base): the commits on no remote.
  r.ok(['update-ref', 'refs/remotes/origin/vite', approved]);
  assert.equal(r.check('--push', '', 'HEAD').out.trim(), `${picked.slice(0, 12)} ${FILE}: C j`);
  r.ok(['update-ref', 'refs/remotes/origin/vite', picked]);
  assert.equal(r.check('--push', '', 'HEAD').status, 0);
  assert.equal(r.check('--push', 'nope', 'HEAD').status, 2, 'an unknown commit is a doubt');
  assert.equal(r.check('--push', base).status, 2, 'usage');
  // A rewrite that changes what is new (both entries in one commit, as a fixup or a rebase makes it)
  // fails on the old fingerprint; the same entries on another base (a cherry-pick) keep theirs.
  r.ok(['checkout', '-q', base]);
  r.put(INV, more(['C', 'k'], ['C', 'j']));
  const squashed = r.commit(`test(repo): approved\n\nAllow-list-entry: ${fp(['C', 'k'])}`);
  assert.equal(r.check('--push', base, squashed).out.trim(), `${squashed.slice(0, 12)} ${FILE}: C j\n${squashed.slice(0, 12)} ${FILE}: C k`);
  r.ok(['checkout', '-q', base]);
  r.put('other.txt', 'b\n');
  r.commit();
  r.ok(['-c', 'core.hooksPath=/dev/null', 'cherry-pick', approved]);
  assert.equal(r.check('--push', base, 'HEAD').status, 0, 'cherry-picked with its entries: its fingerprint holds');
  // A trailer on a commit with no new entry approves nothing: a doubt, with its reason.
  r.put('other.txt', 'c\n');
  const stray = r.commit(`test(repo): no entry\n\nAllow-list-entry: ${fp(['C', 'k'])}`);
  const s = r.check('--push', 'HEAD~1', stray);
  assert.equal(s.status, 2);
  assert.match(s.out, /approves no new allow-list entry/);
  r.done();
});

test('the hooks trust the exit code: a crash stops the commit, even approved', () => {
  const r = hooked();
  r.put(INV, BASE);
  r.commit('test(repo): the lists', { I360_ALLOW_ENTRY: '1' });
  const head = r.ok(['rev-parse', 'HEAD']);
  rmSync(join(r.dir, 'hub/scripts/allow-list-entries.js'));
  r.put('hub/scripts/allow-list-entries.js', "throw new Error('a crash');\n");
  r.ok(['add', '-A']);
  const c = r.git(['commit', '-qm', 'test(repo): a crash'], { I360_ALLOW_ENTRY: '1' });
  assert.notEqual(c.status, 0, c.out);
  assert.equal(r.ok(['rev-parse', 'HEAD']), head);
  r.done();
});

// Commands a push of `vite` runs (tests, builds, deploys, releases): each leaves a mark if it runs.
function marking(r) {
  const bin = join(r.dir, '.bin');
  mkdirSync(bin);
  for (const cmd of ['npm', 'npx', 'firebase', 'fastlane', 'otakit', 'curl']) {
    writeFileSync(join(bin, cmd), `#!/bin/sh\necho ${cmd} >> "${join(r.dir, '.ran')}"\n`, { mode: 0o755 });
  }
  return { PATH: `${bin}:${process.env.PATH}`, GIT_TRACE: '1' };
}

test('the push hook lets a push without vite (the released/ tags) through untouched and fast', () => {
  const r = hooked();
  const remote = mkdtempSync(join(tmpdir(), 'allow-remote-'));
  r.ok(['init', '-q', '--bare', remote]);
  r.ok(['remote', 'add', 'origin', remote]);
  r.put('notes.txt', 'a\n');
  r.commit();
  r.ok(['tag', '-a', 'released/web', '-m', 'a fingerprint']);
  r.ok(['branch', 'side']);
  const env = marking(r);
  for (const ref of ['refs/tags/released/web', 'side']) {
    const t = Date.now();
    // push.negotiate (a machine's git config may set it) makes git's own push fetch: off, so a fetch
    // in the trace is the hook's.
    const p = r.git(['-c', 'push.negotiate=false', 'push', '--force', 'origin', ref], env);
    assert.equal(p.status, 0, p.out);
    assert.match(p.out, /run_command: .*hooks\/pre-push/, 'the hook ran');
    assert.doesNotMatch(p.out, /→|fetch/, 'no step of the hook, no fetch');
    assert.ok(!existsSync(join(r.dir, '.ran')), 'no test, build or release');
    assert.ok(Date.now() - t < 5000, `fast: ${Date.now() - t} ms`);
  }
  rmSync(remote, { recursive: true, force: true });
  r.done();
});

test('a branch without scripts/ (`pages`, a worktree) commits and pushes through the same hooks', () => {
  const r = hooked();
  const remote = mkdtempSync(join(tmpdir(), 'allow-remote-'));
  r.ok(['init', '-q', '--bare', remote]);
  r.ok(['remote', 'add', 'origin', remote]);
  r.put('notes.txt', 'a\n');
  r.commit();
  const wt = join(r.dir, '.pages');
  r.ok(['worktree', 'add', '-q', '--orphan', '-b', 'pages', wt]);
  writeFileSync(join(wt, 'index.html'), '<meta http-equiv="refresh" content="0; url=https://example.org/">\n');
  const inWt = (args, env = {}) => {
    const p = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], { cwd: wt, encoding: 'utf8', env: { ...ENV, ...env } });
    return { status: p.status, out: `${p.stdout}${p.stderr}` };
  };
  assert.equal(inWt(['add', '-A']).status, 0);
  const bad = inWt(['commit', '-qm', 'GitHub Pages: a forwarding page']);
  assert.notEqual(bad.status, 0, 'commitlint ran');
  assert.match(bad.out, /type may not be empty/);
  writeFileSync(join(wt, 'notes.html'), `see i360${'-'}notes.md\n`);   // split: this file names no private doc
  assert.equal(inWt(['add', '-A']).status, 0);
  assert.match(inWt(['commit', '-qm', 'docs(repo): a forwarding page']).out, /names a private doc — commit stopped/, 'the commit hook ran');
  rmSync(join(wt, 'notes.html'));
  assert.equal(inWt(['add', '-A']).status, 0);
  const ok = inWt(['commit', '-qm', 'docs(repo): a forwarding page']);
  assert.equal(ok.status, 0, ok.out);
  assert.ok(!existsSync(join(wt, 'CHANGELOG.md')), 'no changelog on a branch without one');
  const env = marking(r);
  const p = inWt(['push', 'origin', 'pages'], env);
  assert.equal(p.status, 0, p.out);
  assert.match(p.out, /run_command: .*hooks\/pre-push/, 'the push hook ran');
  assert.ok(!existsSync(join(r.dir, '.ran')), 'no test, build or release');
  rmSync(remote, { recursive: true, force: true });
  r.done();
});

test('a push changing only scripts/ runs the hub\'s tests, which run the hooks', () => {
  const r = hooked();
  const remote = mkdtempSync(join(tmpdir(), 'allow-remote-'));
  r.ok(['init', '-q', '--bare', remote]);
  r.ok(['remote', 'add', 'origin', remote]);
  r.put('notes.txt', 'a\n');
  const base = r.commit();
  // The remote and this clone's last checked commit at the base, so only the next commit decides.
  r.ok(['-c', 'core.hooksPath=/dev/null', 'push', '-q', 'origin', 'vite']);
  r.ok(['update-ref', 'refs/i360/allow-lists-checked', base]);
  r.put('scripts/notes.sh', '#!/usr/bin/env bash\n');
  r.commit();
  const env = marking(r);
  writeFileSync(join(r.dir, '.git/info/exclude'), '.bin/\n.ran\n');
  const p = r.git(['-c', 'push.negotiate=false', 'push', 'origin', 'vite'], env);
  assert.match(p.out, /scripts\/ changed — running the hub's tests/, p.out);
  assert.ok(existsSync(join(r.dir, '.ran')), `the tests ran: ${p.out}`);
  rmSync(remote, { recursive: true, force: true });
  r.done();
});

test('a push to vite, from any ref, stops before any test or build unless the checkout is the pushed commit', () => {
  const r = hooked();
  const remote = mkdtempSync(join(tmpdir(), 'allow-remote-'));
  r.ok(['init', '-q', '--bare', remote]);
  r.ok(['remote', 'add', 'origin', remote]);
  r.put('src/a.js', 'export const a = 1;\n');
  r.commit();
  r.ok(['branch', 'side']);
  r.put('src/a.js', 'export const a = 2;\n');
  r.commit();
  const env = marking(r);
  // The stubs and their marks are this test's, never the checkout's.
  writeFileSync(join(r.dir, '.git/info/exclude'), '.bin/\n.ran\n');
  const push = (...refs) => r.git(['-c', 'push.negotiate=false', 'push', 'origin', ...refs], env);
  for (const [how, change, refs] of [
    ['a changed tracked file', () => r.put('src/a.js', 'export const a = 3;\n'), ['vite']],
    ['an untracked file', () => { r.ok(['checkout', '-q', '--', 'src/a.js']); r.put('notes.md', 'x\n'); }, ['vite']],
    ['another commit checked out', () => { rmSync(join(r.dir, 'notes.md')); r.ok(['checkout', '-q', 'side']); }, ['vite']],
    ['another branch pushed to vite', () => r.ok(['checkout', '-q', 'vite']), ['side:vite']]
  ]) {
    change();
    const p = push(...refs);
    assert.notEqual(p.status, 0, how);
    assert.match(p.out, /isn't the pushed commit .* push stopped:/s, how);
    assert.ok(!existsSync(join(r.dir, '.ran')), `${how}: no test, build or release`);
  }
  // The checkout is the pushed commit: past that check, the hook goes on (the stubbed tests run).
  const p = push('vite');
  assert.doesNotMatch(p.out, /isn't the pushed commit/);
  assert.ok(existsSync(join(r.dir, '.ran')), `the tests ran: ${p.out}`);
  rmSync(remote, { recursive: true, force: true });
  r.done();
});
