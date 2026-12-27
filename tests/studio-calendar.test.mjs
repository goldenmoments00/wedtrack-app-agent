import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addMonths, dayLabel, formatPaise, indianDay, monthGrid, monthLabel, shootDay, shootTime } from '../src/services/studio-calendar.ts';

test('a shoot shows the date and time the studio typed, never moved to another time zone', () => {
  assert.equal(shootDay('2026-12-05T19:30:00.000Z'), '2026-12-05');
  assert.equal(shootTime('2026-12-05T19:30:00.000Z'), '7:30 PM');
  assert.equal(shootTime('2026-12-05T00:15:00.000Z'), '12:15 AM');
  assert.equal(shootTime('2026-12-05T12:00:00.000Z'), '12:00 PM');
});

test('a shoot saved without a time never claims to start at midnight', () => {
  assert.equal(shootTime('2026-12-05T00:00:00.000Z'), null);
});

test('today and payment days are the calendar day in India, whatever zone the phone is in', () => {
  assert.equal(indianDay(new Date('2026-12-04T18:29:59.000Z')), '2026-12-04');
  assert.equal(indianDay(new Date('2026-12-04T18:30:00.000Z')), '2026-12-05');
});

test('months roll over the year in both directions', () => {
  assert.equal(addMonths('2026-12', 1), '2027-01');
  assert.equal(addMonths('2027-01', -1), '2026-12');
  assert.equal(monthLabel('2027-01'), 'January 2027');
  assert.equal(dayLabel('2026-12-05'), 'Sat, 5 Dec 2026');
});

test('the month grid starts on Monday and holds every day once, with blanks around it', () => {
  const december = monthGrid('2026-12'); // 1 December 2026 is a Tuesday
  assert.deepEqual(december.slice(0, 3), [null, '2026-12-01', '2026-12-02']);
  assert.equal(december.length % 7, 0);
  assert.equal(december.filter(Boolean).length, 31);
  assert.equal(monthGrid('2028-02').filter(Boolean).length, 29);
  assert.equal(monthGrid('2027-02')[0], '2027-02-01'); // a Monday
});

test('money keeps its paise and groups as in India', () => {
  assert.equal(formatPaise(12345600), '₹1,23,456');
  assert.equal(formatPaise(900050), '₹9,000.50');
  assert.equal(formatPaise(0), '₹0');
  assert.equal(formatPaise(-250000), '-₹2,500');
});
