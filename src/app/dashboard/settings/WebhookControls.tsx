'use client';

import { useActionState } from 'react';
import { saveWebhook, type HookState } from './actions';

function Result({ state }: { state: HookState }) {
  if (state.error) return <p className="notice" role="alert">{state.error}</p>;
  if (state.done) return <p className="notice" role="status">{state.done}</p>;
  return null;
}

export function WebhookForm({ org, url, enabled }: { org: string; url: string; enabled: boolean }) {
  const [state, action, pending] = useActionState<HookState, FormData>(saveWebhook, {});
  return (
    <form action={action} className="editor">
      <input type="hidden" name="org" value={org} />
      <div className="field">
        <label htmlFor="hook-url">Webhook URL</label>
        <input id="hook-url" name="url" type="url" required maxLength={2048} defaultValue={url} placeholder="https://hook.make.com/…" />
        <small>From your CRM or automation tool (HubSpot workflow, Make, Zapier). Must be https.</small>
      </div>
      <label className="check"><input type="checkbox" name="enabled" defaultChecked={enabled} /> Send new leads to this URL</label>
      <Result state={state} />
      <button className="btn primary" disabled={pending}>{pending ? 'Saving…' : 'Save webhook'}</button>
    </form>
  );
}

export function HookAction({ org, run, label, busy, confirmText }: {
  org: string; run: (p: HookState, f: FormData) => Promise<HookState>; label: string; busy: string; confirmText?: string;
}) {
  const [state, action, pending] = useActionState<HookState, FormData>(run, {});
  return (
    <form action={action} onSubmit={(e) => { if (confirmText && !confirm(confirmText)) e.preventDefault(); }}>
      <input type="hidden" name="org" value={org} />
      <button className="text-btn" disabled={pending}>{pending ? busy : label}</button>
      <Result state={state} />
    </form>
  );
}
