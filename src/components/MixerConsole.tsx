import React, { useEffect, useRef, useState } from 'react';
import { Power, RotateCcw, Sliders, Upload, X } from 'lucide-react';
import {
  EngineMeters,
  MasterSettings,
  Project,
  ReverbSpaceId,
  Track,
} from '../types/studio';
import { audioEngine } from '../lib/audioEngine';
import { MASTER_LIBRARY_PRESETS, PresetDrawerCategory } from '../lib/presetLibrary';
import { ParametricEqCurve } from './ParametricEqCurve';
import { RotaryKnob } from './RotaryKnob';
import { HardwareFader } from './HardwareFader';

interface MixerConsoleProps {
  project: Project;
  selectedTrackId: string | null;
  metersRef: React.MutableRefObject<EngineMeters>;
  onSelectTrack: (trackId: string) => void;
  onUpdateTrack: (trackId: string, patch: Partial<Track>) => void;
  onUpdateMaster: (patch: Partial<MasterSettings>) => void;
  onOpenPresets?: (category: PresetDrawerCategory) => void;
}

export const MixerConsole: React.FC<MixerConsoleProps> = ({
  project,
  selectedTrackId,
  metersRef,
  onSelectTrack,
  onUpdateTrack,
  onUpdateMaster,
  onOpenPresets,
}) => {
  const meterRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const masterLRef = useRef<HTMLDivElement | null>(null);
  const masterRRef = useRef<HTMLDivElement | null>(null);
  const lufsRef = useRef<HTMLSpanElement | null>(null);
  const peakDbRef = useRef<HTMLSpanElement | null>(null);
  const grDbRef = useRef<HTMLSpanElement | null>(null);
  const grBarRef = useRef<HTMLDivElement | null>(null);
  const corrDotRef = useRef<HTMLDivElement | null>(null);
  const corrLabelRef = useRef<HTMLSpanElement | null>(null);
  const spectrumCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const refInputRef = useRef<HTMLInputElement | null>(null);

  const [inspectorTab, setInspectorTab] = useState<'track' | 'master'>('track');
  const [mobileInspectorOpen, setMobileInspectorOpen] = useState(false);
  const [monoOn, setMonoOn] = useState(() => audioEngine.isMonoMonitor());
  const [dimOn, setDimOn] = useState(() => audioEngine.isDimMonitor());
  const [refInfo, setRefInfo] = useState<{ name: string; duration: number } | null>(() =>
    audioEngine.getReferenceInfo()
  );
  const [monitorMode, setMonitorMode] = useState<'mix' | 'ref'>(() => audioEngine.getMonitorMode());

  const handleLoadReference = async (file: File) => {
    try {
      const info = await audioEngine.loadReferenceFile(file);
      setRefInfo(info);
      setMonitorMode('ref');
      audioEngine.setMonitorMode('ref');
    } catch {
      // Ignore unreadable file silently
    }
  };

  useEffect(() => {
    let raf = 0;
    let prevTs = 0;
    const smoothTracks: Record<string, number> = {};
    let smoothL = 0;
    let smoothR = 0;
    let smoothGr = 0;
    let smoothCorr = 1;
    const smoothBins = new Float32Array(40);
    let lastLufs = '';
    let lastPeak = '';
    let lastGr = '';
    let lastCorrText = '';
    let lastGrColor = '';
    let lastCorrColor = '';

    // Unthrottled native refresh rate (60Hz / 90Hz / 120Hz / 144Hz) with GPU-only transforms
    const draw = (ts: number) => {
      const dt = prevTs === 0 ? 1 / 60 : Math.min(0.05, Math.max(0.001, (ts - prevTs) / 1000));
      prevTs = ts;
      const m = metersRef.current;

      const atkAlpha = 1 - Math.exp(-dt / 0.012);
      const relAlpha = 1 - Math.exp(-dt / 0.082);
      const fastAlpha = 1 - Math.exp(-dt / 0.035);

      for (let tIdx = 0; tIdx < project.tracks.length; tIdx++) {
        const t = project.tracks[tIdx];
        const el = meterRefs.current[t.id];
        if (!el) continue;
        const target = Math.max(0, Math.min(1, m.tracks[t.id]?.peak ?? 0));
        const cur = smoothTracks[t.id] ?? 0;
        const next = cur + (target - cur) * (target > cur ? atkAlpha : relAlpha);
        const clamped = next < 0.0008 ? 0 : next;
        smoothTracks[t.id] = clamped;
        el.style.transform = `scaleY(${clamped.toFixed(4)})`;
      }

      const tgtL = Math.max(0, Math.min(1, m.masterLeft));
      smoothL += (tgtL - smoothL) * (tgtL > smoothL ? atkAlpha : relAlpha);
      if (smoothL < 0.0008) smoothL = 0;
      if (masterLRef.current) {
        masterLRef.current.style.transform = `scaleY(${smoothL.toFixed(4)})`;
      }

      const tgtR = Math.max(0, Math.min(1, m.masterRight));
      smoothR += (tgtR - smoothR) * (tgtR > smoothR ? atkAlpha : relAlpha);
      if (smoothR < 0.0008) smoothR = 0;
      if (masterRRef.current) {
        masterRRef.current.style.transform = `scaleY(${smoothR.toFixed(4)})`;
      }

      if (lufsRef.current) {
        const text = m.estimatedLufs <= -59 ? '-∞' : m.estimatedLufs.toFixed(1);
        if (text !== lastLufs) {
          lastLufs = text;
          lufsRef.current.textContent = text;
        }
      }
      if (peakDbRef.current) {
        const text = m.masterPeakDb <= -59 ? '-∞' : m.masterPeakDb.toFixed(1);
        if (text !== lastPeak) {
          lastPeak = text;
          peakDbRef.current.textContent = text;
        }
      }

      const gr = Math.min(0, m.limiterGrDb ?? 0);
      if (grDbRef.current) {
        const text = gr < -0.1 ? `${gr.toFixed(1)}` : '0.0';
        if (text !== lastGr) {
          lastGr = text;
          grDbRef.current.textContent = text;
        }
      }
      const tgtGr = Math.max(0, Math.min(1, Math.abs(gr) / 12));
      smoothGr += (tgtGr - smoothGr) * (tgtGr > smoothGr ? atkAlpha : relAlpha);
      if (smoothGr < 0.0008) smoothGr = 0;
      if (grBarRef.current) {
        grBarRef.current.style.transform = `scaleY(${smoothGr.toFixed(4)})`;
        const col = Math.abs(gr) > 6 ? '#FF4057' : '#EF4444';
        if (col !== lastGrColor) {
          lastGrColor = col;
          grBarRef.current.style.backgroundColor = col;
        }
      }

      const corr = Math.max(-1, Math.min(1, m.phaseCorrelation ?? 1));
      smoothCorr += (corr - smoothCorr) * fastAlpha;
      if (corrDotRef.current) {
        corrDotRef.current.style.transform = `translate3d(${(smoothCorr * 50).toFixed(2)}%, 0, 0)`;
        const col = corr < 0 ? '#FF4057' : corr < 0.3 ? '#F59E0B' : '#22C55E';
        if (col !== lastCorrColor) {
          lastCorrColor = col;
          corrDotRef.current.style.backgroundColor = col;
        }
      }
      if (corrLabelRef.current) {
        const text = `${corr >= 0 ? '+' : ''}${corr.toFixed(2)}`;
        if (text !== lastCorrText) {
          lastCorrText = text;
          corrLabelRef.current.textContent = text;
        }
      }

      const canvas = spectrumCanvasRef.current;
      if (canvas && m.spectrum && ((m.masterPeakDb ?? -60) > -57 || smoothBins[0] > 0.04)) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const w = canvas.width;
          const h = canvas.height;
          ctx.clearRect(0, 0, w, h);
          const bins = 40;
          const data = m.spectrum;
          const barW = w / bins;
          const quiet = (m.masterPeakDb ?? -60) <= -57;
          for (let i = 0; i < bins; i++) {
            const idx = Math.min(data.length - 1, Math.floor(Math.pow(i / bins, 1.8) * (data.length * 0.7)));
            const db = data[idx];
            const tgt = quiet ? 0.03 : Math.max(0.03, Math.min(1, (db + 90) / 72));
            const cur = smoothBins[i] || 0.03;
            const norm = cur + (tgt - cur) * (tgt > cur ? atkAlpha : relAlpha);
            smoothBins[i] = norm;
            const barH = norm * h;
            ctx.fillStyle = norm > 0.85 ? '#FF4057' : i % 2 === 0 ? '#3B82F6' : '#EF4444';
            ctx.globalAlpha = 0.25 + norm * 0.7;
            ctx.fillRect(i * barW + 1, h - barH, Math.max(1, barW - 2), barH);
          }
          ctx.globalAlpha = 1;
        }
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [project.tracks, metersRef]);

  const activeTrack = project.tracks.find((t) => t.id === selectedTrackId) ?? project.tracks[0];

  const resetChannel = (track: Track) => {
    onUpdateTrack(track.id, {
      volumeDb: 0,
      pan: 0,
      muted: false,
      solo: false,
      reverbSend: 0,
      delaySend: 0,
    });
  };

  return (
    <div className="flex h-full min-h-0 overflow-hidden bg-[#0B0D12] studio-grid-bg">
      {/* Channel Strips Console */}
      <div className="flex flex-1 min-w-0 items-stretch overflow-x-auto studio-scroll divide-x divide-[#303542]">
        {project.tracks.map((track) => {
          const isSelected = track.id === activeTrack?.id;
          return (
            <div
              key={track.id}
              onClick={() => onSelectTrack(track.id)}
              className={`relative flex w-34 shrink-0 flex-col justify-between p-2.5 cursor-pointer transition-colors ${
                isSelected
                  ? 'bg-[#20242F] shadow-[inset_0_2px_0_#3B82F6]'
                  : 'studio-rack-panel hover:bg-[#1B1F2B]'
              }`}
            >
              {/* Strip Header */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: track.color }}
                    />
                    <span className="truncate text-[11px] font-semibold text-[#F1F3F9]">
                      {track.name}
                    </span>
                  </div>
                  <div className="flex items-center gap-0.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      onClick={() => onUpdateTrack(track.id, { fxAllBypassed: !track.fxAllBypassed })}
                      className={`flex h-5 w-5 items-center justify-center rounded text-[9px] transition-colors ${
                        track.fxAllBypassed
                          ? 'text-[#646D82] bg-[#0B0D12]'
                          : 'text-[#22C55E] bg-[#22C55E]/15'
                      }`}
                      title={track.fxAllBypassed ? 'Enable channel FX' : 'Bypass channel FX'}
                      aria-label={`Bypass FX for ${track.name}`}
                    >
                      <Power className="h-2.5 w-2.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => resetChannel(track)}
                      className="flex h-5 w-5 items-center justify-center rounded text-[#646D82] hover:text-[#F1F3F9]"
                      title="Reset channel strip (0 dB, Center Pan)"
                      aria-label={`Reset ${track.name} channel`}
                    >
                      <RotateCcw className="h-2.5 w-2.5" />
                    </button>
                  </div>
                </div>

                {/* Stereo Pan Rotary + Sends */}
                <div className="flex justify-center pt-0.5" onClick={(e) => e.stopPropagation()}>
                  <RotaryKnob
                    label="Pan"
                    size="sm"
                    accent="cyan"
                    bipolar
                    value={track.pan}
                    min={-1}
                    max={1}
                    step={0.02}
                    defaultValue={0}
                    formatValue={(v) =>
                      Math.abs(v) < 0.03
                        ? 'C'
                        : v < 0
                          ? `L${Math.round(Math.abs(v) * 100)}`
                          : `R${Math.round(v * 100)}`
                    }
                    onChange={(pan) => onUpdateTrack(track.id, { pan })}
                  />
                </div>

                <div className="space-y-1 text-[10px] text-[#9299AB]" onClick={(e) => e.stopPropagation()}>
                  <label className="block">
                    <div className="flex justify-between tabular-nums">
                      <span>Rev</span>
                      <span className="font-mono text-[#F1F3F9]">{Math.round(track.reverbSend * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      value={track.reverbSend}
                      onChange={(e) => onUpdateTrack(track.id, { reverbSend: Number(e.target.value) })}
                      className="studio-slider studio-slider-cyan w-full"
                    />
                  </label>
                  <label className="block">
                    <div className="flex justify-between tabular-nums">
                      <span>Dly</span>
                      <span className="font-mono text-[#F1F3F9]">{Math.round(track.delaySend * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      value={track.delaySend}
                      onChange={(e) => onUpdateTrack(track.id, { delaySend: Number(e.target.value) })}
                      className="studio-slider studio-slider-cyan w-full"
                    />
                  </label>
                </div>
              </div>

              {/* Vertical Hardware Fader with dB Scale & Segmented LED Ladder Meter */}
              <div className="my-2 flex flex-1 min-h-[108px] items-center justify-center gap-2">
                <div className="flex h-24 flex-col justify-between text-right font-mono text-[8px] text-[#646D82] select-none">
                  <span>+6</span>
                  <span>0</span>
                  <span>-12</span>
                  <span>-36</span>
                </div>
                <div className="relative h-24 w-2.5 overflow-hidden rounded-sm border border-[#303542] studio-lcd p-[1px]">
                  <div
                    ref={(el) => {
                      meterRefs.current[track.id] = el;
                    }}
                    className="h-full w-full origin-bottom will-change-transform studio-led-mask"
                    style={{
                      transform: 'scaleY(0)',
                      background: 'linear-gradient(to top, #22C55E 0%, #22C55E 64%, #F59E0B 84%, #FF4057 100%)',
                    }}
                  />
                </div>
                <HardwareFader
                  value={track.volumeDb}
                  min={-36}
                  max={6}
                  step={0.5}
                  defaultValue={0}
                  accent={track.type === 'vocal' || track.armed ? 'red' : 'blue'}
                  height={98}
                  ariaLabel={`${track.name} fader`}
                  onChange={(volumeDb) => onUpdateTrack(track.id, { volumeDb })}
                />
              </div>

              {/* Recessed OLED dB Readout + M / S / R */}
              <div>
                <div className="mb-1.5 rounded-md border border-[#303542] studio-lcd py-0.5 text-center font-mono text-[10px] font-semibold text-[#F1F3F9] tabular-nums">
                  {track.volumeDb <= -35.5
                    ? '-∞ dB'
                    : `${track.volumeDb > 0 ? '+' : ''}${track.volumeDb.toFixed(1)} dB`}
                </div>
                <div className="flex items-center justify-center gap-1" onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    onClick={() => onUpdateTrack(track.id, { muted: !track.muted })}
                    className={`h-8 sm:h-6 flex-1 rounded-md text-[10px] font-bold transition-colors ${
                      track.muted
                        ? 'bg-[#F59E0B] text-[#0B0D12]'
                        : 'bg-[#0B0D12] text-[#9299AB] border border-[#303542] hover:text-[#F1F3F9]'
                    }`}
                  >
                    M
                  </button>
                  <button
                    type="button"
                    onClick={() => onUpdateTrack(track.id, { solo: !track.solo })}
                    className={`h-8 sm:h-6 flex-1 rounded-md text-[10px] font-bold transition-colors ${
                      track.solo
                        ? 'bg-[#22C55E] text-[#0B0D12]'
                        : 'bg-[#0B0D12] text-[#9299AB] border border-[#303542] hover:text-[#F1F3F9]'
                    }`}
                  >
                    S
                  </button>
                  {(track.type === 'vocal' || track.type === 'audio') && (
                    <button
                      type="button"
                      onClick={() => onUpdateTrack(track.id, { armed: !track.armed })}
                      className={`h-8 sm:h-6 flex-1 rounded-md text-[10px] font-bold transition-colors ${
                        track.armed
                          ? 'bg-[#FF4057] text-white'
                          : 'bg-[#0B0D12] text-[#9299AB] border border-[#303542] hover:text-[#FF4057]'
                      }`}
                    >
                      R
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}

        {/* Selected Track FX / Master EQ Inspector (Docked on lg+, Bottom Sheet on Mobile/Tablet) */}
        {activeTrack && (
          <>
            {mobileInspectorOpen && (
              <div
                className="fixed inset-0 z-40 bg-black/65 backdrop-blur-xs lg:hidden"
                onClick={() => setMobileInspectorOpen(false)}
                aria-hidden="true"
              />
            )}
            <div
              className={
                mobileInspectorOpen
                  ? 'fixed inset-x-0 bottom-0 z-50 flex max-h-[82dvh] flex-col rounded-t-3xl border-t border-[#303542] bg-[#151821] p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-2xl overflow-y-auto studio-scroll lg:static lg:z-auto lg:max-h-none lg:w-68 lg:rounded-none lg:border-t-0 lg:p-3.5 lg:shadow-none shrink-0'
                  : 'hidden lg:flex w-68 shrink-0 flex-col bg-[#151821] p-3.5 overflow-y-auto studio-scroll'
              }
            >
              {mobileInspectorOpen && (
                <div className="mb-3 flex flex-col gap-2 lg:hidden">
                  <div className="flex justify-center">
                    <div className="h-1 w-10 rounded-full bg-[#3E4556]" />
                  </div>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 min-w-0">
                      <Sliders className="h-4 w-4 text-[#3B82F6] shrink-0" />
                      <span className="truncate font-display text-xs font-semibold text-[#F1F3F9]">
                        Console EQ &amp; Dynamics — {activeTrack.name}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setMobileInspectorOpen(false)}
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#303542] bg-[#20242F] text-[#9299AB] hover:text-[#F1F3F9]"
                      aria-label="Close EQ and FX drawer"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              )}
              <div className="mb-2.5 flex items-center gap-1 rounded-lg border border-[#303542] bg-[#0B0D12] p-0.5 text-[10px] font-semibold">
                <button
                  type="button"
                  onClick={() => setInspectorTab('track')}
                  className={`flex-1 rounded-md py-1.5 sm:py-1 transition-colors ${
                  inspectorTab === 'track'
                    ? 'bg-[#20242F] text-[#F1F3F9]'
                    : 'text-[#646D82] hover:text-[#9299AB]'
                }`}
              >
                Track FX
              </button>
              <button
                type="button"
                onClick={() => setInspectorTab('master')}
                className={`flex-1 rounded-md py-1 transition-colors ${
                  inspectorTab === 'master'
                    ? 'bg-[#3B82F6]/20 text-[#60A5FA]'
                    : 'text-[#646D82] hover:text-[#9299AB]'
                }`}
              >
                Master EQ
              </button>
            </div>

            {inspectorTab === 'master' ? (
              <div className="space-y-2.5 text-[11px] text-[#9299AB]">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#F1F3F9]">Master Tone &amp; Glue</span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateMaster({
                        eqLowGain: 0,
                        eqMidGain: 0,
                        eqMidFreq: 1200,
                        eqHighGain: 0,
                      })
                    }
                    className="text-[10px] text-[#646D82] hover:text-[#60A5FA]"
                  >
                    Flat EQ
                  </button>
                </div>

                <ParametricEqCurve
                  eq={{
                    lowGain: project.master.eqLowGain,
                    midGain: project.master.eqMidGain,
                    midFreq: project.master.eqMidFreq,
                    highGain: project.master.eqHighGain,
                    highPassFreq: 20,
                  }}
                  bypassed={project.master.bypassMasterFx}
                  onChangeEq={(patch) =>
                    onUpdateMaster({
                      ...(patch.lowGain !== undefined ? { eqLowGain: Math.max(-6, Math.min(6, patch.lowGain)) } : {}),
                      ...(patch.midGain !== undefined ? { eqMidGain: Math.max(-6, Math.min(6, patch.midGain)) } : {}),
                      ...(patch.midFreq !== undefined ? { eqMidFreq: Math.max(400, Math.min(4000, patch.midFreq)) } : {}),
                      ...(patch.highGain !== undefined ? { eqHighGain: Math.max(-6, Math.min(6, patch.highGain)) } : {}),
                    })
                  }
                />

                <label className="block">
                  <div className="flex justify-between tabular-nums">
                    <span>Tape Warmth (4×)</span>
                    <span className="font-mono text-[#F1F3F9]">{Math.round(project.master.warmth * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={project.master.warmth}
                    onChange={(e) => onUpdateMaster({ warmth: Number(e.target.value) })}
                    className="studio-slider w-full"
                  />
                </label>

                <label className="block">
                  <div className="flex justify-between tabular-nums">
                    <span>Glue Threshold</span>
                    <span className="font-mono text-[#F1F3F9]">{project.master.compThreshold} dB</span>
                  </div>
                  <input
                    type="range"
                    min={-30}
                    max={-4}
                    step={1}
                    value={project.master.compThreshold}
                    onChange={(e) => onUpdateMaster({ compThreshold: Number(e.target.value) })}
                    className="studio-slider w-full"
                  />
                </label>

                <label className="block">
                  <div className="flex justify-between tabular-nums">
                    <span>Glue Ratio</span>
                    <span className="font-mono text-[#F1F3F9]">{project.master.compRatio.toFixed(1)}:1</span>
                  </div>
                  <input
                    type="range"
                    min={1.2}
                    max={6}
                    step={0.2}
                    value={project.master.compRatio}
                    onChange={(e) => onUpdateMaster({ compRatio: Number(e.target.value) })}
                    className="studio-slider w-full"
                  />
                </label>

                <label className="block">
                  <div className="flex justify-between tabular-nums">
                    <span>Makeup Gain</span>
                    <span className="font-mono text-[#F87171]">
                      {project.master.makeupGain > 0 ? '+' : ''}
                      {project.master.makeupGain.toFixed(1)} dB
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-3}
                    max={12}
                    step={0.5}
                    value={project.master.makeupGain}
                    onDoubleClick={() => onUpdateMaster({ makeupGain: 0 })}
                    onChange={(e) => onUpdateMaster({ makeupGain: Number(e.target.value) })}
                    className="studio-slider studio-slider-red w-full"
                  />
                </label>

                <label className="block">
                  <div className="flex justify-between tabular-nums">
                    <span>Reverb Decay</span>
                    <span className="font-mono text-[#F1F3F9]">{project.master.reverbDecay.toFixed(1)} s</span>
                  </div>
                  <input
                    type="range"
                    min={0.6}
                    max={4.5}
                    step={0.1}
                    value={project.master.reverbDecay}
                    onChange={(e) => onUpdateMaster({ reverbDecay: Number(e.target.value) })}
                    className="studio-slider studio-slider-red w-full"
                  />
                </label>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2 border-b border-[#303542] pb-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Sliders className="h-3.5 w-3.5 shrink-0 text-[#3B82F6]" />
                    <span className="truncate text-xs font-semibold text-[#F1F3F9]">
                      {activeTrack.name} · EQ &amp; FX
                    </span>
                  </div>
                  {onOpenPresets && (
                    <button
                      type="button"
                      onClick={() =>
                        onOpenPresets(
                          activeTrack.type === 'vocal'
                            ? 'vocals'
                            : activeTrack.type === 'drum'
                              ? 'drums'
                              : activeTrack.type === 'synth'
                                ? 'keys'
                                : 'all'
                        )
                      }
                      className="shrink-0 text-[10px] font-medium text-[#F87171] hover:underline"
                    >
                      Presets
                    </button>
                  )}
                </div>

                <ParametricEqCurve
                  eq={activeTrack.eq}
                  onChangeEq={(patch) =>
                    onUpdateTrack(activeTrack.id, { eq: { ...activeTrack.eq, ...patch } })
                  }
                />

                <div className="space-y-2 text-[11px] text-[#9299AB]">
                  <label className="block">
                    <div className="flex justify-between tabular-nums">
                      <span>Low (180 Hz)</span>
                      <span className="font-mono text-[#F1F3F9]">{activeTrack.eq.lowGain.toFixed(1)} dB</span>
                    </div>
                    <input
                      type="range"
                      min={-12}
                      max={12}
                      step={0.5}
                      value={activeTrack.eq.lowGain}
                      onDoubleClick={() => onUpdateTrack(activeTrack.id, { eq: { ...activeTrack.eq, lowGain: 0 } })}
                      onChange={(e) =>
                        onUpdateTrack(activeTrack.id, { eq: { ...activeTrack.eq, lowGain: Number(e.target.value) } })
                      }
                      className="studio-slider w-full"
                    />
                  </label>

                  <label className="block">
                    <div className="flex justify-between tabular-nums">
                      <span>Mid ({activeTrack.eq.midFreq} Hz)</span>
                      <span className="font-mono text-[#F1F3F9]">{activeTrack.eq.midGain.toFixed(1)} dB</span>
                    </div>
                    <input
                      type="range"
                      min={-12}
                      max={12}
                      step={0.5}
                      value={activeTrack.eq.midGain}
                      onDoubleClick={() => onUpdateTrack(activeTrack.id, { eq: { ...activeTrack.eq, midGain: 0 } })}
                      onChange={(e) =>
                        onUpdateTrack(activeTrack.id, { eq: { ...activeTrack.eq, midGain: Number(e.target.value) } })
                      }
                      className="studio-slider w-full"
                    />
                  </label>

                  <label className="block">
                    <div className="flex justify-between tabular-nums">
                      <span>High (6 kHz)</span>
                      <span className="font-mono text-[#F1F3F9]">{activeTrack.eq.highGain.toFixed(1)} dB</span>
                    </div>
                    <input
                      type="range"
                      min={-12}
                      max={12}
                      step={0.5}
                      value={activeTrack.eq.highGain}
                      onDoubleClick={() => onUpdateTrack(activeTrack.id, { eq: { ...activeTrack.eq, highGain: 0 } })}
                      onChange={(e) =>
                        onUpdateTrack(activeTrack.id, { eq: { ...activeTrack.eq, highGain: Number(e.target.value) } })
                      }
                      className="studio-slider w-full"
                    />
                  </label>

                  <label className="block">
                    <div className="flex justify-between tabular-nums">
                      <span>High-Pass</span>
                      <span className="font-mono text-[#F1F3F9]">{activeTrack.eq.highPassFreq} Hz</span>
                    </div>
                    <input
                      type="range"
                      min={20}
                      max={300}
                      step={5}
                      value={activeTrack.eq.highPassFreq}
                      onChange={(e) =>
                        onUpdateTrack(activeTrack.id, {
                          eq: { ...activeTrack.eq, highPassFreq: Number(e.target.value) },
                        })
                      }
                      className="studio-slider w-full"
                    />
                  </label>
                </div>

                <div className="border-t border-[#303542] pt-2.5 space-y-2 text-[11px] text-[#9299AB]">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-[#F1F3F9]">Compressor</span>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateTrack(activeTrack.id, {
                          comp: { ...activeTrack.comp, enabled: !activeTrack.comp.enabled },
                        })
                      }
                      className={`rounded-md px-2 py-0.5 text-[10px] font-semibold transition-colors ${
                        activeTrack.comp.enabled
                          ? 'bg-[#22C55E] text-[#0B0D12]'
                          : 'bg-[#0B0D12] text-[#646D82] border border-[#303542]'
                      }`}
                    >
                      {activeTrack.comp.enabled ? 'On' : 'Off'}
                    </button>
                  </div>
                  <label className="block">
                    <div className="flex justify-between tabular-nums">
                      <span>Threshold</span>
                      <span className="font-mono text-[#F1F3F9]">{activeTrack.comp.threshold} dB</span>
                    </div>
                    <input
                      type="range"
                      min={-40}
                      max={0}
                      step={1}
                      value={activeTrack.comp.threshold}
                      onChange={(e) =>
                        onUpdateTrack(activeTrack.id, {
                          comp: { ...activeTrack.comp, threshold: Number(e.target.value) },
                        })
                      }
                      className="studio-slider w-full"
                    />
                  </label>
                  <label className="block">
                    <div className="flex justify-between tabular-nums">
                      <span>Ratio</span>
                      <span className="font-mono text-[#F1F3F9]">{activeTrack.comp.ratio.toFixed(1)}:1</span>
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={10}
                      step={0.5}
                      value={activeTrack.comp.ratio}
                      onChange={(e) =>
                        onUpdateTrack(activeTrack.id, {
                          comp: { ...activeTrack.comp, ratio: Number(e.target.value) },
                        })
                      }
                      className="studio-slider w-full"
                    />
                  </label>
                </div>

                {/* Kick Sidechain Ducking */}
                <div className="border-t border-[#303542] pt-2.5 space-y-2 text-[11px] text-[#9299AB]">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-[#F1F3F9]">Kick Sidechain</span>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateTrack(activeTrack.id, {
                          sidechain: {
                            enabled: !activeTrack.sidechain?.enabled,
                            amount: activeTrack.sidechain?.amount ?? 0.55,
                            releaseMs: activeTrack.sidechain?.releaseMs ?? 170,
                          },
                        })
                      }
                      className={`rounded-md px-2 py-0.5 text-[10px] font-semibold transition-colors ${
                        activeTrack.sidechain?.enabled
                          ? 'bg-[#EF4444] text-white'
                          : 'bg-[#0B0D12] text-[#646D82] border border-[#303542]'
                      }`}
                    >
                      {activeTrack.sidechain?.enabled ? 'On' : 'Off'}
                    </button>
                  </div>
                  {activeTrack.sidechain?.enabled && (
                    <>
                      <label className="block">
                        <div className="flex justify-between tabular-nums">
                          <span>Duck Depth</span>
                          <span className="font-mono text-[#F1F3F9]">
                            {Math.round((activeTrack.sidechain?.amount ?? 0.55) * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.1}
                          max={1}
                          step={0.02}
                          value={activeTrack.sidechain?.amount ?? 0.55}
                          onChange={(e) =>
                            onUpdateTrack(activeTrack.id, {
                              sidechain: {
                                enabled: true,
                                amount: Number(e.target.value),
                                releaseMs: activeTrack.sidechain?.releaseMs ?? 170,
                              },
                            })
                          }
                          className="studio-slider studio-slider-cyan w-full"
                        />
                      </label>
                      <label className="block">
                        <div className="flex justify-between tabular-nums">
                          <span>Pump Release</span>
                          <span className="font-mono text-[#F1F3F9]">
                            {activeTrack.sidechain?.releaseMs ?? 170} ms
                          </span>
                        </div>
                        <input
                          type="range"
                          min={60}
                          max={400}
                          step={10}
                          value={activeTrack.sidechain?.releaseMs ?? 170}
                          onChange={(e) =>
                            onUpdateTrack(activeTrack.id, {
                              sidechain: {
                                enabled: true,
                                amount: activeTrack.sidechain?.amount ?? 0.55,
                                releaseMs: Number(e.target.value),
                              },
                            })
                          }
                          className="studio-slider studio-slider-cyan w-full"
                        />
                      </label>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>
          </>
        )}
      </div>

      {/* Visually Distinct Master Channel Strip */}
      <div className="flex w-64 sm:w-80 shrink-0 flex-col justify-between border-l border-[#3B82F6]/45 studio-rack-panel p-3 sm:p-3.5">
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-1.5">
            <div className="flex items-center gap-2 min-w-0">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-gradient-to-tr from-[#EF4444] to-[#3B82F6]" />
              <span className="font-display text-xs font-bold tracking-tight text-[#F1F3F9] truncate">
                Master Bus
              </span>
            </div>
            <div className="flex items-center gap-1">
              {activeTrack && (
                <button
                  type="button"
                  onClick={() => setMobileInspectorOpen(true)}
                  className="lg:hidden flex items-center gap-1 rounded-md border border-[#3B82F6]/55 bg-[#3B82F6]/15 px-1.5 py-0.5 text-[9px] font-bold text-[#60A5FA]"
                  title="Open Track FX & Master EQ"
                >
                  <Sliders className="h-2.5 w-2.5" />
                  <span>EQ</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  const next = !monoOn;
                  setMonoOn(next);
                  audioEngine.setMonoMonitor(next);
                }}
                className={`rounded-md px-1.5 py-0.5 text-[9px] font-bold transition-colors ${
                  monoOn
                    ? 'bg-[#3B82F6] text-white'
                    : 'bg-[#0B0D12] text-[#646D82] border border-[#303542] hover:text-[#F1F3F9]'
                }`}
              >
                MONO
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = !dimOn;
                  setDimOn(next);
                  audioEngine.setDimMonitor(next);
                }}
                className={`rounded-md px-1.5 py-0.5 text-[9px] font-bold transition-colors ${
                  dimOn
                    ? 'bg-[#EF4444] text-white'
                    : 'bg-[#0B0D12] text-[#646D82] border border-[#303542] hover:text-[#F1F3F9]'
                }`}
              >
                DIM
              </button>
              <button
                type="button"
                onClick={() => onUpdateMaster({ bypassMasterFx: !project.master.bypassMasterFx })}
                className={`rounded-md px-1.5 py-0.5 text-[9px] font-semibold transition-colors ${
                  project.master.bypassMasterFx
                    ? 'bg-[#20242F] text-[#9299AB]'
                    : 'bg-[#22C55E]/20 text-[#22C55E]'
                }`}
              >
                {project.master.bypassMasterFx ? 'Bypass' : 'FX On'}
              </button>
            </div>
          </div>

          {/* Reference Track A/B */}
          <div className="flex items-center gap-1 text-[10px]">
            <input
              ref={refInputRef}
              type="file"
              accept="audio/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleLoadReference(file);
                e.currentTarget.value = '';
              }}
            />
            {refInfo ? (
              <>
                <div className="flex rounded-lg border border-[#303542] bg-[#0B0D12] p-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setMonitorMode('mix');
                      audioEngine.setMonitorMode('mix');
                    }}
                    className={`rounded-md px-1.5 py-0.5 text-[9px] font-bold ${
                      monitorMode === 'mix' ? 'bg-[#22C55E] text-[#0B0D12]' : 'text-[#646D82]'
                    }`}
                  >
                    MIX
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMonitorMode('ref');
                      audioEngine.setMonitorMode('ref');
                    }}
                    className={`rounded-md px-1.5 py-0.5 text-[9px] font-bold ${
                      monitorMode === 'ref' ? 'bg-[#3B82F6] text-white' : 'text-[#646D82]'
                    }`}
                  >
                    REF
                  </button>
                </div>
                <span className="truncate flex-1 text-[9px] text-[#9299AB]" title={refInfo.name}>
                  {refInfo.name}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    audioEngine.clearReferenceTrack();
                    setRefInfo(null);
                    setMonitorMode('mix');
                  }}
                  className="text-[#646D82] hover:text-[#FF4057]"
                  aria-label="Remove reference track"
                >
                  <X className="h-3 w-3" />
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => refInputRef.current?.click()}
                className="flex w-full items-center justify-center gap-1 rounded-lg border border-dashed border-[#303542] bg-[#0B0D12] py-1 text-[10px] text-[#9299AB] hover:border-[#3B82F6] hover:text-[#60A5FA] transition-colors"
              >
                <Upload className="h-3 w-3" />
                <span>Load A/B Reference Track</span>
              </button>
            )}
          </div>

          <canvas
            ref={spectrumCanvasRef}
            width={240}
            height={52}
            className="h-12 w-full rounded-lg border border-[#303542] studio-lcd"
          />

          <div className="flex items-center gap-2 text-[9px] text-[#646D82]">
            <span>-1</span>
            <div className="relative h-1.5 flex-1 overflow-hidden rounded-full studio-lcd border border-[#303542]">
              <div className="absolute left-1/2 top-0 bottom-0 w-px bg-[#303542]" />
              <div
                ref={corrDotRef}
                className="pointer-events-none absolute inset-0 flex items-center justify-center will-change-transform"
                style={{ transform: 'translate3d(48%, 0, 0)' }}
              >
                <div className="h-2.5 w-1.5 rounded-sm bg-[#22C55E]" />
              </div>
            </div>
            <span>+1</span>
            <span ref={corrLabelRef} className="w-8 text-right font-mono tabular-nums text-[#9299AB]">
              +1.00
            </span>
          </div>

          <div className="grid grid-cols-3 gap-1.5 font-mono tabular-nums text-[11px]">
            <div className="rounded-lg border border-[#303542] studio-lcd px-2 py-1">
              <div className="font-sans text-[9px] text-[#9299AB]">LUFS</div>
              <span ref={lufsRef} className="text-xs font-semibold text-[#60A5FA]">
                -∞
              </span>
            </div>
            <div className="rounded-lg border border-[#303542] studio-lcd px-2 py-1">
              <div className="font-sans text-[9px] text-[#9299AB]">Peak dB</div>
              <span ref={peakDbRef} className="text-xs font-semibold text-[#F1F3F9]">
                -∞
              </span>
            </div>
            <div className="rounded-lg border border-[#303542] studio-lcd px-2 py-1">
              <div className="font-sans text-[9px] text-[#9299AB]">Lim GR</div>
              <span ref={grDbRef} className="text-xs font-semibold text-[#F87171]">
                0.0
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <select
              value={project.master.presetName || 'Studio Default'}
              onChange={(e) => {
                const entry = MASTER_LIBRARY_PRESETS.find((p) => p.name === e.target.value);
                if (entry) onUpdateMaster(entry.settings);
              }}
              className="flex-1 rounded-lg border border-[#303542] bg-[#0B0D12] px-2 py-1 text-[11px] text-[#F1F3F9] focus:outline-none"
              aria-label="Master bus preset"
            >
              {!MASTER_LIBRARY_PRESETS.some((p) => p.name === (project.master.presetName || 'Studio Default')) && (
                <option value={project.master.presetName || 'Studio Default'}>
                  {project.master.presetName || 'Studio Default'}
                </option>
              )}
              {MASTER_LIBRARY_PRESETS.map((preset) => (
                <option key={preset.id} value={preset.name}>
                  {preset.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-1 text-[10px]">
            <button
              type="button"
              onClick={() => onUpdateMaster({ multibandEnabled: !project.master.multibandEnabled })}
              className={`rounded-md border px-1.5 py-0.5 font-semibold whitespace-nowrap ${
                project.master.multibandEnabled
                  ? 'border-[#22C55E]/55 bg-[#22C55E]/15 text-[#22C55E]'
                  : 'border-[#303542] bg-[#0B0D12] text-[#646D82] hover:text-[#F1F3F9]'
              }`}
            >
              LR4 {project.master.multibandEnabled ? 'ON' : 'OFF'}
            </button>

            <button
              type="button"
              onClick={() => onUpdateMaster({ subMonoEnabled: project.master.subMonoEnabled === false })}
              className={`rounded-md border px-1.5 py-0.5 font-semibold whitespace-nowrap ${
                project.master.subMonoEnabled !== false
                  ? 'border-[#3B82F6]/55 bg-[#3B82F6]/15 text-[#60A5FA]'
                  : 'border-[#303542] bg-[#0B0D12] text-[#646D82] hover:text-[#F1F3F9]'
              }`}
            >
              Sub Mono
            </button>

            <select
              value={project.master.reverbSpace ?? 'plate'}
              onChange={(e) => onUpdateMaster({ reverbSpace: e.target.value as ReverbSpaceId })}
              className="rounded-md border border-[#303542] bg-[#0B0D12] px-1 py-0.5 text-[10px] text-[#F1F3F9] focus:outline-none"
              aria-label="Reverb space"
            >
              <option value="plate">Plate</option>
              <option value="hall">Hall</option>
              <option value="room">Room</option>
              <option value="shimmer">Shimmer</option>
            </select>
          </div>

          <div className="flex items-center justify-between gap-1 text-[10px]">
            <button
              type="button"
              onClick={() => onUpdateMaster({ delayPingPong: project.master.delayPingPong === false })}
              className={`rounded-md border px-1.5 py-0.5 font-semibold whitespace-nowrap ${
                project.master.delayPingPong !== false
                  ? 'border-[#EF4444]/55 bg-[#EF4444]/15 text-[#F87171]'
                  : 'border-[#303542] bg-[#0B0D12] text-[#646D82] hover:text-[#F1F3F9]'
              }`}
            >
              {project.master.delayPingPong !== false ? 'Ping-Pong' : 'Mono Dly'}
            </button>
            <select
              value={project.master.delayTimeBeats}
              onChange={(e) => onUpdateMaster({ delayTimeBeats: Number(e.target.value) })}
              className="rounded-md border border-[#303542] bg-[#0B0D12] px-1 py-0.5 font-mono text-[10px] text-[#F1F3F9] focus:outline-none"
              aria-label="Delay sync note value"
            >
              <option value={0.25}>1/16</option>
              <option value={0.375}>3/16</option>
              <option value={0.5}>1/8</option>
              <option value={0.75}>3/8</option>
              <option value={1}>1/4</option>
            </select>
          </div>
        </div>

        <div className="mt-2 flex items-end gap-2.5">
          <div className="flex h-22 items-end gap-1 rounded-lg border border-[#303542] studio-lcd p-1.5">
            <div className="relative h-full w-2 overflow-hidden rounded-sm bg-[#06080C]">
              <div
                ref={masterLRef}
                className="h-full w-full origin-bottom will-change-transform studio-led-mask"
                style={{
                  transform: 'scaleY(0)',
                  background: 'linear-gradient(to top, #22C55E 0%, #22C55E 65%, #F59E0B 85%, #FF4057 100%)',
                }}
              />
            </div>
            <div className="relative h-full w-2 overflow-hidden rounded-sm bg-[#06080C]">
              <div
                ref={masterRRef}
                className="h-full w-full origin-bottom will-change-transform studio-led-mask"
                style={{
                  transform: 'scaleY(0)',
                  background: 'linear-gradient(to top, #22C55E 0%, #22C55E 65%, #F59E0B 85%, #FF4057 100%)',
                }}
              />
            </div>
            <div className="relative h-full w-1.5 overflow-hidden rounded-sm bg-[#06080C]">
              <div
                ref={grBarRef}
                className="h-full w-full origin-top will-change-transform studio-led-mask"
                style={{ transform: 'scaleY(0)', backgroundColor: '#EF4444' }}
              />
            </div>
          </div>

          <HardwareFader
            value={project.master.volumeDb}
            min={-24}
            max={6}
            step={0.5}
            defaultValue={0}
            accent="master"
            height={88}
            ariaLabel="Master output fader"
            onChange={(volumeDb) => onUpdateMaster({ volumeDb })}
          />

          <div className="flex-1 space-y-1.5 text-[10px] text-[#9299AB]">
            <label className="block">
              <div className="flex justify-between tabular-nums">
                <span>Stereo Width</span>
                <span className="font-mono text-[#F1F3F9]">{Math.round(project.master.stereoWidth * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.5}
                max={1.5}
                step={0.02}
                value={project.master.stereoWidth}
                onDoubleClick={() => onUpdateMaster({ stereoWidth: 1.0 })}
                onChange={(e) => onUpdateMaster({ stereoWidth: Number(e.target.value) })}
                className="studio-slider studio-slider-cyan w-full"
              />
            </label>
            <label className="block">
              <div className="flex justify-between tabular-nums">
                <span>Ceiling</span>
                <span className="font-mono text-[#F1F3F9]">{project.master.limiterCeiling.toFixed(1)} dB</span>
              </div>
              <input
                type="range"
                min={-3}
                max={-0.1}
                step={0.1}
                value={project.master.limiterCeiling}
                onChange={(e) => onUpdateMaster({ limiterCeiling: Number(e.target.value) })}
                className="studio-slider w-full"
              />
            </label>
            <div className="flex items-center justify-between rounded-md border border-[#303542] studio-lcd px-2 py-1 tabular-nums">
              <span className="text-[#9299AB]">Master</span>
              <span className="font-mono font-semibold text-[#60A5FA]">
                {project.master.volumeDb > 0 ? '+' : ''}
                {project.master.volumeDb.toFixed(1)} dB
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
