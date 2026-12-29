import React, { useState } from 'react';
import {
  Copy,
  Dices,
  Eraser,
  Plus,
  SlidersHorizontal,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { Clip, DRUM_KITS, DrumClipData, DrumKitId, Track } from '../types/studio';
import { audioEngine } from '../lib/audioEngine';
import {
  DRUM_PATTERN_PRESETS,
  DrumPatternStyleId,
  buildLibraryDrumPattern,
} from '../lib/presetLibrary';

interface DrumSequencerProps {
  drumTrack: Track | undefined;
  activeClip: Clip | undefined;
  currentBeat: number;
  isPlaying: boolean;
  variant?: 'dock' | 'workspace';
  onUpdateDrumClip: (trackId: string, clipId: string, nextData: DrumClipData) => void;
  onCreateDrumTrackAndClip: () => void;
}

export const DrumSequencer: React.FC<DrumSequencerProps> = ({
  drumTrack,
  activeClip,
  currentBeat,
  isPlaying,
  variant = 'dock',
  onUpdateDrumClip,
  onCreateDrumTrackAndClip,
}) => {
  const [selectedCell, setSelectedCell] = useState<{ rowIdx: number; stepIdx: number } | null>(null);
  const [showRowMix, setShowRowMix] = useState(false);

  if (!drumTrack || !activeClip?.drum) {
    return (
      <div className="flex h-full flex-col items-center justify-center bg-[#0B0D12] p-6 text-center">
        <p className="font-display text-sm font-semibold text-[#F1F3F9]">No drum pattern selected</p>
        <p className="mt-1 max-w-sm text-xs text-[#9299AB]">
          Create a drum machine track to paint beats with synthesized 808, 909, Lo-Fi, and studio kits.
        </p>
        <button
          type="button"
          onClick={onCreateDrumTrackAndClip}
          className="mt-4 flex h-9 items-center gap-1.5 rounded-lg studio-brand-gradient px-4 text-xs font-semibold text-white shadow-lg shadow-[#2563EB]/25 hover:brightness-110 active:scale-[0.98] transition-all"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Add Drum Pattern</span>
        </button>
      </div>
    );
  }

  const drum = activeClip.drum;
  const activeStep = isPlaying
    ? Math.floor(((currentBeat - activeClip.startBeat) / 0.25) % drum.stepCount + drum.stepCount) %
      drum.stepCount
    : -1;

  const update = (next: DrumClipData) => onUpdateDrumClip(drumTrack.id, activeClip.id, next);

  const toggleStep = (rowIdx: number, stepIdx: number) => {
    const row = drum.rows[rowIdx];
    const nextActive = !row.steps[stepIdx]?.active;
    const vel = row.steps[stepIdx]?.velocity ?? 0.85;
    if (nextActive) {
      void audioEngine.auditionDrumHit(drum.kitId, rowIdx, vel, row.pitch);
    }
    setSelectedCell({ rowIdx, stepIdx });
    const nextRows = drum.rows.map((r, ri) =>
      ri !== rowIdx
        ? r
        : {
            ...r,
            steps: r.steps.map((s, si) => (si === stepIdx ? { ...s, active: nextActive } : s)),
          }
    );
    update({ ...drum, rows: nextRows });
  };

  const setStepCount = (nextCount: 16 | 32) => {
    if (nextCount === drum.stepCount) return;
    const nextRows = drum.rows.map((row) => {
      if (nextCount === 32) {
        const firstHalf = row.steps.slice(0, 16);
        const doubled = [...firstHalf, ...firstHalf.map((s) => ({ ...s }))];
        return { ...row, steps: doubled };
      }
      return { ...row, steps: row.steps.slice(0, 16) };
    });
    update({ ...drum, stepCount: nextCount, rows: nextRows });
  };

  const duplicate16To32 = () => {
    const nextRows = drum.rows.map((row) => {
      const bar1 = row.steps.slice(0, 16);
      return {
        ...row,
        steps: [...bar1.map((s) => ({ ...s })), ...bar1.map((s) => ({ ...s }))],
      };
    });
    update({ ...drum, stepCount: 32, rows: nextRows });
  };

  const applyPresetPattern = (style: DrumPatternStyleId | 'empty') => {
    const preset = buildLibraryDrumPattern(drum.kitId, style);
    const nextRows =
      drum.stepCount === 32
        ? preset.rows.map((r) => ({
            ...r,
            steps: [...r.steps.map((s) => ({ ...s })), ...r.steps.map((s) => ({ ...s }))],
          }))
        : preset.rows;
    update({ ...preset, stepCount: drum.stepCount, kitId: drum.kitId, rows: nextRows });
  };

  const randomize = () => {
    const nextRows = drum.rows.map((row, ri) => ({
      ...row,
      steps: row.steps.map((_, si) => {
        const mod = si % 16;
        if (ri === 0) {
          return {
            active: mod === 0 || (mod % 4 === 2 && Math.random() > 0.55) || (mod === 10 && Math.random() > 0.4),
            velocity: 0.92,
          };
        }
        if (ri === 1) return { active: mod === 4 || mod === 12, velocity: 0.85 };
        if (ri === 2) return { active: (mod === 4 || mod === 12) && Math.random() > 0.35, velocity: 0.65 };
        if (ri === 3) {
          return {
            active: mod % 2 === 0 ? Math.random() > 0.2 : Math.random() > 0.68,
            velocity: mod % 2 === 0 ? 0.68 : 0.42,
          };
        }
        if (ri === 4) return { active: mod === 6 || mod === 14 ? Math.random() > 0.55 : false, velocity: 0.55 };
        return { active: Math.random() > 0.84, velocity: 0.58 };
      }),
    }));
    update({ ...drum, rows: nextRows });
  };

  const selectedStepObj =
    selectedCell && drum.rows[selectedCell.rowIdx]?.steps[selectedCell.stepIdx]
      ? {
          row: drum.rows[selectedCell.rowIdx],
          step: drum.rows[selectedCell.rowIdx].steps[selectedCell.stepIdx],
        }
      : null;

  const updateSelectedVelocity = (vel: number) => {
    if (!selectedCell) return;
    const { rowIdx, stepIdx } = selectedCell;
    const nextRows = drum.rows.map((r, ri) =>
      ri !== rowIdx
        ? r
        : {
            ...r,
            steps: r.steps.map((s, si) =>
              si === stepIdx ? { ...s, active: true, velocity: vel } : s
            ),
          }
    );
    update({ ...drum, rows: nextRows });
  };

  return (
    <div className="flex h-full min-h-0 flex-col studio-blue-stage">
      {/* Drum Toolbar */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[#303542] bg-[#151821] px-3 py-2">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-display text-xs font-semibold text-[#F1F3F9] mr-1">
            {drumTrack.name}
          </span>
          <select
            value={drum.kitId}
            onChange={(e) => update({ ...drum, kitId: e.target.value as DrumKitId })}
            className="h-7 rounded-lg border border-[#303542] bg-[#0B0D12] px-2 text-xs text-[#F1F3F9] focus:border-[#3B82F6] focus:outline-none"
            aria-label="Drum kit"
          >
            {Object.entries(DRUM_KITS).map(([id, kit]) => (
              <option key={id} value={id} className="bg-[#151821]">
                {kit.label}
              </option>
            ))}
          </select>

          {/* 16 / 32 Step Switcher */}
          <div className="flex items-center rounded-lg border border-[#303542] bg-[#0B0D12] p-0.5">
            {([16, 32] as const).map((cnt) => (
              <button
                key={cnt}
                type="button"
                onClick={() => setStepCount(cnt)}
                className={`rounded-md px-2 py-0.5 font-mono text-[10px] font-semibold transition-colors ${
                  drum.stepCount === cnt
                    ? 'bg-[#3B82F6] text-white'
                    : 'text-[#9299AB] hover:text-[#F1F3F9]'
                }`}
              >
                {cnt}st
              </button>
            ))}
          </div>

          <label className="flex items-center gap-1.5 text-[11px] text-[#9299AB] ml-1">
            <span>Swing</span>
            <input
              type="range"
              min={0}
              max={0.45}
              step={0.01}
              value={drum.swing}
              onChange={(e) => update({ ...drum, swing: Number(e.target.value) })}
              className="studio-slider studio-slider-red w-16 sm:w-20"
            />
            <span className="font-mono tabular-nums text-[#F87171] w-7">
              {Math.round(drum.swing * 100)}%
            </span>
          </label>
        </div>

        <div className="flex items-center gap-1 flex-wrap">
          <select
            defaultValue=""
            onChange={(e) => {
              if (!e.target.value) return;
              applyPresetPattern(e.target.value as DrumPatternStyleId);
              e.target.value = '';
            }}
            className="h-7 rounded-lg border border-[#303542] bg-[#0B0D12] px-2 text-[11px] text-[#F1F3F9] focus:border-[#3B82F6] focus:outline-none"
            aria-label="Load drum pattern preset"
          >
            <option value="" disabled className="bg-[#151821]">
              Pattern Presets ({DRUM_PATTERN_PRESETS.length})
            </option>
            {DRUM_PATTERN_PRESETS.map((p) => (
              <option key={p.id} value={p.id} className="bg-[#151821]">
                {p.label} · {p.genre}
              </option>
            ))}
          </select>

          {(['trap', 'house', 'lofi', 'afrobeats'] as const).map((style) => (
            <button
              key={style}
              type="button"
              onClick={() => applyPresetPattern(style)}
              className="hidden lg:inline-flex h-7 items-center rounded-lg border border-[#303542] bg-[#20242F] px-2 text-[11px] capitalize text-[#9299AB] hover:border-[#3B82F6] hover:text-[#F1F3F9] active:scale-95 transition-all"
            >
              {style}
            </button>
          ))}

          <button
            type="button"
            onClick={duplicate16To32}
            className="flex h-7 items-center gap-1 rounded-lg border border-[#303542] bg-[#20242F] px-2 text-[11px] text-[#9299AB] hover:border-[#3B82F6] hover:text-[#F1F3F9] transition-colors"
            title="Duplicate 16 steps across 32 steps"
          >
            <Copy className="h-3 w-3" />
            <span className="hidden sm:inline">2x</span>
          </button>

          <button
            type="button"
            onClick={() => setShowRowMix((v) => !v)}
            className={`flex h-7 items-center gap-1 rounded-lg border px-2 text-[11px] transition-colors ${
              showRowMix
                ? 'border-[#3B82F6] bg-[#3B82F6]/15 text-[#F1F3F9]'
                : 'border-[#303542] bg-[#20242F] text-[#9299AB] hover:text-[#F1F3F9]'
            }`}
            title="Toggle per-pad pitch & gain"
          >
            <SlidersHorizontal className="h-3 w-3" />
            <span className="hidden sm:inline">Pad Mix</span>
          </button>

          <button
            type="button"
            onClick={randomize}
            className="flex h-7 items-center gap-1 rounded-lg border border-[#303542] bg-[#20242F] px-2 text-[11px] text-[#9299AB] hover:border-[#EF4444] hover:text-[#F1F3F9] active:scale-95 transition-all"
            title="Generate groove variation"
          >
            <Dices className="h-3.5 w-3.5 text-[#EF4444]" />
            <span className="hidden sm:inline">Groove</span>
          </button>

          <button
            type="button"
            onClick={() => applyPresetPattern('empty')}
            className="flex h-7 items-center justify-center rounded-lg border border-[#303542] bg-[#20242F] px-2 text-[#9299AB] hover:border-[#FF4057]/60 hover:text-[#FF4057] transition-colors"
            title="Clear pattern"
            aria-label="Clear pattern"
          >
            <Eraser className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Drum Pads Bar & Selected Step Velocity Editor */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[#303542]/70 bg-[#151821]/60 px-3 py-1.5">
        <div className="flex items-center gap-1.5 overflow-x-auto studio-scroll py-0.5">
          {drum.rows.map((row, rowIdx) => {
            const hitNow = activeStep >= 0 && row.steps[activeStep]?.active && !row.muted;
            return (
              <button
                key={row.id}
                type="button"
                onPointerDown={() => void audioEngine.auditionDrumHit(drum.kitId, rowIdx, 0.92, row.pitch)}
                  className={`flex min-h-[34px] items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-semibold transition-all whitespace-nowrap shrink-0 select-none active:scale-95 ${
                  hitNow
                    ? 'border-[#EF4444] bg-[#EF4444]/25 text-[#F1F3F9] shadow-sm shadow-[#EF4444]/30'
                    : 'border-[#303542] bg-[#20242F] text-[#F1F3F9] hover:border-[#3B82F6]'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    hitNow ? 'bg-[#EF4444]' : rowIdx % 2 === 0 ? 'bg-[#3B82F6]' : 'bg-[#EF4444]'
                  }`}
                />
                <span>{variant === 'workspace' ? row.name : row.shortName}</span>
              </button>
            );
          })}
        </div>

        {selectedStepObj && selectedCell && (
          <div className="flex items-center gap-2 text-[11px] text-[#9299AB] shrink-0">
            <span className="font-mono text-[#F1F3F9]">
              {selectedStepObj.row.shortName} #{selectedCell.stepIdx + 1}
            </span>
            <input
              type="range"
              min={0.15}
              max={1}
              step={0.05}
              value={selectedStepObj.step.velocity}
              onChange={(e) => updateSelectedVelocity(Number(e.target.value))}
              className="studio-slider w-20"
              aria-label="Selected step velocity"
            />
            <span className="font-mono text-[#60A5FA] tabular-nums w-8">
              {Math.round(selectedStepObj.step.velocity * 100)}%
            </span>
          </div>
        )}
      </div>

      {/* Step Grid */}
      <div className="flex-1 overflow-auto studio-scroll studio-grid-bg p-2.5 sm:p-3">
        <div
          className={`space-y-1.5 ${
            drum.stepCount === 32 ? 'min-w-[980px] sm:min-w-[1060px]' : 'min-w-[600px] sm:min-w-[680px]'
          }`}
        >
          {/* Step Numbers */}
          <div className="flex items-center gap-2 pl-30 sm:pl-44">
            {Array.from({ length: drum.stepCount }).map((_, idx) => (
              <div
                key={idx}
                className={`flex-1 text-center font-mono text-[10px] tabular-nums ${
                  idx === activeStep
                    ? 'font-bold text-[#EF4444]'
                    : idx % 4 === 0
                      ? 'text-[#F1F3F9]'
                      : 'text-[#646D82]'
                }`}
              >
                {idx + 1}
              </div>
            ))}
          </div>

          {drum.rows.map((row, rowIdx) => (
            <div key={row.id} className="space-y-1">
              <div className="flex items-center gap-2">
                {/* Row Header */}
                <div className="flex w-28 sm:w-42 shrink-0 items-center gap-1 sm:gap-1.5 pr-0.5 sm:pr-1">
                  <button
                    type="button"
                    onPointerDown={() =>
                      void audioEngine.auditionDrumHit(drum.kitId, rowIdx, 0.9, row.pitch)
                    }
                    className="flex-1 rounded-lg border border-[#303542] studio-rack-panel px-2 sm:px-2.5 py-2.5 sm:py-2 text-left text-[11px] sm:text-xs font-medium text-[#F1F3F9] hover:border-[#3B82F6] active:scale-[0.98] transition-all truncate touch-manipulation"
                  >
                    <span className="sm:hidden">{row.shortName}</span>
                    <span className="hidden sm:inline">{row.name}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const nextRows = drum.rows.map((r, ri) =>
                        ri === rowIdx ? { ...r, muted: !r.muted } : r
                      );
                      update({ ...drum, rows: nextRows });
                    }}
                    className={`flex h-9 w-9 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-lg border transition-colors ${
                      row.muted
                        ? 'border-[#FF4057]/50 bg-[#FF4057]/15 text-[#FF4057]'
                        : 'border-[#303542] bg-[#151821] text-[#646D82] hover:text-[#F1F3F9]'
                    }`}
                    aria-label={row.muted ? `Unmute ${row.name}` : `Mute ${row.name}`}
                  >
                    {row.muted ? (
                      <VolumeX className="h-3.5 w-3.5" />
                    ) : (
                      <Volume2 className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>

                {/* Tactile MPC Step Pads */}
                <div className="flex flex-1 gap-1 sm:gap-1.5">
                  {row.steps.slice(0, drum.stepCount).map((step, stepIdx) => {
                    const isDownbeatGroup = Math.floor(stepIdx / 4) % 2 === 0;
                    const isPlayhead = stepIdx === activeStep;
                    const isSelected =
                      selectedCell?.rowIdx === rowIdx && selectedCell?.stepIdx === stepIdx;
                    const isRedRow = rowIdx % 2 === 1;
                    return (
                      <button
                        key={stepIdx}
                        type="button"
                        onClick={() => toggleStep(rowIdx, stepIdx)}
                        className={`relative h-11 sm:h-10 min-w-[30px] flex-1 overflow-hidden rounded-md border transition-all touch-manipulation active:scale-95 ${
                          step.active
                            ? isPlayhead
                              ? 'border-white bg-[#EF4444] shadow-[0_0_12px_rgba(239,68,68,0.55)]'
                              : isRedRow
                                ? 'border-[#F87171]/80 bg-gradient-to-b from-[#EF4444] to-[#B91C1C] shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_2px_6px_rgba(239,68,68,0.3)]'
                                : 'border-[#60A5FA]/80 bg-gradient-to-b from-[#3B82F6] to-[#1D4ED8] shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_2px_6px_rgba(59,130,246,0.3)]'
                            : isPlayhead
                              ? 'border-[#EF4444]/85 bg-[#20242F] shadow-[0_0_8px_rgba(239,68,68,0.25)]'
                              : isDownbeatGroup
                                ? 'border-[#303542] bg-[#151821] shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] hover:border-[#3B82F6]/65'
                                : 'border-[#20242F] bg-[#11141C] shadow-[inset_0_1px_0_rgba(255,255,255,0.03)] hover:border-[#3B82F6]/65'
                        } ${isSelected ? 'ring-1 ring-[#F1F3F9]' : ''}`}
                        aria-label={`${row.name} step ${stepIdx + 1}`}
                      >
                        {step.active ? (
                          <div
                            className="absolute bottom-0 left-0 right-0 bg-white/30"
                            style={{ height: `${Math.round(step.velocity * 42)}%` }}
                          />
                        ) : (
                          <span
                            className={`absolute bottom-1 left-1.5 right-1.5 h-[2px] rounded-full ${
                              isPlayhead
                                ? 'bg-[#EF4444]/80'
                                : stepIdx % 4 === 0
                                  ? 'bg-[#303542]'
                                  : 'bg-transparent'
                            }`}
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Optional Per-Pad Gain & Pitch */}
              {showRowMix && (
                <div className="flex flex-wrap items-center gap-4 pl-30 sm:pl-44 py-1 text-[10px] text-[#9299AB]">
                  <label className="flex items-center gap-1.5">
                    <span>Level</span>
                    <input
                      type="range"
                      min={0}
                      max={1.4}
                      step={0.05}
                      value={row.gain}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        update({
                          ...drum,
                          rows: drum.rows.map((r, ri) => (ri === rowIdx ? { ...r, gain: val } : r)),
                        });
                      }}
                      className="studio-slider w-20"
                    />
                    <span className="font-mono text-[#F1F3F9] tabular-nums w-8">
                      {Math.round(row.gain * 100)}%
                    </span>
                  </label>
                  <label className="flex items-center gap-1.5">
                    <span>Pitch</span>
                    <input
                      type="range"
                      min={-12}
                      max={12}
                      step={1}
                      value={row.pitch}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        update({
                          ...drum,
                          rows: drum.rows.map((r, ri) => (ri === rowIdx ? { ...r, pitch: val } : r)),
                        });
                      }}
                      className="studio-slider studio-slider-red w-20"
                    />
                    <span className="font-mono text-[#F87171] tabular-nums w-8">
                      {row.pitch > 0 ? `+${row.pitch}` : row.pitch}st
                    </span>
                  </label>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
