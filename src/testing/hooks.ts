// For tests: the React hooks a component or hook uses, run without a browser (the tests run in
// plain Node, with no renderer). A test stands them in for React's own —
//   vi.mock('react', async (real) => (await import('@/testing/hooks')).withTestHooks(await real()))
// — then render() runs one drawing and its effects; drawing again shows what the state became.

interface Effect { deps?: unknown[]; clean?: void | (() => void) }

// Kept on the global object: a test that reloads modules (vi.resetModules) still shares it with the
// stand-ins React was given before.
const shared = globalThis as { i360TestHooks?: { cells: unknown[]; at: number; effects: (() => void)[] } }
const state = (shared.i360TestHooks ??= { cells: [], at: 0, effects: [] })

function useState<T>(first: T | (() => T)): [T, (next: T | ((was: T) => T)) => void] {
  const i = state.at++
  const own = state.cells
  if (!(i in own)) own[i] = typeof first === 'function' ? (first as () => T)() : first
  return [own[i] as T, (next) => { own[i] = typeof next === 'function' ? (next as (was: T) => T)(own[i] as T) : next }]
}

function useRef<T>(first: T): { current: T } {
  const i = state.at++
  state.cells[i] ??= { current: first }
  return state.cells[i] as { current: T }
}

function useEffect(run: () => void | (() => void), deps?: unknown[]): void {
  const i = state.at++
  const own = state.cells
  const was = own[i] as Effect | undefined
  if (was && deps && was.deps && deps.every((d, k) => Object.is(d, was.deps![k]))) return
  state.effects.push(() => {
    was?.clean?.()
    own[i] = { deps, clean: run() } satisfies Effect
  })
}

export function withTestHooks(real: object): object {
  const hooks = { useState, useRef, useEffect, useLayoutEffect: useEffect, useMemo: <T>(make: () => T) => make(), useCallback: <T>(fn: T) => fn, useId: () => 'id' }
  return { ...real, ...hooks, default: { ...real, ...hooks } }
}

/** One drawing, then the effects it asked for. */
export function render<T>(draw: () => T): T {
  state.at = 0
  state.effects = []
  const out = draw()
  for (const run of state.effects) run()
  return out
}

/** Ends every effect and forgets the state: a fresh component. */
export function unmount(): void {
  for (const cell of state.cells) (cell as Effect | undefined)?.clean?.()
  state.cells = []
}

interface Drawn { type: unknown; props: Record<string, unknown> }

/** Every element of a drawn tree (portals too), in order. */
export function elements(node: unknown): Drawn[] {
  if (Array.isArray(node)) return node.flatMap(elements)
  if (!node || typeof node !== 'object') return []
  const el = node as { type?: unknown; props?: Record<string, unknown>; children?: unknown }
  if (!el.props) return elements(el.children)
  return [el as Drawn, ...elements(el.props.children)]
}
