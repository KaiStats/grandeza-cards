// Card analytics events. Counting only: no identifiers ever leave the browser.
import { leadSource } from './lead';

export const EVENT_KINDS = ['view', 'save_contact', 'call', 'text', 'email', 'website', 'book', 'social', 'copy_link', 'lead', 'promo'] as const;
export type EventKind = (typeof EVENT_KINDS)[number];
export const isEventKind = (v: unknown): v is EventKind => EVENT_KINDS.includes(v as EventKind);

/** Fire-and-forget; never throws, never delays navigation. Respects Global Privacy Control. */
export function track(slug: string, kind: EventKind) {
  try {
    if ((navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl) return;
    const source = leadSource(new URLSearchParams(location.search).get('src'));
    navigator.sendBeacon('/api/event', JSON.stringify({ slug, kind, source }));
  } catch { /* counting must never break the card */ }
}
