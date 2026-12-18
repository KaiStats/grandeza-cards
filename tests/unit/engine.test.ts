import { describe, expect, test } from 'vitest';
import { bustFalloff, cropTo, dotColor, dotMix, featherMask, figureMask, photoAlpha, rimMask, revealAt } from '@/components/hologram/engine';

const rgb = (s: string) => s.match(/\d+/g)!.map(Number);

describe('dotColor', () => {
  test('keeps hue and lifts dark colours so they glow', () => {
    const [r, g, b] = rgb(dotColor(20, 25, 60, [0, 0, 0], 0));
    expect(b > r && b > g).toBe(true);
    expect(b).toBeGreaterThanOrEqual(170);
  });
  test('tint blends toward projector colour and stays quantized in range', () => {
    const pure = rgb(dotColor(200, 40, 40, [94, 255, 196], 0));
    const tinted = rgb(dotColor(200, 40, 40, [94, 255, 196], 0.4));
    expect(tinted[1]).toBeGreaterThan(pure[1]);
    for (const v of [...pure, ...tinted]) expect(v >= 0 && v <= 255 && v % 17 === 0).toBe(true);
  });
});

// 6x5 grey backdrop with a dark 2x3 subject standing on the bottom edge.
function scene() {
  const cols = 6, rows = 5, d = new Uint8ClampedArray(cols * rows * 4);
  for (let i = 0; i < cols * rows; i++) {
    const x = i % cols, y = Math.floor(i / cols);
    const subject = x >= 2 && x <= 3 && y >= 2;
    d.set(subject ? [20, 20, 60, 255] : [200, 200, 200, 255], i * 4);
  }
  return { d, cols, rows };
}

describe('figureMask / rimMask', () => {
  test('separates subject from studio backdrop', () => {
    const { d, cols, rows } = scene();
    const fg = figureMask(d, cols, rows, 34);
    expect([...fg].reduce((a, b) => a + b, 0)).toBe(6);
    expect(fg[0]).toBe(0);
    expect(fg[4 * cols + 2]).toBe(1);
  });
  test('rim marks subject cells beside backdrop, not along the photo crop', () => {
    const cols = 3, rows = 2;
    const fg = Uint8Array.from([0, 1, 1, 1, 1, 1]);
    const rim = rimMask(fg, cols, rows);
    expect([...rim]).toEqual([0, 1, 0, 1, 0, 0]);
  });
});

test('materialize order: feet before head, always inside [0,1]', () => {
  expect(revealAt(0.95, 10)).toBeLessThan(revealAt(0.05, 10));
  for (let i = 0; i < 200; i++) {
    const v = revealAt(i / 200, i);
    expect(v).toBeGreaterThanOrEqual(0);
    expect(v).toBeLessThanOrEqual(1);
  }
});

test('bust falloff keeps the face, fades the cropped shoulders', () => {
  expect(bustFalloff(0.5, 0.3)).toBe(1);
  expect(bustFalloff(0.02, 0.95)).toBe(0);
  expect(bustFalloff(0.2, 0.85)).toBeLessThan(0.5);
});

test('photo resolves only in the second half of materialize', () => {
  expect(photoAlpha(0)).toBe(0);
  expect(photoAlpha(0.5)).toBe(0);
  expect(photoAlpha(0.8)).toBeGreaterThan(0);
  expect(photoAlpha(1)).toBe(1);
});

test('dots hand over to the photo and settle at the theme texture', () => {
  expect(dotMix(0, 0.14)).toBe(1);
  expect(dotMix(400, 0.14)).toBeCloseTo(0.57, 2);
  expect(dotMix(10_000, 0.14)).toBeCloseTo(0.14);
  expect(dotMix(Infinity, 0.3)).toBeCloseTo(0.3);
});

test('feather softens a hard mask edge without moving its interior', () => {
  const a = new Float32Array([0, 0, 1, 1, 1, 0, 0, 1, 1, 1, 0, 0, 1, 1, 1]);
  const f = featherMask(a, 5, 3);
  expect(f[4]).toBe(1);
  expect(f[1]).toBeGreaterThan(0);
  expect(f[2]).toBeLessThan(1);
});

test('crop maps a square clip onto the portrait still framing', () => {
  const [sx, sy, sw, sh] = cropTo(1000, 1000, 900 / 726);
  expect([sx, sy, sh]).toEqual([expect.closeTo(96.67, 2), 0, 1000]);
  expect(sw).toBeCloseTo(806.67, 2);
  const near = (v: number[]) => v.map((n) => expect.closeTo(n, 6));
  expect(cropTo(726, 1200, 900 / 726)).toEqual(near([0, 150, 726, 900]));
  expect(cropTo(726, 900, 900 / 726)).toEqual(near([0, 0, 726, 900]));
});
