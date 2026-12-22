// Calls to the public RPCs, as an anonymous visitor (publishable key, RLS enforced).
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

/** A public RPC that returns nothing. Failures carry Postgres's error code (e.g. 54000), never the body text. */
export class RpcError extends Error {
  constructor(readonly fn: string, readonly status: number, readonly code: string) {
    super(`[supabase] ${fn} answered ${status} (${code})`);
  }
}

/** The key that proves a write comes from this server, not from someone holding the public key. */
export const serverKey = () => process.env.CARD_SERVER_KEY || null;

type ServerRpc = 'submit_lead' | 'record_event' | 'webhook_target' | 'webhook_result';

/** A server-key RPC. Returns the parsed JSON body (null when the function returns nothing). */
export async function call(d: Db, fn: ServerRpc, args: Record<string, string | number | null>): Promise<unknown> {
  const key = serverKey();
  if (!key) throw new Error('CARD_SERVER_KEY is not set');
  const res = await fetch(`${d.url}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: d.key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ server_key: key, ...args }),
    signal: AbortSignal.timeout(5000),
  });
  if (res.ok) {
    const text = await res.text();
    return text ? (JSON.parse(text) as unknown) : null;
  }
  const body: unknown = await res.json().catch(() => null);
  const code = body && typeof body === 'object' && 'code' in body ? String(body.code) : '';
  throw new RpcError(fn, res.status, code);
}
