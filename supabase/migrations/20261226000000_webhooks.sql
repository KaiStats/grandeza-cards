-- Grandeza Cards · lead webhooks (feature #12: CRM connection)
-- One signed HTTPS endpoint per organization (HubSpot workflows, Make, Zapier…). The app server
-- sends each new lead once, signed with the organization's secret, and records the last result.
-- Owners and admins manage it; the visitor-side lookup needs the app server's key.

create table public.webhooks (
  id uuid primary key default gen_random_uuid(), -- the audit log records it
  organization_id uuid not null unique references public.organizations (id) on delete cascade,
  url text not null check (url ~ '^https://[^\s/@]+(/[^\s]*)?$' and char_length(url) <= 2048),
  secret text not null default 'whsec_' || replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '') -- ~244 random bits
    check (secret ~ '^whsec_[0-9a-f]{64}$'),
  enabled boolean not null default true,
  last_status int,
  last_error text check (char_length(last_error) <= 200),
  last_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.webhooks enable row level security;
revoke all on public.webhooks from anon, authenticated;
grant select, delete on public.webhooks to authenticated;
grant insert (organization_id, url, enabled), update (url, enabled, secret) on public.webhooks to authenticated;
create policy "admins manage webhooks" on public.webhooks for all to authenticated
  using (private.has_org_role(organization_id, '{owner,admin}'))
  with check (private.has_org_role(organization_id, '{owner,admin}'));
create trigger audit_webhooks after insert or update or delete on public.webhooks
  for each row execute function public.write_audit();

-- Where to send a card's new lead. Server key only: visitors never learn the URL or secret.
create function public.webhook_target(server_key text, profile_slug text)
returns table (url text, secret text) language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.server_key_ok(server_key) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return query
    select w.url, w.secret from public.webhooks w
    join public.digital_profiles d on d.organization_id = w.organization_id
    where d.slug = profile_slug and d.status = 'published' and w.enabled;
end;
$$;

create function public.webhook_result(server_key text, profile_slug text, result_status int, result_error text)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  if not private.server_key_ok(server_key) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  update public.webhooks w set last_status = result_status, last_error = left(result_error, 200), last_at = now()
  from public.digital_profiles d
  where d.slug = profile_slug and d.organization_id = w.organization_id;
end;
$$;
revoke execute on function public.webhook_target, public.webhook_result from public, anon, authenticated;
grant execute on function public.webhook_target, public.webhook_result to anon, authenticated;
