import React, { useState } from 'react';
import { Loader2, Play, Plus, Sparkles, X } from 'lucide-react';
import { ChordSuggestionProgression, Project, SYNTH_PRESETS, SynthSettings } from '../types/studio';
import { audioEngine } from '../lib/audioEngine';

interface ChordSuggesterModalProps {
  project: Project;
  activeSynthSettings?: SynthSettings;
  onClose: () => void;
  onInsertProgression: (progression: ChordSuggestionProgression) => void;
}

const MOODS = ['soulful', 'dreamy', 'uplifting', 'melancholic', 'dark', 'chill', 'energetic', 'cinematic'];
const GENRES = ['rnb', 'pop', 'hip_hop', 'trap', 'lofi', 'house', 'afrobeats', 'jazz', 'rock', 'edm'];

export const ChordSuggesterModal: React.FC<ChordSuggesterModalProps> = ({
  project,
  activeSynthSettings,
  onClose,
  onInsertProgression,
}) => {
  const [mood, setMood] = useState('soulful');
  const [genre, setGenre] = useState(project.genre || 'rnb');
  const [bars, setBars] = useState<4 | 8>(4);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [progressions, setProgressions] = useState<ChordSuggestionProgression[]>([]);

  const synth = activeSynthSettings ?? SYNTH_PRESETS.rhodes_ep.settings;

  const generate = async () => {
    setError(null);
    setLoading(true);
    try {
      const res = await fetch('/api/studio/chords', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rootKey: project.rootKey,
          scale: project.scale,
          mood,
          genre,
          bars,
          bpm: project.bpm,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not fetch chord suggestions.');
      }
      setProgressions(Array.isArray(data.progressions) ? data.progressions : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach chord suggestion service.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Chord Suggestions"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#303542] bg-[#151821] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#303542] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#EF4444]/15 text-[#EF4444]">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <h2 className="font-display text-sm font-semibold text-[#F1F3F9]">Chord Suggestions</h2>
              <p className="text-[11px] text-[#9299AB]">
                Voice-led progressions locked to {project.rootKey} {project.scale.replace('_', ' ')} at {project.bpm} BPM.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#9299AB] hover:bg-[#20242F] hover:text-[#F1F3F9]"
            aria-label="Close Chord Suggestions"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto studio-scroll p-5 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="space-y-1">
              <span className="text-[11px] font-medium text-[#9299AB]">Genre</span>
              <select
                value={genre}
                onChange={(e) => setGenre(e.target.value)}
                className="h-9 w-full rounded-lg border border-[#303542] bg-[#0B0D12] px-3 text-xs text-[#F1F3F9] capitalize focus:border-[#3B82F6] focus:outline-none"
              >
                {GENRES.map((g) => (
                  <option key={g} value={g} className="bg-[#151821]">
                    {g.replace('_', ' ')}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-[11px] font-medium text-[#9299AB]">Mood</span>
              <select
                value={mood}
                onChange={(e) => setMood(e.target.value)}
                className="h-9 w-full rounded-lg border border-[#303542] bg-[#0B0D12] px-3 text-xs text-[#F1F3F9] capitalize focus:border-[#3B82F6] focus:outline-none"
              >
                {MOODS.map((m) => (
                  <option key={m} value={m} className="bg-[#151821]">
                    {m}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-[11px] font-medium text-[#9299AB]">Length</span>
              <select
                value={bars}
                onChange={(e) => setBars(Number(e.target.value) as 4 | 8)}
                className="h-9 w-full rounded-lg border border-[#303542] bg-[#0B0D12] px-3 text-xs text-[#F1F3F9] focus:border-[#3B82F6] focus:outline-none"
              >
                <option value={4} className="bg-[#151821]">4 Bars (16 beats)</option>
                <option value={8} className="bg-[#151821]">8 Bars (32 beats)</option>
              </select>
            </label>
          </div>

          <button
            type="button"
            onClick={() => void generate()}
            disabled={loading}
            className="flex h-10 w-full items-center justify-center gap-2 rounded-lg studio-brand-gradient px-4 text-xs font-semibold text-white shadow-lg shadow-[#2563EB]/25 hover:brightness-110 disabled:opacity-60 transition-all"
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Generating harmonic progressions...</span>
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                <span>Suggest 3 Chord Progressions</span>
              </>
            )}
          </button>

          {error && (
            <div className="rounded-lg border border-[#FF4057]/40 bg-[#FF4057]/10 px-3.5 py-2.5 text-xs text-[#F1F3F9]">
              {error}
            </div>
          )}

          {progressions.length > 0 && (
            <div className="space-y-3">
              {progressions.map((prog, idx) => (
                <div
                  key={idx}
                  className="rounded-xl border border-[#303542] bg-[#0B0D12] p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="font-display text-sm font-semibold text-[#F1F3F9]">
                        {prog.title}
                      </h3>
                      <p className="text-[11px] text-[#9299AB]">
                        {prog.romanNumerals} · {prog.vibe}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onInsertProgression(prog);
                        onClose();
                      }}
                      className="flex items-center gap-1 rounded-lg studio-brand-gradient px-3 py-1.5 text-xs font-semibold text-white hover:brightness-110"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Insert Clip</span>
                    </button>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {prog.chords.map((chord, cIdx) => (
                      <button
                        key={cIdx}
                        type="button"
                        onClick={() => void audioEngine.previewChord(chord.midiNotes, synth)}
                        className="flex items-center gap-1.5 rounded-lg border border-[#303542] bg-[#151821] px-3 py-2 text-left hover:border-[#3B82F6] active:scale-95 transition-all"
                      >
                        <Play className="h-3 w-3 text-[#EF4444] fill-current" />
                        <div>
                          <div className="font-mono text-xs font-semibold text-[#F1F3F9]">
                            {chord.symbol}
                          </div>
                          <div className="text-[10px] text-[#646D82]">{chord.role}</div>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
