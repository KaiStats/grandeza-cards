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

describe('hours and prices', () => {
  const week = [['09:00', '17:00'], ['09:00', '17:00'], ['09:00', '17:00'], ['09:00', '17:00'], ['09:00', '15:00'], null, null];
  const valid = { timeZone: 'America/Los_Angeles', week };

  test('accepts a weekly schedule and a written price', () => {
    const p = parseProfile(withContent({ hours: valid, services: [{ name: 'Scan', price: 'Free', body: { en: 'x' } }] }))!;
    expect(p.hours).toEqual(valid);
    expect(p.services[0].price).toBe('Free');
  });

  test('rejects bad time zones, times, ranges and shapes', () => {
    for (const hours of [
      { ...valid, timeZone: 'Mars/Olympus' }, { ...valid, week: week.slice(0, 6) },
      { ...valid, week: [['17:00', '09:00'], ...week.slice(1)] }, { ...valid, week: [['9:00', '17:00'], ...week.slice(1)] },
      { ...valid, week: [['09:00', '24:30'], ...week.slice(1)] }, { ...valid, week: Array(7).fill(null) }, 'always',
    ]) {
      expect(parseProfile(withContent({ hours }))).toBeNull();
    }
    expect(parseProfile(withContent({ services: [{ name: 'x', price: 'p'.repeat(41), body: { en: 'x' } }] }))).toBeNull();
  });
});

describe('studio form', async () => {
  const { fieldsToDraft, normalizePhone, normalizeUrl, profileToFields } = await import('@/lib/studio-form');
  const { validateProfile } = await import('@/lib/profile-schema');

  test('a profile survives the editor unchanged', () => {
    const draft = fieldsToDraft(profileToFields(kai), row.content);
    expect(validateProfile({ slug: kai.slug, ...draft })).toEqual({ profile: kai });
  });

  test('the form cannot change media, slug or hologram tuning', () => {
    const fields = { ...profileToFields(kai), media: '/media/other/portrait.jpg', 'media.portrait': '/media/x/y.jpg', slug: 'admin' };
    const draft = fieldsToDraft(fields, row.content);
    expect(draft.content.media).toEqual(kai.media);
    expect('slug' in draft.content).toBe(false);
  });

  test('friendly input is normalised, everything else is left for the validator', () => {
    expect(normalizePhone('(702) 844-0938')).toBe('+17028440938');
    expect(normalizePhone('1 702 844 0938')).toBe('+17028440938');
    expect(normalizePhone('844-0938')).toBe('8440938');
    expect(normalizeUrl('grandeza.io')).toBe('https://grandeza.io');
    expect(normalizeUrl('http://grandeza.io')).toBe('http://grandeza.io');
    expect(normalizeUrl('javascript:alert(1)')).toBe('javascript:alert(1)');
    const draft = fieldsToDraft({ ...profileToFields(kai), website: 'javascript:alert(1)' }, row.content);
    expect(validateProfile({ slug: 'kai', ...draft })).toEqual({ invalid: 'website' });
  });

  test('hours: blank days are closed, a half-filled day is refused', () => {
    const base = { ...profileToFields(kai), 'hours.on': '1', 'hours.tz': 'America/Los_Angeles', 'hours.0.open': '09:00', 'hours.0.close': '17:00' };
    const ok = validateProfile({ slug: 'kai', ...fieldsToDraft(base, row.content) });
    expect('profile' in ok && ok.profile.hours?.week).toEqual([['09:00', '17:00'], null, null, null, null, null, null]);
    expect(validateProfile({ slug: 'kai', ...fieldsToDraft({ ...base, 'hours.1.open': '10:00' }, row.content) })).toEqual({ invalid: 'hours' });
  });
});

test('hours times must be strings, not arrays that stringify like times', () => {
  const week = [[['09:00'], ['17:00']], null, null, null, null, null, null];
  expect(parseProfile(withContent({ hours: { timeZone: 'UTC', week } }))).toBeNull();
});

describe('promotions', async () => {
  const { promotionActive } = await import('@/lib/promotion');
  const { fieldsToDraft, profileToFields } = await import('@/lib/studio-form');
  const { validateProfile } = await import('@/lib/profile-schema');
  const promo = { title: { en: 'Free scan this week' }, starts: '2026-12-21', ends: '2026-12-27', timeZone: 'America/Los_Angeles',
    cta: { label: { en: 'Book it' }, url: 'https://grandeza.io' } };

  test('a valid offer round-trips through the schema and the editor', () => {
    const p = parseProfile(withContent({ promotion: promo }))!;
    expect(p.promotion).toEqual({ ...promo, title: { en: 'Free scan this week', es: 'Free scan this week' }, cta: { label: { en: 'Book it', es: 'Book it' }, url: 'https://grandeza.io' } });
    expect(validateProfile({ slug: p.slug, ...fieldsToDraft(profileToFields(p), row.content) })).toEqual({ profile: p });
  });

  test('refuses impossible or reversed dates, unsafe links and unknown zones', () => {
    for (const bad of [{ starts: '2026-02-30' }, { ends: '2026-13-01' }, { starts: '2026-12-28' }, { timeZone: 'Moon/Base' },
      { cta: { label: { en: 'Go' }, url: 'javascript:alert(1)' } }, { cta: { label: { en: 'Go' } } }, { title: { en: 'x'.repeat(81) } }]) {
      expect(parseProfile(withContent({ promotion: { ...promo, ...bad } }))).toBeNull();
    }
  });

  test('runs on its start and end days in the business time zone, not UTC', () => {
    const running = parseProfile(withContent({ promotion: promo }))!.promotion!;
    expect(promotionActive(running, new Date('2026-12-21T08:30:00Z'))).toBe(true); // 00:30 Dec 21 in LA
    expect(promotionActive(running, new Date('2026-12-21T07:30:00Z'))).toBe(false); // 23:30 Dec 20 in LA
    expect(promotionActive(running, new Date('2026-12-28T07:59:00Z'))).toBe(true); // 23:59 Dec 27 in LA
    expect(promotionActive(running, new Date('2026-12-28T08:00:00Z'))).toBe(false);
    expect(promotionActive({ title: running.title, timeZone: 'UTC' }, new Date())).toBe(true); // open-ended
  });
});
