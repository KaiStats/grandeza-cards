'use client';

// The public digital identity page. Server-rendered as plain HTML first, so name,
// Save Contact and every contact link work before (or without) JavaScript, WebGL or video.

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Hologram, type HologramHandle } from '@/components/hologram/Hologram';
import { Hours } from './Hours';
import { Icon, type IconName } from './icons';
import { LeadForm } from './LeadForm';
import { Promotion } from './Promotion';
import { fullName, type Locale, type Profile } from '@/config/profiles';
import { isThemeId, THEMES, type ThemeId } from '@/config/themes';
import { track, type EventKind } from '@/lib/events';
import { LOCALES, UI } from '@/lib/i18n';

const LANG_KEY = 'gz:lang';

// Language lives in localStorage; the server snapshot is 'en' so hydration matches.
const langListeners = new Set<() => void>();
const langStore = {
  subscribe(cb: () => void) { langListeners.add(cb); return () => { langListeners.delete(cb); }; },
  get(): Locale {
    let stored: string | null = null;
    try { stored = localStorage.getItem(LANG_KEY); } catch { /* storage blocked */ }
    if (stored === 'en' || stored === 'es') return stored;
    return navigator.language.toLowerCase().startsWith('es') ? 'es' : 'en';
  },
  set(next: Locale) {
    try { localStorage.setItem(LANG_KEY, next); } catch { /* storage blocked: still switches this view */ }
    pendingLang = next;
    langListeners.forEach((f) => f());
  },
};
let pendingLang: Locale | null = null;
const getLang = () => pendingLang ?? langStore.get();

// ?theme= previews any theme on a live card (sales demos); invalid values are ignored.
const noSubscribe = () => () => {};
const queryTheme = () => {
  const requested = new URLSearchParams(location.search).get('theme');
  return isThemeId(requested) ? requested : null;
};

/** `live`: the public card (counts visits, takes details). Off in Studio previews and without a database. */
export function Card({ profile, live = false }: { profile: Profile; live?: boolean }) {
  const lang = useSyncExternalStore(langStore.subscribe, getLang, () => 'en' as Locale);
  const themeId: ThemeId = useSyncExternalStore(noSubscribe, queryTheme, () => null) ?? profile.theme;
  const [copied, setCopied] = useState(false);
  const holo = useRef<HologramHandle>(null);
  const t = UI[lang];
  const theme = THEMES[themeId];
  const name = fullName(profile);
  const { contact } = profile;

  const counted = useRef(false);
  useEffect(() => {
    if (!live || counted.current) return;
    counted.current = true;
    track(profile.slug, 'view');
  }, [live, profile.slug]);
  const count = (kind: EventKind) => () => { if (live) track(profile.slug, kind); };

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dataset.theme = themeId;
  }, [lang, themeId]);

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(`${location.origin}/p/${profile.slug}`);
      setCopied(true);
      count('copy_link')();
      setTimeout(() => setCopied(false), 2200);
    } catch (err) {
      console.error('[card] copy failed', err);
    }
  }

  type Action = { icon: IconName; label: string; href: string; external?: boolean; kind: EventKind };
  const sms = contact.sms ?? contact.phone;
  const secondary = [
    contact.phone ? { icon: 'call', label: t.call, href: `tel:${contact.phone}`, kind: 'call' } : null,
    sms ? { icon: 'text', label: t.text, href: `sms:${sms}`, kind: 'text' } : null,
    contact.email ? { icon: 'email', label: t.email, href: `mailto:${contact.email}`, kind: 'email' } : null,
    contact.website ? { icon: 'website', label: t.website, href: contact.website, external: true, kind: 'website' } : null,
  ].filter((a): a is Action => a !== null);

  return (
    <main className="card" data-theme={themeId}>
      <header className="topbar">
        <span className="wordmark">{profile.company}</span>
        <div className="lang" role="group" aria-label={t.language}>
          {LOCALES.map((l) => (
            <button key={l} type="button" aria-pressed={lang === l} onClick={() => langStore.set(l)} lang={l}>
              {l.toUpperCase()}
            </button>
          ))}
        </div>
      </header>

      <section className="hero">
        <Hologram
          ref={holo}
          portrait={profile.media.portrait}
          idleVideo={profile.media.idleVideo}
          label={t.hologramLabel(name)}
          theme={theme}
          introKey={profile.slug}
          bgTolerance={profile.hologram?.bgTolerance}
        />
      </section>

      <div className="content">
        <section className="identity" aria-labelledby="gz-name">
          <p className="kicker">{profile.kicker[lang]}</p>
          <h1 id="gz-name">{name}</h1>
          <p className="role">{profile.title[lang]} · {profile.company}</p>
          <p className="positioning">{profile.positioning[lang]}</p>
        </section>

        <nav className="actions" aria-label={t.saveContact}>
          <a className="btn primary" href={`/p/${profile.slug}/vcard`} download={`${profile.slug}.vcf`} onClick={count('save_contact')}>
            <Icon name="contact" />
            {t.saveContact}
          </a>
          {contact.bookingUrl && (
            <a className="btn" href={contact.bookingUrl} target="_blank" rel="noopener noreferrer" onClick={count('book')}>
              <Icon name="book" />
              {t.book}
            </a>
          )}
          {secondary.length > 0 && (
            <ul className="quick" data-count={secondary.length}>
              {secondary.map((a) => (
                <li key={a.icon}>
                  <a href={a.href} onClick={count(a.kind)} {...(a.external && { target: '_blank', rel: 'noopener noreferrer' })}>
                    <Icon name={a.icon} />
                    <span>{a.label}</span>
                  </a>
                </li>
              ))}
            </ul>
          )}
          {profile.socials.length > 0 && (
            <ul className="socials">
              {profile.socials.map((s) => (
                <li key={s.kind}>
                  <a href={s.url} target="_blank" rel="noopener noreferrer" aria-label={s.kind} onClick={count('social')}>
                    <Icon name={s.kind} />
                  </a>
                </li>
              ))}
            </ul>
          )}
        </nav>

        {profile.promotion && <Promotion promotion={profile.promotion} t={t} lang={lang} onCta={count('promo')} />}

        {profile.services.length > 0 && (
          <section className="services" aria-labelledby="gz-services">
            <h2 id="gz-services">{t.services}</h2>
            <ol>
              {profile.services.map((s, i) => (
                <li key={s.name}>
                  <span className="index">{String(i + 1).padStart(2, '0')}</span>
                  <div>
                    <h3>{s.name}{s.price && <span className="price">{s.price}</span>}</h3>
                    <p>{s.body[lang]}</p>
                  </div>
                </li>
              ))}
            </ol>
          </section>
        )}

        {live && <LeadForm slug={profile.slug} company={profile.company} name={profile.firstName} t={t} lang={lang} />}

        {profile.hours && <Hours hours={profile.hours} t={t} lang={lang} />}

        <section className="share" aria-labelledby="gz-share">
          <div className="qr">
            {/* eslint-disable-next-line @next/next/no-img-element -- SVG from our own route */}
            <img src={`/p/${profile.slug}/qr`} width={112} height={112} alt="" />
          </div>
          <div>
            <h2 id="gz-share">{t.share}</h2>
            <p>{t.shareHint}</p>
            <button type="button" className="text-btn" onClick={copyLink}>
              <Icon name="link" />
              <span aria-live="polite">{copied ? t.copied : t.copy}</span>
            </button>
          </div>
        </section>

        <footer className="foot">
          <button type="button" className="text-btn" onClick={() => holo.current?.replay()}>
            <Icon name="replay" />
            {t.replay}
          </button>
          <span>{t.footer}</span>
        </footer>
      </div>
    </main>
  );
}
