/// <reference types="vitest/config" />
import { defineConfig, type Plugin, type ResolvedConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath, URL } from 'node:url'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { fetchWithTimeout } from './hub/src/net.js'
import { THEME_ORIGIN } from './hub/src/sites.js'

// The app's Content Security Policy (ARCHITECTURE.md §6), written into the BUILT index.html only, as
// a <meta> tag: one policy for web, Android and iOS. Inline <script>s in index.html are allowed by
// their SHA-256, computed at build time. connect-src: any https: (on web, the reachability check
// asks resource sites). style-src 'unsafe-inline': the theme's saved copy of theme.css is an inline
// <style> (early.js, theme-loader.js), as on the hub pages. ⚠️ The tag goes right after <head>,
// behind the bridge script Capacitor inserts there on Android (a <meta> policy governs only what
// follows it).
const CSP_SOURCES: Record<string, string> = {
  'default-src': "'self'",
  'style-src': `'self' 'unsafe-inline' ${THEME_ORIGIN}`,
  'font-src': `'self' ${THEME_ORIGIN}`,
  'img-src': "'self' data:",
  'connect-src': "'self' https:",
  'object-src': "'none'",
  'frame-src': "'none'",
  'base-uri': "'self'",
  'form-action': "'self'",
}

// The shared i360 theme, used from where it lives: hub/theme/ (ARCHITECTURE.md §8).
//   - theme-loader.js is bundled through the '@i360/theme-loader' alias; it finds theme.css next to
//     itself (import.meta.url), so that address is pointed at the theme site, as the hub build does.
//   - early.js (the saved theme and saved theme.css, applied before anything is drawn) is built into
//     index.html's <head> as an inline script, after the theme.css link so the saved copy wins; the
//     policy above hashes it. Its old-browser note links to i360dbc's Support, read once per build
//     in place of the file's default '/'; without an answer the build goes on with '/'.
const THEME_DIR = fileURLToPath(new URL('./hub/theme/', import.meta.url))
const THEME_LOADER = `${THEME_DIR}site/theme-loader.js`
const THEME_SITE_LOADER = `${THEME_ORIGIN}/theme-loader.js`

const EARLY_LINK_DEFAULT = "var SUPPORT_LINK = '/';"

// Baserow's answer at build time; the limit covers reading the answer too (hub/src/net.js).
const SUPPORT_LINK_TIMEOUT_MS = 10000

async function readSupportLink(env: Record<string, string>): Promise<string | null> {
  const { VITE_BASEROW_URL: url, VITE_BASEROW_KEY: key, VITE_BASEROW_TABLE_RESOURCES: table } = env
  if (!url || !key || !table) throw new Error('no Baserow settings (VITE_BASEROW_* in .env)')
  const data = (await fetchWithTimeout(`${url}${table}/?user_field_names=true&include=Support`, {
    headers: { Authorization: `Token ${key}` },
    timeout: SUPPORT_LINK_TIMEOUT_MS,
  }, (res) => {
    if (!res.ok) throw new Error(`Baserow ${res.status}`)
    return res.json()
  })) as { results?: { Support?: unknown }[] }
  const link = data.results?.map((row) => row.Support).find((v) => typeof v === 'string' && v.trim())
  if (typeof link !== 'string') return null
  const parsed = new URL(link.trim())
  if (parsed.protocol !== 'https:') throw new Error(`not an https address: ${link}`)
  return parsed.href
}

function sharedTheme(): Plugin {
  let config: ResolvedConfig
  let supportLink: string | null = null
  return {
    name: 'i360-shared-theme',
    configResolved(resolved) {
      config = resolved
    },
    async buildStart() {
      if (config.command !== 'build') return
      try {
        supportLink = await readSupportLink(config.env)
        if (!supportLink) this.warn("i360dbc has no Support link: the old-browser note links to '/'")
      } catch (e) {
        this.warn(`i360dbc's Support link not read (${e instanceof Error ? e.message : String(e)}): the old-browser note links to '/'`)
      }
    },
    transform(code, id) {
      if (id.split('?')[0] !== THEME_LOADER) return null
      return code.replace(/import\.meta\.url/g, JSON.stringify(THEME_SITE_LOADER))
    },
    transformIndexHtml(html) {
      let early = readFileSync(`${THEME_DIR}early.js`, 'utf-8').trim()
      if (early.split(EARLY_LINK_DEFAULT).length !== 2) throw new Error(`hub/theme/early.js: expected ${EARLY_LINK_DEFAULT} once`)
      if (supportLink) early = early.replace(EARLY_LINK_DEFAULT, () => `var SUPPORT_LINK = ${JSON.stringify(supportLink)};`)
      // The LAST </head>: the real one, even if a comment above ever mentions the tag.
      const end = html.lastIndexOf('</head>')
      if (end === -1) throw new Error('index.html: no </head> to put the theme script before (see ARCHITECTURE.md §6)')
      return `${html.slice(0, end)}  <script>${early}</script>\n  ${html.slice(end)}`
    },
  }
}

function contentSecurityPolicy(): Plugin {
  return {
    name: 'i360-content-security-policy',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        const inline = /<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/gi
        const hashes: string[] = []
        let match: RegExpExecArray | null
        while ((match = inline.exec(html)) !== null) {
          hashes.push(`'sha256-${createHash('sha256').update(match[1] ?? '').digest('base64')}'`)
        }
        const directives = { 'script-src': ["'self'", ...hashes].join(' '), ...CSP_SOURCES }
        const policy = Object.keys(directives)
          .map((name) => `${name} ${directives[name as keyof typeof directives]}`)
          .join('; ')
        if (html.indexOf('<head>') === -1) {
          throw new Error('index.html: no plain <head> tag to put the Content Security Policy after (see ARCHITECTURE.md §6)')
        }
        return html.replace('<head>', `<head>\n    <meta http-equiv="Content-Security-Policy" content="${policy}" />`)
      },
    },
  }
}

// package.json read as a file, not imported as JSON.
const pkg = JSON.parse(
  readFileSync(fileURLToPath(new URL('./package.json', import.meta.url)), 'utf-8'),
)

// The browsers the app is written for — one list with the hub pages' (hub/build-targets.json):
// Vite's default (late 2022), plus Safari 15 for iPhones that stop at iOS 15.
const BUILD_TARGETS: string[] = JSON.parse(
  readFileSync(fileURLToPath(new URL('./hub/build-targets.json', import.meta.url)), 'utf-8'),
).targets

// The app's import names ('@/…' for src/, '@i360/…' for the hub files it shares): written once,
// in tsconfig.app.json's "paths", which the type checker and ESLint read too; turned here into
// Vite's (and so Vitest's) aliases. A "/*" name stands for a folder.
const TS_PATHS: Record<string, string[]> = JSON.parse(
  readFileSync(fileURLToPath(new URL('./tsconfig.app.json', import.meta.url)), 'utf-8'),
).compilerOptions.paths
const ALIASES: Record<string, string> = Object.fromEntries(
  Object.entries(TS_PATHS).map(([name, targets]) => {
    if (targets.length !== 1) throw new Error(`tsconfig.app.json: "${name}" needs exactly one path`)
    return [name.replace(/\/\*$/, ''), fileURLToPath(new URL(targets[0].replace(/\/\*$/, ''), import.meta.url))]
  }),
)
if (ALIASES['@i360/theme-loader'] !== THEME_LOADER) throw new Error('tsconfig.app.json: "@i360/theme-loader" must name hub/theme/site/theme-loader.js')

export default defineConfig(({ command }) => ({
  // A build prints only warnings and errors: the list of every output file (one per Lucide icon,
  // ARCHITECTURE.md §8) is too long to read. The dev server keeps its usual messages.
  logLevel: command === 'build' ? 'warn' : 'info',
  plugins: [react(), sharedTheme(), contentSecurityPolicy()],
  resolve: { alias: ALIASES },
  build: { target: BUILD_TARGETS },
  define: {
    // The app's version on the web, where OtaKit always reports '0.0.0' (shown by OSRow.tsx).
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  // npm test (Vitest): the app's own tests only, next to the code they test, in plain Node
  // (no browser emulation). hub/ has its own tests (node --test, hub/package.json).
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
}))
