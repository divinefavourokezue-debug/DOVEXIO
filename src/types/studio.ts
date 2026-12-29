import type { AutoPitchSettings, FxSlot, MasteringProfileId } from './fx';

export type TrackType = 'audio' | 'drum' | 'synth' | 'vocal';

export type RootKey = 'C' | 'C#' | 'D' | 'Eb' | 'E' | 'F' | 'F#' | 'G' | 'Ab' | 'A' | 'Bb' | 'B';

export type ScaleType =
  | 'major'
  | 'minor'
  | 'dorian'
  | 'phrygian'
  | 'lydian'
  | 'mixolydian'
  | 'pentatonic_minor'
  | 'harmonic_minor'
  | 'chromatic';

export type DrumKitId = 'trap_808' | 'house_909' | 'lofi_dust' | 'boom_bap' | 'acoustic_studio';

export type SynthPresetId =
  | 'warm_pad'
  | 'analog_keys'
  | 'plucked_bell'
  | 'sub_bass'
  | 'saw_lead'
  | 'rhodes_ep'
  | 'fm_ep'
  | 'analog_strings'
  | 'lofi_tape'
  | 'guitar_pluck';

export type VocalPresetId = 'raw_clean' | 'studio_warm' | 'crisp_pop' | 'airy_rnb' | 'radio_rap';

export type BottomDockTab = 'mixer' | 'drums' | 'piano' | 'vocal';

export type StudioNavSection =
  | 'home'
  | 'projects'
  | 'studio'
  | 'library'
  | 'vocal'
  | 'beats'
  | 'instruments'
  | 'mixer'
  | 'mastering'
  | 'exports'
  | 'settings';

export interface AppSettings {
  preferredInputDeviceId: string;
  preferredOutputDeviceId: string;
  defaultBpm: number;
  defaultRootKey: RootKey;
  defaultScale: ScaleType;
  performanceMode: boolean;
  reducedMotion: boolean;
  highContrast: boolean;
  theme?: 'dark' | 'light';
}

export interface TrackEQ {
  lowGain: number;   // -12 to +12 dB (lowshelf 180Hz)
  midGain: number;   // -12 to +12 dB (peaking)
  midFreq: number;   // 250 to 5000 Hz
  highGain: number;  // -12 to +12 dB (highshelf 6000Hz)
  highPassFreq: number; // 20 to 300 Hz
}

export interface TrackComp {
  enabled: boolean;
  threshold: number; // -40 to 0 dB
  ratio: number;     // 1 to 12
  attack: number;    // 0.002 to 0.1 s
  release: number;   // 0.05 to 0.5 s
}

export interface TrackInsertFx {
  saturation: number; // 0 to 1 warm tape drive
  chorus: number;     // 0 to 1 stereo chorus mix
  lofiTone: number;   // 0 to 1 high-cut / warm dusty filter
}

export interface TrackNoiseGate {
  enabled: boolean;
  thresholdDb: number; // -60 to -12 dB
  releaseMs: number;   // 25 to 450 ms
}

export interface TrackDenoiser {
  enabled: boolean;
  amount: number;        // 0 to 1 spectral reduction depth
  sensitivity: number;   // 0 to 1 noise threshold sensitivity
  preserveVoice: number; // 0 to 1 formant/transient protection
  rumbleCut: boolean;    // 75 Hz sub-rumble high-pass
}

export interface TrackSidechain {
  enabled: boolean;
  amount: number;      // 0 to 1 (up to -18 dB duck on kick hits)
  releaseMs: number;   // 60 to 400 ms
}

export interface AutomationPoint {
  id: string;
  beat: number;
  value: number; // volume: -36 to +6 dB, pan: -1 to +1
}

export interface TrackAutomation {
  volume?: AutomationPoint[];
  pan?: AutomationPoint[];
}

export interface SynthSettings {
  presetId: SynthPresetId;
  waveform: OscillatorType;
  subMix: number;      // 0 to 1
  detune: number;      // cents 0 to 30
  cutoff: number;      // Hz 150 to 12000
  resonance: number;   // Q 0.5 to 12
  attack: number;      // s 0.005 to 1.2
  decay: number;       // s 0.02 to 1.5
  sustain: number;     // 0 to 1
  release: number;     // s 0.03 to 2.0
}

export interface VocalChainSettings {
  presetId: VocalPresetId;
  drive: number;         // 0 to 1 subtle saturation
  pitchCorrectEnabled: boolean;
  retuneSpeed: number;   // 0 (hard snap) to 1 (natural slow)
  humanize: number;      // 0 to 1
  pitchMix: number;      // 0 to 1 dry/wet
  doubler: number;       // 0 to 1 subtle stereo width
  deEssFreq: number;     // 4500 to 9000 Hz
  deEssGain: number;     // -10 to 0 dB
  autoPitch?: AutoPitchSettings;
}

export interface DrumStep {
  active: boolean;
  velocity: number; // 0.1 to 1
}

export interface DrumRow {
  id: string;
  name: string;
  shortName: string;
  muted: boolean;
  gain: number;   // 0 to 1.5
  pitch: number;  // semitones -12 to +12
  steps: DrumStep[]; // length 16 or 32
}

export interface MidiNote {
  id: string;
  pitch: number;      // MIDI note 24 to 96
  startBeat: number;  // relative to clip start
  durationBeats: number;
  velocity: number;   // 0.1 to 1
}

export interface AudioClipData {
  assetId: string;
  originalAssetId?: string; // preserved before pitch correction / reverse
  offsetBeats: number; // start offset inside source audio
  gain: number;        // linear clip gain 0 to 2
  playbackRate: number;
  pitchSemitones?: number; // -12 to +12
  fadeIn: number;      // beats
  fadeOut: number;     // beats
  reversed?: boolean;
  tunedApplied?: boolean;
  denoisedApplied?: boolean;
  peaks: number[];     // normalized peaks for timeline drawing
}

export interface DrumClipData {
  kitId: DrumKitId;
  stepCount: 16 | 32;
  swing: number; // 0 to 0.45
  rows: DrumRow[];
}

export interface MidiClipData {
  notes: MidiNote[];
}

export interface Clip {
  id: string;
  name: string;
  type: 'audio' | 'drum' | 'midi';
  startBeat: number;
  durationBeats: number;
  color: string;
  audio?: AudioClipData;
  drum?: DrumClipData;
  midi?: MidiClipData;
}

export interface Track {
  id: string;
  name: string;
  type: TrackType;
  color: string;
  volumeDb: number;  // -48 to +6
  pan: number;       // -1 to +1
  muted: boolean;
  solo: boolean;
  armed: boolean;
  eq: TrackEQ;
  comp: TrackComp;
  reverbSend: number; // 0 to 1
  delaySend: number;  // 0 to 1
  fx?: TrackInsertFx;
  gate?: TrackNoiseGate;
  denoiser?: TrackDenoiser;
  sidechain?: TrackSidechain;
  fxBypass?: {
    denoise?: boolean;
    gate?: boolean;
    eq?: boolean;
    comp?: boolean;
    color?: boolean;
    space?: boolean;
  };
  fxAllBypassed?: boolean;
  fxPresetId?: string;
  fxPresetName?: string;
  fxChain?: FxSlot[];
  fxMix?: number; // 0 to 1 overall FX chain dry/wet blend
  automation?: TrackAutomation;
  synth?: SynthSettings;
  vocal?: VocalChainSettings;
  drumKitId?: DrumKitId;
  clips: Clip[];
}

export type ReverbSpaceId = 'plate' | 'hall' | 'room' | 'shimmer';

export interface MasterSettings {
  volumeDb: number;       // -24 to +6
  eqLowGain: number;      // -6 to +6 dB
  eqMidGain: number;      // -6 to +6 dB
  eqMidFreq: number;      // 400 to 4000 Hz
  eqHighGain: number;     // -6 to +6 dB
  compThreshold: number;  // -30 to -4 dB
  compRatio: number;      // 1.2 to 6
  compAttack: number;     // ms 5 to 80
  compRelease: number;    // ms 60 to 400
  warmth: number;         // 0 to 1
  stereoWidth: number;    // 0.7 to 1.4
  subMonoEnabled?: boolean; // Lock < 120 Hz mono for punchy club/phone translation
  makeupGain: number;     // -3 to +12 dB
  limiterCeiling: number; // -3 to -0.1 dB
  reverbDecay: number;    // 0.6 to 4.5 s
  reverbSpace?: ReverbSpaceId;
  delayTimeBeats: number; // 0.25, 0.375, 0.5, 0.75, 1
  delayFeedback: number;  // 0.05 to 0.75
  delayPingPong?: boolean;
  multibandEnabled?: boolean;
  bypassMasterFx: boolean;
  presetName?: string;
  profileId?: MasteringProfileId;
  intensity?: number;   // 0 to 1 mastering intensity blend
  inputGainDb?: number; // -12 to +12 dB input trim
}

export interface Project {
  id: string;
  name: string;
  bpm: number;
  timeSignature: '4/4' | '3/4' | '6/8';
  rootKey: RootKey;
  scale: ScaleType;
  totalBars: number;
  loopEnabled: boolean;
  loopStartBeat: number;
  loopEndBeat: number;
  metronomeEnabled: boolean;
  countInEnabled: boolean;
  master: MasterSettings;
  tracks: Track[];
  genre: string;
  lyrics?: string;
  favorite?: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface AudioAssetRecord {
  id: string;
  name: string;
  source: 'recording' | 'import' | 'loop';
  mimeType: string;
  blob: Blob;
  duration: number;
  sampleRate: number;
  peaks: number[];
  createdAt: number;
}

export interface LoopItem {
  id: string;
  name: string;
  category: 'drums' | 'bass' | 'chords' | 'melody' | 'texture' | 'fx';
  genre: 'Trap' | 'Lo-Fi' | 'House' | 'R&B' | 'Pop' | 'Afrobeats' | 'Afropop' | 'Hip-Hop' | 'Gospel';
  bpm: number;
  key: RootKey;
  bars: number;
  color: string;
  description: string;
}

export interface MixMetrics {
  peakDb: number;
  rmsDb: number;
  crestDb: number;
  estimatedLufs: number;
  lowEnergyDb: number;
  midEnergyDb: number;
  highEnergyDb: number;
  durationSeconds: number;
}

export interface TrackMeterLevel {
  peak: number; // 0 to 1.2
  rms: number;  // 0 to 1
}

export interface EngineMeters {
  tracks: Record<string, TrackMeterLevel>;
  masterLeft: number;
  masterRight: number;
  masterPeakDb: number;
  masterRmsDb: number;
  estimatedLufs: number;
  limiterGrDb?: number;
  phaseCorrelation?: number;
  spectrum: Float32Array | null;
  micLevel: number;
  detectedFreq: number | null;
  detectedNote: string | null;
  targetNote: string | null;
  centsOff: number;
}

export const TRACK_COLORS = [
  '#3B82F6', // Electric Blue
  '#EF4444', // Crimson Red
  '#38BDF8', // Sky Cyan
  '#EC4899', // Magenta Pink
  '#10B981', // Emerald Green
  '#A855F7', // Neon Violet
  '#F59E0B', // Warm Gold
  '#F97316', // Sunset Orange
  '#06B6D4', // Ocean Teal
  '#84CC16', // Bright Lime
  '#F8FAFC', // Pure White
  '#6366F1', // Deep Indigo
];

export const SYNTH_PRESETS: Record<SynthPresetId, { label: string; settings: SynthSettings }> = {
  warm_pad: {
    label: 'Warm Pad',
    settings: {
      presetId: 'warm_pad',
      waveform: 'sawtooth',
      subMix: 0.35,
      detune: 14,
      cutoff: 1650,
      resonance: 1.4,
      attack: 0.22,
      decay: 0.45,
      sustain: 0.72,
      release: 0.85,
    },
  },
  analog_keys: {
    label: 'Analog Keys',
    settings: {
      presetId: 'analog_keys',
      waveform: 'triangle',
      subMix: 0.25,
      detune: 6,
      cutoff: 3200,
      resonance: 1.1,
      attack: 0.015,
      decay: 0.32,
      sustain: 0.55,
      release: 0.32,
    },
  },
  rhodes_ep: {
    label: 'Electric EP',
    settings: {
      presetId: 'rhodes_ep',
      waveform: 'sine',
      subMix: 0.18,
      detune: 4,
      cutoff: 2400,
      resonance: 0.9,
      attack: 0.012,
      decay: 0.55,
      sustain: 0.48,
      release: 0.45,
    },
  },
  plucked_bell: {
    label: 'Studio Pluck',
    settings: {
      presetId: 'plucked_bell',
      waveform: 'triangle',
      subMix: 0.1,
      detune: 8,
      cutoff: 4400,
      resonance: 2.8,
      attack: 0.006,
      decay: 0.2,
      sustain: 0.12,
      release: 0.24,
    },
  },
  sub_bass: {
    label: '808 Sub Bass',
    settings: {
      presetId: 'sub_bass',
      waveform: 'sine',
      subMix: 0.65,
      detune: 2,
      cutoff: 520,
      resonance: 1.8,
      attack: 0.008,
      decay: 0.28,
      sustain: 0.75,
      release: 0.18,
    },
  },
  saw_lead: {
    label: 'Mono Lead',
    settings: {
      presetId: 'saw_lead',
      waveform: 'sawtooth',
      subMix: 0.28,
      detune: 11,
      cutoff: 3800,
      resonance: 2.4,
      attack: 0.012,
      decay: 0.18,
      sustain: 0.68,
      release: 0.22,
    },
  },
  fm_ep: {
    label: 'Glassy FM Keys',
    settings: {
      presetId: 'fm_ep',
      waveform: 'sine',
      subMix: 0.15,
      detune: 3,
      cutoff: 5200,
      resonance: 1.0,
      attack: 0.006,
      decay: 0.72,
      sustain: 0.36,
      release: 0.55,
    },
  },
  analog_strings: {
    label: 'Analog Strings',
    settings: {
      presetId: 'analog_strings',
      waveform: 'sawtooth',
      subMix: 0.32,
      detune: 18,
      cutoff: 2200,
      resonance: 1.3,
      attack: 0.34,
      decay: 0.5,
      sustain: 0.85,
      release: 1.1,
    },
  },
  lofi_tape: {
    label: 'Lo-Fi Tape Keys',
    settings: {
      presetId: 'lofi_tape',
      waveform: 'triangle',
      subMix: 0.22,
      detune: 9,
      cutoff: 1350,
      resonance: 1.5,
      attack: 0.025,
      decay: 0.42,
      sustain: 0.44,
      release: 0.38,
    },
  },
  guitar_pluck: {
    label: 'Acoustic Pluck',
    settings: {
      presetId: 'guitar_pluck',
      waveform: 'sawtooth',
      subMix: 0.08,
      detune: 5,
      cutoff: 3100,
      resonance: 1.6,
      attack: 0.004,
      decay: 0.28,
      sustain: 0.16,
      release: 0.32,
    },
  },
};

export interface VocalPresetBundle {
  label: string;
  description: string;
  eq: TrackEQ;
  comp: TrackComp;
  reverbSend: number;
  delaySend: number;
  vocal: VocalChainSettings;
}

export const VOCAL_PRESETS: Record<VocalPresetId, VocalPresetBundle> = {
  raw_clean: {
    label: 'Raw Voice',
    description: 'Pure uncolored dry microphone capture with zero effects or processing.',
    eq: { lowGain: 0, midGain: 0, midFreq: 1800, highGain: 0, highPassFreq: 20 },
    comp: { enabled: false, threshold: 0, ratio: 1, attack: 0.015, release: 0.16 },
    reverbSend: 0,
    delaySend: 0,
    vocal: {
      presetId: 'raw_clean',
      drive: 0,
      pitchCorrectEnabled: false,
      retuneSpeed: 0.55,
      humanize: 0.5,
      pitchMix: 0,
      doubler: 0,
      deEssFreq: 6800,
      deEssGain: 0,
    },
  },
  studio_warm: {
    label: 'Studio Warm',
    description: 'Tube-inspired chest warmth, gentle opto leveling, velvet plate.',
    eq: { lowGain: 1.2, midGain: -1.4, midFreq: 380, highGain: 1.8, highPassFreq: 85 },
    comp: { enabled: true, threshold: -18, ratio: 2.8, attack: 0.018, release: 0.19 },
    reverbSend: 0.18,
    delaySend: 0.08,
    vocal: {
      presetId: 'studio_warm',
      drive: 0.07,
      pitchCorrectEnabled: false,
      retuneSpeed: 0.52,
      humanize: 0.42,
      pitchMix: 0.68,
      doubler: 0.08,
      deEssFreq: 6600,
      deEssGain: -2.2,
    },
  },
  crisp_pop: {
    label: 'Crisp Pop',
    description: 'Silky forward presence, smooth leveling, polished studio plate.',
    eq: { lowGain: -0.6, midGain: -1.5, midFreq: 380, highGain: 2.6, highPassFreq: 105 },
    comp: { enabled: true, threshold: -20, ratio: 3.6, attack: 0.01, release: 0.14 },
    reverbSend: 0.2,
    delaySend: 0.12,
    vocal: {
      presetId: 'crisp_pop',
      drive: 0.1,
      pitchCorrectEnabled: true,
      retuneSpeed: 0.18,
      humanize: 0.2,
      pitchMix: 0.9,
      doubler: 0.18,
      deEssFreq: 6900,
      deEssGain: -3.2,
    },
  },
  airy_rnb: {
    label: 'Airy R&B',
    description: 'Silky top end, velvet hall space, smooth stereo slap delay.',
    eq: { lowGain: 0.8, midGain: -1.6, midFreq: 360, highGain: 2.8, highPassFreq: 90 },
    comp: { enabled: true, threshold: -19, ratio: 3.2, attack: 0.015, release: 0.2 },
    reverbSend: 0.28,
    delaySend: 0.16,
    vocal: {
      presetId: 'airy_rnb',
      drive: 0.1,
      pitchCorrectEnabled: true,
      retuneSpeed: 0.24,
      humanize: 0.26,
      pitchMix: 0.86,
      doubler: 0.22,
      deEssFreq: 6700,
      deEssGain: -2.8,
    },
  },
  radio_rap: {
    label: 'Radio Rap',
    description: 'Punchy midrange focus, controlled peaks, upfront booth clarity.',
    eq: { lowGain: -0.8, midGain: 1.4, midFreq: 2150, highGain: 2.0, highPassFreq: 115 },
    comp: { enabled: true, threshold: -21, ratio: 4.2, attack: 0.007, release: 0.11 },
    reverbSend: 0.12,
    delaySend: 0.1,
    vocal: {
      presetId: 'radio_rap',
      drive: 0.18,
      pitchCorrectEnabled: true,
      retuneSpeed: 0.12,
      humanize: 0.14,
      pitchMix: 0.9,
      doubler: 0.08,
      deEssFreq: 7100,
      deEssGain: -3.4,
    },
  },
};

export const DRUM_KITS: Record<DrumKitId, { label: string; description: string }> = {
  trap_808: { label: 'Trap 808', description: 'Heavy sub kick, crisp snap snare, sharp hats' },
  house_909: { label: 'House 909', description: 'Punchy four-on-the-floor kick, tight claps' },
  lofi_dust: { label: 'Lo-Fi Dust', description: 'Warm muted kick, soft rimshot, vinyl hats' },
  boom_bap: { label: 'Boom Bap', description: 'Thumpy classic kick, snappy crack snare' },
  acoustic_studio: { label: 'Studio Acoustic', description: 'Natural tight room kit with crisp overheads' },
};

export const DEFAULT_DRUM_ROWS_META: Array<{ id: string; name: string; shortName: string }> = [
  { id: 'kick', name: 'Kick', shortName: 'KCK' },
  { id: 'snare', name: 'Snare', shortName: 'SNR' },
  { id: 'clap', name: 'Clap', shortName: 'CLP' },
  { id: 'chh', name: 'Closed Hat', shortName: 'CHH' },
  { id: 'ohh', name: 'Open Hat', shortName: 'OHH' },
  { id: 'rim', name: 'Rim / Perc', shortName: 'PER' },
];

export const DEFAULT_MASTER: MasterSettings = {
  volumeDb: 0,
  eqLowGain: 0.4,
  eqMidGain: 0,
  eqMidFreq: 1200,
  eqHighGain: 0.8,
  compThreshold: -14,
  compRatio: 2.0,
  compAttack: 22,
  compRelease: 160,
  warmth: 0.12,
  stereoWidth: 1.05,
  subMonoEnabled: true,
  makeupGain: 1.5,
  limiterCeiling: -1.0,
  reverbDecay: 1.9,
  reverbSpace: 'plate',
  delayTimeBeats: 0.5,
  delayFeedback: 0.28,
  delayPingPong: true,
  multibandEnabled: false,
  bypassMasterFx: false,
  presetName: 'Studio Default',
};

export const MASTER_PRESETS: Record<string, { label: string; settings: Partial<MasterSettings> }> = {
  transparent: {
    label: 'Transparent',
    settings: {
      eqLowGain: 0,
      eqMidGain: 0,
      eqMidFreq: 1200,
      eqHighGain: 0.4,
      compThreshold: -12,
      compRatio: 1.6,
      compAttack: 30,
      compRelease: 180,
      warmth: 0.05,
      stereoWidth: 1.0,
      makeupGain: 1.0,
      limiterCeiling: -1.0,
      presetName: 'Transparent',
    },
  },
  streaming_loud: {
    label: 'Streaming Ready',
    settings: {
      eqLowGain: 0.8,
      eqMidGain: -0.3,
      eqMidFreq: 550,
      eqHighGain: 1.5,
      compThreshold: -16,
      compRatio: 2.6,
      compAttack: 18,
      compRelease: 130,
      warmth: 0.18,
      stereoWidth: 1.1,
      makeupGain: 3.5,
      limiterCeiling: -0.8,
      presetName: 'Streaming Ready',
    },
  },
  warm_analog: {
    label: 'Warm Tape',
    settings: {
      eqLowGain: 1.5,
      eqMidGain: 0.4,
      eqMidFreq: 950,
      eqHighGain: -0.4,
      compThreshold: -18,
      compRatio: 2.8,
      compAttack: 24,
      compRelease: 210,
      warmth: 0.42,
      stereoWidth: 1.06,
      makeupGain: 2.8,
      limiterCeiling: -1.0,
      presetName: 'Warm Tape',
    },
  },
  club_punch: {
    label: 'Club Punch',
    settings: {
      eqLowGain: 2.2,
      eqMidGain: -0.6,
      eqMidFreq: 680,
      eqHighGain: 1.8,
      compThreshold: -19,
      compRatio: 3.2,
      compAttack: 12,
      compRelease: 110,
      warmth: 0.25,
      stereoWidth: 1.18,
      makeupGain: 4.2,
      limiterCeiling: -0.3,
      presetName: 'Club Punch',
    },
  },
};
