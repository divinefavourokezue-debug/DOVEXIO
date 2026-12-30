import { RootKey, ScaleType } from '../types/studio';

export const ROOT_KEYS: RootKey[] = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];

export const SCALE_LABELS: Record<ScaleType, string> = {
  major: 'Major',
  minor: 'Natural Minor',
  dorian: 'Dorian',
  phrygian: 'Phrygian',
  lydian: 'Lydian',
  mixolydian: 'Mixolydian',
  pentatonic_minor: 'Minor Pentatonic',
  harmonic_minor: 'Harmonic Minor',
  chromatic: 'Chromatic (All 12)',
};

export const SCALE_INTERVALS: Record<ScaleType, number[]> = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  lydian: [0, 2, 4, 6, 7, 9, 11],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
  pentatonic_minor: [0, 3, 5, 7, 10],
  harmonic_minor: [0, 2, 3, 5, 7, 8, 11],
  chromatic: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
};

const NOTE_NAMES_SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

export function rootKeyToSemitone(key: RootKey): number {
  const idx = ROOT_KEYS.indexOf(key);
  return idx >= 0 ? idx : 0;
}

export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function freqToMidi(freq: number): number {
  return 69 + 12 * Math.log2(freq / 440);
}

export function midiToNoteName(midi: number): string {
  const rounded = Math.round(midi);
  const note = NOTE_NAMES_SHARP[((rounded % 12) + 12) % 12];
  const octave = Math.floor(rounded / 12) - 1;
  return `${note}${octave}`;
}

export function isNoteInScale(midi: number, rootKey: RootKey, scale: ScaleType): boolean {
  const root = rootKeyToSemitone(rootKey);
  const interval = (((Math.round(midi) - root) % 12) + 12) % 12;
  return SCALE_INTERVALS[scale].includes(interval);
}

export function getScalePitchClasses(rootKey: RootKey, scale: ScaleType): number[] {
  const root = rootKeyToSemitone(rootKey);
  return SCALE_INTERVALS[scale].map((iv) => (root + iv) % 12);
}

export function snapMidiToScale(midiFloat: number, rootKey: RootKey, scale: ScaleType): {
  targetMidi: number;
  centsOff: number;
} {
  const rounded = Math.round(midiFloat);
  if (isNoteInScale(rounded, rootKey, scale)) {
    return {
      targetMidi: rounded,
      centsOff: Math.round((midiFloat - rounded) * 100),
    };
  }
  const root = rootKeyToSemitone(rootKey);
  const intervals = SCALE_INTERVALS[scale];
  let bestMidi = rounded;
  let bestDist = Infinity;

  for (let delta = -3; delta <= 3; delta++) {
    const candidate = rounded + delta;
    const iv = (((candidate - root) % 12) + 12) % 12;
    if (intervals.includes(iv)) {
      const dist = Math.abs(candidate - midiFloat);
      if (dist < bestDist) {
        bestDist = dist;
        bestMidi = candidate;
      }
    }
  }
  return {
    targetMidi: bestMidi,
    centsOff: Math.round((midiFloat - bestMidi) * 100),
  };
}

export function dbToGain(db: number): number {
  if (!Number.isFinite(db) || db <= -60) return 0;
  return Math.pow(10, Math.min(24, db) / 20);
}

export function gainToDb(gain: number): number {
  if (gain <= 0.0001) return -60;
  return 20 * Math.log10(gain);
}

export function beatsToSeconds(beats: number, bpm: number): number {
  return (beats / bpm) * 60;
}

export function secondsToBeats(seconds: number, bpm: number): number {
  return (seconds / 60) * bpm;
}

export function getBeatsPerBar(timeSignature?: '4/4' | '3/4' | '6/8'): number {
  if (timeSignature === '3/4') return 3;
  if (timeSignature === '6/8') return 6;
  return 4;
}

export function formatTimecode(seconds: number): string {
  const s = Math.max(0, seconds);
  const mins = Math.floor(s / 60);
  const secs = Math.floor(s % 60);
  const ms = Math.floor((s - Math.floor(s)) * 1000);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
}

export function formatRulerSeconds(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function formatClipDuration(seconds: number): string {
  const s = Math.max(0, seconds);
  const mins = Math.floor(s / 60);
  const secs = Math.floor(s % 60);
  if (mins > 0) return `${mins}:${String(secs).padStart(2, '0')}`;
  const tenths = Math.floor((s - Math.floor(s)) * 10);
  return `${secs}.${tenths}s`;
}

export function formatBarBeat(beats: number, beatsPerBar = 4): string {
  const bpb = Math.max(1, beatsPerBar);
  const b = Math.max(0, beats);
  const bar = Math.floor(b / bpb) + 1;
  const beat = Math.floor(b % bpb) + 1;
  const sixteenth = Math.floor((b - Math.floor(b)) * 4) + 1;
  return `${String(bar).padStart(2, '0')}:${beat}:${sixteenth}`;
}

export function computeEffectiveTotalBeats(
  project: {
    totalBars: number;
    timeSignature?: '4/4' | '3/4' | '6/8';
    loopEnabled?: boolean;
    loopEndBeat?: number;
    tracks: Array<{ clips: Array<{ startBeat: number; durationBeats: number }> }>;
  },
  extraBeatFloor = 0
): number {
  const bpb = getBeatsPerBar(project.timeSignature);
  let maxEnd = Math.max(project.totalBars * bpb, extraBeatFloor);
  if (project.loopEnabled && typeof project.loopEndBeat === 'number') {
    maxEnd = Math.max(maxEnd, project.loopEndBeat);
  }
  for (const track of project.tracks) {
    for (const clip of track.clips) {
      const end = clip.startBeat + clip.durationBeats;
      if (end > maxEnd) maxEnd = end;
    }
  }
  return maxEnd;
}

export function generateId(prefix = 'id'): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-4)}`;
}

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function isBlackKey(midi: number): boolean {
  const pc = ((midi % 12) + 12) % 12;
  return pc === 1 || pc === 3 || pc === 6 || pc === 8 || pc === 10;
}

export function evaluateAutomation(
  points: Array<{ beat: number; value: number }> | undefined,
  beat: number,
  fallback: number
): number {
  if (!points || points.length === 0) return fallback;
  const sorted = [...points].sort((a, b) => a.beat - b.beat);
  if (beat <= sorted[0].beat) return sorted[0].value;
  if (beat >= sorted[sorted.length - 1].beat) return sorted[sorted.length - 1].value;
  for (let i = 0; i < sorted.length - 1; i++) {
    const p0 = sorted[i];
    const p1 = sorted[i + 1];
    if (beat >= p0.beat && beat <= p1.beat) {
      const span = Math.max(0.0001, p1.beat - p0.beat);
      const t = (beat - p0.beat) / span;
      return p0.value + (p1.value - p0.value) * t;
    }
  }
  return fallback;
}
