import { Browser } from '@capacitor/browser'
import { Capacitor } from '@capacitor/core'
import { resolveOpenMethod, matchesWebList } from '@/hooks/usePlatform'
import { openNewTab } from '@i360/platform'
import { APP_HOST, SITE_FORWARDERS, TOOL_FORWARDERS } from '@i360/sites'

interface OpenContext {
  useWeb: boolean
  uriSchemes: string
  inWebList: string
}

// The single "where does this URL open?" decision (ARCHITECTURE.md §3, one decision in one place), shared by
// ScienceGrid and SearchBar. In-app = the OS's own browser overlay (Custom Tabs /
// SFSafariViewController); otherwise a new tab or external app. 'bot' routes on
// useWeb alone (Botpress is embed-friendly); 'default' also honors
// inWebList/URIschemes.
//
// Resolves true if something opened. Both openers are called before any await,
// so they stay inside the user's tap. If the in-app browser fails, falls back
// to a new tab and reports that result — never an unhandled rejection.
// The app's own pages (hub/, built into public/ — ARCHITECTURE.md §3). In the installed app,
// a link to one opens the app's own copy in the app's view, not the browser overlay:
// the app's address i36o.web.app (since 2026-10-23), the old i360-e.web.app and hub
// addresses and the old forwarders. Always as /<page>/index.html: Capacitor's built-in server answers a
// path without a file extension with the app's own index.html (ARCHITECTURE.md §3).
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

export async function openResource(url: string, ctx: OpenContext, kind: 'default' | 'bot' = 'default'): Promise<boolean> {
  const own = ownPagePath(url)
  if (own) {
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
