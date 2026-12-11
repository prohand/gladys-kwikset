// -----------------------------------------------------------------------------
// Dashboard widgets (manifest `widgets`, SDK v0.14+, Gladys 5.1+).
//
// `kwikset_locks` shows the essentials at a glance: how many locks are locked,
// the lowest battery, one row per lock (state and battery, colored), and two
// shortcuts, "Lock all" and "Refresh". The core renders the declarative
// content with its own theme; texts are multi-language objects it picks from.
// -----------------------------------------------------------------------------

import { WIDGET_COLORS, createLogger } from '@gladysassistant/integration-sdk';
import { LOCK_STATES } from './devices/lock.js';
import { MESSAGES, STATE_LABELS, lockAllMessage, refreshedMessage } from './messages.js';

const logger = createLogger({ name: 'widgets' });

// Widget key, as declared in the manifest `widgets` field.
export const LOCKS_WIDGET = 'kwikset_locks';

// Keys of the `button` actions the content declares.
export const WIDGET_ACTIONS = { LOCK_ALL: 'lock_all', REFRESH: 'refresh' };

// The status list holds 10 rows at most.
const MAX_ROWS = 10;

const STATE_COLORS = {
  [LOCK_STATES.LOCKED]: WIDGET_COLORS.SUCCESS,
  [LOCK_STATES.UNLOCKED]: WIDGET_COLORS.WARNING,
  [LOCK_STATES.JAMMED]: WIDGET_COLORS.DANGER,
  [LOCK_STATES.UNKNOWN]: WIDGET_COLORS.NEUTRAL,
};

function lockRow(lock, batteryLowThreshold) {
  const state = lock.state ?? LOCK_STATES.UNKNOWN;
  const label = STATE_LABELS[state] ?? STATE_LABELS.unknown;
  const battery = lock.battery === null ? '' : ` · ${lock.battery} %`;
  const value = Object.fromEntries(
    Object.entries(label).map(([lang, text]) => [lang, `${text}${battery}`]),
  );
  // A low battery turns a locked lock orange: it needs attention too.
  let color = STATE_COLORS[state] ?? WIDGET_COLORS.NEUTRAL;
  if (
    color === WIDGET_COLORS.SUCCESS &&
    lock.battery !== null &&
    lock.battery < batteryLowThreshold
  ) {
    color = WIDGET_COLORS.WARNING;
  }
  return {
    label: String(lock.name).slice(0, 40),
    icon: state === LOCK_STATES.UNLOCKED ? 'unlock' : 'lock',
    value,
    color,
  };
}

/** The widget content for the current state of the hub. */
export function buildLocksContent(hub) {
  if (!hub.signedIn) {
    return {
      ttl_seconds: 300,
      components: [{ type: 'text', variant: 'body', text: MESSAGES.signInRequired }],
    };
  }
  const summary = hub.summary();
  const locks = [...hub.locks.values()];
  const components = [
    {
      type: 'value',
      label: { en: 'Locked', fr: 'Verrouillées', de: 'Verriegelt', es: 'Bloqueadas' },
      icon: 'lock',
      value: `${summary.locked}/${summary.total}`,
      color:
        summary.total > 0 && summary.locked === summary.total
          ? WIDGET_COLORS.SUCCESS
          : WIDGET_COLORS.WARNING,
    },
  ];
  if (summary.lowestBattery !== null) {
    components.push({
      type: 'value',
      label: { en: 'Lowest battery', fr: 'Batterie min.', de: 'Min. Akku', es: 'Batería mín.' },
      icon: 'battery',
      value: summary.lowestBattery,
      unit: '%',
      color:
        summary.lowestBattery < hub.config.battery_low_threshold
          ? WIDGET_COLORS.DANGER
          : WIDGET_COLORS.NEUTRAL,
    });
  }
  if (locks.length > 0) {
    components.push({
      type: 'status',
      items: locks
        .slice(0, MAX_ROWS)
        .map((lock) => lockRow(lock, hub.config.battery_low_threshold)),
    });
  } else {
    components.push({
      type: 'text',
      variant: 'caption',
      text: {
        en: 'No lock found on this account.',
        fr: 'Aucune serrure sur ce compte.',
        de: 'Kein Schloss in diesem Konto.',
        es: 'No hay cerraduras en esta cuenta.',
      },
    });
  }
  components.push(
    {
      type: 'button',
      label: { en: 'Lock all', fr: 'Tout verrouiller', de: 'Alle verriegeln', es: 'Bloquear todo' },
      icon: 'lock',
      style: 'primary',
      action: { key: WIDGET_ACTIONS.LOCK_ALL, confirm: true },
    },
    {
      type: 'button',
      label: { en: 'Refresh', fr: 'Rafraîchir', de: 'Aktualisieren', es: 'Actualizar' },
      icon: 'refresh-cw',
      style: 'secondary',
      action: { key: WIDGET_ACTIONS.REFRESH },
    },
  );
  return {
    // index.js nudges the widget whenever a lock changes: the TTL is only a
    // safety net.
    ttl_seconds: 300,
    components,
  };
}

export const WIDGETS = {
  [LOCKS_WIDGET]: {
    async get(hub) {
      logger.debug(`onWidgetGet <- ${LOCKS_WIDGET}`);
      return buildLocksContent(hub);
    },

    // Resolves the toast shown to the user. `params` are never user input.
    async action(hub, { actionKey }) {
      logger.info(`onWidgetAction <- ${LOCKS_WIDGET}.${actionKey}`);
      if (actionKey === WIDGET_ACTIONS.LOCK_ALL) {
        return lockAllMessage(await hub.lockAll());
      }
      if (actionKey === WIDGET_ACTIONS.REFRESH) {
        return refreshedMessage(await hub.refreshAll());
      }
      throw new Error(`Unknown widget action: ${actionKey}`);
    },
  },
};

/**
 * Freshness nudge: ask the core to re-pull the widgets now (rate-limited
 * core-side to 1 per 10 s per widget, dropped while disconnected).
 */
export function refreshWidgets(gladys) {
  for (const key of Object.keys(WIDGETS)) {
    gladys.requestWidgetRefresh(key);
  }
}
