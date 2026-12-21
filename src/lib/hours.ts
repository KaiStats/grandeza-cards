import type { Hours, Locale } from '@/config/profiles';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** Is the business open at `now`, in its own time zone? */
export function openNow(hours: Hours, now: Date): boolean {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: hours.timeZone, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  const range = hours.week[WEEKDAYS.indexOf(get('weekday'))];
  const time = `${get('hour')}:${get('minute')}`;
  return Boolean(range && time >= range[0] && time < range[1]);
}

// Formatted by hand, not Intl, so server and browser render identical text (no hydration mismatch).
export function formatTime(hhmm: string, lang: Locale): string {
  if (lang === 'es') return hhmm;
  const [h, m] = hhmm.split(':').map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

/** "America/Los_Angeles" → "Los Angeles". */
export const placeOf = (timeZone: string) => (timeZone.split('/').pop() ?? timeZone).replaceAll('_', ' ');
