// The pages' CSS as the build writes it (scripts/build.js):
// - stripComments(css): comments left out, as the bundled scripts' are (they stay in src/); a
//   comment opened /*! is kept — the licence credits (Lucide's).
// - pruneUnused(css, page): the shared stylesheet (src/page-chrome.css) without the rules of the
//   shared components a page doesn't use. A rule naming a component's classes (.i360-chip, its
//   .i360-chip-box…) is kept when the page names that component anywhere — its markup, its own
//   styles, its bundled script (a builder it calls carries its class); a rule naming no component
//   (the toolbar, the safe areas, the base) is always kept, and so is one naming any component the
//   page uses. Keyframes go with the rules that run them. The app imports the whole file.

// Every shared component's own class (src/components.js): a class is the component whose name is its
// longest start (i360-btn-ghost-menu → i360-btn-ghost, i360-btn-sm → i360-btn).
const COMPONENTS = Object.freeze(['i360-btn-ghost', 'i360-btn', 'i360-field', 'i360-chip', 'i360-list-item', 'i360-progress',
  'i360-fab', 'i360-result', 'i360-popup', 'i360-backdrop', 'i360-toast', 'i360-status', 'i360-empty', 'i360-disclosure', 'i360-rows',
  'i360-banner', 'i360-card', 'i360-inset', 'i360-switch', 'i360-picker', 'i360-tabs']);

const componentOf = (cls) => COMPONENTS.filter((c) => cls === c || cls.startsWith(`${c}-`)).sort((a, b) => b.length - a.length)[0] || null;

// The builders' classes that aren't i360-…: the toolbar (its variants and density steps), its parts,
// the divider, the announcer's.
const BUILDER_CLASS = /^(toolbar(-[a-z]+)?|tb-[a-z]+|divider|sr-only)$/;

// Every class of a stylesheet (src/page-chrome.css) that is a shared component's — its own, a part's or a
// modifier's (sharedClasses, below, adds the ones only a builder writes).
function componentClassesIn(css) {
  const all = new Set([...stripComments(css).matchAll(/\.([a-zA-Z][\w-]*)/g)].map((m) => m[1]));
  return [...all].filter((c) => componentOf(c) || BUILDER_CLASS.test(c)).sort();
}

// The one list every guard reads: the shared stylesheet's component classes and the ones only a builder
// writes (src/components.js, CLASS) — test/components.test.js, test/page-css.test.js, the app's
// src/components/shared.test.ts.
function sharedClasses(css, builderClasses) {
  return [...new Set([...componentClassesIn(css), ...Object.values(builderClasses)])].sort();
}

// What a page may set on a shared component (ARCHITECTURE.md §8, the principle): where it sits and how
// the page's own content sits inside it. Read by the page-CSS guard and by lookUtilities (an arbitrary
// [property:value] utility), so both judge a property alike.
const PLACEMENT_PROPERTY = /^(margin(-[a-z-]+)?|(min-|max-)?(width|height|inline-size|block-size)|position|inset(-[a-z-]+)?|top|right|bottom|left|z-index|display|order|flex(-grow|-shrink|-basis)?|(align|justify|place)-self|grid-(area|column|row)(-[a-z]+)?|box-sizing|visibility|pointer-events|transform|translate|gap|row-gap|column-gap|align-items|justify-content|place-items|place-content|flex-direction|flex-wrap|flex-flow|overflow(-[xy])?)$/;

// Of the shared stylesheet's own custom properties (--toolbar-bg…, a component's settings), the placement
// amounts a page may set.
const PLACEMENT_VARS = Object.freeze(['--safe-level', '--fab-start', '--fab-end', '--toolbar-row-w', '--page-w']);

// The Tailwind utilities among `classes` (a class string) that set a look — padding, text, colour,
// gradients, borders, corners, shadow, filters, font and number styles, motion — not placement (transforms
// are placement, as in the CSS guard). Variants (hover:, md:, has-[…]:) and `!` are looked through; an
// arbitrary [property:value] is judged by its property. `own` (a Set) holds a page's own classes, which
// aren't utilities. The guards read this one list of looks.
const LOOK_UTILITY = /^-?(p[xytrblse]?|text|bg|from|via|to|border|divide|rounded|shadow|drop-shadow|font|leading|tracking|indent|opacity|ring|outline|fill|stroke|placeholder|caret|accent|decoration|underline|overline|line-through|no-underline|italic|not-italic|uppercase|lowercase|capitalize|normal-case|antialiased|subpixel-antialiased|ordinal|slashed-zero|(?:lining|oldstyle|proportional|tabular|diagonal|stacked)-(?:nums|fractions)|truncate|whitespace|break-(?:words|all|normal|keep)|line-clamp|blur|brightness|contrast|grayscale|invert|saturate|sepia|hue-rotate|backdrop|animate|transition|duration|delay|ease)(-|$)/;
const NOT_LOOK = /^(border-(collapse|separate|spacing)|from-\[)/;
function lookUtilities(classes, own = new Set()) {
  return String(classes).split(/\s+/).filter((c) => {
    if (!c || own.has(c)) return false;
    const u = c.replace(/^(?:[^:[\]]+:|[\w-]*\[[^\]]*\]:)+/, '').replace(/^!|!$/g, '');
    const arbitrary = /^\[(-?-?[a-z][a-z-]*):[^\]]+\]$/.exec(u);
    if (arbitrary) return !(PLACEMENT_PROPERTY.test(arbitrary[1]) || PLACEMENT_VARS.includes(arbitrary[1]));
    return LOOK_UTILITY.test(u) && !NOT_LOOK.test(u);
  });
}

// The floating boxes — a pop-up (the toolbar's ⋮ menu is one), a toast and a dialog's backdrop — and what places one: their
// builder's alone (components.js, box(); ARCHITECTURE.md §8, Floating boxes). A page or app file gives
// one only its size (§8, Floating boxes); these properties, or the Tailwind utilities that set them, on one
// fail the guards.
const FLOATING = Object.freeze(['i360-popup', 'i360-toast', 'i360-backdrop']);
const FLOAT_PROPERTY = /^(position|inset(-[a-z-]+)?|top|right|bottom|left|z-index|transform|translate|rotate|scale|float|margin(-[a-z-]+)?)$/;
const FLOAT_UTILITY = /^-?(static|fixed|absolute|relative|sticky|inset(-[xy])?|top|right|bottom|left|start|end|z|translate(-[xy])?|rotate|scale(-[xy])?|skew(-[xy])?|transform|float|m[trblxyse]?)(-|$)/;
// The utilities among `classes` that place a floating box; variants and `!` looked through, an arbitrary
// [property:value] judged by its property.
function placeUtilities(classes) {
  return String(classes).split(/\s+/).filter((c) => {
    if (!c) return false;
    const u = c.replace(/^(?:[^:[\]]+:|[\w-]*\[[^\]]*\]:)+/, '').replace(/^!|!$/g, '');
    const arbitrary = /^\[(-?-?[a-z][a-z-]*):[^\]]+\]$/.exec(u);
    return arbitrary ? FLOAT_PROPERTY.test(arbitrary[1]) : FLOAT_UTILITY.test(u);
  });
}

// A pattern matching any of `classes` as a whole class name.
const classPattern = (classes) => new RegExp(`(?<![\\w-])(${classes.join('|')})(?![\\w-])`);

function stripComments(css) {
  return css.replace(/\/\*(?!!)[\s\S]*?\*\//g, '').replace(/[ \t]+$/gm, '').replace(/\n{2,}/g, '\n').trim();
}

// The top-level blocks of a stylesheet: [{ prelude, body }] (body: what is between the braces), and
// what stands outside any block (a stray `;` or a kept /*! comment) as { text }.
function blocks(css) {
  const out = [];
  let i = 0;
  while (i < css.length) {
    if (css.startsWith('/*', i)) { const end = css.indexOf('*/', i + 2); out.push({ text: css.slice(i, end + 2) }); i = end + 2; continue; }
    const open = css.indexOf('{', i);
    if (open === -1) { if (css.slice(i).trim()) out.push({ text: css.slice(i) }); break; }
    let depth = 1, j = open + 1;
    for (; j < css.length && depth; j++) { if (css[j] === '{') depth++; else if (css[j] === '}') depth--; }
    out.push({ prelude: css.slice(i, open).trim(), body: css.slice(open + 1, j - 1) });
    i = j;
  }
  return out;
}

function pruneUnused(css, page) {
  const used = new Set(COMPONENTS.filter((c) => new RegExp(`(?<![\\w-])${c}(?![\\w-])`).test(page)));
  const keepRule = (prelude) => {
    const parts = [...prelude.matchAll(/\.(i360-[a-z0-9-]+)/g)].map((m) => componentOf(m[1]));
    if (parts.length === 0 || parts.includes(null)) return true;   // no component named, or one that isn't listed
    return parts.some((c) => used.has(c));
  };
  const walk = (text) => blocks(text).map((b) => {
    if (b.text !== undefined) return b.text;
    if (/^@(media|supports)\b/.test(b.prelude)) {
      const inner = walk(b.body).map((p) => (typeof p === 'string' ? p : p.text)).filter((p) => p.trim()).join('\n');
      return inner ? `${b.prelude} {\n${inner}\n}` : '';
    }
    if (/^@keyframes\b/.test(b.prelude)) return { keyframes: b.prelude.split(/\s+/)[1], text: `${b.prelude} {${b.body}}` };
    if (b.prelude.startsWith('@')) return `${b.prelude} {${b.body}}`;
    return keepRule(b.prelude) ? `${b.prelude} {${b.body}}` : '';
  });
  const parts = walk(css);
  const rest = parts.filter((p) => typeof p === 'string').join('\n');
  return parts.map((p) => (typeof p === 'string' ? p : new RegExp(`\\b${p.keyframes}\\b`).test(rest) ? p.text : ''))
    .filter((p) => p.trim()).join('\n');
}

export { COMPONENTS, componentOf, componentClassesIn, sharedClasses, classPattern, PLACEMENT_PROPERTY, PLACEMENT_VARS, lookUtilities, FLOATING, FLOAT_PROPERTY, placeUtilities, stripComments, pruneUnused };
