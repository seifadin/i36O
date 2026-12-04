# 0026. The CSE searches a trigram index built ahead of time

- **Date:** 2026-10-14
- **Status:** Accepted
- **Topic:** cse

## Context

The CSE searches the full text of the books linked in Baserow: 0.5–2 MB of text each, on hosts that mostly forbid cross-site reads (CORS).

## Decision

A Node indexer builds a trigram index of the normalised text ahead of time; the page looks up a query's trigrams and confirms each candidate page with the same search rules as the Reader (`search-core.js`).

## Alternatives

- Search live in the browser: too much text, and most hosts can't be read from the page at all.
- A word index: no substring search.

## Consequences

Substring, diacritics-exact and whole-word searches all work, with snippets. A query needs at least three normalised characters (a 1–2 letter query matches nearly every page anyway); the Reader keeps two.
