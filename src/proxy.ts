import * as Sentry from '@sentry/nextjs';
import { NextResponse, type NextRequest } from 'next/server';
import { getProfile } from '@/config/profiles';
import { isSlug, parseProfile } from '@/lib/profile-schema';
import { db, rpc } from '@/lib/supabase';

// Unknown /p/<slug> answers 404 before the page starts streaming: with Cache Components a
// notFound() inside the page can only run after a 200 has been sent (soft 404).
export async function proxy(req: NextRequest) {
  let slug = '';
  try { slug = decodeURIComponent(req.nextUrl.pathname.split('/')[2] ?? ''); } catch { /* malformed escape → unknown */ }
  if (await exists(slug)) return;
  return NextResponse.rewrite(new URL('/not-found-card', req.url), { status: 404 });
}

// shortcut: per-instance memory, 60 s, capped; move to a shared cache if tenants grow past thousands.
const TTL = 60_000;
const MAX = 1000;
const seen = new Map<string, { ok: boolean; at: number }>();

async function exists(slug: string): Promise<boolean> {
  if (!isSlug(slug)) return false;
  const d = db();
  if (!d) return Boolean(getProfile(slug));
  const hit = seen.get(slug);
  if (hit && Date.now() - hit.at < TTL) return hit.ok;
  try {
    const [row] = await rpc<unknown>(d, 'get_published_profile', { profile_slug: slug });
    const ok = Boolean(row && parseProfile(row));
    if (seen.size >= MAX) seen.delete(seen.keys().next().value!); // drop the oldest, keep the rest
    seen.set(slug, { ok, at: Date.now() });
    return ok;
  } catch (err) {
    console.error('[proxy] profile lookup failed; letting the page decide', err);
    Sentry.captureException(err);
    return true; // the page does its own lookup and shows the error screen
  }
}

export const config = { matcher: '/p/:slug' };
