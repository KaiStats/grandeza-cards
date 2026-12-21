import * as Sentry from '@sentry/nextjs';
import { NextResponse, type NextRequest } from 'next/server';
import { safeNext, serverClient } from '@/lib/auth';

// The emailed link lands here with a one-time code; trading it sets the session cookie.
export async function GET(req: NextRequest) {
  const code = req.nextUrl.searchParams.get('code');
  const next = safeNext(req.nextUrl.searchParams.get('next'));
  if (code) {
    const { error } = await (await serverClient()).auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL(next, req.url));
    console.warn('[auth] sign-in link rejected', error.message);
    if (error.status !== 400 && error.status !== 403) Sentry.captureException(error);
  }
  return NextResponse.redirect(new URL('/login?error=link', req.url));
}
