import { expect, test } from 'vitest';
import { summarize, type DailyRow } from '@/app/dashboard/analytics/summary';

const today = new Date('2026-12-21T15:00:00Z');
const rows: DailyRow[] = [
  { day: '2026-12-21', slug: 'kai', kind: 'view', source: 'nfc', n: 3 },
  { day: '2026-12-20', slug: 'kai', kind: 'view', source: 'qr', n: 1 },
  { day: '2026-12-21', slug: 'kai', kind: 'save_contact', source: 'nfc', n: 2 },
  { day: '2026-12-21', slug: 'ana', kind: 'view', source: 'link', n: 4 },
];

test('totals, sources, save rate and a gap-free daily series', () => {
  const s = summarize(rows, 7, today);
  expect(s.opens).toBe(8);
  expect(s.bySource).toEqual({ nfc: 3, qr: 1, link: 4 });
  expect(s.saveRate).toBe(25);
  expect(s.series).toHaveLength(7);
  expect(s.series[0].day).toBe('2026-12-15');
  expect(s.series.at(-1)).toEqual({ day: '2026-12-21', n: 7 });
  expect(s.series.at(-2)).toEqual({ day: '2026-12-20', n: 1 });
  expect(s.actions.find((a) => a.kind === 'save_contact')!.n).toBe(2);
  expect(s.cards).toEqual([{ slug: 'ana', opens: 4 }, { slug: 'kai', opens: 4 }]);
});

test('no data shows zeros, and no made-up save rate', () => {
  const s = summarize([], 30, today);
  expect(s.opens).toBe(0);
  expect(s.saveRate).toBeNull();
  expect(s.series.every((d) => d.n === 0)).toBe(true);
});
