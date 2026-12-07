import { describe, expect, it } from 'vitest'
import { readFavourites, toggleFavourite } from './favourites'

describe('favourites', () => {
  it('reads only non-empty names, once each, from whatever the device holds', () => {
    expect(readFavourites(['Quran', 'Hadith', 'Quran', '', 7, null])).toEqual(['Quran', 'Hadith'])
    expect(readFavourites(null)).toEqual([])
    expect(readFavourites('Quran')).toEqual([])
    expect(readFavourites({ Quran: true })).toEqual([])
  })

  it('a star adds a resource, a second takes it off; the others keep their places', () => {
    expect(toggleFavourite([], 'Quran')).toEqual(['Quran'])
    expect(toggleFavourite(['Quran', 'Hadith'], 'Fiqh')).toEqual(['Quran', 'Hadith', 'Fiqh'])
    expect(toggleFavourite(['Quran', 'Hadith', 'Fiqh'], 'Hadith')).toEqual(['Quran', 'Fiqh'])
    const list = ['Quran']
    toggleFavourite(list, 'Hadith')
    expect(list).toEqual(['Quran'])
  })
})
