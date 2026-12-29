import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';

interface SplashIntroProps {
  onComplete: () => void;
}

const TOTAL_DURATION_MS = 10000;

function easeOutQuint(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - c, 5);
}

function easeOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - c, 3);
}

function easeInOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

function range(t: number, start: number, end: number): number {
  if (end <= start) return t >= end ? 1 : 0;
  return Math.max(0, Math.min(1, (t - start) / (end - start)));
}

interface DustMote {
  x: number;
  y: number;
  r: number;
  vx: number;
  vy: number;
  phase: number;
  hue: 'violet' | 'cyan' | 'crimson' | 'white';
}

export const SplashIntro: React.FC<SplashIntroProps> = ({ onComplete }) => {
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const logoWrapRef = useRef<HTMLDivElement>(null);
  const haloRef = useRef<HTMLDivElement>(null);
  const preludeRef = useRef<HTMLDivElement>(null);
  const topMarkRef = useRef<HTMLDivElement>(null);
  const bottomMarkRef = useRef<HTMLDivElement>(null);
  const phraseARef = useRef<HTMLParagraphElement>(null);
  const phraseBRef = useRef<HTMLParagraphElement>(null);
  const phraseCRef = useRef<HTMLParagraphElement>(null);
  const progressBarRef = useRef<HTMLDivElement>(null);
  const sheenRef = useRef<HTMLDivElement>(null);
  const freqHudRef = useRef<HTMLDivElement>(null);
  const recTimeRef = useRef<HTMLSpanElement>(null);
  const recDbRef = useRef<HTMLSpanElement>(null);

  const finishedRef = useRef(false);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(false);

  const cleanupAudio = useCallback(() => {
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => undefined);
      audioCtxRef.current = null;
    }
  }, []);

  const triggerExit = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    const root = rootRef.current;
    if (root) {
      root.style.transition = 'opacity 420ms cubic-bezier(0.22, 1, 0.36, 1)';
      root.style.opacity = '0';
      window.setTimeout(() => {
        cleanupAudio();
        onCompleteRef.current();
      }, 420);
    } else {
      cleanupAudio();
      onCompleteRef.current();
    }
  }, [cleanupAudio]);

  // Lush, optional spatial synth ident chord (user-gesture safe)
  const toggleIdentAudio = useCallback(() => {
    if (soundEnabled) {
      cleanupAudio();
      setSoundEnabled(false);
      return;
    }
    try {
      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;

      const master = ctx.createGain();
      master.gain.setValueAtTime(0.0001, ctx.currentTime);
      master.gain.exponentialRampToValueAtTime(0.16, ctx.currentTime + 1.4);
      master.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 7.6);

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(320, ctx.currentTime);
      filter.frequency.exponentialRampToValueAtTime(2400, ctx.currentTime + 3.2);
      filter.frequency.exponentialRampToValueAtTime(520, ctx.currentTime + 7.2);
      filter.Q.value = 1.6;

      // Subtle stereo shimmer delay
      const delay = ctx.createDelay(0.6);
      delay.delayTime.value = 0.28;
      const delayFeedback = ctx.createGain();
      delayFeedback.gain.value = 0.28;
      const wet = ctx.createGain();
      wet.gain.value = 0.32;

      filter.connect(master);
      filter.connect(delay);
      delay.connect(delayFeedback);
      delayFeedback.connect(delay);
      delay.connect(wet);
      wet.connect(master);
      master.connect(ctx.destination);

      // Warm lush Dm9 / Fmaj7 voicings matching the logo's atmospheric depth
      const freqs = [146.83, 220.0, 261.63, 329.63, 349.23, 523.25];
      freqs.forEach((f, idx) => {
        const osc = ctx.createOscillator();
        osc.type = idx < 2 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(f, ctx.currentTime);
        osc.detune.setValueAtTime((idx - 2.5) * 4.5, ctx.currentTime);
        const voiceGain = ctx.createGain();
        voiceGain.gain.setValueAtTime(idx < 2 ? 0.26 : 0.14, ctx.currentTime);
        osc.connect(voiceGain);
        voiceGain.connect(filter);
        osc.start();
        osc.stop(ctx.currentTime + 7.8);
      });

      setSoundEnabled(true);
    } catch {
      // Ignore audio errors on restricted environments
    }
  }, [cleanupAudio, soundEnabled]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        triggerExit();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [triggerExit]);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d') ?? null;

    // Seed delicate floating bokeh dust motes
    const motes: DustMote[] = Array.from({ length: 42 }, (_, i) => ({
      x: Math.random(),
      y: Math.random(),
      r: 0.6 + Math.random() * 1.9,
      vx: (Math.random() - 0.5) * 0.008,
      vy: -0.005 - Math.random() * 0.014,
      phase: i * 1.37 + Math.random() * Math.PI * 2,
      hue: i % 2 === 0 ? 'crimson' : i % 4 === 1 ? 'violet' : 'cyan',
    }));

    // Peak-hold memory for the bottom recording frequency analyzer
    const BAR_COUNT = 64;
    const peakHold = new Float32Array(BAR_COUNT);

    const resizeCanvas = () => {
      if (!canvas) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = window.innerWidth;
      const h = window.innerHeight;
      canvas.width = Math.max(1, Math.floor(w * dpr));
      canvas.height = Math.max(1, Math.floor(h * dpr));
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      if (ctx) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
    };

    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);

    const startMs = performance.now();
    let rafId = 0;
    let sheenTriggered = false;

    const render = (now: number) => {
      if (finishedRef.current) return;
      const elapsed = now - startMs;
      const t = Math.min(1, elapsed / TOTAL_DURATION_MS);

      // Act timings (10.0s exact single-clock choreography):
      // Act I   0.00s - 2.55s: Condenser mic silhouette & vocal recording prelude
      // Act II  2.05s - 4.45s: Dovexio logo optical focus pull + sheen sweep
      // Act III 3.05s - 8.95s: Cross-fading vocal & recording signature lines
      // Act IV  8.80s - 10.0s: Velvet dissolve into workspace
      const lineIn = easeOutQuint(range(elapsed, 120, 2100));
      const lineOut = 1 - easeInOutCubic(range(elapsed, 8650, 9820));
      const linePower = lineIn * lineOut;

      const preludeIn = easeOutCubic(range(elapsed, 180, 920));
      const preludeOut = 1 - easeInOutCubic(range(elapsed, 1850, 2550));
      const preludeOpacity = preludeIn * preludeOut;
      if (preludeRef.current) {
        const py = prefersReduced ? 0 : (1 - preludeIn) * 10 - (1 - preludeOut) * 14;
        const pScale = prefersReduced ? 1 : 0.96 + preludeIn * 0.04 + (1 - preludeOut) * 0.05;
        preludeRef.current.style.opacity = `${preludeOpacity.toFixed(4)}`;
        preludeRef.current.style.transform = `translate3d(0, ${py.toFixed(2)}px, 0) scale(${pScale.toFixed(4)})`;
      }

      const logoReveal = easeOutQuint(range(elapsed, 2050, 4350));
      const outro = easeInOutCubic(range(elapsed, 8800, TOTAL_DURATION_MS));
      const fadeOut = 1 - outro;

      // Update logo wrapper (direct GPU transforms, zero React re-renders)
      if (logoWrapRef.current) {
        const scale = prefersReduced
          ? 1
          : 1.09 - logoReveal * 0.09 + outro * 0.045;
        const blurPx = prefersReduced ? 0 : (1 - logoReveal) * 14 + outro * 5;
        const translateY = prefersReduced ? 0 : (1 - logoReveal) * 18 - outro * 8;
        const opacity = logoReveal * fadeOut;

        logoWrapRef.current.style.opacity = `${opacity.toFixed(4)}`;
        logoWrapRef.current.style.transform = `translate3d(0, ${translateY.toFixed(2)}px, 0) scale(${scale.toFixed(4)})`;
        logoWrapRef.current.style.filter = blurPx > 0.15 ? `blur(${blurPx.toFixed(2)}px)` : 'none';
      }

      // Ambient dual-tone violet-to-cyan halo behind logo
      if (haloRef.current) {
        const haloOpacity = easeOutCubic(range(elapsed, 1750, 4400)) * fadeOut;
        haloRef.current.style.opacity = `${(haloOpacity * 0.92).toFixed(4)}`;
      }

      // Single anamorphic specular sweep right after logo settles
      if (!sheenTriggered && elapsed >= 4100 && !prefersReduced && sheenRef.current) {
        sheenTriggered = true;
        sheenRef.current.classList.add('splash-sheen');
      }

      // Top & bottom restrained editorial signatures
      const sigIn = easeOutCubic(range(elapsed, 2900, 4100));
      const sigOut = 1 - easeInOutCubic(range(elapsed, 8550, 9600));
      const sigOpacity = sigIn * sigOut;
      if (topMarkRef.current) {
        topMarkRef.current.style.opacity = `${(sigOpacity * 0.78).toFixed(4)}`;
        topMarkRef.current.style.transform = `translate3d(0, ${(1 - sigIn) * -8}px, 0)`;
      }
      if (bottomMarkRef.current) {
        bottomMarkRef.current.style.opacity = `${(sigOpacity * 0.92).toFixed(4)}`;
        bottomMarkRef.current.style.transform = `translate3d(0, ${(1 - sigIn) * 8}px, 0)`;
      }

      // Cross-fading vocal & recording narrative captions beneath the logo
      const updatePhrase = (
        el: HTMLParagraphElement | null,
        start: number,
        inEnd: number,
        outStart: number,
        end: number
      ) => {
        if (!el) return;
        const pIn = easeOutCubic(range(elapsed, start, inEnd));
        const pOut = 1 - easeInOutCubic(range(elapsed, outStart, end));
        const op = pIn * pOut;
        const ty = prefersReduced ? 0 : (1 - pIn) * 7 - (1 - pOut) * 6;
        el.style.opacity = `${op.toFixed(4)}`;
        el.style.transform = `translate3d(0, ${ty.toFixed(2)}px, 0)`;
      };

      updatePhrase(phraseARef.current, 3050, 3650, 4700, 5200);
      updatePhrase(phraseBRef.current, 4950, 5550, 6650, 7150);
      updatePhrase(phraseCRef.current, 6900, 7500, 8450, 8950);

      // Bottom razor hairline progress
      if (progressBarRef.current) {
        progressBarRef.current.style.transform = `scaleX(${t.toFixed(4)})`;
      }

      // Smooth fade of the entire theater stage into the live workspace
      if (rootRef.current) {
        const stageFade = 1 - easeInOutCubic(range(elapsed, 8950, TOTAL_DURATION_MS));
        rootRef.current.style.opacity = `${stageFade.toFixed(4)}`;
      }

      // Draw HiDPI cinema canvas layers
      if (ctx) {
        const w = window.innerWidth;
        const h = window.innerHeight;
        const cx = w * 0.5;
        const cy = h * 0.48;
        const sec = elapsed / 1000;

        ctx.clearRect(0, 0, w, h);

        // 1. Expanding concentric acoustic resonance rings (Act I + lock-in pulses)
        if (!prefersReduced) {
          const ringTimes = [0.14, 0.72, 1.38, 3.25, 6.2];
          const maxR = Math.min(w, h) * 0.52;
          ringTimes.forEach((rt, idx) => {
            const age = sec - rt;
            if (age < 0 || age > 3.2) return;
            const p = age / 3.2;
            const radius = 24 + easeOutQuint(p) * maxR * (idx >= 3 ? 1.15 : 0.92);
            const alpha = (1 - p) * (idx >= 3 ? 0.34 : 0.26) * fadeOut;

            ctx.save();
            ctx.beginPath();
            ctx.ellipse(cx, cy, radius * 1.18, radius * 0.72, 0, 0, Math.PI * 2);
            const rg = ctx.createLinearGradient(cx - radius, cy, cx + radius, cy);
            rg.addColorStop(0, `rgba(239, 68, 68, ${alpha.toFixed(4)})`);
            rg.addColorStop(0.38, `rgba(248, 113, 113, ${(alpha * 0.95).toFixed(4)})`);
            rg.addColorStop(0.6, `rgba(241, 245, 249, ${(alpha * 0.85).toFixed(4)})`);
            rg.addColorStop(1, `rgba(34, 211, 238, ${alpha.toFixed(4)})`);
            ctx.strokeStyle = rg;
            ctx.lineWidth = idx === 3 ? 1.75 : 1.2;
            ctx.stroke();
            ctx.restore();
          });
        }

        // 2. Razor-thin spectral horizon & silky harmonic sine filaments
        if (linePower > 0.01) {
          const halfSpan = w * 0.48 * lineIn * (1 - outro * 0.35);
          const horizonY = cy + Math.min(h * 0.01, 6);

          // Core infinity horizon line (softens behind Act I prelude & logo center)
          const centerQuiet = Math.max(logoReveal * 0.72, preludeOpacity * 0.88);
          const hg = ctx.createLinearGradient(cx - halfSpan, horizonY, cx + halfSpan, horizonY);
          hg.addColorStop(0, 'rgba(239, 68, 68, 0)');
          hg.addColorStop(0.16, `rgba(239, 68, 68, ${(0.88 * linePower).toFixed(4)})`);
          hg.addColorStop(0.38, `rgba(248, 113, 113, ${(0.76 * linePower).toFixed(4)})`);
          hg.addColorStop(0.5, `rgba(248, 250, 252, ${(0.78 * linePower * (1 - centerQuiet)).toFixed(4)})`);
          hg.addColorStop(0.84, `rgba(34, 211, 238, ${(0.62 * linePower).toFixed(4)})`);
          hg.addColorStop(1, 'rgba(34, 211, 238, 0)');

          ctx.beginPath();
          ctx.moveTo(cx - halfSpan, horizonY);
          ctx.lineTo(cx + halfSpan, horizonY);
          ctx.strokeStyle = hg;
          ctx.lineWidth = 1.4;
          ctx.stroke();

          // Symmetric harmonic silk waves flanking left & right
          if (!prefersReduced) {
            const waveConfigs = [
              { amp: 24, freq: 0.014, speed: 1.5, alpha: 0.48, width: 1.85 },
              { amp: 15, freq: 0.022, speed: -1.1, alpha: 0.32, width: 1.25 },
              { amp: 34, freq: 0.009, speed: 0.85, alpha: 0.22, width: 0.95 },
            ];

            // Calm the wave center gently behind both the vocal prelude and the logo lockup
            const centerPresence = Math.max(logoReveal * fadeOut, preludeOpacity * 0.92);
            waveConfigs.forEach((wc, wIdx) => {
              ctx.beginPath();
              const steps = 110;
              for (let i = 0; i <= steps; i++) {
                const u = i / steps; // 0..1
                const x = cx - halfSpan + u * halfSpan * 2;
                const distFromCenter = Math.abs(u - 0.5) * 2; // 0 center -> 1 edge
                const edgeTaper = Math.sin(u * Math.PI);
                // Dip slightly at center so waves hug the left & right wings
                const centerCarve = 1 - centerPresence * 0.86 * Math.exp(-Math.pow(distFromCenter * 2.8, 2));
                const envelope = edgeTaper * edgeTaper * centerCarve;
                const y =
                  horizonY +
                  Math.sin((x - cx) * wc.freq + sec * wc.speed) *
                    Math.cos(sec * 0.7 + distFromCenter * 2.2) *
                    wc.amp *
                    envelope *
                    linePower;
                if (i === 0) ctx.moveTo(x, y);
                else ctx.lineTo(x, y);
              }
              const wg = ctx.createLinearGradient(cx - halfSpan, horizonY, cx + halfSpan, horizonY);
              wg.addColorStop(0, 'rgba(239, 68, 68, 0)');
              wg.addColorStop(0.2, `rgba(239, 68, 68, ${((wIdx === 1 ? wc.alpha * 1.15 : wc.alpha) * linePower).toFixed(4)})`);
              wg.addColorStop(0.4, `rgba(248, 113, 113, ${(wc.alpha * 0.92 * linePower).toFixed(4)})`);
              wg.addColorStop(0.52, `rgba(226, 232, 240, ${(wc.alpha * 0.5 * linePower).toFixed(4)})`);
              wg.addColorStop(0.8, `rgba(34, 211, 238, ${(wc.alpha * linePower).toFixed(4)})`);
              wg.addColorStop(1, 'rgba(34, 211, 238, 0)');
              ctx.strokeStyle = wg;
              ctx.lineWidth = wc.width;
              ctx.stroke();
            });
          }

          // Center ignition spark during Act I (fades cleanly as logo emerges)
          const sparkAlpha =
            easeOutCubic(range(elapsed, 0, 520)) *
            (1 - easeInOutCubic(range(elapsed, 1650, 2900)));
          if (sparkAlpha > 0.01) {
            const sg = ctx.createRadialGradient(cx, horizonY, 0, cx, horizonY, 76);
            sg.addColorStop(0, `rgba(255, 255, 255, ${(0.95 * sparkAlpha).toFixed(4)})`);
            sg.addColorStop(0.22, `rgba(239, 68, 68, ${(0.84 * sparkAlpha).toFixed(4)})`);
            sg.addColorStop(0.48, `rgba(220, 38, 38, ${(0.54 * sparkAlpha).toFixed(4)})`);
            sg.addColorStop(0.72, `rgba(34, 211, 238, ${(0.28 * sparkAlpha).toFixed(4)})`);
            sg.addColorStop(1, 'rgba(2, 2, 5, 0)');
            ctx.fillStyle = sg;
            ctx.beginPath();
            ctx.arc(cx, horizonY, 76, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        // 3. Delicate drifting bokeh dust motes
        if (!prefersReduced) {
          const moteVisibility = easeOutCubic(range(elapsed, 250, 1800)) * fadeOut;
          motes.forEach((m) => {
            const px = ((m.x + m.vx * sec) % 1 + 1) % 1;
            const py = ((m.y + m.vy * sec) % 1 + 1) % 1;
            const twinkle = 0.35 + 0.65 * Math.sin(sec * 1.45 + m.phase);
            const alpha = twinkle * 0.58 * moteVisibility;
            ctx.fillStyle =
              m.hue === 'crimson'
                ? `rgba(239, 68, 68, ${Math.min(1, alpha * 1.45).toFixed(4)})`
                : m.hue === 'violet'
                  ? `rgba(192, 132, 252, ${(alpha * 0.9).toFixed(4)})`
                  : m.hue === 'cyan'
                    ? `rgba(103, 232, 249, ${(alpha * 0.9).toFixed(4)})`
                    : `rgba(241, 245, 249, ${(alpha * 0.85).toFixed(4)})`;
            ctx.beginPath();
            ctx.arc(px * w, py * h, m.hue === 'crimson' ? m.r * 1.2 : m.r, 0, Math.PI * 2);
            ctx.fill();
          });
        }

        // 4. Bottom Precision Vocal Recording Frequency Analyzer & Peak-Hold Display
        const eqIn = easeOutCubic(range(elapsed, 200, 1400));
        const eqOut = 1 - easeInOutCubic(range(elapsed, 8650, TOTAL_DURATION_MS));
        const eqAlpha = eqIn * eqOut;
        const energyBoost =
          0.38 +
          0.62 * easeOutCubic(range(elapsed, 1400, 3400)) * (1 - easeInOutCubic(range(elapsed, 8200, 9600)));

        if (eqAlpha > 0.01) {
          const stripW = Math.min(w * 0.86, 680);
          const startX = (w - stripW) * 0.5;
          const baseY = h - (w < 640 ? 86 : 98);
          const maxBarH = w < 640 ? 32 : 40;
          const slotW = stripW / BAR_COUNT;
          const barW = Math.max(1.8, Math.min(3.2, slotW * 0.42));

          // Whisper baseline rule
          const baseGrad = ctx.createLinearGradient(startX, baseY, startX + stripW, baseY);
          baseGrad.addColorStop(0, 'rgba(239, 68, 68, 0)');
          baseGrad.addColorStop(0.14, `rgba(239, 68, 68, ${(0.68 * eqAlpha).toFixed(4)})`);
          baseGrad.addColorStop(0.38, `rgba(248, 113, 113, ${(0.56 * eqAlpha).toFixed(4)})`);
          baseGrad.addColorStop(0.54, `rgba(248, 250, 252, ${(0.48 * eqAlpha).toFixed(4)})`);
          baseGrad.addColorStop(0.86, `rgba(34, 211, 238, ${(0.42 * eqAlpha).toFixed(4)})`);
          baseGrad.addColorStop(1, 'rgba(34, 211, 238, 0)');
          ctx.beginPath();
          ctx.moveTo(startX, baseY);
          ctx.lineTo(startX + stripW, baseY);
          ctx.strokeStyle = baseGrad;
          ctx.lineWidth = 1.1;
          ctx.stroke();

          // Bar gradient (bold crimson red left -> bright highlight -> cyan/blue right)
          const barGrad = ctx.createLinearGradient(startX, baseY, startX + stripW, baseY);
          barGrad.addColorStop(0, `rgba(220, 38, 38, ${(0.95 * eqAlpha).toFixed(4)})`);
          barGrad.addColorStop(0.38, `rgba(239, 68, 68, ${(0.96 * eqAlpha).toFixed(4)})`);
          barGrad.addColorStop(0.52, `rgba(248, 250, 252, ${(0.94 * eqAlpha).toFixed(4)})`);
          barGrad.addColorStop(0.65, `rgba(103, 232, 249, ${(0.88 * eqAlpha).toFixed(4)})`);
          barGrad.addColorStop(1, `rgba(59, 130, 246, ${(0.84 * eqAlpha).toFixed(4)})`);

          const refGrad = ctx.createLinearGradient(startX, baseY, startX + stripW, baseY);
          refGrad.addColorStop(0, `rgba(220, 38, 38, ${(0.32 * eqAlpha).toFixed(4)})`);
          refGrad.addColorStop(0.38, `rgba(239, 68, 68, ${(0.3 * eqAlpha).toFixed(4)})`);
          refGrad.addColorStop(0.52, `rgba(248, 250, 252, ${(0.22 * eqAlpha).toFixed(4)})`);
          refGrad.addColorStop(1, `rgba(34, 211, 238, ${(0.22 * eqAlpha).toFixed(4)})`);

          // Dynamic vocal syllable phrasing envelope
          const syllable =
            0.62 +
            0.24 * Math.sin(sec * 2.9) +
            0.14 * Math.sin(sec * 6.3 + 1.1);

          let peakSum = 0;

          for (let i = 0; i < BAR_COUNT; i++) {
            const u = i / (BAR_COUNT - 1); // 0..1
            const dist = Math.abs(u - 0.5) * 2; // 0 center -> 1 edge
            // Dual-lobe vocal formant silhouette (warm fundamental + crisp presence)
            const formant =
              Math.exp(-Math.pow(dist * 1.45, 2)) * 0.72 +
              0.38 * Math.exp(-Math.pow((dist - 0.42) * 3.6, 2));
            const edgeFade = Math.pow(Math.sin(u * Math.PI), 0.55);

            const motion = prefersReduced
              ? 0.45
              : 0.24 +
                0.38 * Math.abs(Math.sin(sec * 3.4 + i * 0.37)) +
                0.22 * Math.abs(Math.cos(sec * 5.2 - i * 0.61)) +
                0.16 * Math.abs(Math.sin(sec * 8.1 + i * 0.93));

            const rawLevel = Math.min(1, formant * edgeFade * motion * syllable * energyBoost);
            peakSum += rawLevel;

            if (rawLevel >= peakHold[i]) {
              peakHold[i] = rawLevel;
            } else {
              peakHold[i] = Math.max(rawLevel, peakHold[i] - 0.0085);
            }

            const x = startX + i * slotW + (slotW - barW) * 0.5;
            const bh = Math.max(2, rawLevel * maxBarH);

            // Main upward frequency stem
            ctx.fillStyle = barGrad;
            ctx.fillRect(x, baseY - bh, barW, bh);

            // Subtle glass mirror reflection below baseline
            ctx.fillStyle = refGrad;
            ctx.fillRect(x, baseY + 1.5, barW, Math.max(1, bh * 0.26));

            // Razor-fine peak-hold cap dot
            if (!prefersReduced && peakHold[i] > 0.08) {
              const py = baseY - peakHold[i] * maxBarH - 3.5;
              ctx.fillStyle =
                u < 0.48
                  ? `rgba(239, 68, 68, ${(0.95 * eqAlpha).toFixed(4)})`
                  : u > 0.56
                    ? `rgba(103, 232, 249, ${(0.88 * eqAlpha).toFixed(4)})`
                    : `rgba(255, 255, 255, ${(0.94 * eqAlpha).toFixed(4)})`;
              ctx.fillRect(x, py, barW, 1.8);
            }
          }

          // Update lightweight HUD readouts directly via DOM refs (no React re-renders)
          if (freqHudRef.current) {
            freqHudRef.current.style.opacity = `${(eqAlpha * 0.85).toFixed(4)}`;
          }
          if (recTimeRef.current) {
            const clampedSec = Math.min(TOTAL_DURATION_MS / 1000, sec);
            const whole = Math.floor(clampedSec);
            const cs = Math.floor((clampedSec - whole) * 100);
            recTimeRef.current.textContent = `00:${String(whole).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
          }
          if (recDbRef.current) {
            const avg = Math.max(0.01, peakSum / BAR_COUNT);
            const db = Math.max(-48, Math.min(-0.8, 20 * Math.log10(avg * 1.45) - 2));
            recDbRef.current.textContent = `${db.toFixed(1)} dB`;
          }
        }
      }

      if (elapsed >= TOTAL_DURATION_MS) {
        finishedRef.current = true;
        cleanupAudio();
        onCompleteRef.current();
        return;
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resizeCanvas);
      cleanupAudio();
    };
  }, [cleanupAudio]);

  return (
    <div
      ref={rootRef}
      role="presentation"
      aria-label="DOVEXIO BY D.VORTEXX opening sequence"
      className="fixed inset-0 z-[100] flex flex-col items-center justify-center overflow-hidden bg-[#020205] text-[#F8FAFC] select-none"
    >
      {/* Subtle Filmic Grain & Deep Acoustic Chamber Vignette with bold red glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 62% 52% at 24% 46%, rgba(239, 68, 68, 0.34), transparent 70%), radial-gradient(ellipse 52% 44% at 84% 78%, rgba(220, 38, 38, 0.28), transparent 70%), radial-gradient(ellipse 75% 68% at 50% 48%, rgba(30, 14, 38, 0.32) 0%, rgba(4, 6, 14, 0.68) 58%, #020205 100%)',
        }}
      />
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 splash-film-grain" />

      {/* Full-Viewport HiDPI Acoustic Wave & Particle Canvas */}
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 block h-full w-full"
      />

      {/* Top Editorial Signature (upright micro-tracked for stark contrast) */}
      <div
        ref={topMarkRef}
        style={{ opacity: 0 }}
        className="pointer-events-none fixed top-9 sm:top-12 left-0 right-0 flex items-center justify-center gap-4 px-6"
      >
        <span className="h-[1.5px] w-10 sm:w-16 bg-gradient-to-r from-transparent via-[#EF4444] to-[#F87171]" />
        <span
          className="font-mono text-[10px] sm:text-[11px] font-medium uppercase tracking-[0.42em] text-[#CBD5E1]/90"
          style={{ fontStyle: 'normal' }}
        >
          D.VORTEXX
        </span>
        <span className="h-[1.5px] w-10 sm:w-16 bg-gradient-to-l from-transparent via-[#EF4444] to-[#22D3EE]" />
      </div>

      {/* Act I — Minimal Studio Condenser & Vocal Recording Prelude (0.0s – 2.55s) */}
      <div
        ref={preludeRef}
        aria-hidden="true"
        style={{ opacity: 0 }}
        className="pointer-events-none fixed inset-0 z-20 flex flex-col items-center justify-center px-6 text-center will-change-transform"
      >
        <div className="mb-5 flex flex-col items-center">
          {/* Ultra-fine bespoke condenser microphone hairline mark */}
          <svg
            width="44"
            height="62"
            viewBox="0 0 44 62"
            fill="none"
            className="drop-shadow-[0_0_24px_rgba(239,68,68,0.7)]"
          >
            <rect
              x="14"
              y="6"
              width="16"
              height="28"
              rx="8"
              stroke="url(#splashMicGrad)"
              strokeWidth="1.5"
            />
            <line x1="17.5" y1="15" x2="26.5" y2="15" stroke="#FCA5A5" strokeOpacity="0.72" strokeWidth="1.1" strokeLinecap="round" />
            <line x1="17.5" y1="20" x2="26.5" y2="20" stroke="#FCA5A5" strokeOpacity="0.72" strokeWidth="1.1" strokeLinecap="round" />
            <line x1="17.5" y1="25" x2="26.5" y2="25" stroke="#FCA5A5" strokeOpacity="0.72" strokeWidth="1.1" strokeLinecap="round" />
            <path
              d="M9 24.5C9 32.5 14.8 39 22 39C29.2 39 35 32.5 35 24.5"
              stroke="url(#splashMicGrad)"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
            <line x1="22" y1="39" x2="22" y2="52" stroke="url(#splashMicGrad)" strokeWidth="1.5" strokeLinecap="round" />
            <line x1="14" y1="52" x2="30" y2="52" stroke="#EF4444" strokeOpacity="0.85" strokeWidth="1.4" strokeLinecap="round" />
            <defs>
              <linearGradient id="splashMicGrad" x1="8" y1="6" x2="36" y2="52" gradientUnits="userSpaceOnUse">
                <stop stopColor="#EF4444" />
                <stop offset="0.38" stopColor="#F87171" />
                <stop offset="0.65" stopColor="#F8FAFC" />
                <stop offset="1" stopColor="#22D3EE" />
              </linearGradient>
            </defs>
          </svg>
        </div>

        <div className="flex items-center gap-2.5 mb-2.5">
          <span className="h-1.5 w-1.5 rounded-full bg-[#EF4444] shadow-[0_0_10px_#EF4444]" />
          <span
            className="font-mono text-[10px] font-medium uppercase tracking-[0.38em] text-[#E2E8F0]/80"
            style={{ fontStyle: 'normal' }}
          >
            Vocal Studio · Recording
          </span>
        </div>

        <p className="font-display text-2xl sm:text-3xl font-bold italic tracking-[0.02em] text-[#F8FAFC]/95">
          Capture every voice.
        </p>
        <p
          className="mt-2 font-mono text-[10px] sm:text-[11px] uppercase tracking-[0.26em] text-[#94A3B8]/80"
          style={{ fontStyle: 'normal' }}
        >
          Warm Takes · Live Pitch Shaping · Clean Mix
        </p>
      </div>

      {/* Seamless Floating Logo Stage — Zero Boxes, Zero Duplicate Wordmarks */}
      <div className="relative z-10 flex flex-col items-center justify-center px-6">
        {/* Bold Crimson Red → Blue/Cyan Atmospheric Halo behind Artwork */}
        <div
          ref={haloRef}
          aria-hidden="true"
          style={{ opacity: 0 }}
          className="pointer-events-none absolute inset-0 flex items-center justify-center"
        >
          <div className="splash-ambient-breath absolute -ml-28 sm:-ml-44 h-[280px] w-[320px] sm:h-[380px] sm:w-[460px] rounded-full bg-[#EF4444]/44 blur-[95px]" />
          <div className="splash-ambient-breath absolute mt-12 h-[240px] w-[280px] sm:h-[320px] sm:w-[380px] rounded-full bg-[#DC2626]/34 blur-[85px]" />
          <div className="splash-ambient-breath absolute ml-28 sm:ml-44 h-[240px] w-[280px] sm:h-[340px] sm:w-[400px] rounded-full bg-[#22D3EE]/24 blur-[95px]" />
        </div>

        {/* Pure-Black Blended Logo Lockup with Radial Edge Feather */}
        <div
          ref={logoWrapRef}
          style={{ opacity: 0 }}
          className="relative w-[min(86vw,500px)] sm:w-[min(74vw,540px)] aspect-square will-change-transform"
        >
          <img
            src="/assets/splash-logo.webp"
            alt="Dovexio — Record. Tune. Mix. Master."
            draggable={false}
            className="splash-logo-mask h-full w-full object-contain mix-blend-screen"
          />

          {/* Single Anamorphic Diagonal Specular Light Sweep */}
          <div
            aria-hidden="true"
            className="splash-logo-mask pointer-events-none absolute inset-0 overflow-hidden mix-blend-screen"
          >
            <div
              ref={sheenRef}
              className="h-full w-[38%] -translate-x-[130%] bg-gradient-to-r from-transparent via-white/28 to-transparent opacity-0"
            />
          </div>
        </div>

        {/* Cross-Fading Vocal & Recording Editorial Credit beneath Logo */}
        <div
          ref={bottomMarkRef}
          style={{ opacity: 0 }}
          className="mt-1 sm:-mt-3 flex flex-col items-center gap-2.5 text-center"
        >
          <span className="h-[2px] w-20 bg-gradient-to-r from-[#EF4444] via-[#F87171] to-[#22D3EE] shadow-[0_0_12px_rgba(239,68,68,0.6)]" />

          <div className="relative h-7 w-[min(88vw,440px)] overflow-hidden">
            <p
              ref={phraseARef}
              style={{ opacity: 0 }}
              className="absolute inset-0 flex items-center justify-center font-display text-sm sm:text-base font-bold italic tracking-[0.04em] text-[#F1F5F9]/92 will-change-transform"
            >
              Every vocal take, crystal clear.
            </p>
            <p
              ref={phraseBRef}
              style={{ opacity: 0 }}
              className="absolute inset-0 flex items-center justify-center font-display text-sm sm:text-base font-bold italic tracking-[0.04em] text-[#F1F5F9]/92 will-change-transform"
            >
              Live pitch correction &amp; studio vocal chains.
            </p>
            <p
              ref={phraseCRef}
              style={{ opacity: 0 }}
              className="absolute inset-0 flex items-center justify-center font-display text-sm sm:text-base font-bold italic tracking-[0.04em] text-[#F1F5F9]/92 will-change-transform"
            >
              Step in. Press record. Own the sound.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <span className="h-1 w-1 rounded-full bg-[#EF4444]/85" />
            <span
              className="font-mono text-[9px] sm:text-[10px] uppercase tracking-[0.3em] text-[#94A3B8]/75"
              style={{ fontStyle: 'normal' }}
            >
              24-Bit Vocal Recording
            </span>
          </div>
        </div>
      </div>

      {/* Bottom Precision Recording Frequency HUD (frames the live canvas analyzer) */}
      <div
        ref={freqHudRef}
        aria-hidden="true"
        style={{ opacity: 0 }}
        className="pointer-events-none fixed inset-x-0 bottom-[56px] sm:bottom-[64px] z-10 flex justify-center pb-[env(safe-area-inset-bottom)]"
      >
        <div className="flex w-[min(86vw,680px)] flex-col gap-[66px] sm:gap-[78px]">
          <div className="flex items-center justify-between text-[9px] font-mono uppercase tracking-[0.26em] text-[#94A3B8]/80">
            <div className="flex items-center gap-2" style={{ fontStyle: 'normal' }}>
              <span className="h-1.5 w-1.5 rounded-full bg-[#EF4444] shadow-[0_0_8px_#EF4444]" />
              <span>REC</span>
              <span ref={recTimeRef} className="tabular-nums text-[#E2E8F0]/85">
                00:00.00
              </span>
            </div>
            <span
              className="hidden sm:inline text-[#94A3B8]/60"
              style={{ fontStyle: 'normal' }}
            >
              Vocal Input · 48 kHz
            </span>
            <span
              ref={recDbRef}
              className="tabular-nums text-[#67E8F9]/90"
              style={{ fontStyle: 'normal' }}
            >
              -18.0 dB
            </span>
          </div>

          <div
            className="flex items-center justify-between px-1 font-mono text-[8px] tracking-[0.2em] text-[#64748B]/80 tabular-nums"
            style={{ fontStyle: 'normal' }}
          >
            <span>60 Hz</span>
            <span>250 Hz</span>
            <span>1 kHz</span>
            <span>4 kHz</span>
            <span>12 kHz</span>
          </div>
        </div>
      </div>

      {/* Minimal Bottom Chrome: Optional Sound Toggle (Left) & Skip (Right) */}
      <div className="fixed inset-x-0 bottom-4 sm:bottom-6 z-20 flex items-center justify-between px-5 sm:px-8 pb-[env(safe-area-inset-bottom)]">
        <button
          type="button"
          onClick={toggleIdentAudio}
          className="flex h-9 items-center gap-2 rounded-full px-3 text-[#94A3B8]/80 hover:text-[#F8FAFC] transition-colors"
          aria-label={soundEnabled ? 'Mute intro audio' : 'Enable intro audio'}
          title={soundEnabled ? 'Mute intro audio' : 'Hear studio chime'}
        >
          {soundEnabled ? (
            <Volume2 className="h-3.5 w-3.5 text-[#22D3EE]" />
          ) : (
            <VolumeX className="h-3.5 w-3.5" />
          )}
          <span
            className="font-mono text-[10px] uppercase tracking-[0.26em]"
            style={{ fontStyle: 'normal' }}
          >
            {soundEnabled ? 'Sound On' : 'Sound'}
          </span>
        </button>

        <button
          type="button"
          onClick={triggerExit}
          className="flex h-9 items-center rounded-full px-3 font-mono text-[10px] uppercase tracking-[0.28em] text-[#94A3B8]/75 hover:text-[#F8FAFC] transition-colors"
          style={{ fontStyle: 'normal' }}
        >
          Skip
        </button>
      </div>

      {/* Razor-Thin 2px Edge-to-Edge Horizon Progress Rail */}
      <div
        aria-hidden="true"
        className="fixed inset-x-0 bottom-0 h-[2px] bg-white/[0.08]"
      >
        <div
          ref={progressBarRef}
          style={{ transform: 'scaleX(0)' }}
          className="h-full w-full origin-left bg-gradient-to-r from-[#DC2626] via-[#EF4444] to-[#22D3EE] shadow-[0_0_10px_rgba(239,68,68,0.7)]"
        />
      </div>
    </div>
  );
};
