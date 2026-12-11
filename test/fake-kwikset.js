// -----------------------------------------------------------------------------
// In-memory Kwikset cloud for the tests: the auth broker and the REST routes
// the integration calls, behind a `fetch`-compatible function. No network.
// -----------------------------------------------------------------------------

const b64url = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');

/** An unsigned JWT expiring in `seconds` (only the `exp` claim is read). */
export function fakeJwt(seconds = 3600, extra = {}) {
  const exp = Math.floor(Date.now() / 1000) + seconds;
  return `${b64url({ alg: 'none' })}.${b64url({ exp, ...extra })}.sig`;
}

function json(status, body) {
  return new Response(body === undefined ? '' : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

/**
 * @param {object} [options]
 * @param {boolean} [options.challenge] the sign-in asks for a code (default true)
 * @param {string} [options.medium] medium of the code ('phone' | 'email')
 */
export function createFakeKwiksetCloud({ challenge = true, medium = 'phone' } = {}) {
  const cloud = {
    email: 'me@example.com',
    password: 'secret-password',
    code: '123456',
    refreshCount: 0,
    tokenSerial: 0,
    // Refresh tokens the broker still accepts.
    validRefreshTokens: new Set(),
    // REST requests received: { method, path, body, headers }.
    requests: [],
    homes: [{ homeid: 'home-1', homename: 'Home' }],
    devices: new Map([
      [
        'dev-front',
        {
          deviceid: 'dev-front',
          devicename: 'Front door',
          serialnumber: 'SN-FRONT',
          doorstatus: 'Locked',
          batterypercentage: 85,
          homeid: 'home-1',
        },
      ],
      [
        'dev-back',
        {
          deviceid: 'dev-back',
          devicename: 'Back door',
          serialnumber: 'SN-BACK',
          doorstatus: 'Unlocked',
          batterypercentage: 40,
          homeid: 'home-1',
        },
      ],
    ]),
    // Answer every REST call with this status (simulates an outage).
    failWith: null,
    // Commands answer this status (simulates a refused command).
    commandStatus: 200,
  };

  function issueTokens() {
    cloud.tokenSerial += 1;
    const primary = `refresh-primary-${cloud.tokenSerial}`;
    const backup = `refresh-backup-${cloud.tokenSerial}`;
    cloud.validRefreshTokens.add(primary);
    return {
      data: [
        {
          'us-east-1': {
            success: true,
            idtoken: fakeJwt(3600, { email: cloud.email }),
            accesstoken: fakeJwt(3600),
            refreshtoken: primary,
          },
          'us-west-2': {
            success: true,
            idtoken: fakeJwt(3600),
            accesstoken: fakeJwt(3600),
            refreshtoken: backup,
          },
        },
      ],
    };
  }

  /** Revoke every session (e.g. password changed in the Kwikset app). */
  cloud.revokeSessions = () => cloud.validRefreshTokens.clear();

  cloud.fetch = async (url, init = {}) => {
    const { pathname, search } = new URL(url);
    const path = pathname.replace(/^\//, '') + search;
    const method = (init.method ?? 'GET').toUpperCase();
    const body = init.body ? JSON.parse(init.body) : undefined;

    // --- Auth broker ---
    if (path === 'auth/login') {
      if (body.username !== cloud.email || body.password !== cloud.password) {
        return json(400, {
          error: { code: 'LOGIN_FAILED', message: 'Incorrect username or password.' },
        });
      }
      if (!challenge) {
        return json(200, issueTokens());
      }
      return json(200, {
        challengename: 'CUSTOM_CHALLENGE',
        session: 'session-1',
        username: cloud.email,
        medium: ['phone', 'email'],
        isphoneverified: medium === 'phone' ? 'true' : 'false',
      });
    }
    if (path === 'auth/mfa/verify') {
      if (body.password !== cloud.password || !body.session) {
        return json(400, { error: { message: 'Invalid session.' } });
      }
      if (body.code !== cloud.code) {
        return json(200, {
          challengename: 'CUSTOM_CHALLENGE',
          session: 'session-2',
          error: { message: 'Invalid code.' },
        });
      }
      return json(200, issueTokens());
    }
    if (path === 'auth/token/refresh') {
      cloud.refreshCount += 1;
      if (!cloud.validRefreshTokens.has(body.refreshtoken)) {
        return json(401, { error: { message: 'Refresh token revoked.' } });
      }
      return json(200, {
        data: [
          {
            'us-east-1': { success: true, idtoken: fakeJwt(3600), accesstoken: fakeJwt(3600) },
            'us-west-2': { success: true, idtoken: fakeJwt(3600), accesstoken: fakeJwt(3600) },
          },
        ],
      });
    }

    // --- REST ---
    cloud.requests.push({ method, path, body, headers: init.headers ?? {} });
    const auth = init.headers?.Authorization ?? '';
    if (!auth.startsWith('Bearer ')) {
      return json(401, { message: 'Unauthorized' });
    }
    if (cloud.failWith) {
      return json(cloud.failWith, { message: 'Service unavailable' });
    }
    if (method === 'GET' && path === 'users/me') {
      return json(200, {
        data: [{ email: cloud.email, firstname: 'Alexander', lastname: 'Smith' }],
      });
    }
    if (method === 'GET' && path === 'users/me/homes?top=200') {
      return json(200, { data: cloud.homes });
    }
    let match = path.match(/^homes\/([^/]+)\/devices$/);
    if (method === 'GET' && match) {
      const homeId = decodeURIComponent(match[1]);
      const list = [...cloud.devices.values()]
        .filter((device) => device.homeid === homeId)
        .map(({ deviceid, devicename }) => ({ deviceid, devicename }));
      return json(200, { data: list });
    }
    match = path.match(/^devices_v2\/([^/]+)$/);
    if (method === 'GET' && match) {
      const device = cloud.devices.get(decodeURIComponent(match[1]));
      return device ? json(200, { data: [{ ...device }] }) : json(404, { message: 'Not found' });
    }
    match = path.match(/^devices\/([^/]+)\/status$/);
    if (method === 'PATCH' && match) {
      if (cloud.commandStatus !== 200) {
        return json(cloud.commandStatus, { message: 'Command refused' });
      }
      const serial = decodeURIComponent(match[1]);
      const device = [...cloud.devices.values()].find((d) => d.serialnumber === serial);
      if (!device) {
        return json(404, { message: 'Not found' });
      }
      // The bolt moves later: the state changes only when the test says so.
      cloud.lastCommand = { serial, action: body.action, source: JSON.parse(body.source) };
      return json(200, { data: [] });
    }
    return json(404, { message: `No route ${method} ${path}` });
  };

  return cloud;
}

/**
 * A hub signed in to a fake cloud, against the SDK's fake Gladys.
 * Resolves `{ gladys, cloud, hub }`.
 */
export async function createSignedInHub({ config = {}, discover = true } = {}) {
  const { createFakeGladys } = await import('@gladysassistant/integration-sdk/testing');
  const { KwiksetHub } = await import('../src/hub.js');
  const cloud = createFakeKwiksetCloud({ challenge: false });
  const gladys = createFakeGladys({
    config: { email: cloud.email, password: cloud.password, ...config },
  });
  const hub = new KwiksetHub(gladys, { fetch: cloud.fetch });
  await hub.configure(gladys.fake.config);
  if (discover) {
    await hub.signIn();
  }
  return { gladys, cloud, hub };
}
