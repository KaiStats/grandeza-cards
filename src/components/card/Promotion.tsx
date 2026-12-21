'use client';

import { useEffect, useState } from 'react';
import type { Locale, Promotion as PromotionData } from '@/config/profiles';
import type { Strings } from '@/lib/i18n';
import { promotionActive } from '@/lib/promotion';

const MINUTE = 60_000;

// Shown only while running, judged in the business's time zone. Appears after hydration so the
// cached HTML never shows an expired offer.
export function Promotion({ promotion, t, lang, onCta }: { promotion: PromotionData; t: Strings; lang: Locale; onCta: () => void }) {
  const [active, setActive] = useState(false);
  useEffect(() => {
    const tick = () => {
      try { setActive(promotionActive(promotion, new Date())); } catch { setActive(false); } // zone unknown to this browser
    };
    tick();
    const id = setInterval(tick, MINUTE);
    return () => clearInterval(id);
  }, [promotion]);
  if (!active) return null;

  return (
    <section className="promo" aria-labelledby="gz-promo">
      <p className="promo-label">{t.offer}</p>
      <h2 id="gz-promo">{promotion.title[lang]}</h2>
      {promotion.body && <p>{promotion.body[lang]}</p>}
      {promotion.ends && <p className="promo-ends">{t.offerEnds(formatDay(promotion.ends, lang))}</p>}
      {promotion.cta && (
        <a className="btn" href={promotion.cta.url} target="_blank" rel="noopener noreferrer" onClick={onCta}>
          {promotion.cta.label[lang]}
        </a>
      )}
    </section>
  );
}

const formatDay = (day: string, lang: Locale) =>
  new Intl.DateTimeFormat(lang === 'es' ? 'es-US' : 'en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' }).format(new Date(`${day}T12:00:00Z`));
