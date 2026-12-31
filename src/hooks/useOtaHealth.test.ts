import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

vi.mock('react', async (real) => (await import('@/testing/hooks')).withTestHooks(await real()))
const data = vi.hoisted(() => ({ loading: false, error: null as string | null, lastFailure: null as { network: boolean } | null }))
const address = vi.hoisted(() => ({ value: '' as string | undefined, reachable: true, asked: () => {} }))
const notify = vi.hoisted(() => vi.fn(() => Promise.resolve()))
vi.mock('@/store/dataCache', () => ({ useDataCache: () => data }))
vi.mock('@/api/dataSource', () => ({ get BASE_URL() { return address.value } }))
vi.mock('@/lib/reachability', () => ({ probeStatus: () => (address.asked(), Promise.resolve(address.reachable ? 200 : null)) }))
vi.mock('@/lib/errorLog', () => ({ logError: vi.fn() }))
vi.mock('@otakit/capacitor-updater', () => ({ OtaKit: {
  notifyAppReady: notify,
  getLastFailure: () => Promise.resolve(null),
  addListener: () => Promise.resolve({ remove: () => Promise.resolve() }),
} }))
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => true, getPlatform: () => 'android' } }))
vi.mock('@capacitor/browser', () => ({ Browser: { open: vi.fn() } }))

const own = 'https://i36o.web.app/md/'
const ctx = { useWeb: true, uriSchemes: '', inWebList: '' }

interface Case { jsError: boolean; network: 'up' | 'down'; address: 'right' | 'missing' }

// A fresh start of the app in one situation: the data failed to load (or is still on its way).
async function start({ jsError, network, address: at }: Case, state: 'failed' | 'on its way' = 'failed') {
  vi.resetModules()
  const listeners: Record<string, (e: unknown) => void> = {}
  const assign = vi.fn(() => { expect(notify.mock.calls.length).toBeLessThanOrEqual(1) })
  vi.stubGlobal('window', { addEventListener: (name: string, fn: (e: unknown) => void) => { listeners[name] = fn }, location: { assign } })
  vi.stubGlobal('navigator', { onLine: network === 'up', userAgent: 'test' })
  address.value = at === 'right' ? 'https://data.example/api/' : undefined
  address.reachable = network === 'up'
  data.loading = state === 'on its way'
  data.error = state === 'failed' ? 'x' : null
  data.lastFailure = state === 'failed' ? { network: network === 'down' } : null
  const health = await import('@/lib/startupHealth')
  health.installStartupErrorGuard()
  if (jsError) listeners.error!({ error: new Error('boom') })
  const { useOtaHealth } = await import('@/hooks/useOtaHealth')
  const { openResource } = await import('@/lib/openResource')
  const hooks = await import('@/testing/hooks')
  hooks.render(() => useOtaHealth())
  return { health, hooks, assign, fail: () => listeners.error!({ error: new Error('late') }), leave: () => openResource(own, ctx) }
}

const cases: Case[] = [false, true].flatMap((jsError) => (['up', 'down'] as const).flatMap((network) =>
  (['right', 'missing'] as const).map((at) => ({ jsError, network, address: at }))))

beforeEach(() => { address.asked = () => {}; notify.mockClear(); vi.useFakeTimers() })
// Unmounted here, so a failed test leaves no effect or state to the next.
afterEach(async () => {
  (await import('@/testing/hooks')).unmount()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('leaving for one of the app\'s own pages', () => {
  // Confirmed only with no JavaScript error, a failure that is the network's, and a data address.
  test.each(cases)('after a failed load: JS error $jsError, network $network, address $address', async (c) => {
    const app = await start(c)
    await app.leave()
    expect(app.assign).toHaveBeenCalledWith('/md/index.html')
    expect(notify).toHaveBeenCalledTimes(!c.jsError && c.network === 'down' && c.address === 'right' ? 1 : 0)
  })

  test.each(cases)('while the load is on its way: JS error $jsError, network $network, address $address', async (c) => {
    const app = await start(c, 'on its way')
    await app.leave()
    expect(notify).toHaveBeenCalledTimes(!c.jsError && c.address === 'right' ? 1 : 0)
  })
})

describe('a readiness call that never answers', () => {
  test('holds the tap about a second, and no later tap', async () => {
    const app = await start({ jsError: false, network: 'down', address: 'right' })
    notify.mockImplementationOnce(() => new Promise<void>(() => {}))
    void app.leave()
    await vi.advanceTimersByTimeAsync(999)
    expect(app.assign).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(app.assign).toHaveBeenCalledOnce()
    await app.leave()
    expect(app.assign).toHaveBeenCalledTimes(2)
  })

  test('a failing one does not stop the tap', async () => {
    const app = await start({ jsError: false, network: 'down', address: 'right' })
    const { setBeforeLeaving } = await import('@/lib/openResource')
    setBeforeLeaving(() => Promise.reject(new Error('no plugin')))
    await app.leave()
    expect(app.assign).toHaveBeenCalledOnce()
  })
})

describe('the safety net before OtaKit\'s timeout', () => {
  // A missing address and a JavaScript error are the bundle's own fault, whatever the network does.
  test.each(cases)('after a failed load: JS error $jsError, network $network, address $address', async (c) => {
    const app = await start(c)
    await vi.advanceTimersByTimeAsync(app.health.SAFETY_NET_DELAY_MS)
    expect(notify).toHaveBeenCalledTimes(!c.jsError && c.address === 'right' && c.network === 'down' ? 1 : 0)
  })

  test.each([true, false])('the data source asked and unreachable: a JS error meanwhile (%s) keeps it from confirming', async (failing) => {
    const app = await start({ jsError: false, network: 'down', address: 'right' })
    data.lastFailure = { network: false }                                  // not the network's: the source is asked
    app.hooks.unmount()
    const { useOtaHealth } = await import('@/hooks/useOtaHealth')
    app.hooks.render(() => useOtaHealth())
    const asked = vi.fn(() => { if (failing) app.fail() })
    address.asked = asked
    await vi.advanceTimersByTimeAsync(app.health.SAFETY_NET_DELAY_MS)
    expect(asked).toHaveBeenCalledOnce()
    expect(notify).toHaveBeenCalledTimes(failing ? 0 : 1)
  })

  test('an empty sciences answer never rolls the update back, the source reachable', async () => {
    const app = await start({ jsError: false, network: 'up', address: 'right' })
    data.lastFailure = { network: app.health.isNetworkFailure(new app.health.EmptyDataError('empty')) }
    app.hooks.render(() => null)
    const { useOtaHealth } = await import('@/hooks/useOtaHealth')
    app.hooks.unmount()
    app.hooks.render(() => useOtaHealth())
    await vi.advanceTimersByTimeAsync(app.health.SAFETY_NET_DELAY_MS)
    expect(notify).toHaveBeenCalledOnce()
  })

  test('a missing address is not confirmed while still loading either', async () => {
    const app = await start({ jsError: false, network: 'down', address: 'missing' }, 'on its way')
    await vi.advanceTimersByTimeAsync(app.health.SAFETY_NET_DELAY_MS)
    expect(notify).not.toHaveBeenCalled()
  })

  test('an address that isn\'t a web address counts as missing', async () => {
    const app = await start({ jsError: false, network: 'down', address: 'right' })
    address.value = 'localhost:3000/'
    await app.leave()
    expect(notify).not.toHaveBeenCalled()
  })
})
