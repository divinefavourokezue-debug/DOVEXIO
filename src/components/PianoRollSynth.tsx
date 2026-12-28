import React, { useEffect, useState } from 'react';
import { Eraser, Lock, Magnet, Plus, Sparkles } from 'lucide-react';
import {
  Clip,
  MidiNote,
  RootKey,
  SYNTH_PRESETS,
  ScaleType,
  SynthPresetId,
  SynthSettings,
  Track,
} from '../types/studio';
import {
  generateId,
  isBlackKey,
  isNoteInScale,
  midiToNoteName,
  snapMidiToScale,
} from '../lib/musicTheory';
import { audioEngine } from '../lib/audioEngine';
import { SYNTH_TONE_PRESETS } from '../lib/presetLibrary';
import { RotaryKnob } from './RotaryKnob';

interface PianoRollSynthProps {
  synthTrack: Track | undefined;
  activeClip: Clip | undefined;
  rootKey: RootKey;
  scale: ScaleType;
  currentBeat: number;
  isPlaying: boolean;
  variant?: 'dock' | 'workspace';
  onUpdateSynth: (trackId: string, synth: SynthSettings) => void;
  onUpdateMidiNotes: (trackId: string, clipId: string, notes: MidiNote[]) => void;
  onCreateSynthTrackAndClip: () => void;
  onOpenChordSuggester: () => void;
}

// MIDI pitches C5 (72) down to C3 (48)
const PIANO_ROLL_NOTES = Array.from({ length: 25 }, (_, i) => 72 - i);
const LIVE_KEYBOARD_NOTES = [60, 61, 62, 63, 64, 65, 66, 67, 68, 69, 70, 71, 72, 73, 74, 75, 76];
const QWERTY_MAP: Record<string, number> = {
  a: 60, w: 61, s: 62, e: 63, d: 64, f: 65, t: 66, g: 67, y: 68, h: 69, u: 70, j: 71, k: 72,
};

export const PianoRollSynth: React.FC<PianoRollSynthProps> = ({
  synthTrack,
  activeClip,
  rootKey,
  scale,
  currentBeat,
  isPlaying,
  variant = 'dock',
  onUpdateSynth,
  onUpdateMidiNotes,
  onCreateSynthTrackAndClip,
  onOpenChordSuggester,
}) => {
  const [snapBeats, setSnapBeats] = useState(0.5);
  const [scaleLock, setScaleLock] = useState(false);
  const [scaleHighlight, setScaleHighlight] = useState(true);
  const [activeLiveNotes, setActiveLiveNotes] = useState<Set<number>>(new Set());
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const [octaveShift, setOctaveShift] = useState(0);

  const synth = synthTrack?.synth ?? SYNTH_PRESETS.analog_keys.settings;

  useEffect(() => {
    if (!synthTrack) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const baseMidi = QWERTY_MAP[e.key.toLowerCase()];
      if (!baseMidi) return;
      const midi = Math.max(36, Math.min(96, baseMidi + octaveShift * 12));
      setActiveLiveNotes((prev) => new Set(prev).add(midi));
      void audioEngine.liveNoteOn(`kb-${midi}`, midi, synth, 0.8);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      const baseMidi = QWERTY_MAP[e.key.toLowerCase()];
      if (!baseMidi) return;
      const midi = Math.max(36, Math.min(96, baseMidi + octaveShift * 12));
      setActiveLiveNotes((prev) => {
        const next = new Set(prev);
        next.delete(midi);
        return next;
      });
      audioEngine.liveNoteOff(`kb-${midi}`);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [synthTrack, synth, octaveShift]);

  if (!synthTrack || !activeClip?.midi) {
    return (
      <div className="flex h-full flex-col items-center justify-center bg-[#0B0D12] studio-grid-bg p-6 text-center">
        <p className="font-display text-sm font-semibold text-[#F1F3F9]">
          No MIDI synth clip selected
        </p>
        <p className="mt-1 max-w-sm text-xs text-[#9299AB]">
          Create a synth clip to draw notes on the piano roll, shape ADSR & filter tones, or insert chord progressions.
        </p>
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={onCreateSynthTrackAndClip}
            className="flex h-9 items-center gap-1.5 rounded-lg studio-brand-gradient px-4 text-xs font-semibold text-white shadow-lg shadow-[#2563EB]/25 hover:brightness-110 active:scale-[0.98]"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add Synth Clip</span>
          </button>
          <button
            type="button"
            onClick={onOpenChordSuggester}
            className="flex h-9 items-center gap-1.5 rounded-lg border border-[#303542] bg-[#20242F] px-4 text-xs font-medium text-[#F1F3F9] hover:border-[#EF4444]"
          >
            <Sparkles className="h-3.5 w-3.5 text-[#EF4444]" />
            <span>Chord Ideas</span>
          </button>
        </div>
      </div>
    );
  }

  const notes = activeClip.midi.notes;
  const totalBeats = Math.max(8, Math.min(32, activeClip.durationBeats));
  const beatWidth = 60;
  const rowHeight = variant === 'workspace' ? 22 : 18;
  const gridWidth = totalBeats * beatWidth;

  const handleGridClick = (e: React.MouseEvent<HTMLDivElement>, rawPitch: number) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const clickBeat = (e.clientX - rect.left) / beatWidth;
    const snappedStart = Math.max(0, Math.floor(clickBeat / snapBeats) * snapBeats);

    const pitch = scaleLock ? snapMidiToScale(rawPitch, rootKey, scale).targetMidi : rawPitch;

    const existing = notes.find(
      (n) =>
        n.pitch === pitch && clickBeat >= n.startBeat && clickBeat <= n.startBeat + n.durationBeats
    );
    if (existing) {
      onUpdateMidiNotes(
        synthTrack.id,
        activeClip.id,
        notes.filter((n) => n.id !== existing.id)
      );
      if (selectedNoteId === existing.id) setSelectedNoteId(null);
      return;
    }

    const newNote: MidiNote = {
      id: generateId('note'),
      pitch,
      startBeat: snappedStart,
      durationBeats: Math.max(0.25, snapBeats),
      velocity: 0.8,
    };
    setSelectedNoteId(newNote.id);
    void audioEngine.auditionSynthNote(pitch, synth, 0.8, 0.35);
    onUpdateMidiNotes(synthTrack.id, activeClip.id, [...notes, newNote]);
  };

  const handleResizeNotePointerDown = (e: React.PointerEvent<HTMLDivElement>, note: MidiNote) => {
    e.stopPropagation();
    const startX = e.clientX;
    const initialDur = note.durationBeats;

    const onMove = (ev: PointerEvent) => {
      const deltaBeats = (ev.clientX - startX) / beatWidth;
      const rawDur = Math.max(snapBeats, initialDur + deltaBeats);
      const snappedDur = Math.max(snapBeats, Math.round(rawDur / snapBeats) * snapBeats);
      onUpdateMidiNotes(
        synthTrack.id,
        activeClip.id,
        notes.map((n) => (n.id === note.id ? { ...n, durationBeats: snappedDur } : n))
      );
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleQuantizeNotes = () => {
    const quantized = notes.map((n) => ({
      ...n,
      startBeat: Math.max(0, Math.round(n.startBeat / snapBeats) * snapBeats),
      durationBeats: Math.max(snapBeats, Math.round(n.durationBeats / snapBeats) * snapBeats),
      ...(scaleLock ? { pitch: snapMidiToScale(n.pitch, rootKey, scale).targetMidi } : {}),
    }));
    onUpdateMidiNotes(synthTrack.id, activeClip.id, quantized);
  };

  const playheadLocalBeat = isPlaying ? currentBeat - activeClip.startBeat : -1;
  const selectedNote = notes.find((n) => n.id === selectedNoteId) ?? null;

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#0B0D12] studio-grid-bg">
      {/* Synth & Piano Roll Toolbar */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[#303542] bg-[#151821] px-3 py-2">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-display text-xs font-semibold text-[#F1F3F9]">
            {synthTrack.name}
          </span>
          <select
            value={
              SYNTH_TONE_PRESETS.find(
                (t) =>
                  t.settings.presetId === synth.presetId &&
                  t.settings.cutoff === synth.cutoff &&
                  t.settings.waveform === synth.waveform
              )?.id ?? synth.presetId
            }
            onChange={(e) => {
              const tone = SYNTH_TONE_PRESETS.find((t) => t.id === e.target.value);
              if (tone) {
                onUpdateSynth(synthTrack.id, { ...tone.settings });
                return;
              }
              const p = SYNTH_PRESETS[e.target.value as SynthPresetId];
              if (p) onUpdateSynth(synthTrack.id, { ...p.settings });
            }}
            className="h-7 rounded-lg border border-[#303542] bg-[#0B0D12] px-2 text-xs text-[#F1F3F9] max-w-[165px] focus:border-[#3B82F6] focus:outline-none"
            aria-label="Synth preset"
          >
            {(['Keys', 'Pads', 'Bass', 'Plucks', 'Leads'] as const).map((group) => (
              <optgroup key={group} label={group}>
                {SYNTH_TONE_PRESETS.filter((t) => t.group === group).map((tone) => (
                  <option key={tone.id} value={tone.id} className="bg-[#151821]">
                    {tone.name}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>

          <select
            value={synth.waveform}
            onChange={(e) =>
              onUpdateSynth(synthTrack.id, { ...synth, waveform: e.target.value as OscillatorType })
            }
            className="h-7 rounded-lg border border-[#303542] bg-[#0B0D12] px-2 font-mono text-[11px] capitalize text-[#60A5FA] focus:border-[#3B82F6] focus:outline-none"
            aria-label="Oscillator waveform"
          >
            <option value="sine" className="bg-[#151821]">Sine</option>
            <option value="triangle" className="bg-[#151821]">Triangle</option>
            <option value="sawtooth" className="bg-[#151821]">Sawtooth</option>
            <option value="square" className="bg-[#151821]">Square</option>
          </select>

          {variant === 'dock' && (
            <>
              <label className="hidden sm:flex items-center gap-1 text-[11px] text-[#9299AB]">
                <span>Cutoff</span>
                <input
                  type="range"
                  min={200}
                  max={10000}
                  step={50}
                  value={synth.cutoff}
                  onChange={(e) =>
                    onUpdateSynth(synthTrack.id, { ...synth, cutoff: Number(e.target.value) })
                  }
                  className="studio-slider studio-slider-red w-16"
                />
              </label>
              <label className="hidden md:flex items-center gap-1 text-[11px] text-[#9299AB]">
                <span>Atk</span>
                <input
                  type="range"
                  min={0.005}
                  max={0.8}
                  step={0.01}
                  value={synth.attack}
                  onChange={(e) =>
                    onUpdateSynth(synthTrack.id, { ...synth, attack: Number(e.target.value) })
                  }
                  className="studio-slider w-12"
                />
              </label>
              <label className="hidden md:flex items-center gap-1 text-[11px] text-[#9299AB]">
                <span>Rel</span>
                <input
                  type="range"
                  min={0.05}
                  max={1.5}
                  step={0.02}
                  value={synth.release}
                  onChange={(e) =>
                    onUpdateSynth(synthTrack.id, { ...synth, release: Number(e.target.value) })
                  }
                  className="studio-slider w-12"
                />
              </label>
            </>
          )}
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => setScaleHighlight((v) => !v)}
            className={`h-7 rounded-lg border px-2 text-[11px] transition-colors ${
              scaleHighlight
                ? 'border-[#3B82F6]/50 bg-[#3B82F6]/15 text-[#F1F3F9]'
                : 'border-[#303542] bg-[#20242F] text-[#9299AB]'
            }`}
            title="Highlight scale rows"
          >
            {rootKey} {scale.replace('_', ' ')}
          </button>

          <button
            type="button"
            onClick={() => setScaleLock((v) => !v)}
            className={`flex h-7 items-center gap-1 rounded-lg border px-2 text-[11px] transition-colors ${
              scaleLock
                ? 'border-[#EF4444] bg-[#EF4444]/15 text-[#F87171]'
                : 'border-[#303542] bg-[#20242F] text-[#9299AB] hover:text-[#F1F3F9]'
            }`}
            title="Lock placed notes strictly to the project scale"
          >
            <Lock className="h-3 w-3" />
            <span className="hidden sm:inline">Scale Lock</span>
          </button>

          <select
            value={snapBeats}
            onChange={(e) => setSnapBeats(Number(e.target.value))}
            className="h-7 rounded-lg border border-[#303542] bg-[#0B0D12] px-1.5 font-mono text-[11px] text-[#F1F3F9]"
            aria-label="Grid snap"
          >
            <option value={0.25} className="bg-[#151821]">1/16</option>
            <option value={0.5} className="bg-[#151821]">1/8</option>
            <option value={1} className="bg-[#151821]">1/4</option>
          </select>

          <button
            type="button"
            onClick={handleQuantizeNotes}
            className="flex h-7 items-center gap-1 rounded-lg border border-[#303542] bg-[#20242F] px-2 text-[11px] text-[#9299AB] hover:border-[#3B82F6] hover:text-[#F1F3F9] transition-colors"
            title="Quantize all notes to current grid snap"
          >
            <Magnet className="h-3 w-3 text-[#3B82F6]" />
            <span className="hidden sm:inline">Quantize</span>
          </button>

          <button
            type="button"
            onClick={onOpenChordSuggester}
            className="flex h-7 items-center gap-1 rounded-lg border border-[#303542] bg-[#20242F] px-2 text-[11px] text-[#F87171] hover:border-[#EF4444] transition-colors"
          >
            <Sparkles className="h-3 w-3" />
            <span>Chords</span>
          </button>

          <button
            type="button"
            onClick={() => onUpdateMidiNotes(synthTrack.id, activeClip.id, [])}
            className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#303542] bg-[#20242F] text-[#9299AB] hover:border-[#FF4057]/60 hover:text-[#FF4057] transition-colors"
            title="Clear all notes"
            aria-label="Clear all notes"
          >
            <Eraser className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Workspace-mode full Oscillator / Filter / ADSR Rotary Knob strip */}
      {variant === 'workspace' && (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-4 border-b border-[#303542] studio-rack-panel px-4 py-2.5">
          <div className="flex items-center gap-4 flex-wrap">
            <RotaryKnob
              label="Cutoff"
              size="sm"
              accent="cyan"
              value={synth.cutoff}
              min={150}
              max={12000}
              step={50}
              defaultValue={3200}
              formatValue={(v) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : `${Math.round(v)}`)}
              onChange={(cutoff) => onUpdateSynth(synthTrack.id, { ...synth, cutoff })}
            />
            <RotaryKnob
              label="Reso"
              size="sm"
              accent="cyan"
              value={synth.resonance}
              min={0.5}
              max={10}
              step={0.1}
              defaultValue={1.2}
              formatValue={(v) => v.toFixed(1)}
              onChange={(resonance) => onUpdateSynth(synthTrack.id, { ...synth, resonance })}
            />
            <RotaryKnob
              label="Detune"
              size="sm"
              accent="violet"
              value={synth.detune}
              min={0}
              max={30}
              step={1}
              defaultValue={8}
              formatValue={(v) => `${Math.round(v)}ct`}
              onChange={(detune) => onUpdateSynth(synthTrack.id, { ...synth, detune })}
            />
            <div className="h-8 w-px bg-[#303542] hidden sm:block" />
            <RotaryKnob
              label="Attack"
              size="sm"
              accent="violet"
              value={synth.attack}
              min={0.005}
              max={1.0}
              step={0.01}
              defaultValue={0.02}
              formatValue={(v) => `${Math.round(v * 1000)}ms`}
              onChange={(attack) => onUpdateSynth(synthTrack.id, { ...synth, attack })}
            />
            <RotaryKnob
              label="Decay"
              size="sm"
              accent="violet"
              value={synth.decay}
              min={0.02}
              max={1.5}
              step={0.02}
              defaultValue={0.35}
              formatValue={(v) => `${v.toFixed(2)}s`}
              onChange={(decay) => onUpdateSynth(synthTrack.id, { ...synth, decay })}
            />
            <RotaryKnob
              label="Sustain"
              size="sm"
              accent="violet"
              value={synth.sustain}
              min={0}
              max={1}
              step={0.02}
              defaultValue={0.55}
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(sustain) => onUpdateSynth(synthTrack.id, { ...synth, sustain })}
            />
            <RotaryKnob
              label="Release"
              size="sm"
              accent="violet"
              value={synth.release}
              min={0.03}
              max={2.0}
              step={0.02}
              defaultValue={0.35}
              formatValue={(v) => `${v.toFixed(2)}s`}
              onChange={(release) => onUpdateSynth(synthTrack.id, { ...synth, release })}
            />
          </div>

          {selectedNote && (
            <div className="flex items-center gap-2 rounded-lg border border-[#303542] bg-[#0B0D12] px-3 py-1.5 text-[11px]">
              <span className="font-mono font-semibold text-[#60A5FA]">
                {midiToNoteName(selectedNote.pitch)}
              </span>
              <span className="text-[#9299AB]">Vel</span>
              <input
                type="range"
                min={0.1}
                max={1}
                step={0.05}
                value={selectedNote.velocity}
                onChange={(e) => {
                  const vel = Number(e.target.value);
                  onUpdateMidiNotes(
                    synthTrack.id,
                    activeClip.id,
                    notes.map((n) => (n.id === selectedNote.id ? { ...n, velocity: vel } : n))
                  );
                }}
                className="studio-slider w-20"
              />
              <span className="font-mono text-[#F1F3F9] tabular-nums w-8">
                {Math.round(selectedNote.velocity * 100)}%
              </span>
            </div>
          )}
        </div>
      )}

      {/* Scrollable Piano Roll Grid */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        <div className="flex flex-1 overflow-auto studio-scroll">
          {/* Left Keys Column */}
          <div className="sticky left-0 z-10 w-14 shrink-0 border-r border-[#303542] bg-[#151821]">
            {PIANO_ROLL_NOTES.map((midi) => {
              const black = isBlackKey(midi);
              const inScale = isNoteInScale(midi, rootKey, scale);
              return (
                <button
                  key={midi}
                  type="button"
                  onClick={() => void audioEngine.auditionSynthNote(midi, synth, 0.8, 0.4)}
                  style={{ height: rowHeight }}
                  className={`flex w-full items-center justify-between border-b border-[#303542]/50 px-1.5 font-mono text-[9px] transition-colors hover:bg-[#3B82F6]/25 ${
                    black ? 'bg-[#0B0D12] text-[#9299AB]' : 'bg-[#20242F] text-[#F1F3F9]'
                  }`}
                >
                  <span>{midiToNoteName(midi)}</span>
                  {scaleHighlight && inScale && (
                    <span className="h-1 w-1 rounded-full bg-[#3B82F6]" />
                  )}
                </button>
              );
            })}
          </div>

          {/* Note Grid */}
          <div
            className="relative"
            style={{ width: gridWidth, height: PIANO_ROLL_NOTES.length * rowHeight }}
          >
            {PIANO_ROLL_NOTES.map((midi) => {
              const black = isBlackKey(midi);
              const inScale = isNoteInScale(midi, rootKey, scale);
              return (
                <div
                  key={midi}
                  onClick={(e) => handleGridClick(e, midi)}
                  style={{ height: rowHeight }}
                  className={`flex border-b border-[#303542]/40 cursor-crosshair ${
                    scaleHighlight && !inScale
                      ? 'bg-[#090B10]'
                      : black
                        ? 'bg-[#10131B]'
                        : 'bg-[#151821]'
                  }`}
                >
                  {Array.from({ length: totalBeats }).map((_, bIdx) => (
                    <div
                      key={bIdx}
                      style={{ width: beatWidth }}
                      className={`h-full shrink-0 border-r ${
                        (bIdx + 1) % 4 === 0 ? 'border-[#303542]' : 'border-[#20242F]'
                      }`}
                    />
                  ))}
                </div>
              );
            })}

            {/* Rendered MIDI Notes with Right-Edge Resize Handle */}
            {notes.map((n) => {
              const rowIdx = PIANO_ROLL_NOTES.indexOf(n.pitch);
              if (rowIdx < 0) return null;
              const isSelected = n.id === selectedNoteId;
              return (
                <div
                  key={n.id}
                  onClick={(e) => {
                    e.stopPropagation();
                    onUpdateMidiNotes(
                      synthTrack.id,
                      activeClip.id,
                      notes.filter((item) => item.id !== n.id)
                    );
                  }}
                  style={{
                    top: rowIdx * rowHeight + 1,
                    left: n.startBeat * beatWidth + 1,
                    width: Math.max(12, n.durationBeats * beatWidth - 2),
                    height: rowHeight - 2,
                    backgroundColor: synthTrack.color,
                    opacity: 0.45 + n.velocity * 0.55,
                  }}
                  className={`group absolute rounded-[4px] border cursor-pointer hover:brightness-110 ${
                    isSelected ? 'border-white' : 'border-white/25'
                  }`}
                  title={`${midiToNoteName(n.pitch)} · ${Math.round(n.velocity * 100)}% (click to delete, drag right edge to resize)`}
                >
                  <div
                    onPointerDown={(e) => handleResizeNotePointerDown(e, n)}
                    onClick={(e) => e.stopPropagation()}
                    className="absolute right-0 top-0 bottom-0 w-2 cursor-ew-resize rounded-r-[4px] bg-white/0 group-hover:bg-white/35"
                    title="Drag to resize note duration"
                  />
                </div>
              );
            })}

            {/* Playhead */}
            {playheadLocalBeat >= 0 && playheadLocalBeat <= totalBeats && (
              <div
                className="pointer-events-none absolute top-0 bottom-0 w-px bg-[#EF4444]"
                style={{ transform: `translateX(${playheadLocalBeat * beatWidth}px)` }}
              />
            )}
          </div>
        </div>
      </div>

      {/* Playable Touch & QWERTY Keyboard Strip (Visible across Mobile, Tablet, and Desktop) */}
      <div className="flex h-12 sm:h-13 shrink-0 items-center justify-between gap-2 border-t border-[#303542] bg-[#151821] px-2.5 sm:px-3">
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setOctaveShift((o) => Math.max(-2, o - 1))}
            className="flex h-7 w-7 items-center justify-center rounded border border-[#303542] bg-[#0B0D12] font-mono text-[10px] text-[#9299AB] hover:text-[#F1F3F9]"
            title="Octave down"
          >
            -Oct
          </button>
          <span className="hidden md:inline font-mono text-[10px] text-[#646D82] px-1">
            C{4 + octaveShift}
          </span>
          <button
            type="button"
            onClick={() => setOctaveShift((o) => Math.min(2, o + 1))}
            className="flex h-7 w-7 items-center justify-center rounded border border-[#303542] bg-[#0B0D12] font-mono text-[10px] text-[#9299AB] hover:text-[#F1F3F9]"
            title="Octave up"
          >
            +Oct
          </button>
        </div>

        <div className="flex h-10 flex-1 max-w-2xl gap-0.5">
          {LIVE_KEYBOARD_NOTES.map((baseMidi) => {
            const midi = Math.max(36, Math.min(96, baseMidi + octaveShift * 12));
            const black = isBlackKey(midi);
            const active = activeLiveNotes.has(midi);
            const inScale = isNoteInScale(midi, rootKey, scale);
            return (
              <button
                key={baseMidi}
                type="button"
                onPointerDown={() => {
                  setActiveLiveNotes((prev) => new Set(prev).add(midi));
                  void audioEngine.liveNoteOn(`ui-${midi}`, midi, synth, 0.8);
                }}
                onPointerUp={() => {
                  setActiveLiveNotes((prev) => {
                    const next = new Set(prev);
                    next.delete(midi);
                    return next;
                  });
                  audioEngine.liveNoteOff(`ui-${midi}`);
                }}
                onPointerLeave={() => {
                  setActiveLiveNotes((prev) => {
                    const next = new Set(prev);
                    next.delete(midi);
                    return next;
                  });
                  audioEngine.liveNoteOff(`ui-${midi}`);
                }}
                className={`relative flex flex-1 items-end justify-center rounded-b-md border pb-1 font-mono text-[8px] select-none transition-colors touch-none ${
                  active
                    ? 'border-[#3B82F6] bg-[#3B82F6] text-white'
                    : black
                      ? 'border-[#303542] bg-[#0B0D12] text-[#9299AB] hover:bg-[#20242F]'
                      : 'border-[#303542] bg-[#20242F] text-[#F1F3F9] hover:bg-[#2A2F3D]'
                }`}
              >
                {scaleLock && !inScale && (
                  <span className="absolute top-1 h-1 w-1 rounded-full bg-[#303542]" />
                )}
                {midiToNoteName(midi).replace(/\d/, '')}
              </button>
            );
          })}
        </div>

        <span className="hidden sm:inline font-mono text-[10px] capitalize text-[#60A5FA] whitespace-nowrap shrink-0">
          {synth.waveform}
        </span>
      </div>
    </div>
  );
};
