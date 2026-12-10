// Shared "copy + email" report mechanism — used by ErrorBoundary and
// ReportNotice (rollback notice, data-loading error): one place for the feedback
// address and the copy + mailto logic.

import { Capacitor } from '@capacitor/core'
import { OtaKit } from '@otakit/capacitor-updater'
import { deviceStore } from './deviceStorage'
import { APP_KEYS } from '@i360/storage'
import { Science, feedbackMailto } from '@/api/dataSource'
import { timestamp } from '@i360/dates'
import { detectOS } from '@/hooks/usePlatform'


// Two tiers, both read from localStorage directly: ErrorBoundary sits above DataCacheProvider
// (main.tsx), so useDataCache() isn't reachable from every caller. 1: the small dedicated key
// (written by dataCache.tsx on every successful Sciences load). 2: the full Sciences cache. Both
// are empty only before a device's first successful load; each caller handles that.
export function resolveFeedbackMailto(): string | null {
  const saved = deviceStore.get<unknown>(APP_KEYS.feedbackMailto, null)
  if (typeof saved === 'string' && saved) return saved
  const sciences = deviceStore.get<unknown>(APP_KEYS.cacheSciences, null)
  return Array.isArray(sciences) ? feedbackMailto(sciences as Science[]) : null
}

// Diagnostic context prepended to every report (ARCHITECTURE.md §6) — nothing personal:
// platform (detectOS(), plus a Huawei/HMS flag via usePlatform()'s regex), the
// app version (__APP_VERSION__, what shipped) and the OTA build actually running
// (they can differ), time and timezone. On web, OTA doesn't apply, so the OTA
// build is __APP_VERSION__. Read once at startup and cached — see
// copyAndEmailReport() for why nothing in the report path may await.
let cachedOtaBuild: string | null = null

// Called once from main.tsx, as early as possible. A no-op on web. Fully
// caught on purpose: an unhandled rejection here would trip
// startupHealth.ts's startup error guard and block notifyAppReady().
export function primeDiagnosticContext(): void {
  if (!Capacitor.isNativePlatform()) return
  OtaKit.getState()
    .then(state => { cachedOtaBuild = state.current.version })
    .catch(() => {
      // Left unknown — buildDiagnosticContext() reports it as such.
    })
}

// The running OTA build: web → __APP_VERSION__ (OTA doesn't apply); native →
// what primeDiagnosticContext() read, or null while unknown. Shared with
// OSRow's About dialog, so both always show the same value.
export function getOtaBuild(): string | null {
  return Capacitor.isNativePlatform() ? cachedOtaBuild : __APP_VERSION__
}

export function buildDiagnosticContext(): string {
  const os = detectOS()
  const isHuawei = /huawei|hmscore|harmony/i.test(navigator.userAgent)
  const platform = os === 'android' && isHuawei ? 'android (Huawei)' : os

  // Native: whatever primeDiagnosticContext() read; 'unknown' if it
  // hasn't resolved yet or failed — deliberately NOT __APP_VERSION__
  // there, since on native that would state a value nobody actually read.
  const otaBuild = getOtaBuild() ?? 'unknown'

  return [
    `Platform: ${platform}`,
    `App version: ${__APP_VERSION__}`,
    `OTA build: ${otaBuild}`,
    `Time: ${timestamp()}`,
    // Raw, as usePlatform.ts's isChina reads it (Shanghai/Urumqi): a China time zone points at the
    // known China-access limitation.
    `Timezone: ${Intl.DateTimeFormat().resolvedOptions().timeZone}`,
  ].join('\n')
}

// Copies the full details to the clipboard (the complete copy — mailto bodies
// can be truncated), then, if a feedback address exists, opens a pre-filled
// mailto: with the first 500 characters.
//
// SYNCHRONOUS ON PURPOSE — keep it that way (ARCHITECTURE.md §6). Clipboard writes are only
// allowed during a user gesture, and WebKit (iOS) rejects one made after an
// await; failing silently there would hit ErrorBoundary's crash screen, where
// the copy can be the only way out. So the OTA build is read at startup and
// nothing here awaits.
export function copyAndEmailReport(subjectAr: string, details: string): void {
  copyAndEmailText(subjectAr, `${buildDiagnosticContext()}\n\n${details}`)
}

// The same, for a report written earlier with its own context (an error kept in lib/errorLog.ts:
// its time and version are when it happened, not now). As synchronous.
export function copyAndEmailText(subjectAr: string, fullDetails: string): void {
  navigator.clipboard?.writeText(fullDetails).catch(() => {})

  const feedbackMailto = resolveFeedbackMailto()
  if (feedbackMailto) {
    const subject = encodeURIComponent(subjectAr)
    const body = encodeURIComponent(fullDetails.slice(0, 500))
    const separator = feedbackMailto.includes('?') ? '&' : '?'
    window.location.href = `${feedbackMailto}${separator}subject=${subject}&body=${body}`
  }
}
