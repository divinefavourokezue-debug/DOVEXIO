import React from 'react';
import {
  Copy,
  Mic2,
  RotateCcw,
  Scissors,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import {
  AudioClipData,
  Clip,
  TRACK_COLORS,
  Track,
} from '../types/studio';
import { EnhancedFxPreset } from '../types/fx';
import { TRACK_FX_PRESETS, TrackFxPreset } from '../lib/presetLibrary';
import { CustomTrackFxPreset } from '../lib/customPresets';
import { FX_LIBRARY_PRESETS, pushRecentFxPresetId } from '../lib/fxPresetsCatalog';
import { RotaryKnob } from './RotaryKnob';

interface TrackInspectorProps {
  variant?: 'sidebar' | 'sheet';
  track: Track | undefined;
  selectedClip: Clip | undefined;
  customPresets: CustomTrackFxPreset[];
  onClose: () => void;
  onUpdateTrack: (trackId: string, patch: Partial<Track>) => void;
  onUpdateClip: (trackId: string, clipId: string, patch: Partial<Clip>) => void;
  onUpdateAudioClip: (trackId: string, clipId: string, patch: Partial<AudioClipData>) => void;
  onOpenFxEditor: (track: Track) => void;
  onOpenVocalStudio: () => void;
  onSplitClip: () => void;
  onDuplicateClip: () => void;
  onDeleteClip: () => void;
}

export const TrackInspector: React.FC<TrackInspectorProps> = ({
  variant = 'sidebar',
  track,
  selectedClip,
  customPresets,
  onClose,
  onUpdateTrack,
  onUpdateClip,
  onUpdateAudioClip,
  onOpenFxEditor,
  onOpenVocalStudio,
  onSplitClip,
  onDuplicateClip,
  onDeleteClip,
}) => {
  const containerClass =
    variant === 'sheet'
      ? 'flex flex-1 min-h-0 w-full flex-col bg-[#151821] overflow-hidden'
      : 'flex h-full w-68 shrink-0 flex-col border-l border-[#303542] bg-[#151821] overflow-hidden';

  if (!track) {
    return (
      <aside className={containerClass}>
        <div className="flex h-10 items-center justify-between border-b border-[#303542] px-3.5">
          <span className="text-xs font-semibold text-[#F1F3F9]">Inspector</span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-[#9299AB] hover:bg-[#20242F] hover:text-[#F1F3F9]"
            aria-label="Close inspector"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
        <div className="flex flex-1 items-center justify-center p-6 text-center text-xs text-[#646D82]">
          Select any track or clip to inspect channel controls, color, FX, and fades.
        </div>
      </aside>
    );
  }

  const allPresets: Array<TrackFxPreset | CustomTrackFxPreset | EnhancedFxPreset> = [
    ...customPresets,
    ...FX_LIBRARY_PRESETS,
    ...TRACK_FX_PRESETS,
  ];
  const audio = selectedClip?.type === 'audio' ? selectedClip.audio : undefined;

  return (
    <aside
      aria-label="Track and clip inspector"
      className={containerClass}
    >
      <div className="flex h-10 shrink-0 items-center justify-between border-b border-[#303542] px-3.5">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="h-2.5 w-2.5 shrink-0 rounded-full"
            style={{ backgroundColor: track.color }}
          />
          <span className="text-xs font-semibold text-[#F1F3F9] truncate">
            {track.name}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-md p-1 text-[#9299AB] hover:bg-[#20242F] hover:text-[#F1F3F9]"
          aria-label="Close inspector"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto studio-scroll p-3.5 space-y-4">
        {/* Track Controls */}
        <section className="space-y-3 rounded-xl border border-[#303542] bg-[#0B0D12] p-3">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#646D82]">
              Channel Strip
            </span>
            <span className="font-mono text-[10px] uppercase text-[#9299AB]">{track.type}</span>
          </div>

          <div className="flex items-center justify-around py-1">
            <RotaryKnob
              label="Volume"
              size="sm"
              accent="violet"
              value={track.volumeDb}
              min={-36}
              max={6}
              step={0.5}
              defaultValue={0}
              formatValue={(v) => `${v > 0 ? '+' : ''}${v.toFixed(1)}dB`}
              onChange={(volumeDb) => onUpdateTrack(track.id, { volumeDb })}
            />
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
                Math.abs(v) < 0.03 ? 'C' : v < 0 ? `${Math.round(Math.abs(v) * 100)}L` : `${Math.round(v * 100)}R`
              }
              onChange={(pan) => onUpdateTrack(track.id, { pan })}
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1 text-[10px] text-[#9299AB]">
              <div className="flex justify-between tabular-nums">
                <span>Reverb</span>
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
            <label className="space-y-1 text-[10px] text-[#9299AB]">
              <div className="flex justify-between tabular-nums">
                <span>Delay</span>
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

          {/* Track Color Swatches */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-medium text-[#9299AB]">Track &amp; Voice Color</span>
              <span className="font-mono text-[9px] uppercase text-[#646D82]">{track.color}</span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {TRACK_COLORS.map((col) => (
                <button
                  key={col}
                  type="button"
                  onClick={() => onUpdateTrack(track.id, { color: col })}
                  className={`h-4.5 w-4.5 rounded-full transition-transform ${
                    track.color.toLowerCase() === col.toLowerCase()
                      ? 'ring-2 ring-white scale-110'
                      : 'opacity-80 hover:opacity-100'
                  }`}
                  style={{ backgroundColor: col }}
                  aria-label={`Set track color ${col}`}
                />
              ))}
              <label
                className="relative flex h-4.5 w-4.5 cursor-pointer items-center justify-center rounded-full border border-white/40 bg-[conic-gradient(#EF4444,#F59E0B,#10B981,#3B82F6,#A855F7,#EF4444)] hover:scale-110 transition-transform"
                title="Pick custom track & voice color"
              >
                <input
                  type="color"
                  value={track.color}
                  onChange={(e) => onUpdateTrack(track.id, { color: e.target.value })}
                  className="sr-only"
                  aria-label="Pick custom track color"
                />
              </label>
            </div>
          </div>
        </section>

        {/* Quick FX Assignment */}
        {(track.type === 'vocal' || track.type === 'audio') && (
          <section className="space-y-2.5 rounded-xl border border-[#303542] bg-[#0B0D12] p-3">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-[#646D82]">
                FX Chain
              </span>
              <button
                type="button"
                onClick={() => onUpdateTrack(track.id, { fxAllBypassed: !track.fxAllBypassed })}
                className={`text-[10px] font-semibold ${
                  track.fxAllBypassed ? 'text-[#646D82]' : 'text-[#22C55E]'
                }`}
              >
                {track.fxAllBypassed ? 'Bypassed' : 'Active'}
              </button>
            </div>

            <select
              value={
                allPresets.some((p) => p.id === track.fxPresetId) ? track.fxPresetId : ''
              }
              onChange={(e) => {
                const preset = allPresets.find((p) => p.id === e.target.value);
                if (!preset) return;
                const presetChain =
                  'fxChain' in preset && Array.isArray(preset.fxChain)
                    ? preset.fxChain.map((slot) => ({ ...slot, params: { ...slot.params } }))
                    : undefined;
                const presetMix =
                  'fxMix' in preset && typeof preset.fxMix === 'number' ? preset.fxMix : undefined;
                const isRawPreset = preset.id === 'vox_raw_clean';
                const presetBypass = 'fxBypass' in preset && preset.fxBypass ? { ...preset.fxBypass } : undefined;
                onUpdateTrack(track.id, {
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
                  ...('gate' in preset && preset.gate ? { gate: { ...preset.gate } } : {}),
                  ...('sidechain' in preset && preset.sidechain ? { sidechain: { ...preset.sidechain } } : {}),
                  ...('denoiser' in preset && preset.denoiser ? { denoiser: { ...preset.denoiser } } : {}),
                  fxChain: isRawPreset ? [] : (presetChain ?? []),
                  fxMix: presetMix ?? 1,
                  fxAllBypassed: isRawPreset,
                  reverbSend: preset.reverbSend,
                  delaySend: preset.delaySend,
                  fxPresetId: preset.id,
                  fxPresetName: isRawPreset ? 'Raw Voice' : preset.name,
                  ...(track.type === 'vocal' && preset.vocal
                    ? {
                        vocal: {
                          ...preset.vocal,
                          ...(preset.vocal.autoPitch
                            ? { autoPitch: { ...preset.vocal.autoPitch } }
                            : {}),
                        },
                      }
                    : {}),
                });
                pushRecentFxPresetId(preset.id);
              }}
              className="h-8 w-full rounded-lg border border-[#303542] bg-[#151821] px-2 text-xs text-[#F1F3F9] focus:border-[#3B82F6] focus:outline-none"
            >
              <option value="" disabled>
                {track.fxPresetName || 'Choose FX preset'}
              </option>
              {allPresets.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} · {p.genre}
                </option>
              ))}
            </select>

            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => onOpenFxEditor(track)}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#303542] bg-[#151821] py-1.5 text-[11px] font-medium text-[#F1F3F9] hover:border-[#3B82F6]"
              >
                <SlidersHorizontal className="h-3 w-3 text-[#3B82F6]" />
                <span>FX &amp; Presets</span>
              </button>
              {track.type === 'vocal' && (
                <button
                  type="button"
                  onClick={onOpenVocalStudio}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#EF4444]/16 border border-[#EF4444]/45 py-1.5 text-[11px] font-medium text-[#F1F3F9] hover:bg-[#EF4444]/28"
                >
                  <Mic2 className="h-3 w-3 text-[#EF4444]" />
                  <span>Vocal Rack</span>
                </button>
              )}
            </div>
          </section>
        )}

        {/* Selected Clip Inspector */}
        {selectedClip && (
          <section className="space-y-3 rounded-xl border border-[#303542] bg-[#0B0D12] p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-[#646D82]">
                Selected Clip
              </span>
              <span className="font-mono text-[10px] text-[#3B82F6] tabular-nums">
                {selectedClip.durationBeats.toFixed(1)}b
              </span>
            </div>

            <div className="text-xs font-semibold text-[#F1F3F9] truncate">
              {selectedClip.name}
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-medium text-[#9299AB]">
                  {selectedClip.type === 'audio' ? 'Recorded Voice Color' : 'Clip Color'}
                </span>
                <span className="font-mono text-[9px] uppercase text-[#646D82]">
                  {selectedClip.color}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {TRACK_COLORS.map((col) => (
                  <button
                    key={col}
                    type="button"
                    onClick={() => onUpdateClip(track.id, selectedClip.id, { color: col })}
                    className={`h-4 w-4 rounded-full transition-transform ${
                      selectedClip.color.toLowerCase() === col.toLowerCase()
                        ? 'ring-2 ring-white scale-110'
                        : 'opacity-80 hover:opacity-100'
                    }`}
                    style={{ backgroundColor: col }}
                    aria-label={`Set clip color ${col}`}
                  />
                ))}
                <label
                  className="relative flex h-4 w-4 cursor-pointer items-center justify-center rounded-full border border-white/40 bg-[conic-gradient(#EF4444,#F59E0B,#10B981,#3B82F6,#A855F7,#EF4444)] hover:scale-110 transition-transform"
                  title="Pick custom recorded voice color"
                >
                  <input
                    type="color"
                    value={selectedClip.color}
                    onChange={(e) => onUpdateClip(track.id, selectedClip.id, { color: e.target.value })}
                    className="sr-only"
                    aria-label="Pick custom clip color"
                  />
                </label>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={onSplitClip}
                className="flex items-center justify-center gap-1 rounded-lg border border-[#303542] bg-[#151821] py-1.5 text-[10px] text-[#F1F3F9] hover:border-[#3B82F6]"
              >
                <Scissors className="h-3 w-3" />
                <span>Split</span>
              </button>
              <button
                type="button"
                onClick={onDuplicateClip}
                className="flex items-center justify-center gap-1 rounded-lg border border-[#303542] bg-[#151821] py-1.5 text-[10px] text-[#F1F3F9] hover:border-[#3B82F6]"
              >
                <Copy className="h-3 w-3" />
                <span>Dup</span>
              </button>
              <button
                type="button"
                onClick={onDeleteClip}
                className="flex items-center justify-center gap-1 rounded-lg border border-[#303542] bg-[#151821] py-1.5 text-[10px] text-[#EF4444] hover:bg-[#EF4444]/12"
              >
                <Trash2 className="h-3 w-3" />
                <span>Del</span>
              </button>
            </div>

            {audio && (
              <div className="space-y-2.5 border-t border-[#303542] pt-2.5 text-[11px] text-[#9299AB]">
                <label className="block space-y-1">
                  <div className="flex justify-between tabular-nums">
                    <span>Gain</span>
                    <span className="font-mono text-[#F1F3F9]">{Math.round(audio.gain * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={2}
                    step={0.05}
                    value={audio.gain}
                    onChange={(e) =>
                      onUpdateAudioClip(track.id, selectedClip.id, { gain: Number(e.target.value) })
                    }
                    className="studio-slider w-full"
                  />
                </label>

                <label className="block space-y-1">
                  <div className="flex justify-between tabular-nums">
                    <span>Pitch Transpose</span>
                    <span className="font-mono text-[#F1F3F9]">
                      {(audio.pitchSemitones ?? 0) > 0 ? '+' : ''}
                      {audio.pitchSemitones ?? 0} st
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-12}
                    max={12}
                    step={1}
                    value={audio.pitchSemitones ?? 0}
                    onChange={(e) =>
                      onUpdateAudioClip(track.id, selectedClip.id, {
                        pitchSemitones: Number(e.target.value),
                      })
                    }
                    className="studio-slider w-full"
                  />
                </label>

                <div className="grid grid-cols-2 gap-2">
                  <label className="block space-y-1">
                    <div className="flex justify-between tabular-nums">
                      <span>Fade In</span>
                      <span className="font-mono text-[#F1F3F9]">{audio.fadeIn.toFixed(1)}b</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={4}
                      step={0.05}
                      value={audio.fadeIn}
                      onChange={(e) =>
                        onUpdateAudioClip(track.id, selectedClip.id, {
                          fadeIn: Number(e.target.value),
                        })
                      }
                      className="studio-slider studio-slider-red w-full"
                    />
                  </label>
                  <label className="block space-y-1">
                    <div className="flex justify-between tabular-nums">
                      <span>Fade Out</span>
                      <span className="font-mono text-[#F1F3F9]">{audio.fadeOut.toFixed(1)}b</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={4}
                      step={0.05}
                      value={audio.fadeOut}
                      onChange={(e) =>
                        onUpdateAudioClip(track.id, selectedClip.id, {
                          fadeOut: Number(e.target.value),
                        })
                      }
                      className="studio-slider studio-slider-red w-full"
                    />
                  </label>
                </div>

                <div className="flex items-center justify-between pt-1">
                  <span className="text-[10px] text-[#646D82]">
                    {audio.tunedApplied ? 'Tuned ' : ''}
                    {audio.reversed ? '· Reversed' : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateAudioClip(track.id, selectedClip.id, {
                        pitchSemitones: 0,
                        fadeIn: 0,
                        fadeOut: 0,
                        gain: 1,
                      })
                    }
                    className="flex items-center gap-1 rounded border border-[#303542] bg-[#151821] px-2 py-0.5 text-[10px] text-[#9299AB] hover:text-[#F1F3F9]"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>Reset</span>
                  </button>
                </div>
              </div>
            )}
          </section>
        )}

        {track.type === 'synth' && (
          <div className="rounded-xl border border-[#303542] bg-[#0B0D12] p-3 text-xs space-y-1.5">
            <div className="flex items-center gap-1.5 font-semibold text-[#F1F3F9]">
              <Sparkles className="h-3.5 w-3.5 text-[#3B82F6]" />
              <span>Synth Voice</span>
            </div>
            <p className="text-[11px] text-[#9299AB]">
              Wave: <span className="font-mono text-[#F1F3F9]">{track.synth?.waveform ?? 'sawtooth'}</span> · Cutoff:{' '}
              <span className="font-mono text-[#3B82F6]">{track.synth?.cutoff ?? 2400} Hz</span>
            </p>
          </div>
        )}

        {track.type === 'drum' && (
          <div className="rounded-xl border border-[#303542] bg-[#0B0D12] p-3 text-xs space-y-1.5">
            <div className="flex items-center gap-1.5 font-semibold text-[#F1F3F9]">
              <Wand2 className="h-3.5 w-3.5 text-[#EF4444]" />
              <span>Drum Kit</span>
            </div>
            <p className="text-[11px] text-[#9299AB]">
              Kit: <span className="font-mono text-[#F1F3F9]">{track.drumKitId ?? 'trap_808'}</span>
            </p>
          </div>
        )}
      </div>
    </aside>
  );
};
