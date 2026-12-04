# 0024. Nothing in the report path awaits before the clipboard write

- **Date:** 2026-10-03
- **Status:** Accepted
- **Topic:** app

## Context

WebKit allows a clipboard write only within the user's tap; after an `await` — a native bridge call especially — it refuses. Reading the OTA build at tap time once silently broke the copy on iPhones, worst on the crash screen, where the copy can be the only way out.

## Decision

The OTA build is read once at start-up and cached; the report is built and copied synchronously in the tap. Nothing in the report path may `await` before the clipboard write.

## Alternatives

- `clipboard.write()` with a promise-based `ClipboardItem`: reported refused on some Safari versions where `writeText()` works.

## Consequences

A report made before the start-up read finishes says `OTA build: unknown` rather than a value nobody read.
