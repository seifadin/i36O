import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import OSRow from '@/components/OSRow'
import SearchBar from '@/components/SearchBar'
import ScienceGrid from '@/components/ScienceGrid'
import OrnamentDivider from '@/components/OrnamentDivider'
import { HiddenHeading } from '@/components/shared'
import { APP } from '@i360/locales'

// Header sizing (ARCHITECTURE.md §6, §8): the header is drawn, off-screen, at each of the theme's four text
// sizes, largest first, and the largest whose real rendered width fits the space available is used —
// measured, never assumed; no device-width thresholds. The logo is sized in em, so it follows.
const HEADER_STEPS = ['text-xl', 'text-lg', 'text-base', 'text-sm'] as const
type HeaderStep = (typeof HEADER_STEPS)[number]

const HEADER_TITLE = APP.ar.title

// About 32 px in the header: the open star on 1x screens, the woven one where the pixels show its weave.
const LOGO = { src: '/assets/icons/logo-512.png', srcSet: '/assets/icons/logo-open-96.png 1x, /assets/icons/logo-512.png 2x' }

// A measurement-imprecision cushion, not a width guess: a real device measured a
// dead-even 328/328, and a zero-margin tie can tip either way when rendered.
const SAFETY_MARGIN_PX = 4

// Math.min(innerWidth, innerHeight) — always the portrait-equivalent width
// regardless of current orientation, since rotating just swaps which
// dimension is which; the smaller one is always the portrait width by
// definition. Gives "compute from portrait width, never recalculate for
// landscape" as a direct consequence of the math, no separate orientation
// check needed.
function currentPortraitWidth() {
  return Math.min(window.innerWidth, window.innerHeight)
}

export default function Home() {
  // useState + useLayoutEffect: recomputing the size that fits on every mount is idempotent (a
  // remount after a window resize should recompute).
  const [headerStep, setHeaderStep] = useState<HeaderStep>(HEADER_STEPS[0])
  // The chosen step's size, as drawn — the science list never goes bigger (--text-cap).
  const [titleSize, setTitleSize] = useState<string>()
  const measureRefs = useRef<(HTMLDivElement | null)[]>([])
  const headerRef = useRef<HTMLDivElement>(null)

  // useLayoutEffect, not useEffect — runs synchronously before the browser
  // paints, so even though headerStep's initial value is the largest step,
  // the user never actually sees that size flash before this corrects it.
  useLayoutEffect(() => {
    function recalculate() {
      if (!headerRef.current) return
      // The header's own side padding, as drawn: the shared gap plus each side's
      // safe-area inset (.safe-sides) — read, not assumed.
      const cs = getComputedStyle(headerRef.current)
      const availableWidth = currentPortraitWidth() - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)
      const fits = HEADER_STEPS.findIndex((_, i) => {
        const el = measureRefs.current[i]
        return el !== null && el !== undefined && el.scrollWidth + SAFETY_MARGIN_PX <= availableWidth
      })
      const chosen = fits === -1 ? HEADER_STEPS.length - 1 : fits
      setHeaderStep(HEADER_STEPS[chosen] ?? HEADER_STEPS[0])
      const chosenEl = measureRefs.current[chosen]
      if (chosenEl) setTitleSize(getComputedStyle(chosenEl).fontSize)
    }

    recalculate()

    // Measured twice: at once (whatever font is active), then again once Amiri has settled, so the
    // fallback font's width never has to be trusted.
    void document.fonts.ready.then(recalculate) // never rejects, by spec

    // Real resize handling too (PWA/desktop-browser window resize).
    window.addEventListener('resize', recalculate)
    return () => window.removeEventListener('resize', recalculate)
  }, [])

  // The height of what sits under the science list — the divider, the search box and the bottom bar,
  // with the screen's bottom inset — measured whenever the list or one of them changes size, for a toast
  // raised above them (Toast place 'above-bar': --bottom-bar-h, page-chrome.css).
  const rootRef = useRef<HTMLDivElement>(null)
  const mainRef = useRef<HTMLElement>(null)
  const [bottomBar, setBottomBar] = useState<string | null>(null)
  useLayoutEffect(() => {
    const root = rootRef.current, main = mainRef.current
    if (!root || !main) return
    const measure = () => setBottomBar(`${root.getBoundingClientRect().bottom - main.getBoundingClientRect().bottom}px`)
    measure()
    const watch = new ResizeObserver(measure)
    for (const el of [main, ...[...root.children].slice([...root.children].indexOf(main) + 1)]) watch.observe(el)
    return () => watch.disconnect()
  }, [])

  return (
    <div ref={rootRef} className="flex flex-col h-dvh bg-brand-ivory safe-edges" style={{ ...(titleSize ? { '--text-cap': titleSize } : {}), ...(bottomBar ? { '--bottom-bar-h': bottomBar } : {}) } as CSSProperties}>
      {/* Top and bottom safe-area padding here (safe-edges, page-chrome.css), not
          on the header/OSRow individually — one place; each full-width row
          clears the sides itself (safe-sides; OSRow's bar does its own). box-sizing:
          border-box (Tailwind preflight) means it's absorbed within
          h-dvh rather than pushing the layout taller than the viewport.
          bg-brand-ivory already on this element, so the inset itself
          reads as ivory, not a stray black/white bar. Real bug, real
          iPhone: native app rendered edge-to-edge under the status bar
          (Capacitor's native default); Safari tab and installed PWA were
          both already correct without this, since they reserve that
          space on their own — see index.html's viewport comment. */}

      {/* Hidden reference copies of the header, one per text size, purely for measurement,
          off-screen. Real DOM measurement, not canvas measureText(): canvas text
          measurement doesn't always match real DOM rendering for complex script shaping,
          and this header is Arabic. position:absolute + a large negative offset (not
          display:none, which reports 0 for every dimension) keeps them out of the visible
          layout; aria-hidden keeps them from screen readers. A real <img>, not a placeholder:
          at zero margin even a tiny rendering difference matters. */}
      {HEADER_STEPS.map((step, i) => (
        <div
          key={step}
          ref={el => { measureRefs.current[i] = el }}
          aria-hidden="true"
          className={`absolute -top-[9999px] -left-[9999px] flex items-center gap-sm ${step} font-bold whitespace-nowrap pointer-events-none`}
        >
          <span>&#xFD3F;</span>
          <img {...LOGO} alt="" className="h-[1.33em] w-[1.33em] object-contain" />
          <span>{HEADER_TITLE}</span>
          <span>&#xFD3E;</span>
        </div>
      ))}

      {/* The screen's heading, for screen readers to jump to; the header below is its drawing, hidden
          from them so the name is read once. */}
      <HiddenHeading>{APP.ar.title}</HiddenHeading>

      {/* App header — framed by classical ornate Arabic parentheses
          (U+FD3F / U+FD3E), not the earlier hand-drawn star flanking —
          those are removed. DOM order for RTL (first = rightmost):
          FD3F, icon, title, FD3E → visual right-to-left: FD3F icon title FD3E
          Sized by headerStep (see HEADER_STEPS above) on the row itself; the
          logo is in em, so the whole header stays proportional at every step. */}
      <div ref={headerRef} aria-hidden="true" className={`flex items-center justify-center gap-sm bg-brand-ivory safe-sides py-sm shadow-toolbar shrink-0 ${headerStep} font-bold text-brand-blue`}>
        <span aria-hidden="true">&#xFD3F;</span>
        <img
          {...LOGO}
          alt={APP.ar.logoAlt}
          className="h-[1.33em] w-[1.33em] object-contain shrink-0"
        />
        <span>{HEADER_TITLE}</span>
        <span aria-hidden="true">&#xFD3E;</span>
      </div>

      <OrnamentDivider />

      {/* Science accordion — scrollable. Normal flex flow — search bar +
          OSRow are ordinary siblings below, so this simply ends where they
          begin. No measured/guessed padding needed, unlike the reverted
          fixed-positioning attempt. A word in a name longer than its room breaks, never scrolling the
          list sideways. */}
      <main ref={mainRef} className="flex-1 overflow-y-auto break-words">
        <ScienceGrid />
      </main>

      {/* Search bar + OSRow: ordinary document flow, not fixed. */}
      <OrnamentDivider />
      <div className="shrink-0 bg-brand-ivory">
        <SearchBar />
      </div>
      <OSRow />

    </div>
  )
}
