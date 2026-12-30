import { DrumKitId, ReverbSpaceId, SynthSettings } from '../types/studio';
import { midiToFreq } from './musicTheory';

const SATURATION_CURVE_CACHE = new Map<number, Float32Array<ArrayBuffer>>();

/**
 * Asymmetric triode/tape saturation curve with unity 0 dB small-signal gain.
 * - Uses odd 2049-sample table so exact midpoint (x = 0) maps strictly to 0.0 (zero DC offset).
 * - Normalized at x = 0 so quiet noise floors receive 0 dB amplification while loud peaks
 *   gain warm even (2nd harmonic) & odd (3rd harmonic) saturation.
 */
export function createSaturationCurve(amount: number): Float32Array<ArrayBuffer> {
  const drive = Math.max(0, Math.min(1, amount));
  const quantizedKey = drive <= 0.008 ? 0 : Math.round(drive * 200);
  const cached = SATURATION_CURVE_CACHE.get(quantizedKey);
  if (cached) return cached;

  const samples = 2049;
  const curve = new Float32Array(new ArrayBuffer(samples * 4));
  if (quantizedKey === 0) {
    for (let i = 0; i < samples; i++) {
      curve[i] = (i * 2) / (samples - 1) - 1;
    }
    SATURATION_CURVE_CACHE.set(0, curve);
    return curve;
  }

  const qDrive = quantizedKey / 200;
  const k = 1 + qDrive * 4.2;
  const bias = qDrive * 0.09; // subtle even-harmonic asymmetry
  const tanhBias = Math.tanh(bias);
  // Exact derivative at x = 0 so small-signal slope === 1.0 (zero noise-floor boost)
  const slope0 = Math.max(1e-4, k * (1 - tanhBias * tanhBias));
  const blend = qDrive * 0.65;

  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / (samples - 1) - 1;
    const raw = Math.tanh(x * k + bias) - tanhBias;
    const unitySoft = raw / slope0;
    const shaped = x * (1 - blend) + unitySoft * blend;
    curve[i] = Math.max(-1, Math.min(1, shaped));
  }
  curve[(samples - 1) >> 1] = 0;
  SATURATION_CURVE_CACHE.set(quantizedKey, curve);
  return curve;
}

/**
 * True stereo decorrelated convolution reverb impulse generator supporting 4 studio spaces:
 *  - 'plate': dense velvet sheen, tight 12ms pre-delay, ideal for pop/R&B lead vocals
 *  - 'hall': lush 28ms pre-delay, discrete early reflection taps, wide concert bloom
 *  - 'room': intimate 6ms pre-delay, warm woody damping, realistic drum/acoustic glue
 *  - 'shimmer': ethereal octave-feel bright tail with wide stereo modulation sparkle
 */
const STUDIO_REVERB_IR_CACHE = new Map<string, AudioBuffer>();
const MAX_STUDIO_IR_CACHE = 12;

export function createStudioReverbIR(
  ctx: BaseAudioContext,
  decaySeconds = 1.9,
  space: ReverbSpaceId = 'plate'
): AudioBuffer {
  const baseDecay =
    space === 'room' ? Math.min(1.4, decaySeconds * 0.58)
    : space === 'hall' ? Math.max(1.2, decaySeconds * 1.18)
    : space === 'shimmer' ? Math.max(1.6, decaySeconds * 1.35)
    : decaySeconds;

  const duration = Math.max(0.45, Math.min(4.8, baseDecay));
  const sampleRate = ctx.sampleRate;
  const cacheKey = `${sampleRate}_${space}_${Math.round(duration * 10)}`;
  const cached = STUDIO_REVERB_IR_CACHE.get(cacheKey);
  if (cached) {
    STUDIO_REVERB_IR_CACHE.delete(cacheKey);
    STUDIO_REVERB_IR_CACHE.set(cacheKey, cached);
    return cached;
  }

  const length = Math.floor(sampleRate * duration);
  const impulse = ctx.createBuffer(2, length, sampleRate);

  const preDelayMs =
    space === 'room' ? 6 : space === 'plate' ? 14 : space === 'hall' ? 28 : 22;
  const preDelay = Math.floor((sampleRate * preDelayMs) / 1000);
  const decayPower =
    space === 'room' ? 3.2 : space === 'plate' ? 2.45 : space === 'hall' ? 2.15 : 1.95;

  const seedBase = space === 'plate' ? 101 : space === 'hall' ? 211 : space === 'room' ? 307 : 409;

  for (let ch = 0; ch < 2; ch++) {
    const channelData = impulse.getChannelData(ch);
    let seed = (seedBase + ch * 7919) >>> 0;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0xffffffff;
    };

    let lp = 0;
    let lp2 = 0;
    let hpPrev = 0;

    // Diffused early reflection taps (spread gently over 2 samples to sound warm & natural)
    const earlyTaps =
      space === 'hall'
        ? [0.008, 0.017, 0.029, 0.043, 0.058, 0.074]
        : space === 'room'
          ? [0.004, 0.009, 0.015, 0.022, 0.029]
          : space === 'shimmer'
            ? [0.011, 0.025, 0.045, 0.068]
            : [0.006, 0.013, 0.022, 0.034];

    for (const tapSec of earlyTaps) {
      const jitter = ch === 0 ? 1.0 : 1.07;
      const idx = preDelay + Math.floor(sampleRate * tapSec * jitter);
      if (idx > 1 && idx + 1 < length) {
        const g = (rand() * 2 - 1) * (space === 'room' ? 0.42 : 0.28);
        channelData[idx] += g * 0.65;
        channelData[idx + 1] += g * 0.35;
      }
    }

    for (let i = preDelay; i < length; i++) {
      const t = (i - preDelay) / Math.max(1, length - preDelay);
      // Velvet bloom envelope avoids harsh onset slap
      const bloomMs = space === 'room' ? 5 : space === 'plate' ? 12 : 24;
      const bloom = Math.min(1, (i - preDelay) / Math.max(1, (sampleRate * bloomMs) / 1000));
      const env = Math.pow(1 - t, decayPower) * bloom;

      // Velvet-noise stochastic impulse density yields ultra-silky tail free of gritty fizz
      const r = rand();
      const white =
        space === 'plate' || space === 'shimmer'
          ? r < 0.26 ? (rand() * 2 - 1) * 1.45 : 0
          : (rand() + rand() - 1) * 0.9;

      // Dual-pole progressive damping so highs roll off smoothly into warm lush decay
      const damp =
        space === 'shimmer' ? 0.22 + 0.44 * t
        : space === 'room' ? 0.46 + 0.44 * t
        : space === 'hall' ? 0.38 + 0.48 * t
        : 0.32 + 0.52 * t;

      lp = lp * damp + white * (1 - damp);
      lp2 = lp2 * (damp * 0.65) + lp * (1 - damp * 0.65);

      const high = lp2 - hpPrev * 0.965;
      hpPrev = lp2;

      let sample = high * env;

      if (space === 'shimmer') {
        const mod = 0.76 + 0.24 * Math.sin(2 * Math.PI * (ch === 0 ? 0.9 : 1.23) * t * duration);
        sample *= mod * 1.1;
      }

      channelData[i] += sample * (space === 'plate' ? 0.85 : space === 'room' ? 0.65 : 0.74);
    }

    let maxVal = 0.0001;
    for (let i = 0; i < length; i++) {
      const a = Math.abs(channelData[i]);
      if (a > maxVal) maxVal = a;
    }
    const normGain = 0.64 / maxVal;
    for (let i = 0; i < length; i++) {
      channelData[i] *= normGain;
    }
  }

  if (STUDIO_REVERB_IR_CACHE.size >= MAX_STUDIO_IR_CACHE) {
    const oldest = STUDIO_REVERB_IR_CACHE.keys().next().value;
    if (oldest !== undefined) STUDIO_REVERB_IR_CACHE.delete(oldest);
  }
  STUDIO_REVERB_IR_CACHE.set(cacheKey, impulse);
  return impulse;
}

const cachedNoiseBuffers = new WeakMap<BaseAudioContext, AudioBuffer>();
const cachedKickDriveCurves = new WeakMap<BaseAudioContext, Float32Array<ArrayBuffer>>();

function getNoiseBuffer(ctx: BaseAudioContext): AudioBuffer {
  const existing = cachedNoiseBuffers.get(ctx);
  if (existing) return existing;
  const len = ctx.sampleRate * 1.5;
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) {
    d[i] = Math.random() * 2 - 1;
  }
  cachedNoiseBuffers.set(ctx, buf);
  return buf;
}

function getKickDriveCurve(ctx: BaseAudioContext): Float32Array<ArrayBuffer> {
  const existing = cachedKickDriveCurves.get(ctx);
  if (existing) return existing;
  const curve = createSaturationCurve(0.42);
  cachedKickDriveCurves.set(ctx, curve);
  return curve;
}

/**
 * Classic 6-oscillator inharmonic metallic hi-hat bank (inspired by TR-808/909)
 * blended subtly with filtered air noise for crisp, authentic hats.
 */
function triggerMetallicHatNoise(
  ctx: BaseAudioContext,
  destination: AudioNode,
  startTime: number,
  decay: number,
  pitchRatio: number,
  vel: number,
  isOpen: boolean,
  isLofi: boolean
): void {
  const ratios = [205.3, 304.4, 369.6, 522.7, 540.0, 800.0];
  const bus = ctx.createGain();
  bus.gain.value = 1;

  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.setValueAtTime((isLofi ? 5400 : 7400) * pitchRatio, startTime);
  hp.Q.value = 0.7;

  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.setValueAtTime((isLofi ? 7200 : 10400) * pitchRatio, startTime);
  bp.Q.value = 0.9;

  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0005, startTime);
  env.gain.linearRampToValueAtTime(vel * (isOpen ? 0.34 : 0.28), startTime + 0.002);
  env.gain.exponentialRampToValueAtTime(0.0008, startTime + decay);

  // Subtle stereo pan shift on open hats for natural overhead feel
  const pan = ctx.createStereoPanner();
  pan.pan.value = isOpen ? 0.14 : -0.1;

  bus.connect(hp).connect(bp).connect(env).connect(pan).connect(destination);

  for (const r of ratios) {
    const osc = ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(r * pitchRatio * 1.4, startTime);
    const og = ctx.createGain();
    og.gain.value = 0.095;
    osc.connect(og).connect(bus);
    osc.start(startTime);
    osc.stop(startTime + decay + 0.025);
  }

  // Air noise shimmer layer for natural stick sizzle
  const air = ctx.createBufferSource();
  air.buffer = getNoiseBuffer(ctx);
  const airGain = ctx.createGain();
  airGain.gain.value = 0.42;
  air.connect(airGain).connect(bus);
  air.start(startTime);
  air.stop(startTime + decay + 0.025);
}

export function triggerDrumHit(
  ctx: BaseAudioContext,
  destination: AudioNode,
  kitId: DrumKitId,
  rowIndex: number,
  time: number,
  velocity = 0.85,
  pitchSemitones = 0,
  rowGain = 1.0
): void {
  const vel = Math.max(0.05, Math.min(1.2, velocity * rowGain));
  const pitchRatio = Math.pow(2, pitchSemitones / 12);

  if (rowIndex === 0) {
    // KICK — layered sub pitch-drop + beater transient + subtle analog soft-clip punch
    const osc = ctx.createOscillator();
    const subOsc = ctx.createOscillator();
    const clickOsc = ctx.createOscillator();
    const clickNoise = ctx.createBufferSource();
    clickNoise.buffer = getNoiseBuffer(ctx);

    const bodyGain = ctx.createGain();
    const subGain = ctx.createGain();
    const clickGain = ctx.createGain();
    const transientGain = ctx.createGain();

    const baseStart = kitId === 'trap_808' ? 175 : kitId === 'house_909' ? 195 : kitId === 'lofi_dust' ? 132 : 162;
    const baseEnd = kitId === 'trap_808' ? 37 : kitId === 'house_909' ? 49 : kitId === 'lofi_dust' ? 52 : 45;
    const decay = kitId === 'trap_808' ? 0.58 : kitId === 'house_909' ? 0.34 : kitId === 'lofi_dust' ? 0.27 : 0.39;

    osc.type = kitId === 'trap_808' ? 'sine' : 'triangle';
    osc.frequency.setValueAtTime(baseStart * pitchRatio, time);
    osc.frequency.exponentialRampToValueAtTime(baseEnd * pitchRatio, time + (kitId === 'trap_808' ? 0.088 : 0.052));

    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(baseEnd * 1.15 * pitchRatio, time);
    subOsc.frequency.exponentialRampToValueAtTime(baseEnd * pitchRatio, time + 0.09);

    bodyGain.gain.setValueAtTime(0.001, time);
    bodyGain.gain.linearRampToValueAtTime(vel * 0.92, time + 0.003);
    bodyGain.gain.exponentialRampToValueAtTime(0.001, time + decay);

    subGain.gain.setValueAtTime(0.001, time);
    subGain.gain.linearRampToValueAtTime(vel * (kitId === 'trap_808' ? 0.55 : 0.3), time + 0.006);
    subGain.gain.exponentialRampToValueAtTime(0.001, time + decay * 0.95);

    clickOsc.type = 'sine';
    clickOsc.frequency.setValueAtTime(kitId === 'house_909' ? 3100 : 1550, time);
    clickOsc.frequency.exponentialRampToValueAtTime(140, time + 0.014);
    clickGain.gain.setValueAtTime(vel * (kitId === 'lofi_dust' ? 0.14 : 0.32), time);
    clickGain.gain.exponentialRampToValueAtTime(0.001, time + 0.019);

    const clickBp = ctx.createBiquadFilter();
    clickBp.type = 'bandpass';
    clickBp.frequency.setValueAtTime(kitId === 'lofi_dust' ? 1200 : 2800, time);
    clickBp.Q.value = 1.2;
    transientGain.gain.setValueAtTime(vel * (kitId === 'lofi_dust' ? 0.08 : 0.18), time);
    transientGain.gain.exponentialRampToValueAtTime(0.001, time + 0.012);

    const shaper = ctx.createWaveShaper();
    shaper.curve = getKickDriveCurve(ctx);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(kitId === 'lofi_dust' ? 1150 : 4800, time);

    const out = ctx.createGain();
    out.gain.value = 0.88;

    osc.connect(bodyGain).connect(shaper);
    subOsc.connect(subGain).connect(shaper);
    clickOsc.connect(clickGain).connect(shaper);
    clickNoise.connect(clickBp).connect(transientGain).connect(shaper);
    shaper.connect(filter).connect(out).connect(destination);

    osc.start(time);
    subOsc.start(time);
    clickOsc.start(time);
    clickNoise.start(time);
    osc.stop(time + decay + 0.04);
    subOsc.stop(time + decay + 0.04);
    clickOsc.stop(time + 0.025);
    clickNoise.stop(time + 0.02);
    return;
  }

  if (rowIndex === 1) {
    // SNARE — tuned shell body + snappy bandpass crack + crisp wire sizzle
    const noise = ctx.createBufferSource();
    noise.buffer = getNoiseBuffer(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(
      (kitId === 'lofi_dust' ? 1350 : kitId === 'trap_808' ? 2750 : kitId === 'boom_bap' ? 1900 : 2200) * pitchRatio,
      time
    );
    bp.Q.setValueAtTime(kitId === 'house_909' ? 0.85 : 1.25, time);

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(240, time);

    const airShelf = ctx.createBiquadFilter();
    airShelf.type = 'highshelf';
    airShelf.frequency.value = 5200;
    airShelf.gain.value = kitId === 'lofi_dust' ? -4 : 3;

    const nGain = ctx.createGain();
    const nDecay = kitId === 'trap_808' ? 0.165 : kitId === 'acoustic_studio' ? 0.25 : 0.195;
    nGain.gain.setValueAtTime(0.001, time);
    nGain.gain.linearRampToValueAtTime(vel * 0.62, time + 0.002);
    nGain.gain.exponentialRampToValueAtTime(0.001, time + nDecay);

    noise.connect(bp).connect(hp).connect(airShelf).connect(nGain).connect(destination);

    // Dual-mode shell body (fundamental + subtle harmonic ring)
    const body = ctx.createOscillator();
    body.type = 'triangle';
    const bodyFreq = (kitId === 'lofi_dust' ? 168 : kitId === 'trap_808' ? 214 : 188) * pitchRatio;
    body.frequency.setValueAtTime(bodyFreq * 1.48, time);
    body.frequency.exponentialRampToValueAtTime(bodyFreq * 0.72, time + 0.058);

    const bGain = ctx.createGain();
    bGain.gain.setValueAtTime(vel * 0.45, time);
    bGain.gain.exponentialRampToValueAtTime(0.001, time + 0.115);

    const ring = ctx.createOscillator();
    ring.type = 'sine';
    ring.frequency.setValueAtTime(bodyFreq * 1.62, time);
    const rGain = ctx.createGain();
    rGain.gain.setValueAtTime(vel * (kitId === 'acoustic_studio' ? 0.14 : 0.08), time);
    rGain.gain.exponentialRampToValueAtTime(0.001, time + 0.085);

    body.connect(bGain).connect(destination);
    ring.connect(rGain).connect(destination);

    noise.start(time);
    noise.stop(time + nDecay + 0.03);
    body.start(time);
    body.stop(time + 0.13);
    ring.start(time);
    ring.stop(time + 0.1);
    return;
  }

  if (rowIndex === 2) {
    // CLAP — stereo-spread multi-burst transient
    const bursts = kitId === 'house_909' ? [0, 0.011, 0.023, 0.036] : [0, 0.009, 0.019];
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime((kitId === 'lofi_dust' ? 1150 : 1720) * pitchRatio, time);
    filter.Q.setValueAtTime(1.35, time);
    filter.connect(destination);

    bursts.forEach((offset, idx) => {
      const n = ctx.createBufferSource();
      n.buffer = getNoiseBuffer(ctx);
      const pan = ctx.createStereoPanner();
      pan.pan.value = idx % 2 === 0 ? -0.18 : 0.18;
      const g = ctx.createGain();
      const isLast = idx === bursts.length - 1;
      const dur = isLast ? 0.2 : 0.018;
      g.gain.setValueAtTime(vel * (isLast ? 0.52 : 0.34), time + offset);
      g.gain.exponentialRampToValueAtTime(0.001, time + offset + dur);
      n.connect(g).connect(pan).connect(filter);
      n.start(time + offset);
      n.stop(time + offset + dur + 0.02);
    });
    return;
  }

  if (rowIndex === 3 || rowIndex === 4) {
    // CLOSED HAT (3) / OPEN HAT (4) — classic 6-oscillator metallic bank + air shimmer
    const isOpen = rowIndex === 4;
    const decay = isOpen
      ? kitId === 'house_909' ? 0.32 : kitId === 'lofi_dust' ? 0.22 : 0.28
      : kitId === 'trap_808' ? 0.045 : 0.06;
    triggerMetallicHatNoise(ctx, destination, time, decay, pitchRatio, vel, isOpen, kitId === 'lofi_dust');
    return;
  }

  // RIM / PERC (5)
  const osc = ctx.createOscillator();
  osc.type = kitId === 'trap_808' ? 'triangle' : 'sine';
  const freq = (kitId === 'lofi_dust' ? 680 : kitId === 'acoustic_studio' ? 860 : 980) * pitchRatio;
  osc.frequency.setValueAtTime(freq, time);
  osc.frequency.exponentialRampToValueAtTime(freq * 0.48, time + 0.032);

  const g = ctx.createGain();
  g.gain.setValueAtTime(vel * 0.42, time);
  g.gain.exponentialRampToValueAtTime(0.001, time + 0.08);

  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.setValueAtTime(freq * 1.12, time);
  bp.Q.setValueAtTime(2.4, time);

  const pan = ctx.createStereoPanner();
  pan.pan.value = 0.22;

  osc.connect(bp).connect(g).connect(pan).connect(destination);
  osc.start(time);
  osc.stop(time + 0.1);
}

export function triggerSynthNote(
  ctx: BaseAudioContext,
  destination: AudioNode,
  midiNote: number,
  settings: SynthSettings,
  startTime: number,
  durationSeconds: number,
  velocity = 0.8
): void {
  const freq = midiToFreq(midiNote);
  const vel = Math.max(0.05, Math.min(1, velocity));
  const atk = Math.max(0.004, settings.attack);
  const dec = Math.max(0.02, settings.decay);
  const sus = Math.max(0.001, settings.sustain);
  const rel = Math.max(0.03, settings.release);
  const noteOff = startTime + Math.max(0.04, durationSeconds);
  const endTime = noteOff + rel + 0.04;

  // Keep bass notes centered in stereo, spread pads/keys/leads naturally wide
  const stereoSpread = settings.presetId === 'sub_bass' ? 0 : Math.min(0.42, settings.detune / 45 + 0.14);

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  const baseCutoff = Math.max(120, Math.min(14000, settings.cutoff));
  const envCutoff = Math.min(16500, baseCutoff * (1.22 + vel * 1.45));
  filter.Q.setValueAtTime(settings.resonance, startTime);
  filter.frequency.setValueAtTime(baseCutoff * 0.52, startTime);
  filter.frequency.linearRampToValueAtTime(envCutoff, startTime + atk);
  filter.frequency.exponentialRampToValueAtTime(Math.max(120, baseCutoff), startTime + atk + dec);

  const amp = ctx.createGain();
  const peakGain = vel * 0.28;
  amp.gain.setValueAtTime(0.0001, startTime);
  amp.gain.linearRampToValueAtTime(peakGain, startTime + atk);
  amp.gain.exponentialRampToValueAtTime(Math.max(0.0005, peakGain * sus), startTime + atk + dec);
  amp.gain.setValueAtTime(Math.max(0.0005, peakGain * sus), noteOff);
  amp.gain.exponentialRampToValueAtTime(0.0001, noteOff + rel);

  const osc1 = ctx.createOscillator();
  osc1.type = settings.waveform;
  osc1.frequency.setValueAtTime(freq, startTime);
  osc1.detune.setValueAtTime(-settings.detune * 0.5, startTime);

  const osc2 = ctx.createOscillator();
  osc2.type = settings.waveform === 'sine' ? 'triangle' : settings.waveform;
  osc2.frequency.setValueAtTime(freq, startTime);
  osc2.detune.setValueAtTime(settings.detune * 0.5, startTime);

  const sub = ctx.createOscillator();
  sub.type = 'sine';
  sub.frequency.setValueAtTime(freq * 0.5, startTime);

  const g1 = ctx.createGain();
  const g2 = ctx.createGain();
  const gSub = ctx.createGain();
  g1.gain.value = 0.52;
  g2.gain.value = 0.48;
  gSub.gain.value = settings.subMix * 0.5;

  const pan1 = ctx.createStereoPanner();
  pan1.pan.value = -stereoSpread;
  const pan2 = ctx.createStereoPanner();
  pan2.pan.value = stereoSpread;

  osc1.connect(g1).connect(pan1).connect(filter);
  osc2.connect(g2).connect(pan2).connect(filter);
  sub.connect(gSub).connect(filter);

  // Glassy FM tine modulator for Electric EP / FM Keys
  if (settings.presetId === 'fm_ep' || settings.presetId === 'rhodes_ep') {
    const fmMod = ctx.createOscillator();
    const fmGain = ctx.createGain();
    fmMod.type = 'sine';
    fmMod.frequency.setValueAtTime(freq * (settings.presetId === 'fm_ep' ? 3 : 2), startTime);
    const modAmt = freq * (settings.presetId === 'fm_ep' ? 1.85 : 0.78) * vel;
    fmGain.gain.setValueAtTime(modAmt, startTime);
    fmGain.gain.exponentialRampToValueAtTime(Math.max(1, modAmt * 0.08), startTime + Math.min(0.65, dec + 0.15));
    fmMod.connect(fmGain).connect(osc1.frequency);
    fmMod.start(startTime);
    fmMod.stop(endTime);
  }

  // Lush 3rd voice octave shimmer for Analog Strings & Warm Pad
  if (settings.presetId === 'analog_strings' || settings.presetId === 'warm_pad') {
    const osc3 = ctx.createOscillator();
    const g3 = ctx.createGain();
    osc3.type = 'sawtooth';
    osc3.frequency.setValueAtTime(freq * (settings.presetId === 'analog_strings' ? 2 : 1), startTime);
    osc3.detune.setValueAtTime(settings.detune * 0.9, startTime);
    g3.gain.value = settings.presetId === 'analog_strings' ? 0.18 : 0.22;
    osc3.connect(g3).connect(filter);
    osc3.start(startTime);
    osc3.stop(endTime);
  }

  // Subtle wow/flutter tape vibrato for Lo-Fi Tape Keys
  if (settings.presetId === 'lofi_tape') {
    const lfo = ctx.createOscillator();
    const lfoDepth = ctx.createGain();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(3.6, startTime);
    lfoDepth.gain.setValueAtTime(11, startTime);
    lfo.connect(lfoDepth);
    lfoDepth.connect(osc1.detune);
    lfoDepth.connect(osc2.detune);
    lfo.start(startTime);
    lfo.stop(endTime);
  }

  filter.connect(amp);
  amp.connect(destination);

  osc1.start(startTime);
  osc2.start(startTime);
  sub.start(startTime);
  osc1.stop(endTime);
  osc2.stop(endTime);
  sub.stop(endTime);
}

export function triggerMetronomeClick(
  ctx: BaseAudioContext,
  destination: AudioNode,
  time: number,
  isDownbeat: boolean
): void {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(isDownbeat ? 1480 : 980, time);
  osc.frequency.exponentialRampToValueAtTime(isDownbeat ? 920 : 620, time + 0.03);
  gain.gain.setValueAtTime(isDownbeat ? 0.24 : 0.14, time);
  gain.gain.exponentialRampToValueAtTime(0.001, time + 0.045);
  osc.connect(gain);
  gain.connect(destination);
  osc.start(time);
  osc.stop(time + 0.055);
}
