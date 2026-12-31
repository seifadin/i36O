import { useCallback, useEffect, useRef, useState } from 'react'
import { ICON, THEME_ICON } from '@/lib/icons'
import { ListItem, Popup, Rows, Toolbar, GhostButton, ToolbarStart, SettingsButtons, ToggleSwitch, ToolbarFolding } from '@/components/shared'
import type { Numerals, ThemeChoice } from '@i360/theme-loader'
import { dayFirstToNumeric } from '@i360/dates'
import { getOtaBuild } from '@/lib/feedbackReport'
import { i360Theme } from '@/lib/theme'
import { useAppState } from '@/store/appState'
import { useDataCache } from '@/store/dataCache'
import { useFavourites } from '@/store/favourites'
import { useMenu } from '@/hooks/useMenu'
import { detectOS, isDesktop, resolveEffectiveOS } from '@/hooks/usePlatform'
import { useBriefly } from '@/hooks/useBriefly'
import { BRIEF_MS } from '@i360/timing'
import { AndroidIcon, AppleIcon, GoogleIcon, HuaweiIcon } from './BrandIcons'
import Dialog from './Dialog'
import { LoadFailureNotice } from './ReportNotice'
import RecentErrors from './RecentErrors'
import { APP } from '@i360/locales'

const T = APP.ar

// Layout order: OS_WebToggle (leftmost) → the middle switch → [data sign, ★, NumeralsButton,
// ThemeButton, ⋮] (rightmost group)
// RTL rule used throughout this project: first item in HTML = rightmost visually,
// last item in HTML = leftmost visually. So HTML order here is:
// ⋮, ThemeButton, NumeralsButton, ★, data sign, the middle switch, OS_WebToggle.
// The theme/numerals pair keeps the order of every i360 page (theme to the right
// of numerals, ARCHITECTURE.md §8) and the hub's Arabic labels and icons.

// The shared theme's two buttons (ARCHITECTURE.md §6) — the same choices, labels
// and icons as the hub pages (ARCHITECTURE.md §8), stored per site, so the
// app and its merged pages share them. Their text (the numerals sample and both
// tooltips) comes from the shared theme loader, like the hub pages'.

// The current choices, kept in step with changes made here, in another tab, or by the device.
function useSharedChoices() {
  const [choice, setChoice] = useState<ThemeChoice>(i360Theme.getChoice)
  const [numerals, setNumerals] = useState<Numerals>(i360Theme.getNumerals)
  useEffect(() => {
    const stopTheme = i360Theme.onChange((s) => setChoice(s.choice))
    const stopNumerals = i360Theme.onNumeralsChange((s) => setNumerals(s.numerals))
    return () => { stopTheme(); stopNumerals() }
  }, [])
  return { choice, numerals }
}
//
// OS_WebToggle: switch + label, always visible, always interactive (all platforms).
// MobileServicesToggle: visible only when useWeb === false.

// The bar's floating note above an item: while a mouse is over it (desktop) or briefly after a tap
// (phones have no hover: useMouseHover) — the shared reveal (data-reveal, its fade in page-chrome.css).
// aria-hidden: the item itself carries the same words as its name. Inside a `relative` parent; its place:
// ARCHITECTURE.md §8, Floating boxes (`edge`).
function BarTooltip({ text, show, edge }: { text: string; show: boolean; edge?: 'end' }) {
  return (
    <Popup as="span" variant="tooltip" edge={edge} aria-hidden="true" data-reveal="" data-shown={show ? '' : undefined}>
      {text}
    </Popup>
  )
}

// Whether a mouse is over an element (a finger's tap is not a hover, so phones never set it): spread
// the handlers on the element.
function useMouseHover() {
  const [over, setOver] = useState(false)
  return [over, {
    onPointerEnter: (e: React.PointerEvent) => { if (e.pointerType === 'mouse') setOver(true) },
    onPointerLeave: () => setOver(false),
  }] as const
}

// The data sign, always on the bar (as the Reader's connection sign): loading (also while a saved
// copy is shown ahead of a slow answer), fresh (database-check, green), the saved copy shown because
// loading failed (database-x, red), or
// — while the 10 s retries try again — retrying (the turning loading icon, muted, as the grid's
// own «إعادة المحاولة…» line): green fresh, muted and turning working, red not refreshed.
// A tap shows its note; once loading has failed it opens the failure's details and report instead.
function DataSign() {
  const { loading, lastFailure, usingSavedCopy } = useDataCache()
  const [showTooltip, flashTooltip] = useBriefly(false, BRIEF_MS)
  const [hover, hoverHandlers] = useMouseHover()
  const [detailsOpen, setDetailsOpen] = useState(false)
  const failed = usingSavedCopy || lastFailure !== null
  const state = loading ? (lastFailure ? 'retrying' : 'loading') : failed ? 'saved' : 'fresh'
  const text = {
    loading: T.loading,
    retrying: T.retrying,
    saved: usingSavedCopy ? T.dataSaved : T.loadError,
    fresh: T.dataFresh,
  }[state]
  const working = state === 'loading' || state === 'retrying'
  const Icon = working ? ICON.loading : state === 'saved' ? ICON.unavailable : ICON.available
  const colour = working ? 'text-brand-muted animate-spin' : state === 'saved' ? 'text-brand-danger' : 'text-brand-quran'
  return (
    <span className="relative flex items-center" {...hoverHandlers}>
      <GhostButton icon={<Icon className={colour} />} aria-label={text}
        onClick={() => { if (lastFailure) setDetailsOpen(true); else flashTooltip(true) }} />
      <BarTooltip text={text} show={showTooltip || hover} />
      {lastFailure && (
        <LoadFailureNotice failure={usingSavedCopy ? { ...lastFailure, message: T.dataSaved } : lastFailure}
          open={detailsOpen} onClose={() => setDetailsOpen(false)} />
      )}
    </span>
  )
}

// One of the bar's switches (the shared ToggleSwitch) with its tooltip: the floating note shows on hover
// (desktop pointer) or briefly after a tap (mobile has no real :hover, so the tap that switches also
// shows what it switched to). Above the switch, as the bar sits at the bottom of the screen;
// tooltipEdge='end' anchors it to the switch's end edge, extending inward — needed for the bar's
// outermost item, where a centred tooltip could pass the screen's edge and scroll the page sideways
// (a real bug, found on a desktop browser). The tooltip names the choice made, for sighted users; the
// switch carries the accessible name (ToggleSwitch: a two-way one the choice it makes, as «فتح المصادر»;
// the three-way one the choice made). The two-way ones show only the chosen side's icon (labels:
// 'chosen'), as the three-way one beside them does.
function SwitchItem({ id, states, position, label, tooltip, sides, sideNames, labels, icon, onToggle, tooltipEdge }: {
  id?: string; states: 2 | 3; position: 0 | 1 | 2; label: string; tooltip: string; sides?: [React.ReactNode, React.ReactNode]; sideNames?: [string, string]; labels?: 'both' | 'chosen'; icon?: React.ReactNode
  onToggle: () => void; tooltipEdge?: 'end'
}) {
  const [showTooltip, flashTooltip] = useBriefly(false, BRIEF_MS)
  const [hover, hoverHandlers] = useMouseHover()
  return (
    // Folded away (ToolbarFolding sets `hidden`), it must win over `flex`.
    <span id={id} className="relative flex items-center [&[hidden]]:hidden" {...hoverHandlers}>
      <ToggleSwitch states={states} position={position} label={label} sides={sides} sideNames={sideNames} labels={labels} icon={icon} onToggle={() => { onToggle(); flashTooltip(true) }} />
      <BarTooltip text={tooltip} show={showTooltip || hover} edge={tooltipEdge} />
    </span>
  )
}

export default function OSRow() {
  const { state, setState } = useAppState()
  const { setMenuHost, closeList } = useFavourites()
  // The favourites menu (useMenu: the hub's wireMenu): ★ opens it above the bar; the science grid fills
  // its place (ScienceGrid.tsx) with the menu itself, placed by its Popup, which stays drawn while hidden,
  // so opening moves focus to its first row.
  const starRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement | null>(null)
  const menuPlace = useCallback((el: HTMLDivElement | null) => { menuRef.current = el; setMenuHost(el) }, [setMenuHost])
  useMenu(starRef, menuRef, { closeRef: closeList })
  const { resource } = useDataCache()
  const [versionOpen, setVersionOpen] = useState(false)
  // ⋮: a menu above it, as ★'s (useMenu) — «الأخطاء الأخيرة» (RecentErrors.tsx), «معلومات التطبيق».
  const moreRef = useRef<HTMLButtonElement>(null)
  const moreMenuRef = useRef<HTMLElement>(null)
  const closeMore = useRef<(() => void) | null>(null)
  useMenu(moreRef, moreMenuRef, { closeRef: closeMore })
  const [errorsOpen, setErrorsOpen] = useState(false)
  const { choice, numerals } = useSharedChoices()
  const ThemeIcon = THEME_ICON[choice]

  // Stable (useCallback), so Dialog's focus/keydown effect isn't rebuilt on every
  // OSRow render while the dialog is open — same as App.tsx's dialogs.
  const handleVersionClose = useCallback(() => {
    setVersionOpen(false)
  }, [])

  // One source for the OTA build (feedbackReport.ts — read once at startup).
  // Read at render: opening the About dialog re-renders, so it's current.
  const otaVersion = getOtaBuild()

  // In Arabic-Indic and Persian numerals the zero (٠ / ۰) looks like a dot, so
  // "0.13.2" would read as "٠٠١٣٠٢": between digits, "." becomes the Arabic
  // separator "٫" (ARCHITECTURE.md §6). The digits themselves are converted app-wide (lib/theme.ts).
  const versionDots = (text: string) => text.replace(/(\d)\.(?=\d)/g, numerals === 'western' ? '$1.' : '$1٫')
  // Its release dates (written day first by the hook) shown year first and held in that order,
  // like every numeric date in i360 (hub/src/dates.js). Until i360dbc's Version arrives, a
  // deliberately placeholder-looking «إصدار -», so it doesn't pass for a real version number.
  const appVersion = versionDots(dayFirstToNumeric(resource?.Version || T.versionUnknown))

  // The OTA build line stays a code (its commit and time stay as they are), but
  // the app version inside it is shown like the line above: on phones it reads
  // "0.13.2+otk.<commit>.<time>", on web just "0.13.2". Only that exact version
  // (this build's own, __APP_VERSION__) is converted, wherever it sits; if it
  // isn't found, the line simply shows unchanged.
  const otaDisplay = otaVersion?.replace(__APP_VERSION__, () =>
    i360Theme.toNumerals(versionDots(__APP_VERSION__), numerals))

  // Effective OS drives the leftmost icon. Real android/ios devices:
  // unaffected by useWeb/simIOS. Desktop + !useWeb: simulated per the
  // cycle below ('android' or 'ios' via simIOS).
  const effectiveOS = resolveEffectiveOS(state.useWeb, state.simIOS)
  // Its sides: the device's own system (as it would be without the web: real or simulated), then the web.
  const appIos = resolveEffectiveOS(false, state.simIOS) === 'ios'
  const appIcon = appIos ? <AppleIcon /> : <AndroidIcon />
  const osAriaLabel = state.useWeb ? T.web : effectiveOS === 'ios' ? T.apple : T.android

  // Middle slot, two distinct controls (never both):
  //
  // Real Android device — the binary Google/Huawei switch. Real iOS shows
  // nothing (exactly one store, no choice to make).
  const realOS = detectOS()
  const showBinaryServicesToggle = !state.useWeb && realOS === 'android'
  const hmsAriaLabel = state.useHMS ? T.huawei : T.google

  // Desktop simulator — a three-way cycle: Google → Huawei → Apple → … (the first tap does what
  // the binary switch does). ⚠️ Each state writes both flags, so none survives a transition (Apple
  // clears useHMS). A desktop with isChina simulating Apple still gets Huawei search and bot, as a
  // real Chinese iPhone does.
  const isSimulating = isDesktop() && !state.useWeb
  const simIcon = state.simIOS ? <AppleIcon /> : state.useHMS ? <HuaweiIcon /> : <GoogleIcon />
  const simAriaLabel = state.simIOS ? T.apple : state.useHMS ? T.huawei : T.google
  // Knob stop mirrors the cycle order, RTL first-is-right: Google=0
  // (right), Huawei=1 (center), Apple=2 (left) — each tap slides the knob
  // one stop leftward, wrapping back to the right.
  const simPosition: 0 | 1 | 2 = state.simIOS ? 2 : state.useHMS ? 1 : 0
  function cycleSimTarget() {
    if (!state.simIOS && !state.useHMS) setState({ useHMS: true, simIOS: false }) // Google → Huawei
    else if (!state.simIOS && state.useHMS) setState({ useHMS: false, simIOS: true }) // Huawei → Apple
    else setState({ useHMS: false, simIOS: false }) // Apple → Google
  }

  // The bar folds by measurement (ToolbarFolding); what leaves it stands as a row in ⋮.
  const barRef = useRef<HTMLDivElement>(null)
  const middle = showBinaryServicesToggle ? 'hms' : isSimulating ? 'sim' : ''
  const themeLabel = i360Theme.themeLabel(choice)
  const numeralsSample = i360Theme.NUMERALS_SAMPLE[numerals]
  const numeralsLabel = i360Theme.numeralsLabel(numerals)

  return (
    // The bar, and the favourites menu's place just above it — outside the bar, so the menu's rows keep
    // their own look, not the bar's buttons'; from the screen's start edge, so a long list or message
    // keeps the screen's width and wraps inside it.
    <div className="relative">
      <Toolbar ref={barRef} variant="bottom" highlight={isSimulating} className="justify-between">

        {/* Right group: ⋮ — rightmost (first in HTML for RTL) — then
            the shared theme's theme and numerals buttons, the order of every i360
            page (ARCHITECTURE.md §6, §8). Both buttons'
            labels show digits on purpose, so they're kept as written
            (data-i360-digits="keep", lib/theme.ts). The bar and its buttons are
            every i360 toolbar's (hub/src/page-chrome.css, imported by index.css):
            height, widths, tap areas, colours, focus ring; the simulator keeps
            its own highlight. */}
        <ToolbarStart>
          <GhostButton ref={moreRef} icon={<ICON.menu />} label={T.more} aria-haspopup="true" aria-expanded="false" aria-controls="more-menu" />
          <SettingsButtons
            themeIcon={<ThemeIcon />} themeLabel={themeLabel} onTheme={() => { i360Theme.cycle() }}
            numeralsSample={numeralsSample} numeralsLabel={numeralsLabel} onNumerals={() => { i360Theme.cycleNumerals() }}
          />
          <GhostButton ref={starRef} icon={<ICON.favourite />} label={T.favourites} aria-haspopup="true" aria-expanded="false" aria-controls="favourites-menu" />
          <DataSign />
        </ToolbarStart>

        {/* Middle — real Android: the binary Google/Huawei switch */}
        {showBinaryServicesToggle && (
          <SwitchItem
            id="bar-store"
            states={2} position={state.useHMS ? 1 : 0} sides={[<GoogleIcon />, <HuaweiIcon />]} sideNames={[T.google, T.huawei]} labels="chosen"
            label={T.deviceServices} tooltip={hmsAriaLabel}
            onToggle={() => setState({ useHMS: !state.useHMS })}
          />
        )}

        {/* Middle — desktop simulator: three-way store-target cycle rendered
            as a THREE-position switch (same footprint/knob as the binary
            toggle beside it; the track shows it can be tapped and where it stands).
            Simulator-blue bar stays on throughout (isSimulating above),
            keeping the simulation visually honest regardless of target. */}
        {isSimulating && (
          <SwitchItem
            id="bar-store"
            states={3} position={simPosition} icon={simIcon}
            label={simAriaLabel} tooltip={simAriaLabel}
            onToggle={cycleSimTarget}
          />
        )}

        {/* OS_WebToggle — leftmost (last in HTML for RTL) — switch + icon, always visible.
            tooltipEdge="end": this is always the bar's outermost item, so its
            tooltip anchors from its own end edge rather than centering
            symmetrically — see SwitchItem's comment for why. */}
        <SwitchItem
          states={2} position={state.useWeb ? 1 : 0} sides={[appIcon, <ICON.web />]} sideNames={[appIos ? T.apple : T.android, T.web]} labels="chosen"
          label={T.openResources} tooltip={osAriaLabel}
          onToggle={() => setState({ useWeb: !state.useWeb })}
          tooltipEdge="end"
        />

        <Dialog
          open={versionOpen}
          title={T.appInfo}
          message={
            <>
              {appVersion}
              {'\n'}
              {T.developer}
              {otaVersion && (
                <>
                  {'\n'}
                  {/* dir="ltr" — this is a technical, Latin-script string
                      (version, hash, timestamp) embedded in an RTL dialog;
                      explicit direction avoids relying on the bidi
                      algorithm's own default handling for mixed content. */}
                  <span dir="ltr" className="text-sm" data-i360-digits="keep">({otaDisplay})</span>
                </>
              )}
            </>
          }
          onClose={handleVersionClose}
        />
      </Toolbar>
      <div ref={menuPlace} hidden />
      <Popup ref={moreMenuRef} id="more-menu" place="above" hidden role="group" aria-label={T.more} className="max-h-[60vh] w-max max-w-[calc(100vw-2*var(--safe-gap))] overflow-y-auto">
        <Rows>
          <ListItem onClick={() => { closeMore.current?.(); setErrorsOpen(true) }}>{T.recentErrors}</ListItem>
          <ListItem onClick={() => { closeMore.current?.(); setVersionOpen(true) }}>{T.appInfo}</ListItem>
          {/* What the bar folds away. `hidden` is constant, so React leaves it to the bar's folding.
              A tap keeps the menu open, to go on cycling. */}
          <ListItem id="more-theme" hidden icon={<ThemeIcon />} onClick={() => { i360Theme.cycle() }}>{themeLabel}</ListItem>
          <ListItem id="more-numerals" hidden data-i360-digits="keep" icon={<span className="font-bold">{numeralsSample}</span>} onClick={() => { i360Theme.cycleNumerals() }}>{numeralsLabel}</ListItem>
          {showBinaryServicesToggle && (
            <ListItem key="hms" id="more-store" hidden icon={state.useHMS ? <HuaweiIcon /> : <GoogleIcon />} onClick={() => setState({ useHMS: !state.useHMS })}>{T.deviceServicesOf(hmsAriaLabel)}</ListItem>
          )}
          {isSimulating && (
            <ListItem key="sim" id="more-store" hidden icon={simIcon} onClick={cycleSimTarget}>{T.deviceServicesOf(simAriaLabel)}</ListItem>
          )}
        </Rows>
      </Popup>
      <ToolbarFolding barRef={barRef} menuRef={moreMenuRef} moreRef={moreRef} middle={middle}
        changes={`${choice} ${numerals} ${state.useWeb} ${state.useHMS} ${state.simIOS}`} />
      <RecentErrors open={errorsOpen} onClose={() => setErrorsOpen(false)} />
    </div>
  )
}
