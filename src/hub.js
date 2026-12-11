// -----------------------------------------------------------------------------
// Kwikset hub: the Kwikset session and the state of the locks, shared by the
// device handlers (index.js), the scene actions (src/scenes.js) and the
// dashboard widget (src/widgets.js).
//
// Responsibilities:
//   - sign-in (e-mail + password, then the verification code Kwikset sends),
//     session storage through `gladys.setConfig` and restoration at startup;
//   - discovery of the locks of every home of the account;
//   - polling: bolt state and battery, published only when they change;
//   - commands: lock / unlock, with a short confirmation window so a poll
//     that lands before the bolt moved does not revert the state;
//   - scene triggers, fired on what the cloud reports, never as a consequence
//     of a command Gladys sent (a scene bound to the event would loop).
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import { KwiksetAuthError, KwiksetClient } from './kwikset.js';
import { normalizeConfig, sessionConfig } from './config.js';
import { buildDiscoveredDevices, createPoller } from './devices/index.js';
import {
  FEATURE,
  LOCK_STATES,
  deviceIdFromExternalId,
  lockIds,
  lockStateValue,
  parseBattery,
  parseLockState,
} from './devices/lock.js';
import { MESSAGES, signedInMessage } from './messages.js';

const logger = createLogger({ name: 'kwikset' });

// Scene trigger keys, as declared in the manifest `scene_triggers` field.
// Keys are forever: scenes store them.
export const SCENE_TRIGGERS = {
  LOCK_STATE_CHANGED: 'lock_state_changed',
  BATTERY_LOW: 'battery_low',
  SESSION_EXPIRED: 'session_expired',
};

// After a command, the polls that still report the former state are ignored
// this long: the cloud needs a few seconds to reach the lock.
export const COMMAND_CONFIRMATION_MS = 30_000;

// An unchanged battery level is re-sent this often, so it stays recently
// dated in Gladys.
const HEARTBEAT_MS = 30 * 60 * 1000;

// Widget nudge (declared in src/widgets.js, injected to avoid an import cycle).
let refreshWidget = () => {};
export function onLocksChanged(callback) {
  refreshWidget = callback;
}

const sameEmail = (a, b) => Boolean(a) && Boolean(b) && a.toLowerCase() === b.toLowerCase();

export class KwiksetHub {
  /**
   * @param {import('@gladysassistant/integration-sdk').GladysIntegration} gladys
   * @param {object} [options]
   * @param {typeof fetch} [options.fetch] HTTP client of the Kwikset cloud (tests)
   */
  constructor(gladys, { fetch } = {}) {
    this.gladys = gladys;
    this.fetch = fetch;
    this.config = normalizeConfig();
    this.client = null;
    // deviceId -> { deviceId, serial, name, homeId, state, battery, pending }
    this.locks = new Map();
    this.user = null;
    this.poller = createPoller();
    // The session_expired trigger fires once per lost session.
    this.expiryReported = false;
  }

  // --- Configuration and session ---------------------------------------------

  createClient(session) {
    return new KwiksetClient({
      ...(this.fetch ? { fetch: this.fetch } : {}),
      ...session,
      onTokens: (tokens) => this.persistSession(tokens),
    });
  }

  /**
   * Apply a configuration received from Gladys. A change of account e-mail
   * drops the current session; the stored session is restored when it
   * belongs to the configured account.
   */
  async configure(rawConfig) {
    const next = normalizeConfig(rawConfig);
    const previousEmail = this.client?.email ?? null;
    this.config = next;
    const { session } = next;

    if (this.client && previousEmail && !sameEmail(previousEmail, next.email)) {
      logger.info('The Kwikset account changed: signing out');
      this.client.signOut();
      this.client = null;
      this.locks.clear();
      this.user = null;
      await this.persistSession({});
    }
    if (!this.client) {
      const stored =
        session.refreshToken && sameEmail(session.email, next.email)
          ? {
              email: session.email,
              refreshToken: session.refreshToken,
              refreshTokenSecondary: session.refreshTokenSecondary,
            }
          : { email: next.email || null };
      this.client = this.createClient(stored);
    }
  }

  async persistSession(tokens) {
    await this.gladys.setConfig(sessionConfig(tokens));
  }

  get signedIn() {
    return Boolean(this.client?.hasSession);
  }

  /** 'connected' | 'verification' | 'signed_out' */
  get connectionState() {
    if (this.signedIn) {
      return 'connected';
    }
    return this.client?.pendingVerification ? 'verification' : 'signed_out';
  }

  /**
   * Startup (and every reconnection to Gladys): reuse the stored session,
   * discover the locks and report the connection status.
   */
  async start() {
    if (!this.signedIn) {
      let message = MESSAGES.missingCredentials;
      if (this.config.email && this.config.password) {
        // Keep saying why after a lost session, through the config echoes.
        message = this.expiryReported ? MESSAGES.sessionExpired : MESSAGES.signInRequired;
      }
      await this.gladys.setConnectionStatus(false, message);
      await this.gladys.publishDiscoveredDevices([]);
      return;
    }
    try {
      await this.discover();
      await this.gladys.setConnectionStatus(true);
    } catch (err) {
      await this.handleFailure(err);
    }
  }

  /** "Sign in" action: resolves the message shown under the button. */
  async signIn() {
    const { email, password } = this.config;
    if (!email || !password) {
      return MESSAGES.missingCredentials;
    }
    if (!this.client || !sameEmail(this.client.email, email)) {
      this.client = this.createClient({ email });
    }
    const { verification } = await this.client.login(email, password);
    if (verification) {
      await this.gladys.setConnectionStatus(false, this.codeSentMessage());
      return this.codeSentMessage();
    }
    return this.afterSignIn();
  }

  codeSentMessage() {
    return this.client?.pendingVerification === 'phone'
      ? MESSAGES.codeSentPhone
      : MESSAGES.codeSentEmail;
  }

  /** "Verify the code" action. */
  async verifyCode(code) {
    if (!this.client?.pendingVerification) {
      return MESSAGES.noPendingSignIn;
    }
    await this.client.verify(code);
    return this.afterSignIn();
  }

  async afterSignIn() {
    this.expiryReported = false;
    this.user = null;
    await this.gladys.setConnectionStatus(true);
    const locks = await this.discover();
    return signedInMessage(locks.length);
  }

  /**
   * Route a failure: a refused session signs out (and fires
   * `session_expired` once), anything else is logged and kept for a retry.
   */
  async handleFailure(err) {
    if (err instanceof KwiksetAuthError) {
      logger.warn(`Kwikset session refused: ${err.message}`);
      const hadSession = this.signedIn;
      this.client?.signOut();
      await this.persistSession({ email: this.config.email });
      await this.gladys.setConnectionStatus(false, MESSAGES.sessionExpired);
      if (hadSession && !this.expiryReported) {
        this.expiryReported = true;
        await this.gladys.publishSceneEvent(SCENE_TRIGGERS.SESSION_EXPIRED, {
          email: this.config.email,
        });
      }
      refreshWidget();
      return;
    }
    logger.error('Kwikset cloud request failed', err);
    await this.gladys.setConnectionStatus(false, MESSAGES.cloudUnreachable);
  }

  // --- Discovery ---------------------------------------------------------------

  /** List the locks of every home and publish them. Resolves the locks. */
  async discover() {
    if (!this.signedIn) {
      await this.gladys.publishDiscoveredDevices([]);
      return [];
    }
    const homes = await this.client.getHomes();
    const found = new Map();
    for (const home of homes) {
      if (!home?.homeid) {
        continue;
      }
      for (const device of await this.client.getHomeDevices(home.homeid)) {
        if (!device?.deviceid) {
          continue;
        }
        const known = this.locks.get(device.deviceid);
        found.set(device.deviceid, {
          deviceId: device.deviceid,
          serial: device.serialnumber || known?.serial || null,
          name: device.devicename || known?.name || `Kwikset ${device.deviceid}`,
          homeId: home.homeid,
          state: known?.state,
          battery: known?.battery ?? null,
          pending: known?.pending ?? null,
        });
      }
    }
    this.locks = found;
    logger.info(`${found.size} Kwikset lock(s) found`);
    await this.gladys.publishDiscoveredDevices(buildDiscoveredDevices(this.gladys, found.values()));
    refreshWidget();
    return [...found.values()];
  }

  /** The lock behind a Gladys device external_id, discovering it if needed. */
  async findLock(externalId) {
    const deviceId = deviceIdFromExternalId(this.gladys, externalId);
    if (!deviceId) {
      return null;
    }
    if (!this.locks.has(deviceId) && this.signedIn) {
      await this.discover();
    }
    return this.locks.get(deviceId) ?? null;
  }

  // --- Polling -----------------------------------------------------------------

  /** onPoll: read the lock at the configured refresh interval. */
  async pollDevice(device) {
    return this.poller(device.external_id, this.config.refresh_interval, async () => {
      const lock = await this.findLock(device.external_id);
      if (lock) {
        await this.refreshLock(lock.deviceId);
      }
    });
  }

  /** Read one lock from the cloud and publish what changed. */
  async refreshLock(deviceId) {
    try {
      const info = await this.client.getDevice(deviceId);
      if (info) {
        await this.applyReading(deviceId, info);
      }
    } catch (err) {
      await this.handleFailure(err);
      throw err;
    }
  }

  /** Read every lock. Resolves the summary. */
  async refreshAll() {
    if (!this.signedIn) {
      throw new KwiksetAuthError('Not signed in to Kwikset');
    }
    if (this.locks.size === 0) {
      await this.discover();
    }
    for (const deviceId of this.locks.keys()) {
      await this.refreshLock(deviceId);
    }
    return this.summary();
  }

  /**
   * Apply a device read: publish the bolt state and battery when they
   * changed, fire the scene triggers on the transitions.
   */
  async applyReading(deviceId, info) {
    const lock = this.locks.get(deviceId) ?? {
      deviceId,
      serial: info.serialnumber || null,
      name: info.devicename || `Kwikset ${deviceId}`,
      state: undefined,
      battery: null,
      pending: null,
    };
    this.locks.set(deviceId, lock);
    if (info.serialnumber) {
      lock.serial = info.serialnumber;
    }
    if (info.devicename) {
      lock.name = info.devicename;
    }

    let state = parseLockState(info);
    if (lock.pending) {
      const confirmed = state === lock.pending.state;
      const expired = Date.now() >= lock.pending.until;
      if (confirmed || expired || state === LOCK_STATES.JAMMED) {
        lock.pending = null;
      } else {
        // The bolt has not moved yet: keep the commanded state.
        state = lock.pending.state;
      }
    }
    const battery = parseBattery(info);
    const previousState = lock.state;
    const previousBattery = lock.battery;
    lock.state = state;
    if (battery !== null) {
      lock.battery = battery;
    }

    const ids = lockIds(this.gladys, deviceId);
    const states = [];
    const value = lockStateValue(state);
    if (value !== null) {
      states.push({ device_feature_external_id: ids.feature(FEATURE.LOCK), state: value });
    }
    if (battery !== null) {
      states.push({ device_feature_external_id: ids.feature(FEATURE.BATTERY), state: battery });
    }
    if (states.length > 0) {
      await this.gladys.publishChangedStates(states, { heartbeat: HEARTBEAT_MS });
    }

    // One event per transition seen from the cloud (keypad, key, Kwikset
    // app, auto-lock...). The first read after a start only sets the
    // baseline, so a restart does not replay events.
    const known = (s) => s !== undefined && s !== LOCK_STATES.UNKNOWN;
    if (known(previousState) && known(state) && previousState !== state) {
      await this.gladys.publishSceneEvent(SCENE_TRIGGERS.LOCK_STATE_CHANGED, {
        device: ids.device,
        state,
        device_name: lock.name,
      });
    }
    const threshold = this.config.battery_low_threshold;
    if (
      previousBattery !== null &&
      battery !== null &&
      previousBattery >= threshold &&
      battery < threshold
    ) {
      await this.gladys.publishSceneEvent(SCENE_TRIGGERS.BATTERY_LOW, {
        device: ids.device,
        battery,
        device_name: lock.name,
      });
    }
    if (previousState !== state || previousBattery !== lock.battery) {
      refreshWidget();
    }
  }

  // --- Commands ----------------------------------------------------------------

  async currentUser() {
    if (!this.user) {
      this.user = (await this.client.getUser()) ?? {};
    }
    return this.user;
  }

  /** Lock (true) or unlock (false) a lock, by Kwikset deviceId. */
  async setLocked(deviceId, locked) {
    const lock = this.locks.get(deviceId);
    if (!lock) {
      throw new Error(`Unknown Kwikset lock: ${deviceId}`);
    }
    const state = locked ? LOCK_STATES.LOCKED : LOCK_STATES.UNLOCKED;
    if (!lock.serial) {
      // Commands address the lock by its serial number, which only the
      // device read carries on some accounts.
      await this.refreshLock(deviceId);
    }
    logger.info(`${locked ? 'Locking' : 'Unlocking'} ${lock.name}`);
    try {
      await this.client.sendLockCommand(
        lock.serial || deviceId,
        locked ? 'lock' : 'unlock',
        await this.currentUser(),
      );
    } catch (err) {
      if (err instanceof KwiksetAuthError) {
        await this.handleFailure(err);
      }
      throw err;
    }
    // The command is accepted: show it now, and let the polls of the next
    // seconds confirm it rather than revert it. No scene event here: the
    // change comes from Gladys itself.
    lock.pending = { state, until: Date.now() + COMMAND_CONFIRMATION_MS };
    lock.state = state;
    const featureId = lockIds(this.gladys, deviceId).feature(FEATURE.LOCK);
    await this.gladys.publishState(featureId, lockStateValue(state));
    // publishChangedStates still remembers the former value: forget it, so
    // the next poll re-sends the real state even if it is the former one.
    this.gladys.forgetPublishedStates(featureId);
    refreshWidget();
  }

  /** onSetValue on a lock feature. */
  async onSetValue(device, feature, value) {
    const lock = await this.findLock(device.external_id);
    if (
      !lock ||
      feature.external_id !== lockIds(this.gladys, lock.deviceId).feature(FEATURE.LOCK)
    ) {
      throw new Error(`No command for ${feature.external_id}`);
    }
    await this.setLocked(lock.deviceId, Number(value) === 1);
  }

  /** Lock every lock that is not locked. Resolves `{ locked, failed }`. */
  async lockAll() {
    if (!this.signedIn) {
      throw new KwiksetAuthError('Not signed in to Kwikset');
    }
    if (this.locks.size === 0) {
      await this.discover();
    }
    let locked = 0;
    let failed = 0;
    for (const lock of this.locks.values()) {
      if (lock.state === LOCK_STATES.LOCKED) {
        continue;
      }
      try {
        await this.setLocked(lock.deviceId, true);
        locked += 1;
      } catch (err) {
        if (err instanceof KwiksetAuthError) {
          throw err;
        }
        logger.error(`Locking ${lock.name} failed`, err);
        failed += 1;
      }
    }
    return { locked, failed };
  }

  // --- Summary -----------------------------------------------------------------

  summary() {
    const locks = [...this.locks.values()];
    const count = (state) => locks.filter((lock) => lock.state === state).length;
    const batteries = locks.map((lock) => lock.battery).filter((b) => b !== null);
    return {
      total: locks.length,
      locked: count(LOCK_STATES.LOCKED),
      unlocked: count(LOCK_STATES.UNLOCKED),
      jammed: count(LOCK_STATES.JAMMED),
      lowestBattery: batteries.length > 0 ? Math.min(...batteries) : null,
    };
  }
}
