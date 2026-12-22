-- Grandeza Cards · submit_lead returns the new lead's id so each lead is sent to the webhook exactly once.
-- Replaces the function (drop + create: the return type changes); behaviour is otherwise unchanged.
-- submit_lead now returns the new lead's id (null for a duplicate), so it is sent on exactly once.
drop function public.submit_lead(text, text, text, text, text, text, text, text, text);
create function public.submit_lead(
  server_key text, profile_slug text, lead_name text, lead_email text, lead_phone text, lead_company text,
  lead_message text, lead_source text, lang text
) returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare
  p record;
  company text;
  statement text;
  recent int;
  new_id uuid;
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
  perform pg_advisory_xact_lock(hashtext(p.organization_id::text));
  if exists (select 1 from public.leads l
             where l.profile_id = p.id and l.created_at > now() - interval '10 minutes'
               and (l.email = e or l.phone = ph) and l.message is not distinct from msg) then
    return null;
  end if;
  select count(*) into recent from public.leads l
  where l.organization_id = p.organization_id and l.created_at > now() - interval '1 hour';
  if recent >= 600 then
    raise exception 'too many submissions, try again later' using errcode = '54000';
  end if;
  company := coalesce(nullif(p.content ->> 'company', ''), 'this business');
  statement := case when lang = 'es'
    then format('Acepto que %s me contacte sobre mi consulta usando los datos que comparto aquí.', company)
    else format('I agree that %s may contact me about my enquiry using the details I share here.', company) end;
  insert into public.leads (organization_id, profile_id, name, email, phone, company, message, source, consent_statement, status)
  values (p.organization_id, p.id, btrim(lead_name), e, ph, nullif(btrim(lead_company), ''), msg,
          coalesce(nullif(lead_source, ''), 'link'), statement,
          case when recent >= 60 then 'held' else 'new' end)
  returning id into new_id;
  return new_id;
end;
$$;
revoke execute on function public.submit_lead from public, anon, authenticated;
grant execute on function public.submit_lead to anon, authenticated;

-- Delivery is keyed by the lead, not the card's slug, so a renamed card can't misroute it, and it
-- carries the consent exactly as stored.
drop function public.webhook_target(text, text);
drop function public.webhook_result(text, text, int, text);

create function public.webhook_target(server_key text, lead_id uuid)
returns table (url text, secret text, consent_statement text, consented_at timestamptz, status text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.server_key_ok(server_key) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return query
    select w.url, w.secret, l.consent_statement, l.consented_at, l.status
    from public.leads l join public.webhooks w on w.organization_id = l.organization_id
    where l.id = lead_id and w.enabled;
end;
$$;

create function public.webhook_result(server_key text, lead_id uuid, result_status int, result_error text)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  if not private.server_key_ok(server_key) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  update public.webhooks w set last_status = result_status, last_error = left(result_error, 200), last_at = now()
  from public.leads l where l.id = lead_id and l.organization_id = w.organization_id;
end;
$$;
revoke execute on function public.webhook_target, public.webhook_result from public, anon, authenticated;
grant execute on function public.webhook_target, public.webhook_result to anon, authenticated;
