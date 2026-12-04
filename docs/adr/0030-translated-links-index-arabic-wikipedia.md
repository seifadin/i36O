# 0030. Google-translated Wikipedia links index the Arabic article

- **Date:** 2026-10-16
- **Status:** Accepted
- **Topic:** cse

## Context

Some Baserow links are Google-translated copies of English Wikipedia pages (`*.translate.goog`). Google translates in the browser, so a download gets the English text. Baserow links are used exactly as stored.

## Decision

Such a link indexes Wikipedia's own Arabic article, found through the source article's language links; results link to that article, and the Baserow link stays as listed. No Arabic article → not indexed, with that reason. Other `*.translate.goog` links are not indexed.

## Alternatives

- Index the downloaded page: English text in an Arabic search.
- Change the links in Baserow: Baserow's links stay as they are.

## Consequences

A result can link to a page other than the one Baserow lists.
