import QRCode from 'qrcode';
import { configuredSiteUrl } from './site-url';

// SVG QR for an internal path. Without NEXT_PUBLIC_APP_URL the code falls back to the
// request origin and the response is marked uncacheable (see site-url.ts).
export async function qrResponse(req: Request, pathname: string): Promise<Response> {
  const site = configuredSiteUrl();
  const svg = await QRCode.toString(`${site ?? new URL(req.url).origin}${pathname}`, {
    type: 'svg',
    errorCorrectionLevel: 'M',
    margin: 1,
    color: { dark: '#0b0c0e', light: '#eceef1' },
  });
  return new Response(svg, {
    headers: {
      'Content-Type': 'image/svg+xml',
      'Cache-Control': site ? 'public, max-age=86400' : 'no-store',
    },
  });
}
