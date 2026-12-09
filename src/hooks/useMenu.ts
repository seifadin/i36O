import { useEffect, type RefObject } from 'react'
import { wireMenu } from '@i360/menu'
import { closeOnBack } from '@/lib/backButton'

/**
 * A button's pop-up menu (the hub's wireMenu, the same behaviour as every page's: @i360/menu): the
 * button opens and closes it, a tap outside or Escape closes it, focus moves in and back. Android's
 * back gesture closes it too while it's open (lib/backButton.ts), as it closes a dialog. The menu
 * element starts hidden and stays rendered: wireMenu shows and hides it. `onToggle(open)`: the
 * caller's own work. Returns nothing; a choice in the menu closes it through `closeRef.current`,
 * focus back on the button.
 */
export function useMenu(
  buttonRef: RefObject<HTMLElement | null>,
  menuRef: RefObject<HTMLElement | null>,
  { onToggle, closeRef }: { onToggle?: (open: boolean) => void; closeRef?: { current: (() => void) | null } } = {},
): void {
  useEffect(() => {
    const button = buttonRef.current
    const menu = menuRef.current
    if (!button || !menu) return
    let dropBack: (() => void) | null = null
    const m = wireMenu(button, menu, {
      onToggle: (open: boolean) => {
        if (open) dropBack = closeOnBack(() => m.close(true))
        else { dropBack?.(); dropBack = null }
        onToggle?.(open)
      },
    })
    if (closeRef) closeRef.current = () => m.close(true)
    return () => {
      dropBack?.()
      m.dispose()
      if (closeRef) closeRef.current = null
    }
  }, [buttonRef, menuRef, onToggle, closeRef])
}
