'use server';

import * as Sentry from '@sentry/nextjs';
import { randomBytes } from 'node:crypto';
import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import { currentUser, serverClient } from '@/lib/auth';
import { allow } from '@/lib/rate-limit';
import { isUuid } from '@/lib/team';
import { checkWebhookUrl, post } from '@/lib/webhook';

export type HookState = { error?: string; done?: string };
const DENIED = 'Only owners and admins can change the webhook.';

async function client() {
  if (!(await currentUser())) redirect('/login?next=/dashboard/settings');
  return serverClient();
}
function failed(error: { message: string }, what: string): HookState {
  console.error(`[settings] ${what} failed`, error);
  Sentry.captureException(new Error(`webhook ${what}: ${error.message}`));
  return { error: 'Something went wrong. Try again.' };
}

export async function saveWebhook(_prev: HookState, form: FormData): Promise<HookState> {
  const org = form.get('org');
  const url = String(form.get('url') ?? '').trim();
  if (!isUuid(org)) return { error: DENIED };
  const safe = await checkWebhookUrl(url);
  if (!safe.ok) return { error: safe.reason };
  const { data, error } = await (await client()).from('webhooks')
    .upsert({ organization_id: org, url: safe.url.toString(), enabled: form.get('enabled') === 'on' }, { onConflict: 'organization_id' })
    .select('id');
  if (error) return error.code === '42501' ? { error: DENIED } : failed(error, 'save');
  if (!data?.length) return { error: DENIED };
  refresh();
  return { done: 'Saved. New leads will be sent to this URL.' };
}

export async function rotateSecret(_prev: HookState, form: FormData): Promise<HookState> {
  const org = form.get('org');
  if (!isUuid(org)) return { error: DENIED };
  const { data, error } = await (await client()).from('webhooks')
    .update({ secret: `whsec_${randomBytes(32).toString('hex')}` }).eq('organization_id', org).select('id');
  if (error) return failed(error, 'rotate');
  if (!data?.length) return { error: DENIED };
  refresh();
  return { done: 'New secret made. Update it in the receiving tool; the old one stops working now.' };
}

export async function deleteWebhook(_prev: HookState, form: FormData): Promise<HookState> {
  const org = form.get('org');
  if (!isUuid(org)) return { error: DENIED };
  const { data, error } = await (await client()).from('webhooks').delete().eq('organization_id', org).select('id');
  if (error) return failed(error, 'delete');
  if (!data?.length) return { error: DENIED };
  refresh();
  return { done: 'Webhook removed. Leads stay in your inbox only.' };
}

export async function sendTest(_prev: HookState, form: FormData): Promise<HookState> {
  const org = form.get('org');
  if (!isUuid(org)) return { error: DENIED };
  if (!allow(`hooktest:${org}`, 5, 60_000)) return { error: 'Too many tests. Try again in a minute.' };
  const { data, error } = await (await client()).from('webhooks').select('url, secret').eq('organization_id', org)
    .maybeSingle<{ url: string; secret: string }>();
  if (error) return failed(error, 'test');
  if (!data) return { error: DENIED };
  const result = await post(data.url, data.secret, {
    event: 'test', id: 'test', created_at: new Date().toISOString(),
    note: 'A test from Grandeza Cards. Real leads use event "lead.created".',
  });
  return result.error ? { error: `Test failed: ${result.error}.` } : { done: `Test delivered (HTTP ${result.status}).` };
}
