-- Grandeza Cards · team hardening (security review 2026-12-21)
-- 1. Invitations are the only way into a team: nobody inserts memberships directly any more.
-- 2. An invitation is only as good as its inviter's current role (a removed admin's links die).
-- 3. An admin can't overwrite a pending owner invitation by re-inviting the same address.

drop policy "admins add members" on public.organization_memberships;
revoke insert on public.organization_memberships from authenticated;

create or replace function public.create_invitation(org uuid, invitee_email text, invitee_role public.org_role)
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
        created_at = now(), expires_at = now() + interval '7 days'
    where public.organization_invitations.role <> 'owner' or private.has_org_role(org, '{owner}');
  if not found then
    raise exception 'not allowed to replace that invitation' using errcode = '42501';
  end if;
  return token;
end;
$$;

create or replace function public.accept_invitation(invitation_token text)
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
  if not found or inv.invited_by is null or not exists (
      select 1 from public.organization_memberships m
      where m.organization_id = inv.organization_id and m.user_id = inv.invited_by
        and (m.role = 'owner' or (m.role = 'admin' and inv.role <> 'owner'))) then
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

revoke execute on function public.create_invitation, public.accept_invitation from public, anon;
grant execute on function public.create_invitation, public.accept_invitation to authenticated;
