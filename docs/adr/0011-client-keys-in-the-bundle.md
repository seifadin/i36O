# 0011. Client keys in the bundle: Baserow read-only, translator accepted

- **Date:** 2026-08-19
- **Status:** Accepted
- **Topic:** data

## Context

The app runs only in the client, so any value given to it is extractable from its bundle. It needs a Baserow token and a translator key.

## Decision

The bundled Baserow token is read-only (create, update and delete off); writing uses a separate key that only the push hook holds. The translator key is accepted in the bundle without restriction. The search engine ID and Firebase's client values are public by design.

## Alternatives

- A server-side proxy for the keys: a Cloudflare Worker would fit the free-only rule, and stays the option if the translator key is ever abused.
- Restricting the translator key in Azure: means leaving the global endpoint.

## Consequences

Extracting the Baserow token gives nothing beyond what the app shows. A secret never gets a `VITE_` prefix, which would put it in the bundle (CONTRIBUTING.md).
