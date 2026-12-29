import {
  DEFAULT_DRUM_ROWS_META,
  DrumClipData,
  DrumKitId,
  DrumRow,
  MasterSettings,
  SYNTH_PRESETS,
  SynthSettings,
  TrackComp,
  TrackDenoiser,
  TrackEQ,
  TrackInsertFx,
  VocalChainSettings,
  VOCAL_PRESETS,
} from '../types/studio';

export type FxPresetCategory = 'vocals' | 'bass_guitar' | 'keys' | 'drums' | 'creative';
export type PresetDrawerCategory = 'all' | 'mine' | FxPresetCategory | 'synth' | 'master';

export interface TrackFxPreset {
  id: string;
  name: string;
  category: FxPresetCategory;
  genre: string;
  description: string;
  eq: TrackEQ;
  comp: TrackComp;
  fx: TrackInsertFx;
  reverbSend: number;
  delaySend: number;
  vocal?: VocalChainSettings;
  denoiser?: TrackDenoiser;
}

export interface SynthTonePreset {
  id: string;
  name: string;
  group: 'Keys' | 'Pads' | 'Bass' | 'Plucks' | 'Leads';
  description: string;
  settings: SynthSettings;
}

export interface MasterLibraryPreset {
  id: string;
  name: string;
  genre: string;
  description: string;
  settings: Partial<MasterSettings>;
}

export type DrumPatternStyleId =
  | 'trap'
  | 'drill'
  | 'house'
  | 'lofi'
  | 'boom_bap'
  | 'pop'
  | 'rnb'
  | 'afrobeats'
  | 'amapiano'
  | 'reggaeton'
  | 'dnb'
  | 'funk';

export interface DrumPatternPresetMeta {
  id: DrumPatternStyleId;
  label: string;
  genre: string;
  swing: number;
  recommendedKit: DrumKitId;
}

const DEFAULT_VOCAL_BASE: VocalChainSettings = VOCAL_PRESETS.raw_clean.vocal;

export const TRACK_FX_PRESETS: TrackFxPreset[] = [
  // ── VOCALS (14) ────────────────────────────────────────────────────────────
  {
    id: 'vox_raw_clean',
    name: 'Raw Voice',
    category: 'vocals',
    genre: 'Dry / Clean',
    description: 'Pure dry microphone signal with zero effects — add a preset anytime.',
    eq: { ...VOCAL_PRESETS.raw_clean.eq },
    comp: { ...VOCAL_PRESETS.raw_clean.comp },
    fx: { saturation: 0, chorus: 0, lofiTone: 0 },
    reverbSend: VOCAL_PRESETS.raw_clean.reverbSend,
    delaySend: VOCAL_PRESETS.raw_clean.delaySend,
    vocal: { ...VOCAL_PRESETS.raw_clean.vocal },
  },
  {
    id: 'vox_studio_warm',
    name: 'Studio Warm',
    category: 'vocals',
    genre: 'R&B / Soul',
    description: 'Tube-inspired chest warmth, gentle leveling, velvet plate.',
    eq: { ...VOCAL_PRESETS.studio_warm.eq },
    comp: { ...VOCAL_PRESETS.studio_warm.comp },
    fx: { saturation: 0.14, chorus: 0.05, lofiTone: 0.04 },
    reverbSend: VOCAL_PRESETS.studio_warm.reverbSend,
    delaySend: VOCAL_PRESETS.studio_warm.delaySend,
    vocal: { ...VOCAL_PRESETS.studio_warm.vocal },
  },
  {
    id: 'vox_crisp_pop',
    name: 'Crisp Pop',
    category: 'vocals',
    genre: 'Pop',
    description: 'Forward air presence, tight compression, modern sheen.',
    eq: { ...VOCAL_PRESETS.crisp_pop.eq },
    comp: { ...VOCAL_PRESETS.crisp_pop.comp },
    fx: { saturation: 0.1, chorus: 0.12, lofiTone: 0 },
    reverbSend: VOCAL_PRESETS.crisp_pop.reverbSend,
    delaySend: VOCAL_PRESETS.crisp_pop.delaySend,
    vocal: { ...VOCAL_PRESETS.crisp_pop.vocal },
  },
  {
    id: 'vox_airy_rnb',
    name: 'Airy R&B',
    category: 'vocals',
    genre: 'R&B',
    description: 'Silky top end, lush hall space, smooth stereo delay.',
    eq: { ...VOCAL_PRESETS.airy_rnb.eq },
    comp: { ...VOCAL_PRESETS.airy_rnb.comp },
    fx: { saturation: 0.1, chorus: 0.22, lofiTone: 0 },
    reverbSend: VOCAL_PRESETS.airy_rnb.reverbSend,
    delaySend: VOCAL_PRESETS.airy_rnb.delaySend,
    vocal: { ...VOCAL_PRESETS.airy_rnb.vocal },
  },
  {
    id: 'vox_radio_rap',
    name: 'Radio Rap',
    category: 'vocals',
    genre: 'Hip-Hop',
    description: 'Punchy midrange cut, fast peak control, upfront grit.',
    eq: { ...VOCAL_PRESETS.radio_rap.eq },
    comp: { ...VOCAL_PRESETS.radio_rap.comp },
    fx: { saturation: 0.22, chorus: 0, lofiTone: 0 },
    reverbSend: VOCAL_PRESETS.radio_rap.reverbSend,
    delaySend: VOCAL_PRESETS.radio_rap.delaySend,
    vocal: { ...VOCAL_PRESETS.radio_rap.vocal },
  },
  {
    id: 'vox_trap_autotune',
    name: 'Trap Melodic',
    category: 'vocals',
    genre: 'Trap',
    description: 'Clean fast pitch snap, carved low-mids, silky plate & stereo bounce.',
    eq: { lowGain: -0.6, midGain: -1.6, midFreq: 380, highGain: 2.6, highPassFreq: 115 },
    comp: { enabled: true, threshold: -21, ratio: 4.2, attack: 0.006, release: 0.11 },
    fx: { saturation: 0.12, chorus: 0.14, lofiTone: 0 },
    reverbSend: 0.24,
    delaySend: 0.18,
    vocal: {
      ...DEFAULT_VOCAL_BASE,
      presetId: 'crisp_pop',
      drive: 0.14,
      pitchCorrectEnabled: true,
      retuneSpeed: 0.06,
      humanize: 0.08,
      pitchMix: 0.96,
      doubler: 0.18,
      deEssGain: -3.2,
    },
  },
  {
    id: 'vox_afro_smooth',
    name: 'Afrobeats Smooth',
    category: 'vocals',
    genre: 'Afrobeats',
    description: 'Warm rounded chest body, glossy top silk, and groovy pocket delay.',
    eq: { lowGain: 0.8, midGain: -1.4, midFreq: 390, highGain: 2.4, highPassFreq: 95 },
    comp: { enabled: true, threshold: -19, ratio: 3.4, attack: 0.014, release: 0.16 },
    fx: { saturation: 0.1, chorus: 0.16, lofiTone: 0 },
    reverbSend: 0.22,
    delaySend: 0.18,
    vocal: {
      ...DEFAULT_VOCAL_BASE,
      presetId: 'airy_rnb',
      drive: 0.12,
      pitchCorrectEnabled: true,
      retuneSpeed: 0.18,
      humanize: 0.22,
      pitchMix: 0.88,
      doubler: 0.2,
      deEssGain: -2.8,
    },
  },
  {
    id: 'vox_dreamy_chorus',
    name: 'Dreamy Double',
    category: 'vocals',
    genre: 'Indie / Alt',
    description: 'Liquid stereo chorus shimmer floating smoothly in a velvet hall.',
    eq: { lowGain: -0.4, midGain: -1.6, midFreq: 420, highGain: 2.0, highPassFreq: 100 },
    comp: { enabled: true, threshold: -18, ratio: 2.8, attack: 0.016, release: 0.2 },
    fx: { saturation: 0.08, chorus: 0.42, lofiTone: 0.06 },
    reverbSend: 0.34,
    delaySend: 0.18,
    vocal: {
      ...DEFAULT_VOCAL_BASE,
      presetId: 'airy_rnb',
      drive: 0.09,
      pitchCorrectEnabled: true,
      retuneSpeed: 0.38,
      pitchMix: 0.74,
      doubler: 0.38,
      deEssGain: -2.4,
    },
  },
  {
    id: 'vox_lofi_phone',
    name: 'Lo-Fi Telephone',
    category: 'vocals',
    genre: 'Lo-Fi / Intro',
    description: 'Band-limited vintage phone filter with warm analog tape bite.',
    eq: { lowGain: -9, midGain: 5.5, midFreq: 1450, highGain: -8.0, highPassFreq: 280 },
    comp: { enabled: true, threshold: -24, ratio: 5.2, attack: 0.005, release: 0.09 },
    fx: { saturation: 0.36, chorus: 0.08, lofiTone: 0.58 },
    reverbSend: 0.14,
    delaySend: 0.1,
    vocal: {
      ...DEFAULT_VOCAL_BASE,
      presetId: 'radio_rap',
      drive: 0.32,
      pitchCorrectEnabled: false,
      deEssGain: 0,
    },
  },
  {
    id: 'vox_adlib_wide',
    name: 'Ad-Lib Wide',
    category: 'vocals',
    genre: 'Hip-Hop / Pop',
    description: 'Clean background stereo throw that sits behind the lead without harshness.',
    eq: { lowGain: -4.0, midGain: -1.2, midFreq: 520, highGain: 2.2, highPassFreq: 210 },
    comp: { enabled: true, threshold: -22, ratio: 4.4, attack: 0.007, release: 0.12 },
    fx: { saturation: 0.12, chorus: 0.36, lofiTone: 0.12 },
    reverbSend: 0.36,
    delaySend: 0.28,
    vocal: {
      ...DEFAULT_VOCAL_BASE,
      presetId: 'crisp_pop',
      drive: 0.14,
      pitchCorrectEnabled: true,
      retuneSpeed: 0.08,
      pitchMix: 0.94,
      doubler: 0.38,
      deEssGain: -3.4,
    },
  },
  {
    id: 'vox_vintage_soul',
    name: 'Vintage Soul',
    category: 'vocals',
    genre: 'Soul',
    description: 'Warm mid focus, silky rolled highs, analog ribbon sheen.',
    eq: { lowGain: 1.8, midGain: 1.0, midFreq: 750, highGain: -1.2, highPassFreq: 85 },
    comp: { enabled: true, threshold: -18, ratio: 3.2, attack: 0.02, release: 0.24 },
    fx: { saturation: 0.22, chorus: 0.06, lofiTone: 0.22 },
    reverbSend: 0.24,
    delaySend: 0.08,
    vocal: {
      ...DEFAULT_VOCAL_BASE,
      presetId: 'studio_warm',
      drive: 0.22,
      pitchCorrectEnabled: false,
      deEssGain: -1.8,
    },
  },
  {
    id: 'vox_hyperpop',
    name: 'Hyperpop Gloss',
    category: 'vocals',
    genre: 'Hyperpop',
    description: 'Crystalline top sheen, instant pitch lock, and glossy stereo width.',
    eq: { lowGain: -1.8, midGain: 1.4, midFreq: 3100, highGain: 3.4, highPassFreq: 145 },
    comp: { enabled: true, threshold: -22, ratio: 4.8, attack: 0.004, release: 0.09 },
    fx: { saturation: 0.2, chorus: 0.3, lofiTone: 0 },
    reverbSend: 0.2,
    delaySend: 0.16,
    vocal: {
      ...DEFAULT_VOCAL_BASE,
      presetId: 'crisp_pop',
      drive: 0.22,
      pitchCorrectEnabled: true,
      retuneSpeed: 0.01,
      humanize: 0.0,
      pitchMix: 1.0,
      doubler: 0.32,
      deEssGain: -3.8,
    },
  },
  {
    id: 'vox_indie_bedroom',
    name: 'Bedroom Indie',
    category: 'vocals',
    genre: 'Indie',
    description: 'Intimate close-mic warmth with gentle cassette velvet.',
    eq: { lowGain: 1.0, midGain: -1.6, midFreq: 420, highGain: 1.4, highPassFreq: 90 },
    comp: { enabled: true, threshold: -19, ratio: 3.0, attack: 0.016, release: 0.19 },
    fx: { saturation: 0.16, chorus: 0.22, lofiTone: 0.18 },
    reverbSend: 0.24,
    delaySend: 0.12,
    vocal: {
      ...DEFAULT_VOCAL_BASE,
      presetId: 'studio_warm',
      drive: 0.15,
      pitchCorrectEnabled: true,
      retuneSpeed: 0.56,
      pitchMix: 0.62,
      deEssGain: -2.0,
    },
  },
  {
    id: 'vox_podcast_clean',
    name: 'Podcast Voice',
    category: 'vocals',
    genre: 'Voiceover',
    description: 'Rich broadcast clarity, controlled dynamics, zero wash.',
    eq: { lowGain: 1.4, midGain: -1.6, midFreq: 390, highGain: 2.0, highPassFreq: 90 },
    comp: { enabled: true, threshold: -20, ratio: 3.8, attack: 0.008, release: 0.14 },
    fx: { saturation: 0.06, chorus: 0, lofiTone: 0 },
    reverbSend: 0,
    delaySend: 0,
    vocal: {
      ...DEFAULT_VOCAL_BASE,
      presetId: 'raw_clean',
      drive: 0.06,
      pitchCorrectEnabled: false,
      deEssGain: -3.0,
    },
  },
  {
    id: 'vox_gospel_lead',
    name: 'Gospel Lead',
    category: 'vocals',
    genre: 'Gospel / Soul',
    description: 'Rich chest weight, smooth peak control on belting highs, velvet hall.',
    eq: { lowGain: 1.2, midGain: -1.2, midFreq: 420, highGain: 2.4, highPassFreq: 90 },
    comp: { enabled: true, threshold: -20, ratio: 3.8, attack: 0.015, release: 0.17 },
    fx: { saturation: 0.12, chorus: 0.14, lofiTone: 0 },
    reverbSend: 0.28,
    delaySend: 0.12,
    vocal: {
      ...DEFAULT_VOCAL_BASE,
      presetId: 'studio_warm',
      drive: 0.14,
      pitchCorrectEnabled: true,
      retuneSpeed: 0.32,
      humanize: 0.35,
      pitchMix: 0.78,
      doubler: 0.18,
      deEssGain: -3.0,
    },
  },
  {
    id: 'vox_drill_crisp',
    name: 'UK Drill Crisp',
    category: 'vocals',
    genre: 'Drill',
    description: 'Tight low-cut, punchy consonant clarity, assertive leveling, dark throw.',
    eq: { lowGain: -1.2, midGain: 1.6, midFreq: 2500, highGain: 2.4, highPassFreq: 125 },
    comp: { enabled: true, threshold: -21, ratio: 4.5, attack: 0.005, release: 0.1 },
    fx: { saturation: 0.18, chorus: 0.06, lofiTone: 0 },
    reverbSend: 0.12,
    delaySend: 0.14,
    vocal: {
      ...DEFAULT_VOCAL_BASE,
      presetId: 'radio_rap',
      drive: 0.18,
      pitchCorrectEnabled: false,
      deEssGain: -3.5,
    },
  },
  {
    id: 'vox_dancehall_dub',
    name: 'Dancehall / Dub',
    category: 'vocals',
    genre: 'Dancehall',
    description: 'Rich chest warmth, punchy mid projection, and bouncing rhythmic dub echo.',
    eq: { lowGain: 1.0, midGain: 1.4, midFreq: 2150, highGain: 2.2, highPassFreq: 95 },
    comp: { enabled: true, threshold: -20, ratio: 3.8, attack: 0.009, release: 0.14 },
    fx: { saturation: 0.16, chorus: 0.12, lofiTone: 0.04 },
    reverbSend: 0.2,
    delaySend: 0.26,
    vocal: {
      ...DEFAULT_VOCAL_BASE,
      presetId: 'studio_warm',
      drive: 0.16,
      pitchCorrectEnabled: true,
      retuneSpeed: 0.2,
      humanize: 0.24,
      pitchMix: 0.78,
      deEssGain: -3.0,
    },
  },
  {
    id: 'vox_ballad_silk',
    name: 'Ballad Silk',
    category: 'vocals',
    genre: 'Ballad',
    description: 'Breathy intimate sheen, velvety gentle leveling, and wide cinematic hall.',
    eq: { lowGain: 0.8, midGain: -1.4, midFreq: 390, highGain: 2.6, highPassFreq: 85 },
    comp: { enabled: true, threshold: -18, ratio: 2.6, attack: 0.018, release: 0.22 },
    fx: { saturation: 0.07, chorus: 0.18, lofiTone: 0 },
    reverbSend: 0.32,
    delaySend: 0.14,
    vocal: {
      ...DEFAULT_VOCAL_BASE,
      presetId: 'airy_rnb',
      drive: 0.08,
      pitchCorrectEnabled: true,
      retuneSpeed: 0.38,
      humanize: 0.36,
      pitchMix: 0.72,
      doubler: 0.2,
      deEssGain: -2.6,
    },
  },
  {
    id: 'vox_harmony_stack',
    name: 'Harmony Stack',
    category: 'vocals',
    genre: 'Backing / Choir',
    description: 'Tucks cleanly around your lead with wide stereo spread and silky halo tail.',
    eq: { lowGain: -3.2, midGain: 0.6, midFreq: 2500, highGain: 2.2, highPassFreq: 185 },
    comp: { enabled: true, threshold: -20, ratio: 3.4, attack: 0.014, release: 0.16 },
    fx: { saturation: 0.06, chorus: 0.42, lofiTone: 0 },
    reverbSend: 0.34,
    delaySend: 0.16,
    vocal: {
      ...DEFAULT_VOCAL_BASE,
      presetId: 'airy_rnb',
      drive: 0.06,
      pitchCorrectEnabled: true,
      retuneSpeed: 0.24,
      humanize: 0.24,
      pitchMix: 0.86,
      doubler: 0.44,
      deEssGain: -3.2,
    },
  },
  {
    id: 'vox_broadcast_lead',
    name: 'Broadcast Lead',
    category: 'vocals',
    genre: 'Pop / Radio',
    description: 'Polished radio-ready vocal with even dynamics, crisp air, and subtle room.',
    eq: { lowGain: 0.4, midGain: -1.4, midFreq: 380, highGain: 2.5, highPassFreq: 100 },
    comp: { enabled: true, threshold: -20, ratio: 3.8, attack: 0.008, release: 0.13 },
    fx: { saturation: 0.1, chorus: 0.1, lofiTone: 0 },
    reverbSend: 0.16,
    delaySend: 0.1,
    vocal: {
      ...DEFAULT_VOCAL_BASE,
      presetId: 'crisp_pop',
      drive: 0.11,
      pitchCorrectEnabled: true,
      retuneSpeed: 0.26,
      humanize: 0.28,
      pitchMix: 0.78,
      deEssGain: -3.4,
    },
  },
  {
    id: 'vox_freestyle_tight',
    name: 'Freestyle Tight',
    category: 'vocals',
    genre: 'Hip-Hop',
    description: 'Dry upfront studio-booth vocal so every syllable punches cleanly over the beat.',
    eq: { lowGain: -0.6, midGain: 1.4, midFreq: 2300, highGain: 2.0, highPassFreq: 105 },
    comp: { enabled: true, threshold: -21, ratio: 4.2, attack: 0.006, release: 0.1 },
    fx: { saturation: 0.14, chorus: 0, lofiTone: 0 },
    reverbSend: 0.06,
    delaySend: 0.04,
    vocal: {
      ...DEFAULT_VOCAL_BASE,
      presetId: 'radio_rap',
      drive: 0.14,
      pitchCorrectEnabled: false,
      deEssGain: -3.2,
    },
  },
  {
    id: 'vox_amapiano_velvet',
    name: 'Amapiano Velvet',
    category: 'vocals',
    genre: 'Amapiano',
    description: 'Warm rounded body, glassy modern shimmer, and smooth groovy delay pocket.',
    eq: { lowGain: 1.0, midGain: -1.4, midFreq: 420, highGain: 2.4, highPassFreq: 90 },
    comp: { enabled: true, threshold: -19, ratio: 3.4, attack: 0.014, release: 0.17 },
    fx: { saturation: 0.11, chorus: 0.2, lofiTone: 0 },
    reverbSend: 0.24,
    delaySend: 0.2,
    vocal: {
      ...DEFAULT_VOCAL_BASE,
      presetId: 'airy_rnb',
      drive: 0.11,
      pitchCorrectEnabled: true,
      retuneSpeed: 0.18,
      humanize: 0.22,
      pitchMix: 0.86,
      doubler: 0.22,
      deEssGain: -2.8,
    },
  },
  {
    id: 'vox_reggaeton_gloss',
    name: 'Reggaeton Gloss',
    category: 'vocals',
    genre: 'Latin / Urban',
    description: 'Punchy chest weight, glossy pop highs, and tight club-ready echo.',
    eq: { lowGain: 1.2, midGain: 1.2, midFreq: 2400, highGain: 2.6, highPassFreq: 90 },
    comp: { enabled: true, threshold: -20, ratio: 4.0, attack: 0.008, release: 0.12 },
    fx: { saturation: 0.14, chorus: 0.14, lofiTone: 0 },
    reverbSend: 0.2,
    delaySend: 0.18,
    vocal: {
      ...DEFAULT_VOCAL_BASE,
      presetId: 'crisp_pop',
      drive: 0.14,
      pitchCorrectEnabled: true,
      retuneSpeed: 0.12,
      humanize: 0.16,
      pitchMix: 0.9,
      deEssGain: -3.2,
    },
  },

  // ── BASS & GUITAR (9) ──────────────────────────────────────────────────────
  {
    id: 'bg_clean_di_bass',
    name: 'Clean DI Bass',
    category: 'bass_guitar',
    genre: 'Bass',
    description: 'Solid low foundation with subtle finger definition.',
    eq: { lowGain: 3.0, midGain: 1.2, midFreq: 750, highGain: -1.5, highPassFreq: 32 },
    comp: { enabled: true, threshold: -20, ratio: 4.2, attack: 0.015, release: 0.15 },
    fx: { saturation: 0.1, chorus: 0, lofiTone: 0.12 },
    reverbSend: 0,
    delaySend: 0,
  },
  {
    id: 'bg_808_punch',
    name: '808 Sub Knock',
    category: 'bass_guitar',
    genre: 'Trap / Bass',
    description: 'Harmonic saturation so your sub translates on phone speakers.',
    eq: { lowGain: 4.2, midGain: 2.0, midFreq: 420, highGain: -3.0, highPassFreq: 28 },
    comp: { enabled: true, threshold: -18, ratio: 4.5, attack: 0.01, release: 0.14 },
    fx: { saturation: 0.42, chorus: 0, lofiTone: 0.2 },
    reverbSend: 0,
    delaySend: 0,
  },
  {
    id: 'bg_warm_funk_bass',
    name: 'Warm Funk Bass',
    category: 'bass_guitar',
    genre: 'Funk / Pop',
    description: 'Snappy midrange bite and tight pocket compression.',
    eq: { lowGain: 2.2, midGain: 2.8, midFreq: 1100, highGain: 1.5, highPassFreq: 42 },
    comp: { enabled: true, threshold: -21, ratio: 5.0, attack: 0.008, release: 0.1 },
    fx: { saturation: 0.2, chorus: 0.1, lofiTone: 0.06 },
    reverbSend: 0.04,
    delaySend: 0,
  },
  {
    id: 'bg_acoustic_shine',
    name: 'Acoustic Strummer',
    category: 'bass_guitar',
    genre: 'Guitar',
    description: 'Carves mud below 120 Hz and lifts silky pick shimmer.',
    eq: { lowGain: -2.0, midGain: -1.6, midFreq: 450, highGain: 3.8, highPassFreq: 115 },
    comp: { enabled: true, threshold: -19, ratio: 3.0, attack: 0.02, release: 0.18 },
    fx: { saturation: 0.06, chorus: 0.08, lofiTone: 0 },
    reverbSend: 0.22,
    delaySend: 0.08,
  },
  {
    id: 'bg_dream_guitar',
    name: 'Dream Chorus Guitar',
    category: 'bass_guitar',
    genre: 'Indie / R&B',
    description: 'Liquid stereo chorus with warm studio ambience.',
    eq: { lowGain: -1.0, midGain: 0.8, midFreq: 1600, highGain: 2.2, highPassFreq: 100 },
    comp: { enabled: true, threshold: -18, ratio: 3.0, attack: 0.014, release: 0.2 },
    fx: { saturation: 0.14, chorus: 0.62, lofiTone: 0.1 },
    reverbSend: 0.44,
    delaySend: 0.28,
  },
  {
    id: 'bg_crunch_amp',
    name: 'Crunch Amp',
    category: 'bass_guitar',
    genre: 'Rock / Alt',
    description: 'Gritty overdrive harmonics and cabinet-style top rolloff.',
    eq: { lowGain: 1.5, midGain: 3.5, midFreq: 1350, highGain: -2.5, highPassFreq: 90 },
    comp: { enabled: true, threshold: -22, ratio: 4.5, attack: 0.008, release: 0.12 },
    fx: { saturation: 0.72, chorus: 0.08, lofiTone: 0.34 },
    reverbSend: 0.16,
    delaySend: 0.12,
  },
  {
    id: 'bg_amapiano_log',
    name: 'Amapiano Log Drum',
    category: 'bass_guitar',
    genre: 'Amapiano',
    description: 'Deep woody knock with resonant mid attack that hits on clubs and phones.',
    eq: { lowGain: 4.4, midGain: 2.8, midFreq: 520, highGain: -2.0, highPassFreq: 30 },
    comp: { enabled: true, threshold: -19, ratio: 4.6, attack: 0.008, release: 0.12 },
    fx: { saturation: 0.36, chorus: 0, lofiTone: 0.14 },
    reverbSend: 0.06,
    delaySend: 0,
  },
  {
    id: 'bg_slap_pick_bass',
    name: 'Slap & Pick Bass',
    category: 'bass_guitar',
    genre: 'Funk / Pop',
    description: 'Bright transient snap, carved mud, and tight low-end control.',
    eq: { lowGain: 2.4, midGain: -1.4, midFreq: 480, highGain: 3.0, highPassFreq: 38 },
    comp: { enabled: true, threshold: -20, ratio: 4.8, attack: 0.006, release: 0.1 },
    fx: { saturation: 0.14, chorus: 0.06, lofiTone: 0 },
    reverbSend: 0.04,
    delaySend: 0,
  },
  {
    id: 'bg_fingerstyle_warm',
    name: 'Fingerstyle Acoustic',
    category: 'bass_guitar',
    genre: 'Acoustic',
    description: 'Intimate woody body, gentle dynamic glue, and natural studio room.',
    eq: { lowGain: 1.2, midGain: -1.0, midFreq: 380, highGain: 2.6, highPassFreq: 85 },
    comp: { enabled: true, threshold: -18, ratio: 2.8, attack: 0.022, release: 0.2 },
    fx: { saturation: 0.05, chorus: 0.06, lofiTone: 0 },
    reverbSend: 0.26,
    delaySend: 0.06,
  },

  // ── KEYS & SYNTH (9) ───────────────────────────────────────────────────────
  {
    id: 'keys_analog_glue',
    name: 'Warm Analog Glue',
    category: 'keys',
    genre: 'Keys',
    description: 'Subtle tape compression and round lows for electric pianos.',
    eq: { lowGain: 1.5, midGain: -0.8, midFreq: 550, highGain: 1.2, highPassFreq: 65 },
    comp: { enabled: true, threshold: -18, ratio: 2.5, attack: 0.02, release: 0.2 },
    fx: { saturation: 0.18, chorus: 0.16, lofiTone: 0.12 },
    reverbSend: 0.28,
    delaySend: 0.1,
  },
  {
    id: 'keys_shimmer_hall',
    name: 'Shimmer Hall Keys',
    category: 'keys',
    genre: 'Ambient / Pop',
    description: 'Expansive stereo hall with crisp upper sparkle.',
    eq: { lowGain: -1.8, midGain: -0.5, midFreq: 900, highGain: 3.6, highPassFreq: 110 },
    comp: { enabled: true, threshold: -16, ratio: 2.2, attack: 0.025, release: 0.24 },
    fx: { saturation: 0.05, chorus: 0.34, lofiTone: 0 },
    reverbSend: 0.62,
    delaySend: 0.3,
  },
  {
    id: 'keys_dusty_cassette',
    name: 'Dusty Cassette',
    category: 'keys',
    genre: 'Lo-Fi',
    description: 'Soft high-cut rolloff and warm analog tape saturation.',
    eq: { lowGain: 1.8, midGain: 0.6, midFreq: 850, highGain: -5.5, highPassFreq: 120 },
    comp: { enabled: true, threshold: -22, ratio: 3.8, attack: 0.014, release: 0.2 },
    fx: { saturation: 0.36, chorus: 0.28, lofiTone: 0.54 },
    reverbSend: 0.36,
    delaySend: 0.18,
  },
  {
    id: 'keys_juno_wide',
    name: 'Wide Chorus Synth',
    category: 'keys',
    genre: 'Synthwave / Pop',
    description: 'Classic lush stereo widening for pads and brass chords.',
    eq: { lowGain: 0.5, midGain: -1.0, midFreq: 700, highGain: 2.5, highPassFreq: 90 },
    comp: { enabled: true, threshold: -17, ratio: 2.6, attack: 0.018, release: 0.18 },
    fx: { saturation: 0.16, chorus: 0.68, lofiTone: 0 },
    reverbSend: 0.42,
    delaySend: 0.22,
  },
  {
    id: 'keys_bright_cut',
    name: 'Bright Pop Cut',
    category: 'keys',
    genre: 'Pop / House',
    description: 'Clears low mud and helps chords slice through thick drums.',
    eq: { lowGain: -3.2, midGain: 1.5, midFreq: 2400, highGain: 3.8, highPassFreq: 145 },
    comp: { enabled: true, threshold: -19, ratio: 3.2, attack: 0.012, release: 0.14 },
    fx: { saturation: 0.12, chorus: 0.18, lofiTone: 0 },
    reverbSend: 0.24,
    delaySend: 0.14,
  },
  {
    id: 'keys_dark_cinema',
    name: 'Dark Cinematic',
    category: 'keys',
    genre: 'Score / Trap',
    description: 'Moody low-mid weight, muted top end, cavernous decay.',
    eq: { lowGain: 2.4, midGain: 0.8, midFreq: 480, highGain: -3.8, highPassFreq: 60 },
    comp: { enabled: true, threshold: -18, ratio: 2.8, attack: 0.028, release: 0.28 },
    fx: { saturation: 0.22, chorus: 0.26, lofiTone: 0.36 },
    reverbSend: 0.68,
    delaySend: 0.32,
  },
  {
    id: 'keys_velvet_lofi',
    name: 'Velvet Lo-Fi Keys',
    category: 'keys',
    genre: 'Lo-Fi / Chill',
    description: 'Soft rolled top end, warm gentle grit, and cozy studio plate.',
    eq: { lowGain: 1.4, midGain: 0.2, midFreq: 720, highGain: -3.6, highPassFreq: 95 },
    comp: { enabled: true, threshold: -20, ratio: 3.2, attack: 0.018, release: 0.22 },
    fx: { saturation: 0.24, chorus: 0.24, lofiTone: 0.38 },
    reverbSend: 0.34,
    delaySend: 0.14,
  },
  {
    id: 'keys_gospel_organ',
    name: 'Gospel Organ Swell',
    category: 'keys',
    genre: 'Gospel / Soul',
    description: 'Full harmonic body, swirling chorus width, and lush sanctuary hall.',
    eq: { lowGain: 2.0, midGain: 1.2, midFreq: 1400, highGain: 1.8, highPassFreq: 70 },
    comp: { enabled: true, threshold: -19, ratio: 3.0, attack: 0.02, release: 0.22 },
    fx: { saturation: 0.26, chorus: 0.48, lofiTone: 0.06 },
    reverbSend: 0.5,
    delaySend: 0.12,
  },
  {
    id: 'keys_amapiano_pad',
    name: 'Amapiano Chord Pad',
    category: 'keys',
    genre: 'Amapiano',
    description: 'Wide warm chord bed carved cleanly to leave room for vocals and log drums.',
    eq: { lowGain: -1.8, midGain: -1.2, midFreq: 520, highGain: 2.2, highPassFreq: 115 },
    comp: { enabled: true, threshold: -17, ratio: 2.4, attack: 0.024, release: 0.22 },
    fx: { saturation: 0.1, chorus: 0.46, lofiTone: 0.08 },
    reverbSend: 0.44,
    delaySend: 0.2,
  },

  // ── DRUMS & PERC (7) ───────────────────────────────────────────────────────
  {
    id: 'drm_punch_bus',
    name: 'Punchy Drum Bus',
    category: 'drums',
    genre: 'All Genres',
    description: 'Tight glue compression with crisp hi-hat polish and thump.',
    eq: { lowGain: 2.0, midGain: -1.0, midFreq: 520, highGain: 2.2, highPassFreq: 35 },
    comp: { enabled: true, threshold: -16, ratio: 3.5, attack: 0.022, release: 0.11 },
    fx: { saturation: 0.2, chorus: 0, lofiTone: 0 },
    reverbSend: 0.08,
    delaySend: 0,
  },
  {
    id: 'drm_trap_knock',
    name: 'Trap Knock',
    category: 'drums',
    genre: 'Trap / Drill',
    description: 'Driven transients and boosted highs for sharp modern kits.',
    eq: { lowGain: 3.2, midGain: -0.8, midFreq: 400, highGain: 3.4, highPassFreq: 32 },
    comp: { enabled: true, threshold: -19, ratio: 4.5, attack: 0.014, release: 0.09 },
    fx: { saturation: 0.34, chorus: 0, lofiTone: 0 },
    reverbSend: 0.06,
    delaySend: 0,
  },
  {
    id: 'drm_lofi_vinyl',
    name: 'Lo-Fi Vinyl Crunch',
    category: 'drums',
    genre: 'Lo-Fi / Boom Bap',
    description: 'Smoky cassette saturation with rounded cymbals.',
    eq: { lowGain: 2.4, midGain: 1.4, midFreq: 950, highGain: -5.2, highPassFreq: 45 },
    comp: { enabled: true, threshold: -22, ratio: 5.0, attack: 0.012, release: 0.14 },
    fx: { saturation: 0.44, chorus: 0.06, lofiTone: 0.56 },
    reverbSend: 0.14,
    delaySend: 0,
  },
  {
    id: 'drm_crisp_air',
    name: 'Crisp Overhead Air',
    category: 'drums',
    genre: 'Pop / House',
    description: 'Lifted top shimmer for hats, claps, and shaker loops.',
    eq: { lowGain: -3.5, midGain: 0.6, midFreq: 2600, highGain: 4.5, highPassFreq: 160 },
    comp: { enabled: true, threshold: -18, ratio: 2.8, attack: 0.01, release: 0.12 },
    fx: { saturation: 0.08, chorus: 0.14, lofiTone: 0 },
    reverbSend: 0.16,
    delaySend: 0.06,
  },
  {
    id: 'drm_room_slap',
    name: 'Tight Room Slap',
    category: 'drums',
    genre: 'Live / Acoustic',
    description: 'Natural punch and a short studio room bloom.',
    eq: { lowGain: 1.2, midGain: 1.0, midFreq: 1200, highGain: 1.5, highPassFreq: 40 },
    comp: { enabled: true, threshold: -20, ratio: 4.0, attack: 0.028, release: 0.13 },
    fx: { saturation: 0.18, chorus: 0.05, lofiTone: 0.08 },
    reverbSend: 0.28,
    delaySend: 0.04,
  },
  {
    id: 'drm_snare_snap',
    name: 'Snare & Clap Snap',
    category: 'drums',
    genre: 'All Genres',
    description: 'Focused crack around 2.5 kHz, snappy attack control, and crisp short room.',
    eq: { lowGain: -2.2, midGain: 2.4, midFreq: 2500, highGain: 2.8, highPassFreq: 120 },
    comp: { enabled: true, threshold: -20, ratio: 4.5, attack: 0.018, release: 0.1 },
    fx: { saturation: 0.22, chorus: 0.04, lofiTone: 0 },
    reverbSend: 0.2,
    delaySend: 0,
  },
  {
    id: 'drm_afro_perc',
    name: 'Afro Perc Sparkle',
    category: 'drums',
    genre: 'Afrobeats',
    description: 'Clean high-passed groove polish for shakers, rimshots, and congas.',
    eq: { lowGain: -3.2, midGain: 1.0, midFreq: 1900, highGain: 3.6, highPassFreq: 150 },
    comp: { enabled: true, threshold: -18, ratio: 3.2, attack: 0.012, release: 0.11 },
    fx: { saturation: 0.1, chorus: 0.12, lofiTone: 0 },
    reverbSend: 0.18,
    delaySend: 0.08,
  },

  // ── CREATIVE FX (6) ────────────────────────────────────────────────────────
  {
    id: 'fx_underwater',
    name: 'Underwater Filter',
    category: 'creative',
    genre: 'Transition',
    description: 'Deep muffled low-pass filter ideal for intros and bridges.',
    eq: { lowGain: 3.0, midGain: -4.0, midFreq: 1200, highGain: -10.5, highPassFreq: 40 },
    comp: { enabled: true, threshold: -18, ratio: 3.0, attack: 0.015, release: 0.2 },
    fx: { saturation: 0.16, chorus: 0.42, lofiTone: 0.88 },
    reverbSend: 0.46,
    delaySend: 0.22,
  },
  {
    id: 'fx_radio_am',
    name: 'AM Radio Broadcast',
    category: 'creative',
    genre: 'Vintage',
    description: 'Mid-forward crunch that sits like a classic speaker sample.',
    eq: { lowGain: -11, midGain: 7.0, midFreq: 1550, highGain: -7.5, highPassFreq: 290 },
    comp: { enabled: true, threshold: -25, ratio: 6.5, attack: 0.004, release: 0.08 },
    fx: { saturation: 0.56, chorus: 0, lofiTone: 0.58 },
    reverbSend: 0.1,
    delaySend: 0.06,
  },
  {
    id: 'fx_slap_echo',
    name: 'Slapback Echo',
    category: 'creative',
    genre: 'Retro',
    description: 'Warm tape grit with a rhythmic rhythmic echo bounce.',
    eq: { lowGain: -1.0, midGain: 1.8, midFreq: 1850, highGain: 1.5, highPassFreq: 100 },
    comp: { enabled: true, threshold: -20, ratio: 3.5, attack: 0.012, release: 0.14 },
    fx: { saturation: 0.28, chorus: 0.12, lofiTone: 0.16 },
    reverbSend: 0.2,
    delaySend: 0.58,
  },
  {
    id: 'fx_tape_drive',
    name: 'Hot Tape Drive',
    category: 'creative',
    genre: 'Saturation',
    description: 'Thick analog harmonic crunch for synths, bass, or vocals.',
    eq: { lowGain: 1.8, midGain: 1.5, midFreq: 1100, highGain: -1.2, highPassFreq: 55 },
    comp: { enabled: true, threshold: -22, ratio: 4.5, attack: 0.008, release: 0.12 },
    fx: { saturation: 0.82, chorus: 0.08, lofiTone: 0.22 },
    reverbSend: 0.14,
    delaySend: 0.08,
  },
  {
    id: 'fx_space_wash',
    name: 'Cosmic Space Wash',
    category: 'creative',
    genre: 'Ambient',
    description: 'Lush stereo chorus submerged in cavernous reverb and echo.',
    eq: { lowGain: -2.8, midGain: -1.0, midFreq: 1000, highGain: 2.2, highPassFreq: 130 },
    comp: { enabled: false, threshold: -18, ratio: 2.0, attack: 0.02, release: 0.22 },
    fx: { saturation: 0.08, chorus: 0.78, lofiTone: 0.18 },
    reverbSend: 0.84,
    delaySend: 0.56,
  },
  {
    id: 'fx_dream_washout',
    name: 'Dreamy Washout',
    category: 'creative',
    genre: 'Transition',
    description: 'Big rising atmospheric reverb & stereo echo tail for bridges and outros.',
    eq: { lowGain: -3.5, midGain: -0.8, midFreq: 950, highGain: 2.6, highPassFreq: 170 },
    comp: { enabled: true, threshold: -19, ratio: 2.6, attack: 0.018, release: 0.22 },
    fx: { saturation: 0.06, chorus: 0.62, lofiTone: 0.12 },
    reverbSend: 0.88,
    delaySend: 0.5,
  },
];

export const SYNTH_TONE_PRESETS: SynthTonePreset[] = [
  // Keys
  { id: 'st_analog_keys', name: 'Analog Keys', group: 'Keys', description: 'Warm triangle poly keys.', settings: { ...SYNTH_PRESETS.analog_keys.settings } },
  { id: 'st_rhodes_ep', name: 'Silky Electric EP', group: 'Keys', description: 'Classic Neo-Soul tine piano.', settings: { ...SYNTH_PRESETS.rhodes_ep.settings } },
  { id: 'st_fm_ep', name: 'Glassy FM Keys', group: 'Keys', description: 'Sparkling 80s crystal EP.', settings: { ...SYNTH_PRESETS.fm_ep.settings } },
  { id: 'st_lofi_tape', name: 'Cassette Tape Keys', group: 'Keys', description: 'Wobbly dusty lo-fi piano.', settings: { ...SYNTH_PRESETS.lofi_tape.settings } },
  { id: 'st_soft_clav', name: 'Warm Funk Clav', group: 'Keys', description: 'Punchy percussive chord keys.', settings: { ...SYNTH_PRESETS.analog_keys.settings, waveform: 'sawtooth', cutoff: 2600, resonance: 2.4, attack: 0.005, decay: 0.16, sustain: 0.22, release: 0.14 } },
  { id: 'st_velvet_organ', name: 'Velvet Organ', group: 'Keys', description: 'Smooth sustained drawbar tone.', settings: { ...SYNTH_PRESETS.rhodes_ep.settings, attack: 0.025, decay: 0.2, sustain: 0.88, release: 0.22, cutoff: 2900, subMix: 0.42 } },

  // Pads
  { id: 'st_warm_pad', name: 'Warm Analog Pad', group: 'Pads', description: 'Detuned saw cloud bed.', settings: { ...SYNTH_PRESETS.warm_pad.settings } },
  { id: 'st_analog_strings', name: 'Lush Strings', group: 'Pads', description: 'Slow cinematic shimmer pad.', settings: { ...SYNTH_PRESETS.analog_strings.settings } },
  { id: 'st_midnight_pad', name: 'Midnight Air Pad', group: 'Pads', description: 'Dark filtered R&B atmosphere.', settings: { ...SYNTH_PRESETS.warm_pad.settings, cutoff: 980, detune: 20, attack: 0.42, release: 1.35 } },
  { id: 'st_choir_swell', name: 'Airy Choir Swell', group: 'Pads', description: 'Wide harmonic breath pad.', settings: { ...SYNTH_PRESETS.analog_strings.settings, waveform: 'triangle', cutoff: 2800, detune: 22, attack: 0.48, release: 1.2 } },

  // Bass
  { id: 'st_808_sub', name: 'Clean 808 Sub', group: 'Bass', description: 'Deep round sine low end.', settings: { ...SYNTH_PRESETS.sub_bass.settings } },
  { id: 'st_drill_sub', name: 'Drill Punch 808', group: 'Bass', description: 'Tight aggressive low attack.', settings: { ...SYNTH_PRESETS.sub_bass.settings, waveform: 'triangle', cutoff: 680, resonance: 2.2, subMix: 0.78, attack: 0.005, decay: 0.34, sustain: 0.82 } },
  { id: 'st_house_bass', name: 'Deep House Bass', group: 'Bass', description: 'Bouncy filtered club bass.', settings: { ...SYNTH_PRESETS.sub_bass.settings, waveform: 'sawtooth', cutoff: 820, resonance: 2.8, attack: 0.006, decay: 0.22, sustain: 0.32, release: 0.14 } },

  // Plucks
  { id: 'st_studio_pluck', name: 'Studio Bell Pluck', group: 'Plucks', description: 'Crisp melodic mallet pluck.', settings: { ...SYNTH_PRESETS.plucked_bell.settings } },
  { id: 'st_guitar_pluck', name: 'Acoustic Pluck', group: 'Plucks', description: 'Warm nylon-style finger pluck.', settings: { ...SYNTH_PRESETS.guitar_pluck.settings } },
  { id: 'st_afro_kalimba', name: 'Afro Kalimba', group: 'Plucks', description: 'Bright woody bounce chime.', settings: { ...SYNTH_PRESETS.plucked_bell.settings, waveform: 'sine', cutoff: 5200, resonance: 1.5, attack: 0.004, decay: 0.24, sustain: 0.08, release: 0.28 } },

  // Leads
  { id: 'st_saw_lead', name: 'Analog Mono Lead', group: 'Leads', description: 'Cutting bright sawtooth lead.', settings: { ...SYNTH_PRESETS.saw_lead.settings } },
  { id: 'st_sunset_lead', name: 'Sunset Soft Lead', group: 'Leads', description: 'Smooth warm glide melody tone.', settings: { ...SYNTH_PRESETS.saw_lead.settings, waveform: 'triangle', cutoff: 2100, resonance: 1.4, detune: 14, attack: 0.03, release: 0.38 } },
];

export const MASTER_LIBRARY_PRESETS: MasterLibraryPreset[] = [
  {
    id: 'mst_universal',
    name: 'Universal Balance',
    genre: 'All Genres',
    description: 'Clean, balanced loudness with gentle analog glue.',
    settings: { eqLowGain: 0.5, eqMidGain: 0, eqMidFreq: 1200, eqHighGain: 0.9, compThreshold: -14, compRatio: 2.0, compAttack: 22, compRelease: 160, warmth: 0.12, stereoWidth: 1.06, makeupGain: 2.0, limiterCeiling: -1.0, presetName: 'Universal Balance' },
  },
  {
    id: 'mst_streaming',
    name: 'Streaming Ready',
    genre: 'Pop / Global',
    description: 'Competitive modern level aimed at -14 LUFS platforms.',
    settings: { eqLowGain: 0.8, eqMidGain: -0.3, eqMidFreq: 550, eqHighGain: 1.5, compThreshold: -16, compRatio: 2.6, compAttack: 18, compRelease: 130, warmth: 0.18, stereoWidth: 1.1, makeupGain: 3.5, limiterCeiling: -0.8, presetName: 'Streaming Ready' },
  },
  {
    id: 'mst_fire_trap',
    name: 'Fire (Trap / Rap)',
    genre: 'Hip-Hop',
    description: 'Deep sub punch, crisp high air, assertive limiting.',
    settings: { eqLowGain: 2.0, eqMidGain: -0.8, eqMidFreq: 480, eqHighGain: 2.2, compThreshold: -18, compRatio: 3.0, compAttack: 14, compRelease: 110, warmth: 0.28, stereoWidth: 1.14, makeupGain: 4.0, limiterCeiling: -0.4, presetName: 'Fire (Trap / Rap)' },
  },
  {
    id: 'mst_clarity',
    name: 'Vocal Clarity',
    genre: 'Pop / Ballad',
    description: 'Opens upper-mids and trims boxy low-mid buildup.',
    settings: { eqLowGain: 0.2, eqMidGain: -1.0, eqMidFreq: 380, eqHighGain: 2.0, compThreshold: -15, compRatio: 2.2, compAttack: 24, compRelease: 170, warmth: 0.08, stereoWidth: 1.08, makeupGain: 2.4, limiterCeiling: -1.0, presetName: 'Vocal Clarity' },
  },
  {
    id: 'mst_tape_warmth',
    name: 'Warm Tape',
    genre: 'R&B / Indie',
    description: 'Smooth analog saturation and silky rounded highs.',
    settings: { eqLowGain: 1.5, eqMidGain: 0.4, eqMidFreq: 950, eqHighGain: -0.4, compThreshold: -18, compRatio: 2.8, compAttack: 24, compRelease: 210, warmth: 0.42, stereoWidth: 1.06, makeupGain: 2.8, limiterCeiling: -1.0, presetName: 'Warm Tape' },
  },
  {
    id: 'mst_spatial',
    name: 'Spatial Wide',
    genre: 'Electronic / R&B',
    description: 'Enhanced stereo width with clean headroom and lift.',
    settings: { eqLowGain: 0.6, eqMidGain: -0.4, eqMidFreq: 650, eqHighGain: 1.8, compThreshold: -15, compRatio: 2.1, compAttack: 26, compRelease: 180, warmth: 0.14, stereoWidth: 1.32, makeupGain: 2.6, limiterCeiling: -0.8, presetName: 'Spatial Wide' },
  },
  {
    id: 'mst_club_punch',
    name: 'Club Punch',
    genre: 'House / Dance',
    description: 'Tight bus pump, wide stereo field, loud ceiling.',
    settings: { eqLowGain: 2.2, eqMidGain: -0.6, eqMidFreq: 680, eqHighGain: 1.8, compThreshold: -19, compRatio: 3.2, compAttack: 12, compRelease: 110, warmth: 0.25, stereoWidth: 1.18, makeupGain: 4.2, limiterCeiling: -0.3, presetName: 'Club Punch' },
  },
  {
    id: 'mst_rnb_silk',
    name: 'R&B Silk',
    genre: 'R&B',
    description: 'Velvety sub depth, gentle opto glue, airy sheen.',
    settings: { eqLowGain: 1.3, eqMidGain: -0.6, eqMidFreq: 520, eqHighGain: 1.4, compThreshold: -16, compRatio: 2.3, compAttack: 26, compRelease: 200, warmth: 0.26, stereoWidth: 1.12, makeupGain: 2.6, limiterCeiling: -0.9, presetName: 'R&B Silk' },
  },
  {
    id: 'mst_afro_bounce',
    name: 'Afrobeats Bounce',
    genre: 'Afrobeats',
    description: 'Warm swinging low end with crisp percussive snap.',
    settings: { eqLowGain: 1.6, eqMidGain: -0.4, eqMidFreq: 460, eqHighGain: 1.9, compThreshold: -17, compRatio: 2.6, compAttack: 20, compRelease: 135, warmth: 0.22, stereoWidth: 1.12, makeupGain: 3.4, limiterCeiling: -0.6, presetName: 'Afrobeats Bounce' },
  },
  {
    id: 'mst_lofi_vinyl',
    name: 'Lo-Fi Vinyl',
    genre: 'Lo-Fi',
    description: 'Soft dusty highs, warm glue, relaxed dynamic range.',
    settings: { eqLowGain: 1.8, eqMidGain: 0.6, eqMidFreq: 850, eqHighGain: -2.2, compThreshold: -19, compRatio: 3.0, compAttack: 28, compRelease: 230, warmth: 0.56, stereoWidth: 0.96, makeupGain: 2.2, limiterCeiling: -1.2, presetName: 'Lo-Fi Vinyl' },
  },
  {
    id: 'mst_transparent',
    name: 'Transparent',
    genre: 'Acoustic',
    description: 'Preserves full natural dynamics with minimal coloration.',
    settings: { eqLowGain: 0, eqMidGain: 0, eqMidFreq: 1200, eqHighGain: 0.4, compThreshold: -12, compRatio: 1.6, compAttack: 30, compRelease: 180, warmth: 0.05, stereoWidth: 1.0, makeupGain: 1.0, limiterCeiling: -1.0, presetName: 'Transparent' },
  },
  {
    id: 'mst_podcast',
    name: 'Podcast Broadcast',
    genre: 'Voiceover',
    description: 'Focused mono-friendly speech clarity and even loudness.',
    settings: { eqLowGain: -0.6, eqMidGain: 1.2, eqMidFreq: 1800, eqHighGain: 1.5, compThreshold: -18, compRatio: 3.6, compAttack: 10, compRelease: 120, warmth: 0.1, stereoWidth: 0.85, makeupGain: 3.6, limiterCeiling: -1.0, presetName: 'Podcast Broadcast' },
  },
  {
    id: 'mst_apple_balanced',
    name: 'Apple Balanced',
    genre: 'Streaming',
    description: 'Clean dynamic headroom aimed at -16 LUFS audiophile playback.',
    settings: { eqLowGain: 0.4, eqMidGain: -0.2, eqMidFreq: 680, eqHighGain: 1.0, compThreshold: -14, compRatio: 1.8, compAttack: 26, compRelease: 180, warmth: 0.1, stereoWidth: 1.06, makeupGain: 1.8, limiterCeiling: -1.0, presetName: 'Apple Balanced' },
  },
  {
    id: 'mst_gospel_open',
    name: 'Gospel Open Hall',
    genre: 'Gospel / Soul',
    description: 'Wide uplifting vocals, warm low weight, natural breathing dynamics.',
    settings: { eqLowGain: 1.0, eqMidGain: -0.5, eqMidFreq: 480, eqHighGain: 1.8, compThreshold: -15, compRatio: 2.1, compAttack: 26, compRelease: 195, warmth: 0.16, stereoWidth: 1.2, makeupGain: 2.6, limiterCeiling: -1.0, presetName: 'Gospel Open Hall' },
  },
  {
    id: 'mst_amapiano_deep',
    name: 'Amapiano Deep',
    genre: 'Amapiano',
    description: 'Mono-locked sub punch for log drums with airy shaker sparkle.',
    settings: { eqLowGain: 2.0, eqMidGain: -0.6, eqMidFreq: 450, eqHighGain: 2.0, compThreshold: -17, compRatio: 2.7, compAttack: 22, compRelease: 145, warmth: 0.24, stereoWidth: 1.15, subMonoEnabled: true, makeupGain: 3.4, limiterCeiling: -0.7, presetName: 'Amapiano Deep' },
  },
  {
    id: 'mst_hiphop_radio',
    name: 'Hip-Hop Radio',
    genre: 'Hip-Hop / Drill',
    description: 'Tight aggressive snap, rich sub weight, loud competitive ceiling.',
    settings: { eqLowGain: 2.1, eqMidGain: -0.7, eqMidFreq: 500, eqHighGain: 2.0, compThreshold: -18, compRatio: 3.2, compAttack: 14, compRelease: 105, warmth: 0.28, stereoWidth: 1.12, subMonoEnabled: true, multibandEnabled: true, makeupGain: 4.2, limiterCeiling: -0.4, presetName: 'Hip-Hop Radio' },
  },
];

export const DRUM_PATTERN_PRESETS: DrumPatternPresetMeta[] = [
  { id: 'trap', label: 'Trap Bounce', genre: 'Trap', swing: 0, recommendedKit: 'trap_808' },
  { id: 'drill', label: 'UK Drill', genre: 'Drill', swing: 0.04, recommendedKit: 'trap_808' },
  { id: 'house', label: 'Four-on-Floor', genre: 'House', swing: 0.06, recommendedKit: 'house_909' },
  { id: 'lofi', label: 'Dusty Lo-Fi', genre: 'Lo-Fi', swing: 0.14, recommendedKit: 'lofi_dust' },
  { id: 'boom_bap', label: 'Classic Boom Bap', genre: 'Hip-Hop', swing: 0.16, recommendedKit: 'boom_bap' },
  { id: 'pop', label: 'Modern Pop', genre: 'Pop', swing: 0, recommendedKit: 'acoustic_studio' },
  { id: 'rnb', label: 'Slow R&B Pocket', genre: 'R&B', swing: 0.12, recommendedKit: 'lofi_dust' },
  { id: 'afrobeats', label: 'Afrobeats Bounce', genre: 'Afrobeats', swing: 0.1, recommendedKit: 'acoustic_studio' },
  { id: 'amapiano', label: 'Amapiano Log', genre: 'Amapiano', swing: 0.12, recommendedKit: 'house_909' },
  { id: 'reggaeton', label: 'Dembow', genre: 'Reggaeton', swing: 0, recommendedKit: 'house_909' },
  { id: 'dnb', label: 'Drum & Bass', genre: 'DnB', swing: 0, recommendedKit: 'acoustic_studio' },
  { id: 'funk', label: 'Tight Funk', genre: 'Funk', swing: 0.1, recommendedKit: 'boom_bap' },
];

export function buildLibraryDrumPattern(
  kitId: DrumKitId,
  style: DrumPatternStyleId | 'empty'
): DrumClipData {
  const rows: DrumRow[] = DEFAULT_DRUM_ROWS_META.map((m) => ({
    id: m.id,
    name: m.name,
    shortName: m.shortName,
    muted: false,
    gain: m.id === 'chh' || m.id === 'ohh' ? 0.85 : 1.0,
    pitch: 0,
    steps: Array.from({ length: 16 }, () => ({ active: false, velocity: 0.82 })),
  }));

  const hit = (rowIdx: number, steps: number[], vel = 0.88) => {
    steps.forEach((s) => {
      if (rows[rowIdx]?.steps[s]) {
        rows[rowIdx].steps[s] = { active: true, velocity: vel };
      }
    });
  };

  let swing = 0;
  switch (style) {
    case 'trap':
      hit(0, [0, 7, 10], 0.96);
      hit(1, [4, 12], 0.86);
      hit(2, [4, 12], 0.62);
      hit(3, [0, 2, 4, 6, 8, 9, 10, 12, 14, 15], 0.66);
      hit(4, [14], 0.55);
      break;
    case 'drill':
      hit(0, [0, 3, 10, 14], 0.96);
      hit(1, [6, 12], 0.88);
      hit(2, [6], 0.6);
      hit(3, [0, 3, 6, 8, 10, 12, 14, 15], 0.68);
      hit(5, [9, 15], 0.52);
      swing = 0.04;
      break;
    case 'house':
      hit(0, [0, 4, 8, 12], 0.96);
      hit(2, [4, 12], 0.86);
      hit(3, [3, 7, 11, 15], 0.48);
      hit(4, [2, 6, 10, 14], 0.72);
      hit(5, [6, 13], 0.5);
      swing = 0.06;
      break;
    case 'lofi':
      hit(0, [0, 6, 10], 0.88);
      hit(1, [4, 12], 0.8);
      hit(3, [0, 2, 4, 6, 8, 10, 12, 14], 0.56);
      hit(5, [3, 15], 0.48);
      swing = 0.14;
      break;
    case 'boom_bap':
      hit(0, [0, 7, 10], 0.94);
      hit(1, [4, 12], 0.92);
      hit(3, [0, 2, 4, 6, 8, 10, 12, 14], 0.64);
      hit(4, [6], 0.58);
      hit(5, [15], 0.5);
      swing = 0.16;
      break;
    case 'pop':
      hit(0, [0, 6, 8, 14], 0.92);
      hit(1, [4, 12], 0.84);
      hit(2, [4, 12], 0.45);
      hit(3, [0, 2, 4, 6, 8, 10, 12, 14], 0.6);
      hit(4, [14], 0.5);
      break;
    case 'rnb':
      hit(0, [0, 3, 10], 0.9);
      hit(1, [4, 12], 0.78);
      hit(2, [12], 0.55);
      hit(3, [0, 2, 4, 6, 8, 10, 12, 14], 0.5);
      hit(5, [7, 15], 0.44);
      swing = 0.12;
      break;
    case 'afrobeats':
      hit(0, [0, 6, 8, 14], 0.92);
      hit(1, [3, 6, 11, 14], 0.56);
      hit(2, [12], 0.64);
      hit(3, [0, 2, 4, 6, 8, 10, 12, 14], 0.58);
      hit(5, [3, 6, 10, 13], 0.76);
      swing = 0.1;
      break;
    case 'amapiano':
      hit(0, [0, 4, 8, 12], 0.86);
      hit(3, [0, 2, 4, 6, 8, 10, 12, 14], 0.46);
      hit(4, [2, 10], 0.52);
      hit(5, [3, 6, 9, 12, 14], 0.74);
      swing = 0.12;
      break;
    case 'reggaeton':
      hit(0, [0, 4, 8, 12], 0.96);
      hit(1, [3, 6, 11, 14], 0.84);
      hit(2, [3, 11], 0.62);
      hit(3, [0, 2, 4, 6, 8, 10, 12, 14], 0.54);
      break;
    case 'dnb':
      hit(0, [0, 10], 0.96);
      hit(1, [4, 12], 0.9);
      hit(3, [0, 2, 4, 6, 8, 10, 12, 14], 0.72);
      hit(4, [6, 14], 0.6);
      hit(5, [7, 9, 15], 0.5);
      break;
    case 'funk':
      hit(0, [0, 6, 10, 15], 0.92);
      hit(1, [4, 12], 0.86);
      hit(3, [0, 2, 3, 4, 6, 8, 10, 11, 12, 14], 0.62);
      hit(4, [14], 0.56);
      hit(5, [7, 9], 0.52);
      swing = 0.1;
      break;
    case 'empty':
      break;
  }

  return {
    kitId,
    stepCount: 16,
    swing,
    rows,
  };
}
