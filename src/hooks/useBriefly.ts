import { useCallback, useEffect, useRef, useState } from 'react'

// A value shown for a moment, then back to `rest`: the search bar's failure icons, a toggle's
// tooltip after a tap. Showing again restarts the moment (a second failure stays its full time),
// and nothing is left running once the component has gone.
export function useBriefly<T>(rest: T, ms: number): [T, (value: T) => void] {
  const [value, setValue] = useState<T>(rest)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const show = useCallback((next: T) => {
    if (timer.current) clearTimeout(timer.current)
    setValue(next)
    timer.current = setTimeout(() => { timer.current = null; setValue(rest) }, ms)
  }, [rest, ms])
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])
  return [value, show]
}
