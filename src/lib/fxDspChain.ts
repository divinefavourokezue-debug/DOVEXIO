import { AutoPitchSettings, FxSlot } from '../types/fx';
import { AUTOPITCH_EFFECTS_MAP } from './autoPitchCatalog';
import { dbToGain } from './musicTheory';

export interface BuiltFxChain {
  input: AudioNode;
  output: AudioNode;
  dispose: () => void;
}

// ---------- Cached Procedural Curves & Impulse Responses ----------
const irCache = new Map<string, AudioBuffer>();
const curveCache = new Map<string, Float32Array<ArrayBuffer>>();

function makeBuffer(size: number): Float32Array<ArrayBuffer> {
  return new Float32Array(new ArrayBuffer(size * 4));
}

function getSaturationCurve(amount: number, asymmetric = false): Float32Array<ArrayBuffer> {
  const key = `sat_${Math.round(amount * 50)}_${asymmetric ? 1 : 0}`;
  const cached = curveCache.get(key);
  if (cached) return cached;

  const n = 2048;
  const curve = makeBuffer(n);
  const k = 1 + amount * 28;
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    let y = ((1 + k) * x) / (1 + k * Math.abs(x));
    if (asymmetric) {
      y = Math.tanh(y * (1 + amount * 1.4) + (x > 0 ? amount * 0.08 : -amount * 0.02));
    }
    curve[i] = Math.max(-1, Math.min(1, y));
  }
  curveCache.set(key, curve);
  return curve;
}

function getBitcrushCurve(bits: number, drive = 0): Float32Array<ArrayBuffer> {
  const qBits = Math.max(2, Math.min(16, Math.round(bits)));
  const key = `bit_${qBits}_${Math.round(drive * 20)}`;
  const cached = curveCache.get(key);
  if (cached) return cached;

  const n = 2048;
  const curve = makeBuffer(n);
  const levels = Math.pow(2, qBits - 1);
  const gain = 1 + drive * 2.5;
  for (let i = 0; i < n; i++) {
    const raw = ((i * 2) / n - 1) * gain;
    const clamped = Math.max(-1, Math.min(1, raw));
    const crushed = Math.round(clamped * levels) / levels;
    curve[i] = crushed;
  }
  curveCache.set(key, curve);
  return curve;
}

function getWavefoldCurve(drive: number): Float32Array<ArrayBuffer> {
  const key = `fold_${Math.round(drive * 40)}`;
  const cached = curveCache.get(key);
  if (cached) return cached;
  const n = 2048;
  const curve = makeBuffer(n);
  const gain = 1 + drive * 4.2;
  for (let i = 0; i < n; i++) {
    const x = ((i * 2) / n - 1) * gain;
    curve[i] = Math.sin(x * Math.PI * 0.5) * 0.92;
  }
  curveCache.set(key, curve);
  return curve;
}

function getSoftLimiterCurve(): Float32Array<ArrayBuffer> {
  const key = 'soft_lim';
  const cached = curveCache.get(key);
  if (cached) return cached;
  const n = 2048;
  const curve = makeBuffer(n);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    // Linear up to 0.85, gently saturates toward ±0.98 so chains never harsh-clip
    const ax = Math.abs(x);
    if (ax <= 0.85) {
      curve[i] = x;
    } else {
      const sign = x < 0 ? -1 : 1;
      curve[i] = sign * (0.85 + 0.13 * Math.tanh((ax - 0.85) * 7.5));
    }
  }
  curveCache.set(key, curve);
  return curve;
}

function getNoiseGateCurve(thresholdDb: number, reduction: number): Float32Array<ArrayBuffer> {
  const key = `gate_${Math.round(thresholdDb)}_${Math.round(reduction * 20)}`;
  const cached = curveCache.get(key);
  if (cached) return cached;
  const n = 2048;
  const curve = makeBuffer(n);
  const threshLin = Math.pow(10, thresholdDb / 20);
  const floor = Math.max(0.01, 1 - reduction);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    const ax = Math.abs(x);
    if (ax >= threshLin * 1.4) {
      curve[i] = x;
    } else if (ax <= threshLin * 0.5) {
      curve[i] = x * floor;
    } else {
      const t = (ax - threshLin * 0.5) / (threshLin * 0.9);
      const smooth = floor + (1 - floor) * (t * t * (3 - 2 * t));
      curve[i] = x * smooth;
    }
  }
  curveCache.set(key, curve);
  return curve;
}

type ReverbVariant = 'studio' | 'space' | 'spring' | 'vocal' | 'shimmer' | 'room';

function getReverbIR(
  ctx: BaseAudioContext,
  variant: ReverbVariant,
  decaySec: number,
  size = 0.6
): AudioBuffer {
  const sr = ctx.sampleRate;
  const clampedDecay = Math.max(0.25, Math.min(7.5, decaySec));
  const key = `${sr}_${variant}_${Math.round(clampedDecay * 10)}_${Math.round(size * 10)}`;
  const cached = irCache.get(key);
  if (cached) return cached;

  const length = Math.max(512, Math.floor(sr * clampedDecay));
  const buf = ctx.createBuffer(2, length, sr);

  // Deterministic pseudo-random generator for repeatable live/offline renders
  let seed = variant.charCodeAt(0) * 9973 + Math.floor(clampedDecay * 131);
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed / 0xffffffff) * 2 - 1;
  };

  for (let ch = 0; ch < 2; ch++) {
    const data = buf.getChannelData(ch);
    let lp = 0;
    const dampCoeff =
      variant === 'spring'
        ? 0.48
        : variant === 'shimmer'
          ? 0.14
          : variant === 'vocal'
            ? 0.22
            : 0.3;

    for (let i = 0; i < length; i++) {
      const t = i / length;
      const sec = i / sr;
      let env = Math.pow(1 - t, variant === 'space' ? 1.8 : variant === 'shimmer' ? 1.55 : 2.3);

      // Early reflections envelope shaping
      if (variant === 'room' && sec < 0.045) {
        env *= 1.3;
      } else if (variant === 'vocal' && sec < 0.015) {
        env *= 0.25;
      }

      let sample = rand();
      // Metallic chirp modulation for spring tank character
      if (variant === 'spring') {
        const chirp = Math.sin(2 * Math.PI * (340 + 680 * Math.exp(-sec * 5)) * sec + ch * 0.7);
        sample = sample * 0.65 + chirp * 0.35 * Math.exp(-sec * 2.2);
      }
      // Subtle harmonic shimmer glow (octave-like bright crystalline flutter)
      if (variant === 'shimmer') {
        const glow = Math.sin(2 * Math.PI * 1046.5 * sec * (ch === 0 ? 1 : 1.003)) * 0.12;
        const glow2 = Math.sin(2 * Math.PI * 1567.98 * sec * (ch === 0 ? 1.002 : 1)) * 0.08;
        sample = sample * 0.8 + (glow + glow2) * Math.sin(Math.min(1, t * 2) * Math.PI * 0.5);
      }

      lp = lp * dampCoeff + sample * (1 - dampCoeff);
      data[i] = lp * env * (variant === 'room' ? 0.55 : 0.72);
    }

    // Add gentle discrete early reflections scaled by size
    const reflMs = [7, 13, 21, 31, 44, 59].map((m) => m * (0.65 + size * 0.9));
    for (let r = 0; r < reflMs.length; r++) {
      const idx = Math.floor(((reflMs[r] + ch * 2.5) / 1000) * sr);
      if (idx > 0 && idx < length) {
        data[idx] += (ch === 0 ? 1 : -1) * 0.24 * Math.pow(0.76, r);
      }
    }
  }

  irCache.set(key, buf);
  return buf;
}

// ---------- Per-Slot DSP Builders ----------
interface SlotGraph {
  input: AudioNode;
  output: AudioNode;
  cleanup: Array<() => void>;
}

function makeDryWet(
  ctx: BaseAudioContext,
  mix: number,
  buildWet: (wetIn: GainNode, wetOut: GainNode) => void
): SlotGraph {
  const m = Math.max(0, Math.min(1, mix));
  const input = ctx.createGain();
  const output = ctx.createGain();
  const dry = ctx.createGain();
  const wet = ctx.createGain();
  // Constant-power-like musical crossfade
  dry.gain.value = Math.cos(m * Math.PI * 0.5);
  wet.gain.value = Math.sin(m * Math.PI * 0.5);

  const wetIn = ctx.createGain();
  const wetOut = ctx.createGain();
  buildWet(wetIn, wetOut);

  input.connect(dry).connect(output);
  input.connect(wetIn);
  wetOut.connect(wet).connect(output);

  return { input, output, cleanup: [] };
}

function buildSlotNode(
  ctx: BaseAudioContext,
  slot: FxSlot,
  oscList: OscillatorNode[]
): SlotGraph | null {
  if (!slot.enabled) return null;
  const p = slot.params;
  const num = (k: string, fallback: number) =>
    typeof p[k] === 'number' && Number.isFinite(p[k]) ? p[k] : fallback;

  const startOsc = (osc: OscillatorNode) => {
    try {
      osc.start(0);
      oscList.push(osc);
    } catch {
      // ignore if context closed
    }
  };

  switch (slot.effectId) {
    // ================= EQUALIZERS (4) =================
    case 'visual_eq': {
      const hpf = ctx.createBiquadFilter();
      hpf.type = 'highpass';
      hpf.frequency.value = num('hpf', 80);
      hpf.Q.value = 0.7;

      const low = ctx.createBiquadFilter();
      low.type = 'lowshelf';
      low.frequency.value = 140;
      low.gain.value = num('lowGain', 0);

      const lm = ctx.createBiquadFilter();
      lm.type = 'peaking';
      lm.frequency.value = num('lowMidFreq', 400);
      lm.Q.value = 1.1;
      lm.gain.value = num('lowMidGain', 0);

      const hm = ctx.createBiquadFilter();
      hm.type = 'peaking';
      hm.frequency.value = num('highMidFreq', 2800);
      hm.Q.value = 1.0;
      hm.gain.value = num('highMidGain', 0);

      const high = ctx.createBiquadFilter();
      high.type = 'highshelf';
      high.frequency.value = 7500;
      high.gain.value = num('highGain', 0);

      const out = ctx.createGain();
      out.gain.value = dbToGain(num('gain', 0));
      hpf.connect(low).connect(lm).connect(hm).connect(high).connect(out);
      return { input: hpf, output: out, cleanup: [] };
    }

    case 'graphic_eq': {
      const bands: Array<[string, number, BiquadFilterType]> = [
        ['b63', 63, 'lowshelf'],
        ['b160', 160, 'peaking'],
        ['b400', 400, 'peaking'],
        ['b1k', 1000, 'peaking'],
        ['b2k5', 2500, 'peaking'],
        ['b6k3', 6300, 'peaking'],
        ['b16k', 12000, 'highshelf'],
      ];
      let head: AudioNode | null = null;
      let prev: AudioNode | null = null;
      for (const [k, freq, type] of bands) {
        const f = ctx.createBiquadFilter();
        f.type = type;
        f.frequency.value = freq;
        if (type === 'peaking') f.Q.value = 1.3;
        f.gain.value = num(k, 0);
        if (!head) head = f;
        if (prev) prev.connect(f);
        prev = f;
      }
      const out = ctx.createGain();
      out.gain.value = dbToGain(num('gain', 0));
      prev!.connect(out);
      return { input: head!, output: out, cleanup: [] };
    }

    case 'eq3_m': {
      const low = ctx.createBiquadFilter();
      low.type = 'lowshelf';
      low.frequency.value = 180;
      low.gain.value = num('lowGain', 0);

      const mid = ctx.createBiquadFilter();
      mid.type = 'peaking';
      mid.frequency.value = num('midFreq', 1200);
      mid.Q.value = 1.05;
      mid.gain.value = num('midGain', 0);

      const high = ctx.createBiquadFilter();
      high.type = 'highshelf';
      high.frequency.value = 6000;
      high.gain.value = num('highGain', 0);

      const out = ctx.createGain();
      out.gain.value = dbToGain(num('gain', 0));
      low.connect(mid).connect(high).connect(out);
      return { input: low, output: out, cleanup: [] };
    }

    case 'multi_filter': {
      const modeIdx = Math.round(num('mode', 0));
      const types: BiquadFilterType[] = ['lowpass', 'highpass', 'bandpass', 'notch'];
      const fType = types[Math.max(0, Math.min(3, modeIdx))];
      const drive = num('drive', 0);
      return makeDryWet(ctx, num('mix', 1), (wetIn, wetOut) => {
        const flt = ctx.createBiquadFilter();
        flt.type = fType;
        flt.frequency.value = num('frequency', 3200);
        flt.Q.value = num('resonance', 1.4);
        if (drive > 0.02) {
          const sh = ctx.createWaveShaper();
          sh.curve = getSaturationCurve(drive, false);
          wetIn.connect(sh).connect(flt).connect(wetOut);
        } else {
          wetIn.connect(flt).connect(wetOut);
        }
      });
    }

    // ================= DYNAMICS (9) =================
    case 'compressor': {
      return makeDryWet(ctx, num('mix', 1), (wetIn, wetOut) => {
        const c = ctx.createDynamicsCompressor();
        c.threshold.value = num('threshold', -18);
        c.ratio.value = num('ratio', 4);
        c.attack.value = num('attack', 12) / 1000;
        c.release.value = num('release', 160) / 1000;
        c.knee.value = num('knee', 10);
        const makeup = ctx.createGain();
        makeup.gain.value = dbToGain(num('gain', 2));
        wetIn.connect(c).connect(makeup).connect(wetOut);
      });
    }

    case 'fbk_compressor': {
      const sh = ctx.createWaveShaper();
      sh.curve = getSaturationCurve(num('saturation', 0.25) * 0.7, true);
      const c = ctx.createDynamicsCompressor();
      c.threshold.value = num('threshold', -20);
      c.ratio.value = num('ratio', 3.5);
      c.attack.value = num('attack', 20) / 1000;
      c.release.value = num('release', 220) / 1000;
      c.knee.value = 18;
      const out = ctx.createGain();
      out.gain.value = dbToGain(num('gain', 3));
      sh.connect(c).connect(out);
      return { input: sh, output: out, cleanup: [] };
    }

    case 'teclab_ba2a': {
      const pr = num('peakReduction', 0.45);
      const isLim = num('limitMode', 0) >= 0.5;
      return makeDryWet(ctx, num('mix', 1), (wetIn, wetOut) => {
        const c = ctx.createDynamicsCompressor();
        c.threshold.value = -6 - pr * 32;
        c.ratio.value = isLim ? 10 : 3.2;
        c.attack.value = 0.015;
        c.release.value = 0.26;
        c.knee.value = isLim ? 8 : 22;

        const tube = ctx.createWaveShaper();
        tube.curve = getSaturationCurve(num('saturation', 0.22) * 0.75, true);

        const gain = ctx.createGain();
        gain.gain.value = dbToGain(num('gain', 3.5));
        wetIn.connect(c).connect(tube).connect(gain).connect(wetOut);
      });
    }

    case 'multiband_comp': {
      const makeLR = (type: BiquadFilterType, freq: number) => {
        const f = ctx.createBiquadFilter();
        f.type = type;
        f.frequency.value = freq;
        f.Q.value = Math.SQRT1_2;
        return f;
      };
      return makeDryWet(ctx, num('mix', 1), (wetIn, wetOut) => {
        const ratio = num('ratio', 3.2);
        const lowC = ctx.createDynamicsCompressor();
        lowC.threshold.value = num('lowThresh', -20);
        lowC.ratio.value = ratio;
        lowC.attack.value = 0.025;
        lowC.release.value = 0.16;
        const lowG = ctx.createGain();
        lowG.gain.value = dbToGain(num('lowGain', 0));

        const midC = ctx.createDynamicsCompressor();
        midC.threshold.value = num('midThresh', -18);
        midC.ratio.value = ratio;
        midC.attack.value = 0.012;
        midC.release.value = 0.12;

        const hiC = ctx.createDynamicsCompressor();
        hiC.threshold.value = num('highThresh', -20);
        hiC.ratio.value = ratio;
        hiC.attack.value = 0.008;
        hiC.release.value = 0.09;
        const hiG = ctx.createGain();
        hiG.gain.value = dbToGain(num('highGain', 0.5));

        wetIn.connect(makeLR('lowpass', 220)).connect(makeLR('lowpass', 220)).connect(lowC).connect(lowG).connect(wetOut);
        wetIn
          .connect(makeLR('highpass', 220))
          .connect(makeLR('highpass', 220))
          .connect(makeLR('lowpass', 3200))
          .connect(makeLR('lowpass', 3200))
          .connect(midC)
          .connect(wetOut);
        wetIn.connect(makeLR('highpass', 3200)).connect(makeLR('highpass', 3200)).connect(hiC).connect(hiG).connect(wetOut);
      });
    }

    case 'digi_comp': {
      const c = ctx.createDynamicsCompressor();
      c.threshold.value = num('threshold', -22);
      c.ratio.value = num('ratio', 6);
      c.attack.value = num('attack', 3) / 1000;
      c.release.value = num('release', 85) / 1000;
      c.knee.value = 4;
      const out = ctx.createGain();
      out.gain.value = dbToGain(num('gain', 3));
      c.connect(out);
      return { input: c, output: out, cleanup: [] };
    }

    case 'clean_limiter': {
      const inG = ctx.createGain();
      inG.gain.value = dbToGain(num('inputGain', 2));
      const lim = ctx.createDynamicsCompressor();
      lim.threshold.value = num('ceiling', -0.5);
      lim.ratio.value = 20;
      lim.knee.value = 0;
      lim.attack.value = 0.001;
      lim.release.value = num('release', 80) / 1000;
      inG.connect(lim);
      return { input: inG, output: lim, cleanup: [] };
    }

    case 'noise_gate': {
      // Soft downward expander waveshaper curve works cleanly in both live & offline contexts
      const gateShaper = ctx.createWaveShaper();
      gateShaper.curve = getNoiseGateCurve(num('threshold', -40), num('reduction', 0.85));
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 55;
      hp.connect(gateShaper);
      return { input: hp, output: gateShaper, cleanup: [] };
    }

    case 'deesser': {
      return makeDryWet(ctx, num('mix', 1), (wetIn, wetOut) => {
        const notch = ctx.createBiquadFilter();
        notch.type = 'peaking';
        notch.frequency.value = num('frequency', 6800);
        notch.Q.value = num('bandwidth', 3.8);
        notch.gain.value = num('reduction', -5);
        wetIn.connect(notch).connect(wetOut);
      });
    }

    case 'shaper': {
      const atk = num('attack', 0.25);
      const sus = num('sustain', 0);
      const punch = ctx.createBiquadFilter();
      punch.type = 'peaking';
      punch.frequency.value = 2600;
      punch.Q.value = 1.2;
      punch.gain.value = atk * 4.5;

      const c = ctx.createDynamicsCompressor();
      // Positive sustain lifts tail; negative sustain tightens tail
      c.threshold.value = sus >= 0 ? -16 - sus * 16 : -8;
      c.ratio.value = sus >= 0 ? 1 + sus * 4.5 : 1;
      c.attack.value = atk >= 0 ? 0.035 : 0.004;
      c.release.value = sus >= 0 ? 0.22 : 0.06;

      const out = ctx.createGain();
      out.gain.value = dbToGain(num('gain', 0) + (sus > 0 ? sus * 2.5 : 0));
      punch.connect(c).connect(out);
      return { input: punch, output: out, cleanup: [] };
    }

    // ================= REVERB (5) =================
    case 'studio_reverb':
    case 'space_maker':
    case 'spring_reverb':
    case 'vocal_verb':
    case 'shimmer': {
      const variant: ReverbVariant =
        slot.effectId === 'space_maker'
          ? 'space'
          : slot.effectId === 'spring_reverb'
            ? 'spring'
            : slot.effectId === 'vocal_verb'
              ? 'vocal'
              : slot.effectId === 'shimmer'
                ? 'shimmer'
                : 'studio';
      return makeDryWet(ctx, num('mix', 0.25), (wetIn, wetOut) => {
        const pre = ctx.createDelay(0.25);
        pre.delayTime.value = num('preDelay', variant === 'vocal' ? 32 : 12) / 1000;

        const conv = ctx.createConvolver();
        conv.buffer = getReverbIR(ctx, variant, num('decay', 2.1), num('size', 0.65));

        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = variant === 'spring' ? 280 : variant === 'vocal' ? 240 : 180;

        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = num('damping', variant === 'shimmer' ? 10500 : 7500);

        wetIn.connect(pre);
        if (slot.effectId === 'spring_reverb' && num('drive', 0) > 0.05) {
          const spDrive = ctx.createWaveShaper();
          spDrive.curve = getSaturationCurve(num('drive', 0.25) * 0.6, true);
          pre.connect(spDrive).connect(conv);
        } else {
          pre.connect(conv);
        }
        conv.connect(hp).connect(lp);

        if (slot.effectId === 'shimmer') {
          const air = ctx.createBiquadFilter();
          air.type = 'highshelf';
          air.frequency.value = 4200;
          air.gain.value = num('shimmer', 0.65) * 8;
          lp.connect(air).connect(wetOut);
        } else {
          lp.connect(wetOut);
        }
      });
    }

    // ================= DELAY (4) =================
    case 'delay': {
      return makeDryWet(ctx, num('mix', 0.22), (wetIn, wetOut) => {
        const d = ctx.createDelay(2.0);
        d.delayTime.value = Math.max(0.02, Math.min(1.8, num('timeMs', 320) / 1000));
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = num('damping', 4600);
        const fb = ctx.createGain();
        fb.gain.value = Math.min(0.86, num('feedback', 0.35));
        wetIn.connect(d).connect(lp);
        lp.connect(fb).connect(d);
        lp.connect(wetOut);
      });
    }

    case 'd_delay':
    case 'd_delay_pro': {
      return makeDryWet(ctx, num('mix', 0.26), (wetIn, wetOut) => {
        const dL = ctx.createDelay(2.0);
        const dR = ctx.createDelay(2.0);
        dL.delayTime.value = Math.max(0.02, Math.min(1.8, num('timeMs', 260) / 1000));
        dR.delayTime.value = Math.max(0.02, Math.min(1.8, num('timeRMs', 390) / 1000));

        const lpL = ctx.createBiquadFilter();
        const lpR = ctx.createBiquadFilter();
        lpL.type = 'lowpass';
        lpR.type = 'lowpass';
        const damp = num('damping', 4200);
        lpL.frequency.value = damp;
        lpR.frequency.value = damp * 0.9;

        const fbVal = Math.min(0.84, num('feedback', 0.4));
        const crossLR = ctx.createGain();
        const crossRL = ctx.createGain();
        crossLR.gain.value = fbVal;
        crossRL.gain.value = fbVal;

        const width = num('width', 0.9);
        const panL = ctx.createStereoPanner();
        const panR = ctx.createStereoPanner();
        panL.pan.value = -0.78 * width;
        panR.pan.value = 0.78 * width;

        if (slot.effectId === 'd_delay_pro' && num('saturation', 0) > 0.05) {
          const sat = ctx.createWaveShaper();
          sat.curve = getSaturationCurve(num('saturation', 0.25) * 0.65, true);
          wetIn.connect(sat).connect(dL);
        } else {
          wetIn.connect(dL);
        }

        dL.connect(lpL);
        dR.connect(lpR);
        lpL.connect(crossLR).connect(dR);
        lpR.connect(crossRL).connect(dL);
        lpL.connect(panL).connect(wetOut);
        lpR.connect(panR).connect(wetOut);
      });
    }

    case 'filter_echo': {
      return makeDryWet(ctx, num('mix', 0.3), (wetIn, wetOut) => {
        const d = ctx.createDelay(2.0);
        d.delayTime.value = Math.max(0.03, Math.min(1.8, num('timeMs', 360) / 1000));
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = num('frequency', 1450);
        bp.Q.value = num('resonance', 2.6);
        const fb = ctx.createGain();
        fb.gain.value = Math.min(0.85, num('feedback', 0.48));
        wetIn.connect(d).connect(bp);
        bp.connect(fb).connect(d);
        bp.connect(wetOut);
      });
    }

    // ================= DISTORTION (5) =================
    case 'bl_driver': {
      return makeDryWet(ctx, num('mix', 0.65), (wetIn, wetOut) => {
        const sh = ctx.createWaveShaper();
        sh.curve = getSaturationCurve(num('drive', 0.45), true);
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = num('tone', 5400);
        const out = ctx.createGain();
        out.gain.value = dbToGain(num('gain', -1));
        wetIn.connect(sh).connect(lp).connect(out).connect(wetOut);
      });
    }

    case 'valve_screamer': {
      return makeDryWet(ctx, num('mix', 0.7), (wetIn, wetOut) => {
        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 140;
        const mid = ctx.createBiquadFilter();
        mid.type = 'peaking';
        mid.frequency.value = 950;
        mid.Q.value = 1.1;
        mid.gain.value = num('midPush', 3.5);
        const sh = ctx.createWaveShaper();
        sh.curve = getSaturationCurve(Math.min(1, num('drive', 0.5) * 1.15), true);
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = num('tone', 3800);
        const out = ctx.createGain();
        out.gain.value = dbToGain(num('gain', -1.5));
        wetIn.connect(hp).connect(mid).connect(sh).connect(lp).connect(out).connect(wetOut);
      });
    }

    case 'bitcrusher': {
      return makeDryWet(ctx, num('mix', 0.55), (wetIn, wetOut) => {
        const sh = ctx.createWaveShaper();
        sh.curve = getBitcrushCurve(num('bits', 7), num('drive', 0.3));
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = num('tone', 6500);
        wetIn.connect(sh).connect(lp).connect(wetOut);
      });
    }

    case 'bit_bandit': {
      return makeDryWet(ctx, num('mix', 0.45), (wetIn, wetOut) => {
        const fold = ctx.createWaveShaper();
        fold.curve = getWavefoldCurve(num('drive', 0.6));
        const crush = ctx.createWaveShaper();
        crush.curve = getBitcrushCurve(num('bits', 5), num('drive', 0.6) * 0.4);
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = num('tone', 4800);
        const trim = ctx.createGain();
        trim.gain.value = 0.72;
        wetIn.connect(fold).connect(crush).connect(lp).connect(trim).connect(wetOut);
      });
    }

    case 'exciter': {
      const input = ctx.createGain();
      const output = ctx.createGain();
      input.connect(output); // Full dry signal preserved
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = num('frequency', 3400);
      const sh = ctx.createWaveShaper();
      sh.curve = getSaturationCurve(num('drive', 0.45), true);
      const excGain = ctx.createGain();
      excGain.gain.value = num('mix', 0.4) * 0.48;
      input.connect(hp).connect(sh).connect(excGain).connect(output);
      return { input, output, cleanup: [] };
    }

    // ================= MODULATION (4) =================
    case 'dimension_b':
    case 'st_chorus': {
      return makeDryWet(ctx, num('mix', 0.42), (wetIn, wetOut) => {
        const rate = num('rate', slot.effectId === 'dimension_b' ? 0.42 : 0.85);
        const depth = num('depth', 0.52);
        const width = slot.effectId === 'dimension_b' ? 0.92 : num('width', 0.85);
        const dL = ctx.createDelay(0.08);
        const dR = ctx.createDelay(0.08);
        dL.delayTime.value = 0.012;
        dR.delayTime.value = 0.019;

        const lfo = ctx.createOscillator();
        lfo.type = 'sine';
        lfo.frequency.value = rate;
        const gL = ctx.createGain();
        const gR = ctx.createGain();
        gL.gain.value = depth * 0.004;
        gR.gain.value = -depth * 0.004;
        lfo.connect(gL).connect(dL.delayTime);
        lfo.connect(gR).connect(dR.delayTime);
        startOsc(lfo);

        const pL = ctx.createStereoPanner();
        const pR = ctx.createStereoPanner();
        pL.pan.value = -0.8 * width;
        pR.pan.value = 0.8 * width;
        wetIn.connect(dL).connect(pL).connect(wetOut);
        wetIn.connect(dR).connect(pR).connect(wetOut);
      });
    }

    case 'phase_45': {
      return makeDryWet(ctx, num('mix', 0.5), (wetIn, wetOut) => {
        const stages: BiquadFilterNode[] = [];
        for (let i = 0; i < 4; i++) {
          const ap = ctx.createBiquadFilter();
          ap.type = 'allpass';
          ap.frequency.value = 600 + i * 380;
          ap.Q.value = 1.4;
          stages.push(ap);
        }
        wetIn.connect(stages[0]);
        stages[0].connect(stages[1]).connect(stages[2]).connect(stages[3]);

        const fb = ctx.createGain();
        fb.gain.value = Math.min(0.75, num('feedback', 0.35));
        stages[3].connect(fb).connect(stages[0]);
        stages[3].connect(wetOut);

        const lfo = ctx.createOscillator();
        lfo.type = 'sine';
        lfo.frequency.value = num('rate', 0.65);
        const mod = ctx.createGain();
        mod.gain.value = num('depth', 0.68) * 1400;
        lfo.connect(mod);
        stages.forEach((ap) => mod.connect(ap.frequency));
        startOsc(lfo);
      });
    }

    case 'vibetoo': {
      return makeDryWet(ctx, num('mix', 0.6), (wetIn, wetOut) => {
        const d = ctx.createDelay(0.05);
        d.delayTime.value = 0.008;
        const lfo = ctx.createOscillator();
        lfo.type = 'sine';
        lfo.frequency.value = num('rate', 3.4);
        const mod = ctx.createGain();
        mod.gain.value = num('depth', 0.45) * 0.0028;
        lfo.connect(mod).connect(d.delayTime);
        startOsc(lfo);
        wetIn.connect(d).connect(wetOut);
      });
    }

    // ================= CREATIVE (3) =================
    case 'gater': {
      return makeDryWet(ctx, num('mix', 0.75), (wetIn, wetOut) => {
        const gate = ctx.createGain();
        const depth = num('depth', 0.85);
        gate.gain.value = 1 - depth * 0.5;
        const lfo = ctx.createOscillator();
        lfo.type = num('smooth', 0.25) > 0.55 ? 'sine' : 'square';
        lfo.frequency.value = num('rate', 6);
        const lfoGain = ctx.createGain();
        lfoGain.gain.value = depth * 0.5;
        lfo.connect(lfoGain).connect(gate.gain);
        startOsc(lfo);
        wetIn.connect(gate).connect(wetOut);
      });
    }

    case 'stereo_spreader': {
      return makeDryWet(ctx, num('mix', 0.7), (wetIn, wetOut) => {
        const lowCut = num('lowCut', 220);
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = lowCut;
        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = lowCut;

        const dR = ctx.createDelay(0.06);
        dR.delayTime.value = num('spreadMs', 11) / 1000;
        const width = num('width', 0.65);
        const pL = ctx.createStereoPanner();
        const pR = ctx.createStereoPanner();
        pL.pan.value = -0.82 * width;
        pR.pan.value = 0.82 * width;

        wetIn.connect(lp).connect(wetOut);
        wetIn.connect(hp);
        hp.connect(pL).connect(wetOut);
        hp.connect(dR).connect(pR).connect(wetOut);
      });
    }

    case 'tape_simulator': {
      return makeDryWet(ctx, num('mix', 0.85), (wetIn, wetOut) => {
        const bump = ctx.createBiquadFilter();
        bump.type = 'lowshelf';
        bump.frequency.value = 110;
        bump.gain.value = num('saturation', 0.42) * 3.5;

        const sat = ctx.createWaveShaper();
        sat.curve = getSaturationCurve(num('saturation', 0.42) * 0.85, true);

        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = num('tone', 9200);

        const flutterD = ctx.createDelay(0.04);
        flutterD.delayTime.value = 0.004;
        const lfo = ctx.createOscillator();
        lfo.type = 'sine';
        lfo.frequency.value = 1.9;
        const mod = ctx.createGain();
        mod.gain.value = num('flutter', 0.22) * 0.0014;
        lfo.connect(mod).connect(flutterD.delayTime);
        startOsc(lfo);

        wetIn.connect(bump).connect(sat).connect(flutterD).connect(lp).connect(wetOut);
      });
    }

    // ================= ONE KNOB (8) =================
    case 'ok_brighter': {
      const a = num('amount', 0.45);
      const air = ctx.createBiquadFilter();
      air.type = 'highshelf';
      air.frequency.value = 5200;
      air.gain.value = a * 7.5;
      const pres = ctx.createBiquadFilter();
      pres.type = 'peaking';
      pres.frequency.value = 3200;
      pres.Q.value = 1.0;
      pres.gain.value = a * 3.2;
      air.connect(pres);
      return { input: air, output: pres, cleanup: [] };
    }

    case 'ok_echo': {
      const a = num('amount', 0.35);
      return makeDryWet(ctx, a * 0.65, (wetIn, wetOut) => {
        const dL = ctx.createDelay(1.5);
        const dR = ctx.createDelay(1.5);
        dL.delayTime.value = 0.25;
        dR.delayTime.value = 0.375;
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 4200;
        const fb = ctx.createGain();
        fb.gain.value = 0.18 + a * 0.42;
        const pL = ctx.createStereoPanner();
        const pR = ctx.createStereoPanner();
        pL.pan.value = -0.7;
        pR.pan.value = 0.7;
        wetIn.connect(dL).connect(lp);
        lp.connect(fb).connect(dR).connect(pR).connect(wetOut);
        lp.connect(pL).connect(wetOut);
      });
    }

    case 'ok_punchy': {
      const a = num('amount', 0.45);
      const c = ctx.createDynamicsCompressor();
      c.threshold.value = -8 - a * 18;
      c.ratio.value = 1.8 + a * 3.6;
      c.attack.value = 0.025;
      c.release.value = 0.09;
      const eq = ctx.createBiquadFilter();
      eq.type = 'peaking';
      eq.frequency.value = 2400;
      eq.Q.value = 1.1;
      eq.gain.value = a * 3.5;
      const out = ctx.createGain();
      out.gain.value = dbToGain(a * 2.5);
      c.connect(eq).connect(out);
      return { input: c, output: out, cleanup: [] };
    }

    case 'ok_room': {
      const a = num('amount', 0.35);
      return makeDryWet(ctx, a * 0.52, (wetIn, wetOut) => {
        const conv = ctx.createConvolver();
        conv.buffer = getReverbIR(ctx, 'room', 0.65 + a * 0.9, 0.5);
        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 220;
        wetIn.connect(conv).connect(hp).connect(wetOut);
      });
    }

    case 'ok_toasty': {
      const a = num('amount', 0.4);
      const body = ctx.createBiquadFilter();
      body.type = 'lowshelf';
      body.frequency.value = 220;
      body.gain.value = a * 2.8;
      const sat = ctx.createWaveShaper();
      sat.curve = getSaturationCurve(a * 0.72, true);
      body.connect(sat);
      return { input: body, output: sat, cleanup: [] };
    }

    case 'ok_bassy': {
      const a = num('amount', 0.45);
      const sub = ctx.createBiquadFilter();
      sub.type = 'lowshelf';
      sub.frequency.value = 110;
      sub.gain.value = a * 7.5;
      const sat = ctx.createWaveShaper();
      sat.curve = getSaturationCurve(a * 0.4, false);
      sub.connect(sat);
      return { input: sub, output: sat, cleanup: [] };
    }

    case 'ok_leveller': {
      const a = num('amount', 0.45);
      const c = ctx.createDynamicsCompressor();
      c.threshold.value = -8 - a * 24;
      c.ratio.value = 2 + a * 4.5;
      c.attack.value = 0.012;
      c.release.value = 0.18;
      c.knee.value = 18;
      const out = ctx.createGain();
      out.gain.value = dbToGain(a * 3.8);
      c.connect(out);
      return { input: c, output: out, cleanup: [] };
    }

    case 'ok_dirty': {
      const a = num('amount', 0.4);
      const sh = ctx.createWaveShaper();
      sh.curve = getSaturationCurve(a * 0.95, true);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 11000 - a * 5800;
      const mid = ctx.createBiquadFilter();
      mid.type = 'peaking';
      mid.frequency.value = 1450;
      mid.gain.value = a * 4.0;
      sh.connect(mid).connect(lp);
      return { input: sh, output: lp, cleanup: [] };
    }

    default:
      return null;
  }
}

/**
 * Builds a complete, real Web Audio DSP insert chain (plus optional AutoPitch vocal character)
 * usable identically in both live AudioContext and OfflineAudioContext WAV rendering.
 */
export function buildFxDspChain(
  ctx: BaseAudioContext,
  slots: FxSlot[] | undefined,
  fxMix = 1.0,
  autoPitch?: AutoPitchSettings
): BuiltFxChain {
  const input = ctx.createGain();
  const output = ctx.createGain();
  const oscList: OscillatorNode[] = [];
  const cleanupFns: Array<() => void> = [];

  const activeSlots = (slots ?? []).filter((s) => s.enabled);
  const hasAutoPitchFlavor = Boolean(autoPitch);

  if (activeSlots.length === 0 && !hasAutoPitchFlavor) {
    input.connect(output);
    return {
      input,
      output,
      dispose: () => {
        try {
          input.disconnect();
          output.disconnect();
        } catch {
          // ignore
        }
      },
    };
  }

  const mix = Math.max(0, Math.min(1, fxMix));
  const dryGain = ctx.createGain();
  dryGain.gain.value = Math.cos(mix * Math.PI * 0.5);
  const wetGain = ctx.createGain();
  wetGain.gain.value = Math.sin(mix * Math.PI * 0.5);

  input.connect(dryGain).connect(output);

  let tail: AudioNode = input;

  // Optional AutoPitch vocal character stage (formant tilt, telephone bandpass, ring-mod robot,
  // shimmer air, stereo harmony double, bitcrush grit)
  if (autoPitch) {
    const def = AUTOPITCH_EFFECTS_MAP[autoPitch.effectId];
    if (def) {
      const f = def.flavor;
      // Formant tonal tilt via paired peaking filters (zero latency, sounds musical on vocals)
      if (Math.abs(autoPitch.formant) > 0.25) {
        const shiftRatio = Math.pow(2, autoPitch.formant / 24);
        const f1 = ctx.createBiquadFilter();
        f1.type = 'peaking';
        f1.frequency.value = Math.max(250, Math.min(3500, 750 * shiftRatio));
        f1.Q.value = 1.2;
        f1.gain.value = autoPitch.formant > 0 ? 4.2 : 3.2;

        const f2 = ctx.createBiquadFilter();
        f2.type = 'highshelf';
        f2.frequency.value = 3400;
        f2.gain.value = Math.max(-7, Math.min(7, autoPitch.formant * 0.65));

        tail.connect(f1).connect(f2);
        tail = f2;
      }

      if (f.bandpassTelephone) {
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 1480;
        bp.Q.value = 1.6;
        tail.connect(bp);
        tail = bp;
      }

      if (f.drive && f.drive > 0.05) {
        const d = ctx.createWaveShaper();
        d.curve = getSaturationCurve(f.drive * 0.65, true);
        tail.connect(d);
        tail = d;
      }

      if (f.bitCrush && f.bitCrush > 0.05) {
        const bc = ctx.createWaveShaper();
        bc.curve = getBitcrushCurve(Math.round(12 - f.bitCrush * 7), f.bitCrush * 0.3);
        tail.connect(bc);
        tail = bc;
      }

      if (f.ringModHz && f.ringModMix) {
        const rmSum = ctx.createGain();
        const dryRm = ctx.createGain();
        dryRm.gain.value = 1 - f.ringModMix * 0.6;
        const wetRm = ctx.createGain();
        wetRm.gain.value = f.ringModMix;
        const carrier = ctx.createOscillator();
        carrier.type = 'sine';
        carrier.frequency.value = f.ringModHz;
        const modGain = ctx.createGain();
        modGain.gain.value = 0;
        carrier.connect(modGain.gain);
        try {
          carrier.start(0);
          oscList.push(carrier);
        } catch {
          // ignore
        }
        tail.connect(dryRm).connect(rmSum);
        tail.connect(modGain).connect(wetRm).connect(rmSum);
        tail = rmSum;
      }

      // Harmony / Stereo Duet Width layer
      const harmLevel = Math.max(0, Math.min(1, autoPitch.harmonyLevel));
      const chAmt = Math.max(f.chorus ?? 0, harmLevel * 0.45);
      if (chAmt > 0.06) {
        const sum = ctx.createGain();
        const dL = ctx.createDelay(0.08);
        const dR = ctx.createDelay(0.08);
        dL.delayTime.value = 0.011;
        dR.delayTime.value = 0.019;
        const lfo = ctx.createOscillator();
        lfo.type = 'sine';
        lfo.frequency.value = 0.55;
        const gL = ctx.createGain();
        const gR = ctx.createGain();
        gL.gain.value = 0.0018 * (1 + harmLevel);
        gR.gain.value = -0.0018 * (1 + harmLevel);
        lfo.connect(gL).connect(dL.delayTime);
        lfo.connect(gR).connect(dR.delayTime);
        try {
          lfo.start(0);
          oscList.push(lfo);
        } catch {
          // ignore
        }
        const pL = ctx.createStereoPanner();
        const pR = ctx.createStereoPanner();
        pL.pan.value = -0.78;
        pR.pan.value = 0.78;
        const hw = ctx.createGain();
        hw.gain.value = chAmt * 0.52;
        tail.connect(sum);
        tail.connect(dL).connect(pL).connect(hw);
        tail.connect(dR).connect(pR).connect(hw);
        hw.connect(sum);
        tail = sum;
      }

      if (f.shimmerBoost && f.shimmerBoost > 0.05) {
        const air = ctx.createBiquadFilter();
        air.type = 'highshelf';
        air.frequency.value = 5200;
        air.gain.value = f.shimmerBoost * 6.5;
        tail.connect(air);
        tail = air;
      }
    }
  }

  for (const slot of activeSlots) {
    const built = buildSlotNode(ctx, slot, oscList);
    if (!built) continue;
    tail.connect(built.input);
    tail = built.output;
    cleanupFns.push(...built.cleanup);
  }

  // Gentle anti-clipping soft limiter on the processed wet bus
  const safetyLim = ctx.createWaveShaper();
  safetyLim.curve = getSoftLimiterCurve();
  tail.connect(safetyLim).connect(wetGain).connect(output);

  const dispose = () => {
    for (const osc of oscList) {
      try {
        osc.stop();
        osc.disconnect();
      } catch {
        // ignore already stopped
      }
    }
    cleanupFns.forEach((fn) => fn());
    try {
      input.disconnect();
      dryGain.disconnect();
      wetGain.disconnect();
      safetyLim.disconnect();
      output.disconnect();
    } catch {
      // ignore
    }
  };

  return { input, output, dispose };
}

/**
 * Generates a compact JSON signature so the live audio engine only rebuilds a track's
 * DSP insert graph when its slots, enabled states, params, mix, or AutoPitch settings change.
 */
export function computeFxChainSignature(
  slots: FxSlot[] | undefined,
  fxMix: number | undefined,
  autoPitch: AutoPitchSettings | undefined,
  bypassed: boolean
): string {
  if (bypassed) return 'BYPASSED';
  const s = (slots ?? [])
    .map((x) => `${x.id}:${x.effectId}:${x.enabled ? 1 : 0}:${JSON.stringify(x.params)}`)
    .join('|');
  const ap = autoPitch
    ? `${autoPitch.effectId}:${autoPitch.formant.toFixed(1)}:${autoPitch.harmonyLevel.toFixed(2)}:${autoPitch.harmonyInterval}`
    : '';
  return `${(fxMix ?? 1).toFixed(2)}#${ap}#${s}`;
}
