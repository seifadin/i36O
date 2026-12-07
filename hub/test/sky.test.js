import test from 'node:test';
import assert from 'node:assert/strict';
import * as Sky from '../src/sky.js';

// Reference values from Wolfram|Alpha (checked 2026-12-07).
const CAIRO = [30.0444, 31.2357];
const near = (got, want, tol, what) => assert.ok(Math.abs(got - want) <= tol, `${what}: ${got} (want ${want} ± ${tol})`);

test('the sun from Cairo, 2026-12-07 10:00 UTC', () => {
  const s = Sky.sun(new Date('2026-12-07T10:00:00Z'), ...CAIRO);
  near(s.azimuth, 183.9221, 0.05, 'azimuth');
  near(s.altitude, 37.226, 0.1, 'altitude');
});

test('the moon from Cairo, 2026-12-07 10:00 UTC', () => {
  const m = Sky.moon(new Date('2026-12-07T10:00:00Z'), ...CAIRO);
  near(m.azimuth, 204.430, 0.5, 'azimuth');
  near(m.altitude, 30.472, 0.5, 'altitude');
  near(m.lit, 0.0328, 0.02, 'lit');
});

test('the sun over the Kaaba: the nearer day, at noon in Makkah', () => {
  // 2026: May 28 (3.9′ off; May 27 5.8′), July 15 (3.9′; July 16 5.8′). 2027: July 16 (3.5′; July 15 6.1′).
  const day = (d) => d.toISOString().slice(0, 10);
  const [may26, jul26] = Sky.kaabaMoments(2026), [, jul27] = Sky.kaabaMoments(2027);
  assert.deepEqual([day(may26), day(jul26), day(jul27)], ['2026-05-28', '2026-07-15', '2027-07-16']);
  // About 12:18 and 12:27 Makkah time (09:18, 09:27 UTC).
  near(may26.getUTCHours() * 60 + may26.getUTCMinutes(), 9 * 60 + 18, 1, 'May time (min)');
  near(jul26.getUTCHours() * 60 + jul26.getUTCMinutes(), 9 * 60 + 27, 1, 'July time (min)');
  // Seen from the Kaaba then, the sun is all but straight overhead.
  assert.ok(Sky.sun(may26, Sky.KAABA.lat, Sky.KAABA.lng).altitude > 89.8);
});

test('turning from one direction to another: right positive, left negative', () => {
  assert.equal(Sky.turn(350, 10), 20);
  assert.equal(Sky.turn(10, 350), -20);
  assert.equal(Sky.turn(0, 180), 180);
  assert.equal(Sky.turn(90, 270), 180);
  assert.equal(Sky.turn(136, 136), 0);
});
