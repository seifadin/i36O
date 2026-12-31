import { deviceStore } from '@/lib/deviceStorage'
import { buildDiagnosticContext, getOtaBuild } from '@/lib/feedbackReport'
import { APP_KEYS } from '@i360/storage'
import { numericDate } from '@i360/dates'

// The last few errors, on this device only, for the bar's «الأخطاء الأخيرة» (OSRow.tsx): an update
// rolled back, the data failing to load, the crash screen, any other unexpected error (the global
// guard, startupHealth.ts). Each is kept
// as the report it would have sent then — its context (time, versions) taken when it happened — so a
// report sent later from the list is the same report (ADR 0015: nothing leaves the device but by
// the report button). The newest few for a week: a short list for a small screen.

export type ErrorKind = 'rollback' | 'dataLoad' | 'crash' | 'unexpected'

export interface LoggedError {
  kind: ErrorKind
  time: string       // ISO, when it happened
  version: string    // the OTA build running then ('unknown' before it was read, as the report says it)
  subject: string    // the report email's subject
  message: string    // its short words (the list shows its kind's; the details dialog these)
  details: string    // what happened, as reported (the same error again is the same kind and details)
  report: string     // the full report: its context, then its details
}

export const ERROR_LOG_MAX = 5
const ERROR_LOG_DAYS = 7
const MAX_AGE_MS = ERROR_LOG_DAYS * 24 * 60 * 60 * 1000

const isLogged = (e: unknown): e is LoggedError =>
  !!e && typeof e === 'object' && typeof (e as LoggedError).kind === 'string' && typeof (e as LoggedError).time === 'string' &&
  typeof (e as LoggedError).report === 'string' && typeof (e as LoggedError).details === 'string'

/** The errors kept, newest first, none older than a week. */
export function recentErrors(now = Date.now()): LoggedError[] {
  const saved = deviceStore.get<unknown>(APP_KEYS.errorLog, [])
  return (Array.isArray(saved) ? saved : []).filter(isLogged).filter((e) => now - Date.parse(e.time) < MAX_AGE_MS)
}

/**
 * Keeps an error. The same kind with the same details as one already kept is the same error again
 * (the data retrying every few seconds, two errors taking turns, one caught twice): it moves to the
 * top with its new time and context, never taking a second row, so a run of repeats can't push out
 * another error. Never throws — it runs inside the error paths themselves.
 */
export function logError(kind: ErrorKind, subject: string, message: string, details: string, now = new Date()): void {
  try {
    const kept = recentErrors(now.getTime()).filter((e) => !(e.kind === kind && e.details === details))
    const entry: LoggedError = {
      kind, time: now.toISOString(), version: getOtaBuild() ?? 'unknown', subject, message, details,
      report: `${buildDiagnosticContext()}\n\n${details}`,
    }
    deviceStore.set(APP_KEYS.errorLog, [entry, ...kept].slice(0, ERROR_LOG_MAX))
  } catch {
    // Not kept: the error itself is still shown where it happened.
  }
}

/** When it happened, as the list's second line shows it: `yyyy-mm-dd hh:mm`, the device's local time, 24 h. */
export function shortTime(iso: string): string {
  const d = new Date(iso)
  const two = (n: number) => String(n).padStart(2, '0')
  return `${numericDate(d.getFullYear(), d.getMonth() + 1, d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`
}
