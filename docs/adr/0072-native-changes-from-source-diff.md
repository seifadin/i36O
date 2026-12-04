# 0072. Native changes are judged from the source diff

- **Date:** 2026-11-30
- **Status:** Accepted
- **Topic:** release

## Context

The version and store questions came up for native files changed in comments only. A phone binary can't be fingerprinted like the web ([0071](0071-fingerprints-decide-releases.md)): iOS isn't built on Linux, and Android's builds differ every time.

## Decision

Where the output can be built, it is compared; native files are compared as sources instead: a change in whole-line comments only asks neither the version nor the store question. Anything in doubt asks.

## Alternatives

- A comment parser per language: more code for little gain.
- Always ask on native files: questions with no release behind them.

## Consequences

A comment after code, or a line inside a multi-line comment, asks as before — the safe direction.
