# 0073. ARCHITECTURE.md follows arc42; the commit scopes stay as its subject tags

- **Date:** 2026-12-04
- **Status:** Accepted
- **Topic:** system

## Context

ARCHITECTURE.md had grown its own eleven sections, one per part of the system, so a reader had to learn its layout before finding anything. The commit scopes, the decision records' topics and the backlog's groups already named those parts, and records were checked against the scopes.

## Decision

The sections follow arc42's twelve. The commit scopes are kept unchanged as subject tags, and a Subjects table at the top maps each tag to the one section that holds its facts.

## Alternatives

- Keep the own layout: no shared template for a reader to rely on.
- Rename the scopes after arc42's sections: a scope names what a commit changed, while one part of the system appears in several arc42 views; it would also rewrite every record's topic and the backlog's groups.

## Consequences

A new scope needs a row in the Subjects table. The records, the backlog and git history keep their tags as they were.
