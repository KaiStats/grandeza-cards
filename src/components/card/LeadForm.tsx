'use client';

import { useActionState, useEffect, useSyncExternalStore } from 'react';
import { shareDetails, type ShareState } from '@/app/p/[slug]/actions';
import type { Locale } from '@/config/profiles';
import type { Strings } from '@/lib/i18n';
import { track } from '@/lib/events';
import { leadSource } from '@/lib/lead';

const noSubscribe = () => () => {};
const sourceFromUrl = () => leadSource(new URLSearchParams(location.search).get('src'));

// A <details> so the card stays short; it opens and submits without JavaScript too.
export function LeadForm({ slug, company, name, t, lang }: { slug: string; company: string; name: string; t: Strings; lang: Locale }) {
  const [state, action, pending] = useActionState<ShareState, FormData>(shareDetails, {}); // plain server action: posts without JS too
  useEffect(() => { if (state.sent) track(slug, 'lead'); }, [state.sent, slug]);
  const src = useSyncExternalStore(noSubscribe, sourceFromUrl, () => 'link');

  if (state.sent) {
    return (
      <section className="exchange" aria-labelledby="gz-exchange">
        <h2 id="gz-exchange">{t.exchange}</h2>
        <p className="notice" role="status">{t.sent(name)}</p>
      </section>
    );
  }
  return (
    <section className="exchange" aria-labelledby="gz-exchange">
      <details open={Boolean(state.error)}>
        <summary className="btn"><span id="gz-exchange">{t.exchange}</span></summary>
        <form action={action} className="lead-form">
          <p className="hint">{t.exchangeHint(name)}</p>
          <input type="hidden" name="slug" value={slug} />
          <input type="hidden" name="src" value={src} />
          <input type="hidden" name="lang" value={lang} />
          <div className="trap" aria-hidden="true">
            <label>Leave empty <input name="url" tabIndex={-1} autoComplete="off" /></label>
          </div>
          <div className="field">
            <label htmlFor="lead-name">{t.yourName}</label>
            <input id="lead-name" name="name" required maxLength={120} autoComplete="name" />
          </div>
          <p className="hint" id="lead-either">{t.emailOrPhone}</p>
          <div className="field">
            <label htmlFor="lead-email">{t.yourEmail}</label>
            <input id="lead-email" name="email" type="email" maxLength={254} autoComplete="email" aria-describedby="lead-either" />
          </div>
          <div className="field">
            <label htmlFor="lead-phone">{t.yourPhone}</label>
            <input id="lead-phone" name="phone" type="tel" maxLength={20} autoComplete="tel" aria-describedby="lead-either" />
          </div>
          <div className="field">
            <label htmlFor="lead-company">{t.yourCompany}</label>
            <input id="lead-company" name="company" maxLength={120} autoComplete="organization" />
          </div>
          <div className="field">
            <label htmlFor="lead-message">{t.yourMessage}</label>
            <textarea id="lead-message" name="message" maxLength={1000} rows={3} />
          </div>
          <label className="check">
            <input type="checkbox" name="consent" value="yes" required /> {t.consent(company)}
          </label>
          <p className="hint">{t.privacy(company)}</p>
          {state.error && <p className="notice" role="alert">{t.leadErrors[state.error]}</p>}
          <button className="btn primary" disabled={pending}>{pending ? t.sending : t.send}</button>
        </form>
      </details>
    </section>
  );
}
