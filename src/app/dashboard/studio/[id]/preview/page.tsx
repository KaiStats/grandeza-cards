import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { Suspense } from 'react';
import { Card } from '@/components/card/Card';
import { currentUser, serverClient } from '@/lib/auth';
import { validateProfile } from '@/lib/profile-schema';
import { messageFor, type Draft } from '@/lib/studio-form';
import { isUuid } from '@/lib/team';

export const metadata: Metadata = { title: 'Preview · Studio', robots: { index: false } };

export default function PreviewPage({ params }: PageProps<'/dashboard/studio/[id]/preview'>) {
  return (
    <Suspense fallback={<p className="lede">Loading preview…</p>}>
      <Preview params={params} />
    </Suspense>
  );
}

type Row = { slug: string; theme: string; content: Record<string, unknown>; draft: Draft | null };

async function Preview({ params }: Pick<PageProps<'/dashboard/studio/[id]/preview'>, 'params'>) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  if (!(await currentUser())) redirect(`/login?next=/dashboard/studio/${id}/preview`);
  const { data: row } = await (await serverClient()).from('digital_profiles')
    .select('slug, theme, content, draft').eq('id', id).maybeSingle<Row>();
  if (!row) notFound();
  const doc = row.draft ?? { theme: row.theme, content: row.content };
  const checked = validateProfile({ slug: row.slug, theme: doc.theme, content: doc.content });
  if ('invalid' in checked) return <p className="notice" role="alert">{messageFor(checked.invalid)}</p>;
  return (
    <>
      <p className="preview-banner" role="status">Preview{row.draft ? ' of your unpublished changes' : ''} — visitors don’t see this page.</p>
      <Card profile={checked.profile} />
    </>
  );
}
