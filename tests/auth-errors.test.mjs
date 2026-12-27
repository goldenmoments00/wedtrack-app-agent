import { test } from 'node:test';
import assert from 'node:assert/strict';
import { signInErrorMessage } from '../src/services/auth-errors.ts';
import { ApiError } from '../src/services/api-client.ts';

test('login errors distinguish wrong credentials, throttling with wait, offline and configuration', () => {
  assert.equal(signInErrorMessage(new ApiError({ code: 'INVALID_CREDENTIALS', status: 401, message: 'Invalid' })), 'Email or password is incorrect.');
  assert.equal(signInErrorMessage(new ApiError({ code: 'RATE_LIMITED', status: 429, message: 'Wait', retryAfter: '87' })), 'Too many attempts. Try again in 87 seconds.');
  assert.equal(signInErrorMessage(new ApiError({ code: 'NETWORK_FAILURE', status: 0, message: 'No network connection. Check your connection and try again.' })), 'No network connection. Check your connection and try again.');
  assert.equal(signInErrorMessage(new ApiError({ code: 'LIVE_NOT_CONFIGURED', status: 0, message: 'Live mode is not configured' })), 'Live mode is not configured');
});
