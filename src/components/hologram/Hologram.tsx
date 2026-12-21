'use client';

// Layered hologram stage + the signature opening sequence.
// Layers: environment → light projection → base plate → avatar/shader/particles (canvas) → scanlines.
// Phase timeline (spec §9): 0–0.5s plate ignites · 0.5–1.2s beam + dust · 1.2–2.2s subject
// materializes · then idle. Returning visitors and reduced-motion users skip straight to idle.

import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { createHologram, type HologramEngine } from './engine';
import { startParallax } from './tilt';
import type { Theme } from '@/config/themes';

const look = (t: Theme) => ({ holo: t.colors.holo, ...t.hologram, grade: t.grade });

export type StagePhase = 'loading' | 'activating' | 'projecting' | 'materializing' | 'idle' | 'static' | 'error';
export type HologramHandle = { replay(): void; setLevel(v: number): void };

type Props = {
  portrait: string;
  idleVideo?: string;
  label: string;
  theme: Theme;
  introKey: string;
  bgTolerance?: number;
  ref?: Ref<HologramHandle>;
};

// Resolves after the browser has painted the next frame, or after 250 ms where frames are paused (hidden tab).
const afterPaint = () => new Promise<void>((r) => { requestAnimationFrame(() => setTimeout(r, 0)); setTimeout(r, 250); });

const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const id = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => { clearTimeout(id); reject(signal.reason); }, { once: true });
  });

const seenKey = (k: string) => `gz:intro:${k}`;

export function Hologram({ portrait, idleVideo, label, theme, introKey, bgTolerance, ref }: Props) {
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engine = useRef<HologramEngine | null>(null);
  const ready = useRef<Promise<HTMLImageElement> | null>(null);
  const run = useRef<AbortController | null>(null);
  const reduced = useRef(false);
  const stopVideo = useRef<(() => void) | null>(null);
  const videoTooSlow = useRef(false);
  const [phase, setPhase] = useState<StagePhase>('loading');

  async function play(skipIntro: boolean) {
    run.current?.abort();
    const ctl = new AbortController();
    run.current = ctl;
    const e = engine.current;
    if (!e || !ready.current) return;
    try {
      if (skipIntro) {
        await ready.current;
        e.setPhase('live');
        setPhase(reduced.current ? 'static' : 'idle');
        return;
      }
      const t0 = performance.now();
      e.setPhase('dark');
      setPhase('activating');
      await sleep(500, ctl.signal);
      e.setPhase('beam');
      setPhase('projecting');
      await ready.current; // a slow network holds the beam instead of skipping ahead
      await sleep(Math.max(0, 1200 - (performance.now() - t0)), ctl.signal);
      e.setPhase('materialize', 1000);
      setPhase('materializing');
      await sleep(1000, ctl.signal);
      e.setPhase('live');
      setPhase('idle');
      try { localStorage.setItem(seenKey(introKey), '1'); } catch { /* private mode: replays next time */ }
    } catch (err) {
      if (ctl.signal.aborted) return;
      console.error('[hologram] sequence failed', err);
      setPhase('error');
    }
  }

  useImperativeHandle(ref, () => ({
    replay: () => play(reduced.current),
    setLevel: (v) => engine.current?.setLevel(v),
  }));

  useEffect(() => {
    reduced.current = matchMedia('(prefers-reduced-motion: reduce)').matches;
    try {
      engine.current = createHologram(canvasRef.current!, {
        ...look(theme), reducedMotion: reduced.current, bgTolerance,
        onSlowVideo: () => { videoTooSlow.current = true; stopVideo.current?.(); },
      });
    } catch (err) {
      console.error('[hologram] renderer unavailable', err);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- availability is only known once the canvas exists
      setPhase('error');
      return;
    }
    const img = new Image();
    img.src = portrait;
    // Sampling and grading the portrait is the heaviest step: let the name and contact buttons paint first.
    const e = engine.current;
    let live = true; // a portrait change or unmount must not land the old image on the new engine
    ready.current = img.decode().then(afterPaint).then(() => { if (live) e.setSource(img); return img; });
    ready.current.catch((err) => { if (!live) return; console.error('[hologram] portrait failed to load', err); setPhase('error'); });

    let seen = false;
    try { seen = localStorage.getItem(seenKey(introKey)) === '1'; } catch { /* storage blocked */ }
    play(reduced.current || seen);

    return () => { live = false; run.current?.abort(); engine.current?.destroy(); engine.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount once; theme changes go through setLook below
  }, [portrait, introKey]);

  useEffect(() => {
    engine.current?.setLook(look(theme));
  }, [theme]);

  // Tilt parallax is decoration: reduced motion keeps the stage still.
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    return startParallax(stageRef.current!);
  }, []);

  // Once the intro has landed, the still comes alive with the idle loop. Reduced motion and
  // Data Saver keep the still; a clip that can't play leaves the still in place.
  useEffect(() => {
    const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
    if (phase !== 'idle' || !idleVideo || reduced.current || saveData || videoTooSlow.current) return;
    const v = document.createElement('video');
    v.muted = true;
    v.loop = true;
    v.playsInline = true;
    v.setAttribute('playsinline', ''); // iOS needs the attribute for inline muted autoplay
    v.src = idleVideo;
    v.addEventListener('playing', () => engine.current?.setSource(v), { once: true });
    v.play().catch((err) => console.warn('[hologram] idle loop unavailable, keeping the still', err));
    const stop = () => { v.pause(); v.removeAttribute('src'); v.load(); };
    stopVideo.current = stop;
    return () => { stopVideo.current = null; stop(); };
  }, [phase, idleVideo]);

  return (
    <div ref={stageRef} className="holo-stage" data-phase={phase}>
      <div className="holo-env" aria-hidden="true" />
      <div className="holo-beam" aria-hidden="true" />
      <svg className="holo-plate" viewBox="0 0 400 120" aria-hidden="true">
        <defs>
          <linearGradient id="gz-metal" x1="0" x2="1">
            <stop offset="0" stopColor="#14161a" />
            <stop offset=".22" stopColor="#4b5058" />
            <stop offset=".46" stopColor="#1c1f24" />
            <stop offset=".63" stopColor="#5d626b" />
            <stop offset=".82" stopColor="#202328" />
            <stop offset="1" stopColor="#101215" />
          </linearGradient>
          <linearGradient id="gz-wall" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#24272d" />
            <stop offset="1" stopColor="#07080a" />
          </linearGradient>
          <radialGradient id="gz-emit">
            <stop offset="0" style={{ stopColor: 'var(--gz-holo)', stopOpacity: 0.75 }} />
            <stop offset=".55" style={{ stopColor: 'var(--gz-holo)', stopOpacity: 0.18 }} />
            <stop offset="1" style={{ stopColor: 'var(--gz-holo)', stopOpacity: 0 }} />
          </radialGradient>
          <linearGradient id="gz-rim" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" style={{ stopColor: 'var(--gz-rim)', stopOpacity: 0.95 }} />
            <stop offset=".5" style={{ stopColor: 'var(--gz-rim)', stopOpacity: 0.15 }} />
            <stop offset="1" style={{ stopColor: 'var(--gz-rim)', stopOpacity: 0.55 }} />
          </linearGradient>
        </defs>
        <ellipse className="plate-shadow" cx="200" cy="78" rx="190" ry="34" />
        <path d="M20 54 v12 a180 40 0 0 0 360 0 v-12" fill="url(#gz-wall)" />
        <ellipse cx="200" cy="54" rx="180" ry="40" fill="url(#gz-metal)" />
        <ellipse cx="200" cy="54" rx="150" ry="32" fill="#060709" />
        <ellipse className="plate-emit" cx="200" cy="54" rx="132" ry="27" fill="url(#gz-emit)" />
        <ellipse className="plate-ring" cx="200" cy="54" rx="180" ry="40" fill="none" stroke="url(#gz-rim)" strokeWidth="1.25" pathLength={1000} />
        <ellipse className="plate-ring inner" cx="200" cy="54" rx="150" ry="32" fill="none" stroke="url(#gz-rim)" strokeWidth=".75" pathLength={1000} />
      </svg>
      <canvas ref={canvasRef} className="holo-canvas" role="img" aria-label={label} />
      <div className="holo-scan" aria-hidden="true" />
      <noscript>
        {/* eslint-disable-next-line @next/next/no-img-element -- no-JS visitors still see the portrait */}
        <img className="holo-fallback" src={portrait} alt={label} />
      </noscript>
      {phase === 'error' && (
        // eslint-disable-next-line @next/next/no-img-element -- static fallback must not depend on the image optimizer
        <img className="holo-fallback" src={portrait} alt={label} />
      )}
    </div>
  );
}
