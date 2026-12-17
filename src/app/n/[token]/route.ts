import { resolveCard } from '@/config/cards';

// Permanent URL written to the NFC chip and printed QR: /n/<token>.
// Always redirects to an internal /p/<slug> path, never to a caller-supplied URL.
export async function GET(_req: Request, ctx: RouteContext<'/n/[token]'>) {
  const r = resolveCard((await ctx.params).token);
  const noStore = { 'Cache-Control': 'no-store' };
  if (r.kind === 'profile') return new Response(null, { status: 307, headers: { Location: r.path, ...noStore } });
  if (r.kind === 'revoked') return new Response('This card has been deactivated.', { status: 410, headers: noStore });
  return new Response('Card not found.', { status: 404, headers: noStore });
}
