import React, { useCallback, useEffect, useRef } from 'react';
import {
  Activity,
  Disc3,
  Download,
  Drum,
  FolderOpen,
  Home,
  Keyboard,
  Layers,
  Mic2,
  Settings,
  Sliders,
} from 'lucide-react';
import { StudioNavSection } from '../types/studio';

interface SectionIntroProps {
  section: StudioNavSection;
  onComplete: () => void;
}

const SECTION_DURATION_MS = 5000;

interface SectionMeta {
  eyebrow: string;
  title: string;
  subtitle: string;
  readout: string;
  accentA: string; // rgba prefix for left/primary
  accentB: string; // rgba prefix for right/secondary
  glowLeft: string;
  glowRight: string;
  dotColor: string;
  Icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
}

const SECTION_META: Record<StudioNavSection, SectionMeta> = {
  home: {
    eyebrow: 'D.VORTEXX · Overview',
    title: 'Studio Home',
    subtitle: 'Command center for your sessions, takes, and mixes.',
    readout: 'Session Console · Ready',
    accentA: 'rgba(168, 85, 247,',
    accentB: 'rgba(34, 211, 238,',
    glowLeft: 'bg-[#A855F7]/22',
    glowRight: 'bg-[#22D3EE]/18',
    dotColor: '#A855F7',
    Icon: Home,
  },
  projects: {
    eyebrow: 'D.VORTEXX · Vault',
    title: 'My Projects',
    subtitle: 'Every saved take, draft, and master ready to reopen.',
    readout: 'Local Archive · Synced',
    accentA: 'rgba(59, 130, 246,',
    accentB: 'rgba(168, 85, 247,',
    glowLeft: 'bg-[#3B82F6]/22',
    glowRight: 'bg-[#A855F7]/18',
    dotColor: '#3B82F6',
    Icon: FolderOpen,
  },
  studio: {
    eyebrow: 'D.VORTEXX · Arrangement',
    title: 'Multitrack Studio',
    subtitle: 'Layer vocals, beats, and keys along a precision timeline.',
    readout: 'Multitrack Engine · 48 kHz',
    accentA: 'rgba(168, 85, 247,',
    accentB: 'rgba(34, 211, 238,',
    glowLeft: 'bg-[#A855F7]/24',
    glowRight: 'bg-[#22D3EE]/20',
    dotColor: '#EF4444',
    Icon: Layers,
  },
  library: {
    eyebrow: 'D.VORTEXX · Sound Vault',
    title: 'Sound Library',
    subtitle: 'Curated loops and textures shaped for your key and tempo.',
    readout: 'Loop Browser · 24-Bit',
    accentA: 'rgba(34, 211, 238,',
    accentB: 'rgba(168, 85, 247,',
    glowLeft: 'bg-[#22D3EE]/22',
    glowRight: 'bg-[#A855F7]/18',
    dotColor: '#22D3EE',
    Icon: Disc3,
  },
  vocal: {
    eyebrow: 'D.VORTEXX · Vocal Booth',
    title: 'Vocal Studio',
    subtitle: 'Capture every voice with live pitch shaping & warm chains.',
    readout: 'Vocal Input · 48 kHz',
    accentA: 'rgba(239, 68, 68,',
    accentB: 'rgba(168, 85, 247,',
    glowLeft: 'bg-[#EF4444]/22',
    glowRight: 'bg-[#A855F7]/20',
    dotColor: '#EF4444',
    Icon: Mic2,
  },
  beats: {
    eyebrow: 'D.VORTEXX · Rhythm Lab',
    title: 'Beat Maker',
    subtitle: 'Program tight drums, 808 glides, and kinetic swing.',
    readout: 'Step Sequencer · Locked',
    accentA: 'rgba(239, 68, 68,',
    accentB: 'rgba(59, 130, 246,',
    glowLeft: 'bg-[#EF4444]/22',
    glowRight: 'bg-[#3B82F6]/20',
    dotColor: '#EF4444',
    Icon: Drum,
  },
  instruments: {
    eyebrow: 'D.VORTEXX · Synth Rack',
    title: 'Instruments',
    subtitle: 'Play expressive chords, keys, and analog lead lines.',
    readout: 'Poly Synth · MIDI Live',
    accentA: 'rgba(59, 130, 246,',
    accentB: 'rgba(34, 211, 238,',
    glowLeft: 'bg-[#3B82F6]/22',
    glowRight: 'bg-[#22D3EE]/20',
    dotColor: '#3B82F6',
    Icon: Keyboard,
  },
  mixer: {
    eyebrow: 'D.VORTEXX · Console',
    title: 'Mixer Console',
    subtitle: 'Balance levels, carve space, and sculpt stereo depth.',
    readout: 'Summing Bus · Floating',
    accentA: 'rgba(59, 130, 246,',
    accentB: 'rgba(168, 85, 247,',
    glowLeft: 'bg-[#3B82F6]/22',
    glowRight: 'bg-[#A855F7]/20',
    dotColor: '#3B82F6',
    Icon: Sliders,
  },
  mastering: {
    eyebrow: 'D.VORTEXX · Final Stage',
    title: 'Mastering Suite',
    subtitle: 'Polish loudness, clarity, and punch for every speaker.',
    readout: 'Loudness Meter · -14 LUFS',
    accentA: 'rgba(168, 85, 247,',
    accentB: 'rgba(34, 211, 238,',
    glowLeft: 'bg-[#A855F7]/24',
    glowRight: 'bg-[#22D3EE]/20',
    dotColor: '#22D3EE',
    Icon: Activity,
  },
  exports: {
    eyebrow: 'D.VORTEXX · Bounce',
    title: 'Exports & Backup',
    subtitle: 'Render crisp masters and safeguard complete sessions.',
    readout: 'WAV Render · 24-Bit',
    accentA: 'rgba(34, 211, 238,',
    accentB: 'rgba(59, 130, 246,',
    glowLeft: 'bg-[#22D3EE]/22',
    glowRight: 'bg-[#3B82F6]/20',
    dotColor: '#22D3EE',
    Icon: Download,
  },
  settings: {
    eyebrow: 'D.VORTEXX · Preferences',
    title: 'Studio Settings',
    subtitle: 'Tune audio devices, appearance, and workspace feel.',
    readout: 'Hardware Config · Active',
    accentA: 'rgba(148, 163, 184,',
    accentB: 'rgba(59, 130, 246,',
    glowLeft: 'bg-[#64748B]/20',
    glowRight: 'bg-[#3B82F6]/18',
    dotColor: '#94A3B8',
    Icon: Settings,
  },
};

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

export const SectionIntro: React.FC<SectionIntroProps> = ({ section, onComplete }) => {
  const meta = SECTION_META[section];
  const { Icon } = meta;

  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const centerRef = useRef<HTMLDivElement>(null);
  const iconRingRef = useRef<HTMLDivElement>(null);
  const ruleRef = useRef<HTMLDivElement>(null);
  const haloRef = useRef<HTMLDivElement>(null);
  const freqHudRef = useRef<HTMLDivElement>(null);
  const recTimeRef = useRef<HTMLSpanElement>(null);
  const recDbRef = useRef<HTMLSpanElement>(null);
  const progressBarRef = useRef<HTMLDivElement>(null);

  const finishedRef = useRef(false);

  const triggerExit = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    const root = rootRef.current;
    if (root) {
      root.style.transition = 'opacity 320ms cubic-bezier(0.22, 1, 0.36, 1)';
      root.style.opacity = '0';
      window.setTimeout(() => onCompleteRef.current(), 320);
    } else {
      onCompleteRef.current();
    }
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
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

    const BAR_COUNT = 48;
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

    const render = (now: number) => {
      if (finishedRef.current) return;
      const elapsed = now - startMs;
      const t = Math.min(1, elapsed / SECTION_DURATION_MS);

      // 5.0s choreography:
      // 0.00s - 0.85s: Velvet entrance + horizon sweep + acoustic ring
      // 0.45s - 4.10s: Center section title, fine-line emblem & live frequency display
      // 4.10s - 5.00s: Clean dissolve into the already-rendered workspace
      const enter = easeOutCubic(range(elapsed, 0, 320));
      const outro = easeInOutCubic(range(elapsed, 4120, SECTION_DURATION_MS));
      const fadeOut = 1 - outro;
      const stageOpacity = enter * fadeOut;

      if (rootRef.current) {
        rootRef.current.style.opacity = `${stageOpacity.toFixed(4)}`;
      }

      const contentIn = easeOutQuint(range(elapsed, 180, 1180));
      if (centerRef.current) {
        const ty = prefersReduced ? 0 : (1 - contentIn) * 16 - outro * 10;
        const sc = prefersReduced ? 1 : 0.96 + contentIn * 0.04 + outro * 0.03;
        const bl = prefersReduced ? 0 : (1 - contentIn) * 8 + outro * 4;
        centerRef.current.style.opacity = `${(contentIn * fadeOut).toFixed(4)}`;
        centerRef.current.style.transform = `translate3d(0, ${ty.toFixed(2)}px, 0) scale(${sc.toFixed(4)})`;
        centerRef.current.style.filter = bl > 0.15 ? `blur(${bl.toFixed(2)}px)` : 'none';
      }

      if (iconRingRef.current) {
        const iconIn = easeOutQuint(range(elapsed, 90, 950));
        const sc = prefersReduced ? 1 : 0.82 + iconIn * 0.18;
        iconRingRef.current.style.transform = `scale(${sc.toFixed(4)})`;
        iconRingRef.current.style.opacity = `${(iconIn * fadeOut).toFixed(4)}`;
      }

      if (ruleRef.current) {
        const rIn = easeOutQuint(range(elapsed, 380, 1280));
        ruleRef.current.style.transform = `scaleX(${rIn.toFixed(4)})`;
        ruleRef.current.style.opacity = `${(rIn * fadeOut).toFixed(4)}`;
      }

      if (haloRef.current) {
        haloRef.current.style.opacity = `${(easeOutCubic(range(elapsed, 120, 1100)) * fadeOut * 0.9).toFixed(4)}`;
      }

      if (progressBarRef.current) {
        progressBarRef.current.style.transform = `scaleX(${t.toFixed(4)})`;
      }

      if (ctx) {
        const w = window.innerWidth;
        const h = window.innerHeight;
        const cx = w * 0.5;
        const cy = h * 0.46;
        const sec = elapsed / 1000;

        ctx.clearRect(0, 0, w, h);

        // 1. Expanding resonance ellipses
        if (!prefersReduced) {
          const ringTimes = [0.06, 0.72, 2.25];
          const maxR = Math.min(w, h) * 0.46;
          ringTimes.forEach((rt, idx) => {
            const age = sec - rt;
            if (age < 0 || age > 2.4) return;
            const p = age / 2.4;
            const radius = 26 + easeOutQuint(p) * maxR * (idx === 2 ? 1.1 : 0.88);
            const alpha = (1 - p) * 0.18 * fadeOut;

            ctx.save();
            ctx.beginPath();
            ctx.ellipse(cx, cy, radius * 1.24, radius * 0.66, 0, 0, Math.PI * 2);
            const rg = ctx.createLinearGradient(cx - radius, cy, cx + radius, cy);
            rg.addColorStop(0, `${meta.accentA} ${alpha.toFixed(4)})`);
            rg.addColorStop(0.5, `rgba(241, 245, 249, ${(alpha * 0.85).toFixed(4)})`);
            rg.addColorStop(1, `${meta.accentB} ${alpha.toFixed(4)})`);
            ctx.strokeStyle = rg;
            ctx.lineWidth = idx === 0 ? 1.15 : 0.8;
            ctx.stroke();
            ctx.restore();
          });
        }

        // 2. Subtle harmonic silk horizon carved behind the section title
        const lineIn = easeOutQuint(range(elapsed, 60, 1050));
        const linePower = lineIn * fadeOut;
        if (linePower > 0.01) {
          const halfSpan = w * 0.46 * lineIn;
          const hg = ctx.createLinearGradient(cx - halfSpan, cy, cx + halfSpan, cy);
          hg.addColorStop(0, `${meta.accentA} 0)`);
          hg.addColorStop(0.2, `${meta.accentA} ${(0.45 * linePower).toFixed(4)})`);
          hg.addColorStop(0.5, `rgba(248, 250, 252, ${(0.1 * linePower).toFixed(4)})`);
          hg.addColorStop(0.8, `${meta.accentB} ${(0.45 * linePower).toFixed(4)})`);
          hg.addColorStop(1, `${meta.accentB} 0)`);
          ctx.beginPath();
          ctx.moveTo(cx - halfSpan, cy);
          ctx.lineTo(cx + halfSpan, cy);
          ctx.strokeStyle = hg;
          ctx.lineWidth = 0.9;
          ctx.stroke();

          if (!prefersReduced) {
            const waves = [
              { amp: 18, freq: 0.015, speed: 1.9, alpha: 0.24, width: 1.1 },
              { amp: 11, freq: 0.025, speed: -1.35, alpha: 0.14, width: 0.8 },
            ];
            waves.forEach((wc) => {
              ctx.beginPath();
              const steps = 92;
              for (let i = 0; i <= steps; i++) {
                const u = i / steps;
                const x = cx - halfSpan + u * halfSpan * 2;
                const dist = Math.abs(u - 0.5) * 2;
                const edgeTaper = Math.sin(u * Math.PI);
                const centerCarve = 1 - 0.88 * Math.exp(-Math.pow(dist * 2.5, 2));
                const env = edgeTaper * edgeTaper * centerCarve;
                const y =
                  cy +
                  Math.sin((x - cx) * wc.freq + sec * wc.speed) *
                    wc.amp *
                    env *
                    linePower;
                if (i === 0) ctx.moveTo(x, y);
                else ctx.lineTo(x, y);
              }
              const wg = ctx.createLinearGradient(cx - halfSpan, cy, cx + halfSpan, cy);
              wg.addColorStop(0, `${meta.accentA} 0)`);
              wg.addColorStop(0.24, `${meta.accentA} ${(wc.alpha * linePower).toFixed(4)})`);
              wg.addColorStop(0.5, `rgba(226, 232, 240, ${(wc.alpha * 0.35 * linePower).toFixed(4)})`);
              wg.addColorStop(0.76, `${meta.accentB} ${(wc.alpha * linePower).toFixed(4)})`);
              wg.addColorStop(1, `${meta.accentB} 0)`);
              ctx.strokeStyle = wg;
              ctx.lineWidth = wc.width;
              ctx.stroke();
            });
          }
        }

        // 3. Bottom live frequency display (matches opening intro craftsmanship)
        const eqIn = easeOutCubic(range(elapsed, 120, 760));
        const eqAlpha = eqIn * fadeOut;
        if (eqAlpha > 0.01) {
          const stripW = Math.min(w * 0.82, 560);
          const startX = (w - stripW) * 0.5;
          const baseY = h - (w < 640 ? 84 : 96);
          const maxBarH = w < 640 ? 28 : 36;
          const slotW = stripW / BAR_COUNT;
          const barW = Math.max(1.8, Math.min(3.0, slotW * 0.42));

          const baseGrad = ctx.createLinearGradient(startX, baseY, startX + stripW, baseY);
          baseGrad.addColorStop(0, `${meta.accentA} 0)`);
          baseGrad.addColorStop(0.18, `${meta.accentA} ${(0.34 * eqAlpha).toFixed(4)})`);
          baseGrad.addColorStop(0.5, `rgba(248, 250, 252, ${(0.36 * eqAlpha).toFixed(4)})`);
          baseGrad.addColorStop(0.82, `${meta.accentB} ${(0.34 * eqAlpha).toFixed(4)})`);
          baseGrad.addColorStop(1, `${meta.accentB} 0)`);
          ctx.beginPath();
          ctx.moveTo(startX, baseY);
          ctx.lineTo(startX + stripW, baseY);
          ctx.strokeStyle = baseGrad;
          ctx.lineWidth = 0.75;
          ctx.stroke();

          const barGrad = ctx.createLinearGradient(startX, baseY, startX + stripW, baseY);
          barGrad.addColorStop(0, `${meta.accentA} ${(0.78 * eqAlpha).toFixed(4)})`);
          barGrad.addColorStop(0.5, `rgba(248, 250, 252, ${(0.9 * eqAlpha).toFixed(4)})`);
          barGrad.addColorStop(1, `${meta.accentB} ${(0.78 * eqAlpha).toFixed(4)})`);

          const refGrad = ctx.createLinearGradient(startX, baseY, startX + stripW, baseY);
          refGrad.addColorStop(0, `${meta.accentA} ${(0.16 * eqAlpha).toFixed(4)})`);
          refGrad.addColorStop(0.5, `rgba(248, 250, 252, ${(0.16 * eqAlpha).toFixed(4)})`);
          refGrad.addColorStop(1, `${meta.accentB} ${(0.16 * eqAlpha).toFixed(4)})`);

          const pulse = 0.64 + 0.22 * Math.sin(sec * 3.1) + 0.14 * Math.cos(sec * 5.8 + 0.6);
          const energy =
            0.42 +
            0.58 * easeOutCubic(range(elapsed, 200, 1200)) * (1 - easeInOutCubic(range(elapsed, 3850, 4850)));

          let peakSum = 0;
          for (let i = 0; i < BAR_COUNT; i++) {
            const u = i / (BAR_COUNT - 1);
            const dist = Math.abs(u - 0.5) * 2;
            const formant =
              Math.exp(-Math.pow(dist * 1.4, 2)) * 0.74 +
              0.36 * Math.exp(-Math.pow((dist - 0.44) * 3.4, 2));
            const edgeFade = Math.pow(Math.sin(u * Math.PI), 0.55);

            const motion = prefersReduced
              ? 0.45
              : 0.24 +
                0.38 * Math.abs(Math.sin(sec * 3.8 + i * 0.41)) +
                0.22 * Math.abs(Math.cos(sec * 5.7 - i * 0.67)) +
                0.16 * Math.abs(Math.sin(sec * 8.6 + i * 0.89));

            const level = Math.min(1, formant * edgeFade * motion * pulse * energy);
            peakSum += level;

            if (level >= peakHold[i]) peakHold[i] = level;
            else peakHold[i] = Math.max(level, peakHold[i] - 0.01);

            const x = startX + i * slotW + (slotW - barW) * 0.5;
            const bh = Math.max(2, level * maxBarH);

            ctx.fillStyle = barGrad;
            ctx.fillRect(x, baseY - bh, barW, bh);

            ctx.fillStyle = refGrad;
            ctx.fillRect(x, baseY + 1.5, barW, Math.max(1, bh * 0.25));

            if (!prefersReduced && peakHold[i] > 0.08) {
              const py = baseY - peakHold[i] * maxBarH - 3.5;
              ctx.fillStyle = `rgba(248, 250, 252, ${(0.82 * eqAlpha).toFixed(4)})`;
              ctx.fillRect(x, py, barW, 1.4);
            }
          }

          if (freqHudRef.current) {
            freqHudRef.current.style.opacity = `${(eqAlpha * 0.82).toFixed(4)}`;
          }
          if (recTimeRef.current) {
            const clamped = Math.min(SECTION_DURATION_MS / 1000, sec);
            const whole = Math.floor(clamped);
            const cs = Math.floor((clamped - whole) * 100);
            recTimeRef.current.textContent = `00:${String(whole).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
          }
          if (recDbRef.current) {
            const avg = Math.max(0.01, peakSum / BAR_COUNT);
            const db = Math.max(-48, Math.min(-0.8, 20 * Math.log10(avg * 1.45) - 2));
            recDbRef.current.textContent = `${db.toFixed(1)} dB`;
          }
        }
      }

      if (elapsed >= SECTION_DURATION_MS) {
        finishedRef.current = true;
        onCompleteRef.current();
        return;
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resizeCanvas);
    };
  }, [meta.accentA, meta.accentB]);

  return (
    <div
      ref={rootRef}
      role="presentation"
      aria-label={`Opening ${meta.title}`}
      style={{ opacity: 0 }}
      className="fixed inset-0 z-[95] flex flex-col items-center justify-center overflow-hidden bg-[#020205] text-[#F8FAFC] select-none"
    >
      {/* Subtle Filmic Grain & Deep Chamber Vignette */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 72% 64% at 50% 46%, rgba(28, 18, 56, 0.24) 0%, rgba(4, 6, 14, 0.68) 58%, #020205 100%)',
        }}
      />
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 splash-film-grain" />

      {/* Full-Viewport HiDPI Acoustic Canvas */}
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 block h-full w-full"
      />

      {/* Ambient Dual-Tone Halo */}
      <div
        ref={haloRef}
        aria-hidden="true"
        style={{ opacity: 0 }}
        className="pointer-events-none absolute inset-0 flex items-center justify-center"
      >
        <div
          className={`splash-ambient-breath absolute -ml-24 sm:-ml-36 h-[220px] w-[260px] sm:h-[300px] sm:w-[360px] rounded-full blur-[90px] ${meta.glowLeft}`}
        />
        <div
          className={`splash-ambient-breath absolute ml-24 sm:ml-36 h-[200px] w-[240px] sm:h-[280px] sm:w-[340px] rounded-full blur-[90px] ${meta.glowRight}`}
        />
      </div>

      {/* Top Subtle Brand Mark */}
      <div className="pointer-events-none fixed top-9 sm:top-12 left-0 right-0 flex items-center justify-center gap-4 px-6 opacity-70">
        <span className="h-px w-8 sm:w-12 bg-gradient-to-r from-transparent to-[#A855F7]/55" />
        <span
          className="font-mono text-[10px] font-medium uppercase tracking-[0.42em] text-[#CBD5E1]/80"
          style={{ fontStyle: 'normal' }}
        >
          DOVEXIO
        </span>
        <span className="h-px w-8 sm:w-12 bg-gradient-to-l from-transparent to-[#22D3EE]/55" />
      </div>

      {/* Center Section Reveal */}
      <div
        ref={centerRef}
        style={{ opacity: 0 }}
        className="relative z-10 flex flex-col items-center px-6 text-center will-change-transform"
      >
        <div
          ref={iconRingRef}
          style={{ opacity: 0 }}
          className="mb-6 flex h-16 w-16 sm:h-18 sm:w-18 items-center justify-center rounded-full border border-white/15 bg-white/[0.03] shadow-[0_0_40px_rgba(168,85,247,0.22)] backdrop-blur-sm"
        >
          <Icon className="h-7 w-7 sm:h-8 sm:w-8 text-[#F8FAFC]/92" strokeWidth={1.35} />
        </div>

        <div className="mb-2.5 flex items-center gap-2.5">
          <span
            className="h-1.5 w-1.5 rounded-full"
            style={{ backgroundColor: meta.dotColor, boxShadow: `0 0 10px ${meta.dotColor}` }}
          />
          <span
            className="font-mono text-[10px] font-medium uppercase tracking-[0.36em] text-[#CBD5E1]/80"
            style={{ fontStyle: 'normal' }}
          >
            {meta.eyebrow}
          </span>
        </div>

        <h2 className="font-display text-3xl sm:text-5xl font-bold italic tracking-[0.02em] text-[#F8FAFC]">
          {meta.title}
        </h2>

        <div
          ref={ruleRef}
          style={{ transform: 'scaleX(0)', opacity: 0 }}
          className="my-4 h-px w-20 sm:w-28 origin-center bg-gradient-to-r from-transparent via-white/50 to-transparent"
        />

        <p className="max-w-md font-display text-sm sm:text-base font-bold italic tracking-[0.03em] text-[#CBD5E1]/82">
          {meta.subtitle}
        </p>
      </div>

      {/* Bottom Precision Frequency HUD */}
      <div
        ref={freqHudRef}
        aria-hidden="true"
        style={{ opacity: 0 }}
        className="pointer-events-none fixed inset-x-0 bottom-[56px] sm:bottom-[64px] z-10 flex justify-center pb-[env(safe-area-inset-bottom)]"
      >
        <div className="flex w-[min(82vw,560px)] flex-col gap-[60px] sm:gap-[72px]">
          <div className="flex items-center justify-between text-[9px] font-mono uppercase tracking-[0.26em] text-[#94A3B8]/80">
            <div className="flex items-center gap-2" style={{ fontStyle: 'normal' }}>
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{ backgroundColor: meta.dotColor, boxShadow: `0 0 8px ${meta.dotColor}` }}
              />
              <span ref={recTimeRef} className="tabular-nums text-[#E2E8F0]/85">
                00:00.00
              </span>
            </div>
            <span className="hidden sm:inline text-[#94A3B8]/60" style={{ fontStyle: 'normal' }}>
              {meta.readout}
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

      {/* Skip Control */}
      <div className="fixed inset-x-0 bottom-4 sm:bottom-6 z-20 flex items-center justify-end px-5 sm:px-8 pb-[env(safe-area-inset-bottom)]">
        <button
          type="button"
          onClick={triggerExit}
          className="flex h-9 items-center rounded-full px-3 font-mono text-[10px] uppercase tracking-[0.28em] text-[#94A3B8]/75 hover:text-[#F8FAFC] transition-colors"
          style={{ fontStyle: 'normal' }}
        >
          Skip
        </button>
      </div>

      {/* Razor-Thin 1px Edge-to-Edge Progress Rail */}
      <div aria-hidden="true" className="fixed inset-x-0 bottom-0 h-[1.5px] bg-white/[0.06]">
        <div
          ref={progressBarRef}
          style={{ transform: 'scaleX(0)' }}
          className="h-full w-full origin-left bg-gradient-to-r from-[#A855F7] via-[#F8FAFC] to-[#22D3EE]"
        />
      </div>
    </div>
  );
};
