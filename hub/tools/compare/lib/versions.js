// The two versions a comparison runs on, taken from git so nothing is copied by hand.
//   --old <ref>   default origin/vite (what is live)
//   --new <ref>   default "work": this working copy as it is now (the hub pages as last
//                 built: run `npm run build` in hub/ first)
// A ref is anything git understands: a branch, a tag, a commit, HEAD~1…
// Every version, a git ref or the working copy, is named by its content (git's tree hash), so the
// same content is unpacked and built once into the system's temporary folder, and shared.
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync, symlinkSync, utimesSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

export const REPO = execFileSync('git', ['rev-parse', '--show-toplevel'], { cwd: import.meta.dirname, encoding: 'utf8' }).trim();
export const WORK = 'work';
const CACHE = join(tmpdir(), 'i360-compare');

// git's output as it is (encoding null: bytes), and trimmed text.
export const gitRaw = (args, encoding = 'utf8') => execFileSync('git', args, { cwd: REPO, encoding, maxBuffer: 1 << 28 });
const git = (...args) => gitRaw(args).trim();

// --old / --new (and any other --name value) from the command line.
export function options(defaults = {}) {
  const out = { old: 'origin/vite', new: WORK, ...defaults };
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) continue;
    const key = argv[i].slice(2), next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) out[key] = true; else { out[key] = next; i++; }
  }
  return out;
}

const shortSha = (ref) => git('rev-parse', '--short=8', `${ref}^{commit}`);
export const label = (ref) => (ref === WORK ? 'working copy' : `${ref} (${shortSha(ref)})`);

// A version's content name: a ref's tree, or the working copy's files as they are on disk
// (tracked and new, not ignored), written to a throwaway index so the real one is untouched.
const keys = new Map();
export function contentKey(ref) {
  if (!keys.has(ref)) {
    if (ref !== WORK) keys.set(ref, git('rev-parse', `${ref}^{tree}`).slice(0, 12));
    else {
      const index = join(tmpdir(), `i360-compare-index-${process.pid}`);
      const env = { ...process.env, GIT_INDEX_FILE: index };
      try {
        copyFileSync(git('rev-parse', '--path-format=absolute', '--git-path', 'index'), index);   // its file times spare re-reading unchanged files
        execFileSync('git', ['add', '-A'], { cwd: REPO, env, stdio: 'ignore' });
        keys.set(ref, execFileSync('git', ['write-tree'], { cwd: REPO, env, encoding: 'utf8' }).trim().slice(0, 12));
      } finally { rmSync(index, { force: true }); }
    }
  }
  return keys.get(ref);
}

// The cache keeps the KEEP most recently used versions' folders (a folder's time is set on every
// use), the results (out/), the fixtures and any folder still being made (.tmp-); anything else,
// such as an older layout's folders, is removed.
const KEEP = 10;
const ENTRY = /^[0-9a-f]{12}-(hub-pages|src|app)$/;
const KEPT = /^(out|fixtures-.*|.*\.tmp-\d+)$/;
const used = (dir) => { const now = new Date(); utimesSync(dir, now, now); return dir; };
function prune() {
  if (!existsSync(CACHE)) return;
  const names = readdirSync(CACHE);
  const byKey = new Map();   // content name → its folders' latest use
  for (const name of names.filter((n) => ENTRY.test(n))) {
    const key = name.slice(0, 12), t = statSync(join(CACHE, name)).mtimeMs;
    byKey.set(key, Math.max(byKey.get(key) || 0, t));
  }
  const recent = new Set([...byKey].sort((a, b) => b[1] - a[1]).slice(0, KEEP).map(([k]) => k));
  for (const name of names) {
    if (KEPT.test(name) || (ENTRY.test(name) && recent.has(name.slice(0, 12)))) continue;
    rmSync(join(CACHE, name), { recursive: true, force: true });
  }
}

// Makes a cache folder once: `fill` writes into a fresh temporary folder, which is then renamed
// into place, so two scripts making the same version at once never see a half-made folder.
function once(dir, fill) {
  if (existsSync(dir)) return used(dir);
  prune();
  const tmp = `${dir}.tmp-${process.pid}`;
  rmSync(tmp, { recursive: true, force: true });
  mkdirSync(tmp, { recursive: true });
  fill(tmp);
  try { renameSync(tmp, dir); } catch { rmSync(tmp, { recursive: true, force: true }); }   // made meanwhile by another script
  return used(dir);
}

// Unpacks the given paths of a ref (once) and returns the folder.
const unpack = (ref, paths, name) => once(join(CACHE, `${contentKey(ref)}-${name}`), (dir) =>
  execFileSync('sh', ['-c', `git archive "$0" -- "$@" | tar -x -C "${dir}"`, ref, ...paths], { cwd: REPO }));

// The built hub pages (public/md, cse, day; the quran page in the quran Worker's files) and the
// theme site of one version.
export function pages(ref) {
  const root = ref === WORK ? REPO : unpack(ref, ['public', 'hub/theme/site', 'hub/quran/site'], 'hub-pages');
  return { label: label(ref), public: join(root, 'public'), theme: join(root, 'hub/theme/site'), quran: join(root, 'hub/quran/site') };
}

// A version for a script checking several pages: the hub pages, and the app's build when 'app'
// is among them.
export const versionFor = (ref, want) => (want.includes('app') ? { ...pages(ref), ...app(ref) } : pages(ref));

// The app's web build of one version, with Baserow pointed at the fake tables of lib/fakes.js.
// Built with this working copy's node_modules (the versions compared normally share them).
const FAKE_ENV = {
  VITE_BASEROW_URL: 'https://api.baserow.io/api/database/rows/table/',
  VITE_BASEROW_TABLE_SCIENCES: '1', VITE_BASEROW_TABLE_RESOURCES: '2', VITE_BASEROW_TABLE_QURAN: '3',
  VITE_BASEROW_KEY: 'compare', VITE_TRANSLATOR_KEY: '', VITE_TRANSLATOR_URL: '', VITE_PSE_CX: ''
};
export function app(ref) {
  const dist = once(join(CACHE, `${contentKey(ref)}-app`), (out) => {
    let src = REPO;
    if (ref !== WORK) {
      src = unpack(ref, ['.', ':(exclude)android', ':(exclude)ios'], 'src');
      if (!existsSync(join(src, 'node_modules'))) symlinkSync(join(REPO, 'node_modules'), join(src, 'node_modules'));
    }
    // vite build only (the type check is the app's own test, not part of a comparison).
    execFileSync('npx', ['vite', 'build', '--outDir', out, '--emptyOutDir', '--logLevel', 'error'], { cwd: src, env: { ...process.env, ...FAKE_ENV }, stdio: 'inherit' });
  });
  return { label: label(ref), dist, theme: pages(ref).theme };
}

// A folder for screenshots and results: --out, else one per script in the temporary folder.
export function outDir(opts, name) {
  const dir = typeof opts.out === 'string' ? opts.out : join(CACHE, 'out', name);
  mkdirSync(dir, { recursive: true });
  return dir;
}
