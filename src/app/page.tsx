import Link from 'next/link';
import { PROFILES } from '@/config/profiles';
import { THEMES } from '@/config/themes';

// Internal demo index until the marketing site (later phase) replaces it.
export default function Home() {
  const demo = PROFILES[0];
  return (
    <main className="home">
      <p className="wordmark">Grandeza Cards</p>
      <h1>Your presence.<br />Without your presence.</h1>
      <p className="lede">A cinematic digital identity that opens with one tap of a card.</p>
      <Link className="btn primary" href={`/p/${demo.slug}`}>Open the live card</Link>

      <h2>Themes</h2>
      <ul className="themes">
        {Object.values(THEMES).map((t) => (
          <li key={t.id}>
            <Link href={`/p/${demo.slug}?theme=${t.id}`}>
              <span className="swatch" style={{ background: t.colors.bg, borderColor: t.colors.line }}>
                <i style={{ background: t.colors.holo }} />
                <i style={{ background: t.colors.accent }} />
              </span>
              <span>
                <strong>{t.name}</strong>
                <small>{t.audience}</small>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
