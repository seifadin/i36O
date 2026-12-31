// Two signals behind useOtaHealth's notifyAppReady() decision (ARCHITECTURE.md §6):
//
// 1. A global error/unhandledrejection guard, installed first thing in
//    main.tsx — catches what ErrorBoundary can't (event handlers, timers,
//    non-React code). Aggressive, since dataSource.ts already absorbs ordinary
//    fetch failures, so anything reaching here is a real, unanticipated fault:
//    after one, nothing confirms: not a successful load, not leaving the app's
//    page, not the safety net, whatever the network does.
//
// 2. A connectivity check for the OTA safety net: a real request to the data
//    source's domain (BASE_URL, via reachability.ts) plus navigator.onLine —
//    never navigator.onLine alone, which is unreliable in Chromium WebViews
//    (false negatives). A rollback is allowed only when both say "online and
//    reachable", i.e. the failure is likely this bundle's own — or when the build
//    has no usable data address, which is its own fault whatever the network does.

import { probeStatus } from '@/lib/reachability'
import { BASE_URL } from '@/api/dataSource'
import otaTiming from '../../ota-timing.json'
import { logError } from '@/lib/errorLog'
import { APP } from '@i360/locales'

// Shared with capacitor.config.ts's appReadyTimeout; useOtaHealth.ts's safety-net timer uses it.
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

// An answer that is well formed but holds nothing where there is always something (an empty
// sciences list): the data source's fault.
export class EmptyDataError extends Error {
  name = 'EmptyDataError'
}

// A data failure the network or the data source explains — no answer in time (AbortError), no connection (the
// browsers' own wording: Chrome "Failed to fetch", Safari "Load failed", Firefox "NetworkError…"),
// the server busy or down (429, 5xx, as dataSource.ts reports them), or an empty answer
// (EmptyDataError; a wrong table gives a 4xx instead). Not this bundle's fault, so it must not roll
// a good update back (ARCHITECTURE.md §6). Anything else — another 4xx, an unexpected answer, a code
// error — still points at the bundle.
export function isNetworkFailure(err: unknown): boolean {
  if (!(err instanceof Error)) return false
  if (err.name === 'AbortError' || err instanceof EmptyDataError) return true
  if (err.name === 'TypeError' && /^(Failed to fetch|Load failed|NetworkError)/i.test(err.message)) return true
  const status = Number(/^Baserow fetch failed: (\d{3})$/.exec(err.message)?.[1])
  return status === 429 || status >= 500
}

// Whether this build was given a usable data address (VITE_BASEROW_URL). Missing or not a web
// address, nothing can ever load: the bundle's own fault.
function hasDataAddress(): boolean {
  try { return /^https?:$/.test(new URL(BASE_URL).protocol) } catch { return false }
}

// Whether a bundle that hasn't loaded its data may be confirmed on what is known now: no JavaScript
// error, a usable data address, and a load still on its way or failed only for reasons outside the
// bundle (isNetworkFailure; ARCHITECTURE.md §6). For the safety net and for leaving the app's page (useOtaHealth.ts).
export function confirmableWithoutData(loading: boolean, failure: { network: boolean } | null): boolean {
  return !hadStartupError && hasDataAddress() && ((loading && !failure) || !!failure?.network)
}

// Does the data source's domain respond at all? Single 5s try, shortly
// before appReadyTimeout. Anything under 500 counts — even a 404 at the bare
// origin means the domain answered; only a server error or a failed request
// counts as unreachable.
const DOMAIN_TIMEOUT_MS = 5000

async function isDataSourceDomainReachable(): Promise<boolean> {
  const origin = new URL(BASE_URL).origin
  const status = await probeStatus(origin, DOMAIN_TIMEOUT_MS, 'application/json,text/html,*/*;q=0.8')
  return status !== null && status < 500
}

// True only when both signals suggest the data source should genuinely be
// reachable, yet the real fetch still, persistently failed — the
// strongest available signal that the fault is this specific bundle's,
// not an ordinary connectivity gap or a data-source-side outage. Without a usable
// data address the fault is the bundle's own, with nothing to check.
export async function likelyGenuineDataFailure(): Promise<boolean> {
  if (!hasDataAddress()) return true
  const domainReachable = await isDataSourceDomainReachable()
  if (!domainReachable) return false
  if (!navigator.onLine) return false
  return true
}
