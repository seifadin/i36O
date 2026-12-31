import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

vi.mock('react', async (real) => (await import('@/testing/hooks')).withTestHooks(await real()))
const { render, unmount } = await import('@/testing/hooks')
const { ToolbarFolding } = await import('@/components/shared')

// A stand-in for the page: the bar's parts have widths, a hidden one none.
interface Part { id: string; hidden: boolean; width: number; closest: () => Part | null; getBoundingClientRect: () => { width: number } }
const part = (id: string, width = 0, hidden = false): Part => {
  const p: Part = { id, hidden, width, closest: () => (p.hidden ? p : null), getBoundingClientRect: () => ({ width: p.hidden ? 0 : p.width }) }
  return p
}
let theme: Part, numerals: Part, store: Part, rest: Part, rows: Part[], frames: (() => void)[], resized: () => void, stopped: boolean
let width: number
const classes = new Set<string>()
const bar = () => ({
  clientWidth: width, children: [rest, theme, numerals, store], style: { setProperty() {} },
  classList: { toggle: (n: string, on: boolean) => (on ? classes.add(n) : classes.delete(n)) },
  querySelector: (s: string) => [theme, numerals, store].find((p) => `#${p.id}` === s) ?? null,
  querySelectorAll: () => [], contains: (e: Part) => [theme, numerals, store, rest].includes(e),
})
const menu = () => ({ querySelector: (s: string) => rows.find((p) => `#${p.id}` === s) ?? null, contains: (e: Part) => rows.includes(e) })
const more = { focus: vi.fn() }
const doc = { activeElement: null as Part | null, fonts: { ready: Promise.resolve() } }
let barRef: { current: never }, menuRef: { current: never }
const moreRef = { current: more as never }
const draw = (middle = 'hms', changes = 'a') => render(() => ToolbarFolding({ barRef, menuRef, moreRef, middle, changes }))
const shown = () => [theme, numerals, store, ...rows].filter((p) => !p.hidden).map((p) => p.id)

beforeEach(() => {
  theme = part('btn-theme', 40); numerals = part('btn-numerals', 40); store = part('bar-store', 60); rest = part('rest', 200)
  rows = [part('more-theme', 0, true), part('more-numerals', 0, true), part('more-store', 0, true)]
  classes.clear(); frames = []; stopped = false; width = 340; more.focus.mockClear(); doc.activeElement = null
  vi.stubGlobal('getComputedStyle', () => ({ display: 'flex', position: 'static', columnGap: '0', paddingLeft: '0', paddingRight: '0', flexGrow: '0' }))
  vi.stubGlobal('document', doc)
  vi.stubGlobal('ResizeObserver', class { constructor(fn: () => void) { resized = fn } observe() {} disconnect() { stopped = true } })
  vi.stubGlobal('requestAnimationFrame', (fn: () => void) => frames.push(fn))
  vi.stubGlobal('cancelAnimationFrame', () => {})
  barRef = { current: bar() as never }; menuRef = { current: menu() as never }
})
afterEach(() => { unmount(); vi.unstubAllGlobals() })
const resize = (to: number) => {
  width = to
  Object.assign(barRef.current as object, { clientWidth: to })
  resized(); resized()
  expect(frames).toHaveLength(1)   // at most once a frame
  frames.shift()!()
}

describe('the bottom bar folds as far as its width asks', () => {
  test('theme and numerals first, then the tighter spacing, then the store switch, then the tightest', () => {
    draw()
    expect(shown()).toEqual(['btn-theme', 'btn-numerals', 'bar-store'])
    resize(300)
    expect(shown()).toEqual(['bar-store', 'more-theme', 'more-numerals'])
    expect([...classes]).toEqual([])
    resize(230)
    expect(shown()).toEqual(['more-theme', 'more-numerals', 'more-store'])
    expect([...classes]).toEqual(['toolbar-dense'])
    resize(150)
    expect([...classes]).toEqual(['toolbar-dense', 'toolbar-densest'])
    resize(340)
    expect(shown()).toEqual(['btn-theme', 'btn-numerals', 'bar-store'])
    expect([...classes]).toEqual([])
  })

  test('focus on what folds away moves to ⋮', () => {
    draw()
    doc.activeElement = theme
    resize(300)
    expect(more.focus).toHaveBeenCalledOnce()
  })

  test('a menu row keeps the focus, though trying the levels hides it for a moment', () => {
    width = 300; barRef = { current: bar() as never }
    draw()
    const row = rows[0]!
    const focus = vi.fn(() => { doc.activeElement = row })
    let hidden = row.hidden
    // As a browser does: hiding the focused element drops the focus.
    Object.defineProperty(row, 'hidden', { get: () => hidden, set: (on: boolean) => { hidden = on; if (on && doc.activeElement === row) doc.activeElement = null } })
    Object.assign(row, { focus })
    doc.activeElement = row
    draw('hms', 'b')
    expect(focus).toHaveBeenCalledOnce()
    expect(more.focus).not.toHaveBeenCalled()
  })

  test('fitted again when what it shows changes; the watching ends with the bar', () => {
    draw()
    theme.width = 90
    draw('hms', 'b')
    expect(theme.hidden).toBe(true)
    unmount()
    expect(stopped).toBe(true)
  })

  test('a new store switch: nothing the last helper hid stays hidden', () => {
    width = 300; barRef = { current: bar() as never }
    draw('hms')
    expect(theme.hidden).toBe(true)
    Object.assign(barRef.current as object, { clientWidth: 500 })
    store = part('other', 0)   // no middle switch now
    draw('')
    expect(theme.hidden).toBe(false)
    expect(rows[0]!.hidden).toBe(true)
  })
})
