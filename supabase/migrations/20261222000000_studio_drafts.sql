-- Grandeza Cards · Studio drafts (Phase 2)
-- Editors save into `draft` ({ theme, content }); the live card keeps reading `content` until
-- someone publishes. Visitors never see a draft: get_published_profile returns content only.
-- Both documents are capped at 64 KB so a profile can't be used as bulk storage.

alter table public.digital_profiles
  add column draft jsonb check (draft is null or (jsonb_typeof(draft) = 'object' and octet_length(draft::text) <= 65536)),
  add constraint digital_profiles_content_size check (octet_length(content::text) <= 65536);
