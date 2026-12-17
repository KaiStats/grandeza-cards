# Implementation plan

Each phase ships only when its acceptance criteria pass. Prices, names and timelines are hypotheses.

## Phase 1 — Premium visual foundation ✅ (this branch)
- Theme engine: 6 themes as tokens (`src/config/themes.ts`), contrast-tested
- Hologram Experience Engine: layered stage (environment → beam → plate → canvas → scanlines), 3 s materialize intro, skip for returning visitors, replay, reduced-motion still, static image fallback, pauses when hidden/off-screen
- Public card `/p/[slug]`: works without JS (name, Save Contact, contact links)
- vCard `/p/[slug]/vcard` (server-side, embeds photo) · share QR `/p/[slug]/qr`
- NFC: permanent `/n/[token]` → internal redirect only; printable `/n/[token]/qr`; revocation (410)
- EN/ES interface + profile copy

**Open for Phase 1 sign-off (needs Kai):** phone / email / website / booking link for the card; review the Spanish copy; real-device test on iPhone + Android.

## Phase 2 — SaaS infrastructure
Supabase (orgs, memberships, digital_profiles, physical_cards, RLS on every table) replacing `src/config/*` behind the same `getProfile` / `resolveCard` calls · Supabase Auth · dashboard · Hologram Studio v1 (upload, theme pick, publish) · Stripe subscriptions + server-side entitlements · Sentry · nonce-based CSP once pages render per request · real 404 status for unknown slugs.

## Phase 3 — AI concierge
Claude via server-side provider adapter · tenant-isolated knowledge (Postgres FTS first, pgvector when justified) · typed tools from the spec · consent-gated lead capture · disclosure on every conversation · contact features keep working when AI is down.

## Phase 4 — Business automation
Calendar adapters (Google first) with idempotent booking · lead pipeline · notifications · analytics events (`profile_view`, `nfc_tap`, `qr_scan`, `contact_saved`…) · usage metering + per-tenant cost caps.

## Phase 5+ — Advanced media, commerce, resellers
Higgsfield idle loop + ElevenLabs greeting (paid credits: approval first) · authorized voice clone with consent records · physical card orders · white-label · AR.
