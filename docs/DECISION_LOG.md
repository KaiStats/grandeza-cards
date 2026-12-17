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
