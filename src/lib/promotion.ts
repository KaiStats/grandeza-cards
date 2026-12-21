import type { Promotion } from '@/config/profiles';

/** Today's date ("YYYY-MM-DD") in a time zone. */
export const todayIn = (timeZone: string, now: Date) =>
  new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);

/** Is the promotion running on `now`'s date in its own time zone (start and end days included)? */
export function promotionActive(p: Promotion, now: Date): boolean {
  const today = todayIn(p.timeZone, now);
  return (!p.starts || today >= p.starts) && (!p.ends || today <= p.ends);
}
