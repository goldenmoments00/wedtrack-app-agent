import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SessionStore } from '../src/services/session-store.ts';

export const tokens = {
  accessToken: 'test-access-token', accessTokenExpiresAt: '2026-12-27T12:00:00.000Z',
  refreshToken: 'wtr1_test-refresh-token', refreshTokenExpiresAt: '2027-01-26T12:00:00.000Z',
  membershipId: 'membership-crew',
};

test('session round trips as one secure record including membership and both expiries', async () => {
  const records = new Map();
  const storage = { getItem: async key => records.get(key) ?? null,
    setItem: async (key, value) => { records.set(key, value); }, removeItem: async key => { records.delete(key); } };
  const store = new SessionStore(storage);
  await store.save(tokens);
  assert.deepEqual(await new SessionStore(storage).get(), tokens);
  await store.clear();
  assert.equal(await new SessionStore(storage).get(), null);
});

test('failed rotated-token persistence rejects and retries persistence rather than losing the new token', async () => {
  let failing = true;
  const storage = { getItem: async () => null, removeItem: async () => {},
    setItem: async () => { if (failing) throw new Error('Device locked'); } };
  const store = new SessionStore(storage);
  await assert.rejects(store.save(tokens));
  await assert.rejects(store.get());
  failing = false;
  assert.deepEqual(await store.get(), tokens);
});

test('malformed persisted sessions fail closed', async () => {
  const store = new SessionStore({ getItem: async () => '{"accessToken":"partial"}',
    setItem: async () => {}, removeItem: async () => {} });
  await assert.rejects(store.get(), /stored session/i);
});
