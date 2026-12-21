'use server';

import * as Sentry from '@sentry/nextjs';
import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import { currentUser, serverClient } from '@/lib/auth';
import { isUuid } from '@/lib/team';
import { LEAD_STATUSES } from './statuses';

export type LeadActionState = { error?: string };

async function client() {
  if (!(await currentUser())) redirect('/login?next=/dashboard/leads');
  return serverClient();
}

function failed(error: { message: string }, what: string) {
  console.error(`[leads] ${what} failed`, error);
  Sentry.captureException(new Error(`leads ${what}: ${error.message}`));
  return { error: 'Something went wrong. Try again.' };
}

export async function setLeadStatus(_prev: LeadActionState, form: FormData): Promise<LeadActionState> {
  const id = form.get('id');
  const status = LEAD_STATUSES.find((s) => s === form.get('status'));
  if (!isUuid(id) || !status) return { error: 'That change isn’t valid.' };
  const { data, error } = await (await client()).from('leads').update({ status }).eq('id', id).select('id');
  if (error) return failed(error, 'status');
  if (!data?.length) return { error: 'You don’t have permission to change this lead.' };
  refresh();
  return {};
}

export async function eraseLead(_prev: LeadActionState, form: FormData): Promise<LeadActionState> {
  const id = form.get('id');
  if (!isUuid(id)) return { error: 'That lead isn’t valid.' };
  const { data, error } = await (await client()).from('leads').delete().eq('id', id).select('id');
  if (error) return failed(error, 'erase');
  if (!data?.length) return { error: 'Only owners and admins can erase a lead.' };
  refresh();
  return {};
}
