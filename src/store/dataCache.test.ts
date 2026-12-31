import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import type { ReactElement } from 'react'
import { APP_KEYS } from '@i360/storage'

vi.mock('react', async (real) => (await import('@/testing/hooks')).withTestHooks(await real()))
const api = vi.hoisted(() => ({ fetchResources: vi.fn(), fetchSciences: vi.fn(), fetchQuran: vi.fn(), feedbackMailto: () => null, BASE_URL: 'https://data.example/' }))
vi.mock('@/api/dataSource', () => api)
vi.mock('@/lib/errorLog', () => ({ logError: vi.fn() }))
vi.mock('@/lib/iconsLoader', () => ({ preloadIcons: vi.fn(), scheduleIdle: vi.fn() }))

const { render, unmount } = await import('@/testing/hooks')
const { DataCacheProvider } = await import('@/store/dataCache')

const store = new Map<string, string>()
const localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => { store.set(k, String(v)) },
  removeItem: (k: string) => { store.delete(k) },
}
Object.assign(globalThis, { localStorage, window: { localStorage } })
const put = (key: string, value: unknown) => store.set(key, JSON.stringify(value))
const get = (key: string) => JSON.parse(store.get(key) ?? 'null') as unknown

interface Value { resource: unknown; sciences: unknown[]; loading: boolean; error: string | null; usingSavedCopy: boolean; changeFlags: { editionChanged: boolean; revisionChanged: boolean }; lastFailure: { network: boolean } | null }
const draw = () => (render(() => DataCacheProvider({ children: null })) as ReactElement<{ value: Value }>).props.value
const after = async (ms: number) => { await vi.advanceTimersByTimeAsync(ms); return draw() }

const resource = { Edition: '2', Version: '', Revision: '' }
const kept = [{ ScienceMinorId: 1 }]
const fresh = [{ ScienceMinorId: 2 }]
const later = <T>(ms: number, value: T) => () => new Promise<T>((done) => setTimeout(() => done(value), ms))

beforeEach(() => {
  vi.useFakeTimers()
  store.clear()
  api.fetchResources.mockReset().mockResolvedValue([resource])
  api.fetchSciences.mockReset().mockResolvedValue(fresh)
  api.fetchQuran.mockReset().mockResolvedValue([])
})
afterEach(() => { unmount(); vi.useRealTimers() })

const savedPhone = (edition = '1') => {
  put(APP_KEYS.cacheResource, { ...resource, Edition: edition })
  put(APP_KEYS.cacheSciences, kept)
  put(APP_KEYS.edition, edition)
}

describe('an empty sciences list', () => {
  test('fetched: a failed load — the saved copy and the baseline stay as they were', async () => {
    savedPhone()
    api.fetchSciences.mockResolvedValue([])
    draw()
    const v = await after(0)
    expect(v.error).not.toBeNull()
    expect(v.lastFailure?.network).toBe(true)   // the data source's fault: no rollback for it
    expect(v.sciences).toEqual(kept)
    expect(v.usingSavedCopy).toBe(true)
    expect(v.changeFlags.editionChanged).toBe(false)
    expect(get(APP_KEYS.cacheSciences)).toEqual(kept)
    expect(get(APP_KEYS.edition)).toBe('1')
  })

  test('kept from before: no copy, so asked for again', async () => {
    put(APP_KEYS.cacheSciences, [])
    put(APP_KEYS.edition, '2')
    draw()
    const v = await after(0)
    expect(api.fetchSciences).toHaveBeenCalledOnce()
    expect(v.sciences).toEqual(fresh)
    expect(get(APP_KEYS.cacheSciences)).toEqual(fresh)
  })

})

describe('an empty exegesis index', () => {
  const good = [{ id: 1 }]
  test('fetched: the good one and its Revision stay, no notice, and the app works', async () => {
    put(APP_KEYS.cacheQuran, good)
    put(APP_KEYS.revision, '1')
    api.fetchResources.mockResolvedValue([{ ...resource, Revision: '2' }])
    draw()
    const v = await after(0)
    expect(api.fetchQuran).toHaveBeenCalledOnce()
    expect(v.error).toBeNull()
    expect(v.sciences).toEqual(fresh)
    expect(get(APP_KEYS.cacheQuran)).toEqual(good)
    expect(get(APP_KEYS.revision)).toBe('1')   // so the next start asks again
    expect(v.changeFlags.revisionChanged).toBe(false)
  })
  test('kept from before: asked for again', async () => {
    put(APP_KEYS.cacheQuran, [])
    api.fetchQuran.mockResolvedValue(good)
    draw()
    const v = await after(0)
    expect(v.error).toBeNull()
    expect(get(APP_KEYS.cacheQuran)).toEqual(good)
  })
})

describe('an empty settings answer', () => {
  test('a failed load, the data source\'s fault: the saved settings and copy stay', async () => {
    savedPhone()
    api.fetchResources.mockResolvedValue([])
    draw()
    const v = await after(0)
    expect(v.error).not.toBeNull()
    expect(v.lastFailure?.network).toBe(true)
    expect(v).toMatchObject({ sciences: kept, usingSavedCopy: true, resource: { ...resource, Edition: '1' } })
    expect(api.fetchSciences).not.toHaveBeenCalled()
    expect(get(APP_KEYS.cacheResource)).toEqual({ ...resource, Edition: '1' })
  })

  test('with nothing saved: the error', async () => {
    api.fetchResources.mockResolvedValue([])
    draw()
    expect(await after(0)).toMatchObject({ sciences: [], usingSavedCopy: false, loading: false, lastFailure: { network: true } })
  })
})

describe('a slow load with a saved copy', () => {
  test('the copy shows after a few seconds, the load goes on, and fresh data replaces it', async () => {
    savedPhone()
    api.fetchResources.mockImplementation(later(20000, [resource]))
    draw()
    expect((await after(2999)).sciences).toEqual([])
    const waiting = await after(1)
    expect(waiting).toMatchObject({ sciences: kept, usingSavedCopy: true, loading: true, error: null, lastFailure: null })
    const done = await after(17000)
    expect(done).toMatchObject({ sciences: fresh, usingSavedCopy: false, loading: false, error: null })
    expect(done.changeFlags.editionChanged).toBe(true)
  })

  test('a quick answer never shows the copy', async () => {
    savedPhone()
    api.fetchResources.mockImplementation(later(2000, [resource]))
    draw()
    expect((await after(1999)).usingSavedCopy).toBe(false)
    expect((await after(1)).sciences).toEqual(fresh)
    expect((await after(5000)).usingSavedCopy).toBe(false)
  })

  test('nothing saved: still loading, nothing shown', async () => {
    api.fetchResources.mockImplementation(later(20000, [resource]))
    draw()
    expect(await after(5000)).toMatchObject({ sciences: [], usingSavedCopy: false, loading: true })
  })
})
