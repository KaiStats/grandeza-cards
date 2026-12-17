// Hologram Experience Engine — avatar + shader + particle layers on one 2D canvas.
// Samples an <img>/<video> into a grid, drops the studio backdrop, and draws the
// subject as light: halftone dots, Fresnel-style rim glow, chromatic edge split,
// a rising scan band and dust in the projection cone. Ported and extended from
// hologram-card/hologram.js. Pure helpers are exported for unit tests.

import { hexToRgb } from '@/lib/contrast';
import type { HoloMode } from '@/config/themes';

type Rgb = [number, number, number];
const SATURATION = 1.4; // lifting dark colours washes them out; push hue back
const q = (v: number) => Math.round(Math.min(255, v) / 17) * 17; // 16 levels/channel keeps fillStyle swaps cheap

// True-colour dot: keep the hue, lift it so dark navy/skin still glows, blend a little projector tint.
export function dotColor(r: number, g: number, b: number, tint: Rgb, mix: number): string {
  const k = Math.min(3.2, 235 / Math.max(r, g, b, 1));
  const mean = ((r + g + b) * k) / 3;
  const ch = (c: number, t: number) => Math.max(0, mean + (c * k - mean) * SATURATION) * (1 - mix) + t * mix;
  return `rgb(${q(ch(r, tint[0]))},${q(ch(g, tint[1]))},${q(ch(b, tint[2]))})`;
}

const dist = (d: ArrayLike<number>, i: number, j: number) =>
  Math.hypot(d[i * 4] - d[j * 4], d[i * 4 + 1] - d[j * 4 + 1], d[i * 4 + 2] - d[j * 4 + 2]);

// Backdrop = everything flood-filled from the top and side edges through small colour
// steps, which follows studio gradients but stops at the hard edge of hair/clothes.
// Returns 1 for subject cells.
export function figureMask(d: ArrayLike<number>, cols: number, rows: number, tol: number): Uint8Array {
  const n = cols * rows;
  const bg = new Uint8Array(n);
  const corner = cols - 1;
  const stack: number[] = [];
  const seed = (i: number) => {
    if (!bg[i] && (dist(d, i, 0) < tol * 1.6 || dist(d, i, corner) < tol * 1.6)) { bg[i] = 1; stack.push(i); }
  };
  for (let x = 0; x < cols; x++) seed(x);
  for (let y = 0; y < rows; y++) { seed(y * cols); seed(y * cols + cols - 1); }
  const step = tol * 0.4;
  while (stack.length) {
    const i = stack.pop()!;
    const x = i % cols;
    for (const j of [x > 0 ? i - 1 : -1, x < cols - 1 ? i + 1 : -1, i - cols, i + cols]) {
      if (j >= 0 && j < n && !bg[j] && dist(d, i, j) < step) { bg[j] = 1; stack.push(j); }
    }
  }
  return bg.map((v) => 1 - v);
}

// Subject cells touching backdrop. Frame edges don't count: a bust cropped by the
// photo border shouldn't glow along the crop.
export function rimMask(fg: Uint8Array, cols: number, rows: number): Uint8Array {
  const rim = new Uint8Array(fg.length);
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const i = y * cols + x;
      if (!fg[i]) continue;
      rim[i] = Number(
        (x > 0 && !fg[i - 1]) || (x < cols - 1 && !fg[i + 1]) ||
        (y > 0 && !fg[i - cols]) || (y < rows - 1 && !fg[i + cols]),
      );
    }
  }
  return rim;
}

const smoothstep = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

// Projected-bust falloff: shoulders and lower corners fade into the light instead of
// ending on the photo's hard crop. 1 = fully lit, 0 = gone.
export const bustFalloff = (x: number, y: number) =>
  1 - smoothstep(0.78, 1.02, Math.hypot((x - 0.5) / 0.5, (y - 0.42) / 0.62));

// Stable per-cell noise so the materialize order doesn't reshuffle between video frames.
export const cellNoise = (i: number) => {
  const s = Math.sin(i * 12.9898) * 43758.5453;
  return s - Math.floor(s);
};

// Bottom rows assemble first, the head last, with jitter so it reads as light, not a wipe.
export const revealAt = (y: number, i: number) => (1 - y) * 0.78 + cellNoise(i) * 0.22;

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const easeOut = (v: number) => 1 - (1 - v) ** 3;

export type EnginePhase = 'dark' | 'beam' | 'materialize' | 'live';

export type EngineOptions = {
  holo: string;
  mode: HoloMode;
  tint: number;
  reducedMotion: boolean;
  density?: number;     // max dot columns across the source
  dotSize?: number;     // css px
  height?: number;      // figure height as a fraction of the canvas
  floor?: number;       // base plate line, fraction from the top
  bgTolerance?: number; // backdrop sensitivity
  dust?: number;
};

const STRIDE = 5; // x, y, brightness, rim, revealAt

export function createHologram(canvas: HTMLCanvasElement, initial: EngineOptions) {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas unavailable');
  const sampler = document.createElement('canvas');
  const sctx = sampler.getContext('2d', { willReadFrequently: true });
  if (!sctx) throw new Error('2D canvas unavailable');

  // Drop undefined keys so an omitted prop can't erase a default.
  const given = Object.fromEntries(Object.entries(initial).filter(([, v]) => v !== undefined));
  let opts = { density: 150, dotSize: 1.35, height: 0.74, floor: 0.885, bgTolerance: 34, dust: 46, ...given } as Required<EngineOptions>;
  let source: HTMLImageElement | HTMLVideoElement | null = null;
  let groups: [string, Float32Array][] = [];
  let rims = new Float32Array(0);
  let aspect = 1;
  let gridCols = 1;
  let lastStamp = -1;
  let level = 0;
  let dpr = 1;
  let cssW = 0;
  let phase: EnginePhase = 'dark';
  let matStart = 0;
  let matDur = 1000;
  let raf = 0;
  let prev = 0;
  let visible = true;
  let inView = true;
  const dust = Array.from({ length: opts.dust }, (_, i) => ({
    x: cellNoise(i + 7) * 2 - 1, y: cellNoise(i + 91), v: 0.04 + cellNoise(i + 13) * 0.1,
  }));

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    cssW = canvas.clientWidth;
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(canvas.clientHeight * dpr);
    if (source && !('videoWidth' in source)) sample(source);
    if (opts.reducedMotion) draw(performance.now());
  }

  function columns() {
    const weak = (navigator.hardwareConcurrency || 8) <= 4;
    const byWidth = Math.max(90, cssW / 2.3);
    return Math.round(Math.min(opts.density, byWidth) * (weak ? 0.8 : 1));
  }

  function sample(el: HTMLImageElement | HTMLVideoElement) {
    const w = 'videoWidth' in el ? el.videoWidth : el.naturalWidth;
    const h = 'videoHeight' in el ? el.videoHeight : el.naturalHeight;
    if (!w || !h) return;
    const cols = columns();
    const rows = Math.round((cols * h) / w);
    sampler.width = cols;
    sampler.height = rows;
    aspect = rows / cols;
    gridCols = cols;
    sctx!.drawImage(el, 0, 0, cols, rows);
    const d = sctx!.getImageData(0, 0, cols, rows).data;
    const fg = figureMask(d, cols, rows, opts.bgTolerance);
    const rim = rimMask(fg, cols, rows);
    const n = cols * rows;
    const lum = new Float32Array(n);
    let lo = 255;
    let hi = 0;
    for (let i = 0; i < n; i++) {
      lum[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
      if (fg[i]) { lo = Math.min(lo, lum[i]); hi = Math.max(hi, lum[i]); }
    }
    const span = Math.max(hi - lo, 1);
    const tint = hexToRgb(opts.holo);
    const next = new Map<string, number[]>();
    const rimPts: number[] = [];
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const i = y * cols + x;
        if (!fg[i]) continue;
        const edge = x + 1 < cols && y + 1 < rows
          ? (Math.abs(lum[i] - lum[i + 1]) + Math.abs(lum[i] - lum[i + cols])) / 255 : 0;
        const tone = Math.sqrt((lum[i] - lo) / span); // lift shadows so dark skin/hair still read
        const key = opts.mode === 'color' ? dotColor(d[i * 4], d[i * 4 + 1], d[i * 4 + 2], tint, opts.tint) : opts.holo;
        const px = (x + 0.5) / cols;
        const py = (y + 0.5) / rows;
        const fall = bustFalloff(px, py);
        if (fall < 0.03) continue;
        if (!next.has(key)) next.set(key, []);
        next.get(key)!.push(px, py, Math.min(1, 0.12 + 0.7 * tone + edge * 2.2) * fall, rim[i] * fall, revealAt(py, i));
        if (rim[i] && fall > 0.5) rimPts.push(px, py);
      }
    }
    groups = [...next].map(([k, v]) => [k, Float32Array.from(v)]);
    rims = Float32Array.from(rimPts);
  }

  function progress(t: number) {
    if (phase === 'live') return 1;
    if (phase !== 'materialize') return 0;
    return clamp01((t - matStart) / matDur);
  }

  function draw(t: number) {
    const dt = Math.min((t - prev) / 1000, 0.1);
    prev = t;
    const W = canvas.width;
    const H = canvas.height;
    ctx!.clearRect(0, 0, W, H);

    if (source && 'videoWidth' in source && source.videoWidth && source.currentTime !== lastStamp) {
      lastStamp = source.currentTime;
      sample(source);
    }

    const still = opts.reducedMotion;
    let fh = H * (W / H > 0.9 ? Math.min(opts.height, 0.68) : opts.height); // wide stages: leave headroom
    let fw = fh / aspect;
    if (fw > W * 0.92) { fw = W * 0.92; fh = fw * aspect; }
    const x0 = (W - fw) / 2;
    const floorY = H * opts.floor;
    const breathe = still ? 0 : Math.sin(t * 0.0011) * 0.0035; // a slow inhale, not a bounce
    const y0 = floorY - fh * (1 + breathe);
    const s = Math.max(opts.dotSize * dpr, (fw / gridCols) * 0.6); // dots grow with the grid so large screens stay lit
    const p = progress(t);
    const sweep = still ? -1 : 1.15 - ((t / 4600) % 1.5);
    const flicker = still || Math.random() > 0.01 ? 1 : 0.86;
    const boost = 1 + level * 0.8;

    ctx!.globalCompositeOperation = 'lighter';
    if (p > 0) {
      for (const [style, pts] of groups) {
        ctx!.fillStyle = style;
        for (let i = 0; i < pts.length; i += STRIDE) {
          const px = pts[i];
          const py = pts[i + 1];
          const b = pts[i + 2];
          const local = p >= 1 ? 1 : clamp01((p - pts[i + 4] * 0.75) / 0.25);
          if (local <= 0) continue;
          const e = easeOut(local);
          let a = b + pts[i + 3] * 0.35;
          if (!still) a *= 0.8 + 0.2 * Math.sin(t * 0.004 + i * 1.7);
          if (py > 0.84) a *= (1 - py) / 0.16; // dissolve into the projection
          if (sweep >= 0) { const dd = Math.abs(py - sweep); if (dd < 0.03) a += 0.45 * (1 - dd / 0.03); }
          if (local < 1) a += (1 - e) * 0.7; // dots arrive hot, then settle
          const ty = y0 + py * fh * (1 + breathe);
          const y = floorY + (ty - floorY) * e;
          ctx!.globalAlpha = Math.min(1, (0.28 * Math.min(1, b * 3) + a * 0.72) * boost * flicker);
          const ds = s * (0.35 + 1.05 * b) * (0.55 + 0.45 * e);
          ctx!.fillRect(x0 + px * fw - ds / 2, y - ds / 2, ds, ds);
        }
      }

      // Chromatic edge split: two faint offset copies of the rim, the way real projection fringes.
      if (!still && p > 0.7) {
        const off = 0.9 * dpr;
        const ca = 0.16 * clamp01((p - 0.7) / 0.3) * flicker;
        for (const [color, dx] of [['#ff5a82', -off], [opts.holo, off]] as const) {
          ctx!.fillStyle = color;
          ctx!.globalAlpha = ca;
          for (let i = 0; i < rims.length; i += 2) {
            const py = rims[i + 1];
            if (py > 0.9) continue;
            ctx!.fillRect(x0 + rims[i] * fw + dx - s / 2, y0 + py * fh * (1 + breathe) - s / 2, s, s);
          }
        }
      }
    }

    // Dust rising through the projection cone.
    if (phase !== 'dark') {
      ctx!.fillStyle = opts.holo;
      for (const d of dust) {
        if (!still) { d.y += d.v * dt; if (d.y > 1) { d.y = 0; d.x = Math.random() * 2 - 1; } }
        ctx!.globalAlpha = Math.sin(Math.PI * d.y) * 0.5;
        const dx = W / 2 + d.x * fw * 0.48 * (0.32 + 0.68 * d.y);
        ctx!.fillRect(dx, floorY - d.y * fh * 1.05, s * 0.85, s * 0.85);
      }
    }
    ctx!.globalAlpha = 1;
    ctx!.globalCompositeOperation = 'source-over';
  }

  function loop(t: number) {
    raf = 0;
    if (!visible || !inView) return;
    draw(t);
    raf = requestAnimationFrame(loop);
  }

  function wake() {
    if (opts.reducedMotion) { draw(performance.now()); return; }
    if (!raf && visible && inView) { prev = performance.now(); raf = requestAnimationFrame(loop); }
  }

  const onVisibility = () => { visible = document.visibilityState === 'visible'; wake(); };
  const io = new IntersectionObserver(([e]) => { inView = e.isIntersecting; wake(); });
  const ro = new ResizeObserver(resize);
  document.addEventListener('visibilitychange', onVisibility);
  io.observe(canvas);
  ro.observe(canvas);
  resize();
  wake();

  return {
    setSource(el: HTMLImageElement | HTMLVideoElement) {
      source = el;
      lastStamp = -1;
      if (!('videoWidth' in el)) sample(el);
      wake();
    },
    setLook(look: Pick<EngineOptions, 'holo' | 'mode' | 'tint'>) {
      opts = { ...opts, ...look };
      if (source && !('videoWidth' in source)) sample(source);
      wake();
    },
    setPhase(next: EnginePhase, durationMs = 1000) {
      phase = next;
      if (next === 'materialize') { matStart = performance.now(); matDur = durationMs; }
      wake();
    },
    setLevel(v: number) { level = v; },
    destroy() {
      cancelAnimationFrame(raf);
      io.disconnect();
      ro.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
    },
  };
}

export type HologramEngine = ReturnType<typeof createHologram>;
