import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AgentWorkService, createSubmissionKeys, mergeShoots, readCount, roleState, shootState } from '../src/services/agent-work.ts';
import { ApiError } from '../src/services/api-client.ts';

// Wire shape pinned to backend src/schemas/shoot.schema.ts and pay.schema.ts (2026-12-28).
const photo = { role: 'PHOTO', status: 'ASSIGNED', legacy: false, count: 0, submitted: false, received: false, amountPaise: 1600000 };
const video = { ...photo, role: 'VIDEO', amountPaise: 950000 };
const shoot = {
  eventId: 'evt-ananya', orderNumber: 111, clientName: 'Ananya Ghosh & Ritwik Bose', eventName: 'Wedding', eventTypeName: 'Wedding', side: 'BOTH',
  eventDate: '2026-12-05T19:00:00.000Z', eventStatus: 'COMPLETED', location: 'Vedic Village, Rajarhat', roles: [photo], cancelled: false,
};
const detail = { ...shoot, eventAddress: null, locationLink: null, contactPhone: '+919830666555', package: 'Silver Wedding Package',
  crew: [{ id: 'agt-sneha', role: 'VIDEO', name: 'Sneha Das', phone: null, isPrimary: false, isCustom: false }] };

function service(answers) {
  const calls = [];
  const client = {
    get: async (path) => { calls.push(path); const answer = answers.shift(); if (answer instanceof Error) throw answer; return answer; },
    post: async (path, body, options) => { calls.push({ path, body, key: options.idempotencyKey }); const answer = answers.shift(); if (answer instanceof Error) throw answer; return answer; },
  };
  return { calls, work: new AgentWorkService(client) };
}

test('a month of shoots follows every page of both lists and joins the two halves of one shoot', async () => {
  const cancelledPhoto = { ...photo, status: 'CANCELLED' };
  const other = { ...shoot, eventId: 'evt-riya', eventDate: '2026-12-22T19:00:00.000Z' };
  const { calls, work } = service([
    { items: [{ ...other, roles: [video] }], nextCursor: null },
    { items: [shoot], nextCursor: 'next page/1' },
    { items: [{ ...other, roles: [cancelledPhoto] }], nextCursor: null },
  ]);
  const shoots = await work.monthShoots('2026-12');
  assert.deepEqual(shoots.map(({ eventId, roles }) => [eventId, roles.map(({ role }) => role)]), [['evt-ananya', ['PHOTO']], ['evt-riya', ['VIDEO', 'PHOTO']]]);
  assert.ok(calls.includes('/v1/agent/shoots?scope=upcoming&month=2026-12&limit=100'));
  assert.ok(calls.some((path) => path.endsWith('&cursor=next%20page%2F1')));
});

test('a list that is cut off says so', async () => {
  const { work } = service([{ items: [shoot], nextCursor: 'more' }]);
  assert.deepEqual(await work.shootsToCount(1), { items: [shoot], hasMore: true });
});

test('an answer that is not a shoot is refused instead of drawn', async () => {
  for (const answer of [{}, { items: [{ ...shoot, roles: undefined }], nextCursor: null }, { items: [{ ...shoot, eventDate: 'soon' }], nextCursor: null }, null]) {
    await assert.rejects(service([answer]).work.shootsToCount(1), (error) => error instanceof ApiError && error.code === 'INVALID_RESPONSE');
  }
  await assert.rejects(service([{ ...detail, crew: null }]).work.shoot('evt-ananya'), (error) => error.code === 'INVALID_RESPONSE');
  await assert.rejects(service([{ month: '2026-12' }, { items: [], nextCursor: null }, { items: [], nextCursor: null }]).work.monthPay('2026-12'), (error) => error.code === 'INVALID_RESPONSE');
});

test('a shoot id from a link cannot reach another address', async () => {
  const { calls, work } = service([detail]);
  await work.shoot('../pay?month=2026-12');
  assert.deepEqual(calls, ['/v1/agent/shoots/..%2Fpay%3Fmonth%3D2026-12']);
});

test('sending the same count again after a lost answer keeps its key, so it is counted once', async () => {
  let made = 0;
  const keys = createSubmissionKeys(() => `key-${++made}`);
  const lost = new ApiError({ code: 'NETWORK_FAILURE', status: 0, message: 'No network connection.' });
  const receipt = { eventId: 'evt-ananya', role: 'PHOTO', count: 1460, submitted: true, received: false };
  const { calls, work } = service([lost, receipt, receipt]);
  const send = (count) => keys.send('PHOTO', count, (key) => work.sendCount('evt-ananya', 'PHOTO', count, key));
  await assert.rejects(send(1460), lost);
  await send(1460);
  await send(1460);
  assert.deepEqual(calls.map(({ key }) => key), ['key-1', 'key-1', 'key-2']);
  assert.deepEqual(calls[0], { path: '/v1/agent/shoots/evt-ananya/submissions', body: { role: 'PHOTO', count: 1460 }, key: 'key-1' });
});

test('a changed count and another role each get a new key', async () => {
  let made = 0;
  const keys = createSubmissionKeys(() => `key-${++made}`);
  const used = [];
  const failing = (status) => async (key) => { used.push(key); throw new ApiError({ code: 'X', status, message: '' }); };
  await assert.rejects(keys.send('PHOTO', 100, failing(503)));
  await assert.rejects(keys.send('PHOTO', 200, failing(503)));
  await assert.rejects(keys.send('VIDEO', 200, failing(503)));
  assert.deepEqual(used, ['key-1', 'key-2', 'key-3']);
});

test('a refusal after a lost answer keeps the key, because the lost one may have been stored', async () => {
  // Codes from backend src/middleware/idempotency.ts, src/lib/errors.ts and src/routes/shoot.routes.ts (2026-12-28).
  const refusals = [['CONFLICT', 409], ['RATE_LIMITED', 429], ['HTTP_408', 408], ['UNAUTHENTICATED', 401], ['SHOOT_NOT_STARTED', 409]];
  let made = 0;
  const keys = createSubmissionKeys(() => `key-${++made}`);
  const used = [];
  for (const [code, status] of [['NETWORK_FAILURE', 0], ...refusals]) {
    await assert.rejects(keys.send('PHOTO', 1460, async (key) => { used.push(key); throw new ApiError({ code, status, message: '' }); }));
  }
  await keys.send('PHOTO', 1460, async (key) => { used.push(key); });
  assert.deepEqual([...new Set(used)], ['key-1']);
});

test('a key the studio knows from another request is given up, so Send is not refused for ever', async () => {
  let made = 0;
  const keys = createSubmissionKeys(() => `key-${++made}`);
  const used = [];
  await assert.rejects(keys.send('PHOTO', 1460, async (key) => { used.push(key); throw new ApiError({ code: 'IDEMPOTENCY_KEY_REUSED', status: 409, message: '' }); }));
  await keys.send('PHOTO', 1460, async (key) => { used.push(key); });
  assert.deepEqual(used, ['key-1', 'key-2']);
});

test('a count is a whole number the studio can store', () => {
  assert.equal(readCount(' 1,460 '), 1460);
  assert.equal(readCount('0'), 0);
  assert.equal(readCount('100000'), 100000);
  for (const text of ['', '  ', '-1', '12.5', '1e3', '100001', 'many']) assert.equal(readCount(text), null, text);
});

test('what a role still needs follows the day, the studio and the crew list', () => {
  const on = (today, role = photo, extra = {}) => roleState({ ...shoot, ...extra }, role, today);
  assert.equal(on('2026-12-04'), 'early');
  assert.equal(on('2026-12-05'), 'open');
  assert.equal(on('2026-12-09', { ...photo, submitted: true, count: 850 }), 'open');
  assert.equal(on('2026-12-09', { ...photo, submitted: true, received: true }), 'received');
  assert.equal(on('2026-12-09', { ...photo, status: 'NO_SHOW' }), 'off');
  assert.equal(on('2026-12-09', { ...photo, status: 'A_NEWER_STATUS' }), 'off');
  assert.equal(on('2026-12-09', photo, { cancelled: true }), 'off');
});

test('a shoot is labelled by what matters most to the person on it', () => {
  const on = (today, roles = [photo], extra = {}) => shootState({ ...shoot, roles, ...extra }, today);
  const sent = { ...photo, submitted: true };
  assert.equal(on('2026-12-01'), 'upcoming');
  assert.equal(on('2026-12-05'), 'today');
  assert.equal(on('2026-12-06'), 'needs-count');
  assert.equal(on('2026-12-06', [sent, video]), 'needs-count');
  assert.equal(on('2026-12-06', [sent]), 'done');
  assert.equal(on('2026-12-01', [photo], { cancelled: true }), 'cancelled');
  assert.equal(on('2026-12-01', [{ ...photo, status: 'CANCELLED' }]), 'off-crew');
  assert.equal(on('2026-12-01', [{ ...photo, status: 'CANCELLED' }, video]), 'upcoming');
});

test('joining the same shoot twice does not repeat a role', () => {
  assert.equal(mergeShoots([shoot, shoot])[0].roles.length, 1);
});
