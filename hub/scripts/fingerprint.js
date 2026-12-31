#!/usr/bin/env node
// A fingerprint of what users would receive from a release: the same for two versions that
// differ only in comments or spacing, different when anything served changes. JS and CSS are
// minified (esbuild, comments dropped); HTML loses its comments and spacing outside <script> and
// <style>, whose contents are minified as JS and CSS (a script's sha256 in a Content Security Policy
// is left out: the script itself counts); any other file counts byte for byte;
// source maps are left out. (esbuild keeps a CSS custom property's value as written, so spacing
// there counts.) A Worker's fingerprint also covers its code (bundled and minified as
// for the JS), its wrangler config (comments dropped) and its publish script (the wrangler
// version). The pre-push hook keeps each one in the released/<id> tag (ARCHITECTURE.md §7).
//
//   node scripts/fingerprint.js workers                      a row per Worker, tab-separated:
//                                                            id, label, host, publish script, check, fingerprint
//   node scripts/fingerprint.js dir <folder> [--without <path>] [--config <file>]   a built folder's (e.g.
//                                                            ../dist), with the JSON its host serves it by
//                                                            (../firebase.json: headers, rewrites)
//   node scripts/fingerprint.js app-host                     the app's site (hub/src/sites.js)
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { extname, join, relative, resolve } from 'node:path';
import * as esbuild from 'esbuild';
import { APP_HOST } from '../src/sites.js';
import { WORKERS } from './workers.js';

const HUB = join(import.meta.dirname, '..');
const SOURCE_MAP = /\.map$/;

const minify = (code, loader) => {
  try {
    return esbuild.transformSync(code, { loader, minify: true, legalComments: 'none' }).code;
  } catch {
    return code;   // not parsable as that language: counted as written
  }
};

// An inline script's hash in a Content Security Policy: it follows the script, which is compared itself.
const CSP_HASH = /'sha256-[A-Za-z0-9+/=]+'/g;
const SCRIPT_TYPES = /^(|module|text\/javascript|application\/javascript)$/i;

/** HTML without its comments and spacing; inline scripts and styles minified. Read in one pass,
 * so a comment marker inside a script is code, and a tag inside a comment is comment. */
export function normalizeHtml(html) {
  const out = [];
  let text = '', last = 0;
  const flush = () => { out.push(text.replace(/\s+/g, ' ').replace(CSP_HASH, "'sha256-*'")); text = ''; };
  for (const m of html.matchAll(/<!--[\s\S]*?-->|<(script|style)\b([^>]*)>([\s\S]*?)<\/\1\s*>/gi)) {
    text += html.slice(last, m.index);
    last = m.index + m[0].length;
    const [, tag, attrs, body] = m;
    if (!tag) continue;   // a comment
    flush();
    const type = (/\btype\s*=\s*["']?([^"'\s>]*)/i.exec(attrs) || ['', ''])[1];
    const inner = tag.toLowerCase() === 'style' ? minify(body, 'css') : SCRIPT_TYPES.test(type) ? minify(body, 'js') : body;
    out.push(`<${tag}${attrs.replace(/\s+/g, ' ')}>${inner}</${tag}>`);
  }
  text += html.slice(last);
  flush();
  return out.join('');
}

/** A file's content as it counts for the fingerprint. */
export function normalize(path, bytes) {
  switch (extname(path).toLowerCase()) {
    case '.js': case '.mjs': return minify(bytes.toString('utf8'), 'js');
    case '.css': return minify(bytes.toString('utf8'), 'css');
    case '.html': case '.htm': return normalizeHtml(bytes.toString('utf8'));
    default: return bytes;
  }
}

// Every file under a folder (links followed), as repo-style relative paths, sorted.
function filesUnder(dir, base = dir) {
  return readdirSync(dir).sort().flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? filesUnder(p, base) : [relative(base, p).split('\\').join('/')];
  });
}

/** @param {[string, string | Buffer][]} parts name and content, in a fixed order */
export function digest(parts) {
  const h = createHash('sha256');
  for (const [name, content] of parts) h.update(`${name}\0${content.length}\0`).update(content).update('\0');
  return h.digest('hex');
}

/** A built folder's fingerprint, leaving out source maps and the `without` paths (folders or files); with
 * `config`, a JSON file's content too (its key order and spacing count for nothing). */
export function dirFingerprint(dir, without = [], config = '') {
  const skip = without.map((w) => w.replace(/\/+$/, ''));
  const parts = filesUnder(dir)
    .filter((f) => !SOURCE_MAP.test(f) && !skip.some((w) => f === w || f.startsWith(`${w}/`)))
    .map((f) => [f, normalize(f, readFileSync(join(dir, f)))]);
  if (config) parts.push(['config', JSON.stringify(sorted(parseJsonc(readFileSync(config, 'utf8'))))]);
  return digest(parts);
}

/** JSON with comments (wrangler.jsonc) read as JSON: comments and trailing commas dropped. */
export function parseJsonc(text) {
  let out = '', i = 0;
  while (i < text.length) {
    const c = text[i];
    if (c === '"') {
      const end = /"(?:[^"\\]|\\.)*"/y;
      end.lastIndex = i;
      const m = end.exec(text);
      if (!m) throw new Error('unterminated string');
      out += m[0]; i += m[0].length;
    } else if (text.startsWith('//', i)) {
      while (i < text.length && text[i] !== '\n') i++;
    } else if (text.startsWith('/*', i)) {
      const close = text.indexOf('*/', i + 2);
      i = close === -1 ? text.length : close + 2;
    } else {
      out += c; i++;
    }
  }
  return JSON.parse(out.replace(/,(\s*[}\]])/g, '$1'));
}

const sorted = (v) => Array.isArray(v) ? v.map(sorted)
  : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v;

/** A Worker's fingerprint: its config, publish script, served files and bundled code. */
export async function workerFingerprint(worker, hub = HUB) {
  const configPath = join(hub, worker.config);
  const config = parseJsonc(readFileSync(configPath, 'utf8'));
  const configDir = join(configPath, '..');
  const publish = JSON.parse(readFileSync(join(hub, 'package.json'), 'utf8')).scripts[worker.publish];
  if (!publish) throw new Error(`hub/package.json has no "${worker.publish}" script`);
  const parts = [['config', JSON.stringify(sorted(config))], ['publish', publish]];
  if (config.assets?.directory) {
    const site = resolve(configDir, config.assets.directory);
    for (const f of filesUnder(site)) parts.push([`site/${f}`, normalize(f, readFileSync(join(site, f)))]);
  }
  if (config.main) {
    const { outputFiles } = await esbuild.build({
      entryPoints: [resolve(configDir, config.main)], absWorkingDir: hub, bundle: true, write: false,
      format: 'esm', platform: 'neutral', minify: true, legalComments: 'none', logLevel: 'silent'
    });
    parts.push(['main', outputFiles[0].text]);
  }
  return digest(parts);
}

async function main([command, ...args]) {
  if (command === 'workers') {
    for (const w of WORKERS) {
      console.log([w.id, w.label, new URL(w.origin).host, w.publish, w.check, await workerFingerprint(w)].join('\t'));
    }
  } else if (command === 'dir' && args[0]) {
    const without = [];
    for (let i = 1; i < args.length; i++) if (args[i] === '--without' && args[i + 1]) without.push(args[++i]);
    const config = args.indexOf('--config');
    if (config !== -1 && !args[config + 1]) throw new Error('--config needs a file');
    console.log(dirFingerprint(resolve(args[0]), without, config === -1 ? '' : resolve(args[config + 1])));
  } else if (command === 'app-host') {
    console.log(APP_HOST);
  } else {
    console.error('usage: node scripts/fingerprint.js workers | dir <folder> [--without <path>] [--config <file>] | app-host');
    process.exit(2);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) await main(process.argv.slice(2));
