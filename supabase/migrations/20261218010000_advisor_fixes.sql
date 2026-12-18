-- Fixes from Supabase's security and performance advisors on the first live project.

-- Trigger functions are never called directly; Postgres doesn't check EXECUTE when a trigger fires,
-- so removing it only closes the /rest/v1/rpc/<name> endpoints.
revoke execute on function public.profile_stamps, public.freeze_org, public.freeze_membership,
  public.card_rules, public.consent_rules, public.keep_an_owner, public.write_audit
  from public, anon, authenticated;

-- Cover the foreign keys the advisor flagged (deletes of users/profiles scan these).
create index organizations_created_by_idx on public.organizations (created_by);
create index consent_records_granted_by_idx on public.consent_records (granted_by);
create index physical_cards_profile_idx on public.physical_cards (profile_id, organization_id);
