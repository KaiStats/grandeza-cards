// Cinematic theme engine. Every theme is data: the page, the hologram and the
// base plate all read these tokens, so a new theme is one entry here, not a new page.

export type HoloMode = 'color' | 'mono';

export type Theme = {
  id: ThemeId;
  name: string;
  audience: string;
  colors: {
    bg: string;      // environment
    surface: string; // raised panels
    line: string;    // hairlines
    text: string;
    muted: string;
    accent: string;  // primary action + brand accent
    onAccent: string;
    holo: string;    // light projection colour
    rim: string;     // base plate edge light
  };
  hologram: {
    mode: HoloMode; // dot layer: 'color' keeps the subject's real colours, 'mono' one projector colour
    tint: number;   // 0–0.5: how much projector colour bleeds into 'color' mode
    texture: number; // 0–1: how much of the dot projection stays over the photo once it has resolved
  };
  // Film grade for the photographic layer: warm key light from the left, cool fill from the right.
  grade: { key: string; fill: string; strength: number; mono?: boolean };
  grain: number;    // 0–1 film grain strength
};

export const THEME_IDS = ['obsidian', 'quantum', 'platinum', 'noir', 'emerald', 'industrial'] as const;
export type ThemeId = (typeof THEME_IDS)[number];

export const THEMES: Record<ThemeId, Theme> = {
  obsidian: {
    id: 'obsidian',
    name: 'Obsidian Signature',
    audience: 'Executives and luxury brands',
    colors: {
      bg: '#08090B', surface: '#111318', line: '#1F2229', text: '#E7E9ED', muted: '#969BA5',
      accent: '#C9A96E', onAccent: '#0B0A08', holo: '#65D9F3', rim: '#C9A96E',
    },
    hologram: { mode: 'color', tint: 0.16, texture: 0.14 },
    grade: { key: '#F2C98A', fill: '#1E5F73', strength: 0.55 },
    grain: 0.05,
  },
  quantum: {
    id: 'quantum',
    name: 'Quantum Blue',
    audience: 'Technology professionals',
    colors: {
      bg: '#050A14', surface: '#0B1322', line: '#172338', text: '#E6F1FA', muted: '#8EA3B8',
      accent: '#65D9F3', onAccent: '#03121A', holo: '#65D9F3', rim: '#65D9F3',
    },
    hologram: { mode: 'mono', tint: 0, texture: 0.34 },
    grade: { key: '#A8ECFA', fill: '#0B2A55', strength: 0.6 },
    grain: 0.03,
  },
  platinum: {
    id: 'platinum',
    name: 'Platinum Executive',
    audience: 'Realtors, financial and professional services',
    colors: {
      bg: '#0F1012', surface: '#17181B', line: '#26282D', text: '#F2F3F5', muted: '#A3A7AF',
      accent: '#E7E9ED', onAccent: '#0F1012', holo: '#DCE3EC', rim: '#C4C9D1',
    },
    hologram: { mode: 'color', tint: 0.38, texture: 0.1 },
    grade: { key: '#FFFFFF', fill: '#5B6675', strength: 0.45 },
    grain: 0.04,
  },
  noir: {
    id: 'noir',
    name: 'Cinematic Noir',
    audience: 'Entrepreneurs and creatives',
    colors: {
      bg: '#050505', surface: '#0E0E0E', line: '#1F1F1F', text: '#F0F0F0', muted: '#9A9A9A',
      accent: '#F0F0F0', onAccent: '#050505', holo: '#F4F4F4', rim: '#FFFFFF',
    },
    hologram: { mode: 'mono', tint: 0, texture: 0.08 },
    grade: { key: '#FFFFFF', fill: '#000000', strength: 0.6, mono: true },
    grain: 0.12,
  },
  emerald: {
    id: 'emerald',
    name: 'Emerald',
    audience: 'Healthcare and wellness',
    colors: {
      bg: '#04100C', surface: '#0A1914', line: '#16291F', text: '#E4F2EC', muted: '#8FA89C',
      accent: '#4FC79A', onAccent: '#03140D', holo: '#72E6BE', rim: '#4FC79A',
    },
    hologram: { mode: 'color', tint: 0.3, texture: 0.14 },
    grade: { key: '#F0E2C0', fill: '#0F5A44', strength: 0.5 },
    grain: 0.04,
  },
  industrial: {
    id: 'industrial',
    name: 'Industrial',
    audience: 'Automotive and contractors',
    colors: {
      bg: '#0C0D0F', surface: '#141619', line: '#24272C', text: '#ECEDEF', muted: '#9A9EA6',
      accent: '#E39B2D', onAccent: '#140C02', holo: '#A9C7DA', rim: '#E39B2D',
    },
    hologram: { mode: 'color', tint: 0.3, texture: 0.14 },
    grade: { key: '#F2B25C', fill: '#2B3A48', strength: 0.55 },
    grain: 0.07,
  },
};

export const isThemeId = (v: unknown): v is ThemeId => THEME_IDS.includes(v as ThemeId);

// One CSS block for all themes; the page switches with data-theme on <html>.
export function themeCss(): string {
  return Object.values(THEMES)
    .map(({ id, colors: c, grain }) =>
      `[data-theme="${id}"]{--gz-bg:${c.bg};--gz-surface:${c.surface};--gz-line:${c.line};--gz-text:${c.text};` +
      `--gz-muted:${c.muted};--gz-accent:${c.accent};--gz-on-accent:${c.onAccent};--gz-holo:${c.holo};` +
      `--gz-rim:${c.rim};--gz-grain:${grain}}`)
    .join('');
}
