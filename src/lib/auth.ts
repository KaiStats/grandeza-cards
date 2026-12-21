import 'server-only';
import { createServerClient } from '@supabase/ssr';
import { cookies, headers } from 'next/headers';
import { configuredSiteUrl } from '@/lib/site-url';
import { db } from '@/lib/supabase';

// Signed-in (team) side only. Card visitors never load this: their pages use lib/supabase's plain fetch.
// Every query runs with the member's own JWT, so Postgres RLS decides what they may see or change.
export async function serverClient() {
  const d = db();
  if (!d) throw new Error('Supabase is not configured');
  const jar = await cookies();
  return createServerClient(d.url, d.key, {
    cookies: {
      getAll: () => jar.getAll(),
      setAll(list) {
        // Server Components can't set cookies; the proxy refreshes the session before they render.
        try { for (const { name, value, options } of list) jar.set(name, value, options); } catch { /* read-only render */ }
      },
    },
  });
}

export type Member = { id: string; email: string };

/** The signed-in user, verified against the project's signing keys, or null. */
export async function currentUser(): Promise<Member | null> {
  const { data, error } = await (await serverClient()).auth.getClaims();
  if (error || !data?.claims?.sub || data.claims.is_anonymous) return null;
  return { id: data.claims.sub, email: String(data.claims.email ?? '') };
}

/** Only same-site paths survive as a post-sign-in destination (no //host or scheme tricks). */
export const safeNext = (next: unknown, fallback = '/dashboard/team'): string =>
  typeof next === 'string' && /^\/(?![/\\])[\w\-./?=&%]*$/.test(next) ? next : fallback;

/** Origin for links we hand out (sign-in, invitations). Production must configure it, never trust request headers. */
export async function siteOrigin(): Promise<string> {
  const site = configuredSiteUrl();
  if (site) return site;
  if (process.env.NODE_ENV === 'production') throw new Error('NEXT_PUBLIC_APP_URL must be set in production');
  return (await headers()).get('origin') ?? 'http://localhost:3000';
}

export type Membership = { role: import('@/lib/team').Role; organizations: { id: string; name: string } };

/** The signed-in user's organizations, and the one picked by `?org=` (else the first). */
export async function myOrganizations(user: Member, wanted?: unknown) {
  const { data, error } = await (await serverClient())
    .from('organization_memberships').select('role, organizations(id, name)').eq('user_id', user.id)
    .returns<Membership[]>();
  if (error) throw new Error(`memberships: ${error.message}`);
  const current = data.find((r) => r.organizations.id === wanted) ?? data[0] ?? null;
  return { all: data, current };
}
