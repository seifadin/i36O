import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as espree from 'espree';
import { Parser } from 'htmlparser2';
import { allowedOk } from '../scripts/list-allow-lists.js';

// The built pages, from hub/: each page source's name and the file its build writes (scripts/build.js).
export const BUILT = { reader: '../public/md/index.html', cse: '../public/cse/index.html', day: '../public/day/index.html', quran: 'quran/site/i360/index.html' };

// Shared by the tests: a stand-in for a fetch() answer (status, headers, body).
// body: an object (json() gives it back as it is, text() its JSON), a string or a Buffer (both
// read as the answer's bytes). text: the answer's text when it differs from body's JSON.
export function reply(status, body, headers = {}, text) {
  const h = new Map(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
  const isBytes = Buffer.isBuffer(body) || typeof body === 'string';
  const buf = Buffer.isBuffer(body) ? body : Buffer.from(text != null ? text : typeof body === 'string' ? body : JSON.stringify(body));
  return {
    status, ok: status >= 200 && status < 300,
    headers: { get: (k) => (h.has(k.toLowerCase()) ? h.get(k.toLowerCase()) : null) },
    json: async () => (isBytes ? JSON.parse(buf.toString('utf8')) : body),
    text: async () => buf.toString('utf8'),
    arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)
  };
}

// A page's HTML without some of its parts, the rest untouched: cut({ comment }) or cut({ tag })
// says which go, an element with all it holds. Read by an HTML parser: a pattern can't tell
// a comment in a script from one in the page.
export function withoutParts(html, cut) {
  let out = '', at = 0, open = null;
  const drop = (from, to) => { out += html.slice(at, from); at = to; };
  const parser = new Parser({
    oncomment: (comment) => { if (!open && cut({ comment })) drop(parser.startIndex, parser.endIndex + 1); },
    onopentag: (tag) => { if (!open && cut({ tag })) open = { tag, from: parser.startIndex, depth: 0 }; else if (open && tag === open.tag) open.depth++; },
    onclosetag: (tag) => { if (open && tag === open.tag && !open.depth--) { drop(open.from, parser.endIndex + 1); open = null; } }
  });
  parser.end(html);
  return out + html.slice(at);
}
// What a page writes as markup: no style, no script; withoutComments: no comment either.
const NOT_MARKUP = ['style', 'script'];
export const markupOf = (html, { withoutComments = false } = {}) => withoutParts(html, ({ comment, tag }) => (tag ? NOT_MARKUP.includes(tag) : withoutComments && comment !== undefined));

// The text of every string and template literal in a script, read by ESLint's own parser: a regex
// can't tell a quote in a comment, a regex literal or a template from a string's own (a stray
// apostrophe made one swallow half a file). A template's pieces come one by one, without `${…}`.
export function stringsOf(code) {
  return espree.tokenize(code, { ecmaVersion: 'latest', sourceType: 'module' })
    .filter((t) => t.type === 'String' || t.type === 'Template')
    .map((t) => (t.type === 'String' ? t.value.slice(1, -1) : t.value.replace(/^[`}]/, '').replace(/(\$\{|`)$/, '')));
}

/**
 * @typedef {string | number | true | (string | number)[]} Allowed
 * @typedef {[Allowed, string]} Entry
 * @typedef {{ [key: string]: Entry } | { [scope: string]: { [key: string]: Entry } }} Entries
 * @typedef {string[] | { [key: string]: unknown }} Found
 */

// A guard's allow-list (ARCHITECTURE.md §8: an exception is a decision, recorded with its reason), one
// shape for every guard: { key: [allowed, reason] }, or one level of scopes (a file, a page) around
// them: { scope: { key: [allowed, reason] } }. `allowed` is
// what the guard finds for the key, written as a literal — a count, a list of properties, or true where
// the guard only asks whether it's there; the reason is any non-empty string. What the guard finds is
// compared with it: a key it finds that isn't listed (or with another value) is unlisted; a listed key
// it no longer finds is unused. Both fail the guard, each with the guard's own message.
/** @param {string} name @param {Entries} given */
function allowList(name, given) {
  // One copy, taken now, of the list's own keys only, in objects without a prototype, down to each
  // entry and its allowed part, each read once and frozen: what the guard allows is exactly what is
  // recorded (a key read through a prototype, a getter's later answer, a Proxy or a later change to the
  // caller's arrays would allow what the copy doesn't hold).
  const own = (o) => Object.assign(Object.create(null), ...Object.keys(o).map((k) => ({ [k]: o[k] })));
  const top = own(given);
  const values = Object.values(top);
  const scoped = values.length > 0 && typeof values[0] === 'object' && values[0] !== null && !Array.isArray(values[0]);
  if (scoped) for (const k of Object.keys(top)) if (top[k] && typeof top[k] === 'object' && !Array.isArray(top[k])) top[k] = own(top[k]);
  const entries = top;
  /** @type {{ [scope: string]: { [key: string]: Entry } }} */
  const byScope = scoped ? /** @type {any} */ (entries) : own({ '': entries });
  for (const [scope, list] of Object.entries(byScope)) {
    if (!list || typeof list !== 'object' || Array.isArray(list)) throw new Error(`${name}: ${scope} — every entry is key: [allowed, reason], or every one sits in a scope { key: [allowed, reason] }`);
    for (const [key, raw] of Object.entries(list)) {
      const where = `${name}: ${scope ? `${scope} ` : ''}${key}`;
      if (!Array.isArray(raw) || raw.length !== 2) throw new Error(`${where} — an entry is [allowed, reason]`);
      const [a, why] = raw;
      const entry = Object.freeze([Array.isArray(a) ? Object.freeze([...a]) : a, why]);
      if (!allowedOk(entry[0])) throw new Error(`${where} — its allowed part is true, a string, a finite number, or a list of strings and finite numbers`);
      if (typeof entry[1] !== 'string' || !entry[1].trim()) throw new Error(`${where} needs its reason`);
      list[key] = entry;
    }
    Object.freeze(list);
  }
  /** @param {string} [scope] @returns {{ [key: string]: Allowed }} */
  const allowed = (scope) => {
    if (scoped && scope === undefined) throw new Error(`${name}: lists by scope — name one`);
    if (!scoped && scope !== undefined && values.length) throw new Error(`${name}: has no scopes`);
    return Object.assign(Object.create(null), Object.fromEntries(Object.entries(byScope[scope ?? ''] || {}).map(([k, [a]]) => [k, a])));
  };
  /** @param {Found} found @returns {[string, unknown][]} */
  const pairs = (found) => (Array.isArray(found) ? found.map((k) => [k, true]) : Object.entries(found));
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const list = {
    name,
    /** Every entry as [scope, key, allowed] (scope '' when the list has none). @returns {[string, string, Allowed][]} */
    rows: () => Object.entries(byScope).flatMap(([scope, l]) => Object.entries(l).map(([k, [a]]) => /** @type {[string, string, Allowed]} */ ([scope, k, a]))),
    /** The scopes listed (a scope may list nothing). @returns {string[]} */
    scopes: () => (scoped ? Object.keys(entries) : []),
    /** The keys listed. @param {string} [scope] @returns {string[]} */
    keys: (scope) => Object.keys(allowed(scope)),
    allowed,
    /** What `found` holds that isn't listed: its key, or `key: value` where the listed value differs. @param {Found} found @param {string} [scope] @returns {string[]} */
    unlisted(found, scope) {
      const a = allowed(scope);
      return pairs(found).filter(([k, v]) => !Object.hasOwn(a, k) || !same(v, a[k])).map(([k, v]) => (v === true ? k : `${k}: ${JSON.stringify(v)}`));
    },
    /** The listed keys `found` no longer holds. @param {Found} found @param {string} [scope] @returns {string[]} */
    unused(found, scope) {
      const keys = new Set(pairs(found).map(([k]) => k));
      return Object.keys(allowed(scope)).filter((k) => !keys.has(k));
    },
    /** Both fail, each with the guard's message (`unused` defaults to `unlisted`'s). @param {Found} found @param {{ scope?: string, unlisted?: string, unused?: string }} [messages] */
    check(found, { scope, unlisted, unused = unlisted } = {}) {
      assert.deepEqual(list.unlisted(found, scope), [], unlisted);
      assert.deepEqual(list.unused(found, scope), [], unused);
    }
  };
  return Object.freeze(list);
}

// The repo's root: the recorded files are named from it.
const ROOT = fileURLToPath(new URL('../..', import.meta.url));

/**
 * A guard's real allow-list, declared beside its guard: exceptions(import.meta.url, 'NAME', { … }). When
 * the tests run with I360_ALLOW_LISTS_RECORD set to a folder (hub/scripts/list-allow-lists.js, the push
 * hook), its entries, as they are at run time, are written there; they must equal the inventory
 * hub/ALLOW-LISTS.md, whose new lines are the maintainer's decision (ARCHITECTURE.md §7, The hooks in
 * detail). A sample list a test builds to try a guard or this helper is planted(), never recorded.
 * @param {string} url the declaring file's import.meta.url @param {string} name @param {Entries} entries
 */
export function exceptions(url, name, entries) {
  if (typeof url !== 'string' || !url.startsWith('file:')) {
    throw new Error(`${name}: declared as exceptions(import.meta.url, '${name}', { … }) — the file it's in is part of each entry`);
  }
  const list = allowList(name, entries);
  const dir = process.env.I360_ALLOW_LISTS_RECORD;
  if (dir) {
    const file = relative(ROOT, fileURLToPath(url)).split(sep).join('/');
    writeFileSync(join(dir, `${randomUUID()}.json`), JSON.stringify({ file, list: name, rows: list.rows() }));
  }
  return list;
}

/** A sample list a test builds to try a guard or this helper: the same list, never recorded. @param {string} name @param {Entries} entries */
export const planted = (name, entries) => allowList(name, entries);
