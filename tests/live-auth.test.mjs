import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mapMeToSession, EMPTY_PERMISSIONS } from '../src/services/session-mapping.ts';
import { LiveAuthService } from '../src/services/live-auth.ts';
import { SessionStore } from '../src/services/session-store.ts';
import { ApiClient } from '../src/services/api-client.ts';

// Wire shape pinned to backend src/schemas/me.schema.ts and auth.schema.ts (2026-12-27).
const me = {
  user: { id: 'person-crew', name: 'Mira Shah', email: 'mira@example.test', phone: null, avatarUrl: null,
    roles: ['AGENT', 'EDITOR'], adminId: null, agentId: 'legacy-crew', agentProfession: 'BOTH',
    editorCategories: ['PHOTO_EDIT'], capabilityStatus: { shootingActive: true, editingActive: true } },
  studio: { name: 'Silver Studio', subdomain: 'silver', logoUrl: null, primaryColor: null, currency: 'INR', proEnabled: false },
  portals: ['staff', 'agent'], workspaces: ['EDITING', 'SHOOTS'],
  permissions: { pages: ['work', 'orders'], money: { revenue: 'none', cost: 'none', margin: 'none' },
    order: { client: 'none', crew: 'none', editing: 'view', payments: 'none' } },
  session: { id: 'session-crew', platform: 'IOS' },
};
const pair = { accessToken: 'access', accessTokenExpiresAt: '2026-12-27T12:15:00Z',
  refreshToken: 'refresh', refreshTokenExpiresAt: '2027-01-26T12:00:00Z' };
const choice = { membershipId: 'membership-silver', name: 'Silver Studio', subdomain: 'silver', logoUrl: null };
const json = (body, status = 200) => new Response(JSON.stringify(body), { status });
function setup(fetch, storageOverrides = {}) {
  const records = new Map();
  const store = new SessionStore({ getItem: async key => records.get(key) ?? null,
    setItem: async (key, value) => { records.set(key, value); }, removeItem: async key => { records.delete(key); }, ...storageOverrides });
  const client = new ApiClient({ baseUrl: 'https://api.example.test', sessionStore: store, fetch,
    now: () => Date.parse('2026-12-27T12:00:00Z') });
  return { store, client, records, service: new LiveAuthService(client, store) };
}

test('hidden identity and studio values stay absent and permissions come only from me', () => {
  const { session, permissions } = mapMeToSession(me);
  assert.equal(session.id, me.user.id);
  assert.equal(session.canonicalId, me.user.id);
  assert.equal(session.name, 'Mira Shah');
  assert.equal(session.studio.name, 'Silver Studio');
  for (const key of ['id', 'adminUpiId', 'adminUpiName', 'termsText', 'primaryColor']) assert.equal(key in session.studio, false);
  for (const key of ['phone', 'avatarUrl', 'legacyEditorId']) assert.equal(key in session, false);
  assert.equal('revenue' in session, false);
  assert.deepEqual(permissions.destinations, ['Work', 'Orders']);
  assert.deepEqual(permissions.money, me.permissions.money);
  assert.equal(session.activeWorkspace, 'EDITING');
  assert.deepEqual(mapMeToSession({ ...me, permissions: { ...me.permissions, pages: [] } }).permissions.destinations, []);
  assert.deepEqual(EMPTY_PERMISSIONS.destinations, []);
});

test('only Operations is mapped for the website-only gate and dual-role people start in a supported workspace', () => {
  const operations = mapMeToSession({ ...me, user: { ...me.user, roles: ['OWNER'] }, workspaces: ['OPERATIONS'] });
  assert.equal(operations.session.activeWorkspace, 'OPERATIONS');
  assert.equal(mapMeToSession({ ...me, workspaces: ['OPERATIONS', 'SHOOTS'] }).session.activeWorkspace, 'SHOOTS');
});

test('malformed me permissions fail closed instead of granting fixture defaults', () => {
  assert.throws(() => mapMeToSession({ ...me, permissions: null }));
  assert.throws(() => mapMeToSession({ ...me, user: { ...me.user, roles: ['SUPERUSER'] } }));
});

// Installed versions meet newer backends: a value this version does not know must not lock everybody out.
test('unknown pages, roles, workspaces, portals, levels and professions from a newer backend grant nothing and do not refuse the sign-in', () => {
  const newer = { ...me,
    user: { ...me.user, roles: ['ACCOUNTANT', 'AGENT'], agentProfession: 'DRONE_PILOT' },
    portals: ['staff', 'client'], workspaces: ['ACCOUNTS', 'OPERATIONS', 'SHOOTS'],
    permissions: { pages: ['work', 'reports', 'toString', 'orders'], money: { ...me.permissions.money, revenue: 'approve' },
      order: { ...me.permissions.order, payments: 'approve' } } };
  const { session, permissions } = mapMeToSession(newer);
  assert.deepEqual(session.roles, ['AGENT']);
  assert.equal(session.primaryRole, 'AGENT');
  assert.equal(session.isOwner, false);
  assert.deepEqual(session.availableWorkspaces, ['OPERATIONS', 'SHOOTS']);
  assert.equal(session.activeWorkspace, 'SHOOTS');
  assert.equal('agentProfession' in session, false);
  assert.deepEqual(permissions.destinations, ['Work', 'Orders']);
  assert.equal(permissions.money.revenue, 'none');
  assert.deepEqual(permissions.orderSections, { client: 'none', crew: 'none', editing: 'view', payments: 'none' });
});

test('an account without any known role or workspace, or with missing fields, is still refused', () => {
  assert.throws(() => mapMeToSession({ ...me, user: { ...me.user, roles: ['ACCOUNTANT'] } }));
  assert.throws(() => mapMeToSession({ ...me, workspaces: ['ACCOUNTS'] }));
  assert.throws(() => mapMeToSession({ ...me, workspaces: [] }));
  assert.throws(() => mapMeToSession({ ...me, portals: undefined }));
  assert.throws(() => mapMeToSession({ ...me, user: { ...me.user, id: undefined } }));
  assert.throws(() => mapMeToSession({ ...me, permissions: { ...me.permissions, pages: null } }));
  assert.throws(() => mapMeToSession({ ...me, permissions: { ...me.permissions, money: { revenue: 'none', cost: 'none' } } }));
});

test('needsStudio saves the studio-less pair, switches with its token, retains refresh, then loads me', async () => {
  const calls = [];
  const { service, store } = setup(async (url, options) => {
    calls.push([url, options]);
    if (url.endsWith('/login')) return json({ ...pair, context: null, needsStudio: true, studios: [choice] });
    if (url.endsWith('/switch')) {
      assert.equal(new Headers(options.headers).get('Authorization'), 'Bearer access');
      assert.deepEqual(JSON.parse(options.body), { membershipId: choice.membershipId });
      return json({ accessToken: 'switched-access', accessTokenExpiresAt: pair.accessTokenExpiresAt, context: { membershipId: choice.membershipId, studio: choice } });
    }
    assert.equal(new Headers(options.headers).get('Authorization'), 'Bearer switched-access');
    return json(me);
  });
  const result = await service.signIn({ email: me.user.email, password: 'test-password', device: { platform: 'IOS', appVersion: '1.0.0' } });
  assert.deepEqual(result, { needsStudio: true, studios: [choice] });
  assert.equal((await store.get()).membershipId, null);
  assert.equal(calls.length, 1);
  const signedIn = await service.chooseStudio(choice.membershipId);
  assert.equal(signedIn.session.id, me.user.id);
  assert.equal((await store.get()).refreshToken, pair.refreshToken);
  assert.equal((await store.get()).membershipId, choice.membershipId);
});

test('login with context loads me without fixture identity and sends optional studio only when provided', async () => {
  const { service } = setup(async (url, options) => {
    if (url.endsWith('/login')) {
      assert.equal('studio' in JSON.parse(options.body), false);
      assert.deepEqual(JSON.parse(options.body).device, { platform: 'ANDROID', appVersion: '1.0.0' });
      return json({ ...pair, context: { membershipId: choice.membershipId, studio: choice } });
    }
    return json(me);
  });
  const result = await service.signIn({ email: me.user.email, password: 'test-password', device: { platform: 'ANDROID', appVersion: '1.0.0' } });
  assert.equal(result.session.email, me.user.email);
});

test('restart resumes an unfinished studio choice from active memberships only', async () => {
  const { service, store } = setup(async () => json({ studios: [{ ...choice, status: 'ACTIVE' }, { ...choice, membershipId: 'invited', status: 'INVITED' }] }));
  await store.save({ ...pair, membershipId: null });
  assert.deepEqual(await service.restore(), { needsStudio: true, studios: [choice] });
});

test('logout clears locally even when backend is unavailable', async () => {
  const { service, store } = setup(async () => { throw new TypeError('Offline'); });
  await store.save({ ...pair, membershipId: choice.membershipId });
  await service.signOut();
  assert.equal(await store.get(), null);
});

test('a login response arriving after local sign-out cannot restore the cleared session', async () => {
  let releaseLogin;
  const blocked = new Promise(resolve => { releaseLogin = resolve; });
  const { service, store } = setup(async url => {
    if (url.endsWith('/login')) {
      await blocked;
      return json({ ...pair, context: { membershipId: choice.membershipId, studio: choice } });
    }
    return json(me);
  });
  const login = service.signIn({ email: me.user.email, password: 'test-password', device: { platform: 'IOS', appVersion: '1.0.0' } });
  await service.signOut();
  releaseLogin();
  await assert.rejects(login, /session has ended/i);
  assert.equal(await store.get(), null);
});

test('switch finishing after sign-out cannot replace the cleared session', async () => {
  let releaseSwitch;
  let switchStarted;
  const started = new Promise(resolve => { switchStarted = resolve; });
  const blocked = new Promise(resolve => { releaseSwitch = resolve; });
  const { service, store } = setup(async url => {
    if (url.endsWith('/switch')) {
      switchStarted();
      await blocked;
      return json({ accessToken: 'switched', accessTokenExpiresAt: pair.accessTokenExpiresAt,
        context: { membershipId: choice.membershipId, studio: choice } });
    }
    return new Response(null, { status: 204 });
  });
  await store.save({ ...pair, membershipId: null });
  const switching = service.chooseStudio(choice.membershipId);
  await started;
  await service.signOut();
  releaseSwitch();
  await assert.rejects(switching, /session has ended/i);
  assert.equal(await store.get(), null);
});

const rotated = { ...pair, accessToken: 'renewed', refreshToken: 'renewed-refresh' };
const refused = () => json({ code: 'SESSION_REVOKED', message: 'Session ended', requestId: 'req-ended' }, 401);

test('logout clears the phone before sending and cannot sign out a new login while waiting', async () => {
  const started = Promise.withResolvers();
  const release = Promise.withResolvers();
  const sent = [];
  let ended = 0;
  const { store, client, records, service } = setup(async (url, options) => {
    if (url.endsWith('/login')) return json({ ...rotated, context: { membershipId: choice.membershipId, studio: choice } });
    if (url.endsWith('/me')) return json(me);
    sent.push([new URL(url).pathname, new Headers(options.headers).get('Authorization'), records.size]);
    started.resolve();
    await release.promise;
    return refused();
  });
  client.setOnSessionEnded(() => ended++);
  await store.save({ ...pair, membershipId: 'previous' });
  let cleared = false;
  const logout = service.signOut(() => { cleared = true; });
  await started.promise;
  const beforeLogin = await store.get();
  const notified = cleared;
  await service.signIn({ email: me.user.email, password: 'test-password', device: { platform: 'IOS', appVersion: '1.0.0' } });
  release.resolve();
  await logout;
  assert.equal(beforeLogin, null, 'old session still present when logout started');
  assert.equal(notified, true);
  assert.deepEqual(sent, [['/v1/auth/logout', 'Bearer access', 0], ['/v1/auth/refresh', null, 1]]);
  assert.equal(ended, 0);
  assert.deepEqual(await store.get(), { ...rotated, membershipId: choice.membershipId });
  assert.equal(records.size, 1);
});

test('expired logout rotates once after deletion without persisting or ending another session', async () => {
  const events = [];
  const { service, store, client } = setup(async (url, options) => {
    if (url.endsWith('/refresh')) {
      events.push(['rotate', JSON.parse(options.body).refreshToken]);
      return json(rotated);
    }
    events.push([new URL(url).pathname, new Headers(options.headers).get('Authorization')]);
    return refused();
  }, { setItem: async () => { events.push('save'); }, removeItem: async () => { events.push('remove'); } });
  client.setOnSessionEnded(() => events.push('ended'));
  await store.save({ ...pair, accessTokenExpiresAt: '2026-12-27T11:59:00Z', membershipId: choice.membershipId });
  await service.signOut();
  assert.deepEqual(events, ['save', 'remove', ['rotate', 'refresh'], ['/v1/auth/logout', 'Bearer renewed']]);
  assert.equal(await store.get(), null);
});

test('failed local deletion reaches the caller after the server logout attempt', async () => {
  const events = [];
  const { store, service } = setup(async url => {
    events.push(new URL(url).pathname);
    throw new Error('offline');
  }, { removeItem: async () => { events.push('remove'); throw new Error('Device locked'); } });
  await store.save({ ...pair, membershipId: choice.membershipId });
  await assert.rejects(service.signOut(), /Device locked/);
  assert.deepEqual(events, ['remove', '/v1/auth/logout']);
  assert.equal(await store.get(), null);
});

test('logout and its rotation share a five second deadline', async t => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: Date.parse('2026-12-27T12:00:00Z') });
  const release = Promise.withResolvers();
  let signal;
  const { store, service } = setup(async (url, options) => {
    if (url.endsWith('/refresh')) {
      await release.promise;
      return json(rotated);
    }
    signal = options.signal;
    return new Promise(() => {});
  });
  await store.save({ ...pair, accessTokenExpiresAt: '2026-12-27T11:59:00Z', membershipId: choice.membershipId });
  const logout = service.signOut();
  await new Promise(resolve => setImmediate(resolve));
  t.mock.timers.tick(4000);
  release.resolve();
  await new Promise(resolve => setImmediate(resolve));
  t.mock.timers.tick(1000);
  assert.equal(signal.aborted, true);
  await logout;
});

test('a waiting old-studio mutation cannot refresh or retry during a switch', async () => {
  const releaseOld = Promise.withResolvers();
  const releaseSwitch = Promise.withResolvers();
  const switching = Promise.withResolvers();
  const calls = [];
  const { store, service, client } = setup(async url => {
    calls.push(new URL(url).pathname);
    if (url.endsWith('/switch')) {
      switching.resolve();
      await releaseSwitch.promise;
      return json({ accessToken: 'switched', accessTokenExpiresAt: pair.accessTokenExpiresAt, context: { membershipId: choice.membershipId } });
    }
    if (url.endsWith('/refresh')) return json(rotated);
    if (url.endsWith('/me')) return json(me);
    await releaseOld.promise;
    return calls.length === 2 ? refused() : json({ ok: true });
  });
  await store.save({ ...pair, membershipId: 'membership-old' });
  const old = client.post('/v1/agent/shoots/shoot-1/submission', { status: 'COMPLETED' }, { idempotencyKey: 'submit-1' });
  await new Promise(resolve => setImmediate(resolve));
  const change = service.chooseStudio(choice.membershipId);
  await switching.promise;
  releaseOld.resolve();
  const outcome = await old.catch(error => error.code);
  releaseSwitch.resolve();
  await change;
  assert.equal(outcome, 'SESSION_ENDED');
  assert.deepEqual(calls, ['/v1/agent/shoots/shoot-1/submission', '/v1/auth/switch', '/v1/me']);
});

test('the switch itself can refresh after a 401 in its new generation', async () => {
  const calls = [];
  const { store, service } = setup(async (url, options) => {
    calls.push([new URL(url).pathname, store.generation, new Headers(options.headers).get('Authorization')]);
    if (url.endsWith('/refresh')) return json(rotated);
    if (url.endsWith('/me')) return json(me);
    if (calls.length === 1) return refused();
    return json({ accessToken: 'switched', accessTokenExpiresAt: pair.accessTokenExpiresAt, context: { membershipId: choice.membershipId } });
  });
  await store.save({ ...pair, membershipId: null });
  const before = store.generation;
  await service.chooseStudio(choice.membershipId);
  assert.ok(calls[0][1] > before, 'switch posted before advancing generation');
  assert.deepEqual(calls.slice(0, 3), [
    ['/v1/auth/switch', before + 1, 'Bearer access'],
    ['/v1/auth/refresh', before + 1, null],
    ['/v1/auth/switch', before + 1, 'Bearer renewed'],
  ]);
  assert.equal((await store.get()).refreshToken, 'renewed-refresh');
  assert.equal((await store.get()).membershipId, choice.membershipId);
});

test('a live session read failure is retryable without losing the saved account', async () => {
  let locked = true;
  const { store, service } = setup(async () => json(me), { getItem: async () => {
    if (locked) throw new Error('Device locked');
    return JSON.stringify({ ...pair, membershipId: choice.membershipId });
  } });
  await assert.rejects(service.restore(), /Device locked/);
  locked = false;
  assert.equal((await service.restore()).session.id, me.user.id);
  assert.equal((await store.get()).membershipId, choice.membershipId);
});

test('sign-out can revoke the in-memory pair when a rotated token could not be written', async () => {
  const events = [];
  const { store, service } = setup(async (url, options) => {
    events.push([new URL(url).pathname, new Headers(options.headers).get('Authorization')]);
    return new Response(null, { status: 204 });
  }, {
    setItem: async () => { events.push('write'); throw new Error('Device locked'); },
    removeItem: async () => { events.push('remove'); },
  });
  await assert.rejects(store.saveRotated({ ...rotated, membershipId: choice.membershipId }), /Device locked/);
  await service.signOut();
  assert.deepEqual(events, ['write', 'remove', ['/v1/auth/logout', 'Bearer renewed']]);
});

test('a new login can refresh independently of the previous account during logout', async () => {
  const oldRefresh = Promise.withResolvers();
  const logoutStarted = Promise.withResolvers();
  const finishLogout = Promise.withResolvers();
  const { store, service, client } = setup(async (url, options) => {
    if (url.endsWith('/login')) return json({ ...rotated, context: { membershipId: choice.membershipId, studio: choice } });
    if (url.endsWith('/logout')) {
      logoutStarted.resolve();
      await finishLogout.promise;
      return new Response(null, { status: 204 });
    }
    if (url.endsWith('/refresh')) {
      if (JSON.parse(options.body).refreshToken === pair.refreshToken) await oldRefresh.promise;
      return json({ ...pair, accessToken: 'current-access', refreshToken: 'current-refresh' });
    }
    if (options.headers.get('Authorization') === 'Bearer current-access') return json(me);
    return refused();
  });
  await store.save({ ...pair, membershipId: 'previous' });
  const oldRequest = client.get('/v1/me').catch(error => error.code);
  await new Promise(resolve => setImmediate(resolve));
  const logout = service.signOut();
  await logoutStarted.promise;
  const login = service.signIn({ email: me.user.email, password: 'test-password', device: { platform: 'IOS', appVersion: '1.0.0' } });
  await new Promise(resolve => setImmediate(resolve));
  oldRefresh.resolve();
  finishLogout.resolve();
  await logout;
  assert.equal(await oldRequest, 'SESSION_ENDED');
  assert.equal((await login).session.id, me.user.id);
  assert.equal((await store.get()).accessToken, 'current-access');
});
