// Read-only calls to the two public RPCs, as an anonymous visitor (publishable key, RLS enforced).
// No Supabase env → null, and callers fall back to the in-repo profiles in src/config.

export type Db = { url: string; key: string };

export function db(): Db | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return null;
  if (!url.startsWith('https://')) throw new Error('NEXT_PUBLIC_SUPABASE_URL must be an https URL');
  // A secret key here would be inlined into browser code by any client import: refuse it.
  if (!key.startsWith('sb_publishable_')) throw new Error('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY must be a publishable key');
  return { url: url.replace(/\/+$/, ''), key };
}

export async function rpc<T>(d: Db, fn: 'get_published_profile' | 'resolve_card', args: Record<string, string>): Promise<T[]> {
  const res = await fetch(`${d.url}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: d.key, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) throw new Error(`[supabase] ${fn} answered ${res.status}`); // body not logged: it may echo input
  const rows: unknown = await res.json();
  if (!Array.isArray(rows)) throw new Error(`[supabase] ${fn} returned a non-array`);
  return rows as T[];
}
