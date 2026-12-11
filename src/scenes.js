// -----------------------------------------------------------------------------
// Scene actions (manifest `scene_actions`, SDK v0.14+, Gladys 5.1+).
//
// Locking or unlocking ONE lock needs no action of its own: the lock feature
// is a standard Gladys device feature, driven by the core "Control a device"
// action. These actions add what the core cannot do:
//   - lock_all_locks: lock every lock of the account in one step (bedtime,
//     leaving home), and say how many moved;
//   - refresh_locks: read every lock now, then gate the next actions on the
//     outputs ("if a lock is still unlocked, send a notification").
//
// `fields` arrive resolved by the core; the handler resolves the declared
// `outputs`. Throwing fails this action only, the scene goes on.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';

const logger = createLogger({ name: 'scenes' });

export const SCENE_ACTIONS = {
  async lock_all_locks(hub) {
    logger.info('Scene action lock_all_locks');
    const { locked, failed } = await hub.lockAll();
    const summary = hub.summary();
    return {
      locked_count: locked,
      failed_count: failed,
      all_locked: summary.total > 0 && summary.locked === summary.total,
    };
  },

  async refresh_locks(hub) {
    logger.info('Scene action refresh_locks');
    const summary = await hub.refreshAll();
    return {
      all_locked: summary.total > 0 && summary.locked === summary.total,
      unlocked_count: summary.unlocked,
      jammed_count: summary.jammed,
      // -1 when no lock reports its battery: outputs are scalars, never null.
      lowest_battery: summary.lowestBattery ?? -1,
    };
  },
};
