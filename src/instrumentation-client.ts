import * as Sentry from '@sentry/nextjs';
import { sentryOptions } from '@/lib/sentry-options';

// Errors and 10% of traces; no session replay or feedback widget on a public card.
Sentry.init({ ...sentryOptions, tunnel: true });

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
