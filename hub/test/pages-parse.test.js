// The built pages' inline scripts all parse (scripts/check-inline-scripts.js, the same check the build
// runs), and each page's Content Security Policy allows exactly them: a script changed without its hash
// is one no browser runs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { checkInlineScripts, inlineScripts, scriptsIn } from '../scripts/check-inline-scripts.js';
import { BUILT } from './helpers.js';

const hashesOf = (html) => inlineScripts(html).map((code) => `'sha256-${createHash('sha256').update(code, 'utf8').digest('base64')}'`).sort();
const allowedBy = (html) => ((/http-equiv="Content-Security-Policy" content="[^"]*?script-src ([^;"]*)/.exec(html) || [])[1] || '').split(' ').sort();

for (const [page, file] of Object.entries(BUILT)) {
  const html = fs.readFileSync(path.join(import.meta.dirname, '..', file), 'utf8');
  test(`the built ${page} page's inline scripts all parse`, () => {
    assert.ok(checkInlineScripts(html, page) > 0, `${page}: no inline scripts found`);
  });
  test(`the built ${page} page's policy allows its own scripts, and no other`, () => {
    assert.deepEqual(allowedBy(html), hashesOf(html), `${page}: edited by hand? Build it: npm run build`);
  });
}

test('the check catches a script that does not parse', () => {
  assert.throws(() => checkInlineScripts('<script>if (a) { b(); }\nc();\nelse d();</script>', 'x'), /x: inline script 1 doesn't parse/);
  assert.equal(checkInlineScripts('<script>if (a) { b(); } else d();</script>', 'x'), 1);
});

test('a page\'s scripts are read as a browser does', () => {
  for (const [html, want] of [['<script>a()</script>', [['', 'a()']]], ['<SCRIPT>a()</SCRIPT >', [['', 'a()']]], ['<!-- the <script defer> tag --><script>a()</script>', [['', 'a()']]],
    ['<script src = "x.js"></script>', [['src = "x.js"', '']]], ['<p></p><script src="x.js">', [['src="x.js"', '']]], ['<script>"<!--"</script><script>b()</script>', [['', '"<!--"'], ['', 'b()']]], ['<!--><script>a()</script><!-- -->', [['', 'a()']]], ['<p>', []]]) {
    assert.deepEqual(scriptsIn(html).map((s) => [s.attrs, s.code]), want, html);
  }
  assert.deepEqual(inlineScripts('<script defer>a()</script><script>b()</script>'), ['b()']);
});

test('the policy check sees a script changed after its build', () => {
  const page = (code, hashed) => `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src ${hashesOf(`<script>${hashed}</script>`)[0]}; img-src 'none'"><script>${code}</script>`;
  assert.deepEqual(allowedBy(page('a()', 'a()')), hashesOf(page('a()', 'a()')));
  assert.notDeepEqual(allowedBy(page('b()', 'a()')), hashesOf(page('b()', 'a()')));
});
