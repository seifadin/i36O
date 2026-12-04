# 0057. An address naming a missing page gives way to the page shown

- **Date:** 2026-11-16
- **Status:** Accepted
- **Topic:** reader

## Context

A Reader address such as `#p=abc`, a letter the book lacks, or `#n=` past the end stayed in the address while the Reader showed another page.

## Decision

The address is rewritten to name the page actually shown; valid labels, letters included, are unchanged.

## Alternatives

- Accept numbers only: would break lettered front-matter pages (`[ص أ]`).

## Consequences

A copied address always opens the page the reader saw.
