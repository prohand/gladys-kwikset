// -----------------------------------------------------------------------------
// Kwikset cloud client.
//
// Kwikset smart locks (Halo, Aura...) expose no local API: the official apps,
// and the Home Assistant integration through its `aiokwikset` library, talk to
// the Kwikset cloud. This module speaks the same protocol:
//
//   - the auth broker (`auth/login`, `auth/mfa/verify`, `auth/mfa/resend`,
//     `auth/token/refresh`) signs the account in. Kwikset asks for a one-time
//     verification code (SMS or e-mail) at sign-in; the broker answers with a
//     token pair per AWS region (primary us-east-1, backup us-west-2);
//   - the REST API (`users/me`, `homes/<id>/devices`, `devices_v2/<id>`,
//     `devices/<serial>/status`) lists, reads and drives the locks with the
//     primary id token (`Authorization`) and the backup one
//     (`AuthorizationSecondary`).
//
// Only the refresh tokens are long-lived: they are handed to `onTokens` so the
// caller can store them, and the id tokens are renewed from them when they
// near their expiry. Nothing here logs a token, a password or a code.
// -----------------------------------------------------------------------------

export const KWIKSET_BASE_URL = 'https://app-endpoint.prod.kwikset.com/';

// Regions of the broker token map, as the official apps use them.
const PRIMARY_REGION = 'us-east-1';
const BACKUP_REGION = 'us-west-2';

// The REST host answers the official Android app; it is the client
// `aiokwikset` presents too.
const USER_AGENT = 'okhttp/5.0.0-alpha.14';

const DEFAULT_TIMEOUT_MS = 30_000;

// Renew an id token this long before its `exp` claim.
const TOKEN_EXPIRY_MARGIN_MS = 60_000;

// The lock command records who acted, each name capped at 7 characters by the
// Kwikset cloud.
const COMMAND_NAME_LENGTH = 7;
const COMMAND_SOURCE = 'apikwikset'.slice(0, COMMAND_NAME_LENGTH);

/** Any failure talking to the Kwikset cloud. */
export class KwiksetError extends Error {
  constructor(message, { status } = {}) {
    super(message);
    this.name = 'KwiksetError';
    this.status = status;
  }
}

/**
 * The account must sign in again: wrong credentials, wrong code, expired or
 * revoked session, or no session at all.
 */
export class KwiksetAuthError extends KwiksetError {
  constructor(message, options) {
    super(message, options);
    this.name = 'KwiksetAuthError';
  }
}

/** Decode the `exp` claim of a JWT, without verifying it. Null when unreadable. */
export function jwtExpiry(token) {
  if (typeof token !== 'string') {
    return null;
  }
  const parts = token.split('.');
  if (parts.length !== 3) {
    return null;
  }
  try {
    const claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    return typeof claims?.exp === 'number' ? claims.exp * 1000 : null;
  } catch {
    return null;
  }
}

// The broker wraps most answers in `{ data: [ ... ] }`.
function unwrap(body) {
  if (body && typeof body === 'object' && 'data' in body) {
    if (Array.isArray(body.data) && body.data.length > 0) {
      return body.data[0];
    }
    if (body.data && typeof body.data === 'object' && !Array.isArray(body.data)) {
      return body.data;
    }
  }
  return body;
}

function hasTokens(entry) {
  return Boolean(entry && entry.success !== false && entry.idtoken && entry.accesstoken);
}

function errorMessage(body) {
  if (!body || typeof body !== 'object') {
    return undefined;
  }
  const source = body.error && typeof body.error === 'object' ? body.error : body;
  return typeof source.message === 'string' ? source.message : undefined;
}

/**
 * The medium the broker sends the sign-in code by: SMS when the phone of the
 * account is verified, e-mail otherwise (what the official app shows).
 */
export function codeMedium(challenge) {
  const raw = challenge?.medium;
  const media = typeof raw === 'string' ? [raw] : Array.isArray(raw) ? raw : [];
  const phoneVerified = String(challenge?.isphoneverified).toLowerCase() === 'true';
  if (media.includes('phone') && (phoneVerified || (media.length === 1 && media[0] === 'phone'))) {
    return 'phone';
  }
  if (media.includes('email') || media.length === 0) {
    return 'email';
  }
  return String(media[0]);
}

export class KwiksetClient {
  /**
   * @param {object} [options]
   * @param {typeof fetch} [options.fetch] HTTP client (the tests pass a fake one)
   * @param {string} [options.baseUrl]
   * @param {number} [options.timeoutMs]
   * @param {string} [options.email] account of the stored session
   * @param {string} [options.refreshToken] stored primary refresh token
   * @param {string} [options.refreshTokenSecondary] stored backup refresh token
   * @param {(tokens: { email: string, refreshToken: string, refreshTokenSecondary: string|null }) => unknown} [options.onTokens]
   *   called when the refresh tokens change, to persist them
   */
  constructor({
    fetch: fetchImpl = (...args) => globalThis.fetch(...args),
    baseUrl = KWIKSET_BASE_URL,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    email = null,
    refreshToken = null,
    refreshTokenSecondary = null,
    onTokens = () => {},
  } = {}) {
    this.fetch = fetchImpl;
    this.baseUrl = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
    this.timeoutMs = timeoutMs;
    this.onTokens = onTokens;
    this.email = email || null;
    this.refreshToken = refreshToken || null;
    this.refreshTokenSecondary = refreshTokenSecondary || null;
    this.idToken = null;
    this.idTokenSecondary = null;
    // Pending sign-in challenge. The broker wants the password again with the
    // code, so it is held in memory only while a challenge is pending.
    this.pending = null;
    // One renewal at a time, shared by the concurrent requests.
    this.renewal = null;
  }

  /** True once a session exists (signed in, or restored from stored tokens). */
  get hasSession() {
    return Boolean(this.refreshToken);
  }

  /** The medium a pending verification code was sent by, or null. */
  get pendingVerification() {
    return this.pending ? this.pending.medium : null;
  }

  // --- Auth broker -----------------------------------------------------------

  async brokerCall(path, body, headers = {}) {
    const response = await this.send('POST', path, {
      body: JSON.stringify(body),
      headers: { 'Content-Type': 'application/json', ...headers },
    });
    const data = await readJson(response);
    if (response.ok) {
      if (data && typeof data === 'object') {
        return data;
      }
      throw new KwiksetError(`Unexpected answer from ${path}`, { status: response.status });
    }
    const message = errorMessage(data);
    if (
      [400, 401, 403].includes(response.status) ||
      (path === 'auth/login' && response.status < 500)
    ) {
      throw new KwiksetAuthError(message || `Kwikset refused ${path}`, { status: response.status });
    }
    throw new KwiksetError(`Kwikset ${path} answered HTTP ${response.status}`, {
      status: response.status,
    });
  }

  async applyRegionTokens(regionMap, { refresh }) {
    const primary = regionMap?.[PRIMARY_REGION];
    if (!hasTokens(primary)) {
      return false;
    }
    const backup = regionMap?.[BACKUP_REGION];
    const before = [this.refreshToken, this.refreshTokenSecondary];
    if (hasTokens(backup)) {
      this.idTokenSecondary = backup.idtoken;
      if (backup.refreshtoken) {
        this.refreshTokenSecondary = backup.refreshtoken;
      } else if (!refresh) {
        this.refreshTokenSecondary = null;
      }
    } else {
      this.idTokenSecondary = null;
      if (!refresh) {
        this.refreshTokenSecondary = null;
      }
    }
    this.idToken = primary.idtoken;
    if (primary.refreshtoken) {
      this.refreshToken = primary.refreshtoken;
    }
    if (before[0] !== this.refreshToken || before[1] !== this.refreshTokenSecondary) {
      await this.onTokens({
        email: this.email,
        refreshToken: this.refreshToken,
        refreshTokenSecondary: this.refreshTokenSecondary,
      });
    }
    return true;
  }

  /**
   * Sign in with the account e-mail and password. Resolves
   * `{ verification: 'phone' | 'email' }` when Kwikset sent a code to type in
   * `verify()`, `{ verification: null }` when signed in straight away.
   */
  async login(email, password) {
    if (!email || !password) {
      throw new KwiksetAuthError('E-mail and password are required');
    }
    this.pending = null;
    this.email = email;
    const body = await this.brokerCall('auth/login', { username: email, password });
    if ('challengename' in body) {
      // The broker already sent the code with the login answer.
      this.pending = {
        session: body.session,
        username: body.username || email,
        password,
        medium: codeMedium(body),
      };
      return { verification: this.pending.medium };
    }
    if (!(await this.applyRegionTokens(unwrap(body), { refresh: false }))) {
      throw new KwiksetAuthError('Kwikset refused the sign-in');
    }
    return { verification: null };
  }

  /** Complete a pending sign-in with the code Kwikset sent. */
  async verify(code) {
    if (!this.pending) {
      throw new KwiksetAuthError('No sign-in in progress');
    }
    const trimmed = String(code ?? '').trim();
    if (!trimmed) {
      throw new KwiksetAuthError('The verification code is empty');
    }
    const body = await this.brokerCall('auth/mfa/verify', {
      code: trimmed,
      session: this.pending.session,
      username: this.pending.username,
      password: this.pending.password,
      medium: this.pending.medium,
    });
    if ('challengename' in body) {
      // Wrong code: the challenge stays open, with a fresh session.
      if (body.session) {
        this.pending.session = body.session;
      }
      throw new KwiksetAuthError(errorMessage(body) || 'Kwikset refused the verification code');
    }
    if (!(await this.applyRegionTokens(unwrap(body), { refresh: false }))) {
      throw new KwiksetAuthError('Kwikset returned no session');
    }
    this.pending = null;
  }

  /** Forget the session (and any pending sign-in). */
  signOut() {
    this.pending = null;
    this.refreshToken = null;
    this.refreshTokenSecondary = null;
    this.idToken = null;
    this.idTokenSecondary = null;
  }

  /** Renew the id tokens from the refresh tokens. */
  async renew() {
    if (!this.refreshToken) {
      throw new KwiksetAuthError('Not signed in to Kwikset');
    }
    if (!this.renewal) {
      this.renewal = (async () => {
        const body = await this.brokerCall(
          'auth/token/refresh',
          { refreshtoken: this.refreshToken, refreshtokensecondary: this.refreshTokenSecondary },
          this.email ? { email: this.email } : {},
        );
        if (
          'challengename' in body ||
          !(await this.applyRegionTokens(unwrap(body), { refresh: true }))
        ) {
          throw new KwiksetAuthError('Kwikset refused to renew the session');
        }
      })().finally(() => {
        this.renewal = null;
      });
    }
    return this.renewal;
  }

  async ensureToken() {
    if (!this.refreshToken) {
      throw new KwiksetAuthError('Not signed in to Kwikset');
    }
    const expiry = jwtExpiry(this.idToken);
    if (expiry === null || expiry - Date.now() < TOKEN_EXPIRY_MARGIN_MS) {
      await this.renew();
    }
  }

  // --- REST API --------------------------------------------------------------

  async send(method, path, { body, headers = {} } = {}) {
    try {
      return await this.fetch(this.baseUrl + path, {
        method,
        body,
        headers: { 'User-Agent': USER_AGENT, Accept: 'application/json', ...headers },
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (err) {
      // Never echo the request: the auth bodies carry secrets.
      throw new KwiksetError(`Kwikset cloud unreachable (${err.name || 'error'})`);
    }
  }

  async request(method, path, body, { retried = false } = {}) {
    await this.ensureToken();
    const headers = { Authorization: `Bearer ${this.idToken}` };
    if (this.idTokenSecondary) {
      headers.AuthorizationSecondary = `Bearer ${this.idTokenSecondary}`;
    }
    const response = await this.send(method, path, {
      body: body === undefined ? undefined : JSON.stringify(body),
      headers,
    });
    if (response.status === 401 || response.status === 403) {
      // A refused token was not acted upon: renew it once, then retry.
      if (!retried) {
        this.idToken = null;
        return this.request(method, path, body, { retried: true });
      }
      throw new KwiksetAuthError(`Kwikset refused ${path}`, { status: response.status });
    }
    if (!response.ok) {
      throw new KwiksetError(`Kwikset ${path} answered HTTP ${response.status}`, {
        status: response.status,
      });
    }
    return (await readJson(response)) ?? {};
  }

  /** The signed-in user (`firstname`, `lastname`, `email`...). */
  async getUser() {
    const body = await this.request('GET', 'users/me');
    return Array.isArray(body.data) ? (body.data[0] ?? null) : null;
  }

  /** The homes of the account (`homeid`, `homename`...). */
  async getHomes() {
    const body = await this.request('GET', 'users/me/homes?top=200');
    return Array.isArray(body.data) ? body.data : [];
  }

  /** The devices of a home (`deviceid`, `devicename`...). */
  async getHomeDevices(homeId) {
    const body = await this.request('GET', `homes/${encodeURIComponent(homeId)}/devices`);
    return Array.isArray(body.data) ? body.data : [];
  }

  /** The full state of a lock (`doorstatus`, `batterypercentage`...). */
  async getDevice(deviceId) {
    const body = await this.request('GET', `devices_v2/${encodeURIComponent(deviceId)}`);
    return Array.isArray(body.data) ? (body.data[0] ?? null) : null;
  }

  /**
   * Lock or unlock. `serial` is the `serialnumber` of the lock, `user` the
   * signed-in user, whose name the lock history shows.
   */
  async sendLockCommand(serial, action, user = {}) {
    if (action !== 'lock' && action !== 'unlock') {
      throw new KwiksetError(`Unknown lock action: ${action}`);
    }
    const name = `${user?.firstname ?? ''}${user?.lastname ?? ''}`.slice(0, COMMAND_NAME_LENGTH);
    return this.request('PATCH', `devices/${encodeURIComponent(serial)}/status`, {
      action,
      source: JSON.stringify({ name, device: COMMAND_SOURCE }),
    });
  }
}

async function readJson(response) {
  const text = await response.text();
  if (!text.trim()) {
    return null;
  }
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
