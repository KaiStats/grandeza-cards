// Gyroscope parallax: tilting the phone (or moving the mouse over the stage) shifts the hologram
// layers by depth. Writes --tilt-x/--tilt-y (-1..1) on the stage; CSS turns them into translations.

export type Tilt = { x: number; y: number };

const RANGE_DEG = 18;    // tilt away from the resting pose that gives full parallax
const EASE = 0.12;       // smoothing per 60 Hz frame toward the target, hides sensor jitter
const RECENTER = 0.004;  // the resting pose slowly follows how the phone is held

const clamp = (v: number) => Math.max(-1, Math.min(1, v));

// Device axes → screen axes, so a landscape phone tilts the way the visitor sees it.
export function screenTilt(beta: number, gamma: number, angle: number): Tilt {
  switch (((angle % 360) + 360) % 360) {
    case 90: return { x: beta, y: -gamma };
    case 180: return { x: -gamma, y: -beta };
    case 270: return { x: -beta, y: gamma };
    default: return { x: gamma, y: beta };
  }
}

export const parallaxOffset = (raw: Tilt, rest: Tilt): Tilt => ({
  x: clamp((raw.x - rest.x) / RANGE_DEG),
  y: clamp((raw.y - rest.y) / RANGE_DEG),
});

type OrientationPermission = { requestPermission?: () => Promise<'granted' | 'denied'> };

/** Starts parallax on the stage; returns a cleanup. Call only when motion is allowed. */
export function startParallax(stage: HTMLElement): () => void {
  let target: Tilt = { x: 0, y: 0 };
  let cur: Tilt = { x: 0, y: 0 };
  let rest: Tilt | null = null;
  let frame = 0;
  let last = 0;

  const tick = (now: number) => {
    const k = 1 - (1 - EASE) ** (Math.min(now - (last || now - 16.7), 100) / 16.7); // same feel at 60 or 120 Hz
    last = now;
    cur = { x: cur.x + (target.x - cur.x) * k, y: cur.y + (target.y - cur.y) * k };
    stage.style.setProperty('--tilt-x', cur.x.toFixed(3));
    stage.style.setProperty('--tilt-y', cur.y.toFixed(3));
    const moving = Math.abs(target.x - cur.x) + Math.abs(target.y - cur.y) > 0.002;
    frame = moving ? requestAnimationFrame(tick) : (last = 0); // idle when still: no frame cost
  };
  const aim = (t: Tilt) => {
    target = t;
    if (!frame) frame = requestAnimationFrame(tick);
  };

  const onOrientation = (e: DeviceOrientationEvent) => {
    if (e.beta == null || e.gamma == null) return;
    const raw = screenTilt(e.beta, e.gamma, screen.orientation?.angle ?? 0);
    rest = rest
      ? { x: rest.x + (raw.x - rest.x) * RECENTER, y: rest.y + (raw.y - rest.y) * RECENTER }
      : raw;
    aim(parallaxOffset(raw, rest));
  };
  const onPointer = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') return; // touch drags scroll the page
    const r = stage.getBoundingClientRect();
    aim({ x: clamp(((e.clientX - r.left) / r.width) * 2 - 1), y: clamp(((e.clientY - r.top) / r.height) * 2 - 1) });
  };
  const onLeave = () => aim({ x: 0, y: 0 });

  // iOS only delivers orientation after the visitor allows it, and only from a tap.
  const perm = (globalThis.DeviceOrientationEvent as unknown as OrientationPermission | undefined)?.requestPermission;
  const ask = () => {
    perm!.call(DeviceOrientationEvent)
      .then((s) => { if (s === 'granted') addEventListener('deviceorientation', onOrientation); })
      .catch((err) => console.warn('[hologram] motion access unavailable', err));
  };
  if (typeof perm === 'function') stage.addEventListener('touchend', ask, { once: true });
  else addEventListener('deviceorientation', onOrientation);
  stage.addEventListener('pointermove', onPointer);
  stage.addEventListener('pointerleave', onLeave);

  return () => {
    cancelAnimationFrame(frame);
    removeEventListener('deviceorientation', onOrientation);
    stage.removeEventListener('touchend', ask);
    stage.removeEventListener('pointermove', onPointer);
    stage.removeEventListener('pointerleave', onLeave);
    stage.style.removeProperty('--tilt-x');
    stage.style.removeProperty('--tilt-y');
  };
}
