import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { Suspense } from 'react';
import { THEMES } from '@/config/themes';
import { currentUser, myOrganizations, serverClient } from '@/lib/auth';
import { validateProfile } from '@/lib/profile-schema';
import { messageFor, profileToFields, type Draft } from '@/lib/studio-form';
import { isUuid } from '@/lib/team';
import { Editor, PublishControls } from './Editor';

export const metadata: Metadata = { title: 'Edit card · Studio', robots: { index: false } };

export default function EditPage({ params }: PageProps<'/dashboard/studio/[id]'>) {
  return (
    <main className="home dash studio">
      <Suspense fallback={<p className="lede">Loading the card…</p>}>
        <Edit params={params} />
      </Suspense>
    </main>
  );
}

type Row = {
  id: string; slug: string; status: string; theme: string; organization_id: string;
  content: Record<string, unknown>; draft: Draft | null; updated_at: string;
};

async function Edit({ params }: Pick<PageProps<'/dashboard/studio/[id]'>, 'params'>) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const user = await currentUser();
  if (!user) redirect(`/login?next=/dashboard/studio/${id}`);
  const { data: row } = await (await serverClient()).from('digital_profiles')
    .select('id, slug, status, theme, organization_id, content, draft, updated_at').eq('id', id).maybeSingle<Row>();
  if (!row) notFound(); // missing, or another organization's (RLS)
  const { current } = await myOrganizations(user, row.organization_id);
  const canEdit = current?.organizations.id === row.organization_id && ['owner', 'admin', 'designer'].includes(current.role);

  const doc = row.draft ?? { theme: row.theme, content: row.content };
  const checked = validateProfile({ slug: row.slug, theme: doc.theme, content: doc.content });
  const live = row.status === 'published';

  return (
    <>
      <p><Link className="text-btn" href="/dashboard/studio">← All cards</Link></p>
      <h1>/p/{row.slug}</h1>
      <p className="lede">
        {live ? 'Live' : 'Not published'}{row.draft && ' · you have unpublished changes'}
        {' · '}<Link href={`/dashboard/studio/${row.id}/preview`} target="_blank">Preview</Link>
        {live && <>{' · '}<Link href={`/p/${row.slug}`} target="_blank">Open live card</Link></>}
      </p>
      {'invalid' in checked ? (
        <p className="notice" role="alert">This card’s stored details can’t be edited here: {messageFor(checked.invalid)} Contact Grandeza.</p>
      ) : canEdit ? (
        <>
          <PublishControls id={row.id} live={live} hasDraft={row.draft !== null} />
          <Editor version={row.updated_at} id={row.id} initial={profileToFields(checked.profile)} themes={Object.values(THEMES).map((t) => ({ id: t.id, name: t.name }))}
            zones={Intl.supportedValuesOf('timeZone')} />
        </>
      ) : (
        <p className="notice">Your role can view this card but not edit it. Owners, admins and designers can edit.</p>
      )}
    </>
  );
}
