# i360إ — Architecture

How the system is built as it stands today: the app, the pages inside it, the Workers, the data, the release pipeline and how phones update. Each fact is written here once; values that live in code are named by their constant and file, never copied.

What the project is: [README.md](../README.md). How to work on it: [CONTRIBUTING.md](CONTRIBUTING.md). What was released: [CHANGELOG.md](../CHANGELOG.md).

## Contents

The sections follow arc42 (CONTRIBUTING.md, Documentation; [ADR 0073](adr/0073-architecture-on-arc42-with-subject-tags.md)).

1. [Introduction and goals](#1-introduction-and-goals)
2. [Constraints](#2-constraints)
3. [Context and scope](#3-context-and-scope)
4. [Solution strategy](#4-solution-strategy)
5. [Building block view](#5-building-block-view)
6. [Runtime view](#6-runtime-view)
7. [Deployment view](#7-deployment-view)
8. [Crosscutting concepts](#8-crosscutting-concepts)
9. [Architecture decisions](#9-architecture-decisions)
10. [Quality requirements](#10-quality-requirements)
11. [Risks and technical debt](#11-risks-and-technical-debt)
12. [Glossary](#12-glossary)

### Subjects

The commit scopes (`hub/.commitlintrc.json`), the decision records' topics and the backlog's groups are subject tags. Each tag's facts live in one place here:

| Subject | Where |
|---|---|
| `system` | §3 Context and scope |
| `repo` | §5, The repo |
| `app` | §6, The app at runtime |
| `look` | §8, The shared look |
| `day`, `reader`, `cse`, `quran`, `bot` | §5, The pages inside the app |
| `books` | §8, Book format |
| `data` | §5, Data |
| `hijri` | §5, The Hijri date |
| `release` | §7, Releasing |
| `ota` | §6, How a phone updates |
| `monitoring` | §8, Monitoring |

---

## 1. Introduction and goals

### What i360إ is

i360إ («الموسوعة الإسلامية») is an Arabic Sunni Islamic knowledge app. It collects apps, websites and books for the core Islamic sciences and arranges them by science, in one right-to-left interface. It curates existing works rather than writing content of its own, aligned with the Sunni tradition of the Ash'ari, Maturidi, and Hadith scholars, as taught at Al-Azhar, al-Qarawiyyin and al-Zaytuna.

- **The science list:** every resource under its science, opened in the browser overlay on phones or a new tab on desktop (§6).
- **Search:** Arabic as typed, other languages translated into Arabic first, and `chapter.verse` opening that verse's exegesis.
- **Pages inside the app:** Daily Reflection (a verse, a hadith, prayer times, the Hijri date, a date converter, the year's events), the Reader (our own books and our copies of indexed books), the CSE (full-text search over the linked books), and the quran page (tanzil's Navigator with «تفسير») (§5).
- **One codebase** for the web and the Android (Google Play, Huawei AppGallery) and iOS apps, which take updates over the air (§6).

### Quality goals

| Priority | Goal | What it means here |
|---|---|---|
| 1 | Works on weak networks | Every request has a time limit and retries; a saved copy covers a Baserow outage; a slow connection never rolls back a working update |
| 2 | Consistency | Every instance of a thing comes from one source — one builder per component, one theme, one module per job — so the app and its pages never drift apart |
| 3 | Readable and accessible in Arabic | Right-to-left throughout, Amiri at reading sizes, the visitor's choice of numerals and theme, screen-reader labels, nothing tappable below the smallest text size |
| 4 | Private | No analytics or tracking; problem reports only when a user sends one; nothing about a requester is ever logged |
| 5 | Maintainable by one person | Free tiers only, releases from local hooks with checks first, docs generated from the code where possible, every decision recorded once |

### Who it's for

| Who | What they expect |
|---|---|
| Readers (Arabic-speaking Muslims, the general public) | Reliable, well-organised sources in Arabic, on any device |
| The maintainer | A system one person can run, change and release safely, at no running cost |
| Source owners (archive.org, tanzil, AlQuran.cloud, HadeethEnc.com, Dar al-Ifta) | Their content credited, their terms and protections respected |

## 2. Constraints

| Constraint | What it means |
|---|---|
| Free tiers only | No paid service and no server of our own beyond Cloudflare Workers' free plan; the stores' developer fees are the one accepted cost. Every free quota in use: §3 |
| Arabic, right to left | The interface is Arabic and right-to-left; content in other languages is the exception (Daily Reflection's five languages, English books in the Reader) |
| One developer | Every process can be run, checked and released by one person: releases from local hooks ([ADR 0008](adr/0008-releases-from-local-hooks.md)) |
| Platforms | The minimum native versions and browsers: §7, Platforms |
| Content from elsewhere | The resources and books live on other sites (archive.org, Wikipedia, tanzil …), listed in Baserow; their terms and protections are respected (§5, the quran page) |
| Client only | The app runs in the client, so anything bundled into it is public ([ADR 0011](adr/0011-client-keys-in-the-bundle.md)) |

## 3. Context and scope

### The system at a glance

The system and everything outside it (C4 level 1). Its containers: §5.

```mermaid
flowchart LR
  subgraph ways_in["Ways in"]
    web["Web browser"]
    gp["Android: Google Play"]
    hw["Android: Huawei AppGallery"]
    ios["iPhone: App Store"]
  end

  subgraph firebase["Firebase Hosting"]
    app["App site (APP_ORIGIN)<br/>the app + /day /md /cse"]
    fwd["Forwarders<br/>(SITE_FORWARDERS, TOOL_FORWARDERS)"]
  end

  subgraph cloudflare["Cloudflare Workers"]
    theme["theme<br/>(THEME_ORIGIN)"]
    hijri["dar-hijri"]
    lib["lib<br/>(LIB)"]
    quran["quran<br/>(QURAN_ORIGIN)"]
  end

  subgraph outside["Outside services"]
    darifta["Dar al-Ifta"]
    tanzil["tanzil.net<br/>(TANZIL_ORIGIN)"]
    translator["MS Translator"]
    pse["Google PSE<br/>(cold-start fallback)"]
    bot["Botpress"]
    archive["archive.org"]
    dayapis["AlQuran.cloud · HadeethEnc.com · Open-Meteo"]
  end

  baserow[("Baserow<br/>i360dbs · i360dbc · i360dbq")]
  otakit["OtaKit<br/>(OTA bundles)"]

  subgraph actions["GitHub Actions (scheduled)"]
    cseidx["CSE index"]
    fonts["Check fonts"]
    health["Health check"]
  end

  web --> app
  gp --> app
  hw --> app
  ios --> app
  fwd -- "301" --> app
  otakit -- "bundle" --> gp
  otakit -- "bundle" --> hw
  otakit -- "bundle" --> ios

  app --> baserow
  app --> translator
  app --> theme
  app -. "fallback" .-> pse
  app -- "opens" --> bot
  app -- "opens" --> quran
  app -- "/md /cse" --> lib
  app -- "/day" --> hijri
  app -- "/day" --> dayapis
  app -- "/md scan button" --> archive

  hijri --> darifta
  quran -- "service binding" --> lib
  quran -- "everything else" --> tanzil

  cseidx --> baserow
  cseidx --> archive
  cseidx -- "publishes" --> lib
  health -.-> app
  health -.-> theme
  health -.-> hijri
  health -.-> quran
  health -.-> lib
  health -.-> baserow
```

- **One app, four ways in.** One codebase is the web app and, through Capacitor, the Android (Google Play and Huawei AppGallery) and iOS apps. The installed apps carry the web bundle and take newer bundles over the air from OtaKit (§6).
- **One site.** The app and the three pages inside it (Daily Reflection `/day`, the Reader `/md`, the CSE `/cse`) are served from one Firebase Hosting site and share their saved settings (theme, numerals) ([ADR 0031](adr/0031-one-site-for-app-and-pages.md)). Its address is `APP_ORIGIN` in `hub/src/sites.js` ([ADR 0044](adr/0044-app-address-i36o.md)); the site and project are named in `firebase.json` and `.firebaserc`.
- **Forwarders.** Every earlier address forwards with a 301, keeping the path and query: the whole-site forwarders (`SITE_FORWARDERS`) to the same path on the app's site, each tool forwarder (`TOOL_FORWARDERS`) to its page, and old book paths (`OLD_BOOK_PATHS`) to `lib`. All are in `hub/src/sites.js` and `hub/firebase.json`, deployed apart from the app (CONTRIBUTING.md).
- **Workers**, each with its own config in `hub/`:
  - `theme` (`theme/wrangler.jsonc`) — files only: the shared stylesheet, the theme loader, the fonts (§8).
  - `dar-hijri` (`hijri/wrangler.jsonc`) — the Hijri date (§5).
  - `lib` (`indexer/wrangler.jsonc`) — files only: the CSE's index, our books, the Quran data (§5). ([ADR 0028](adr/0028-lib-on-cloudflare-workers.md))
  - `quran` (`quran/wrangler.jsonc`) — tanzil's Quran Navigator from our own address, with the «تفسير» page (§5).
- **Shared quotas.** The app's site and the forwarders share one Firebase project's free quota: going over takes every site of that project offline until the next month. The Workers share the Cloudflare account's free limits on daily requests and CPU time per request. Sized in 2026-11 for about 600 users (some 150 per platform): far below Cloudflare's 100,000 Worker requests a day, account-wide (a quran-page visit makes about 10–12), and Firebase's 10 GB a month of transfer (web users only: phones carry the bundle and take updates from OtaKit). The limit that can bind is on the development side, Codespaces' monthly hours. Revisit at about ten times the users.
- **Search.** The app's search box opens the address template in Baserow's `CustomSearch` field (today the CSE); `VITE_PSE_CX` builds a Google PSE address only as a cold-start fallback (`src/components/SearchBar.tsx`).

#### Sites and addresses

| Address (constant in `hub/src/sites.js`) | What | Source |
|---|---|---|
| `APP_ORIGIN` | the app; `/day/`, `/md/`, `/cse/` inside it | `src/`; the hub build writes `public/day\|md\|cse/` |
| `QURAN_ORIGIN` + `/i360/` | the quran page | `hub/src/quran.src.html` → `hub/quran/site/i360/` (the `quran` Worker) |
| `SITE_FORWARDERS`, `TOOL_FORWARDERS` | forwarders only: 301 to the app's site, path and `?…` kept | `hub/forward/404.html` + the redirects in `hub/firebase.json` |
| `THEME_ORIGIN` | the shared theme: `theme.css`, the loader, the fonts, `botpress.css` | `hub/theme/site/` |
| `LIB` | the CSE's data, our own books, the Quran data | §5 |
| the `dar-hijri` Worker | the Hijri date | `hub/hijri/` (its address in `hijri/client.js`, `WORKER`) |

- **Firebase:** the app's site and the forwarders are in one project (`.firebaserc`, `firebase.json`; the forwarders' targets in `hub/.firebaserc` and `hub/firebase.json`, the old address's target in its own project). ⚠️ A site can't move between projects, and a deleted site ID can never be reused — never delete one. The preview channel is on the app's site. Firebase is hosting only (no Auth, FCM or Analytics), so the preview deploy's "Unable to add channel domain to Firebase Auth" warning is harmless.
- `hub/test/sites.test.js` checks `firebase.json` and `.firebaserc` against `sites.js`: every forwarder in both, `/` and `^/(.+)$` going 301 to the right place, old book paths going to `lib`'s `books/`.
- **Outside the repo:** GitHub Pages is served from the orphan branch `pages` (a forwarding page to the app: refresh + `location.replace` + canonical; `.nojekyll`), committed and pushed through the same hooks as `vite` (a worktree: the shims run the main worktree's `scripts/`, §7), so its commit messages follow CONTRIBUTING.md too; its address follows the repo's name, and GitHub doesn't forward Pages addresses. A short Cloudflare Pages address forwards with a 302 (`_redirects`), kept 302 so it stays free to repoint.
- **The repo's settings:** default branch `vite` (the one permanent branch; `MS5` holds the AppGyver archive); secret scanning with push protection; private vulnerability reporting (with a daily limit; [SECURITY.md](SECURITY.md)); Dependabot alerts; CodeQL default setup for JavaScript/TypeScript, GitHub Actions and Ruby (Java/Kotlin and Swift off: they can't autobuild a Capacitor project). Never create a repo named after an earlier name of this one: GitHub forwards the old name only while it's free. The repo's secrets are those the scheduled workflows need.

## 4. Solution strategy

- **A client-only app over a curated table:** the app reads its sciences, settings and exegesis index from Baserow and opens resources where they live (§6; [ADR 0018](adr/0018-resources-open-outside-the-app.md)).
- **One codebase, four ways in:** Capacitor wraps the web app for the stores, and OTA bundles keep phones current between store releases (§6; [ADR 0019](adr/0019-runtime-version-from-package-json.md), [ADR 0022](adr/0022-readiness-after-data-load.md)).
- **One site for the app and its pages,** so they share their settings (§3; [ADR 0031](adr/0031-one-site-for-app-and-pages.md)).
- **Shared modules and one builder per piece** in `hub/`, used by the app and every page (§5, §8; [ADR 0036](adr/0036-hub-inside-app-repo.md), [ADR 0060](adr/0060-one-builder-per-shared-piece.md)).
- **Small Workers for what a static site can't do:** the live theme, the Hijri date, the library's files, tanzil from our address (§5; [ADR 0032](adr/0032-one-live-theme-site.md), [ADR 0021](adr/0021-hijri-date-from-dar-al-ifta.md), [ADR 0028](adr/0028-lib-on-cloudflare-workers.md), [ADR 0059](adr/0059-tanzil-from-our-address.md)).
- **Search built ahead of time:** a trigram index over the linked books, rebuilt by a scheduled workflow (§5; [ADR 0026](adr/0026-cse-trigram-index-ahead-of-time.md)).
- **Releases from local hooks, decided by what users would receive:** checks stop the push, one question releases what differs (§7; [ADR 0038](adr/0038-one-release-question.md), [ADR 0071](adr/0071-fingerprints-decide-releases.md)).

## 5. Building block view

```mermaid
flowchart TB
  reader(["Reader<br/>(web or installed app)"])
  dev(["Maintainer"])

  subgraph i360["i360إ"]
    app["App<br/>React + TypeScript (Vite);<br/>Capacitor shell on phones"]
    own["Own pages /day /md /cse<br/>static HTML built by the hub"]
    qpage["quran page<br/>static HTML on the quran Worker"]
    theme["theme Worker<br/>theme.css, loader, fonts"]
    hijri["dar-hijri Worker<br/>Hijri date, KV state"]
    lib["lib Worker<br/>index, books, Quran data (static)"]
    quran["quran Worker<br/>tanzil from our address"]
    idx["CSE indexer<br/>Node, GitHub Actions schedule"]
    hooks["git hooks<br/>build, check, release"]
  end

  baserow[("Baserow")]
  otakit["OtaKit"]
  hosting["Firebase Hosting"]

  reader --> app
  app --> own
  app -- "opens" --> qpage
  app --> baserow
  app --> theme
  own --> lib
  own --> hijri
  own --> theme
  qpage --> quran
  quran -- "service binding" --> lib
  idx --> baserow
  idx -- "publishes" --> lib
  dev --> hooks
  hooks -- "web" --> hosting
  hooks -- "phones" --> otakit
  hooks -- "Workers" --> theme
  hosting -- "serves" --> app
  otakit -- "bundles" --> app
```

The containers and how they talk (C4 level 2). The system with everything outside it: §3.

### The repo

| Folder | Holds |
|---|---|
| `src/` | the app (React + TypeScript), its tests beside the code (`*.test.ts`) |
| `public/` | the app's static files; `day/`, `md/`, `cse/` are the hub pages as built — never edited by hand |
| `hub/` | the pages' sources, the shared theme, the Workers, the CSE indexer, our own books (`library/books/`); its own `package.json` ([ADR 0036](adr/0036-hub-inside-app-repo.md)) |
| `android/`, `ios/` | the native apps (Capacitor), each with its own Fastlane; `ios/App/ci_scripts/` for Xcode Cloud |
| `brand/` | the logo's masters (SVG), which every icon is drawn from (§7, Icons and splash screens) |
| `scripts/` | the git hooks, release helpers and the icon drawing |
| `.github/workflows/` | the three scheduled workflows (§8, §5) |

- **The app bundles some hub files.** Shared modules in `hub/src/` are imported by the app through the aliases in `tsconfig.app.json`'s `paths` (the one place import names are written; `vite.config.ts` reads them). So a change in `hub/` can change the app; neither the release decision (§7) nor the comparison runner keeps a list of them: both compare what is built.
- **Shared modules (`hub/src/`)**, each the one copy of its job:

| Module | Job | Used by |
|---|---|---|
| `net.js` | requests with a time limit and the one retry rule (`fetchWithTimeout`, `fetchJson`, `retrying`; `DEFAULT_TIMEOUT_MS`) | app, pages, Workers, indexer |
| `storage.js` | device settings as JSON (`createStore`); `MD_READER_KEY`, `APP_KEYS` | app, pages, theme loader |
| `dates.js` | every displayed date (`numericDate` and the long forms) ([ADR 0058](adr/0058-dates-through-dates-module.md)) | app, Daily Reflection, CSE |
| `digits.js` | the digit converter (`writeNumerals`, `toWestern`) | theme loader, book format, Hijri Worker |
| `sites.js` | every i360 address | app, pages, indexer, build |
| `platform.js` | `detectOS`, `isDesktop`, `openNewTab` (tells a blocked pop-up apart; clears `window.opener` — not `'noopener'`, which would hide a block) | app, quran page, Reader |
| `exegesis.js` | the exegesis lookup (`findExegesisUrl`) | app, quran page, indexer |
| `icons.js` | each icon's meaning (`ICON_SEMANTICS`) | app, pages |
| `components.js` | the shared components' markup | pages; the app's React twins |
| `locales.js` | every page's words, and the app's | app, pages |
| `hash.js`, `quran-format.js`, `frame.js` | text fingerprints; the Quran data format; once-per-frame work | Reader, CSE, indexer; indexer, CSE, quran Worker; pages |
| `menu.js`, `toolbar.js`, `switch.js`, `states.js`, `timing.js` | a button's pop-up menu; a toolbar that folds by measurement; the two-way switch; what a page waiting for its data shows; the brief times things stay on screen | app, pages |
| `prayer.js`, `sky.js` | Daily Reflection's calculations, without a page: prayer times and the next one, the date converter; the sun, the moon and the qibla's signs | Daily Reflection |
| `book-format.js`, `search-core.js`, `cse-index.js`, `cse-view.js`, `lib-copy.js` | the book format (§8), the search rules, the index format, the CSE's display (and the Reader's citation), our copies on `lib` | Reader, CSE, indexer |
| `page-chrome.css`, `page-chrome.js` | every toolbar, the shared components' look, the safe areas; the page helpers | app, pages |

- **The network and device storage only through `net.js` and `storage.js`** in browser code — the pages, the theme site's scripts, the Hijri client and the app (`@i360/net`, `@i360/storage`): ESLint stops every other route, as a global, as `window.…` / `globalThis.…` / `self.…`, or as a property of any object (the lists, once for both configs: `NET_APIS`, `STORE_APIS`, `BY_HELPER_PROPERTIES` in `hub/eslint.config.js`). Excepted: each helper for what it owns (its block in that config), `early.js` (storage; it runs before any module), the Hijri client (`fetch`, which it hands to `net.js`) and the app's tests. A first use of a route no helper owns yet goes into its helper, which that config then excepts.

#### The app's build and tooling

- **Stack:** React + TypeScript, Vite, Tailwind (right-to-left), Capacitor (Android, iOS, Huawei), Baserow (data), Firebase (hosting), OtaKit (OTA), Fastlane (stores); development in GitHub Codespaces. Every version is pinned in `package.json` (Capacitor's core, Android, iOS and CLI pinned exactly alike; Vitest pinned) and `hub/package.json`; Node at `engines`, matching every runtime (`@types/node`). The dependency lines: stay on the newest maintained line, move up deliberately one planned sprint at a time, take a release only after about two weeks. ([ADR 0039](adr/0039-dependency-lines.md))
- **Three tsconfig files, solution-style:** `tsconfig.json` is a pure solution root (`"files": []` + `references`); `tsconfig.app.json` owns `src/`; `tsconfig.node.json` (non-composite, `noEmit`) owns `vite.config.ts` and `capacitor.config.ts`. Build: `tsc -b && vite build`, checking both. Both build-info files go to `node_modules/.tmp/` (a stray emitted `capacitor.config.js` would override the `.ts`). Keep `references`: the editor maps files to projects through them. ⚠️ CLI-clean isn't editor-clean: confirm coverage with `--listFiles`, not an exit code. Strict options beyond `strict`: `noUnusedLocals` / `Parameters`, `noFallthroughCasesInSwitch`, `noImplicitReturns`, `noUncheckedIndexedAccess`.
- **Lint:** ESLint flat config (`eslint.config.js`) over the app's own code, the configs and `scripts/` (the hub has its own): the Vite React template's rules, type-aware `no-floating-promises` / `no-misused-promises` (JSX attributes exempt), React's full recommended hooks rules (the React Compiler itself isn't used). Kept at zero problems. A rejection that can happen gets `.catch`; `void` only where it can't.
- **Tests:** Vitest, `src/**/*.test.ts` beside the code they test, in plain Node; run by the push hook (§7).
- **Quiet builds:** `vite.config.ts` logs only warnings during a build (the dev server keeps its address lines) — set there, not in `package.json`, which is native-relevant.
- **Build plugins** (`vite.config.ts`): the security policy (§6), the shared theme (`early.js` built inline, the loader bundled, the Support link read from Baserow at build), the aliases from `tsconfig.app.json`'s `paths`.
- ⚠️ **Never write a literal head or body tag inside an `index.html` comment:** Vite and the plugins insert their scripts at the first one.
- **Colours in the app:** the config's colours replace Tailwind's own palette, so only the theme's exist; the brand colours are its variables with the light value as fallback (`tailwind.config.ts`); use the `brand-*` classes, never an inline colour. `color` is set on `html, body` only — a universal `* { color }` once stopped icons from inheriting their parent's colour.
- **Layout rules:** no layout tied to screen widths — everything measured or decided by the space there is, sizes in `rem` ([ADR 0016](adr/0016-layout-by-measurement.md)); the order of controls follows the usual standard. ⚠️ The search bar and bottom bar stay in normal flow, never `position: fixed` ([ADR 0003](adr/0003-bars-in-normal-flow.md)).
- **iOS safe area:** `viewport-fit=cover` + `env(safe-area-inset-*)` (Capacitor's iOS view is edge to edge); after a layout fix in one full-screen view, check the others.
- **Accessibility:** dialogs with `role="dialog"`, `aria-modal`, labels, focus trap and Escape; a dynamic `aria-label` follows a state-changing icon; a hidden `role="status"` announcer for flashes — deliberately different from the crash screen's live region on visible text; `opacity: 0` still reads, so `aria-hidden`; one keyboard focus ring (a gap in the page colour, then the focus colour, as a box-shadow — outlines ignore rounded corners in some WebViews; a transparent outline stays under it, which forced colours, dropping shadows, paint); a forced-colours block in `page-chrome.css` draws what only a background shows (a switch, a chosen tab, row or option). `robots.txt` and `llms.txt` are real files in `public/` (the single-page rewrite would serve `index.html` otherwise).
- **Hosting headers** (`firebase.json`): `no-cache` + `nosniff` / `SAMEORIGIN` / `strict-origin-when-cross-origin` on everything, then (last rule wins) the hashed `/assets/*.js|css` cached a year, immutable; the same for the pages in `public/day|md|cse/`.
- **Device storage** holds JSON only (§6) ([ADR 0054](adr/0054-device-storage-json-only.md)); the app's keys are `APP_KEYS` (`hub/src/storage.js`), never renamed — devices hold them.

#### The hub build (`hub/scripts/build.js`)

- **esbuild** bundles each page's script (`src/<page>/main.js`) with everything it imports — the shared files, the theme loader, `marked`, `adhan`, the city table (only the fields the page uses) — into **one inline script** (licence notices kept at its top; comments left out — they stay in `src/`). Each page then has two inline scripts: the theme's early script and the bundle. ([ADR 0047](adr/0047-pages-one-html-inline-scripts.md)) The browsers it builds for: `hub/build-targets.json`, shared with the app's build. ([ADR 0049](adr/0049-shared-build-targets.md))
- **Every page has a hash-based policy:** only its own inline scripts run; fonts and `theme.css` only from the theme site; `connect-src` per page (§5).
- Daily Reflection's Tailwind CSS (config `src/day.tailwind.js`; content = its HTML and scripts) is filled in after its own `<style>`.
- **The build stops** if a placeholder is missing, doubled or left over, a `<script src>` or Google Fonts appear, an inline script doesn't parse (`check-inline-scripts.js`; the committed pages are checked by `test/pages-parse.test.js`), or the Lucide credit is missing.
- **It also writes** `hub/COMPONENTS.md` and the catalogue (§8), and the decision records' index (`docs/adr/README.md`, `hub/scripts/list-adrs.js`).
- **Code layout:** every `.js` in `hub/` is an ES module (`"type": "module"`) ([ADR 0046](adr/0046-plain-js-es-modules.md)), Node at the version in `hub/package.json`'s `engines`. ESLint (`hub/eslint.config.js`, first in the hub's tests) bans the confusing browser globals (`no-restricted-globals`): write `window.…` when the browser's own is meant — a missing import can otherwise hide behind a global. Nothing in a part of the Reader reads another part's values at load time except `state.js`; variables other parts change go through a function (an imported variable is read-only). What stays per page: how it picks its language (the Reader by the book's direction, Daily Reflection by the visitor's choice); the Reader's toolbar levels and Daily Reflection's column fit (only `oncePerFrame` shared).
- **Pinned on purpose:** a tool that looks for optional packages walks up parent folders (Tailwind's CLI once took the app's `autoprefixer`), so the hub declares and pins everything its build uses in its own `package.json`; `wrangler` is pinned in exactly one place, the `publish-*` scripts there.
- **The science menus** of the app and the CSE share one component (§8), the browser's own `<details>` ([ADR 0065](adr/0065-accordion-native-details.md)), each keeping its own data and behaviour; their grouping order agrees (checked against the live table). The CSE sorts intermediates by intermediate ID and its no-intermediate block by minor ID; that can only drift if Baserow IDs are ever entered out of order.

### The pages inside the app

Each page is built by the hub build from `hub/src/<page>.src.html` and `hub/src/<page>/`, into the app's `public/<page>/index.html`, and reaches users with the app's web and OTA release. Inside the installed app each shows a ✕ back to the app.

#### Daily Reflection «التأمل اليومي» (`/day`)

A Quran verse with its tafsir, a hadith, prayer times for a city, the qibla, a date converter and the coming year's Islamic events, with the Hijri date, in five languages (Arabic, English, Turkish, Indonesian, Urdu). Source: `hub/src/day.src.html` + `hub/src/day/main.js` (its settings in `CONFIG`); Tailwind with `hub/src/day.tailwind.js`, which offers only the theme's scales and colours.

- **Look:** the frame colour behind the cards, cards in the page colour; each card in its theme colour — the Quran green, hadith, prayer (the qibla too), events and the converter's teal (`--i360-hadith`, `--i360-prayer`, `--i360-event`, `--i360-converter` and their backgrounds). Cards, inner boxes, the language list, city results, the madhab switch and the small buttons are the shared components (§8). No width breakpoints: everything is measured or follows the room there is.
- **Layout:** two columns where two of at least half the content width fit — the verse and the hadith on one side, the date converter above prayer times on the other — then the qibla and the events across both underneath; never more than two (`--two-at-most`); one column elsewhere (verse, hadith, converter, prayer times, qibla, events). The prayer times show six in a row wherever every box fits, else three (`Cols.fitPrayers()`).
- **Cards end alike** (`cardFooter`, §8): under one line, in the card's colour, what the text is cited as, the work it comes from and its source; an empty row hides itself. ([ADR 0067](adr/0067-card-footer-builder.md))
- **Verse and hadith:** from AlQuran.cloud and HadeethEnc.com ([ADR 0068](adr/0068-verse-source-alquran-cloud.md)) through `fetchJson` (§5) with the shared time limit and one retry; the editions per language in `CONFIG.EDITIONS`, named by translator (`CONFIG.EDITION_NAMES` where the API's own name isn't the translator's); the verse's source line links to the verse's own page there (`CONFIG.API.Q_PAGE`). A non-Arabic hadith's Arabic reference is fetched in the background with its own shorter limit and no retry, so it never delays the hadith.
- **Hijri date** (§5): the calculated date shows at once, then the Worker's, with its label from `calc.js`; the provisional state shows the `provisional` icon. While it isn't Dar al-Ifta's settled date, the page asks again: when the network returns, on coming to the front, and every half hour; a calculated answer never replaces the Worker's. The page saves no Hijri date. At the top, on one line: the Hijri date, the weekday and the Gregorian date, both dates of the device's one day, the label under them. The events, a list, are projected with the shared calculator, shifted by the offset measured from the Worker's date.
- **Prayer times and city:** calculated on the device with `adhan` (`hub/src/prayer.js`: Adhan's night rule beyond 48°, south as north; Isha 30 minutes later in Ramadan in Saudi Arabia, and the 45° rule where a day's times have no right order, [ADR 0040](adr/0040-prayer-times-on-device.md); the next prayer chosen by moment, so one after midnight counts), for today in the city's own time zone, shown in that zone. The city is the device time zone's main city (the built table `hub/src/day-cities.json`, made by `hub/scripts/day-cities.js`; old zone names resolved), else Makkah (`MAKKAH`). A city picked by name — Open-Meteo's geocoding, asked only from the picker once typing pauses (`CONFIG.CITY_SEARCH_DEBOUNCE_MS`), with Arabic and Urdu letter variants sent together and the results sorted by population — is kept on the device until another is picked or «المنطقة الزمنية للجهاز» is chosen. The method follows the city's country (`METHOD_BY_COUNTRY`: Adhan's own methods only, no tuned settings; every other country Muslim World League); the madhab switch (§8) chooses Shafi'i (الجمهور, the default) or Hanafi. No GPS. ([ADR 0040](adr/0040-prayer-times-on-device.md))
- **Qibla:** no compass and no GPS — the prayer card's city (changed only from there: the card's footer names the city, with a note that opens that card's city search), its direction from true north by Adhan's `Qibla`, on a dial (north up, never mirrored) beside the words (above them where they don't fit). By day: what to face — the sun, or your shadow in front of you — and how far to turn; by night the North Star or the Southern Cross by the city's hemisphere, with how to find it (nearer the equator than `Qibla.LOW_STAR_LATITUDE`, a note that it sits low), and the moon when it is at least `Qibla.MOON_MIN_ALTITUDE` up and `Qibla.MOON_MIN_LIT` lit. Redrawn with the prayer times (every 30 s). «طرق تقريبية», collapsed: the rough sun directions and the watch trick for the city's hemisphere, with their limits (between the tropics; standard time). Where the sun and the moon are: `hub/src/sky.js` (short standard formulas, no library; tested against Wolfram|Alpha).
- **Credits and privacy:** a footer in all five languages credits the city data (Open-Meteo · GeoNames) and the prayer-time and qibla calculation (Adhan); the privacy text says prayer times and the qibla are calculated on the device and only a typed city name goes to Open-Meteo.
- **Events:** every event of the coming 12 months, in date order, under a note that the Islamic day runs from sunset to sunset (its source link `CONFIG.DAY_NOTE_SOURCE`); with them the two moments the sun stands over the Kaaba (late May, mid-July: noon at Makkah on the day the sun passes nearest overhead, `Sky.kaabaMoments`), at the city's time to the minute, only where the sun is up then. Under each date, the time left in months and days (`timeLeft`, `dates.js`), except on the day itself. This page holds the one list of events (the support site links here).
- **Date converter:** Gregorian → Hijri or back, one direction at a time, starting from today (a page left open follows the new day until the date is changed by hand); the swap button carries the result over as the new input; day and month lists (the usual length of the month where the year can't be a real one) and a year box (any digit set); Arabic Gregorian months also show the Levantine name (`CONFIG.CONV_SECOND_MONTHS`); a calendar button where the browser can open its own date picker. The answer: the long date with its weekday and calendar mark, the numeric date under it, then the calculation's label and the note that the date may differ by a day or two. Calculated with `HijriCalc.fromCivil` / `toCivil`, shifted like the events.
- **Dates and numerals:** every date through `dates.js` (§5); the shared numerals apply to every number on the page, also text drawn later.
- **Inside the app:** the ✕ shows only when Capacitor's bridge is present and returns to `/index.html`; theme and numerals are shared with the app (same site, same storage).

#### The Reader «القارئ» (`/md`)

Reads books in the [book format](#book-format) as A4-style pages, in Arabic or English, on desktop and phone; it also runs from a file on the device. Source: `hub/src/reader.src.html` + `hub/src/reader/` (in parts; `main.js` wires them in their original order — listener order matters), with the shared `book-format.js`, `search-core.js` and `lib-copy.js`; `marked` built in. Its settings in `hub/src/reader/constants.js`.

- **What it opens:** «فتح ملف» opens any file from the device as it is. ⚠️ `?file=` opens only the i360 library, everywhere: our own books wherever a link names them (`lib`'s `books/`, `books/<name>` beside the page, and the old book addresses in `OLD_BOOK_PATHS` — a plain file name only, no folders, no `..`; `LibCopy.ownBook()`), and links in the CSE's catalog, opened as our page-split copy from `lib`. Anything else is refused without being fetched ([ADR 0041](adr/0041-reader-opens-only-the-library.md)); `lib` unreachable is reported as such. A missing file, no connection, an empty file and an unreadable encoding each have their own notice, and an answer that arrives after another book was opened is dropped. The opened text is never stored on the device.
- **Our copies** (`LibCopy`): a catalog link is looked up in `lib`'s catalog; each page becomes `[ص X]` / `[ج N ص X]` (or `[ص -]`), OCR text escaped so nothing in it becomes Markdown; text chunks download `PARALLEL` at a time and are split into pages as they arrive. «الصفحة الأصلية» (our copies of archive.org books only) opens the scan of the current page in archive.org's one-page mode — the book's name goes into that address only when the catalog lists several books of the item.
- **Integrity banner:** gaps in the printed numbering per volume, each `[ص ?]`, load errors (never a sample), a refused link, `lib` unreachable.
- **Display:** direction from the share of Arabic vs Latin letters; each paragraph sets its own (`dir=auto`), lists and quotes from their first letter; the toggle forces one. The interface language follows the direction (Arabic for RTL, English for LTR), the toolbar mirroring with it. Justified text, but a line ending at a printed line break isn't stretched; headings, cells and mind-map boxes aligned to their start. Pages up to the content width, following the browser's text size. Quran quotations in Amiri Quran. Shared theme, numerals and components (§8); print gives one book page per sheet.
- **Toolbar:** ⋮ · theme · numerals | connection · «فتح ملف» … text size | zoom | ‹ page › | copy link · bookmark | «الصفحة الأصلية» · reading mode … search · contents · «القارئ» · ✕. It folds by measurement (`fittingToolbar`), level by level, as listed in `READER_FOLD` (`hub/src/reader/fold.js`, tested against the HTML); ⋮, theme, numerals, the page arrows and number, contents and ✕ never fold. The arrows keep their physical places: in an RTL book the left arrow is next; the keyboard and a screen reader meet them in the language's order.
- **Connection icon:** asks `lib` itself (a small no-cache request) when the page opens, when it comes back to the front, every `CONNECTION_CHECK_MS` while visible, on the browser's online event and when a download fails; the offline event turns it red at once. ⚠️ Android's WebView never changes `navigator.onLine` without the `ACCESS_NETWORK_STATE` permission, and Wi-Fi without internet reads as online — so never rely on it. ([ADR 0043](adr/0043-connection-checked-against-lib.md))
- **Building a big book:** every page exists at once as an empty sheet; each is filled in time slices (`BUILD_SLICE_MS`, a free frame after each), starting at the landing page and moving outward in blocks of `BUILD_BLOCK`, whatever is on screen jumping the queue; building pauses while a finger or button is down and for `INPUT_PAUSE_MS` after. The view never moves on its own (the browser's scroll anchoring where it has it, else the page puts it back). Only pages near the screen are left to the browser (`content-visibility: auto`); far ones are skipped. ([ADR 0042](adr/0042-big-books-built-in-slices.md)) A progress row under the toolbar shows the download, then the preparation. Search waits for the whole book.
- **Page counter:** the printed page, «of» the last printed number in its volume, and the file position; typing `45`, `2:45` or `(12)`, in any digits, jumps there, or to the nearest page with a notice that the number isn't printed. Multi-volume books get a volume menu.
- **Zoom and text size:** zoom by CSS `zoom` between `ZOOM_MIN` and `ZOOM_MAX`, fit width / fit page; text size in the steps of `TEXT_SCALES`, apart from zoom. The page keeps its place through both.
- **Contents and bookmarks:** the book's headings with their printed pages; bookmarks by printed page (they survive a re-export), with the page's place in the file to tell repeated numbers apart; one the device can't save says so.
- **Search:** the shared rules (`search-core.js`) — diacritics, tatweel and Quranic marks ignored, letter variants folded, the three digit sets equal; whole-word and exact-diacritics options; results list (first `SEARCH_LIST_MAX`, counted to `SEARCH_MAX_MATCHES`), each snippet's marked part keeping the marks on its last letter (as in the CSE's results); highlights never change the page's text.
- **Storage and links:** on the device, through `createStore`: text size, search options, the reading position per book (up to `POSITIONS_MAX`) and bookmarks. A local file is known by its name and a fingerprint of its opening text; a linked book by its own address. `#p=45`, `#p=2:45` or `#n=12` (its place in the file, for a page with no printed number or one its volume prints twice) open a book opened by link at a page; the address follows the reading (`SAVE_DEBOUNCE_MS` after scrolling stops) and a link beats the saved place; an address naming a page the book lacks gives way to the page shown. ([ADR 0057](adr/0057-missing-page-gives-way.md))
- **Copy link** builds the public link from `MdReader` (saved by the app as `MD_READER_KEY`), used only if it is an `https:` prefix ending in `file=`; without one, on the web the page's own address, and inside the app the button hides — the app's internal address is never copied.
- **Copy citation** («نسخ التوثيق», in ⋮ whenever a book is open): the book's name and the current page as the CSE names them (`citationText` in `cse-view.js`) — our copy's catalog name, else the book's first main heading, else its file name; the page as a CSE result's label — in the interface's language and the reader's numerals, then copy link's public link on a new line when the book has one.
- **Policy:** only its two inline scripts run (by hash); `connect-src` the theme site and `lib` only.

#### The CSE «البحث في i360إ» (`/cse`)

A full-text search engine over the books and pages linked in `i360dbs` (`LINK_FIELDS` in `hub/indexer/inventory.js`), its results grouped by science as in the app. "Google PSE" always means the app's Google search fallback (§3), never this. Source: `hub/src/cse.src.html` + `hub/src/cse/main.js`, with the shared `search-core.js`, `cse-index.js` (the index format, query and grouping — the indexer and the page can't disagree) and `cse-view.js` (names, page labels, links, groups, the science filter, verse results, the address); the verses with `quran-format.js` and `exegesis.js`.

- **Searching:** the box, «بحث», and the options «مطابقة التشكيل» / «كلمة كاملة». A query needs at least `MIN_QUERY` normalized characters ([ADR 0026](adr/0026-cse-trigram-index-ahead-of-time.md)); its trigrams (at most `MAX_QUERY_TRIGRAMS`, spread across it) → their shards → pages having all → each confirmed with `search-core.js`, `CONFIRM_BATCH` at a time, text chunks shared within a search. A new searcher per search. Beside the options, a chip opens the science filter.
- **The science filter:** the top-level sciences the catalog's sources are used by, each with its icon, ticked in a list under the options row (hung from the row's start, so it stays on a phone's screen) — at most 10 rows before they scroll, fewer on a short screen, «الكل» above and the buttons below staying put; «الكل» ticked, or a dash when only some are; «موافق» applies the ticks and reruns the search on screen (at least one: «اختر علمًا واحدًا على الأقل»), «إلغاء», a tap outside, Esc or Back keep the applied choice (Back inside the app also takes its usual step back). The chip reads «كل العلوم», the science's name, «علمان», «N علوم» (3–10) or «N علمًا», with the pressed look while it narrows; disabled until the catalog is in. Only the chosen sciences' groups show — it narrows what is shown (results start collapsed, so it saves little work); nothing in them → «لا نتائج في العلوم المختارة» with «ابحث في كل العلوم».
- **Verse results:** with the Quran's science (`ScienceMajorId` 1) chosen, or all of them: tanzil's «simple» text from `lib` (the Quran data, below), read once per visit — its file is cached a year — each verse searched as a page with the books' rules and both options. They show inside the Quran's science, as its first source «المصحف», laid out as the books' rows: the first 3, then «المزيد» (20 at a time); the science shows even when only verses matched, collapsed like the rest, and each verse counts as one result in its count (the summary line counts the books' pages); a verse reads «سورة البقرة (2:255)» (`quran-format.js`: the names and verse counts, from quran-meta). A verse opens its exegesis as the app's search bar and the quran page find it (`exegesis.js`), as an outside result does; the index is the app's saved copy (`APP_KEYS.cacheQuran`), else `lib`'s, read as soon as verses show (a later tap couldn't open a new tab on the web); a verse with no row stays as text. The books' results show as soon as they are found and the verses join them when their data arrives; if it doesn't, a line above the results says so, with a retry, and «لا نتائج» is said only once both were searched.
- **Results start collapsed:** every science found shows at once, closed, with an approximate count from the index alone; a group is checked only when opened — then its count becomes exact and its results come 20 at a time with «المزيد». ([ADR 0045](adr/0045-cse-results-collapsed.md)) A science that is the only one opens by itself, as does a lone sub-group inside an opened science; an opened group with no real match says «لا توجد نتائج مطابقة». One button beside the counts: «توسيع الكل» while any group is closed, «طي الكل» once all are open — its icon and label follow groups opened or closed by hand too.
- **Groups as in the app:** `ScienceMajor_Ar` → `ScienceIntermediate_Ar` → source, Arabic names only, in the app's order (IDs `Number()`-coerced); rows without an intermediate directly under their major; the science icons from the catalog (§5). One disclosure row per group (§8).
- **A result:** the source as «item title» \ «file name» (the file name only when the item has several files in Baserow), then each page: its label («ص 804», «ج 2 ص 804», «ص (804)» for a position; none for a one-page source), «مواضع: N» when the page has several matches, and a snippet with the match marked.
- **Where a result opens:** archive.org books and our own books in the Reader at that page, our copy (`#p=` printed page or `#n=` position; the scan one tap away there); PDFs at `#page=N`; Wikipedia, Wikisource and other HTML by a text fragment (`#:~:text=`). Inside the app, Reader results open the app's Reader in the same view (relative `/md/index.html`), outside results in the OS browser overlay (fallback: plain navigation); on the web, outside results in a new tab.
- **The address:** `?q=…&exact=1&word=1&s=1,3` (s: the chosen sciences by `ScienceMajorId`; one no longer in the list is dropped, none left is all) reruns the search, so it can be shared; Back and Forward work; each search adds a history step, so the ✕ inside the app goes back past all of them. `?data=<address>` (another data source) only on `localhost` over `http:`.
- **A new build mid-search:** a missing build file (404) rereads `latest.json`; if the build changed, the search reruns quietly (also from «المزيد»).
- **Right-to-left details:** the page scrolls inside a right-to-left area below the header, so the scrollbar sits on the left; the index line's date and the name «i360إ» sit in left-to-right isolates (`BRAND`), so they hold with any digits.
- **Search engines:** the page is indexable; `public/robots.txt` disallows result pages (`/cse/*?`), which also carry `noindex`.
- **Policy:** `connect-src` the theme site, `lib` and `localhost`; all result text set as text, never HTML.

#### The quran page «القرآن الكريم»

tanzil's Quran Navigator (tanzil.net) inside i360إ, with a «تفسير» button that opens the exegesis of the verse being read, from the app's own index (`i360dbq`). The app opens it like any resource, from its `i360dbs` row (the browser overlay on phones, a new tab on desktop) — not as one of `OWN_PAGES`: the reading needs the Worker's address.

- **Reading the verse:** tanzil keeps the verse in its page — the global `curr` (updated on a tap and on a page turn) and its title, `Name [s:a] - …`; its mobile view never writes it into the address. A page can read another page only from the same origin, so **tanzil is served from our own address by the `quran` Worker**, with our page beside it (`readVerse()`, `hub/src/quran/verse.js`: `curr`, else the title).
- ⚠️ **tanzil's two data scripts** (`/php/get-aya.php`, `/php/search.php`) refuse requests from other sites, and that check is never bypassed. ([ADR 0059](adr/0059-tanzil-from-our-address.md)) The Worker never calls them: it answers both itself, from tanzil's own downloads published on `lib`, verbatim with tanzil's notice (§5) — answers checked byte for byte against tanzil's server.
- **The Worker** (`hub/quran/`, `QURAN_ORIGIN`): `/i360/` is the page (a static file, built by the hub build into `hub/quran/site/i360/index.html`); `/i360/health` answers whether the data can be served (else 503); `/i360/exegesis` the exegesis rows; `POST /php/get-aya.php` and `/php/search.php` tanzil's formats, from the published texts (root search answers nothing: no root data is offered); any other method, or another spelling of those two addresses, is refused (405); anything else passes through to tanzil.net unchanged (502 when it can't be reached), a redirect to tanzil pointed back at the Worker. It reads `lib` through a service binding (a Worker can't fetch another `workers.dev` Worker of the same account); the manifest is re-read every `MANIFEST_TTL_MS`, texts kept in memory up to `KEEP` (`hub/quran/worker/data.js`); only finished values are kept between requests. Published by the push hook when `hub/quran/` or a shared file it uses changes (§7); it never triggers an app release.
- **The page** (`hub/src/quran.src.html`, `hub/src/quran/main.js`): the shared toolbar — theme · numerals | «تفسير» … «القرآن الكريم», no ✕ (the overlay has its own); under it tanzil's own banner, linked to tanzil.net, as its credit on every screen, lined up with the Navigator below; then tanzil, opening on تفسير الجلالين. «تفسير» is a `button` with its icon and word; a tap reads the verse, looks it up (`findExegesisUrl`) and opens it — a new tab on desktop, in place on a phone (`isDesktop()`). Its signs by meaning (`BUTTON_ICONS`): no verse readable, no exegesis for it, the tab was blocked. Its words in `locales.js` (`QURAN.ar`, Arabic only).
- **Fallback:** `/i360/health` failing → tanzil's official embed from tanzil.net in the frame (fully working, but another site: unreadable) and «تفسير» off with the `unavailable` sign; the exegesis index failing → the same button state over the Worker's tanzil.
- **Policy:** `connect-src` the theme site and `'self'`; `img-src 'self'`; `frame-src 'self'` and tanzil.net; `noindex` (`hub/scripts/build.js`).

#### The AI assistant (Botpress)

A Botpress bot that answers from a knowledge base of Islamic books. The app only opens it, as any resource: `BotSearch`, or `Huawei_BotSearch` on Huawei (`openResource(…, 'bot')`). `Huawei_BotSearch` opens another bot, not this one.

- **Knowledge base:** website sources kept in Botpress by hand — mostly archive.org `/details/` pages, some covering several books. The book links meant for the bot are `i360dbs`'s `BotKB` and `CustomSearchAIKBlessBotKB` (names from an old scheme; the CSE indexes the same links, §5). Botpress's API adds only documents, not website sources, so they aren't read from Baserow.
- **Its look:** `hub/theme/site/botpress.css` on the theme site. It starts with a relative `@import url("theme.css")`, so the theme's colours and the Amiri fonts come from the same site; served `no-cache` (`hub/theme/site/_headers`, tested). Botpress's Styles field (Webchat → Styles) holds one line, `@import url("<THEME_ORIGIN>/botpress.css");`, so a change is a push: the hook publishes the theme Worker (§7) and the next chat opening picks it up. Every value is a theme name; no screen-size rule, so a phone gets what a desktop gets. **Light or dark as the device**, in the theme's own colours: Botpress draws the chat on its own page, which has no `data-theme` and can't see the app's theme choice, so a reader who picked a theme by the button still gets the device's here ([ADR 0079](adr/0079-bot-follows-the-device.md)). ⚠️ That page follows the device's dark mode, whatever the bot's own Theme mode says, and sets Botpress's variables again on every `.bpReset` part; so ours are set there too, with `!important`, or half of each theme shows. **Readable:** every text and background pair listed in `hub/test/theme.test.js` (read from webchat v3.7) has a contrast of at least 4.5, in light and in dark (WCAG 2.2, 1.4.3); ⚠️ another webchat version in the bot's address needs that list read again. Links are the text colour, underlined.
- **What it sets:** Botpress's colour variables (its primary and grey scales, header, bubbles, buttons, floating button, errors, scrollbar) to theme colours; Amiri, page and text colours; each message's direction by its own content (`unicode-bidi: plaintext`) at the reading line height; the box you type in at the interface line height, right-to-left while empty; headings; lists indented like the Reader's; the bot's bubble in the surface colour with a theme line; tables and code as the Reader's (code always left-to-right); the share page's top bar and sidebar in the toolbar colours.
- **Left to Botpress:** the composer's direction while typing (it follows the text), the message date and delivery mark, bubble corners and text sizes.

### Data

```mermaid
flowchart LR
  baserow[("Baserow<br/>i360dbs · i360dbc · i360dbq")]
  books["hub/library/books/<br/>(our own books)"]
  sources["archive.org · Wikipedia ·<br/>Wikisource · other pages"]
  tz["tanzil.net downloads"]
  idx["CSE index workflow<br/>hub/indexer/build-index.js"]
  lib["lib Worker<br/>latest.json → b/&lt;build&gt;/ · books/ · quran/"]
  reader["Reader (/md)"]
  cse["CSE (/cse)"]
  qw["quran Worker"]
  app["App"]

  baserow -- "links (i360dbs)" --> idx
  baserow -- "exegesis (i360dbq)" --> idx
  books --> idx
  sources --> idx
  tz --> idx
  idx -- "publishes when changed" --> lib
  lib --> reader
  lib --> cse
  lib -- "service binding" --> qw
  baserow --> app
```

- **Baserow, three tables:** `i360dbs` (the sciences and their resources), `i360dbc` (the app's settings, one row: search and bot addresses, `Edition` / `Version` / `Revision`, `MdReader`, `Support` …), `i360dbq` (the Quran exegesis index). Their IDs are in `.env.example`.
- **The CSE indexer** (`hub/indexer/`, run by the CSE index workflow on its schedule and by hand) reads the links in `i360dbs`, downloads each source, splits it into pages exactly as the Reader would (`book-format.js`, `search-core.js`), builds the trigram index and publishes a whole new build to `lib` only when something changed. The live build on `lib` is its cache. ([ADR 0029](adr/0029-live-build-is-the-cache.md))
- **`lib`'s layout:** `latest.json` names the current build; `b/<build>/` holds its catalog, index and page text (cached a year); `books/` our own books; `quran/` the Quran data (below).

#### The CSE indexer (`hub/indexer/`)

- **Sources:** the same links as the inventory — every `i360dbs` row read fresh; a cell may hold several links, one per line, each its own source (one source used by several rows shows under each); links used exactly as stored in Baserow. A link to a whole site (home page, no query) is listed as "website, not indexed" and never requested. A link to `lib`'s `books/` is read from `hub/library/books/`, so an own book can be indexed before it is published.
- **How each type is read** (`extract.js`):

| Type | Read from | Pages |
|---|---|---|
| archive.org djvu text | `_hocr_searchtext.txt.gz` cut by `_hocr_pageindex.json.gz`, printed numbers from `_page_numbers.json` (only with one entry per page); older scans `_djvu.xml`; last resort `_djvu.txt` as one page; downloads fall back to the item's other storage servers | printed numbers where archive.org has them |
| `_ocr.md` / `.md` | as it is (§8) | its page markers |
| searchable PDF | text per page (`pdfjs-dist`, NFKC for Arabic presentation forms); scans without a text layer reported, not indexed | PDF pages |
| Wikipedia / Wikisource | the API's plain-text extract (revision ID as fingerprint); rendered HTML only if a site has none | one |
| a Google-translated Wikipedia link (`*.translate.goog`) | Wikipedia's own Arabic article, found through the source's language links (no Arabic version → not indexed, with that reason); results link to that article ([ADR 0030](adr/0030-translated-links-index-arabic-wikipedia.md)) | one |
| other HTML, plain text | tags, scripts and styles stripped; text as it is | one |

- **The live build is the cache:** `latest.json` and the catalog are read from `lib`; their text is reused only if made by the same `EXTRACTOR_VERSION`, and a Markdown book's (`.md`, `_ocr.md`) also only by the same `BookFormat.VERSION`. The daily `links` check reuses text as it is; the Friday `full` check first compares cheap fingerprints (archive.org's md5 from the item's metadata only — never the storage server; the Wikimedia revision; ETag), and reindexes only a changed source. A different extractor redownloads everything, a different book format the Markdown books; a different search core rebuilds the index from the published text. An unreachable source keeps its previous text, marked stale — never treated as removed; but after a new extractor, or for a Markdown book a new book format, there is no text to keep, so it is out of the index until a run reaches it (the run's log: `UNREACHABLE, not indexed`). Nothing changed → no build, nothing published.
- **The index:** every page fed to `search-core.js` exactly as the Reader feeds its pages, trigrams never crossing a paragraph; the catalog lists the printed numbers a source's volume has twice (`repeats`), whose results are named and opened by place; `SHARDS` binary shards (trigram → ascending page ids), built in passes to keep memory low; text in chunks of `CHUNK_BYTES`. A build stops with an error if it would pass Cloudflare's static-asset limits (`MAX_FILES`, `MAX_FILE_BYTES`, `hub/indexer/index-writer.js`).
- **Publishing:** each build is published whole under its own folder, with `_headers` (CORS everywhere; `latest.json` `no-cache`; `b/*` a year, immutable; `books/*` `no-cache`) and `robots.txt` (`Disallow: /`) in every build, since a deploy replaces the whole site.
- **The workflow** (`.github/workflows/cse-index.yml`): a daily `links` check, a Friday `full` check ([ADR 0027](adr/0027-cse-daily-link-diff.md)), or by hand (`check` full/links, optional `refresh` of one link or `all`); one run at a time; publishes only when the build changed; the run's report kept as an artifact. Its request `Origin` and user agents name the app's address (`APP_ORIGIN`).

#### The Quran data on `lib` (`hub/indexer/quran-data.js`)

Written with every CSE build (the deploy replaces the whole site) and read by the quran Worker and the CSE's verse results, under `quran/` (paths in `hub/src/quran-format.js`):

- `manifest.json` (`no-cache`): tanzil's page version, each text's file and hash, the exegesis index's revision and file.
- `t/<id>.<hash>.json`: one text verbatim with tanzil's `#` notice lines — the Quran scripts, downloaded with all of tanzil's options ticked (then identical to what its Navigator serves), and the translations of tanzil's own menu; `exegesis/<hash>.json`: the `i360dbq` rows (`exegesis.js`'s shape). Both cached a year, immutable.
- **When texts are downloaded:** tanzil's page version is read on every run; unchanged, the texts are reused from the live build. A new version, the quarterly check (the first Friday full run of January, April, July and October), `--refresh quran` or nothing published yet → all downloaded and compared; only a changed text gets a new file (tanzil's downloads send no change headers). The exegesis is re-read only when `i360dbc.Revision` changes. A source down keeps the live build's copy; the CSE build goes on.
- Baserow's paging link (`next`) comes back as `http://`, and the redirect drops the key: `readRows` rewrites it to `https://`, as the app's `dataSource.ts` does.

#### Baserow: the fields that matter

The app reads Baserow with the read-only key (`VITE_BASEROW_KEY`; write and delete off) ([ADR 0011](adr/0011-client-keys-in-the-bundle.md)), through `src/api/dataSource.ts` on the shared `fetchJson`; the push hook writes `i360dbc.Version` with a separate write key (§7).

| Table | Key fields |
|---|---|
| `i360dbs` (sciences) | `ScienceMinor` / `Intermediate` / `Major` (`Id`, `_Ar`, `_En`, `Icon`), the store-link fields, `Web`, `WebAppendix`, `IconName`, `BotKB`, `CustomSearchAIKBlessBotKB` |
| `i360dbc` (settings) | `CustomSearch`, `Huawei_CustomSearch`, `Translator`, `BotSearch`, `Huawei_BotSearch`, `Google_VirtualKeyboard`, `Huawei_VirtualKeyboard`, `WebsiteStatus`, `Edition`, `Version`, `Revision`, `inWebList`, `URIschemes`, `MdReader`, `Support`, `SmartAppLink` |
| `i360dbq` (Quran exegesis index) | `QuranChapter`, `QuranVerseMin` / `Max`, `ExegesisURL`, `ExegesisPage` |

- ⚠️ **Columns stay, even unused** ([ADR 0010](adr/0010-baserow-columns-stay.md)): `IconName` and `SmartAppLink` included. Unused TypeScript type fields go; Baserow columns don't.
- ⚠️ **Number fields can come back as strings:** always `Number()` them before comparing values from different fetches (`groupSciences()`); and a row's `id` is not its `ScienceMinorId`.
- `Translator`, `CustomSearch` and `Huawei_CustomSearch` are whole address templates, used as they are; `VITE_TRANSLATOR_URL` and `VITE_PSE_CX` are cold-start fallbacks in the same shape; the translator's key is never in Baserow.
- `MdReader` — the Reader's public address, a prefix ending in `?file=`; the app saves it on the device after each load (kept when a load lacks it) for the Reader's copy link (§5).
- `Support` — the support site's address, read by the app's **build** (`vite.config.ts`, https only), not at runtime: the old-browser note links to it, so a change reaches users with the next release.
- ⚠️ The `i360dbs` row whose `ScienceMinor_En` is `Feedback`: its `Web` field (a `mailto:` link) is read by the crash screen's report button — it must stay a valid `mailto:`.
- `Edition` gates `i360dbs`, `Revision` gates `i360dbq` (§6). A tool's address change in `i360dbc` applies at the next launch; in `i360dbs` it needs an `Edition` bump, which shows users the new-edition notice.
- Rows are sorted by `ScienceMinorId`; a table past one page is read page by page, Baserow's `next` link rewritten to `https://` (§5, the Quran data).

### The Hijri date

Every i360 page takes the Hijri date from one Worker, `dar-hijri` (`hub/hijri/`), and calculates it with one shared file when the Worker can't be reached. ([ADR 0021](adr/0021-hijri-date-from-dar-al-ifta.md))

- `hijri/calc.js` — the calculator (the browser's own `islamic` calendar), its labels in five languages, conversion both ways; `hijri/client.js` — asks the Worker, else returns the calculated date marked as such; never fails. Both are bundled into the pages, imported by the release script (`scripts/get-hijri-date.js`), and served by the Worker for anyone else.
- **Two stages:** Dar al-Ifta's date, through the Worker; otherwise the calculated date, labelled as approximate — and, the day after a 29th while Dar al-Ifta hasn't settled, as provisional.
- **The Worker's rules** (`hijri/worker/source.js`, on a schedule in `hijri/wrangler.jsonc`, state in its KV namespace): a month has 29 or 30 days, so days 3–27 are counted; around the month's end it asks Dar al-Ifta until its date changes; a reading too far from the calculation is refused (a 30th in a month calculated as 29 days is measured by the 29th), and one that can't follow the last confirmed date is taken only when a later check the same day, from `FIRST_READ_HOUR` (21:00 Cairo), repeats it: until then the site may still show yesterday's. A date taken before that hour is read once more from it on, and another one, still shown at 23:00 (`LAST_READ_HOUR`), replaces it, unless it is a 30th or a new month's (on the sighting night that can be tomorrow's): so a saved date a day behind is put right the same evening (a visitor's browser that already asked keeps its answer up to a day). The state is written only when something changed.

| File (`hub/hijri/`) | Role | Used by |
|---|---|---|
| `calc.js` | the calculator (the browser's ICU `islamic` calendar), civil-date helpers, counting rules, the labels in five languages, `toCivil` (Hijri → civil), `VERSION` | the Worker (bundled; also served), the pages (bundled), the release script |
| `client.js` | asks the Worker (`WORKER`, with the shared time limit); otherwise the date from `calc.js`, marked calculated — never fails | pages, release script; also served |
| `net.js`, `site/` | links to the shared files, so the Worker serves exactly what it runs (a test fails if one becomes a copy); `_headers` (CORS, `nosniff`) | the Worker |
| `worker/source.js` | the rules below; reads Dar al-Ifta's site, then its API | the Worker |
| `worker/index.js` | requests and the schedule | the Worker |
| `wrangler.jsonc` | the Worker, its KV namespace, its schedule | — |

- **The rules** (`worker/source.js`): a month has 29 or 30 days, so counting +1 is certain up to day 29, and after a 30th comes the 1st. Days 3–27: Dar al-Ifta isn't asked; each day is the last confirmed date + 1. Days 28–2: from `CHECK_FROM_HOUR` (Cairo) the schedule asks Dar al-Ifta until its date differs from yesterday's (its site keeps yesterday's date for part of the day), then stops for the day. The blind period (midnight → Dar al-Ifta's change) counts +1, except the day after a 29th → calculated and provisional. With nothing saved, the first reading waits until `FIRST_READ_HOUR`, so a stale page can't become the start. A reading more than `MAX_OFFSET` days from the calculator is refused. Answers only for civil dates within a day of Cairo's (every time zone). State: one KV key.
- **Requests:** `GET /?date=YYYY-MM-DD` → the date, its Hijri day, its source (Dar al-Ifta or calculated), whether provisional, and the Worker's `calc.js` version (a page with another is flagged outdated); cached a day when from Dar al-Ifta, minutes otherwise. `/calc.js` and `/client.js` serve the shared files as they are (ES modules, CORS) for anything outside the repo. `?debug=1` (state, rules, a live reading), `?check=1` (run the scheduled check now; nothing within 5 minutes of another). Anything else → 400.
- Published through the push hook's release question when what it serves differs from what is live, after its tests (§7). The release record's Hijri date comes from `client.js` too; a calculated date gives a framed warning in the terminal only.

## 6. Runtime view

### The app at runtime

```mermaid
flowchart TD
  early["index.html: early.js<br/>removes non-JSON i360 values,<br/>applies the saved theme and theme.css copy"]
  main["main.tsx: startup error guard,<br/>diagnostics, startTheme, back button"]
  load{"i360dbc load<br/>(fetchResources)"}
  gate["hasChanged: Edition, Version, Revision"]
  cached["i360dbs: cache or fetchSciences<br/>i360dbq: cache or fetchQuran"]
  commit["commitBaseline, saveResource"]
  grid["Home: science grid and search bar"]
  ready["notifyAppReady (once)"]
  copy{"saved copy?<br/>(savedCopy)"}
  shown["saved copy shown;<br/>data sign: not refreshed"]
  err["load error shown"]
  retry["retry every RETRY_INTERVAL_MS"]
  net{"SAFETY_NET_DELAY_MS reached,<br/>or leaving for an own page:<br/>still loading, or network-only failure?"}

  early --> main --> load
  load -- "ok" --> gate --> cached --> commit --> grid --> ready
  load -- "fails" --> copy
  copy -- "yes" --> shown --> retry
  load -. "no answer after SAVED_COPY_AFTER_MS" .-> copy
  copy -- "no" --> err --> retry
  retry --> load
  load -. "no answer in time" .-> net
  net -- "yes, and no JS error" --> ready
```

- **Before anything draws**, `hub/theme/early.js` (built inline into `index.html`, plain ES5) removes any `i360…` value in device storage that isn't JSON, then applies the saved theme and the saved copy of `theme.css`, so there is no flash. On a browser too old for the build it replaces the page with a note instead (the minimum: `hub/build-targets.json`).
- **Start-up** (`src/main.tsx`): the startup error guard, the diagnostics for problem reports, the theme and numerals (`startTheme`, `src/lib/theme.ts`), Android's back button (`src/lib/backButton.ts`).
- **Data** (`src/store/dataCache.tsx`): `i360dbc` is always fetched fresh and saved after each successful load (`src/lib/savedData.ts`). Its `Edition`, `Version` and `Revision` decide whether `i360dbs` and `i360dbq` are re-fetched or read from the cache; the baselines are written only after the gated fetches succeed (`src/lib/changeBaseline.ts`). A load that fails, or has waited `SAVED_COPY_AFTER_MS`, shows the saved copy if there is one, while it goes on — without change notices or new baselines — and a failed one retries every `RETRY_INTERVAL_MS`. An empty exegesis index is never saved either: the kept one stays, with its Revision, and the next start asks again. An empty settings answer or sciences list is a failed load, and an empty saved one is no copy. ([ADR 0069](adr/0069-saved-settings-copy.md), [ADR 0080](adr/0080-saved-copy-while-a-load-is-slow.md)) ⚠️ A saved copy never counts as a successful load: `loading` or the error stays set, so it never confirms an update (§6).
- **Readiness** (`src/hooks/useOtaHealth.ts`): after an unrecovered JS error nothing confirms, even with the network down (so an error while offline can undo a good update; it returns with the next one). Without one, `notifyAppReady` after a successful load. Shortly before OtaKit's timeout (`SAFETY_NET_DELAY_MS`, from `ota-timing.json`), and before the app is left for one of its own pages (`setBeforeLeaving`, `src/lib/openResource.ts`), a load still on its way or failed for a reason that isn't the bundle's confirms it anyway, unless the build has no usable data address; one failed for another reason is confirmed only when the device or the data source turns out to be unreachable (`confirmableWithoutData`, `likelyGenuineDataFailure`, `src/lib/startupHealth.ts`; [ADR 0022](adr/0022-readiness-after-data-load.md)).
- **Opening a resource** (`src/lib/openResource.ts`, the one place this is decided): the OS browser overlay on phones, a new tab on desktop (`openNewTab`) ([ADR 0018](adr/0018-resources-open-outside-the-app.md)); an in-app failure falls back to a new tab. Links to the app's own pages open its own copy, in the same view (`OWN_PAGES`). ⚠️ Always as `/<page>/index.html`, never `/<page>/`: Capacitor's built-in server answers a path without a file extension with the app's own `index.html`.
- **Security policy.** The app's built `index.html` carries a `<meta>` Content-Security-Policy (`vite.config.ts`), its inline scripts allowed by hash. ([ADR 0037](adr/0037-csp-meta-tag-at-build.md)) ⚠️ The tag must follow a plain `<head>`: on Android, Capacitor inserts its bridge right after the first `<head>`, so the bridge stays ahead of the policy. The hub pages carry their own hash-based policies (`hub/scripts/build.js`).

- **The policy's choices** (`vite.config.ts`): `connect-src` allows any `https:` on purpose — on the web the reachability check probes the resource sites themselves; `style-src` allows inline styles, since the theme's saved copy is an inline `<style>` (scripts stay hash-locked); `object-src` and `frame-src` none.
- **Numerals everywhere** (`startTheme`, `src/lib/theme.ts`): every digit in text and in `placeholder` / `title` / `aria-label` follows the choice, also text drawn later; skipped: `script`, `style`, `textarea`, `[data-i360-digits="keep"]`; input values are never read. In eastern numerals version numbers take «٫» between digits; OtaKit's update code stays as it is, character for character.
- **Old browsers:** `early.js` replaces the page with a short note, its «للمزيد» linking to `i360dbc.Support` (put in by the app's build; the hub pages link to the app's home), when the browser has no modules or no `structuredClone` — the stand-in for "older than the build's targets" (`hub/build-targets.json`; the real minimum is Safari 15.4). ([ADR 0050](adr/0050-old-browsers-get-a-note.md))
- **Time limits:** one default in `net.js` (`DEFAULT_TIMEOUT_MS`); every other limit is a named constant for its job — `FETCH_TIMEOUT_MS` (Baserow), `TRANSLATE_TIMEOUT_MS`, `PAGE_TIMEOUT_MS` and `DOMAIN_TIMEOUT_MS` (probes), `SUPPORT_LINK_TIMEOUT_MS`, the Hijri Worker's and the indexer's own. The retry rule is `net.js`'s `retrying` (network, timeout, 5xx and 429 tried again with doubling waits; any other 4xx final).
- **Failures classified where caught** (`isNetworkFailure`, `src/lib/startupHealth.ts`): an abort, the browsers' "failed to fetch" errors, Baserow 429 or 5xx, and an empty settings answer or sciences list (the source's fault, not the bundle's) count as network; the readiness safety net goes by it (§6).
- **Problem reports** (`src/lib/feedbackReport.ts`): platform (and the Huawei flag), app version, OTA build, time, time zone and the failure's detail; the OTA build read once at start-up. The About dialog shows the OTA build (on the web, the app's version from the build). Every reportable error, and any other unexpected one (the global guard), is also kept on the device as its report then (`src/lib/errorLog.ts`: the newest 5, a week), listed under ⋮ «الأخطاء الأخيرة» (`RecentErrors.tsx`: what happened, then `yyyy-mm-dd hh:mm · version`), each opening its report ([ADR 0015](adr/0015-manual-problem-reports.md)).

#### The app's screen and state

- **One screen:** `Home` — the science grid and the search bar, rendered by `App.tsx` (no router). Resources open outside the app (the OS browser overlay or a new tab), never in an in-app page; the exceptions are the app's own pages (`OWN_PAGES`). The screen has one heading and one `<main>` for screen readers (`HiddenHeading`: the header is its drawing).
- **State:** app settings in one context (`src/store/appState.tsx`: `useWeb`, `isChina`, `useHMS`, and `simIOS` — the desktop simulator's Apple target, inert on real devices and in web mode); the data in another (`src/store/dataCache.tsx`); page state local. Derived platform values are functions called where needed, never stored copies (`computeIsGMSorApple`, `computeUseHuawei`, `resolveEffectiveOS` in `src/hooks/usePlatform.ts`) ([ADR 0001](adr/0001-platform-values-computed-not-stored.md)).
- **Platform fields:** store link — `useWeb` → `Web`; Apple or Google devices (real, or the simulator's choice) → `AppleAppStore` / `GooglePlayStore`; `useHMS` → `HuaweiAppGallery`. Bot, search and keyboard — the `Huawei_*` field when `useHMS`, else the default. Desktop + `isChina` simulating Apple still gets the Huawei search and bot, as a real Chinese iPhone would.
- ⚠️ **Locked, app-wide:** desktop always opens a new tab (`resolveOpenMethod()`); so does native app-store mode (`!useWeb`). A resource's extra page (`WebAppendix`) opens only from its own paperclip button.
- **Opening a resource:** `resolveUrl()` → the reachability check when the resource asks for it (`WebsiteStatus`; `src/lib/reachability.ts`) → `openResource()`; one tap at a time, and a blocked open offers a fresh-tap retry. On the web, "continue anyway" is the default ([ADR 0023](adr/0023-reachability-check-kept-on-web.md)). In the app's overlay `'default'` follows `resolveOpenMethod()` (`inWebList` / `URIschemes` → a new tab); `'bot'` checks only the web list. The keyboard button always opens a new tab (a native deep link).
- **The bottom bar** (`OSRow.tsx`): its switches are the shared one (§8, Options and rows) — the app/web switch (the device's system on one side, the web on the other); on a real Android phone the Google/Huawei switch; on desktop in app mode the three-way simulator (Google → Huawei → Apple; each step writes `useHMS` and `simIOS` together, so no stale flag survives); then ⋮ (a menu above it, as ★'s: «الأخطاء الأخيرة» and «معلومات التطبيق»), the theme and numerals buttons (`SettingsButtons`), ★ (the favourites, below) and the data sign (`DataSign`: fresh / working / not refreshed; a tap shows its note or, after a failure, the details and report). Real iOS shows no store switch. When the row doesn't fit (large text, a narrow screen), it folds by measurement (`ToolbarFolding`, §8, One toolbar): the theme and numerals buttons, then the store switch, leave it and stand as rows in ⋮, whose menu stays open while they are tapped; ⋮, ★, the data sign and the app/web switch never fold.
- **Favourites:** a star at each resource row's end (after the paperclip): ☆ muted, ★ in the accent once starred; its label says which (add / remove), with no pressed state. Kept on the device by `ScienceMinor_En` — IDs change when the list is reordered; a renamed or removed resource drops out — under `APP_KEYS.favourites`, per browser on the web (`src/store/favourites.tsx`, `src/lib/favourites.ts`). The bottom bar's ★ opens them in a menu above it (the shared pop-up and `wireMenu`, through `useMenu`, `src/hooks/useMenu.ts`; Android's back gesture closes it too), from the bar's start group, so it keeps the screen's width: the starred rows in the science list's order, the grid's own rows (icon, name, paperclip, star); a tap opens the resource as the grid does and closes the menu, a star taken off drops its row, focus moving to the next one, else to ★; none yet → the shared empty state, «لا توجد مفضلة بعد. اضغط ☆ بجانب أي مورد لإضافته.».
- **The search bar** (`SearchBar.tsx`): detects what was typed — a `chapter.verse` (any digit set, `.` or «٫») opens that verse's exegesis (`findExegesisUrl`), Arabic searches, anything else is translated to Arabic first (MS Translator, its own time limit); icons by meaning for each state. Its hint is the short one where the full one doesn't fit, measured; at large text on a narrow screen the assistant's and the keyboard's buttons go under the box. One submit at a time; a finished search can be repeated.
- **Dialogs** (`App.tsx`; the shared `Dialog.tsx`, which can also hold rows in a scrolling body — Tab goes round its own controls and never leaves it): the one-time privacy notice (its flag written only when it is closed by a tap); the edition, version and revision notices in one queue, in a fixed order, driven by the change flags (§6, Data); the OTA rollback notice (§6); crash screen and problem reports through `ErrorBoundary` — a manual copy + `mailto:` button, no telemetry ([ADR 0015](adr/0015-manual-problem-reports.md)) (the address from the `i360dbs` row whose `ScienceMinor_En` is `Feedback`). ⚠️ Nothing in the report path may `await` before the clipboard write ([ADR 0024](adr/0024-nothing-awaits-before-clipboard.md)).
- **Icons:** the science icons load by name at runtime (`iconsLoader.ts`, `import.meta.glob`), preloaded as soon as the sciences arrive — majors first, the rest when idle (`scheduleIdle`) — never lazily per tap; the build ships every Lucide icon as its own file ([ADR 0002](adr/0002-science-icons-all-shipped.md)).
- ⚠️ **No service worker** (`vite-plugin-pwa` removed) ([ADR 0009](adr/0009-no-service-worker.md)): the saved `i360dbc` copy covers a Baserow outage while online, not being offline.
- State that must survive navigation lives in `AppShell` (`App.tsx`), never in a screen's component. The privacy dialog waits for the data to settle (`cacheLoading`), so Amiri's arrival can't reflow it.
- **Grouping:** `groupSciences()` builds one ordered list per major; an intermediate takes its place from its first row, interleaved with the direct rows in ID order.
- **Header:** the title's size is measured (the largest of the theme's steps that fits), re-measured once the fonts load; the science list is never larger than the title.

### How a phone updates

```mermaid
flowchart TD
  rel["new OTA bundle released<br/>(same native version)"]
  staged["staged in the background<br/>(resumePolicy: shadow)"]
  cold["next cold start: applied<br/>(launchPolicy: apply-staged)"]
  wait{"notifyAppReady within<br/>appReadyTimeout?"}
  kept["bundle kept"]
  back["rolled back to the previous bundle;<br/>notice shown once"]
  native["new native version installed<br/>(store update)"]
  catch["first launch: current bundle<br/>downloaded and applied at once<br/>(runtimePolicy: immediate)"]

  rel --> staged --> cold --> wait
  wait -- "yes" --> kept
  wait -- "no" --> back
  native --> catch --> wait
```

- **Bundles and native versions.** An OTA bundle reaches only phones with exactly its native version (`runtimeVersion`, taken from `package.json`'s version in `capacitor.config.ts`) ([ADR 0019](adr/0019-runtime-version-from-package-json.md)). So JS-only work keeps the installed version, and only a native change brings a version prompt (§7). Android and iOS share one channel, so every release path shares one safeguard (§7).
- **When an update applies** (`capacitor.config.ts`): on a phone already on the current native version, a new bundle is staged in the background and applied at the next cold start — so it shows after two cold starts. A new native version catches up on its first launch.
- **Readiness** (§6): the app confirms the bundle only after a successful data load; if it doesn't within `appReadyTimeout` (`ota-timing.json`), OtaKit rolls back. ⚠️ OtaKit keeps its last failed bundle until the native version changes; the app shows that failure once (`src/lib/otaFailureNotice.ts`). The app never triggers a rollback: OtaKit has none to call.

## 7. Deployment view

### Releasing

```mermaid
flowchart TD
  commit["git commit"]
  pc["pre-commit hook<br/>hub/ or src/ staged → hub build, output added;<br/>native file staged → version and what's-new asked"]
  push["git push (branch vite)"]
  tests["pre-push hook: hub tests and app tests<br/>(each when its files changed; a failure stops the push)"]
  workers["Workers whose fingerprint differs:<br/>their check (a failure stops the push)"]
  preview["build; preview deploy (a check)<br/>when the web or phones differ"]
  q1{"Release this build to users —<br/>everything that differs?"}
  none["nothing differs (e.g. comments only):<br/>no question"]
  pubw["Workers: publish"]
  web["web: firebase deploy"]
  ota["phones: release-to-otakit.sh"]
  q2{"native change:<br/>submit to the stores?"}
  stores["Fastlane: Google Play + Huawei"]
  manual["iOS: a manual build<br/>in Xcode Cloud"]
  xc["archive → TestFlight;<br/>ci_post_xcodebuild.sh → OTA release"]

  commit --> pc --> push --> tests --> workers --> preview --> q1
  preview -. "nothing differs" .-> none
  q1 -- "y" --> pubw
  q1 -- "y" --> web
  q1 -- "y" --> ota
  preview -. "native change" .-> q2
  q2 -- "y" --> stores
  manual --> xc
```

- **Every push goes through the hooks**, installed once per clone (CONTRIBUTING.md). ([ADR 0008](adr/0008-releases-from-local-hooks.md)) Only `vite` is checked, built and released: a push carrying it (with a tag too, say) is judged by `vite` alone, and a push without it — another branch, a tag, deletions — passes untouched.
- **The commit hook** (`scripts/pre-commit-hook.sh`): a commit with a `hub/` or `src/` file gets the hub build's output added (the built pages, `hub/COMPONENTS.md`); the push builds them only to compare, and stops when one isn't what its sources build ([ADR 0061](adr/0061-built-pages-committed.md)). It skips the build, with a warning, while those folders hold changes left out of the commit; a failing build stops the commit. A staged decision record brings only its index (`hub/scripts/list-adrs.js`; a record it can't read stops the commit). A staged native file (`NATIVE_PATTERN`, `scripts/native-pattern.sh`) brings the version and what's-new questions.
- **The docs checks** (in the commit hook): a staged line naming a private doc (`i360-<name>.md`) stops the commit; a staged `.md` file brings markdownlint over the hand-written docs (`.markdownlint-cli2.jsonc`) and the in-repo link check over every doc outside the books (`.markdown-link-check.json`, links between files, not anchors). Their tools are in `hub/package.json`.
- **The commit-msg hook** (`scripts/commit-msg-hook.sh`): commitlint against `hub/.commitlintrc.json` (the allowed types and scopes), then any `Changelog:` trailer's value (CONTRIBUTING.md, Commits); a message that fails stops the commit.
- **The changelog** (`hub/scripts/write-changelog.js`, run by the commit hook on every commit; [ADR 0074](adr/0074-changelog-from-commits.md)): CHANGELOG.md's top part is written from the `feat` and `fix` subjects since the hand-written record ended (`RECORD_END`), grouped by store version (the `vX.Y.Z` tags), newest first; a trailer moves an entry to Changed, Removed or Security or leaves it out, as does `hub/changelog-skip.json` for older commits. A commit can't list itself, so its entry appears with the next commit. `hub/test/changelog.test.js` checks the file is current, except in a shallow clone (the CSE index workflow's), which has no history to read.
- **The push hook** (`scripts/pre-push-hook.sh`): ⚠️ automatic for what nobody sees, asked for what users see; checks stop the push, releases only warn. Tests first (after the hub's, the built pages against their sources); then each Worker whose fingerprint differs from what users have is checked; then the build's settings (`scripts/check-build-settings.mjs`: a build without its Baserow address, key or tables loads nothing for anyone, and nothing later would notice). The preview deploys automatically; then **one question** releases everything that differs — the Workers, the web and the phones ([ADR 0038](adr/0038-one-release-question.md)); when nothing differs (a comment-only change), there is no question. A native change brings its own store and OTA questions. ⚠️ Nothing inside the hook runs `git push`. ([ADR 0025](adr/0025-nothing-in-push-hook-runs-git-push.md))

#### Platforms

| Platform | How it ships |
|---|---|
| Web | Firebase Hosting |
| Android | Capacitor → Google Play |
| Huawei | Capacitor → AppGallery (Android-based devices only: EMUI / HarmonyOS up to 4; HarmonyOS NEXT dropped Android apps ([ADR 0012](adr/0012-harmonyos-next-out-of-scope.md))) |
| iOS | Capacitor → Xcode Cloud → App Store |

The minimum native versions: Android's `minSdkVersion` (`android/variables.gradle`), the iOS deployment target (`ios/App/App.xcodeproj`); browsers: `hub/build-targets.json`. ⚠️ When any of these changes, the requirements published on the support site change too (kept by hand). ([ADR 0053](adr/0053-support-site-no-synced-content.md))

#### The hooks in detail

- **Install** once per clone as a two-line shim that runs the tracked script of the main worktree, found through git's common directory (CONTRIBUTING.md), so later edits apply without re-copying and a branch without `scripts/` (`pages`) goes through the same hooks; the commit hooks' checks (commitlint, the allow-list check, the docs checks) take their tools from there too, while the push hook's tests and build run in the checkout being pushed, which must be the pushed commit (Tests in the hook, below). `release-to-otakit.sh` and Xcode Cloud's scripts run from the repo, so commit + push is their update path.
- **Version numbers:** store versions follow Semantic Versioning (CONTRIBUTING.md, Documentation); the version is also OTA's runtime lane ([ADR 0019](adr/0019-runtime-version-from-package-json.md)), so an OTA release keeps it and changes only its build metadata, `<version>+otk.<commit>.<time>` — the OTA build in problem reports and «معلومات التطبيق» (the web shows the version alone). The commit hook asks for a version only when a staged file matches `NATIVE_PATTERN` with more than comments changed (`android/`, `ios/`, `capacitor.config.ts`, `ota-timing.json`, the root `package.json` / lock); it bumps `package.json`, re-stages it and writes the pending release record (`.git/i360-pending-release.json`, with the Gregorian and Hijri dates and the what's-new text, used for both stores). The record waits until the push hook submits that version to the stores. A submission by hand, or an iOS-only release, leaves it behind, so at the next native change the commit hook (`scripts/pending-release.sh`) ignores one whose `vX.Y.Z` tag exists, and otherwise asks whether to keep the version. `q` cancels at once. ([ADR 0020](adr/0020-version-asked-at-commit.md)) JS-only work never asks — a version question during JS-only work means something native slipped in. Android's `versionName` comes from `package.json` and its `versionCode` is the build time as `yyyyDDDHH` (`android/app/build.gradle`) ([ADR 0005](adr/0005-android-versioncode-yyyydddhh.md)); iOS the same by a Run Script (`PlistBuddy`), with user-script sandboxing off for the App target ([ADR 0006](adr/0006-ios-user-script-sandboxing-off.md)). At store submission the push hook writes the version and dates to `i360dbc.Version`; versions are compared with `sort -V` (the commit hook).
- **Native changes no store has yet** (a declined store question): the push hook names them, from the last store version's `vX.Y.Z` tag, before every release by OTA, and says when no store has the current version yet, so the release reaches no phone (`warn_waiting_native`, `scripts/release-records.sh`); the store question itself comes back with the next push that changes a native file. ([ADR 0078](adr/0078-store-records-and-tags-on-every-exit.md))
- **A dev tool added to the app** touches `package.json`, which is native-relevant: expect the version question (answer `q`) and the store question (`n`).
- **What users have: the fingerprints** (`hub/scripts/fingerprint.js`). ([ADR 0071](adr/0071-fingerprints-decide-releases.md)) A target — each Worker in `hub/scripts/workers.js`, the web, the phones — is released only when its fingerprint differs from the one in its `released/<target>` tag: the same for two versions that differ only in comments or spacing (what counts: the script's header). The web's covers `dist/` and `firebase.json` (its headers and rewrites); the phones', `dist/` without the screenshots. A release moves its tag to the pushed commit; a declined or failed one doesn't, so the next push offers it again. Each store has its own record, `released/stores-google` and `released/stores-huawei`, holding what its build ships: the native files (`NATIVE_PATTERN`, as git stores them at the submitted commit, so a rebase that leaves them alone keeps them) and the phones' bundle; it moves right after that store's own submission succeeds, and both the native change's store question and the OTA-failure fallback offer only the stores still without this build, so no store gets the same build twice ([ADR 0078](adr/0078-store-records-and-tags-on-every-exit.md); `scripts/release-records.sh`). The tags are fetched at the start of the hook and pushed once git's own push has exited, whatever its outcome, on every exit of the hook — a stop or a Ctrl-C included — so a release made is never offered again (unless that last push itself fails, as when the machine is offline: the next push's fetch then brings the older tag back, and the release is offered again). Fixed settings (the preview channel and its lifetime, the store notes folders) are named once at the top of the hook, the Fastlane lanes and the stores' records in `scripts/release-records.sh`; the two it shares with `release-to-otakit.sh` (the tag prefix, the screenshots folder), once in `scripts/release-settings.sh`. Native files are compared as sources instead ([ADR 0072](adr/0072-native-changes-from-source-diff.md)): a change to them in comments only (`hub/scripts/native-cosmetic.js`; what counts: its header) asks neither the version question (commit hook) nor the store question (push hook); any doubt asks. Limit: Xcode Cloud's GitHub access is read-only, so an OTA release from there can't move `released/phones`; the hook may then offer phones again, and that release repeats the same bundle.
- **Every push to `vite` builds** (after the tests), and the fingerprints alone decide what differs: no list of which files matter, so no file can be forgotten. An unresolvable remote counts every tracked file as changed.
- **Tests in the hook:** the hub's (`npm test` in `hub/`: ESLint, then the tests; `npm ci` first when its packages are missing or its lock changed) whenever `hub/` changes, an app file its guards read (`src/`, `tailwind.config.ts`, the root `package*.json`), or `scripts/` (its tests run the hooks and the release records); the app's (`npm run lint`, then Vitest) when `src/`, the hub files it imports (`hub/src/`, `hub/theme/`; `hub/scripts/css.js`, its tests' class lists; `hub/eslint.config.js`, its lint's helper rules), `vite.config.ts`, `eslint.config.js`, `package*.json` or a `tsconfig*.json` change — either failing stops the push. Each runs on the other's files because each guards them. The app's lint is the hook's step, not its `test` script: a change to the root `package.json` is native (the version question). The files that decide include those changed since the last commit a push of this clone checked (the allow-list entries, below), so a commit that reached `vite` another way is tested too, and the app's tests also run when the allow-lists' inventory or its recorder changes (`hub/ALLOW-LISTS.md`, `hub/test/helpers.js`, `hub/scripts/list-allow-lists.js`). The tests and the builds run on this checkout's files, so a push to `vite` — from any ref (`git push origin <anything>:vite` included) — stops first unless they are the pushed commit's: that commit checked out, and nothing changed or untracked anywhere git doesn't ignore.
- **Allow-list entries** ([ADR 0077](adr/0077-allow-list-entries-checked.md)): every guard declares its exceptions through `exceptions()` (`hub/test/helpers.js`), and the tests' own run writes them, as they are at run time, into the inventory `hub/ALLOW-LISTS.md` (`npm run allow-lists`, `hub/scripts/list-allow-lists.js`): one line per entry — its file, list, scope, key and allowed part, never its reason. A sample list a test builds is `planted()`, never recorded. A line a commit's inventory holds and none of its parents does is a new entry (`hub/scripts/allow-list-entries.js`; what counts: its header). The commit hook stops it before the message, and the commit-msg hook again (alone for the commit `git merge` makes: it runs no pre-commit, and its pre-merge-commit runs before git writes `MERGE_HEAD`), unless the maintainer commits with `I360_ALLOW_ENTRY=1` (CONTRIBUTING.md); the commit-msg hook then writes the trailer `Allow-list-entry: <fingerprint>`, which approves exactly those entries, and any other value stops the commit. The push hook runs the tests with the lists recorded and stops when they differ from the inventory, for each side whose tests ran; and it checks every commit since the last one a push of this clone checked (`refs/i360/allow-lists-checked`; a fresh clone: the whole history), so a rebase or a cherry-pick (which skip the commit hooks) and a commit made on GitHub then pulled are all checked: new entries without their fingerprint, or a trailer on a commit with none, stop the push. Anything the check can't read exactly stops the commit or the push — an inventory other than `npm run allow-lists` writes included (text outside its block, lines out of order); that whole-file check is for the inventory being committed or pushed (the index, the push's tip), while a parent's, and an earlier commit's in the push's range, are read for their entries alone, so a file an older version of the script wrote counts; the hooks act on its exit code alone. What no hook can close: ADR 0077, Consequences.
- **Releasing:** the preview channel deploys automatically when the web or the phones differ, and is a check (a failure stops the push; it expires `PREVIEW_EXPIRES` after the last deploy). The Workers have no preview: a theme change shows in the preview pages only once it is released. Every y/N question takes `y`, `Y` or «غ» (the `y` key on an Arabic keyboard; `scripts/prompt.sh`). The release question names only what differs; `y` publishes the Workers first (pages read the theme live), then deploys the web, then, after stripping the PWA screenshots, releases to phones; `n` releases none and prints each command. A failed release warns with its manual command and the other is still tried; a failed OTA still offers a store submission. A native change brings its own store and OTA questions, and the hook warns before the OTA question when a native push declined the stores. For a change users will see, the safer order is `n`, check the preview, then release by hand. Interrupting the hook cancels git's push; a release it already made stays recorded (What users have, above). ⚠️ Nothing inside the hook runs `git push`: the `released/` tags are pushed after git's own push exits (`push_released_tags`; when the hook runs `release-to-otakit.sh`, it passes `I360_TAGS_BY_HOOK` so the script leaves the tag to the hook); when, and why a push rejected after the hook ran is simply pushed again: What users have, above. Store release notes are written to `GOOGLE_NOTES_DIR/default.txt` (Google) and `HUAWEI_NOTES_DIR/release_notes` (Huawei, set before the upload).
- **The exec bit** of Xcode Cloud's scripts is checked and fixed by `scripts/fix-ci-scripts-exec-bit.sh` (the commit hook first, the push hook as a safety net).
- **One OTA safeguard:** Android and iOS share OtaKit's one channel (one `dist/`), so every release path (the hook, `deploy_apple` on the Mac VM, Xcode Cloud's `ci_post_xcodebuild.sh`) goes through `release-to-otakit.sh`. It skips when the phones' fingerprint of `dist/` equals the one in `released/phones`; after a release outside the hook it moves that tag and pushes it, best-effort. A fingerprint or tag it can't read releases rather than skips. In Xcode Cloud it fingerprints with the app's packages, so the app pins the hub's exact esbuild (`package.json`; `hub/test/fingerprint.test.js` checks both lockfiles match). Re-releasing an unchanged bundle by hand skips the script (it would skip): build, strip the screenshots, `otakit upload --release` with the channel unset.
- ⚠️ **Any manual `firebase deploy` follows a fresh `npm run build`.**

#### Stores and Xcode Cloud

- **Fastlane per platform** (`android/fastlane/`, `ios/fastlane/`), never one root Fastfile ([ADR 0004](adr/0004-fastlane-per-platform.md)). iOS Fastlane is pinned by its `Gemfile` (`bundle exec`). `deploy_apple` uploads with an app-specific password (its absence gives `Code=-22938`, not a clear message). Huawei uses AppGallery Connect's "API client" credential, not a service account. Before a Huawei submission, the console's AI-use declaration must be answered: unanswered, it makes the submission fail.
- **Xcode Cloud** (`ios/App/ci_scripts/`): `ci_post_clone.sh` installs Node, builds and syncs (and strips the screenshots); `ci_post_xcodebuild.sh` releases the OTA bundle only after a successful archive of a manually started build. Two workflows: "iOS Validate" (automatic on pushes to `vite`; switched off) and "iOS Build & Release" (manual; the only upload path, to TestFlight internal testing). ⚠️ The build that goes live is always an Xcode Cloud build, never a local Fastlane one. ([ADR 0013](adr/0013-live-ios-build-from-xcode-cloud.md)) Xcode Cloud builds with the newest Xcode, so the app uses the UIScene life cycle (`SceneDelegate.swift`; an app built with the newest SDK on the old app-delegate window crashes at launch); ⚠️ the iOS edge-swipe setting lives in `SceneDelegate`, after `makeKeyAndVisible()`. In Xcode Cloud's file filters, the exclusion list is exact (no wildcards). Xcode Cloud's exports need a device registered to the account: the Mac VM is registered (Apple Silicon Macs register as iOS devices), and that alone is enough — no profile made by hand. "iOS Validate" prepares no distribution (Distribution Preparation "None"): any other setting validates the build against a version's release train, closed once Apple approves the version.
- **Local iOS builds** (Fastlane test builds, the Mac VM): Node pinned there, certificates in the login keychain, manual signing with the app's profile, pure Swift Package Manager (no Podfile).
- **Android build:** Java 21, the Gradle wrapper's version, AGP from `android/build.gradle` ([ADR 0007](adr/0007-agp9-capacitor9-wait.md)); R8 shrinking and obfuscation (`proguard-android-optimize.txt` + `proguard-rules.pro`, keeping line numbers); signing from `keystore.properties`. VS Code's Gradle extension scanning the plugins with its own Gradle fails — editor noise only.
- **Icons and splash screens** (web, Android, iOS): drawn from the masters in `brand/` by `scripts/draw-icons.py`, never edited by hand; which master at which size: its header.
- **On-device inspection:** a store build's web view isn't inspectable (`chrome://inspect` lists only debug builds); checking a page on a phone needs a link to it in the app, or a development build.
- **PWA:** the manifest (`public/manifest.json`; `prefer_related_applications` false — true breaks installability); the screenshots are for the PWA only and stripped from native builds after the web deploy (the hook, `ci_post_clone.sh`).

## 8. Crosscutting concepts

### The shared look

- **The theme site** (`hub/theme/site/`, served by the `theme` Worker): `theme.css` (every colour per theme — light, sepia, dark; text colours at least 4.5:1 on the page and the frame, a card's icon 3:1 on its tile, `hub/test/theme.test.js` — and every size, set once), `theme-loader.js` (the two shared choices, theme and numerals), the fonts. Every page and the app read it live; each carries built-in colours for a first visit offline. ([ADR 0032](adr/0032-one-live-theme-site.md)) A light colour change also changes the app; its fallbacks in `tailwind.config.ts` and `page-chrome.css` follow it (checked by tests).
- **Values by name only.** Pages and the app use the theme's variables (`--i360-…`), never a fixed colour, size or speed — `hub/test/no-hardcoded.test.js` fails on one in any page source, stylesheet (but `theme.css`) or class name it finds (a new file starts with nothing allowed), and on an inline `style="…"` in a page source or a fixed value in a page script or builder; `src/components/shared.test.ts` on one an app file writes, whole or inside any string, or as a style object's number (a theme value's built-in fallback aside). ([ADR 0052](adr/0052-values-by-name-theme-scale.md)) ⚠️ A colour at part strength is its own theme colour (written per theme), never `color-mix()` in a page ([ADR 0066](adr/0066-derived-colours-plain.md)).
- **Sizes:** the theme's steps only — text, line heights (reading / interface), spacing, corners, shadows, icon sizes, the content width, speeds, layers; fixed sizes only for components (each listed with its reason in the guard), spacing in `em` only for a book page's own content; nothing tappable below the smallest text size.
- **Fonts:** Amiri and Amiri Quran, self-hosted on the theme site, every face with `font-display: block`. ([ADR 0033](adr/0033-self-hosted-fonts-display-block.md)) Updated by the monthly check and its command (CONTRIBUTING.md).
- **One toolbar** for every page and the app's bottom bar, in `hub/src/page-chrome.css`; its height is the theme's `--i360-toolbar-h`. ([ADR 0048](adr/0048-toolbar-height-40px.md)) The Reader's bar and the app's fold by measurement (`fittingToolbar`); Daily Reflection's, with nothing to fold, only draws its buttons closer. On every bar the settings come first: ⋮ (where a page has one), theme, numerals.
- **One safe-area rule** (`page-chrome.css`): content keeps clear of each screen edge by its inset plus one shared gap. ([ADR 0051](adr/0051-one-safe-area-rule.md))

#### Components and icons

- **The principle:** every instance of an entity comes from one source — structure, style and behaviour — and varies only in its own content (its words, icon, id, what a tap does). A page or component adds only placement — where the piece sits (but a floating box's place: Floating boxes, below) and how the page's own content sits inside it (margin, size, position, display and its flex or grid layout, gap, overflow; of the shared custom properties, only the placement amounts `--safe-level`, `--fab-start`, `--fab-end`, `--toolbar-row-w`, `--page-w`, and the measured inputs `--text-cap` and `--bottom-bar-h`, set by the app's home screen) — or a state class. Each shared piece has one builder and a test that nothing writes it by hand. A piece one page has is promoted to a builder when a second page needs it (the inventory's third table shows them). ([ADR 0060](adr/0060-one-builder-per-shared-piece.md))
- **The guards** (2026-12-09) check the principle above: one list of component classes for every guard, hub and app (`sharedClasses`, `hub/scripts/css.js`: the shared stylesheet's, plus the builders' `CLASS`), with a script's strings read by a parser (`espree` in the hub, TypeScript in the app), not a regex; the controls and component classes, `hub/test/components.test.js` and `src/components/shared.test.ts` (a page script uses a component's class only to find one, never to make one: `el()`, `className`, `classList` or `setAttribute('class')` with it fails); a page's rules on a component — through its class, a page class on its element (in the built page or given to a builder), its id, or a selector that reaches it any other way (matched against the built page with `css-select`; a rule on every button or box of a place always counts) — `hub/test/page-css.test.js`, with the Tailwind utilities a page or app file gives a component (no look ones: `lookUtilities` and the placement it shares with the CSS guard, `PLACEMENT_PROPERTY`, `PLACEMENT_VARS`, in `hub/scripts/css.js`) in `hub/test/page-css.test.js` and `src/components/shared.test.ts`, the states below in `hub/test/page-css.test.js`, and no page or app file placing a floating box (below: `FLOATING`, `FLOAT_PROPERTY`, `placeUtilities` in `hub/scripts/css.js`, read by `hub/test/page-css.test.js` and `src/components/shared.test.ts`, no exceptions); a page class in two pages, `hub/test/components-inventory.test.js`. Each guard lists its few exceptions with their reason (`exceptions()`, `hub/test/helpers.js`), fails on one no longer met, and proves it can fail on a planted case; an exception is a decision, never a fix: only the maintainer adds one, and the hooks stop a new one until he approves it (§7, The hooks in detail).
- **States** (2026-12-09): shown or hidden is the HTML `hidden` attribute, never a class (the names a class may not take: `SHOWN_CLASS`, `hub/test/page-css.test.js`); an animated reveal is one shared shown state: an element marked `data-reveal` is unseen and out of reach until `reveal()` shows it, fading at the theme's speed (`data-reveal="slow"`: its slow one), with whatever motion its page gives it (a floating box's: its builder's, Floating boxes below), none under reduced motion (Daily Reflection's cards, the Reader's side panel and toast, the app bar's tooltip). A shared component's state goes through its helper and ARIA (`setPressed`, `setChecked`, `selectOne`, `aria-expanded`). A brief sign — a button's short mark, a toast, a tooltip after a tap — stays one shared time, `BRIEF_MS` (`hub/src/timing.js`, the app's `@i360/timing`). A page's modes and its own pieces' states (`body.reading`) are the page's own; the same state name in two pages is a shared state. The app shows and hides by rendering.
- **Sizes** ([ADR 0075](adr/0075-controls-size-themselves.md)): every control sizes itself — its words, one shared padding, never shorter than `--i360-tap-min` — and takes the bar's control height in a bar; the rule is written once, at the end of `page-chrome.css`. A list row, and each disclosure level's heading (level 1 large, level 2 normal), is never bigger than the page's title where a page sets `--text-cap` (the app's science list, set by `Home.tsx`).
- **Builders:** `hub/src/components.js` — pure functions returning markup, used by the hub build (page HTML placeholders `<!--@@NAME …@@-->`, expanded by `hub/scripts/placeholders.js`; paired placeholders wrap the page's own contents, innermost first) and by page scripts (`fromMarkup()` in `page-chrome.js`). Attributes always in one order. `CLASS` exposes the few class names scripts need; nothing else writes a component class. A misspelled component, missing field or unknown icon meaning stops the build, as does any placeholder left in a finished page. `label` = title + aria-label; `title` = tooltip only; `class` = placement.
- **Two button families:** `button` (a pill, outlined or filled) and `ghostButton` (no pill, a fill when hovered, pressed or open; `menu` for one that opens a list; `ribbon`, its icon also filled in the ribbon's colour when pressed, the Reader's bookmark; `letter`, a sign of letters its script draws, bold in the page's font, the Reader's «أ−» «أ+») — each an icon and/or text, icon first, at least one (a button with neither is refused). ([ADR 0063](adr/0063-two-button-families.md)) A search box is `box('fieldBox')` holding an in-box `field`, with inside it only what acts on the query. ([ADR 0064](adr/0064-search-box-holds-query-actions.md))
- **Options and rows:** `chip` — an option on or off, with a tick box; `menu` for one that opens a list instead (no tick box: its label, then the dropdown icon; the pressed look while its list narrows something, `setChipOn`). `listItem` — a list row, its `icon` first when it has one, in the sciences' one colour (`--i360-link`, as a disclosure's icon); `check` makes it a row that ticks (a checkbox for screen readers, ticked, empty or a dash for «partly», three Lucide ticks; `setChecked`), with its own icon beside the tick.
- **Switches, tabs, pickers:** `toggleSwitch` — one for every two-way choice, no exceptions. A two-way switch shows a label on each side, or only the chosen side's (`labels: 'chosen'`) after its track, as a three-way switch shows its one. Which to show is a design choice: room, or matching a three-way switch beside it, for example. A label is its words, or its icon with a name; the chosen one is marked, a tap on a shown side chooses it; for screen readers a radio group named by the choice it makes (the words shown beside it, as Daily Reflection's «المذهب:», else its own: «فتح المصادر», «خدمات الجهاز»; not on/off, which can't say which side), its sides the options, the arrow keys moving between them; the track draws the choice and flips it on a tap, never focused or read (with one label shown, the other side stays a radio, unseen). No tooltip of its own: the side labels say it (the app's bar adds its brief one). Its track grey at the first side, green at the second; in a bar, one showing both labels tightens with the screen (knob, gap and icons), at 300 px taking the room a one-label switch does. And a three-way one (the app's store simulator): its icon and its name the chosen stop's, a button for screen readers, its track green at every stop. The knob's stop comes from its position (`setSwitch`, `wireSwitch`). `tabs` — a tab list, one chosen (`selectOne`), naming the panel it shows (`controls`), the arrow keys moving between the tabs (`arrowKeys`). `nativePicker` — a browser's own date or file picker, never seen itself, opened by the builder button beside it.
- **Field kinds:** `search` (search key, no autocomplete, corrections or spelling marks), `number` (numeric keyboard, its digits centred), `select` — the same behaviour everywhere.
- **Kinds and marks:** a pop-up's `dialog` kind (more room, words from the start: the app's dialogs) and `tooltip` kind (one line, small room: the app bar's floating note); a toolbar marked `data-highlight` takes the highlight's colour (the app's bar while it simulates a phone, the React `Toolbar`'s `highlight`). Every raised surface — pop-up, notice, card, toast — has the same rounded corners (`--i360-radius-lg`), one line or several.
- **Floating boxes** (2026-12-10): where a pop-up or a toast sits is its builder's — `box('popup')` / `Popup`, `box('toast')` / `Toast` — never its page's, which gives one only its size (no position, side, layer, margin or transform). A pop-up that is neither a dialog nor a tooltip names its `place`: `below` or `above` the box it opens from (its positioned container: Daily Reflection's language list and the CSE's sciences below their buttons, the app's ⋮ and ★ menus above its bar), `bar` (under the top bar and across it: the toolbar's ⋮ menu, `TOOLBAR_MENU`, a pop-up placed `bar`) or `bar-end` (under the top bar at its end: the Reader's search box). A tooltip sits above its item, centred, or from the item's end edge (`edge: 'end'`, a bar's outermost item). A toast sits at the bottom, centred, or raised above the app's bottom bar (`place: 'above-bar'`) by that bar's height as the app's home screen measures it (`--bottom-bar-h`, `Home.tsx`). A dialog is centred by its backdrop, the dim layer behind it (`box('backdrop')` / `Backdrop`). A side is the page's direction (`html[dir]`), never the box's own `dir`. ([ADR 0076](adr/0076-floating-boxes-placed-by-their-builder.md))
- **Room inside a box:** each component keeps its own padding — a card the page's gap twice, a book page (the card's `page` kind, the Reader's sheets) its reading margins, an inset md, the empty state md, a list or result row one shared padding (ADR 0075); a page gives none.
- **Page helpers** (`hub/src/page-chrome.js`): `setStatus` (a status line; on error it takes the notice's look), `setProgress` (a percent fills the bar, none shows the moving stripe; still with reduced motion), `setPressed`, `setChecked`, `setChipOn`, `setSheet` (a book page's `near` and `bookmarked`), `setLabel`, `setSwitch` and `wireSwitch` (their own module, `hub/src/switch.js`, its behaviour tested without a page), `selectOne` (one chosen among its siblings: a tab, a list's option), `arrowKeys` (the arrow keys, Home and End in a tab list or a list of options; the page's own keys never see them), `reveal` (the shared shown state; a page script never sets `data-shown` itself) — these three in their own module, `hub/src/states.js`, their behaviour tested without a page, `wireMenu` (its own module, `hub/src/menu.js`, shared with the app as `@i360/menu`: a button's pop-up menu: outside tap and Escape close it — Escape first, by capture — focus in on opening, back on Escape; an open menu past the screen's side is moved in), `wireSettingsButtons` (the theme and numerals buttons, redrawn on every change), `setupClose` (the ✕), `fittingToolbar` (its own module, `hub/src/toolbar.js`, shared with the app as `@i360/toolbar`).
- **The app's twins:** `src/components/shared.tsx` (alias `@i360/components`), each rendered and compared with its hub builder for the same inputs by `src/components/shared.test.ts`; no other app file writes a component class. Every app button has `type="button"`.
- **The complete list** — every shared component (builder, placeholder, classes, React twin, where used), the app's own React components and each page's own classes — is generated from the code on every hub build: [hub/COMPONENTS.md](../hub/COMPONENTS.md) ([ADR 0062](adr/0062-components-list-generated.md)) (`hub/scripts/list-components.js`; a test fails when it is out of date). The dev-only catalogue draws every shared component with its real builder, from its examples (`hub/scripts/component-samples.js`), in light, sepia and dark (`hub/tools/catalogue/`, written on every build, never deployed).
- **The pages' CSS as built** (`hub/scripts/css.js`): no comments (the Lucide credit kept), and `page-chrome.css` without the shared components a page never names; the app imports the whole file. One control reset for every clickable component (font, no underline, pointer) as a plain class rule — Tailwind's reset would outweigh a zero-weight one.
- **Icons by meaning:** `ICON_SEMANTICS` in `hub/src/icons.js` maps each meaning (camelCase) to its Lucide name — one meaning, one icon; one icon, one meaning; no near-duplicate meanings beyond `DISTINCT` (each with its reason) — all checked by `hub/test/icons.test.js`. Hub pages: every `<svg>` carries `data-icon` + `data-lucide`, checked and redrawn by `hub/scripts/icons.js`; page scripts import drawings by meaning from the build's `i360:icons` module (no `<svg>` in a page script — tested). The app: `src/lib/icons.ts` (fixed icons by meaning; only it and `src/lib/iconsLoader.ts` may import `lucide-react`), `iconsLoader.ts` for icons named by data (the sciences; an unknown name shows `badIcon`) — kept apart so Vite can split each icon into its own file. Every icon is hidden from screen readers; each control names itself.
- **Lucide's version:** `lucide-react` (app) and `lucide-static` (hub) are one release, pinned exactly and kept equal (`scripts/set-lucide-version.js`; a test fails if they differ). A rename then fails the tests at one line of `icons.js`; a removal fails the build. Updated on purpose, not on every release. ([ADR 0034](adr/0034-lucide-pinned-updated-on-purpose.md))
- **Science icons:** named in Baserow; checked against the pinned Lucide in the first-week Friday full run of each quarter (`hub/indexer/science-icons.js`: old names reported with their current name, unknown ones flagged; never stops a publish), and drawn into the CSE's catalog with every build.
- **Script names:** a script you run is verb first (`<verb>-<entity>`); a file imported or sourced is a noun.

#### The theme site and how a page uses it

| File (`hub/theme/`) | Role |
|---|---|
| `site/theme.css` | colour variables for light (the app's look), sepia and dark; every size, set once in the light block (the theme test's `SET_ONCE`); the dark colours a second time, for a page with no `data-theme` on a dark device (the bot's), written by `fallbacks.js`; `@font-face` (its Fonts section written by `fonts.js`) |
| `site/theme-loader.js` | the two shared choices; applies them, refreshes `theme.css` (`no-cache`), keeps a copy on the device |
| `early.js` | built into each page's `<head>` and the app's: storage cleanup, the saved theme and copy before anything draws (§6) |
| `fallbacks.js` | plain colours for derived values; `theme.css`'s second dark block; each page's built-in colours |
| `fonts.js`, `woff2.js` | the font check and update |
| `site/net.js`, `site/digits.js`, `site/storage.js` | links to `hub/src/`, so the hosted loader imports them from beside itself (a test fails if one becomes a copy) |
| `site/_headers` | CORS everywhere; the theme files `no-cache`; fonts a year, immutable |

- **A page** is built with the built-in colours, `early.js` inline, and the loader bundled into its script — so the theme button works offline and from disk; new colours and fonts arrive live, only a loader change needs a rebuild. The app likewise (`@i360/theme-loader`, `early.js` built into `index.html`). A page with `<html data-i360-lock="light">` always shows light.
- **The two shared choices** (one per site, followed live in other tabs) ([ADR 0035](adr/0035-app-takes-theme-switcher.md)): theme — system → light → sepia → dark (`i360.theme`); numerals — Western → Arabic-Indic → Persian/Urdu (`i360.numerals`; display only — search treats all three digit sets as equal). The buttons' text lives in the loader (`NUMERALS_SAMPLE`, `LABELS`), the numerals conversion too (`convertNumerals`, `watchNumerals`; the digit mapping is `digits.js`). Every digit a page or the app shows follows the choice, also text drawn later; version numbers use «٫» between digits in eastern numerals.
- **Derived colours** are written as plain colours per theme (`--i360-divider`, `--i360-fab-bg`, `--i360-code-stripe`, `--i360-quran-bg`); after changing a colour another is derived from, `fallbacks.js` rewrites the plain values (the tests and the hook's colour check stop while one is stale).
- **Code blocks** (the Reader, the bot) use the theme's code colour, like inline code as a box ([ADR 0055](adr/0055-code-blocks-follow-theme.md)).
- **Fonts:** from the `@fontsource` packages (split by script, so a page downloads only what it uses), in `site/fonts/<font>/<version>/` with the licence beside each; a new version gets a new folder (files are cached a year), the previous stays one update. The update keeps every character of the current font, every Quranic mark included.
- **A page's own rules** come after the shared file and win at equal weight, so a page never sets a look property there; Tailwind's reset (Daily Reflection, the app) loads after `page-chrome.css`, so the chip and filled-button rules add a `[type]` selector.

#### Toolbars and safe areas

- **One toolbar** (`page-chrome.css`, the app's too): a fixed bar at the top of each page; the app keeps its bottom bar beside its search box. In Arabic, from the right: the settings, the page's own controls, the title, ✕ at the far left (only inside the installed app, `Capacitor.isNativePlatform()`); other languages mirror. Variants are modifier classes (`toolbar-bottom`, `toolbar-sticky`), amounts are variables (older WebViews can't branch on a word in a variable). Every button is at least the bar's height wide where there's room, with a tap area the bar's full height; one text size on buttons. Folding is by measurement only (`fittingToolbar({ bar, fold })`: a bar lists what it folds, in order — items into a `<template data-slot>`, items hidden with a row in ⋮ shown for them (the app's, whose elements React owns), a flag class, or a density step; the engine keeps the first level that fits with every button at its narrowest, then widens them evenly). The title has the reading line height, so Amiri's marks aren't cut. Dividers between groups need `:has()`.
- **Safe areas:** content keeps clear of each edge by its inset (`env()`) plus one shared gap, `--safe-gap`. Classes: `safe-area` (a content area), `safe-area-top-bar` (under a toolbar), `safe-sides` (a full-width row, `--safe-level` for indent levels), `safe-edges` (a page of such rows). A page that takes one sets no padding of its own on those sides; positioned parts keep their own `env()`.

### Book format

The format the OCR engine exports, our own books on `lib` use, and the Reader and the CSE indexer read (`hub/src/book-format.js`, `BookFormat`). One file per book, Markdown.

| Item | Format |
|---|---|
| Page marker | `[ص X]` at the start of each page (a space, a digit, `-` or `?` after «ص», so `[صحيح]` or `[ص: 24]` stays text); `[ص -]` when no number is printed; `[ص ?]` plus a comment for a page not transcribed; a browser-printed web page's "N/M" footer label as `[ص N]` |
| Multi-volume books | `[ج N ص X]` (ج = the unit in which page numbering restarts, part or volume); plain `[ص X]` for a single volume. |
| Running header / footer | `<!-- ترويسة: … -->` under the page marker; other notes are HTML comments too — all hidden by readers |
| Footnotes | plain text below the page's last `---`, numbers as printed; the marker glued to its word: `كلمة(5)` (not Markdown's `[^1]`) |
| Item numbers | as printed: `13-`; a numbered list (`3.`) shows each line's own number |
| Paragraphs | printed lines joined into one line, a blank line between paragraphs; a single line break left inside a block is a real printed line break (title-page, imprint, a name with its title, signature or address lines) |
| Headings | `##` / `###` / `####`, only for text set as a heading |
| Bold | `**…**` for text printed in bold (not added to headings) |
| Tables | Markdown tables: header row, separator row, one row per printed row; first column = the table's first in reading order; cells verbatim, empty where the book leaves them empty; `<br>` for a line break in a cell (the only HTML besides comments). A table continuing at the top of a page gets an empty header row; short rows are padded |
| Mind maps / trees | nested lists, one `-` item per box, children indented two spaces, branches in reading order; a box's range and title joined by a colon |
| Other figures | a `[شكل]` line (`[شكل: caption]` only if one is printed — never an invented description), then its labels as a list, legend entries and scale values included; decorative pictures left out |
| Digits | Western digits throughout; a hyphen between two numbers becomes an en dash (`22–23`) |
| Quran quotations | `﴿…﴾ [السورة: 22–23]` in the canonical text; a partial quote corrected but not extended, with a verse number only where it reaches a verse's end; the book's own reference kept instead of ours; ۞ and ۩ taken out; a weak match left as printed with a comment. Whenever a quotation was replaced, the file ends with `<!-- نص القرآن الكريم: مشروع تنزيل — tanzil.net -->` (Tanzil's text is CC BY 3.0, verbatim copies only) |
| Text | verbatim, diacritics exactly as printed; hadith verbatim, never completed or corrected |

**How the Reader shows it:**

- Each marker starts a page; text before the first marker is a page of its own; the footer shows the printed label (`ج 2 · ص 12`). `[ص ?]` becomes a placeholder page «لم تُنسخ هذه الصفحة».
- Comments are hidden. Footnotes stay at the foot of their own page; a glued marker links to its note and back; several notes joined on one line are split again where the page's text cites the next note and no line of its own starts it.
- In the book format a single line break is a printed one; in other Markdown files it is a space, as standard.
- A table's column order follows its own language (header first), whatever the book's direction; a continuation table (an empty header row added at export) shows no header; a row longer than its header keeps its cells (Markdown would drop them); wide tables scroll sideways inside the page. Mind maps show their levels with guide lines at one text size.
- Raw HTML, Markdown links and images are shown as plain text, never run — except a plain `<br>`; only bare `http(s)` addresses become links, never one to this device (`localhost`) or to the page's own address. Text nested past `MAX_NESTING` (quotes, lists, bold), with more than `MAX_MARKS` bold marks in one paragraph, or that the Markdown parser fails on, is shown as it is written.
- The old `==Start pN==` … `==End pN==` format still opens; plain Markdown with no markers opens as one page.

### Monitoring

- **Health check** (`hub/scripts/check-health.js`, by `.github/workflows/health-check.yml` daily and by hand): the app and its three pages, the theme site, the Hijri Worker, the quran Worker, `lib`'s Quran manifest, Baserow, and one forwarder — each retried, with a time limit; a failure fails the run, and GitHub emails.
- **Workers Logs** on `dar-hijri` and `quran`, invocation logs off (their `wrangler.jsonc`). ([ADR 0070](adr/0070-monitoring-reads-nothing-about-users.md)) ⚠️ Never log anything about the requester — address, headers, query or body.
- **Check fonts** (`.github/workflows/check-fonts.yml`, monthly) fails on purpose when a newer font exists.
- **Code scanning:** CodeQL's default setup scans the default branch after a push, tests and build scripts included. An alert is fixed in code; a false alarm (today's are all inside `marked`) is dismissed on GitHub with its reason.
- **Dependency alerts:** Dependabot, with a known set kept open on purpose.
  ⚠️ Never `npm audit fix --force`: it upgrades packages past the chosen versions, likely breaking the app.

## 9. Architecture decisions

Why the system is the way it is: one record per decision in [docs/adr/](adr/README.md), listed there by number and by subject. Each record is linked here at the fact it explains.

## 10. Quality requirements

The quality goals (§1) as scenarios:

| Goal | Scenario | Where it's handled |
|---|---|---|
| Works on weak networks | Baserow is slow or down when the app starts | The saved copy is shown and loading retries; the update is not rolled back (§6; [ADR 0069](adr/0069-saved-settings-copy.md), [ADR 0022](adr/0022-readiness-after-data-load.md)) |
| Works on weak networks | A 3,000-page book opens on a phone | Built in slices, taps answered while it builds (§5, the Reader; [ADR 0042](adr/0042-big-books-built-in-slices.md)) |
| Consistency | A shared component changes | Its builder changes once; every page and the app's twin follow, and tests fail on a hand-written copy (§8) |
| Readable and accessible | A reader prefers Arabic-Indic numerals and a dark page | One choice applies to every page and the app, also to text drawn later (§8) |
| Readable and accessible | A browser older than the build targets opens the app | A short note instead of a blank page (§6; [ADR 0050](adr/0050-old-browsers-get-a-note.md)) |
| Private | A Worker fails | Its log holds the error, never the requester (§8, Monitoring; [ADR 0070](adr/0070-monitoring-reads-nothing-about-users.md)) |
| Maintainable by one person | A change is pushed | Tests and checks run first; one question releases only what differs; nothing differing, no question (§7) |

## 11. Risks and technical debt

Accepted limits, each stated where its fact is:

- **Not reached:** users inside mainland China, where archive.org — home of much of the source material — is blocked ([ADR 0017](adr/0017-china-access-out-of-scope.md)); HarmonyOS NEXT devices (§7, Platforms).
- **Shared free quotas:** going over takes every site of a project offline (§3).
- **Held dependencies:** Tailwind 3 and Vite 7 until a planned build-tools sprint ([ADR 0039](adr/0039-dependency-lines.md)); AGP 8 ([ADR 0007](adr/0007-agp9-capacitor9-wait.md)); a known set of build-time Dependabot alerts kept open (§8, Monitoring).
- **The web's reachability check** can warn about a site that works (§6; [ADR 0023](adr/0023-reachability-check-kept-on-web.md)).
- **The translator key** is in the bundle without restriction ([ADR 0011](adr/0011-client-keys-in-the-bundle.md)).
- **Xcode Cloud** can't move the phones' release tag, so the hook may offer the same bundle again (§7, The hooks in detail).
- **Big books** are still built whole in the background (§5, the Reader).
- **tanzil:** a change to its page or data formats breaks the quran page's reading or answers ([ADR 0059](adr/0059-tanzil-from-our-address.md)).

## 12. Glossary

| Term | Meaning |
|---|---|
| `i360dbs`, `i360dbc`, `i360dbq` | The three Baserow tables: the sciences and their resources, the app's settings (one row), the Quran exegesis index (§5, Data) |
| `Edition`, `Version`, `Revision` | `i360dbc` fields: a change of `Edition` re-downloads the sciences, of `Revision` the exegesis index; `Version` is the release record (§5, Data) |
| Science (major, intermediate, minor) | The three levels of the science list |
| The hub | `hub/`: the pages' sources, the shared theme and modules, the Workers, the CSE indexer (§5, The repo) |
| Own pages | Daily Reflection, the Reader and the CSE, built by the hub into the app's `public/` and opened in the app's own view (`OWN_PAGES`) |
| `lib` | The Worker serving the CSE's index, our own books and the Quran data (§5, Data) |
| The CSE | The app's full-text book search, `/cse` (§5); "Google PSE" is the app's Google search fallback |
| Theme site | The `theme` Worker: `theme.css`, the theme loader, the fonts (§8) |
| OTA, OtaKit | Over-the-air bundles of the web app for the installed apps, through OtaKit (§6) |
| Runtime version | The native version an OTA bundle is for: `package.json`'s version (§6) |
| Fingerprint, `released/<target>` | What a target would ship, compared with the tag of its last release to decide what differs (§7) |
| Preview channel | The Firebase preview of a push, deployed before any release (§7) |
| Saved copy | The last `i360dbc` load kept on the device, shown while Baserow can't be reached (§6) |
| Book format | The Markdown format of the OCR engine's exports, our books and the Reader (§8) |
| ADR | A decision record in `docs/adr/` (§9) |
