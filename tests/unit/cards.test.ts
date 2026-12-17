import { describe, expect, test } from 'vitest';
import { resolveCard, type PhysicalCard } from '@/config/cards';

const cards: PhysicalCard[] = [
  { token: 'AAAAAAAAAAAAAAAA', slug: 'kai', label: 'a', status: 'active' },
  { token: 'BBBBBBBBBBBBBBBB', slug: 'kai', label: 'b', status: 'revoked' },
  { token: 'CCCCCCCCCCCCCCCC', slug: 'a b/../x', label: 'c', status: 'active' },
];

describe('resolveCard', () => {
  test('active card resolves to an internal profile path', () => {
    expect(resolveCard('AAAAAAAAAAAAAAAA', cards)).toEqual({ kind: 'profile', path: '/p/kai?src=nfc' });
  });
  test('revoked and unknown cards do not resolve', () => {
    expect(resolveCard('BBBBBBBBBBBBBBBB', cards).kind).toBe('revoked');
    expect(resolveCard('ZZZZZZZZZZZZZZZZ', cards).kind).toBe('unknown');
  });
  test('malformed tokens are rejected before lookup', () => {
    for (const t of ['', 'short', '//evil.com/xxxxxxxxxx', 'https://evil.com/aaaaaaaa', 'A'.repeat(65)]) {
      expect(resolveCard(t, cards).kind).toBe('unknown');
    }
  });
  test('slug is encoded so a path can never leave /p/', () => {
    const r = resolveCard('CCCCCCCCCCCCCCCC', cards);
    expect(r.kind === 'profile' && r.path.startsWith('/p/') && !r.path.includes('/..')).toBe(true);
  });
});
