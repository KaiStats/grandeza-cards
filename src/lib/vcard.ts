// vCard 3.0 builder (ported from hologram-card/vcard.js). Pure, unit-tested.
const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/\r\n|\r|\n/g, '\\n').replace(/([,;])/g, '\\$1');

// RFC 2425: lines over 75 octets fold with CRLF + space.
export function fold(line: string): string {
  const out: string[] = [];
  for (let i = 0; i < line.length; i += i === 0 ? 75 : 74) out.push(line.slice(i, i + (i === 0 ? 75 : 74)));
  return out.join('\r\n ');
}

export type VCardInput = {
  firstName: string;
  lastName?: string;
  org?: string;
  title?: string;
  phone?: string;
  email?: string;
  website?: string;
  profileUrl?: string;
  note?: string;
  socials?: { kind: string; url: string }[];
  photoBase64?: string; // JPEG
};

export function buildVCard(c: VCardInput): string {
  const lines = [
    'BEGIN:VCARD',
    'VERSION:3.0',
    `N:${esc(c.lastName ?? '')};${esc(c.firstName)};;;`,
    `FN:${esc([c.firstName, c.lastName].filter(Boolean).join(' '))}`,
    c.org && `ORG:${esc(c.org)}`,
    c.title && `TITLE:${esc(c.title)}`,
    c.phone && `TEL;TYPE=CELL:${esc(c.phone)}`,
    c.email && `EMAIL;TYPE=INTERNET:${esc(c.email)}`,
    c.website && `URL:${esc(c.website)}`,
    c.profileUrl && `URL;TYPE=CARD:${esc(c.profileUrl)}`,
    ...(c.socials ?? []).filter((s) => s.url).map((s) => `X-SOCIALPROFILE;TYPE=${s.kind}:${esc(s.url)}`),
    c.note && `NOTE:${esc(c.note)}`,
    c.photoBase64 && `PHOTO;ENCODING=b;TYPE=JPEG:${c.photoBase64}`,
    'END:VCARD',
  ];
  return lines.filter(Boolean).map((l) => fold(l as string)).join('\r\n') + '\r\n';
}
