import { beforeEach, describe, expect, test } from 'vitest'
import { loadCached, saveCached, saveResource, savedCopy } from '@/lib/savedData'
import type { Resource, Science, QuranEntry } from '@/api/dataSource'

// localStorage, in memory (the tests run in plain Node).
const store = new Map<string, string>()
Object.assign(globalThis, { localStorage: {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => { store.set(k, String(v)) },
  removeItem: (k: string) => { store.delete(k) },
} })

const resource = { Edition: '12', inWebList: 'archive.org', URIschemes: 'whatsapp:' } as unknown as Resource
const fresher = { Edition: '13', inWebList: 'archive.org tanzil.net', URIschemes: '' } as unknown as Resource
const sciences = [{ id: 1, ScienceMinorId: 1 }] as unknown as Science[]
const quran = [{ QuranChapter: 1 }] as unknown as QuranEntry[]

describe('the saved copy, shown when loading fails', () => {
  beforeEach(() => store.clear())

  test('the settings are saved as JSON under i360CacheResource; nothing is saved for no settings', () => {
    saveResource(null)
    expect(store.has('i360CacheResource')).toBe(false)
    saveResource(resource)
    expect(JSON.parse(store.get('i360CacheResource')!)).toEqual(resource)
  })

  test('saved settings + kept sciences and exegesis index → the copy to show', () => {
    saveResource(resource)
    saveCached('i360CacheSciences', sciences)
    saveCached('i360CacheQuran', quran)
    expect(savedCopy()).toEqual({ resource, sciences, quran })
  })

  test('settings this attempt already loaded win over the saved ones', () => {
    saveResource(resource)
    saveCached('i360CacheSciences', sciences)
    expect(savedCopy(fresher)?.resource).toBe(fresher)
  })

  test('nothing to show without settings, or without sciences (first launch ever: the error, as before)', () => {
    saveCached('i360CacheSciences', sciences)
    expect(savedCopy()).toBeNull()
    store.clear()
    saveResource(resource)
    expect(savedCopy()).toBeNull()
    saveCached('i360CacheSciences', [])
    expect(savedCopy()).toBeNull()
  })

  test('a missing exegesis index still shows the grid (an empty index)', () => {
    saveResource(resource)
    saveCached('i360CacheSciences', sciences)
    expect(savedCopy()?.quran).toEqual([])
  })

  test('unreadable values are absent: not JSON, not a list, not an object', () => {
    store.set('i360CacheSciences', 'not json')
    expect(loadCached('i360CacheSciences')).toBeNull()
    store.set('i360CacheSciences', JSON.stringify({ a: 1 }))
    expect(loadCached('i360CacheSciences')).toBeNull()
    saveCached('i360CacheSciences', sciences)
    store.set('i360CacheResource', JSON.stringify(['a list']))
    expect(savedCopy()).toBeNull()
  })
})
