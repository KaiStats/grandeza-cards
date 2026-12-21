'use server';

import * as Sentry from '@sentry/nextjs';
import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import { currentUser, serverClient, siteOrigin } from '@/lib/auth';
import { isRole, isUuid } from '@/lib/team';

export type ActionState = { error?: string; link?: string };

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const DENIED = 'You don’t have permission to do that.';

// Postgres raises plain-English messages for rule breaks (last owner, already on the team, limits).
function fail(error: { code?: string; message: string }): ActionState {
  if (['42501', '23505', '54000', '22023'].includes(error.code ?? '')) {
    return { error: error.message.charAt(0).toUpperCase() + error.message.slice(1) + '.' };
  }
  console.error('[team] action failed', error);
  Sentry.captureException(new Error(`team action: ${error.message}`));
  return { error: 'Something went wrong. Try again.' };
}

async function signedIn() {
  const user = await currentUser();
  if (!user) redirect('/login?next=/dashboard/team');
  return { user, supabase: await serverClient() };
}

export async function inviteMember(_prev: ActionState, form: FormData): Promise<ActionState> {
  const org = form.get('org');
  const email = String(form.get('email') ?? '').trim().toLowerCase();
  const role = form.get('role');
  if (!isUuid(org) || !isRole(role)) return { error: DENIED };
  if (!EMAIL.test(email) || email.length > 254) return { error: 'Enter a valid email address.' };
  const { supabase } = await signedIn();
  const { data: token, error } = await supabase.rpc('create_invitation', { org, invitee_email: email, invitee_role: role });
  if (error) return fail(error);
  refresh();
  return { link: `${await siteOrigin()}/invite/${token}` };
}

export async function changeRole(_prev: ActionState, form: FormData): Promise<ActionState> {
  const org = form.get('org');
  const member = form.get('member');
  const role = form.get('role');
  if (!isUuid(org) || !isUuid(member) || !isRole(role)) return { error: DENIED };
  const { supabase } = await signedIn();
  const { data, error } = await supabase.from('organization_memberships')
    .update({ role }).eq('organization_id', org).eq('user_id', member).select('user_id');
  if (error) return fail(error);
  if (!data?.length) return { error: DENIED }; // RLS filtered the row out
  refresh();
  return {};
}

export async function removeMember(_prev: ActionState, form: FormData): Promise<ActionState> {
  const org = form.get('org');
  const member = form.get('member');
  if (!isUuid(org) || !isUuid(member)) return { error: DENIED };
  const { user, supabase } = await signedIn();
  const { data, error } = await supabase.from('organization_memberships')
    .delete().eq('organization_id', org).eq('user_id', member).select('user_id');
  if (error) return fail(error);
  if (!data?.length) return { error: DENIED };
  if (member === user.id) redirect('/dashboard/team'); // left the team
  refresh();
  return {};
}

export async function revokeInvite(_prev: ActionState, form: FormData): Promise<ActionState> {
  const id = form.get('invite');
  if (!isUuid(id)) return { error: DENIED };
  const { supabase } = await signedIn();
  const { data, error } = await supabase.from('organization_invitations').delete().eq('id', id).select('id');
  if (error) return fail(error);
  if (!data?.length) return { error: DENIED };
  refresh();
  return {};
}
