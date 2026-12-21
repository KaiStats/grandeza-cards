import { afterEach, expect, test, vi } from 'vitest';
import { parallaxOffset, screenTilt, startParallax } from '@/components/hologram/tilt';

test('portrait uses gamma for left-right and beta for up-down', () => {
  expect(screenTilt(40, 10, 0)).toEqual({ x: 10, y: 40 });
});

test('landscape swaps the axes so tilt follows the screen, not the device', () => {
  expect(screenTilt(40, 10, 90)).toEqual({ x: 40, y: -10 });
  expect(screenTilt(40, 10, -90)).toEqual({ x: -40, y: 10 });
  expect(screenTilt(40, 10, 270)).toEqual({ x: -40, y: 10 });
  expect(screenTilt(40, 10, 180)).toEqual({ x: -10, y: -40 });
});

test('the resting pose is neutral and offsets are clamped to -1..1', () => {
  const rest = { x: 5, y: 45 };
  expect(parallaxOffset(rest, rest)).toEqual({ x: 0, y: 0 });
  expect(parallaxOffset({ x: 14, y: 36 }, rest)).toEqual({ x: 0.5, y: -0.5 });
  expect(parallaxOffset({ x: 90, y: -90 }, rest)).toEqual({ x: 1, y: -1 });
});

// Minimal window + stage stand-ins; requestAnimationFrame is stepped by hand.
function setup(requestPermission?: () => Promise<'granted' | 'denied'>) {
  const win: Record<string, ((e: unknown) => void)[]> = {};
  const el: Record<string, ((e: unknown) => void)[]> = {};
  const vars: Record<string, string> = {};
  let queued: ((t: number) => void) | null = null;
  vi.stubGlobal('addEventListener', (t: string, f: (e: unknown) => void) => { (win[t] ??= []).push(f); });
  vi.stubGlobal('removeEventListener', (t: string, f: (e: unknown) => void) => { win[t] = (win[t] ?? []).filter((g) => g !== f); });
  vi.stubGlobal('requestAnimationFrame', (f: (t: number) => void) => { queued = f; return 1; });
  vi.stubGlobal('cancelAnimationFrame', () => { queued = null; });
  vi.stubGlobal('screen', { orientation: { angle: 0 } });
  vi.stubGlobal('DeviceOrientationEvent', requestPermission ? { requestPermission } : {});
  const stage = {
    style: { setProperty: (k: string, v: string) => { vars[k] = v; }, removeProperty: (k: string) => { delete vars[k]; } },
    addEventListener: (t: string, f: (e: unknown) => void) => { (el[t] ??= []).push(f); },
    removeEventListener: (t: string, f: (e: unknown) => void) => { el[t] = (el[t] ?? []).filter((g) => g !== f); },
  } as unknown as HTMLElement;
  const settle = () => { for (let t = 0; queued && t < 5000; t += 16.7) { const f = queued; queued = null; f(t); } };
  const tilt = (beta: number, gamma: number) => (win.deviceorientation ?? []).forEach((f) => f({ beta, gamma }));
  return { stage, vars, el, win, settle, tilt };
}

afterEach(() => { vi.unstubAllGlobals(); });

test('tilting the phone moves the layers and cleanup clears them', () => {
  const s = setup();
  const stop = startParallax(s.stage);
  s.tilt(45, 0); // the first reading is the resting pose
  s.tilt(45, 9);
  s.settle();
  expect(Number(s.vars['--tilt-x'])).toBeCloseTo(0.5, 1);
  stop();
  expect(s.vars['--tilt-x']).toBeUndefined();
  expect(s.win.deviceorientation).toEqual([]);
});

test('iOS gets no orientation until a tap grants motion access', async () => {
  const ask = vi.fn(async () => 'granted' as const);
  const s = setup(ask);
  startParallax(s.stage);
  expect(s.win.deviceorientation).toBeUndefined();
  s.el.touchend.forEach((f) => f({}));
  await Promise.resolve();
  expect(ask).toHaveBeenCalledOnce();
  expect(s.win.deviceorientation).toHaveLength(1);
});
