# i360إ — الموسوعة الإسلامية

إi360 تطبيق إسلامي موسوعي للعلوم الإسلامية الأساسية بشكل متكامل مختصر بسيط

An Arabic-only Islamic knowledge app: apps, websites and books organised by Islamic science, in one right-to-left interface. One codebase for the web and the Android, iOS and Huawei apps.

- **Web:** https://i36o.web.app/ — with the Markdown Reader (`/md/`), the book search (`/cse/`) and the Daily Reflection (`/day/`), also inside the installed app
- **Support:** https://i36o.wordpress.com
- **How it's built:** [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — the system, the repo's folders, the release pipeline
- **Release notes:** [CHANGELOG.md](CHANGELOG.md) (from v0.13.0, the React rewrite); the SAP Build Apps (AppGyver) history up to v0.12.4: [docs/README-AppGyver.md](docs/README-AppGyver.md)

## Working on it

Node at the version in `package.json`'s `engines`.

```
npm ci                 # the app's packages
npm run dev            # the app, locally
npm test               # the app's tests (Vitest)
npm run lint           # ESLint
npm run build          # type check + production build into dist/
npm run lucide -- <v>  # Lucide's version, for the app and the hub together

cd hub && npm ci       # the hub's packages
npm test               # ESLint, then the hub's tests
npm run build          # the hub pages into public/, the quran page, hub/COMPONENTS.md and the catalogue
```

**Install the git hooks once per clone** — every commit and push goes through them (what they do: [docs/ARCHITECTURE.md §9](docs/ARCHITECTURE.md#9-releasing)):

```
printf '#!/usr/bin/env bash\nexec bash "$(git rev-parse --show-toplevel)/scripts/pre-push-hook.sh" "$@"\n' > .git/hooks/pre-push && chmod +x .git/hooks/pre-push
printf '#!/usr/bin/env bash\nexec bash "$(git rev-parse --show-toplevel)/scripts/pre-commit-hook.sh" "$@"\n' > .git/hooks/pre-commit && chmod +x .git/hooks/pre-commit
```

Secrets live in `.env` (see `.env.example`). ⚠️ Never give a secret a `VITE_` prefix: that puts it into the app's bundle.

### In `hub/`

- **Never edit the built pages** in `public/day|md|cse/` or `hub/quran/site/i360/` by hand: edit `hub/src/`, then build (the commit hook builds for you). Their security policy allows only the exact scripts they were built with, so a hand edit makes the browser block them.
- **A colour change:** edit `theme/site/theme.css`; if another colour is derived from it, run `node theme/fallbacks.js --write` (the tests stop while one is stale). The push offers to publish the theme.
- **Fonts:** `npm run check-fonts` reports; `npm run update-fonts` downloads a newer Amiri / Amiri Quran into a new version folder, checks that every character of the current font is still there, rewrites the Fonts section of `theme.css`, runs the tests and commits on its own — then push as usual. Anything that goes wrong is shown with its cause, and a half-done update is undone. The monthly check fails on purpose when a newer font exists.
- **Workers by hand** (normally through the push hook's release question; a Worker published by hand is offered again by the next push, which only re-publishes it): `set -a && source ../.env && set +a && npm run publish-theme` (likewise `publish-hijri`, `publish-quran`, `publish-lib`). Updating `wrangler`: read its changelog, change the version in the `publish-*` lines of `package.json`, dry-run each with `-- --dry-run`.
- **Forwarders:** `npm run deploy-forwarders` (a bare `firebase deploy --only hosting` in `hub/` stops at once and deploys nothing).
- **Our own books:** copy the export into `library/books/` (plain Latin letters, digits and hyphens in the file name, e.g. `fatawa-v5.md` — it appears in links), commit and push; the CSE index workflow publishes it to `lib` on its next run, or now: Actions → CSE index → Run workflow, `links`. From a terminal, `gh workflow run cse-index.yml -f check=links` needs `gh` signed in with your own account (the Codespace's token can't start workflows: `unset GITHUB_TOKEN && gh auth login`). Link to a book: `https://i36o.web.app/md/?file=books/NAME.md`, to a page `#p=45` (or `#p=2:45` for volume 2).
- **The CSE indexer locally** (with `BASEROW_KEY`, the read-only token, in `hub/.env`): `npm run inventory` (new and failed links; `-- --all` every link), `npm run index` (a full check into `indexer/dist/`; `-- --check links`, `-- --refresh <link>` or `all`, `-- --previous dist`), `npm run search -- "…"` (`--exact`, `--word`).
- **The city table:** `node scripts/day-cities.js --zones` rereads the time-zone database; `--names` fills missing names from Open-Meteo (needs the network).
- **Browser checks:** [hub/tools/compare/README.md](hub/tools/compare/README.md).

## Licence notes

Fonts: Amiri and Amiri Quran (SIL Open Font License 1.1, licence beside each version on the theme site). Icons: Lucide (ISC) and Simple Icons (CC0). Qur'an text in the library's books (from the OCR engine) and on the quran page: Tanzil (CC BY 3.0).
