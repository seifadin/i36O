# 0040. Prayer times are calculated on the device

- **Date:** 2026-10-22 (Ramadan and polar days 2026-12-31)
- **Status:** Accepted
- **Topic:** day

## Context

Daily Reflection took prayer times from AlAdhan and the position from GPS and a reverse-geocoding service. Checked against official times, `adhan-js` on the device matched AlAdhan within one or two minutes everywhere; with standard methods both were ten minutes early for Fajr in Kuala Lumpur, which tuned settings would fix.

## Decision

`adhan` calculates on the device, for the city's own time zone, with the method of the city's country (Adhan's standard methods only). The city is the device time zone's main city, or one picked by name through Open-Meteo's geocoding. No GPS. Beyond 48° north or south, Fajr and Isha keep to a seventh of the night, the rule Adhan recommends for the far north, taken for the far south too.

Two rules on top of the method, both published ones:

- **Isha in Ramadan, Saudi Arabia only:** 120 minutes after Maghrib instead of Umm al-Qura's 90, as the Ministry of Islamic Affairs announces each year; Ramadan by the Umm al-Qura calendar. Other countries with the same method keep 90: the timetables found for Yemen and Bahrain don't add it.
- **A day whose times have no right order** (some days of the far north and south; where Adhan's times for the nearest day with a sunrise and a sunset are in order, they stay): day and night are divided in the same proportions as at latitude 45°, the Islamic Fiqh Council's rule (Makkah, 9th session, 1406 AH). With a sunrise and a sunset that day, the city's own day and night are divided so; without them, which the rule doesn't detail, 45°'s whole day is taken at the city's own solar noon. The choice is made once a day for both madhabs, so the madhab changes Asr alone; a Hanafi Asr before the standard one is out of order too.

## Alternatives

- AlAdhan's API: a network dependency for a calculation the device can do.
- Tuned per-country settings: closer in Malaysia and Indonesia, but no longer a published standard.
- Adhan's own polar rules (the nearest city or day): over a full year, 17 of the built-in cities still had times out of order.
- GPS: would need a native release, and sends a position.

## Consequences

Only a typed city name leaves the device. Some countries' official times differ by a few minutes.
