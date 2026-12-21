import { isEventKind } from '@/lib/events';
import { leadSource } from '@/lib/lead';
import { isSlug } from '@/lib/profile-schema';
import { allow, clientIp } from '@/lib/rate-limit';
import { call, db } from '@/lib/supabase';

const MAX_BODY = 512;
const accepted = () => new Response(null, { status: 204 });

// Beacon target for card analytics. Answers 204 whatever happens, so it reveals nothing.
export async function POST(req: Request) {
  const origin = req.headers.get('origin');
  if (!origin || origin !== new URL(req.url).origin) return new Response(null, { status: 403 });
  const d = db();
  if (!d) return accepted();
  const ip = clientIp(req.headers);
  if (!allow(`event:${ip}`, 120, 60_000)) return accepted();
  const text = await req.text();
  if (text.length > MAX_BODY) return accepted();
  let body: unknown;
  try { body = JSON.parse(text); } catch { return accepted(); }
  if (!body || typeof body !== 'object') return accepted();
  const { slug, kind, source } = body as Record<string, unknown>;
  if (typeof slug !== 'string' || !isSlug(slug) || !isEventKind(kind)) return accepted();
  try {
    await call(d, 'record_event', { profile_slug: slug, event_kind: kind, event_source: leadSource(source) });
  } catch (err) {
    console.error('[event] record failed', err); // no Sentry: a counting hiccup isn't worth an alert per visitor
  }
  return accepted();
}
