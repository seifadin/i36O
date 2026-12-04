# 0038. One release question; automatic for what nobody sees

- **Date:** 2026-10-21 (the Workers joined on 2026-11-30)
- **Status:** Accepted
- **Topic:** release

## Context

The web, the phones' OTA bundle and the Workers can each be released alone, and separate questions let them drift apart: a new `theme.css` beside old pages, the website on one version and the app on another. The hook also once published Workers on a comment-only push without asking.

## Decision

Checks and the preview run automatically; what users would see is asked once. One question releases everything that differs — the Workers first (pages read the theme live), then the web, then the phones. Checks stop the push; a failed release only warns. Workers are published only from the repo: through this question, or by hand with its manual command (CONTRIBUTING.md), never from anywhere else.

## Alternatives

- A question per target: drift.
- Release automatically: an OTA update can't be pulled back, so "n", check the preview, then release is the safer order for a visible change.

## Consequences

A declined target is offered again on the next push ([0071](0071-fingerprints-decide-releases.md)). A native change brings its own store and OTA questions.
