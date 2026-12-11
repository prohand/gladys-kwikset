import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEVICE_FEATURE_CATEGORIES,
  DEVICE_FEATURE_TYPES,
  DEVICE_POLL_FREQUENCIES,
} from '@gladysassistant/integration-sdk';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { buildDiscoveredDevices, createPoller } from '../src/devices/index.js';
import {
  FEATURE,
  LOCK_STATES,
  buildLockDevice,
  deviceIdFromExternalId,
  lockIds,
  parseBattery,
  parseLockState,
} from '../src/devices/lock.js';

const gladys = createFakeGladys();
const LOCKS = [
  { deviceId: 'dev-front', name: 'Front door' },
  { deviceId: 'dev-back', name: 'Back door' },
];

test('Gladys accepts the discovery payload', async () => {
  // The SDK fake checks the payload like the host API does: external_id
  // prefix, known category/type/unit, poll_frequency, feature columns...
  const fresh = createFakeGladys();
  await fresh.publishDiscoveredDevices(buildDiscoveredDevices(fresh, LOCKS));
  assert.equal(fresh.fake.discoveredDevices.length, LOCKS.length);
});

test('every feature carries the columns Gladys needs to create it', () => {
  // Gladys stores these columns NOT NULL: a missing one fails only when the
  // user clicks "Add" (HTTP 422 "t_device_feature.min cannot be null").
  for (const device of buildDiscoveredDevices(gladys, LOCKS)) {
    for (const feature of device.features) {
      const where = `${device.name} / ${feature.name ?? feature.external_id}`;
      assert.ok(typeof feature.name === 'string' && feature.name.length > 0, `${where}: name`);
      assert.ok(Number.isFinite(feature.min), `${where}: min must be a finite number`);
      assert.ok(Number.isFinite(feature.max), `${where}: max must be a finite number`);
      assert.ok(feature.min <= feature.max, `${where}: min must not exceed max`);
      assert.equal(typeof feature.read_only, 'boolean', `${where}: read_only`);
      assert.equal(typeof feature.has_feedback, 'boolean', `${where}: has_feedback`);
    }
  }
});

test('a lock is a controllable lock/binary feature plus a battery level', () => {
  const device = buildLockDevice(gladys, LOCKS[0]);
  const ids = lockIds(gladys, 'dev-front');
  assert.equal(device.external_id, ids.device);
  assert.equal(device.name, 'Front door');
  const lock = device.features.find((f) => f.external_id === ids.feature(FEATURE.LOCK));
  assert.equal(lock.category, DEVICE_FEATURE_CATEGORIES.LOCK);
  assert.equal(lock.type, DEVICE_FEATURE_TYPES.LOCK.BINARY);
  assert.equal(lock.read_only, false);
  const battery = device.features.find((f) => f.external_id === ids.feature(FEATURE.BATTERY));
  assert.equal(battery.category, DEVICE_FEATURE_CATEGORIES.BATTERY);
  assert.equal(battery.read_only, true);
  assert.equal(battery.max, 100);
});

test('locks are polled once a minute by Gladys', () => {
  const device = buildLockDevice(gladys, LOCKS[0]);
  assert.equal(device.should_poll, true);
  assert.equal(device.poll_frequency, DEVICE_POLL_FREQUENCIES.EVERY_MINUTES);
});

test('external ids come from the Kwikset device id, never from the name', () => {
  const renamed = buildLockDevice(gladys, { deviceId: 'dev-front', name: 'Renamed' });
  assert.equal(renamed.external_id, buildLockDevice(gladys, LOCKS[0]).external_id);
  const ids = buildDiscoveredDevices(gladys, LOCKS).map((d) => d.external_id);
  assert.equal(new Set(ids).size, ids.length);
});

test('deviceIdFromExternalId routes an external_id back to its lock', () => {
  const { device } = lockIds(gladys, 'dev:with:colons');
  assert.equal(deviceIdFromExternalId(gladys, device), 'dev:with:colons');
  assert.equal(deviceIdFromExternalId(gladys, 'ext:other:lock:x'), null);
  assert.equal(deviceIdFromExternalId(gladys, lockIds(gladys, '').device), null);
  assert.equal(deviceIdFromExternalId(gladys, undefined), null);
});

test('parseLockState normalizes the door status reported by the cloud', () => {
  assert.equal(parseLockState({ doorstatus: 'Locked' }), LOCK_STATES.LOCKED);
  assert.equal(parseLockState({ doorstatus: 'UNLOCKED' }), LOCK_STATES.UNLOCKED);
  assert.equal(parseLockState({ doorstatus: 'Jammed' }), LOCK_STATES.JAMMED);
  assert.equal(parseLockState({ doorstatus: 'Unknown' }), LOCK_STATES.UNKNOWN);
  assert.equal(parseLockState({}), LOCK_STATES.UNKNOWN);
});

test('parseBattery clamps the level and ignores a missing one', () => {
  assert.equal(parseBattery({ batterypercentage: 85 }), 85);
  assert.equal(parseBattery({ batterypercentage: '42' }), 42);
  assert.equal(parseBattery({ batterypercentage: 140 }), 100);
  assert.equal(parseBattery({ batterypercentage: null }), null);
  assert.equal(parseBattery({ batterypercentage: 'n/a' }), null);
  assert.equal(parseBattery({}), null);
});

test('the poller reads a device at the refresh interval of the config', async (t) => {
  t.mock.timers.enable({ apis: ['Date'] });
  const pollDevice = createPoller();
  let reads = 0;
  const read = async () => {
    reads += 1;
  };
  assert.equal(await pollDevice('lock-1', 300, read), true, 'the first poll reads');
  for (let minute = 1; minute < 5; minute += 1) {
    t.mock.timers.tick(DEVICE_POLL_FREQUENCIES.EVERY_MINUTES);
    assert.equal(await pollDevice('lock-1', 300, read), false, `skipped at ${minute} min`);
  }
  // Gladys' tick may land a little early: the read is still due.
  t.mock.timers.tick(DEVICE_POLL_FREQUENCIES.EVERY_MINUTES - 50);
  assert.equal(await pollDevice('lock-1', 300, read), true, 'read again at 5 min');
  assert.equal(reads, 2);
});

test('the poller retries a failed read at the next poll', async (t) => {
  t.mock.timers.enable({ apis: ['Date'] });
  const pollDevice = createPoller();
  await assert.rejects(
    pollDevice('lock-1', 60, async () => {
      throw new Error('cloud down');
    }),
    /cloud down/,
  );
  assert.equal(await pollDevice('lock-1', 60, async () => {}), true, 'not delayed');
});
