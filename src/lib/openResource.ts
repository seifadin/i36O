import { Browser } from '@capacitor/browser'
import { Capacitor } from '@capacitor/core'
import { resolveOpenMethod, matchesWebList } from '@/hooks/usePlatform'
import { openNewTab } from '@i360/platform'
import { APP_HOST, SITE_FORWARDERS, TOOL_FORWARDERS } from '@i360/sites'
import { wait } from '@i360/net'

interface OpenContext {
  useWeb: boolean
  uriSchemes: string
  inWebList: string
}

// The single "where does this URL open?" decision (ARCHITECTURE.md §6, one decision in one place), shared by
// ScienceGrid and SearchBar. In-app = the OS's own browser overlay (Custom Tabs /
// SFSafariViewController); otherwise a new tab or external app. 'bot' routes on
// useWeb alone (Botpress is embed-friendly); 'default' also honors
// inWebList/URIschemes.
//
// Resolves true if something opened. Both openers are called before any await,
// so they stay inside the user's tap. If the in-app browser fails, falls back
// to a new tab and reports that result — never an unhandled rejection.
// The app's own pages (hub/, built into public/ — ARCHITECTURE.md §6). In the installed app,
// a link to one opens the app's own copy in the app's view, not the browser overlay:
// the app's address i36o.web.app, the old i360-e.web.app and hub
// addresses and the old forwarders. Always as /<page>/index.html: Capacitor's built-in server answers a
// path without a file extension with the app's own index.html (ARCHITECTURE.md §6).
const OWN_PAGES = ['day', 'md', 'cse']
// The addresses themselves are in hub/src/sites.js (shared with the hub and its forwarders' test).
const OWN_HOSTS: readonly string[] = [APP_HOST, ...SITE_FORWARDERS]
const FORWARDERS: Readonly<Record<string, string>> = TOOL_FORWARDERS

export function ownPagePath(url: string): string | null {
  if (!Capacitor.isNativePlatform()) return null
  let u: URL
  try { u = new URL(url) } catch { return null }
  if (u.protocol !== 'https:') return null
  const page = FORWARDERS[u.hostname] ?? (OWN_HOSTS.includes(u.hostname) ? u.pathname.split('/')[1] ?? '' : '')
  return OWN_PAGES.includes(page) ? `/${page}/index.html${u.search}${u.hash}` : null
}

// What should finish before this page is left for one of the app's own (nothing on it runs after):
// useOtaHealth.ts's readiness check.
let beforeLeaving: () => Promise<void> = () => Promise.resolve()
export function setBeforeLeaving(work: () => Promise<void>): void {
  beforeLeaving = work
}

// The longest the page waits for it: the call to the update plugin answers at once, and one that
// never does must not leave a tap, and every tap after it, opening nothing.
const LEAVING_WAIT_MS = 1000

export async function openResource(url: string, ctx: OpenContext, kind: 'default' | 'bot' = 'default'): Promise<boolean> {
  const own = ownPagePath(url)
  if (own) {
    await Promise.race([beforeLeaving(), wait(LEAVING_WAIT_MS)]).catch(() => {}) // the page opens all the same
    window.location.assign(own)
    return true
  }
  const inApp = kind === 'bot'
    ? ctx.useWeb && !matchesWebList(url, ctx.uriSchemes, ctx.inWebList)
    : ctx.useWeb && resolveOpenMethod(url, ctx.uriSchemes, ctx.inWebList) === 'in_app'
  if (!inApp) return openNewTab(url)
  try {
    await Browser.open({ url })
    return true
  } catch {
    return openNewTab(url)
  }
}
