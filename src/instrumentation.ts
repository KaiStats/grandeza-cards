import * as Sentry from '@sentry/nextjs';
import { sentryOptions } from '@/lib/sentry-options';

export function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return; // no edge routes; the edge SDK has no tunnel integration
  Sentry.init({
    ...sentryOptions,
    // Forwards browser events posted to this origin (CSP stays connect-src 'self'), for our own DSN only.
    integrations: [Sentry.serveTunnelIntegration()],
  });
}

// Errors from Server Components, route handlers and the proxy.
export const onRequestError = Sentry.captureRequestError;
