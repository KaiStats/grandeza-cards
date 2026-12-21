import { expect, test, vi } from 'vitest';
import { assignable, canManage, isRole, isUuid } from '@/lib/team';

vi.mock('server-only', () => ({}));
const { safeNext } = await import('@/lib/auth');

test('owners manage everyone; admins everyone but owners; others nobody', () => {
  expect(canManage('owner', 'owner')).toBe(true);
  expect(canManage('admin', 'designer')).toBe(true);
  expect(canManage('admin', 'owner')).toBe(false);
  expect(canManage('designer', 'analyst')).toBe(false);
  expect(assignable('admin')).not.toContain('owner');
  expect(assignable('owner')).toContain('owner');
  expect(assignable('sales')).toEqual([]);
});

test('form values are checked before they reach the database', () => {
  expect(isRole('billing')).toBe(true);
  expect(isRole('superuser')).toBe(false);
  expect(isUuid('00000000-0000-4000-8000-00000000000a')).toBe(true);
  expect(isUuid("1' or 1=1")).toBe(false);
});

test('only same-site paths are allowed after sign-in', () => {
  expect(safeNext('/invite/abc')).toBe('/invite/abc');
  expect(safeNext('/dashboard/team?org=1')).toBe('/dashboard/team?org=1');
  for (const bad of ['//evil.com', '/\\evil.com', 'https://evil.com', 'javascript:alert(1)', '/a b', '', null, 42]) {
    expect(safeNext(bad)).toBe('/dashboard/team');
  }
});

test('sign-in emails are capped per key within the window', async () => {
  const { allow } = await import('@/lib/rate-limit');
  const t = 1_000_000;
  expect([1, 2, 3].map((i) => allow('email:a@b.co', 3, 600_000, t + i))).toEqual([true, true, true]);
  expect(allow('email:a@b.co', 3, 600_000, t + 10)).toBe(false);
  expect(allow('email:other@b.co', 3, 600_000, t + 10)).toBe(true);
  expect(allow('email:a@b.co', 3, 600_000, t + 600_002)).toBe(true); // window passed
});

test('client IP prefers the headers the platform sets', async () => {
  const { clientIp } = await import('@/lib/rate-limit');
  expect(clientIp(new Headers({ 'x-forwarded-for': '6.6.6.6, 1.1.1.1', 'x-vercel-forwarded-for': '1.1.1.1' }))).toBe('1.1.1.1');
  expect(clientIp(new Headers({ 'x-real-ip': '2.2.2.2', 'x-forwarded-for': '6.6.6.6' }))).toBe('2.2.2.2');
  expect(clientIp(new Headers({ 'x-forwarded-for': '3.3.3.3, 4.4.4.4' }))).toBe('3.3.3.3');
  expect(clientIp(new Headers())).toBe('unknown');
});
