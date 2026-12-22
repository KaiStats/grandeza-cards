'use server';

import * as Sentry from '@sentry/nextjs';
import { headers } from 'next/headers';
import { after } from 'next/server';
import { isSlug } from '@/lib/profile-schema';
import { leadSource, readLead, type LeadError } from '@/lib/lead';
import { deliverLead } from '@/lib/lead-webhook';
import { allow, clientIp } from '@/lib/rate-limit';
import { call, db, RpcError } from '@/lib/supabase';

export type ShareState = { sent?: boolean; error?: LeadError };

const TEN_MINUTES = 10 * 60_000;

export async function shareDetails(_prev: ShareState, form: FormData): Promise<ShareState> {
  if (field(form, 'url')) return { sent: true }; // honeypot: bots fill every field; pretend it worked
  const slug = field(form, 'slug');
  const d = db();
  if (!d || !isSlug(slug)) return { error: 'closed' };
  const read = readLead(form);
  if ('error' in read) return read;
  const ip = clientIp(await headers());
  if (!allow(`lead:${ip}`, 5, TEN_MINUTES)) return { error: 'busy' };
  const { lead } = read;
  const source = leadSource(form.get('src'));
  const lang = form.get('lang') === 'es' ? 'es' : 'en';
  try {
    const id = await call(d, 'submit_lead', {
      profile_slug: slug, lead_name: lead.name, lead_email: lead.email, lead_phone: lead.phone,
      lead_company: lead.company, lead_message: lead.message, lead_source: source, lang,
    });
    if (typeof id === 'string') after(() => deliverLead(d, slug, id, lead, source, lang)); // duplicates return null: sent once
    return { sent: true };
  } catch (err) {
    if (err instanceof RpcError && err.code === '54000') return { error: 'busy' };
    if (err instanceof RpcError && err.code === '22023') return { error: 'closed' };
    console.error('[lead] submit failed', err);
    Sentry.captureException(err);
    return { error: 'failed' };
  }
}

const field = (form: FormData, key: string) => String(form.get(key) ?? '').trim();
