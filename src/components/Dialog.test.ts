import { afterEach, expect, test, vi } from 'vitest'

vi.mock('react', async (real) => (await import('@/testing/hooks')).withTestHooks(await real()))
vi.mock('@/lib/backButton', () => ({ closeOnBack: () => () => {} }))
const { render, unmount } = await import('@/testing/hooks')
const { default: Dialog } = await import('@/components/Dialog')

const body = { focus: vi.fn(), isConnected: true }
const doc = { activeElement: null as unknown, body, addEventListener: vi.fn(), removeEventListener: vi.fn() }
vi.stubGlobal('document', doc)
const button = (isConnected = true) => ({ isConnected, focus: vi.fn() })
const draw = (open: boolean) => render(() => Dialog({ open, title: 't', onClose: () => {} }))

afterEach(() => unmount())

test('closing gives the focus back to what had it as the dialog opened, however often it was drawn', () => {
  const opener = button()
  doc.activeElement = opener
  draw(true)
  doc.activeElement = button()   // now inside the dialog
  draw(true)
  expect(opener.focus).not.toHaveBeenCalled()
  draw(false)
  expect(opener.focus).toHaveBeenCalledOnce()
})

test('an opener that is gone, or the page itself, is left alone', () => {
  for (const opener of [button(false), body]) {
    doc.activeElement = opener
    draw(true)
    draw(false)
    expect(opener.focus).not.toHaveBeenCalled()
    unmount()
  }
})
