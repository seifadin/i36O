// Runs only the comparison scripts a change needs (lib/select.js decides), two at a time, and
// prints why each was chosen before running it.
//   node run.js [--old <ref>] [--new <ref>] [--all] [--plan] [--no-build] [--out <folder>]
//   --all        every script on every page, whatever changed
//   --plan       print what would run, and why, without running anything
//   --no-build   when --new is the working copy, don't run the hub build first (by default the
//                hub pages are built, since the scripts test them as built)
// Exit code 0 when every script chosen found nothing different, 1 otherwise.
import { execFileSync, spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { dirFingerprint } from '../../scripts/fingerprint.js';
import { REPO, WORK, gitRaw, options, label, pages, app } from './lib/versions.js';
import { BUILT, MULTI, SCRIPTS, select, everything } from './lib/select.js';

const opts = options();

// The files that differ between the two versions (the working copy: its changes and new files).
function changedFiles() {
  const list = (s) => s.split('\n').filter(Boolean);
  if (opts.new !== WORK) return list(gitRaw(['diff', '--name-only', opts.old, opts.new]));
  return [...new Set([...list(gitRaw(['diff', '--name-only', opts.old])), ...list(gitRaw(['ls-files', '--others', '--exclude-standard']))])];
}

// A file as it is in one version (null when it isn't there).
function fileAt(ref, path) {
  try { return ref === WORK ? readFileSync(join(REPO, path)) : gitRaw(['show', `${ref}:${path}`], null); } catch { return null; }
}

if (opts.new === WORK && !opts['no-build']) {
  console.log('Building the hub pages (npm run build in hub/) …');
  execFileSync('npm', ['run', 'build', '--silent'], { cwd: join(REPO, 'hub'), stdio: ['ignore', 'ignore', 'inherit'] });
}

// The app is judged like the hub pages, by what is built: each version's app is built (once, shared
// with the scripts) and their fingerprints compared.
const appDiffers = () => dirFingerprint(app(opts.old).dist) !== dirFingerprint(app(opts.new).dist);
const plan = opts.all ? everything() : select({
  changed: changedFiles(),
  builtDiffers: {
    ...Object.fromEntries(Object.entries(BUILT).map(([page, path]) => {
      const a = fileAt(opts.old, path), b = fileAt(opts.new, path);
      return [page, !a || !b || !a.equals(b)];
    })),
    app: appDiffers()
  }
});

console.log(`compare: ${label(opts.old)} → ${label(opts.new)}`);
for (const [page, reasons] of plan.why) console.log(`  ${page}: ${reasons.slice(0, 3).join(', ')}${reasons.length > 3 ? ` (+${reasons.length - 3} more)` : ''}`);
if (!plan.run.length) { console.log('  Nothing these checks look at differs: no script to run.'); process.exit(0); }
for (const { script, pages: p, whole } of plan.run) console.log(`  → ${script}${MULTI.has(script) ? ` (${p.join(', ')})` : ''}${whole ? ` — ${whole} changed` : ''}`);
if (opts.plan) process.exit(0);

// Unpack and build each version once here, so the scripts running side by side reuse them (the
// cache names each version by its content, lib/versions.js).
pages(opts.old); pages(opts.new);
if (plan.run.some((j) => j.pages.includes('app'))) { app(opts.old); app(opts.new); }

function runOne({ script, pages: p }) {
  const args = [script, '--old', opts.old, '--new', opts.new];
  if (MULTI.has(script) && p.length < SCRIPTS[script].length) args.push('--pages', p.join(','));
  if (typeof opts.out === 'string') args.push('--out', join(opts.out, script.replace(/\.js$/, '')));
  const start = Date.now();
  return new Promise((done) => {
    const child = spawn(process.execPath, args, { cwd: import.meta.dirname });
    let output = '';
    child.stdout.on('data', (d) => { output += d; });
    child.stderr.on('data', (d) => { output += d; });
    child.on('close', (code) => done({ script, code, output, seconds: Math.round((Date.now() - start) / 1000) }));
  });
}

const queue = [...plan.run], results = [];
const worker = async () => {
  while (queue.length) {
    const r = await runOne(queue.shift());
    console.log(`\n── ${r.script} ${r.code ? '✗ differences or errors' : '✓ identical'} (${r.seconds} s)\n${r.output.trimEnd()}`);
    results.push(r);
  }
};
await Promise.all([worker(), worker()]);
const bad = results.filter((r) => r.code).map((r) => r.script);
console.log(`\n${results.length} scripts: ${results.length - bad.length} identical${bad.length ? `, different: ${bad.join(', ')}` : ''}`);
process.exitCode = bad.length ? 1 : 0;
