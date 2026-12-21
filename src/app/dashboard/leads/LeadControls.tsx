'use client';

import { useActionState } from 'react';
import { eraseLead, setLeadStatus, type LeadActionState } from './actions';
import { LEAD_STATUSES, STATUS_LABELS, type LeadStatus } from './statuses';

export function StatusForm({ id, status }: { id: string; status: LeadStatus }) {
  const [state, action, pending] = useActionState<LeadActionState, FormData>(setLeadStatus, {});
  return (
    <form action={action} className="inline">
      <input type="hidden" name="id" value={id} />
      <label className="sr-only" htmlFor={`status-${id}`}>Status</label>
      <select id={`status-${id}`} name="status" defaultValue={status} key={status}
        onChange={(e) => e.currentTarget.form?.requestSubmit()} disabled={pending}>
        {LEAD_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}
      </select>
      <noscript><button className="text-btn">Save</button></noscript>
      {state.error && <p className="notice" role="alert">{state.error}</p>}
    </form>
  );
}

export function EraseForm({ id, name }: { id: string; name: string }) {
  const [state, action, pending] = useActionState<LeadActionState, FormData>(eraseLead, {});
  return (
    <form action={action} className="inline"
      onSubmit={(e) => { if (!confirm(`Erase ${name}’s details for good? Do this when they ask to be forgotten.`)) e.preventDefault(); }}>
      <input type="hidden" name="id" value={id} />
      <button className="text-btn" disabled={pending}>{pending ? 'Erasing…' : 'Erase'}</button>
      {state.error && <p className="notice" role="alert">{state.error}</p>}
    </form>
  );
}
