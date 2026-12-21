import * as Sentry from '@sentry/nextjs';
import { NextResponse, type NextRequest } from 'next/server';
import { serverClient } from '@/lib/auth';

// Server-side sign-out: revokes the session at Supabase, clears the cookie, and tells the
// browser to drop cached pages so Back can't show the team screen again.
export async function POST(req: NextRequest) {
  if (req.headers.get('origin') !== req.nextUrl.origin) return new NextResponse(null, { status: 403 });
  const supabase = await serverClient();
  const { error } = await supabase.auth.signOut();
  if (error) {
    // Couldn't revoke at Supabase (network): still clear this browser's session, and record it.
    console.error('[auth] sign-out revoke failed', error);
    Sentry.captureException(error);
    await supabase.auth.signOut({ scope: 'local' });
  }
  const res = NextResponse.redirect(new URL('/login', req.url), 303);
  res.headers.set('Clear-Site-Data', '"cache"');
  res.headers.set('Cache-Control', 'no-store');
  return res;
}
