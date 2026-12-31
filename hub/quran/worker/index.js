// quran Worker (quran.i36o.workers.dev): tanzil's Quran Navigator served from our own address,
// so the i360 page there (sprint 3, under /i360/) can read the verse being shown.
//
//   /php/get-aya.php, /php/search.php  answered here from the lib site (data.js) — tanzil's own
//                                      scripts refuse requests from other sites, and are never called
//   /i360/                             the i360 page (site/i360/index.html, built by scripts/build.js
//                                      from src/quran.src.html; served as a static file, not by this code)
//   /i360/health                       200 {ok, pageVersion, texts, exegesis} when the data can be
//                                      served, 503 {ok: false, error} when not (the page then shows
//                                      tanzil's official embed instead)
//   /i360/exegesis                     the exegesis index (src/exegesis.js's rows) for «تفسير»
//                                      Any other method, or another spelling of their path (a
//                                      doubled slash, say): 405, never passed on to tanzil.net
//   anything else                      tanzil.net, passed through unchanged; a redirect to
//                                      tanzil.net is pointed back at this address; 502 when
//                                      tanzil.net can't be reached
//
// The lib site is reached through a service binding (wrangler.jsonc, LIB): a Worker can't fetch
// another workers.dev Worker of the same account over the Internet (Cloudflare error 1042).
// Published by the i360 pre-push hook when what it serves changes (ARCHITECTURE.md §7), or by
// hand: npm run publish-quran.
import { createStore } from './data.js';
import { LIB, TANZIL_ORIGIN } from '../../src/sites.js';

// One store per Worker instance (texts stay in memory between requests); a new one if the binding
// it was made with is ever replaced.
let store = null, storeLib = null;
function storeFor(env) {
  if (!store || storeLib !== env.LIB) {
    storeLib = env.LIB;
    store = createStore({ libFetch: (path) => env.LIB.fetch(new Request(LIB + path)) });
  }
  return store;
}

// Our own answers: JSON, kept by a browser for cacheSeconds (none by default), as the Hijri
// Worker's. tanzil's two answers keep tanzil's own form (data.js writes them as tanzil's server
// does): their text and type only.
const json = (body, status = 200, cacheSeconds = 0) => new Response(JSON.stringify(body), {
  status,
  headers: {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': cacheSeconds ? `public, max-age=${cacheSeconds}` : 'no-store'
  }
});
const tanzilAnswer = (body, type) => new Response(body, { headers: { 'Content-Type': type } });
// A failure goes to the Worker's logs (wrangler.jsonc, observability) as the route and the error
// only — never anything about who asked (address, headers, query, body).
const logFailure = (route, err) => console.error(`quran ${route}:`, err?.name, err?.message, err?.stack);
// When the data can't be read: a 503 with the reason, never kept.
const failed = (err) => new Response(`i360 quran Worker: ${err.message}`, { status: 503, headers: { 'Cache-Control': 'no-store' } });
const orFailed = async (route, answer) => {
  try { return await answer(); } catch (err) { logFailure(route, err); return failed(err); }
};
// The exegesis index may be kept a few minutes: it changes only when the indexer publishes.
const EXEGESIS_CACHE_SECONDS = 300;

// tanzil's two data scripts. A server may read other spellings of a path as the same script
// (escaped characters, once or more, doubled slashes, "." and "..", anything after the name), so any
// path that names one counts as it.
const SCRIPT = /(^|\/)php\/(get-aya|search)\.php/;
const ESCAPES_MAX = 5;   // times a path is read again for escaped escapes
function namesScript(pathname) {
  let path = pathname;
  // Byte by byte, so a broken escape stays as it is and the rest is still read.
  for (let i = 0; i < ESCAPES_MAX; i++) path = path.replace(/%([0-9a-f]{2})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
  path = path.replace(/[\\/]+/g, '/').toLowerCase();
  const parts = [];
  for (const part of path.split('/')) {
    if (part === '..') parts.pop();
    else if (part !== '.') parts.push(part);
  }
  return SCRIPT.test(path) || SCRIPT.test(parts.join('/'));
}
const notAllowed = () => new Response('i360 quran Worker: method not allowed', { status: 405, headers: { Allow: 'POST', 'Cache-Control': 'no-store' } });

async function passThrough(request, url) {
  let upstream;
  try {
    upstream = await fetch(new Request(TANZIL_ORIGIN + url.pathname + url.search, request));
  } catch (err) {
    logFailure('pass-through', err);
    return new Response('i360 quran Worker: tanzil.net could not be reached', { status: 502, headers: { 'Cache-Control': 'no-store' } });
  }
  const headers = new Headers(upstream.headers);
  const location = headers.get('Location');
  if (location && location.startsWith(TANZIL_ORIGIN)) headers.set('Location', location.slice(TANZIL_ORIGIN.length) || '/');
  return new Response(upstream.body, { status: upstream.status, statusText: upstream.statusText, headers });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const s = storeFor(env);
    if (url.pathname === '/i360/health') {
      try { return json(await s.health()); } catch (err) { logFailure('health', err); return json({ ok: false, error: err.message }, 503); }
    }
    if (url.pathname === '/i360/exegesis') {
      return orFailed('exegesis', async () => json(await s.exegesis(), 200, EXEGESIS_CACHE_SECONDS));
    }
    if (request.method === 'POST' && url.pathname === '/php/get-aya.php') {
      return orFailed('get-aya', async () => tanzilAnswer(await s.getAya(await request.formData()), 'application/json; charset=utf-8'));
    }
    if (request.method === 'POST' && url.pathname === '/php/search.php') {
      return orFailed('search', async () => tanzilAnswer(await s.search(await request.formData()), 'text/plain; charset=utf-8'));
    }
    if (namesScript(url.pathname)) return notAllowed();
    return passThrough(request, url);
  }
};
