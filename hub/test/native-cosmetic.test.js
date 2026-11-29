// scripts/native-cosmetic.js: a native file changed in comments only is cosmetic; anything else,
// or any doubt, is a real change.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cosmetic } from '../scripts/native-cosmetic.js';

const yes = (path, a, b) => assert.equal(cosmetic(path, a, b), true, `${path}: should be cosmetic`);
const no = (path, a, b) => assert.equal(cosmetic(path, a, b), false, `${path}: should be a real change`);

test('TS (capacitor.config.ts): comments count for nothing, code does', () => {
  yes('capacitor.config.ts', '// a\nconst x = 1;\nexport default x;', '/* b\n c */\nconst x = 1;\nexport default x;');
  no('capacitor.config.ts', 'const x = 1;\nexport default x;', 'const x = 2;\nexport default x;');
  no('capacitor.config.ts', 'const s = "a // b";', 'const s = "a // c";');
});

test('JSON: spacing and key order count for nothing, values do', () => {
  yes('package.json', '{"a": 1, "b": [1, 2]}', '{\n  "b": [1,2],\n  "a": 1\n}');
  no('package.json', '{"version": "0.14.0"}', '{"version": "0.14.1"}');
  no('package.json', '{"a": 1}', '{"a": 1');
});

test('Gradle, Swift: // and /* */ comment lines and a trailing // after code', () => {
  yes('android/app/build.gradle', '// one\n// two\ndef a = 1\n', '// other\ndef a = 1  // why\n');
  yes('ios/App/App/AppDelegate.swift', '/* a\n   b */\nlet x = 1\n', '/*\n c\n */\nlet x = 1\n\n');
  no('android/app/build.gradle', 'def a = 1', 'def a = 2');
  // A // inside a string is code: its change counts.
  no('android/app/build.gradle', "url 'https://a/b'", "url 'https://a/c'");
  yes('android/app/build.gradle', "url 'https://a/b' // x", "url 'https://a/b' // y");
  // Code after a closing */ on the same line counts.
  no('ios/App/App/AppDelegate.swift', '/* a\n */ let x = 1', '/* a\n */ let x = 2');
});

test('Ruby, shell, ProGuard, properties: # comment lines and a trailing # after a space', () => {
  yes('android/fastlane/Fastfile', '# a\nlane :x do\n  sh("y")\nend\n', '# b\n# c\nlane :x do\n  sh("y") # run\nend\n');
  yes('ios/App/ci_scripts/ci_post_clone.sh', '#!/bin/sh\n# a\necho hi\n', '#!/bin/sh\n# b\necho hi\n');
  yes('android/app/proguard-rules.pro', '# a\n-repackageclasses\n', '# b\n\n-repackageclasses\n');
  no('android/fastlane/Fastfile', 'lane :x do\nend', 'lane :y do\nend');
  no('ios/App/ci_scripts/ci_post_clone.sh', '#!/bin/sh\necho hi', '#!/bin/bash\necho hi');
  no('android/fastlane/Fastfile', '# frozen_string_literal: true\nx = 1', 'x = 1');
  no('ios/App/ci_scripts/ci_post_clone.sh', 'echo "a #b"', 'echo "a #c"');
  no('android/gradle.properties', 'a=1', 'a=2');
});

test('XML and plists: comment lines only', () => {
  yes('android/app/src/main/AndroidManifest.xml', '<!-- a -->\n<x/>\n', '<!--\n b\n-->\n<x/>\n');
  no('android/app/src/main/AndroidManifest.xml', '<x a="1"/>', '<x a="2"/>');
  no('ios/App/App/Info.plist', '<string>1</string><!-- a -->', '<string>1</string><!-- b -->');
});

test('Markdown is never shipped; anything else, added or removed, counts', () => {
  yes('ios/fastlane/README.md', 'a', 'b');
  no('android/app/src/main/res/drawable/a.png', 'abc', 'abd');
  no('android/app/build.gradle', null, 'def a = 1');
  no('android/app/build.gradle', 'def a = 1', null);
  yes('android/app/build.gradle', 'def a = 1', 'def a = 1');
});

test('the command: committed and staged versions, exit codes', () => {
  const dir = mkdtempSync(join(tmpdir(), 'native-'));
  const git = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: dir, encoding: 'utf8' });
  const run = (...a) => {
    try { execFileSync('node', [join(import.meta.dirname, '../scripts/native-cosmetic.js'), ...a], { cwd: dir, encoding: 'utf8' }); return 0; } catch (e) { return e.status; }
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
});
