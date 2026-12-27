import { test } from 'node:test';
import assert from 'node:assert/strict';
import { authProgress, authRoutes, readAuthPreferences } from '../src/context/auth-state.ts';
import { workspaceSwitch } from '../src/components/navigation/workspace-switch.ts';
import { signInFeedback, restoreFailure } from '../src/services/auth-errors.ts';
import { ApiError } from '../src/services/api-client.ts';

test('live workspace switching offers only the other supported mode without a persona', () => {
  const both = ['SHOOTS', 'OPERATIONS', 'EDITING'];
  assert.deepEqual(workspaceSwitch('live', { activeWorkspace: 'SHOOTS', availableWorkspaces: both }),
    { workspace: 'EDITING', toast: 'Switched to Editor Mode' });
  assert.deepEqual(workspaceSwitch('live', { activeWorkspace: 'EDITING', availableWorkspaces: both }),
    { workspace: 'SHOOTS', toast: 'Switched to Agent Mode' });
  for (const availableWorkspaces of [['SHOOTS'], ['SHOOTS', 'OPERATIONS'], ['EDITING', 'EDITING'], ['OPERATIONS']]) {
    assert.equal(workspaceSwitch('live', { activeWorkspace: availableWorkspaces[0], availableWorkspaces }), null);
  }
  assert.equal(workspaceSwitch('live', null), null);
  assert.equal(workspaceSwitch('demo', { activeWorkspace: 'SHOOTS', availableWorkspaces: ['SHOOTS'] }).personaId, 'editor-default');
  assert.equal(workspaceSwitch('demo', { activeWorkspace: 'OPERATIONS', availableWorkspaces: ['OPERATIONS'] }).personaId, 'agent-standard');
});

test('Retry session survives form errors and disappears for session-ended errors', () => {
  const live = { mode: 'live', isLiveConfigured: true, formError: null, authError: null };
  const failure = restoreFailure(new Error('Device locked'));
  for (const formError of ['Email or password is incorrect.', 'Please enter your password', 'Studio not found.']) {
    assert.equal(signInFeedback({ ...live, formError }).retry, false);
    assert.equal(signInFeedback({ ...live, formError, restoreIssue: failure }).retry, true);
  }
  assert.equal(signInFeedback({ ...live, restoreIssue: failure }).retry, true);
  assert.equal(signInFeedback({ ...live, restoreIssue: failure, isLiveConfigured: false }).retry, false);
  assert.equal(signInFeedback({ ...live, restoreIssue: failure, mode: 'demo' }).retry, false);
  for (const code of ['SESSION_ENDED', 'REFRESH_INVALID']) {
    const ended = restoreFailure(new ApiError({ status: 401, code, message: 'This session has ended.' }));
    assert.equal(signInFeedback({ ...live, restoreIssue: ended }).retry, false);
  }
  assert.equal(signInFeedback({ ...live, authError: { source: 'other', message: 'Could not change mode' } }).retry, false);
});

for (const key of ['demo_persona_id', 'studio_subdomain']) {
  test(`unreadable ${key} resets both demo preferences at start-up`, async () => {
    const preferences = { app_mode: 'demo', demo_persona_id: 'editor-default', studio_subdomain: 'aura' };
    const stored = await readAuthPreferences({ getItem: async name => {
      if (name === key) throw new Error('Device locked');
      return preferences[name] ?? null;
    } });
    assert.deepEqual(stored, { mode: 'demo', personaId: null, subdomain: null });
  });
}

test('changing from live to demo keeps sign-in available throughout the mode change', () => {
  const progress = authProgress('mode');
  const demo = { mode: 'demo', session: null, isAuthenticated: false };
  assert.equal(authRoutes({ ...demo, ...progress })?.signIn, true);
  assert.equal(progress.isPending, true);
  const restored = { ...demo, session: { availableWorkspaces: ['OPERATIONS'] }, isAuthenticated: true };
  assert.equal(authRoutes({ ...restored, ...authProgress(null) }).signIn, true);
});

test('the initial restore defers the navigator and later work leaves protected routes guarded', () => {
  const live = { mode: 'live', session: null, isAuthenticated: false };
  assert.equal(authRoutes({ ...live, ...authProgress('startup') }), null);
  for (const activity of [null, 'retry', 'signOut']) {
    const progress = authProgress(activity);
    assert.equal(progress.isPending, activity !== null);
    assert.deepEqual(authRoutes({ ...live, ...progress }), { signIn: true, app: false, operations: false });
    const restored = { ...live, isAuthenticated: true, session: { availableWorkspaces: ['EDITING'] } };
    assert.deepEqual(authRoutes({ ...restored, ...progress }), { signIn: false, app: true, operations: false });
    assert.deepEqual(authRoutes({ ...restored, ...progress, session: { availableWorkspaces: ['OPERATIONS'] } }),
      { signIn: false, app: false, operations: true });
  }
});
