'use client';

import { useActionState } from 'react';
import { acceptInvite, type AcceptState } from './actions';

export function AcceptForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState<AcceptState, FormData>(acceptInvite, {});
  return (
    <form action={action} className="stack">
      <input type="hidden" name="token" value={token} />
      {state.error && <p className="notice" role="alert">{state.error}</p>}
      <button className="btn primary" disabled={pending}>{pending ? 'Joining…' : 'Join the team'}</button>
    </form>
  );
}
