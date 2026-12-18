// Where pages get profiles and cards. Supabase when configured, otherwise src/config.
import { cacheLife, cacheTag } from 'next/cache';
import { isCardToken, resolveCard, type Resolution } from '@/config/cards';
import { getProfile, type Profile } from '@/config/profiles';
import { isSlug, parseProfile } from './profile-schema';
import { db, rpc } from './supabase';

export async function loadProfile(slug: string): Promise<Profile | undefined> {
  if (!isSlug(slug)) return undefined;
  return db() ? publishedProfile(slug) : getProfile(slug);
}

// Cached at most 5 minutes (the shortest life Next still prerenders): an unpublished profile and its vCard
// are gone within 5 minutes.
// Studio's publish/unpublish action must also call revalidateTag(`profile:${slug}`) to make it immediate.
async function publishedProfile(slug: string): Promise<Profile | undefined> {
  'use cache';
  cacheLife({ stale: 30, revalidate: 60, expire: 300 });
  cacheTag(`profile:${slug}`);
  const [row] = await rpc<unknown>(db()!, 'get_published_profile', { profile_slug: slug });
  return row ? parseProfile(row) ?? undefined : undefined;
}

// Never cached: a revoked card must stop working on the next tap.
export async function loadCard(token: string): Promise<Resolution> {
  const d = db();
  if (!d) return resolveCard(token);
  if (!isCardToken(token)) return { kind: 'unknown' };
  const [row] = await rpc<{ slug: string; card_status: string }>(d, 'resolve_card', { card_token: token });
  if (!row) return { kind: 'unknown' };
  return resolveCard(token, [{ token, slug: row.slug, label: '', status: row.card_status === 'active' ? 'active' : 'revoked' }]);
}
