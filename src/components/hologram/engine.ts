// Hologram Experience Engine — avatar + shader + particle layers on one 2D canvas.
// Samples an <img>/<video> into a grid, drops the studio backdrop, and draws the
// subject twice: as light (halftone dots, chromatic edge split, scan band, dust)
// and as a film-graded photograph (soft matte, key/fill grade, vignette, rim glow,
// slow push-in, light sweep). The dots build the figure, then hand over to the photo
// and stay on as a faint projection texture. Pure helpers are exported for unit tests.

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

// Centre crop of a vw×vh frame to the still's aspect (h/w), so a clip rendered at another
// aspect ratio lines up with the outline sampled from the still. Returns [sx, sy, sw, sh].
export function cropTo(vw: number, vh: number, aspect: number): [number, number, number, number] {
  if (vh / vw < aspect) { const sw = vh / aspect; return [(vw - sw) / 2, 0, sw, vh]; }
  const sh = vw * aspect;
  return [0, (vh - sh) / 2, vw, sh];
}

// 3×3 box blur of a cols×rows alpha field; two passes ≈ a soft Gaussian edge.
export function featherMask(a: Float32Array, cols: number, rows: number): Float32Array {
  const out = new Float32Array(a.length);
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      let sum = 0;
      let n = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= rows) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          if (xx < 0 || xx >= cols) continue;
          sum += a[yy * cols + xx];
          n++;
        }
      }
      out[y * cols + x] = sum / n;
    }
  }
  return out;
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const easeOut = (v: number) => 1 - (1 - v) ** 3;

export type EnginePhase = 'dark' | 'beam' | 'materialize' | 'live';
export type Grade = { key: string; fill: string; strength: number; mono?: boolean };

// Photo opacity over materialize progress: the dots carry the first half, the photo resolves through them.
export const photoAlpha = (p: number) => smoothstep(0.55, 1, p);

// Dot opacity once live: from full to the theme's texture level over HANDOFF_MS.
export const dotMix = (sinceLive: number, texture: number) =>
  texture + (1 - texture) * (1 - clamp01(sinceLive / HANDOFF_MS));

const HANDOFF_MS = 800;
// A video frame must grade in this many ms (of a 16.7 ms frame) or the device keeps the still.
const VIDEO_FRAME_BUDGET_MS = 10;
const VIDEO_TRIAL_FRAMES = 12;
const VIDEO_WARMUP_FRAMES = 3; // first frames pay decode/upload costs that don't recur
const CUT_MAX = 720;        // graded photo resolution cap (px); drawn scaled, so resizes don't rebuild it
const PUSH_MS = 24000;      // one slow push-in and pull-back
const PUSH = 0.025;         // max zoom on the face
const SWEEP_MS = 7000;      // light sweep cycle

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
  texture?: number;     // dot opacity left over the photo once live
  grade?: Grade;
  onSlowVideo?: () => void; // the device can't grade video frames inside the frame budget; the still takes over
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
  let opts = { density: 150, dotSize: 1.35, height: 0.74, floor: 0.885, bgTolerance: 34, dust: 46, texture: 0.2, ...given } as EngineOptions & Required<Omit<EngineOptions, 'grade'>>;
  const cut = document.createElement('canvas');   // graded, matted photograph
  const glow = document.createElement('canvas');  // blurred rim light
  const matte = document.createElement('canvas'); // grid-resolution alpha, upscaled smooth
  let hasCut = false;
  let liveAt = -Infinity;
  let source: HTMLImageElement | HTMLVideoElement | null = null;
  let groups: [string, Float32Array][] = [];
  let rims = new Float32Array(0);
  let aspect = 1;
  let gridCols = 1;
  let lastStamp = -1;
  let videoCost = 0; // moving average of paintCut on video frames (ms)
  let videoFrames = 0;
  let stillImg: HTMLImageElement | null = null; // outline, dots and rim light come from the still; a video only repaints the photo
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
    if (stillImg) { sample(stillImg); lastStamp = -1; }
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
    hasCut = grade(el, w, h, fg, rim, cols, rows);
  }

  // Film-grade the source and cut it out with a soft matte; prepare the rim light.
  function grade(el: CanvasImageSource, w: number, h: number, fg: Uint8Array, rim: Uint8Array, cols: number, rows: number) {
    const mctx = matte.getContext('2d');
    const cctx = cut.getContext('2d');
    const gctx = glow.getContext('2d');
    if (!mctx || !cctx || !gctx) return false;

    matte.width = cols;
    matte.height = rows;
    const a = new Float32Array(cols * rows);
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const i = y * cols + x;
        const py = (y + 0.5) / rows;
        const fade = py > 0.84 ? (1 - py) / 0.16 : 1; // dissolve into the projection, like the dots
        a[i] = fg[i] * (rim[i] ? 0.6 : 1) * bustFalloff((x + 0.5) / cols, py) * fade;
      }
    }
    const soft = featherMask(featherMask(a, cols, rows), cols, rows); // grid steps → feathered edge
    const m = mctx.createImageData(cols, rows);
    for (let i = 0; i < soft.length; i++) m.data[i * 4 + 3] = soft[i] * 255;
    mctx.putImageData(m, 0, 0);

    const k = Math.min(1, CUT_MAX / w);
    const W = (cut.width = glow.width = Math.round(w * k));
    const H = (cut.height = glow.height = Math.round(h * k));
    paintCut(el, 0, 0, w, h);

    // Rim light: only the blurred shadow of the edge cells lands on the canvas (shapes drawn off-canvas),
    // then the matte keeps it to a halo just inside the silhouette.
    gctx.clearRect(0, 0, W, H);
    const off = W * 4;
    gctx.shadowColor = opts.holo;
    gctx.shadowBlur = W * 0.02;
    gctx.shadowOffsetX = off;
    gctx.fillStyle = '#000';
    const cw = W / cols;
    const ch = H / rows;
    gctx.beginPath(); // one path, one blur pass: per-rect shadows cost a blur each
    for (let i = 0; i < rims.length; i += 2) {
      gctx.rect(rims[i] * W - cw - off, rims[i + 1] * H - ch, cw * 2, ch * 2);
    }
    gctx.fill();
    gctx.shadowBlur = 0;
    gctx.shadowOffsetX = 0;
    gctx.globalCompositeOperation = 'destination-in';
    gctx.drawImage(matte, 0, 0, W, H);
    gctx.globalCompositeOperation = 'source-over';
    return true;
  }

  // Film-grade one frame of the source (an image, or a video frame cropped to the still's framing)
  // into the cut canvas, then cut it out with the matte.
  function paintCut(el: CanvasImageSource, sx: number, sy: number, sw: number, sh: number) {
    const cctx = cut.getContext('2d');
    if (!cctx) return;
    const W = cut.width;
    const H = cut.height;
    const g = opts.grade;
    cctx.clearRect(0, 0, W, H);
    cctx.globalCompositeOperation = 'source-over';
    cctx.globalAlpha = 1;
    cctx.drawImage(el, sx, sy, sw, sh, 0, 0, W, H);
    if (g) {
      cctx.globalCompositeOperation = 'overlay'; // contrast: the photo over itself
      cctx.globalAlpha = 0.35;
      cctx.drawImage(el, sx, sy, sw, sh, 0, 0, W, H);
      cctx.globalAlpha = 1;
      if (g.mono) { cctx.globalCompositeOperation = 'saturation'; cctx.fillStyle = '#808080'; cctx.fillRect(0, 0, W, H); }
      const light = cctx.createLinearGradient(0, 0, W, H * 0.35); // key from upper left, fill from the right
      light.addColorStop(0, g.key);
      light.addColorStop(1, g.fill);
      cctx.globalCompositeOperation = 'soft-light';
      cctx.globalAlpha = g.strength;
      cctx.fillStyle = light;
      cctx.fillRect(0, 0, W, H);
      const vig = cctx.createRadialGradient(W * 0.5, H * 0.34, 0, W * 0.5, H * 0.34, Math.max(W, H) * 0.78);
      vig.addColorStop(0.35, '#ffffff');
      vig.addColorStop(1, '#4a4a4a');
      cctx.globalCompositeOperation = 'multiply';
      cctx.globalAlpha = 1;
      cctx.fillStyle = vig;
      cctx.fillRect(0, 0, W, H);
    }
    cctx.globalCompositeOperation = 'destination-in';
    cctx.imageSmoothingEnabled = true;
    cctx.imageSmoothingQuality = 'high';
    cctx.drawImage(matte, 0, 0, W, H);
    cctx.globalCompositeOperation = 'source-over';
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

    if (hasCut && source && 'videoWidth' in source && source.videoWidth && source.currentTime !== lastStamp) {
      lastStamp = source.currentTime;
      const [sx, sy, sw, sh] = cropTo(source.videoWidth, source.videoHeight, aspect);
      const t0 = performance.now();
      paintCut(source, sx, sy, sw, sh);
      const cost = performance.now() - t0;
      videoFrames++;
      if (videoFrames > VIDEO_WARMUP_FRAMES) videoCost = videoFrames === VIDEO_WARMUP_FRAMES + 1 ? cost : videoCost * 0.8 + cost * 0.2;
      if (videoFrames >= VIDEO_WARMUP_FRAMES + VIDEO_TRIAL_FRAMES && videoCost > VIDEO_FRAME_BUDGET_MS && stillImg) {
        console.warn(`[hologram] video frames cost ${videoCost.toFixed(1)} ms; keeping the still`);
        source = stillImg;
        paintCut(stillImg, 0, 0, stillImg.naturalWidth, stillImg.naturalHeight);
        opts.onSlowVideo?.();
      }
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
    const pa = hasCut ? photoAlpha(p) : 0;
    const mix = phase === 'live' ? dotMix(still ? Infinity : t - liveAt, opts.texture) : 1;
    const zoom = still ? 1 : 1 + PUSH * 0.5 * (1 - Math.cos((t / PUSH_MS) * Math.PI * 2));

    ctx!.save();
    if (zoom !== 1) { // push in on the face, not the floor
      const ax = W / 2;
      const ay = y0 + fh * 0.28;
      ctx!.translate(ax, ay);
      ctx!.scale(zoom, zoom);
      ctx!.translate(-ax, -ay);
    }

    if (pa > 0) {
      const ph = fh * (1 + breathe);
      ctx!.globalCompositeOperation = 'source-over';
      ctx!.globalAlpha = pa;
      ctx!.drawImage(cut, x0, y0, fw, ph);
      if (!still) { // light sweep, masked to the photo by source-atop
        const u = ((t % SWEEP_MS) / SWEEP_MS) * 2.4 - 0.7;
        const band = ctx!.createLinearGradient(x0 + fw * (u - 0.25), y0, x0 + fw * (u + 0.25), y0 + ph * 0.5);
        band.addColorStop(0, 'rgba(255,255,255,0)');
        band.addColorStop(0.5, 'rgba(255,255,255,0.16)');
        band.addColorStop(1, 'rgba(255,255,255,0)');
        ctx!.globalCompositeOperation = 'source-atop';
        ctx!.fillStyle = band;
        ctx!.fillRect(x0, y0, fw, ph);
      }
      ctx!.globalCompositeOperation = 'lighter';
      ctx!.globalAlpha = pa * (still ? 0.5 : 0.42 + 0.1 * Math.sin(t * 0.0013)) * boost;
      ctx!.drawImage(glow, x0, y0, fw, ph);
    }

    ctx!.globalCompositeOperation = 'lighter';
    if (p > 0 && mix > 0.01) {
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
          ctx!.globalAlpha = Math.min(1, (0.28 * Math.min(1, b * 3) + a * 0.72) * boost * flicker * mix);
          const ds = s * (0.35 + 1.05 * b) * (0.55 + 0.45 * e);
          ctx!.fillRect(x0 + px * fw - ds / 2, y - ds / 2, ds, ds);
        }
      }

      // Chromatic edge split: two faint offset copies of the rim, the way real projection fringes.
      if (!still && p > 0.7) {
        const off = 0.9 * dpr;
        const ca = 0.16 * clamp01((p - 0.7) / 0.3) * flicker * Math.max(mix, 0.6);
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

    ctx!.restore();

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
      if (!('videoWidth' in el)) { stillImg = el; sample(el); }
      wake();
    },
    setLook(look: Pick<EngineOptions, 'holo' | 'mode' | 'tint' | 'texture' | 'grade'>) {
      opts = { ...opts, ...look };
      if (stillImg) { sample(stillImg); lastStamp = -1; }
      wake();
    },
    setPhase(next: EnginePhase, durationMs = 1000) {
      // Live straight from materialize hands over to the photo; any other way in (skip, replay off) starts handed over.
      if (next === 'live') liveAt = phase === 'materialize' ? performance.now() : -Infinity;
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
