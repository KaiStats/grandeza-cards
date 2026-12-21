import { loadProfile } from '@/lib/data';
import { qrResponse } from '@/lib/qr';

// Share QR shown on the card itself.
export async function GET(req: Request, ctx: RouteContext<'/p/[slug]/qr'>) {
  const { slug } = await ctx.params;
  if (!(await loadProfile(slug))) return new Response('Not found', { status: 404 });
  return qrResponse(req, `/p/${slug}?src=qr`);
}
