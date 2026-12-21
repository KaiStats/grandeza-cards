'use client';

import { useActionState, useState } from 'react';
import { ROLE_HINTS, type Role } from '@/lib/team';
import { changeRole, inviteMember, removeMember, revokeInvite, type ActionState } from './actions';

const Err = ({ s }: { s: ActionState }) => (s.error ? <p className="notice" role="alert">{s.error}</p> : null);

export function InviteForm({ org, roles }: { org: string; roles: Role[] }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(inviteMember, {});
  const [copied, setCopied] = useState(false);
  return (
    <form action={action} className="stack">
      <input type="hidden" name="org" value={org} />
      <label htmlFor="invite-email">Email</label>
      <input id="invite-email" name="email" type="email" required maxLength={254} autoComplete="off" />
      <label htmlFor="invite-role">Role</label>
      <select id="invite-role" name="role" defaultValue="employee">
        {roles.map((r) => <option key={r} value={r}>{r} — {ROLE_HINTS[r]}</option>)}
      </select>
      <button className="btn primary" disabled={pending}>{pending ? 'Creating…' : 'Create invitation link'}</button>
      <Err s={state} />
      {state.link && (
        <div className="notice" role="status">
          <p>Send this link to them yourself. It works once, for that email address, for 7 days.</p>
          <input readOnly value={state.link} aria-label="Invitation link" onFocus={(e) => e.currentTarget.select()} />
          <button type="button" className="text-btn" onClick={() => navigator.clipboard.writeText(state.link!).then(() => setCopied(true))}>
            <span aria-live="polite">{copied ? 'Copied' : 'Copy link'}</span>
          </button>
        </div>
      )}
    </form>
  );
}

export function RoleForm({ org, member, role, roles, label }: { org: string; member: string; role: Role; roles: Role[]; label: string }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(changeRole, {});
  return (
    <form action={action} className="inline">
      <input type="hidden" name="org" value={org} />
      <input type="hidden" name="member" value={member} />
      <select name="role" defaultValue={role} aria-label={`Role for ${label}`} disabled={pending}>
        {roles.map((r) => <option key={r} value={r}>{r}</option>)}
      </select>
      <button className="text-btn" disabled={pending}>Save</button>
      <Err s={state} />
    </form>
  );
}

export function RemoveForm({ org, member, label, self }: { org: string; member: string; label: string; self: boolean }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(removeMember, {});
  return (
    <form action={action} className="inline"
      onSubmit={(e) => { if (!confirm(self ? 'Leave this team?' : `Remove ${label} from the team?`)) e.preventDefault(); }}>
      <input type="hidden" name="org" value={org} />
      <input type="hidden" name="member" value={member} />
      <button className="text-btn" disabled={pending} aria-label={self ? 'Leave the team' : `Remove ${label}`}>{self ? 'Leave' : 'Remove'}</button>
      <Err s={state} />
    </form>
  );
}

export function RevokeForm({ invite, label }: { invite: string; label: string }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(revokeInvite, {});
  return (
    <form action={action} className="inline">
      <input type="hidden" name="invite" value={invite} />
      <button className="text-btn" disabled={pending} aria-label={`Revoke invitation for ${label}`}>Revoke</button>
      <Err s={state} />
    </form>
  );
}
