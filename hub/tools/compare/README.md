# Comparison scripts (dev-only)

Old-vs-new checks for changes that should look and behave the same, or change only where intended:
the same steps run on two versions, and every difference is printed. Never built into a page, never
shipped; a push touching only this folder runs the hub tests and releases nothing (hub/ is outside
the release checks).

## Running

```
cd hub/tools/compare
node run.js                                # only the scripts this change needs, two at a time
node run.js --plan                         # what it would run, and why, without running anything
node run.js --all                          # every script on every page
node reader-steps.js                       # one script: live (origin/vite) vs this working copy
node day-steps.js --old HEAD~1 --new HEAD  # any two git refs
node pixels.js --pages day --full          # options per script, see each file's header
```

- **`run.js` chooses** (`lib/select.js`): a hub page is checked when its built
  `public/<page>/index.html` (the quran page: `hub/quran/site/i360/index.html`) differs between the
  two versions (exact: it is what the scripts test);
  the app when a file its web build reads changed (anything outside `hub/` except native, docs, hook
  scripts and the hub pages, and the hub files it imports — found by following imports); everything
  when the theme site (`hub/theme/site/`) changed, since every page reads it live; a script on all its
  pages when it changed itself, all of them when `lib/` changed. With `--new` the working copy it
  first runs the hub build (`--no-build` to skip). It builds each version's app once for all the
  scripts, prints each script's result as it finishes, and exits 1 if any found a difference.
- **Versions:** `--old` defaults to `origin/vite` (what is live), `--new` to `work`: this working copy
  as it is now. The hub pages are compared **as built**, so run `npm run build` in `hub/` first. A
  git ref (branch, tag, commit) is unpacked once into the temporary folder (`i360-compare/`) and
  reused; the app is built there with `vite build`, using this working copy's `node_modules`.
  The folder keeps what was used lately: before anything new is unpacked or built, working-copy app
  builds unused for an hour and versions unused for a week are removed. Every script runs the old
  version, then the new one (one at a time: side by side, timing-sensitive readings came out differently).
- **Results:** each script prints `DIFF case · step` with only the fields that changed, then
  `N identical, M different`. The exit code is 0 when identical, 1 otherwise. Full results (and the
  screenshots) go to `--out <folder>`, else `i360-compare/out/<script>/` in the temporary folder.
- **Needs Playwright with Chromium.** Deliberately **not** one of the repo's packages: about
  150 MB, and one more Dependabot source, for something run only occasionally. Claude's workspace
  has it ready. To run the scripts in the Codespace: `npm install -g playwright` then
  `npx playwright install --with-deps chromium` — installed globally, outside the repo, so nothing
  to commit; the scripts find a global install by themselves.
- `npm test` doesn't run them (they need a browser); ESLint checks them like any hub file.

## The scripts

| Script | Compares | Cases |
|---|---|---|
| `reader-steps.js` | the Reader step by step: open a book, End / Home / PageDown, type a page, the panel and a heading, search and next results, a bookmark, the bookmarks tab, larger text, reopening — recording also the Qur'an quotes, footnotes and tables drawn and their text; and page links (`#p=`, `#n=`, volumes, the address following the reading) on books opened by link | Arabic and English book × 390 / 1280 px, 17 steps; linked books × 390 / 1280 px, 25 steps |
| `quran-steps.js` | the quran page, the quran Worker and tanzil faked (a stand-in Navigator showing 36:12; an exegesis index of سورة يس only): «تفسير» on that verse (a new tab on a computer, in place on a phone), a blocked tab, a verse with no exegesis, no verse readable, back to rest after each sign, numerals, theme; then the Worker's data down (tanzil's official embed, «تفسير» off) and the exegesis index down | computer 1280 px and phone 390 px, 9 steps each; the two failures |
| `styles.js` | every control's computed style — typeface, size, weight, line height, spacing, underline, cursor, selection, taps let through, wrapping, alignment: what a screenshot can't show (a cursor) or shows only where text is drawn. Buttons, links, fields, rows, disclosure headings and every shared component's elements, with the CSE's results opened and the Reader's panel drawn | every page × 390 / 1280 px, light theme; each control one step |
| `cse-steps.js` | the CSE on a small test library: search, expand / collapse, «more», the two options, a too-short search, a failed search and its retry, the theme button | 390 / 1280 px, up to 15 steps |
| `day-steps.js` | Daily Reflection, services faked, clock fixed at 2027-01-05 in Cairo (Isra "today"): languages, madhab, the date converter (both directions, a leap day, a missing 30th, a year out of range), city picker and search, numerals, theme | 390 / 1280 px, 20 steps |
| `app-sizes.js` | the app's title and the science list's three text sizes, with a major and an intermediate opened; also flags a level bigger than the title, or sideways scrolling | 85 widths, 260–1400 px |
| `sweep.js` | every page resized 260–1800 px: sideways scrolling, the toolbar running off, its level and what sits in ⋮, Day's columns and prayer rows — read until two readings in a row agree (a page lays itself out again a frame after a resize) | Reader (browser and app), CSE, Day, app, quran page |
| `pixels.js` | screenshots pixel by pixel; where they differ, a third image marks the changed pixels in red | Reader (display test), CSE, Day, app, quran page × light / sepia / dark × 390 / 1280 px |
| `safe-area.js` | text or a control inside a left or right safe-area inset (emulated by Chromium); full-width rows and ornaments are skipped, their text is still checked | the same pages × iPhone portrait / landscape and the Surface Duo's three layouts, inset on either side |

Every result also includes the page's uncaught errors, so a new error is a difference.

## Shared parts (`lib/`)

- `versions.js` — the two versions from git, the app's build, command-line options.
- `browser.js` — Playwright; pages served at their real addresses (`https://i36o.web.app/…`, the
  theme site) from local folders; every other request is cut off, so nothing reaches a real service.
  Also the app's science rows to tap (`SCIENCE_ROW`, `CLOSED_SCIENCE_ROW`: the shared disclosure's
  `<summary>`). The scripts read the pages' current markup and the theme saved as JSON only:
  versions from before the unification (2026-11-28) can't be compared with them any more.
- `fakes.js` — Baserow's tables (the app), the verse, hadith and city search (Daily Reflection),
  the fixed clock, and the quran Worker with a stand-in for tanzil (`quranService`; tanzil.net
  itself is never reached).
- `fixtures.js` — the test books (also as the lib site's books, for links) and the CSE test library, made on the fly from a fixed seed (the
  library with this working copy's own indexer); the display test is `hub/library/books/display-test.md`.
- `screens.js` — how `pixels.js`, `safe-area.js`, `sweep.js` and `styles.js` open each page: its
  addresses, where it opens, what is done once it has loaded (the Reader's book, the CSE's search,
  the app's first science), whether the clock is fixed.
- `report.js` — the old-vs-new comparison and its printout.
- `select.js` — which scripts and pages a change needs (`run.js`).

## Checking the scripts themselves

After changing a script: run it with `--new origin/vite` (the same version on both sides must come
out identical), then once against a deliberate change in the working copy (it must report it).
