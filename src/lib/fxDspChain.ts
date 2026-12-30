import { AutoPitchSettings, FxSlot } from '../types/fx';
import { RootKey, ScaleType } from '../types/studio';
import { AUTOPITCH_EFFECTS_MAP } from './autoPitchCatalog';
import {
  createDenoiserWorkletNodeSync,
  createDynamicDeEsserWorkletNodeSync,
  createTrackAutoPitchWorkletNodeSync,
  updateWorkletScale,
} from './livePitchWorklet';
import { dbToGain } from './musicTheory';

export interface BuiltFxChain {
  input: GainNode;
  output: GainNode;
  autoPitchNode: AudioWorkletNode | null;
  dispose: () => void;
}

// ---------- Cached Procedural Curves & Impulse Responses (bounded) ----------
const MAX_IR_CACHE_ENTRIES = 16;
const MAX_CURVE_CACHE_ENTRIES = 64;
const irCache = new Map<string, AudioBuffer>();
const curveCache = new Map<string, Float32Array<ArrayBuffer>>();

function setBounded<T>(cache: Map<string, T>, key: string, value: T, maxSize: number): void {
  if (cache.has(key)) {
    cache.delete(key);
  } else if (cache.size >= maxSize) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, value);
}

function makeBuffer(size: number): Float32Array<ArrayBuffer> {
  return new Float32Array(new ArrayBuffer(size * 4));
}

/**
 * Lightweight factory wrapper that records every Web Audio node created while building
 * an FX chain so dispose() reliably disconnects 100% of intermediate nodes and breaks
 * every feedback loop without altering DSP routing or sound character.
 */
function createTrackedContext(rawCtx: BaseAudioContext, createdNodes: AudioNode[]): BaseAudioContext {
  const track = <T extends AudioNode>(node: T): T => {
    createdNodes.push(node);
    return node;
  };
  return {
    get sampleRate() {
      return rawCtx.sampleRate;
    },
    get currentTime() {
      return rawCtx.currentTime;
    },
    get destination() {
      return rawCtx.destination;
    },
    createGain: () => track(rawCtx.createGain()),
    createBiquadFilter: () => track(rawCtx.createBiquadFilter()),
    createDynamicsCompressor: () => track(rawCtx.createDynamicsCompressor()),
    createWaveShaper: () => track(rawCtx.createWaveShaper()),
    createDelay: (maxDelayTime?: number) => track(rawCtx.createDelay(maxDelayTime)),
    createConvolver: () => track(rawCtx.createConvolver()),
    createStereoPanner: () => track(rawCtx.createStereoPanner()),
    createOscillator: () => track(rawCtx.createOscillator()),
    createBufferSource: () => track(rawCtx.createBufferSource()),
    createChannelSplitter: (numberOfOutputs?: number) =>
      track(rawCtx.createChannelSplitter(numberOfOutputs)),
    createChannelMerger: (numberOfInputs?: number) =>
      track(rawCtx.createChannelMerger(numberOfInputs)),
    createBuffer: (numberOfChannels: number, length: number, sampleRate: number) =>
      rawCtx.createBuffer(numberOfChannels, length, sampleRate),
  } as unknown as BaseAudioContext;
}

function computeCompAutoMakeupDb(thresholdDb: number, ratio: number): number {
  if (ratio <= 1.05 || thresholdDb >= -4) return 0;
  return Math.min(11, Math.max(0, -thresholdDb - 6) * (1 - 1 / Math.max(1.05, ratio)) * 0.5);
}

function getSaturationCurve(amount: number, asymmetric = false): Float32Array<ArrayBuffer> {
  const drive = Math.max(0, Math.min(1, amount));
  const key = `sat_${drive <= 0.008 ? 0 : Math.round(drive * 100)}_${asymmetric ? 1 : 0}`;
  const cached = curveCache.get(key);
  if (cached) return cached;

  const n = 2049;
  const mid = (n - 1) >> 1;
  const curve = makeBuffer(n);
  if (drive <= 0.008) {
    for (let i = 0; i < n; i++) {
      curve[i] = (i * 2) / (n - 1) - 1;
    }
    curve[mid] = 0;
    setBounded(curveCache, key, curve, MAX_CURVE_CACHE_ENTRIES);
    return curve;
  }

  const k = 1 + drive * 4.4;
  const bias = asymmetric ? drive * 0.11 : 0;
  const tanhBias = Math.tanh(bias);
  const slope0 = Math.max(1e-4, k * (1 - tanhBias * tanhBias));
  const blend = drive * 0.68;

  for (let i = 0; i < n; i++) {
    const x = (i * 2) / (n - 1) - 1;
    const raw = Math.tanh(x * k + bias) - tanhBias;
    const unitySoft = raw / slope0;
    curve[i] = Math.max(-1, Math.min(1, x * (1 - blend) + unitySoft * blend));
  }
  curve[mid] = 0;
  setBounded(curveCache, key, curve, MAX_CURVE_CACHE_ENTRIES);
  return curve;
}

function getBitcrushCurve(bits: number, drive = 0): Float32Array<ArrayBuffer> {
  const qBits = Math.max(2, Math.min(16, Math.round(bits)));
  const key = `bit_${qBits}_${Math.round(drive * 20)}`;
  const cached = curveCache.get(key);
  if (cached) return cached;

  const n = 2049;
  const mid = (n - 1) >> 1;
  const curve = makeBuffer(n);
  const levels = Math.pow(2, qBits - 1);
  const gain = 1 + drive * 1.4;
  const lowKnee = 0.008;
  const highKnee = 0.04;
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / (n - 1) - 1;
    const ax = Math.abs(x);
    if (ax <= lowKnee) {
      curve[i] = x;
      continue;
    }
    const clamped = Math.max(-1, Math.min(1, x * gain));
    const crushed = Math.round(clamped * levels) / levels;
    if (ax >= highKnee) {
      curve[i] = crushed;
    } else {
      const t = (ax - lowKnee) / (highKnee - lowKnee);
      const s = t * t * (3 - 2 * t);
      curve[i] = x * (1 - s) + crushed * s;
    }
  }
  curve[mid] = 0;
  setBounded(curveCache, key, curve, MAX_CURVE_CACHE_ENTRIES);
  return curve;
}

function getWavefoldCurve(drive: number): Float32Array<ArrayBuffer> {
  const key = `fold_${Math.round(drive * 40)}`;
  const cached = curveCache.get(key);
  if (cached) return cached;
  const n = 2049;
  const mid = (n - 1) >> 1;
  const curve = makeBuffer(n);
  const gain = 1 + drive * 3.2;
  const lowKnee = 0.01;
  const highKnee = 0.045;
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / (n - 1) - 1;
    const ax = Math.abs(x);
    if (ax <= lowKnee) {
      curve[i] = x;
      continue;
    }
    const folded = Math.sin(x * gain * Math.PI * 0.5) * 0.92;
    if (ax >= highKnee) {
      curve[i] = folded;
    } else {
      const t = (ax - lowKnee) / (highKnee - lowKnee);
      const s = t * t * (3 - 2 * t);
      curve[i] = x * (1 - s) + folded * s;
    }
  }
  curve[mid] = 0;
  setBounded(curveCache, key, curve, MAX_CURVE_CACHE_ENTRIES);
  return curve;
}

function getSoftLimiterCurve(): Float32Array<ArrayBuffer> {
  const key = 'soft_lim';
  const cached = curveCache.get(key);
  if (cached) return cached;
  const n = 2049;
  const mid = (n - 1) >> 1;
  const curve = makeBuffer(n);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / (n - 1) - 1;
    const ax = Math.abs(x);
    if (ax <= 0.85) {
      curve[i] = x;
    } else {
      const sign = x < 0 ? -1 : 1;
      curve[i] = sign * (0.85 + 0.13 * Math.tanh((ax - 0.85) * 7.5));
    }
  }
  curve[mid] = 0;
  setBounded(curveCache, key, curve, MAX_CURVE_CACHE_ENTRIES);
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
  const clampedDecay = Math.max(0.25, Math.min(3.2, decaySec));
  const key = `${sr}_${variant}_${Math.round(clampedDecay * 10)}_${Math.round(size * 10)}`;
  const cached = irCache.get(key);
  if (cached) return cached;

  const length = Math.max(512, Math.floor(sr * clampedDecay));
  const buf = ctx.createBuffer(2, length, sr);

  let seed = variant.charCodeAt(0) * 9973 + Math.floor(clampedDecay * 131);
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0xffffffff;
  };

  for (let ch = 0; ch < 2; ch++) {
    const data = buf.getChannelData(ch);
    let lp = 0;
    let lp2 = 0;
    const baseDamp =
      variant === 'spring'
        ? 0.56
        : variant === 'shimmer'
          ? 0.28
          : variant === 'vocal'
            ? 0.36
            : 0.4;

    let maxAbs = 0;
    for (let i = 0; i < length; i++) {
      const t = i / length;
      const sec = i / sr;
      let env = Math.pow(1 - t, variant === 'space' ? 1.85 : variant === 'shimmer' ? 1.7 : 2.3);

      if (sec < 0.012) {
        env *= sec / 0.012;
      } else if (variant === 'room' && sec < 0.045) {
        env *= 1.15;
      } else if (variant === 'vocal' && sec < 0.02) {
        env *= 0.4;
      }

      // Sparse velvet excitation reduces harsh static hiss for glossy BandLab-like tails
      const r = rand();
      let sample =
        variant === 'vocal' || variant === 'shimmer' || variant === 'space'
          ? r < 0.28 ? (rand() * 2 - 1) * 1.4 : 0
          : (rand() + rand() - 1) * 0.9;

      if (variant === 'spring' && sec < 0.32) {
        const chirp = Math.sin(2 * Math.PI * (330 + 480 * Math.exp(-sec * 6.5)) * sec + ch * 0.7);
        sample = sample * 0.8 + chirp * 0.2 * Math.exp(-sec * 5.2);
      }
      if (variant === 'shimmer') {
        const bloom = Math.sin(Math.min(1, t * 3) * Math.PI * 0.5);
        sample *= 0.68 + 0.32 * bloom;
      }

      const d = Math.min(0.92, baseDamp + t * 0.38);
      lp = lp * d + sample * (1 - d);
      lp2 = lp2 * (d * 0.6) + lp * (1 - d * 0.6);
      const val = lp2 * env * (variant === 'room' ? 0.55 : 0.74);
      data[i] = val;
      const a = Math.abs(val);
      if (a > maxAbs) maxAbs = a;
    }

    const reflMs = [7, 14, 22, 32, 46, 61].map((m) => m * (0.65 + size * 0.9));
    for (let r = 0; r < reflMs.length; r++) {
      const idx = Math.floor(((reflMs[r] + ch * 2.5) / 1000) * sr);
      if (idx > 0 && idx + 1 < length) {
        const tap = (ch === 0 ? 1 : -1) * 0.08 * Math.pow(0.74, r);
        data[idx] += tap * 0.6;
        data[idx + 1] += tap * 0.4;
      }
    }

    const peak = Math.max(maxAbs, 0.001);
    const norm = 0.6 / peak;
    if (norm < 1.5) {
      for (let i = 0; i < length; i++) {
        data[i] *= norm;
      }
    }
  }

  setBounded(irCache, key, buf, MAX_IR_CACHE_ENTRIES);
  return buf;
}

/**
 * 6-Line Modulated Velvet FDN Stereo Reverb Tank for real-time playback:
 *  - Pre-delay + 2 cascaded input allpass diffusers smear transients into a glossy cushion
 *  - 6 mutually-prime delay loops modulated gently by quadrature slow LFOs (±0.34 ms @ 0.41/0.63 Hz)
 *    completely eliminate metallic ringing & flutter!
 *  - Dual-pole HF silk damping inside each loop so tails bloom warm & expensive
 */
function buildLiveReverbTank(
  ctx: BaseAudioContext,
  variant: ReverbVariant,
  decaySec: number,
  size: number,
  dampingHz: number,
  preDelaySec: number,
  oscList: OscillatorNode[],
  cleanup: Array<() => void>
): { input: AudioNode; output: AudioNode } {
  const input = ctx.createGain();
  const output = ctx.createGain();
  const pre = ctx.createDelay(0.25);
  pre.delayTime.value = Math.max(0.002, Math.min(0.18, preDelaySec));

  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = variant === 'spring' ? 280 : variant === 'vocal' ? 230 : 175;
  hp.Q.value = 0.707;

  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = Math.max(1200, Math.min(12000, dampingHz));
  lp.Q.value = 0.65;

  input.connect(pre).connect(hp);

  const diff1 = ctx.createBiquadFilter();
  diff1.type = 'allpass';
  diff1.frequency.value = variant === 'room' ? 920 : 620;
  diff1.Q.value = 0.74;
  const diff2 = ctx.createBiquadFilter();
  diff2.type = 'allpass';
  diff2.frequency.value = variant === 'room' ? 2150 : 1640;
  diff2.Q.value = 0.74;
  hp.connect(diff1).connect(diff2);

  const clampedDecay = Math.max(0.25, Math.min(5.2, decaySec));
  const sz = 0.62 + Math.max(0, Math.min(1, size)) * 0.76;

  // 6 mutually-prime delay lengths erase metallic periodicity completely
  const baseTimes =
    variant === 'room'
      ? [0.0137, 0.0181, 0.0239, 0.0293, 0.0359, 0.0431]
      : variant === 'spring'
        ? [0.0191, 0.0263, 0.0337, 0.0419, 0.0499, 0.0587]
        : [0.0211, 0.0277, 0.0353, 0.0433, 0.0521, 0.0613];

  const baseFb = Math.min(0.84, Math.max(0.24, 0.34 + (clampedDecay / 5.2) * 0.45));
  const tapGainVal = variant === 'room' ? 0.19 : variant === 'spring' ? 0.2 : 0.21;

  // Gentle quadrature modulation prevents static ringing without audible chorus detuning
  const lfoA = ctx.createOscillator();
  lfoA.type = 'sine';
  lfoA.frequency.value = 0.41;
  const lfoB = ctx.createOscillator();
  lfoB.type = 'sine';
  lfoB.frequency.value = 0.63;
  try {
    lfoA.start(0);
    lfoB.start(0);
    oscList.push(lfoA, lfoB);
  } catch {
    // ignore
  }

  const nodesToDisconnect: AudioNode[] = [input, output, pre, hp, diff1, diff2, lp, lfoA, lfoB];
  const delays: DelayNode[] = [];
  const damps: BiquadFilterNode[] = [];

  for (let i = 0; i < 6; i++) {
    const delay = ctx.createDelay(0.22);
    delay.delayTime.value = Math.min(0.18, baseTimes[i] * sz);

    const modGain = ctx.createGain();
    modGain.gain.value = (i % 2 === 0 ? 1 : -1) * 0.00032;
    (i < 3 ? lfoA : lfoB).connect(modGain).connect(delay.delayTime);

    const damp = ctx.createBiquadFilter();
    damp.type = 'lowpass';
    damp.frequency.value = Math.max(1100, Math.min(9200, dampingHz * (0.72 + i * 0.06)));

    const fb = ctx.createGain();
    fb.gain.value = Math.min(0.82, baseFb * (i % 2 === 0 ? 0.94 : 0.9));

    const pan = ctx.createStereoPanner();
    pan.pan.value = i % 2 === 0 ? -0.84 + i * 0.11 : 0.84 - i * 0.11;

    const tapG = ctx.createGain();
    tapG.gain.value = tapGainVal;

    diff2.connect(delay).connect(damp);
    damp.connect(fb).connect(delay);
    damp.connect(pan).connect(tapG).connect(lp);

    delays.push(delay);
    damps.push(damp);
    nodesToDisconnect.push(delay, modGain, damp, fb, pan, tapG);
  }

  // Dense Householder-like ring cross-coupling melts echoes into a plush studio cloud
  for (let i = 0; i < 6; i++) {
    const nextIdx = (i + 1) % 6;
    const crossIdx = (i + 3) % 6;
    const g1 = ctx.createGain();
    g1.gain.value = Math.min(0.12, baseFb * 0.13);
    const g2 = ctx.createGain();
    g2.gain.value = Math.min(0.08, baseFb * 0.09);
    damps[i].connect(g1).connect(delays[nextIdx]);
    damps[i].connect(g2).connect(delays[crossIdx]);
    nodesToDisconnect.push(g1, g2);
  }

  lp.connect(output);

  cleanup.push(() => {
    for (const n of nodesToDisconnect) {
      try {
        n.disconnect();
      } catch {
        // ignore
      }
    }
  });

  return { input, output };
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
  buildWet: (wetIn: GainNode, wetOut: GainNode) => void,
  cleanup: Array<() => void> = []
): SlotGraph {
  const m = Math.max(0, Math.min(1, mix));
  const input = ctx.createGain();
  const output = ctx.createGain();
  const dry = ctx.createGain();
  const wet = ctx.createGain();
  dry.gain.value = Math.cos(m * Math.PI * 0.5);
  wet.gain.value = Math.sin(m * Math.PI * 0.5);

  const wetIn = ctx.createGain();
  const wetOut = ctx.createGain();
  buildWet(wetIn, wetOut);

  input.connect(dry).connect(output);
  input.connect(wetIn);
  wetOut.connect(wet).connect(output);

  return { input, output, cleanup };
}

function buildSlotNode(
  ctx: BaseAudioContext,
  slot: FxSlot,
  oscList: OscillatorNode[],
  rawCtx: BaseAudioContext = ctx,
  isOffline = false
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
        const thresh = num('threshold', -18);
        const ratio = num('ratio', 4);
        const c = ctx.createDynamicsCompressor();
        c.threshold.value = thresh;
        c.ratio.value = ratio;
        c.attack.value = num('attack', 12) / 1000;
        c.release.value = num('release', 160) / 1000;
        c.knee.value = num('knee', 10);
        const makeup = ctx.createGain();
        const autoTrim = computeCompAutoMakeupDb(thresh, ratio);
        makeup.gain.value = dbToGain(Math.min(4, num('gain', 1.5)) - autoTrim);
        wetIn.connect(c).connect(makeup).connect(wetOut);
      });
    }

    case 'fbk_compressor': {
      const thresh = num('threshold', -20);
      const ratio = num('ratio', 3.5);
      const sh = ctx.createWaveShaper();
      sh.curve = getSaturationCurve(num('saturation', 0.25) * 0.7, true);
      const c = ctx.createDynamicsCompressor();
      c.threshold.value = thresh;
      c.ratio.value = ratio;
      c.attack.value = num('attack', 20) / 1000;
      c.release.value = num('release', 220) / 1000;
      c.knee.value = 18;
      const out = ctx.createGain();
      const autoTrim = computeCompAutoMakeupDb(thresh, ratio);
      out.gain.value = dbToGain(Math.min(4, num('gain', 2)) - autoTrim);
      sh.connect(c).connect(out);
      return { input: sh, output: out, cleanup: [] };
    }

    case 'teclab_ba2a': {
      const pr = num('peakReduction', 0.45);
      const isLim = num('limitMode', 0) >= 0.5;
      const thresh = -6 - pr * 32;
      const ratio = isLim ? 10 : 3.2;
      return makeDryWet(ctx, num('mix', 1), (wetIn, wetOut) => {
        const c = ctx.createDynamicsCompressor();
        c.threshold.value = thresh;
        c.ratio.value = ratio;
        c.attack.value = 0.015;
        c.release.value = 0.26;
        c.knee.value = isLim ? 8 : 22;

        const tube = ctx.createWaveShaper();
        tube.curve = getSaturationCurve(num('saturation', 0.22) * 0.75, true);

        const gain = ctx.createGain();
        const autoTrim = computeCompAutoMakeupDb(thresh, ratio);
        gain.gain.value = dbToGain(Math.min(4.5, num('gain', 2.5)) - autoTrim);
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
        const lowTh = num('lowThresh', -20);
        const midTh = num('midThresh', -18);
        const hiTh = num('highThresh', -20);

        const lowC = ctx.createDynamicsCompressor();
        lowC.threshold.value = lowTh;
        lowC.ratio.value = ratio;
        lowC.attack.value = 0.025;
        lowC.release.value = 0.16;
        const lowG = ctx.createGain();
        lowG.gain.value = dbToGain(num('lowGain', 0) - computeCompAutoMakeupDb(lowTh, ratio));

        const midC = ctx.createDynamicsCompressor();
        midC.threshold.value = midTh;
        midC.ratio.value = ratio;
        midC.attack.value = 0.012;
        midC.release.value = 0.12;
        const midG = ctx.createGain();
        midG.gain.value = dbToGain(-computeCompAutoMakeupDb(midTh, ratio));

        const hiC = ctx.createDynamicsCompressor();
        hiC.threshold.value = hiTh;
        hiC.ratio.value = ratio;
        hiC.attack.value = 0.008;
        hiC.release.value = 0.09;
        const hiG = ctx.createGain();
        hiG.gain.value = dbToGain(num('highGain', 0.5) - computeCompAutoMakeupDb(hiTh, ratio));

        wetIn.connect(makeLR('lowpass', 220)).connect(makeLR('lowpass', 220)).connect(lowC).connect(lowG).connect(wetOut);
        wetIn
          .connect(makeLR('highpass', 220))
          .connect(makeLR('highpass', 220))
          .connect(makeLR('lowpass', 3200))
          .connect(makeLR('lowpass', 3200))
          .connect(midC)
          .connect(midG)
          .connect(wetOut);
        wetIn.connect(makeLR('highpass', 3200)).connect(makeLR('highpass', 3200)).connect(hiC).connect(hiG).connect(wetOut);
      });
    }

    case 'digi_comp': {
      const thresh = num('threshold', -22);
      const ratio = num('ratio', 6);
      const c = ctx.createDynamicsCompressor();
      c.threshold.value = thresh;
      c.ratio.value = ratio;
      c.attack.value = num('attack', 3) / 1000;
      c.release.value = num('release', 85) / 1000;
      c.knee.value = 4;
      const out = ctx.createGain();
      const autoTrim = computeCompAutoMakeupDb(thresh, ratio);
      out.gain.value = dbToGain(Math.min(4, num('gain', 2)) - autoTrim);
      c.connect(out);
      return { input: c, output: out, cleanup: [] };
    }

    case 'clean_limiter': {
      const inG = ctx.createGain();
      inG.gain.value = dbToGain(Math.min(5, num('inputGain', 1.5)));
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
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 65;
      hp.Q.value = 0.707;
      return { input: hp, output: hp, cleanup: [] };
    }

    case 'denoiser': {
      const amount = Math.max(0, Math.min(1, num('amount', 0.65)));
      const sensitivity = Math.max(0, Math.min(1, num('sensitivity', 0.55)));
      const preserveVoice = Math.max(0, Math.min(1, num('preserveVoice', 0.72)));
      const rumbleCut = num('rumbleCut', 1) >= 0.5 ? 1 : 0;
      const isLive = !isOffline;
      if (isLive) {
        const dnNode = createDenoiserWorkletNodeSync(rawCtx as AudioContext);
        if (dnNode) {
          dnNode.parameters.get('denoiseEnabled')?.setValueAtTime(1, 0);
          dnNode.parameters.get('amount')?.setValueAtTime(amount, 0);
          dnNode.parameters.get('sensitivity')?.setValueAtTime(sensitivity, 0);
          dnNode.parameters.get('preserveVoice')?.setValueAtTime(preserveVoice, 0);
          dnNode.parameters.get('rumbleCut')?.setValueAtTime(rumbleCut, 0);
          return {
            input: dnNode,
            output: dnNode,
            cleanup: [
              () => {
                try {
                  dnNode.port.onmessage = null;
                  dnNode.disconnect();
                } catch {
                  // ignore
                }
              },
            ],
          };
        }
      }
      // OfflineAudioContext runs full STFT applyOfflineDenoise directly in wavExporter.ts
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = rumbleCut >= 0.5 ? 75 : 20;
      hp.Q.value = 0.707;
      return { input: hp, output: hp, cleanup: [] };
    }

    case 'deesser': {
      const freq = num('frequency', 6800);
      const red = num('reduction', -5);
      const mix = num('mix', 1);
      const isLive = !isOffline;
      if (isLive) {
        const deNode = createDynamicDeEsserWorkletNodeSync(rawCtx as AudioContext);
        if (deNode) {
          deNode.parameters.get('frequency')?.setValueAtTime(freq, 0);
          deNode.parameters.get('reduction')?.setValueAtTime(red, 0);
          deNode.parameters.get('mix')?.setValueAtTime(mix, 0);
          return {
            input: deNode,
            output: deNode,
            cleanup: [
              () => {
                try {
                  deNode.port.onmessage = null;
                  deNode.disconnect();
                } catch {
                  // ignore
                }
              },
            ],
          };
        }
      }
      return makeDryWet(ctx, mix, (wetIn, wetOut) => {
        const notch = ctx.createBiquadFilter();
        notch.type = 'peaking';
        notch.frequency.value = freq;
        notch.Q.value = num('bandwidth', 2.4);
        notch.gain.value = red * 0.65;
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

      const thresh = sus >= 0 ? -16 - sus * 16 : -8;
      const ratio = sus >= 0 ? 1 + sus * 4.5 : 1;
      const c = ctx.createDynamicsCompressor();
      c.threshold.value = thresh;
      c.ratio.value = ratio;
      c.attack.value = atk >= 0 ? 0.035 : 0.004;
      c.release.value = sus >= 0 ? 0.22 : 0.06;

      const out = ctx.createGain();
      const autoTrim = computeCompAutoMakeupDb(thresh, ratio);
      out.gain.value = dbToGain(num('gain', 0) + (sus > 0 ? sus * 2.0 : 0) - autoTrim);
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
      const cleanup: Array<() => void> = [];
      return makeDryWet(
        ctx,
        num('mix', 0.25),
        (wetIn, wetOut) => {
          const preDelaySec = num('preDelay', variant === 'vocal' ? 32 : 14) / 1000;
          const decaySec = num('decay', 2.1);
          const sizeVal = num('size', 0.65);
          const dampHz = num('damping', variant === 'shimmer' ? 9800 : 7200);

          let reverbOut: AudioNode;
          if (!isOffline) {
            const tank = buildLiveReverbTank(
              ctx,
              variant,
              decaySec,
              sizeVal,
              dampHz,
              preDelaySec,
              oscList,
              cleanup
            );
            if (slot.effectId === 'spring_reverb' && num('drive', 0) > 0.05) {
              const spDrive = ctx.createWaveShaper();
              spDrive.curve = getSaturationCurve(num('drive', 0.25) * 0.55, true);
              wetIn.connect(spDrive).connect(tank.input);
            } else {
              wetIn.connect(tank.input);
            }
            reverbOut = tank.output;
          } else {
            const pre = ctx.createDelay(0.25);
            pre.delayTime.value = preDelaySec;
            const conv = ctx.createConvolver();
            conv.buffer = getReverbIR(rawCtx, variant, decaySec, sizeVal);
            const hp = ctx.createBiquadFilter();
            hp.type = 'highpass';
            hp.frequency.value = variant === 'spring' ? 280 : variant === 'vocal' ? 230 : 175;
            const lp = ctx.createBiquadFilter();
            lp.type = 'lowpass';
            lp.frequency.value = dampHz;

            wetIn.connect(pre);
            if (slot.effectId === 'spring_reverb' && num('drive', 0) > 0.05) {
              const spDrive = ctx.createWaveShaper();
              spDrive.curve = getSaturationCurve(num('drive', 0.25) * 0.55, true);
              pre.connect(spDrive).connect(conv);
            } else {
              pre.connect(conv);
            }
            conv.connect(hp).connect(lp);
            reverbOut = lp;
          }

          if (slot.effectId === 'shimmer') {
            const air = ctx.createBiquadFilter();
            air.type = 'highshelf';
            air.frequency.value = 5400;
            air.gain.value = num('shimmer', 0.65) * 2.8;
            reverbOut.connect(air).connect(wetOut);
          } else {
            reverbOut.connect(wetOut);
          }
        },
        cleanup
      );
    }

    // ================= DELAY (4) =================
    case 'delay': {
      return makeDryWet(ctx, num('mix', 0.22), (wetIn, wetOut) => {
        const d = ctx.createDelay(2.0);
        d.delayTime.value = Math.max(0.02, Math.min(1.8, num('timeMs', 320) / 1000));
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = num('damping', 4400);
        const fb = ctx.createGain();
        fb.gain.value = Math.min(0.84, num('feedback', 0.35));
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
        const damp = num('damping', 4000);
        lpL.frequency.value = damp;
        lpR.frequency.value = damp * 0.88;

        const fbVal = Math.min(0.82, num('feedback', 0.4));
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
          sat.curve = getSaturationCurve(num('saturation', 0.25) * 0.6, true);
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
        bp.Q.value = num('resonance', 2.4);
        const fb = ctx.createGain();
        fb.gain.value = Math.min(0.84, num('feedback', 0.48));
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
        sh.curve = getSaturationCurve(Math.min(1, num('drive', 0.5) * 1.1), true);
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
      // Velvet Studio Air Exciter: gently soothes harsh 3.4kHz ear-fatigue resonance while
      // blending warm 2nd-harmonic triode air sheen above ~6.8kHz (zero buzzy digital sizzle)
      const input = ctx.createGain();
      const output = ctx.createGain();
      const deHarsh = ctx.createBiquadFilter();
      deHarsh.type = 'peaking';
      deHarsh.frequency.value = 3400;
      deHarsh.Q.value = 1.4;
      deHarsh.gain.value = -num('mix', 0.4) * 1.4;
      input.connect(deHarsh).connect(output);

      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = Math.max(5200, num('frequency', 6800));
      const sh = ctx.createWaveShaper();
      sh.curve = getSaturationCurve(num('drive', 0.38) * 0.62, true);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 13500;
      const excGain = ctx.createGain();
      excGain.gain.value = num('mix', 0.4) * 0.22;
      input.connect(hp).connect(sh).connect(lp).connect(excGain).connect(output);
      return { input, output, cleanup: [] };
    }

    // ================= MODULATION (4) =================
    case 'dimension_b': {
      // Roland Dimension-D style 4-tap quadrature stereo ensemble (plush velvet width, zero pitch wobble)
      return makeDryWet(ctx, num('mix', 0.36), (wetIn, wetOut) => {
        const rate = num('rate', 0.38);
        const depth = num('depth', 0.48);
        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 190;
        hp.Q.value = 0.7;

        const d1 = ctx.createDelay(0.06);
        const d2 = ctx.createDelay(0.06);
        const d3 = ctx.createDelay(0.06);
        const d4 = ctx.createDelay(0.06);
        d1.delayTime.value = 0.0085;
        d2.delayTime.value = 0.0135;
        d3.delayTime.value = 0.0195;
        d4.delayTime.value = 0.0255;

        const lfo = ctx.createOscillator();
        lfo.type = 'sine';
        lfo.frequency.value = rate;
        const gA = ctx.createGain();
        const gB = ctx.createGain();
        gA.gain.value = depth * 0.00085;
        gB.gain.value = -depth * 0.00085;
        lfo.connect(gA).connect(d1.delayTime);
        lfo.connect(gA).connect(d3.delayTime);
        lfo.connect(gB).connect(d2.delayTime);
        lfo.connect(gB).connect(d4.delayTime);
        startOsc(lfo);

        const pL = ctx.createStereoPanner();
        const pR = ctx.createStereoPanner();
        pL.pan.value = -0.78;
        pR.pan.value = 0.78;
        const tapG = ctx.createGain();
        tapG.gain.value = 0.52;

        wetIn.connect(hp);
        hp.connect(d1).connect(pL).connect(tapG).connect(wetOut);
        hp.connect(d3).connect(pL);
        hp.connect(d2).connect(pR).connect(tapG);
        hp.connect(d4).connect(pR);
      });
    }

    case 'st_chorus': {
      return makeDryWet(ctx, num('mix', 0.36), (wetIn, wetOut) => {
        const rate = num('rate', 0.72);
        const depth = num('depth', 0.45);
        const width = num('width', 0.85);
        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 210;

        const dL = ctx.createDelay(0.08);
        const dR = ctx.createDelay(0.08);
        dL.delayTime.value = 0.012;
        dR.delayTime.value = 0.019;

        const lfo = ctx.createOscillator();
        lfo.type = 'sine';
        lfo.frequency.value = rate;
        const gL = ctx.createGain();
        const gR = ctx.createGain();
        gL.gain.value = depth * 0.0022;
        gR.gain.value = -depth * 0.0022;
        lfo.connect(gL).connect(dL.delayTime);
        lfo.connect(gR).connect(dR.delayTime);
        startOsc(lfo);

        const pL = ctx.createStereoPanner();
        const pR = ctx.createStereoPanner();
        pL.pan.value = -0.8 * width;
        pR.pan.value = 0.8 * width;
        wetIn.connect(hp);
        hp.connect(dL).connect(pL).connect(wetOut);
        hp.connect(dR).connect(pR).connect(wetOut);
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
        mod.gain.value = num('depth', 0.45) * 0.0024;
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
        bump.gain.value = num('saturation', 0.42) * 3.0;

        const sat = ctx.createWaveShaper();
        sat.curve = getSaturationCurve(num('saturation', 0.42) * 0.8, true);

        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = num('tone', 9200);

        const flutterD = ctx.createDelay(0.04);
        flutterD.delayTime.value = 0.004;
        const lfo = ctx.createOscillator();
        lfo.type = 'sine';
        lfo.frequency.value = 1.9;
        const mod = ctx.createGain();
        mod.gain.value = num('flutter', 0.22) * 0.0012;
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
      air.frequency.value = 8200;
      air.gain.value = a * 5.2;
      const deHarsh = ctx.createBiquadFilter();
      deHarsh.type = 'peaking';
      deHarsh.frequency.value = 3500;
      deHarsh.Q.value = 1.2;
      deHarsh.gain.value = -a * 1.0;
      air.connect(deHarsh);
      return { input: air, output: deHarsh, cleanup: [] };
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
        lp.frequency.value = 4000;
        const fb = ctx.createGain();
        fb.gain.value = 0.18 + a * 0.4;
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
      const thresh = -8 - a * 18;
      const ratio = 1.8 + a * 3.6;
      const c = ctx.createDynamicsCompressor();
      c.threshold.value = thresh;
      c.ratio.value = ratio;
      c.attack.value = 0.025;
      c.release.value = 0.09;
      const eq = ctx.createBiquadFilter();
      eq.type = 'peaking';
      eq.frequency.value = 2400;
      eq.Q.value = 1.1;
      eq.gain.value = a * 2.4;
      const out = ctx.createGain();
      out.gain.value = dbToGain(a * 1.6 - computeCompAutoMakeupDb(thresh, ratio));
      c.connect(eq).connect(out);
      return { input: c, output: out, cleanup: [] };
    }

    case 'ok_room': {
      const a = num('amount', 0.35);
      const cleanup: Array<() => void> = [];
      return makeDryWet(
        ctx,
        a * 0.5,
        (wetIn, wetOut) => {
          if (!isOffline) {
            const tank = buildLiveReverbTank(
              ctx,
              'room',
              0.65 + a * 0.9,
              0.5,
              6400,
              0.008,
              oscList,
              cleanup
            );
            wetIn.connect(tank.input);
            tank.output.connect(wetOut);
          } else {
            const conv = ctx.createConvolver();
            conv.buffer = getReverbIR(rawCtx, 'room', 0.65 + a * 0.9, 0.5);
            const hp = ctx.createBiquadFilter();
            hp.type = 'highpass';
            hp.frequency.value = 220;
            wetIn.connect(conv).connect(hp).connect(wetOut);
          }
        },
        cleanup
      );
    }

    case 'ok_toasty': {
      const a = num('amount', 0.4);
      const body = ctx.createBiquadFilter();
      body.type = 'lowshelf';
      body.frequency.value = 220;
      body.gain.value = a * 2.4;
      const sat = ctx.createWaveShaper();
      sat.curve = getSaturationCurve(a * 0.65, true);
      body.connect(sat);
      return { input: body, output: sat, cleanup: [] };
    }

    case 'ok_bassy': {
      const a = num('amount', 0.45);
      const sub = ctx.createBiquadFilter();
      sub.type = 'lowshelf';
      sub.frequency.value = 110;
      sub.gain.value = a * 6.5;
      const sat = ctx.createWaveShaper();
      sat.curve = getSaturationCurve(a * 0.4, false);
      sub.connect(sat);
      return { input: sub, output: sat, cleanup: [] };
    }

    case 'ok_leveller': {
      const a = num('amount', 0.45);
      const thresh = -8 - a * 24;
      const ratio = 2 + a * 4.5;
      const c = ctx.createDynamicsCompressor();
      c.threshold.value = thresh;
      c.ratio.value = ratio;
      c.attack.value = 0.012;
      c.release.value = 0.18;
      c.knee.value = 18;
      const out = ctx.createGain();
      out.gain.value = dbToGain(a * 2.2 - computeCompAutoMakeupDb(thresh, ratio));
      c.connect(out);
      return { input: c, output: out, cleanup: [] };
    }

    case 'ok_dirty': {
      const a = num('amount', 0.4);
      const sh = ctx.createWaveShaper();
      sh.curve = getSaturationCurve(a * 0.9, true);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 11000 - a * 5800;
      const mid = ctx.createBiquadFilter();
      mid.type = 'peaking';
      mid.frequency.value = 1450;
      mid.gain.value = a * 3.5;
      sh.connect(mid).connect(lp);
      return { input: sh, output: lp, cleanup: [] };
    }

    default:
      return null;
  }
}

const lastAutoPitchParamsMap = new WeakMap<AudioWorkletNode, Record<string, number>>();

/**
 * Dynamically updates AutoPitch AudioWorklet parameters in real time without
 * tearing down the DSP chain (zero audio dropouts when tweaking knobs!).
 */
export function updateBuiltFxChainAutoPitch(
  built: BuiltFxChain | null | undefined,
  autoPitch: AutoPitchSettings | undefined,
  trackRootKey: RootKey = 'C',
  trackScale: ScaleType = 'minor',
  ctxNow = 0
): void {
  const node = built?.autoPitchNode;
  if (!node) return;
  let cache = lastAutoPitchParamsMap.get(node);
  if (!cache) {
    cache = {};
    lastAutoPitchParamsMap.set(node, cache);
  }
  const setVal = (key: string, value: number) => {
    const prev = cache![key];
    if (prev !== undefined && Math.abs(prev - value) < 1e-5) return;
    cache![key] = value;
    node.parameters.get(key)?.setValueAtTime(value, ctxNow);
  };
  const setTgt = (key: string, value: number) => {
    const prev = cache![key];
    if (prev !== undefined && Math.abs(prev - value) < 1e-5) return;
    cache![key] = value;
    node.parameters.get(key)?.setTargetAtTime(value, ctxNow, 0.02);
  };

  if (!autoPitch) {
    setVal('enabled', 0);
    return;
  }
  const def = AUTOPITCH_EFFECTS_MAP[autoPitch.effectId];
  const f = def?.flavor ?? {};
  setVal('enabled', 1);
  setTgt('strength', autoPitch.strength);
  setTgt('retuneSpeed', autoPitch.retuneSpeed);
  setTgt('wetDry', autoPitch.wetDry);
  setTgt('pitchShiftSemis', f.pitchShiftSemis ?? 0);
  setTgt('harmonyLevel', autoPitch.harmonyLevel);
  setTgt('harmonyInterval', autoPitch.harmonyInterval);
  setTgt('doubleDetuneCents', f.doubleDetuneCents ?? 12);
  updateWorkletScale(
    node,
    autoPitch.vocalKey ?? trackRootKey,
    (autoPitch.scaleMode as ScaleType) ?? trackScale
  );
}

/**
 * Builds a complete, real Web Audio DSP insert chain (plus real-time pitch-synchronous AutoPitch,
 * Formant shaping, Stereo Harmony shifting, and Dynamic De-Essing) usable identically in live
 * AudioContext and OfflineAudioContext WAV rendering.
 */
export function buildFxDspChain(
  rawCtx: BaseAudioContext,
  slots: FxSlot[] | undefined,
  fxMix = 1.0,
  autoPitch?: AutoPitchSettings
): BuiltFxChain {
  const createdNodes: AudioNode[] = [];
  const ctx = createTrackedContext(rawCtx, createdNodes);
  const input = ctx.createGain();
  const output = ctx.createGain();
  const oscList: OscillatorNode[] = [];
  const cleanupFns: Array<() => void> = [];
  let autoPitchNode: AudioWorkletNode | null = null;
  let disposed = false;

  const activeSlots = (slots ?? []).filter((s) => s.enabled);
  const hasAutoPitchFlavor = Boolean(autoPitch);

  if (activeSlots.length === 0 && !hasAutoPitchFlavor) {
    input.connect(output);
    return {
      input,
      output,
      autoPitchNode: null,
      dispose: () => {
        if (disposed) return;
        disposed = true;
        try {
          input.disconnect();
          output.disconnect();
        } catch {
          // ignore
        }
        createdNodes.length = 0;
      },
    };
  }

  const mix = Math.max(0, Math.min(1, fxMix));
  const dryGain = ctx.createGain();
  dryGain.gain.value = Math.cos(mix * Math.PI * 0.5);
  const wetGain = ctx.createGain();
  wetGain.gain.value = Math.sin(mix * Math.PI * 0.5);

  input.connect(dryGain).connect(output);

  const wetHpGuard = ctx.createBiquadFilter();
  wetHpGuard.type = 'highpass';
  wetHpGuard.frequency.value = 48;
  wetHpGuard.Q.value = 0.707;
  input.connect(wetHpGuard);

  let tail: AudioNode = wetHpGuard;
  const isOffline =
    typeof OfflineAudioContext !== 'undefined' && rawCtx instanceof OfflineAudioContext;

  if (autoPitch) {
    const def = AUTOPITCH_EFFECTS_MAP[autoPitch.effectId];
    if (def) {
      const f = def.flavor;

      // Real-time Pitch-Synchronous AutoPitch + Pitch-Shifted Harmony/Doubler Worklet!
      if (!isOffline) {
        const apNode = createTrackAutoPitchWorkletNodeSync(
          rawCtx as AudioContext,
          autoPitch.vocalKey,
          autoPitch.scaleMode as ScaleType
        );
        if (apNode) {
          autoPitchNode = apNode;
          createdNodes.push(apNode);
          const p = apNode.parameters;
          p.get('enabled')?.setValueAtTime(1, 0);
          p.get('strength')?.setValueAtTime(autoPitch.strength, 0);
          p.get('retuneSpeed')?.setValueAtTime(autoPitch.retuneSpeed, 0);
          p.get('wetDry')?.setValueAtTime(autoPitch.wetDry, 0);
          p.get('pitchShiftSemis')?.setValueAtTime(f.pitchShiftSemis ?? 0, 0);
          p.get('harmonyLevel')?.setValueAtTime(autoPitch.harmonyLevel, 0);
          p.get('harmonyInterval')?.setValueAtTime(autoPitch.harmonyInterval, 0);
          p.get('doubleDetuneCents')?.setValueAtTime(f.doubleDetuneCents ?? 12, 0);
          tail.connect(apNode);
          tail = apNode;
          cleanupFns.push(() => {
            try {
              apNode.port.onmessage = null;
              apNode.disconnect();
            } catch {
              // ignore
            }
          });
        }
      }

      // Musical Formant Resonance Shaping
      if (Math.abs(autoPitch.formant) > 0.25) {
        const shiftRatio = Math.pow(2, autoPitch.formant / 20);
        const f1 = ctx.createBiquadFilter();
        f1.type = 'peaking';
        f1.frequency.value = Math.max(240, Math.min(3400, 720 * shiftRatio));
        f1.Q.value = 1.15;
        f1.gain.value = autoPitch.formant > 0 ? 3.4 : 2.8;

        const f2 = ctx.createBiquadFilter();
        f2.type = 'highshelf';
        f2.frequency.value = 4200;
        f2.gain.value = Math.max(-6, Math.min(6, autoPitch.formant * 0.52));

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
        d.curve = getSaturationCurve(f.drive * 0.55, true);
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

      // Subtle stereo air widener ONLY for effects explicitly asking for chorus modulation
      const chAmt = f.chorus ?? 0;
      if (chAmt > 0.06) {
        const sum = ctx.createGain();
        const hpC = ctx.createBiquadFilter();
        hpC.type = 'highpass';
        hpC.frequency.value = 220;
        const dL = ctx.createDelay(0.08);
        const dR = ctx.createDelay(0.08);
        dL.delayTime.value = 0.011;
        dR.delayTime.value = 0.019;
        const lfo = ctx.createOscillator();
        lfo.type = 'sine';
        lfo.frequency.value = 0.48;
        const gL = ctx.createGain();
        const gR = ctx.createGain();
        gL.gain.value = 0.0011;
        gR.gain.value = -0.0011;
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
        pL.pan.value = -0.76;
        pR.pan.value = 0.76;
        const hw = ctx.createGain();
        hw.gain.value = chAmt * 0.4;
        tail.connect(sum);
        tail.connect(hpC);
        hpC.connect(dL).connect(pL).connect(hw);
        hpC.connect(dR).connect(pR).connect(hw);
        hw.connect(sum);
        tail = sum;
      }

      if (f.shimmerBoost && f.shimmerBoost > 0.05) {
        const air = ctx.createBiquadFilter();
        air.type = 'highshelf';
        air.frequency.value = 7200;
        air.gain.value = f.shimmerBoost * 4.5;
        tail.connect(air);
        tail = air;
      }
    }
  }

  for (const slot of activeSlots) {
    const built = buildSlotNode(ctx, slot, oscList, rawCtx, isOffline);
    if (!built) continue;
    tail.connect(built.input);
    tail = built.output;
    cleanupFns.push(...built.cleanup);
  }

  const wetLpGuard = ctx.createBiquadFilter();
  wetLpGuard.type = 'lowpass';
  wetLpGuard.frequency.value = 18000;
  wetLpGuard.Q.value = 0.707;
  const safetyLim = ctx.createWaveShaper();
  safetyLim.curve = getSoftLimiterCurve();
  tail.connect(wetLpGuard).connect(safetyLim).connect(wetGain).connect(output);

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    for (const osc of oscList) {
      try {
        osc.stop();
        osc.disconnect();
      } catch {
        // ignore already stopped
      }
    }
    oscList.length = 0;
    for (const fn of cleanupFns) {
      try {
        fn();
      } catch {
        // ignore
      }
    }
    cleanupFns.length = 0;
    // Disconnect every tracked node (breaks all feedback loops in delays, phasers, FDN tanks, chorus)
    for (const node of createdNodes) {
      try {
        node.disconnect();
      } catch {
        // ignore already disconnected
      }
    }
    createdNodes.length = 0;
    autoPitchNode = null;
  };

  return { input, output, autoPitchNode, dispose };
}

/**
 * Generates a compact JSON signature so the live audio engine only rebuilds the FX graph
 * when effectId / formant / FX slots actually change — dragging Retune Speed, Strength,
 * Wet/Dry, Key/Scale, or Harmony updates live via zero-glitch AudioParams!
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
  const ap = autoPitch ? `${autoPitch.effectId}:${autoPitch.formant.toFixed(1)}` : '';
  return `${(fxMix ?? 1).toFixed(2)}#${ap}#${s}`;
}
