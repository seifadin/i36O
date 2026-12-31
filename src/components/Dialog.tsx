import { ReactNode, useEffect, useId, useRef } from 'react'
import { closeOnBack } from '@/lib/backButton'
import { Backdrop, Button, Popup } from '@/components/shared'
import { APP } from '@i360/locales'

interface DialogProps {
  open: boolean
  title: string
  // ReactNode, not string, so OSRow's version dialog can size its OTA line
  // differently; a plain string is still valid. Left out when `children` says it all.
  message?: ReactNode
  // Content beyond a message — rows to tap (the favourites list) — under it, scrolling when long.
  children?: ReactNode
  onClose: () => void
  // Optional second button — e.g. "continue anyway" after the reachability check,
  // whose false negatives make a hard block too aggressive.
  secondaryAction?: { label: string; onClick: () => void }
  // The secondary action as the filled, focused button: the web reachability warning, whose check
  // is often wrong there (CORS), so «continue anyway» leads. Other dialogs omit it.
  emphasizeSecondary?: boolean
}

export default function Dialog({ open, title, message, children, onClose, secondaryAction, emphasizeSecondary = false }: DialogProps) {
  // useId(): several dialogs can be mounted at once, each with its own id.
  const id = useId()
  const okButtonRef = useRef<HTMLButtonElement>(null)
  const secondaryButtonRef = useRef<HTMLButtonElement>(null)
  const boxRef = useRef<HTMLDivElement>(null)

  // Closing gives the focus back to what had it as the dialog opened (after a menu row, the menu's
  // button, which the menu focused as it closed). Its own effect, on `open` alone and ahead of the
  // one below, which moves the focus in.
  useEffect(() => {
    if (!open) return
    const opener = document.activeElement as HTMLElement | null
    return () => { if (opener?.isConnected && opener !== document.body) opener.focus() }
  }, [open])

  // Hooks must run unconditionally before the early return below (Rules of
  // Hooks) — this effect itself no-ops via its own `if (!open) return`
  // whenever the dialog isn't actually showing.
  useEffect(() => {
    if (!open) return

    // Move focus into the dialog on open, so keyboard/screen-reader users aren't
    // left on page content now hidden behind the overlay. (The separate focus-ring
    // fix is on the button below, ARCHITECTURE.md §5.)
    okButtonRef.current?.focus()
    if (emphasizeSecondary && secondaryAction) {
      // Overrides the focus set immediately above — the emphasized
      // action is the one that should genuinely receive it, since it's
      // now the visually primary, filled button.
      secondaryButtonRef.current?.focus()
    }

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        onClose()
      }
      // Focus trap: Tab/Shift+Tab go round the dialog's own controls (its buttons, and any rows in
      // its body) and never leave it.
      if (e.key === 'Tab') {
        e.preventDefault()
        const controls = [...(boxRef.current?.querySelectorAll<HTMLElement>('button:not([disabled]), a[href]') ?? [])]
        if (controls.length === 0) return
        const at = controls.indexOf(document.activeElement as HTMLElement)
        const next = at === -1 ? 0 : (at + (e.shiftKey ? controls.length - 1 : 1)) % controls.length
        controls[next]?.focus()
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [open, onClose, secondaryAction, emphasizeSecondary])

  // Android's back button closes an open dialog first (lib/backButton.ts), like Escape.
  useEffect(() => (open ? closeOnBack(onClose) : undefined), [open, onClose])

  if (!open) return null

  return (
    <Backdrop ref={boxRef}>
      <Popup
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        aria-describedby={message ? `${id}-message` : undefined}
        variant="dialog"
        className="w-full max-w-sm"
      >
        <h2 id={`${id}-title`} className="mb-sm text-lg font-bold text-brand-blue">
          {title}
        </h2>
        {message && (
          <p id={`${id}-message`} className="mb-md whitespace-pre-line text-base text-brand-blue">
            {message}
          </p>
        )}
        {children && <div className="mb-md max-h-[60vh] overflow-y-auto">{children}</div>}
        {/* The shared buttons (src/page-chrome.css): outlined by default — deliberately less prominent
            than the filled one below. secondaryAction exists for a "proceed despite the warning"
            action, which shouldn't compete with the safer, recommended dismiss; emphasizeSecondary
            swaps the two when proceeding is the recommended choice (see the prop's comment above). */}
        {secondaryAction && (
          <Button ref={secondaryButtonRef} primary={emphasizeSecondary} className="mb-sm w-full" onClick={secondaryAction.onClick}>
            {secondaryAction.label}
          </Button>
        )}
        <Button ref={okButtonRef} primary={!emphasizeSecondary} className="w-full" onClick={onClose}>
          {APP.ar.ok}
        </Button>
      </Popup>
    </Backdrop>
  )
}
