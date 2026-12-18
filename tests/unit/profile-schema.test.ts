import { describe, expect, test } from 'vitest';
import { getProfile } from '@/config/profiles';
import { parseProfile, toRow } from '@/lib/profile-schema';

const kai = getProfile('kai')!;
const row = toRow(kai);
const withContent = (patch: Record<string, unknown>) => ({ ...row, content: { ...row.content, ...patch } });
const withContact = (patch: Record<string, unknown>) => withContent({ contact: { ...kai.contact, ...patch } });

describe('parseProfile', () => {
  test('round-trips the in-repo profile exactly', () => {
    expect(parseProfile(row)).toEqual(kai);
  });

  test('rejects rows that are not objects or have a bad slug or theme', () => {
    for (const bad of [null, 'kai', [], { ...row, slug: '../admin' }, { ...row, slug: 'Kai' }, { ...row, theme: 'neon' }, { ...row, content: [] }]) {
      expect(parseProfile(bad)).toBeNull();
    }
  });

  test('only https links, no credentials, nothing script-like', () => {
    for (const url of ['javascript:alert(1)', 'JAVASCRIPT:alert(1)', 'data:text/html,x', 'http://grandeza.io',
      'https://user:pw@grandeza.io', '//grandeza.io', 'grandeza.io', `https://grandeza.io/${'a'.repeat(2100)}`]) {
      expect(parseProfile(withContact({ website: url }))).toBeNull();
      expect(parseProfile(withContact({ bookingUrl: url }))).toBeNull();
      expect(parseProfile(withContent({ socials: [{ kind: 'linkedin', url }] }))).toBeNull();
    }
  });

  test('phone, sms and email must be well-formed', () => {
    for (const phone of ['702-844-0938', '+1 702 844 0938', '+0123456789', 'tel:+17028440938']) {
      expect(parseProfile(withContact({ phone }))).toBeNull();
      expect(parseProfile(withContact({ sms: phone }))).toBeNull();
    }
    for (const email of ['kai', 'kai@', 'kai@grandeza.io?cc=x@y.z', 'a b@grandeza.io', `${'a'.repeat(250)}@grandeza.io`]) {
      expect(parseProfile(withContact({ email }))).toBeNull();
    }
  });

  test('empty contact fields stay empty (their buttons hide)', () => {
    const p = parseProfile(withContent({ contact: { email: 'kai@grandeza.io' } }));
    expect(p?.contact).toEqual({ email: 'kai@grandeza.io' });
  });

  test('media must be our own files under /media, never a path that climbs out', () => {
    for (const portrait of ['https://evil.com/a.jpg', '/media/../../.env', '/media/kai/../../x.jpg', '/etc/passwd',
      '/media/kai/portrait.svg', '//evil.com/media/a/b.jpg', '/media/kai/portrait.jpg?x=1']) {
      expect(parseProfile(withContent({ media: { ...kai.media, portrait } }))).toBeNull();
    }
    expect(parseProfile(withContent({ media: { ...kai.media, vcardPhoto: '/media/kai/avatar.png' } }))).toBeNull();
    expect(parseProfile(withContent({ media: { ...kai.media, idleVideo: '/media/kai/idle.jpg' } }))).toBeNull();
  });

  test('text has length limits and no control characters', () => {
    expect(parseProfile(withContent({ firstName: '' }))).toBeNull();
    expect(parseProfile(withContent({ firstName: 'K'.repeat(81) }))).toBeNull();
    expect(parseProfile(withContent({ org: 'Grandeza\r\nURL:https://evil.com' }))).toBeNull();
    expect(parseProfile(withContent({ title: { en: 'Founder', es: 'Fundador\u0000' } }))).toBeNull();
    expect(parseProfile(withContent({ services: Array(13).fill(kai.services[0]) }))).toBeNull();
    for (const sneaky of ['K\u0085ai', 'Kai\u202e', 'K\u2066ai', 'Kai\u200f']) { // NEL, bidi overrides
      expect(parseProfile(withContent({ firstName: sneaky }))).toBeNull();
    }
  });

  test('a profile can only use media from its own folder', () => {
    expect(parseProfile({ ...row, slug: 'eve' })).toBeNull(); // still points at /media/kai/
    expect(parseProfile(withContent({ media: { ...kai.media, vcardPhoto: '/media/eve/avatar.jpg' } }))).toBeNull();
  });

  test('unknown fields are dropped, not passed through', () => {
    const p = parseProfile(withContent({ __proto__: { admin: true }, dangerouslySetInnerHTML: { __html: 'x' } }));
    expect(p).toEqual(kai);
    expect(Object.keys(p!)).not.toContain('dangerouslySetInnerHTML');
  });

  test('hologram tolerance stays in range', () => {
    expect(parseProfile(withContent({ hologram: { bgTolerance: 34 } }))?.hologram).toEqual({ bgTolerance: 34 });
    expect(parseProfile(withContent({ hologram: { bgTolerance: 1e9 } }))).toBeNull();
  });
});
