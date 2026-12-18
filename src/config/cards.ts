// Physical NFC/QR cards. Each card carries an opaque, non-sequential token that
// never changes; where it points is decided here, so a reprint is never needed.
// Mint a token: node -e "console.log(require('crypto').randomBytes(12).toString('base64url'))"

export type CardStatus = 'active' | 'revoked';
export type PhysicalCard = { token: string; slug: string; label: string; status: CardStatus };

export const CARDS: PhysicalCard[] = [
  { token: 'G6CapDnB51CeNkeU', slug: 'kai', label: 'Kai — primary card', status: 'active' },
];

const TOKEN = /^[A-Za-z0-9_-]{16,64}$/;
export const isCardToken = (t: string) => TOKEN.test(t);

export type Resolution =
  | { kind: 'profile'; path: string }
  | { kind: 'revoked' }
  | { kind: 'unknown' };

// Only ever resolves to an internal /p/<slug> path, so a card can't become an open redirect.
export function resolveCard(token: string, cards: PhysicalCard[] = CARDS): Resolution {
  if (!isCardToken(token)) return { kind: 'unknown' };
  const card = cards.find((c) => c.token === token);
  if (!card) return { kind: 'unknown' };
  if (card.status !== 'active') return { kind: 'revoked' };
  return { kind: 'profile', path: `/p/${encodeURIComponent(card.slug)}?src=nfc` };
}
