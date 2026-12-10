// Two signals behind useOtaHealth's notifyAppReady() decision (ARCHITECTURE.md §6):
//
// 1. A global error/unhandledrejection guard, installed first thing in
//    main.tsx — catches what ErrorBoundary can't (event handlers, timers,
//    non-React code). Aggressive: any such error blocks notifyAppReady(), since
//    dataSource.ts already absorbs ordinary fetch failures — anything reaching
//    here is a real, unanticipated fault.
//
// 2. A connectivity check for the OTA safety net: a real request to the data
//    source's domain (BASE_URL, via reachability.ts) plus navigator.onLine —
//    never navigator.onLine alone, which is unreliable in Chromium WebViews
//    (false negatives). A rollback is allowed only when both say "online and
//    reachable", i.e. the failure is likely this bundle's own.

import { probeStatus } from '@/lib/reachability'
import { BASE_URL } from '@/api/dataSource'
import otaTiming from '../../ota-timing.json'
import { logError } from '@/lib/errorLog'
import { APP } from '@i360/locales'

// Shared with capacitor.config.ts's appReadyTimeout; App.tsx's safety-net timer uses it.
export const SAFETY_NET_DELAY_MS = otaTiming.appReadyTimeoutMs - otaTiming.safetyNetMarginMs

let hadStartupError = false

export function installStartupErrorGuard() {
  // Only real JavaScript errors count. Events without an Error object —
  // cross-origin "Script error.", browser notices such as the ResizeObserver loop
  // message — say nothing about this bundle, and a false positive here blocks
  // notifyAppReady() and rolls back a good bundle.
  // Each is also kept for «الأخطاء الأخيرة» (lib/errorLog.ts), with its stack — at any time, not only
  // at startup. Never throws (a reason may not even turn into text).
  const keep = (err: unknown) => {
    try {
      const text = err instanceof Error ? `${err.name}: ${err.message}\n${err.stack ?? ''}`.trim() : String(err)
      logError('unexpected', APP.ar.reportUnexpected, APP.ar.errorUnexpected, text)
    } catch {
      // Not kept; the readiness decision above stands.
    }
  }
  window.addEventListener('error', e => { if (e.error instanceof Error) { hadStartupError = true; keep(e.error) } })
  window.addEventListener('unhandledrejection', e => { hadStartupError = true; keep(e.reason) })
}

export function hadUnrecoveredStartupError(): boolean {
  return hadStartupError
}

// A data failure the network explains — no answer in time (AbortError), no connection (the
// browsers' own wording: Chrome "Failed to fetch", Safari "Load failed", Firefox "NetworkError…"),
// or the server busy or down (429, 5xx, as dataSource.ts reports them). Not this bundle's fault, so
// it must not roll a good update back (ARCHITECTURE.md §6). Anything else — another 4xx, an unexpected answer,
// a code error — still points at the bundle.
export function isNetworkFailure(err: unknown): boolean {
  if (!(err instanceof Error)) return false
  if (err.name === 'AbortError') return true
  if (err.name === 'TypeError' && /^(Failed to fetch|Load failed|NetworkError)/i.test(err.message)) return true
  const status = Number(/^Baserow fetch failed: (\d{3})$/.exec(err.message)?.[1])
  return status === 429 || status >= 500
}

// Does the data source's domain respond at all? Single 5s try, shortly
// before appReadyTimeout. Anything under 500 counts — even a 404 at the bare
// origin means the domain answered; only a server error or a failed request
// counts as unreachable.
const DOMAIN_TIMEOUT_MS = 5000

async function isDataSourceDomainReachable(): Promise<boolean> {
  let origin: string
  try { origin = new URL(BASE_URL).origin } catch { return false }
  const status = await probeStatus(origin, DOMAIN_TIMEOUT_MS, 'application/json,text/html,*/*;q=0.8')
  return status !== null && status < 500
}

// True only when both signals suggest the data source should genuinely be
// reachable, yet the real fetch still, persistently failed — the
// strongest available signal that the fault is this specific bundle's,
// not an ordinary connectivity gap or a data-source-side outage.
export async function likelyGenuineDataFailure(): Promise<boolean> {
  const domainReachable = await isDataSourceDomainReachable()
  if (!domainReachable) return false
  if (!navigator.onLine) return false
  return true
}
