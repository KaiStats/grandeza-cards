-- Grandeza Cards · core tenancy (Phase 2)
-- Organizations own everything. Access is decided here, in Postgres, never only in the app:
-- RLS on every table, cross-tenant references blocked by composite foreign keys,
-- evidence (consent, audit) server-stamped and never deletable by clients.

create type public.org_role as enum ('owner', 'admin', 'designer', 'sales', 'employee', 'analyst', 'billing');

-- Slugs appear in /p/<slug>; same rule the app's proxy relies on.
create domain public.slug as text
  check (value ~ '^[a-z0-9](?:[a-z0-9-]{0,46}[a-z0-9])?$');

-- Helpers used by policies live outside `public`, so PostgREST never exposes them as /rpc endpoints.
create schema private;
grant usage on schema private to authenticated;

create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  slug public.slug not null unique,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.organization_memberships (
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role public.org_role not null,
  created_at timestamptz not null default now(),
  primary key (organization_id, user_id)
);
create index organization_memberships_user_idx on public.organization_memberships (user_id);

-- Everything in `content` is public once published (name, title, contact links, services).
-- Private material (source uploads, consent evidence) never goes here.
create table public.digital_profiles (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  slug public.slug not null unique check (slug not in (
    'admin', 'api', 'app', 'auth', 'billing', 'dashboard', 'help', 'login', 'logout', 'n', 'p',
    'settings', 'signup', 'studio', 'support', 'www', 'grandeza', 'holo-presence')),
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  theme text not null default 'obsidian',
  content jsonb not null default '{}'::jsonb check (jsonb_typeof(content) = 'object'),
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, organization_id)
);
create index digital_profiles_org_idx on public.digital_profiles (organization_id);

-- A card can only point at a profile of its own organization (composite FK).
-- Tokens are generated server-side (32 hex chars, ~120 random bits); an explicit token is only for
-- importing cards that are already printed.
create table public.physical_cards (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  profile_id uuid not null,
  token text not null unique
    default substr(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 1, 32)
    check (token ~ '^[A-Za-z0-9_-]{16,32}$'),
  label text check (char_length(label) <= 80),
  status text not null default 'active' check (status in ('active', 'revoked')),
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  foreign key (profile_id, organization_id)
    references public.digital_profiles (id, organization_id) -- NO ACTION: a profile with cards can't be deleted alone
);
create index physical_cards_org_idx on public.physical_cards (organization_id);

-- Likeness / voice / contact consent. Server-stamped, append-only: the only change is revocation.
-- RESTRICT: an organization holding consent evidence can't be erased by cascade.
create table public.consent_records (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  kind text not null check (kind in ('likeness', 'voice_clone', 'contact_exchange', 'marketing')),
  subject_name text not null check (char_length(subject_name) between 1 and 120),
  purpose text not null check (char_length(purpose) between 1 and 500),
  provider text,
  granted_by uuid default auth.uid() references auth.users (id) on delete set null,
  granted_at timestamptz not null default now(),
  revoked_at timestamptz
);
create index consent_records_org_idx on public.consent_records (organization_id);

-- No foreign key on purpose: the log outlives what it describes.
create table public.audit_logs (
  id bigint generated always as identity primary key,
  organization_id uuid not null,
  actor_user_id uuid,
  action text not null,
  target_table text not null,
  target_id text not null,
  at timestamptz not null default now()
);
create index audit_logs_org_at_idx on public.audit_logs (organization_id, at desc);

-- ── helpers ─────────────────────────────────────────────────────────────────

-- SECURITY DEFINER so policies can read memberships without recursing into their own RLS.
create function private.has_org_role(org uuid, roles public.org_role[])
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.organization_memberships m
    where m.organization_id = org and m.user_id = (select auth.uid()) and m.role = any (roles)
  );
$$;

create function private.is_org_member(org uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.organization_memberships m
    where m.organization_id = org and m.user_id = (select auth.uid())
  );
$$;

-- Creating an organization and its first owner is one atomic step; there is no direct INSERT path.
-- Supabase anonymous sign-ins (role `authenticated`, is_anonymous) can't, and each user may own at most 5.
create function public.create_organization(org_name text, org_slug text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  new_id uuid;
begin
  if uid is null or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception 'sign in with an account to create an organization' using errcode = '42501';
  end if;
  if (select count(*) from public.organizations o where o.created_by = uid) >= 5 then
    raise exception 'organization limit reached' using errcode = '42501';
  end if;
  insert into public.organizations (name, slug, created_by) values (org_name, org_slug, uid) returning id into new_id;
  insert into public.organization_memberships (organization_id, user_id, role) values (new_id, uid, 'owner');
  return new_id;
end;
$$;

-- What /p/<slug> needs: one published profile by its slug. No listing, no organization id.
create function public.get_published_profile(profile_slug text)
returns table (slug text, theme text, content jsonb, published_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select p.slug::text, p.theme, p.content, p.published_at
  from public.digital_profiles p
  where p.slug = profile_slug and p.status = 'published';
$$;

-- What /n/<token> needs: one token. Revoked cards return their status so the app can answer 410.
create function public.resolve_card(card_token text)
returns table (slug text, card_status text) language sql stable security definer set search_path = '' as $$
  select p.slug::text, c.status
  from public.physical_cards c
  join public.digital_profiles p on p.id = c.profile_id
  where c.token = card_token and p.status = 'published';
$$;

-- Supabase grants EXECUTE on new functions to anon and authenticated by default; narrow it.
revoke execute on function private.has_org_role, private.is_org_member,
  public.create_organization, public.get_published_profile, public.resolve_card from public, anon, authenticated;
grant execute on function private.has_org_role, private.is_org_member, public.create_organization to authenticated;
grant execute on function public.get_published_profile, public.resolve_card to anon, authenticated;

-- ── integrity triggers ──────────────────────────────────────────────────────

create function public.profile_stamps() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.created_at := now();
    new.published_at := case when new.status = 'published' then now() end;
  else
    new.created_at := old.created_at;
    new.published_at := case
      when new.status <> 'published' then null
      when old.status = 'published' then old.published_at
      else now() end;
  end if;
  new.updated_at := now();
  return new;
end;
$$;
create trigger digital_profiles_stamps before insert or update on public.digital_profiles
  for each row execute function public.profile_stamps();

-- Rows never move between organizations.
create function public.freeze_org() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.organization_id is distinct from old.organization_id then
    raise exception 'organization_id is immutable' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger digital_profiles_freeze_org before update on public.digital_profiles
  for each row execute function public.freeze_org();
create trigger physical_cards_freeze_org before update on public.physical_cards
  for each row execute function public.freeze_org();

-- A membership is (organization, person); only the role may change.
create function public.freeze_membership() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.organization_id is distinct from old.organization_id or new.user_id is distinct from old.user_id
     or new.created_at is distinct from old.created_at then
    raise exception 'only a membership''s role can change' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger memberships_freeze before update on public.organization_memberships
  for each row execute function public.freeze_membership();

-- A token belongs to one physical chip forever, and a revoked card is frozen: a lost card can't come back.
create function public.card_rules() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.created_at := now();
    new.revoked_at := case when new.status = 'revoked' then now() end;
    return new;
  end if;
  if old.status = 'revoked' then
    raise exception 'a revoked card is frozen; issue a new card' using errcode = '42501';
  end if;
  if new.token <> old.token or new.created_at <> old.created_at then
    raise exception 'a card''s token is permanent' using errcode = '42501';
  end if;
  new.revoked_at := case when new.status = 'revoked' then now() end;
  return new;
end;
$$;
create trigger physical_cards_rules before insert or update on public.physical_cards
  for each row execute function public.card_rules();

create function public.consent_rules() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.granted_at := now();
    new.revoked_at := null;
    return new;
  end if;
  if old.revoked_at is not null
     or (to_jsonb(new) - 'revoked_at') is distinct from (to_jsonb(old) - 'revoked_at') then
    raise exception 'consent records are append-only; only revocation is allowed' using errcode = '42501';
  end if;
  new.revoked_at := now();
  return new;
end;
$$;
create trigger consent_records_rules before insert or update on public.consent_records
  for each row execute function public.consent_rules();

-- An organization always keeps at least one owner. The organization row is locked first so two
-- owners demoting each other at the same moment can't both succeed.
create function public.keep_an_owner() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.role = 'owner' and (tg_op = 'DELETE' or new.role <> 'owner') then
    perform 1 from public.organizations o where o.id = old.organization_id for update;
    if found and not exists (
      select 1 from public.organization_memberships m
      where m.organization_id = old.organization_id and m.role = 'owner' and m.user_id <> old.user_id
    ) then
      raise exception 'an organization needs at least one owner; transfer ownership first' using errcode = '42501';
    end if;
  end if;
  return coalesce(new, old);
end;
$$;
create trigger memberships_keep_owner before update or delete on public.organization_memberships
  for each row execute function public.keep_an_owner();

create function public.write_audit() returns trigger language plpgsql security definer set search_path = '' as $$
declare row_json jsonb := to_jsonb(coalesce(new, old));
begin
  insert into public.audit_logs (organization_id, actor_user_id, action, target_table, target_id)
  values (
    coalesce(row_json ->> 'organization_id', row_json ->> 'id')::uuid,
    auth.uid(), lower(tg_op), tg_table_name,
    coalesce(row_json ->> 'id', row_json ->> 'user_id')
  );
  return null;
end;
$$;
create trigger audit_organizations after update or delete on public.organizations
  for each row execute function public.write_audit();
create trigger audit_digital_profiles after insert or update or delete on public.digital_profiles
  for each row execute function public.write_audit();
create trigger audit_physical_cards after insert or update or delete on public.physical_cards
  for each row execute function public.write_audit();
create trigger audit_memberships after insert or update or delete on public.organization_memberships
  for each row execute function public.write_audit();
create trigger audit_consent after insert or update or delete on public.consent_records
  for each row execute function public.write_audit();

-- ── row level security ──────────────────────────────────────────────────────

alter table public.organizations enable row level security;
alter table public.organization_memberships enable row level security;
alter table public.digital_profiles enable row level security;
alter table public.physical_cards enable row level security;
alter table public.consent_records enable row level security;
alter table public.audit_logs enable row level security;

-- No client DELETE on organizations: closing an account runs server-side under the retention policy,
-- because consent evidence must be kept (and RESTRICT blocks a cascade).
create policy "members read their organization" on public.organizations
  for select to authenticated using (private.is_org_member(id));
create policy "owners and admins rename" on public.organizations
  for update to authenticated using (private.has_org_role(id, '{owner,admin}'))
  with check (private.has_org_role(id, '{owner,admin}'));

create policy "members see the team" on public.organization_memberships
  for select to authenticated using (private.is_org_member(organization_id));
-- Admins manage the team but only an owner can create, change or remove an owner.
create policy "admins add members" on public.organization_memberships
  for insert to authenticated with check (
    private.has_org_role(organization_id, '{owner}')
    or (private.has_org_role(organization_id, '{admin}') and role <> 'owner'));
create policy "admins change roles" on public.organization_memberships
  for update to authenticated
  using (private.has_org_role(organization_id, '{owner}')
    or (private.has_org_role(organization_id, '{admin}') and role <> 'owner'))
  with check (private.has_org_role(organization_id, '{owner}')
    or (private.has_org_role(organization_id, '{admin}') and role <> 'owner'));
create policy "admins remove members; anyone leaves" on public.organization_memberships
  for delete to authenticated using (
    user_id = (select auth.uid())
    or private.has_org_role(organization_id, '{owner}')
    or (private.has_org_role(organization_id, '{admin}') and role <> 'owner'));

-- Visitors read published profiles only through get_published_profile(), one slug at a time.
create policy "members read their profiles" on public.digital_profiles
  for select to authenticated using (private.is_org_member(organization_id));
create policy "editors create profiles" on public.digital_profiles
  for insert to authenticated with check (private.has_org_role(organization_id, '{owner,admin,designer}'));
create policy "editors update profiles" on public.digital_profiles
  for update to authenticated using (private.has_org_role(organization_id, '{owner,admin,designer}'))
  with check (private.has_org_role(organization_id, '{owner,admin,designer}'));
create policy "admins delete profiles" on public.digital_profiles
  for delete to authenticated using (private.has_org_role(organization_id, '{owner,admin}'));

create policy "members see cards" on public.physical_cards
  for select to authenticated using (private.is_org_member(organization_id));
create policy "admins issue cards" on public.physical_cards
  for insert to authenticated with check (private.has_org_role(organization_id, '{owner,admin}'));
create policy "admins revoke or re-point cards" on public.physical_cards
  for update to authenticated using (private.has_org_role(organization_id, '{owner,admin}'))
  with check (private.has_org_role(organization_id, '{owner,admin}'));

create policy "admins read consent" on public.consent_records
  for select to authenticated using (private.has_org_role(organization_id, '{owner,admin}'));
create policy "admins record consent" on public.consent_records
  for insert to authenticated with check (
    private.has_org_role(organization_id, '{owner,admin}') and granted_by = (select auth.uid()));
create policy "admins revoke consent" on public.consent_records
  for update to authenticated using (private.has_org_role(organization_id, '{owner,admin}'))
  with check (private.has_org_role(organization_id, '{owner,admin}'));

create policy "owners and admins read the audit log" on public.audit_logs
  for select to authenticated using (private.has_org_role(organization_id, '{owner,admin}'));

-- Defence in depth on top of RLS. TRUNCATE, REFERENCES and TRIGGER bypass or sidestep RLS, so the
-- client roles never hold them; anon holds nothing on these tables at all.
revoke all on public.organizations, public.organization_memberships, public.digital_profiles,
  public.physical_cards, public.consent_records, public.audit_logs from anon;
revoke truncate, references, trigger on public.organizations, public.organization_memberships,
  public.digital_profiles, public.physical_cards, public.consent_records, public.audit_logs from authenticated;
revoke insert, delete on public.organizations from authenticated; -- only via create_organization()
revoke insert, update, delete on public.audit_logs from authenticated;
revoke delete on public.consent_records from authenticated;
