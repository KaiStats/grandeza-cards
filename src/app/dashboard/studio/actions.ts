'use server';

import * as Sentry from '@sentry/nextjs';
import { refresh, updateTag } from 'next/cache';
import { redirect } from 'next/navigation';
import { currentUser, serverClient } from '@/lib/auth';
import { validateProfile } from '@/lib/profile-schema';
import { fieldsToDraft, messageFor, type Draft, type Fields } from '@/lib/studio-form';
import { isUuid } from '@/lib/team';

// `at` is the row version the result belongs to, so the editor ignores it once the card changes (publish, discard).
export type EditorState = { v: number; at?: string; values?: Fields; error?: string; saved?: boolean };
export type PublishState = { error?: string; done?: string };

const DENIED = 'You don’t have permission to edit this card.';
const MAX_BYTES = 55_000; // UTF-8 bytes; under the database's 64 KB cap, which also counts jsonb's added spacing

type Row = { id: string; slug: string; theme: string; content: Record<string, unknown>; draft: Draft | null; updated_at: string };

async function load(id: FormDataEntryValue | null) {
  if (!isUuid(id)) return null;
  if (!(await currentUser())) redirect('/login?next=/dashboard/studio');
  const supabase = await serverClient();
  const { data } = await supabase.from('digital_profiles')
    .select('id, slug, theme, content, draft, updated_at').eq('id', id).maybeSingle<Row>();
  return data ? { row: data, supabase } : null;
}

function failed(error: { message: string }, what: string) {
  console.error(`[studio] ${what} failed`, error);
  Sentry.captureException(new Error(`studio ${what}: ${error.message}`));
  return 'Something went wrong. Try again.';
}

export async function saveDraft(prev: EditorState, form: FormData): Promise<EditorState> {
  const v = prev.v + 1;
  const values = Object.fromEntries([...form.entries()]
    .filter(([k, val]) => !k.startsWith('$') && k !== 'id' && typeof val === 'string')) as Fields;
  const found = await load(form.get('id'));
  if (!found) return { v, values, error: DENIED };
  const { row, supabase } = found;
  const at = row.updated_at;
  const draft = fieldsToDraft(values, (row.draft?.content ?? row.content));
  const checked = validateProfile({ slug: row.slug, theme: draft.theme, content: draft.content });
  if ('invalid' in checked) return { v, at, values, error: messageFor(checked.invalid) };
  if (Buffer.byteLength(JSON.stringify(draft)) > MAX_BYTES) return { v, at, values, error: 'This card has too much text. Shorten some descriptions.' };
  const { data, error } = await supabase.from('digital_profiles').update({ draft }).eq('id', row.id)
    .select('updated_at').returns<{ updated_at: string }[]>();
  if (error) return { v, at, values, error: failed(error, 'save') };
  if (!data?.length) return { v, at, values, error: DENIED };
  refresh();
  return { v, at: data[0].updated_at, saved: true };
}

export async function publish(_prev: PublishState, form: FormData): Promise<PublishState> {
  const found = await load(form.get('id'));
  if (!found) return { error: DENIED };
  const { row, supabase } = found;
  const doc = row.draft ?? { theme: row.theme, content: row.content };
  const checked = validateProfile({ slug: row.slug, theme: doc.theme, content: doc.content });
  if ('invalid' in checked) return { error: messageFor(checked.invalid) };
  // Only if nobody saved since we read it, so a concurrent save is never silently thrown away.
  const { data, error } = await supabase.from('digital_profiles')
    .update({ theme: doc.theme, content: doc.content, draft: null, status: 'published' })
    .eq('id', row.id).eq('updated_at', row.updated_at).select('id');
  if (error) return { error: failed(error, 'publish') };
  if (!data?.length) return { error: 'This card changed while you were publishing. Reload the page and try again.' };
  updateTag(`profile:${row.slug}`); // the live card and its vCard update on the next visit
  return { done: 'Published. Your live card now shows these changes.' };
}

export async function unpublish(_prev: PublishState, form: FormData): Promise<PublishState> {
  const found = await load(form.get('id'));
  if (!found) return { error: DENIED };
  const { row, supabase } = found;
  const { data, error } = await supabase.from('digital_profiles').update({ status: 'draft' }).eq('id', row.id).select('id');
  if (error) return { error: failed(error, 'unpublish') };
  if (!data?.length) return { error: DENIED };
  updateTag(`profile:${row.slug}`);
  return { done: 'Unpublished. The card link now shows “not found”; the contact details are no longer public.' };
}

export async function discardDraft(_prev: PublishState, form: FormData): Promise<PublishState> {
  const found = await load(form.get('id'));
  if (!found) return { error: DENIED };
  const { row, supabase } = found;
  const { data, error } = await supabase.from('digital_profiles').update({ draft: null }).eq('id', row.id).select('id');
  if (error) return { error: failed(error, 'discard') };
  if (!data?.length) return { error: DENIED };
  refresh();
  return { done: 'Draft discarded.' };
}
