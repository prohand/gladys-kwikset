import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { COMMAND_CONFIRMATION_MS, KwiksetHub, SCENE_TRIGGERS } from '../src/hub.js';
import { FEATURE, lockIds } from '../src/devices/lock.js';
import { SESSION_KEYS } from '../src/config.js';
import { MESSAGES } from '../src/messages.js';
import { createFakeKwiksetCloud, createSignedInHub } from './fake-kwikset.js';

const lockFeature = (gladys, deviceId) => lockIds(gladys, deviceId).feature(FEATURE.LOCK);
const batteryFeature = (gladys, deviceId) => lockIds(gladys, deviceId).feature(FEATURE.BATTERY);

test('without credentials, the status asks for them and no device is published', async () => {
  const gladys = createFakeGladys();
  const hub = new KwiksetHub(gladys, { fetch: createFakeKwiksetCloud().fetch });
  await hub.configure({});
  await hub.start();
  assert.deepEqual(gladys.fake.connectionStatus, {
    connected: false,
    message: MESSAGES.missingCredentials,
  });
  assert.deepEqual(gladys.fake.discoveredDevices, []);
  assert.equal(hub.connectionState, 'signed_out');
});

test('sign-in with a code: status, stored session, discovered locks', async () => {
  const cloud = createFakeKwiksetCloud({ medium: 'email' });
  const gladys = createFakeGladys({ config: { email: cloud.email, password: cloud.password } });
  const hub = new KwiksetHub(gladys, { fetch: cloud.fetch });
  await hub.configure(gladys.fake.config);

  const sent = await hub.signIn();
  assert.deepEqual(sent, MESSAGES.codeSentEmail);
  assert.equal(hub.connectionState, 'verification');
  assert.equal(gladys.fake.connectionStatus.connected, false);

  const done = await hub.verifyCode(cloud.code);
  assert.match(done.en, /2 lock\(s\) found/);
  assert.ok(done.fr && done.de && done.es, 'the message speaks the four languages');
  assert.equal(gladys.fake.connectionStatus.connected, true);
  assert.equal(gladys.fake.discoveredDevices.length, 2);
  assert.equal(gladys.fake.config[SESSION_KEYS.EMAIL], cloud.email);
  assert.equal(gladys.fake.config[SESSION_KEYS.REFRESH_TOKEN], 'refresh-primary-1');
  assert.equal(gladys.fake.config[SESSION_KEYS.REFRESH_TOKEN_SECONDARY], 'refresh-backup-1');
});

test('verify without a pending sign-in explains what to do', async () => {
  const { hub } = await createSignedInHub({ discover: false });
  assert.deepEqual(await hub.verifyCode('123456'), MESSAGES.noPendingSignIn);
});

test('sign-in without credentials asks for them', async () => {
  const gladys = createFakeGladys();
  const hub = new KwiksetHub(gladys, { fetch: createFakeKwiksetCloud().fetch });
  await hub.configure({});
  assert.deepEqual(await hub.signIn(), MESSAGES.missingCredentials);
});

test('the stored session is restored at startup, without a new code', async () => {
  const { gladys, cloud } = await createSignedInHub();
  const restarted = new KwiksetHub(gladys, { fetch: cloud.fetch });
  await restarted.configure(gladys.fake.config);
  assert.equal(restarted.signedIn, true);
  await restarted.start();
  assert.equal(gladys.fake.connectionStatus.connected, true);
  assert.equal(restarted.locks.size, 2);
});

test('a stored session of another account is not reused', async () => {
  const { gladys, cloud } = await createSignedInHub();
  const restarted = new KwiksetHub(gladys, { fetch: cloud.fetch });
  await restarted.configure({ ...gladys.fake.config, email: 'someone@else.com' });
  assert.equal(restarted.signedIn, false);
});

test('changing the account e-mail signs out and clears the stored session', async () => {
  const { gladys, hub } = await createSignedInHub();
  await hub.configure({ ...gladys.fake.config, email: 'someone@else.com' });
  assert.equal(hub.signedIn, false);
  assert.equal(hub.locks.size, 0);
  assert.equal(gladys.fake.config[SESSION_KEYS.REFRESH_TOKEN], '');
});

test('the echo of the stored session keeps the hub signed in', async () => {
  const { gladys, hub } = await createSignedInHub();
  await hub.configure(gladys.fake.config);
  assert.equal(hub.signedIn, true);
});

test('a poll publishes the bolt state and the battery, then only what changed', async () => {
  const { gladys, hub } = await createSignedInHub();
  const device = { external_id: lockIds(gladys, 'dev-front').device };
  assert.equal(await hub.pollDevice(device), true);
  assert.equal(gladys.fake.lastState(lockFeature(gladys, 'dev-front')), 1);
  assert.equal(gladys.fake.lastState(batteryFeature(gladys, 'dev-front')), 85);

  const count = gladys.fake.states.length;
  await hub.refreshLock('dev-front');
  assert.equal(gladys.fake.states.length, count, 'nothing changed, nothing sent');
});

test('the first read sets a baseline: a restart replays no event', async () => {
  const { gladys, hub } = await createSignedInHub();
  await hub.refreshAll();
  assert.equal(gladys.fake.sceneEvents.length, 0);
});

test('a lock operated outside Gladys fires lock_state_changed', async () => {
  const { gladys, cloud, hub } = await createSignedInHub();
  await hub.refreshAll();
  cloud.devices.get('dev-front').doorstatus = 'Unlocked';
  await hub.refreshLock('dev-front');

  assert.equal(gladys.fake.lastState(lockFeature(gladys, 'dev-front')), 0);
  assert.deepEqual(gladys.fake.sceneEvents, [
    {
      key: SCENE_TRIGGERS.LOCK_STATE_CHANGED,
      data: {
        device: lockIds(gladys, 'dev-front').device,
        state: 'unlocked',
        device_name: 'Front door',
      },
    },
  ]);
});

test('a jammed lock fires lock_state_changed with the jammed state', async () => {
  const { gladys, cloud, hub } = await createSignedInHub();
  await hub.refreshAll();
  cloud.devices.get('dev-back').doorstatus = 'Jammed';
  await hub.refreshLock('dev-back');
  assert.equal(gladys.fake.sceneEvents.at(-1).data.state, 'jammed');
});

test('battery_low fires once, when the level crosses the threshold', async () => {
  const { gladys, cloud, hub } = await createSignedInHub({ config: { battery_low_threshold: 30 } });
  await hub.refreshAll();
  cloud.devices.get('dev-back').batterypercentage = 25;
  await hub.refreshLock('dev-back');
  cloud.devices.get('dev-back').batterypercentage = 20;
  await hub.refreshLock('dev-back');

  const events = gladys.fake.sceneEvents.filter((e) => e.key === SCENE_TRIGGERS.BATTERY_LOW);
  assert.deepEqual(events, [
    {
      key: SCENE_TRIGGERS.BATTERY_LOW,
      data: { device: lockIds(gladys, 'dev-back').device, battery: 25, device_name: 'Back door' },
    },
  ]);
});

test('onSetValue unlocks through the cloud and fires no scene event', async () => {
  const { gladys, cloud, hub } = await createSignedInHub();
  await hub.refreshAll();
  const device = { external_id: lockIds(gladys, 'dev-front').device };
  await hub.onSetValue(device, { external_id: lockFeature(gladys, 'dev-front') }, 0);

  assert.deepEqual(cloud.lastCommand, {
    serial: 'SN-FRONT',
    action: 'unlock',
    source: { name: 'Alexand', device: 'apikwik' },
  });
  assert.equal(gladys.fake.lastState(lockFeature(gladys, 'dev-front')), 0);
  assert.equal(gladys.fake.sceneEvents.length, 0, 'a change made by Gladys is not an event');
});

test('a poll during the confirmation window does not revert a command', async (t) => {
  const { gladys, cloud, hub } = await createSignedInHub();
  await hub.refreshAll();
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  await hub.setLocked('dev-back', true);

  // The cloud still reports the former state: the bolt has not moved yet.
  await hub.refreshLock('dev-back');
  assert.equal(gladys.fake.lastState(lockFeature(gladys, 'dev-back')), 1);
  assert.equal(gladys.fake.sceneEvents.length, 0);

  // The bolt moved: confirmed, still no event.
  cloud.devices.get('dev-back').doorstatus = 'Locked';
  await hub.refreshLock('dev-back');
  assert.equal(hub.locks.get('dev-back').pending, null);
  assert.equal(gladys.fake.sceneEvents.length, 0);
});

test('a command the lock never executed is reverted once the window ends', async (t) => {
  const { gladys, hub } = await createSignedInHub();
  await hub.refreshAll();
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  await hub.setLocked('dev-back', true);
  t.mock.timers.tick(COMMAND_CONFIRMATION_MS);
  await hub.refreshLock('dev-back');
  assert.equal(gladys.fake.lastState(lockFeature(gladys, 'dev-back')), 0);
});

test('onSetValue refuses a feature that is not a lock', async () => {
  const { gladys, hub } = await createSignedInHub();
  const device = { external_id: lockIds(gladys, 'dev-front').device };
  await assert.rejects(
    hub.onSetValue(device, { external_id: batteryFeature(gladys, 'dev-front') }, 1),
    /No command/,
  );
  await assert.rejects(
    hub.onSetValue({ external_id: 'ext:x:other' }, { external_id: 'ext:x:other:f' }, 1),
    /No command/,
  );
});

test('a refused command fails the ack', async () => {
  const { gladys, cloud, hub } = await createSignedInHub();
  await hub.refreshAll();
  cloud.commandStatus = 500;
  const device = { external_id: lockIds(gladys, 'dev-back').device };
  await assert.rejects(
    hub.onSetValue(device, { external_id: lockFeature(gladys, 'dev-back') }, 1),
    /HTTP 500/,
  );
  assert.equal(hub.locks.get('dev-back').state, 'unlocked', 'the state is not faked');
});

test('a poll of a lock created before the discovery discovers it first', async () => {
  const { gladys, cloud } = await createSignedInHub();
  const restarted = new KwiksetHub(gladys, { fetch: cloud.fetch });
  await restarted.configure(gladys.fake.config);
  await restarted.pollDevice({ external_id: lockIds(gladys, 'dev-back').device });
  assert.equal(restarted.locks.get('dev-back').state, 'unlocked');
});

test('a revoked session signs out and fires session_expired once', async () => {
  const { gladys, cloud, hub } = await createSignedInHub();
  cloud.revokeSessions();
  hub.client.idToken = null;
  await assert.rejects(hub.refreshLock('dev-front'));
  await assert.rejects(hub.refreshAll());

  assert.equal(hub.signedIn, false);
  assert.deepEqual(gladys.fake.connectionStatus, {
    connected: false,
    message: MESSAGES.sessionExpired,
  });
  assert.equal(gladys.fake.config[SESSION_KEYS.REFRESH_TOKEN], '');
  const expired = gladys.fake.sceneEvents.filter((e) => e.key === SCENE_TRIGGERS.SESSION_EXPIRED);
  assert.deepEqual(expired, [
    { key: SCENE_TRIGGERS.SESSION_EXPIRED, data: { email: cloud.email } },
  ]);

  // The echo of the cleared session keeps the reason on screen.
  await hub.configure(gladys.fake.config);
  await hub.start();
  assert.deepEqual(gladys.fake.connectionStatus.message, MESSAGES.sessionExpired);
});

test('a cloud outage keeps the session and reports it', async () => {
  const { gladys, cloud, hub } = await createSignedInHub();
  cloud.failWith = 503;
  await assert.rejects(hub.refreshLock('dev-front'), /HTTP 503/);
  assert.equal(hub.signedIn, true);
  assert.deepEqual(gladys.fake.connectionStatus, {
    connected: false,
    message: MESSAGES.cloudUnreachable,
  });
});

test('lockAll locks only the unlocked locks', async () => {
  const { cloud, hub } = await createSignedInHub();
  await hub.refreshAll();
  assert.deepEqual(await hub.lockAll(), { locked: 1, failed: 0 });
  assert.equal(cloud.lastCommand.serial, 'SN-BACK');
  assert.deepEqual(await hub.lockAll(), { locked: 0, failed: 0 }, 'nothing left to lock');
});

test('lockAll counts the locks that failed', async () => {
  const { cloud, hub } = await createSignedInHub();
  await hub.refreshAll();
  cloud.commandStatus = 500;
  assert.deepEqual(await hub.lockAll(), { locked: 0, failed: 1 });
});

test('a lock change nudges the dashboard widget', async () => {
  const { gladys, cloud, hub } = await createSignedInHub();
  const { onLocksChanged } = await import('../src/hub.js');
  const { refreshWidgets, LOCKS_WIDGET } = await import('../src/widgets.js');
  onLocksChanged(() => refreshWidgets(gladys));
  try {
    await hub.refreshAll();
    cloud.devices.get('dev-front').batterypercentage = 80;
    await hub.refreshLock('dev-front');
    assert.ok(gladys.fake.widgetRefreshes.includes(LOCKS_WIDGET));
  } finally {
    onLocksChanged(() => {});
  }
});
