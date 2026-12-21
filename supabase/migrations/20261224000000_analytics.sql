-- Grandeza Cards · card analytics (feature #13)
-- Counts what visitors do on a card without identifying them: no IP, no user agent, no cookie,
-- no visitor id — so it needs no consent banner. Times are kept to the hour. Visitors write only
-- through record_event(); every member of the organization can read its counts.

create table public.analytics_events (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  profile_id uuid not null,
  kind text not null check (kind in ('view', 'save_contact', 'call', 'text', 'email', 'website', 'book', 'social', 'copy_link', 'lead')),
  source text not null check (source in ('nfc', 'qr', 'link')),
  hour timestamptz not null default date_trunc('hour', now()),
  foreign key (profile_id, organization_id)
    references public.digital_profiles (id, organization_id) on delete cascade
);
create index analytics_events_org_hour_idx on public.analytics_events (organization_id, hour desc);
create index analytics_events_profile_idx on public.analytics_events (profile_id, organization_id);

alter table public.analytics_events enable row level security;
revoke all on public.analytics_events from anon, authenticated;
grant select on public.analytics_events to authenticated;
create policy "members read analytics" on public.analytics_events
  for select to authenticated using (private.is_org_member(organization_id));

create function public.record_event(server_key text, profile_slug text, event_kind text, event_source text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare p record;
begin
  if not private.server_key_ok(server_key) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select d.id, d.organization_id into p
  from public.digital_profiles d where d.slug = profile_slug and d.status = 'published';
  if not found then return; end if; -- unknown or unpublished: nothing to count, nothing to reveal
  -- Ceiling against scripted inflation: at most 5,000 events per card per hour.
  if (select count(*) from public.analytics_events e
      where e.profile_id = p.id and e.hour = date_trunc('hour', now())) >= 5000 then
    return;
  end if;
  insert into public.analytics_events (organization_id, profile_id, kind, source)
  values (p.organization_id, p.id, event_kind, event_source);
end;
$$;
revoke execute on function public.record_event from public, anon, authenticated;
grant execute on function public.record_event to anon, authenticated;

-- Daily counts for the dashboard. SECURITY INVOKER: the caller's RLS decides what is counted.
create function public.analytics_daily(org uuid, since timestamptz)
returns table (day date, slug text, kind text, source text, n bigint)
language sql stable security invoker set search_path = '' as $$
  select (e.hour at time zone 'UTC')::date, d.slug::text, e.kind, e.source, count(*)
  from public.analytics_events e
  join public.digital_profiles d on d.id = e.profile_id
  where e.organization_id = org and e.hour >= since
  group by 1, 2, 3, 4;
$$;
revoke execute on function public.analytics_daily from public, anon, authenticated;
grant execute on function public.analytics_daily to authenticated;
