import { RootKey, TrackComp, TrackEQ, TrackInsertFx, VocalChainSettings } from './studio';

export type FxCategory =
  | 'equalizers'
  | 'dynamics'
  | 'reverb'
  | 'delay'
  | 'distortion'
  | 'modulation'
  | 'creative'
  | 'one_knob';

export type FxEffectId =
  // Equalizers (4)
  | 'visual_eq'
  | 'graphic_eq'
  | 'eq3_m'
  | 'multi_filter'
  // Dynamics (10)
  | 'compressor'
  | 'fbk_compressor'
  | 'teclab_ba2a'
  | 'multiband_comp'
  | 'digi_comp'
  | 'clean_limiter'
  | 'noise_gate'
  | 'denoiser'
  | 'deesser'
  | 'shaper'
  // Reverb (5)
  | 'studio_reverb'
  | 'space_maker'
  | 'spring_reverb'
  | 'vocal_verb'
  | 'shimmer'
  // Delay (4)
  | 'delay'
  | 'd_delay'
  | 'd_delay_pro'
  | 'filter_echo'
  // Distortion (5)
  | 'bl_driver'
  | 'valve_screamer'
  | 'bitcrusher'
  | 'bit_bandit'
  | 'exciter'
  // Modulation (4)
  | 'dimension_b'
  | 'st_chorus'
  | 'phase_45'
  | 'vibetoo'
  // Creative Effects (3)
  | 'gater'
  | 'stereo_spreader'
  | 'tape_simulator'
  // One Knob Effects (8)
  | 'ok_brighter'
  | 'ok_echo'
  | 'ok_punchy'
  | 'ok_room'
  | 'ok_toasty'
  | 'ok_bassy'
  | 'ok_leveller'
  | 'ok_dirty';

export interface FxParamOption {
  value: number;
  label: string;
}

export interface FxParamSpec {
  key: string;
  label: string;
  unit?: string;
  min: number;
  max: number;
  step: number;
  defaultValue: number;
  bipolar?: boolean;
  control?: 'knob' | 'slider' | 'select' | 'toggle';
  options?: FxParamOption[];
  format?: (val: number) => string;
}

export interface FxEffectDef {
  id: FxEffectId;
  name: string;
  shortName: string;
  category: FxCategory;
  description: string;
  accent: 'blue' | 'red' | 'emerald' | 'amber' | 'violet' | 'cyan';
  params: FxParamSpec[];
}

export interface FxSlot {
  id: string;
  effectId: FxEffectId;
  enabled: boolean;
  params: Record<string, number>;
}

export type AutoPitchGroup = 'essentials' | 'hiphop' | 'hyperpop' | 'scifi';

export type AutoPitchScaleMode = 'major' | 'minor' | 'chromatic';

export type AutoPitchEffectId =
  // Essentials
  | 'classic'
  | 'duet'
  | 'big_harmony'
  | 'natural'
  | 'third'
  | 'chip'
  // Hip Hop
  | 'modern_rap'
  | 'stone'
  | 'yummy'
  | 'play_card'
  | 'ocean'
  | 'telephone'
  // Hyperpop
  | 'simulacrum'
  | 'ultrashift'
  | 'hyper'
  | 'bitz'
  | 'amped'
  | 'applex'
  // Sci-Fi
  | 'robot'
  | 'futurescape'
  | 'krafty'
  | 'gorgon'
  | 'halo'
  | 'drone';

export interface AutoPitchSettings {
  effectId: AutoPitchEffectId;
  strength: number;      // 0..1 pitch correction strength
  retuneSpeed: number;   // 0 (instant/hard) .. 1 (slow/natural)
  vocalKey: RootKey;
  scaleMode: AutoPitchScaleMode;
  formant: number;       // -12..+12 semitones formant shift feel
  wetDry: number;        // 0..1 wet/dry mix
  harmonyLevel: number;  // 0..1 harmony layer volume
  harmonyInterval: number; // semitones e.g. -12, -5, 0, +3, +4, +7, +12
  monitorEnabled: boolean;
}

export interface AutoPitchEffectDef {
  id: AutoPitchEffectId;
  name: string;
  group: AutoPitchGroup;
  description: string;
  defaults: {
    strength: number;
    retuneSpeed: number;
    formant: number;
    wetDry: number;
    harmonyLevel: number;
    harmonyInterval: number;
  };
  flavor: {
    pitchShiftSemis?: number;
    doubleDetuneCents?: number;
    ringModHz?: number;
    ringModMix?: number;
    bandpassTelephone?: boolean;
    shimmerBoost?: number;
    bitCrush?: number;
    drive?: number;
    chorus?: number;
    droneMix?: number;
  };
}

export type MasteringProfileId =
  | 'universal'
  | 'fire'
  | 'clarity'
  | 'tape'
  | 'natural'
  | 'cinematic'
  | 'spatial'
  | 'punch'
  | 'afro_bounce'
  | 'podcast_voice';

export interface MasteringProfileDef {
  id: MasteringProfileId;
  name: string;
  tagline: string;
  description: string;
  accent: string;
  targetLufs: number;
  settings: {
    inputGainDb: number;
    eqLowGain: number;
    eqMidGain: number;
    eqMidFreq: number;
    eqHighGain: number;
    compThreshold: number;
    compRatio: number;
    compAttack: number;
    compRelease: number;
    warmth: number;
    stereoWidth: number;
    subMonoEnabled: boolean;
    multibandEnabled: boolean;
    makeupGain: number;
    limiterCeiling: number;
  };
}

export interface EnhancedFxPreset {
  id: string;
  name: string;
  category: 'vocals' | 'bass_guitar' | 'keys' | 'drums' | 'creative';
  genre: string;
  description: string;
  tags: string[];
  eq: TrackEQ;
  comp: TrackComp;
  fx: TrackInsertFx;
  reverbSend: number;
  delaySend: number;
  fxMix?: number;
  fxChain: FxSlot[];
  vocal?: VocalChainSettings;
  isCommunityInspired?: true;
}
