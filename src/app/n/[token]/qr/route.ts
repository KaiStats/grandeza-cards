import { loadCard } from '@/lib/data';
import { qrResponse } from '@/lib/qr';

// Print-ready QR for a physical card. Encodes the permanent /n/<token> URL, so the
// printed code keeps working whatever the card later points to.
export async function GET(req: Request, ctx: RouteContext<'/n/[token]/qr'>) {
  const { token } = await ctx.params;
  if ((await loadCard(token)).kind === 'unknown') return new Response('Card not found.', { status: 404 });
  return qrResponse(req, `/n/${token}?via=qr`);
}
