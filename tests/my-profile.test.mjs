import { test } from 'node:test';
import assert from 'node:assert/strict';
import { afterFailedSave, ageText, contactOf, draftOf, experienceText, gearName, initialsOf, isUpiId, knownBadges, MyProfileService, readContact, readDraft, withSoftware } from '../src/services/my-profile.ts';
import { ApiError } from '../src/services/api-client.ts';

// Wire shape pinned to backend src/schemas/me.schema.ts (2026-12-28).
const fx3 = { id: 'b1f0c1de-0d0a-4b59-9a58-0f4f3ad0a001', brand: 'SONY', model: 'FX3' };
const noGear = { cameras: [], lenses: [], lights: [], audio: [] };
const details = { birthYear: 1996, experienceSinceYear: 2018, location: 'Behala, Kolkata', gear: { ...noGear, cameras: [fx3] }, software: ['Premiere Pro'] };
const profile = { name: 'Arjun Mehta', email: 'arjun.mehta@example.in', phone: '+919830111222', avatarUrl: null, emailVerified: true, details };
const payout = { upiId: 'arjun.mehta@okaxis', upiName: 'Arjun Mehta', changedAt: '2026-12-10T06:30:00.000Z' };

function service(answer) {
  const calls = [];
  const reply = method => async (path, body, options) => { calls.push({ method, path, body, key: options?.idempotencyKey }); if (answer instanceof Error) throw answer; return answer; };
  const request = async (path, options) => { calls.push({ path, ...options }); if (answer instanceof Error) throw answer; return answer; };
  return { calls, mine: new MyProfileService({ get: reply('GET'), patch: reply('PATCH'), put: reply('PUT'), request }, () => 'key-1') };
}
const changesOf = (draft, saved = details) => readDraft(saved, { ...draftOf(saved), ...draft }, 2026);

test('profile and payout UPI are read, and an answer of another shape is refused instead of drawn', async () => {
  assert.deepEqual(await service(profile).mine.profile(), profile);
  assert.deepEqual(await service({ upiId: null, upiName: null, changedAt: null }).mine.payoutUpi(), { upiId: null, upiName: null, changedAt: null });
  // A backend from before migration 026 answers without details.
  for (const answer of [{ ...profile, details: undefined }, { ...profile, details: { ...details, gear: { cameras: [] } } }, null]) {
    await assert.rejects(service(answer).mine.profile(), error => error instanceof ApiError && error.code === 'INVALID_RESPONSE');
  }
  await assert.rejects(service({ upiId: 5 }).mine.payoutUpi(), error => error.code === 'INVALID_RESPONSE');
});

test('a gear brand from a newer backend is kept and shown by its code', () => {
  assert.equal(gearName(fx3), 'Sony FX3');
  assert.equal(gearName({ id: 'a', brand: 'OTHER', model: 'Zhiyun Crane 4' }), 'Zhiyun Crane 4');
  assert.equal(gearName({ id: 'a', brand: 'HASSELBLAD', model: 'X2D' }), 'HASSELBLAD X2D');
});

test('saving sends each change once, with a key', async () => {
  const { calls, mine } = service(details);
  await mine.saveDetails({ location: null });
  await mine.savePayoutUpi({ upiId: 'arjun.mehta@okaxis', upiName: 'Arjun Mehta', currentPassword: 'Howrah-Bridge-Fog-42' });
  assert.deepEqual(calls, [
    { method: 'PATCH', path: '/v1/me/profile/details', body: { location: null }, key: 'key-1' },
    { method: 'PUT', path: '/v1/me/payout-upi', body: { upiId: 'arjun.mehta@okaxis', upiName: 'Arjun Mehta', currentPassword: 'Howrah-Bridge-Fog-42' }, key: 'key-1' },
  ]);
});

test('only what changed is sent, so an old screen cannot overwrite the gear', () => {
  assert.deepEqual(changesOf({}), {});
  assert.deepEqual(changesOf({ location: ' Salt Lake ' }), { location: 'Salt Lake' });
  assert.deepEqual(changesOf({ location: '  ', birthYear: '' }), { location: null, birthYear: null });
  assert.deepEqual(changesOf({ birthYear: '1996', experienceSinceYear: '2019' }), { experienceSinceYear: 2019 });
  assert.deepEqual(changesOf({ gear: noGear, software: [] }), { gear: noGear, software: [] });
});

test('a year the studio would refuse is explained before it is sent', () => {
  for (const birthYear of ['2026', '2013', '1925', '96', '12', '19966', '1e3']) assert.throws(() => changesOf({ birthYear }), /birth year.*1926 to 2012/, birthYear);
  assert.deepEqual(changesOf({ birthYear: '2012' }), { birthYear: 2012 });
  assert.deepEqual(changesOf({ birthYear: '1926' }), { birthYear: 1926 });
  for (const experienceSinceYear of ['1949', '2027', '8']) assert.throws(() => changesOf({ experienceSinceYear }), /started working.*1950 to 2026/, experienceSinceYear);
  assert.deepEqual(changesOf({ experienceSinceYear: '2026' }), { experienceSinceYear: 2026 });
});

test('age and experience follow the current year', () => {
  assert.equal(ageText(1996, 2026), '30 years');
  assert.equal(experienceText(2018, 2026), '8 years, since 2018');
  assert.equal(experienceText(2025, 2026), '1 year, since 2025');
  assert.equal(experienceText(2026, 2026), 'Since 2026');
});

test('a software name is added once, whatever its capitals', () => {
  assert.deepEqual(withSoftware(['Premiere Pro'], ' DaVinci Resolve '), ['Premiere Pro', 'DaVinci Resolve']);
  assert.throws(() => withSoftware(['Premiere Pro'], 'premiere pro'), /already in your list/);
  assert.throws(() => withSoftware([], '  '), /Type the name/);
  assert.throws(() => withSoftware(Array.from({ length: 20 }, (_, index) => `Tool ${index}`), 'One more'), /20/);
});

test('a UPI ID follows the rule of the backend', () => {
  // Pattern and length from backend src/services/payout-upi.service.ts.
  for (const good of ['arjun.mehta@okaxis', 'a_b-1@ybl', '9830111222@paytm']) assert.equal(isUpiId(good), true, good);
  for (const bad of ['', 'not a upi', 'arjun@', '@okaxis', 'a@b@c', `${'a'.repeat(100)}@ybl`]) assert.equal(isUpiId(bad), false, bad);
});

const levelTwo = { code: 'LEVEL_2', awardedAt: '2026-12-09T19:30:00.000Z', awardedByName: 'Aditi Kundu' };

test('badges are read, and an answer of another shape is refused instead of drawn', async () => {
  const { calls, mine } = service({ items: [levelTwo] });
  assert.deepEqual(await mine.badges(), [levelTwo]);
  assert.equal(calls[0].path, '/v1/me/achievements');
  for (const answer of [null, {}, { items: [{ ...levelTwo, awardedAt: 'yesterday' }] }, { items: [{ ...levelTwo, awardedByName: null }] }]) {
    await assert.rejects(service(answer).mine.badges(), error => error.code === 'INVALID_RESPONSE');
  }
});

test('a badge from a newer backend is skipped and the order of the studio is kept', () => {
  const shown = knownBadges([{ ...levelTwo, code: 'SHOOTS_10' }, { ...levelTwo, code: 'SHOOTS_500' }, levelTwo]);
  assert.deepEqual(shown.map(({ look, awardedByName }) => [look.title, awardedByName]), [['10+ Shoots Club', 'Aditi Kundu'], ['Level 2 Pro Shooter', 'Aditi Kundu']]);
});

const contactChanges = (draft, saved = profile) => readContact(saved, { ...contactOf(saved), ...draft });

test('name and phone go to their own address, with a key', async () => {
  const { calls, mine } = service(profile);
  await mine.saveContact({ phone: '+919830111333' });
  assert.deepEqual(calls, [{ method: 'PATCH', path: '/v1/me/profile', body: { phone: '+919830111333' }, key: 'key-1' }]);
});

test('only a changed name or phone is sent', () => {
  assert.deepEqual(contactChanges({}), {});
  assert.deepEqual(contactChanges({ name: ' Arjun Mehta ' }), {});
  assert.deepEqual(contactChanges({ name: ' Arjun S. Mehta ' }), { name: 'Arjun S. Mehta' });
  assert.deepEqual(contactChanges({ phone: ' 98301 11333 ' }), { phone: '98301 11333' });
  // The studio never recorded a phone: saving something else must not demand one.
  assert.deepEqual(contactChanges({ name: 'Arjun S. Mehta' }, { ...profile, phone: null }), { name: 'Arjun S. Mehta' });
  // Kept as an older form saved it, and not touched here.
  assert.deepEqual(contactChanges({}, { ...profile, name: 'Arjun Mehta ', phone: '12345' }), {});
});

test('a name or phone the studio would refuse is explained before it is sent', () => {
  assert.throws(() => contactChanges({ name: '  ' }), /Enter your name/);
  // 10 to 15 digits, from backend src/lib/phone.ts. It drops letters silently, so they are refused here.
  for (const phone of ['', '98301', '+91 98301 1133', '1234567890123456', 'call 9830111333']) assert.throws(() => contactChanges({ phone }), /phone number/, phone);
  for (const phone of ['9830111333', '+91 (98301) 11-333', '098301 11333', '+44 20 7946 0958']) assert.deepEqual(contactChanges({ phone }), { phone });
});

test('after a failed save the draft is compared with what the studio holds, but only for the fields that were sent', () => {
  // The answer was lost, but the phone was taken. The place was changed on another device meanwhile.
  const current = { ...profile, phone: '+919830111333', details: { ...details, location: 'Howrah' } };
  const before = afterFailedSave(profile, ['phone', 'birthYear'], current);
  assert.deepEqual(before, { ...profile, phone: '+919830111333' });
  assert.deepEqual(readContact(before, contactOf(profile)), { phone: '+919830111222' });
  assert.deepEqual(readDraft(before.details, draftOf(details), 2026), {});
  // A phone that never arrived can be cleared again.
  const noPhone = { ...profile, phone: null };
  assert.deepEqual(readContact(afterFailedSave(noPhone, ['phone'], noPhone), { name: 'Arjun Mehta', phone: '' }), {});
});

test('a photo is sent as the picture itself, not as JSON, and removed without a body, each with a key', async () => {
  const { calls, mine } = service(profile);
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);
  await mine.savePhoto(jpeg);
  await mine.removePhoto();
  assert.deepEqual(calls, [
    { path: '/v1/me/photo', method: 'PUT', body: jpeg, headers: { 'Content-Type': 'image/jpeg' }, idempotencyKey: 'key-1' },
    { path: '/v1/me/photo', method: 'DELETE', idempotencyKey: 'key-1' },
  ]);
});

test('without a photo the first letters of the first and last name stand in', () => {
  assert.equal(initialsOf('Arjun S. Mehta'), 'AM');
  assert.equal(initialsOf('  ishita  '), 'I');
  assert.equal(initialsOf('অর্ণব সেন'), 'অস');
  assert.equal(initialsOf(' '), '');
});
