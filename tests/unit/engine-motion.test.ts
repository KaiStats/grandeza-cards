import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createHologram } from '@/components/hologram/engine';

// Minimal 2D canvas stand-in: every method is a no-op that counts calls.
function fakeCanvas(calls: Record<string, number>) {
  const ctx = new Proxy({} as Record<string, unknown>, {
    get(t, k: string) {
      if (k in t) return t[k];
      if (k === 'getImageData' || k === 'createImageData') return (_x: number, _y: number, w = 1, h = 1) => ({ data: new Uint8ClampedArray(w * h * 4) });
      if (k.startsWith('create')) return () => ({ addColorStop() {} });
      return () => { calls[k] = (calls[k] ?? 0) + 1; };
    },
    set(t, k: string, v) { t[k] = v; return true; },
  });
  return { width: 0, height: 0, clientWidth: 375, clientHeight: 500, getContext: () => ctx };
}

let calls: Record<string, number>;
let raf: ReturnType<typeof vi.fn>;

beforeEach(() => {
  calls = {};
  raf = vi.fn(() => 1);
  vi.stubGlobal('document', { createElement: () => fakeCanvas({}), addEventListener() {}, removeEventListener() {}, visibilityState: 'visible' });
  vi.stubGlobal('window', { devicePixelRatio: 2 });
  vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} });
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  vi.stubGlobal('requestAnimationFrame', raf);
  vi.stubGlobal('cancelAnimationFrame', () => {});
});
afterEach(() => vi.unstubAllGlobals());

const base = { holo: '#7FE7FF', mode: 'color' as const, tint: 0.2 };

test('reduced motion draws single still frames and never starts the animation loop', () => {
  const engine = createHologram(fakeCanvas(calls) as unknown as HTMLCanvasElement, { ...base, reducedMotion: true });
  engine.setPhase('live');
  expect(raf).not.toHaveBeenCalled();
  expect(calls.clearRect).toBeGreaterThan(0); // a frame was drawn
  engine.destroy();
});

test('full motion runs the animation loop', () => {
  const engine = createHologram(fakeCanvas(calls) as unknown as HTMLCanvasElement, { ...base, reducedMotion: false });
  expect(raf).toHaveBeenCalled();
  engine.destroy();
});
