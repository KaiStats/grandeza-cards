# Grandeza Cards

Tap a card, a hologram of you materializes, and your contact is one button away.

```bash
npm install
npm run dev          # http://localhost:3000/p/kai
npm test
```

- Live card: `/p/<slug>` — preview any theme with `?theme=obsidian|quantum|platinum|noir|emerald|industrial`
- NFC/QR permanent link: `/n/<token>` · printable QR: `/n/<token>/qr`
- Add a person: `src/config/profiles.ts` · add a physical card: `src/config/cards.ts`

## Programming an NFC card
Write an NTAG213/215 tag with a single **URI record**: `https://<your domain>/n/<token>`. On iPhone use an app like NFC Tools (iOS cannot write tags from the browser); on Android, Chrome's Web NFC or NFC Tools. Lock the tag only after testing. Metal cards need an on-metal NFC inlay.

See `docs/` for the audit, plan and decision log.
