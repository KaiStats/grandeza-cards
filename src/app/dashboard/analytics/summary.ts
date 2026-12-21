import type { EventKind } from '@/lib/events';

export type DailyRow = { day: string; slug: string; kind: EventKind; source: 'nfc' | 'qr' | 'link'; n: number };

export const RANGES = [7, 30, 90] as const;
export const ACTION_LABELS: [EventKind, string][] = [
  ['save_contact', 'Saved the contact'], ['call', 'Called'], ['text', 'Texted'], ['email', 'Emailed'],
  ['website', 'Opened the website'], ['book', 'Opened booking'], ['social', 'Opened a social profile'],
  ['copy_link', 'Copied the link'], ['lead', 'Shared their details'], ['promo', 'Opened the offer'],
];

/** Totals and a gap-free daily series (UTC days, oldest first) for the dashboard. */
export function summarize(rows: DailyRow[], days: number, today: Date) {
  const total = (pred: (r: DailyRow) => boolean) => rows.filter(pred).reduce((s, r) => s + Number(r.n), 0);
  const views = (r: DailyRow) => r.kind === 'view';
  const series = Array.from({ length: days }, (_, i) => {
    const d = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - (days - 1 - i)));
    const day = d.toISOString().slice(0, 10);
    return { day, n: total((r) => views(r) && r.day === day) };
  });
  const opens = total(views);
  return {
    opens,
    bySource: { nfc: total((r) => views(r) && r.source === 'nfc'), qr: total((r) => views(r) && r.source === 'qr'), link: total((r) => views(r) && r.source === 'link') },
    actions: ACTION_LABELS.map(([kind, label]) => ({ kind, label, n: total((r) => r.kind === kind) })),
    saveRate: opens ? Math.round((total((r) => r.kind === 'save_contact') / opens) * 100) : null,
    series,
    cards: [...new Set(rows.map((r) => r.slug))].sort().map((slug) => ({ slug, opens: total((r) => views(r) && r.slug === slug) })),
  };
}
