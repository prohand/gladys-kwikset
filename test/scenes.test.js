import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { SCENE_ACTIONS } from '../src/scenes.js';
import { SCENE_TRIGGERS } from '../src/hub.js';
import { createSignedInHub } from './fake-kwikset.js';

const manifest = JSON.parse(
  await readFile(new URL('../gladys-assistant-integration.json', import.meta.url), 'utf8'),
);
const declarationOf = (list, key) => manifest[list].find((entry) => entry.key === key);
const keysOf = (list) => (list ?? []).map((entry) => entry.key);

function assertDeclaredOutputs(key, outputs) {
  const declared = declarationOf('scene_actions', key).outputs;
  for (const [name, value] of Object.entries(outputs)) {
    const output = declared.find((o) => o.key === name);
    assert.ok(output, `output "${name}" is not declared, the core would drop it`);
    assert.equal(typeof value, output.type, `output "${name}" must be a ${output.type}`);
  }
  assert.deepEqual(Object.keys(outputs).sort(), keysOf(declared).sort(), 'every output is set');
}

test('lock_all_locks locks the unlocked locks and returns the declared outputs', async () => {
  const { cloud, hub } = await createSignedInHub();
  await hub.refreshAll();
  const outputs = await SCENE_ACTIONS.lock_all_locks(hub, { fields: {} });
  assert.deepEqual(outputs, { locked_count: 1, failed_count: 0, all_locked: true });
  assert.equal(cloud.lastCommand.serial, 'SN-BACK');
  assertDeclaredOutputs('lock_all_locks', outputs);
});

test('lock_all_locks fires no scene event: no loop through a scene', async () => {
  const { gladys, hub } = await createSignedInHub();
  await hub.refreshAll();
  await SCENE_ACTIONS.lock_all_locks(hub, { fields: {} });
  await hub.refreshAll();
  assert.equal(gladys.fake.sceneEvents.length, 0);
});

test('lock_all_locks fails while signed out, so the scene logs why', async () => {
  const { hub } = await createSignedInHub({ discover: false });
  await assert.rejects(SCENE_ACTIONS.lock_all_locks(hub, { fields: {} }), /Not signed in/);
});

test('refresh_locks reads every lock and returns the declared outputs', async () => {
  const { hub } = await createSignedInHub();
  const outputs = await SCENE_ACTIONS.refresh_locks(hub, { fields: {} });
  assert.deepEqual(outputs, {
    all_locked: false,
    unlocked_count: 1,
    jammed_count: 0,
    lowest_battery: 40,
  });
  assertDeclaredOutputs('refresh_locks', outputs);
});

test('refresh_locks reports -1 when no lock reports its battery', async () => {
  const { cloud, hub } = await createSignedInHub();
  for (const device of cloud.devices.values()) {
    delete device.batterypercentage;
  }
  const outputs = await SCENE_ACTIONS.refresh_locks(hub, { fields: {} });
  assert.equal(outputs.lowest_battery, -1);
});

test('scene event data only carries keys the trigger declares', async () => {
  const { gladys, cloud, hub } = await createSignedInHub({ config: { battery_low_threshold: 30 } });
  await hub.refreshAll();
  cloud.devices.get('dev-front').doorstatus = 'Unlocked';
  cloud.devices.get('dev-back').batterypercentage = 10;
  await hub.refreshAll();
  cloud.revokeSessions();
  hub.client.idToken = null;
  await hub.refreshAll().catch(() => {});

  const fired = new Set(gladys.fake.sceneEvents.map((e) => e.key));
  assert.deepEqual([...fired].sort(), Object.values(SCENE_TRIGGERS).sort(), 'every trigger fires');
  for (const { key, data } of gladys.fake.sceneEvents) {
    const trigger = declarationOf('scene_triggers', key);
    // The core keeps the `fields` keys (filters) and the `variables` keys
    // (exposed to the scene): any other key would be silently dropped.
    const declared = [...keysOf(trigger.fields), ...keysOf(trigger.variables)];
    for (const [name, value] of Object.entries(data)) {
      assert.ok(declared.includes(name), `${key}: data.${name} is not declared`);
      assert.ok(
        value === null || typeof value !== 'object',
        `${key}: data.${name} must be a primitive`,
      );
    }
    const stateFilter = trigger.fields?.find((f) => f.key === 'state');
    if (stateFilter) {
      assert.ok(
        stateFilter.options.some((o) => o.value === data.state),
        `state "${data.state}"`,
      );
    }
  }
});
