import { afterEach, describe, expect, test, vi } from 'vitest'
import { APP } from '@i360/locales'

vi.mock('react', async (real) => (await import('@/testing/hooks')).withTestHooks(await real()))
const app = vi.hoisted(() => ({ state: { useWeb: false, useHMS: false, simIOS: false }, setState: vi.fn() }))
const os = vi.hoisted(() => ({ name: 'android', desktop: false }))
const theme = vi.hoisted(() => ({ cycle: vi.fn(), cycleNumerals: vi.fn() }))
vi.mock('@/store/appState', () => ({ useAppState: () => app }))
vi.mock('@/store/dataCache', () => ({ useDataCache: () => ({ resource: null }) }))
vi.mock('@/store/favourites', () => ({ useFavourites: () => ({ setMenuHost: () => {}, closeList: { current: null } }) }))
vi.mock('@/hooks/useMenu', () => ({ useMenu: () => {} }))
vi.mock('@/hooks/usePlatform', () => ({ detectOS: () => os.name, isDesktop: () => os.desktop, resolveEffectiveOS: () => os.name }))
vi.mock('@/lib/feedbackReport', () => ({ getOtaBuild: () => null }))
vi.mock('@/lib/theme', () => ({ i360Theme: { ...theme, getChoice: () => 'light', getNumerals: () => 'eastern', onChange: () => () => {}, onNumeralsChange: () => () => {},
  themeLabel: () => 'THEME', numeralsLabel: () => 'NUMERALS', NUMERALS_SAMPLE: { eastern: '١٢٣' }, toNumerals: (s: string) => s } }))

const { render, unmount, elements } = await import('@/testing/hooks')
const { default: OSRow } = await import('@/components/OSRow')
const { ListItem, ToolbarFolding } = await import('@/components/shared')

const rows = () => elements(render(() => OSRow())).filter((e) => e.type === ListItem).map((e) => e.props as {
  id?: string; hidden?: boolean; children: unknown; onClick: () => void; 'data-i360-digits'?: string
})
const row = (id: string) => rows().find((r) => r.id === id)
afterEach(() => { unmount(); os.name = 'android'; os.desktop = false; app.setState.mockClear() })

describe('what the bottom bar folds away stands as rows in ⋮', () => {
  test('theme and numerals: hidden until folded, the same labels and taps, the digits kept', () => {
    for (const id of ['more-theme', 'more-numerals']) expect(row(id)?.hidden).toBe(true)
    expect(row('more-theme')!.children).toBe('THEME')
    expect(row('more-numerals')!.children).toBe('NUMERALS')
    expect(row('more-numerals')!['data-i360-digits']).toBe('keep')
    row('more-theme')!.onClick()
    row('more-numerals')!.onClick()
    expect(theme.cycle).toHaveBeenCalledOnce()
    expect(theme.cycleNumerals).toHaveBeenCalledOnce()
  })

  test('Android\'s store switch', () => {
    expect(row('more-store')).toMatchObject({ hidden: true, children: APP.ar.deviceServicesOf(APP.ar.google) })
    row('more-store')!.onClick()
    expect(app.setState).toHaveBeenCalledWith({ useHMS: true })
  })

  test('the desktop simulator\'s; an iPhone has none', () => {
    os.name = 'web'; os.desktop = true
    expect(row('more-store')!.children).toBe(APP.ar.deviceServicesOf(APP.ar.google))
    row('more-store')!.onClick()
    expect(app.setState).toHaveBeenCalledWith({ useHMS: true, simIOS: false })
    unmount()
    os.name = 'ios'; os.desktop = false
    expect(row('more-store')).toBeUndefined()
  })

  test('a folded store switch is really hidden: its display class gives way to `hidden`', () => {
    const store = elements(render(() => OSRow())).find((e) => e.props.id === 'bar-store')!
    unmount()
    const drawn = (store.type as (props: object) => { props: { className: string } })
    expect(render(() => drawn(store.props)).props.className).toContain('[&[hidden]]:hidden')
  })

  test('the bar is folded by measurement', () => {
    const folding = elements(render(() => OSRow())).find((e) => e.type === ToolbarFolding)
    expect(folding?.props.middle).toBe('hms')
  })
})
