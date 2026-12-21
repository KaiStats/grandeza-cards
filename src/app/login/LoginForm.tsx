'use client';

import { useActionState } from 'react';
import { sendLink, type LinkState } from './actions';

export function LoginForm({ next, linkFailed }: { next: string; linkFailed: boolean }) {
  const [state, action, pending] = useActionState<LinkState, FormData>(sendLink, {});
  if (state.sent) {
    return (
      <p className="notice" role="status">
        Check your email for a sign-in link. Open it on this device; it works once.
      </p>
    );
  }
  return (
    <form action={action} className="stack">
      {linkFailed && <p className="notice" role="alert">That link didn’t work or has expired. Send a new one.</p>}
      <label htmlFor="email">Email</label>
      <input id="email" name="email" type="email" autoComplete="email" required maxLength={254} />
      <input type="hidden" name="next" value={next} />
      {state.error && <p className="notice" role="alert">{state.error}</p>}
      <button className="btn primary" disabled={pending}>{pending ? 'Sending…' : 'Email me a sign-in link'}</button>
    </form>
  );
}
