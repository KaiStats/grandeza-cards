import * as Sentry from '@sentry/nextjs';
import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { getProfile } from '@/config/profiles';
import { isSlug, parseProfile } from '@/lib/profile-schema';
import { db, rpc } from '@/lib/supabase';

// Unknown /p/<slug> answers 404 before the page starts streaming: with Cache Components a
// notFound() inside the page can only run after a 200 has been sent (soft 404).
export async function proxy(req: NextRequest) {
  if (!req.nextUrl.pathname.startsWith('/p/')) return session(req);
  let slug = '';
  try { slug = decodeURIComponent(req.nextUrl.pathname.split('/')[2] ?? ''); } catch { /* malformed escape → unknown */ }
  if (await exists(slug)) return;
  return NextResponse.rewrite(new URL('/not-found-card', req.url), { status: 404 });
}

// shortcut: per-instance memory, 60 s, capped; move to a shared cache if tenants grow past thousands.
const TTL = 60_000;
const MISS_TTL = 10_000; // a newly published card is reachable within seconds
const MAX = 1000;
const seen = new Map<string, { ok: boolean; at: number }>();

async function exists(slug: string): Promise<boolean> {
  if (!isSlug(slug)) return false;
  const d = db();
  if (!d) return Boolean(getProfile(slug));
  const hit = seen.get(slug);
  if (hit && Date.now() - hit.at < (hit.ok ? TTL : MISS_TTL)) return hit.ok;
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

// Team pages: refresh the Supabase session cookie before rendering (Server Components can't set
// cookies), and send signed-out visitors to sign-in. Pages still check the user themselves.
async function session(req: NextRequest) {
  const d = db();
  if (!d) return NextResponse.next();
  let res = NextResponse.next({ request: req });
  const supabase = createServerClient(d.url, d.key, {
    cookies: {
      getAll: () => req.cookies.getAll(),
      setAll(list, headers) {
        for (const { name, value } of list) req.cookies.set(name, value);
        res = NextResponse.next({ request: req });
        for (const { name, value, options } of list) res.cookies.set(name, value, options);
        for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
      },
    },
  });
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims?.sub && req.nextUrl.pathname.startsWith('/dashboard')) {
    const login = new URL('/login', req.url);
    login.searchParams.set('next', req.nextUrl.pathname + req.nextUrl.search);
    return NextResponse.redirect(login);
  }
  res.headers.set('Cache-Control', 'private, no-store'); // signed-in pages never enter shared or back/forward caches
  return res;
}

export const config = { matcher: ['/p/:slug', '/dashboard/:path*', '/invite/:path*', '/login', '/auth/:path*'] };
