import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { currentUser } from '@/lib/auth';
import { AcceptForm } from './AcceptForm';

export const metadata: Metadata = { title: 'Team invitation · Grandeza Cards', robots: { index: false } };

export default function InvitePage({ params }: PageProps<'/invite/[token]'>) {
  return (
    <main className="home">
      <p className="wordmark">Grandeza Cards</p>
      <h1>You’re invited</h1>
      <Suspense fallback={<p className="lede">Checking your invitation…</p>}>
        <Invite params={params} />
      </Suspense>
    </main>
  );
}

async function Invite({ params }: Pick<PageProps<'/invite/[token]'>, 'params'>) {
  const { token } = await params;
  if (!/^[0-9a-f]{64}$/.test(token)) return <p className="lede">This invitation link isn’t valid. Ask for a new one.</p>;
  const user = await currentUser();
  if (!user) {
    return (
      <>
        <p className="lede">Someone added you to their Grandeza Cards team. Sign in with the email address the invitation was sent to.</p>
        <Link className="btn primary" href={`/login?next=/invite/${token}`}>Sign in to accept</Link>
      </>
    );
  }
  return (
    <>
      <p className="lede">Signed in as {user.email}. The invitation must have been sent to this address.</p>
      <AcceptForm token={token} />
    </>
  );
}
