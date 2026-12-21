-- Grandeza Cards · two-way contact exchange (feature #8) and the lead inbox
-- Visitors never touch the table: submit_lead() takes one submission for one published card,
-- writes the consent wording itself (so the evidence can't be forged by the caller), drops
-- duplicates, and caps volume per organization. Members with a sales role read and work leads.

create table public.leads (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  profile_id uuid not null,
  name text not null check (char_length(name) between 1 and 120 and name !~ '[[:cntrl:]]'),
  email text check (email is null or (char_length(email) <= 254 and email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[a-z]{2,}$')),
  phone text check (phone is null or phone ~ '^\+[1-9][0-9]{6,14}$'),
  company text check (company is null or (char_length(company) <= 120 and company !~ '[[:cntrl:]]')),
  message text check (message is null or (char_length(message) <= 1000 and message !~ '[\x01-\x08\x0b\x0c\x0e-\x1f\x7f]')),
  source text not null default 'link' check (source in ('nfc', 'qr', 'link')),
  consent_statement text not null,
  consented_at timestamptz not null default now(),
  status text not null default 'new' check (status in ('new', 'contacted', 'qualified', 'closed')),
  created_at timestamptz not null default now(),
  check (email is not null or phone is not null),
  foreign key (profile_id, organization_id)
    references public.digital_profiles (id, organization_id) -- NO ACTION: a profile with leads can't be deleted alone
);
create index leads_org_created_idx on public.leads (organization_id, created_at desc);
create index leads_profile_idx on public.leads (profile_id, organization_id);

-- Only the status changes after a lead arrives; what the visitor sent and agreed to is evidence.
create function public.lead_rules() returns trigger language plpgsql set search_path = '' as $$
begin
  if (new.id, new.organization_id, new.profile_id, new.name, new.email, new.phone, new.company, new.message,
      new.source, new.consent_statement, new.consented_at, new.created_at)
     is distinct from
     (old.id, old.organization_id, old.profile_id, old.name, old.email, old.phone, old.company, old.message,
      old.source, old.consent_statement, old.consented_at, old.created_at) then
    raise exception 'only a lead''s status can change' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke execute on function public.lead_rules from public, anon, authenticated;
create trigger leads_rules before update on public.leads for each row execute function public.lead_rules();
create trigger audit_leads after insert or update or delete on public.leads
  for each row execute function public.write_audit();

alter table public.leads enable row level security;
revoke all on public.leads from anon;
revoke insert, update, delete, truncate, references, trigger on public.leads from authenticated;
grant update (status) on public.leads to authenticated;
grant delete on public.leads to authenticated;

create policy "sales read leads" on public.leads
  for select to authenticated using (private.has_org_role(organization_id, '{owner,admin,sales}'));
create policy "sales update leads" on public.leads
  for update to authenticated using (private.has_org_role(organization_id, '{owner,admin,sales}'))
  with check (private.has_org_role(organization_id, '{owner,admin,sales}'));
create policy "admins erase leads" on public.leads
  for delete to authenticated using (private.has_org_role(organization_id, '{owner,admin}'));

create function public.submit_lead(
  profile_slug text, lead_name text, lead_email text, lead_phone text, lead_company text,
  lead_message text, lead_source text, lang text
) returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  p record;
  company text;
  statement text;
  e text := nullif(lower(btrim(lead_email)), '');
  ph text := nullif(btrim(lead_phone), '');
begin
  select d.id, d.organization_id, d.content into p
  from public.digital_profiles d where d.slug = profile_slug and d.status = 'published';
  if not found then
    raise exception 'this card is not accepting details' using errcode = '22023';
  end if;
  -- Flood guard: a card can't be used to fill an organization's inbox.
  if (select count(*) from public.leads l
      where l.organization_id = p.organization_id and l.created_at > now() - interval '1 hour') >= 60 then
    raise exception 'too many submissions, try again later' using errcode = '54000';
  end if;
  -- The same person sending twice in 10 minutes (double tap, retry) is one lead.
  if exists (select 1 from public.leads l
             where l.profile_id = p.id and l.created_at > now() - interval '10 minutes'
               and (l.email = e or l.phone = ph)) then
    return;
  end if;
  company := coalesce(nullif(p.content ->> 'company', ''), 'this business');
  statement := case when lang = 'es'
    then format('Acepto que %s me contacte sobre mi consulta usando los datos que comparto aquí.', company)
    else format('I agree that %s may contact me about my enquiry using the details I share here.', company) end;
  insert into public.leads (organization_id, profile_id, name, email, phone, company, message, source, consent_statement)
  values (p.organization_id, p.id, btrim(lead_name), e, ph, nullif(btrim(lead_company), ''),
          nullif(btrim(lead_message), ''), coalesce(nullif(lead_source, ''), 'link'), statement);
end;
$$;
revoke execute on function public.submit_lead from public, anon, authenticated;
grant execute on function public.submit_lead to anon, authenticated;
