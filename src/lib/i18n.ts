import type { Locale } from '@/config/profiles';

export const LOCALES: Locale[] = ['en', 'es'];

export const UI = {
  en: {
    saveContact: 'Save contact',
    call: 'Call',
    text: 'Text',
    email: 'Email',
    website: 'Website',
    book: 'Book a meeting',
    greeting: 'Hear my introduction',
    stop: 'Stop',
    transcript: 'Transcript',
    services: 'Services',
    share: 'Share this card',
    shareHint: 'Scan with another phone to open this card.',
    copy: 'Copy link',
    copied: 'Link copied',
    replay: 'Replay introduction',
    language: 'Language',
    hologramLabel: (name: string) => `Holographic portrait of ${name}`,
    footer: 'Grandeza Cards',
  },
  es: {
    saveContact: 'Guardar contacto',
    call: 'Llamar',
    text: 'Mensaje',
    email: 'Correo',
    website: 'Sitio web',
    book: 'Agendar una reunión',
    greeting: 'Escuchar mi presentación',
    stop: 'Detener',
    transcript: 'Transcripción',
    services: 'Servicios',
    share: 'Compartir esta tarjeta',
    shareHint: 'Escanea con otro teléfono para abrir esta tarjeta.',
    copy: 'Copiar enlace',
    copied: 'Enlace copiado',
    replay: 'Repetir introducción',
    language: 'Idioma',
    hologramLabel: (name: string) => `Retrato holográfico de ${name}`,
    footer: 'Grandeza Cards',
  },
} satisfies Record<Locale, Record<string, unknown>>;

export type Strings = (typeof UI)['en'];
