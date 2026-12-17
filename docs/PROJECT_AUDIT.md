# Phase 0 — Project audit (2026-12-17)

## What existed
`~/billtap/ECC/hologram-card` — a ~550-line static vanilla-JS card:

| File | What it did | Status |
|---|---|---|
| `hologram.js` | Canvas particle hologram: samples a portrait, flood-fills the studio backdrop away, draws true-colour halftone dots, dust, scan sweep | **Working.** Ported to `src/components/hologram/engine.ts` and extended |
| `vcard.js` | vCard 3.0 builder with escaping + RFC 2425 folding, unit-tested | **Working.** Ported to `src/lib/vcard.ts` |
| `app.js` | Wiring: portrait → hologram, optional idle video, voice button with audio-reactive glow, client-side vCard blob | Voice/video paths were never live (no media files besides `portrait.jpg`) |
| `config.js` | Single hard-coded contact (phone/email/website empty) | Replaced by `src/config/profiles.ts` |
| `vercel.json` | Strict CSP + security headers | Carried into `next.config.ts` |
| `media/portrait.jpg` | 726×900 studio portrait | Copied to `public/media/kai/` |

## Risks found
- The folder is **untracked inside a third-party clone** (ECC). Nothing in it is under version control. Left untouched; Grandeza Cards is its own repo.
- Single-tenant by construction (one `config.js`) — no route per person, no card tokens, so a reprinted card would be needed for any change of destination.
- Spinning dashed rings, bobbing neon icons, pulsing gold button: the "cheap animation" patterns the spec prohibits.
- vCard was generated client-side only — "Save contact" did nothing without JavaScript.

## Environment
Node 24.16 · npm 11.13 · Next.js 16.5.3 (Cache Components on) · React 19.3 · Tailwind 4.3.
Connected integrations relevant later: Supabase, Stripe, Vercel, Cloudflare, ElevenLabs, Higgsfield, Figma, Google Calendar (all via MCP; none used or billed in Phase 1).

## Verified in Phase 1
- `npm test` — 33 unit tests (vCard, card resolver, WCAG contrast for all 6 themes, hologram math).
- `npm run build` — clean; `/p/kai` prerendered static.
- Browser (simulated, Chromium): 375×812 and 1440×900, EN/ES, Obsidian + Noir themes, intro sequence frames, no console errors.
- HTTP: vCard download with photo, NFC 307 → `/p/kai?src=nfc`, malformed/unknown tokens 404, QR SVGs, security headers.

**Not verified:** physical iPhone/Android (contact save, NFC tap), reduced-motion rendering, real-user performance (no field data yet).
