import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Headphones,
  Loader2,
  Mic,
  MicOff,
  Pencil,
  Plus,
  Power,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Trash2,
  Wand2,
} from 'lucide-react';
import {
  AutoPitchEffectId,
  AutoPitchGroup,
  AutoPitchScaleMode,
  AutoPitchSettings,
  EnhancedFxPreset,
} from '../types/fx';
import {
  Clip,
  EngineMeters,
  RootKey,
  ScaleType,
  Track,
} from '../types/studio';
import { audioEngine } from '../lib/audioEngine';
import { TRACK_FX_PRESETS, TrackFxPreset } from '../lib/presetLibrary';
import { CustomTrackFxPreset, isCustomPresetId } from '../lib/customPresets';
import { FX_LIBRARY_PRESETS, pushRecentFxPresetId } from '../lib/fxPresetsCatalog';
import {
  AUTOPITCH_EFFECTS,
  AUTOPITCH_GROUPS,
  createDefaultAutoPitchSettings,
  detectVocalKeyFromBuffer,
} from '../lib/autoPitchCatalog';
import { ROOT_KEYS } from '../lib/musicTheory';
import { FxChainEditor } from './FxChainEditor';
import { ParametricEqCurve } from './ParametricEqCurve';
import { RotaryKnob } from './RotaryKnob';

interface VocalChainPanelProps {
  vocalTrack: Track | undefined;
  selectedClip: Clip | undefined;
  rootKey: RootKey;
  scale: ScaleType;
  metersRef: React.MutableRefObject<EngineMeters>;
  customPresets: CustomTrackFxPreset[];
  onUpdateTrack: (trackId: string, patch: Partial<Track>) => void;
  onCreateVocalTrack: () => void;
  onTuneClip: (trackId: string, clipId: string, retuneSpeed: number, mix: number) => Promise<void>;
  onReverseClip: (trackId: string, clipId: string) => Promise<void>;
  onRestoreOriginalClip: (trackId: string, clipId: string) => Promise<void>;
  onOpenVocalPresets?: () => void;
  onOpenSavePresetModal: (editing?: CustomTrackFxPreset | null) => void;
  onUpdateCustomPresetFromTrack: (id: string) => void;
  onDeleteCustomPreset: (id: string) => void;
  onError: (msg: string) => void;
}

const VOCAL_LIBRARY = TRACK_FX_PRESETS.filter((p) => p.category === 'vocals');
const VOCAL_FX_SUITE_PRESETS = FX_LIBRARY_PRESETS.filter(
  (p) => p.category === 'vocals' || p.category === 'creative'
);

const HARMONY_INTERVALS: Array<{ value: number; label: string }> = [
  { value: -12, label: '-Oct (-12)' },
  { value: -7, label: '-5th (-7)' },
  { value: -5, label: '-4th (-5)' },
  { value: 0, label: 'Unison (0)' },
  { value: 3, label: 'm3 (+3)' },
  { value: 4, label: 'M3 (+4)' },
  { value: 7, label: '+5th (+7)' },
  { value: 12, label: '+Oct (+12)' },
];

const FEATURED_VOCAL_PRESET_IDS = [
  'vox_raw_clean',
  'vox_studio_warm',
  'vox_crisp_pop',
  'vox_airy_rnb',
  'vox_radio_rap',
  'vox_afro_smooth',
  'vox_gospel_lead',
  'vox_trap_autotune',
];

export const VocalChainPanel: React.FC<VocalChainPanelProps> = ({
  vocalTrack,
  selectedClip,
  rootKey,
  scale,
  metersRef,
  customPresets,
  onUpdateTrack,
  onCreateVocalTrack,
  onTuneClip,
  onReverseClip,
  onRestoreOriginalClip,
  onOpenVocalPresets,
  onOpenSavePresetModal,
  onUpdateCustomPresetFromTrack,
  onDeleteCustomPreset,
  onError,
}) => {
  const [micEnabled, setMicEnabled] = useState(audioEngine.isMicrophoneActive());
  const [monitorOn, setMonitorOn] = useState(false);
  const [liveAutoPitch, setLiveAutoPitch] = useState(audioEngine.isLiveAutoPitchEnabled());
  const [losslessPcm, setLosslessPcm] = useState(audioEngine.getRecordDryLossless());
  const [micProfile, setMicProfile] = useState<'clean_voice' | 'headphones_clean' | 'studio_raw'>(
    audioEngine.getMicProfile()
  );
  const [micInputGain, setMicInputGain] = useState(audioEngine.getMicInputGain());
  const [latencyMs, setLatencyMs] = useState(audioEngine.getMicLatencyOffsetMs());
  const [showLatencyPop, setShowLatencyPop] = useState(false);
  const [processing, setProcessing] = useState<'tune' | 'reverse' | 'restore' | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [rackView, setRackView] = useState<'easy' | 'channel' | 'fx_chain' | 'autopitch'>('easy');
  const [apGroup, setApGroup] = useState<AutoPitchGroup>('essentials');
  const [detectStatus, setDetectStatus] = useState<string | null>(null);

  const micBarRef = useRef<HTMLDivElement | null>(null);
  const gateLedRef = useRef<HTMLSpanElement | null>(null);
  const detectedNoteRef = useRef<HTMLSpanElement | null>(null);
  const targetNoteRef = useRef<HTMLSpanElement | null>(null);
  const centsNeedleRef = useRef<HTMLDivElement | null>(null);
  const centsLabelRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    if (micEnabled && vocalTrack?.id) {
      audioEngine.routeMicrophoneToTrack(vocalTrack.id);
    }
  }, [micEnabled, vocalTrack?.id]);

  useEffect(() => {
    setConfirmDeleteId(null);
  }, [vocalTrack?.id, vocalTrack?.fxPresetId]);

  useEffect(() => {
    let raf = 0;
    let prevTs = 0;
    let smoothMic = 0;
    let smoothCents = 0;
    let lastBg = '';
    let lastGate = '';
    let lastDet = '';
    let lastTgt = '';
    let lastCentsText = '';
    // Unthrottled native refresh rate (60Hz / 90Hz / 120Hz / 144Hz) with GPU-only transforms
    const tick = (ts: number) => {
      const dt = prevTs === 0 ? 1 / 60 : Math.min(0.05, Math.max(0.001, (ts - prevTs) / 1000));
      prevTs = ts;
      const m = metersRef.current;

      const targetMic = Math.max(0, Math.min(1, m.micLevel));
      const micTau = targetMic > smoothMic ? 0.011 : 0.062;
      smoothMic += (targetMic - smoothMic) * (1 - Math.exp(-dt / micTau));
      if (smoothMic < 0.0008) smoothMic = 0;

      if (micBarRef.current) {
        micBarRef.current.style.transform = `scaleX(${smoothMic.toFixed(4)})`;
        const bg = targetMic > 0.9 ? '#FF4057' : '#22C55E';
        if (bg !== lastBg) {
          lastBg = bg;
          micBarRef.current.style.backgroundColor = bg;
        }
      }

      const targetCents = m.detectedNote ? Math.max(-50, Math.min(50, m.centsOff)) : 0;
      smoothCents += (targetCents - smoothCents) * (1 - Math.exp(-dt / 0.028));
      if (centsNeedleRef.current) {
        const shiftPct = smoothCents * 0.9;
        centsNeedleRef.current.style.transform = `translate3d(${shiftPct.toFixed(2)}%, 0, 0)`;
      }

      if (gateLedRef.current) {
        const open = audioEngine.isLiveGateOpen() ? 'OPEN' : 'SHUT';
        if (open !== lastGate) {
          lastGate = open;
          gateLedRef.current.textContent = open;
          gateLedRef.current.style.color = open === 'OPEN' ? '#22C55E' : '#646D82';
        }
      }
      if (detectedNoteRef.current) {
        const det = m.detectedNote ?? '--';
        if (det !== lastDet) {
          lastDet = det;
          detectedNoteRef.current.textContent = det;
        }
      }
      if (targetNoteRef.current) {
        const tgt = m.targetNote ?? '--';
        if (tgt !== lastTgt) {
          lastTgt = tgt;
          targetNoteRef.current.textContent = tgt;
        }
      }
      if (centsLabelRef.current) {
        const cents = m.detectedNote ? `${m.centsOff > 0 ? '+' : ''}${m.centsOff} ct` : '0 ct';
        if (cents !== lastCentsText) {
          lastCentsText = cents;
          centsLabelRef.current.textContent = cents;
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [metersRef]);

  const selectableCustomPresets = useMemo(() => {
    const vocalCustom = customPresets.filter((p) => p.category === 'vocals');
    if (
      vocalTrack?.fxPresetId &&
      isCustomPresetId(vocalTrack.fxPresetId) &&
      !vocalCustom.some((p) => p.id === vocalTrack.fxPresetId)
    ) {
      const extra = customPresets.find((p) => p.id === vocalTrack.fxPresetId);
      return extra ? [extra, ...vocalCustom] : vocalCustom;
    }
    return vocalCustom;
  }, [customPresets, vocalTrack?.fxPresetId]);

  const allStepPresets = useMemo<Array<TrackFxPreset | CustomTrackFxPreset | EnhancedFxPreset>>(
    () => [...selectableCustomPresets, ...VOCAL_FX_SUITE_PRESETS, ...VOCAL_LIBRARY],
    [selectableCustomPresets]
  );

  const activePresetId = useMemo(() => {
    if (!vocalTrack) return 'vox_raw_clean';
    if (vocalTrack.fxAllBypassed) return 'vox_raw_clean';
    if (vocalTrack.fxPresetId && allStepPresets.some((p) => p.id === vocalTrack.fxPresetId)) {
      return vocalTrack.fxPresetId;
    }
    if (
      vocalTrack.fxPresetId &&
      (TRACK_FX_PRESETS.some((p) => p.id === vocalTrack.fxPresetId) ||
        FX_LIBRARY_PRESETS.some((p) => p.id === vocalTrack.fxPresetId))
    ) {
      return vocalTrack.fxPresetId;
    }
    const fallbackId = vocalTrack.vocal ? `vox_${vocalTrack.vocal.presetId}` : 'vox_raw_clean';
    return VOCAL_LIBRARY.some((p) => p.id === fallbackId) ? fallbackId : 'vox_raw_clean';
  }, [allStepPresets, vocalTrack]);

  if (!vocalTrack || !vocalTrack.vocal) {
    return (
      <div className="flex h-full flex-col items-center justify-center bg-[#0B0D12] p-6 text-center">
        <p className="font-display text-sm font-semibold text-[#F1F3F9]">No vocal track selected</p>
        <p className="mt-1 text-xs text-[#9299AB]">
          Add a vocal track to load studio FX chains, live pitch correction, and custom presets.
        </p>
        <button
          type="button"
          onClick={onCreateVocalTrack}
          className="mt-4 flex h-9 items-center gap-1.5 rounded-lg studio-brand-gradient px-4 text-xs font-semibold text-white shadow-lg shadow-[#2563EB]/25 hover:brightness-110 active:scale-[0.98]"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Add Vocal Track</span>
        </button>
      </div>
    );
  }

  const vocal = vocalTrack.vocal;
  const fx = vocalTrack.fx ?? { saturation: 0, chorus: 0, lofiTone: 0 };
  const gate = vocalTrack.gate ?? { enabled: false, thresholdDb: -42, releaseMs: 140 };
  const bypass = vocalTrack.fxBypass ?? {};
  const allBypassed = Boolean(vocalTrack.fxAllBypassed);
  const gateBypassed = Boolean(bypass.gate) || !gate.enabled;
  const eqBypassed = Boolean(bypass.eq);
  const compBypassed = Boolean(bypass.comp) || !vocalTrack.comp.enabled;
  const colorBypassed = Boolean(bypass.color);
  const spaceBypassed = Boolean(bypass.space);

  const activePresetIndex = Math.max(
    0,
    allStepPresets.findIndex((p) => p.id === activePresetId)
  );
  const activeCustomPreset = isCustomPresetId(activePresetId)
    ? customPresets.find((p) => p.id === activePresetId) ?? null
    : null;
  const currentPresetLabel =
    vocalTrack.fxPresetName ?? allStepPresets[activePresetIndex]?.name ?? 'Custom';
  const isModified = currentPresetLabel.endsWith('*');

  const targetAudioClip =
    selectedClip?.type === 'audio'
      ? selectedClip
      : vocalTrack.clips.find((c) => c.type === 'audio');

  const applyPreset = (preset: TrackFxPreset | CustomTrackFxPreset | EnhancedFxPreset) => {
    const presetBypass = 'fxBypass' in preset && preset.fxBypass ? { ...preset.fxBypass } : undefined;
    const presetGate = 'gate' in preset && preset.gate ? { ...preset.gate } : undefined;
    const presetSc = 'sidechain' in preset && preset.sidechain ? { ...preset.sidechain } : undefined;
    const presetChain =
      'fxChain' in preset && preset.fxChain
        ? preset.fxChain.map((slot) => ({ ...slot, params: { ...slot.params } }))
        : undefined;
    const presetMix =
      'fxMix' in preset && typeof preset.fxMix === 'number' ? preset.fxMix : undefined;
    const isRawPreset = preset.id === 'vox_raw_clean';
    onUpdateTrack(vocalTrack.id, {
      eq: { ...preset.eq },
      comp: { ...preset.comp },
      fx: { ...preset.fx },
      fxBypass: presetBypass ?? {
        denoise: false,
        gate: false,
        eq: false,
        comp: false,
        color: false,
        space: false,
      },
      ...(presetGate ? { gate: presetGate } : {}),
      ...(presetSc ? { sidechain: presetSc } : {}),
      ...('denoiser' in preset && preset.denoiser ? { denoiser: { ...preset.denoiser } } : {}),
      fxChain: isRawPreset ? [] : (presetChain ?? []),
      fxMix: presetMix ?? 1,
      fxAllBypassed: isRawPreset,
      reverbSend: preset.reverbSend,
      delaySend: preset.delaySend,
      fxPresetId: preset.id,
      fxPresetName: isRawPreset ? 'Raw Voice' : preset.name,
      ...(preset.vocal
        ? {
            vocal: {
              ...preset.vocal,
              ...(preset.vocal.autoPitch ? { autoPitch: { ...preset.vocal.autoPitch } } : {}),
            },
          }
        : {}),
    });
    pushRecentFxPresetId(preset.id);
  };

  const activeAutoPitch: AutoPitchSettings =
    vocal.autoPitch ??
    createDefaultAutoPitchSettings(
      'classic',
      rootKey,
      scale === 'major' ? 'major' : scale === 'chromatic' ? 'chromatic' : 'minor'
    );
  const activeApDef = AUTOPITCH_EFFECTS.find((e) => e.id === activeAutoPitch.effectId);

  const patchAutoPitch = (patch: Partial<AutoPitchSettings>) => {
    const nextAp: AutoPitchSettings = { ...activeAutoPitch, ...patch };
    patchCustom({
      vocal: {
        ...vocal,
        retuneSpeed: nextAp.retuneSpeed,
        pitchMix: nextAp.wetDry,
        autoPitch: nextAp,
      },
    });
  };

  const selectAutoPitchEffect = (effectId: AutoPitchEffectId) => {
    const def = AUTOPITCH_EFFECTS.find((e) => e.id === effectId);
    if (!def) return;
    setApGroup(def.group);
    const nextAp: AutoPitchSettings = {
      ...activeAutoPitch,
      effectId: def.id,
      strength: def.defaults.strength,
      retuneSpeed: def.defaults.retuneSpeed,
      formant: def.defaults.formant,
      wetDry: def.defaults.wetDry,
      harmonyLevel: def.defaults.harmonyLevel,
      harmonyInterval: def.defaults.harmonyInterval,
    };
    patchCustom({
      vocal: {
        ...vocal,
        pitchCorrectEnabled: true,
        retuneSpeed: nextAp.retuneSpeed,
        pitchMix: nextAp.wetDry,
        autoPitch: nextAp,
      },
    });
  };

  const handleAutoDetectKey = () => {
    if (!targetAudioClip?.audio) {
      setDetectStatus('Add or record a vocal clip first.');
      return;
    }
    const buf = audioEngine.getAssetBuffer(targetAudioClip.audio.assetId);
    if (!buf) {
      setDetectStatus('Clip audio buffer is still loading.');
      return;
    }
    const result = detectVocalKeyFromBuffer(buf);
    patchAutoPitch({ vocalKey: result.key, scaleMode: result.scaleMode });
    setDetectStatus(
      `Detected ${result.key} ${result.scaleMode} (${Math.round(result.confidence * 100)}%)`
    );
  };

  const stepPreset = (dir: -1 | 1) => {
    if (allStepPresets.length === 0) return;
    const nextIdx = (activePresetIndex + dir + allStepPresets.length) % allStepPresets.length;
    applyPreset(allStepPresets[nextIdx]);
  };

  const patchCustom = (patch: Partial<Track>) => {
    const baseName = currentPresetLabel.replace(/\s*\*$/, '');
    onUpdateTrack(vocalTrack.id, {
      ...patch,
      fxPresetName: baseName === 'Custom' ? 'Custom' : `${baseName} *`,
    });
  };

  const toggleModuleBypass = (mod: 'gate' | 'eq' | 'comp' | 'color' | 'space') => {
    if (mod === 'gate') {
      const nextEnabled = gateBypassed;
      patchCustom({
        gate: { ...gate, enabled: nextEnabled },
        fxBypass: { ...bypass, gate: !nextEnabled },
      });
      return;
    }
    if (mod === 'comp') {
      const nextEnabled = compBypassed;
      patchCustom({
        comp: { ...vocalTrack.comp, enabled: nextEnabled },
        fxBypass: { ...bypass, comp: !nextEnabled },
      });
      return;
    }
    patchCustom({
      fxBypass: { ...bypass, [mod]: !bypass[mod] },
    });
  };

  const toggleMic = async () => {
    try {
      if (micEnabled) {
        audioEngine.disableMicrophone();
        setMicEnabled(false);
        setMonitorOn(false);
      } else {
        await audioEngine.enableMicrophone(vocalTrack.id);
        setMicEnabled(true);
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Microphone permission denied.');
    }
  };

  const runClipAction = async (kind: 'tune' | 'reverse' | 'restore') => {
    if (!targetAudioClip) return;
    setProcessing(kind);
    try {
      if (kind === 'tune') {
        await onTuneClip(vocalTrack.id, targetAudioClip.id, vocal.retuneSpeed, vocal.pitchMix);
      } else if (kind === 'reverse') {
        await onReverseClip(vocalTrack.id, targetAudioClip.id);
      } else {
        await onRestoreOriginalClip(vocalTrack.id, targetAudioClip.id);
      }
    } finally {
      setProcessing(null);
    }
  };

  const featuredPresets = FEATURED_VOCAL_PRESET_IDS
    .map((id) => VOCAL_LIBRARY.find((p) => p.id === id))
    .filter((p): p is TrackFxPreset => Boolean(p));

  return (
    <div className="flex h-full min-h-0 flex-col studio-blue-stage">
      {/* Vocal Studio Top Control Strip */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[#3B82F6]/30 bg-[#151821]/92 backdrop-blur-md px-3 py-2 overflow-x-auto studio-scroll shadow-[0_4px_16px_-8px_rgba(239,68,68,0.28)]">
        <div className="flex items-center gap-2 shrink-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              className="h-2.5 w-2.5 shrink-0 rounded-full"
              style={{ backgroundColor: vocalTrack.color }}
            />
            <span className="max-w-[120px] truncate text-xs font-semibold text-[#F1F3F9]">
              {vocalTrack.name}
            </span>
          </div>

          <div className="h-4 w-px bg-[#303542]" />

          {/* Prominent Enable Vocal Chain / A/B Toggle */}
          <button
            type="button"
            onClick={() => onUpdateTrack(vocalTrack.id, { fxAllBypassed: !allBypassed })}
            className={`flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${
              allBypassed
                ? 'border border-[#303542] bg-[#0B0D12] text-[#9299AB] hover:text-[#F1F3F9]'
                : 'border border-[#22C55E]/55 bg-[#22C55E]/15 text-[#22C55E] hover:bg-[#22C55E]/25'
            }`}
            title="Switch between pure Raw Voice (No FX) and active vocal preset"
          >
            <Power className="h-3 w-3" />
            <span>{allBypassed ? 'Raw Voice (No FX)' : 'Preset On · Tap for Raw'}</span>
          </button>

          {/* View Switcher: Easy Mix / Pro Rack / FX Chain / AutoPitch */}
          <div className="flex items-center rounded-lg border border-[#303542] bg-[#0B0D12] p-0.5 shrink-0">
            {(
              [
                { id: 'easy', label: 'Easy Mix' },
                { id: 'channel', label: 'Pro Rack' },
                { id: 'fx_chain', label: `FX Chain${vocalTrack.fxChain?.length ? ` (${vocalTrack.fxChain.length})` : ''}` },
                { id: 'autopitch', label: 'AutoPitch' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setRackView(tab.id)}
                className={`rounded-md px-2 py-1 text-[10px] font-semibold transition-colors whitespace-nowrap ${
                  rackView === tab.id
                    ? 'bg-[#3B82F6] text-white'
                    : 'text-[#9299AB] hover:text-[#F1F3F9]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="h-4 w-px bg-[#303542]" />

          {/* Preset Browser Stepper */}
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => stepPreset(-1)}
              className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#303542] bg-[#0B0D12] text-[#9299AB] hover:border-[#3B82F6] hover:text-[#F1F3F9]"
              aria-label="Previous vocal preset"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <select
              value={activePresetId}
              onChange={(e) => {
                const val = e.target.value;
                const custom = customPresets.find((p) => p.id === val);
                if (custom) {
                  applyPreset(custom);
                  return;
                }
                const suite = FX_LIBRARY_PRESETS.find((p) => p.id === val);
                if (suite) {
                  applyPreset(suite);
                  return;
                }
                const builtIn = TRACK_FX_PRESETS.find((p) => p.id === val);
                if (builtIn) applyPreset(builtIn);
              }}
              className="h-7 max-w-[190px] rounded-lg border border-[#3B82F6]/55 bg-[#0B0D12] px-2 text-xs font-semibold text-[#F1F3F9] focus:outline-none truncate"
              aria-label="Vocal FX preset"
            >
              {selectableCustomPresets.length > 0 && (
                <optgroup label="My Presets" className="bg-[#151821] text-[#60A5FA]">
                  {selectableCustomPresets.map((p) => (
                    <option key={p.id} value={p.id} className="bg-[#151821] text-[#F1F3F9]">
                      {p.name} · {p.genre}
                    </option>
                  ))}
                </optgroup>
              )}
              <optgroup label="FX Suite Vocal Presets (Equivalent Profiles)" className="bg-[#151821] text-[#F87171]">
                {VOCAL_FX_SUITE_PRESETS.map((p) => (
                  <option key={p.id} value={p.id} className="bg-[#151821] text-[#F1F3F9]">
                    {p.name} · {p.genre}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Classic Vocal Presets" className="bg-[#151821] text-[#9299AB]">
                {VOCAL_LIBRARY.map((p) => (
                  <option key={p.id} value={p.id} className="bg-[#151821] text-[#F1F3F9]">
                    {p.name} · {p.genre}
                  </option>
                ))}
              </optgroup>
            </select>
            <button
              type="button"
              onClick={() => stepPreset(1)}
              className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#303542] bg-[#0B0D12] text-[#9299AB] hover:border-[#3B82F6] hover:text-[#F1F3F9]"
              aria-label="Next vocal preset"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
            {isModified && (
              <span className="text-[10px] font-medium text-[#EF4444] whitespace-nowrap">Modified</span>
            )}
          </div>

          <div className="flex items-center gap-1">
            {activeCustomPreset && (
              <button
                type="button"
                onClick={() => onUpdateCustomPresetFromTrack(activeCustomPreset.id)}
                className={`flex h-7 items-center gap-1 rounded-lg px-2 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                  isModified
                    ? 'bg-[#22C55E] text-[#0B0D12]'
                    : 'border border-[#303542] bg-[#20242F] text-[#9299AB] hover:text-[#F1F3F9]'
                }`}
              >
                <Save className="h-3 w-3" />
                <span>Update</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onOpenSavePresetModal(null)}
              className="flex h-7 items-center gap-1 rounded-lg border border-[#3B82F6]/50 bg-[#3B82F6]/15 px-2 text-[11px] font-semibold text-[#F1F3F9] hover:bg-[#3B82F6]/25 whitespace-nowrap"
            >
              <Plus className="h-3 w-3 text-[#60A5FA]" />
              <span>Save Preset</span>
            </button>
            {activeCustomPreset && (
              <>
                <button
                  type="button"
                  onClick={() => onOpenSavePresetModal(activeCustomPreset)}
                  className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#303542] bg-[#20242F] text-[#9299AB] hover:text-[#F1F3F9]"
                  aria-label="Edit custom preset details"
                >
                  <Pencil className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (confirmDeleteId === activeCustomPreset.id) {
                      onDeleteCustomPreset(activeCustomPreset.id);
                      setConfirmDeleteId(null);
                    } else {
                      setConfirmDeleteId(activeCustomPreset.id);
                    }
                  }}
                  className={`flex h-7 items-center gap-1 rounded-lg border px-2 text-[10px] font-semibold ${
                    confirmDeleteId === activeCustomPreset.id
                      ? 'border-[#FF4057] bg-[#FF4057] text-white'
                      : 'border-[#303542] bg-[#20242F] text-[#9299AB] hover:text-[#FF4057]'
                  }`}
                  aria-label="Delete custom preset"
                >
                  <Trash2 className="h-3 w-3" />
                  {confirmDeleteId === activeCustomPreset.id && <span>Confirm</span>}
                </button>
              </>
            )}
          </div>

          {onOpenVocalPresets && (
            <button
              type="button"
              onClick={onOpenVocalPresets}
              className="hidden sm:flex h-7 items-center gap-1 rounded-lg border border-[#303542] bg-[#20242F] px-2 text-[11px] text-[#9299AB] hover:border-[#3B82F6] hover:text-[#F1F3F9]"
            >
              <SlidersHorizontal className="h-3 w-3" />
              <span>Browser</span>
            </button>
          )}
        </div>

        {/* Right: Mic Input, Live Monitor, Latency & Clip Auto-Tune */}
        <div className="flex items-center gap-2 shrink-0">
          <div className="flex items-center gap-1.5">
            <div className="hidden md:flex items-center gap-1.5 rounded-lg border border-[#303542] bg-[#0B0D12] px-2 py-1">
              <span className="text-[9px] font-mono text-[#646D82]">IN</span>
              <div className="h-1.5 w-16 overflow-hidden rounded-full bg-[#20242F]">
                <div
                  ref={micBarRef}
                  className="h-full w-full origin-left rounded-full will-change-transform"
                  style={{ transform: 'scaleX(0)' }}
                />
              </div>
            </div>
            <button
              type="button"
              onClick={() => void toggleMic()}
              className={`flex h-9 sm:h-7 items-center gap-1.5 rounded-lg px-3 sm:px-2.5 text-xs sm:text-[11px] font-semibold transition-colors whitespace-nowrap ${
                micEnabled
                  ? 'bg-[#FF4057] text-white'
                  : 'border border-[#303542] bg-[#20242F] text-[#F1F3F9] hover:border-[#EF4444]'
              }`}
            >
              {micEnabled ? <Mic className="h-3.5 w-3.5 sm:h-3 sm:w-3" /> : <MicOff className="h-3.5 w-3.5 sm:h-3 sm:w-3" />}
              <span>{micEnabled ? 'Mic Live' : 'Enable Mic'}</span>
            </button>
            <button
              type="button"
              disabled={!micEnabled}
              onClick={() => {
                const next = !monitorOn;
                setMonitorOn(next);
                audioEngine.setMicMonitor(next);
              }}
              className={`flex h-9 w-9 sm:h-7 sm:w-7 shrink-0 items-center justify-center rounded-lg border transition-colors disabled:opacity-35 ${
                monitorOn
                  ? 'border-[#22C55E] bg-[#22C55E]/20 text-[#22C55E]'
                  : 'border-[#303542] bg-[#0B0D12] text-[#9299AB]'
              }`}
              title="Toggle live headphone monitoring"
              aria-label="Toggle live FX monitoring"
            >
              <Headphones className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setShowLatencyPop((v) => !v)}
                className="flex h-9 sm:h-7 items-center gap-1 rounded-lg border border-[#303542] bg-[#0B0D12] px-2.5 sm:px-2 font-mono text-[11px] sm:text-[10px] text-[#9299AB] hover:border-[#3B82F6] whitespace-nowrap"
              >
                <span className={losslessPcm ? 'text-[#22C55E]' : 'text-[#60A5FA]'}>
                  {losslessPcm ? '24b WAV' : 'Print FX'}
                </span>
                <span className="text-[#646D82]">·</span>
                <span>{latencyMs}ms</span>
              </button>
              {showLatencyPop && (
                <div className="absolute right-0 top-10 sm:top-8 z-30 w-64 max-w-[calc(100vw-2rem)] rounded-xl border border-[#303542] bg-[#20242F] p-3.5 shadow-2xl space-y-2.5 text-[11px]">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[#F1F3F9]">Studio Capture</span>
                    <button
                      type="button"
                      onClick={() => setShowLatencyPop(false)}
                      className="text-[10px] text-[#9299AB] hover:text-[#F1F3F9]"
                    >
                      Done
                    </button>
                  </div>
                  <div className="space-y-1">
                    <div className="text-[10px] font-medium text-[#9299AB]">Mic Mode</div>
                    <div className="grid grid-cols-3 gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setMicProfile('clean_voice');
                          void audioEngine.setMicProfile('clean_voice');
                        }}
                        className={`rounded-lg border px-1.5 py-1.5 text-[9px] font-semibold transition-colors ${
                          micProfile === 'clean_voice'
                            ? 'border-[#22C55E]/60 bg-[#22C55E]/15 text-[#22C55E]'
                            : 'border-[#303542] bg-[#0B0D12] text-[#9299AB] hover:text-[#F1F3F9]'
                        }`}
                        title="Best for built-in phone/laptop speakers & mic"
                      >
                        Phone
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMicProfile('headphones_clean');
                          void audioEngine.setMicProfile('headphones_clean');
                        }}
                        className={`rounded-lg border px-1.5 py-1.5 text-[9px] font-semibold transition-colors ${
                          micProfile === 'headphones_clean'
                            ? 'border-[#22C55E]/60 bg-[#22C55E]/15 text-[#22C55E]'
                            : 'border-[#303542] bg-[#0B0D12] text-[#9299AB] hover:text-[#F1F3F9]'
                        }`}
                        title="Best for wired/Bluetooth earbuds — removes room hiss with zero echo artifacts"
                      >
                        Headphones
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMicProfile('studio_raw');
                          void audioEngine.setMicProfile('studio_raw');
                        }}
                        className={`rounded-lg border px-1.5 py-1.5 text-[9px] font-semibold transition-colors ${
                          micProfile === 'studio_raw'
                            ? 'border-[#3B82F6]/60 bg-[#3B82F6]/15 text-[#60A5FA]'
                            : 'border-[#303542] bg-[#0B0D12] text-[#9299AB] hover:text-[#F1F3F9]'
                        }`}
                        title="Pure raw bypass for USB/XLR audio interfaces"
                      >
                        Studio
                      </button>
                    </div>
                  </div>
                  <label className="block space-y-1 text-[10px] text-[#9299AB]">
                    <div className="flex justify-between tabular-nums">
                      <span>Mic Level</span>
                      <span className="font-mono text-[#F1F3F9]">
                        {Math.round(micInputGain * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.25}
                      max={2.0}
                      step={0.05}
                      value={micInputGain}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setMicInputGain(v);
                        audioEngine.setMicInputGain(v);
                      }}
                      className="studio-slider w-full"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      const next = !losslessPcm;
                      setLosslessPcm(next);
                      audioEngine.setRecordDryLossless(next);
                    }}
                    className={`w-full rounded-lg border px-2.5 py-1.5 text-left text-[10px] font-semibold transition-colors ${
                      losslessPcm
                        ? 'border-[#22C55E]/55 bg-[#22C55E]/15 text-[#22C55E]'
                        : 'border-[#3B82F6]/55 bg-[#3B82F6]/15 text-[#60A5FA]'
                    }`}
                  >
                    {losslessPcm
                      ? '24-bit Dry WAV (Non-Destructive)'
                      : 'Print Live FX to Take (256 kbps)'}
                  </button>
                  <label className="block space-y-1 text-[10px] text-[#9299AB]">
                    <div className="flex justify-between tabular-nums">
                      <span>Extra Mic Latency Offset</span>
                      <span className="font-mono text-[#F1F3F9]">{latencyMs} ms</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={180}
                      step={5}
                      value={latencyMs}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setLatencyMs(v);
                        audioEngine.setMicLatencyOffsetMs(v);
                      }}
                      className="studio-slider w-full"
                    />
                    <div className="text-[9px] text-[#646D82]">
                      Driver latency: {audioEngine.getSystemLatencyMs()} ms
                    </div>
                  </label>
                </div>
              )}
            </div>
          </div>

          <div className="h-4 w-px bg-[#303542]" />

          <button
            type="button"
            disabled={!targetAudioClip || processing !== null}
            onClick={() => void runClipAction('tune')}
            className="flex h-7 items-center gap-1 rounded-lg studio-brand-gradient px-2.5 text-[11px] font-semibold text-white hover:brightness-110 disabled:opacity-40 transition-all whitespace-nowrap"
            title={targetAudioClip ? `Auto-Tune "${targetAudioClip.name}" to ${rootKey} ${scale}` : 'Select an audio clip'}
          >
            {processing === 'tune' ? <Loader2 className="h-3 w-3 animate-spin" /> : <Wand2 className="h-3 w-3" />}
            <span>Auto-Tune Clip</span>
          </button>
          <button
            type="button"
            disabled={!targetAudioClip || processing !== null}
            onClick={() => void runClipAction('reverse')}
            className="h-7 rounded-lg border border-[#303542] bg-[#20242F] px-2 text-[11px] text-[#F1F3F9] hover:border-[#3B82F6] disabled:opacity-40 transition-colors"
          >
            {processing === 'reverse' ? <Loader2 className="h-3 w-3 animate-spin" /> : 'Rev'}
          </button>
          {targetAudioClip?.audio?.originalAssetId && (
            <button
              type="button"
              disabled={processing !== null}
              onClick={() => void runClipAction('restore')}
              className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#303542] bg-[#20242F] text-[#9299AB] hover:text-[#F1F3F9] disabled:opacity-40"
              title="Restore original unprocessed clip"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Quick Vocal Preset Categories Strip */}
      <div className="flex shrink-0 items-center gap-1.5 border-b border-[#303542] bg-[#0B0D12] px-3 py-1.5 overflow-x-auto studio-scroll">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-[#646D82] shrink-0 mr-1">
          Presets
        </span>
        {featuredPresets.map((preset) => {
          const active = activePresetId === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => applyPreset(preset)}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-[#3B82F6] text-white'
                  : 'border border-[#303542] bg-[#151821] text-[#9299AB] hover:border-[#3B82F6]/60 hover:text-[#F1F3F9]'
              }`}
            >
              {preset.name}
            </button>
          );
        })}
      </div>

      {/* Active Workspace Body: Easy Mix, Channel Rack, FX Chain Editor, or AutoPitch 24-Mode Engine */}
      {rackView === 'easy' ? (
        <div className="flex-1 min-h-0 overflow-y-auto studio-scroll studio-grid-bg p-3.5 sm:p-4">
          <div className="mx-auto max-w-4xl grid grid-cols-1 lg:grid-cols-[1.35fr_1fr] gap-3.5">
            {/* 4 Plain-English Vocal Polish Controls */}
            <div className="rounded-2xl border border-[#303542] bg-[#151821]/95 p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#303542] pb-2.5">
                <div>
                  <div className="text-sm font-semibold text-[#F1F3F9]">Easy Vocal Mix</div>
                  <div className="text-[11px] text-[#9299AB]">
                    Shape clarity, punch, and space with 4 simple controls.
                  </div>
                </div>
                {onOpenVocalPresets && (
                  <button
                    type="button"
                    onClick={onOpenVocalPresets}
                    className="rounded-lg border border-[#3B82F6]/45 bg-[#3B82F6]/15 px-3 py-1.5 text-[11px] font-semibold text-[#60A5FA] hover:bg-[#3B82F6]/25 transition-colors whitespace-nowrap"
                  >
                    Browse Presets
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {/* 1. Voice Clarity */}
                {(() => {
                  const clarityPct = Math.round(
                    Math.max(0, Math.min(100, ((vocalTrack.eq.highGain + 2) / 8) * 100))
                  );
                  return (
                    <label className="block rounded-xl border border-[#303542] bg-[#0B0D12] p-3 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-[#F1F3F9]">Voice Clarity</span>
                        <span className="font-mono text-[11px] text-[#60A5FA] tabular-nums">
                          {clarityPct}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={clarityPct}
                        onChange={(e) => {
                          const p = Number(e.target.value) / 100;
                          patchCustom({
                            eq: {
                              ...vocalTrack.eq,
                              highGain: Number((-2 + p * 8).toFixed(1)),
                              midGain: Number((-0.5 + p * 2.5).toFixed(1)),
                            },
                            vocal: {
                              ...vocal,
                              deEssGain: Number((-1 - p * 4).toFixed(1)),
                            },
                            fxBypass: { ...bypass, eq: false },
                          });
                        }}
                        className="studio-slider w-full"
                      />
                      <div className="text-[10px] text-[#646D82]">
                        Adds crisp air and vocal presence
                      </div>
                    </label>
                  );
                })()}

                {/* 2. Smooth Punch */}
                {(() => {
                  const punchPct = vocalTrack.comp.enabled
                    ? Math.round(Math.max(0, Math.min(100, ((vocalTrack.comp.ratio - 1.5) / 5.5) * 100)))
                    : 0;
                  return (
                    <label className="block rounded-xl border border-[#303542] bg-[#0B0D12] p-3 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-[#F1F3F9]">Smooth Punch</span>
                        <span className="font-mono text-[11px] text-[#22C55E] tabular-nums">
                          {punchPct}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={punchPct}
                        onChange={(e) => {
                          const p = Number(e.target.value) / 100;
                          patchCustom({
                            comp: {
                              ...vocalTrack.comp,
                              enabled: p > 0.02,
                              ratio: Number((1.5 + p * 5.5).toFixed(1)),
                              threshold: Math.round(-8 - p * 18),
                            },
                            fxBypass: { ...bypass, comp: p <= 0.02 },
                          });
                        }}
                        className="studio-slider w-full"
                      />
                      <div className="text-[10px] text-[#646D82]">
                        Evens out loud &amp; quiet singing
                      </div>
                    </label>
                  );
                })()}

                {/* 3. Studio Reverb */}
                {(() => {
                  const reverbPct = Math.round(
                    Math.max(0, Math.min(100, (vocalTrack.reverbSend / 0.75) * 100))
                  );
                  return (
                    <label className="block rounded-xl border border-[#303542] bg-[#0B0D12] p-3 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-[#F1F3F9]">Studio Reverb</span>
                        <span className="font-mono text-[11px] text-[#A855F7] tabular-nums">
                          {reverbPct}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={reverbPct}
                        onChange={(e) => {
                          const p = Number(e.target.value) / 100;
                          patchCustom({
                            reverbSend: Number((p * 0.75).toFixed(2)),
                            fxBypass: { ...bypass, space: false },
                          });
                        }}
                        className="studio-slider w-full"
                      />
                      <div className="text-[10px] text-[#646D82]">
                        Smooth room depth &amp; vocal bloom
                      </div>
                    </label>
                  );
                })()}

                {/* 4. Echo & Warmth */}
                {(() => {
                  const echoPct = Math.round(
                    Math.max(0, Math.min(100, (vocalTrack.delaySend / 0.55) * 100))
                  );
                  return (
                    <label className="block rounded-xl border border-[#303542] bg-[#0B0D12] p-3 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-[#F1F3F9]">Echo &amp; Glow</span>
                        <span className="font-mono text-[11px] text-[#F59E0B] tabular-nums">
                          {echoPct}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={echoPct}
                        onChange={(e) => {
                          const p = Number(e.target.value) / 100;
                          patchCustom({
                            delaySend: Number((p * 0.55).toFixed(2)),
                            fx: { ...fx, saturation: Number((0.08 + p * 0.25).toFixed(2)) },
                            fxBypass: { ...bypass, space: false, color: false },
                          });
                        }}
                        className="studio-slider w-full"
                      />
                      <div className="text-[10px] text-[#646D82]">
                        Timed vocal echo + warm analog tone
                      </div>
                    </label>
                  );
                })()}
              </div>
            </div>

            {/* Simple Auto-Tune Card */}
            <div className="rounded-2xl border border-[#303542] bg-[#151821]/95 p-4 flex flex-col justify-between gap-3.5">
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2 border-b border-[#303542] pb-2.5">
                  <div>
                    <div className="text-sm font-semibold text-[#F1F3F9]">Simple Auto-Tune</div>
                    <div className="text-[11px] text-[#60A5FA]">
                      Key: {activeAutoPitch.vocalKey} {activeAutoPitch.scaleMode.replace('_', ' ')}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      patchCustom({
                        vocal: {
                          ...vocal,
                          pitchCorrectEnabled: !vocal.pitchCorrectEnabled,
                          autoPitch: activeAutoPitch,
                        },
                      })
                    }
                    className={`flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors ${
                      vocal.pitchCorrectEnabled
                        ? 'bg-[#22C55E] text-[#0B0D12]'
                        : 'border border-[#303542] bg-[#0B0D12] text-[#9299AB] hover:text-[#F1F3F9]'
                    }`}
                  >
                    <Power className="h-3.5 w-3.5" />
                    <span>{vocal.pitchCorrectEnabled ? 'ON' : 'OFF'}</span>
                  </button>
                </div>

                <label className="block rounded-xl border border-[#303542] bg-[#0B0D12] p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#F1F3F9]">Tune Style</span>
                    <span className="font-mono text-[11px] text-[#60A5FA]">
                      {activeAutoPitch.retuneSpeed < 0.22
                        ? 'Crisp Pop / Trap'
                        : activeAutoPitch.retuneSpeed < 0.55
                          ? 'Balanced'
                          : 'Natural'}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round((1 - activeAutoPitch.retuneSpeed) * 100)}
                    onChange={(e) => {
                      const intensity = Number(e.target.value) / 100;
                      const retuneSpeed = Number((1 - intensity).toFixed(2));
                      patchAutoPitch({
                        retuneSpeed,
                        strength: Number((0.45 + intensity * 0.5).toFixed(2)),
                      });
                    }}
                    className="studio-slider w-full"
                  />
                  <div className="flex justify-between text-[10px] text-[#646D82]">
                    <span>Natural</span>
                    <span>Balanced</span>
                    <span>Hard Tune</span>
                  </div>
                </label>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const next = !liveAutoPitch;
                      setLiveAutoPitch(next);
                      audioEngine.setLiveAutoPitchEnabled(next);
                    }}
                    className={`flex-1 min-w-[130px] h-9 rounded-lg border px-3 text-xs font-semibold transition-colors ${
                      liveAutoPitch
                        ? 'border-[#3B82F6]/60 bg-[#3B82F6]/15 text-[#F1F3F9]'
                        : 'border-[#303542] bg-[#0B0D12] text-[#9299AB] hover:text-[#F1F3F9]'
                    }`}
                  >
                    {liveAutoPitch ? 'Live Mic Tune: ON' : 'Live Mic Tune: OFF'}
                  </button>
                  <button
                    type="button"
                    onClick={handleAutoDetectKey}
                    className="h-9 rounded-lg border border-[#303542] bg-[#0B0D12] px-3 text-xs font-semibold text-[#F1F3F9] hover:border-[#3B82F6]"
                  >
                    Auto-Detect Key
                  </button>
                </div>
                {detectStatus && (
                  <div className="text-[11px] text-[#60A5FA]">{detectStatus}</div>
                )}
              </div>

              <div className="flex items-center justify-between gap-2 border-t border-[#303542] pt-2.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setRackView('channel')}
                  className="font-semibold text-[#9299AB] hover:text-[#F1F3F9]"
                >
                  Open Pro Rack →
                </button>
                <button
                  type="button"
                  onClick={() => setRackView('autopitch')}
                  className="font-semibold text-[#60A5FA] hover:underline"
                >
                  24 AutoPitch Modes →
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : rackView === 'fx_chain' ? (
        <div className="flex-1 min-h-0 overflow-hidden bg-[#0B0D12]">
          <FxChainEditor
            track={vocalTrack}
            onUpdateTrack={onUpdateTrack}
            onSavePreset={() => onOpenSavePresetModal(null)}
          />
        </div>
      ) : rackView === 'autopitch' ? (
        <div className="flex-1 min-h-0 overflow-y-auto studio-scroll studio-grid-bg p-3.5 space-y-3.5">
          <div className="grid grid-cols-1 xl:grid-cols-[1.25fr_1fr] gap-3.5">
            {/* Left: 24 AutoPitch Modes */}
            <div className="rounded-xl border border-[#303542] studio-rack-panel p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#303542] pb-2.5">
                <div>
                  <div className="text-xs font-semibold text-[#F1F3F9]">
                    AutoPitch Vocal Engine · 24 Modes
                  </div>
                  <div className="text-[10px] text-[#9299AB]">
                    Active: <span className="text-[#60A5FA]">{activeApDef?.name ?? 'Classic'}</span> — {activeApDef?.description ?? ''}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    patchCustom({
                      vocal: {
                        ...vocal,
                        pitchCorrectEnabled: !vocal.pitchCorrectEnabled,
                        autoPitch: activeAutoPitch,
                      },
                    })
                  }
                  className={`flex items-center gap-1 rounded-md px-2.5 py-1 text-[10px] font-semibold ${
                    vocal.pitchCorrectEnabled
                      ? 'bg-[#22C55E] text-[#0B0D12]'
                      : 'border border-[#303542] bg-[#0B0D12] text-[#646D82]'
                  }`}
                >
                  <Power className="h-3 w-3" />
                  <span>{vocal.pitchCorrectEnabled ? 'ON' : 'OFF'}</span>
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {AUTOPITCH_GROUPS.map((grp) => (
                  <button
                    key={grp.id}
                    type="button"
                    onClick={() => setApGroup(grp.id)}
                    className={`rounded-lg px-2.5 py-1 text-[10px] font-semibold transition-colors ${
                      apGroup === grp.id
                        ? 'text-white'
                        : 'border border-[#303542] bg-[#0B0D12] text-[#9299AB] hover:text-[#F1F3F9]'
                    }`}
                    style={apGroup === grp.id ? { backgroundColor: grp.color } : undefined}
                  >
                    {grp.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {AUTOPITCH_EFFECTS.filter((e) => e.group === apGroup).map((effect) => {
                  const isActive = activeAutoPitch.effectId === effect.id;
                  const grpColor =
                    AUTOPITCH_GROUPS.find((g) => g.id === effect.group)?.color ?? '#3B82F6';
                  return (
                    <button
                      key={effect.id}
                      type="button"
                      onClick={() => selectAutoPitchEffect(effect.id)}
                      className={`rounded-xl border p-2.5 text-left transition-all ${
                        isActive
                          ? 'bg-[#20242F] text-[#F1F3F9] shadow-lg'
                          : 'border-[#303542] bg-[#0B0D12] text-[#9299AB] hover:border-[#3B82F6]/60 hover:text-[#F1F3F9]'
                      }`}
                      style={isActive ? { borderColor: grpColor } : undefined}
                    >
                      <div className="text-xs font-semibold">{effect.name}</div>
                      <div className="mt-0.5 text-[9px] leading-snug text-[#646D82] line-clamp-2">
                        {effect.description}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Right: Key/Scale/Auto-Detect + Macro Controls */}
            <div className="rounded-xl border border-[#303542] studio-rack-panel p-3.5 space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1 text-[10px] text-[#9299AB]">
                  <span>Vocal Key (12 Keys)</span>
                  <select
                    value={activeAutoPitch.vocalKey}
                    onChange={(e) => patchAutoPitch({ vocalKey: e.target.value as RootKey })}
                    className="h-8 w-full rounded-lg border border-[#303542] bg-[#0B0D12] px-2 text-xs font-semibold text-[#F1F3F9]"
                  >
                    {ROOT_KEYS.map((k) => (
                      <option key={k} value={k}>
                        {k}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1 text-[10px] text-[#9299AB]">
                  <span>Scale Mode</span>
                  <select
                    value={activeAutoPitch.scaleMode}
                    onChange={(e) =>
                      patchAutoPitch({ scaleMode: e.target.value as AutoPitchScaleMode })
                    }
                    className="h-8 w-full rounded-lg border border-[#303542] bg-[#0B0D12] px-2 text-xs font-semibold text-[#F1F3F9]"
                  >
                    <option value="major">Major</option>
                    <option value="minor">Minor</option>
                    <option value="chromatic">Chromatic</option>
                  </select>
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleAutoDetectKey}
                  className="flex h-7 items-center gap-1.5 rounded-lg studio-brand-gradient px-3 text-[10px] font-semibold text-white hover:brightness-110"
                >
                  <Wand2 className="h-3 w-3" />
                  <span>Auto Key Detect</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const next = !liveAutoPitch;
                    setLiveAutoPitch(next);
                    audioEngine.setLiveAutoPitchEnabled(next);
                  }}
                  className={`flex h-7 items-center gap-1 rounded-lg border px-2.5 text-[10px] font-semibold ${
                    liveAutoPitch
                      ? 'border-[#3B82F6]/60 bg-[#3B82F6]/15 text-[#F1F3F9]'
                      : 'border-[#303542] bg-[#0B0D12] text-[#646D82]'
                  }`}
                >
                  <span>{liveAutoPitch ? 'Live Tuner: ON' : 'Live Tuner: OFF'}</span>
                </button>
                {detectStatus && (
                  <span className="text-[10px] font-mono text-[#60A5FA]" style={{ fontStyle: 'normal' }}>
                    {detectStatus}
                  </span>
                )}
              </div>

              {/* Live pitch LCD */}
              <div className="rounded-lg border border-[#303542] studio-lcd px-3 py-2 space-y-1.5">
                <div className="flex items-center justify-between font-mono text-xs tabular-nums" style={{ fontStyle: 'normal' }}>
                  <span ref={detectedNoteRef} className="font-semibold text-[#F1F3F9]">--</span>
                  <span ref={centsLabelRef} className="text-[10px] text-[#9299AB]">0 ct</span>
                  <span ref={targetNoteRef} className="font-semibold text-[#60A5FA]">--</span>
                </div>
                <div className="relative h-1.5 overflow-hidden rounded-full bg-[#20242F]">
                  <div className="absolute left-1/2 top-0 bottom-0 w-px bg-[#22C55E]" />
                  <div
                    ref={centsNeedleRef}
                    className="pointer-events-none absolute inset-0 flex items-center justify-center will-change-transform"
                    style={{ transform: 'translate3d(0%, 0, 0)' }}
                  >
                    <div className="h-full w-1.5 rounded-full bg-[#EF4444]" />
                  </div>
                </div>
              </div>

              {/* 5 Knobs */}
              <div className="grid grid-cols-2 min-[380px]:grid-cols-3 sm:grid-cols-5 gap-2 pt-1 justify-items-center">
                <RotaryKnob
                  label="Strength"
                  size="sm"
                  accent="red"
                  value={activeAutoPitch.strength}
                  min={0}
                  max={1}
                  step={0.02}
                  defaultValue={0.85}
                  formatValue={(v) => `${Math.round(v * 100)}%`}
                  onChange={(strength) => patchAutoPitch({ strength })}
                />
                <RotaryKnob
                  label="Retune"
                  size="sm"
                  accent="blue"
                  value={activeAutoPitch.retuneSpeed}
                  min={0}
                  max={1}
                  step={0.02}
                  defaultValue={0.2}
                  formatValue={(v) => (v < 0.2 ? 'Fast' : v < 0.55 ? 'Med' : 'Nat')}
                  onChange={(retuneSpeed) => patchAutoPitch({ retuneSpeed })}
                />
                <RotaryKnob
                  label="Formant"
                  size="sm"
                  accent="violet"
                  bipolar
                  value={activeAutoPitch.formant}
                  min={-12}
                  max={12}
                  step={0.5}
                  defaultValue={0}
                  formatValue={(v) => `${v > 0 ? '+' : ''}${v.toFixed(1)}`}
                  onChange={(formant) => patchAutoPitch({ formant })}
                />
                <RotaryKnob
                  label="Wet/Dry"
                  size="sm"
                  accent="cyan"
                  value={activeAutoPitch.wetDry}
                  min={0}
                  max={1}
                  step={0.02}
                  defaultValue={0.9}
                  formatValue={(v) => `${Math.round(v * 100)}%`}
                  onChange={(wetDry) => patchAutoPitch({ wetDry })}
                />
                <RotaryKnob
                  label="Harmony"
                  size="sm"
                  accent="emerald"
                  value={activeAutoPitch.harmonyLevel}
                  min={0}
                  max={1}
                  step={0.02}
                  defaultValue={0}
                  formatValue={(v) => `${Math.round(v * 100)}%`}
                  onChange={(harmonyLevel) => patchAutoPitch({ harmonyLevel })}
                />
              </div>

              <div className="flex items-center justify-between gap-2 pt-1">
                <label className="flex items-center gap-2 text-[10px] text-[#9299AB]">
                  <span>Interval</span>
                  <select
                    value={activeAutoPitch.harmonyInterval}
                    onChange={(e) => patchAutoPitch({ harmonyInterval: Number(e.target.value) })}
                    className="h-7 rounded-lg border border-[#303542] bg-[#0B0D12] px-2 text-[10px] text-[#F1F3F9]"
                  >
                    {HARMONY_INTERVALS.map((iv) => (
                      <option key={iv.value} value={iv.value}>
                        {iv.label}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  onClick={() => setRackView('fx_chain')}
                  className="text-[10px] font-semibold text-[#60A5FA] hover:underline"
                >
                  Open Full FX Chain →
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div
          className={`flex flex-1 min-h-0 items-stretch gap-3 overflow-x-auto studio-scroll studio-grid-bg p-3.5 transition-opacity ${
            allBypassed ? 'opacity-60' : ''
          }`}
        >
        {/* Module 0: Noise Gate */}
        <div
          className={`flex w-[min(78vw,11rem)] sm:w-44 shrink-0 flex-col justify-between rounded-xl border border-[#303542] studio-rack-panel p-3 transition-opacity ${
            gateBypassed ? 'opacity-55' : ''
          }`}
        >
          <div className="flex items-center justify-between gap-2 border-b border-[#303542] pb-2">
            <div>
              <div className="text-xs font-semibold text-[#F1F3F9]">Noise Gate</div>
              <div className="text-[10px] text-[#646D82]">Room Silence</div>
            </div>
            <button
              type="button"
              onClick={() => toggleModuleBypass('gate')}
              className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                !gateBypassed
                  ? 'bg-[#22C55E] text-[#0B0D12]'
                  : 'border border-[#303542] bg-[#0B0D12] text-[#646D82]'
              }`}
            >
              {gateBypassed ? 'OFF' : 'ON'}
            </button>
          </div>

          <div className="flex items-center justify-between rounded-lg border border-[#303542] studio-lcd px-2.5 py-1.5 text-[10px]">
            <span className="text-[#9299AB]">Gate</span>
            <span ref={gateLedRef} className="font-mono font-semibold text-[#22C55E]">
              OPEN
            </span>
          </div>

          <div className="flex items-center justify-around pt-1">
            <RotaryKnob
              label="Threshold"
              size="sm"
              accent="emerald"
              value={gate.thresholdDb}
              min={-60}
              max={-12}
              step={1}
              defaultValue={-42}
              formatValue={(v) => `${Math.round(v)}dB`}
              onChange={(thresholdDb) => patchCustom({ gate: { ...gate, thresholdDb } })}
            />
            <RotaryKnob
              label="Release"
              size="sm"
              accent="cyan"
              value={gate.releaseMs}
              min={25}
              max={450}
              step={5}
              defaultValue={140}
              formatValue={(v) => `${Math.round(v)}ms`}
              onChange={(releaseMs) => patchCustom({ gate: { ...gate, releaseMs } })}
            />
          </div>
        </div>

        {/* Module 1: Pitch Correction / AutoPitch */}
        <div
          className={`flex w-[min(82vw,14rem)] sm:w-56 shrink-0 flex-col justify-between rounded-xl border border-[#303542] studio-rack-panel p-3 transition-opacity ${
            !vocal.pitchCorrectEnabled ? 'opacity-60' : ''
          }`}
        >
          <div className="flex items-center justify-between gap-2 border-b border-[#303542] pb-2">
            <div>
              <div className="text-xs font-semibold text-[#F1F3F9]">Pitch Correction</div>
              <div className="text-[10px] text-[#60A5FA]">
                {rootKey} {scale.replace('_', ' ')}
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                patchCustom({
                  vocal: {
                    ...vocal,
                    pitchCorrectEnabled: !vocal.pitchCorrectEnabled,
                  },
                })
              }
              className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                vocal.pitchCorrectEnabled
                  ? 'bg-[#3B82F6] text-white'
                  : 'border border-[#303542] bg-[#0B0D12] text-[#646D82]'
              }`}
            >
              {vocal.pitchCorrectEnabled ? 'ON' : 'OFF'}
            </button>
          </div>

          <div className="rounded-lg border border-[#303542] studio-lcd px-2.5 py-2 space-y-1.5">
            <div className="flex items-center justify-between font-mono text-xs tabular-nums">
              <span ref={detectedNoteRef} className="font-semibold text-[#F1F3F9]">--</span>
              <span ref={centsLabelRef} className="text-[10px] text-[#9299AB]">0 ct</span>
              <span ref={targetNoteRef} className="font-semibold text-[#60A5FA]">--</span>
            </div>
            <div className="relative h-1.5 overflow-hidden rounded-full bg-[#20242F]">
              <div className="absolute left-1/2 top-0 bottom-0 w-px bg-[#22C55E]" />
              <div
                ref={centsNeedleRef}
                className="pointer-events-none absolute inset-0 flex items-center justify-center will-change-transform"
                style={{ transform: 'translate3d(0%, 0, 0)' }}
              >
                <div className="h-full w-1.5 rounded-full bg-[#EF4444]" />
              </div>
            </div>
          </div>

          <div className="flex items-center justify-around">
            <RotaryKnob
              label="Retune Speed"
              size="sm"
              accent="blue"
              value={vocal.retuneSpeed}
              min={0}
              max={1}
              step={0.02}
              defaultValue={0.3}
              formatValue={(v) => (v < 0.2 ? 'Fast' : v < 0.55 ? 'Med' : 'Nat')}
              onChange={(retuneSpeed) =>
                patchCustom({
                  vocal: {
                    ...vocal,
                    retuneSpeed,
                    autoPitch: vocal.autoPitch ? { ...vocal.autoPitch, retuneSpeed } : undefined,
                  },
                })
              }
            />
            <RotaryKnob
              label="Strength"
              size="sm"
              accent="red"
              value={vocal.pitchMix}
              min={0}
              max={1}
              step={0.02}
              defaultValue={0.85}
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(pitchMix) =>
                patchCustom({
                  vocal: {
                    ...vocal,
                    pitchMix,
                    autoPitch: vocal.autoPitch
                      ? {
                          ...vocal.autoPitch,
                          wetDry: pitchMix,
                          strength: Math.max(vocal.autoPitch.strength, pitchMix),
                        }
                      : undefined,
                  },
                })
              }
            />
          </div>

          <button
            type="button"
            onClick={() => {
              const next = !liveAutoPitch;
              setLiveAutoPitch(next);
              audioEngine.setLiveAutoPitchEnabled(next);
            }}
            className={`w-full rounded-lg border py-1 text-[10px] font-semibold transition-colors ${
              liveAutoPitch
                ? 'border-[#3B82F6]/60 bg-[#3B82F6]/15 text-[#F1F3F9]'
                : 'border-[#303542] bg-[#0B0D12] text-[#646D82] hover:text-[#F1F3F9]'
            }`}
          >
            {liveAutoPitch ? 'Live Mic Tuner: ON' : 'Live Mic Tuner: OFF'}
          </button>
        </div>

        {/* Module 2: Visual Parametric EQ */}
        <div
          className={`flex w-[min(88vw,18rem)] sm:w-72 shrink-0 flex-col justify-between rounded-xl border border-[#303542] studio-rack-panel p-3 transition-opacity ${
            eqBypassed ? 'opacity-50' : ''
          }`}
        >
          <div className="flex items-center justify-between border-b border-[#303542] pb-2 mb-1">
            <div>
              <div className="text-xs font-semibold text-[#F1F3F9]">Parametric EQ</div>
              <div className="text-[10px] text-[#646D82]">Drag curve nodes</div>
            </div>
            <button
              type="button"
              onClick={() => toggleModuleBypass('eq')}
              className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                !eqBypassed
                  ? 'bg-[#22C55E] text-[#0B0D12]'
                  : 'border border-[#303542] bg-[#0B0D12] text-[#646D82]'
              }`}
            >
              {eqBypassed ? 'OFF' : 'ON'}
            </button>
          </div>

          <ParametricEqCurve
            eq={vocalTrack.eq}
            deEssFreq={vocal.deEssFreq}
            deEssGain={vocal.deEssGain}
            bypassed={eqBypassed}
            onChangeEq={(patch) => patchCustom({ eq: { ...vocalTrack.eq, ...patch } })}
            onChangeDeEss={(deEssFreq, deEssGain) =>
              patchCustom({ vocal: { ...vocal, deEssFreq, deEssGain } })
            }
          />

          <div className="mt-2 grid grid-cols-4 gap-1 text-center font-mono text-[10px] tabular-nums">
            <div className="rounded-lg border border-[#303542] studio-lcd py-1">
              <div className="text-[#9299AB] text-[9px]">HPF</div>
              <div className="text-[#F1F3F9]">{vocalTrack.eq.highPassFreq}</div>
            </div>
            <div className="rounded-lg border border-[#303542] studio-lcd py-1">
              <div className="text-[#60A5FA] text-[9px]">LOW</div>
              <div className="text-[#F1F3F9]">{vocalTrack.eq.lowGain > 0 ? '+' : ''}{vocalTrack.eq.lowGain.toFixed(1)}</div>
            </div>
            <div className="rounded-lg border border-[#303542] studio-lcd py-1">
              <div className="text-[#22C55E] text-[9px]">MID</div>
              <div className="text-[#F1F3F9]">{vocalTrack.eq.midGain > 0 ? '+' : ''}{vocalTrack.eq.midGain.toFixed(1)}</div>
            </div>
            <div className="rounded-lg border border-[#303542] studio-lcd py-1">
              <div className="text-[#F87171] text-[9px]">AIR</div>
              <div className="text-[#F1F3F9]">{vocalTrack.eq.highGain > 0 ? '+' : ''}{vocalTrack.eq.highGain.toFixed(1)}</div>
            </div>
          </div>
        </div>

        {/* Module 3: Dynamics & De-Esser */}
        <div
          className={`flex w-[min(84vw,15rem)] sm:w-60 shrink-0 flex-col justify-between rounded-xl border border-[#303542] studio-rack-panel p-3 transition-opacity ${
            compBypassed ? 'opacity-50' : ''
          }`}
        >
          <div className="flex items-center justify-between border-b border-[#303542] pb-2">
            <div>
              <div className="text-xs font-semibold text-[#F1F3F9]">Compressor</div>
              <div className="text-[10px] text-[#646D82]">Dynamics &amp; De-Esser</div>
            </div>
            <button
              type="button"
              onClick={() => toggleModuleBypass('comp')}
              className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                !compBypassed
                  ? 'bg-[#22C55E] text-[#0B0D12]'
                  : 'border border-[#303542] bg-[#0B0D12] text-[#646D82]'
              }`}
            >
              {compBypassed ? 'OFF' : 'ON'}
            </button>
          </div>

          <div className="grid grid-cols-3 gap-1 py-1">
            <RotaryKnob
              label="Thresh"
              size="sm"
              accent="violet"
              value={vocalTrack.comp.threshold}
              min={-40}
              max={0}
              step={1}
              defaultValue={-20}
              formatValue={(v) => `${Math.round(v)}dB`}
              onChange={(threshold) => patchCustom({ comp: { ...vocalTrack.comp, threshold } })}
            />
            <RotaryKnob
              label="Ratio"
              size="sm"
              accent="violet"
              value={vocalTrack.comp.ratio}
              min={1}
              max={12}
              step={0.5}
              defaultValue={3.5}
              formatValue={(v) => `${v.toFixed(1)}:1`}
              onChange={(ratio) => patchCustom({ comp: { ...vocalTrack.comp, ratio } })}
            />
            <RotaryKnob
              label="De-Ess"
              size="sm"
              accent="cyan"
              value={vocal.deEssGain}
              min={-10}
              max={0}
              step={0.5}
              defaultValue={-3}
              formatValue={(v) => `${v.toFixed(1)}`}
              onChange={(deEssGain) => patchCustom({ vocal: { ...vocal, deEssGain } })}
            />
          </div>

          <div className="grid grid-cols-2 gap-2 text-[10px] text-[#9299AB]">
            <label className="block">
              <div className="flex justify-between tabular-nums">
                <span>Attack</span>
                <span className="font-mono text-[#F1F3F9]">{Math.round(vocalTrack.comp.attack * 1000)}ms</span>
              </div>
              <input
                type="range"
                min={0.001}
                max={0.1}
                step={0.001}
                value={vocalTrack.comp.attack}
                onChange={(e) =>
                  patchCustom({ comp: { ...vocalTrack.comp, attack: Number(e.target.value) } })
                }
                className="studio-slider w-full"
              />
            </label>
            <label className="block">
              <div className="flex justify-between tabular-nums">
                <span>Release</span>
                <span className="font-mono text-[#F1F3F9]">{Math.round(vocalTrack.comp.release * 1000)}ms</span>
              </div>
              <input
                type="range"
                min={0.04}
                max={0.6}
                step={0.01}
                value={vocalTrack.comp.release}
                onChange={(e) =>
                  patchCustom({ comp: { ...vocalTrack.comp, release: Number(e.target.value) } })
                }
                className="studio-slider w-full"
              />
            </label>
          </div>
        </div>

        {/* Module 4: Saturation & Tone */}
        <div
          className={`flex w-[min(80vw,13rem)] sm:w-52 shrink-0 flex-col justify-between rounded-xl border border-[#303542] studio-rack-panel p-3 transition-opacity ${
            colorBypassed ? 'opacity-50' : ''
          }`}
        >
          <div className="flex items-center justify-between border-b border-[#303542] pb-2">
            <div>
              <div className="text-xs font-semibold text-[#F1F3F9]">Saturation</div>
              <div className="text-[10px] text-[#646D82]">Warmth &amp; Grit</div>
            </div>
            <button
              type="button"
              onClick={() => toggleModuleBypass('color')}
              className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                !colorBypassed
                  ? 'bg-[#EF4444] text-white'
                  : 'border border-[#303542] bg-[#0B0D12] text-[#646D82]'
              }`}
            >
              {colorBypassed ? 'OFF' : 'ON'}
            </button>
          </div>

          <div className="flex items-center justify-around py-2">
            <RotaryKnob
              label="Tube Drive"
              size="md"
              accent="red"
              value={vocal.drive}
              min={0}
              max={1}
              step={0.02}
              defaultValue={0.18}
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(drive) => patchCustom({ vocal: { ...vocal, drive } })}
            />
            <RotaryKnob
              label="Tape Sat"
              size="md"
              accent="blue"
              value={fx.saturation}
              min={0}
              max={1}
              step={0.02}
              defaultValue={0.12}
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(saturation) => patchCustom({ fx: { ...fx, saturation } })}
            />
          </div>

          <label className="block text-[10px] text-[#9299AB]">
            <div className="flex justify-between tabular-nums">
              <span>Lo-Fi Filter</span>
              <span className="font-mono text-[#F1F3F9]">{Math.round(fx.lofiTone * 100)}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={fx.lofiTone}
              onChange={(e) => patchCustom({ fx: { ...fx, lofiTone: Number(e.target.value) } })}
              className="studio-slider w-full"
            />
          </label>
        </div>

        {/* Module 5: Reverb, Delay & Width */}
        <div
          className={`flex w-[min(82vw,14rem)] sm:w-56 shrink-0 flex-col justify-between rounded-xl border border-[#303542] studio-rack-panel p-3 transition-opacity ${
            spaceBypassed ? 'opacity-50' : ''
          }`}
        >
          <div className="flex items-center justify-between border-b border-[#303542] pb-2">
            <div>
              <div className="text-xs font-semibold text-[#F1F3F9]">Space &amp; Ambience</div>
              <div className="text-[10px] text-[#646D82]">Reverb · Delay · Chorus</div>
            </div>
            <button
              type="button"
              onClick={() => toggleModuleBypass('space')}
              className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                !spaceBypassed
                  ? 'bg-[#3B82F6] text-white'
                  : 'border border-[#303542] bg-[#0B0D12] text-[#646D82]'
              }`}
            >
              {spaceBypassed ? 'OFF' : 'ON'}
            </button>
          </div>

          <div className="grid grid-cols-3 gap-1 py-2">
            <RotaryKnob
              label="Reverb"
              size="sm"
              accent="cyan"
              value={vocalTrack.reverbSend}
              min={0}
              max={1}
              step={0.02}
              defaultValue={0.22}
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(reverbSend) => patchCustom({ reverbSend })}
            />
            <RotaryKnob
              label="Delay"
              size="sm"
              accent="cyan"
              value={vocalTrack.delaySend}
              min={0}
              max={1}
              step={0.02}
              defaultValue={0.12}
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(delaySend) => patchCustom({ delaySend })}
            />
            <RotaryKnob
              label="Chorus"
              size="sm"
              accent="violet"
              value={fx.chorus}
              min={0}
              max={1}
              step={0.02}
              defaultValue={0.1}
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(chorus) => patchCustom({ fx: { ...fx, chorus } })}
            />
          </div>

          <div className="text-[10px] text-[#646D82] text-center">
            Double-click any dial to reset
          </div>
        </div>
      </div>
      )}
    </div>
  );
};
