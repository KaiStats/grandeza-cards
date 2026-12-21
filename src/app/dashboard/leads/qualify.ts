// Rules-first lead qualification: every point has a reason the member can read. No model, no guesswork.
import type { LeadRow } from './statuses';

export type Temperature = 'hot' | 'warm' | 'cold';
export type Qualification = { score: number; temperature: Temperature; reasons: string[] };

const URGENT = /\b(urgent|asap|today|tomorrow|this week|right away|quote|price|pricing|cost|budget|urgente|hoy|mañana|esta semana|precio|cotizaci[oó]n|presupuesto)\b/i;
const HOT = 60;
const WARM = 35;

export function qualify(lead: Pick<LeadRow, 'source' | 'email' | 'phone' | 'company' | 'message'>, services: string[]): Qualification {
  const rules: [boolean, number, string][] = [
    [lead.source === 'nfc', 30, 'Met in person (tapped the card)'],
    [lead.source === 'qr', 15, 'Scanned the QR code'],
    [Boolean(lead.email && lead.phone), 20, 'Gave both email and phone'],
    [Boolean(lead.company), 15, 'Named their company'],
    [(lead.message?.length ?? 0) >= 20, 15, 'Wrote a real message'],
    [mentions(lead.message, services), 20, 'Asked about one of your services'],
    [URGENT.test(lead.message ?? ''), 15, 'Mentions timing or price'],
  ];
  const hits = rules.filter(([on]) => on);
  const score = Math.min(100, hits.reduce((s, [, pts]) => s + pts, 0));
  return { score, temperature: score >= HOT ? 'hot' : score >= WARM ? 'warm' : 'cold', reasons: hits.map(([, , why]) => why) };
}

const wordsOf = (s: string) => s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

// Whole words only, ignoring short words and words every service shares (usually the brand name).
function mentions(message: string | null, services: string[]): boolean {
  if (!message || services.length === 0) return false;
  const said = new Set(wordsOf(message));
  const names = services.map((n) => new Set(wordsOf(n).filter((w) => w.length > 3)));
  const shared = services.length > 1 ? [...names[0]].filter((w) => names.every((n) => n.has(w))) : [];
  return names.some((n) => [...n].some((w) => !shared.includes(w) && said.has(w)));
}

export type ProfileServices = { slug: string; services: { name?: unknown }[] | null };
export const SERVICES_SELECT = 'slug, services:content->services';

/** Each card's service names, read defensively from stored JSON. */
export const servicesBySlug = (profiles: ProfileServices[]) => new Map(profiles.map((p) => [p.slug,
  (Array.isArray(p.services) ? p.services : []).map((s) => s?.name).filter((n): n is string => typeof n === 'string')]));
