// scripts/native-cosmetic.js: a native file changed in whole-line comments only is cosmetic; anything
// else, or any doubt, is a real change.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { isCommentLine } from '../scripts/native-cosmetic.js';

const SCRIPT = join(import.meta.dirname, '../scripts/native-cosmetic.js');

// A scratch repo: `before` committed, `after` staged; the command's exit code for HEAD vs staged.
function staged(path, before, after) {
  const dir = mkdtempSync(join(tmpdir(), 'native-'));
  const git = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: dir, encoding: 'utf8' });
  const put = (text) => { if (text === null) rmSync(join(dir, path), { force: true }); else { mkdirSync(dirname(join(dir, path)), { recursive: true }); writeFileSync(join(dir, path), text); } };
  git('init', '-q');
  writeFileSync(join(dir, 'keep'), '');
  put(before);
  git('add', '-A'); git('commit', '-qm', 'before');
  put(after);
  git('add', '-A');
  try { execFileSync('node', [SCRIPT, 'HEAD', ':', path], { cwd: dir, encoding: 'utf8' }); return 0; } catch (e) { return e.status; } finally { rmSync(dir, { recursive: true, force: true }); }
}
const yes = (path, a, b) => assert.equal(staged(path, a, b), 0, `${path}: should be comments only`);
const no = (path, a, b) => assert.equal(staged(path, a, b), 1, `${path}: should be a real change`);

test('the one comment pattern: //, one-line /* */ and <!-- -->, # with a space', () => {
  for (const l of ['// a', '  //', '/* a */', '<!-- a -->', '# a', '#', '\t# a']) assert.ok(isCommentLine(l), l);
  for (const l of ['#if DEBUG', '#!/bin/sh', '#import x', 'a = 1 // b', '/* a', ' * b', 'let x = 1', '<x/> <!-- a -->', '<!-- a --> <x/> <!-- b -->', '/* a */ x(); /* b */', '/*/', '<!-->', '// a\rcode()', '# a\rb=c', '// a\u2028b()']) assert.ok(!isCommentLine(l), l);
});

test('whole-line comments, in any file type, are comments only', () => {
  yes('android/app/build.gradle', '// one\ndef a = 1\n', '// two\n// three\ndef a = 1\n');
  yes('ios/App/App/AppDelegate.swift', 'let x = 1\n', '/* why */\nlet x = 1\n');
  yes('android/fastlane/Fastfile', '# a\nlane :x do\nend\n', '# b\n\nlane :x do\nend\n');
  yes('ios/App/ci_scripts/ci_post_clone.sh', '#!/bin/sh\n# a\necho hi\n', '#!/bin/sh\n# b\necho hi\n');
  yes('android/app/src/main/AndroidManifest.xml', '<!-- a -->\n<x/>\n', '<!-- b -->\n<x/>\n');
  yes('capacitor.config.ts', '// a\nexport default {};\n', '// b\nexport default {};\n');
});

test('code, and anything in doubt, is a real change', () => {
  no('android/app/build.gradle', 'def a = 1\n', 'def a = 2\n');
  no('android/app/build.gradle', 'def a = 1 // x\n', 'def a = 1 // y\n');              // a comment after code
  no('ios/App/App/AppDelegate.swift', '/* a\n b\n */\nlet x = 1\n', '/* a\n c\n */\nlet x = 1\n');   // inside a multi-line comment
  no('ios/App/App/AppDelegate.swift', '#if DEBUG\nlet x = 1\n#endif\n', '#if RELEASE\nlet x = 1\n#endif\n');
  no('ios/App/ci_scripts/ci_post_clone.sh', '#!/bin/sh\necho hi\n', '#!/bin/bash\necho hi\n');
  no('android/x.yml', 'a:\n  b: 1\n', 'a:\n    b: 1\n');                                   // spacing alone
  no('package.json', '{"version": "0.14.0"}\n', '{"version": "0.14.1"}\n');
  no('ios/fastlane/README.md', 'a\n', 'b\n');                                              // text, not a comment
});

test('a file added or removed is a real change; an unchanged one is not', () => {
  no('android/app/build.gradle', null, 'def a = 1\n');
  no('android/app/build.gradle', 'def a = 1\n', null);
  yes('android/app/build.gradle', 'def a = 1\n', 'def a = 1\n');
});

test('the command: committed and staged versions, exit codes', () => {
  const dir = mkdtempSync(join(tmpdir(), 'native-'));
  const git = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: dir, encoding: 'utf8' });
  const run = (...a) => {
    try { execFileSync('node', [SCRIPT, ...a], { cwd: dir, encoding: 'utf8' }); return 0; } catch (e) { return e.status; }
  };
  git('init', '-q');
  writeFileSync(join(dir, 'a.gradle'), '// one\ndef a = 1\n');
  git('add', '.'); git('commit', '-qm', 'one');
  writeFileSync(join(dir, 'a.gradle'), '// two\ndef a = 1\n');
  git('add', '.');
  assert.equal(run('HEAD', ':', 'a.gradle'), 0, 'staged, comments only');
  git('commit', '-qm', 'two');
  assert.equal(run('HEAD~1', 'HEAD', 'a.gradle'), 0, 'committed, comments only');
  writeFileSync(join(dir, 'a.gradle'), 'def a = 2\n');
  writeFileSync(join(dir, 'b.gradle'), 'def b = 1\n');
  git('add', '.');
  assert.equal(run('HEAD', ':', 'a.gradle', 'b.gradle'), 1, 'a real change and a new file');
  assert.equal(run('nope', ':', 'a.gradle'), 2, 'an unknown commit');
  assert.equal(run('HEAD'), 2, 'no files');
  rmSync(dir, { recursive: true, force: true });
});
