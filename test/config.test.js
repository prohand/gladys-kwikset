import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_CONFIG,
  MAX_REFRESH_INTERVAL,
  MIN_REFRESH_INTERVAL,
  SESSION_KEYS,
  normalizeConfig,
  sessionConfig,
} from '../src/config.js';

test('normalizeConfig returns the defaults when called with no argument', () => {
  const config = normalizeConfig();
  for (const [key, value] of Object.entries(DEFAULT_CONFIG)) {
    assert.equal(config[key], value, key);
  }
  assert.deepEqual(config.session, {
    email: null,
    refreshToken: null,
    refreshTokenSecondary: null,
  });
});

test('normalizeConfig trims the e-mail and keeps the password as typed', () => {
  const config = normalizeConfig({ email: '  me@example.com ', password: ' p4ss ' });
  assert.equal(config.email, 'me@example.com');
  assert.equal(config.password, ' p4ss ');
});

test('normalizeConfig coerces and bounds the numbers coming from a form', () => {
  const config = normalizeConfig({ refresh_interval: '120', battery_low_threshold: '15' });
  assert.equal(config.refresh_interval, 120);
  assert.equal(config.battery_low_threshold, 15);
  assert.equal(normalizeConfig({ refresh_interval: 5 }).refresh_interval, MIN_REFRESH_INTERVAL);
  assert.equal(normalizeConfig({ refresh_interval: 99999 }).refresh_interval, MAX_REFRESH_INTERVAL);
  assert.equal(normalizeConfig({ refresh_interval: 'abc' }).refresh_interval, 60);
  assert.equal(normalizeConfig({ battery_low_threshold: 90 }).battery_low_threshold, 50);
});

test('the stored session round-trips through the config', () => {
  const stored = sessionConfig({
    email: 'me@example.com',
    refreshToken: 'r1',
    refreshTokenSecondary: 'r2',
  });
  assert.deepEqual(normalizeConfig(stored).session, {
    email: 'me@example.com',
    refreshToken: 'r1',
    refreshTokenSecondary: 'r2',
  });
});

test('an empty session clears every stored key with an empty string', () => {
  const cleared = sessionConfig();
  assert.deepEqual(Object.keys(cleared).sort(), Object.values(SESSION_KEYS).sort());
  assert.ok(Object.values(cleared).every((value) => value === ''));
  assert.equal(normalizeConfig(cleared).session.refreshToken, null);
});
