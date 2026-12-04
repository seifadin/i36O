# 0045. CSE results start collapsed and are checked when opened

- **Date:** 2026-10-26
- **Status:** Accepted
- **Topic:** cse

## Context

Exact counts need each candidate page's text, confirmed against the search rules; a broad search across many books means several MB of downloads.

## Decision

Every science found shows at once, closed, with an approximate count from the index alone; a group is confirmed only when opened, then shows its exact count and its results 20 at a time. A lone science or sub-group opens by itself.

## Alternatives

- Exact counts everywhere, in the background: downloads the text of every book involved.
- Open groups in order until about 20 results show: an empty group disappeared once checked.

## Consequences

Counts are approximate until a group is opened; "expand all" checks everything, as asked.
