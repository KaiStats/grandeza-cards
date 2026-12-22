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

## The 20 card features (Kai, 2026-12-18)

Every feature lives **inside the card** (`/p/<slug>`). It is managed from the dashboard, and the contact buttons keep working when that feature is off or down.

| # | Feature | Priority | Status | Where it lands |
|---|---|---|---|---|
| 1 | Cinematic hologram reveal | High | ✅ Particles build the figure, then hand over to the film-graded photo (2D canvas) | Phase 1 |
| 2 | Natural idle animation | High | ✅ Breathing and blinking loop; phones that can't render it at frame rate keep the still | Phase 1 |
| 3 | Interactive AI avatar | High | ❌ Text concierge first: Claude answers only from approved knowledge and can only take allowed actions, with a disclosure shown | Phase 3 |
| 4 | Voice conversation | High | ❌ The visitor taps to talk (the microphone is never opened automatically) | Phase 5 |
| 5 | Digital twin voice | High | ❌ Needs Kai's recording and a signed consent record (`consent_records.kind = 'voice_clone'` exists) | Phase 5 |
| 6 | Multilingual greetings | High | 🟡 EN/ES interface done. A pre-recorded greeting of about 10 s, played only when the visitor taps, is separate from real-time lip-sync (which is far costlier) | Phase 5 |
| 7 | Instant appointment booking | High | 🟡 Book opens grandeza.io (Maya). Booking inside the card through Google Calendar, without double-booking on retries | Phase 4 |
| 8 | Two-way contact exchange | High | ✅ Built 2026-12-21: “Share your details” on the card (name, email or phone, optional company and message, explicit consent the database words itself). Lands in `/dashboard/leads` with status, erase and CSV export. Writes only through our server (server key); floods are held, not refused. Turnstile still to add | Phase 2 |
| 9 | Smart lead qualification | High | 🟡 Rules built 2026-12-21: each lead gets Hot/Warm/Cold with the reasons shown (met in person, full details, company, a real message, asks about a listed service, timing or price words in EN/ES). Inbox sorts hottest first; CSV includes it. Concierge-conversation scoring comes with #3 | Phase 4 |
| 10 | Live business information | High | ✅ Services with optional prices, weekly hours with an open-now label in the business's time zone, all edited in Card Studio | Phase 2 |
| 11 | Digital portfolio | High | ❌ Media table and storage, with files kept in each organization's own folder | Phase 2 |
| 12 | CRM integration | High | 🟡 Lead inbox, CSV export and a signed lead webhook (HubSpot workflows, Make, Zapier) in `/dashboard/settings`. Forwarding starts once Kai approves migration `20261226010000` (replaces `submit_lead`) | Phase 4 |
| 13 | Analytics dashboard | High | ✅ Built 2026-12-21: opens split by NFC tap, QR scan and link, plus saves, calls, texts, emails, website, booking, socials, copied links and leads. Cookieless, no IP or visitor id, hour precision, Global Privacy Control respected. `/dashboard/analytics` for every member | Phase 4 |
| 14 | 3D product showcase | Medium | ❌ Needs GLB product models; loaded only when the visitor opens it | Phase 6 |
| 15 | AR placement | Medium | ❌ iOS Quick Look and Android Scene Viewer, supported assets only | Phase 6 |
| 16 | Gyroscope parallax | Medium | ✅ Built 2026-12-21 (`hologram/tilt.ts`). Tilt shifts the layers by depth; Android starts at once, iOS asks on the first tap of the hologram, desktop follows the mouse; off under reduced motion. Not yet tried on a real phone | Done; needs device check |
| 17 | Apple/Google Wallet | Medium | ❌ Apple needs a Developer account and a pass-signing certificate; Google needs an issuer account | Phase 5 |
| 18 | Dynamic promotions | Medium | ✅ Built 2026-12-21: one offer per card (headline, details, optional button) set in Studio with start/end days in the business's time zone; it appears and disappears by itself, and button clicks are counted. Not yet seen with a real offer on a card | Phase 4 |
| 19 | AI follow-up | Medium | ❌ Only to visitors who consented, sent through Resend (grandeza.io is verified) | Phase 4 |
| 20 | Team management | High | ✅ Built 2026-12-21: email-link sign-in (Supabase Auth), `/dashboard/team` (members, roles, remove/leave, pending invitations), invitation links accepted at `/invite/<token>` by the invited, confirmed address. Invitations are copied and sent by the owner; no email service yet. Not yet tried signed in end to end | Phase 2 · needs Kai's sign-in |

## Quality standards (acceptance criteria for every phase)

| Requirement | Target | Status, measured 2026-12-18 |
|---|---|---|
| Mobile LCP | < 2.5 s at p75 | ✅ Lab: 1.8 s with throttling actually applied (slow 4G, CPU slowed 4×); Lighthouse's simulated estimate is 2.6 s. The p75 field figure needs a deploy (Vercel Speed Insights) |
| Animation | 60 FPS on capable devices | 🟡 Building the glow is now one blur pass instead of one per edge cell. Idle video frames must render in under 10 ms, or the device keeps the still image. Long main-thread tasks fell from 14 s to 0.4–2 s. A real iPhone/Android test is still needed |
| Mobile compatibility | iOS Safari, Android Chrome | 🟡 Tested in simulated and headless browsers only; needs a real-device test |
| Accessibility | WCAG 2.2 AA | 🟡 Lighthouse accessibility 100, and all themes pass the AA contrast test. A full manual audit is still to do |
| Audio | Plays only when the visitor starts it | ✅ The card has no audio yet. Every future sound starts only on a visitor's tap |
| Video | Optimized, with a static fallback | ✅ 104 KB loop; the still is used for reduced motion, Data Saver, playback failure or slow devices |
| Security | Tenant isolation, API keys on the server | ✅ RLS plus 29 database tests; only the publishable key reaches the browser; two security reviews. Sentry and rate limits are in progress |
| Voice cloning | Explicit, documented authorization | 🟡 The consent table is append-only and server-stamped. Nothing is cloned without a consent record |
| AI answers | Approved knowledge, controlled actions | ❌ Phase 3 design rule: answers come only from approved knowledge, actions are limited to an allowed list, and every answer is disclosed as AI |
| Privacy | Data collected only with consent | 🟡 The schema records consent; contact exchange (#8) will require it |
| Reliability | Contact works if AI fails | ✅ Name, Save Contact and links work without JS, video, canvas or AI (project rule) |
| Motion | Respects reduced motion | ✅ Reduced motion shows a single still frame (unit-tested) |

A phone screen shows a holographic *illusion* built from video, canvas and (later) WebGL, not a free-floating hologram. AR placement and interactive 3D avatars need extra assets and device support.

## Stack check (against Kai's canonical stack)

| Layer | Canonical | In this repo |
|---|---|---|
| Frontend | TypeScript/React, Tailwind, Next.js 14+ | ✅ Next 16.5 App Router (Cache Components), React 19.3, TS, Tailwind 4 (reset only; themes are tokens) |
| Database and auth | Supabase Postgres + RLS, Supabase Auth | ✅ `grandeza-cards` project, RLS on every table · Auth is next in Phase 2 |
| Payments | Stripe with idempotency keys | ⏳ Needs a test-mode sandbox (the account is live-only) |
| Monitoring | Sentry, a hard pre-launch gate | 🟡 Being wired now; switches on once a DSN exists |
| AI | Claude (pin: `claude-sonnet-4-6`), Voyage embeddings | ⏳ Phase 3, behind a server-side provider adapter. Model choice to be confirmed then |
| Voice and media | ElevenLabs, Higgsfield | ✅ Connected; any paid generation needs Kai's approval |
| Hosting | Vercel | ⏳ Not deployed. Hobby doesn't allow commercial use, so Pro is needed before charging customers |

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
| §21–22 Studio + dashboard | 🟡 Card Studio v1 (edit, preview, publish) and Team done; uploads and analytics later |
| §23 Analytics | ❌ Phase 4 |
| §24, §26 Multi-tenant + database | 🟡 core schema + RLS done; auth, app wiring and remaining tables to come |
| §27–28 Stripe, cost controls | ❌ Phase 2 / 4 |
| §29–32 Resellers, card commerce, templates, marketing site | ❌ Phase 6 |
| §33, §36 Security, accessibility | 🟡 headers, CSP, RLS, contrast tests, keyboard/screen-reader labels · Sentry, rate limits, full a11y audit outstanding |
| §35 Performance | 🟡 lab only; no field data until deployed |

