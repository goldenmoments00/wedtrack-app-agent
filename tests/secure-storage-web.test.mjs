import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { SecureStorage } from '../src/services/secure-storage.web.ts';

test('web session tokens remain in memory and never touch browser storage', async () => {
  const browserStorage = new Map();
  const writes = [];
  const previousWindow = globalThis.window;
  globalThis.window = { localStorage: {
    getItem: key => browserStorage.get(key) ?? null,
    setItem: (key, value) => { writes.push([key, value]); browserStorage.set(key, value); },
    removeItem: key => browserStorage.delete(key),
  } };
  try {
    await SecureStorage.setItem('live_session', '{"accessToken":"private-access","refreshToken":"private-refresh"}');
    assert.match(await SecureStorage.getItem('live_session'), /private-access/);
    assert.equal(writes.length, 0);
    await SecureStorage.setItem('app_mode', 'live');
    assert.deepEqual(writes, [['wedtrack_staff_app_mode', 'live']]);
    await SecureStorage.removeItem('live_session');
    assert.equal(await SecureStorage.getItem('live_session'), null);
  } finally { globalThis.window = previousWindow; }
});

test('storage failures do not log exception contents with credentials', async () => {
  const previousWindow = globalThis.window;
  const logs = ['log', 'warn', 'error', 'info', 'debug'].map(method => mock.method(console, method, () => {}));
  globalThis.window = { get localStorage() { throw new Error('private@example.test private-refresh'); } };
  try {
    await assert.rejects(SecureStorage.setItem('app_mode', 'live'), error => !error.message.includes('private'));
    assert.equal(logs.flatMap(log => log.mock.calls).length, 0);
  } finally {
    globalThis.window = previousWindow;
    logs.forEach(log => log.mock.restore());
  }
});
