import { useCallback, useEffect, useState, CSSProperties } from 'react'
import { ICON, THEME_ICON } from '@/lib/icons'
import { Popup, Toolbar, GhostButton, ToolbarStart } from '@/components/shared'
import type { Numerals, ThemeChoice } from '@i360/theme-loader'
import { dayFirstToNumeric } from '@i360/dates'
import { getOtaBuild } from '@/lib/feedbackReport'
import { i360Theme } from '@/lib/theme'
import { useAppState } from '@/store/appState'
import { useDataCache } from '@/store/dataCache'
import { detectOS, isDesktop, resolveEffectiveOS } from '@/hooks/usePlatform'
import { useBriefly } from '@/hooks/useBriefly'
import { AndroidIcon, AppleIcon, GoogleIcon, HuaweiIcon } from './BrandIcons'
import Dialog from './Dialog'
import { LoadFailureNotice } from './ReportNotice'
import { APP } from '@i360/locales'

const T = APP.ar

const TOOLTIP_MS = 1500 // how long a toggle's tooltip stays up

// Layout order: OS_WebToggle (leftmost) → MobileServicesToggle → [NumeralsButton,
// ThemeButton, VersionMenu] (rightmost group)
// RTL rule used throughout this project: first item in HTML = rightmost visually,
// last item in HTML = leftmost visually. So HTML order here is:
// VersionMenu, ThemeButton, NumeralsButton, MobileServicesToggle, OS_WebToggle.
// The theme/numerals pair keeps the order of every i360 page (theme to the right
// of numerals, ARCHITECTURE.md §4) and the hub's Arabic labels and icons.

// The shared theme's two buttons (2026-10-21, ARCHITECTURE.md §3) — the same choices, labels
// and icons as the hub pages (ARCHITECTURE.md §4), stored per site, so the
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

// The bar's floating note above an item: on hover (desktop) or briefly after a tap (phones have
// no hover). aria-hidden: the item itself carries the same words as its name. Inside a
// `group relative` parent.
function BarTooltip({ text, show, align = 'center' }: { text: string; show: boolean; align?: 'center' | 'left' }) {
  return (
    <Popup as="span" aria-hidden="true" className={`pointer-events-none absolute -top-7 whitespace-nowrap px-sm py-xs text-base text-brand-blue transition-opacity group-hover:opacity-100 ${
      align === 'left' ? 'left-0' : 'left-1/2 -translate-x-1/2'
    } ${
      show ? 'opacity-100' : 'opacity-0'
    }`}>
      {text}
    </Popup>
  )
}

// The data sign, always on the bar (as the Reader's connection sign): loading, fresh
// (database-check, green), the saved copy shown because loading failed (database-x, red), or
// — while the 10 s retries try again — retrying (the turning loading icon, muted, as the grid's
// own «إعادة المحاولة…» line): green fresh, muted and turning working, red not refreshed.
// A tap shows its note; once loading has failed it opens the failure's details and report instead.
function DataSign() {
  const { loading, lastFailure, usingSavedCopy } = useDataCache()
  const [showTooltip, flashTooltip] = useBriefly(false, TOOLTIP_MS)
  const [detailsOpen, setDetailsOpen] = useState(false)
  const failed = usingSavedCopy || lastFailure !== null
  const state = loading ? (failed ? 'retrying' : 'loading') : failed ? 'saved' : 'fresh'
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
    <span className="group relative flex items-center">
      <GhostButton icon={<Icon className={colour} />} aria-label={text}
        onClick={() => { if (failed) setDetailsOpen(true); else flashTooltip(true) }} />
      <BarTooltip text={text} show={showTooltip} />
      {lastFailure && (
        <LoadFailureNotice failure={usingSavedCopy ? { ...lastFailure, message: T.dataSaved } : lastFailure}
          open={detailsOpen} onClose={() => setDetailsOpen(false)} />
      )}
    </span>
  )
}

function ToggleItem({
  active,
  icon,
  ariaLabel,
  onToggle,
  tooltipAlign = 'center',
  triPosition,
}: {
  // active drives the binary switch's on/off color — meaningless (and
  // unused) in tri mode, hence optional.
  active?: boolean
  icon: React.ReactNode
  ariaLabel: string
  onToggle: () => void
  tooltipAlign?: 'center' | 'left'
  // When defined, renders a THREE-position track instead of the binary
  // switch — same h-5 w-9 footprint and knob, three stops instead of two
  // (a sibling of OS_WebToggle beside it). Knob stops follow RTL
  // first-is-right: 0=right (Google), 1=center (Huawei), 2=left (Apple);
  // each tap advances the cycle, so the knob slides leftward and wraps.
  // Track stays brand-green — a target is always selected; gray would read
  // as disabled. The track itself shows the control is tappable and where
  // it stands (ARCHITECTURE.md §3). One component for both switches:
  // the tooltip-flash machinery is the same (one decision in one place).
  triPosition?: 0 | 1 | 2
}) {
  // Mobile has no real :hover — tapping already toggles the switch, so the
  // same tap also briefly reveals the tooltip as confirmation of what was
  // just switched to. Desktop keeps the existing pure-CSS hover, unaffected.
  const [showTooltip, flashTooltip] = useBriefly(false, TOOLTIP_MS)

  function handleToggle() {
    onToggle()
    flashTooltip(true)
  }

  // Knob stop for tri mode: track w-9 (36px), knob w-4 (16px), 2px inset →
  // center stop = (36-16)/2 = 10px. transition-all animates the slide,
  // same as the binary knob.
  const knobStyle: CSSProperties =
    triPosition === undefined
      ? ({ [active ? 'left' : 'right']: '2px' } as CSSProperties)
      : triPosition === 0 ? { right: '2px' }
      : triPosition === 1 ? { left: '10px' }
      : { left: '2px' }

  // Toggle switch (rightmost within this item) + icon to its left
  return (
    <div className="flex items-center gap-xs">
      <button
        type="button"
        onClick={handleToggle}
        className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${
          triPosition !== undefined || active ? 'bg-brand-green' : 'bg-brand-disabled'
        }`}
        aria-pressed={triPosition === undefined ? active : undefined}
        // The label lives on the sibling icon, so the button needs its own accessible
        // name — the same ariaLabel (ARCHITECTURE.md §3).
        aria-label={ariaLabel}
      >
        <span
          className="absolute top-0.5 h-4 w-4 rounded-full bg-brand-on-accent transition-all"
          style={knobStyle}
        />
      </button>
      {/* Icon + tooltip: the floating note shows on hover (desktop pointer)
          OR briefly after a tap (mobile, via showTooltip). Positioned above
          the icon since OSRow sits at the bottom of the screen — a tooltip
          below would risk running off-screen. tooltipAlign='left' anchors
          the tooltip's left edge to the icon (extending rightward, inward
          from the screen edge) instead of the default symmetric centering —
          needed for OS_WebToggle specifically, the bar's leftmost item,
          where a centered tooltip's left half could extend past the
          physical viewport edge and trigger horizontal scroll (real bug
          found on a real desktop browser).
          Both spans below are aria-hidden now that the switch button itself
          carries the accessible name (aria-label above) — avoids a screen
          reader hearing the same label announced two or three times in a
          row. The tooltip specifically: opacity:0 (unlike display:none)
          does NOT remove an element from the accessibility tree, so its
          text was being exposed to screen readers regardless of visibility
          — a second redundant-text source found on closer review, on top
          of the icon span. Both are inherently sighted-user-only
          interaction patterns (something that appears near where you just
          looked or tapped) with zero benefit to a screen reader either way. */}
      <span className="group relative flex items-center">
        <span className="text-brand-blue" aria-hidden="true">
          {icon}
        </span>
        <BarTooltip text={ariaLabel} show={showTooltip} align={tooltipAlign} />
      </span>
    </div>
  )
}

export default function OSRow() {
  const { state, setState } = useAppState()
  const { resource } = useDataCache()
  const [versionOpen, setVersionOpen] = useState(false)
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
  // separator "٫" (ARCHITECTURE.md §3). The digits themselves are converted app-wide (lib/theme.ts).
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
  const osIcon = state.useWeb
    ? <ICON.web />
    : effectiveOS === 'ios' ? <AppleIcon /> : <AndroidIcon />
  const osAriaLabel = state.useWeb ? T.web : effectiveOS === 'ios' ? T.apple : T.android

  // Middle slot, two distinct controls (never both):
  //
  // Real Android device — the binary Google/Huawei switch. Real iOS shows
  // nothing (exactly one store, no choice to make).
  const realOS = detectOS()
  const showBinaryServicesToggle = !state.useWeb && realOS === 'android'
  const hmsIcon = state.useHMS ? <HuaweiIcon /> : <GoogleIcon />
  const hmsAriaLabel = state.useHMS ? T.huawei : T.google

  // Desktop simulator — a three-way cycle: Google → Huawei → Apple → …
  // (the first tap does what the binary switch does). Each state is an explicit PAIR write so no
  // stale flag survives a transition — cycling into Apple clears useHMS,
  // otherwise Huawei bot/search variants would silently leak into the
  // Apple simulation (the same stale-flag class computeUseHuawei's !useWeb
  // gate was added for). Deliberate nuance left as-is: a desktop with
  // isChina simulating Apple still gets Huawei search/bot — matching what
  // a real Chinese iPhone does (Apple store links + Huawei services).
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

  return (
    <Toolbar variant="bottom" className={`justify-between${isSimulating ? ' bg-brand-highlight' : ''}`}>

      {/* Right group: VersionMenu — rightmost (first in HTML for RTL) — then
          the shared theme's theme and numerals buttons, the order of every i360
          page (ARCHITECTURE.md §3, §4). Both buttons'
          labels show digits on purpose, so they're kept as written
          (data-i360-digits="keep", lib/theme.ts). The bar and its buttons are
          every i360 toolbar's (hub/src/page-chrome.css, imported by index.css):
          height, widths, tap areas, colours, focus ring; the simulator keeps
          its own highlight. */}
      <ToolbarStart>
        <GhostButton icon={<ICON.menu />} label={T.versionInfo} onClick={() => setVersionOpen(true)} />
        <GhostButton icon={<ThemeIcon />} label={i360Theme.themeLabel(choice)} onClick={() => { i360Theme.cycle() }} />
        <GhostButton className="numerals-btn" label={i360Theme.numeralsLabel(numerals)} data-i360-digits="keep" onClick={() => { i360Theme.cycleNumerals() }}>
          {i360Theme.NUMERALS_SAMPLE[numerals]}
        </GhostButton>
        <DataSign />
      </ToolbarStart>

      {/* Middle — real Android: the original binary Google/Huawei switch */}
      {showBinaryServicesToggle && (
        <ToggleItem
          active={state.useHMS}
          icon={hmsIcon}
          ariaLabel={hmsAriaLabel}
          onToggle={() => setState({ useHMS: !state.useHMS })}
        />
      )}

      {/* Middle — desktop simulator: three-way store-target cycle rendered
          as a THREE-position switch (same footprint/knob as the binary
          toggle beside it; the track shows it can be tapped and where it stands).
          Simulator-blue bar stays on throughout (isSimulating above),
          keeping the simulation visually honest regardless of target. */}
      {isSimulating && (
        <ToggleItem
          icon={simIcon}
          ariaLabel={simAriaLabel}
          onToggle={cycleSimTarget}
          triPosition={simPosition}
        />
      )}

      {/* OS_WebToggle — leftmost (last in HTML for RTL) — switch + icon, always visible.
          tooltipAlign="left": this is always the bar's leftmost item, so its
          tooltip anchors from its own left edge rather than centering
          symmetrically — see ToggleItem's comment for why. */}
      <ToggleItem
        active={state.useWeb}
        icon={osIcon}
        ariaLabel={osAriaLabel}
        onToggle={() => setState({ useWeb: !state.useWeb })}
        tooltipAlign="left"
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
  )
}
