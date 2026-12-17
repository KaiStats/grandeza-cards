import { getProfile } from '@/config/profiles';
import { qrResponse } from '@/lib/qr';

// Share QR shown on the card itself.
export async function GET(req: Request, ctx: RouteContext<'/p/[slug]/qr'>) {
  const { slug } = await ctx.params;
  if (!getProfile(slug)) return new Response('Not found', { status: 404 });
  return qrResponse(req, `/p/${slug}`);
}
