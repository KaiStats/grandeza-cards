import 'server-only';
import * as Sentry from '@sentry/nextjs';
import { qualify } from '@/app/dashboard/leads/qualify';
import { loadProfile } from './data';
import type { Lead } from './lead';
import { call, type Db } from './supabase';
import { post } from './webhook';

type Target = { url: string; secret: string; consent_statement: string; consented_at: string; status: string };

/** Sends one new lead to the card's organization webhook, if it has one, and records the result. */
export async function deliverLead(d: Db, slug: string, id: string, lead: Lead, source: string, lang: 'en' | 'es') {
  try {
    const targets = (await call(d, 'webhook_target', { lead_id: id })) as Target[] | null;
    const target = targets?.[0];
    if (!target) return;
    const profile = await loadProfile(slug);
    const q = qualify({ ...lead, source }, profile?.services.map((s) => s.name) ?? []);
    const result = await post(target.url, target.secret, {
      event: 'lead.created',
      id,
      created_at: new Date().toISOString(),
      card: slug,
      lead: { ...lead, source, language: lang, status: target.status }, // "held": arrived during unusual volume
      consent: { statement: target.consent_statement, agreed_at: target.consented_at },
      qualification: q,
    });
    await call(d, 'webhook_result', { lead_id: id, result_status: result.status, result_error: result.error });
  } catch (err) {
    console.error('[webhook] delivery failed', err);
    Sentry.captureException(err);
  }
}
