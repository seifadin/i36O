import { afterEach, describe, expect, test, vi } from 'vitest'
import type { ReactElement } from 'react'
import { APP } from '@i360/locales'

vi.mock('react', async (real) => (await import('@/testing/hooks')).withTestHooks(await real()))
const data = vi.hoisted(() => ({ sciences: [] as unknown[], resource: null, loading: false, isRetrying: false, lastFailure: null as { message: string } | null, usingSavedCopy: false }))
const favs = vi.hoisted(() => ({ favourites: new Set<string>(), toggle: vi.fn(), menuHost: { nodeType: 1 }, closeList: { current: null } }))
vi.mock('@/store/dataCache', () => ({ useDataCache: () => data }))
vi.mock('@/store/favourites', () => ({ useFavourites: () => favs }))
vi.mock('@/store/appState', () => ({ useAppState: () => ({ state: { useWeb: true, isChina: false, useHMS: false, simIOS: false } }) }))
vi.mock('@/lib/iconsLoader', () => ({ fetchIcon: () => Promise.resolve(), iconLoaded: () => false, loadedIcon: () => null }))
vi.mock('@/lib/reachability', () => ({ checkPageReachable: vi.fn() }))
vi.mock('@/lib/openResource', () => ({ openResource: vi.fn(), ownPagePath: () => null }))

const { render, unmount, elements } = await import('@/testing/hooks')
const { default: ScienceGrid } = await import('@/components/ScienceGrid')
const { Announcer, GhostButton } = await import('@/components/shared')

const science = (id: number, name: string) => ({ ScienceMinorId: id, ScienceMinor_Ar: name, ScienceMinor_En: `s${id}`, ScienceMajorId: 1, ScienceMajor_Ar: 'm', WebAppendix: 'https://a.example' })
type Draw = (props: object) => ReactElement
type Row = ReactElement<{ science: { ScienceMinor_En: string }; onStarTap: (s: unknown, star: unknown) => void }>
const draw = () => elements(render(() => ScienceGrid()))
const rows = () => draw().filter((e) => typeof e.type === 'function' && e.type.name === 'MinorButton') as unknown as Row[]
const words = () => draw().filter((e) => e.type === Announcer).map((e) => e.props.children)

afterEach(() => { unmount(); vi.unstubAllGlobals(); data.lastFailure = null; data.loading = false; data.usingSavedCopy = false; favs.favourites = new Set() })

describe('a failed load is said to screen readers', () => {
  test('through an announcer that is there before the words, and keeps them through a retry', () => {
    data.sciences = []
    data.loading = true
    expect(words()).toEqual([''])
    data.loading = false
    data.lastFailure = { message: APP.ar.loadError }
    expect(words()).toEqual([APP.ar.loadError])
    data.loading = true
    expect(words()).toEqual([APP.ar.loadError])
  })
})

describe('a science\'s row', () => {
  test('its buttons name the resource, and a long word wraps', () => {
    data.sciences = [science(1, 'الفقه')]
    favs.favourites = new Set(['s1'])
    const row = rows()[0]!
    const tree = (row.type as unknown as Draw)(row.props)
    const labels = elements(tree).filter((e) => e.type === GhostButton).map((e) => e.props.label)
    expect(labels).toEqual([APP.ar.attachmentOf('الفقه'), APP.ar.removeFavouriteNamed('الفقه')])
    // Words stay whole (never `anywhere`, which shrinks a name to a letter); the buttons may go
    // under the name, and a word longer than the row breaks (the list's: Home.test.ts).
    const classes = elements(tree).map((e) => String(e.props.className ?? '')).join(' ')
    expect((tree.props as { className: string }).className.split(' ')).toEqual(expect.arrayContaining(['flex-wrap', 'break-words']))
    expect(classes).not.toContain('anywhere')
    expect(classes).toContain('[&>span:last-child]:min-w-0')
  })
})

describe('a star taken off in the favourites menu', () => {
  const menuButton = { focus: vi.fn() }
  const setUp = () => {
    vi.stubGlobal('document', { querySelector: (s: string) => (s === '[aria-controls="favourites-menu"]' ? menuButton : null) })
    data.sciences = [science(1, 'a'), science(2, 'b')]
    favs.favourites = new Set(['s1', 's2'])
    menuButton.focus.mockClear()
    return rows()
  }

  test('moves the focus to the next row\'s star, not the button that opens it', () => {
    const next = { focus: vi.fn() }, opens = { focus: vi.fn() }
    const [first] = setUp()
    first!.props.onStarTap(first!.props.science, { closest: () => ({ nextElementSibling: { querySelector: (s: string) => (s === 'button:last-child' ? next : opens) } }) })
    expect(next.focus).toHaveBeenCalledOnce()
    expect(opens.focus).not.toHaveBeenCalled()
    expect(menuButton.focus).not.toHaveBeenCalled()
    expect(favs.toggle).toHaveBeenCalledWith('s1')
  })

  test('with no next row, to the menu\'s button', () => {
    const [, last] = setUp()
    last!.props.onStarTap(last!.props.science, { closest: () => ({ nextElementSibling: null }) })
    expect(menuButton.focus).toHaveBeenCalledOnce()
    expect(favs.toggle).toHaveBeenCalledWith('s2')
  })
})
