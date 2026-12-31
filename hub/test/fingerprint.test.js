// scripts/fingerprint.js and scripts/workers.js: a comment or spacing change keeps a fingerprint,
// anything served changes it; every Worker in the table can be fingerprinted from its owners.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { normalize, normalizeHtml, parseJsonc, dirFingerprint, workerFingerprint } from '../scripts/fingerprint.js';
import { WORKERS } from '../scripts/workers.js';

const HUB = join(import.meta.dirname, '..');
const same = (path, a, b) => assert.equal(String(normalize(path, Buffer.from(a))), String(normalize(path, Buffer.from(b))));
const differ = (path, a, b) => assert.notEqual(String(normalize(path, Buffer.from(a))), String(normalize(path, Buffer.from(b))));

test('JS and CSS: comments and spacing count for nothing, code does', () => {
  same('a.js', 'const a = 1; // one\nexport { a };', '/* the number */\nconst a = 1;\n\nexport { a };');
  differ('a.js', 'const a = 1; export { a };', 'const a = 2; export { a };');
  differ('a.js', 'export const s = "a  b";', 'export const s = "a b";');
  same('a.css', 'p { margin: 1px; } /* size */', 'p{margin:1px}');
  differ('a.css', ':root { --x: 1px; }', ':root { --x: 2px; }');
});

test('HTML: comments and spacing count for nothing; text, tags and inline code do', () => {
  same('p.html', '<p>a</p>\n<!-- note -->\n<p>b</p>', '<p>a</p> <!-- another\nnote --> <p>b</p>');
  same('p.html', '<p>a</p> <!-- x --> <p>b</p>', '<p>a</p> <p>b</p>');
  differ('p.html', '<p>a</p>', '<p>b</p>');
  differ('p.html', '<p>a</p>', '<div>a</div>');
  same('p.html', '<script>// what\nconst a = 1;</script>', '<script>const a = 1;</script>');
  differ('p.html', '<script>const a = 1;</script>', '<script>const a = 2;</script>');
  same('p.html', '<style>/* c */ p { color: red }</style>', '<style>p{color:red}</style>');
  differ('p.html', '<style>p { color: red }</style>', '<style>p { color: blue }</style>');
  // A comment marker inside a script is code; a tag inside a comment is comment.
  differ('p.html', '<script>const s = "<!--"; const t = 1;</script><p>x</p>-->', '<script>const s = "<!--"; const t = 2;</script><p>x</p>-->');
  same('p.html', '<!-- <script>const a = 1;</script> --><p>x</p>', '<p>x</p>');
  // JSON in a script is data, counted as written.
  differ('p.html', '<script type="application/json">{"a": 1}</script>', '<script type="application/json">{"a":1}</script>');
  assert.equal(normalizeHtml('<p>a</p>   <p>b</p>'), '<p>a</p> <p>b</p>');
  // A script's hash in the page's policy follows the script: only the script itself counts.
  const page = (hash, code) => `<meta http-equiv="Content-Security-Policy" content="script-src 'sha256-${hash}'"><script>${code}</script>`;
  same('p.html', page('AAA=', '// one\nconst a = 1;'), page('BBB=', '// two\nconst a = 1;'));
  differ('p.html', page('AAA=', 'const a = 1;'), page('BBB=', 'const a = 2;'));
});

test('other files count byte for byte', () => {
  differ('f.woff2', 'abc', 'abd');
  differ('_headers', '/*\n  Cache-Control: max-age=60', '/*\n  Cache-Control: max-age=61');
});

test('wrangler.jsonc: comments and trailing commas dropped, strings kept', () => {
  assert.deepEqual(parseJsonc('{\n  // the name\n  "name": "x", /* inline */ "url": "https://a//b",\n  "list": [1, 2,],\n}'),
    { name: 'x', url: 'https://a//b', list: [1, 2] });
  assert.deepEqual(parseJsonc('{"s": "a \\" // not a comment"}'), { s: 'a " // not a comment' });
});

test('a built folder: source maps and the left-out paths count for nothing', () => {
  const dir = mkdtempSync(join(tmpdir(), 'fp-dir-'));
  mkdirSync(join(dir, 'assets/screenshots'), { recursive: true });
  writeFileSync(join(dir, 'index.html'), '<p>a</p><!-- one -->');
  writeFileSync(join(dir, 'app.js'), 'export const a=1;');
  writeFileSync(join(dir, 'app.js.map'), '{}');
  writeFileSync(join(dir, 'assets/screenshots/s.png'), 'png');
  const base = dirFingerprint(dir);
  writeFileSync(join(dir, 'index.html'), '<p>a</p><!-- two -->');
  writeFileSync(join(dir, 'app.js.map'), '{"changed":true}');
  assert.equal(dirFingerprint(dir), base);
  const without = dirFingerprint(dir, ['assets/screenshots']);
  writeFileSync(join(dir, 'assets/screenshots/s.png'), 'other');
  assert.notEqual(dirFingerprint(dir), base);
  assert.equal(dirFingerprint(dir, ['assets/screenshots/']), without);
  writeFileSync(join(dir, 'app.js'), 'export const a=2;');
  assert.notEqual(dirFingerprint(dir, ['assets/screenshots']), without);
});

test('a built folder with its host\'s config: a header changed there alone is a difference; spacing is not', () => {
  const dir = mkdtempSync(join(tmpdir(), 'fp-config-'));
  mkdirSync(join(dir, 'dist'));
  writeFileSync(join(dir, 'dist/index.html'), '<p>a</p>');
  const config = join(dir, 'firebase.json');
  const at = (json) => { writeFileSync(config, json); return dirFingerprint(join(dir, 'dist'), [], config); };
  const first = at('{"hosting":{"headers":[{"key":"X-Frame-Options","value":"DENY"}]}}');
  assert.equal(at('{ "hosting": { "headers": [ { "value": "DENY", "key": "X-Frame-Options" } ] } }'), first);
  assert.notEqual(at('{"hosting":{"headers":[{"key":"X-Frame-Options","value":"SAMEORIGIN"}]}}'), first);
  assert.notEqual(dirFingerprint(join(dir, 'dist')), first, 'without the config');
});

test('a Worker: its config, publish script, served files and bundled code all count', async () => {
  const hub = mkdtempSync(join(tmpdir(), 'fp-hub-'));
  mkdirSync(join(hub, 'w/site'), { recursive: true });
  mkdirSync(join(hub, 'w/worker'), { recursive: true });
  const write = (f, s) => writeFileSync(join(hub, f), s);
  write('package.json', JSON.stringify({ scripts: { 'publish-w': 'npx --yes wrangler@1.0.0 deploy --config w/wrangler.jsonc' } }));
  write('w/wrangler.jsonc', '{ "name": "w", "main": "worker/index.js", "assets": { "directory": "./site" } }');
  write('w/site/a.css', 'p { color: red }');
  write('w/worker/index.js', "import { N } from './n.js';\nexport default { fetch: () => new Response(String(N)) };");
  write('w/worker/n.js', 'export const N = 1;');
  const w = { id: 'w', config: 'w/wrangler.jsonc', publish: 'publish-w' };
  const base = await workerFingerprint(w, hub);
  const changed = async (f, s) => { const old = readFileSync(join(hub, f), 'utf8'); write(f, s); const fp = await workerFingerprint(w, hub); write(f, old); return fp; };
  assert.equal(await changed('w/wrangler.jsonc', '{\n  // a note\n  "name": "w", "main": "worker/index.js", "assets": { "directory": "./site" },\n}'), base);
  assert.equal(await changed('w/worker/n.js', '// the number\nexport const N = 1;'), base);
  assert.equal(await changed('w/site/a.css', '/* red */ p{color:red}'), base);
  assert.notEqual(await changed('w/worker/n.js', 'export const N = 2;'), base, 'a file the code imports');
  assert.notEqual(await changed('w/site/a.css', 'p { color: blue }'), base, 'a served file');
  assert.notEqual(await changed('w/wrangler.jsonc', '{ "name": "w", "main": "worker/index.js", "assets": { "directory": "./site" }, "triggers": { "crons": ["* * * * *"] } }'), base, 'the config');
  assert.notEqual(await changed('package.json', JSON.stringify({ scripts: { 'publish-w': 'npx --yes wrangler@2.0.0 deploy --config w/wrangler.jsonc' } })), base, 'the wrangler version');
});

test('the Worker table: every row is complete and points at real owners', async () => {
  const scripts = JSON.parse(readFileSync(join(HUB, 'package.json'), 'utf8')).scripts;
  assert.deepEqual(WORKERS.map((w) => w.id), ['theme', 'hijri', 'quran']);
  for (const w of WORKERS) {
    assert.match(w.origin, /^https:\/\/[a-z0-9-]+\.i36o\.workers\.dev$/, `${w.id}: its address`);
    assert.ok(scripts[w.publish]?.includes(`--config ${w.config}`), `${w.id}: "${w.publish}" publishes ${w.config}`);
    assert.ok(w.label && w.check, `${w.id}: a label and a check`);
    assert.match(await workerFingerprint(w), /^[0-9a-f]{64}$/);
  }
});

test("the app's esbuild is the hub's: release-to-otakit.sh fingerprints with the app's packages", () => {
  const esbuildIn = (lock) => JSON.parse(readFileSync(join(HUB, lock), 'utf8')).packages['node_modules/esbuild']?.version;
  const hub = esbuildIn('package-lock.json');
  assert.ok(hub, 'the hub locks esbuild');
  assert.equal(esbuildIn('../package-lock.json'), hub, 'set the app\'s esbuild (package.json devDependencies) to the hub\'s exact version');
});
