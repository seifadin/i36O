import { APP_KEYS } from '@i360/storage'
import { deviceStore } from '@/lib/deviceStorage'
import type { Resource, Science, QuranEntry } from '@/api/dataSource'

// What the app keeps of its data between starts. The sciences and the exegesis index are kept as
// before (dataCache.tsx reuses them until Edition / Revision change); the settings (i360dbc) are
// saved after every successful load but read only when a load fails or is slow: then the saved copy
// lets the grid, link routing, search and the bot work while Baserow can't be reached or hasn't
// answered yet (dataCache.tsx).

// A missing or unreadable cache is treated as absent: a fresh fetch.
export function loadCached<T>(cacheKey: string): T[] | null {
  const cached = deviceStore.get<T[] | null>(cacheKey, null)
  return Array.isArray(cached) ? cached : null
}

// deviceStore.set() already swallows storage errors (full/unavailable): the next start just
// fetches again.
export function saveCached<T>(cacheKey: string, data: T[]): void {
  deviceStore.set(cacheKey, data)
}

export function saveResource(resource: Resource | null): void {
  if (resource) deviceStore.set(APP_KEYS.cacheResource, resource)
}

export interface SavedCopy { resource: Resource; sciences: Science[]; quran: QuranEntry[] }

// The data to show when a load fails: the settings just loaded (if this attempt got that far) or
// the saved ones, with the kept sciences and exegesis index. Null — nothing to show, as before —
// without settings or without sciences; a missing exegesis index only leaves «تفسير» search empty.
export function savedCopy(freshResource: Resource | null = null): SavedCopy | null {
  const saved = deviceStore.get<Resource | null>(APP_KEYS.cacheResource, null)
  const resource = freshResource ?? (saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : null)
  const sciences = loadCached<Science>(APP_KEYS.cacheSciences)
  if (!resource || !sciences?.length) return null
  return { resource, sciences, quran: loadCached<QuranEntry>(APP_KEYS.cacheQuran) ?? [] }
}
