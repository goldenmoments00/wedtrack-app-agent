import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as state from '../src/context/auth-state.ts';
import * as errors from '../src/services/auth-errors.ts';
import { ApiError, ApiClient } from '../src/services/api-client.ts';
import { LiveAuthService } from '../src/services/live-auth.ts';
import { SessionStore } from '../src/services/session-store.ts';

const pair = { accessToken: 'crew-access', accessTokenExpiresAt: '2027-01-01T12:00:00Z',
  refreshToken: 'crew-refresh', refreshTokenExpiresAt: '2027-02-01T12:00:00Z' };
const input = { email: 'mira@example.test', password: 'test-password', device: { platform: 'IOS', appVersion: '1.0.0' } };
const choice = { membershipId: 'membership-silver', name: 'Silver Studio', subdomain: 'silver', logoUrl: null };
const json = (body, status = 200) => new Response(JSON.stringify(body), { status });
const memory = () => {
  const records = new Map();
  return { records, getItem: async key => records.get(key) ?? null,
    setItem: async (key, value) => { records.set(key, value); }, removeItem: async key => { records.delete(key); } };
};
function serviceFor(fetch, storage = memory()) {
  const store = new SessionStore(storage);
  const client = new ApiClient({ baseUrl: 'https://api.example.test', sessionStore: store, fetch,
    now: () => Date.parse('2026-12-27T12:00:00Z') });
  return { service: new LiveAuthService(client, store), store, storage, client };
}

test('unreadable mode rejects startup instead of selecting a demo person', async () => {
  const keys = [];
  await assert.rejects(state.readAuthPreferences({ getItem: async key => { keys.push(key); throw new Error('Device locked'); } }), /Device locked/);
  assert.deepEqual(keys, ['app_mode']);
});

test('form errors stay visible without hiding Retry session', () => {
  for (const formError of ['Studio not found.', 'Please enter your password', 'Email or password is incorrect.']) {
    const feedback = errors.signInFeedback({ mode: 'live', isLiveConfigured: true, formError,
      authError: null, restoreIssue: errors.restoreFailure(new Error('Offline')) });
    assert.equal(feedback.retry, true);
    assert.equal(feedback.visibleError, formError);
  }
});

test('accepted login with failed me returns a restore issue and clears password before me', async () => {
  const events = [];
  const { service, store } = serviceFor(async url => {
    if (url.endsWith('/login')) return json({ ...pair, context: { membershipId: choice.membershipId } });
    events.push('me');
    return json({ code: 'UNAVAILABLE', message: 'Try again', requestId: 'req-me-unavailable' }, 503);
  });
  const result = await service.signIn(input, () => events.push('accepted'));
  assert.equal(result.restoreIssue?.source, 'restore');
  assert.deepEqual(events, ['accepted', 'me']);
  assert.equal((await store.get()).membershipId, choice.membershipId);
});

test('switch with failed me returns a restore issue with the switched session intact', async () => {
  const { service, store } = serviceFor(async url => url.endsWith('/switch')
    ? json({ accessToken: 'switched', accessTokenExpiresAt: pair.accessTokenExpiresAt, context: { membershipId: choice.membershipId } })
    : json({ code: 'UNAVAILABLE', message: 'Try again', requestId: 'req-me-unavailable' }, 503));
  await store.save({ ...pair, membershipId: null });
  const result = await service.chooseStudio(choice.membershipId);
  assert.equal(result.restoreIssue?.source, 'restore');
  assert.equal((await store.get()).accessToken, 'switched');
});

test('wrong credentials name the studio only when a studio was sent', () => {
  const error = new ApiError({ code: 'INVALID_CREDENTIALS', status: 401, message: 'The studio, email or password is not correct.' });
  assert.equal(errors.signInErrorMessage(error, { studio: 'silver' }), 'Studio, email or password is incorrect.');
  assert.equal(errors.signInErrorMessage(error), 'Email or password is incorrect.');
});

test('latest search alone can apply and every intervening auth action cancels it', () => {
  const guard = state.createStudioSearchGuard();
  const first = guard.start();
  const second = guard.start();
  assert.equal(guard.isCurrent(first), false);
  assert.equal(guard.isCurrent(second), true);
  for (const action of ['studio chosen', 'mode change', 'sign in', 'sign out', 'dialog close']) {
    const revision = guard.start();
    guard.cancel();
    assert.equal(guard.isCurrent(revision), false, action);
  }
});

test('demo preference write failures resolve while token writes still reject', async () => {
  const storage = { ...memory(), setItem: async () => { throw new Error('Device locked'); } };
  await state.saveDemoPreferences(storage, { demo_persona_id: 'editor-default', studio_subdomain: 'silver' });
  const store = new SessionStore(storage);
  await assert.rejects(store.save({ ...pair, membershipId: choice.membershipId }), /Device locked/);
});

const signedIn = workspaces => ({ mode: 'live', isLoading: false, isAuthenticated: true, session: { availableWorkspaces: workspaces } });
const signedOut = { mode: 'live', isLoading: false, isAuthenticated: false, session: null };

test('in live mode every screen that is not listed as connected is unavailable, also one added later', () => {
  const crew = signedIn(['SHOOTS', 'EDITING']);
  for (const [navigator, names] of [['root', ['orders/create-wedding', 'payments/index', 'events/[id]', 'settings/studio', 'future/index']],
    ['tabs', ['index', 'orders', 'schedule', 'work', 'future']]]) {
    for (const name of names) assert.equal(state.liveScreen(crew, navigator, name), 'unavailable', name);
  }
  assert.equal(state.liveScreen(crew, 'root', 'profile/index'), 'account');
  assert.equal(state.liveScreen(crew, 'tabs', 'more'), 'account');
  for (const name of ['index', '(tabs)', '(auth)/sign-in', '(auth)/forgot-password', 'operations-required']) {
    assert.equal(state.liveScreen(crew, 'root', name), 'connected', name);
  }
  const demo = { ...signedIn(['SHOOTS']), mode: 'demo' };
  assert.equal(state.liveScreen(demo, 'tabs', 'schedule'), 'connected');
  assert.equal(state.liveScreen(demo, 'root', 'future/index'), 'connected');
});

test('an agent gets live shoots and pay in the shoots workspace only, and never the demo screen under the same name', () => {
  const inWorkspace = activeWorkspace => ({ ...signedIn(['SHOOTS', 'EDITING']), session: { activeWorkspace, availableWorkspaces: ['SHOOTS', 'EDITING'] } });
  const agent = inWorkspace('SHOOTS');
  for (const name of ['index', 'orders', 'work', 'schedule']) {
    assert.equal(state.liveScreen(agent, 'tabs', name), 'agent', name);
    assert.equal(state.agentScreen(agent.session, 'tabs', name), name);
    assert.equal(state.liveScreen(inWorkspace('EDITING'), 'tabs', name), 'unavailable', name);
  }
  assert.equal(state.liveScreen(agent, 'root', 'events/[id]'), 'agent');
  assert.equal(state.liveScreen(inWorkspace('EDITING'), 'root', 'events/[id]'), 'unavailable');
  for (const name of ['orders/[id]/index', 'payroll/index', 'payments/index', 'work']) assert.equal(state.liveScreen(agent, 'root', name), 'unavailable', name);
  assert.equal(state.liveScreen(agent, 'tabs', 'more'), 'account');
  assert.equal(state.liveScreen({ ...agent, mode: 'demo' }, 'tabs', 'index'), 'connected');
  assert.equal(state.liveScreen({ ...agent, isAuthenticated: false }, 'root', 'events/[id]'), 'signIn');
});

// The gate stands in for the screen, and with it for the router's own redirect (Chromium, 2026-12-27: a signed-out person
// who opened /payroll saw "Not available yet" and no way to sign in).
test('a deep link sends a signed-out person to sign-in and an Operations-only person to their notice', () => {
  for (const name of ['payroll/index', 'profile/index', 'future/index']) {
    assert.equal(state.liveScreen(signedOut, 'root', name), 'signIn', name);
    assert.equal(state.liveScreen(signedIn(['OPERATIONS']), 'root', name), 'operations', name);
  }
  assert.equal(state.liveScreen(signedOut, 'root', '(auth)/sign-in'), 'connected');
  assert.equal(state.liveScreen(signedIn(['OPERATIONS']), 'root', 'operations-required'), 'connected');
});

test('account values include only supplied live identity with no placeholders', () => {
  assert.deepEqual(state.liveAccountValues({ name: 'Mira Shah', email: input.email, studio: { name: 'Silver Studio' }, roles: ['AGENT', 'EDITOR'], phone: '+919876543210', avatarUrl: 'https://media.example.test/mira.jpg' }),
    ['Mira Shah', input.email, 'Silver Studio', 'AGENT, EDITOR']);
  assert.deepEqual(state.liveAccountValues({ name: '', studio: {}, roles: [] }), []);
  assert.deepEqual(state.liveAccountValues(null), []);
});

test('live profile mutations reject before performing any local work', () => {
  assert.throws(() => state.requireDemoMode('live'), /Not available yet/);
  assert.doesNotThrow(() => state.requireDemoMode('demo'));
});

test('the way out of an unreadable mode saves live before starting and never starts anything when that fails', async () => {
  const storage = memory();
  assert.deepEqual(await state.resetToLiveMode(storage), { mode: 'live' });
  assert.equal(storage.records.get('app_mode'), 'live');
  await assert.rejects(state.resetToLiveMode({ setItem: async () => { throw new Error('Device locked'); } }), /Device locked/);
});

test('retry rereads mode and demo-only read failures still use default preferences', async () => {
  let locked = true;
  const storage = { getItem: async key => {
    if (key === 'app_mode') { if (locked) throw new Error('Device locked'); return 'live'; }
    throw new Error('Live startup must not read demo preferences');
  } };
  await assert.rejects(state.readAuthPreferences(storage), /Device locked/);
  locked = false;
  assert.deepEqual(await state.readAuthPreferences(storage), { mode: 'live' });
  assert.deepEqual(await state.readAuthPreferences({ getItem: async key => key === 'app_mode' ? 'demo' : Promise.reject(new Error('Device locked')) }),
    { mode: 'demo', personaId: null, subdomain: null });
  assert.deepEqual(await state.readAuthPreferences(memory()), { mode: 'demo', personaId: null, subdomain: null });
});

test('studio-less acceptance clears the password before token persistence and failed login does not clear it', async () => {
  const events = [];
  const storage = { ...memory(), setItem: async () => { events.push('persist'); throw new Error('Device locked'); } };
  const { service } = serviceFor(async () => json({ ...pair, context: null, needsStudio: true, studios: [choice] }), storage);
  const result = await service.signIn(input, () => events.push('accepted'));
  assert.equal(result.restoreIssue.source, 'restore');
  assert.deepEqual(events, ['accepted', 'persist']);
  const { service: refused } = serviceFor(async () => json({ code: 'INVALID_CREDENTIALS', message: 'Incorrect' }, 401));
  await assert.rejects(refused.signIn(input, () => events.push('wrong')), /Incorrect/);
  assert.deepEqual(events, ['accepted', 'persist']);
});

test('a refused sign-in leaves the saved session alone, so Retry session still has one to restore', async () => {
  const calls = [];
  const { service, store } = serviceFor(async url => {
    calls.push(new URL(url).pathname);
    return json({ code: 'INVALID_CREDENTIALS', message: 'The studio, email or password is not correct.', requestId: 'req-refused' }, 401);
  });
  await store.save({ ...pair, membershipId: choice.membershipId });
  await assert.rejects(service.signIn(input), error => error.code === 'INVALID_CREDENTIALS');
  assert.deepEqual(calls, ['/v1/auth/login']);
  assert.equal((await store.get()).refreshToken, pair.refreshToken);
});

test('an accepted sign-in ends the previous server session without waiting for it or touching the new one', async () => {
  const calls = [];
  const { service, store } = serviceFor(async (url, options) => {
    calls.push([new URL(url).pathname, new Headers(options.headers).get('Authorization')]);
    if (url.endsWith('/logout')) return new Promise(() => {});
    return json({ ...pair, accessToken: 'next-access', refreshToken: 'next-refresh', context: null, needsStudio: true, studios: [choice] });
  });
  await store.save({ ...pair, membershipId: choice.membershipId });
  assert.equal((await service.signIn(input)).needsStudio, true);
  assert.deepEqual(calls, [['/v1/auth/login', null], ['/v1/auth/logout', 'Bearer crew-access']]);
  assert.equal((await store.get()).accessToken, 'next-access');
});

test('a damaged saved session does not block a new sign-in', async () => {
  const storage = memory();
  storage.records.set('live_session', '{"accessToken":"cut off');
  const { service, store } = serviceFor(async () => json({ ...pair, context: null, needsStudio: true, studios: [choice] }), storage);
  assert.equal((await service.signIn(input)).needsStudio, true);
  assert.equal((await store.get()).refreshToken, pair.refreshToken);
});

test('a saved mode that is neither demo nor absent never opens demo', async () => {
  for (const mode of ['live', '', 'unknown']) {
    const storage = memory();
    storage.records.set('app_mode', mode);
    assert.deepEqual(await state.readAuthPreferences(storage), { mode: 'live' }, mode);
  }
});
