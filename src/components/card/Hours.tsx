'use client';

import { useEffect, useState } from 'react';
import type { Hours as HoursData, Locale } from '@/config/profiles';
import { formatTime, openNow, placeOf } from '@/lib/hours';
import type { Strings } from '@/lib/i18n';

const MINUTE = 60_000;

export function Hours({ hours, t, lang }: { hours: HoursData; t: Strings; lang: Locale }) {
  // Open/closed depends on the visitor's clock, so it appears after hydration (the HTML stays cacheable).
  const [open, setOpen] = useState<boolean | null>(null);
  useEffect(() => {
    const tick = () => {
      try { setOpen(openNow(hours, new Date())); } catch { setOpen(null); } // zone unknown to this browser: just hide the label
    };
    tick();
    const id = setInterval(tick, MINUTE);
    return () => clearInterval(id);
  }, [hours]);

  return (
    <section className="hours" aria-labelledby="gz-hours">
      <h2 id="gz-hours">
        {t.hours}
        {open !== null && <span className={`open-state${open ? ' is-open' : ''}`}>{open ? t.openNow : t.closedNow}</span>}
      </h2>
      <dl>
        {hours.week.map((range, i) => (
          <div key={t.days[i]}>
            <dt>{t.days[i]}</dt>
            <dd>{range ? `${formatTime(range[0], lang)} – ${formatTime(range[1], lang)}` : t.closed}</dd>
          </div>
        ))}
      </dl>
      <p className="tz">{t.localTime(placeOf(hours.timeZone))}</p>
    </section>
  );
}
