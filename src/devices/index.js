// -----------------------------------------------------------------------------
// Device registry.
//
// The integration has one device type, the Kwikset lock (./lock.js), with one
// Gladys device per lock of the account. This module builds the discovery
// payload and paces the polls.
// -----------------------------------------------------------------------------

import { DEVICE_POLL_FREQUENCIES } from '@gladysassistant/integration-sdk';
import { buildLockDevice } from './lock.js';

/**
 * Build the discovery payload for Gladys: one device per known lock.
 * @param {Iterable<{ deviceId: string, name: string }>} locks
 */
export function buildDiscoveredDevices(gladys, locks) {
  return [...locks].map((lock) => buildLockDevice(gladys, lock));
}

// Gladys' poll ticks drift by a few milliseconds: a read due within the next
// half-minute runs now, so a 300 s interval does not slip to 360 s.
const POLL_TOLERANCE_MS = DEVICE_POLL_FREQUENCIES.EVERY_MINUTES / 2;

/**
 * Create the poll pacer. Gladys polls a device at most once a minute; the
 * slower interval the user chose (`refresh_interval`, in seconds) is applied
 * by skipping the polls in between, so it can change at any time without
 * re-creating the devices.
 *
 * `pollDevice(externalId, intervalSeconds, read)` resolves `true` when `read`
 * ran, `false` when the poll was skipped. A read that throws is retried at
 * the next poll.
 */
export function createPoller() {
  const lastReads = new Map();
  return async function pollDevice(externalId, intervalSeconds, read) {
    const now = Date.now();
    const lastRead = lastReads.get(externalId);
    if (lastRead !== undefined && now - lastRead < intervalSeconds * 1000 - POLL_TOLERANCE_MS) {
      return false;
    }
    await read();
    lastReads.set(externalId, now);
    return true;
  };
}
