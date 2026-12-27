import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { ApiClient, ApiError } from '../src/services/api-client.ts';
import { SessionStore } from '../src/services/session-store.ts';

const now = Date.parse('2026-12-27T12:00:00Z');
const oldPair = { accessToken: 'old-access', accessTokenExpiresAt: new Date(now - 1).toISOString(),
  refreshToken: 'old-refresh', refreshTokenExpiresAt: new Date(now + 86400000).toISOString(), membershipId: 'member-agent' };
const newPair = { ...oldPair, accessToken: 'rotated-access', refreshToken: 'rotated-refresh',
  accessTokenExpiresAt: new Date(now + 900000).toISOString() };
const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers });
async function setup(fetch, pair = oldPair, storageOverrides = {}) {
  const records = new Map();
  const store = new SessionStore({ getItem: async key => records.get(key) ?? null,
    setItem: async (key, value) => { records.set(key, value); }, removeItem: async key => { records.delete(key); }, ...storageOverrides });
  await store.save(pair);
  let ended = 0;
  const client = new ApiClient({ baseUrl: 'https://api.example.test', sessionStore: store, fetch, now: () => now,
    onSessionEnded: () => { ended += 1; } });
  return { store, client, ended: () => ended };
}

test('parallel expired requests share one refresh and persist the rotated pair before either retry', async () => {
  let refreshes = 0;
  let stored;
  const { client, store } = await setup(async (url, options) => {
    if (url.endsWith('/v1/auth/refresh')) {
      refreshes += 1;
      assert.deepEqual(JSON.parse(options.body), { refreshToken: oldPair.refreshToken });
      await new Promise(resolve => setImmediate(resolve));
      return json(newPair);
    }
    assert.equal(stored.refreshToken, newPair.refreshToken);
    assert.equal(new Headers(options.headers).get('Authorization'), 'Bearer rotated-access');
    assert.equal(new Headers(options.headers).has('x-tenant-subdomain'), false);
    return json({ ok: true });
  }, oldPair, { setItem: async (_key, value) => { await new Promise(resolve => setImmediate(resolve)); stored = JSON.parse(value); } });
  await Promise.all([client.get('/v1/me'), client.get('/v1/me')]);
  assert.equal(refreshes, 1);
  assert.equal((await store.get()).membershipId, oldPair.membershipId);
});

test('403 preserves session and backend error envelope including request id and retry-after', async () => {
  const { client, store, ended } = await setup(async () => json({ code: 'FORBIDDEN', message: 'No access', requestId: 'req-403', fieldErrors: { field: 'Denied' } }, 403, { 'Retry-After': '42' }), newPair);
  await assert.rejects(client.get('/v1/me'), error => error instanceof ApiError && error.status === 403 && error.code === 'FORBIDDEN' && error.requestId === 'req-403' && error.retryAfter === '42' && error.fieldErrors.field === 'Denied');
  assert.deepEqual(await store.get(), newPair);
  assert.equal(ended(), 0);
});

for (const failure of ['network', 'server', 'rate-limit']) {
  test(`${failure} failure during refresh keeps the session`, async () => {
    const { client, store, ended } = await setup(async () => {
      if (failure === 'network') throw new TypeError('Failed to fetch');
      return json({ code: failure === 'server' ? 'UNAVAILABLE' : 'RATE_LIMITED', message: 'Try again', requestId: 'req-refresh' }, failure === 'server' ? 503 : 429);
    });
    await assert.rejects(client.get('/v1/me'));
    assert.deepEqual(await store.get(), oldPair);
    assert.equal(ended(), 0);
  });
}

test('refused refresh clears session and reports session ended once', async () => {
  const { client, store, ended } = await setup(async () => json({ code: 'REFRESH_INVALID', message: 'Invalid refresh', requestId: 'req-401' }, 401));
  await assert.rejects(client.get('/v1/me'), error => error.code === 'REFRESH_INVALID' && /session has ended/i.test(error.message));
  assert.equal(await store.get(), null);
  assert.equal(ended(), 1);
});

test('401 mutation retry preserves its body and Idempotency-Key', async () => {
  const attempts = [];
  const { client } = await setup(async (url, options) => {
    if (url.endsWith('/refresh')) return json(newPair);
    attempts.push(options);
    return attempts.length === 1 ? json({ code: 'TOKEN_EXPIRED', message: 'Expired', requestId: 'req-expired' }, 401) : json({ ok: true });
  }, { ...oldPair, accessTokenExpiresAt: newPair.accessTokenExpiresAt });
  await client.post('/v1/example', { name: 'Booking' }, { idempotencyKey: '32b570bb-1c0f-4d22-b07b-4a668007a1de' });
  assert.equal(attempts.length, 2);
  assert.equal(new Headers(attempts[0].headers).get('Idempotency-Key'), '32b570bb-1c0f-4d22-b07b-4a668007a1de');
  assert.equal(new Headers(attempts[0].headers).get('Idempotency-Key'), new Headers(attempts[1].headers).get('Idempotency-Key'));
  assert.equal(attempts[0].body, attempts[1].body);
});

test('a late 401 for the old access token uses the pair already rotated by a concurrent request', async () => {
  let refreshes = 0;
  let releaseLate;
  const late = new Promise(resolve => { releaseLate = resolve; });
  const { client } = await setup(async (url, options) => {
    if (url.endsWith('/refresh')) { refreshes += 1; return json(newPair); }
    if (new Headers(options.headers).get('Authorization') === 'Bearer old-access') {
      if (url.endsWith('/late')) await late;
      return json({ code: 'TOKEN_EXPIRED', message: 'Expired', requestId: 'req-late' }, 401);
    }
    return json({ ok: true });
  }, { ...oldPair, accessTokenExpiresAt: newPair.accessTokenExpiresAt });
  const lateRequest = client.get('/v1/late');
  await client.get('/v1/early');
  releaseLate();
  await lateRequest;
  assert.equal(refreshes, 1);
});

test('missing base URL fails without fetch and public login 401 never triggers refresh', async () => {
  let calls = 0;
  const { store } = await setup(async () => json({}));
  const missing = new ApiClient({ sessionStore: store, fetch: async () => { calls += 1; return json({}); } });
  await assert.rejects(missing.get('/v1/me'), error => error.code === 'LIVE_NOT_CONFIGURED');
  assert.equal(calls, 0);
  const { client, ended } = await setup(async () => { calls += 1; return json({ code: 'INVALID_CREDENTIALS', message: 'Incorrect credentials', requestId: 'req-login' }, 401); });
  await assert.rejects(client.post('/v1/auth/login', {}, { authenticated: false }), error => error.code === 'INVALID_CREDENTIALS');
  assert.equal(calls, 1);
  assert.equal(ended(), 0);
});

test('credentials, tokens and response bodies never reach console logs on success or failure', async () => {
  const logs = ['log', 'warn', 'error', 'info', 'debug'].map(method => mock.method(console, method, () => {}));
  try {
    const { client } = await setup(async url => url.endsWith('/refresh') ? json(newPair) : json({ code: 'FORBIDDEN', message: 'private@example.test old-refresh', requestId: 'req-private' }, 403));
    await assert.rejects(client.post('/v1/auth/login', { email: 'private@example.test', password: 'secret-password' }));
    assert.equal(logs.flatMap(log => log.mock.calls).length, 0);
  } finally { logs.forEach(log => log.mock.restore()); }
});

test('a failed rotated-pair write prevents retries and recovery persists it without another refresh', async () => {
  let failWrites = false;
  let refreshes = 0;
  let requests = 0;
  const { client, store } = await setup(async url => {
    if (url.endsWith('/refresh')) { refreshes += 1; failWrites = true; return json(newPair); }
    requests += 1;
    return json({ ok: true });
  }, oldPair, { setItem: async () => { if (failWrites) throw new Error('Device locked'); } });
  await assert.rejects(client.get('/v1/me'), /Device locked/);
  assert.equal(requests, 0);
  failWrites = false;
  await client.get('/v1/me');
  assert.equal(refreshes, 1);
  assert.equal(requests, 1);
  assert.equal((await store.get()).refreshToken, newPair.refreshToken);
});

test('refresh completed after sign-out cannot resurrect the session', async () => {
  let releaseRefresh;
  let refreshStarted;
  const started = new Promise(resolve => { refreshStarted = resolve; });
  const blocked = new Promise(resolve => { releaseRefresh = resolve; });
  const { client, store } = await setup(async () => {
    refreshStarted();
    await blocked;
    return json(newPair);
  });
  const request = client.get('/v1/me');
  await started;
  await store.clear();
  releaseRefresh();
  await assert.rejects(request, error => error.code === 'SESSION_ENDED');
  assert.equal(await store.get(), null);
});

test('access tokens refresh within 60 seconds of expiry', async () => {
  let refreshes = 0;
  const { client } = await setup(async url => {
    if (url.endsWith('/refresh')) { refreshes += 1; return json(newPair); }
    return json({ ok: true });
  }, { ...oldPair, accessTokenExpiresAt: new Date(now + 59_000).toISOString() });
  await client.get('/v1/me');
  assert.equal(refreshes, 1);
});

test('refused refresh preserves error metadata even if secure deletion fails', async () => {
  const { client, store, ended } = await setup(async () => json({ code: 'REFRESH_INVALID', message: 'Sign in again.', requestId: 'req-refused' }, 401, { 'Retry-After': '3' }), oldPair,
    { removeItem: async () => { throw new Error('Device locked'); } });
  await assert.rejects(client.get('/v1/me'), error => error instanceof ApiError && error.code === 'REFRESH_INVALID'
    && error.status === 401 && error.requestId === 'req-refused' && error.retryAfter === '3');
  assert.equal(await store.get(), null);
  assert.equal(ended(), 1);
});

test('clearing session while the refresh body is being decoded prevents late persistence', async () => {
  let releaseBody;
  let bodyStarted;
  const started = new Promise(resolve => { bodyStarted = resolve; });
  const body = new Promise(resolve => { releaseBody = resolve; });
  const { client, store } = await setup(async () => ({ ok: true, status: 200,
    text: async () => { bodyStarted(); await body; return JSON.stringify(newPair); } }));
  const request = client.get('/v1/me');
  await started;
  await store.clear();
  releaseBody();
  await assert.rejects(request, error => error.code === 'SESSION_ENDED');
  assert.equal(await store.get(), null);
});

const agentPair = { ...newPair, accessToken: 'arjun-access', refreshToken: 'arjun-refresh', membershipId: 'member-arjun' };
const nextPersonPair = { ...newPair, accessToken: 'sneha-access', refreshToken: 'sneha-refresh', membershipId: 'member-sneha' };
const expired = () => json({ code: 'SESSION_REVOKED', message: 'Ended', requestId: 'req-revoked' }, 401);

test('a request of the person who signed out is never retried as the person who signed in next', async () => {
  const sent = [];
  let release;
  const blocked = new Promise(resolve => { release = resolve; });
  const { client, store, ended } = await setup(async (_url, options) => {
    sent.push(new Headers(options.headers).get('Authorization'));
    await blocked;
    return expired();
  }, agentPair);
  const submission = client.post('/v1/agent/shoots/shoot-1/submission', { status: 'COMPLETED' }, { idempotencyKey: 'key-1' });
  await new Promise(resolve => setImmediate(resolve));
  await store.clear();
  await store.save(nextPersonPair);
  release();
  await assert.rejects(submission, error => error.code === 'SESSION_ENDED');
  assert.deepEqual(sent, ['Bearer arjun-access']);
  assert.deepEqual(await store.get(), nextPersonPair);
  assert.equal(ended(), 0);
});

test('a refused retry that arrives after another person signed in leaves their session alone', async () => {
  let release;
  const blocked = new Promise(resolve => { release = resolve; });
  let retried;
  const retryStarted = new Promise(resolve => { retried = resolve; });
  const { client, store, ended } = await setup(async (url, options) => {
    if (url.endsWith('/refresh')) return json({ ...agentPair, accessToken: 'arjun-rotated', refreshToken: 'arjun-rotated-refresh' });
    if (new Headers(options.headers).get('Authorization') === 'Bearer arjun-access') return expired();
    retried();
    await blocked;
    return expired();
  }, agentPair);
  const request = client.get('/v1/me');
  await retryStarted;
  await store.clear();
  await store.save(nextPersonPair);
  release();
  await assert.rejects(request, error => error.code === 'SESSION_ENDED');
  assert.deepEqual(await store.get(), nextPersonPair);
  assert.equal(ended(), 0);
});

test('a server that never answers fails as a network error instead of hanging sign-out and every later request', { timeout: 2000 }, async () => {
  const store = new SessionStore({ getItem: async () => null, setItem: async () => {}, removeItem: async () => {} });
  await store.save(newPair);
  const client = new ApiClient({ baseUrl: 'https://api.example.test', sessionStore: store, now: () => now, requestTimeoutMs: 20,
    fetch: (_url, { signal }) => new Promise((_resolve, reject) => { signal?.addEventListener('abort', () => reject(signal.reason)); }) });
  await assert.rejects(client.get('/v1/me'), error => error instanceof ApiError && error.code === 'NETWORK_FAILURE');
  assert.deepEqual(await store.get(), newPair);
});

test('fetch is called as a plain function, because a browser refuses it as a method of another object', async () => {
  const { client } = await setup(async function () {
    if (this !== undefined && this !== globalThis) throw new TypeError('Illegal invocation');
    return json({ ok: true });
  }, newPair);
  assert.deepEqual(await client.get('/v1/me'), { ok: true });
});

for (const stage of ['success', 'error', 'refresh']) {
  test(`a stalled ${stage} body times out even when fetch ignores abort`, async () => {
    const { store } = await setup(async () => json({}), stage === 'refresh' ? oldPair : newPair);
    let signal;
    const client = new ApiClient({ baseUrl: 'https://api.example.test', sessionStore: store, now: () => now, requestTimeoutMs: 15,
      fetch: async (_url, options) => {
        signal = options.signal;
        return new Response(new ReadableStream({ start() {} }), { status: stage === 'error' ? 403 : 200 });
      } });
    let watchdog;
    try {
      const outcome = await Promise.race([
        client.get('/v1/me').catch(error => error.code),
        new Promise(resolve => { watchdog = setTimeout(() => resolve('body still pending'), 300); }),
      ]);
      assert.equal(outcome, 'NETWORK_FAILURE');
      assert.equal(signal.aborted, true);
    } finally {
      clearTimeout(watchdog);
    }
  });
}

test('a completed non-JSON refresh body is INVALID_RESPONSE and never authorizes a request', async () => {
  const { client, store } = await setup(async () => new Response('not JSON'));
  await assert.rejects(client.get('/v1/me'), { code: 'INVALID_RESPONSE' });
  assert.deepEqual(await store.get(), oldPair);
});

for (const status of [409, 429, 503]) {
  test(`early refresh HTTP ${status} still tries the current bearer`, async () => {
    const sent = [];
    const { client, store } = await setup(async (url, options) => {
      if (url.endsWith('/refresh')) return json({ code: 'REFRESH_UNAVAILABLE', message: 'Try again' }, status);
      sent.push(options.headers.get('Authorization'));
      return json({ ok: true });
    }, { ...oldPair, accessTokenExpiresAt: new Date(now + 30_000).toISOString() });
    assert.deepEqual(await client.get('/v1/me'), { ok: true });
    assert.deepEqual(sent, ['Bearer old-access']);
    assert.equal((await store.get()).refreshToken, 'old-refresh');
  });
}

test('a clock 15 minutes fast causes at most one early refresh in five requests and still handles 401', async () => {
  const { store } = await setup(async () => json({}), { ...oldPair, accessTokenExpiresAt: newPair.accessTokenExpiresAt });
  let refreshes = 0;
  let requests = 0;
  const client = new ApiClient({ baseUrl: 'https://api.example.test', sessionStore: store, now: () => now + 900_000,
    fetch: async url => {
      if (url.endsWith('/refresh')) {
        refreshes++;
        return json({ ...newPair, accessToken: 'access-' + refreshes, refreshToken: 'refresh-' + refreshes });
      }
      requests++;
      return requests === 6 ? expired() : json({ ok: true });
    } });
  for (let index = 0; index < 5; index++) await client.get('/v1/me');
  assert.equal(refreshes, 1);
  await client.get('/v1/me');
  assert.equal(refreshes, 2);
  assert.equal(requests, 7);
});

// A new token lives 15 minutes. With the clock 14.5 minutes ahead it has 30 seconds left, so it is inside the refresh
// margin without having expired.
test('a clock just under 15 minutes fast does not refresh before every request either', async () => {
  const { store } = await setup(async () => json({}));
  let refreshes = 0;
  const client = new ApiClient({ baseUrl: 'https://api.example.test', sessionStore: store, now: () => now + 870_000,
    fetch: async url => {
      if (!url.endsWith('/refresh')) return json({ ok: true });
      refreshes++;
      return json({ ...newPair, accessToken: 'access-' + refreshes, refreshToken: 'refresh-' + refreshes });
    } });
  for (let index = 0; index < 5; index++) await client.get('/v1/me');
  assert.equal(refreshes, 1);
});
