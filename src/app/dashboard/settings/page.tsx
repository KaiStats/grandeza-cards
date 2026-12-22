import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { currentUser, myOrganizations, serverClient } from '@/lib/auth';
import { when } from '../leads/statuses';
import { deleteWebhook, rotateSecret, sendTest } from './actions';
import { HookAction, WebhookForm } from './WebhookControls';

export const metadata: Metadata = { title: 'Settings · Grandeza Cards', robots: { index: false } };

type Hook = { url: string; secret: string; enabled: boolean; last_status: number | null; last_error: string | null; last_at: string | null };

export default function SettingsPage({ searchParams }: PageProps<'/dashboard/settings'>) {
  return (
    <main className="home dash">
      <Suspense fallback={<p className="lede">Loading settings…</p>}>
        <Settings searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Settings({ searchParams }: Pick<PageProps<'/dashboard/settings'>, 'searchParams'>) {
  const user = await currentUser();
  if (!user) redirect('/login?next=/dashboard/settings');
  const { current } = await myOrganizations(user, (await searchParams).org);
  if (!current) return <><h1>Settings</h1><p className="lede">You’re not on a team yet.</p></>;
  if (!['owner', 'admin'].includes(current.role)) {
    return <><h1>Settings</h1><p className="notice">Owners and admins manage {current.organizations.name}’s connections.</p></>;
  }
  const org = current.organizations.id;
  const { data: hook, error } = await (await serverClient()).from('webhooks')
    .select('url, secret, enabled, last_status, last_error, last_at').eq('organization_id', org).maybeSingle<Hook>();
  if (error) throw new Error(`settings: ${error.message}`);

  return (
    <>
      <h1>Settings</h1>
      <p className="lede">{current.organizations.name}</p>
      <section aria-labelledby="hook-title">
        <h2 id="hook-title" className="section-label">Send leads to your CRM</h2>
        <p className="hint">
          Each new lead is sent once, as JSON, to the URL below, signed with your secret in the
          <code> Grandeza-Signature</code> header (<code>t=…,v1=…</code>: HMAC-SHA256 of <code>t.body</code>). Leads held for
          unusual volume are sent too, with <code>status: &quot;held&quot;</code>.
        </p>
        <p className="hint">
          Receivers should reject a signature more than 5 minutes old and ignore an <code>id</code> they have already seen.
          Zapier and Make catch hooks can’t check signatures, so keep their URL private: it works like a password.
        </p>
        <WebhookForm org={org} url={hook?.url ?? ''} enabled={hook?.enabled ?? true} />
        {hook && (
          <>
            <details className="consent">
              <summary>Show signing secret</summary>
              <p><code>{hook.secret}</code></p>
            </details>
            <p className="hint">
              {hook.last_at
                ? `Last delivery ${when(hook.last_at)}: ${hook.last_error ?? `delivered (HTTP ${hook.last_status})`}.`
                : 'Nothing sent yet.'}
            </p>
            <div className="publish">
              <HookAction org={org} run={sendTest} label="Send a test" busy="Sending…" />
              <HookAction org={org} run={rotateSecret} label="Make a new secret" busy="Rotating…"
                confirmText="Make a new secret? The old one stops working immediately." />
              <HookAction org={org} run={deleteWebhook} label="Remove webhook" busy="Removing…"
                confirmText="Stop sending leads to this URL?" />
            </div>
          </>
        )}
      </section>
    </>
  );
}
