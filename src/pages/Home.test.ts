import { expect, test, vi } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync } from 'node:fs'
import { APP } from '@i360/locales'

vi.mock('@/components/OSRow', () => ({ default: () => null }))
vi.mock('@/components/SearchBar', () => ({ default: () => null }))
vi.mock('@/components/ScienceGrid', () => ({ default: () => null }))
vi.stubGlobal('window', { innerWidth: 390, innerHeight: 800 })
const { default: Home } = await import('@/pages/Home')

test('the screen has one heading, hidden from sight, with the app\'s name', () => {
  const html = renderToStaticMarkup(createElement(Home))
  expect(html.match(/<h1[^>]*>[^<]*<\/h1>/g)).toEqual([`<h1 class="sr-only">${APP.ar.title}</h1>`])
})

test('the drawn header is hidden from screen readers, so the name is read once', () => {
  const html = renderToStaticMarkup(createElement(Home))
  expect(html).toMatch(/<div aria-hidden="true" class="flex items-center justify-center[^"]*">/)
})

test('the list wraps a very long word', () => {
  const html = renderToStaticMarkup(createElement(Home))
  expect(html).toMatch(/<main class="[^"]*\bbreak-words\b/)
  expect(html).not.toContain('anywhere')
})

test('the page itself has the theme\'s background, before the script draws anything', () => {
  const css = readFileSync('src/index.css', 'utf8')
  expect(css).toMatch(/html,\s*body \{\s*@apply [^;]*\bbg-brand-ivory\b/)
})
