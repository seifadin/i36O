import { useEffect, useMemo, useRef, useState, Fragment, ReactNode } from 'react'
import { Capacitor } from '@capacitor/core'
import { useAppState } from '@/store/appState'
import { useDataCache } from '@/store/dataCache'
import { useFavourites } from '@/store/favourites'
import { Science } from '@/api/dataSource'
import { computeIsGMSorApple, computeUseHuawei, resolveEffectiveOS } from '@/hooks/usePlatform'
import { groupSciences } from '@/lib/groupSciences'
import { checkPageReachable } from '@/lib/reachability'
import { wait } from '@i360/net'
import { openResource, ownPagePath } from '@/lib/openResource'
import { ICON } from '@/lib/icons'
import { fetchIcon, iconLoaded, loadedIcon } from '@/lib/iconsLoader'
import { APP } from '@i360/locales'
import Dialog from '@/components/Dialog'
import { LoadFailureNotice } from '@/components/ReportNotice'
import { createPortal } from 'react-dom'
import { Announcer, Banner, Disclosure, EmptyState, GhostButton, ListItem, Popup, Rows, StatusLine, Toast } from '@/components/shared'

const T = APP.ar

// Visible fallback for a missing/misnamed icon — silently rendering nothing
// would make a bad icon name indistinguishable from "no icon set" (a failure
// nobody sees is hard to diagnose). CircleSlash makes a bad name noticeable.
const FALLBACK_ICON = <ICON.badIcon />

// A science's icon, by its Lucide name from Baserow: drawn at once when already loaded (the
// preload, dataCache.tsx), else as soon as it arrives; nothing until then.
function DynamicIcon({ name }: { name: string }) {
  const [, setArrived] = useState(0)
  useEffect(() => {
    if (iconLoaded(name)) return
    let live = true
    void fetchIcon(name).then(() => { if (live) setArrived((n) => n + 1) })
    return () => { live = false }
  }, [name])
  if (!iconLoaded(name)) return null
  return loadedIcon(name) ?? FALLBACK_ICON
}

// One row for a minor science, under an intermediate or directly under its major (only the indent
// differs: its words 3 gaps in vs 2, as before the shared list item, whose own padding is counted). ⚠️ At module scope, onTap as a prop: a component defined inside
// another's render remounts on every render.

// A science or group row is the shared disclosure (shared.tsx; look: page-chrome.css), as in the
// CSE. Placed here: every row reaches the screen's edges (its highlight and dividers), its content
// keeping the shared gap from them, clear of any safe-area inset (safe-sides), one gap more per
// level down; its text each level's size, never bigger than the app's title (the disclosure's own,
// capped by Home.tsx's --text-cap).
// A name keeps its words whole and breaks only a word longer than the room it has (Home.tsx): its
// text may then be narrower than that word ([&>span:last-child]:min-w-0).
const HEAD = { 1: 'safe-sides [&>span:last-child]:min-w-0', 2: 'safe-sides [--safe-level:2] [&>span:last-child]:min-w-0' } as const

// A science row's indent, before it: its words 3 gaps in under a group, 2 under a major; and the
// room left beside it, the most its name takes.
const INDENT = {
  nested: 'ms-[calc(var(--safe-gap)*3-var(--i360-space-sm,0.5rem))] max-w-[calc(100%-var(--safe-gap)*3+var(--i360-space-sm,0.5rem))]',
  direct: 'ms-[calc(var(--safe-gap)*2-var(--i360-space-sm,0.5rem))] max-w-[calc(100%-var(--safe-gap)*2+var(--i360-space-sm,0.5rem))]',
} as const

// One expandable row of the science list: what it holds, a line between each.
function ScienceRow({ level, label, icon, open, onToggle, children }: {
  level: 1 | 2
  label: string
  icon?: string | null
  open: boolean
  onToggle: () => void
  children: ReactNode
}) {
  return (
    <Disclosure level={level} text={label} icon={icon ? <DynamicIcon name={icon} /> : undefined} open={open} onToggle={onToggle} headClassName={HEAD[level]}>
      <Rows>{children}</Rows>
    </Disclosure>
  )
}

function MinorButton({
  science,
  indent,
  starred,
  onTap,
  onAppendixTap,
  onStarTap,
}: {
  science: Science
  indent: 'nested' | 'direct'
  starred: boolean
  onTap: (science: Science) => void
  onAppendixTap: (science: Science) => void
  onStarTap: (science: Science, star: HTMLElement) => void
}) {
  return (
    // The app's own row, built from shared parts: the list item (the science's icon and name) and its
    // ghost buttons. The row clears the screen's edges (safe-sides at level 0: the insets alone); a
    // nested science sits one step further in. Where the name's longest word and the buttons don't
    // fit side by side, the buttons go under the name, at the row's end. A word longer than the row
    // breaks (the list's own, Home.tsx; here for the favourites menu, drawn outside it).
    <div data-science-row="" className="flex w-full flex-wrap items-center safe-sides [--safe-level:0] break-words">
      <ListItem
        onClick={() => onTap(science)}
        icon={science.ScienceMinorIcon ? <DynamicIcon name={science.ScienceMinorIcon} /> : undefined}
        className={`flex-1 [&>span:last-child]:min-w-0 ${INDENT[indent]}`}
      >
        {science.ScienceMinor_Ar}
      </ListItem>
      <div className="ms-auto flex items-center">
        {science.WebAppendix && (
          <GhostButton
            // stopPropagation isn't actually needed here — this is a sibling
            // of the row button, not nested inside it, so there's no bubbling
            // "row tap" to prevent — but kept explicit anyway since it costs
            // nothing and removes any doubt for a future reader.
            onClick={e => { e.stopPropagation(); onAppendixTap(science) }}
            label={T.attachmentOf(science.ScienceMinor_Ar)}
            icon={<ICON.attachment />}
          />
        )}
        {/* ☆ on every row (muted), ★ in the accent once starred: the row's end, after the paperclip. Its
            label says its state (add / remove), not aria-pressed — never both — so no pressed fill either. */}
        {science.ScienceMinor_En && (
          <GhostButton
            onClick={e => onStarTap(science, e.currentTarget)}
            label={starred ? T.removeFavouriteNamed(science.ScienceMinor_Ar) : T.addFavouriteNamed(science.ScienceMinor_Ar)}
            icon={<ICON.favourite className={starred ? 'fill-current text-brand-blue' : 'text-brand-muted'} />}
          />
        )}
      </div>
    </div>
  )
}

// Short status pill above the bottom bar (the Toast's place 'above-bar': fixed, so it works from inside
// the scrolling grid).
const CHECK_FLASH_MS = 450 // "site available" shows this long before the open

function StatusPill({ busy, text }: { busy?: boolean; text: string }) {
  return (
    <Toast place="above-bar">
      {busy ? <ICON.loading className="animate-spin" /> : <ICON.checked />}
      <span>{text}</span>
    </Toast>
  )
}

export default function ScienceGrid() {
  const { state } = useAppState()
  const { sciences, resource: globalResource, loading, isRetrying, lastFailure, usingSavedCopy } = useDataCache()
  const { favourites, toggle, menuHost, closeList } = useFavourites()
  const [openMajorId, setOpenMajorId] = useState<number | null>(null)
  const [openIntermediateId, setOpenIntermediateId] = useState<number | null>(null)
  // Reachability-check UI: checkFlash = the brief "available" pill before opening;
  // unreachableUrl drives the warning dialog.
  const [checkFlash, setCheckFlash] = useState(false)
  const [unreachableUrl, setUnreachableUrl] = useState<string | null>(null)
  // Unified loading/retry/error indicator. lastFailure (dataCache.tsx) persists
  // through retries until a real success, so the indicator stays tappable
  // instead of flickering every ~10s retry cycle.
  const [errorDialogOpen, setErrorDialogOpen] = useState(false)
  const [checking, setChecking] = useState(false)
  const [blockedUrl, setBlockedUrl] = useState<string | null>(null)
  // A ref, not state: two quick taps can both land before a state update.
  const busyRef = useRef(false)

  const groups = useMemo(() => groupSciences(sciences), [sciences])
  // The favourites, in the science list's own order.
  const favouriteRows = useMemo(() => groups.flatMap(g => g.children.flatMap(c => (c.kind === 'intermediate' ? c.items.map(i => i.science) : [c.science])))
    .filter(sc => sc.ScienceMinor_En && favourites.has(sc.ScienceMinor_En)), [groups, favourites])
  const isStarred = (sc: Science) => !!sc.ScienceMinor_En && favourites.has(sc.ScienceMinor_En)
  const starTap = (sc: Science) => { if (sc.ScienceMinor_En) toggle(sc.ScienceMinor_En) }

  // A star taken off in the favourites menu drops its row, and the focus with it: first moved to
  // the next row's star (its last button: a second press takes off another, never opens a site),
  // else to the menu's button.
  function unstar(sc: Science, star: HTMLElement) {
    const next = star.closest('[data-science-row]')?.nextElementSibling?.querySelector<HTMLElement>('button:last-child')
    ;(next ?? document.querySelector<HTMLElement>('[aria-controls="favourites-menu"]'))?.focus()
    starTap(sc)
  }

  function resolveUrl(science: Science): string {
    if (computeIsGMSorApple(state.useWeb, state.isChina, state.useHMS, state.simIOS)) {
      return resolveEffectiveOS(state.useWeb, state.simIOS) === 'ios' ? science.AppleAppStore ?? '' : science.GooglePlayStore ?? ''
    }
    if (computeUseHuawei(state.useWeb, state.isChina, state.useHMS)) {
      return science.HuaweiAppGallery ?? ''
    }
    return science.Web ?? ''
  }

  // Where a URL opens: one shared decision (lib/openResource.ts).
  const openCtx = { useWeb: state.useWeb, uriSchemes: globalResource?.URIschemes ?? '', inWebList: globalResource?.inWebList ?? '' }
  const open = (url: string) => openResource(url, openCtx)

  // R8: an open that runs after an await (the check below) can be popup-
  // blocked on the web. openResource() reports that, so offer it again behind
  // a button — a fresh tap.
  async function openOrOffer(url: string) {
    if (!(await open(url))) setBlockedUrl(url)
  }

  // A4: one tap at a time — the check can take ~10s, and a second tap would
  // start a second check and a second open. "checking" shows it's working.
  async function handleMinorTap(science: Science) {
    const url = resolveUrl(science)
    if (!url || busyRef.current) return
    busyRef.current = true
    try {
      // The app's own pages ship with it: nothing to check.
      if (globalResource?.WebsiteStatus && !ownPagePath(url)) {
        setChecking(true)
        const reachable = await checkPageReachable(url)
        setChecking(false)
        if (!reachable) {
          setUnreachableUrl(url)
          return
        }
        setCheckFlash(true)
        await wait(CHECK_FLASH_MS)
        setCheckFlash(false)
      }
      await openOrOffer(url)
    } finally {
      busyRef.current = false
      setChecking(false)
    }
  }

  async function handleAppendixTap(science: Science) {
    if (science.WebAppendix) await openOrOffer(science.WebAppendix)
  }

  // The favourites menu, in its place above the bottom bar's ★ (OSRow.tsx), drawn whatever the grid
  // shows (still loading, it says so; failed with nothing saved, it says why), so ★ never opens an empty
  // one. A row opens the resource as the grid does and closes the menu (focus back on ★); a star taken
  // off here only drops its row.
  const favouritesMenu = menuHost && createPortal(
    <Popup id="favourites-menu" place="above" role="group" aria-label={T.favourites} className="max-h-[60vh] w-max max-w-[calc(100vw-2*var(--safe-gap))] overflow-y-auto">
      {groups.length === 0
        ? (loading
          ? <StatusLine id="favourites-loading" keep icon={<ICON.loading className="animate-spin" />}>{T.loading}</StatusLine>
          : <EmptyState>{lastFailure?.message ?? T.noFavourites}</EmptyState>)
        : favouriteRows.length > 0 ? (
          <Rows>
            {favouriteRows.map(sc => (
              <MinorButton
                key={`fav-${sc.ScienceMinorId}`}
                science={sc}
                indent="direct"
                starred
                onTap={x => { closeList.current?.(); void handleMinorTap(x) }}
                onAppendixTap={x => { closeList.current?.(); void handleAppendixTap(x) }}
                onStarTap={unstar}
              />
            ))}
          </Rows>
        ) : <EmptyState>{T.noFavourites}</EmptyState>}
    </Popup>,
    menuHost,
  )

  // A failed load, said to screen readers: first in each of the returns below, so the region is there
  // before the words are, and the words stay through the retries (said once).
  const announcer = <Announcer>{lastFailure && !usingSavedCopy ? lastFailure.message : ''}</Announcer>

  if (loading && !lastFailure && !usingSavedCopy) {
    // First load, no failure or saved copy yet: the shared status line, not a button (nothing to report).
    return (
      <>
        {announcer}
        <StatusLine id="grid-loading" keep icon={<ICON.loading className="animate-spin" />} className="m-md justify-center">{T.loading}</StatusLine>
        {favouritesMenu}
      </>
    )
  }
  // With the saved copy shown, the grid is drawn as usual; the bottom bar's data sign says it
  // isn't fresh and opens the failure's details (OSRow.tsx).
  if (lastFailure && !usingSavedCopy) {
    // At least one failure since the last success: one tappable indicator for loading, retrying
    // and failed, opening the error details and a report (as the OTA rollback notice, App.tsx);
    // closed at once after reporting.
    return (
      <>
        {announcer}
        {/* Retrying and failed: the shared notice, as the hub pages' errors — a button, as tapping it
            opens the details; while retrying, its spinner and words. */}
        <Banner onClick={() => setErrorDialogOpen(true)} className="m-md flex w-[calc(100%-2*var(--i360-space-md,1rem))] items-center justify-center gap-sm">
          {loading && <ICON.loading className="animate-spin" />}
          <span>{loading ? (isRetrying ? T.retrying : T.loading) : lastFailure.message}</span>
        </Banner>
        <LoadFailureNotice failure={lastFailure} open={errorDialogOpen} onClose={() => setErrorDialogOpen(false)} />
        {favouritesMenu}
      </>
    )
  }

  return (
    <Fragment>
      {announcer}
      {checking && <StatusPill busy text={T.checkingSite} />}
      {checkFlash && <StatusPill text={T.siteAvailable} />}
      <Dialog
        open={!!unreachableUrl}
        title={T.siteUnreachableTitle}
        message={T.siteUnreachable}
        onClose={() => setUnreachableUrl(null)}
        // Native: the check is reliable, so "OK" stays the default. Web: CapacitorHttp
        // falls back to fetch, so CORS often makes this a false positive (ARCHITECTURE.md §6) —
        // "continue anyway" is emphasized there.
        emphasizeSecondary={!Capacitor.isNativePlatform()}
        secondaryAction={{
          label: T.continueAnyway,
          onClick: () => {
            const url = unreachableUrl
            setUnreachableUrl(null)
            if (url) void open(url) // never rejects
          },
        }}
      />
      <Dialog
        open={!!blockedUrl}
        title={T.openBlockedTitle}
        message={T.openBlocked}
        onClose={() => setBlockedUrl(null)}
        emphasizeSecondary
        secondaryAction={{
          label: T.open,
          onClick: () => {
            const url = blockedUrl
            setBlockedUrl(null)
            if (url) void open(url) // a fresh tap; never rejects
          },
        }}
      />
      {favouritesMenu}
      <Rows>
      {groups.map(group => (
        <ScienceRow
          key={group.majorId}
          level={1}
          label={group.major}
          icon={group.majorIcon}
          open={openMajorId === group.majorId}
          onToggle={() => {
            setOpenMajorId(openMajorId === group.majorId ? null : group.majorId)
            setOpenIntermediateId(null)
          }}
        >
          {group.children.map(child =>
            child.kind === 'intermediate' ? (
              <ScienceRow
                key={`int-${child.intermediateId}`}
                level={2}
                label={child.intermediate}
                icon={child.intermediateIcon}
                open={openIntermediateId === child.intermediateId}
                onToggle={() => setOpenIntermediateId(openIntermediateId === child.intermediateId ? null : child.intermediateId)}
              >
                {child.items.map(({ science }) => (
                  <MinorButton
                    key={science.ScienceMinorId}
                    science={science}
                    indent="nested"
                    starred={isStarred(science)}
                    onTap={handleMinorTap}
                    onAppendixTap={handleAppendixTap}
                    onStarTap={starTap}
                  />
                ))}
              </ScienceRow>
            ) : (
              <MinorButton
                key={`minor-${child.science.ScienceMinorId}`}
                science={child.science}
                indent="direct"
                starred={isStarred(child.science)}
                onTap={handleMinorTap}
                onAppendixTap={handleAppendixTap}
                onStarTap={starTap}
              />
            )
          )}
        </ScienceRow>
      ))}
      </Rows>
    </Fragment>
  )
}
