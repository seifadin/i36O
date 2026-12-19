import { describe, expect, it } from 'vitest'
import { createElement as h, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import * as Hub from '@i360/components'
import { sharedClasses, classPattern, lookUtilities, placeUtilities } from '../../hub/scripts/css.js'
import { exceptions, planted } from '../../hub/test/helpers.js'
import ts from 'typescript'
import { Announcer, Backdrop, Banner, Button, Disclosure, EmptyState, FieldBox, GhostButton, ListItem, Popup, Rows, SearchField, SettingsButtons, StatusLine, Toast, ToggleSwitch, Toolbar, ToolbarStart } from './shared'

// The app's shared components (shared.tsx) against the hub builders (hub/src/components.js): the
// same element, classes and attributes for the same inputs. An icon's drawing is left out (each
// side draws its own Lucide icon; which icon is checked by src/lib/icons.test.ts), and attributes
// are compared as a set (their order means nothing to a browser).

const ICON = '<svg data-icon="x"></svg>'
const icon = h('svg', { 'data-icon': 'x' })
const CHEVRONS = { closed: ICON, open: ICON }

function normal(html: string): string {
  return html
    .replace(/<svg\b[\s\S]*?<\/svg>/g, '<svg/>')
    // Attribute names compared lower-case, as HTML reads them (React writes enterKeyHint), and an
    // empty element's "/>" as ">".
    .replace(/<([a-z0-9]+)((?:\s+[a-zA-Z][a-zA-Z0-9-]*(?:="[^"]*")?)*)\s*\/?>/g, (_, tag: string, attrs: string) => {
      const list = [...attrs.matchAll(/([a-zA-Z][a-zA-Z0-9-]*)(?:="([^"]*)")?/g)].map((m) => { const name = m[1]!.toLowerCase(); return m[2] === undefined || m[2] === '' ? name : `${name}="${m[2]}"` })
      return `<${tag}${list.sort().map((a) => ` ${a}`).join('')}>`
    })
}
const app = (el: ReactElement) => normal(renderToStaticMarkup(el))

describe('the app\'s shared components write the hub builders\' structure', () => {
  const cases: [string, ReactElement, string][] = [
    ['ghost button with icon', h(GhostButton, { icon, label: 'معلومات الإصدار' }), Hub.ghostButton({ icon: ICON, label: 'معلومات الإصدار' })],
    ['ghost button with icon and text', h(GhostButton, { icon, text: 'فتح ملف' }), Hub.ghostButton({ icon: ICON, text: 'فتح ملف' })],
    ['ghost button, own class, drawn by its script', h(GhostButton, { className: 'numerals-btn', label: 'الأرقام' }), Hub.ghostButton({ class: 'numerals-btn', label: 'الأرقام', drawn: true })],
    ['button, primary, words', h(Button, { primary: true }, 'موافق'), Hub.button({ primary: true, text: 'موافق' })],
    ['button, words, placement', h(Button, { className: 'w-full' }, 'إعادة'), Hub.button({ class: 'w-full', text: 'إعادة' })],
    ['button, small, icon only', h(Button, { small: true, icon, label: 'توسيع' }), Hub.button({ small: true, icon: ICON, label: 'توسيع' })],
    ['pop-up, a dialog', h(Popup, { variant: 'dialog', className: 'w-full', role: 'dialog' }), Hub.box('popup', { variant: 'dialog', class: 'w-full', role: 'dialog' })],
    ['pop-up as a tooltip, from its end edge', h(Popup, { as: 'span', variant: 'tooltip', edge: 'end', 'aria-hidden': 'true' }), Hub.box('popup', { tag: 'span', variant: 'tooltip', edge: 'end' }).replace('<span ', '<span aria-hidden="true" ')],
    ['pop-up, above the box it opens from, hidden', h(Popup, { place: 'above', id: 'more-menu', hidden: true, className: 'w-max' }), Hub.box('popup', { place: 'above', id: 'more-menu', hidden: true, class: 'w-max' })],
    ['pop-up, under the bar at its end', h(Popup, { place: 'bar-end' }), Hub.box('popup', { place: 'bar-end' })],
    ['backdrop', h(Backdrop, null), Hub.box('backdrop')],
    ['notice', h(Banner, { className: 'm-md' }), Hub.box('banner', { class: 'm-md' })],
    ['notice as a button', h(Banner, { onClick: () => {} }), Hub.box('banner', { tag: 'button' })],
    ['toast', h(Toast, null), Hub.box('toast')],
    ['toast, above the bottom bar', h(Toast, { place: 'above-bar' }), Hub.box('toast', { place: 'above-bar' })],
    ['the bottom toolbar', h(Toolbar, { variant: 'bottom', className: 'justify-between' }), Hub.box('toolbar', { tag: 'div', variant: 'bottom', class: 'justify-between' })],
    ['a toolbar\'s start', h(ToolbarStart), Hub.box('toolbarStart')],
    ['field box', h(FieldBox, { className: 'flex' }), Hub.box('fieldBox', { class: 'flex' })],
    ['hidden announcer', h(Announcer), Hub.announcer()],
    ['search field in a field box', h(SearchField, { id: 'q', placeholder: 'ابحث…' }), Hub.field({ kind: 'search', 'in-box': true, id: 'q', placeholder: 'ابحث…' })],
    ['rows', h(Rows), Hub.box('rows')],
    ['a science, closed', h(Disclosure, { text: 'العقيدة', open: false, onToggle: () => {} }, 'x'), Hub.disclosure({ text: 'العقيدة', chevrons: CHEVRONS })],
    ['a group, open, with its icon, placed', h(Disclosure, { level: 2, icon, text: 'أصول الدين', open: true, onToggle: () => {}, headClassName: 'safe-sides', className: 'inter' }, h('p', null, 'x')),
      Hub.disclosure({ level: 2, icon: ICON, text: 'أصول الدين', open: true, 'head-class': 'safe-sides', class: 'inter', chevrons: CHEVRONS, html: '<p>x</p>' })],
    ['inline, with a count', h(Disclosure, { inline: true, text: 'المراجع', count: '', open: false, onToggle: () => {} }), Hub.disclosure({ inline: true, text: 'المراجع', count: true, chevrons: CHEVRONS })],
    ['list item, words', h(ListItem, null, 'الفقه'), Hub.listItem({ text: 'الفقه' })],
    ['list item, placement', h(ListItem, { className: 'w-full' }, 'الفقه'), Hub.listItem({ class: 'w-full', text: 'الفقه' })],
    ['list item, with an icon', h(ListItem, { icon }, 'الفقه'), Hub.listItem({ icon: ICON, text: 'الفقه' })],
    ['empty state', h(EmptyState, null, 'لا مفضلة بعد'), Hub.emptyState({ text: 'لا مفضلة بعد' })],
    ['status line, kept, with its icon and words', h(StatusLine, { id: 'grid-loading', keep: true, icon }, 'جارٍ التحميل…'), Hub.statusLine({ id: 'grid-loading', keep: true, icon: ICON, text: 'جارٍ التحميل…' })],
    ['status line, a part, hidden', h(StatusLine, { part: 'cat-status' }), Hub.statusLine({ part: 'cat-status' })],
    ['switch, two-way, words on each side', h(ToggleSwitch, { states: 2, position: 1, label: 'المذهب', sides: ['الجمهور', 'الحنفي'], onToggle: () => {}, id: 'school' }),
      Hub.toggleSwitch({ states: 2, position: 1, label: 'المذهب', sides: [{ text: 'الجمهور' }, { text: 'الحنفي' }], id: 'school' })],
    ['switch, two-way, an icon on each side, placement', h(ToggleSwitch, { states: 2, position: 0, label: 'فتح المصادر', sides: [icon, icon], sideNames: ['أندرويد', 'ويب'], labels: 'chosen', onToggle: () => {}, className: 'ms-xs' }),
      Hub.toggleSwitch({ states: 2, position: 0, label: 'فتح المصادر', sides: [{ icon: ICON, name: 'أندرويد' }, { icon: ICON, name: 'ويب' }], labels: 'chosen', class: 'ms-xs' })],
    ['switch, three-way', h(ToggleSwitch, { states: 3, position: 2, label: 'آبل', icon, onToggle: () => {} }), Hub.toggleSwitch({ states: 3, position: 2, label: 'آبل', icon: ICON })],
    // The hub's pair as drawSettingsButtons draws it (page-chrome.js): the theme's icon, the numerals
    // sample, each one's label; the app also keeps the sample's digits as written (data-i360-digits).
    ['settings buttons, drawn', h(SettingsButtons, { themeIcon: icon, themeLabel: 'المظهر', onTheme: () => {}, numeralsSample: '١٢٣', numeralsLabel: 'الأرقام', onNumerals: () => {} }),
      Hub.settingsButtons()
        .replace('id="btn-theme">', `id="btn-theme" title="المظهر" aria-label="المظهر">${ICON}`)
        .replace('id="btn-numerals">', 'id="btn-numerals" title="الأرقام" aria-label="الأرقام" data-i360-digits="keep">١٢٣')],
  ]
  it.each(cases)('%s', (_, el, hub) => {
    expect(app(el)).toBe(normal(hub))
  })

  it('fails when the two differ (the comparison can see a difference)', () => {
    expect(app(h(Button, { small: true }, 'x'))).not.toBe(normal(Hub.button({ text: 'x' })))
  })
})

// The text of every string and template literal in an app file, read by TypeScript's own parser (JSX
// attribute values included, JSX text and comments not): a regex can't tell a quote in a comment or a
// template from a string's own, and a stray apostrophe once made it swallow half a file.
function stringsOf(code: string, file: string): string[] {
  const source = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, false, file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  const out: string[] = []
  const visit = (node: ts.Node): void => {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) out.push(node.text)
    else if (ts.isTemplateExpression(node)) out.push(node.head.text, ...node.templateSpans.map((span) => span.literal.text))
    ts.forEachChild(node, visit)
  }
  visit(source)
  return out
}

// Every app source file but the tests (src/…, relative).
const ROOT = process.cwd()
const SRC = join(ROOT, 'src')
const APP_FILES = (readdirSync(SRC, { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f) && !f.endsWith('.d.ts'))

// The two-way switch's handlers, read off the element ToggleSwitch returns (no page needed): a tap on
// the other side or an arrow key toggles it, focus moving to the side chosen; a tap on the chosen side,
// or an arrow on the side not chosen (a screen reader can land there), changes nothing; an icon side
// without its name is refused, as the builder refuses it.
describe('the two-way switch behaves as the pages\' wireSwitch', () => {
  type Props = { onClick?: () => void; onKeyDown?: (e: unknown) => void; 'data-side'?: number; children?: unknown }
  const sidesOf = (position: 0 | 1, onToggle: () => void) => {
    const whole = ToggleSwitch({ states: 2, position, label: 'المذهب', sides: ['الجمهور', 'الحنفي'], onToggle }) as ReactElement<Props>
    const [s0, s1] = (whole.props.children as ReactElement<Props>[]).filter((c) => c.props['data-side'] !== undefined)
    if (!s0 || !s1) throw new Error('two sides')
    return [s0, s1] as const
  }
  const key = (k: string) => {
    const focused: string[] = []
    const e = { key: k, preventDefault: () => {}, currentTarget: { parentElement: { querySelector: (sel: string) => ({ focus: () => focused.push(sel) }) } } }
    return { e, focused }
  }
  it('a tap: the other side toggles it, the chosen one does nothing', () => {
    let toggles = 0
    const [s0, s1] = sidesOf(0, () => { toggles++ })
    s0.props.onClick?.()
    expect(toggles).toBe(0)
    s1.props.onClick?.()
    expect(toggles).toBe(1)
  })
  it('an arrow: on the chosen side it toggles, focus to the other; on the side not chosen, focus moves only', () => {
    let toggles = 0
    const [s0, s1] = sidesOf(0, () => { toggles++ })
    const a = key('ArrowLeft'); s0.props.onKeyDown?.(a.e)
    expect([toggles, a.focused]).toEqual([1, ['[data-side="1"]']])
    const b = key('ArrowRight'); s1.props.onKeyDown?.(b.e)
    expect([toggles, b.focused]).toEqual([1, ['[data-side="0"]']])
    const c = key('Enter'); s0.props.onKeyDown?.(c.e)
    expect([toggles, c.focused]).toEqual([1, []])
  })
  it('an icon side needs its name', () => {
    expect(() => ToggleSwitch({ states: 2, position: 0, label: 'فتح المصادر', sides: [icon, icon], onToggle: () => {} })).toThrow()
  })
})

describe('no app file writes a shared component\'s class itself', () => {
  // The one list of shared classes (hub/scripts/css.js): read from the shared stylesheet, plus the ones
  // only a builder writes. Only shared.tsx, the builders' twins, writes them.
  const classes = sharedClasses(readFileSync(join(ROOT, 'hub/src/page-chrome.css'), 'utf8'), Hub.CLASS)
  const pattern = classPattern(classes)
  // …or builds one from a template (`i360-btn-${kind}`)
  const prefix = /(?<![\w-])(?:i360-[\w-]*|tb|toolbar)-$/
  const handWritten = (code: string, file = 'x.tsx') => stringsOf(code, file).filter((s) => pattern.test(s) || prefix.test(s))
  // What may stay, per file, each with its reason (an entry no longer met fails too).
  const OWN_CLASSES = exceptions(import.meta.url, 'OWN_CLASSES', {})
  it.each(APP_FILES.filter((f) => !f.endsWith('shared.tsx')))('src/%s', (f) => {
    OWN_CLASSES.check(handWritten(readFileSync(join(SRC, f), 'utf8'), f), { scope: f, unused: 'no longer written — remove from OWN_CLASSES' })
  })
  it('lists exceptions only for app files that exist', () => {
    expect(OWN_CLASSES.scopes().filter((f) => !APP_FILES.includes(f))).toEqual([])
  })
  it('sees every shared class (a planted one of each is caught)', () => {
    expect(classes.length).toBeGreaterThanOrEqual(60)
    for (const c of classes) expect(handWritten(`<div className="${c}" />`), c).toEqual([c])
    expect(handWritten('<div className="i360-btnx flex" />')).toEqual([])
    expect(handWritten('<div className={`i360-btn-${kind}`} />')).toEqual(['i360-btn-'])
    expect(handWritten("// don't\nconst a = `${x} it's`; const b = <p>it's</p>; const c = <i className={`i360-chip ${d}`} />")).toEqual(['i360-chip '])
  })
  it('fails on a planted unlisted class and a planted unused entry', () => {
    expect(() => OWN_CLASSES.check(['i360-chip'], { scope: 'x.tsx' })).toThrow()
    const listed = planted('OWN_CLASSES', { 'x.tsx': { 'i360-chip': [true, 'a planted reason'] } })
    expect([listed.unlisted(['i360-chip'], 'x.tsx'), listed.unused([], 'x.tsx')]).toEqual([[], ['i360-chip']])
  })
})

// Values by name only (ARCHITECTURE.md §8): no app file writes a fixed size or colour as a value — inside
// any string (a style value, a prop) or as a number React turns into pixels (a style object's number).
// Tailwind's own [...] classes are checked by hub/test/no-hardcoded.test.js, and a theme value's built-in
// fallback, var(--i360-…, value), is allowed. What may stay, per file, each with its reason; an unused entry fails too.
const FIXED_VALUES = exceptions(import.meta.url, 'FIXED_VALUES', {})
// CSS properties React writes without a unit.
const UNITLESS = new Set(['opacity', 'zIndex', 'flex', 'flexGrow', 'flexShrink', 'order', 'lineHeight', 'fontWeight', 'scale'])
function fixedValues(code: string, file = 'x.tsx'): string[] {
  const source = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  const found: string[] = []
  const FIXED = /(?<![\w.-])\d*\.?\d+(?:px|rem)\b|#[0-9a-fA-F]{3,8}\b|\b(?:rgb|hsl)a?\(/g
  const text = (s: string) => s.replace(/var\(--i360-[a-z0-9-]+,\s*(?:[^()]|\([^()]*\))+\)/g, 'var()').replace(/[\w-]+-\[[^\]\s]*\]/g, '')
  // A style object: inside style={…}, typed CSSProperties, or cast to it.
  const isStyle = (node: ts.Node): boolean => {
    for (let n: ts.Node | undefined = node.parent; n; n = n.parent) {
      if (ts.isJsxAttribute(n)) return n.name.getText(source) === 'style'
      if ((ts.isVariableDeclaration(n) || ts.isAsExpression(n)) && n.type?.getText(source).includes('CSSProperties')) return true
      if (ts.isBlock(n) || ts.isSourceFile(n)) return false
    }
    return false
  }
  const visit = (node: ts.Node): void => {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) found.push(...(text(node.text).match(FIXED) ?? []))
    else if (ts.isTemplateExpression(node)) for (const piece of [node.head.text, ...node.templateSpans.map((s) => s.literal.text)]) found.push(...(text(piece).match(FIXED) ?? []))
    else if (ts.isPropertyAssignment(node) && ts.isNumericLiteral(node.initializer) && node.initializer.text !== '0' && isStyle(node)
      && !UNITLESS.has(node.name.getText(source))) found.push(`${node.name.getText(source)}: ${node.initializer.text}`)
    ts.forEachChild(node, visit)
  }
  visit(source)
  return [...new Set(found.map((v) => v.replace(/\($/, '(')))]
}
describe('no app file writes a fixed size or colour', () => {
  it.each(APP_FILES)('src/%s', (f) => {
    FIXED_VALUES.check(fixedValues(readFileSync(join(SRC, f), 'utf8'), f), { scope: f, unlisted: 'use a theme value (--i360-…), or list it in FIXED_VALUES with why', unused: 'no longer used — remove from FIXED_VALUES' })
  })
  it('lists exceptions only for app files that exist', () => {
    expect(FIXED_VALUES.scopes().filter((f) => !APP_FILES.includes(f))).toEqual([])
  })
  it('sees a fixed value (planted), whole or inside a value, and a style number', () => {
    expect(fixedValues("const s = { left: '2px', color: '#fff', top: '1.5rem', bg: 'rgba(0,0,0,.4)' }")).toEqual(['2px', '#fff', '1.5rem', 'rgba('])
    expect(fixedValues("const s = { margin: '0 3px', border: '1px solid #000', w: 'calc(100% - 8px)', t: 'translateX(10px)' }")).toEqual(['3px', '1px', '#000', '8px', '10px'])
    expect(fixedValues('const a = <div style={{ width: 12, opacity: 0.5, zIndex: 3, margin: 0 }} />; const b: CSSProperties = { top: 4 }')).toEqual(['width: 12', 'top: 4'])
    expect(fixedValues("const s = { left: 'var(--i360-space-sm, 0.5rem)', w: '100%', n: '2', c: 'bottom-[calc(1px+2rem)]' }")).toEqual([])
  })
  it('fails on a planted unlisted value and a planted unused entry', () => {
    expect(() => FIXED_VALUES.check(['2px'], { scope: 'x.tsx', unlisted: 'planted' })).toThrow(/planted/)
    const listed = planted('FIXED_VALUES', { 'x.tsx': { '2px': [true, 'a planted reason'] } })
    expect([listed.unlisted(['2px'], 'x.tsx'), listed.unused([], 'x.tsx')]).toEqual([[], ['2px']])
  })
})

// A control written outside shared.tsx (the builders' twins), with the few that may stay, each with its
// reason (an entry no longer met fails too). Adding one is a decision, not a fix (ARCHITECTURE.md §8).
const CONTROLS = new Set(['button', 'input', 'select', 'textarea', 'dialog', 'details', 'summary'])
const OWN_CONTROLS = exceptions(import.meta.url, 'OWN_CONTROLS', {})
function ownControls(code: string, file = 'x.tsx'): Record<string, number> {
  const source = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, false, file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  const found: Record<string, number> = {}
  const add = (tag: string) => { if (CONTROLS.has(tag)) found[tag] = (found[tag] ?? 0) + 1 }
  const visit = (node: ts.Node): void => {
    if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && ts.isIdentifier(node.tagName)) add(node.tagName.text)
    // createElement('button') / h('button'), and document.createElement
    if (ts.isCallExpression(node) && node.arguments[0] && ts.isStringLiteral(node.arguments[0])) {
      const callee = node.expression
      const name = ts.isIdentifier(callee) ? callee.text : ts.isPropertyAccessExpression(callee) ? callee.name.text : ''
      if (name === 'createElement' || name === 'h') add(node.arguments[0].text)
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  return found
}
describe('every app control comes from a shared component', () => {
  it.each(APP_FILES.filter((f) => !f.endsWith('shared.tsx')))('src/%s', (f) => {
    OWN_CONTROLS.check(ownControls(readFileSync(join(SRC, f), 'utf8'), f), { scope: f, unlisted: 'use the shared component (shared.tsx), or list it in OWN_CONTROLS with why' })
  })
  it('lists exceptions only for app files that exist', () => {
    expect(OWN_CONTROLS.scopes().filter((f) => !APP_FILES.includes(f))).toEqual([])
  })
  it('sees a planted control of each kind', () => {
    for (const t of CONTROLS) {
      expect(ownControls(`const a = <${t} />; const b = <${t}>x</${t}>; const c = h('${t}'); document.createElement('${t}')`), t).toEqual({ [t]: 4 })
    }
    expect(ownControls('const a = <Button />; const b = <div role="button" />')).toEqual({})
  })
  it('fails on a planted unlisted control and a planted unused entry', () => {
    expect(() => OWN_CONTROLS.check({ button: 1 }, { scope: 'x.tsx', unlisted: 'planted' })).toThrow(/planted/)
    const listed = planted('OWN_CONTROLS', { 'x.tsx': { button: [2, 'a planted reason'] } })
    expect([listed.unlisted({ button: 2 }, 'x.tsx'), listed.unlisted({ button: 3 }, 'x.tsx'), listed.unused({}, 'x.tsx')]).toEqual([[], ['button: 3'], ['button']])
  })
})

// Tailwind looks an app file gives a shared component (an import from shared.tsx) in className or
// headClassName — counted per utility (hub/scripts/css.js, lookUtilities). On a shared component a file
// gives only placement. What may stay, per file, each with its reason; a count no longer met fails too.
const TAILWIND_LOOK = exceptions(import.meta.url, 'TAILWIND_LOOK', {})
// The classes an app file gives its shared components (imported from shared.tsx, by name or as a namespace)
// in className or headClassName: every string in the value; a name is followed to a const string in the
// same file. What it can't read — another variable, a call, a spread of props — comes back as `?…`.
// `only`: just these components' (by their name in shared.tsx).
function classesGiven(code: string, file = 'x.tsx', only?: Set<string>): string[] {
  const source = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const twins = new Set<string>()
  const spaces = new Set<string>()
  for (const st of source.statements) {
    if (!ts.isImportDeclaration(st) || !ts.isStringLiteral(st.moduleSpecifier) || !/(^|\/)shared$|^@i360\/components$/.test(st.moduleSpecifier.text)) continue
    const bindings = st.importClause?.namedBindings
    if (bindings && ts.isNamedImports(bindings)) bindings.elements.forEach((e) => twins.add(e.name.text))
    if (bindings && ts.isNamespaceImport(bindings)) spaces.add(bindings.name.text)
  }
  const consts = new Map<string, ts.Expression>()
  const findConsts = (n: ts.Node): void => {
    if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.initializer && ts.isVariableDeclarationList(n.parent) && (n.parent.flags & ts.NodeFlags.Const)) consts.set(n.name.text, n.initializer)
    ts.forEachChild(n, findConsts)
  }
  findConsts(source)
  const isTwin = (tag: ts.JsxTagNameExpression) => ((ts.isIdentifier(tag) && twins.has(tag.text))
    || (ts.isPropertyAccessExpression(tag) && ts.isIdentifier(tag.expression) && spaces.has(tag.expression.text)))
    && (!only || only.has(ts.isIdentifier(tag) ? tag.text : ts.isPropertyAccessExpression(tag) ? tag.name.text : ''))
  const read = (n: ts.Node, seen = new Set<string>()): string[] => {
    if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) return [n.text]
    if (ts.isTemplateExpression(n)) return [n.head.text, ...n.templateSpans.flatMap((sp) => [...read(sp.expression, seen), sp.literal.text])]
    if (ts.isJsxExpression(n) || ts.isParenthesizedExpression(n)) return n.expression ? read(n.expression, seen) : []
    if (ts.isConditionalExpression(n)) return [...read(n.whenTrue, seen), ...read(n.whenFalse, seen)]
    if (ts.isBinaryExpression(n)) return [...read(n.left, seen), ...read(n.right, seen)]
    if (ts.isIdentifier(n)) {
      if (n.text === 'undefined') return []
      const init = consts.get(n.text)
      return init && !seen.has(n.text) ? read(init, new Set([...seen, n.text])) : [`?${n.text}`]
    }
    if (n.kind === ts.SyntaxKind.NullKeyword || n.kind === ts.SyntaxKind.FalseKeyword) return []
    if (ts.isAsExpression(n) || ts.isSatisfiesExpression(n)) return read(n.expression, seen)
    if (ts.isObjectLiteralExpression(n)) return n.properties.flatMap((p) => (ts.isPropertyAssignment(p) ? read(p.initializer, seen) : [`?${ts.SyntaxKind[p.kind]}`]))
    // A lookup in a const object (HEAD[level], SIZES.small): every string it holds.
    if ((ts.isElementAccessExpression(n) || ts.isPropertyAccessExpression(n)) && ts.isIdentifier(n.expression) && consts.has(n.expression.text)) return read(n.expression, seen)
    return [`?${ts.SyntaxKind[n.kind]}`]
  }
  const out: string[] = []
  const visit = (node: ts.Node): void => {
    if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && isTwin(node.tagName)) {
      for (const attr of node.attributes.properties) {
        if (ts.isJsxSpreadAttribute(attr)) out.push('?spread')
        else if (/^(className|headClassName)$/.test(attr.name.getText(source)) && attr.initializer) out.push(...read(attr.initializer))
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  return out.flatMap((s) => (s.startsWith('?') ? [s] : s.split(/\s+/))).filter(Boolean)
}
const tailwindLooks = (code: string, file = 'x.tsx'): Record<string, number> =>
  lookUtilities(classesGiven(code, file).filter((c) => !c.startsWith('?')).join(' ')).reduce<Record<string, number>>((n, u) => ({ ...n, [u]: (n[u] ?? 0) + 1 }), {})

describe('an app file gives a shared component only placement utilities, no Tailwind looks', () => {
  it.each(APP_FILES.filter((f) => f.endsWith('.tsx') && !f.endsWith('shared.tsx')))('src/%s', (f) => {
    TAILWIND_LOOK.check(tailwindLooks(readFileSync(join(SRC, f), 'utf8'), f), { scope: f, unlisted: 'the look belongs in the component (shared.tsx / page-chrome.css), or list it in TAILWIND_LOOK with why' })
  })
  it('lists exceptions only for app files that exist', () => {
    expect(TAILWIND_LOOK.scopes().filter((f) => !APP_FILES.includes(f))).toEqual([])
  })
  it.each(APP_FILES.filter((f) => f.endsWith('.tsx') && !f.endsWith('shared.tsx')))('src/%s gives its classes readably', (f) => {
    expect(classesGiven(readFileSync(join(SRC, f), 'utf8'), f).filter((c) => c.startsWith('?')), 'give the class as a literal (or a const string in the file)').toEqual([])
  })
  it('reads a const, a ternary, a namespace import and a subfolder import; flags what it can\'t read', () => {
    const code = "import * as S from '../shared'\nimport { Button } from './shared'\nconst P = 'p-md'\nconst a = <S.Popup className={P} />; const b = <Button className={on ? 'text-sm' : undefined} />;"
      + " const c = <Button className={make()} />; const d = <Button {...props} />; const e = <Button className={other} />; const H = { 1: 'mt-md', 2: 'p-sm' } as const; const f = <Button className={H[x]} />"
    expect(classesGiven(code)).toEqual(['p-md', 'text-sm', '?CallExpression', '?spread', '?other', 'mt-md', 'p-sm'])
  })
  it('sees a planted look on a twin, not on a plain element', () => {
    const code = "import { Button, Popup } from '@/components/shared'\nconst a = <Button className={`mt-md p-md ${x ? 'text-sm' : ''}`} />; const b = <Popup className=\"w-full hover:bg-x\" />; const c = <div className=\"p-md\" />"
    expect(tailwindLooks(code)).toEqual({ 'p-md': 1, 'text-sm': 1, 'hover:bg-x': 1 })
  })
  it('fails on a planted unlisted look and a planted unused entry', () => {
    expect(() => TAILWIND_LOOK.check({ 'p-md': 1 }, { scope: 'x.tsx', unlisted: 'planted' })).toThrow(/planted/)
    const listed = planted('TAILWIND_LOOK', { 'x.tsx': { 'p-md': [1, 'a planted reason'] } })
    expect([listed.unlisted({ 'p-md': 1 }, 'x.tsx'), listed.unlisted({ 'p-md': 2 }, 'x.tsx'), listed.unused({}, 'x.tsx')]).toEqual([[], ['p-md: 2'], ['p-md']])
  })
})

// Where a floating box sits is its component's (ARCHITECTURE.md §8, Floating boxes): an app file gives one
// only its size — no placing utility (hub/scripts/css.js, placeUtilities) and no inline style. No exceptions.
const FLOATING_TWINS = new Set(['Popup', 'Toast', 'Backdrop'])
const placesGiven = (code: string, file = 'x.tsx'): string[] => placeUtilities(classesGiven(code, file, FLOATING_TWINS).filter((c) => !c.startsWith('?')).join(' '))
// The element holding one (its JSX parent, a plain element) decides nothing of its place either: no
// position but relative (the box's positioned container), no side, inset, layer or transform.
const HOLDER_UTILITY = /^-?(static|fixed|absolute|sticky|inset(-[xy])?|top|right|bottom|left|start|end|z|translate(-[xy])?|rotate|scale(-[xy])?|skew(-[xy])?|transform)(-|$)/
function holderPlaces(code: string, file = 'x.tsx'): string[] {
  const source = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const out: string[] = []
  const visit = (node: ts.Node): void => {
    if (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node)) {
      const tag = ts.isJsxElement(node) ? node.openingElement.tagName : node.tagName
      const name = ts.isIdentifier(tag) ? tag.text : ts.isPropertyAccessExpression(tag) ? tag.name.text : ''
      const attrs = ts.isJsxElement(node) ? node.openingElement.attributes : node.attributes
      if (FLOATING_TWINS.has(name) && attrs.properties.some((a) => ts.isJsxAttribute(a) && a.name.getText(source) === 'style')) out.push('style')
      // The first JSX element above it, through a condition, a parenthesis, an expression or a fragment.
      let parent: ts.Node = node.parent
      while (parent && (ts.isJsxExpression(parent) || ts.isBinaryExpression(parent) || ts.isConditionalExpression(parent) || ts.isParenthesizedExpression(parent) || ts.isJsxFragment(parent))) parent = parent.parent
      if (FLOATING_TWINS.has(name) && ts.isJsxElement(parent) && ts.isIdentifier(parent.openingElement.tagName) && /^[a-z]/.test(parent.openingElement.tagName.text)) {
        for (const attr of parent.openingElement.attributes.properties) {
          if (ts.isJsxAttribute(attr) && attr.name.getText(source) === 'className' && attr.initializer && ts.isStringLiteral(attr.initializer)) {
            out.push(...attr.initializer.text.split(/\s+/).filter((c) => HOLDER_UTILITY.test(c.replace(/^(?:[^:[\]]+:)+/, '').replace(/^!|!$/g, ''))))
          } else if (ts.isJsxAttribute(attr) && attr.name.getText(source) === 'className') out.push('?className')
        }
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  return out
}

describe('an app file never places a floating box — its component does', () => {
  it.each(APP_FILES.filter((f) => f.endsWith('.tsx') && !f.endsWith('shared.tsx')))('src/%s', (f) => {
    expect(placesGiven(readFileSync(join(SRC, f), 'utf8'), f), 'name the box\'s place on the component (place, edge), not with Tailwind').toEqual([])
  })
  it.each(APP_FILES.filter((f) => f.endsWith('.tsx') && !f.endsWith('shared.tsx')))('src/%s: the element holding one', (f) => {
    expect(holderPlaces(readFileSync(join(SRC, f), 'utf8'), f), 'the element around a floating box may only be its positioned container (relative)').toEqual([])
  })
  it('sees a planted place on a Popup or a Toast, not on another component or its size', () => {
    const code = "import { Popup, Toast, Button } from '@/components/shared'\nconst a = <Popup place=\"above\" className=\"absolute bottom-full start-0 z-20 mb-xs w-max\" />; const b = <Toast className=\"fixed inset-x-0 bottom-[calc(1px)] mx-auto\" />; const c = <Button className=\"absolute\" />; const d = <Popup variant=\"dialog\" className=\"w-full max-w-sm\" />"
    expect(placesGiven(code)).toEqual(['absolute', 'bottom-full', 'start-0', 'z-20', 'mb-xs', 'fixed', 'inset-x-0', 'bottom-[calc(1px)]', 'mx-auto'])
  })
  it('sees a planted place on the element holding one, not its positioned container', () => {
    const code = "import { Popup } from '@/components/shared'\nimport * as S from './shared'\nconst a = <div className=\"absolute bottom-full start-0 z-20 mb-xs\"><Popup place=\"above\" /></div>; const b = <span className=\"relative flex\"><Popup variant=\"tooltip\" /></span>; const c = <div className={x}><Popup place=\"below\" /></div>; const d = <div className=\"absolute\"><p /></div>"
      + "; const e = <div className=\"fixed\">{open && <><S.Popup place=\"above\" /></>}</div>; const f = <section className=\"rotate-1\">{x ? (<Popup place=\"bar\" />) : null}</section>; const g = <Popup place=\"bar\" style={{ top: 0 }} />"
    expect(holderPlaces(code)).toEqual(['absolute', 'bottom-full', 'start-0', 'z-20', '?className', 'fixed', 'rotate-1', 'style'])
  })
})

// No reason names a plan's labels (a sprint, a decision number, a person): the repo is public and the plans
// are private (the hub's tests check theirs).
it('every allow-list reason here says what replaces it, in public words', () => {
  const label = /\b[Ss]print\b|\bD\d+\b|\bSeif\b|under review/
  const reasons = stringsOf(readFileSync(join(SRC, 'components/shared.test.ts'), 'utf8'), 'shared.test.ts').filter((s) => /\bpending\b/.test(s))
  expect(reasons.filter((r) => label.test(r))).toEqual([])
  expect(label.test('after Sprint 2 (D3)')).toBe(true)
  expect(stringsOf("const R = { a: [1, 'x — pending: merged'] }", 'x.ts').filter((s) => /\bpending\b/.test(s))).toEqual(['x — pending: merged'])
})
