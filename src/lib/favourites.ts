// The favourites as kept on the device (store/favourites.tsx): a list of ScienceMinor_En.

// What the device holds, read safely: only non-empty names, once each.
export function readFavourites(saved: unknown): string[] {
  if (!Array.isArray(saved)) return []
  return [...new Set(saved.filter((x): x is string => typeof x === 'string' && x !== ''))]
}

// The list with `key` added, or removed when it is already there.
export function toggleFavourite(list: readonly string[], key: string): string[] {
  return list.includes(key) ? list.filter(k => k !== key) : [...list, key]
}
