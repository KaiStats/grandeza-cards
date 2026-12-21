import { expect, test } from 'vitest';
import { formatTime, openNow, placeOf } from '@/lib/hours';

const hours = { timeZone: 'America/Los_Angeles', week: [['09:00', '17:00'], null, null, null, null, null, null] as ([string, string] | null)[] };

test('open/closed is judged in the business time zone, not the visitor’s', () => {
  // Monday 2026-12-21: 16:59 and 17:00 Los Angeles time (UTC-8) are 00:59 and 01:00 UTC on Tuesday.
  expect(openNow(hours, new Date('2026-12-22T00:59:00Z'))).toBe(true);
  expect(openNow(hours, new Date('2026-12-22T01:00:00Z'))).toBe(false);
  expect(openNow(hours, new Date('2026-12-21T16:59:00Z'))).toBe(false); // 08:59 in LA
  expect(openNow(hours, new Date('2026-12-23T18:00:00Z'))).toBe(false); // Wednesday: closed
});

test('times read naturally in each language', () => {
  expect(formatTime('09:00', 'en')).toBe('9:00 AM');
  expect(formatTime('00:30', 'en')).toBe('12:30 AM');
  expect(formatTime('12:00', 'en')).toBe('12:00 PM');
  expect(formatTime('17:45', 'en')).toBe('5:45 PM');
  expect(formatTime('17:45', 'es')).toBe('17:45');
  expect(placeOf('America/Los_Angeles')).toBe('Los Angeles');
});
