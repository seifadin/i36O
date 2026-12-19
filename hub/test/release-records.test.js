// scripts/release-records.sh, the push hook's records of what users last received: each store's record
// is the fingerprint of what its build ships (the native files and the bundle), so a store that has a
// build is never sent it again, by the native path or the OTA-failure fallback; and the moved released/
// tags are pushed on every exit of the hook — an error, a stop, a Ctrl-C — once git's own push has ended.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '../..');
const ENV = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
// The hook's own settings and records, as it sources them.
const PRELUDE = ['release-settings.sh', 'native-pattern.sh', 'release-records.sh'].map((f) => `source '${join(ROOT, 'scripts', f)}'`).join('\n');
const GIT_ID = ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false'];

// A scratch repo whose `git push` only writes its arguments to .pushed (every other git command is git's).
function scratch() {
  const dir = mkdtempSync(join(tmpdir(), 'records-'));
  const real = spawnSync('bash', ['-c', 'command -v git'], { encoding: 'utf8' }).stdout.trim();
  mkdirSync(join(dir, '.bin'));
  writeFileSync(join(dir, '.bin/git'), `#!/bin/sh\nif [ "$1" = push ]; then shift; echo "$*" >> "${join(dir, '.pushed')}"; exit 0; fi\nexec "${real}" ${GIT_ID.join(' ')} "$@"\n`);
  chmodSync(join(dir, '.bin/git'), 0o755);
  const env = { ...ENV, PATH: `${join(dir, '.bin')}:${process.env.PATH}` };
  const bash = (script) => {
    const r = spawnSync('bash', ['-c', `set -e\n${PRELUDE}\n${script}`], { cwd: dir, encoding: 'utf8', env });
    return { status: r.status, out: `${r.stdout}${r.stderr}` };
  };
  const ok = (script) => { const r = bash(script); assert.equal(r.status, 0, r.out); return r.out.trim(); };
  ok('git init -q -b vite && echo a > notes.txt && git add -A && git commit -qm one');
  return { dir, env, bash, ok, done: () => rmSync(dir, { recursive: true, force: true }) };
}

test('a store build\'s fingerprint: the native files and the bundle together', () => {
  const r = scratch();
  const fp = (n, b) => r.ok(`store_fingerprint '${n}' '${b}'`);
  assert.match(fp('n1', 'b1'), /^[0-9a-f]{40}$/);
  assert.equal(fp('n1', 'b1'), fp('n1', 'b1'));
  assert.notEqual(fp('n1', 'b1'), fp('n2', 'b1'), 'other native files');
  assert.notEqual(fp('n1', 'b1'), fp('n1', 'b2'), 'another bundle');
  assert.equal(fp('', 'b1'), '');
  assert.equal(fp('n1', ''), '');
  r.done();
});

test('the native files\' fingerprint: kept by a change elsewhere, changed by a native one', () => {
  const r = scratch();
  r.ok('mkdir -p android && echo x > android/a.gradle && echo 1 > ota-timing.json && git add -A && git commit -qm native');
  const at = () => r.ok('LOCAL_SHA=$(git rev-parse HEAD); native_fingerprint');
  const first = at();
  r.ok('echo b >> notes.txt && git commit -qam other');
  assert.equal(at(), first, 'a change outside the native files');
  r.ok('echo y >> android/a.gradle && git commit -qam native2');
  assert.notEqual(at(), first, 'a native file\'s content');
  const second = at();
  r.ok('chmod +x android/a.gradle && git commit -qam mode');
  assert.notEqual(at(), second, 'a native file\'s mode');
  r.done();
});

test('the stores still without a build: each store\'s own record; one that has it is never due', () => {
  const r = scratch();
  const due = (setup = '') => r.ok(`STORE_FP=fp1; TAGS_TO_PUSH=(); ${setup}\nstores_due\necho "due: \${STORES_DUE[*]} | \${STORE_LANES}"`);
  assert.match(due(), /due: google huawei \| fastlane deploy_google && fastlane deploy_huawei$/);
  assert.match(due('mark_released stores-google fp1'), /Google Play already has this build \(released\/stores-google\)\.\ndue: huawei \| fastlane deploy_huawei$/);
  assert.match(due('mark_released stores-huawei fp1'), /due: {2}\|$/, 'both recorded: none due');
  r.ok('git tag -f -a released/stores-google -m fp0 HEAD');
  assert.match(due(), /Huawei AppGallery already has this build.*\ndue: google \| fastlane deploy_google$/s, 'a stale record: due again');
  assert.match(r.ok('STORE_FP=""; stores_due; echo "due: ${STORES_DUE[*]}"'), /due: google huawei$/, 'no fingerprint to compare: both due');
  assert.equal(r.bash('use_store amazon').status, 1, 'an unknown store stops');
  r.done();
});

// Runs `script` as the hook would run it, its parent standing for git's push: the moved tags are pushed
// once that parent has ended. `signal` sends the hook's process group a Ctrl-C (SIGINT) while it waits.
function hookRun(r, script, signal) {
  return new Promise((done) => {
    // The parent runs a command after the hook, so bash can't replace itself with it (the hook's parent
    // must be a process of its own, as git's push is).
    const child = spawn('bash', ['-c', `bash -c 'set -e\n${PRELUDE.replaceAll("'", "'\\''")}\nTAGS_TO_PUSH=()\ntrap push_released_tags EXIT\n${script}'; exit $?`], { cwd: r.dir, env: r.env, detached: true, stdio: 'ignore' });
    if (signal) setTimeout(() => process.kill(-child.pid, signal), 500);
    child.on('exit', (code, sig) => done({ code, sig }));
  });
}
const pushed = async (r, ms = 5000) => {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise((ok) => setTimeout(ok, 100))) {
    if (existsSync(join(r.dir, '.pushed'))) return readFileSync(join(r.dir, '.pushed'), 'utf8').trim();
  }
  return '';
};

test('the moved tags are pushed on every exit — success, an error, a stop, a Ctrl-C — and none when none moved', async () => {
  for (const [how, script, signal] of [
    ['success', 'mark_released web fp1'],
    ['an error (set -e)', 'mark_released web fp1\nfalse'],
    ['a stop (exit 1)', 'mark_released web fp1\nexit 1'],
    ['a Ctrl-C', 'mark_released web fp1\nsleep 5', 'SIGINT']
  ]) {
    const r = scratch();
    const { code, sig } = await hookRun(r, script, signal);
    assert.equal(await pushed(r), '--force origin refs/tags/released/web', `${how} (exit ${code}, ${sig})`);
    assert.equal(r.ok('released_fingerprint web'), 'fp1');
    r.done();
  }
  const r = scratch();
  await hookRun(r, 'exit 1');
  assert.equal(await pushed(r, 2000), '', 'no tag moved: nothing pushed');
  r.done();
});
