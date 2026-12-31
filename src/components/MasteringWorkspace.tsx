import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Download,
  Loader2,
  Power,
  RotateCcw,
  Sliders,
  Sparkles,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  DEFAULT_MASTER,
  EngineMeters,
  MASTER_PRESETS,
  MasterSettings,
  MixMetrics,
  Project,
} from '../types/studio';
import { MASTER_LIBRARY_PRESETS } from '../lib/presetLibrary';
import { MASTERING_PROFILES } from '../lib/fxPresetsCatalog';
import { audioEngine } from '../lib/audioEngine';
import {
  analyzeAudioBufferMetrics,
  encodeAudioBufferToWav,
  normalizeBufferToTargetLufs,
  renderProjectOffline,
  triggerDownload,
} from '../lib/wavExporter';
import { RotaryKnob } from './RotaryKnob';

interface MasteringWorkspaceProps {
  project: Project;
  metersRef: React.MutableRefObject<EngineMeters>;
  onUpdateMaster: (patch: Partial<MasterSettings>) => void;
  onOpenExport: () => void;
}

const MASTER_VIEW_KEY = 'dovexio.masterView.v1';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function sanitizeFileSlug(name: string): string {
  return (name || 'dovexio-track')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48) || 'dovexio-track';
}

export const MasteringWorkspace: React.FC<MasteringWorkspaceProps> = ({
  project,
  metersRef,
  onUpdateMaster,
  onOpenExport,
}) => {
  const m = project.master;

  const [masterView, setMasterView] = useState<'simple' | 'pro'>(() => {
    try {
      const saved = window.localStorage.getItem(MASTER_VIEW_KEY);
      return saved === 'pro' ? 'pro' : 'simple';
    } catch {
      return 'simple';
    }
  });

  const [analyzing, setAnalyzing] = useState(false);
  const [autoBalancing, setAutoBalancing] = useState(false);
  const [exportingMaster, setExportingMaster] = useState(false);
  const [measuredMetrics, setMeasuredMetrics] = useState<MixMetrics | null>(null);
  const [autoSummary, setAutoSummary] = useState<string | null>(null);
  const [exportResult, setExportResult] = useState<string | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);

  const [monoCheck, setMonoCheck] = useState<boolean>(() => audioEngine.isMonoMonitor());
  const [dimCheck, setDimCheck] = useState<boolean>(() => audioEngine.isDimMonitor());
  const [refInfo, setRefInfo] = useState<{ name: string; duration: number } | null>(() =>
    audioEngine.getReferenceInfo()
  );
  const [monitorMode, setMonitorMode] = useState<'mix' | 'ref'>(() => audioEngine.getMonitorMode());
  const [refLoading, setRefLoading] = useState(false);
  const refInputRef = useRef<HTMLInputElement>(null);

  const lufsTextRef = useRef<HTMLDivElement>(null);
  const peakTextRef = useRef<HTMLDivElement>(null);
  const grTextRef = useRef<HTMLDivElement>(null);
  const corrBarRef = useRef<HTMLDivElement>(null);
  const spectrumCanvasRef = useRef<HTMLCanvasElement>(null);

  const activeProfile = useMemo(
    () =>
      MASTERING_PROFILES.find((p) => p.id === m.profileId || p.name === m.presetName) ??
      MASTERING_PROFILES[0],
    [m.profileId, m.presetName]
  );

  const targetLufs = activeProfile.targetLufs;

  useEffect(() => {
    try {
      window.localStorage.setItem(MASTER_VIEW_KEY, masterView);
    } catch {
      // ignore storage errors
    }
  }, [masterView]);

  useEffect(() => {
    let raf = 0;
    let prevTs = 0;
    let smoothCorr = 1;
    const smoothBins = new Float32Array(64);
    let lastLufs = '';
    let lastPeak = '';
    let lastGr = '';
    let settledIdleFrames = 0;

    // Unthrottled native refresh rate (60Hz / 90Hz / 120Hz / 144Hz) with dt-independent smoothing
    const tick = (ts: number) => {
      const dt = prevTs === 0 ? 1 / 60 : Math.min(0.05, Math.max(0.001, (ts - prevTs) / 1000));
      prevTs = ts;
      const meters = metersRef.current;

      const atkAlpha = 1 - Math.exp(-dt / 0.012);
      const relAlpha = 1 - Math.exp(-dt / 0.088);

      if (lufsTextRef.current) {
        const text = meters.estimatedLufs > -58 ? `${meters.estimatedLufs.toFixed(1)}` : '-inf';
        if (text !== lastLufs) {
          lastLufs = text;
          lufsTextRef.current.textContent = text;
        }
      }
      if (peakTextRef.current) {
        const text = meters.masterPeakDb > -58 ? `${meters.masterPeakDb.toFixed(1)}` : '-inf';
        if (text !== lastPeak) {
          lastPeak = text;
          peakTextRef.current.textContent = text;
        }
      }
      if (grTextRef.current) {
        const gr = meters.limiterGrDb ?? 0;
        const text = `${gr < -0.05 ? gr.toFixed(1) : '0.0'} dB`;
        if (text !== lastGr) {
          lastGr = text;
          grTextRef.current.textContent = text;
        }
      }
      if (corrBarRef.current) {
        const corr = Math.max(-1, Math.min(1, meters.phaseCorrelation ?? 1));
        smoothCorr += (corr - smoothCorr) * (1 - Math.exp(-dt / 0.032));
        corrBarRef.current.style.transform = `translate3d(${(smoothCorr * 48).toFixed(2)}%, 0, 0)`;
      }

      const isQuiet = (meters.masterPeakDb ?? -60) <= -57;
      if (isQuiet) {
        settledIdleFrames++;
      } else {
        settledIdleFrames = 0;
      }

      const canvas = spectrumCanvasRef.current;
      if (canvas && settledIdleFrames < 45) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const w = canvas.width;
          const h = canvas.height;
          ctx.fillStyle = '#07090E';
          ctx.fillRect(0, 0, w, h);

          ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
          ctx.lineWidth = 1;
          for (let g = 1; g < 4; g++) {
            const y = Math.round((h / 4) * g) + 0.5;
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(w, y);
            ctx.stroke();
          }

          if (meters.spectrum) {
            const bins = meters.spectrum;
            const barCount = 64;
            const barW = w / barCount;
            for (let i = 0; i < barCount; i++) {
              const db =
                bins[
                  Math.min(
                    bins.length - 1,
                    Math.floor(Math.pow(i / barCount, 1.35) * bins.length * 0.85)
                  )
                ];
              const tgt = isQuiet ? 0 : Math.max(0, Math.min(1, (db + 90) / 80));
              const cur = smoothBins[i];
              const norm = cur + (tgt - cur) * (tgt > cur ? atkAlpha : relAlpha);
              smoothBins[i] = norm;
              const bh = Math.max(2, norm * (h - 8));
              const x = i * barW + 1;
              const bw = Math.max(2, barW - 2);
              ctx.fillStyle = i < 20 ? '#EF4444' : i < 46 ? '#3B82F6' : '#38BDF8';
              ctx.fillRect(x, h - bh, bw, bh);
              ctx.fillStyle = 'rgba(255,255,255,0.45)';
              ctx.fillRect(x, Math.max(1, h - bh - 2), bw, 1.5);
            }
          }
        }
      }

      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [metersRef]);

  const toggleMono = () => {
    const next = !monoCheck;
    setMonoCheck(next);
    audioEngine.setMonoMonitor(next);
  };

  const toggleDim = () => {
    const next = !dimCheck;
    setDimCheck(next);
    audioEngine.setDimMonitor(next);
  };

  const handleToggleRefMode = (mode: 'mix' | 'ref') => {
    if (mode === 'ref' && !refInfo) return;
    setMonitorMode(mode);
    audioEngine.setMonitorMode(mode);
  };

  const handleRefFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setAnalysisError(null);
    setRefLoading(true);
    try {
      const loaded = await audioEngine.loadReferenceFile(file);
      setRefInfo(loaded);
      setMonitorMode('ref');
      audioEngine.setMonitorMode('ref');
    } catch {
      setAnalysisError('Could not read that reference audio file. Try WAV, MP3, or M4A.');
    } finally {
      setRefLoading(false);
    }
  };

  const runMixAnalysis = async (): Promise<MixMetrics | null> => {
    setAnalysisError(null);
    setAnalyzing(true);
    try {
      const rendered = await renderProjectOffline(project, audioEngine.getAllAssetBuffers(), {
        sampleRate: 44100,
        bypassMasterFx: true,
        tailSeconds: 0.4,
      });
      const measured = analyzeAudioBufferMetrics(rendered);
      setMeasuredMetrics(measured);
      return measured;
    } catch (err) {
      setAnalysisError(
        err instanceof Error
          ? err.message
          : 'Could not measure mix right now. Try again after adding or recording audio.'
      );
      return null;
    } finally {
      setAnalyzing(false);
    }
  };

  /**
   * Pure deterministic ITU-R BS.1770-4 DSP Auto-Balance (ZERO AI).
   * Analyzes the dry mix offline, then computes safe, musical EQ trims,
   * dynamic bus glue, input headroom trim, makeup gain, and true-peak ceiling
   * tailored to the selected mastering profile's target LUFS.
   */
  const runAutoBalanceDsp = async () => {
    setAnalysisError(null);
    setExportResult(null);
    setAutoBalancing(true);
    try {
      const measured = await runMixAnalysis();
      if (!measured) return;

      if (measured.estimatedLufs <= -52) {
        setAnalysisError('Your track is almost silent right now. Record or add a beat first, then tap Auto-Balance.');
        return;
      }

      const base = activeProfile.settings;
      const notes: string[] = [];

      // 1. Safe Input Headroom Trim (prevent crushing limiter if mix is already hot)
      let inputTrim = base.inputGainDb;
      if (measured.peakDb > -0.5) {
        const pull = clamp(-0.5 - measured.peakDb - 1.0, -6, -0.5);
        inputTrim = round1(pull);
        notes.push(`trimmed hot peaks ${inputTrim.toFixed(1)} dB`);
      } else if (measured.peakDb < -9) {
        const lift = clamp((-3 - measured.peakDb) * 0.55, 0.5, 5.0);
        inputTrim = round1(lift);
        notes.push(`lifted quiet mix +${inputTrim.toFixed(1)} dB`);
      }

      // 2. Deterministic Spectral Tilt Balancing (Low < 250 Hz, Mid 250-4000 Hz, High > 4000 Hz)
      const lowMinusMid = measured.lowEnergyDb - measured.midEnergyDb;
      const highMinusMid = measured.highEnergyDb - measured.midEnergyDb;

      let lowAdjust = 0;
      if (lowMinusMid > 5.0) {
        lowAdjust = -clamp((lowMinusMid - 4.5) * 0.45, 0.4, 2.6);
        notes.push(`tightened bass ${lowAdjust.toFixed(1)} dB`);
      } else if (lowMinusMid < -1.5) {
        lowAdjust = clamp((-1.0 - lowMinusMid) * 0.4, 0.4, 2.4);
        notes.push(`warmed lows +${lowAdjust.toFixed(1)} dB`);
      }

      let midAdjust = 0;
      if (measured.midEnergyDb > measured.lowEnergyDb && measured.midEnergyDb > measured.highEnergyDb + 9) {
        midAdjust = -1.0;
        notes.push('cleared mid buildup');
      }

      let highAdjust = 0;
      if (highMinusMid < -12.0) {
        highAdjust = clamp((-11.5 - highMinusMid) * 0.32, 0.5, 2.4);
        notes.push(`added air +${highAdjust.toFixed(1)} dB`);
      } else if (highMinusMid > -4.2) {
        highAdjust = -clamp((highMinusMid + 4.5) * 0.38, 0.4, 2.0);
        notes.push(`smoothed harsh highs ${highAdjust.toFixed(1)} dB`);
      }

      const eqLowGain = round1(clamp(base.eqLowGain + lowAdjust, -4.5, 4.5));
      const eqMidGain = round1(clamp(base.eqMidGain + midAdjust, -4.0, 4.0));
      const eqHighGain = round1(clamp(base.eqHighGain + highAdjust, -3.5, 4.5));

      // 3. Crest-factor-driven Bus Glue Compression
      let compThreshold = base.compThreshold;
      let compRatio = base.compRatio;
      if (measured.crestDb >= 14.5) {
        compThreshold = clamp(measured.rmsDb + 2.5, -24, -12);
        compRatio = round1(clamp(Math.max(base.compRatio, 2.6), 1.8, 3.6));
        notes.push(`tamed peaks (${compRatio.toFixed(1)}:1 glue)`);
      } else if (measured.crestDb <= 7.5) {
        compThreshold = clamp(measured.rmsDb + 6, -16, -6);
        compRatio = round1(Math.min(base.compRatio, 1.7));
        notes.push('kept dynamics open');
      } else {
        compThreshold = clamp(Math.round(measured.rmsDb + 4), -22, -10);
      }

      // 4. Gain-matched Makeup toward target LUFS (bounded safely so no distortion)
      const projectedLufsAfterInput = measured.estimatedLufs + inputTrim;
      const neededMakeup = clamp(targetLufs - projectedLufsAfterInput - 0.6, 0, 9.5);
      const makeupGain = round1(neededMakeup);

      const nextPatch: Partial<MasterSettings> = {
        ...base,
        profileId: activeProfile.id,
        presetName: activeProfile.name,
        inputGainDb: inputTrim,
        eqLowGain,
        eqMidGain,
        eqHighGain,
        compThreshold: round1(compThreshold),
        compRatio,
        makeupGain,
        limiterCeiling: base.limiterCeiling,
        subMonoEnabled: activeProfile.id !== 'natural',
        intensity: 1,
        bypassMasterFx: false,
      };

      onUpdateMaster(nextPatch);
      setAutoSummary(
        `Balanced to ${targetLufs} LUFS (${activeProfile.name})` +
          (notes.length ? `: ${notes.join(', ')}.` : ' with clean headroom.')
      );
    } finally {
      setAutoBalancing(false);
    }
  };

  /**
   * 1-Tap Offline Render + Precision 2-Pass BS.1770-4 Loudness Normalization + 24-bit WAV Download.
   */
  const handleDownloadMasteredWav = async () => {
    setAnalysisError(null);
    setExportResult(null);
    setExportingMaster(true);
    try {
      const rendered = await renderProjectOffline(project, audioEngine.getAllAssetBuffers(), {
        sampleRate: 44100,
        bypassMasterFx: m.bypassMasterFx,
        tailSeconds: 1.5,
      });

      const ceiling = m.bypassMasterFx ? -0.3 : m.limiterCeiling;
      if (!m.bypassMasterFx) {
        normalizeBufferToTargetLufs(rendered, targetLufs, ceiling);
      }

      const finalMetrics = analyzeAudioBufferMetrics(rendered);
      const blob = encodeAudioBufferToWav(rendered, 24);
      const suffix = m.bypassMasterFx ? 'raw-mix' : `${activeProfile.id}-master`;
      triggerDownload(blob, `${sanitizeFileSlug(project.name)}-${suffix}.wav`);

      setExportResult(
        `Saved 24-bit WAV · ${finalMetrics.estimatedLufs.toFixed(1)} LUFS · ${finalMetrics.peakDb.toFixed(1)} dBTP`
      );
    } catch (err) {
      setAnalysisError(
        err instanceof Error ? err.message : 'Could not export master WAV right now.'
      );
    } finally {
      setExportingMaster(false);
    }
  };

  const applyProfile = (profile: (typeof MASTERING_PROFILES)[number]) => {
    setAutoSummary(null);
    setExportResult(null);
    onUpdateMaster({
      ...profile.settings,
      profileId: profile.id,
      presetName: profile.name,
      intensity: m.intensity ?? 1,
      bypassMasterFx: false,
    });
  };

  const morePresets = useMemo(
    () => [
      ...Object.entries(MASTER_PRESETS).map(([id, p]) => ({
        id,
        name: p.label,
        settings: p.settings,
      })),
      ...MASTER_LIBRARY_PRESETS,
    ],
    []
  );

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#0B0D12] studio-grid-bg overflow-y-auto studio-scroll">
      {/* Hidden Reference Audio Input */}
      <input
        ref={refInputRef}
        type="file"
        accept="audio/*,.wav,.mp3,.m4a,.ogg,.flac"
        className="hidden"
        onChange={(e) => void handleRefFileSelect(e)}
      />

      {/* Top Mastering Console Header */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2.5 border-b border-[#303542]/90 bg-[#151821]/92 backdrop-blur-md px-3 py-3 sm:px-5 sm:py-3.5 shadow-[0_6px_18px_-10px_rgba(0,0,0,0.5)]">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#EF4444]/35 bg-gradient-to-br from-[#EF4444]/22 to-[#3B82F6]/15 text-[#F87171] shadow-[0_4px_14px_-4px_rgba(239,68,68,0.4)]">
            <Sparkles className="h-4.5 w-4.5" />
          </div>
          <div className="min-w-0">
            <h1 className="font-display text-sm sm:text-base font-bold tracking-tight text-[#F1F3F9] truncate">
              Mastering · {project.name}
            </h1>
            <p className="text-[11px] sm:text-xs text-[#9299AB] truncate">
              <span className="text-[#F1F3F9] font-semibold">{activeProfile.name}</span> · Target{' '}
              <span className="font-mono text-[#60A5FA] tabular-nums">{targetLufs} LUFS</span> · 100% Offline DSP
            </p>
          </div>
        </div>

        <div className="flex flex-wrap w-full sm:w-auto items-center gap-1.5 sm:gap-2">
          {/* Simple / Pro Toggle */}
          <div className="inline-flex h-9 items-center rounded-xl border border-[#303542] bg-[#0B0D12] p-0.5">
            <button
              type="button"
              onClick={() => setMasterView('simple')}
              className={`h-full rounded-lg px-2.5 text-[11px] font-semibold transition-all ${
                masterView === 'simple'
                  ? 'bg-[#3B82F6] text-white studio-glow-blue'
                  : 'text-[#9299AB] hover:text-[#F1F3F9]'
              }`}
            >
              Simple
            </button>
            <button
              type="button"
              onClick={() => setMasterView('pro')}
              className={`h-full rounded-lg px-2.5 text-[11px] font-semibold transition-all ${
                masterView === 'pro'
                  ? 'bg-[#3B82F6] text-white studio-glow-blue'
                  : 'text-[#9299AB] hover:text-[#F1F3F9]'
              }`}
            >
              Pro
            </button>
          </div>

          {/* Before / After Bypass */}
          <button
            type="button"
            onClick={() => onUpdateMaster({ bypassMasterFx: !m.bypassMasterFx })}
            className={`flex h-9 items-center justify-center gap-1.5 rounded-xl border px-2.5 sm:px-3 text-xs font-semibold transition-all whitespace-nowrap ${
              !m.bypassMasterFx
                ? 'border-[#22C55E]/60 bg-[#22C55E]/15 text-[#4ADE80] shadow-[0_0_14px_-4px_rgba(34,197,94,0.4)]'
                : 'border-[#303542] bg-[#20242F] text-[#9299AB]'
            }`}
            title="Compare Processed Master vs Dry Mix (Before/After)"
          >
            <Power className="h-3.5 w-3.5" />
            <span>{m.bypassMasterFx ? 'Raw Mix' : 'Master On'}</span>
          </button>

          {/* Quick Mono & Dim Checks */}
          <button
            type="button"
            onClick={toggleMono}
            className={`flex h-9 items-center justify-center rounded-lg border px-2.5 text-[11px] font-semibold transition-colors ${
              monoCheck
                ? 'border-[#F59E0B]/70 bg-[#F59E0B]/20 text-[#FBBF24]'
                : 'border-[#303542] bg-[#20242F] text-[#9299AB] hover:text-[#F1F3F9]'
            }`}
            title="Check your mix in Mono (catches phase issues on phones & clubs)"
          >
            MONO
          </button>

          <button
            type="button"
            onClick={toggleDim}
            className={`flex h-9 items-center justify-center gap-1 rounded-lg border px-2.5 text-[11px] font-semibold transition-colors ${
              dimCheck
                ? 'border-[#3B82F6]/70 bg-[#3B82F6]/20 text-[#60A5FA]'
                : 'border-[#303542] bg-[#20242F] text-[#9299AB] hover:text-[#F1F3F9]'
            }`}
            title="Lower monitor volume by -12 dB"
          >
            {dimCheck ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
            <span className="hidden sm:inline">DIM</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setAutoSummary(null);
              setExportResult(null);
              onUpdateMaster({ ...DEFAULT_MASTER, bypassMasterFx: false });
            }}
            className="flex h-9 items-center justify-center gap-1 rounded-lg border border-[#303542] bg-[#20242F] px-2.5 text-xs font-medium text-[#9299AB] hover:text-[#F1F3F9] transition-colors"
            title="Reset mastering chain"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={onOpenExport}
            className="flex h-9 items-center justify-center gap-1.5 rounded-lg border border-[#303542] bg-[#20242F] px-3 text-xs font-semibold text-[#F1F3F9] hover:border-[#3B82F6]/60 transition-colors whitespace-nowrap"
          >
            <Sliders className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">More Export Options</span>
            <span className="sm:hidden">Export</span>
          </button>
        </div>
      </div>

      {/* Main Content */}
      <div className="mx-auto w-full max-w-6xl p-3 pb-10 sm:p-6 space-y-4 sm:space-y-5">
        {/* Status Banners */}
        {analysisError && (
          <div className="rounded-xl border border-[#EF4444]/40 bg-[#EF4444]/12 px-4 py-2.5 text-xs text-[#F1F3F9]">
            {analysisError}
          </div>
        )}
        {autoSummary && (
          <div className="flex items-start gap-2.5 rounded-xl border border-[#22C55E]/40 bg-[#22C55E]/12 px-4 py-2.5 text-xs text-[#F1F3F9]">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[#22C55E] mt-0.5" />
            <span>{autoSummary}</span>
          </div>
        )}
        {exportResult && (
          <div className="flex items-start gap-2.5 rounded-xl border border-[#3B82F6]/45 bg-[#3B82F6]/12 px-4 py-2.5 text-xs text-[#F1F3F9]">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[#60A5FA] mt-0.5" />
            <span>{exportResult}</span>
          </div>
        )}

        {/* Row 1: Action Hero & Real-Time Metering */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Action Card (Auto-Balance + 1-Tap Master Download) */}
          <div className="lg:col-span-5 rounded-2xl border border-[#303542] studio-rack-panel p-4 flex flex-col justify-between gap-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#F1F3F9]">
                  One-Tap Studio Mastering
                </span>
                <span className="font-mono text-[10px] text-[#22C55E]">PURE OFFLINE DSP</span>
              </div>
              <p className="text-xs text-[#9299AB] leading-relaxed">
                1. Pick a style below. 2. Tap <strong className="text-[#F1F3F9]">Auto-Balance</strong> to measure your mix and dial EQ, glue, and ceiling automatically. 3. Download your normalized 24-bit WAV.
              </p>
            </div>

            <div className="space-y-2.5">
              {/* Intensity Slider */}
              <div className="flex items-center justify-between gap-3 rounded-xl border border-[#303542] bg-[#0B0D12] px-3 py-2.5">
                <span className="text-xs font-medium text-[#9299AB]">Master Strength</span>
                <div className="flex items-center gap-2.5">
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={m.intensity ?? 1}
                    onChange={(e) => onUpdateMaster({ intensity: Number(e.target.value) })}
                    className="studio-slider w-28 sm:w-32"
                  />
                  <span className="w-9 text-right font-mono text-xs font-semibold text-[#F1F3F9] tabular-nums">
                    {Math.round((m.intensity ?? 1) * 100)}%
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => void runAutoBalanceDsp()}
                  disabled={autoBalancing || analyzing || exportingMaster}
                  className="flex h-11 items-center justify-center gap-2 rounded-xl bg-[#2563EB] px-4 text-xs font-semibold text-white hover:bg-[#3B82F6] disabled:opacity-60 transition-all"
                >
                  {autoBalancing ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Balancing...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-4 w-4" />
                      <span>Auto-Balance</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => void handleDownloadMasteredWav()}
                  disabled={exportingMaster || autoBalancing}
                  className="studio-brand-gradient flex h-11 items-center justify-center gap-2 rounded-xl px-4 text-xs font-semibold text-white hover:brightness-110 disabled:opacity-60 transition-all"
                >
                  {exportingMaster ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Mastering WAV...</span>
                    </>
                  ) : (
                    <>
                      <Download className="h-4 w-4" />
                      <span>Download WAV ({targetLufs})</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {measuredMetrics && (
              <div className="rounded-xl border border-[#303542] studio-lcd p-3 space-y-1.5">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#9299AB]">
                  Dry Mix Measurement (Before Mastering)
                </div>
                <div className="grid grid-cols-3 gap-2 font-mono text-xs tabular-nums">
                  <div>
                    <div className="font-sans text-[10px] text-[#9299AB]">LUFS</div>
                    <div className="font-semibold text-[#60A5FA]">
                      {measuredMetrics.estimatedLufs.toFixed(1)}
                    </div>
                  </div>
                  <div>
                    <div className="font-sans text-[10px] text-[#9299AB]">True Peak</div>
                    <div className="font-semibold text-[#F1F3F9]">
                      {measuredMetrics.peakDb.toFixed(1)} dB
                    </div>
                  </div>
                  <div>
                    <div className="font-sans text-[10px] text-[#9299AB]">Dynamics</div>
                    <div className="font-semibold text-[#F1F3F9]">
                      {measuredMetrics.crestDb.toFixed(1)} dB
                    </div>
                  </div>
                </div>
                {masterView === 'pro' && (
                  <div className="text-[10px] font-mono text-[#9299AB] tabular-nums">
                    L/M/H Balance: {Math.round(measuredMetrics.lowEnergyDb)} /{' '}
                    {Math.round(measuredMetrics.midEnergyDb)} /{' '}
                    {Math.round(measuredMetrics.highEnergyDb)} dB
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Live Meters & Spectrum */}
          <div className="lg:col-span-7 rounded-2xl border border-[#303542] studio-rack-panel p-4 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-[#3B82F6]" />
                <span className="text-xs font-semibold text-[#F1F3F9]">
                  Live Loudness &amp; Spectrum
                </span>
              </div>
              <div className="flex items-center gap-2">
                {masterView === 'pro' && (
                  <button
                    type="button"
                    onClick={() => void runMixAnalysis()}
                    disabled={analyzing || autoBalancing}
                    className="rounded-lg border border-[#303542] bg-[#20242F] px-2.5 py-1 text-[10px] font-semibold text-[#9299AB] hover:text-[#F1F3F9] disabled:opacity-60 transition-colors"
                  >
                    {analyzing ? 'Measuring...' : 'Re-Measure Mix'}
                  </button>
                )}
                <span className="font-mono text-[10px] text-[#646D82]">LIVE BUS</span>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 font-mono tabular-nums">
              <div className="rounded-xl border border-[#303542] studio-lcd p-2.5 sm:p-3">
                <div className="font-sans text-[10px] text-[#9299AB]">Loudness (LUFS)</div>
                <div ref={lufsTextRef} className="mt-0.5 text-lg font-bold text-[#60A5FA]">
                  -inf
                </div>
              </div>
              <div className="rounded-xl border border-[#303542] studio-lcd p-2.5 sm:p-3">
                <div className="font-sans text-[10px] text-[#9299AB]">Peak Level</div>
                <div ref={peakTextRef} className="mt-0.5 text-lg font-bold text-[#F1F3F9]">
                  -inf
                </div>
              </div>
              <div className="rounded-xl border border-[#303542] studio-lcd p-2.5 sm:p-3">
                <div className="font-sans text-[10px] text-[#9299AB]">Limiter Work</div>
                <div ref={grTextRef} className="mt-0.5 text-lg font-bold text-[#F87171]">
                  0.0 dB
                </div>
              </div>
              <div className="rounded-xl border border-[#303542] studio-lcd p-2.5 sm:p-3">
                <div className="font-sans text-[10px] text-[#9299AB]">Stereo Phase</div>
                <div className="mt-2.5 relative h-2 overflow-hidden rounded-full bg-[#1E293B]">
                  <div className="absolute left-1/2 top-0 bottom-0 w-px bg-[#64748B]" />
                  <div
                    ref={corrBarRef}
                    className="pointer-events-none absolute inset-0 flex items-center justify-center will-change-transform"
                    style={{ transform: 'translate3d(48%, 0, 0)' }}
                  >
                    <div className="h-3 w-1.5 rounded-full bg-[#22C55E]" />
                  </div>
                </div>
              </div>
            </div>

            <div className="overflow-hidden rounded-xl border border-[#303542] studio-lcd p-1.5">
              <canvas
                ref={spectrumCanvasRef}
                width={540}
                height={120}
                className="block w-full h-24 sm:h-28 rounded-lg"
              />
            </div>

            {/* Optional Reference Track A/B */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#303542] bg-[#0B0D12]/80 px-3 py-2">
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-[#F1F3F9]">Reference A/B Compare</div>
                <div className="text-[10px] text-[#9299AB] truncate">
                  {refInfo
                    ? `${refInfo.name} (loudness matched)`
                    : 'Upload any released song to compare your master side-by-side.'}
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {refInfo && (
                  <div className="inline-flex h-8 items-center rounded-lg border border-[#303542] bg-[#151821] p-0.5">
                    <button
                      type="button"
                      onClick={() => handleToggleRefMode('mix')}
                      className={`h-full rounded-md px-2.5 text-[10px] font-semibold ${
                        monitorMode === 'mix' ? 'bg-[#3B82F6] text-white' : 'text-[#9299AB]'
                      }`}
                    >
                      My Mix
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleRefMode('ref')}
                      className={`h-full rounded-md px-2.5 text-[10px] font-semibold ${
                        monitorMode === 'ref' ? 'bg-[#F59E0B] text-[#0B0D12]' : 'text-[#9299AB]'
                      }`}
                    >
                      Ref
                    </button>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => refInputRef.current?.click()}
                  disabled={refLoading}
                  className="flex h-8 items-center gap-1.5 rounded-lg border border-[#303542] bg-[#20242F] px-2.5 text-[10px] font-semibold text-[#F1F3F9] hover:border-[#3B82F6]/60 transition-colors"
                >
                  {refLoading ? <Loader2 className="h-3 w-3 animate-spin" /> : <Upload className="h-3 w-3" />}
                  <span>{refInfo ? 'Change' : 'Load Ref'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Row 2: 10 Mastering Profiles */}
        <section className="rounded-2xl border border-[#303542] studio-rack-panel p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-xs font-semibold text-[#F1F3F9]">
                Pick Your Mastering Style ({MASTERING_PROFILES.length} Studio Chains)
              </span>
              <p className="text-[11px] text-[#646D82]">
                Each style sets EQ, compression, warmth, stereo width, and loudness target automatically.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 min-[360px]:grid-cols-2 md:grid-cols-5 gap-2.5">
            {MASTERING_PROFILES.map((profile) => {
              const active =
                !m.bypassMasterFx &&
                (m.profileId === profile.id || m.presetName === profile.name);
              return (
                <button
                  key={profile.id}
                  type="button"
                  onClick={() => applyProfile(profile)}
                  className={`rounded-xl border p-3 text-left transition-all ${
                    active
                      ? 'border-[#3B82F6] bg-[#3B82F6]/18 text-[#F1F3F9] shadow-[0_0_16px_rgba(59,130,246,0.24)]'
                      : 'border-[#303542] bg-[#0B0D12] text-[#9299AB] hover:border-[#EF4444]/60 hover:text-[#F1F3F9]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-xs font-bold text-[#F1F3F9] truncate">{profile.name}</span>
                    <span
                      className="font-mono text-[10px] font-semibold shrink-0"
                      style={{ color: profile.accent }}
                    >
                      {profile.targetLufs}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[10px] font-medium text-[#60A5FA] truncate">
                    {profile.tagline}
                  </div>
                  <p className="mt-1 text-[10px] leading-snug text-[#9299AB] line-clamp-2">
                    {profile.description}
                  </p>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pt-1 studio-scroll">
            <span className="text-[10px] text-[#646D82] shrink-0 mr-1">More Styles:</span>
            {morePresets.map((p) => {
              const active = m.presetName === p.name && !m.bypassMasterFx;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    setAutoSummary(null);
                    setExportResult(null);
                    onUpdateMaster({
                      ...p.settings,
                      bypassMasterFx: false,
                      presetName: p.name,
                    });
                  }}
                  className={`rounded-lg border px-2.5 py-1.5 text-[10px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? 'border-[#3B82F6] bg-[#3B82F6]/20 text-[#F1F3F9]'
                      : 'border-[#303542] bg-[#0B0D12] text-[#9299AB] hover:text-[#F1F3F9]'
                  }`}
                >
                  {p.name}
                </button>
              );
            })}
          </div>
        </section>

        {/* Row 3: Manual Mastering Controls (Pro View or expandable) */}
        {masterView === 'pro' ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Master EQ */}
            <div className="rounded-2xl border border-[#303542] studio-rack-panel p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#9299AB]">
                  Master EQ
                </span>
                <span className="h-1.5 w-1.5 rounded-full bg-[#3B82F6]" />
              </div>
              <p className="text-[10px] text-[#646D82]">Shape bass warmth, vocal body, and top air.</p>
              <div className="flex items-center justify-around pt-1">
                <RotaryKnob
                  label="Low"
                  size="sm"
                  accent="violet"
                  bipolar
                  value={m.eqLowGain}
                  min={-6}
                  max={6}
                  step={0.2}
                  defaultValue={0.4}
                  formatValue={(v) => `${v > 0 ? '+' : ''}${v.toFixed(1)}dB`}
                  onChange={(eqLowGain) => onUpdateMaster({ eqLowGain })}
                />
                <RotaryKnob
                  label="Mid"
                  size="sm"
                  accent="violet"
                  bipolar
                  value={m.eqMidGain}
                  min={-6}
                  max={6}
                  step={0.2}
                  defaultValue={0}
                  formatValue={(v) => `${v > 0 ? '+' : ''}${v.toFixed(1)}dB`}
                  onChange={(eqMidGain) => onUpdateMaster({ eqMidGain })}
                />
                <RotaryKnob
                  label="Air"
                  size="sm"
                  accent="cyan"
                  bipolar
                  value={m.eqHighGain}
                  min={-6}
                  max={6}
                  step={0.2}
                  defaultValue={0.8}
                  formatValue={(v) => `${v > 0 ? '+' : ''}${v.toFixed(1)}dB`}
                  onChange={(eqHighGain) => onUpdateMaster({ eqHighGain })}
                />
              </div>
            </div>

            {/* Bus Glue Compression */}
            <div className="rounded-2xl border border-[#303542] studio-rack-panel p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#9299AB]">
                  Bus Glue
                </span>
                <button
                  type="button"
                  onClick={() => onUpdateMaster({ multibandEnabled: !m.multibandEnabled })}
                  className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                    m.multibandEnabled
                      ? 'bg-[#3B82F6]/15 text-[#3B82F6]'
                      : 'bg-[#20242F] text-[#9299AB]'
                  }`}
                >
                  {m.multibandEnabled ? '3-Band ON' : 'Single Band'}
                </button>
              </div>
              <p className="text-[10px] text-[#646D82]">Gently locks drums and vocals together.</p>
              <div className="flex items-center justify-around pt-1">
                <RotaryKnob
                  label="Thresh"
                  size="sm"
                  accent="violet"
                  value={m.compThreshold}
                  min={-30}
                  max={-4}
                  step={0.5}
                  defaultValue={-14}
                  formatValue={(v) => `${v.toFixed(0)}dB`}
                  onChange={(compThreshold) => onUpdateMaster({ compThreshold })}
                />
                <RotaryKnob
                  label="Ratio"
                  size="sm"
                  accent="violet"
                  value={m.compRatio}
                  min={1.2}
                  max={6}
                  step={0.2}
                  defaultValue={2.0}
                  formatValue={(v) => `${v.toFixed(1)}:1`}
                  onChange={(compRatio) => onUpdateMaster({ compRatio })}
                />
              </div>
            </div>

            {/* Analog Warmth & Stereo Field */}
            <div className="rounded-2xl border border-[#303542] studio-rack-panel p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#9299AB]">
                  Tone &amp; Stereo
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateMaster({ subMonoEnabled: m.subMonoEnabled === false ? true : false })
                  }
                  className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                    m.subMonoEnabled !== false
                      ? 'bg-[#EF4444]/15 text-[#EF4444]'
                      : 'bg-[#20242F] text-[#9299AB]'
                  }`}
                >
                  Sub Mono {m.subMonoEnabled !== false ? 'ON' : 'OFF'}
                </button>
              </div>
              <p className="text-[10px] text-[#646D82]">Add tape color and control stereo width.</p>
              <div className="flex items-center justify-around pt-1">
                <RotaryKnob
                  label="Warmth"
                  size="sm"
                  accent="amber"
                  value={m.warmth}
                  min={0}
                  max={1}
                  step={0.02}
                  defaultValue={0.12}
                  formatValue={(v) => `${Math.round(v * 100)}%`}
                  onChange={(warmth) => onUpdateMaster({ warmth })}
                />
                <RotaryKnob
                  label="Width"
                  size="sm"
                  accent="cyan"
                  value={m.stereoWidth}
                  min={0.7}
                  max={1.4}
                  step={0.02}
                  defaultValue={1.05}
                  formatValue={(v) => `${Math.round(v * 100)}%`}
                  onChange={(stereoWidth) => onUpdateMaster({ stereoWidth })}
                />
              </div>
            </div>

            {/* Output Limiter & Makeup Gain */}
            <div className="rounded-2xl border border-[#303542] studio-rack-panel p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#9299AB]">
                  True-Peak Limiter
                </span>
                <span className="h-1.5 w-1.5 rounded-full bg-[#22C55E]" />
              </div>
              <p className="text-[10px] text-[#646D82]">Boost loudness without clipping peaks.</p>
              <div className="flex items-center justify-around pt-1">
                <RotaryKnob
                  label="Input"
                  size="sm"
                  accent="blue"
                  bipolar
                  value={m.inputGainDb ?? 0}
                  min={-12}
                  max={12}
                  step={0.5}
                  defaultValue={0}
                  formatValue={(v) => `${v > 0 ? '+' : ''}${v.toFixed(1)}dB`}
                  onChange={(inputGainDb) => onUpdateMaster({ inputGainDb })}
                />
                <RotaryKnob
                  label="Output"
                  size="sm"
                  accent="emerald"
                  value={m.makeupGain}
                  min={-3}
                  max={12}
                  step={0.2}
                  defaultValue={1.5}
                  formatValue={(v) => `${v > 0 ? '+' : ''}${v.toFixed(1)}dB`}
                  onChange={(makeupGain) => onUpdateMaster({ makeupGain })}
                />
                <RotaryKnob
                  label="Ceiling"
                  size="sm"
                  accent="emerald"
                  value={m.limiterCeiling}
                  min={-3}
                  max={-0.1}
                  step={0.1}
                  defaultValue={-1.0}
                  formatValue={(v) => `${v.toFixed(1)}dB`}
                  onChange={(limiterCeiling) => onUpdateMaster({ limiterCeiling })}
                />
              </div>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#303542] bg-[#151821] px-4 py-3">
            <span className="text-xs text-[#9299AB]">
              Want to tweak EQ, 3-band glue, tape warmth, stereo width, or limiter ceiling by hand?
            </span>
            <button
              type="button"
              onClick={() => setMasterView('pro')}
              className="rounded-lg border border-[#303542] bg-[#20242F] px-3 py-1.5 text-xs font-semibold text-[#F1F3F9] hover:border-[#3B82F6]/60 transition-colors"
            >
              Open Pro Controls
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
