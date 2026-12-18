// Shared Sentry settings. Off until NEXT_PUBLIC_SENTRY_DSN is set (a DSN is public by design;
// the source-map upload token SENTRY_AUTH_TOKEN is not, and stays build-only).
// Card visitors are the public: no IP, cookies, request bodies or session replay are ever sent.

const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;

export const sentryOptions = {
  dsn,
  enabled: Boolean(dsn),
  sendDefaultPii: false,
  tracesSampleRate: process.env.NODE_ENV === 'production' ? 0.1 : 1,
};
