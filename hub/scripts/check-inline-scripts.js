// Every inline script of a page must parse: a syntax error stops the whole page from running
// (it happened once — the Reader didn't start: a line put between an if and its else).
// One check, used by scripts/build.js (refuses to write such a page) and by
// test/pages-parse.test.js (checks the pages as committed), as are the two readers below.
import vm from 'node:vm';

// A page's scripts: [{ attrs, code }], an inline one without attributes. A tag inside a comment is
// none; one never closed runs to the page's end.
const scriptsIn = (html) => [...html.matchAll(/<!--(?:-?>|[\s\S]*?--!?>)|<script\b([^>]*)>([\s\S]*?)(?:<\/script\b[^>]*>|$)/gi)]
  .filter((m) => m[2] !== undefined).map(([, attrs, code]) => ({ attrs: attrs.trim(), code }));
const inlineScripts = (html) => scriptsIn(html).filter((s) => !s.attrs).map((s) => s.code);

// Throws "<label>: inline script N doesn't parse: …" for the first script that doesn't;
// returns how many were checked.
function checkInlineScripts(html, label) {
  const scripts = inlineScripts(html);
  scripts.forEach((code, i) => {
    try { new vm.Script(code, { filename: `${label} (inline script ${i + 1})` }); }
    catch (e) { throw new Error(`${label}: inline script ${i + 1} doesn't parse: ${e.message}`, { cause: e }); }
  });
  return scripts.length;
}

export { checkInlineScripts, inlineScripts, scriptsIn };
