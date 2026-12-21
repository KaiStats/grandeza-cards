import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { currentUser, serverClient } from '@/lib/auth';
import { assignable, canManage, isRole, type Role } from '@/lib/team';
import { InviteForm, RemoveForm, RevokeForm, RoleForm } from './TeamControls';

export const metadata: Metadata = { title: 'Team · Grandeza Cards', robots: { index: false } };

const date = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

export default function TeamPage({ searchParams }: PageProps<'/dashboard/team'>) {
  return (
    <main className="home dash">
      <header className="dash-head">
        <p className="wordmark">Grandeza Cards</p>
        <form action="/auth/signout" method="post"><button className="text-btn">Sign out</button></form>
      </header>
      <Suspense fallback={<p className="lede">Loading your team…</p>}>
        <Team searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

type Membership = { role: Role; organizations: { id: string; name: string } };

async function Team({ searchParams }: Pick<PageProps<'/dashboard/team'>, 'searchParams'>) {
  const user = await currentUser();
  if (!user) redirect('/login?next=/dashboard/team');
  const supabase = await serverClient();
  const { data: rows, error } = await supabase
    .from('organization_memberships').select('role, organizations(id, name)').eq('user_id', user.id)
    .returns<Membership[]>();
  if (error) throw new Error(`team: memberships ${error.message}`);
  if (!rows.length) {
    return (
      <>
        <h1>No team yet</h1>
        <p className="lede">Signed in as {user.email}. Ask your organization’s owner for an invitation link.</p>
      </>
    );
  }

  const { org: wanted } = await searchParams;
  const mine = rows.find((r) => r.organizations.id === wanted) ?? rows[0];
  const org = mine.organizations;
  const me = mine.role;
  const manager = me === 'owner' || me === 'admin';

  const [team, invites] = await Promise.all([
    supabase.rpc('team_members', { org: org.id }),
    manager
      ? supabase.from('organization_invitations').select('id, email, role, expires_at')
        .eq('organization_id', org.id).gt('expires_at', new Date().toISOString()).order('created_at')
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (team.error) throw new Error(`team: members ${team.error.message}`);
  if (invites.error) throw new Error(`team: invitations ${invites.error.message}`);
  const members = (team.data ?? []) as { user_id: string; email: string; role: Role; joined_at: string }[];
  const pending = (invites.data ?? []) as { id: string; email: string; role: Role; expires_at: string }[];

  return (
    <>
      <h1>{org.name}</h1>
      <p className="lede">Signed in as {user.email} · {me}</p>

      {rows.length > 1 && (
        <nav aria-label="Organizations" className="orgs">
          {rows.map((r) => (
            <Link key={r.organizations.id} href={`/dashboard/team?org=${r.organizations.id}`}
              aria-current={r.organizations.id === org.id ? 'page' : undefined}>{r.organizations.name}</Link>
          ))}
        </nav>
      )}

      <h2 id="members">Members · {members.length}</h2>
      <ul className="rows" aria-labelledby="members">
        {members.map((m) => {
          const self = m.user_id === user.id;
          const manages = manager && isRole(m.role) && canManage(me, m.role);
          return (
            <li key={m.user_id}>
              <span>
                <strong>{m.email}{self && ' (you)'}</strong>
                <small>Joined {date(m.joined_at)}</small>
              </span>
              <span className="row-actions">
                {manages && !self
                  ? <RoleForm org={org.id} member={m.user_id} role={m.role} roles={assignable(me)} label={m.email} />
                  : <span className="pill">{m.role}</span>}
                {(manages || self) && <RemoveForm org={org.id} member={m.user_id} label={m.email} self={self} />}
              </span>
            </li>
          );
        })}
      </ul>

      {manager && (
        <>
          <h2 id="pending">Invitations · {pending.length}</h2>
          {pending.length > 0 && (
            <ul className="rows" aria-labelledby="pending">
              {pending.map((i) => (
                <li key={i.id}>
                  <span>
                    <strong>{i.email}</strong>
                    <small>{i.role} · expires {date(i.expires_at)}</small>
                  </span>
                  {canManage(me, i.role) && <RevokeForm invite={i.id} label={i.email} />}
                </li>
              ))}
            </ul>
          )}
          <h2>Invite someone</h2>
          <InviteForm org={org.id} roles={assignable(me)} />
        </>
      )}
    </>
  );
}
