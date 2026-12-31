import { createContext, useContext, useEffect, useState, useCallback, useMemo, ReactNode, JSX } from 'react'
import {
  fetchSciences,
  fetchResources,
  fetchQuran,
  feedbackMailto,
  Science,
  Resource,
  QuranEntry,
} from '@/api/dataSource'
import { APP_KEYS, MD_READER_KEY } from '@i360/storage'
import { exegesisRows, findExegesisUrl as findExegesisUrlFn } from '@i360/exegesis'
import { deviceStore } from '@/lib/deviceStorage'
import { hasChanged, commitBaseline } from '@/lib/changeBaseline'
import { EmptyDataError, isNetworkFailure } from '@/lib/startupHealth'
import { APP } from '@i360/locales'
import { logError } from '@/lib/errorLog'
import { loadCached, saveCached, saveResource, savedCopy } from '@/lib/savedData'


// Small persisted copy of the feedback mailto: link. ErrorBoundary sits above
// DataCacheProvider (main.tsx), so it reads localStorage directly; this key
// works even if the full Sciences cache didn't survive or this session's fetch
// hasn't finished. Sourced from i360dbs (not from the saved i360dbc). Written on
// every successful Sciences load (APP_KEYS.feedbackMailto).

function cacheFeedbackMailto(sciences: Science[]): void {
  const mailto = feedbackMailto(sciences)
  if (mailto) deviceStore.set(APP_KEYS.feedbackMailto, mailto)
  // No removal branch: a fetch that briefly lacks the Feedback row keeps the last saved one.
}

// The Reader's public address (i360dbc's MdReader, e.g. "https://…/md/?file="), saved for
// the app's own Reader page (public/md/, same site and storage): its "copy link" builds the
// public link from it instead of copying the app's internal address (ARCHITECTURE.md §5). The
// Reader checks the value before using it. Kept when a load lacks it, like the feedback link.
// Stored as JSON, the format the hub pages' settings use (hub/src/storage.js): the Reader reads it
// through the same helper.

function cacheMdReader(resource: Resource | null): void {
  if (resource && typeof resource.MdReader === 'string' && resource.MdReader.trim()) {
    deviceStore.set(MD_READER_KEY, resource.MdReader.trim())
  }
}

// The 3 icon fields the app uses (Baserow's IconName is unused), as unique
// names derived from the loaded data — no hardcoded list.
type IconTier = 'major' | 'intermediate' | 'minor'

// One pass, three tier sets; each Set dedupes by construction. Tiers stay
// separate so callers can preload by priority (below).
function collectIconNamesByTier(sciences: Science[]): Record<IconTier, Set<string>> {
  const tiers: Record<IconTier, Set<string>> = { major: new Set(), intermediate: new Set(), minor: new Set() }
  for (const s of sciences) {
    if (s.ScienceMajorIcon) tiers.major.add(s.ScienceMajorIcon)
    if (s.ScienceIntermediateIcon) tiers.intermediate.add(s.ScienceIntermediateIcon)
    if (s.ScienceMinorIcon) tiers.minor.add(s.ScienceMinorIcon)
  }
  return tiers
}

// Cache-or-fetch for the sciences and the Quran index (they differ only in
// type, cache key and fetcher). Reuse the cache unless `changed` is true or no
// cache exists yet; either way, whatever's returned becomes the new
// cache baseline. An empty list is never right: a kept one counts as no cache, so it is asked for
// again, and a fetched one is never saved. For the sciences it is then a failed load (`needed`); the
// app works without the exegesis index, so there the kept one stays, and `arrived` is false.
async function resolveCached<T>(
  cacheKey: string,
  changed: boolean,
  fetcher: () => Promise<T[]>,
  needed = false
): Promise<{ rows: T[]; arrived: boolean }> {
  const cached = loadCached<T>(cacheKey)
  if (!changed && cached?.length) return { rows: cached, arrived: true }
  const fresh = await fetcher()
  if (fresh.length === 0) {
    if (needed) throw new EmptyDataError('Baserow sent an empty sciences list')
    return { rows: cached ?? [], arrived: false }
  }
  saveCached(cacheKey, fresh)
  return { rows: fresh, arrived: true }
}

// Staged icon preloading by tier (ARCHITECTURE.md §6): Major now; Intermediate, then Minor, at idle
// time (not per tap). If the loader chunk can't load, DynamicIcon's own fallback still draws.
function preloadIconsFor(sciences: Science[]): void {
  import('@/lib/iconsLoader').then(({ preloadIcons, scheduleIdle }) => {
    const tiers = collectIconNamesByTier(sciences)
    preloadIcons(tiers.major)
    scheduleIdle(() => {
      preloadIcons(tiers.intermediate)
      scheduleIdle(() => { preloadIcons(tiers.minor) })
    })
  }).catch(() => {})
}

interface ChangeFlags {
  editionChanged: boolean
  versionChanged: boolean
  revisionChanged: boolean
}

// The i360dbc values whose change the app announces: each one's flag, its field and the name its
// last value is saved under. The new value is compared at load and saved only once everything it
// gates has loaded (changeBaseline.ts).
const BASELINES = [
  { flag: 'editionChanged', field: 'Edition', key: APP_KEYS.edition },
  { flag: 'versionChanged', field: 'Version', key: APP_KEYS.version },
  { flag: 'revisionChanged', field: 'Revision', key: APP_KEYS.revision },
] as const satisfies readonly { flag: keyof ChangeFlags; field: keyof Resource; key: string }[]

// The last real failure, kept through retries until a success: user-facing text plus the
// technical cause, so a bug report says WHAT failed; network: whether the connection or the data
// source was to blame, not this build (isNetworkFailure; for the OTA safety net, useOtaHealth.ts).
interface LoadFailure { message: string; detail: string; network: boolean }

// While loading keeps failing, the next try after this long (ARCHITECTURE.md §6).
const RETRY_INTERVAL_MS = 10000

// How long a load is waited for before a saved copy is shown meanwhile (ARCHITECTURE.md §6): long
// enough for a working connection to answer first, so nothing is swapped under the visitor, short
// enough not to keep what the device already holds behind a spinner while Baserow is slow.
const SAVED_COPY_AFTER_MS = 3000

interface DataCacheContextType {
  resource: Resource | null
  sciences: Science[]
  changeFlags: ChangeFlags
  loading: boolean
  error: string | null
  lastFailure: LoadFailure | null
  isRetrying: boolean
  // Loading failed, or is slow, and the saved copy is shown (savedData.ts): the app works, but isn't
  // fresh. `loading`, `error` and `lastFailure` still tell of the real load, which alone decides
  // update health.
  usingSavedCopy: boolean
  findExegesisUrl: (chapter: number, verse: number) => string | null
}

const DataCacheContext = createContext<DataCacheContextType | null>(null)

export function DataCacheProvider({ children }: { children: ReactNode }): JSX.Element {
  const [resource, setResource] = useState<Resource | null>(null)
  const [sciences, setSciences] = useState<Science[]>([])
  const [quran, setQuran] = useState<QuranEntry[]>([])
  const [changeFlags, setChangeFlags] = useState<ChangeFlags>({
    editionChanged: false,
    versionChanged: false,
    revisionChanged: false,
  })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [isRetrying, setIsRetrying] = useState(false)
  const [usingSavedCopy, setUsingSavedCopy] = useState(false)
  const [lastFailure, setLastFailure] = useState<LoadFailure | null>(null)

  useEffect(() => {
    let cancelled = false
    let retryTimer: ReturnType<typeof setInterval> | null = null
    let isFetching = false
    let hasAttempted = false
    let showingCopy = false   // the saved copy is on screen (set once, until a real load)

    // The saved copy, if there is one, keeps the app usable while the real load fails or is slow —
    // no change notices, no new baselines (nothing fresh arrived); a real load replaces it.
    function showSavedCopy(freshResource: Resource | null) {
      if (cancelled || showingCopy) return
      const copy = savedCopy(freshResource)
      if (!copy) return
      showingCopy = true
      setResource(copy.resource)
      setSciences(copy.sciences)
      setQuran(copy.quran)
      setUsingSavedCopy(true)
      preloadIconsFor(copy.sciences)
    }

    // Session-level retry on top of fetchJson's own (ARCHITECTURE.md §6): every RETRY_INTERVAL_MS until
    // success, no reopening needed. The isFetching guard prevents overlap.
    async function init() {
      if (isFetching) return
      isFetching = true
      // isRetrying: every automatic retry after the first attempt (its own «retrying» message).
      setIsRetrying(hasAttempted)
      hasAttempted = true
      setError(null)
      setLoading(true)

      let stage = 'i360dbc'
      let freshResource: Resource | null = null
      const slow = setTimeout(() => showSavedCopy(freshResource), SAVED_COPY_AFTER_MS)
      try {
        // i360dbc — always fetched fresh (small, cheap), drives all change checks
        const resources = await fetchResources()
        const globalResource = resources[0]
        if (cancelled) return
        // An empty answer is a failed load, as an empty sciences list: nothing replaced or confirmed.
        if (!globalResource) throw new EmptyDataError('Baserow sent no settings row')
        freshResource = globalResource
        setResource(globalResource)
        cacheMdReader(globalResource)

        const flags: ChangeFlags = { editionChanged: false, versionChanged: false, revisionChanged: false }
        for (const b of BASELINES) flags[b.flag] = hasChanged(b.key, globalResource[b.field])
        stage = 'sciences/quran'

        // Sciences + Quran resolved concurrently — each independently cached-or-fetched
        const [{ rows: freshSciences }, { rows: freshQuran, arrived }] = await Promise.all([
          resolveCached(APP_KEYS.cacheSciences, flags.editionChanged, fetchSciences, true),
          resolveCached(APP_KEYS.cacheQuran, flags.revisionChanged, fetchQuran),
        ])
        if (cancelled) return
        setSciences(freshSciences)
        setQuran(freshQuran)
        cacheFeedbackMailto(freshSciences)
        // Everything the flags gate has loaded: only now record the new
        // baselines and surface the flags (no "new edition" notice for content
        // that never arrived). An exegesis index that came empty keeps its old
        // Revision, so the next start asks for it again.
        if (!arrived) flags.revisionChanged = false
        for (const b of BASELINES) if (arrived || b.flag !== 'revisionChanged') commitBaseline(b.key, globalResource[b.field])
        setChangeFlags(flags)
        setLastFailure(null)
        saveResource(globalResource)
        showingCopy = false
        setUsingSavedCopy(false)

        preloadIconsFor(freshSciences)

        // Success — clear any retry cycle that was running
        if (retryTimer) {
          clearInterval(retryTimer)
          retryTimer = null
        }
      } catch (err) {
        if (!cancelled) {
          setError(APP.ar.loadError)
          const detail = `${stage}: ${err instanceof Error ? `${err.name}: ${err.message}` : String(err)}`
          setLastFailure({
            message: APP.ar.loadError,
            detail,
            network: isNetworkFailure(err),   // for the OTA safety net (useOtaHealth.ts)
          })
          // Kept for «الأخطاء الأخيرة» as LoadFailureNotice would report it (the retries' repeats once).
          logError('dataLoad', APP.ar.reportDataLoad, APP.ar.loadError, `${APP.ar.loadError}\n\n${detail}`)
          showSavedCopy(freshResource)   // the retries go on
          if (!retryTimer) {
            retryTimer = setInterval(() => {
              if (!cancelled) void init()
            }, RETRY_INTERVAL_MS)
          }
        }
      } finally {
        clearTimeout(slow)
        isFetching = false
        if (!cancelled) setLoading(false)
      }
    }

    void init() // never rejects: its own try/catch/finally
    return () => {
      cancelled = true
      if (retryTimer) clearInterval(retryTimer)
    }
  }, [])

  // The lookup itself is shared with the quran page and the CSE indexer (hub/src/exegesis.js).
  const exegesis = useMemo(() => exegesisRows(quran), [quran])
  const findExegesisUrl = useCallback(
    (chapter: number, verse: number): string | null =>
      findExegesisUrlFn(exegesis, chapter, verse),
    [exegesis]
  )

  const value = useMemo(
    () => ({ resource, sciences, changeFlags, loading, error, lastFailure, isRetrying, usingSavedCopy, findExegesisUrl }),
    [resource, sciences, changeFlags, loading, error, lastFailure, isRetrying, usingSavedCopy, findExegesisUrl]
  )

  return (
    <DataCacheContext.Provider value={value}>
      {children}
    </DataCacheContext.Provider>
  )
}

export function useDataCache(): DataCacheContextType {
  const ctx = useContext(DataCacheContext)
  if (!ctx) throw new Error('useDataCache must be used inside DataCacheProvider')
  return ctx
}
