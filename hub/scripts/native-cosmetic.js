#!/usr/bin/env node
// Whether a change to native files (NATIVE_PATTERN, scripts/native-pattern.sh) is in comments only:
// the hooks then skip the store and version questions (ARCHITECTURE.md §9). A phone binary can't be
// compared here, so the sources are: each file's two versions must be the same once comments and
// blank lines are left out.
//   - JS and TS (capacitor.config.ts): minified by esbuild, comments dropped.
//   - JSON (package.json, ota-timing.json): the same data, whatever its spacing or key order.
//   - Gradle, Java, Kotlin, Swift, xcconfig: lines that are only a // or /* … */ comment; a //
//     comment ending a line outside strings.
//   - Ruby (Fastfile, Gemfile …), shell, ProGuard, properties, YAML: lines that are only a #
//     comment (not a #! first line, not Ruby's magic comments); a # comment ending a line after a
//     space, outside strings.
//   - XML, plists, storyboards: lines inside <!-- … --> that hold nothing else.
//   - Markdown: never shipped, so always cosmetic. Anything else: byte for byte.
// Any doubt counts as a real change (the question is asked, as without this check): a file added or
// removed, a comment inside a line of code, a file that can't be read.
//
//   node scripts/native-cosmetic.js <base> <head> <file>...    <head> ':' = the staged version
//   exit 0: every file changed in comments only; 1: a real change (each such file printed);
//   2: couldn't tell (a git or usage error)
import { execFileSync } from 'node:child_process';
import { basename, extname, resolve } from 'node:path';
import * as esbuild from 'esbuild';

// Where a comment starts after code: the first match of `marker` outside strings; -1 if none.
const trailingComment = (line, marker) => {
  for (const m of line.matchAll(marker)) if (m.index > 0 && outsideStrings(line, m.index)) return m.index;
  return -1;
};

const C_LIKE = new Set(['.gradle', '.java', '.kt', '.kts', '.swift', '.xcconfig', '.m', '.h', '.c']);
const HASH = new Set(['.rb', '.sh', '.pro', '.properties', '.yml', '.yaml']);
const HASH_NAMES = new Set(['Fastfile', 'Gemfile', 'Appfile', 'Pluginfile', 'Matchfile', 'Podfile']);
const XML = new Set(['.xml', '.plist', '.storyboard', '.xib']);
const RUBY_MAGIC = /^#\s*(frozen_string_literal|encoding|coding|warn_indent)\s*:/;

// Outside any string: every quote before the comment is closed (an even number of each kind, no
// backslash among them).
const outsideStrings = (line, i) => {
  const before = line.slice(0, i);
  if (before.includes('\\')) return false;
  return ['"', "'", '`'].every((q) => before.split(q).length % 2 === 1);
};

/** The lines that count in a C-like file. */
function cLike(text) {
  const out = [];
  let inBlock = false;
  for (const raw of text.split('\n')) {
    let line = raw.trim();
    if (inBlock) {
      const end = line.indexOf('*/');
      if (end === -1) continue;
      inBlock = false;
      line = line.slice(end + 2).trim();
      if (line) out.push(`?${line}`);   // code after a closing */: kept, marked
      continue;
    }
    if (line.startsWith('/*')) {
      const end = line.indexOf('*/', 2);
      if (end === -1) { inBlock = true; continue; }
      line = line.slice(end + 2).trim();
      if (!line) continue;
    }
    if (line.startsWith('//')) continue;
    const at = trailingComment(line, /\/\//g);
    if (at > 0) line = line.slice(0, at).trimEnd();
    if (line) out.push(line);
  }
  return out;
}

/** The lines that count in a # file. */
function hash(text) {
  const out = [];
  text.split('\n').forEach((raw, n) => {
    let line = raw.trimEnd();
    const t = line.trim();
    if (!t) return;
    if (t.startsWith('#') && !(n === 0 && t.startsWith('#!')) && !RUBY_MAGIC.test(t)) return;
    const at = trailingComment(line, /\s#/g);
    if (at > 0) line = line.slice(0, at).trimEnd();
    out.push(line);
  });
  return out;
}

/** The lines that count in an XML file. */
function xml(text) {
  const out = [];
  let inComment = false;
  for (const raw of text.split('\n')) {
    let line = raw.trim();
    if (inComment) {
      const end = line.indexOf('-->');
      if (end === -1) continue;
      inComment = false;
      line = line.slice(end + 3).trim();
      if (line) out.push(`?${line}`);
      continue;
    }
    if (line.startsWith('<!--')) {
      const end = line.indexOf('-->', 4);
      if (end === -1) { inComment = true; continue; }
      line = line.slice(end + 3).trim();
    }
    if (line) out.push(line);
  }
  return out;
}

const sorted = (v) => Array.isArray(v) ? v.map(sorted)
  : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v;

/** Whether two versions of a file differ only in comments (or spacing, where it doesn't count). */
export function cosmetic(path, before, after) {
  if (before === after) return true;
  if (before === null || after === null) return false;   // added or removed
  const ext = extname(path).toLowerCase();
  const name = basename(path);
  try {
    if (ext === '.md') return true;
    if (['.js', '.mjs', '.cjs', '.ts'].includes(ext)) {
      const min = (s) => esbuild.transformSync(s, { loader: ext === '.ts' ? 'ts' : 'js', minify: true, legalComments: 'none' }).code;
      return min(before) === min(after);
    }
    if (ext === '.json' || ext === '.resolved') return JSON.stringify(sorted(JSON.parse(before))) === JSON.stringify(sorted(JSON.parse(after)));
    const same = (f) => JSON.stringify(f(before)) === JSON.stringify(f(after));
    if (C_LIKE.has(ext)) return same(cLike);
    if (HASH.has(ext) || HASH_NAMES.has(name)) return same(hash);
    if (XML.has(ext)) return same(xml);
  } catch {
    return false;
  }
  return false;
}

// A file's text at a commit, or staged (':'); null when it isn't there.
function show(rev, path) {
  try {
    return execFileSync('git', ['show', `${rev === ':' ? '' : rev}:${path}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024 });
  } catch {
    return null;
  }
}

function main([base, head, ...files]) {
  if (!base || !head || !files.length) {
    console.error('usage: node scripts/native-cosmetic.js <base> <head> <file>...');
    return 2;
  }
  try {
    execFileSync('git', ['rev-parse', '--verify', '-q', `${base}^{commit}`], { stdio: 'ignore' });
    if (head !== ':') execFileSync('git', ['rev-parse', '--verify', '-q', `${head}^{commit}`], { stdio: 'ignore' });
  } catch {
    return 2;
  }
  const real = files.filter((f) => !cosmetic(f, show(base, f), show(head, f)));
  for (const f of real) console.log(f);
  return real.length ? 1 : 0;
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) process.exit(main(process.argv.slice(2)));
