import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateWidgetContent } from '@gladysassistant/integration-sdk';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { KwiksetHub } from '../src/hub.js';
import { LOCKS_WIDGET, WIDGETS, WIDGET_ACTIONS, refreshWidgets } from '../src/widgets.js';
import { createFakeKwiksetCloud, createSignedInHub } from './fake-kwikset.js';

const widget = WIDGETS[LOCKS_WIDGET];
const LANGUAGES = ['en', 'fr', 'de', 'es'];

function texts(content) {
  // Every multi-language object of the content.
  const found = [];
  const walk = (node) => {
    if (node && typeof node === 'object') {
      if (typeof node.en === 'string') {
        found.push(node);
        return;
      }
      Object.values(node).forEach(walk);
    }
  };
  walk(content);
  return found;
}

test('the content of a signed-in account is rendered exactly as sent', async () => {
  const { hub } = await createSignedInHub();
  await hub.refreshAll();
  const content = await widget.get(hub);
  // [] = nothing the core would drop, truncate or trim to the content budget.
  assert.deepEqual(validateWidgetContent(content), []);

  const status = content.components.find((c) => c.type === 'status');
  assert.equal(status.items.length, 2, 'one row per lock');
  const front = status.items.find((item) => item.label === 'Front door');
  assert.equal(front.value.en, 'Locked · 85 %');
  assert.equal(front.color, 'success');
  const back = status.items.find((item) => item.label === 'Back door');
  assert.equal(back.value.fr, 'Déverrouillée · 40 %');
  assert.equal(back.color, 'warning');

  const tiles = content.components.filter((c) => c.type === 'value');
  assert.equal(tiles[0].value, '1/2');
  assert.equal(tiles[1].value, 40);
});

test('every text of the widget speaks the four languages', async () => {
  const { hub } = await createSignedInHub();
  await hub.refreshAll();
  for (const text of texts(await widget.get(hub))) {
    for (const lang of LANGUAGES) {
      assert.ok(text[lang], `missing ${lang} in ${JSON.stringify(text)}`);
    }
  }
});

test('a jammed lock shows red, a low battery turns a locked lock orange', async () => {
  const { cloud, hub } = await createSignedInHub();
  cloud.devices.get('dev-back').doorstatus = 'Jammed';
  cloud.devices.get('dev-front').batterypercentage = 10;
  await hub.refreshAll();
  const content = await widget.get(hub);
  assert.deepEqual(validateWidgetContent(content), []);
  const { items } = content.components.find((c) => c.type === 'status');
  assert.equal(items.find((i) => i.label === 'Back door').color, 'danger');
  assert.equal(items.find((i) => i.label === 'Front door').color, 'warning');
});

test('signed out, the widget explains how to sign in', async () => {
  const gladys = createFakeGladys();
  const hub = new KwiksetHub(gladys, { fetch: createFakeKwiksetCloud().fetch });
  await hub.configure({});
  const content = await widget.get(hub);
  assert.deepEqual(validateWidgetContent(content), []);
  assert.equal(content.components[0].type, 'text');
});

test('an account without locks has a valid empty state', async () => {
  const { cloud, hub } = await createSignedInHub({ discover: false });
  cloud.devices.clear();
  await hub.signIn();
  assert.deepEqual(validateWidgetContent(await widget.get(hub)), []);
});

test('"Lock all" locks the unlocked locks and answers a short toast', async () => {
  const { cloud, hub } = await createSignedInHub();
  await hub.refreshAll();
  const content = await widget.get(hub);
  const button = content.components.find((c) => c.action?.key === WIDGET_ACTIONS.LOCK_ALL);
  assert.equal(button.action.confirm, true, 'the user confirms before locking everything');
  const toast = await widget.action(hub, { actionKey: WIDGET_ACTIONS.LOCK_ALL, params: {} });
  assert.match(toast.en, /1 lock\(s\) locked/);
  assert.ok(toast.en.length <= 200);
  assert.equal(cloud.lastCommand.action, 'lock');
});

test('"Refresh" reads every lock', async () => {
  const { hub } = await createSignedInHub();
  const toast = await widget.action(hub, { actionKey: WIDGET_ACTIONS.REFRESH, params: {} });
  assert.match(toast.en, /2 lock\(s\) refreshed, 1 unlocked/);
  for (const lang of LANGUAGES) {
    assert.ok(toast[lang]);
  }
});

test('an unknown widget action fails, so the user sees the error', async () => {
  const { hub } = await createSignedInHub();
  await assert.rejects(
    widget.action(hub, { actionKey: 'unknown', params: {} }),
    /Unknown widget action/,
  );
});

test('refreshWidgets nudges every widget', () => {
  const fresh = createFakeGladys();
  refreshWidgets(fresh);
  assert.deepEqual(fresh.fake.widgetRefreshes, Object.keys(WIDGETS));
});
