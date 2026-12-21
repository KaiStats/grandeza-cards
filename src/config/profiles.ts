// Digital profiles. Phase 1 keeps them in code; Phase 2 moves this shape into
// Supabase (digital_profiles) behind the same getProfile() call.
// Leave a contact field empty to hide its button — never put a placeholder in.

import type { ThemeId } from './themes';

export type Locale = 'en' | 'es';
export type Localized = Record<Locale, string>;

/** Opening hours: Monday..Sunday, each one [open, close] range in 24 h "HH:MM", or null when closed. */
export type Hours = { timeZone: string; week: ([open: string, close: string] | null)[] };

/** A time-boxed offer. Dates are inclusive "YYYY-MM-DD" days in `timeZone`; either may be open-ended. */
export type Promotion = {
  title: Localized;
  body?: Localized;
  cta?: { label: Localized; url: string };
  starts?: string;
  ends?: string;
  timeZone: string;
};

export type Profile = {
  slug: string;
  theme: ThemeId;
  firstName: string;
  lastName: string;
  company: string;
  org: string; // vCard ORG line
  title: Localized;
  kicker: Localized;
  positioning: Localized;
  contact: {
    phone?: string; // E.164, e.g. +17025550100
    sms?: string;
    email?: string;
    website?: string;
    bookingUrl?: string; // Calendly / Cal.com link, shown as "Book a meeting"
  };
  socials: { kind: 'linkedin' | 'x' | 'instagram'; url: string }[];
  services: { name: string; price?: string; body: Localized }[]; // price is shown as written, e.g. "From $1,500"
  hours?: Hours;
  promotion?: Promotion;
  media: {
    portrait: string;    // hologram source + static fallback (in /public)
    vcardPhoto?: string; // small JPEG (≈320px) embedded in Save Contact (in /public)
    idleVideo?: string;  // silent seamless loop of the portrait, same framing; replaces the still after the intro
  };
  hologram?: { bgTolerance?: number };
};

export const PROFILES: Profile[] = [
  {
    slug: 'kai',
    theme: 'obsidian',
    firstName: 'Kai',
    lastName: 'Cogmon',
    company: 'Grandeza',
    org: 'Grandeza · CNH Consulting Services',
    title: { en: 'Founder', es: 'Fundador' },
    kicker: { en: 'AI governance & compliance', es: 'Gobernanza y cumplimiento de IA' },
    positioning: {
      en: 'I make the AI that talks to your customers safe, disclosed and defensible — built for service businesses.',
      es: 'Hago que la IA que habla con tus clientes sea segura, transparente y defendible — diseñada para negocios de servicios.',
    },
    contact: { phone: '+17028440938', email: 'kai@grandeza.io', website: 'https://grandeza.io', bookingUrl: 'https://grandeza.io' }, // Maya takes bookings on the site
    socials: [],
    services: [
      {
        name: 'Grandeza Scan',
        body: {
          en: 'A free, live diagnostic of how your business uses AI with customers today.',
          es: 'Un diagnóstico gratuito y en vivo de cómo tu negocio usa la IA con sus clientes hoy.',
        },
      },
      {
        name: 'Grandeza Hardening',
        body: {
          en: 'A governance layer for the chatbot you already run: disclosure, consent and audit trail.',
          es: 'Una capa de gobernanza para el chatbot que ya usas: divulgación, consentimiento y registro de auditoría.',
        },
      },
      {
        name: 'Grandeza Protected Intake',
        body: {
          en: 'Web intake and SMS follow-up, built compliant from the first message.',
          es: 'Recepción web y seguimiento por SMS, en cumplimiento desde el primer mensaje.',
        },
      },
      {
        name: 'Grandeza Guardian',
        body: {
          en: 'Ongoing monitoring that keeps your AI defensible as the rules change.',
          es: 'Monitoreo continuo que mantiene tu IA defendible a medida que cambian las reglas.',
        },
      },
    ],
    media: { portrait: '/media/kai/portrait.jpg', vcardPhoto: '/media/kai/avatar.jpg', idleVideo: '/media/kai/idle.mp4' },
  },
];

export const getProfile = (slug: string) => PROFILES.find((p) => p.slug === slug);
export const fullName = (p: Profile) => `${p.firstName} ${p.lastName}`;
