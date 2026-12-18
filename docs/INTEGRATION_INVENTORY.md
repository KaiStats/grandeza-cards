# Integration inventory

Checked live on 2026-12-18 through the MCP connectors in Claude Code. "Verified" means a read-only call succeeded; nothing here was billed except the Higgsfield idle loop.

## Connected and verified

| Integration | What we found | Use in Grandeza Cards | Phase | Cost / limits |
|---|---|---|---|---|
| **Higgsfield** | Lite plan, 291.25 credits | Idle loops (done: Kai, 8.75 cr), future customer avatar previews + finals | 1 ✅, 5 | ~7.5–8.75 cr per 5 s Kling 3.0 clip; Seedance 2.0 needs Plus |
| **ElevenLabs** | Free tier, 0 / 10,000 chars used, 3 voice slots | Prerecorded greeting; later authorized voice clone with consent record | 1 (greeting), 5 | Free tier covers a 20 s greeting many times over; cloning a voice needs a paid tier + Kai's recorded consent |
| **Supabase** | `grandeza-cards` (`pszwmdnftwvrcldebhqc`, us-west-1, PG 17, free) created 2026-12-18 with both migrations applied; "KaiStats's Project" (us-west-2) holds BillTap / ON1ON | **Ready.** Grandeza Cards uses only `grandeza-cards`; never the BillTap project. The older "Grandeza" project (`eohvqgbmsuwouhwvpxrh`) is paused to free the slot and sits in an org this connector can't reach | 2 | Free tier: 2 active projects per org; Pro $25/mo when it goes live |
| **Stripe** | One account, C&H CONSULTING LLC, **live mode only** | Subscriptions, setup fees, customer portal, webhooks | 2 | 2.9% + 30¢ per card charge. **Development needs a test-mode sandbox; nothing will touch live mode** |
| **Vercel** | Team `cnh-s-projects` (Hobby) | Hosting. Hobby is non-commercial per Vercel terms → Pro ($20/mo) before charging customers | 1–2 | Deploy only on Kai's go-ahead |
| **Resend** | `grandeza.io` verified, sending enabled | Lead notifications, contact-exchange confirmations, magic links | 2–4 | Free 3,000 emails/mo |
| **Google Calendar** | Kai's primary calendar reachable | Booking adapter (Phase 4). Today Book → grandeza.io (Maya) | 4 | Free |
| **Figma** | Starter team, Full seat, Code Layers on | Design-system file, screen QA, before/after boards | 2 | Starter plan limits |
| **Context7** | Working | Version-correct docs before every library change | all | Free |
| **Cloudflare** | Workers-bindings connector (deprecated by Cloudflare) | Optional: R2 for media if Vercel bandwidth becomes the cost driver | 5+ | R2 has no egress fees |
| **HubSpot · Zapier** | Connected | CRM sync / no-code export of leads | 4 | Depends on plan |
| **Notion** | Connected (Grandeza HQ) | Decision log mirror, not product data | — | — |

## Needs sign-in before use (`/mcp`)
GitHub (plugin), Calendly, Canva, Slack, Linear, Sentry is **not** connected as an MCP. Sentry is a hard pre-launch gate (CLAUDE.md), so a Sentry project + DSN is needed before the first public URL. The SDK is wired into the app (`@sentry/nextjs` 11.28) and stays off until `NEXT_PUBLIC_SENTRY_DSN` is set. Sentry project `grandeza-llc/grandeza-cards` exists (created 2026-12-18); its DSN is in `.env.local` and was verified end to end (a browser error reached Sentry through the tunnel). At deploy: add `NEXT_PUBLIC_SENTRY_DSN` to Vercel, plus `SENTRY_AUTH_TOKEN` (build-only) for readable stack traces, and turn on spike protection, since anyone can post envelopes to the tunnel for our DSN.

## Not connected / failed
`claude-flow` (timed out), Obsidian, Stitch. None are needed.

## Skills that measurably help

| Skill / agent | Used for |
|---|---|
| `higgsfield-generate` | Avatar / idle-loop generation (used) |
| `impeccable`, `design-review`, `emil-design-eng`, `apple-design` | Visual QA of the card and dashboard against the anti-slop rules |
| `security-review`, `security-reviewer` agent | RLS + API review before Phase 2 ships |
| `qa`, `ultraqa`, `web-perf` | Browser QA, Core Web Vitals |
| `claude-api` + Claude Platform docs | Concierge (Phase 3) — model ids, tool use, caching |
| `stripe:stripe-best-practices` | Subscriptions + webhooks |
| `vercel:deploy` | Preview deploy when approved |

## Unnecessary for this product
QuickBooks, Shopify (until physical-card commerce), Indeed, Semrush, Metricool, Viewmax, Blender, Apify.
