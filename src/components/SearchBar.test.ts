import { afterEach, describe, expect, test, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { APP } from '@i360/locales'

vi.mock('react', async (real) => (await import('@/testing/hooks')).withTestHooks(await real()))
const data = vi.hoisted(() => ({ resource: null, findExegesisUrl: vi.fn(() => 'https://exegesis.example') }))
const open = vi.hoisted(() => vi.fn(() => Promise.resolve(true)))
vi.mock('@/store/dataCache', () => ({ useDataCache: () => data }))
vi.mock('@/store/appState', () => ({ useAppState: () => ({ state: { useWeb: true, isChina: false, useHMS: false } }) }))
vi.mock('@/lib/openResource', () => ({ openResource: open }))
vi.mock('@/lib/theme', () => ({ i360Theme: { toNumerals: (s: string) => s } }))

const { render, unmount, elements } = await import('@/testing/hooks')
const { default: SearchBar } = await import('@/components/SearchBar')
const { SearchField } = await import('@/components/shared')

const draw = () => elements(render(() => SearchBar()))
const field = () => draw().find((e) => e.type === SearchField)!.props as {
  placeholder: string; onChange: (e: unknown) => void; onKeyDown: (e: unknown) => void
}
afterEach(() => { unmount(); vi.unstubAllGlobals() })

test('a verse reference pasted with direction marks opens its exegesis', async () => {
  // RLM, LRM, an isolate and its end, ALM
  field().onChange({ target: { value: '\u200F \u20662.255\u2069\u200E\u061C' } })
  field().onKeyDown({ key: 'Enter' })
  await vi.waitFor(() => expect(open).toHaveBeenCalled())
  expect(data.findExegesisUrl).toHaveBeenCalledWith(2, 255)
})

describe('the field\'s hint', () => {
  test('cut by an ellipsis when it is wider than the field', () => {
    expect((field() as unknown as { id: string }).id).toBe('i360-search')
    expect(readFileSync('src/index.css', 'utf8')).toMatch(/#i360-search \{\s*text-overflow: ellipsis;/)
  })
  test('an empty box keeps no room for the clear button, so the room measured is the hint\'s', () => {
    expect(readFileSync('src/index.css', 'utf8')).toMatch(/#i360-search:placeholder-shown::-webkit-search-cancel-button \{\s*display: none;/)
  })

  test('the short one while the full one, drawn beside it, is wider than the field', () => {
    let measure = () => {}
    vi.stubGlobal('ResizeObserver', class { constructor(fn: () => void) { measure = fn } observe() {} disconnect() {} })
    const box = { width: 160 }
    const input = { getBoundingClientRect: () => box }
    const hint = { getBoundingClientRect: () => ({ width: 140 }), parentElement: { querySelector: () => input } }
    vi.stubGlobal('getComputedStyle', () => ({ paddingLeft: '12px', paddingRight: '12px' }))
    // The off-screen copy's ref, as React would set it before the effects run.
    const drawWithHint = () => elements(render(() => {
      const tree = SearchBar()
      const span = elements(tree).find((e) => e.type === 'span' && e.props['aria-hidden'] === 'true')!
      const ref = (span as unknown as { ref?: { current: unknown } }).ref ?? (span.props.ref as { current: unknown })
      ref.current = hint
      return tree
    })).find((e) => e.type === SearchField)!.props.placeholder

    expect(drawWithHint()).toBe(APP.ar.searchPlaceholder)
    measure()
    expect(drawWithHint()).toBe(APP.ar.searchPlaceholderShort)
    box.width = 200
    measure()
    expect(drawWithHint()).toBe(APP.ar.searchPlaceholder)
  })
})
