# 0012. HarmonyOS NEXT is out of scope

- **Date:** 2026-08-19
- **Status:** Accepted
- **Topic:** system

## Context

HarmonyOS NEXT, on new Huawei devices since 2025, no longer runs Android apps. AppGallery Connect accepts only native ArkTS/ArkUI apps there: no PWA submission, and Quick Apps relied on the removed Android layer. React Native for HarmonyOS exists but is heavier than this app needs.

## Decision

The Huawei app targets Android-based devices only (EMUI, HarmonyOS up to 4).

## Alternatives

- If ever pursued: a thin ArkTS shell embedding ArkWeb, pointed straight at the live web app — minimal ArkTS, but a separate native submission flow and re-implemented share and OTA bridges; its Linux build path is documented but unproven.
- React Native for HarmonyOS: heavier, with partial WebView parity.

## Consequences

New Huawei devices are reached only through the web app.
