import { NextResponse, type NextRequest } from 'next/server';
import { getProfile } from '@/config/profiles';

// Unknown /p/<slug> answers 404 before the page starts streaming: with Cache Components a
// notFound() inside the page can only run after a 200 has been sent (soft 404).
// shortcut: reads the in-repo profile list; swap getProfile for a cached slug lookup in Phase 2.
export function proxy(req: NextRequest) {
  let slug = '';
  try { slug = decodeURIComponent(req.nextUrl.pathname.split('/')[2] ?? ''); } catch { /* malformed escape → unknown */ }
  if (getProfile(slug)) return;
  return NextResponse.rewrite(new URL('/not-found-card', req.url), { status: 404 });
}

export const config = { matcher: '/p/:slug' };
