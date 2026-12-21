-- Grandeza Cards · public write functions only through our own server (security review H1)
-- submit_lead() was callable with the public key, which skipped the form's checks and let anyone
-- fill an organization's hourly cap. Now it needs a key only the app server holds; the database
-- keeps its SHA-256 in a schema the API doesn't expose. Floods past the cap are held for review
-- instead of refused, so real leads are never locked out.

create table private.server_keys (
  name text primary key,
  key_hash bytea not null check (octet_length(key_hash) = 32)
);
revoke all on private.server_keys from public, anon, authenticated;

create function private.server_key_ok(server_key text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.server_keys k
                 where k.name = 'app' and k.key_hash = sha256(convert_to(coalesce(server_key, ''), 'UTF8')));
$$;
revoke execute on function private.server_key_ok from public, anon, authenticated;

-- Bidi overrides and zero-width marks can disguise a name or message in the inbox and the CSV.
alter table public.leads
  add constraint leads_no_bidi check (concat(name, company, message) !~ '[\u200e\u200f\u202a-\u202e\u2066-\u2069]'),
  drop constraint leads_status_check,
  add constraint leads_status_check check (status in ('new', 'held', 'contacted', 'qualified', 'closed'));

drop function public.submit_lead(text, text, text, text, text, text, text, text);
create function public.submit_lead(
  server_key text, profile_slug text, lead_name text, lead_email text, lead_phone text, lead_company text,
  lead_message text, lead_source text, lang text
) returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  p record;
  company text;
  statement text;
  recent int;
  e text := nullif(lower(btrim(lead_email)), '');
  ph text := nullif(btrim(lead_phone), '');
  msg text := nullif(btrim(lead_message), '');
begin
  if not private.server_key_ok(server_key) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select d.id, d.organization_id, d.content into p
  from public.digital_profiles d where d.slug = profile_slug and d.status = 'published';
  if not found then
    raise exception 'this card is not accepting details' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext(p.organization_id::text)); -- exact cap under parallel requests
  -- The same person sending the same thing twice in 10 minutes (double tap, retry) is one lead.
  if exists (select 1 from public.leads l
             where l.profile_id = p.id and l.created_at > now() - interval '10 minutes'
               and (l.email = e or l.phone = ph) and l.message is not distinct from msg) then
    return;
  end if;
  select count(*) into recent from public.leads l
  where l.organization_id = p.organization_id and l.created_at > now() - interval '1 hour';
  if recent >= 600 then
    raise exception 'too many submissions, try again later' using errcode = '54000'; -- storage ceiling
  end if;
  company := coalesce(nullif(p.content ->> 'company', ''), 'this business');
  statement := case when lang = 'es'
    then format('Acepto que %s me contacte sobre mi consulta usando los datos que comparto aquí.', company)
    else format('I agree that %s may contact me about my enquiry using the details I share here.', company) end;
  insert into public.leads (organization_id, profile_id, name, email, phone, company, message, source, consent_statement, status)
  values (p.organization_id, p.id, btrim(lead_name), e, ph, nullif(btrim(lead_company), ''), msg,
          coalesce(nullif(lead_source, ''), 'link'), statement,
          case when recent >= 60 then 'held' else 'new' end); -- past the usual volume: kept, but set aside for review
end;
$$;
revoke execute on function public.submit_lead from public, anon, authenticated;
grant execute on function public.submit_lead to anon, authenticated;
