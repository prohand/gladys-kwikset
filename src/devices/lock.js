// -----------------------------------------------------------------------------
// Device type: KWIKSET SMART LOCK
//
// One Gladys device per lock of the Kwikset account, with two features:
//   - the bolt: a lock/binary actuator (1 = locked, 0 = unlocked), polled
//     from the cloud and driven through it;
//   - the battery level, in percent.
//
// External ids are built from the `deviceid` the Kwikset cloud gives the lock:
// never from its name, which the user can change in the Kwikset app.
// -----------------------------------------------------------------------------

import {
  DEVICE_FEATURE_CATEGORIES,
  DEVICE_FEATURE_TYPES,
  DEVICE_FEATURE_UNITS,
  DEVICE_POLL_FREQUENCIES,
} from '@gladysassistant/integration-sdk';

export const LOCK_DEVICE_TYPE = 'lock';

// Feature keys: part of the external ids, so they never change.
export const FEATURE = {
  LOCK: 'lock',
  BATTERY: 'battery',
};

// Bolt states the cloud reports in `doorstatus` (case varies).
export const LOCK_STATES = {
  LOCKED: 'locked',
  UNLOCKED: 'unlocked',
  JAMMED: 'jammed',
  UNKNOWN: 'unknown',
};

// Gladys value of the lock/binary feature.
export const LOCKED_VALUE = 1;
export const UNLOCKED_VALUE = 0;

export function lockIds(gladys, deviceId) {
  return gladys.externalIds(LOCK_DEVICE_TYPE, String(deviceId));
}

/**
 * The Kwikset `deviceid` behind a lock device external_id, or null when the
 * external_id belongs to no lock of this integration.
 */
export function deviceIdFromExternalId(gladys, externalId) {
  const prefix = lockIds(gladys, '').device;
  if (typeof externalId !== 'string' || !externalId.startsWith(prefix)) {
    return null;
  }
  const deviceId = externalId.slice(prefix.length);
  return deviceId.length > 0 ? deviceId : null;
}

/** Normalize the `doorstatus` of a device read to one of LOCK_STATES. */
export function parseLockState(info) {
  const raw = String(info?.doorstatus ?? info?.lockstatus ?? '')
    .trim()
    .toLowerCase();
  if (raw === LOCK_STATES.LOCKED || raw === LOCK_STATES.UNLOCKED || raw === LOCK_STATES.JAMMED) {
    return raw;
  }
  return LOCK_STATES.UNKNOWN;
}

/** The battery level (0-100) of a device read, or null when absent. */
export function parseBattery(info) {
  const value = Number(info?.batterypercentage);
  if (info?.batterypercentage === undefined || info?.batterypercentage === null) {
    return null;
  }
  if (!Number.isFinite(value)) {
    return null;
  }
  return Math.min(100, Math.max(0, Math.round(value)));
}

/** The Gladys value of a lock state, or null when it has none (jammed, unknown). */
export function lockStateValue(state) {
  if (state === LOCK_STATES.LOCKED) {
    return LOCKED_VALUE;
  }
  if (state === LOCK_STATES.UNLOCKED) {
    return UNLOCKED_VALUE;
  }
  return null;
}

/**
 * The discovery payload of a lock.
 * @param {object} lock `{ deviceId, name }`
 */
export function buildLockDevice(gladys, lock) {
  const ids = lockIds(gladys, lock.deviceId);
  return {
    name: lock.name || `Kwikset ${lock.deviceId}`,
    external_id: ids.device,
    // Polled once a minute by Gladys; the refresh interval of the config is
    // applied by skipping polls (see createPoller in ./index.js).
    should_poll: true,
    poll_frequency: DEVICE_POLL_FREQUENCIES.EVERY_MINUTES,
    features: [
      {
        name: 'Lock',
        external_id: ids.feature(FEATURE.LOCK),
        category: DEVICE_FEATURE_CATEGORIES.LOCK,
        type: DEVICE_FEATURE_TYPES.LOCK.BINARY,
        min: 0,
        max: 1,
        read_only: false,
        // The cloud reports the bolt position: the next poll confirms it.
        has_feedback: true,
        keep_history: true,
      },
      {
        name: 'Battery',
        external_id: ids.feature(FEATURE.BATTERY),
        category: DEVICE_FEATURE_CATEGORIES.BATTERY,
        type: DEVICE_FEATURE_TYPES.BATTERY.INTEGER,
        unit: DEVICE_FEATURE_UNITS.PERCENT,
        min: 0,
        max: 100,
        read_only: true,
        has_feedback: false,
        keep_history: true,
      },
    ],
  };
}
