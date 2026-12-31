import { forwardRef, useLayoutEffect, useRef, type ButtonHTMLAttributes, type HTMLAttributes, type InputHTMLAttributes, type MouseEvent, type ReactNode, type Ref, type RefObject } from 'react'
import { ICON } from '@/lib/icons'
import { SWITCH_KEYS } from '@i360/components'
import { fittingToolbar } from '@i360/toolbar'

// The app's shared components (their look: hub/src/page-chrome.css). Each writes exactly the
// structure of its hub builder in hub/src/components.js — the same element, own classes and fixed
// attributes — so the app and the hub pages can't drift: shared.test.ts renders each one and
// compares it with the hub builder's markup for the same inputs. Components use these, never the
// classes themselves (shared.test.ts checks that too). `className` is placement only (a margin, a
// width, a position), as `class` is on the hub.

const cx = (own: string, extra?: string) => (extra ? `${own} ${extra}` : own)

type ButtonBase = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'className' | 'type' | 'title' | 'aria-label'>

// A ghost button (hub: ghostButton): no pill and no outline, a fill when hovered or on — the bottom
// bar's buttons and the search bar's. Its icon and/or its `text`, icon first; or its own content
// (the numerals sample). `label` names it — the tooltip and the screen readers' name.
export const GhostButton = forwardRef<HTMLButtonElement, ButtonBase & {
  icon?: ReactNode; text?: string; label?: string; className?: string; children?: ReactNode
}>(function GhostButton({ icon, text, label, className, children, ...rest }, ref) {
  return (
    <button ref={ref} className={cx('i360-btn-ghost', className)} type="button" title={label} aria-label={label} {...rest}>
      {icon}{text !== undefined && <span>{text}</span>}{children}
    </button>
  )
})

// A button (hub: button): its words, its icon alone (icon-only, .i360-btn-icon), or its icon then
// words. `primary` fills it, `small` makes it smaller.
export const Button = forwardRef<HTMLButtonElement, ButtonBase & {
  primary?: boolean; small?: boolean; icon?: ReactNode; label?: string; className?: string; type?: 'button' | 'submit'; children?: ReactNode
}>(function Button({ primary, small, icon, label, className, type = 'button', children, ...rest }, ref) {
  const iconOnly = icon !== undefined && children === undefined
  const own = ['i360-btn', primary && 'i360-btn-primary', small && 'i360-btn-sm', iconOnly && 'i360-btn-icon'].filter(Boolean).join(' ')
  return (
    <button ref={ref} className={cx(own, className)} type={type} title={label} aria-label={label} {...rest}>
      {icon}{children}
    </button>
  )
})

type BoxProps = Omit<HTMLAttributes<HTMLElement>, 'className'> & { className?: string; children?: ReactNode }

// Where a pop-up sits (Popup, below): a dialog or a tooltip, or a place named.
type PopupPlace = { variant: 'dialog'; place?: never; edge?: never } | { variant: 'tooltip'; place?: never; edge?: 'end' }
  | { variant?: never; place: 'below' | 'above' | 'bar' | 'bar-end'; edge?: never }

// A pop-up (hub: box('popup')): a <div>, or a <span> when it is a tooltip; its `place` or `edge` as the
// builder's (ARCHITECTURE.md §8, Floating boxes).
export const Popup = forwardRef<HTMLElement, BoxProps & { as?: 'div' | 'span' } & PopupPlace>(function Popup({ as = 'div', variant, place, edge, className, children, ...rest }, ref) {
  const Tag = as
  const own = ['i360-popup', variant && `i360-popup-${variant}`, place && `i360-popup-${place}`, edge && `i360-popup-${edge}`].filter(Boolean).join(' ')
  return <Tag ref={ref as Ref<HTMLDivElement & HTMLSpanElement>} className={cx(own, className)} {...rest}>{children}</Tag>
})

// The dim layer behind a dialog, centring it (hub: box('backdrop')).
export const Backdrop = forwardRef<HTMLDivElement, BoxProps>(function Backdrop({ className, children, ...rest }, ref) {
  return <div ref={ref} className={cx('i360-backdrop', className)} {...rest}>{children}</div>
})

// A notice (hub: box('banner')): a status <div>, or a <button> when tapping it opens its details.
export function Banner({ className, children, onClick, ...rest }: BoxProps & { onClick?: () => void }) {
  return onClick
    ? <button className={cx('i360-banner', className)} type="button" onClick={onClick} {...rest}>{children}</button>
    : <div className={cx('i360-banner', className)} role="status" {...rest}>{children}</div>
}

// A short message that comes and goes (hub: box('toast')); its `place`: ARCHITECTURE.md §8, Floating boxes.
export function Toast({ place, className, children, ...rest }: BoxProps & { place?: 'above-bar' }) {
  return <div className={cx(place ? `i360-toast i360-toast-${place}` : 'i360-toast', className)} role="status" aria-live="polite" {...rest}>{children}</div>
}

// A search field inside a field box (hub: field) — kind search, in-box: the box gives its look; the
// standard search-box behaviour (a search key on the keyboard, no remembered entries, corrections or
// spelling marks), as every search box of the encyclopedia.
export function SearchField({ className, ...rest }: Omit<InputHTMLAttributes<HTMLInputElement>, 'className' | 'type'> & { className?: string }) {
  return <input className={cx('i360-field-input', className)} type="search" enterKeyHint="search" autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false} {...rest} />
}

// A hidden announcer (hub: announcer): words for screen readers only.
export function Announcer({ className, children, ...rest }: BoxProps) {
  return <span className={cx('sr-only', className)} role="status" aria-live="polite" {...rest}>{children}</span>
}

// The screen's heading for screen readers only, hidden as the announcer's words are (the app's alone:
// the pages' headings are drawn).
export function HiddenHeading({ children }: { children: ReactNode }) {
  return <h1 className="sr-only">{children}</h1>
}

// A toolbar (hub: box('toolbar')): the app's is the bottom one (variant 'bottom'); its parts below.
// `highlight`: the highlight's colour (data-highlight; the bar while it simulates a phone).
export const Toolbar = forwardRef<HTMLDivElement, BoxProps & { variant?: 'sticky' | 'bottom'; highlight?: boolean }>(function Toolbar({ variant, highlight, className, children, ...rest }, ref) {
  return <div ref={ref} className={cx(variant ? `toolbar toolbar-${variant}` : 'toolbar', className)} data-highlight={highlight ? '' : undefined} {...rest}>{children}</div>
})

// The bottom bar folds by measurement, as the hub pages' bars do (fittingToolbar; ARCHITECTURE.md
// §8), as far as its width and the text size ask, in this order: theme and numerals leave it; a
// tighter spacing; the middle store switch leaves it; the tightest. What leaves stands as a row in
// ⋮. The elements by id, in the bar and in the menu (OSRow.tsx, which owns them: nothing moves, only
// `hidden` is set). `middle` names which store switch there is, '' for none; `changes` differs
// whenever something on the bar may have changed its width. Draws nothing: placed after the bar and
// the menu, so both are there as its effects run.
export function ToolbarFolding({ barRef, menuRef, moreRef, middle, changes }: {
  barRef: RefObject<HTMLElement | null>; menuRef: RefObject<HTMLElement | null>; moreRef: RefObject<HTMLElement | null>
  middle: string; changes: string
}): null {
  const refit = useRef<() => void>(() => {})

  // A new helper whenever the middle switch comes or goes: its element is another then. Its first
  // fit sets every level, so nothing the last one hid stays hidden.
  useLayoutEffect(() => {
    const bar = barRef.current, menu = menuRef.current
    if (!bar || !menu) return
    const find = (root: HTMLElement, id: string) => root.querySelector<HTMLElement>(`#${id}`)
    const both = (...found: (HTMLElement | null)[]) => found.filter((e) => e !== null)
    const store = find(bar, 'bar-store'), storeRow = find(menu, 'more-store')
    const fit = fittingToolbar({ bar, fold: [
      { hide: both(find(bar, 'btn-theme'), find(bar, 'btn-numerals')), show: both(find(menu, 'more-theme'), find(menu, 'more-numerals')) },
      { dense: 1 },
      ...(store && storeRow ? [{ hide: [store], show: [storeRow] }] : []),
      { dense: 2 },
    ] })
    // Focus on something that folded away (or unfolded out of the menu) moves to ⋮. A fit tries
    // every level from the first, so a menu row is hidden for a moment, which takes its focus: given
    // back.
    refit.current = () => {
      const held = document.activeElement as HTMLElement | null
      fit()
      if (!held || !(bar.contains(held) || menu.contains(held))) return
      if (held.closest('[hidden]:not(#more-menu)')) moreRef.current?.focus()
      else if (document.activeElement !== held) held.focus()
    }
    refit.current()

    let live = true
    let frame = 0
    // At most once a frame.
    const watch = new ResizeObserver(() => {
      frame ||= requestAnimationFrame(() => { frame = 0; refit.current() })
    })
    watch.observe(bar)
    void document.fonts.ready.then(() => { if (live) refit.current() }) // never rejects, by spec
    return () => {
      live = false
      watch.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [barRef, menuRef, moreRef, middle])

  useLayoutEffect(() => { refit.current() }, [changes])
  return null
}

// A toolbar's start (hub: box('toolbarStart')): its settings — ⋮, theme, numerals.
export function ToolbarStart({ className, children, ...rest }: BoxProps) {
  return <div className={cx('tb-start', className)} {...rest}>{children}</div>
}

// A field's look round a field and its buttons (hub: box('fieldBox')) — the search bar.
export function FieldBox({ className, children, ...rest }: BoxProps) {
  return <div className={cx('i360-field i360-field-search', className)} {...rest}>{children}</div>
}

// A list of rows, a line between each (hub: box('rows')) — the science list, at each level.
export function Rows({ className, children, ...rest }: BoxProps) {
  return <div className={cx('i360-rows', className)} {...rest}>{children}</div>
}

// A row that opens and closes what it holds (hub: disclosure): the browser's <details>, so screen
// readers announce it as expanded or collapsed. React decides which is open (`open`; a tap asks
// `onToggle`), so the science list keeps one open at a time, and draws what it holds only while
// open. Level 1: a science, 2: a group inside one; `inline`: a collapsed list inside a text. Its
// heading: the chevron (the right one shows by itself), an optional `icon`, its `text`, an optional
// `count`. `headClassName` places the heading (the screen's edges, the list's sizes); `className`
// the whole. Nothing else goes in the heading: a button there would also open and close it.
export function Disclosure({ level = 1, inline, icon, text, count, open, onToggle, id, className, headClassName, children }: {
  level?: 1 | 2; inline?: boolean; icon?: ReactNode; text: string; count?: string; open: boolean; onToggle: () => void
  id?: string; className?: string; headClassName?: string; children?: ReactNode
}) {
  const toggle = (e: MouseEvent) => { e.preventDefault(); onToggle() }
  return (
    <details className={cx(`i360-disclosure i360-disclosure-${inline ? 'inline' : level}`, className)} id={id} open={open}>
      <summary className={cx('i360-disclosure-head', headClassName)} onClick={toggle}>
        <span className="i360-disclosure-chevron" aria-hidden="true"><ICON.collapsed /><ICON.expanded /></span>
        {icon && <span className="i360-disclosure-icon" aria-hidden="true">{icon}</span>}
        <span className="i360-disclosure-text">{text}</span>
        {count !== undefined && <span className="i360-disclosure-count" data-disclosure-count="">{count}</span>}
      </summary>
      {open && children}
    </details>
  )
}

// A list's row (hub: listItem): a <button> with its words — after its `icon`, on one line, when it has
// one. (Its link form and its ticking form are the hub's alone so far: the app has none.)
export function ListItem({ icon, className, children, ...rest }: ButtonBase & { icon?: ReactNode; className?: string; children?: ReactNode }) {
  return icon
    ? <button className={cx('i360-list-item i360-list-item-has-icon', className)} type="button" {...rest}><span className="i360-list-item-icon" aria-hidden="true">{icon}</span><span>{children}</span></button>
    : <button className={cx('i360-list-item', className)} type="button" {...rest}>{children}</button>
}

// What a list shows with nothing in it (hub: emptyState).
export function EmptyState({ className, children, ...rest }: BoxProps) {
  return <div className={cx('i360-empty', className)} {...rest}>{children}</div>
}

// The theme and numerals buttons, in the order of every i360 page (hub: settingsButtons): the theme's
// icon, then the numerals sample (its digits kept as written: lib/theme.ts), each named by its label;
// a tap cycles its choice (the caller's onTheme / onNumerals).
export function SettingsButtons({ themeIcon, themeLabel, onTheme, numeralsSample, numeralsLabel, onNumerals }: {
  themeIcon: ReactNode; themeLabel: string; onTheme: () => void; numeralsSample: string; numeralsLabel: string; onNumerals: () => void
}) {
  return (
    <>
      <GhostButton id="btn-theme" icon={themeIcon} label={themeLabel} onClick={onTheme} />
      <GhostButton id="btn-numerals" className="numerals-btn" label={numeralsLabel} data-i360-digits="keep" onClick={onNumerals}>{numeralsSample}</GhostButton>
    </>
  )
}

// A switch (hub: toggleSwitch): one for every two-way choice, and a three-way one. Its track moves its
// knob one stop per tap (the caller's `onToggle`, wrapping round); `position` the stop, 0 at the start.
// Two-way: `sides`, a label on each side (its words, or an icon with its name in `sideNames`, which
// icons need), the chosen one marked; a tap on the other side, or an arrow key, toggles it too. For
// screen readers a radio group named by `label`, the choice itself (as «فتح المصادر»), its sides the
// options; the track draws the choice and flips it on a tap, never focused or read. `labels: 'chosen'`
// shows only the chosen side's label, after the track, as the three-way one shows its one (the other
// still a radio, unseen). `id` on the whole.
// Three-way: the track a plain button, its `label` the choice made (its tooltip and name), `icon` the
// chosen stop's, after the track and hidden from screen readers. `id` on the track.
export function ToggleSwitch({ states, position, label, sides, sideNames, labels, icon, onToggle, id, className }: {
  states: 2 | 3; position: 0 | 1 | 2; label: string; sides?: [ReactNode, ReactNode]; sideNames?: [string, string]; labels?: 'both' | 'chosen'; icon?: ReactNode
  onToggle: () => void; id?: string; className?: string
}) {
  const knob = <span className="i360-switch-knob" />
  if (states === 3) {
    return (
      <span className={cx('i360-switch', className)} data-states={states} data-position={position}>
        <button className="i360-switch-track" type="button" id={id} title={label} aria-label={label} onClick={onToggle}>{knob}</button>
        <span className="i360-switch-side" aria-hidden="true">{icon}</span>
      </span>
    )
  }
  if (sides?.some((s, n) => typeof s !== 'string' && !sideNames?.[n])) throw new Error('a two-way switch\'s icon side needs its name (sideNames)')
  const side = (n: 0 | 1) => (
    <button className="i360-switch-side" type="button" role="radio" aria-label={sideNames?.[n]} aria-checked={n === position} tabIndex={n === position ? 0 : -1} data-side={n}
      onClick={() => { if (n !== position) onToggle() }}
      onKeyDown={(e) => {
        if (!SWITCH_KEYS.includes(e.key)) return
        e.preventDefault()
        if (1 - n !== position) onToggle()
        e.currentTarget.parentElement?.querySelector<HTMLElement>(`[data-side="${1 - n}"]`)?.focus()
      }}>
      {sides?.[n]}
    </button>
  )
  return (
    <span className={cx('i360-switch', className)} id={id} role="radiogroup" aria-label={label} data-states={states} data-labels={labels === 'chosen' ? 'chosen' : undefined} data-position={position}>
      {side(0)}
      <button className="i360-switch-track" type="button" tabIndex={-1} aria-hidden="true" onMouseDown={(e) => e.preventDefault()} onClick={onToggle}>{knob}</button>
      {side(1)}
    </span>
  )
}

// A status line (hub: statusLine): words for screen readers as they change (role status, polite), its
// optional `icon` first (a sign it is still at work, as a spinner), and its retry button, hidden till a
// failure (the hub's setStatus shows it; the app's lines don't use it). Hidden unless `keep`; `part`
// or `id` names it.
export function StatusLine({ id, part, keep, icon, className, children }: {
  id?: string; part?: string; keep?: boolean; icon?: ReactNode; className?: string; children?: ReactNode
}) {
  return (
    <div className={cx('i360-status', className)} id={id} role="status" aria-live="polite" data-status={part} data-status-keep={keep ? '' : undefined} hidden={!keep}>
      {icon && <span className="i360-status-icon" aria-hidden="true">{icon}</span>}
      <span data-status-text="">{children}</span>
      <button className="i360-btn i360-btn-sm" type="button" data-retry="" hidden />
    </div>
  )
}
