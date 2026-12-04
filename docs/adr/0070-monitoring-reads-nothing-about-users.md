# 0070. Monitoring reads nothing about users

- **Date:** 2026-11-29
- **Status:** Accepted
- **Topic:** monitoring

## Context

The only sign of a broken service was a user's report.

## Decision

A daily health check asks the app, its pages and every Worker as a visitor would, from a scheduled workflow; the Workers that run code keep their own logs with invocation logs off. Nothing about the requester is ever logged.

## Alternatives

- Analytics or request logs: records of who asked, for questions a health check answers.

## Consequences

A failure fails the workflow run and GitHub emails. Per-request detail isn't available when debugging.
