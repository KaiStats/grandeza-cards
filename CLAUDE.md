@AGENTS.md

# Grandeza Cards

Cinematic NFC digital identity cards → multi-tenant SaaS. Plan: `docs/IMPLEMENTATION_PLAN.md`. Why things are the way they are: `docs/DECISION_LOG.md`.

## Rules
- Contact features (name, Save Contact, links) must work with JavaScript, canvas, video or AI unavailable.
- Every colour comes from a theme token in `src/config/themes.ts`; `npm test` enforces WCAG AA on all themes.
- `/n/[token]` only ever redirects to an internal `/p/<slug>` path.
- Never put placeholder contact data in a profile — empty fields hide their button.
- No paid generation (Higgsfield, ElevenLabs) or production deploy without Kai's approval.
- No fabricated testimonials, metrics, logos or verification badges.

## Commands
`npm run dev` · `npm test` · `npm run typecheck` · `npm run build`
