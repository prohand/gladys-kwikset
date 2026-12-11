import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  KwiksetAuthError,
  KwiksetClient,
  KwiksetError,
  codeMedium,
  jwtExpiry,
} from '../src/kwikset.js';
import { createFakeKwiksetCloud, fakeJwt } from './fake-kwikset.js';

function signedInClient(cloud, onTokens = () => {}) {
  return new KwiksetClient({ fetch: cloud.fetch, onTokens });
}

test('jwtExpiry reads the exp claim and tolerates garbage', () => {
  const token = fakeJwt(120);
  const expiry = jwtExpiry(token);
  assert.ok(Math.abs(expiry - (Date.now() + 120_000)) < 2000);
  assert.equal(jwtExpiry('not-a-jwt'), null);
  assert.equal(jwtExpiry(null), null);
  assert.equal(jwtExpiry('a.!!!.c'), null);
});

test('codeMedium follows the broker: SMS when the phone is verified, e-mail otherwise', () => {
  assert.equal(codeMedium({ medium: ['phone', 'email'], isphoneverified: 'true' }), 'phone');
  assert.equal(codeMedium({ medium: ['phone', 'email'], isphoneverified: 'false' }), 'email');
  assert.equal(codeMedium({ medium: 'phone' }), 'phone');
  assert.equal(codeMedium({}), 'email');
});

test('sign-in with a verification code stores the refresh tokens', async () => {
  const cloud = createFakeKwiksetCloud();
  const saved = [];
  const client = signedInClient(cloud, (tokens) => saved.push(tokens));

  const result = await client.login(cloud.email, cloud.password);
  assert.deepEqual(result, { verification: 'phone' });
  assert.equal(client.hasSession, false);
  assert.equal(client.pendingVerification, 'phone');

  await client.verify(` ${cloud.code} `);
  assert.equal(client.hasSession, true);
  assert.equal(client.pendingVerification, null, 'the password is no longer held');
  assert.equal(saved.length, 1);
  assert.deepEqual(saved[0], {
    email: cloud.email,
    refreshToken: 'refresh-primary-1',
    refreshTokenSecondary: 'refresh-backup-1',
  });
});

test('a sign-in without challenge is immediate', async () => {
  const cloud = createFakeKwiksetCloud({ challenge: false });
  const client = signedInClient(cloud);
  assert.deepEqual(await client.login(cloud.email, cloud.password), { verification: null });
  assert.equal(client.hasSession, true);
});

test('a wrong password or a wrong code is an auth error, and the challenge stays open', async () => {
  const cloud = createFakeKwiksetCloud();
  const client = signedInClient(cloud);
  await assert.rejects(client.login(cloud.email, 'wrong'), KwiksetAuthError);
  await assert.rejects(client.login('', ''), KwiksetAuthError);

  await client.login(cloud.email, cloud.password);
  await assert.rejects(client.verify('000000'), /Invalid code/);
  assert.equal(client.pendingVerification, 'phone', 'the user can retry');
  await client.verify(cloud.code);
  assert.equal(client.hasSession, true);
});

test('verify without a pending sign-in is refused', async () => {
  const client = new KwiksetClient({ fetch: createFakeKwiksetCloud().fetch });
  await assert.rejects(client.verify('123456'), KwiksetAuthError);
});

test('a stored session is renewed before the first request, with both regions', async () => {
  const cloud = createFakeKwiksetCloud({ challenge: false });
  const first = signedInClient(cloud);
  await first.login(cloud.email, cloud.password);

  const restored = new KwiksetClient({
    fetch: cloud.fetch,
    email: cloud.email,
    refreshToken: first.refreshToken,
    refreshTokenSecondary: first.refreshTokenSecondary,
  });
  const homes = await restored.getHomes();
  assert.equal(homes.length, 1);
  assert.equal(cloud.refreshCount, 1);
  const { headers } = cloud.requests.at(-1);
  assert.match(headers.Authorization, /^Bearer /);
  assert.match(headers.AuthorizationSecondary, /^Bearer /);

  await restored.getHomes();
  assert.equal(cloud.refreshCount, 1, 'a valid id token is reused');
});

test('a revoked session is an auth error', async () => {
  const cloud = createFakeKwiksetCloud({ challenge: false });
  const client = signedInClient(cloud);
  await client.login(cloud.email, cloud.password);
  cloud.revokeSessions();
  client.idToken = null; // force a renewal
  await assert.rejects(client.getHomes(), KwiksetAuthError);
});

test('no session at all is an auth error, without any request', async () => {
  const cloud = createFakeKwiksetCloud();
  const client = signedInClient(cloud);
  await assert.rejects(client.getHomes(), KwiksetAuthError);
  assert.equal(cloud.requests.length, 0);
});

test('a server error is a plain Kwikset error', async () => {
  const cloud = createFakeKwiksetCloud({ challenge: false });
  const client = signedInClient(cloud);
  await client.login(cloud.email, cloud.password);
  cloud.failWith = 503;
  const err = await client.getHomes().catch((e) => e);
  assert.ok(err instanceof KwiksetError);
  assert.ok(!(err instanceof KwiksetAuthError));
  assert.equal(err.status, 503);
});

test('an unreachable cloud never echoes the request', async () => {
  const client = new KwiksetClient({
    fetch: async () => {
      throw new TypeError('fetch failed');
    },
  });
  const err = await client.login('me@example.com', 'secret-password').catch((e) => e);
  assert.ok(err instanceof KwiksetError);
  assert.doesNotMatch(err.message, /secret-password/);
});

test('the lock command addresses the serial and names the user (7 characters)', async () => {
  const cloud = createFakeKwiksetCloud({ challenge: false });
  const client = signedInClient(cloud);
  await client.login(cloud.email, cloud.password);
  await client.sendLockCommand('SN-FRONT', 'unlock', { firstname: 'Alexander', lastname: 'Smith' });
  assert.deepEqual(cloud.lastCommand, {
    serial: 'SN-FRONT',
    action: 'unlock',
    source: { name: 'Alexand', device: 'apikwik' },
  });
  assert.equal(cloud.requests.at(-1).method, 'PATCH');
  await assert.rejects(client.sendLockCommand('SN-FRONT', 'open'), /Unknown lock action/);
});

test('signOut forgets the session', async () => {
  const cloud = createFakeKwiksetCloud({ challenge: false });
  const client = signedInClient(cloud);
  await client.login(cloud.email, cloud.password);
  client.signOut();
  assert.equal(client.hasSession, false);
});
