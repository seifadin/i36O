# Contributing to i360إ

How to work on the repo. How the system works and why: [ARCHITECTURE.md](ARCHITECTURE.md).

## Working on it

Node at the version in `package.json`'s `engines`.

```sh
npm ci                 # the app's packages
npm run dev            # the app, locally
npm test               # the app's tests (Vitest)
npm run lint           # ESLint (when it runs: ARCHITECTURE.md §7, Tests in the hook)
npm run build          # type check + production build into dist/
npm run lucide -- <v>  # Lucide's version, for the app and the hub together

cd hub && npm ci       # the hub's packages
npm test               # ESLint, then the hub's tests
npm run build          # the hub pages into public/, the quran page, hub/COMPONENTS.md, the catalogue, the ADR index
npm run adrs           # only the ADR index (docs/adr/README.md)
npm run changelog      # only CHANGELOG.md's generated part (the commit hook writes it anyway)
npm run allow-lists    # only hub/ALLOW-LISTS.md, from the hub's and the app's tests (a new line: below)
```

**Install the git hooks once per clone** — every commit and push goes through them, on every branch and worktree: each shim runs the script in the main worktree (what they do: [ARCHITECTURE.md §7](ARCHITECTURE.md#releasing)):

```sh
printf '#!/usr/bin/env bash\nexec bash "$(dirname "$(git rev-parse --path-format=absolute --git-common-dir)")/scripts/pre-push-hook.sh" "$@"\n' > .git/hooks/pre-push && chmod +x .git/hooks/pre-push
printf '#!/usr/bin/env bash\nexec bash "$(dirname "$(git rev-parse --path-format=absolute --git-common-dir)")/scripts/pre-commit-hook.sh" "$@"\n' > .git/hooks/pre-commit && chmod +x .git/hooks/pre-commit
printf '#!/usr/bin/env bash\nexec bash "$(dirname "$(git rev-parse --path-format=absolute --git-common-dir)")/scripts/commit-msg-hook.sh" "$@"\n' > .git/hooks/commit-msg && chmod +x .git/hooks/commit-msg
```

⚠️ `--no-verify` is never used on a commit, a merge or a push: a hook that's wrong is fixed, never skipped.

**A new allow-list entry** (a guard's exception: [ARCHITECTURE.md §8](ARCHITECTURE.md#components-and-icons)) is added to its guard's `exceptions()` list, then `npm run allow-lists` in `hub/` writes it into `hub/ALLOW-LISTS.md`, committed with it. The new line stops the commit and the push until the maintainer approves it: he commits with `I360_ALLOW_ENTRY=1 git commit …`, a one-command prefix, never `export`ed; the commit-msg hook then writes the entries' fingerprint as the commit's `Allow-list-entry:` trailer. A commit the push hook stops (a rebase or an amend changed what is new) is approved again with `I360_ALLOW_ENTRY=1 git commit --amend --no-edit`. Only the maintainer decides; an agent never sets it. A push also stops when the guards' lists and `hub/ALLOW-LISTS.md` differ: run `npm run allow-lists` and commit it.

**`gh` in a Codespace:** the Codespace's own token can't start workflows or read Dependabot alerts (HTTP 403). `unset GITHUB_TOKEN && gh auth login` (GitHub.com · HTTPS · Authenticate Git: No · login with a web browser) signs `gh` in with your own account, for that terminal only — a new terminal brings the Codespace's token back. Or use the Actions page.

Secrets live in `.env` (see `.env.example`). ⚠️ Never give a secret a `VITE_` prefix: that puts it into the app's bundle.

### In `hub/`

- **Never edit the built pages** in `public/day|md|cse/` or `hub/quran/site/i360/` by hand: edit `hub/src/`, then build (the commit hook builds for you). Their security policy allows only the exact scripts they were built with, so a hand edit makes the browser block them.
- **A colour change:** edit `theme/site/theme.css`, then run `node theme/fallbacks.js --write`, which updates what is worked out from it (the tests stop while any of it is stale). The push offers to publish the theme.
- **Fonts:** `npm run check-fonts` reports; `npm run update-fonts` downloads a newer Amiri / Amiri Quran into a new version folder, checks that every character of the current font is still there, rewrites the Fonts section of `theme.css`, runs the tests and commits on its own — then push as usual. Anything that goes wrong is shown with its cause, and a half-done update is undone. The monthly check fails on purpose when a newer font exists.
- **Workers by hand** (normally through the push hook's release question; a Worker published by hand is offered again by the next push, which only re-publishes it): `set -a && source ../.env && set +a && npm run publish-theme` (likewise `publish-hijri`, `publish-quran`, `publish-lib`). Updating `wrangler`: read its changelog, change the version in the `publish-*` lines of `package.json`, dry-run each with `-- --dry-run`.
- **Forwarders:** `npm run deploy-forwarders` (a bare `firebase deploy --only hosting` in `hub/` stops at once and deploys nothing).
- **Our own books:** copy the export into `library/books/` (plain Latin letters, digits and hyphens in the file name, e.g. `fatawa-v5.md` — it appears in links), commit and push; the CSE index workflow publishes it to `lib` on its next run, or now: Actions → CSE index → Run workflow, `links`. From a terminal, `gh workflow run cse-index.yml -f check=links` needs `gh` signed in with your own account (`gh` in a Codespace, above). Link to a book: `https://i36o.web.app/md/?file=books/NAME.md`, to a page `#p=45` (or `#p=2:45` for volume 2).
- **The CSE indexer locally** (with `BASEROW_KEY`, the read-only token, in `hub/.env`): `npm run inventory` (new and failed links; `-- --all` every link), `npm run index` (a full check into `indexer/dist/`; `-- --check links`, `-- --refresh <link>` or `all`, `-- --previous dist`), `npm run search -- "…"` (`--exact`, `--word`).
- **The city table:** `node scripts/day-cities.js --zones` rereads the time-zone database; `--names` fills missing names from Open-Meteo (needs the network).
- **Browser checks:** [hub/tools/compare/README.md](../hub/tools/compare/README.md) ([ADR 0056](adr/0056-comparison-tools-in-repo.md)).

## Test builds

```sh
npm run build
OTA_CHANNEL=development npx cap sync android     # or: ios
cd android && ./gradlew assembleRelease          # or: cd ios && bundle exec fastlane ios build_release
```

⚠️ `OTA_CHANNEL=development` goes on `npx cap sync`, never on `npm run build` (which never reads `capacitor.config.ts`), as a one-command prefix, never `export`ed ([ADR 0014](adr/0014-ota-channel-one-command-prefix.md)). Check before building: the compiled `capacitor.config.json` must show `"channel": "development"`. OtaKit replaces any fresh install with what is live on its channel, so uninstall before testing channel behaviour; never upgrade-install over a build from another channel. `npx cap sync` copies `dist/`, never `src/`: build before every sync. Real releases (the push hook's store path, `deploy_apple`) never set it; they re-sync without it and stop if a `channel` key survives.

## Commits

`type(scope): label`, in English (Conventional Commits: Documentation, below). The allowed types and scopes are in `hub/.commitlintrc.json`; the commit-msg hook checks every message against it.

- **Scope:** the subject the change belongs to ([ARCHITECTURE.md](ARCHITECTURE.md#subjects), Subjects); left out when the change has none.
- **`feat` and `fix` are written for users:** what they will notice, with Arabic interface text quoted as shown (e.g. `fix(quran): «تفسير» says when the browser blocks the new tab`). These subjects become the release notes. The other types are written for developers, and a change users can't notice is never `feat` or `fix`.
- **The body:** only the event that prompted the change (and `implements ADR NNNN` when it does). Never how things work or why they are this way: those have their own places (Documentation, below).
- **The changelog trailer:** a `feat` goes under Added and a `fix` under Fixed; one that belongs elsewhere ends its body with a trailer line, `Changelog: Changed`, `Changelog: Removed` or `Changelog: Security`, and one users won't notice after all with `Changelog: skip`. The commit-msg hook refuses any other value.
- **The co-author trailer:** a commit made with Claude ends with a `Co-authored-by:` line naming the Claude model that worked on it and `noreply@anthropic.com` (e.g. `Co-authored-by: Claude Opus 5.5 <noreply@anthropic.com>`), so GitHub lists Claude among the contributors.

## Documentation

Each question has one place; everywhere else points to it (file and section), never copies it.

| Question | Its one place | Standard |
|---|---|---|
| What i360إ is, and where to find it | [README.md](../README.md) | — |
| What the system is and how it works, including accepted limitations | [ARCHITECTURE.md](ARCHITECTURE.md), edited in the same commit as the code it describes | arc42; C4 levels 1–2, drawn in Mermaid |
| The data: tables, fields, book format | [ARCHITECTURE.md §5](ARCHITECTURE.md#data) (Data), [§8](ARCHITECTURE.md#book-format) (Book format) | — |
| Why it is this way: decisions, the alternatives rejected, things decided against | `docs/adr/`: one decision per file; its index, [adr/README.md](adr/README.md), is generated | ADR, in Michael Nygard's format plus Alternatives |
| How to do it: setup, commits, test builds, releasing | this file | Conventional Commits |
| Reporting a vulnerability | [SECURITY.md](SECURITY.md) | GitHub's security policy file |
| Help for users | the support site, linked from [README.md](../README.md) | — |
| What's live where | git tags: `released/<target>`, moved by the push hook ([ARCHITECTURE.md §7](ARCHITECTURE.md#releasing)); `vX.Y.Z` on the commit each store version was built from, never moved | SemVer, for `vX.Y.Z` |
| What users got | the top of [CHANGELOG.md](../CHANGELOG.md), generated from the `feat` and `fix` subjects by every commit (a commit's entry appears with the next one); below it, the hand-written record up to 2026-12-02 | Keep a Changelog; SemVer |
| How it got here | git history | — |

Not kept as documents, for a one-person project: requirements, user stories and acceptance criteria (planning is kept outside the repo), API specifications (the Workers answer only i360إ's own pages; their requests: [ARCHITECTURE.md §5](ARCHITECTURE.md#5-building-block-view)), runbooks (the commands are in this file and in [ARCHITECTURE.md §7](ARCHITECTURE.md#releasing)).

The standards, in short:

- **[arc42](https://arc42.org/overview):** a 12-section template for describing a software architecture, from goals and constraints to risks and a glossary. It's usually paired with C4 diagrams.
- **[C4 model](https://c4model.com/):** architecture diagrams at four zoom levels: system context, containers, components, code.
- **[Mermaid](https://mermaid.js.org/):** diagrams written as text in Markdown, rendered by GitHub.
- **[Architecture Decision Records (ADR)](https://adr.github.io/):** one short file per significant decision, recording its context, the decision and its consequences, in Michael Nygard's format.
- **[Conventional Commits](https://www.conventionalcommits.org/):** commit messages as `type(scope): description`, so tools can read what kind of change each one is.
- **[Keep a Changelog](https://keepachangelog.com/):** a changelog written for people, newest first, grouped by version under Added, Changed, Removed, Fixed and Security.
- **[Semantic Versioning (SemVer)](https://semver.org/):** a three-part MAJOR.MINOR.PATCH number that signals breaking changes, new backward-compatible features and bug fixes, respectively; text after a `+` is build metadata and never changes the order.

- **Decision records:** written for a decision that had real alternatives and that a later change might propose again. A record's decision is never changed in place: only its status line moves, and a changed decision gets a new record that supersedes the old one. Its wording may be corrected where it misstates the decision as made. ARCHITECTURE.md links the record at the fact it explains. A new record takes the next number; its format is in the header of `hub/scripts/list-adrs.js`, whose test fails on a record it can't read.
- **Subjects are the shared key:** the commit scopes, the decision records' topics and the backlog's groups are one set of subject tags, each mapped to its place in [ARCHITECTURE.md](ARCHITECTURE.md#subjects) (Subjects), so one name finds a topic everywhere.
- **Code is a place:** a value is named by its constant and file, never copied. A generated file (`hub/COMPONENTS.md`, `docs/adr/README.md`, CHANGELOG.md's top part, the built pages) is build output, not a place.
- **Code comments say what;** why goes in a decision record.
- **A warning sits where its fact is stated.** A fact that must be copied carries, at its owner, a warning that names the copy.
- **Before writing a fact, find its owner;** if it has one, point there.
