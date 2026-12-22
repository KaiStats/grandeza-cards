# Security model

## Principles
1. **Postgres decides access.** Every table has RLS. The app never filters by tenant as its only guard.
2. **Tenant integrity is a constraint, not a convention.** Composite foreign keys stop a row from referencing another tenant's row; `organization_id` cannot be changed after insert.
3. **Public surface is minimal.** Anonymous visitors read published profiles and resolve one card token at a time. They cannot list cards, see drafts, or write anything.
4. **History can't be rewritten.** Audit rows come from triggers; consent can only be revoked.
5. **Secrets stay on the server.** Only `NEXT_PUBLIC_APP_URL`, the Supabase URL and the anon/publishable key may be public. The service-role key, Stripe secret, Anthropic and ElevenLabs keys are server-only.

## Role matrix (organization scope)

| | read profiles | edit profiles | issue / revoke cards | manage team | consent | audit log |
|---|---|---|---|---|---|---|
| owner | ✓ | ✓ | ✓ | ✓ (incl. owners) | ✓ | ✓ |
| admin | ✓ | ✓ | ✓ | ✓ (not owners) | ✓ | ✓ |
| designer | ✓ | ✓ | – | – | – | – |
| sales / employee / analyst / billing | ✓ | – | – | – | – | – |
| anonymous | one published profile by slug | – | resolve one token | – | – | – |

Billing rights arrive with the Stripe migration.

## Tested (`npm test` → `tests/db/tenancy.test.ts`, 29 tests)
Cross-tenant read / update / delete / insert, self-joining another org, card → foreign profile, moving rows or memberships between orgs/people, TRUNCATE, anon writes, bulk reads of profiles and cards, internal helpers, anonymous-sign-in squatting, reserved slugs, role limits for designer and analyst, last-owner protection, forged dates, lost-card revival, permanent tokens, consent backdating and rewriting, audit attribution and forgery, client org deletion, evidence surviving server-side deletion.

Mutation checks (each must make tests fail, and does): RLS off on profiles → 5 fail; TRUNCATE revoke removed → 4 fail; consent stamp removed → 1 fails.

## Independent review (2026-12-18)
A separate security-reviewer pass found 0 critical, 1 high (anon bulk read of published profiles), 4 medium (TRUNCATE grant, consent backdating, lost-card revival via token swap, evidence lost on org cascade) and 9 low. All high and medium findings and the lows L1, L2, L3, L4, L5, L6, L7, L8 and L9 (search_path) are fixed and covered by tests. Still to do: invitations that the invitee accepts (instead of admins adding anyone directly), an initplan-friendly `my_org_ids()` helper once tables grow.

Supabase advisors on the live project (2026-12-18): trigger functions were callable as `/rpc` endpoints and three foreign keys lacked indexes; both fixed in `20261218010000_advisor_fixes.sql` and tested. The remaining warnings are the three RPCs that are public on purpose: `get_published_profile`, `resolve_card` (anon) and `create_organization` (signed-in).

## Team management (2026-12-21)
- Sign-in is an emailed one-time link (Supabase Auth, PKCE). Sessions live in cookies refreshed by `src/proxy.ts`; `currentUser()` verifies the JWT with `getClaims()`. Team pages are `private, no-store`; sign-out revokes the session at Supabase, clears the cookie and sends `Clear-Site-Data: "cache"`, and refuses cross-origin posts.
- Joining a team only happens through `accept_invitation()`: nobody, not even an owner, inserts memberships directly. A link works once, for 7 days, for the invited address once confirmed, and only while its inviter still holds a role that may grant it. Only the link's SHA-256 is stored.
- Sign-in emails are capped at 3 per address and 10 per visitor IP per 10 minutes (per server instance). Post-sign-in redirects accept same-site paths only. Links use `NEXT_PUBLIC_APP_URL`, which production must set.
- An independent review found 0 critical, 0 high, 3 medium (removed admin re-entering through their own link, direct member inserts, no sign-in email limit) and 3 low (sign-out failure ignored, admin overwriting an owner invitation, links built from the request Origin). All are fixed and the database ones are tested (`tests/db/tenancy.test.ts`; removing `20261221010000_team_hardening.sql` fails 5 tests).
- Still open: a CAPTCHA on sign-in (Turnstile key needed), a shared rate-limit store, and custom SMTP so sign-in email reaches any address.

## Card Studio (2026-12-21)
- Editors (owner, admin, designer, enforced by RLS) save into `digital_profiles.draft`; visitors only ever read `content` through `get_published_profile`, so drafts are never public. Publish copies the validated draft to `content` and expires the `profile:<slug>` cache tag at once.
- Studio runs every save and publish through `validateProfile` with the row's own slug; media paths and hologram tuning come from the stored document, never the form. The check that matters remains `parseProfile` on read, because a designer can also write through the REST API.
- Publish only applies if the row is unchanged since it was read, so a concurrent save is never silently dropped. Draft and content are capped at 64 KB in the database.
- An independent review found 0 critical, 0 high, 2 medium (a time zone unknown to an old browser could take the card down; discarded text came back on the next save) and 5 low (slug override inside a draft, array-valued hours, character vs byte size check, 60 s proxy miss cache, publish racing a save). All are fixed.

## Contact exchange and analytics (2026-12-21)
- Visitors write only through `submit_lead()` and `record_event()`, and both require `CARD_SERVER_KEY`, which only the app server holds (the database keeps its SHA-256 in `private.server_keys`). The public key alone gets 401. Production must set `CARD_SERVER_KEY` and store its hash; without it the card hides the form and counts nothing.
- The server action checks input, a honeypot and a per-IP limit (IP from the platform's own header). The database words the consent itself from the card's company name and keeps it with the lead; after arrival only `status` can change. Past 60 leads an hour per organization new ones are held for review; past 600 the function refuses, to cap storage.
- Leads: owners, admins and sales read and update status; owners and admins erase (the audit log keeps ids only, so erasure removes the personal data). CSV cells that could run as formulas are prefixed; E.164 phones are left intact.
- Analytics stores kind, source and the hour only: no IP, user agent, cookie or visitor id. The beacon endpoint refuses other origins.
- An independent review found 0 critical, 1 high (anyone with the public key could fill an organization's hourly cap and lock real leads out), 3 medium (consent evidence without a server gate, CSV mangling phones, spoofable IP header) and 3 low (bidi marks through the direct RPC, a second message dropped as a duplicate, a racy cap). All fixed and tested. Still open: Turnstile on the form, and a shared rate-limit store.

## Lead webhooks (2026-12-21)
- Owners and admins set one https URL per organization (port 443, no credentials). Each new lead is POSTed once after the visitor's response, signed `Grandeza-Signature: t=…,v1=HMAC-SHA256(secret, "t.body")`, with the consent exactly as stored. Redirects are reported, never followed; the response body is discarded; 5 s budget.
- The URL is tenant-chosen, so the connection resolves the host itself and refuses unless every address is globally routable (Node `BlockList`, IPv4-mapped IPv6 in any spelling, NAT64, 6to4). Checking at connect time closes DNS rebinding. "Send a test" is limited to 5 a minute per organization.
- An independent review found 1 high (a hex IPv4-mapped address bypassed the guard), 3 medium (DNS rebinding, a single delivery attempt, an unlimited test button) and 3 low (delivery keyed by slug, consent hard-coded, receiver guidance). All fixed except retries: a failed delivery is recorded on the webhook (last status) but not retried yet.
- Forwarding goes live when migration `20261226010000_submit_lead_returns_id` is applied (it replaces functions, so it waits for Kai's approval).

## Rendering stored profiles (`src/lib/profile-schema.ts`, `tests/unit/profile-schema.test.ts`)
Profile `content` is written by tenants, so the app treats it as hostile. Every row is rebuilt field by field before rendering, and any invalid field rejects the whole profile (the page answers 404 and the reason is logged):
- Links must start with `https://`, parse as a URL, carry no credentials and be at most 2048 characters, so `javascript:` and `data:` are rejected.
- Phone and SMS numbers must be E.164. Email addresses cannot contain `? & ; : /`, so `tel:` and `mailto:` links can't carry extra parameters.
- Media must be `/media/<own slug>/<name>.<jpg|png|webp|mp4>`, with no dots in the path. That stops path traversal into `readFile`, and one tenant can't use another's portrait.
- Text has length limits, and control, line-separator and bidi characters are rejected. The vCard builder also escapes CR, LF and CRLF.
- Unknown keys are dropped.

Card taps (`resolve_card`) are never cached, so a revoked card answers 410 on the next tap. Published profiles are cached for at most 5 minutes, the shortest lifetime Next still prerenders. Studio's publish and unpublish actions must call `revalidateTag('profile:<slug>')` to make changes immediate.

The proxy keeps a per-instance cache of at most 1000 slugs for 60 seconds and evicts the oldest entry first. If a lookup fails it lets the request through, and the page runs its own lookup.

The server refuses to start the database layer unless `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` starts with `sb_publishable_`, so a pasted secret key can't reach the browser.

Verified against the live project on 2026-12-18:
- a profile with a `javascript:` website → 404
- a new valid profile → 200, served from the database
- a revoked card → 410
- an anonymous `select` on the tables → permission denied
- `/rpc/write_audit` → not found

The probe rows were deleted afterwards. A second security-reviewer pass found 0 critical and 0 high issues; its 1 medium and 5 low findings are fixed, except a rate limit on `/p/*`, which belongs in Vercel Firewall at deploy time.

## Existing app controls
- `/n/[token]` redirects only to an internal `/p/<slug>`; unknown tokens 404, revoked 410.
- Unknown `/p/<slug>` returns a real 404 from `src/proxy.ts`.
- CSP + security headers in `next.config.ts` (nonce CSP planned once pages render per request).

## Open before any public launch
Sentry DSN (the SDK is wired in: render, request, proxy and rejected-profile errors are reported, with no IP, cookies, bodies or replay sent; browser events go through the SDK's tunnel on our own origin, which forwards only our DSN) · rate limiting and bot protection on contact exchange and concierge · Stripe webhook signature + idempotency · storage policies by org path.
