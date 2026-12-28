import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  Check,
  Download,
  Loader2,
  Power,
  RotateCcw,
  Sparkles,
  Wand2,
} from 'lucide-react';
import {
  DEFAULT_MASTER,
  EngineMeters,
  MASTER_PRESETS,
  MasterSettings,
  MixMetrics,
  Project,
  SmartMasterResult,
} from '../types/studio';
import { MASTER_LIBRARY_PRESETS } from '../lib/presetLibrary';
import { MASTERING_PROFILES } from '../lib/fxPresetsCatalog';
import { audioEngine } from '../lib/audioEngine';
import { analyzeAudioBufferMetrics, renderProjectOffline } from '../lib/wavExporter';
import { RotaryKnob } from './RotaryKnob';

interface MasteringWorkspaceProps {
  project: Project;
  metersRef: React.MutableRefObject<EngineMeters>;
  onUpdateMaster: (patch: Partial<MasterSettings>) => void;
  onOpenExport: () => void;
}

const TARGET_OPTIONS = [
  { id: 'streaming', label: 'Streaming (-14 LUFS)' },
  { id: 'club', label: 'Club / Loud (-9 LUFS)' },
  { id: 'youtube', label: 'Video / YouTube (-13 LUFS)' },
  { id: 'dynamic', label: 'Dynamic (-16 LUFS)' },
] as const;

export const MasteringWorkspace: React.FC<MasteringWorkspaceProps> = ({
  project,
  metersRef,
  onUpdateMaster,
  onOpenExport,
}) => {
  const m = project.master;
  const [targetPlatform, setTargetPlatform] =
    useState<'streaming' | 'club' | 'youtube' | 'dynamic'>('streaming');
  const [analyzing, setAnalyzing] = useState(false);
  const [measuredMetrics, setMeasuredMetrics] = useState<MixMetrics | null>(null);
  const [smartResult, setSmartResult] = useState<SmartMasterResult | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [appliedSmart, setAppliedSmart] = useState(false);

  const lufsTextRef = useRef<HTMLDivElement>(null);
  const peakTextRef = useRef<HTMLDivElement>(null);
  const grTextRef = useRef<HTMLDivElement>(null);
  const corrBarRef = useRef<HTMLDivElement>(null);
  const spectrumCanvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const meters = metersRef.current;

      if (lufsTextRef.current) {
        lufsTextRef.current.textContent =
          meters.estimatedLufs > -58 ? `${meters.estimatedLufs.toFixed(1)}` : '-inf';
      }
      if (peakTextRef.current) {
        peakTextRef.current.textContent =
          meters.masterPeakDb > -58 ? `${meters.masterPeakDb.toFixed(1)}` : '-inf';
      }
      if (grTextRef.current) {
        const gr = meters.limiterGrDb ?? 0;
        grTextRef.current.textContent = `${gr < -0.05 ? gr.toFixed(1) : '0.0'} dB`;
      }
      if (corrBarRef.current) {
        const corr = meters.phaseCorrelation ?? 1;
        const pct = Math.max(0, Math.min(100, ((corr + 1) / 2) * 100));
        corrBarRef.current.style.left = `${pct}%`;
      }

      const canvas = spectrumCanvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const w = canvas.width;
          const h = canvas.height;
          ctx.fillStyle = '#07090E';
          ctx.fillRect(0, 0, w, h);

          // Recessed OLED graticule lines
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
            const step = Math.max(1, Math.floor(bins.length / barCount));
            const barW = w / barCount;
            for (let i = 0; i < barCount; i++) {
              const db = bins[Math.min(bins.length - 1, Math.floor(Math.pow(i / barCount, 1.35) * bins.length * 0.85))];
              const norm = Math.max(0, Math.min(1, (db + 90) / 80));
              const bh = Math.max(2, norm * (h - 8));
              const x = i * barW + 1;
              const bw = Math.max(2, barW - 2);
              const color = i < 20 ? '#EF4444' : i < 46 ? '#3B82F6' : '#38BDF8';
              ctx.fillStyle = color;
              ctx.fillRect(x, h - bh, bw, bh);
              ctx.fillStyle = 'rgba(255,255,255,0.45)';
              ctx.fillRect(x, Math.max(1, h - bh - 2), bw, 1.5);
              void step;
            }
          }
        }
      }

      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [metersRef]);

  const runMixAnalysis = async () => {
    setAnalysisError(null);
    setAppliedSmart(false);
    setAnalyzing(true);
    try {
      const rendered = await renderProjectOffline(project, audioEngine.getAllAssetBuffers(), {
        sampleRate: 44100,
        bypassMasterFx: true,
        tailSeconds: 0.4,
      });
      const measured = analyzeAudioBufferMetrics(rendered);
      setMeasuredMetrics(measured);

      const res = await fetch('/api/studio/master', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...measured,
          genre: project.genre || 'pop',
          targetPlatform,
          trackCount: project.tracks.length,
          bpm: project.bpm,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Smart Mastering calibration unavailable offline.');
      }
      setSmartResult(data as SmartMasterResult);
    } catch (err) {
      setAnalysisError(
        err instanceof Error
          ? err.message
          : 'Analyzed mix locally; cloud calibration offline — use presets or manual dials below.'
      );
    } finally {
      setAnalyzing(false);
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#0B0D12] studio-grid-bg overflow-y-auto studio-scroll">
      {/* Top Mastering Console Header */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-[#303542] bg-[#151821] px-5 py-3.5">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#EF4444]/15 text-[#EF4444]">
            <Sparkles className="h-4.5 w-4.5" />
          </div>
          <div>
            <h1 className="font-display text-base font-bold text-[#F1F3F9]">
              Mastering Console · {project.name}
            </h1>
            <p className="text-xs text-[#9299AB]">
              Active chain: <span className="text-[#F1F3F9] font-medium">{m.presetName || 'Custom Master'}</span> · {project.bpm} BPM · {project.rootKey} {project.scale.replace('_', ' ')}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {/* Before / After Bypass */}
          <button
            type="button"
            onClick={() => onUpdateMaster({ bypassMasterFx: !m.bypassMasterFx })}
            className={`flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
              !m.bypassMasterFx
                ? 'border-[#22C55E]/60 bg-[#22C55E]/15 text-[#22C55E]'
                : 'border-[#303542] bg-[#20242F] text-[#9299AB]'
            }`}
            title="Compare Processed Master vs Bypassed Mix (Before/After)"
          >
            <Power className="h-3.5 w-3.5" />
            <span>{m.bypassMasterFx ? 'Bypassed (Before)' : 'Master Active (After)'}</span>
          </button>

          <button
            type="button"
            onClick={() => onUpdateMaster({ ...DEFAULT_MASTER, bypassMasterFx: false })}
            className="flex h-9 items-center gap-1.5 rounded-lg border border-[#303542] bg-[#20242F] px-3 text-xs font-medium text-[#9299AB] hover:text-[#F1F3F9] transition-colors whitespace-nowrap"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset</span>
          </button>

          <button
            type="button"
            onClick={onOpenExport}
            className="studio-brand-gradient flex h-9 items-center gap-1.5 rounded-lg px-4 text-xs font-semibold text-white hover:brightness-110 transition-all whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export Master</span>
          </button>
        </div>
      </div>

      {/* Main Content */}
      <div className="mx-auto w-full max-w-6xl p-4 sm:p-6 space-y-5">
        {/* Row 1: Real-time Spectrum & Measured Acoustics + Smart Analyze Panel */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Live Meters & Spectrum */}
          <div className="lg:col-span-7 rounded-2xl border border-[#303542] studio-rack-panel p-4 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-[#3B82F6]" />
                <span className="text-xs font-semibold text-[#F1F3F9]">
                  Real-Time Master Metering &amp; Spectrum
                </span>
              </div>
              <span className="font-mono text-[10px] text-[#646D82]">LIVE AUDIO BUS</span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 font-mono tabular-nums">
              <div className="rounded-xl border border-[#303542] studio-lcd p-3">
                <div className="font-sans text-[10px] text-[#9299AB]">Live LUFS</div>
                <div ref={lufsTextRef} className="mt-0.5 text-lg font-bold text-[#60A5FA]">
                  -inf
                </div>
              </div>
              <div className="rounded-xl border border-[#303542] studio-lcd p-3">
                <div className="font-sans text-[10px] text-[#9299AB]">True Peak</div>
                <div ref={peakTextRef} className="mt-0.5 text-lg font-bold text-[#F1F3F9]">
                  -inf
                </div>
              </div>
              <div className="rounded-xl border border-[#303542] studio-lcd p-3">
                <div className="font-sans text-[10px] text-[#9299AB]">Limiter GR</div>
                <div ref={grTextRef} className="mt-0.5 text-lg font-bold text-[#F87171]">
                  0.0 dB
                </div>
              </div>
              <div className="rounded-xl border border-[#303542] studio-lcd p-3">
                <div className="font-sans text-[10px] text-[#9299AB]">Phase Corr.</div>
                <div className="mt-2.5 relative h-2 rounded-full bg-[#1E293B]">
                  <div className="absolute left-1/2 top-0 bottom-0 w-px bg-[#64748B]" />
                  <div
                    ref={corrBarRef}
                    className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 h-3 w-1.5 rounded-full bg-[#22C55E]"
                    style={{ left: '100%' }}
                  />
                </div>
              </div>
            </div>

            <div className="overflow-hidden rounded-xl border border-[#303542] studio-lcd p-1.5">
              <canvas
                ref={spectrumCanvasRef}
                width={540}
                height={120}
                className="block w-full h-28 rounded-lg"
              />
            </div>
          </div>

          {/* Analyze Mix Panel */}
          <div className="lg:col-span-5 rounded-2xl border border-[#303542] studio-rack-panel p-4 flex flex-col justify-between space-y-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#F1F3F9]">
                  Mix Analysis &amp; Calibration
                </span>
                <select
                  value={targetPlatform}
                  onChange={(e) => setTargetPlatform(e.target.value as typeof targetPlatform)}
                  className="h-7 rounded-lg border border-[#303542] bg-[#0B0D12] px-2 text-[11px] text-[#F1F3F9] focus:border-[#3B82F6] focus:outline-none"
                  aria-label="Target loudness profile"
                >
                  {TARGET_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id} className="bg-[#151821]">
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={() => void runMixAnalysis()}
                disabled={analyzing}
                className="flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-[#2563EB] px-4 text-xs font-semibold text-white hover:bg-[#3B82F6] disabled:opacity-60 transition-all"
              >
                {analyzing ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Rendering &amp; Measuring Mix...</span>
                  </>
                ) : (
                  <>
                    <Wand2 className="h-4 w-4" />
                    <span>Analyze Mix</span>
                  </>
                )}
              </button>

              {analysisError && (
                <div className="rounded-lg border border-[#EF4444]/40 bg-[#EF4444]/10 px-3 py-2 text-[11px] text-[#F1F3F9]">
                  {analysisError}
                </div>
              )}

              {measuredMetrics ? (
                <div className="rounded-xl border border-[#303542] studio-lcd p-3 space-y-2">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[#9299AB]">
                    Measured Pre-Master Bounce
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
                      <div className="font-sans text-[10px] text-[#9299AB]">Crest</div>
                      <div className="font-semibold text-[#F1F3F9]">
                        {measuredMetrics.crestDb.toFixed(1)} dB
                      </div>
                    </div>
                  </div>
                  <div className="text-[10px] font-mono text-[#9299AB] tabular-nums">
                    Band Balance L/M/H: {Math.round(measuredMetrics.lowEnergyDb)} /{' '}
                    {Math.round(measuredMetrics.midEnergyDb)} /{' '}
                    {Math.round(measuredMetrics.highEnergyDb)} dB
                  </div>
                </div>
              ) : (
                <p className="text-xs text-[#9299AB] leading-relaxed">
                  Click Analyze Mix to measure actual integrated LUFS, true peak, crest factor, and low/mid/high balance across your rendered timeline. Works completely offline for metering.
                </p>
              )}
            </div>

            {smartResult && (
              <div className="rounded-xl border border-[#3B82F6]/45 bg-[#3B82F6]/10 p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#F1F3F9]">
                    {smartResult.presetName}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      onUpdateMaster({
                        ...smartResult.settings,
                        bypassMasterFx: false,
                        presetName: smartResult.presetName,
                      });
                      setAppliedSmart(true);
                    }}
                    className="flex items-center gap-1 rounded-lg bg-[#22C55E] px-2.5 py-1 text-[11px] font-semibold text-[#0B0D12] hover:brightness-110"
                  >
                    {appliedSmart ? <Check className="h-3 w-3" /> : null}
                    <span>{appliedSmart ? 'Applied' : 'Apply Mastering'}</span>
                  </button>
                </div>
                <p className="text-[11px] text-[#9299AB]">{smartResult.summary}</p>
              </div>
            )}
          </div>
        </div>

        {/* Row 2: 8 Named Mastering Profiles */}
        <section className="rounded-2xl border border-[#303542] studio-rack-panel p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-xs font-semibold text-[#F1F3F9]">
                Mastering Profiles (8 Real-Time DSP Chains)
              </span>
              <p className="text-[11px] text-[#646D82]">
                Works identically during live playback and 24-bit WAV export.
              </p>
            </div>
            <div className="flex items-center gap-3">
              <label className="flex items-center gap-2 text-[11px] text-[#9299AB]">
                <span>Intensity</span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={m.intensity ?? 1}
                  onChange={(e) => onUpdateMaster({ intensity: Number(e.target.value) })}
                  className="studio-slider w-24"
                />
                <span className="w-8 font-mono text-[#F1F3F9] tabular-nums" style={{ fontStyle: 'normal' }}>
                  {Math.round((m.intensity ?? 1) * 100)}%
                </span>
              </label>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {MASTERING_PROFILES.map((profile) => {
              const active =
                !m.bypassMasterFx &&
                (m.profileId === profile.id || m.presetName === profile.name);
              return (
                <button
                  key={profile.id}
                  type="button"
                  onClick={() =>
                    onUpdateMaster({
                      ...profile.settings,
                      profileId: profile.id,
                      presetName: profile.name,
                      intensity: m.intensity ?? 1,
                      bypassMasterFx: false,
                    })
                  }
                  className={`rounded-xl border p-3 text-left transition-all ${
                    active
                      ? 'border-[#3B82F6] bg-[#3B82F6]/18 text-[#F1F3F9] shadow-[0_0_16px_rgba(59,130,246,0.24)]'
                      : 'border-[#303542] bg-[#0B0D12] text-[#9299AB] hover:border-[#EF4444]/60 hover:text-[#F1F3F9]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#F1F3F9]">{profile.name}</span>
                    <span
                      className="font-mono text-[10px] font-semibold"
                      style={{ color: profile.accent, fontStyle: 'normal' }}
                    >
                      {profile.targetLufs} LUFS
                    </span>
                  </div>
                  <div className="mt-0.5 text-[10px] font-medium text-[#60A5FA]">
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
            <span className="text-[10px] text-[#646D82] shrink-0 mr-1">More:</span>
            {[
              ...Object.entries(MASTER_PRESETS).map(([id, p]) => ({
                id,
                name: p.label,
                settings: p.settings,
              })),
              ...MASTER_LIBRARY_PRESETS.slice(0, 6),
            ].map((p) => {
              const active = m.presetName === p.name && !m.bypassMasterFx;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() =>
                    onUpdateMaster({
                      ...p.settings,
                      bypassMasterFx: false,
                      presetName: p.name,
                    })
                  }
                  className={`rounded-lg border px-2.5 py-1 text-[10px] font-medium whitespace-nowrap shrink-0 transition-colors ${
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

        {/* Row 3: Manual Mastering Controls (EQ, Dynamics, Warmth & Stereo, Limiter) */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Master EQ */}
          <div className="rounded-2xl border border-[#303542] studio-rack-panel p-4 space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#9299AB]">
                Master EQ
              </span>
              <span className="h-1.5 w-1.5 rounded-full bg-[#3B82F6]" />
            </div>
            <div className="flex items-center justify-around">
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
          <div className="rounded-2xl border border-[#303542] studio-rack-panel p-4 space-y-4">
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
            <div className="flex items-center justify-around">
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
          <div className="rounded-2xl border border-[#303542] studio-rack-panel p-4 space-y-4">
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
            <div className="flex items-center justify-around">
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
          <div className="rounded-2xl border border-[#303542] studio-rack-panel p-4 space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#9299AB]">
                True-Peak Limiter
              </span>
              <span className="h-1.5 w-1.5 rounded-full bg-[#22C55E]" />
            </div>
            <div className="flex items-center justify-around">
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
      </div>
    </div>
  );
};
