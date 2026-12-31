// scripts/check-build-settings.mjs: a build without its data settings is stopped before it ships.
import test from 'node:test';
import assert from 'node:assert/strict';
import { REQUIRED, missingSettings } from '../../scripts/check-build-settings.mjs';

const whole = Object.fromEntries(REQUIRED.map((name) => [name, name === 'VITE_BASEROW_URL' ? 'https://api.example.org/' : '1']));

test('every setting is needed, and its value: empty or blank counts as missing', () => {
  assert.deepEqual(missingSettings(whole), []);
  assert.deepEqual(missingSettings({}), REQUIRED);
  for (const name of REQUIRED) {
    assert.deepEqual(missingSettings({ ...whole, [name]: ' ' }), [name]);
  }
});

test('the address must be a valid https one', () => {
  for (const url of ['undefined', 'api.example.org', 'http://api.example.org/']) {
    assert.deepEqual(missingSettings({ ...whole, VITE_BASEROW_URL: url }), ['VITE_BASEROW_URL'], url);
  }
});
