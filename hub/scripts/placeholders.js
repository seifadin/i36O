// Writes the shared components into a page's HTML at build time (scripts/build.js): each
// placeholder becomes the markup of its builder in src/components.js, the one place that markup is
// written (page scripts call the same builders). An icon is named by its meaning (src/icons.js) and
// drawn here from the pinned Lucide. Attributes the builders take: id, label, dir, aria-controls,
// aria-expanded, aria-pressed, data-i18n, class (a page's own placement class), disabled, hidden.
//
//   <!--@@GHOST_BUTTON id="btn-zoom-in" icon="zoomIn"@@-->          (drawn: its script draws it all)
//   <!--@@GHOST_BUTTON id="btn-lang" menu icon="dropdown" text-id="lang-short" aria-controls="lang-list"@@-->
//   <!--@@SETTINGS_BUTTONS@@-->
//   <!--@@DIVIDER@@-->
//   <!--@@TOOLBAR_TITLE data-i18n="title"@@-->Daily Reflection<!--@@/TOOLBAR_TITLE@@-->
//   <!--@@CHIP id="opt-word" text="كلمة كاملة" title="…"@@-->       (label-i18n: the label's words)
//   <!--@@FIELD kind="search" id="q" name="q" aria-label="…"@@-->  (kind: search, number or select; in-box: inside a FIELD_BOX)
//   <!--@@BUTTON id="btn-expand" icon="expandAll" label="…" small@@-->  (icon and/or text="…" or text-id; primary; type="submit")
//   <!--@@BUTTON id="btn-exegesis" icon="exegesis" text="تفسير" text-id="exegesis-label" disabled@@-->
//   <!--@@LIST_ITEM id="lang-ar" lang="ar" data-lang="ar" text="العربية"@@-->
//   <!--@@CARD id="quran-card" class="…"@@--> …the page's own contents… <!--@@/CARD@@-->
//   <!--@@DISCLOSURE level="2" text="…" count@@--> …what it holds… <!--@@/DISCLOSURE@@-->  (icon; text-i18n; inline; open; head-class)
//   <!--@@ROWS id="results"@@--><!--@@/ROWS@@-->                   (a line between each row)
//   (likewise INSET, POPUP, BANNER, TOAST, FIELD_BOX and the toolbar's: TOOLBAR variant="sticky", TOOLBAR_START,
//   TOOLBAR_MAIN, TOOLBAR_END, TOOLBAR_GROUP, TOOLBAR_MENU; tag="…" where the container allows another element)
//   <!--@@CARD_HEADER tone="quran" icon="verse" data-i18n="quranLabel" text="Quranic Verse" class="mb-md"@@-->
//   <!--@@CARD_FOOTER tone="hadith" part="hadith" citation reference="details" reference-i18n="refsLabel" source="link" source-text="HadeethEnc.com" source-href="https://hadeethenc.com/" class="mt-md"@@-->
//   <!--@@STATUS_LINE part="quran" class="mt-md"@@-->            (or id="status" keep: shown while empty)
//   <!--@@ANNOUNCER id="announce"@@-->
//   <!--@@EMPTY_STATE id="empty-state" class="empty-state"@@-->
//   <!--@@PROGRESS_ROW id="progress" class="safe-sides"@@-->
//   <!--@@FLOATING_BUTTON id="btn-exit-reading" icon="exitReadingMode" class="exit-reading"@@-->  (corner: top-end by default)
//
// A misspelled component, a missing field or an unknown meaning stops the build. A placeholder
// with no attributes that isn't a component (<!--@@CSP@@-->) is build.js's own and is left for it;
// build.js stops on any placeholder still left in a finished page.

import { svgFor } from './icons.js';
import * as C from '../src/components.js';

const PLACEHOLDER = /<!--@@([A-Z_]+)((?:\s+[a-z0-9-]+(?:="[^"]*")?)*)\s*@@-->/g;
// Placeholders around the page's own contents: the title, and the containers.
const PAIRED = Object.freeze({
  TOOLBAR_TITLE: (a, inner) => C.toolbarTitle({ ...a, html: inner.trim() }),
  CARD: (a, inner) => C.box('card', { ...a, html: inner }),
  INSET: (a, inner) => C.box('inset', { ...a, html: inner }),
  POPUP: (a, inner) => C.box('popup', { ...a, html: inner }),
  BANNER: (a, inner) => C.box('banner', { ...a, html: inner }),
  TOAST: (a, inner) => C.box('toast', { ...a, html: inner }),
  FIELD_BOX: (a, inner) => C.box('fieldBox', { ...a, html: inner }),
  TOOLBAR: (a, inner) => C.box('toolbar', { ...a, html: inner }),
  TOOLBAR_START: (a, inner) => C.box('toolbarStart', { ...a, html: inner }),
  TOOLBAR_MAIN: (a, inner) => C.box('toolbarMain', { ...a, html: inner }),
  TOOLBAR_END: (a, inner) => C.box('toolbarEnd', { ...a, html: inner }),
  TOOLBAR_GROUP: (a, inner) => C.box('toolbarGroup', { ...a, html: inner }),
  TOOLBAR_MENU: (a, inner) => C.box('toolbarMenu', { ...a, html: inner }),
  ROWS: (a, inner) => C.box('rows', { ...a, html: inner }),
  DISCLOSURE: (a, inner, draw) => C.disclosure({ ...a, icon: a.icon ? draw(a.icon) : undefined, chevrons: CHEVRONS(draw), html: inner }),
});
// A disclosure's two chevrons, by their meanings (src/icons.js).
const CHEVRONS = (draw) => ({ closed: draw('collapsed'), open: draw('expanded') });
// A list row's three ticks (listItem's check), by their meanings.
const TICKS = (draw) => ({ off: draw('tickOff'), on: draw('tickOn'), mixed: draw('tickMixed') });
// Its contents hold no opening of the same container, so the innermost pair is written first.
const pairedPattern = (name) => new RegExp(`<!--@@${name}((?:\\s+[a-z0-9-]+(?:="[^"]*")?)*)\\s*@@-->((?:(?!<!--@@${name}[\\s@])[\\s\\S])*?)<!--@@\\/${name}@@-->`, 'g');

function parse(text) {
  const a = {};
  for (const m of text.matchAll(/([a-z0-9-]+)(?:="([^"]*)")?/g)) a[m[1]] = m[2] ?? true;
  return a;
}

const COMPONENTS = Object.freeze({
  GHOST_BUTTON: (a, draw) => C.ghostButton({ ...a, icon: a.icon ? draw(a.icon) : undefined }),
  SETTINGS_BUTTONS: () => C.settingsButtons(),
  DIVIDER: (a) => C.divider(a),
  CHIP: (a, draw) => C.chip(a.menu ? { ...a, icon: draw('dropdown') } : a),
  NATIVE_PICKER: (a) => C.nativePicker(a),
  // Its tabs by their ids, the first chosen; their words are written by the page's script.
  TABS: (a) => C.tabs({ class: a.class, label: a.label, controls: a.controls, tabs: a.ids.split(/\s+/).map((id, i) => ({ id, selected: i === 0 })) }),
  TOGGLE_SWITCH: (a, draw) => {
    const { states, position, side0, side1, 'side0-i18n': i0, 'side1-i18n': i1, icon, ...rest } = a;
    return C.toggleSwitch({ ...rest, states: Number(states), position: Number(position ?? 0), icon: icon ? draw(icon) : undefined,
      sides: Number(states) === 2 ? [{ text: side0, i18n: i0 }, { text: side1, i18n: i1 }] : undefined });
  },
  FIELD: (a) => C.field(a),
  BUTTON: (a, draw) => C.button({ ...a, icon: a.icon ? draw(a.icon) : undefined }),
  LIST_ITEM: (a, draw) => C.listItem(a.check === undefined ? a : { ...a, ticks: TICKS(draw), icon: a.icon ? draw(a.icon) : undefined }),
  CARD_HEADER: (a, draw) => C.cardHeader({ ...a, icon: a.icon ? draw(a.icon) : undefined }),
  CARD_FOOTER: (a, draw) => C.cardFooter({ ...a, chevrons: a.reference === 'details' ? CHEVRONS(draw) : undefined }),
  STATUS_LINE: (a) => C.statusLine(a),
  ANNOUNCER: (a) => C.announcer(a),
  EMPTY_STATE: (a) => C.emptyState(a),
  PROGRESS_ROW: (a) => C.progressRow(a),
  FLOATING_BUTTON: (a, draw) => C.floatingButton({ ...a, icon: a.icon ? draw(a.icon) : undefined }),
});

// The page's HTML with every component written out.
function writeComponents(html, draw = svgFor) {
  // Innermost first, so a container may hold another (and any component).
  let out = html, before;
  do {
    before = out;
    for (const [name, make] of Object.entries(PAIRED)) {
      out = out.replace(pairedPattern(name), (_, attrs, inner) => make(parse(attrs), inner, draw));
    }
  } while (out !== before);
  return out.replace(PLACEHOLDER, (all, name, attrs) => {
    const make = COMPONENTS[name];
    if (make) return make(parse(attrs), draw);
    if (!attrs.trim() && !(name in PAIRED)) return all;   // build.js's own; it fails on any left over
    throw new Error(`unknown component <!--@@${name}…@@-->`);
  });
}

// Every placeholder name, for the components' inventory (scripts/list-components.js).
const PLACEHOLDER_NAMES = Object.freeze([...Object.keys(PAIRED), ...Object.keys(COMPONENTS)]);

// Every placeholder of a page source with its attributes ({ name, a }), read as the build reads them —
// for the guards (test/page-css.test.js).
const placeholdersIn = (text) => [...text.matchAll(PLACEHOLDER)].map((m) => ({ name: m[1], a: parse(m[2]) }));

export { writeComponents, placeholdersIn, PLACEHOLDER_NAMES };
