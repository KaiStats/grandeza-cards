'use client'; // Error boundaries must be Client Components

import * as Sentry from '@sentry/nextjs';
import { useEffect } from 'react';

// Catches render errors in any page under the root layout. Contact links never depend on this
// page: the card's Save Contact and links are plain HTML that stays usable if scripts fail.
export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error('[page] render failed', error);
    Sentry.captureException(error);
  }, [error]);

  return (
    <main className="home" role="alert">
      <p className="wordmark">Grandeza</p>
      <h1>Something went wrong.</h1>
      <p className="lede">Algo salió mal. Try again, or reopen the card from its link.</p>
      <button type="button" className="btn primary" onClick={() => retry()}>Try again · Reintentar</button>
    </main>
  );
}
