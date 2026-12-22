# Database schema

Postgres 17 on Supabase. Migrations live in `supabase/migrations/` and are tested by `tests/db/` on an in-process Postgres (PGlite) with Supabase's `anon` / `authenticated` roles. Live in Supabase project `grandeza-cards` (`pszwmdnftwvrcldebhqc`, us-west-1); apply new migrations there only after `npm test` passes.

## Shipped (migration `20261218000000_core_tenancy`)

| Table | Owner | Notes |
|---|---|---|
| `organizations` | itself | Created only through `create_organization()` (caller becomes owner; no anonymous sign-ins; ≤ 5 per user). No client delete — closing an account is a server-side retention process |
| `organization_memberships` | organization | `(organization_id, user_id)` PK. Roles: owner, admin, designer, sales, employee, analyst, billing. Always ≥ 1 owner (trigger) |
| `digital_profiles` | organization | `slug` is the `/p/<slug>` path (reserved words blocked). `status` draft / published / archived. `content` jsonb holds **public** card data only. `created_at` / `published_at` server-stamped |
| `physical_cards` | organization | Token generated server-side (32 hex, ~120 bits) and permanent. Composite FK `(profile_id, organization_id)` → a card can never point at another tenant's profile. Re-pointing a card = changing `profile_id`. A revoked card is frozen |
| `consent_records` | organization | likeness / voice_clone / contact_exchange / marketing. Server-stamped, append-only; only revocation (stamped `now()`); no deletes; `ON DELETE RESTRICT` keeps it through an organization's deletion |
| `audit_logs` | organization | Written by triggers on organizations, profiles, cards, memberships, consent. No foreign key, so it outlives what it describes. Clients read (owner/admin), never write |

All timestamps are `timestamptz` (UTC). `organization_id` is immutable on profiles and cards; a membership's organization and person are immutable. Policy helpers live in a `private` schema (not exposed by the API).

## Public read paths
- `get_published_profile(slug)` (anon) — one published profile; the table itself is not readable by visitors, so contact data can't be bulk-harvested. Replaces `src/config/profiles.ts`.
- `resolve_card(token)` (anon) — returns `slug, card_status` for one token; cards cannot be listed. Replaces `src/config/cards.ts`.

## Leads (migrations `20261223000000_leads`, `20261223010000_server_gate`)
- `leads` — name, email and/or phone, company, message, source (`nfc`/`qr`/`link`), the consent sentence and time, status (`new`, `held`, `contacted`, `qualified`, `closed`). Only `status` changes after insert.
- `submit_lead(server_key, slug, …)` — published cards only; same person + same message within 10 min is one lead; held past 60/hour per organization, refused past 600.
- `private.server_keys` — SHA-256 of the app server's key; not reachable through the API.

## Lead webhooks (migrations `20261226000000_webhooks`, `20261226010000_submit_lead_returns_id`)
- `webhooks` — one https URL per organization, its `whsec_` signing secret, enabled, and the last delivery result. Owners and admins manage it; the result columns are written only by the server.
- `webhook_target(server_key, slug)` / `webhook_result(server_key, slug, status, error)` — the app server's lookup and receipt. `submit_lead` returns the new lead id (null for a duplicate) so each lead is sent once.

## Analytics (migration `20261224000000_analytics`)
- `analytics_events` — organization, card, kind, source and the hour. Nothing that identifies a visitor.
- `record_event(server_key, slug, kind, source)` — published cards only, at most 5,000 per card per hour. `analytics_daily(org, since)` — daily counts under the caller's RLS.

## Studio drafts (migration `20261222000000_studio_drafts`)
- `digital_profiles.draft` — `{ theme, content }` saved by Studio and not public until published. `draft` and `content` are each capped at 64 KB (`octet_length` of the JSON text).

## Team invitations (migration `20261221000000_team_invitations`)
- `organization_invitations` — email, role, SHA-256 of the link token (the token itself is never stored), 7-day expiry, one open invitation per (organization, email). Owners/admins read and revoke; nobody inserts or updates directly.
- `create_invitation(org, email, role)` — owner, or admin for non-owner roles; 20 per hour and 50 open per organization; refuses existing members; returns the token once.
- `accept_invitation(token)` — signed-in, non-anonymous caller whose confirmed email matches; single use; an existing member keeps their role.
- `team_members(org)` — members with email addresses, for members of that organization only.

## Next migrations (in order, each with RLS + tests)
1. `media_assets`, `avatar_assets`, `generation_jobs` (+ storage bucket policies by org path prefix)
2. `subscriptions`, `subscription_entitlements`, `usage_records`, `usage_limits`, `webhook_events` (Stripe, idempotent)
3. `contact_profiles`, `leads`, `lead_activities`, `analytics_events`
4. `knowledge_documents`, `knowledge_chunks` (FTS first), `ai_conversations`, `ai_messages`
5. `appointments`, `calendar_integrations`, `crm_integrations`, `notifications`
6. `reseller_accounts`, `reseller_customers`, `custom_domains`
