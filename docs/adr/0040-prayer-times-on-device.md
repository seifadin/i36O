# 0040. Prayer times are calculated on the device

- **Date:** 2026-10-22
- **Status:** Accepted
- **Topic:** day

## Context

Daily Reflection took prayer times from AlAdhan and the position from GPS and a reverse-geocoding service. Checked against official times, `adhan-js` on the device matched AlAdhan within one or two minutes everywhere; with standard methods both were ten minutes early for Fajr in Kuala Lumpur, which tuned settings would fix.

## Decision

`adhan` calculates on the device, for the city's own time zone, with the method of the city's country (Adhan's standard methods only). The city is the device time zone's main city, or one picked by name through Open-Meteo's geocoding. No GPS.

## Alternatives

- AlAdhan's API: a network dependency for a calculation the device can do.
- Tuned per-country settings: closer in Malaysia and Indonesia, but no longer a published standard.
- GPS: would need a native release, and sends a position.

## Consequences

Only a typed city name leaves the device. Some countries' official times differ by a few minutes.
