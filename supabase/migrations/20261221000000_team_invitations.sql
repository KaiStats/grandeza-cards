-- Grandeza Cards · team invitations (Phase 2)
-- Owners and admins invite by email; the invitee opens a one-time link while signed in with that
-- same, confirmed email. Only a SHA-256 of the link's token is stored, so the table never holds a
-- usable invitation. Joining happens in accept_invitation(), never by a client insert.

create table public.organization_invitations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  email text not null check (email = lower(email) and char_length(email) <= 254 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  role public.org_role not null,
  token_hash bytea not null unique,
  invited_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days',
  unique (organization_id, email)
);
create index organization_invitations_invited_by_idx on public.organization_invitations (invited_by);

alter table public.organization_invitations enable row level security;
-- Same rule as memberships: admins manage invitations, only an owner touches an owner invitation.
create policy "admins see invitations" on public.organization_invitations
  for select to authenticated using (private.has_org_role(organization_id, '{owner,admin}'));
create policy "admins revoke invitations" on public.organization_invitations
  for delete to authenticated using (
    private.has_org_role(organization_id, '{owner}')
    or (private.has_org_role(organization_id, '{admin}') and role <> 'owner'));
revoke all on public.organization_invitations from anon;
revoke insert, update on public.organization_invitations from authenticated;

create trigger audit_invitations after insert or update or delete on public.organization_invitations
  for each row execute function public.write_audit();

-- Returns the raw token once; it is never stored. Re-inviting the same email replaces the old link.
create function public.create_invitation(org uuid, invitee_email text, invitee_role public.org_role)
returns text language plpgsql security definer set search_path = '' as $$
declare
  addr text := lower(btrim(invitee_email));
  token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if not (private.has_org_role(org, '{owner}')
          or (private.has_org_role(org, '{admin}') and invitee_role <> 'owner')) then
    raise exception 'not allowed to invite to this organization with that role' using errcode = '42501';
  end if;
  if (select count(*) from public.organization_invitations i
      where i.organization_id = org and i.created_at > now() - interval '1 hour') >= 20 then
    raise exception 'too many invitations this hour; try again later' using errcode = '54000';
  end if;
  if (select count(*) from public.organization_invitations i
      where i.organization_id = org and i.expires_at > now()) >= 50 then
    raise exception 'too many open invitations; revoke some first' using errcode = '54000';
  end if;
  if exists (select 1 from public.organization_memberships m join auth.users u on u.id = m.user_id
             where m.organization_id = org and lower(u.email) = addr) then
    raise exception 'that person is already on the team' using errcode = '23505';
  end if;
  insert into public.organization_invitations (organization_id, email, role, token_hash, invited_by)
  values (org, addr, invitee_role, sha256(convert_to(token, 'UTF8')), auth.uid())
  on conflict (organization_id, email) do update
    set role = excluded.role, token_hash = excluded.token_hash, invited_by = excluded.invited_by,
        created_at = now(), expires_at = now() + interval '7 days';
  return token;
end;
$$;

-- Joins the caller to the invitation's organization. The caller must be signed in (not anonymously)
-- with the invited address, confirmed. The invitation is single use.
create function public.accept_invitation(invitation_token text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  inv public.organization_invitations;
  caller_email text;
begin
  if uid is null or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception 'sign in to accept an invitation' using errcode = '42501';
  end if;
  select * into inv from public.organization_invitations i
    where i.token_hash = sha256(convert_to(coalesce(invitation_token, ''), 'UTF8')) and i.expires_at > now()
    for update;
  if not found then
    raise exception 'this invitation is invalid or has expired' using errcode = '22023';
  end if;
  select lower(u.email) into caller_email from auth.users u where u.id = uid and u.email_confirmed_at is not null;
  if caller_email is distinct from inv.email then
    raise exception 'this invitation was sent to a different email address' using errcode = '42501';
  end if;
  insert into public.organization_memberships (organization_id, user_id, role)
  values (inv.organization_id, uid, inv.role)
  on conflict (organization_id, user_id) do nothing; -- already a member: keep the current role
  delete from public.organization_invitations where id = inv.id;
  return inv.organization_id;
end;
$$;

-- The team with email addresses, which live in auth.users and are visible to members only.
create function public.team_members(org uuid)
returns table (user_id uuid, email text, role public.org_role, joined_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select m.user_id, u.email::text, m.role, m.created_at
  from public.organization_memberships m join auth.users u on u.id = m.user_id
  where m.organization_id = org and private.is_org_member(org)
  order by m.created_at;
$$;

revoke execute on function public.create_invitation, public.accept_invitation, public.team_members from public, anon;
grant execute on function public.create_invitation, public.accept_invitation, public.team_members to authenticated;
