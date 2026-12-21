'use server';

import * as Sentry from '@sentry/nextjs';
import { headers } from 'next/headers';
import { safeNext, serverClient, siteOrigin } from '@/lib/auth';
import { allow } from '@/lib/rate-limit';

export type LinkState = { sent?: boolean; error?: string };

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export async function sendLink(_prev: LinkState, form: FormData): Promise<LinkState> {
  const email = String(form.get('email') ?? '').trim().toLowerCase();
  if (!EMAIL.test(email) || email.length > 254) return { error: 'Enter a valid email address.' };
  const next = safeNext(form.get('next'));
  // Each link costs a send from the project's email quota: cap per address and per visitor.
  const ip = (await headers()).get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
  if (!allow(`email:${email}`, 3, 10 * 60_000) || !allow(`ip:${ip}`, 10, 10 * 60_000)) {
    return { error: 'Too many sign-in emails. Wait a few minutes and try again.' };
  }
  const origin = await siteOrigin();
  const { error } = await (await serverClient()).auth.signInWithOtp({
    email,
    options: { emailRedirectTo: `${origin}/auth/confirm?next=${encodeURIComponent(next)}` },
  });
  if (error) {
    if (error.status === 429) return { error: 'Too many sign-in emails. Wait a minute and try again.' };
    console.error('[auth] sign-in link failed', error);
    Sentry.captureException(error);
    return { error: 'We couldn’t send the link. Try again in a moment.' };
  }
  return { sent: true };
}
