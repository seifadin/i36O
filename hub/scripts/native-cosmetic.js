#!/usr/bin/env node
// Whether a change to native files (NATIVE_PATTERN, scripts/native-pattern.sh) is in comments only:
// the hooks then skip the store and version questions (ARCHITECTURE.md §7). A phone binary can't be
// built and compared here, so the sources are compared instead: git lists each file's changed lines,
// and every one of them must be a whole-line comment (isCommentLine, one rule for every file type)
// or blank. Anything else is a real change: a comment after code, a line inside a multi-line comment,
// a change in spacing alone (it counts in some formats), a file added, removed or renamed, a binary
// file, a git error. A doubt asks the question, as without this check.
//
//   node scripts/native-cosmetic.js <base> <head> <file>...    <head> ':' = the staged version
//   exit 0: every file changed in comments only; 1: a real change (each such file printed);
//   2: couldn't tell (a git or usage error)
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';

// A whole-line comment: // …, a one-line /* … */ or <!-- … -->, or # followed by a space or nothing
// (so #if, #import and a #! first line are code).
export function isCommentLine(line) {
  const l = line.trim();
  if (/[\r\u2028\u2029]/.test(l)) return false;                       // some languages end a line there: code may follow
  const whole = (open, close) => l.startsWith(open) && l.indexOf(close, open.length) === l.length - close.length;
  return l.startsWith('//') || whole('/*', '*/') || whole('<!--', '-->') || /^#(\s|$)/.test(l);
}

/** Whether a `git diff -U0` text changes only whole-line comments and blank lines. */
function onlyComments(diff) {
  for (const line of diff.split('\n')) {
    if (line.startsWith('Binary files ')) return false;
    if (line.startsWith('+++') || line.startsWith('---')) continue;
    if (!line.startsWith('+') && !line.startsWith('-')) continue;
    const text = line.slice(1);
    if (text.trim() && !isCommentLine(text)) return false;
  }
  return true;
}

const git = (args) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024 });

// Whether one file changed in comments only between base and head (':' = staged).
function cosmetic(base, head, file) {
  const range = head === ':' ? ['--cached', base] : [base, head];
  const status = git(['diff', '--name-status', '--no-renames', ...range, '--', file]).trim();
  if (!status) return true;                       // unchanged
  if (!status.startsWith('M')) return false;      // added, removed, type changed
  return onlyComments(git(['diff', '-U0', '--no-color', '--no-ext-diff', '--ignore-blank-lines', ...range, '--', file]));
}

function main([base, head, ...files]) {
  if (!base || !head || !files.length) {
    console.error('usage: node scripts/native-cosmetic.js <base> <head> <file>...');
    return 2;
  }
  let real;
  try {
    git(['rev-parse', '--verify', '-q', `${base}^{commit}`]);
    if (head !== ':') git(['rev-parse', '--verify', '-q', `${head}^{commit}`]);
    real = files.filter((f) => !cosmetic(base, head, f));
  } catch {
    return 2;
  }
  for (const f of real) console.log(f);
  return real.length ? 1 : 0;
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) process.exit(main(process.argv.slice(2)));
