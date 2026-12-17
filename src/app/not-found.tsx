import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = { title: 'Card not found · Grandeza', robots: { index: false } };

// Shown for unknown card slugs and any other missing page.
export default function NotFound() {
  return (
    <main className="home">
      <p className="wordmark">Grandeza</p>
      <h1>This card isn’t here.</h1>
      <p className="lede">
        The link may be mistyped or the card retired. Esta tarjeta no existe o fue retirada.
      </p>
      <Link className="btn" href="/">Grandeza Cards</Link>
    </main>
  );
}
