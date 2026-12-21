# Decision log

| # | Decision | Why |
|---|---|---|
| 1 | New repo `~/Grandeza card` instead of editing `hologram-card` | Old card is untracked inside a third-party clone; preserved untouched |
| 2 | Next.js 16 App Router + TypeScript | Spec stack; Phase 2 needs per-tenant routes, API handlers and auth in the same app |
| 3 | 2D canvas, not Three.js/R3F | Halftone point rendering of ~15k dots is cheap in 2D, needs no 100 kB+ 3D runtime, and keeps LCP on the text. Revisit for genuine 3D assets/AR |
| 4 | CSS + SVG for beam/plate, canvas for subject/particles | Separate layers per spec §8; themes recolour without regenerating anything |
| 5 | No GSAP/Motion | Intro is 4 timed phases + CSS transitions; a library adds weight with no gain yet |
| 6 | Profiles/cards in typed config for Phase 1 | Lets pages prerender static now; the call sites (`getProfile`, `resolveCard`) stay when Supabase replaces them |
| 7 | Semantic CSS on tokens, Tailwind kept for reset/utilities | The look is token-driven; long utility strings made the card markup unreadable |
| 8 | CSP allows `'unsafe-inline'` scripts | Static pages can't receive nonces (Next.js docs). Accepted for Phase 1 static pages; nonce CSP planned for Phase 2 |
| 9 | `NEXT_PUBLIC_APP_URL` required for cacheable QR codes | Falling back to the Host header is only safe uncached (`no-store`) |
| 10 | No greeting/voice/idle-video UI yet | No recorded or generated media exists; shipping hidden, untestable paths would be placeholder work |
| 11 | Geist Sans + Geist Mono | One family, two cuts; ships with Next via `next/font`, no external requests |
| 12 | Portrait renders as a film-graded photo; dots hand over to it | Feedback: "cinegraphic, not just holographic". The photo gets a soft matte, per-theme key/fill grade, vignette, rim light, slow push-in and light sweep, all on the existing 2D canvas (no new dependency). Dots build the figure, then fade to a per-theme `texture` level so the hologram identity stays |
| 13 | Unknown `/p/<slug>` gets its 404 from Proxy | With Cache Components the page's `notFound()` runs after a `200` shell is sent (Next docs: loading → Status codes). Proxy checks the slug first and rewrites to the not-found page with status 404 |
| 14 | Idle loop repaints only the photo; outline, dots and rim stay from the still | Kling 3.0 with the portrait as first and last frame gives a seamless loop at the same framing. Re-sampling the mask and rim glow every video frame is too heavy for phones, and breathing/blinking barely moves the silhouette. Loads only after the intro; skipped for reduced motion and Data Saver |
| 15 | Phase 2 schema tested on PGlite, not a Supabase project | The only Supabase project holds another product's live data. PGlite runs real Postgres 17 in-process with Supabase's roles and default grants, so RLS is exercised without Docker or cost. Migrations apply unchanged to a new Supabase project once Kai creates one |
| 16 | Visitors read profiles through `get_published_profile(slug)` only | A public SELECT policy let anyone list every tenant's phone numbers and emails with the anon key (security review H1). One slug at a time matches what `/p/<slug>` needs |
| 17 | Pages call PostgREST with `fetch`, not `@supabase/supabase-js` | Visitors only need two read-only RPCs, so one small `fetch` wrapper covers it without a new dependency. supabase-js comes in with Auth and Studio, which need sessions |
| 18 | Sentry tunnels browser events through our own origin; no replay | `tunnel: true` + `serveTunnelIntegration()` keeps the CSP at `connect-src 'self'` and the tunnel forwards only our own DSN. Card visitors are the public, so `sendDefaultPii` stays false and session replay and feedback are off |
| 19 | Living portrait must earn its frame budget | Repainting the graded video measured 69 ms per frame on a software-rendered canvas. The engine times each video frame and keeps the still once the average is over 10 ms, so slow phones keep a smooth card instead of a stuttering one |
| 20 | Team side uses `@supabase/ssr`; card pages stay on plain `fetch` | Sign-in needs PKCE, cookie sessions and token refresh, which are not worth hand-rolling. The library loads only on `/login`, `/auth/*`, `/dashboard/*` and `/invite/*`; visitors never download it. Every team query runs with the member's JWT, so RLS decides, not the app |
| 21 | Invitations are links the owner sends, not emails we send | Sending mail needs a paid provider and a verified domain (Kai's approval). A one-time link bound to the invited, confirmed email is just as safe, and email delivery can be added later without changing the database |
| 22 | Studio edits a draft column, not a copy of the row | One row per card keeps the slug, card links and RLS unchanged; the live card reads only `content`, so a half-finished edit is never public. Portraits and video stay with Grandeza until uploads exist, which keeps the hologram quality bar |
| 23 | Visitor writes need a server-only key, not a Supabase secret key | The publishable key is public, so any function it can call is public. A random key held only by the app server, checked by hash in the database, closes direct calls without giving the app a key that bypasses RLS |
| 24 | Analytics counts events, not people | Counting without cookies, IPs or visitor ids needs no consent banner and can't leak who visited. The dashboard says so: one person opening twice counts twice |
