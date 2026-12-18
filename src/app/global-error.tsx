'use client'; // Error boundaries must be Client Components

import * as Sentry from '@sentry/nextjs';
import { useEffect } from 'react';
import { themeCss } from '@/config/themes';
import './globals.css';

// Replaces the root layout when it fails, so it brings its own <html>, <body> and theme tokens.
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error('[root] layout failed', error);
    Sentry.captureException(error);
  }, [error]);

  return (
    <html lang="en" data-theme="obsidian">
      <body>
        <style dangerouslySetInnerHTML={{ __html: themeCss() }} />
        <main className="home" role="alert">
          <p className="wordmark">Grandeza</p>
          <h1>Something went wrong.</h1>
          <p className="lede">Algo salió mal. Try again in a moment.</p>
          <button type="button" className="btn primary" onClick={() => retry()}>Try again · Reintentar</button>
        </main>
      </body>
    </html>
  );
}
