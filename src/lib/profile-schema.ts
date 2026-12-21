// Profile content written by tenants is untrusted. Everything the card renders as a link, a vCard
// line or a file path passes through here; anything that doesn't fit is rejected, never repaired.
import * as Sentry from '@sentry/nextjs';
import type { Hours, Localized, Profile, Promotion } from '@/config/profiles';
import { isThemeId } from '@/config/themes';

type Row = { slug: string; theme: string; content: Record<string, unknown> };

const SLUG = /^[a-z0-9](?:[a-z0-9-]{0,46}[a-z0-9])?$/; // same rule as the database domain
const PHONE = /^\+[1-9]\d{6,14}$/; // E.164
const EMAIL = /^[^\s@?&;,<>"'()\\/:]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}$/i;
// C0/C1 controls, line/paragraph separators, and bidi marks/overrides (they can disguise a name).
const CONTROL = /[\u0000-\u001f\u007f-\u009f\u200e\u200f\u2028-\u202e\u2066-\u2069]/;
const MEDIA = (ext: string) => new RegExp(`^/media/[a-z0-9-]+/[a-z0-9_-]+\\.(?:${ext})$`);
const PORTRAIT = MEDIA('jpg|jpeg|png|webp');
const VCARD_PHOTO = MEDIA('jpg|jpeg');
const VIDEO = MEDIA('mp4');
const SOCIALS = ['linkedin', 'x', 'instagram'] as const;
const TIME = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const ZONES = new Set([...Intl.supportedValuesOf('timeZone'), 'UTC']);

export const isSlug = (s: string) => SLUG.test(s);

class Invalid extends Error {}
const fail = (what: string): never => { throw new Invalid(what); };
const obj = (v: unknown, what: string) =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : fail(what);

function text(v: unknown, max: number, what: string): string {
  if (typeof v !== 'string' || !v.trim() || v.length > max || CONTROL.test(v)) fail(what);
  return v as string;
}
const optional = <T>(v: unknown, read: (v: unknown) => T) => (v === undefined || v === null || v === '' ? undefined : read(v));

function localized(v: unknown, max: number, what: string): Localized {
  const o = obj(v, what);
  const en = text(o.en, max, what);
  return { en, es: optional(o.es, (s) => text(s, max, what)) ?? en };
}

function httpsUrl(v: unknown, what: string): string {
  const s = text(v, 2048, what);
  if (!s.startsWith('https://')) fail(what);
  const u = URL.canParse(s) ? new URL(s) : fail(what);
  if (u.username || u.password || !u.hostname.includes('.')) fail(what);
  return s;
}

const match = (re: RegExp, max: number, what: string) => (v: unknown) => {
  const s = text(v, max, what);
  return re.test(s) ? s : fail(what);
};

function list<T>(v: unknown, max: number, what: string, read: (v: unknown) => T): T[] {
  if (v === undefined) return [];
  if (!Array.isArray(v) || v.length > max) fail(what);
  return (v as unknown[]).map(read);
}

// One range per day, opening before closing (no overnight ranges yet), at least one open day.
function hours(v: unknown): Hours {
  const h = obj(v, 'hours');
  const timeZone = typeof h.timeZone === 'string' && ZONES.has(h.timeZone) ? h.timeZone : fail('time zone');
  if (!Array.isArray(h.week) || h.week.length !== 7) fail('hours');
  const week = (h.week as unknown[]).map((d): [string, string] | null => {
    if (d === null) return null;
    const ok = Array.isArray(d) && d.length === 2 && typeof d[0] === 'string' && typeof d[1] === 'string' && TIME.test(d[0]) && TIME.test(d[1]) && d[0] < d[1];
    return ok ? [d[0], d[1]] : fail('hours');
  });
  if (week.every((d) => d === null)) fail('hours');
  return { timeZone, week };
}

const DAY = /^\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/;
const day = (what: string) => (v: unknown) =>
  typeof v === 'string' && DAY.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().startsWith(v) ? v : fail(what);

function promotion(v: unknown): Promotion {
  const p = obj(v, 'promotion');
  const timeZone = typeof p.timeZone === 'string' && ZONES.has(p.timeZone) ? p.timeZone : fail('promotion time zone');
  const starts = optional(p.starts, day('promotion dates'));
  const ends = optional(p.ends, day('promotion dates'));
  if (starts && ends && starts > ends) fail('promotion dates');
  const body = optional(p.body, (b) => localized(b, 300, 'promotion body'));
  const cta = optional(p.cta, (c) => {
    const o = obj(c, 'promotion button');
    return { label: localized(o.label, 40, 'promotion button'), url: httpsUrl(o.url, 'promotion link') };
  });
  return {
    title: localized(p.title, 80, 'promotion title'),
    ...(body && { body }), ...(cta && { cta }), ...(starts && { starts }), ...(ends && { ends }),
    timeZone,
  };
}

// Builds a fresh object field by field, so unknown keys (or __proto__ tricks) never reach the page.
function build(r: Record<string, unknown>): Profile {
  const slug = typeof r.slug === 'string' && isSlug(r.slug) ? r.slug : fail('slug');
  const theme = isThemeId(r.theme) ? r.theme : fail('theme');
  const c = obj(r.content, 'content');
  const contact = obj(c.contact ?? {}, 'contact');
  const media = obj(c.media, 'media');
  // Each profile uses only its own folder, so one tenant can't wear another's portrait.
  const own = (re: RegExp, what: string) => (v: unknown) => {
    const s = match(re, 120, what)(v);
    return s.startsWith(`/media/${slug}/`) ? s : fail(what);
  };
  const hologram = optional(c.hologram, (h) => obj(h, 'hologram'));
  const bgTolerance = optional(hologram?.bgTolerance, (n) =>
    typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 255 ? n : fail('bgTolerance'));

  const profile: Profile = {
    slug,
    theme,
    firstName: text(c.firstName, 80, 'firstName'),
    lastName: text(c.lastName, 80, 'lastName'),
    company: text(c.company, 80, 'company'),
    org: text(c.org, 160, 'org'),
    title: localized(c.title, 120, 'title'),
    kicker: localized(c.kicker, 120, 'kicker'),
    positioning: localized(c.positioning, 500, 'positioning'),
    contact: Object.fromEntries(Object.entries({
      phone: optional(contact.phone, match(PHONE, 16, 'phone')),
      sms: optional(contact.sms, match(PHONE, 16, 'sms')),
      email: optional(contact.email, match(EMAIL, 254, 'email')),
      website: optional(contact.website, (v) => httpsUrl(v, 'website')),
      bookingUrl: optional(contact.bookingUrl, (v) => httpsUrl(v, 'bookingUrl')),
    }).filter(([, v]) => v !== undefined)),
    socials: list(c.socials, 6, 'socials', (v) => {
      const s = obj(v, 'social');
      const kind = SOCIALS.find((k) => k === s.kind) ?? fail('social kind');
      return { kind, url: httpsUrl(s.url, 'social url') };
    }),
    services: list(c.services, 12, 'services', (v) => {
      const s = obj(v, 'service');
      const price = optional(s.price, (p) => text(p, 40, 'service price'));
      return { name: text(s.name, 80, 'service name'), ...(price && { price }), body: localized(s.body, 500, 'service body') };
    }),
    media: {
      portrait: own(PORTRAIT, 'portrait')(media.portrait),
      ...(media.vcardPhoto != null && { vcardPhoto: own(VCARD_PHOTO, 'vcardPhoto')(media.vcardPhoto) }),
      ...(media.idleVideo != null && { idleVideo: own(VIDEO, 'idleVideo')(media.idleVideo) }),
    },
  };
  const open = optional(c.hours, hours);
  const promo = optional(c.promotion, promotion);
  return {
    ...profile,
    ...(open && { hours: open }),
    ...(promo && { promotion: promo }),
    ...(bgTolerance !== undefined && { hologram: { bgTolerance } }),
  };
}

/** Checks a row without side effects: the Profile, or the name of the first field that is out of bounds. */
export function validateProfile(row: unknown): { profile: Profile } | { invalid: string } {
  try {
    return { profile: build(obj(row, 'row')) };
  } catch (err) {
    if (!(err instanceof Invalid)) throw err;
    return { invalid: err.message };
  }
}

/** A database row as a Profile, or null (and the reason logged) when any field is out of bounds. */
export function parseProfile(row: unknown): Profile | null {
  const r = validateProfile(row);
  if ('profile' in r) return r.profile;
  console.error(`[profile] rejected stored profile: invalid ${r.invalid}`);
  Sentry.captureMessage(`Rejected stored profile: invalid ${r.invalid}`, 'warning'); // tampering or a Studio bug
  return null;
}

/** The inverse, for seeding the database from src/config. */
export function toRow({ slug, theme, ...content }: Profile): Row {
  return { slug, theme, content };
}
