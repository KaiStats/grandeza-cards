# Implementation plan

Each phase ships only when its acceptance criteria pass. Prices, names and timelines are hypotheses.

## Phase 1 — Premium visual foundation ✅ (this branch)
- Theme engine: 6 themes as tokens (`src/config/themes.ts`), contrast-tested
- Hologram Experience Engine: layered stage (environment → beam → plate → canvas → scanlines), 3 s materialize intro, skip for returning visitors, replay, reduced-motion still, static image fallback, pauses when hidden/off-screen
- Public card `/p/[slug]`: works without JS (name, Save Contact, contact links)
- vCard `/p/[slug]/vcard` (server-side, embeds photo) · share QR `/p/[slug]/qr`
- NFC: permanent `/n/[token]` → internal redirect only; printable `/n/[token]/qr`; revocation (410)
- EN/ES interface + profile copy
- Cinematic portrait: film-graded photo resolves through the dot projection (per-theme grade + texture)
- Real `404` for unknown cards (checked in `src/proxy.ts` before streaming) · branded not-found, error and global-error screens
- No-JS: portrait + lit plate via `<noscript>` / `@media (scripting: none)`; reduced motion = single still frame (unit-tested)
- Contact: phone, email, website; Book opens grandeza.io (Maya takes bookings)
- Living portrait: 5 s silent seamless idle loop (Higgsfield · Kling 3.0, start = end frame, 104 KB) takes over from the still after the intro; reduced motion / Data Saver keep the still

**Open for Phase 1 sign-off (needs Kai):** review the Spanish copy; real-device test on iPhone + Android; production URL for `NEXT_PUBLIC_APP_URL`.

## Phase 2 — SaaS infrastructure
Supabase (orgs, memberships, digital_profiles, physical_cards, RLS on every table) replacing `src/config/*` behind the same `getProfile` / `resolveCard` calls · Supabase Auth · dashboard · Hologram Studio v1 (upload, theme pick, publish) · Stripe subscriptions + server-side entitlements · Sentry · error reporting from the error screens · nonce-based CSP once pages render per request.

## Phase 3 — AI concierge
Claude via server-side provider adapter · tenant-isolated knowledge (Postgres FTS first, pgvector when justified) · typed tools from the spec · consent-gated lead capture · disclosure on every conversation · contact features keep working when AI is down.

## Phase 4 — Business automation
Calendar adapters (Google first) with idempotent booking · lead pipeline · notifications · analytics events (`profile_view`, `nfc_tap`, `qr_scan`, `contact_saved`…) · usage metering + per-tenant cost caps.

## Phase 5+ — Advanced media, commerce, resellers
ElevenLabs greeting (paid credits: approval first) · authorized voice clone with consent records · physical card orders · white-label · AR.
