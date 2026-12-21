import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { currentUser, myOrganizations, serverClient } from '@/lib/auth';

export const metadata: Metadata = { title: 'Studio · Grandeza Cards', robots: { index: false } };

export default function StudioPage({ searchParams }: PageProps<'/dashboard/studio'>) {
  return (
    <main className="home dash">
      <Suspense fallback={<p className="lede">Loading your cards…</p>}>
        <Cards searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

type Row = { id: string; slug: string; status: string; updated_at: string; pending: string | null };

async function Cards({ searchParams }: Pick<PageProps<'/dashboard/studio'>, 'searchParams'>) {
  const user = await currentUser();
  if (!user) redirect('/login?next=/dashboard/studio');
  const { current } = await myOrganizations(user, (await searchParams).org);
  if (!current) {
    return (
      <>
        <h1>Studio</h1>
        <p className="lede">Signed in as {user.email}. You’re not on a team yet, so there are no cards to edit.</p>
      </>
    );
  }
  const { data, error } = await (await serverClient()).from('digital_profiles')
    .select('id, slug, status, updated_at, pending:draft->>theme')
    .eq('organization_id', current.organizations.id).order('slug').returns<Row[]>();
  if (error) throw new Error(`studio: profiles ${error.message}`);

  return (
    <>
      <h1>Studio</h1>
      <p className="lede">{current.organizations.name} · edit a card, preview it, then publish.</p>
      {data.length === 0 ? (
        <p className="notice">No cards yet. New cards are set up by Grandeza with your portrait.</p>
      ) : (
        <ul className="rows">
          {data.map((p) => (
            <li key={p.id}>
              <span>
                <strong><Link href={`/dashboard/studio/${p.id}`}>/p/{p.slug}</Link></strong>
                <small>
                  {p.status === 'published' ? 'Live' : 'Not published'}
                  {p.pending !== null && ' · unpublished changes'}
                </small>
              </span>
              <Link className="text-btn" href={`/dashboard/studio/${p.id}`}>Edit</Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
