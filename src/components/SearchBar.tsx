import { useLayoutEffect, useRef, useState } from 'react'
import { ICON } from '@/lib/icons'
import { useAppState } from '@/store/appState'
import { useDataCache } from '@/store/dataCache'
import { isArabic, translateToArabic } from '@/api/translator'
import { computeUseHuawei } from '@/hooks/usePlatform'
import { useBriefly } from '@/hooks/useBriefly'
import { BRIEF_MS } from '@i360/timing'
import { openNewTab } from '@i360/platform'
import { openResource } from '@/lib/openResource'
import { i360Theme } from '@/lib/theme'
import { Announcer, FieldBox, GhostButton, SearchField } from '@/components/shared'
import { APP } from '@i360/locales'

const T = APP.ar

// Icon mapping confirmation:
// Search   → search icon inside input LEFT side
// Bot      → AI assistant outside input LEFT of it
// Keyboard → virtual keyboard outside leftmost

// Strict full-string match only — a substring like "تفسير آية 2.255" does NOT
// trigger exegesis, only a pure digits.digits string does.
const EXEGESIS_PATTERN = /^\d+\.\d+$/

// 'invalid': malformed chapter.verse input (exegesis only).
// 'notfound': valid input, but no exegesis match exists (exegesis only) —
// genuinely "no matching data," distinct from an open failure below.
// 'openfailed': the browser action itself failed (e.g. a blocked popup) — any
// path that opens via openResource().
type FlashIcon = 'invalid' | 'notfound' | 'openfailed' | null
type SearchPhase = 'translating' | 'opening' | null

export default function SearchBar() {
  const { state } = useAppState()
  const { resource, findExegesisUrl } = useDataCache()

  const [query, setQuery] = useState('')
  // One submit at a time: blocks double-taps while a search/exegesis open is
  // in flight (translation can take seconds). A ref, not state — two quick
  // taps can both land before a state update. Repeating a finished search is
  // allowed, e.g. after closing the results.
  const busyRef = useRef(false)

  // One-shot forced-search-only override — armed by tapping SearchIcon.
  // Bypasses pattern detection for the NEXT submission only, then reverts.
  const [overrideArmed, setOverrideArmed] = useState(false)

  // A brief post-submit flash (the shared BRIEF_MS) — overrides the live icon momentarily
  // to signal invalid input or no exegesis match, then reverts automatically.
  const [flash, flashIconFor] = useBriefly<FlashIcon>(null, BRIEF_MS)

  // Two distinct in-flight phases for the custom-search path:
  // 'translating' (ICON.translating) — only for non-Arabic text, during the MS
  // Translator call. 'opening' (ICON.loading) — always, while resolving/opening
  // the URL. Arabic text skips straight to 'opening'. Never used for the
  // exegesis path, which is a synchronous local lookup with no "in flight" state.
  const [searchPhase, setSearchPhase] = useState<SearchPhase>(null)

  // The field's hint: the short one where the full one doesn't fit, measured — the full one drawn
  // off-screen beside the field, in its font, against the room inside the field, its own padding
  // taken off. A hint wider than the room ends in an ellipsis (index.css).
  const hintRef = useRef<HTMLSpanElement>(null)
  const [shortHint, setShortHint] = useState(false)
  useLayoutEffect(() => {
    const hint = hintRef.current
    const input = hint?.parentElement?.querySelector('input')
    if (!hint || !input) return
    // Watched: the field's width, and the hint's own (the font arriving, a larger text size).
    const watch = new ResizeObserver(() => {
      const { paddingLeft, paddingRight } = getComputedStyle(input)
      const room = input.getBoundingClientRect().width - parseFloat(paddingLeft) - parseFloat(paddingRight)
      setShortHint(hint.getBoundingClientRect().width > room)
    })
    watch.observe(input)
    watch.observe(hint)
    return () => watch.disconnect()
  }, [])

  const trimmed = query.trim()
  // chapter.verse may be typed in any of the three digit sets (Arabic
  // keyboards often give ٠١٢٣ by default), and with the Arabic decimal
  // separator ٫ — read as Western digits and a dot (ARCHITECTURE.md §6).
  // Invisible direction marks, which a pasted reference often carries, are left out. Only the
  // exegesis check uses this; a search sends what was typed.
  const exegesisTerm = i360Theme.toNumerals(query.replace(/\p{Bidi_Control}/gu, '').trim(), 'western').replace(/٫/g, '.')
  const isExegesisMatch = EXEGESIS_PATTERN.test(exegesisTerm)

  function handleSearchIconTap() {
    setOverrideArmed(prev => !prev)
  }

  // Bot and keyboard have no other icon states: their usual icon, or briefly the failure icon.
  const [botFailed, flashBotFailed] = useBriefly(false, BRIEF_MS)
  const [keyboardFailed, flashKeyboardFailed] = useBriefly(false, BRIEF_MS)

  // Keyboard + Bot URLs — derived from the cached i360dbc record (no fetch here)
  const useHuawei = computeUseHuawei(state.useWeb, state.isChina, state.useHMS)
  const keyboardUrl = (useHuawei ? resource?.Huawei_VirtualKeyboard : resource?.Google_VirtualKeyboard) ?? ''
  const botUrl = (useHuawei ? resource?.Huawei_BotSearch : resource?.BotSearch) ?? ''

  // Where a URL opens: one shared decision (lib/openResource.ts). It now
  // reports in-app browser failures too, so 'openfailed' is truthful there.
  const openCtx = { useWeb: state.useWeb, uriSchemes: resource?.URIschemes ?? '', inWebList: resource?.inWebList ?? '' }

  async function handleSubmit() {
    if (!trimmed) {
      flashIconFor('invalid')
      return
    }

    if (busyRef.current) return
    busyRef.current = true

    const routeToExegesis = !overrideArmed && isExegesisMatch
    if (overrideArmed) setOverrideArmed(false) // one-shot — consumed on submit

    try {
      if (routeToExegesis) {
        await handleExegesisSubmit(exegesisTerm)
      } else {
        await handleSearch()
      }
    } finally {
      busyRef.current = false
    }
  }

  // fExegesis-equivalent — chapter.verse dot format, chapter=split[0], verse=split[1]
  async function handleExegesisSubmit(value: string) {
    const [chapterStr, verseStr] = value.split('.')
    const chapter = Number(chapterStr)
    const verse = Number(verseStr)

    if (!Number.isFinite(chapter) || !Number.isFinite(verse) || chapter <= 0 || verse < 0) {
      flashIconFor('invalid')
      return
    }

    // Dot-to-colon normalization — kept for possible future use (e.g. matching
    // tanzil.net's Chapter:Verse convention): `${chapter}:${verse}`.
    // Not currently consumed by anything, so not computed here to avoid dead code.

    const url = findExegesisUrl(chapter, verse)

    if (!url) {
      flashIconFor('notfound')
      return
    }

    const opened = await openResource(url, openCtx)
    if (!opened) flashIconFor('openfailed')
  }

  // fSearchCustom-equivalent. Choreography: Arabic text → loading while
  // opening, then reverts. Non-Arabic text → translating while translating,
  // then loading while opening, then reverts. openFailed flash only on a
  // genuine open failure. CustomSearch/Huawei_CustomSearch (search engine cx)
  // and Translator (translator endpoint URL) are read from cached i360dbc —
  // wired up this session; both fall back to their VITE_* env var if the
  // Baserow field is empty/not yet loaded.
  async function handleSearch() {
    // The trimmed value throughout, as handleSubmit validated it — no stray
    // spaces in the translation or the search URL.
    if (!trimmed) return

    let arabicTerm = trimmed
    if (!isArabic(trimmed)) {
      setSearchPhase('translating')
      try { arabicTerm = await translateToArabic(trimmed, resource?.Translator) }
      catch { arabicTerm = trimmed }
    }

    setSearchPhase('opening')
    // Baserow's CustomSearch/Huawei_CustomSearch is a complete search-URL
    // template ending in Google CSE's fragment convention (#gsc.q=), meant
    // to have the query appended directly — NOT a bare cx value for a
    // standard ?q= query string, which is a different (and wrong) URL shape.
    // The env-var fallback is built in the same template shape from the cx
    // alone, for consistency with what's actually configured in Baserow.
    const csTemplate = (useHuawei ? resource?.Huawei_CustomSearch : resource?.CustomSearch)
      || `https://cse.google.com/cse?cx=${import.meta.env.VITE_PSE_CX}#gsc.tab=0&gsc.sort=&gsc.q=`
    const pseUrl = `${csTemplate}${encodeURIComponent(arabicTerm)}`
    const opened = await openResource(pseUrl, openCtx)

    setSearchPhase(null)
    if (!opened) flashIconFor('openfailed')
  }

  async function handleBot() {
    if (!botUrl) return
    const opened = await openResource(botUrl, openCtx, 'bot')
    if (!opened) flashBotFailed(true)
  }

  // Keyboard links are native-app deep links (install/open a keyboard app,
  // or device keyboard settings) — not browsable web pages. Always opens
  // externally, never routes through the useWeb-aware WebView logic.
  function handleKeyboard() {
    if (!keyboardUrl) return
    if (!openNewTab(keyboardUrl)) flashKeyboardFailed(true)
  }

  // Accessible name for the search-options button — mirrors the icon choice
  // below, so screen readers get what the changing icon shows. transientStatus is
  // shared by both values (same state, same messages); null when nothing
  // transient applies, so each ?? falls through to its own default.
  const transientStatus: string | null =
    flash === 'invalid' ? T.invalidInput :
    flash === 'notfound' ? T.noExegesis :
    flash === 'openfailed' ? T.linkOpenFailed :
    searchPhase === 'translating' ? T.translating :
    searchPhase === 'opening' ? T.openingResults :
    null

  const searchIconLabel = transientStatus ?? (
    overrideArmed ? T.searchOnlyArmed :
    isExegesisMatch ? T.verseDetected :
    T.searchOptions
  )

  // Separate from the button label above: covers only the genuinely
  // transient/ephemeral events (brief flashes, in-flight phases, plus
  // Bot/Keyboard's own failures) that need proactive announcement
  // regardless of what currently has focus — e.g. an "invalid input"
  // flash appears on THIS icon after tapping Submit, a different button,
  // so nothing here would otherwise reach a screen reader unless it's
  // wrapped in a live region. Empty string when nothing transient is
  // happening, so the live region stays silent by default.
  const liveMessage = transientStatus ?? (
    botFailed ? T.assistantFailed :
    keyboardFailed ? T.keyboardFailed :
    ''
  )

  return (
    <div className="search-row flex flex-wrap items-center gap-sm safe-sides py-sm bg-brand-ivory border-b border-brand-border">
      {/* Visually hidden, announces the transient states above regardless
          of which element currently has focus. role="status" + explicit
          aria-live="polite" together for the broadest, most reliable
          screen-reader support. */}
      <Announcer>{liveMessage}</Announcer>

      {/* Search input with SearchIcon (right) + Search-execute icon (left) */}
      <FieldBox className="gap-sm">
        {/* SearchIcon — live 3-state indicator + one-shot override control.
            searchAuto: auto-detect, input doesn't match (resting/default,
            including empty input). Tapping while empty flashes invalid.
            exegesis: auto-detect, input matches chapter.verse live.
            translating: custom search translating a non-Arabic term (in flight).
            searchOnly: forced search-only override armed (tap to arm/disarm).
            loading: custom search opening the resolved URL (in flight). */}
        <GhostButton
          onClick={handleSearchIconTap}
          label={searchIconLabel}
          icon={<>
            {flash === 'invalid' && <ICON.invalid />}
            {flash === 'notfound' && (
              <ICON.notFound className="-scale-x-100" />
            )}
            {flash === 'openfailed' && <ICON.openFailed />}
            {!flash && searchPhase === 'translating' && <ICON.translating />}
            {!flash && searchPhase === 'opening' && <ICON.loading className="animate-spin" />}
            {!flash && !searchPhase && overrideArmed && <ICON.searchOnly />}
            {!flash && !searchPhase && !overrideArmed && isExegesisMatch && <ICON.exegesis />}
            {!flash && !searchPhase && !overrideArmed && !isExegesisMatch && <ICON.searchAuto />}
          </>}
        />

        <SearchField
          id="i360-search"
          name="search"
          value={query}
          onChange={e => setQuery(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && handleSubmit()}
          placeholder={shortHint ? T.searchPlaceholderShort : T.searchPlaceholder}
          aria-label={T.search}
          // The standard form pattern: many screen readers announce
          // "invalid entry" when a focused field has aria-invalid
          // true. Only ever true for the same brief window (BRIEF_MS) the
          // invalid-input flash shows, then clears itself with it.
          aria-invalid={flash === 'invalid'}
          dir="rtl"
        />
        <span ref={hintRef} aria-hidden="true" className="absolute -top-[9999px] -left-[9999px] whitespace-nowrap pointer-events-none">
          {T.searchPlaceholder}
        </span>
        {/* Search icon inside input on LEFT (last in RTL flex = leftmost) */}
        <GhostButton onClick={handleSubmit} label={T.search} icon={<ICON.search />} />
      </FieldBox>

      {/* Together, so large text puts both under the box (index.css), at the same end */}
      <div className="flex items-center gap-sm ms-auto">
        {/* Bot — outside input LEFT */}
        <GhostButton onClick={handleBot} disabled={!botUrl} label={T.assistant} icon={botFailed ? <ICON.openFailed /> : <ICON.assistant />} />

        {/* Keyboard — leftmost */}
        <GhostButton onClick={handleKeyboard} disabled={!keyboardUrl} label={T.keyboard} icon={keyboardFailed ? <ICON.openFailed /> : <ICON.keyboard />} />
      </div>
    </div>
  )
}
