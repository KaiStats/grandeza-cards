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

## Phase 2 — SaaS infrastructure (in progress)
- ✅ Tenancy schema with RLS: organizations, memberships, profiles, cards, consent, audit (`supabase/migrations/`, 29 DB tests, see DATABASE_SCHEMA / SECURITY_MODEL), live in Supabase project `grandeza-cards` since 2026-12-18
- ✅ Card pages, vCard, QR and `/n/<token>` read from Supabase through the two public RPCs, with every stored profile validated before rendering. The app falls back to `src/config` when the Supabase env isn't set. Kai's profile and printed card are seeded
- ⏳ Needs Kai: a Stripe **test-mode** sandbox; a Sentry project
Supabase (orgs, memberships, digital_profiles, physical_cards, RLS on every table) replacing `src/config/*` behind the same `getProfile` / `resolveCard` calls · Supabase Auth · dashboard · Hologram Studio v1 (upload, theme pick, publish) · Stripe subscriptions + server-side entitlements · Sentry · error reporting from the error screens · nonce-based CSP once pages render per request.

## Phase 3 — AI concierge
Claude via server-side provider adapter · tenant-isolated knowledge (Postgres FTS first, pgvector when justified) · typed tools from the spec · consent-gated lead capture · disclosure on every conversation · contact features keep working when AI is down.

## Phase 4 — Business automation
Calendar adapters (Google first) with idempotent booking · lead pipeline · notifications · analytics events (`profile_view`, `nfc_tap`, `qr_scan`, `contact_saved`…) · usage metering + per-tenant cost caps.

## Phase 5+ — Advanced media, commerce, resellers
ElevenLabs greeting (paid credits: approval first) · authorized voice clone with consent records · physical card orders · white-label · AR.

## Where we are against the HOLO PRESENCE spec (2026-12-18)

| Spec area | Status |
|---|---|
| §3 Discovery docs | 7 of 11: audit, plan, decisions, integration inventory, database schema, security model (+ this table). Still to write: product requirements, system architecture, design system, testing strategy, cost model |
| §6–7 Design system + 6 themes | ✅ tokens + WCAG test · Theme 7 (custom brand) needs the dashboard |
| §8–9 Hologram engine + 3 s intro | ✅ 2D canvas engine, intro, replay, reduced motion, static/no-JS fallback · WebGL/Three.js not adopted (no measured need yet) · greeting/listening/speaking states wait for audio |
| §10–11 Avatar generation | ✅ Kai's idle loop by hand · automated pipeline (upload → preview → approve → publish) is Phase 5 |
| §12 Voice | ❌ no greeting yet (ElevenLabs free tier covers it; needs Kai's voice + consent) |
| §13 AI concierge | ❌ Phase 3 |
| §14–16 Public page, NFC/QR, vCard | ✅ built and tested in a simulated browser · ❌ two-way contact exchange · ❌ real-device test |
| §17–18 Leads, booking | ❌ Phase 4 (Book links to grandeza.io / Maya today) |
| §19 EN/ES | ✅ interface · Spanish copy awaits Kai's review |
| §21–22 Studio + dashboard | ❌ Phase 2 |
| §23 Analytics | ❌ Phase 4 |
| §24, §26 Multi-tenant + database | 🟡 core schema + RLS done; auth, app wiring and remaining tables to come |
| §27–28 Stripe, cost controls | ❌ Phase 2 / 4 |
| §29–32 Resellers, card commerce, templates, marketing site | ❌ Phase 6 |
| §33, §36 Security, accessibility | 🟡 headers, CSP, RLS, contrast tests, keyboard/screen-reader labels · Sentry, rate limits, full a11y audit outstanding |
| §35 Performance | 🟡 lab only; no field data until deployed |

