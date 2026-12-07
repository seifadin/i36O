// The sun and the moon in the sky, for Daily Reflection's qibla card: where each one is (degrees
// from true north, clockwise, and above the horizon), how much of the moon is lit, and the two
// moments a year the sun stands over the Kaaba. Short standard formulas, accurate to a fraction of
// a degree for the sun and to about half a degree for the moon — plenty for facing a direction by
// eye. After the formulas published at aa.quae.nl (Astronomy Answers, "Position of the Sun" and
// "Position of the Moon"), in the arrangement of Jean Meeus's Astronomical Algorithms.

const RAD = Math.PI / 180;
const DAY_MS = 86400000;
const J1970 = 2440588;
const J2000 = 2451545;
const OBLIQUITY = RAD * 23.4397;          // the earth's tilt
const EARTH_RADIUS_KM = 6378.14;
const SUN_DISTANCE_KM = 149598000;

export const KAABA = Object.freeze({ lat: 21.4225, lng: 39.8262 });

const toDays = (date) => date.valueOf() / DAY_MS - 0.5 + J1970 - J2000;

const rightAscension = (l, b) => Math.atan2(Math.sin(l) * Math.cos(OBLIQUITY) - Math.tan(b) * Math.sin(OBLIQUITY), Math.cos(l));
const declination = (l, b) => Math.asin(Math.sin(b) * Math.cos(OBLIQUITY) + Math.cos(b) * Math.sin(OBLIQUITY) * Math.sin(l));
const siderealTime = (d, lw) => RAD * (280.46061837 + 360.98564736629 * d) - lw;   // Greenwich mean sidereal time, less the longitude

// Seen from a place: degrees from north, clockwise, and degrees above the horizon.
function place(d, lat, lng, ra, dec) {
  const lw = RAD * -lng, phi = RAD * lat, H = siderealTime(d, lw) - ra;
  const fromSouth = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(dec) * Math.cos(phi));
  const altitude = Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H));
  return { azimuth: (fromSouth / RAD + 180 + 360) % 360, altitude };
}

// The air lifts what is near the horizon a little (radians in, radians out).
function refraction(h) {
  const x = Math.max(h, 0);
  return 0.0002967 / Math.tan(x + 0.00312536 / (x + 0.08901179));
}

// The sun: its apparent place (Meeus, chapter 25, the lower accuracy: about 0.01°) — close enough
// to tell which day it passes nearest over the Kaaba, where two days can differ by two minutes of arc.
function sunCoords(d) {
  const T = d / 36525;
  const M = RAD * (357.52911 + 35999.05029 * T);
  const C = (1.914602 - 0.004817 * T) * Math.sin(M) + 0.019993 * Math.sin(2 * M) + 0.000289 * Math.sin(3 * M);
  const omega = RAD * (125.04 - 1934.136 * T);
  const lambda = RAD * (280.46646 + 36000.76983 * T + C - 0.00569 - 0.00478 * Math.sin(omega));
  const eps = RAD * (23.439291 - 0.0130042 * T + 0.00256 * Math.cos(omega));
  return { dec: Math.asin(Math.sin(eps) * Math.sin(lambda)), ra: Math.atan2(Math.cos(eps) * Math.sin(lambda), Math.cos(lambda)) };
}

export function sun(date, lat, lng) {
  const d = toDays(date), c = sunCoords(d), p = place(d, lat, lng, c.ra, c.dec);
  return { azimuth: p.azimuth, altitude: (p.altitude + refraction(p.altitude)) / RAD };
}

// The moon
function moonCoords(d) {
  const L = RAD * (218.316 + 13.176396 * d), M = RAD * (134.963 + 13.064993 * d), F = RAD * (93.272 + 13.229350 * d);
  const l = L + RAD * 6.289 * Math.sin(M), b = RAD * 5.128 * Math.sin(F);
  return { ra: rightAscension(l, b), dec: declination(l, b), dist: 385001 - 20905 * Math.cos(M) };
}

// Where the moon is, as seen from the ground (its nearness lowers it by up to a degree), and the
// part of it that is lit (0 new … 1 full).
export function moon(date, lat, lng) {
  const d = toDays(date), m = moonCoords(d), p = place(d, lat, lng, m.ra, m.dec);
  const h = p.altitude - Math.asin(EARTH_RADIUS_KM / m.dist * Math.cos(p.altitude));
  const s = sunCoords(d);
  const phi = Math.acos(Math.sin(s.dec) * Math.sin(m.dec) + Math.cos(s.dec) * Math.cos(m.dec) * Math.cos(s.ra - m.ra));
  const inc = Math.atan2(SUN_DISTANCE_KM * Math.sin(phi), m.dist - SUN_DISTANCE_KM * Math.cos(phi));
  return { azimuth: p.azimuth, altitude: (h + refraction(h)) / RAD, lit: (1 + Math.cos(inc)) / 2 };
}

// The sun's noon over a meridian on the UTC day of `date`: when its hour angle is zero (two steps
// from 12:00 local mean time are enough), and its declination then (degrees).
function solarNoon(date, lng) {
  let t = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), 12) - lng / 15 * 3600000;
  for (let i = 0; i < 3; i++) {
    const d = toDays(new Date(t)), c = sunCoords(d);
    const H = ((siderealTime(d, RAD * -lng) - c.ra) / RAD % 360 + 540) % 360 - 180;   // degrees west of the meridian
    t -= H / 360.98564736629 * DAY_MS;
  }
  return { at: new Date(t), dec: sunCoords(toDays(new Date(t))).dec / RAD };
}

// The two moments in `year` the sun stands over the Kaaba: noon at Makkah on the day its
// declination is nearest the Kaaba's latitude — once as the sun climbs north (late May), once as it
// returns (mid-July). At those moments every shadow where the sun is up points away from the qibla.
export function kaabaMoments(year) {
  const best = [null, null];
  for (let day = 0; day < 366; day++) {
    const noon = solarNoon(new Date(Date.UTC(year, 0, 1 + day, 9)), KAABA.lng);
    if (noon.at.getUTCFullYear() !== year) continue;
    const half = noon.at.getUTCMonth() < 5 || (noon.at.getUTCMonth() === 5 && noon.at.getUTCDate() < 21) ? 0 : 1;   // before / after the June solstice
    const off = Math.abs(noon.dec - KAABA.lat);
    if (noon.dec > KAABA.lat - 2 && (!best[half] || off < best[half].off)) best[half] = { at: noon.at, off };
  }
  return best.filter(Boolean).map((b) => b.at);
}

// How far, in degrees, to turn from `from` to reach `to`: positive = clockwise (to the right),
// negative = to the left; −180 < result ≤ 180.
export function turn(from, to) {
  const t = ((to - from) % 360 + 540) % 360 - 180;
  return t === -180 ? 180 : t;
}
