import { describe, expect, test } from 'vitest';
import { THEMES, THEME_IDS, isThemeId, themeCss } from '@/config/themes';
import { contrastRatio } from '@/lib/contrast';
import { PROFILES } from '@/config/profiles';
import { CARDS } from '@/config/cards';

describe.each(Object.values(THEMES))('theme $name', (t) => {
  test('body text meets WCAG AA (4.5:1) on background and surface', () => {
    for (const fg of [t.colors.text, t.colors.muted]) {
      expect(contrastRatio(fg, t.colors.bg)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(fg, t.colors.surface)).toBeGreaterThanOrEqual(4.5);
    }
  });
  test('primary button label meets AA on the accent', () => {
    expect(contrastRatio(t.colors.onAccent, t.colors.accent)).toBeGreaterThanOrEqual(4.5);
  });
  test('accent stays visible against the background (3:1 non-text)', () => {
    expect(contrastRatio(t.colors.accent, t.colors.bg)).toBeGreaterThanOrEqual(3);
  });
});

test('every theme is emitted as CSS and ids are validated', () => {
  const css = themeCss();
  for (const id of THEME_IDS) expect(css).toContain(`[data-theme="${id}"]`);
  expect(isThemeId('obsidian')).toBe(true);
  expect(isThemeId('"><script>')).toBe(false);
});

test('config integrity: unique slugs/tokens, cards point at real profiles', () => {
  const slugs = PROFILES.map((p) => p.slug);
  expect(new Set(slugs).size).toBe(slugs.length);
  expect(new Set(CARDS.map((c) => c.token)).size).toBe(CARDS.length);
  for (const c of CARDS) expect(slugs).toContain(c.slug);
  for (const p of PROFILES) expect(isThemeId(p.theme)).toBe(true);
});
