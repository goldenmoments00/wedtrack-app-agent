import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Live sign-in posts email and password to this address. The sample named app.wedtrack.com, which is not the backend (2026-12-27).
test('the sample settings send live sign-in to the WedTrack backend', () => {
  const sample = readFileSync(new URL('../.env.example', import.meta.url), 'utf8');
  assert.match(sample, /^EXPO_PUBLIC_API_URL=https:\/\/api\.wedtrack\.in$/m);
});
