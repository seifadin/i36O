# 0058. Every displayed date goes through dates.js

- **Date:** 2026-11-17
- **Status:** Accepted
- **Topic:** app

## Context

A numeric date reversed with Arabic-Indic digits only: they have a different bidi class from Western and Persian digits, so a single hyphen between them doesn't join one run, even inside a left-to-right isolate. Fixing it place by place meant remembering it each time.

## Decision

Every date the app and the pages show is written by `hub/src/dates.js`: numeric dates year first, in a left-to-right isolate with a left-to-right mark on each side of each hyphen, and the long forms. Never by hand.

## Alternatives

- Fix each place as found: the bug returns with each new date.
- Day-first numeric dates: not the form sought in Arabic.

## Consequences

One place to fix. A copied timestamp in a report stays plain (no marks). OtaKit's update code is not a date of ours and stays as OtaKit writes it.
