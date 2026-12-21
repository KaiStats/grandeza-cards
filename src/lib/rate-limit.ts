// shortcut: per-instance memory, so limits reset on deploy and aren't shared between server
// instances; move to a shared store (Postgres or Redis) before real traffic, alongside a CAPTCHA.
const hits = new Map<string, number[]>();
const MAX_KEYS = 10_000;

/** True if `key` has made fewer than `limit` attempts in the last `windowMs`; records this one. */
export function allow(key: string, limit: number, windowMs: number, now = Date.now()): boolean {
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= limit) {
    hits.set(key, recent);
    return false;
  }
  if (!hits.has(key) && hits.size >= MAX_KEYS) hits.delete(hits.keys().next().value!);
  hits.set(key, [...recent, now]);
  return true;
}

/** The visitor's IP as the hosting platform saw it. Vercel sets these itself; a client can only add to x-forwarded-for. */
export function clientIp(h: Headers): string {
  return h.get('x-vercel-forwarded-for')?.split(',')[0]?.trim()
    || h.get('x-real-ip')?.trim()
    || h.get('x-forwarded-for')?.split(',')[0]?.trim()
    || 'unknown';
}
