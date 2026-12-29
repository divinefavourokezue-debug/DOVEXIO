import {
  AutoPitchEffectId,
  EnhancedFxPreset,
  FxSlot,
  MasteringProfileDef,
} from '../types/fx';
import { TrackComp, TrackEQ, TrackInsertFx, VocalChainSettings } from '../types/studio';
import { createDefaultAutoPitchSettings } from './autoPitchCatalog';
import { createFxSlot } from './fxCatalog';

// ======================== 8 MASTERING PROFILES ========================
export const MASTERING_PROFILES: MasteringProfileDef[] = [
  {
    id: 'universal',
    name: 'Universal',
    tagline: 'Balanced Streaming Ready',
    description: 'Clean tonal balance, gentle glue compression, and safe true-peak limiting for every genre.',
    accent: '#3B82F6',
    targetLufs: -14,
    settings: {
      inputGainDb: 0,
      eqLowGain: 0.6,
      eqMidGain: -0.2,
      eqMidFreq: 700,
      eqHighGain: 1.0,
      compThreshold: -15,
      compRatio: 2.2,
      compAttack: 22,
      compRelease: 150,
      warmth: 0.14,
      stereoWidth: 1.08,
      subMonoEnabled: true,
      multibandEnabled: false,
      makeupGain: 2.4,
      limiterCeiling: -1.0,
    },
  },
  {
    id: 'fire',
    name: 'Fire',
    tagline: 'Bold Bass & Loud Impact',
    description: 'Aggressive low-end punch, forward harmonic drive, and loud club-ready limiting.',
    accent: '#EF4444',
    targetLufs: -9,
    settings: {
      inputGainDb: 1.5,
      eqLowGain: 2.4,
      eqMidGain: -0.6,
      eqMidFreq: 520,
      eqHighGain: 1.8,
      compThreshold: -19,
      compRatio: 3.4,
      compAttack: 12,
      compRelease: 105,
      warmth: 0.34,
      stereoWidth: 1.14,
      subMonoEnabled: true,
      multibandEnabled: true,
      makeupGain: 4.5,
      limiterCeiling: -0.3,
    },
  },
  {
    id: 'clarity',
    name: 'Clarity',
    tagline: 'Open Air & Vocal Focus',
    description: 'De-mudded low-mids, crisp high-frequency sparkle, and transparent peak control.',
    accent: '#06B6D4',
    targetLufs: -13,
    settings: {
      inputGainDb: 0,
      eqLowGain: -0.4,
      eqMidGain: -0.8,
      eqMidFreq: 380,
      eqHighGain: 2.4,
      compThreshold: -14,
      compRatio: 2.0,
      compAttack: 18,
      compRelease: 140,
      warmth: 0.08,
      stereoWidth: 1.16,
      subMonoEnabled: true,
      multibandEnabled: true,
      makeupGain: 2.6,
      limiterCeiling: -0.9,
    },
  },
  {
    id: 'tape',
    name: 'Tape',
    tagline: 'Warm Analog Magnetic',
    description: 'Silky rolled highs, creamy harmonic tape saturation, and cohesive slow bus glue.',
    accent: '#F59E0B',
    targetLufs: -13.5,
    settings: {
      inputGainDb: 1.0,
      eqLowGain: 1.6,
      eqMidGain: 0.5,
      eqMidFreq: 950,
      eqHighGain: -0.8,
      compThreshold: -18,
      compRatio: 2.6,
      compAttack: 26,
      compRelease: 210,
      warmth: 0.48,
      stereoWidth: 1.04,
      subMonoEnabled: true,
      multibandEnabled: false,
      makeupGain: 2.8,
      limiterCeiling: -1.0,
    },
  },
  {
    id: 'natural',
    name: 'Natural',
    tagline: 'Dynamic & Transparent',
    description: 'Minimal coloration preserving wide acoustic dynamics, breath, and transient depth.',
    accent: '#10B981',
    targetLufs: -16,
    settings: {
      inputGainDb: 0,
      eqLowGain: 0.2,
      eqMidGain: 0,
      eqMidFreq: 1200,
      eqHighGain: 0.4,
      compThreshold: -12,
      compRatio: 1.4,
      compAttack: 32,
      compRelease: 200,
      warmth: 0.04,
      stereoWidth: 1.0,
      subMonoEnabled: false,
      multibandEnabled: false,
      makeupGain: 0.8,
      limiterCeiling: -1.2,
    },
  },
  {
    id: 'cinematic',
    name: 'Cinematic',
    tagline: 'Deep Lows & Wide Drama',
    description: 'Sculpted sub weight, lush stereo panorama, and dramatic orchestral dynamic contour.',
    accent: '#8B5CF6',
    targetLufs: -14,
    settings: {
      inputGainDb: 0.5,
      eqLowGain: 1.8,
      eqMidGain: -0.5,
      eqMidFreq: 450,
      eqHighGain: 1.6,
      compThreshold: -16,
      compRatio: 2.4,
      compAttack: 28,
      compRelease: 240,
      warmth: 0.22,
      stereoWidth: 1.28,
      subMonoEnabled: true,
      multibandEnabled: true,
      makeupGain: 2.5,
      limiterCeiling: -1.0,
    },
  },
  {
    id: 'spatial',
    name: 'Spatial',
    tagline: '3D Wide Soundstage',
    description: 'Expansive Mid/Side width with mono-locked sub bass and airy upper dimension.',
    accent: '#60A5FA',
    targetLufs: -13.5,
    settings: {
      inputGainDb: 0,
      eqLowGain: 0.4,
      eqMidGain: -0.4,
      eqMidFreq: 620,
      eqHighGain: 2.0,
      compThreshold: -15,
      compRatio: 2.1,
      compAttack: 20,
      compRelease: 165,
      warmth: 0.12,
      stereoWidth: 1.36,
      subMonoEnabled: true,
      multibandEnabled: true,
      makeupGain: 2.2,
      limiterCeiling: -0.8,
    },
  },
  {
    id: 'punch',
    name: 'Punch',
    tagline: 'Tight Transient Snap',
    description: 'Focused kick/snare snap, controlled low-mid resonance, and energetic forward loudness.',
    accent: '#FB7185',
    targetLufs: -11,
    settings: {
      inputGainDb: 1.0,
      eqLowGain: 1.5,
      eqMidGain: 0.8,
      eqMidFreq: 2100,
      eqHighGain: 1.4,
      compThreshold: -17,
      compRatio: 3.0,
      compAttack: 34,
      compRelease: 95,
      warmth: 0.2,
      stereoWidth: 1.1,
      subMonoEnabled: true,
      multibandEnabled: true,
      makeupGain: 3.6,
      limiterCeiling: -0.6,
    },
  },
  {
    id: 'afro_bounce',
    name: 'Afro Bounce',
    tagline: 'Groove, Sub & Shimmer',
    description: 'Swinging low-end warmth, crisp shakers & percussion air, and punchy modern loudness for Afrobeats and Amapiano.',
    accent: '#F97316',
    targetLufs: -11,
    settings: {
      inputGainDb: 0.6,
      eqLowGain: 1.8,
      eqMidGain: -0.5,
      eqMidFreq: 480,
      eqHighGain: 2.0,
      compThreshold: -17,
      compRatio: 2.6,
      compAttack: 22,
      compRelease: 130,
      warmth: 0.24,
      stereoWidth: 1.14,
      subMonoEnabled: true,
      multibandEnabled: true,
      makeupGain: 3.4,
      limiterCeiling: -0.7,
    },
  },
  {
    id: 'podcast_voice',
    name: 'Voice & Podcast',
    tagline: 'Speech Clarity & Even Level',
    description: 'Clean mono-safe speech focus, de-boomed lows, gentle leveling, and broadcast-compliant loudness.',
    accent: '#A855F7',
    targetLufs: -16,
    settings: {
      inputGainDb: 0,
      eqLowGain: -0.8,
      eqMidGain: 1.2,
      eqMidFreq: 2100,
      eqHighGain: 1.6,
      compThreshold: -18,
      compRatio: 3.4,
      compAttack: 10,
      compRelease: 120,
      warmth: 0.08,
      stereoWidth: 0.9,
      subMonoEnabled: true,
      multibandEnabled: false,
      makeupGain: 3.0,
      limiterCeiling: -1.0,
    },
  },
];

// ======================== HELPER BUILDERS ========================
function makeSlug(name: string, index: number): string {
  const clean = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 28);
  return `fxp_${clean || 'preset'}_${index}`;
}

interface PresetBlueprint {
  name: string;
  category: EnhancedFxPreset['category'];
  genre: string;
  description: string;
  tags?: string[];
  eq: Partial<TrackEQ>;
  comp: Partial<TrackComp>;
  fx?: Partial<TrackInsertFx>;
  reverbSend?: number;
  delaySend?: number;
  fxMix?: number;
  chain: FxSlot[];
  autoPitchId?: AutoPitchEffectId;
  vocalDrive?: number;
  deEssGain?: number;
  doubler?: number;
}

function buildPreset(bp: PresetBlueprint, index: number): EnhancedFxPreset {
  const hasChainEq = bp.chain.some(
    (s) =>
      s.enabled &&
      (s.effectId === 'visual_eq' ||
        s.effectId === 'eq3_m' ||
        s.effectId === 'graphic_eq' ||
        s.effectId === 'ok_brighter')
  );
  const hasChainComp = bp.chain.some(
    (s) =>
      s.enabled &&
      (s.effectId === 'compressor' ||
        s.effectId === 'digi_comp' ||
        s.effectId === 'teclab_ba2a' ||
        s.effectId === 'fbk_compressor' ||
        s.effectId === 'multiband_comp' ||
        s.effectId === 'ok_leveller')
  );
  const hasChainReverb = bp.chain.some(
    (s) =>
      s.enabled &&
      (s.effectId === 'vocal_verb' ||
        s.effectId === 'studio_reverb' ||
        s.effectId === 'space_maker' ||
        s.effectId === 'shimmer' ||
        s.effectId === 'spring_reverb' ||
        s.effectId === 'ok_room')
  );
  const hasChainDelay = bp.chain.some(
    (s) =>
      s.enabled &&
      (s.effectId === 'd_delay' ||
        s.effectId === 'd_delay_pro' ||
        s.effectId === 'filter_echo' ||
        s.effectId === 'delay')
  );
  const hasChainSat = bp.chain.some(
    (s) =>
      s.enabled &&
      (s.effectId === 'tape_simulator' ||
        s.effectId === 'bl_driver' ||
        s.effectId === 'valve_screamer' ||
        s.effectId === 'exciter')
  );
  const hasChainChorus = bp.chain.some(
    (s) =>
      s.enabled &&
      (s.effectId === 'dimension_b' ||
        s.effectId === 'st_chorus' ||
        s.effectId === 'stereo_spreader')
  );

  // When an FX rack slot already provides sculpted EQ, keep pre-rack track.eq as a clean
  // mud-carving prep curve (preserving intentional telephone/dark cuts when highGain < 0).
  const rawHigh = bp.eq.highGain ?? 1.8;
  const rawMid = bp.eq.midGain ?? 0;
  const eq: TrackEQ = {
    highPassFreq: bp.eq.highPassFreq ?? 95,
    lowGain: hasChainEq
      ? Math.max(-2.5, Math.min(1.0, (bp.eq.lowGain ?? 0) * 0.45))
      : Math.max(-4.5, Math.min(2.5, bp.eq.lowGain ?? 0)),
    midFreq: hasChainEq && rawMid >= 0 ? 380 : bp.eq.midFreq ?? 2200,
    midGain: hasChainEq
      ? rawMid < 0
        ? Math.max(-2.4, rawMid * 0.7)
        : bp.category === 'vocals'
          ? -1.4
          : Math.min(1.2, rawMid * 0.35)
      : Math.max(-3.0, Math.min(3.5, rawMid)),
    highGain: hasChainEq
      ? rawHigh < 0
        ? Math.max(-5.5, rawHigh * 0.85)
        : Math.min(0.8, rawHigh * 0.22)
      : Math.min(2.8, rawHigh),
  };

  // Prevent double-slamming transients when the FX chain already includes compression
  const rawThresh = bp.comp.threshold ?? -20;
  const rawRatio = bp.comp.ratio ?? 3.8;
  const comp: TrackComp = {
    enabled: bp.comp.enabled ?? true,
    threshold: hasChainComp ? Math.max(-16, rawThresh + 5) : Math.max(-22, rawThresh),
    ratio: hasChainComp ? Math.max(1.6, Math.min(2.2, rawRatio * 0.48)) : Math.min(4.6, rawRatio),
    attack: hasChainComp ? Math.max(0.015, bp.comp.attack ?? 0.015) : bp.comp.attack ?? 0.01,
    release: bp.comp.release ?? 0.15,
  };

  const fx: TrackInsertFx = {
    saturation: hasChainSat ? Math.min(0.08, (bp.fx?.saturation ?? 0.1) * 0.3) : Math.min(0.45, bp.fx?.saturation ?? 0.1),
    chorus: hasChainChorus ? Math.min(0.08, (bp.fx?.chorus ?? 0.08) * 0.35) : Math.min(0.42, bp.fx?.chorus ?? 0.06),
    lofiTone: bp.fx?.lofiTone ?? 0,
  };

  const reverbSend = hasChainReverb
    ? Math.min(0.14, (bp.reverbSend ?? 0.18) * 0.32)
    : Math.min(0.38, bp.reverbSend ?? 0.18);
  const delaySend = hasChainDelay
    ? Math.min(0.12, (bp.delaySend ?? 0.12) * 0.35)
    : Math.min(0.32, bp.delaySend ?? 0.12);

  const vocal: VocalChainSettings | undefined =
    bp.category === 'vocals' || bp.autoPitchId
      ? {
          presetId: 'studio_warm',
          drive: bp.vocalDrive ?? fx.saturation,
          pitchCorrectEnabled: Boolean(bp.autoPitchId),
          retuneSpeed: bp.autoPitchId ? createDefaultAutoPitchSettings(bp.autoPitchId).retuneSpeed : 0.35,
          humanize: 0.24,
          pitchMix: bp.autoPitchId ? createDefaultAutoPitchSettings(bp.autoPitchId).wetDry : 0.85,
          doubler: hasChainChorus ? 0 : (bp.doubler ?? fx.chorus),
          deEssFreq: 6800,
          deEssGain: bp.deEssGain ?? -2.8,
          autoPitch: bp.autoPitchId ? createDefaultAutoPitchSettings(bp.autoPitchId) : undefined,
        }
      : undefined;

  return {
    id: makeSlug(bp.name, index),
    name: bp.name,
    category: bp.category,
    genre: bp.genre,
    description: bp.description,
    tags: bp.tags ?? [bp.genre.toLowerCase(), bp.category],
    eq,
    comp,
    fx,
    reverbSend,
    delaySend,
    fxMix: bp.fxMix ?? 1,
    fxChain: bp.chain,
    vocal,
    isCommunityInspired: true,
  };
}

// All 58 UNIQUE requested preset names (note: "Choir Libs" appeared twice in the spec, deduplicated cleanly).
// Each profile is an independently designed functional signal chain.
const BLUEPRINTS: PresetBlueprint[] = [
  {
    name: 'Studio Vocals',
    category: 'vocals',
    genre: 'Studio',
    description: 'Clean broadcast vocal chain with subtractive EQ, opto levelling, and silk air.',
    eq: { highPassFreq: 95, lowGain: 0.5, midFreq: 420, midGain: -1.5, highGain: 2.8 },
    comp: { threshold: -20, ratio: 3.4, attack: 0.012, release: 0.16 },
    reverbSend: 0.18,
    delaySend: 0.08,
    autoPitchId: 'natural',
    chain: [
      createFxSlot('noise_gate', { threshold: -44, release: 150 }),
      createFxSlot('visual_eq', { hpf: 95, lowGain: 0.5, lowMidFreq: 400, lowMidGain: -1.8, highMidFreq: 3200, highMidGain: 1.4, highGain: 2.6 }),
      createFxSlot('teclab_ba2a', { peakReduction: 0.48, gain: 3.2, saturation: 0.18 }),
      createFxSlot('deesser', { frequency: 6800, reduction: -4.2 }),
      createFxSlot('vocal_verb', { decay: 1.7, preDelay: 24, mix: 0.18 }),
    ],
  },
  {
    name: 'Crispy Lead Vocals',
    category: 'vocals',
    genre: 'Pop',
    description: 'Razor-sharp bright top end, tight compression, and forward exciter sheen.',
    eq: { highPassFreq: 115, lowGain: -1.5, midFreq: 3100, midGain: 2.2, highGain: 4.5 },
    comp: { threshold: -22, ratio: 4.5, attack: 0.006, release: 0.11 },
    reverbSend: 0.22,
    delaySend: 0.14,
    autoPitchId: 'classic',
    chain: [
      createFxSlot('visual_eq', { hpf: 110, lowGain: -0.6, lowMidGain: -1.8, highMidFreq: 3200, highMidGain: 1.5, highGain: 2.8 }),
      createFxSlot('digi_comp', { threshold: -21, ratio: 4.2, attack: 5, release: 105, gain: 3.2 }),
      createFxSlot('exciter', { frequency: 4200, drive: 0.34, mix: 0.28 }),
      createFxSlot('deesser', { frequency: 6900, reduction: -4.2 }),
      createFxSlot('vocal_verb', { decay: 1.9, preDelay: 28, mix: 0.2 }),
    ],
  },
  {
    name: 'R&B Vocals22',
    category: 'vocals',
    genre: 'R&B',
    description: 'Velvet R&B vocal pocket with smooth tube leveling, chorus width, and silky hall.',
    eq: { highPassFreq: 90, lowGain: 1.2, midFreq: 420, midGain: -1.4, highGain: 2.8 },
    comp: { threshold: -20, ratio: 3.4, attack: 0.015, release: 0.2 },
    fx: { saturation: 0.14, chorus: 0.22 },
    reverbSend: 0.3,
    delaySend: 0.18,
    autoPitchId: 'yummy',
    chain: [
      createFxSlot('eq3_m', { lowGain: 0.8, midFreq: 420, midGain: -1.4, highGain: 2.6 }),
      createFxSlot('teclab_ba2a', { peakReduction: 0.5, gain: 3.2, saturation: 0.18 }),
      createFxSlot('dimension_b', { depth: 0.42, rate: 0.38, mix: 0.24 }),
      createFxSlot('vocal_verb', { decay: 2.5, preDelay: 34, mix: 0.28 }),
      createFxSlot('d_delay', { timeMs: 280, timeRMs: 420, feedback: 0.3, mix: 0.16 }),
    ],
  },
  {
    name: 'Full Drip',
    category: 'vocals',
    genre: 'Trap',
    description: 'Wet melodic trap vocal bathed in stereo shimmer, ping-pong echo, and tight tune.',
    eq: { highPassFreq: 115, lowGain: -0.8, midFreq: 420, midGain: -1.6, highGain: 2.8 },
    comp: { threshold: -22, ratio: 4.5, attack: 0.006, release: 0.11 },
    fx: { saturation: 0.16, chorus: 0.22 },
    reverbSend: 0.32,
    delaySend: 0.24,
    autoPitchId: 'modern_rap',
    chain: [
      createFxSlot('visual_eq', { hpf: 115, lowMidGain: -2.0, highMidFreq: 2800, highMidGain: 1.6, highGain: 2.8 }),
      createFxSlot('digi_comp', { threshold: -22, ratio: 4.6, attack: 5, release: 95, gain: 3.4 }),
      createFxSlot('st_chorus', { rate: 0.65, depth: 0.38, mix: 0.22 }),
      createFxSlot('d_delay_pro', { timeMs: 240, timeRMs: 360, feedback: 0.38, damping: 4200, mix: 0.24 }),
      createFxSlot('shimmer', { decay: 3.2, shimmer: 0.48, mix: 0.26 }),
    ],
  },
  {
    name: 'Post Tone',
    category: 'vocals',
    genre: 'Alt Pop',
    description: 'Warm raspy melodic vibrato tone with valve grit and wide stadium reverb.',
    eq: { highPassFreq: 105, lowGain: 0.8, midFreq: 1900, midGain: 2.0, highGain: 2.4 },
    comp: { threshold: -23, ratio: 4.6, attack: 0.008, release: 0.13 },
    fx: { saturation: 0.3, chorus: 0.22 },
    reverbSend: 0.38,
    delaySend: 0.22,
    autoPitchId: 'ocean',
    chain: [
      createFxSlot('valve_screamer', { drive: 0.32, tone: 4200, midPush: 2.5, mix: 0.38 }),
      createFxSlot('compressor', { threshold: -22, ratio: 4.5, attack: 8, release: 130, gain: 3 }),
      createFxSlot('vibetoo', { rate: 4.1, depth: 0.32, mix: 0.28 }),
      createFxSlot('space_maker', { size: 0.82, decay: 3.6, mix: 0.34 }),
    ],
  },
  {
    name: 'Distorted Rock Vocal',
    category: 'vocals',
    genre: 'Rock',
    description: 'Overdriven punk/rock vocal with screaming mids, tight slam comp, and short slap.',
    eq: { highPassFreq: 140, lowGain: -2.0, midFreq: 1650, midGain: 3.5, highGain: 2.8 },
    comp: { threshold: -25, ratio: 6.5, attack: 0.004, release: 0.09 },
    fx: { saturation: 0.58 },
    reverbSend: 0.14,
    delaySend: 0.16,
    chain: [
      createFxSlot('bl_driver', { drive: 0.62, tone: 4600, gain: -1.5, mix: 0.72 }),
      createFxSlot('eq3_m', { lowGain: -2.0, midFreq: 1600, midGain: 3.5, highGain: 2.5 }),
      createFxSlot('fbk_compressor', { threshold: -24, ratio: 6.0, attack: 6, release: 100, saturation: 0.4, gain: 4 }),
      createFxSlot('spring_reverb', { decay: 1.2, mix: 0.18 }),
    ],
  },
  {
    name: 'Crunchy Backround Vocal',
    category: 'vocals',
    genre: 'Alternative',
    description: 'Lo-fi gritty backing vocal tucked behind the lead with warm overdrive and width.',
    eq: { highPassFreq: 240, lowGain: -3.0, midFreq: 1450, midGain: 2.5, highGain: -1.5 },
    comp: { threshold: -22, ratio: 5.0, attack: 0.007, release: 0.11 },
    fx: { saturation: 0.44, chorus: 0.35, lofiTone: 0.32 },
    reverbSend: 0.3,
    delaySend: 0.18,
    chain: [
      createFxSlot('multi_filter', { mode: 2, frequency: 1800, resonance: 1.3, drive: 0.35, mix: 0.58 }),
      createFxSlot('bitcrusher', { bits: 8, tone: 5400, drive: 0.25, mix: 0.38 }),
      createFxSlot('stereo_spreader', { width: 0.8, spreadMs: 14, mix: 0.75 }),
      createFxSlot('studio_reverb', { decay: 2.1, mix: 0.28 }),
    ],
  },
  {
    name: 'Crunchy Backround Vocals',
    category: 'vocals',
    genre: 'Alternative',
    description: 'Stacked crunchy harmony bus with tube saturation, wide dimension, and air cut.',
    eq: { highPassFreq: 260, lowGain: -3.5, midFreq: 1700, midGain: 2.8, highGain: -1.0 },
    comp: { threshold: -23, ratio: 5.5, attack: 0.006, release: 0.1 },
    fx: { saturation: 0.48, chorus: 0.46, lofiTone: 0.28 },
    reverbSend: 0.34,
    delaySend: 0.2,
    chain: [
      createFxSlot('valve_screamer', { drive: 0.48, tone: 3600, midPush: 3.0, mix: 0.52 }),
      createFxSlot('dimension_b', { depth: 0.75, rate: 0.5, mix: 0.52 }),
      createFxSlot('compressor', { threshold: -22, ratio: 5.0, gain: 2.5 }),
      createFxSlot('space_maker', { size: 0.75, decay: 2.8, mix: 0.32 }),
    ],
  },
  {
    name: 'Perfect High Pitch Bkz',
    category: 'vocals',
    genre: 'Pop / Rap',
    description: 'Airy high-pitched backing stack with bright exciter, shimmer, and wide Haas spread.',
    eq: { highPassFreq: 280, lowGain: -4.0, midFreq: 3400, midGain: 2.0, highGain: 5.0 },
    comp: { threshold: -21, ratio: 4.2, attack: 0.008, release: 0.12 },
    fx: { chorus: 0.42 },
    reverbSend: 0.42,
    delaySend: 0.25,
    autoPitchId: 'chip',
    chain: [
      createFxSlot('visual_eq', { hpf: 290, lowGain: -4.0, highMidFreq: 3600, highMidGain: 2.5, highGain: 5.0 }),
      createFxSlot('exciter', { frequency: 3800, drive: 0.5, mix: 0.45 }),
      createFxSlot('stereo_spreader', { width: 0.9, spreadMs: 16, mix: 0.85 }),
      createFxSlot('shimmer', { decay: 3.9, shimmer: 0.68, mix: 0.38 }),
    ],
  },
  {
    name: 'Vocal Ping Pong Delay',
    category: 'vocals',
    genre: 'Delay FX',
    description: 'Clean lead vocal flying left-to-right on tempo ping-pong stereo echoes.',
    eq: { highPassFreq: 110, lowGain: 0, midFreq: 2400, midGain: 1.5, highGain: 3.0 },
    comp: { threshold: -20, ratio: 3.8, attack: 0.01, release: 0.14 },
    reverbSend: 0.24,
    delaySend: 0.42,
    chain: [
      createFxSlot('eq3_m', { lowGain: -0.5, midFreq: 2400, midGain: 1.5, highGain: 2.8 }),
      createFxSlot('compressor', { threshold: -20, ratio: 3.8, gain: 2.5 }),
      createFxSlot('d_delay_pro', { timeMs: 250, timeRMs: 500, feedback: 0.48, damping: 4800, width: 1, mix: 0.38 }),
      createFxSlot('vocal_verb', { decay: 2.0, preDelay: 25, mix: 0.2 }),
    ],
  },
  {
    name: 'Main Vocals',
    category: 'vocals',
    genre: 'Modern',
    description: 'All-purpose punchy main vocal chain that locks straight into any beat.',
    eq: { highPassFreq: 105, lowGain: -0.5, midFreq: 2400, midGain: 1.8, highGain: 3.4 },
    comp: { threshold: -21, ratio: 4.0, attack: 0.008, release: 0.13 },
    reverbSend: 0.2,
    delaySend: 0.14,
    autoPitchId: 'classic',
    chain: [
      createFxSlot('noise_gate', { threshold: -42, release: 130 }),
      createFxSlot('visual_eq', { hpf: 105, lowMidGain: -1.8, highMidFreq: 2600, highMidGain: 2.0, highGain: 3.2 }),
      createFxSlot('compressor', { threshold: -21, ratio: 4.2, attack: 8, release: 130, gain: 3.0 }),
      createFxSlot('deesser', { frequency: 6900, reduction: -4.5 }),
      createFxSlot('vocal_verb', { decay: 1.8, preDelay: 28, mix: 0.18 }),
    ],
  },
  {
    name: 'Main voc (1)',
    category: 'vocals',
    genre: 'Rap / Melodic',
    description: 'Bright compressed lead take with gentle tube saturation and short room slap.',
    eq: { highPassFreq: 115, lowGain: -1.0, midFreq: 2900, midGain: 2.2, highGain: 3.8 },
    comp: { threshold: -23, ratio: 4.8, attack: 0.005, release: 0.1 },
    fx: { saturation: 0.2 },
    reverbSend: 0.18,
    delaySend: 0.12,
    autoPitchId: 'modern_rap',
    chain: [
      createFxSlot('graphic_eq', { b63: -4, b160: -1.5, b400: -2, b1k: 0.5, b2k5: 2.2, b6k3: 3.2, b16k: 3.5 }),
      createFxSlot('fbk_compressor', { threshold: -22, ratio: 4.5, attack: 7, release: 105, saturation: 0.22, gain: 3.5 }),
      createFxSlot('deesser', { frequency: 7100, reduction: -4.8 }),
      createFxSlot('ok_room', { amount: 0.3 }),
    ],
  },
  {
    name: 'Phone Mic',
    category: 'vocals',
    genre: 'Lo-Fi',
    description: 'Authentic tight bandpass phone-receiver vocal effect with warm crunch.',
    eq: { highPassFreq: 300, lowGain: -6, midFreq: 1600, midGain: 4.5, highGain: -6 },
    comp: { threshold: -24, ratio: 6.0, attack: 0.004, release: 0.08 },
    fx: { saturation: 0.38, lofiTone: 0.58 },
    reverbSend: 0.08,
    delaySend: 0.14,
    autoPitchId: 'telephone',
    chain: [
      createFxSlot('multi_filter', { mode: 2, frequency: 1450, resonance: 1.8, drive: 0.38, mix: 0.96 }),
      createFxSlot('bl_driver', { drive: 0.42, tone: 3200, mix: 0.48 }),
      createFxSlot('digi_comp', { threshold: -22, ratio: 6, attack: 4, release: 80, gain: 3.5 }),
    ],
  },
  {
    name: 'Phone libs',
    category: 'vocals',
    genre: 'Trap Adlibs',
    description: 'Filtered telephone adlib chain with bouncing dub echo and stereo spread.',
    eq: { highPassFreq: 320, lowGain: -6, midFreq: 1750, midGain: 4.0, highGain: -5 },
    comp: { threshold: -22, ratio: 5.5, attack: 0.005, release: 0.09 },
    fx: { saturation: 0.32, lofiTone: 0.5 },
    reverbSend: 0.24,
    delaySend: 0.38,
    autoPitchId: 'telephone',
    chain: [
      createFxSlot('multi_filter', { mode: 2, frequency: 1650, resonance: 2.0, drive: 0.32, mix: 0.94 }),
      createFxSlot('filter_echo', { timeMs: 320, feedback: 0.5, frequency: 1500, resonance: 2.5, mix: 0.42 }),
      createFxSlot('stereo_spreader', { width: 0.78, spreadMs: 13, mix: 0.75 }),
    ],
  },
  {
    name: 'Choir Libs',
    category: 'vocals',
    genre: 'Gospel / Epic',
    description: 'Massive shimmering adlib choir hall with wide modulation and lush decay.',
    eq: { highPassFreq: 160, lowGain: -1.5, midFreq: 2200, midGain: 1.0, highGain: 3.6 },
    comp: { threshold: -20, ratio: 3.5, attack: 0.015, release: 0.18 },
    fx: { chorus: 0.5 },
    reverbSend: 0.58,
    delaySend: 0.28,
    autoPitchId: 'big_harmony',
    chain: [
      createFxSlot('dimension_b', { depth: 0.72, rate: 0.45, mix: 0.54 }),
      createFxSlot('stereo_spreader', { width: 0.95, spreadMs: 18, mix: 0.88 }),
      createFxSlot('shimmer', { decay: 4.8, shimmer: 0.72, mix: 0.48 }),
      createFxSlot('space_maker', { size: 0.9, decay: 4.2, mix: 0.38 }),
    ],
  },
  {
    name: 'Afrobeat mix',
    category: 'vocals',
    genre: 'Afrobeats',
    description: 'Warm, glossy Afro-fusion lead with smooth pocket leveling and tropical slap echo.',
    eq: { highPassFreq: 95, lowGain: 0.8, midFreq: 2600, midGain: 1.6, highGain: 3.2 },
    comp: { threshold: -20, ratio: 3.6, attack: 0.01, release: 0.15 },
    fx: { saturation: 0.16, chorus: 0.2 },
    reverbSend: 0.28,
    delaySend: 0.24,
    autoPitchId: 'duet',
    chain: [
      createFxSlot('visual_eq', { hpf: 95, lowGain: 0.6, lowMidGain: -1.2, highMidFreq: 2600, highMidGain: 1.6, highGain: 3.4 }),
      createFxSlot('teclab_ba2a', { peakReduction: 0.46, gain: 3.0, saturation: 0.18 }),
      createFxSlot('st_chorus', { rate: 0.62, depth: 0.32, mix: 0.2 }),
      createFxSlot('d_delay', { timeMs: 260, timeRMs: 390, feedback: 0.34, mix: 0.22 }),
      createFxSlot('vocal_verb', { decay: 2.2, preDelay: 30, mix: 0.24 }),
    ],
  },
  {
    name: 'Afrobeats Backgroud Vocals',
    category: 'vocals',
    genre: 'Afrobeats',
    description: 'Silky wide Afro harmony bed sitting effortlessly around the center lead.',
    eq: { highPassFreq: 190, lowGain: -2.2, midFreq: 2100, midGain: 0.8, highGain: 2.8 },
    comp: { threshold: -21, ratio: 4.0, attack: 0.012, release: 0.16 },
    fx: { chorus: 0.44 },
    reverbSend: 0.42,
    delaySend: 0.26,
    autoPitchId: 'third',
    chain: [
      createFxSlot('eq3_m', { lowGain: -2.4, midFreq: 2000, midGain: 0.8, highGain: 2.6 }),
      createFxSlot('dimension_b', { depth: 0.64, rate: 0.48, mix: 0.46 }),
      createFxSlot('stereo_spreader', { width: 0.86, spreadMs: 15, mix: 0.8 }),
      createFxSlot('vocal_verb', { decay: 3.1, preDelay: 40, mix: 0.36 }),
    ],
  },
  {
    name: 'Jace Adlibs Muffled',
    category: 'vocals',
    genre: 'Pluggnb',
    description: 'Dark muffled pluggnb adlibs floating inside a hazy filtered echo chamber.',
    eq: { highPassFreq: 210, lowGain: -1.5, midFreq: 950, midGain: 1.5, highGain: -5.5 },
    comp: { threshold: -22, ratio: 4.4, attack: 0.008, release: 0.13 },
    fx: { lofiTone: 0.62, chorus: 0.28 },
    reverbSend: 0.46,
    delaySend: 0.36,
    autoPitchId: 'ocean',
    chain: [
      createFxSlot('multi_filter', { mode: 0, frequency: 2200, resonance: 1.6, mix: 0.92 }),
      createFxSlot('filter_echo', { timeMs: 360, feedback: 0.56, frequency: 1100, resonance: 2.4, mix: 0.44 }),
      createFxSlot('space_maker', { size: 0.86, decay: 4.0, damping: 2800, mix: 0.42 }),
    ],
  },
  {
    name: 'EchoGod 2',
    category: 'creative',
    genre: 'Dub / Ambient',
    description: 'Massive cathedral delay matrix stacking dual filtered echoes into deep space.',
    eq: { highPassFreq: 130, lowGain: -1.0, midFreq: 1800, midGain: 1.0, highGain: 2.0 },
    comp: { threshold: -20, ratio: 3.5 },
    reverbSend: 0.5,
    delaySend: 0.56,
    chain: [
      createFxSlot('d_delay_pro', { timeMs: 300, timeRMs: 450, feedback: 0.62, damping: 3200, saturation: 0.3, mix: 0.52 }),
      createFxSlot('filter_echo', { timeMs: 600, feedback: 0.5, frequency: 1650, resonance: 2.8, mix: 0.38 }),
      createFxSlot('shimmer', { decay: 4.8, shimmer: 0.55, mix: 0.36 }),
    ],
  },
  {
    name: 'TellyFone x Verb n DelY',
    category: 'vocals',
    genre: 'Lo-Fi Trap',
    description: 'Telephone bandpass voice dripping with lush verb tail and trailing echoes.',
    eq: { highPassFreq: 310, lowGain: -5.5, midFreq: 1550, midGain: 4.2, highGain: -4.5 },
    comp: { threshold: -23, ratio: 5.5, attack: 0.005, release: 0.09 },
    fx: { saturation: 0.34, lofiTone: 0.52 },
    reverbSend: 0.48,
    delaySend: 0.44,
    autoPitchId: 'telephone',
    chain: [
      createFxSlot('multi_filter', { mode: 2, frequency: 1520, resonance: 2.1, drive: 0.34, mix: 0.96 }),
      createFxSlot('d_delay', { timeMs: 280, timeRMs: 420, feedback: 0.46, mix: 0.38 }),
      createFxSlot('studio_reverb', { decay: 3.2, damping: 4200, mix: 0.42 }),
    ],
  },
  {
    name: 'Soft C',
    category: 'vocals',
    genre: 'Acoustic / Pop',
    description: 'Intimate warm close-mic softness with gentle opto leveling and tiny room air.',
    eq: { highPassFreq: 85, lowGain: 1.0, midFreq: 380, midGain: -0.8, highGain: 1.6 },
    comp: { threshold: -18, ratio: 2.6, attack: 0.02, release: 0.2 },
    reverbSend: 0.16,
    delaySend: 0.06,
    autoPitchId: 'natural',
    chain: [
      createFxSlot('teclab_ba2a', { peakReduction: 0.38, gain: 2.0, saturation: 0.12 }),
      createFxSlot('ok_brighter', { amount: 0.28 }),
      createFxSlot('ok_room', { amount: 0.22 }),
    ],
  },
  {
    name: 'R&B',
    category: 'vocals',
    genre: 'R&B',
    description: 'Classic silky R&B lead polish with lush air shelf, de-esser, and smooth hall.',
    eq: { highPassFreq: 95, lowGain: 0.8, midFreq: 700, midGain: -1.0, highGain: 3.5 },
    comp: { threshold: -21, ratio: 3.8, attack: 0.014, release: 0.19 },
    fx: { chorus: 0.22, saturation: 0.14 },
    reverbSend: 0.34,
    delaySend: 0.18,
    autoPitchId: 'yummy',
    chain: [
      createFxSlot('visual_eq', { hpf: 95, lowGain: 0.6, lowMidGain: -1.4, highGain: 2.6 }),
      createFxSlot('teclab_ba2a', { peakReduction: 0.48, gain: 3.0, saturation: 0.16 }),
      createFxSlot('deesser', { frequency: 6700, reduction: -3.8 }),
      createFxSlot('vocal_verb', { decay: 2.5, preDelay: 35, mix: 0.26 }),
    ],
  },
  {
    name: 'FLOWER ᶻⁱᶻⁱ',
    category: 'vocals',
    genre: 'Cloud Rap',
    description: 'Airy floral cloud vocal drifting through shimmer reverb and soft tape flutter.',
    eq: { highPassFreq: 115, lowGain: -0.6, midFreq: 420, midGain: -1.2, highGain: 2.6 },
    comp: { threshold: -20, ratio: 3.6 },
    fx: { chorus: 0.28 },
    reverbSend: 0.34,
    delaySend: 0.2,
    autoPitchId: 'halo',
    chain: [
      createFxSlot('tape_simulator', { saturation: 0.22, flutter: 0.24, tone: 10500, mix: 0.68 }),
      createFxSlot('vibetoo', { rate: 3.0, depth: 0.26, mix: 0.26 }),
      createFxSlot('shimmer', { decay: 3.6, shimmer: 0.52, mix: 0.32 }),
    ],
  },
  {
    name: 'SOFAYGO WAR 2 MAIN',
    category: 'vocals',
    genre: 'Rage / Melodic',
    description: 'High-energy glossy rage lead with razor presence, tight compression, and wide echo.',
    eq: { highPassFreq: 120, lowGain: -1.0, midFreq: 3100, midGain: 2.0, highGain: 3.0 },
    comp: { threshold: -23, ratio: 4.8, attack: 0.005, release: 0.1 },
    fx: { saturation: 0.22, chorus: 0.2 },
    reverbSend: 0.26,
    delaySend: 0.22,
    autoPitchId: 'hyper',
    chain: [
      createFxSlot('visual_eq', { hpf: 120, lowMidGain: -2.0, highMidFreq: 3100, highMidGain: 1.8, highGain: 3.0 }),
      createFxSlot('digi_comp', { threshold: -22, ratio: 4.8, attack: 4, release: 90, gain: 3.4 }),
      createFxSlot('bl_driver', { drive: 0.22, tone: 7500, mix: 0.24 }),
      createFxSlot('d_delay_pro', { timeMs: 220, timeRMs: 330, feedback: 0.36, mix: 0.22 }),
      createFxSlot('vocal_verb', { decay: 2.3, mix: 0.22 }),
    ],
  },
  {
    name: 'Saucedo MX To',
    category: 'vocals',
    genre: 'Melodic Trap',
    description: 'Clean Latin/melodic mix profile with punchy clarity, fast leveling, and plate tail.',
    eq: { highPassFreq: 110, lowGain: -0.6, midFreq: 2400, midGain: 2.0, highGain: 3.6 },
    comp: { threshold: -22, ratio: 4.4, attack: 0.007, release: 0.12 },
    fx: { saturation: 0.18 },
    reverbSend: 0.28,
    delaySend: 0.22,
    autoPitchId: 'classic',
    chain: [
      createFxSlot('eq3_m', { lowGain: -0.6, midFreq: 2400, midGain: 2.0, highGain: 3.6 }),
      createFxSlot('compressor', { threshold: -22, ratio: 4.4, attack: 7, release: 120, gain: 3.2 }),
      createFxSlot('deesser', { frequency: 6800, reduction: -4.5 }),
      createFxSlot('studio_reverb', { decay: 2.3, mix: 0.26 }),
      createFxSlot('d_delay', { timeMs: 250, timeRMs: 375, feedback: 0.32, mix: 0.2 }),
    ],
  },
  {
    name: 'IH8ITHERE PRESET',
    category: 'vocals',
    genre: 'Underground',
    description: 'Raw gritty underground vocal with distorted harmonics, sharp mids, and dark space.',
    eq: { highPassFreq: 130, lowGain: -1.5, midFreq: 1850, midGain: 2.8, highGain: 2.2 },
    comp: { threshold: -24, ratio: 5.8, attack: 0.004, release: 0.09 },
    fx: { saturation: 0.42 },
    reverbSend: 0.3,
    delaySend: 0.24,
    autoPitchId: 'stone',
    chain: [
      createFxSlot('bl_driver', { drive: 0.44, tone: 5200, mix: 0.42 }),
      createFxSlot('digi_comp', { threshold: -24, ratio: 6.0, attack: 4, release: 85, gain: 3.8 }),
      createFxSlot('filter_echo', { timeMs: 280, feedback: 0.42, frequency: 1800, mix: 0.24 }),
      createFxSlot('space_maker', { size: 0.72, decay: 2.8, mix: 0.26 }),
    ],
  },
  {
    name: 'ace preset',
    category: 'vocals',
    genre: 'Hip-Hop',
    description: 'Clean studio-grade hip-hop lead with fast bite, warm body, and controlled air.',
    eq: { highPassFreq: 105, lowGain: 0.4, midFreq: 2500, midGain: 2.0, highGain: 3.2 },
    comp: { threshold: -22, ratio: 4.5, attack: 0.006, release: 0.11 },
    reverbSend: 0.18,
    delaySend: 0.14,
    autoPitchId: 'modern_rap',
    chain: [
      createFxSlot('noise_gate', { threshold: -43, release: 120 }),
      createFxSlot('visual_eq', { hpf: 105, lowGain: 0.4, lowMidGain: -1.6, highMidFreq: 2500, highMidGain: 2.0, highGain: 3.2 }),
      createFxSlot('compressor', { threshold: -22, ratio: 4.5, attack: 6, release: 110, gain: 3.4 }),
      createFxSlot('deesser', { frequency: 7000, reduction: -4.0 }),
      createFxSlot('vocal_verb', { decay: 1.7, preDelay: 22, mix: 0.16 }),
    ],
  },
  {
    name: 'Trizz',
    category: 'vocals',
    genre: 'West Coast',
    description: 'Punchy upfront rap tone with tight midrange snap and crisp saturation.',
    eq: { highPassFreq: 120, lowGain: -1.0, midFreq: 2100, midGain: 2.6, highGain: 3.0 },
    comp: { threshold: -24, ratio: 5.4, attack: 0.004, release: 0.09 },
    fx: { saturation: 0.26 },
    reverbSend: 0.14,
    delaySend: 0.16,
    chain: [
      createFxSlot('ok_punchy', { amount: 0.55 }),
      createFxSlot('eq3_m', { lowGain: -1.0, midFreq: 2100, midGain: 2.5, highGain: 3.0 }),
      createFxSlot('clean_limiter', { inputGain: 3.0, ceiling: -0.6 }),
      createFxSlot('delay', { timeMs: 220, feedback: 0.24, mix: 0.15 }),
    ],
  },
  {
    name: 'nerofeinin',
    category: 'vocals',
    genre: 'Dark Trap',
    description: 'Moody dark trap vocal bathed in wide tape saturation and deep resonant echo.',
    eq: { highPassFreq: 115, lowGain: 0.5, midFreq: 1350, midGain: 1.4, highGain: 1.2 },
    comp: { threshold: -23, ratio: 5.0 },
    fx: { saturation: 0.34, lofiTone: 0.24 },
    reverbSend: 0.38,
    delaySend: 0.32,
    autoPitchId: 'stone',
    chain: [
      createFxSlot('tape_simulator', { saturation: 0.48, flutter: 0.28, tone: 7800, mix: 0.8 }),
      createFxSlot('fbk_compressor', { threshold: -22, ratio: 4.8, gain: 3.0 }),
      createFxSlot('filter_echo', { timeMs: 340, feedback: 0.48, frequency: 1400, mix: 0.3 }),
      createFxSlot('space_maker', { size: 0.82, decay: 3.4, damping: 4200, mix: 0.34 }),
    ],
  },
  {
    name: 'KRONIKFLOWZ MAIN PRESET',
    category: 'vocals',
    genre: 'Hip-Hop',
    description: 'Hard-hitting radio main chain with crisp presence, heavy glue, and tight ambience.',
    eq: { highPassFreq: 115, lowGain: -0.8, midFreq: 2800, midGain: 2.4, highGain: 3.6 },
    comp: { threshold: -24, ratio: 5.2, attack: 0.005, release: 0.1 },
    fx: { saturation: 0.22 },
    reverbSend: 0.2,
    delaySend: 0.18,
    autoPitchId: 'modern_rap',
    chain: [
      createFxSlot('noise_gate', { threshold: -42, release: 120 }),
      createFxSlot('graphic_eq', { b63: -4.5, b160: -1.5, b400: -2.0, b1k: 0.5, b2k5: 2.5, b6k3: 3.4, b16k: 3.6 }),
      createFxSlot('multiband_comp', { lowThresh: -22, midThresh: -20, highThresh: -20, ratio: 3.8, highGain: 1.0 }),
      createFxSlot('clean_limiter', { inputGain: 2.5, ceiling: -0.6 }),
      createFxSlot('vocal_verb', { decay: 1.8, mix: 0.18 }),
    ],
  },
  {
    name: 'Madk1d',
    category: 'vocals',
    genre: 'Hyperpop',
    description: 'Energetic distorted hyperpop/digicore vocal with bit-edge and rapid pitch snap.',
    eq: { highPassFreq: 140, lowGain: -2.0, midFreq: 3200, midGain: 3.0, highGain: 4.2 },
    comp: { threshold: -25, ratio: 6.2, attack: 0.003, release: 0.08 },
    fx: { saturation: 0.46, chorus: 0.32 },
    reverbSend: 0.26,
    delaySend: 0.22,
    autoPitchId: 'amped',
    chain: [
      createFxSlot('bit_bandit', { drive: 0.38, bits: 7, tone: 7200, mix: 0.32 }),
      createFxSlot('digi_comp', { threshold: -25, ratio: 6.2, attack: 2, release: 75, gain: 4.0 }),
      createFxSlot('st_chorus', { rate: 1.1, depth: 0.5, mix: 0.3 }),
      createFxSlot('shimmer', { decay: 2.6, shimmer: 0.52, mix: 0.24 }),
    ],
  },
  {
    name: 'ANIMAL',
    category: 'vocals',
    genre: 'Aggressive',
    description: 'Savage aggressive vocal roar with tube overdrive, transient snap, and raw grit.',
    eq: { highPassFreq: 135, lowGain: -1.0, midFreq: 1950, midGain: 3.6, highGain: 2.8 },
    comp: { threshold: -26, ratio: 7.0, attack: 0.003, release: 0.08 },
    fx: { saturation: 0.62 },
    reverbSend: 0.16,
    delaySend: 0.14,
    chain: [
      createFxSlot('bl_driver', { drive: 0.68, tone: 5400, gain: -2, mix: 0.68 }),
      createFxSlot('shaper', { attack: 0.55, sustain: -0.1, gain: 1.0 }),
      createFxSlot('digi_comp', { threshold: -25, ratio: 7.0, attack: 3, release: 75, gain: 3.5 }),
      createFxSlot('ok_room', { amount: 0.24 }),
    ],
  },
  {
    name: 'DJ PON3 QÁI',
    category: 'creative',
    genre: 'Electronic',
    description: 'Club vocal FX rack with rhythmic gater pulse, phase sweep, and bright shimmer.',
    eq: { highPassFreq: 150, lowGain: -2.0, midFreq: 2600, midGain: 2.0, highGain: 4.0 },
    comp: { threshold: -22, ratio: 4.5 },
    fx: { chorus: 0.35 },
    reverbSend: 0.4,
    delaySend: 0.32,
    autoPitchId: 'hyper',
    chain: [
      createFxSlot('phase_45', { rate: 0.85, depth: 0.72, feedback: 0.4, mix: 0.42 }),
      createFxSlot('gater', { rate: 8, depth: 0.68, smooth: 0.3, mix: 0.48 }),
      createFxSlot('shimmer', { decay: 3.6, shimmer: 0.65, mix: 0.36 }),
    ],
  },
  {
    name: 'che Adlibsss cc',
    category: 'vocals',
    genre: 'Glitch Rap',
    description: 'Sparkling high-cut adlibs with bright air, ping-pong echo, and glitchy bit grit.',
    eq: { highPassFreq: 260, lowGain: -4.0, midFreq: 2800, midGain: 2.4, highGain: 4.6 },
    comp: { threshold: -23, ratio: 5.0 },
    fx: { chorus: 0.38 },
    reverbSend: 0.44,
    delaySend: 0.42,
    autoPitchId: 'bitz',
    chain: [
      createFxSlot('bitcrusher', { bits: 8, tone: 7600, drive: 0.22, mix: 0.28 }),
      createFxSlot('d_delay_pro', { timeMs: 180, timeRMs: 270, feedback: 0.5, width: 1, mix: 0.4 }),
      createFxSlot('stereo_spreader', { width: 0.9, spreadMs: 16, mix: 0.85 }),
      createFxSlot('shimmer', { decay: 3.4, shimmer: 0.62, mix: 0.35 }),
    ],
  },
  {
    name: 'futurepresetcopied112rvrb',
    category: 'vocals',
    genre: 'Trap / Space',
    description: 'Heavy cavernous Atlanta trap reverb wash with warm midrange punch.',
    eq: { highPassFreq: 110, lowGain: 0.6, midFreq: 1800, midGain: 1.5, highGain: 2.6 },
    comp: { threshold: -23, ratio: 4.8 },
    fx: { saturation: 0.22, chorus: 0.24 },
    reverbSend: 0.52,
    delaySend: 0.28,
    autoPitchId: 'stone',
    chain: [
      createFxSlot('eq3_m', { lowGain: 0.5, midFreq: 1800, midGain: 1.5, highGain: 2.5 }),
      createFxSlot('fbk_compressor', { threshold: -23, ratio: 4.8, saturation: 0.28, gain: 3.5 }),
      createFxSlot('space_maker', { size: 0.92, decay: 4.4, damping: 5200, width: 0.95, mix: 0.46 }),
      createFxSlot('d_delay', { timeMs: 320, timeRMs: 480, feedback: 0.38, mix: 0.24 }),
    ],
  },
  {
    name: 'ooo',
    category: 'vocals',
    genre: 'Ambient',
    description: 'Minimalist dreamy air chain designed for soft melodies, falsetto, and humming.',
    eq: { highPassFreq: 120, lowGain: -0.5, midFreq: 1200, midGain: -1.0, highGain: 3.8 },
    comp: { threshold: -19, ratio: 3.0 },
    fx: { chorus: 0.36 },
    reverbSend: 0.56,
    delaySend: 0.3,
    autoPitchId: 'halo',
    chain: [
      createFxSlot('dimension_b', { depth: 0.58, rate: 0.38, mix: 0.42 }),
      createFxSlot('shimmer', { decay: 5.0, shimmer: 0.7, mix: 0.48 }),
    ],
  },
  {
    name: '2sdxrt3all x lil tony preset',
    category: 'vocals',
    genre: 'Plugg / Atlanta',
    description: 'Punchy melodic street-rap chain with crisp upfront bite and clean room slap.',
    eq: { highPassFreq: 115, lowGain: -1.0, midFreq: 2700, midGain: 2.4, highGain: 3.6 },
    comp: { threshold: -23, ratio: 5.0, attack: 0.005, release: 0.1 },
    fx: { saturation: 0.24 },
    reverbSend: 0.2,
    delaySend: 0.18,
    autoPitchId: 'modern_rap',
    chain: [
      createFxSlot('visual_eq', { hpf: 120, lowMidGain: -2.0, highMidFreq: 2700, highMidGain: 2.5, highGain: 3.6 }),
      createFxSlot('digi_comp', { threshold: -23, ratio: 5.2, attack: 4, release: 90, gain: 3.8 }),
      createFxSlot('deesser', { frequency: 7100, reduction: -4.5 }),
      createFxSlot('ok_room', { amount: 0.28 }),
      createFxSlot('d_delay', { timeMs: 240, timeRMs: 360, feedback: 0.28, mix: 0.16 }),
    ],
  },
  {
    name: "gema/harms (averyn's fx)",
    category: 'vocals',
    genre: 'Harmony',
    description: 'Glassy layered vocal harmony rack with soft chorus, air lift, and halo verb.',
    eq: { highPassFreq: 170, lowGain: -2.0, midFreq: 2800, midGain: 1.4, highGain: 4.2 },
    comp: { threshold: -20, ratio: 3.8 },
    fx: { chorus: 0.48 },
    reverbSend: 0.46,
    delaySend: 0.22,
    autoPitchId: 'big_harmony',
    chain: [
      createFxSlot('exciter', { frequency: 3600, drive: 0.42, mix: 0.36 }),
      createFxSlot('dimension_b', { depth: 0.68, rate: 0.44, mix: 0.5 }),
      createFxSlot('stereo_spreader', { width: 0.88, spreadMs: 14, mix: 0.82 }),
      createFxSlot('shimmer', { decay: 3.8, shimmer: 0.6, mix: 0.38 }),
    ],
  },
  {
    name: 'Gloryy 2.6 (BYL) V2',
    category: 'vocals',
    genre: 'Melodic',
    description: 'Bright energetic modern vocal V2 with clean leveling, air exciter, and space.',
    eq: { highPassFreq: 110, lowGain: -0.6, midFreq: 2900, midGain: 2.2, highGain: 4.0 },
    comp: { threshold: -22, ratio: 4.6, attack: 0.006, release: 0.11 },
    fx: { saturation: 0.18, chorus: 0.2 },
    reverbSend: 0.28,
    delaySend: 0.2,
    autoPitchId: 'classic',
    chain: [
      createFxSlot('visual_eq', { hpf: 110, lowMidGain: -1.6, highMidFreq: 2900, highMidGain: 1.6, highGain: 2.8 }),
      createFxSlot('compressor', { threshold: -21, ratio: 4.2, attack: 7, release: 115, gain: 3.0 }),
      createFxSlot('exciter', { frequency: 4100, drive: 0.32, mix: 0.26 }),
      createFxSlot('vocal_verb', { decay: 2.1, preDelay: 28, mix: 0.22 }),
      createFxSlot('d_delay', { timeMs: 250, timeRMs: 375, feedback: 0.3, mix: 0.16 }),
    ],
  },
  {
    name: 'Main fx newwww',
    category: 'vocals',
    genre: 'Modern',
    description: 'Crisp everyday main vocal chain tuned for clean clarity over hard 808 beats.',
    eq: { highPassFreq: 110, lowGain: -0.6, midFreq: 400, midGain: -1.4, highGain: 2.6 },
    comp: { threshold: -21, ratio: 4.0, attack: 0.008, release: 0.12 },
    reverbSend: 0.2,
    delaySend: 0.14,
    autoPitchId: 'classic',
    chain: [
      createFxSlot('noise_gate', { threshold: -44, release: 125 }),
      createFxSlot('eq3_m', { lowGain: -0.6, midFreq: 2600, midGain: 1.4, highGain: 2.6 }),
      createFxSlot('digi_comp', { threshold: -21, ratio: 4.2, attack: 6, release: 105, gain: 3.0 }),
      createFxSlot('deesser', { frequency: 7000, reduction: -4.0 }),
      createFxSlot('vocal_verb', { decay: 1.9, mix: 0.19 }),
    ],
  },
  {
    name: 'PVRPLE Vocalz (IG in bio)',
    category: 'vocals',
    genre: 'Cloud / Trap',
    description: 'Rich purple-haze vocal gloss with smooth chorus, warm tape drive, and wide plate.',
    eq: { highPassFreq: 100, lowGain: 0.6, midFreq: 420, midGain: -1.2, highGain: 2.6 },
    comp: { threshold: -21, ratio: 3.8 },
    fx: { saturation: 0.18, chorus: 0.26 },
    reverbSend: 0.32,
    delaySend: 0.2,
    autoPitchId: 'ocean',
    chain: [
      createFxSlot('tape_simulator', { saturation: 0.24, flutter: 0.18, tone: 10800, mix: 0.66 }),
      createFxSlot('teclab_ba2a', { peakReduction: 0.48, gain: 2.8 }),
      createFxSlot('dimension_b', { depth: 0.46, rate: 0.4, mix: 0.28 }),
      createFxSlot('vocal_verb', { decay: 2.8, preDelay: 38, mix: 0.28 }),
    ],
  },
  {
    name: 'ÆTHERS Main VØXXX V2',
    category: 'vocals',
    genre: 'Hyperpop',
    description: 'Crystalline ethereal lead vocal with silky presence, wide spread, and shimmer tail.',
    eq: { highPassFreq: 125, lowGain: -1.2, midFreq: 3100, midGain: 1.8, highGain: 3.0 },
    comp: { threshold: -22, ratio: 4.8, attack: 0.005, release: 0.1 },
    fx: { chorus: 0.28, saturation: 0.16 },
    reverbSend: 0.3,
    delaySend: 0.2,
    autoPitchId: 'simulacrum',
    chain: [
      createFxSlot('visual_eq', { hpf: 125, lowMidGain: -2.0, highMidFreq: 3200, highMidGain: 2.0, highGain: 3.0 }),
      createFxSlot('digi_comp', { threshold: -22, ratio: 4.8, attack: 4, release: 90, gain: 3.4 }),
      createFxSlot('exciter', { frequency: 4400, drive: 0.36, mix: 0.3 }),
      createFxSlot('shimmer', { decay: 3.2, shimmer: 0.52, mix: 0.28 }),
    ],
  },
  {
    name: 'My Main 4 Everythang',
    category: 'vocals',
    genre: 'All-Round',
    description: 'Go-to universal vocal preset balanced for rap, pop, R&B, and singing alike.',
    eq: { highPassFreq: 100, lowGain: 0.2, midFreq: 2400, midGain: 1.6, highGain: 3.2 },
    comp: { threshold: -21, ratio: 3.8, attack: 0.01, release: 0.14 },
    fx: { saturation: 0.14 },
    reverbSend: 0.24,
    delaySend: 0.15,
    autoPitchId: 'classic',
    chain: [
      createFxSlot('noise_gate', { threshold: -43, release: 140 }),
      createFxSlot('visual_eq', { hpf: 100, lowMidGain: -1.4, highMidFreq: 2500, highMidGain: 1.6, highGain: 3.2 }),
      createFxSlot('compressor', { threshold: -21, ratio: 4.0, attack: 9, release: 135, gain: 2.8 }),
      createFxSlot('deesser', { frequency: 6800, reduction: -4.0 }),
      createFxSlot('studio_reverb', { decay: 2.0, preDelay: 26, mix: 0.2 }),
    ],
  },
  {
    name: 'Lone 2',
    category: 'vocals',
    genre: 'Opium / Dark',
    description: 'Dark nocturnal atmospheric vocal with subtle low-pass warmth, wide chorus, and space.',
    eq: { highPassFreq: 105, lowGain: 1.0, midFreq: 1500, midGain: 1.4, highGain: 1.8 },
    comp: { threshold: -23, ratio: 4.6 },
    fx: { saturation: 0.28, chorus: 0.28, lofiTone: 0.18 },
    reverbSend: 0.4,
    delaySend: 0.26,
    autoPitchId: 'stone',
    chain: [
      createFxSlot('tape_simulator', { saturation: 0.36, flutter: 0.22, tone: 8800, mix: 0.78 }),
      createFxSlot('fbk_compressor', { threshold: -22, ratio: 4.6, gain: 3.2 }),
      createFxSlot('st_chorus', { rate: 0.55, depth: 0.38, mix: 0.26 }),
      createFxSlot('space_maker', { size: 0.84, decay: 3.6, damping: 4600, mix: 0.34 }),
    ],
  },
  {
    name: 'Problems New Glow Sound',
    category: 'vocals',
    genre: 'Melodic Rap',
    description: 'Luminous glowing lead chain with harmonic exciter, silky plate, and airy width.',
    eq: { highPassFreq: 110, lowGain: -0.6, midFreq: 2800, midGain: 2.0, highGain: 4.2 },
    comp: { threshold: -22, ratio: 4.2 },
    fx: { chorus: 0.24 },
    reverbSend: 0.34,
    delaySend: 0.22,
    autoPitchId: 'yummy',
    chain: [
      createFxSlot('ok_brighter', { amount: 0.55 }),
      createFxSlot('compressor', { threshold: -22, ratio: 4.2, gain: 3.2 }),
      createFxSlot('exciter', { frequency: 3800, drive: 0.46, mix: 0.38 }),
      createFxSlot('shimmer', { decay: 3.0, shimmer: 0.48, mix: 0.28 }),
    ],
  },
  {
    name: '✞ ddd (m) ✞',
    category: 'vocals',
    genre: 'Goth / Alt',
    description: 'Haunting eerie dark-wave vocal with wide phaser sweep, grit, and cavernous tail.',
    eq: { highPassFreq: 125, lowGain: 0.4, midFreq: 1600, midGain: 1.8, highGain: 1.4 },
    comp: { threshold: -23, ratio: 5.0 },
    fx: { saturation: 0.36, chorus: 0.34 },
    reverbSend: 0.52,
    delaySend: 0.3,
    autoPitchId: 'gorgon',
    chain: [
      createFxSlot('bl_driver', { drive: 0.38, tone: 4600, mix: 0.38 }),
      createFxSlot('phase_45', { rate: 0.45, depth: 0.58, mix: 0.3 }),
      createFxSlot('space_maker', { size: 0.9, decay: 4.6, damping: 4200, mix: 0.44 }),
    ],
  },
  {
    name: 'Lucki',
    category: 'vocals',
    genre: 'Underground',
    description: 'Laid-back hazy Chicago plugg vocal with warm rolled highs and subtle syrup echo.',
    eq: { highPassFreq: 95, lowGain: 1.6, midFreq: 900, midGain: 0.8, highGain: -0.8 },
    comp: { threshold: -20, ratio: 3.6, attack: 0.015, release: 0.18 },
    fx: { saturation: 0.22, lofiTone: 0.22 },
    reverbSend: 0.3,
    delaySend: 0.24,
    autoPitchId: 'natural',
    chain: [
      createFxSlot('tape_simulator', { saturation: 0.38, flutter: 0.2, tone: 7600, mix: 0.8 }),
      createFxSlot('teclab_ba2a', { peakReduction: 0.45, gain: 2.8 }),
      createFxSlot('filter_echo', { timeMs: 360, feedback: 0.38, frequency: 1500, mix: 0.22 }),
      createFxSlot('studio_reverb', { decay: 2.4, damping: 4800, mix: 0.26 }),
    ],
  },
  {
    name: 'new glo sound',
    category: 'vocals',
    genre: 'Glow / Trap',
    description: 'Radiant punchy melodic trap tone lifted with top-end sheen and rhythmic echo.',
    eq: { highPassFreq: 115, lowGain: -0.8, midFreq: 2700, midGain: 2.2, highGain: 4.2 },
    comp: { threshold: -23, ratio: 4.6 },
    fx: { saturation: 0.2, chorus: 0.24 },
    reverbSend: 0.32,
    delaySend: 0.24,
    autoPitchId: 'modern_rap',
    chain: [
      createFxSlot('ok_brighter', { amount: 0.52 }),
      createFxSlot('digi_comp', { threshold: -23, ratio: 4.8, attack: 4, release: 95, gain: 3.6 }),
      createFxSlot('d_delay_pro', { timeMs: 240, timeRMs: 360, feedback: 0.36, mix: 0.24 }),
      createFxSlot('vocal_verb', { decay: 2.4, mix: 0.28 }),
    ],
  },
  {
    name: 'Iayze 2023',
    category: 'vocals',
    genre: 'Pluggnb',
    description: 'Crispy fast-tuned pluggnb lead with glossy presence, clean air, and sweet tail.',
    eq: { highPassFreq: 120, lowGain: -1.0, midFreq: 2800, midGain: 2.4, highGain: 4.4 },
    comp: { threshold: -24, ratio: 5.2, attack: 0.005, release: 0.09 },
    fx: { saturation: 0.16, chorus: 0.26 },
    reverbSend: 0.34,
    delaySend: 0.24,
    autoPitchId: 'play_card',
    chain: [
      createFxSlot('visual_eq', { hpf: 115, lowMidGain: -1.8, highMidFreq: 2800, highMidGain: 1.8, highGain: 3.0 }),
      createFxSlot('digi_comp', { threshold: -22, ratio: 4.6, attack: 5, release: 95, gain: 3.2 }),
      createFxSlot('deesser', { frequency: 7000, reduction: -4.2 }),
      createFxSlot('vocal_verb', { decay: 2.4, preDelay: 30, mix: 0.24 }),
      createFxSlot('d_delay', { timeMs: 250, timeRMs: 375, feedback: 0.32, mix: 0.18 }),
    ],
  },
  {
    name: 'Kozy',
    category: 'vocals',
    genre: 'Lo-Fi / R&B',
    description: 'Soft warm cozy bedroom vocal wrapped in gentle tape glue and small wood room.',
    eq: { highPassFreq: 85, lowGain: 1.4, midFreq: 450, midGain: -0.6, highGain: 0.8 },
    comp: { threshold: -19, ratio: 3.0 },
    fx: { saturation: 0.22, lofiTone: 0.2 },
    reverbSend: 0.24,
    delaySend: 0.12,
    autoPitchId: 'natural',
    chain: [
      createFxSlot('ok_toasty', { amount: 0.44 }),
      createFxSlot('ok_leveller', { amount: 0.46 }),
      createFxSlot('ok_room', { amount: 0.32 }),
    ],
  },
  {
    name: 'Bright Boom',
    category: 'drums',
    genre: 'Hip-Hop',
    description: 'Big sub weight fused with sparkling high-end snap for drums and 808 vocals.',
    eq: { highPassFreq: 45, lowGain: 3.2, midFreq: 800, midGain: -1.4, highGain: 3.6 },
    comp: { threshold: -20, ratio: 4.2 },
    reverbSend: 0.12,
    delaySend: 0.08,
    chain: [
      createFxSlot('ok_bassy', { amount: 0.58 }),
      createFxSlot('ok_brighter', { amount: 0.52 }),
      createFxSlot('shaper', { attack: 0.42, sustain: 0.15 }),
      createFxSlot('clean_limiter', { inputGain: 2.5, ceiling: -0.5 }),
    ],
  },
  {
    name: 'grim',
    category: 'vocals',
    genre: 'Horror / Phonk',
    description: 'Cold shadowy vocal treatment with metallic ring edge and eerie deep verb.',
    eq: { highPassFreq: 115, lowGain: 0.8, midFreq: 1200, midGain: 1.6, highGain: -1.5 },
    comp: { threshold: -24, ratio: 5.5 },
    fx: { saturation: 0.46, lofiTone: 0.3 },
    reverbSend: 0.46,
    delaySend: 0.28,
    autoPitchId: 'gorgon',
    chain: [
      createFxSlot('bit_bandit', { drive: 0.36, bits: 7, tone: 4200, mix: 0.3 }),
      createFxSlot('tape_simulator', { saturation: 0.44, flutter: 0.32, tone: 6400, mix: 0.8 }),
      createFxSlot('space_maker', { size: 0.88, decay: 4.2, damping: 3200, mix: 0.4 }),
    ],
  },
  {
    name: 'West Dubai Preset (main)',
    category: 'vocals',
    genre: 'Afro / Melodic',
    description: 'Expansive luxury vocal finish with clean sculpted highs, tight glue, and lush hall.',
    eq: { highPassFreq: 100, lowGain: 0.4, midFreq: 2500, midGain: 1.8, highGain: 3.6 },
    comp: { threshold: -21, ratio: 4.0, attack: 0.009, release: 0.14 },
    fx: { chorus: 0.22, saturation: 0.14 },
    reverbSend: 0.34,
    delaySend: 0.24,
    autoPitchId: 'duet',
    chain: [
      createFxSlot('visual_eq', { hpf: 100, lowMidGain: -1.5, highMidFreq: 2600, highMidGain: 1.8, highGain: 3.8 }),
      createFxSlot('teclab_ba2a', { peakReduction: 0.48, gain: 3.2 }),
      createFxSlot('deesser', { frequency: 6900, reduction: -4.4 }),
      createFxSlot('d_delay_pro', { timeMs: 260, timeRMs: 390, feedback: 0.36, mix: 0.22 }),
      createFxSlot('vocal_verb', { decay: 2.8, preDelay: 32, mix: 0.3 }),
    ],
  },
  {
    name: 'Quevedo Preset (main)',
    category: 'vocals',
    genre: 'Reggaeton / Urban',
    description: 'Deep warm reggaeton baritone clarity with punchy compression and club echo.',
    eq: { highPassFreq: 85, lowGain: 1.8, midFreq: 2200, midGain: 2.0, highGain: 3.4 },
    comp: { threshold: -22, ratio: 4.6, attack: 0.007, release: 0.12 },
    fx: { saturation: 0.2, chorus: 0.18 },
    reverbSend: 0.28,
    delaySend: 0.24,
    autoPitchId: 'modern_rap',
    chain: [
      createFxSlot('eq3_m', { lowGain: 1.6, midFreq: 2200, midGain: 2.0, highGain: 3.4 }),
      createFxSlot('compressor', { threshold: -22, ratio: 4.6, attack: 7, release: 115, gain: 3.4 }),
      createFxSlot('deesser', { frequency: 6800, reduction: -4.2 }),
      createFxSlot('vocal_verb', { decay: 2.3, preDelay: 28, mix: 0.24 }),
      createFxSlot('d_delay', { timeMs: 270, timeRMs: 405, feedback: 0.35, mix: 0.2 }),
    ],
  },
  {
    name: '70sFuzz',
    category: 'bass_guitar',
    genre: 'Vintage Rock',
    description: 'Warm gritty 1970s fuzz saturation with spring tank bounce and mid-push.',
    eq: { highPassFreq: 90, lowGain: 2.0, midFreq: 1100, midGain: 2.5, highGain: -1.8 },
    comp: { threshold: -20, ratio: 4.0 },
    fx: { saturation: 0.72 },
    reverbSend: 0.22,
    delaySend: 0.1,
    chain: [
      createFxSlot('valve_screamer', { drive: 0.76, tone: 2900, midPush: 4.0, mix: 0.85 }),
      createFxSlot('tape_simulator', { saturation: 0.5, flutter: 0.18, tone: 5800, mix: 0.75 }),
      createFxSlot('spring_reverb', { decay: 1.8, drive: 0.35, mix: 0.24 }),
    ],
  },
  {
    name: 'Dirty Sub',
    category: 'bass_guitar',
    genre: 'Trap / Bass',
    description: 'Thick saturated 808 and sub-bass enhancer that punches through small phone speakers.',
    eq: { highPassFreq: 28, lowGain: 4.2, midFreq: 650, midGain: 1.8, highGain: -3.5 },
    comp: { threshold: -20, ratio: 4.8 },
    fx: { saturation: 0.54 },
    reverbSend: 0,
    delaySend: 0,
    chain: [
      createFxSlot('ok_bassy', { amount: 0.68 }),
      createFxSlot('bl_driver', { drive: 0.52, tone: 1800, mix: 0.52 }),
      createFxSlot('clean_limiter', { inputGain: 3.0, ceiling: -0.5 }),
    ],
  },
  {
    name: 'Bass Boost',
    category: 'bass_guitar',
    genre: 'Bass',
    description: 'Clean heavy low-end lift with tight sub control and harmonic warmth.',
    eq: { highPassFreq: 30, lowGain: 5.0, midFreq: 400, midGain: -1.0, highGain: 0.4 },
    comp: { threshold: -18, ratio: 3.5 },
    reverbSend: 0,
    delaySend: 0,
    chain: [
      createFxSlot('ok_bassy', { amount: 0.78 }),
      createFxSlot('multiband_comp', { lowThresh: -18, midThresh: -16, highThresh: -16, ratio: 3.2, lowGain: 2.0 }),
      createFxSlot('clean_limiter', { inputGain: 1.5, ceiling: -0.5 }),
    ],
  },
  {
    name: 'Vintage Wintr',
    category: 'keys',
    genre: 'Lo-Fi / Vintage',
    description: 'Frosty nostalgic winter tape chain with flutter, soft highs, and dusty space.',
    eq: { highPassFreq: 110, lowGain: 0.8, midFreq: 1000, midGain: 0.6, highGain: -2.8 },
    comp: { threshold: -19, ratio: 3.2 },
    fx: { saturation: 0.3, chorus: 0.32, lofiTone: 0.38 },
    reverbSend: 0.44,
    delaySend: 0.24,
    chain: [
      createFxSlot('tape_simulator', { saturation: 0.42, flutter: 0.46, tone: 5400, mix: 0.88 }),
      createFxSlot('vibetoo', { rate: 2.2, depth: 0.4, mix: 0.35 }),
      createFxSlot('spring_reverb', { decay: 2.4, damping: 3600, mix: 0.36 }),
    ],
  },
];

export const FX_LIBRARY_PRESETS: EnhancedFxPreset[] = BLUEPRINTS.map((bp, idx) =>
  buildPreset(bp, idx)
);

// ======================== RECENT & FAVORITES STORAGE ========================
const RECENT_KEY = 'stemline.fxRecent.v1';
const FAVS_KEY = 'stemline.fxFavs.v1';
const MAX_RECENT = 20;

export function loadRecentFxPresetIds(): string[] {
  try {
    const raw = window.localStorage.getItem(RECENT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function pushRecentFxPresetId(id: string): string[] {
  const next = [id, ...loadRecentFxPresetIds().filter((x) => x !== id)].slice(0, MAX_RECENT);
  try {
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}

export function loadFavoriteFxPresetIds(): string[] {
  try {
    const raw = window.localStorage.getItem(FAVS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function toggleFavoriteFxPresetId(id: string): string[] {
  const current = loadFavoriteFxPresetIds();
  const exists = current.includes(id);
  const next = exists ? current.filter((x) => x !== id) : [id, ...current];
  try {
    window.localStorage.setItem(FAVS_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}
