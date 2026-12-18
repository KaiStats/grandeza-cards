import { afterEach, describe, expect, test, vi } from 'vitest';
import { db } from '@/lib/supabase';

afterEach(() => vi.unstubAllEnvs());

describe('db()', () => {
  test('is off without both variables', () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', '');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', '');
    expect(db()).toBeNull();
  });

  test('refuses anything but a publishable key over https', () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://x.supabase.co/');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'sb_secret_abc');
    expect(() => db()).toThrow(/publishable/);
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_abc');
    expect(db()).toEqual({ url: 'https://x.supabase.co', key: 'sb_publishable_abc' });
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'http://x.supabase.co');
    expect(() => db()).toThrow(/https/);
  });
});
