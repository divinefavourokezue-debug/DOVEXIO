import { FxCategory, FxEffectDef, FxEffectId, FxSlot } from '../types/fx';

export const FX_CATEGORIES: Array<{ id: FxCategory; label: string; short: string; accent: string }> = [
  { id: 'equalizers', label: 'Equalizers', short: 'EQ', accent: '#3B82F6' },
  { id: 'dynamics', label: 'Dynamics', short: 'DYN', accent: '#8B5CF6' },
  { id: 'reverb', label: 'Reverb', short: 'REV', accent: '#06B6D4' },
  { id: 'delay', label: 'Delay', short: 'DLY', accent: '#14B8A6' },
  { id: 'distortion', label: 'Distortion', short: 'DST', accent: '#EF4444' },
  { id: 'modulation', label: 'Modulation', short: 'MOD', accent: '#A855F7' },
  { id: 'creative', label: 'Creative', short: 'CRTV', accent: '#F59E0B' },
  { id: 'one_knob', label: 'One Knob', short: '1-KB', accent: '#10B981' },
];

const pct = (v: number) => `${Math.round(v * 100)}%`;
const db = (v: number) => `${v > 0 ? '+' : ''}${v.toFixed(1)} dB`;
const hz = (v: number) => (v >= 1000 ? `${(v / 1000).toFixed(1)} kHz` : `${Math.round(v)} Hz`);
const ms = (v: number) => `${Math.round(v)} ms`;
const ratioFmt = (v: number) => `${v.toFixed(1)}:1`;

export const FX_CATALOG: FxEffectDef[] = [
  // ===================== EQUALIZERS (4) =====================
  {
    id: 'visual_eq',
    name: 'Visual EQ',
    shortName: 'VIS EQ',
    category: 'equalizers',
    description: '5-band musical parametric equalizer with high-pass cleanup and air shelf.',
    accent: 'blue',
    params: [
      { key: 'hpf', label: 'HPF', min: 20, max: 500, step: 5, defaultValue: 80, format: hz },
      { key: 'lowGain', label: 'Low', min: -12, max: 12, step: 0.5, defaultValue: 0, bipolar: true, format: db },
      { key: 'lowMidFreq', label: 'LM Freq', min: 180, max: 1200, step: 10, defaultValue: 400, format: hz },
      { key: 'lowMidGain', label: 'Low-Mid', min: -12, max: 12, step: 0.5, defaultValue: 0, bipolar: true, format: db },
      { key: 'highMidFreq', label: 'HM Freq', min: 1200, max: 6000, step: 50, defaultValue: 2800, format: hz },
      { key: 'highMidGain', label: 'Hi-Mid', min: -12, max: 12, step: 0.5, defaultValue: 0, bipolar: true, format: db },
      { key: 'highGain', label: 'Air', min: -12, max: 12, step: 0.5, defaultValue: 0, bipolar: true, format: db },
      { key: 'gain', label: 'Output', min: -12, max: 12, step: 0.5, defaultValue: 0, bipolar: true, format: db },
    ],
  },
  {
    id: 'graphic_eq',
    name: 'Graphic EQ',
    shortName: 'GR EQ',
    category: 'equalizers',
    description: '7-band ISO octave graphic equalizer from deep sub to top shimmer.',
    accent: 'blue',
    params: [
      { key: 'b63', label: '63 Hz', min: -12, max: 12, step: 0.5, defaultValue: 0, bipolar: true, control: 'slider', format: db },
      { key: 'b160', label: '160 Hz', min: -12, max: 12, step: 0.5, defaultValue: 0, bipolar: true, control: 'slider', format: db },
      { key: 'b400', label: '400 Hz', min: -12, max: 12, step: 0.5, defaultValue: 0, bipolar: true, control: 'slider', format: db },
      { key: 'b1k', label: '1 kHz', min: -12, max: 12, step: 0.5, defaultValue: 0, bipolar: true, control: 'slider', format: db },
      { key: 'b2k5', label: '2.5 kHz', min: -12, max: 12, step: 0.5, defaultValue: 0, bipolar: true, control: 'slider', format: db },
      { key: 'b6k3', label: '6.3 kHz', min: -12, max: 12, step: 0.5, defaultValue: 0, bipolar: true, control: 'slider', format: db },
      { key: 'b16k', label: '16 kHz', min: -12, max: 12, step: 0.5, defaultValue: 0, bipolar: true, control: 'slider', format: db },
      { key: 'gain', label: 'Output', min: -12, max: 12, step: 0.5, defaultValue: 0, bipolar: true, format: db },
    ],
  },
  {
    id: 'eq3_m',
    name: 'EQ3-M',
    shortName: 'EQ3-M',
    category: 'equalizers',
    description: 'Classic console 3-band EQ with sweepable midrange frequency and drive feel.',
    accent: 'blue',
    params: [
      { key: 'lowGain', label: 'Low', min: -12, max: 12, step: 0.5, defaultValue: 0, bipolar: true, format: db },
      { key: 'midFreq', label: 'Mid Freq', min: 250, max: 5500, step: 25, defaultValue: 1200, format: hz },
      { key: 'midGain', label: 'Mid', min: -12, max: 12, step: 0.5, defaultValue: 0, bipolar: true, format: db },
      { key: 'highGain', label: 'High', min: -12, max: 12, step: 0.5, defaultValue: 0, bipolar: true, format: db },
      { key: 'gain', label: 'Output', min: -12, max: 12, step: 0.5, defaultValue: 0, bipolar: true, format: db },
    ],
  },
  {
    id: 'multi_filter',
    name: 'Multi Filter',
    shortName: 'FLT',
    category: 'equalizers',
    description: 'Resonant multi-mode filter supporting Lowpass, Highpass, Bandpass & Notch.',
    accent: 'blue',
    params: [
      {
        key: 'mode',
        label: 'Mode',
        min: 0,
        max: 3,
        step: 1,
        defaultValue: 0,
        control: 'select',
        options: [
          { value: 0, label: 'Lowpass' },
          { value: 1, label: 'Highpass' },
          { value: 2, label: 'Bandpass' },
          { value: 3, label: 'Notch' },
        ],
      },
      { key: 'frequency', label: 'Freq', min: 60, max: 16000, step: 20, defaultValue: 3200, format: hz },
      { key: 'resonance', label: 'Resonance', min: 0.5, max: 14, step: 0.1, defaultValue: 1.4, format: (v) => `Q ${v.toFixed(1)}` },
      { key: 'drive', label: 'Drive', min: 0, max: 1, step: 0.02, defaultValue: 0, format: pct },
      { key: 'mix', label: 'Mix', min: 0, max: 1, step: 0.02, defaultValue: 1, format: pct },
    ],
  },

  // ===================== DYNAMICS (9) =====================
  {
    id: 'compressor',
    name: 'Compressor',
    shortName: 'COMP',
    category: 'dynamics',
    description: 'Versatile studio feed-forward compressor with knee and makeup trim.',
    accent: 'violet',
    params: [
      { key: 'threshold', label: 'Threshold', min: -48, max: 0, step: 1, defaultValue: -18, format: db },
      { key: 'ratio', label: 'Ratio', min: 1, max: 16, step: 0.5, defaultValue: 4, format: ratioFmt },
      { key: 'attack', label: 'Attack', min: 1, max: 120, step: 1, defaultValue: 12, format: ms },
      { key: 'release', label: 'Release', min: 20, max: 600, step: 10, defaultValue: 160, format: ms },
      { key: 'knee', label: 'Knee', min: 0, max: 30, step: 1, defaultValue: 10, format: (v) => `${Math.round(v)} dB` },
      { key: 'gain', label: 'Makeup', min: -6, max: 18, step: 0.5, defaultValue: 2, format: db },
      { key: 'mix', label: 'Mix', min: 0, max: 1, step: 0.02, defaultValue: 1, format: pct },
    ],
  },
  {
    id: 'fbk_compressor',
    name: 'FBK Compressor',
    shortName: 'FBK',
    category: 'dynamics',
    description: 'Vintage feedback-style glue compressor with subtle transformer warmth.',
    accent: 'violet',
    params: [
      { key: 'threshold', label: 'Threshold', min: -42, max: 0, step: 1, defaultValue: -20, format: db },
      { key: 'ratio', label: 'Ratio', min: 1.5, max: 10, step: 0.5, defaultValue: 3.5, format: ratioFmt },
      { key: 'attack', label: 'Attack', min: 2, max: 100, step: 1, defaultValue: 20, format: ms },
      { key: 'release', label: 'Release', min: 40, max: 700, step: 10, defaultValue: 220, format: ms },
      { key: 'saturation', label: 'Warmth', min: 0, max: 1, step: 0.02, defaultValue: 0.25, format: pct },
      { key: 'gain', label: 'Output', min: -6, max: 18, step: 0.5, defaultValue: 3, format: db },
    ],
  },
  {
    id: 'teclab_ba2a',
    name: 'TecLab BA-2A',
    shortName: 'BA-2A',
    category: 'dynamics',
    description: 'Classic optical tube leveler for smooth vocals, bass, and glue.',
    accent: 'violet',
    params: [
      { key: 'peakReduction', label: 'Peak Red.', min: 0, max: 1, step: 0.02, defaultValue: 0.45, format: pct },
      { key: 'gain', label: 'Gain', min: -6, max: 18, step: 0.5, defaultValue: 3.5, format: db },
      { key: 'limitMode', label: 'Limit Mode', min: 0, max: 1, step: 1, defaultValue: 0, control: 'toggle' },
      { key: 'saturation', label: 'Tube', min: 0, max: 1, step: 0.02, defaultValue: 0.22, format: pct },
      { key: 'mix', label: 'Mix', min: 0, max: 1, step: 0.02, defaultValue: 1, format: pct },
    ],
  },
  {
    id: 'multiband_comp',
    name: 'Multi-Band Comp',
    shortName: 'MB CMP',
    category: 'dynamics',
    description: '3-band Linkwitz-Riley crossover dynamics for tight lows and bright highs.',
    accent: 'violet',
    params: [
      { key: 'lowThresh', label: 'Low Thr', min: -40, max: 0, step: 1, defaultValue: -20, format: db },
      { key: 'midThresh', label: 'Mid Thr', min: -40, max: 0, step: 1, defaultValue: -18, format: db },
      { key: 'highThresh', label: 'High Thr', min: -40, max: 0, step: 1, defaultValue: -20, format: db },
      { key: 'ratio', label: 'Ratio', min: 1.5, max: 10, step: 0.5, defaultValue: 3.2, format: ratioFmt },
      { key: 'lowGain', label: 'Low Out', min: -6, max: 6, step: 0.5, defaultValue: 0, bipolar: true, format: db },
      { key: 'highGain', label: 'High Out', min: -6, max: 6, step: 0.5, defaultValue: 0.5, bipolar: true, format: db },
      { key: 'mix', label: 'Mix', min: 0, max: 1, step: 0.02, defaultValue: 1, format: pct },
    ],
  },
  {
    id: 'digi_comp',
    name: 'DIGI Comp',
    shortName: 'DIGI',
    category: 'dynamics',
    description: 'Fast, crisp digital dynamics processor ideal for modern rap vocals and drums.',
    accent: 'violet',
    params: [
      { key: 'threshold', label: 'Threshold', min: -48, max: 0, step: 1, defaultValue: -22, format: db },
      { key: 'ratio', label: 'Ratio', min: 1, max: 20, step: 0.5, defaultValue: 6, format: ratioFmt },
      { key: 'attack', label: 'Attack', min: 1, max: 50, step: 1, defaultValue: 3, format: ms },
      { key: 'release', label: 'Release', min: 15, max: 350, step: 5, defaultValue: 85, format: ms },
      { key: 'gain', label: 'Output', min: -6, max: 18, step: 0.5, defaultValue: 3, format: db },
    ],
  },
  {
    id: 'clean_limiter',
    name: 'Clean Limiter',
    shortName: 'LIMIT',
    category: 'dynamics',
    description: 'Transparent peak brickwall limiter to prevent clipping while boosting loudness.',
    accent: 'emerald',
    params: [
      { key: 'inputGain', label: 'Drive', min: -6, max: 18, step: 0.5, defaultValue: 2, format: db },
      { key: 'ceiling', label: 'Ceiling', min: -6, max: -0.1, step: 0.1, defaultValue: -0.5, format: db },
      { key: 'release', label: 'Release', min: 20, max: 400, step: 10, defaultValue: 80, format: ms },
    ],
  },
  {
    id: 'noise_gate',
    name: 'Noise Gate',
    shortName: 'GATE',
    category: 'dynamics',
    description: 'Suppresses background hiss, bleed, and room noise between vocal phrases.',
    accent: 'emerald',
    params: [
      { key: 'threshold', label: 'Threshold', min: -60, max: -10, step: 1, defaultValue: -40, format: db },
      { key: 'reduction', label: 'Range', min: 0, max: 1, step: 0.02, defaultValue: 0.85, format: pct },
      { key: 'attack', label: 'Attack', min: 1, max: 40, step: 1, defaultValue: 4, format: ms },
      { key: 'release', label: 'Release', min: 25, max: 450, step: 5, defaultValue: 140, format: ms },
    ],
  },
  {
    id: 'denoiser',
    name: 'Studio Denoiser',
    shortName: 'DENOISE',
    category: 'dynamics',
    description: 'Spectral AI-free room, fan, hum, and mic hiss remover that keeps vocals warm and airy.',
    accent: 'cyan',
    params: [
      { key: 'amount', label: 'Reduction', min: 0, max: 1, step: 0.02, defaultValue: 0.65, format: pct },
      { key: 'sensitivity', label: 'Sensitiv', min: 0, max: 1, step: 0.02, defaultValue: 0.55, format: pct },
      { key: 'preserveVoice', label: 'Voice Safe', min: 0, max: 1, step: 0.02, defaultValue: 0.72, format: pct },
      { key: 'rumbleCut', label: 'Sub Cut', min: 0, max: 1, step: 1, defaultValue: 1, control: 'toggle' },
    ],
  },
  {
    id: 'deesser',
    name: 'DeEsser',
    shortName: 'DE-ESS',
    category: 'dynamics',
    description: 'Targets harsh vocal sibilance (S, T, SH) without dulling top-end air.',
    accent: 'cyan',
    params: [
      { key: 'frequency', label: 'Freq', min: 3800, max: 10500, step: 100, defaultValue: 6800, format: hz },
      { key: 'reduction', label: 'Amount', min: -14, max: 0, step: 0.5, defaultValue: -5, format: db },
      { key: 'bandwidth', label: 'Focus Q', min: 1.5, max: 8, step: 0.2, defaultValue: 3.8, format: (v) => `Q ${v.toFixed(1)}` },
      { key: 'mix', label: 'Mix', min: 0, max: 1, step: 0.02, defaultValue: 1, format: pct },
    ],
  },
  {
    id: 'shaper',
    name: 'Shaper',
    shortName: 'SHAPE',
    category: 'dynamics',
    description: 'Transient punch & sustain shaper for drums, guitars, and percussive vocals.',
    accent: 'amber',
    params: [
      { key: 'attack', label: 'Attack', min: -1, max: 1, step: 0.05, defaultValue: 0.25, bipolar: true, format: (v) => `${v > 0 ? '+' : ''}${Math.round(v * 100)}%` },
      { key: 'sustain', label: 'Sustain', min: -1, max: 1, step: 0.05, defaultValue: 0, bipolar: true, format: (v) => `${v > 0 ? '+' : ''}${Math.round(v * 100)}%` },
      { key: 'gain', label: 'Output', min: -12, max: 12, step: 0.5, defaultValue: 0, bipolar: true, format: db },
    ],
  },

  // ===================== REVERB (5) =====================
  {
    id: 'studio_reverb',
    name: 'Studio Reverb',
    shortName: 'ST REV',
    category: 'reverb',
    description: 'Balanced studio plate/chamber convolution reverb with damping control.',
    accent: 'cyan',
    params: [
      { key: 'size', label: 'Size', min: 0.2, max: 1, step: 0.02, defaultValue: 0.55, format: pct },
      { key: 'decay', label: 'Decay', min: 0.3, max: 5.5, step: 0.1, defaultValue: 1.9, format: (v) => `${v.toFixed(1)} s` },
      { key: 'damping', label: 'Damping', min: 1500, max: 14000, step: 100, defaultValue: 7500, format: hz },
      { key: 'preDelay', label: 'Pre-Dly', min: 0, max: 120, step: 2, defaultValue: 18, format: ms },
      { key: 'mix', label: 'Mix', min: 0, max: 1, step: 0.02, defaultValue: 0.25, format: pct },
    ],
  },
  {
    id: 'space_maker',
    name: 'Space Maker',
    shortName: 'SPACE',
    category: 'reverb',
    description: 'Expansive architectural hall & ambient cavern space for lush depth.',
    accent: 'cyan',
    params: [
      { key: 'size', label: 'Size', min: 0.3, max: 1, step: 0.02, defaultValue: 0.8, format: pct },
      { key: 'decay', label: 'Decay', min: 0.6, max: 7, step: 0.1, defaultValue: 3.4, format: (v) => `${v.toFixed(1)} s` },
      { key: 'damping', label: 'Tone', min: 1200, max: 14000, step: 100, defaultValue: 6200, format: hz },
      { key: 'width', label: 'Width', min: 0, max: 1, step: 0.02, defaultValue: 0.85, format: pct },
      { key: 'mix', label: 'Mix', min: 0, max: 1, step: 0.02, defaultValue: 0.32, format: pct },
    ],
  },
  {
    id: 'spring_reverb',
    name: 'Spring Reverb',
    shortName: 'SPRNG',
    category: 'reverb',
    description: 'Vintage metallic tank spring reverb with warm midrange bounce.',
    accent: 'amber',
    params: [
      { key: 'decay', label: 'Decay', min: 0.4, max: 4, step: 0.1, defaultValue: 1.6, format: (v) => `${v.toFixed(1)} s` },
      { key: 'damping', label: 'Tone', min: 1200, max: 9000, step: 100, defaultValue: 4400, format: hz },
      { key: 'drive', label: 'Splash', min: 0, max: 1, step: 0.02, defaultValue: 0.25, format: pct },
      { key: 'mix', label: 'Mix', min: 0, max: 1, step: 0.02, defaultValue: 0.28, format: pct },
    ],
  },
  {
    id: 'vocal_verb',
    name: 'Vocal Verb',
    shortName: 'VX VRB',
    category: 'reverb',
    description: 'Mud-free vocal plate with high-passed return, pre-delay, and silky air.',
    accent: 'cyan',
    params: [
      { key: 'size', label: 'Size', min: 0.2, max: 1, step: 0.02, defaultValue: 0.62, format: pct },
      { key: 'decay', label: 'Decay', min: 0.4, max: 5.5, step: 0.1, defaultValue: 2.2, format: (v) => `${v.toFixed(1)} s` },
      { key: 'preDelay', label: 'Pre-Dly', min: 0, max: 140, step: 2, defaultValue: 32, format: ms },
      { key: 'damping', label: 'Air', min: 2000, max: 14000, step: 100, defaultValue: 8800, format: hz },
      { key: 'mix', label: 'Mix', min: 0, max: 1, step: 0.02, defaultValue: 0.28, format: pct },
    ],
  },
  {
    id: 'shimmer',
    name: 'Shimmer',
    shortName: 'SHMR',
    category: 'reverb',
    description: 'Ethereal octave-sparkling cloud reverb for hooks, pads, and dreamy adlibs.',
    accent: 'violet',
    params: [
      { key: 'decay', label: 'Decay', min: 1.0, max: 7.5, step: 0.1, defaultValue: 4.2, format: (v) => `${v.toFixed(1)} s` },
      { key: 'shimmer', label: 'Shimmer', min: 0, max: 1, step: 0.02, defaultValue: 0.65, format: pct },
      { key: 'damping', label: 'Tone', min: 2000, max: 16000, step: 100, defaultValue: 10500, format: hz },
      { key: 'mix', label: 'Mix', min: 0, max: 1, step: 0.02, defaultValue: 0.35, format: pct },
    ],
  },

  // ===================== DELAY (4) =====================
  {
    id: 'delay',
    name: 'Delay',
    shortName: 'DLY',
    category: 'delay',
    description: 'Clean digital feedback delay with high-cut damping filter.',
    accent: 'cyan',
    params: [
      { key: 'timeMs', label: 'Time', min: 40, max: 1200, step: 10, defaultValue: 320, format: ms },
      { key: 'feedback', label: 'Feedback', min: 0, max: 0.85, step: 0.02, defaultValue: 0.35, format: pct },
      { key: 'damping', label: 'Damping', min: 800, max: 14000, step: 100, defaultValue: 4600, format: hz },
      { key: 'mix', label: 'Mix', min: 0, max: 1, step: 0.02, defaultValue: 0.22, format: pct },
    ],
  },
  {
    id: 'd_delay',
    name: 'D-Delay',
    shortName: 'D-DLY',
    category: 'delay',
    description: 'Dual stereo ping-pong delay bouncing cleanly left and right.',
    accent: 'cyan',
    params: [
      { key: 'timeMs', label: 'Time L', min: 40, max: 1200, step: 10, defaultValue: 280, format: ms },
      { key: 'timeRMs', label: 'Time R', min: 40, max: 1200, step: 10, defaultValue: 420, format: ms },
      { key: 'feedback', label: 'Feedback', min: 0, max: 0.82, step: 0.02, defaultValue: 0.38, format: pct },
      { key: 'width', label: 'Width', min: 0, max: 1, step: 0.02, defaultValue: 0.85, format: pct },
      { key: 'mix', label: 'Mix', min: 0, max: 1, step: 0.02, defaultValue: 0.25, format: pct },
    ],
  },
  {
    id: 'd_delay_pro',
    name: 'D-Delay Pro',
    shortName: 'DD PRO',
    category: 'delay',
    description: 'Studio multi-tap stereo ping-pong delay with analog saturation and tilt EQ.',
    accent: 'cyan',
    params: [
      { key: 'timeMs', label: 'Time L', min: 40, max: 1200, step: 10, defaultValue: 250, format: ms },
      { key: 'timeRMs', label: 'Time R', min: 40, max: 1200, step: 10, defaultValue: 375, format: ms },
      { key: 'feedback', label: 'Feedback', min: 0, max: 0.85, step: 0.02, defaultValue: 0.42, format: pct },
      { key: 'damping', label: 'Damping', min: 800, max: 14000, step: 100, defaultValue: 3800, format: hz },
      { key: 'saturation', label: 'Warmth', min: 0, max: 1, step: 0.02, defaultValue: 0.25, format: pct },
      { key: 'width', label: 'Spread', min: 0, max: 1, step: 0.02, defaultValue: 1, format: pct },
      { key: 'mix', label: 'Mix', min: 0, max: 1, step: 0.02, defaultValue: 0.28, format: pct },
    ],
  },
  {
    id: 'filter_echo',
    name: 'Filter Echo',
    shortName: 'FL ECHO',
    category: 'delay',
    description: 'Resonant bandpass tape echo that dissolves into hazy dub textures.',
    accent: 'amber',
    params: [
      { key: 'timeMs', label: 'Time', min: 50, max: 1200, step: 10, defaultValue: 360, format: ms },
      { key: 'feedback', label: 'Feedback', min: 0, max: 0.85, step: 0.02, defaultValue: 0.48, format: pct },
      { key: 'frequency', label: 'Filter', min: 300, max: 6500, step: 50, defaultValue: 1450, format: hz },
      { key: 'resonance', label: 'Resonance', min: 0.7, max: 8, step: 0.1, defaultValue: 2.6, format: (v) => `Q ${v.toFixed(1)}` },
      { key: 'mix', label: 'Mix', min: 0, max: 1, step: 0.02, defaultValue: 0.3, format: pct },
    ],
  },

  // ===================== DISTORTION (5) =====================
  {
    id: 'bl_driver',
    name: 'BL Driver',
    shortName: 'DRIVER',
    category: 'distortion',
    description: 'Punchy asymmetric overdrive for gritty vocals, 808s, and guitars.',
    accent: 'red',
    params: [
      { key: 'drive', label: 'Drive', min: 0, max: 1, step: 0.02, defaultValue: 0.45, format: pct },
      { key: 'tone', label: 'Tone', min: 800, max: 12000, step: 100, defaultValue: 5400, format: hz },
      { key: 'gain', label: 'Output', min: -12, max: 12, step: 0.5, defaultValue: -1, bipolar: true, format: db },
      { key: 'mix', label: 'Mix', min: 0, max: 1, step: 0.02, defaultValue: 0.65, format: pct },
    ],
  },
  {
    id: 'valve_screamer',
    name: 'Valve Screamer',
    shortName: 'VALVE',
    category: 'distortion',
    description: 'Mid-focused tube screamer overdrive that cuts straight through dense mixes.',
    accent: 'red',
    params: [
      { key: 'drive', label: 'Drive', min: 0, max: 1, step: 0.02, defaultValue: 0.5, format: pct },
      { key: 'tone', label: 'Tone', min: 900, max: 9000, step: 100, defaultValue: 3800, format: hz },
      { key: 'midPush', label: 'Mid Push', min: 0, max: 9, step: 0.5, defaultValue: 3.5, format: db },
      { key: 'gain', label: 'Level', min: -12, max: 12, step: 0.5, defaultValue: -1.5, bipolar: true, format: db },
      { key: 'mix', label: 'Mix', min: 0, max: 1, step: 0.02, defaultValue: 0.7, format: pct },
    ],
  },
  {
    id: 'bitcrusher',
    name: 'Bitcrusher',
    shortName: 'CRUSH',
    category: 'distortion',
    description: 'Quantized lo-fi bit-depth reducer for retro crunch and digital grit.',
    accent: 'red',
    params: [
      { key: 'bits', label: 'Bits', min: 2, max: 16, step: 1, defaultValue: 7, format: (v) => `${Math.round(v)}-bit` },
      { key: 'tone', label: 'Anti-Alias', min: 1000, max: 16000, step: 100, defaultValue: 6500, format: hz },
      { key: 'drive', label: 'Drive', min: 0, max: 1, step: 0.02, defaultValue: 0.3, format: pct },
      { key: 'mix', label: 'Mix', min: 0, max: 1, step: 0.02, defaultValue: 0.55, format: pct },
    ],
  },
  {
    id: 'bit_bandit',
    name: 'Bit Bandit',
    shortName: 'BANDIT',
    category: 'distortion',
    description: 'Aggressive wave-folded digital fuzz and crushed harmonic edge.',
    accent: 'red',
    params: [
      { key: 'drive', label: 'Chaos', min: 0, max: 1, step: 0.02, defaultValue: 0.6, format: pct },
      { key: 'bits', label: 'Crush', min: 2, max: 12, step: 1, defaultValue: 5, format: (v) => `${Math.round(v)}-bit` },
      { key: 'tone', label: 'Filter', min: 600, max: 12000, step: 100, defaultValue: 4800, format: hz },
      { key: 'mix', label: 'Mix', min: 0, max: 1, step: 0.02, defaultValue: 0.45, format: pct },
    ],
  },
  {
    id: 'exciter',
    name: 'Exciter',
    shortName: 'EXCIT',
    category: 'distortion',
    description: 'Generates silky upper-harmonic sparkle above the crossover frequency.',
    accent: 'amber',
    params: [
      { key: 'frequency', label: 'Freq', min: 1500, max: 8000, step: 100, defaultValue: 3400, format: hz },
      { key: 'drive', label: 'Harmonics', min: 0, max: 1, step: 0.02, defaultValue: 0.45, format: pct },
      { key: 'mix', label: 'Mix', min: 0, max: 1, step: 0.02, defaultValue: 0.4, format: pct },
    ],
  },

  // ===================== MODULATION (4) =====================
  {
    id: 'dimension_b',
    name: 'Dimension B',
    shortName: 'DIM-B',
    category: 'modulation',
    description: 'Lush 4-voice analog stereo widener inspired by classic rack choruses.',
    accent: 'violet',
    params: [
      { key: 'depth', label: 'Depth', min: 0, max: 1, step: 0.02, defaultValue: 0.55, format: pct },
      { key: 'rate', label: 'Rate', min: 0.1, max: 2.5, step: 0.05, defaultValue: 0.42, format: (v) => `${v.toFixed(2)} Hz` },
      { key: 'mix', label: 'Mix', min: 0, max: 1, step: 0.02, defaultValue: 0.45, format: pct },
    ],
  },
  {
    id: 'st_chorus',
    name: 'ST Chorus',
    shortName: 'CHORUS',
    category: 'modulation',
    description: 'Smooth stereo quadrature chorus to thicken vocals, synths, and guitars.',
    accent: 'violet',
    params: [
      { key: 'rate', label: 'Rate', min: 0.1, max: 5, step: 0.05, defaultValue: 0.85, format: (v) => `${v.toFixed(2)} Hz` },
      { key: 'depth', label: 'Depth', min: 0, max: 1, step: 0.02, defaultValue: 0.5, format: pct },
      { key: 'width', label: 'Width', min: 0, max: 1, step: 0.02, defaultValue: 0.85, format: pct },
      { key: 'mix', label: 'Mix', min: 0, max: 1, step: 0.02, defaultValue: 0.4, format: pct },
    ],
  },
  {
    id: 'phase_45',
    name: 'Phase 45',
    shortName: 'PH45',
    category: 'modulation',
    description: 'Warm 4-stage cascaded allpass phaser with hypnotic liquid sweeps.',
    accent: 'violet',
    params: [
      { key: 'rate', label: 'Rate', min: 0.08, max: 4.5, step: 0.05, defaultValue: 0.65, format: (v) => `${v.toFixed(2)} Hz` },
      { key: 'depth', label: 'Depth', min: 0, max: 1, step: 0.02, defaultValue: 0.68, format: pct },
      { key: 'feedback', label: 'Feedback', min: 0, max: 0.8, step: 0.02, defaultValue: 0.35, format: pct },
      { key: 'mix', label: 'Mix', min: 0, max: 1, step: 0.02, defaultValue: 0.5, format: pct },
    ],
  },
  {
    id: 'vibetoo',
    name: 'VibeToo',
    shortName: 'VIBE',
    category: 'modulation',
    description: 'Lush stereo pitch vibrato for wavy lo-fi drift and dreamy vocals.',
    accent: 'violet',
    params: [
      { key: 'rate', label: 'Rate', min: 0.5, max: 9, step: 0.1, defaultValue: 3.4, format: (v) => `${v.toFixed(1)} Hz` },
      { key: 'depth', label: 'Depth', min: 0, max: 1, step: 0.02, defaultValue: 0.45, format: pct },
      { key: 'mix', label: 'Mix', min: 0, max: 1, step: 0.02, defaultValue: 0.6, format: pct },
    ],
  },

  // ===================== CREATIVE (3) =====================
  {
    id: 'gater',
    name: 'Gater',
    shortName: 'GATER',
    category: 'creative',
    description: 'Rhythmic tremolo/chopper gate for stuttering pads, synths, and adlibs.',
    accent: 'amber',
    params: [
      { key: 'rate', label: 'Rate', min: 1, max: 16, step: 0.5, defaultValue: 6, format: (v) => `${v.toFixed(1)} Hz` },
      { key: 'depth', label: 'Depth', min: 0, max: 1, step: 0.02, defaultValue: 0.85, format: pct },
      { key: 'smooth', label: 'Smooth', min: 0, max: 1, step: 0.02, defaultValue: 0.25, format: pct },
      { key: 'mix', label: 'Mix', min: 0, max: 1, step: 0.02, defaultValue: 0.75, format: pct },
    ],
  },
  {
    id: 'stereo_spreader',
    name: 'Stereo Spreader',
    shortName: 'SPREAD',
    category: 'creative',
    description: 'Phase-safe Haas & Mid/Side widener for huge hooks and backing vocals.',
    accent: 'amber',
    params: [
      { key: 'width', label: 'Width', min: 0, max: 1, step: 0.02, defaultValue: 0.65, format: pct },
      { key: 'spreadMs', label: 'Haas', min: 2, max: 28, step: 1, defaultValue: 11, format: ms },
      { key: 'lowCut', label: 'Mono <', min: 80, max: 600, step: 20, defaultValue: 220, format: hz },
      { key: 'mix', label: 'Mix', min: 0, max: 1, step: 0.02, defaultValue: 0.7, format: pct },
    ],
  },
  {
    id: 'tape_simulator',
    name: 'Tape Simulator',
    shortName: 'TAPE',
    category: 'creative',
    description: 'Analog magnetic tape saturation with head bump, warmth rolloff, and flutter.',
    accent: 'amber',
    params: [
      { key: 'saturation', label: 'Tape Sat', min: 0, max: 1, step: 0.02, defaultValue: 0.42, format: pct },
      { key: 'flutter', label: 'Flutter', min: 0, max: 1, step: 0.02, defaultValue: 0.22, format: pct },
      { key: 'tone', label: 'Warmth', min: 2200, max: 16000, step: 200, defaultValue: 9200, format: hz },
      { key: 'mix', label: 'Mix', min: 0, max: 1, step: 0.02, defaultValue: 0.85, format: pct },
    ],
  },

  // ===================== ONE KNOB (8) =====================
  {
    id: 'ok_brighter',
    name: 'Brighter',
    shortName: 'BRIGHT',
    category: 'one_knob',
    description: 'One-knob top-end air shelf and delicate harmonic exciter.',
    accent: 'emerald',
    params: [
      { key: 'amount', label: 'Brighter', min: 0, max: 1, step: 0.02, defaultValue: 0.45, format: pct },
    ],
  },
  {
    id: 'ok_echo',
    name: 'Echo',
    shortName: 'ECHO',
    category: 'one_knob',
    description: 'One-knob filtered stereo ping-pong echo that blooms as you turn it up.',
    accent: 'emerald',
    params: [
      { key: 'amount', label: 'Echo', min: 0, max: 1, step: 0.02, defaultValue: 0.35, format: pct },
    ],
  },
  {
    id: 'ok_punchy',
    name: 'Punchy',
    shortName: 'PUNCH',
    category: 'one_knob',
    description: 'One-knob transient snap, upper-mid bite, and fast glue compression.',
    accent: 'emerald',
    params: [
      { key: 'amount', label: 'Punchy', min: 0, max: 1, step: 0.02, defaultValue: 0.45, format: pct },
    ],
  },
  {
    id: 'ok_room',
    name: 'Room',
    shortName: 'ROOM',
    category: 'one_knob',
    description: 'One-knob natural studio room dimension with clean low-cut return.',
    accent: 'emerald',
    params: [
      { key: 'amount', label: 'Room', min: 0, max: 1, step: 0.02, defaultValue: 0.35, format: pct },
    ],
  },
  {
    id: 'ok_toasty',
    name: 'Toasty',
    shortName: 'TOASTY',
    category: 'one_knob',
    description: 'One-knob creamy analog saturation and subtle low-mid console body.',
    accent: 'emerald',
    params: [
      { key: 'amount', label: 'Toasty', min: 0, max: 1, step: 0.02, defaultValue: 0.4, format: pct },
    ],
  },
  {
    id: 'ok_bassy',
    name: 'Bassy',
    shortName: 'BASSY',
    category: 'one_knob',
    description: 'One-knob sub weight boost with warm punchy low-shelf harmonic saturation.',
    accent: 'emerald',
    params: [
      { key: 'amount', label: 'Bassy', min: 0, max: 1, step: 0.02, defaultValue: 0.45, format: pct },
    ],
  },
  {
    id: 'ok_leveller',
    name: 'Leveller',
    shortName: 'LEVEL',
    category: 'one_knob',
    description: 'One-knob smooth optical vocal & mix leveller for consistent loudness.',
    accent: 'emerald',
    params: [
      { key: 'amount', label: 'Leveller', min: 0, max: 1, step: 0.02, defaultValue: 0.45, format: pct },
    ],
  },
  {
    id: 'ok_dirty',
    name: 'Dirty',
    shortName: 'DIRTY',
    category: 'one_knob',
    description: 'One-knob crunchy overdrive, mid grit, and lo-fi character.',
    accent: 'emerald',
    params: [
      { key: 'amount', label: 'Dirty', min: 0, max: 1, step: 0.02, defaultValue: 0.4, format: pct },
    ],
  },
];

export const FX_CATALOG_MAP: Record<FxEffectId, FxEffectDef> = FX_CATALOG.reduce(
  (acc, def) => {
    acc[def.id] = def;
    return acc;
  },
  {} as Record<FxEffectId, FxEffectDef>
);

export function createFxSlotId(prefix = 'fx'): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-3)}`;
}

export function createFxSlot(
  effectId: FxEffectId,
  overrides?: Record<string, number>,
  enabled = true
): FxSlot {
  const def = FX_CATALOG_MAP[effectId];
  const params: Record<string, number> = {};
  if (def) {
    for (const p of def.params) {
      params[p.key] = overrides && typeof overrides[p.key] === 'number' ? overrides[p.key] : p.defaultValue;
    }
  }
  return {
    id: createFxSlotId(effectId.slice(0, 4)),
    effectId,
    enabled,
    params,
  };
}
