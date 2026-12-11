// -----------------------------------------------------------------------------
// Integration configuration.
//
// The user fills in the `config_schema` of `gladys-assistant-integration.json`;
// the SDK fetches it (`gladys.getConfig()`) and notifies every change
// (`gladys.onConfigUpdated()`). This module provides the defaults and
// normalizes the received object, so the rest of the code never deals with
// `undefined` or strings typed in a form.
// -----------------------------------------------------------------------------

// Bounds of the refresh interval, in seconds. Gladys polls at most once a
// minute; the Home Assistant integration allows up to 15 minutes.
export const MIN_REFRESH_INTERVAL = 60;
export const MAX_REFRESH_INTERVAL = 900;

// Keys of the stored Kwikset session. They are NOT in the config_schema: the
// SDK keeps them as internal storage, never shown nor sent to the browser.
export const SESSION_KEYS = {
  EMAIL: 'session_email',
  REFRESH_TOKEN: 'session_refresh_token',
  REFRESH_TOKEN_SECONDARY: 'session_refresh_token_secondary',
};

// Defaults: they MUST match the `default` values of the manifest config_schema.
export const DEFAULT_CONFIG = {
  email: '',
  password: '',
  // Seconds between two reads of a lock (see createPoller in src/devices/index.js).
  refresh_interval: 60,
  // Battery level (%) under which the `battery_low` scene trigger fires.
  battery_low_threshold: 20,
};

function clamp(value, min, max, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, Math.round(number)));
}

/**
 * Merge the user config with the defaults.
 * @param {Record<string, unknown>} raw config returned by the SDK
 */
export function normalizeConfig(raw = {}) {
  const source = raw ?? {};
  return {
    ...DEFAULT_CONFIG,
    email: String(source.email ?? DEFAULT_CONFIG.email).trim(),
    password: String(source.password ?? DEFAULT_CONFIG.password),
    refresh_interval: clamp(
      source.refresh_interval,
      MIN_REFRESH_INTERVAL,
      MAX_REFRESH_INTERVAL,
      DEFAULT_CONFIG.refresh_interval,
    ),
    battery_low_threshold: clamp(
      source.battery_low_threshold,
      5,
      50,
      DEFAULT_CONFIG.battery_low_threshold,
    ),
    session: {
      email: source[SESSION_KEYS.EMAIL] || null,
      refreshToken: source[SESSION_KEYS.REFRESH_TOKEN] || null,
      refreshTokenSecondary: source[SESSION_KEYS.REFRESH_TOKEN_SECONDARY] || null,
    },
  };
}

/**
 * The config keys that store a Kwikset session. An empty string clears a key:
 * a plain string is what every core stores for any config value.
 */
export function sessionConfig({ email, refreshToken, refreshTokenSecondary } = {}) {
  return {
    [SESSION_KEYS.EMAIL]: email || '',
    [SESSION_KEYS.REFRESH_TOKEN]: refreshToken || '',
    [SESSION_KEYS.REFRESH_TOKEN_SECONDARY]: refreshTokenSecondary || '',
  };
}
