// -----------------------------------------------------------------------------
// Entry point of the Kwikset integration for Gladys.
//
// SDK wiring only: the Kwikset logic lives in src/hub.js (session, locks,
// scene triggers), src/kwikset.js (cloud client), src/scenes.js and
// src/widgets.js. Every handler is registered BEFORE connect().
//
// The Gladys supervisor provides GLADYS_HOST_API_URL, GLADYS_INTEGRATION_TOKEN
// and GLADYS_INTEGRATION_SELECTOR: `new GladysIntegration()` reads them.
// -----------------------------------------------------------------------------

import { GladysIntegration, logger } from '@gladysassistant/integration-sdk';
import { KwiksetHub, onLocksChanged } from './src/hub.js';
import { failureMessage } from './src/messages.js';
import { SCENE_ACTIONS } from './src/scenes.js';
import { WIDGETS, refreshWidgets } from './src/widgets.js';

const gladys = new GladysIntegration();
const hub = new KwiksetHub(gladys);

// Any change of a lock re-pulls the dashboard widget.
onLocksChanged(() => refreshWidgets(gladys));

// --- Discovery ---------------------------------------------------------------
gladys.onScanRequest(async () => {
  logger.info('onScanRequest -> listing the Kwikset locks');
  await hub.discover();
});

// --- Commands: lock / unlock -------------------------------------------------
// Throwing acks the command as failed: Gladys shows the failure.
gladys.onSetValue(async (device, feature, value) => {
  logger.info(`onSetValue <- ${feature.external_id} = ${value}`);
  await hub.onSetValue(device, feature, value);
});

// --- Polling -----------------------------------------------------------------
gladys.onPoll(async (device) => {
  if (!hub.signedIn) {
    return;
  }
  if (!(await hub.pollDevice(device))) {
    logger.debug(`onPoll skipped (not due) for ${device.external_id}`);
  }
});

// --- Manifest actions: buttons of the Configuration screen --------------------
// Sign-in failures are shown under the button rather than as a failed ack,
// so the user reads why (wrong password, wrong code...).
gladys.onAction('sign_in', async () => {
  try {
    return await hub.signIn();
  } catch (err) {
    logger.warn(`Kwikset sign-in failed: ${err.message}`);
    return failureMessage(err);
  }
});

gladys.onAction('verify_code', async (fields) => {
  try {
    return await hub.verifyCode(fields.code);
  } catch (err) {
    logger.warn(`Kwikset verification failed: ${err.message}`);
    return failureMessage(err);
  }
});

// --- Scene actions -----------------------------------------------------------
for (const [actionKey, handler] of Object.entries(SCENE_ACTIONS)) {
  gladys.onSceneAction(actionKey, (fields) => handler(hub, { fields }));
}

// --- Dashboard widgets -------------------------------------------------------
for (const [widgetKey, widget] of Object.entries(WIDGETS)) {
  gladys.onWidgetGet(widgetKey, () => widget.get(hub));
  gladys.onWidgetAction(widgetKey, (actionKey, params) =>
    widget.action(hub, { actionKey, params }),
  );
}

// --- Configuration updated by the user (or the stored session) ---------------
gladys.onConfigUpdated(async (newConfig) => {
  logger.info('onConfigUpdated -> new configuration received');
  await hub.configure(newConfig);
  if (!hub.signedIn && hub.connectionState !== 'verification') {
    await hub.start();
  }
  refreshWidgets(gladys);
});

// --- Connection lifecycle ----------------------------------------------------
gladys.on('connected', async () => {
  try {
    await hub.configure(await gladys.getConfig());
    await hub.start();
    refreshWidgets(gladys);
  } catch (err) {
    logger.error('Post-connection initialization failed', err);
    await gladys
      .setConnectionStatus(false, {
        en: 'Initialization failed, check the integration logs.',
        fr: "L'initialisation a échoué, consultez les logs de l'intégration.",
        de: 'Die Initialisierung ist fehlgeschlagen, prüfen Sie die Logs der Integration.',
        es: 'La inicialización falló, consulte los registros de la integración.',
      })
      .catch(() => {});
  }
});

// --- Graceful shutdown -------------------------------------------------------
gladys.handleShutdown((signal) => {
  logger.info(`Received ${signal} -> graceful shutdown`);
});

// --- Startup -----------------------------------------------------------------
logger.info('Starting the Kwikset integration...');
gladys.connect().catch((err) => {
  logger.error('Initial connection failed', err);
  process.exit(1);
});
