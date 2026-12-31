import { beforeEach, describe, expect, test, vi } from 'vitest'
import { APP_KEYS } from '@i360/storage'
import { numericDate } from '@i360/dates'

// The report's context and the running version, fixed (feedbackReport.ts reads the device).
let ota: string | null = '0.14.0+otk.abc'
vi.mock('@/lib/feedbackReport', () => ({ buildDiagnosticContext: () => 'Platform: test', getOtaBuild: () => ota }))
const { ERROR_LOG_MAX, logError, recentErrors, shortTime } = await import('@/lib/errorLog')

// localStorage, in memory (the tests run in plain Node).
const store = new Map<string, string>()
let broken = false
const localStorage = {
  getItem: (k: string) => { if (broken) throw new Error('blocked'); return store.get(k) ?? null },
  setItem: (k: string, v: string) => { if (broken) throw new Error('blocked'); store.set(k, String(v)) },
  removeItem: (k: string) => { store.delete(k) },
}
Object.assign(globalThis, { localStorage, window: { localStorage } })
const day = 24 * 60 * 60 * 1000
const at = (ms: number) => new Date(Date.UTC(2026, 11, 10, 12, 0) + ms)

describe('«الأخطاء الأخيرة»: the last few errors, a week, kept as their reports', () => {
  beforeEach(() => { store.clear(); broken = false; ota = '0.14.0+otk.abc' })

  test('an error is kept as the report it would have sent then: its context, then its details; its version', () => {
    logError('dataLoad', 'subject', 'تعذّر', 'details', at(0))
    const [e] = recentErrors(at(0).getTime())
    expect(e).toMatchObject({ kind: 'dataLoad', time: at(0).toISOString(), version: '0.14.0+otk.abc', subject: 'subject', message: 'تعذّر', details: 'details', report: 'Platform: test\n\ndetails' })
  })

  test('newest first; the newest five only', () => {
    for (let i = 0; i < 7; i++) logError('crash', 's', 'm', `d${i}`, at(i))
    const kept = recentErrors(at(9).getTime())
    expect(kept).toHaveLength(ERROR_LOG_MAX)
    expect(kept.map((e) => e.details)).toEqual(['d6', 'd5', 'd4', 'd3', 'd2'])
  })

  test('the same error again moves to the top with its new time — never a second row, so repeats taking turns can\'t push another error out', () => {
    logError('rollback', 's', 'm', 'the update', at(0))
    for (let i = 1; i <= 20; i++) logError('dataLoad', 's', 'm', i % 2 ? 'sciences: timeout' : 'i360dbc: Failed to fetch', at(i * 10000))
    const kept = recentErrors(at(300000).getTime())
    expect(kept.map((e) => e.details)).toEqual(['i360dbc: Failed to fetch', 'sciences: timeout', 'the update'])
    expect(kept[0]?.time).toBe(at(200000).toISOString())
  })

  test('an error still happening a week later is still listed (its time the latest)', () => {
    logError('dataLoad', 's', 'm', 'down', at(0))
    logError('dataLoad', 's', 'm', 'down', at(6 * day))
    expect(recentErrors(at(8 * day).getTime())).toHaveLength(1)
  })

  test('its version \'unknown\' before the running one was read, as its report says', () => {
    ota = null
    logError('unexpected', 's', 'm', 'early', at(0))
    expect(recentErrors(at(0).getTime())[0]?.version).toBe('unknown')
  })

  test('none older than a week', () => {
    logError('rollback', 's', 'm', 'old', at(0))
    logError('unexpected', 's', 'm', 'new', at(6 * day))
    expect(recentErrors(at(7 * day + 1).getTime()).map((e) => e.kind)).toEqual(['unexpected'])
  })

  test('storage refused, or what it holds not a list of errors: nothing kept, nothing thrown', () => {
    broken = true
    expect(() => logError('crash', 's', 'm', 'd', at(0))).not.toThrow()
    expect(recentErrors(at(0).getTime())).toEqual([])
    broken = false
    store.set(APP_KEYS.errorLog, JSON.stringify([{ nonsense: 1 }, 'x', { kind: 'crash', time: 'not a time', details: 'd', report: 'r' }]))
    expect(recentErrors(at(0).getTime())).toEqual([])
  })

  test('its time as the list shows it: yyyy-mm-dd hh:mm, the date held year first in any numerals, the device\'s own time, 24 h', () => {
    const local = new Date(2026, 11, 10, 13, 42)
    expect(shortTime(local.toISOString())).toBe(`${numericDate(2026, 12, 10)} 13:42`)
  })
})
