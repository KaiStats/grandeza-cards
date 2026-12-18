import { describe, expect, test } from 'vitest';
import { buildVCard, fold } from '@/lib/vcard';

describe('buildVCard', () => {
  test('escapes fields and skips empty ones', () => {
    const v = buildVCard({ firstName: 'Kai', lastName: 'Cogmon', org: 'A, B; C', email: '', socials: [{ kind: 'linkedin', url: 'https://x.y/z' }, { kind: 'x', url: '' }] });
    expect(v).toMatch(/^BEGIN:VCARD\r\nVERSION:3\.0\r\n/);
    expect(v).toMatch(/N:Cogmon;Kai;;;/);
    expect(v).toContain('ORG:A\\, B\\; C');
    expect(v).toMatch(/X-SOCIALPROFILE;TYPE=linkedin:https:\/\/x\.y\/z/);
    expect(v).not.toMatch(/EMAIL|TYPE=x:/);
    expect(v.endsWith('END:VCARD\r\n')).toBe(true);
  });

  test('folds long lines to <=75 chars and unfolds losslessly', () => {
    const photo = 'A'.repeat(500);
    const v = buildVCard({ firstName: 'K', photoBase64: photo });
    for (const l of v.split('\r\n')) expect(l.length).toBeLessThanOrEqual(75);
    expect(v.replace(/\r\n /g, '')).toContain(`PHOTO;ENCODING=b;TYPE=JPEG:${photo}`);
    expect(fold('short')).toBe('short');
  });

  test('newlines in a note cannot inject new vCard properties', () => {
    const v = buildVCard({ firstName: 'K', note: 'hi\nEMAIL:evil@x.y' });
    expect(v).not.toMatch(/\r\nEMAIL:/);
  });

  test('a bare carriage return cannot start a new property either', () => {
    const v = buildVCard({ firstName: 'K', org: 'G\rURL:https://evil.com', note: 'a\r\nTEL:+1' });
    expect(v.split('\r\n').filter((l) => /^(URL|TEL)/.test(l))).toEqual([]);
    expect(v).not.toMatch(/\r(?!\n)/);
  });
});
