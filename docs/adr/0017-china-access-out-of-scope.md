# 0017. Access from mainland China is out of scope

- **Date:** 2026-09-02
- **Status:** Accepted
- **Topic:** system

## Context

Much of the app's source material is on archive.org, which is blocked in mainland China, as are several search engines. Baidu, Sogou and 360 Search were unusable for the test; the Chinese engines' Arabic coverage stayed untested, since every test query was itself an archive.org search.

## Decision

Access from inside mainland China is not pursued. It is a content-hosting problem, not a search one; Huawei services versus Google services is a device question, unrelated.

## Alternatives

- Mirror the source material on a host reachable in China: archive.org's free hosting, progressive loading of large scans and OCR search are hard to replace for free.

## Consequences

A problem report with a China time zone points at this known limit first ([0015](0015-manual-problem-reports.md)).
