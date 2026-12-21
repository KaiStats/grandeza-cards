import { loadCard } from '@/lib/data';

// Permanent URL written to the NFC chip and printed QR: /n/<token>.
// Always redirects to an internal /p/<slug> path, never to a caller-supplied URL.
export async function GET(req: Request, ctx: RouteContext<'/n/[token]'>) {
  const r = await loadCard((await ctx.params).token);
  const noStore = { 'Cache-Control': 'no-store' };
  if (r.kind === 'profile') {
    // The printed QR adds ?via=qr so scans and taps count separately; the path itself never changes.
    const path = new URL(req.url).searchParams.get('via') === 'qr' ? r.path.replace('?src=nfc', '?src=qr') : r.path;
    return new Response(null, { status: 307, headers: { Location: path, ...noStore } });
  }
  if (r.kind === 'revoked') return new Response('This card has been deactivated.', { status: 410, headers: noStore });
  return new Response('Card not found.', { status: 404, headers: noStore });
}
