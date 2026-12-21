'use server';

import * as Sentry from '@sentry/nextjs';
import { redirect } from 'next/navigation';
import { currentUser, serverClient } from '@/lib/auth';

export type AcceptState = { error?: string };

export async function acceptInvite(_prev: AcceptState, form: FormData): Promise<AcceptState> {
  const token = String(form.get('token') ?? '');
  if (!/^[0-9a-f]{64}$/.test(token)) return { error: 'This invitation link isn’t valid.' };
  if (!(await currentUser())) redirect(`/login?next=/invite/${token}`);
  const { data: org, error } = await (await serverClient()).rpc('accept_invitation', { invitation_token: token });
  if (error) {
    if (['42501', '22023'].includes(error.code ?? '')) {
      return { error: error.message.charAt(0).toUpperCase() + error.message.slice(1) + '.' };
    }
    console.error('[team] accept failed', error);
    Sentry.captureException(new Error(`accept invitation: ${error.message}`));
    return { error: 'Something went wrong. Try again.' };
  }
  redirect(`/dashboard/team?org=${org}`);
}
