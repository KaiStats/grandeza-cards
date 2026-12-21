// Studio's form ⇄ profile mapping. Form fields are a flat map of strings so the editor can
// re-render exactly what was typed when a save is refused. Media, slug and hologram tuning are
// never taken from the form; they come from the stored document.
import type { Profile } from '@/config/profiles';

export type Fields = Record<string, string>;
export type Draft = { theme: string; content: Record<string, unknown> };

export const MAX_SERVICES = 12;
export const SOCIAL_KINDS = ['linkedin', 'x', 'instagram'] as const;

export function profileToFields(p: Profile): Fields {
  const f: Fields = {
    theme: p.theme, firstName: p.firstName, lastName: p.lastName, company: p.company, org: p.org,
    phone: p.contact.phone ?? '', sms: p.contact.sms ?? '', email: p.contact.email ?? '',
    website: p.contact.website ?? '', bookingUrl: p.contact.bookingUrl ?? '',
  };
  for (const k of ['title', 'kicker', 'positioning'] as const) {
    f[`${k}.en`] = p[k].en;
    f[`${k}.es`] = p[k].es === p[k].en ? '' : p[k].es; // blank Spanish falls back to English
  }
  for (const s of p.socials) f[`social.${s.kind}`] = s.url;
  p.services.forEach((s, i) => {
    f[`service.${i}.name`] = s.name;
    f[`service.${i}.price`] = s.price ?? '';
    f[`service.${i}.en`] = s.body.en;
    f[`service.${i}.es`] = s.body.es === s.body.en ? '' : s.body.es;
  });
  if (p.hours) {
    f['hours.on'] = '1';
    f['hours.tz'] = p.hours.timeZone;
    p.hours.week.forEach((d, i) => {
      f[`hours.${i}.open`] = d?.[0] ?? '';
      f[`hours.${i}.close`] = d?.[1] ?? '';
    });
  }
  return f;
}

// "702-844-0938" → "+17028440938" (US default); anything else is left for the validator to judge.
export function normalizePhone(s: string): string {
  const d = s.replace(/[\s().-]/g, '');
  if (/^\d{10}$/.test(d)) return `+1${d}`;
  if (/^1\d{10}$/.test(d)) return `+${d}`;
  return d;
}

// "grandeza.io" → "https://grandeza.io"; http:// and other schemes are left for the validator to refuse.
export const normalizeUrl = (s: string) => (s && !/^[a-z][a-z0-9+.-]*:/i.test(s) ? `https://${s}` : s);

export function fieldsToDraft(f: Fields, stored: Record<string, unknown>): Draft {
  const g = (k: string) => (f[k] ?? '').replace(/\s+/g, ' ').trim(); // textareas: no line breaks on a card
  const loc = (k: string) => ({ en: g(`${k}.en`), ...(g(`${k}.es`) && { es: g(`${k}.es`) }) });
  const contact = Object.fromEntries(Object.entries({
    phone: normalizePhone(g('phone')), sms: normalizePhone(g('sms')), email: g('email').toLowerCase(),
    website: normalizeUrl(g('website')), bookingUrl: normalizeUrl(g('bookingUrl')),
  }).filter(([, v]) => v));
  const services = [];
  for (let i = 0; i < MAX_SERVICES; i++) {
    const name = g(`service.${i}.name`);
    if (!name && !g(`service.${i}.en`) && !g(`service.${i}.price`)) continue; // blank row
    const price = g(`service.${i}.price`);
    services.push({ name, ...(price && { price }), body: loc(`service.${i}`) });
  }
  const content: Record<string, unknown> = {
    firstName: g('firstName'), lastName: g('lastName'), company: g('company'), org: g('org'),
    title: loc('title'), kicker: loc('kicker'), positioning: loc('positioning'),
    contact,
    socials: SOCIAL_KINDS.filter((k) => g(`social.${k}`)).map((kind) => ({ kind, url: normalizeUrl(g(`social.${kind}`)) })),
    services,
    media: stored.media,
    ...(stored.hologram !== undefined && { hologram: stored.hologram }),
  };
  if (f['hours.on']) {
    content.hours = {
      timeZone: g('hours.tz'),
      week: Array.from({ length: 7 }, (_, i) => {
        const open = g(`hours.${i}.open`);
        const close = g(`hours.${i}.close`);
        return open || close ? [open, close] : null;
      }),
    };
  }
  return { theme: g('theme'), content };
}

const MESSAGES: Record<string, string> = {
  theme: 'Pick a theme.',
  firstName: 'First name is required (80 characters max).',
  lastName: 'Last name is required (80 characters max).',
  company: 'Company is required (80 characters max).',
  org: 'The company line for saved contacts is required (160 characters max).',
  title: 'Title is required in English (120 characters max).',
  kicker: 'The line above your name is required in English (120 characters max).',
  positioning: 'The short description is required in English (500 characters max).',
  phone: 'Phone must be a full number, for example 702 555 0100 or +44 20 7946 0000.',
  sms: 'Text number must be a full number, for example 702 555 0100.',
  email: 'That email address doesn’t look right.',
  website: 'Website must be an https:// link.',
  bookingUrl: 'Booking link must be an https:// link.',
  'social url': 'Social links must be https:// links.',
  'service name': 'Each service needs a name (80 characters max).',
  'service body': 'Each service needs an English description (500 characters max).',
  'service price': 'Prices are 40 characters max.',
  services: 'Up to 12 services.',
  'time zone': 'Pick a time zone for your hours.',
  hours: 'Each open day needs an opening time before its closing time, and at least one day must be open.',
};
export const messageFor = (field: string) => MESSAGES[field] ?? `Check the ${field} field.`;
