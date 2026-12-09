import { createContext, useCallback, useContext, useMemo, useRef, useState, ReactNode, JSX } from 'react'
import { APP_KEYS } from '@i360/storage'
import { deviceStore } from '@/lib/deviceStorage'
import { readFavourites, toggleFavourite } from '@/lib/favourites'

// The resources the visitor starred, kept on this device (on the web, per browser), by their
// ScienceMinor_En — IDs change when the list is reordered; a renamed or removed resource simply
// drops out of the list. And the favourites menu's place: the bottom bar's ★ opens a menu above it
// (OSRow.tsx: the button, and this place, empty), the science grid fills it (it holds the rows and how
// a resource opens); `closeList` closes it, after a choice.

interface FavouritesContextType {
  favourites: ReadonlySet<string>
  toggle: (key: string) => void
  menuHost: HTMLElement | null
  setMenuHost: (el: HTMLElement | null) => void
  closeList: { current: (() => void) | null }
}

const FavouritesContext = createContext<FavouritesContextType | null>(null)

export function FavouritesProvider({ children }: { children: ReactNode }): JSX.Element {
  const [list, setList] = useState<string[]>(() => readFavourites(deviceStore.get(APP_KEYS.favourites, [])))
  const [menuHost, setMenuHost] = useState<HTMLElement | null>(null)
  const closeList = useRef<(() => void) | null>(null)
  const toggle = useCallback((key: string) => {
    setList(prev => {
      const next = toggleFavourite(prev, key)
      deviceStore.set(APP_KEYS.favourites, next)
      return next
    })
  }, [])
  const value = useMemo(() => ({ favourites: new Set(list), toggle, menuHost, setMenuHost, closeList }), [list, toggle, menuHost])
  return <FavouritesContext.Provider value={value}>{children}</FavouritesContext.Provider>
}

export function useFavourites(): FavouritesContextType {
  const ctx = useContext(FavouritesContext)
  if (!ctx) throw new Error('useFavourites must be used inside FavouritesProvider')
  return ctx
}
