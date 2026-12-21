import type { Metadata } from 'next';
import { Suspense } from 'react';
import { safeNext } from '@/lib/auth';
import { LoginForm } from './LoginForm';

export const metadata: Metadata = { title: 'Sign in · Grandeza Cards', robots: { index: false } };

export default function LoginPage({ searchParams }: PageProps<'/login'>) {
  return (
    <main className="home">
      <p className="wordmark">Grandeza Cards</p>
      <h1>Sign in</h1>
      <p className="lede">For card owners and their teams. We’ll email you a one-time link; no password.</p>
      <Suspense>
        <Form searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Form({ searchParams }: Pick<PageProps<'/login'>, 'searchParams'>) {
  const q = await searchParams;
  return <LoginForm next={safeNext(q.next)} linkFailed={q.error === 'link'} />;
}
