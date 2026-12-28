/**
 * Real-time AudioWorklet DSP for vocal tracking & playback:
 *  1. `StemlineVocalProcessor`: 48 Hz rumble blocker + hysteresis Noise Gate +
 *     zero-allocation YIN CMND AutoPitch with median stability, unvoiced sibilant bypass,
 *     latency-aligned dry/wet blending, and smooth zero-comb bypass when on-pitch.
 *  2. `StemlineTrackGateProcessor`: zero-latency playback/track Noise Gate & rumble blocker
 *     so recorded dry vocal takes are gated consistently during real-time playback too.
 */

import { RootKey, ScaleType } from '../types/studio';
import { getScalePitchClasses } from './musicTheory';

const WORKLET_PROCESSOR_CODE = /* js */ `
class StemlineVocalProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'gateEnabled', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'gateThresholdDb', defaultValue: -46, minValue: -64, maxValue: -8, automationRate: 'k-rate' },
      { name: 'gateReleaseMs', defaultValue: 160, minValue: 20, maxValue: 500, automationRate: 'k-rate' },
      { name: 'pitchEnabled', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'retuneSpeed', defaultValue: 0.3, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'pitchMix', defaultValue: 0.85, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
    ];
  }

  constructor() {
    super();
    this.scaleClasses = [0, 2, 3, 5, 7, 8, 10];

    // 48 Hz 1-pole DC / sub-rumble blocker state
    this.hpPrevX = 0;
    this.hpPrevY = 0;
    this.hpAlpha = Math.exp((-2 * Math.PI * 48) / sampleRate);

    // Hysteresis Noise Gate state
    this.envRms = 0;
    this.gateGain = 1;
    this.gateIsOpen = true;
    this.holdSamples = 0;
    this.lastGateOpen = true;

    // Pre-allocated YIN pitch analysis buffers (ZERO GC allocations inside process())
    this.detectSize = 1536;
    this.detectBuf = new Float32Array(this.detectSize);
    this.orderedBuf = new Float32Array(this.detectSize);
    this.maxLag = Math.min(Math.floor(this.detectSize / 2) - 2, Math.floor(sampleRate / 70));
    this.yinDiff = new Float32Array(this.maxLag + 2);
    this.yinCmnd = new Float32Array(this.maxLag + 2);
    this.detectIdx = 0;
    this.detectHop = 0;

    // Median & hangover pitch stability state
    this.freqHist = [0, 0, 0];
    this.freqHistIdx = 0;
    this.lastValidMidi = 0;
    this.unvoicedHops = 999;

    this.currentRatio = 1;
    this.targetRatio = 1;
    this.shiftEngage = 0;

    // Circular buffer for latency-matched dry & dual-head Hann granular shifter
    this.ringSize = 4096;
    this.ringMask = this.ringSize - 1;
    this.ring = new Float32Array(this.ringSize);
    this.writePos = 0;
    this.grainSize = Math.max(512, Math.floor(sampleRate * 0.024));
    this.phase = 0;
    this.reportedCount = 0;

    this.port.onmessage = (ev) => {
      if (ev.data && Array.isArray(ev.data.scaleClasses) && ev.data.scaleClasses.length > 0) {
        this.scaleClasses = ev.data.scaleClasses;
      }
    };
  }

  detectPitchYin(buf) {
    const len = buf.length;
    let rmsSq = 0;
    let zcrCount = 0;
    for (let i = 0; i < len; i++) {
      const v = buf[i];
      rmsSq += v * v;
      if (i > 0 && (v >= 0) !== (buf[i - 1] >= 0)) zcrCount++;
    }
    const rms = Math.sqrt(rmsSq / len);
    if (rms < 0.014) return null;

    // Bypass unvoiced sibilance & consonants ("s", "t", "f", breath)
    if (zcrCount / Math.max(1, len - 1) > 0.24) return null;

    const minLag = Math.max(12, Math.floor(sampleRate / 1000));
    const maxLag = this.maxLag;
    if (maxLag <= minLag + 2) return null;

    const cmnd = this.yinCmnd;
    cmnd[0] = 1;
    let runningSum = 0;
    const limit = len - maxLag;

    for (let tau = 1; tau <= maxLag; tau++) {
      let sum = 0;
      for (let j = 0; j < limit; j++) {
        const d = buf[j] - buf[j + tau];
        sum += d * d;
      }
      runningSum += sum;
      cmnd[tau] = runningSum > 1e-8 ? (sum * tau) / runningSum : 1;
    }

    let tauEstimate = -1;
    for (let tau = minLag; tau < maxLag; tau++) {
      if (cmnd[tau] < 0.14) {
        while (tau + 1 < maxLag && cmnd[tau + 1] < cmnd[tau]) tau++;
        tauEstimate = tau;
        break;
      }
    }

    if (tauEstimate < 0) {
      let minVal = 0.24;
      for (let tau = minLag; tau < maxLag; tau++) {
        if (cmnd[tau] < minVal) {
          minVal = cmnd[tau];
          tauEstimate = tau;
        }
      }
    }
    if (tauEstimate < 0) return null;

    let betterTau = tauEstimate;
    if (tauEstimate > 1 && tauEstimate < maxLag) {
      const s0 = cmnd[tauEstimate - 1];
      const s1 = cmnd[tauEstimate];
      const s2 = cmnd[tauEstimate + 1];
      const denom = 2 * (2 * s1 - s2 - s0);
      if (Math.abs(denom) > 1e-6) {
        betterTau = tauEstimate + (s2 - s0) / denom;
      }
    }
    if (betterTau <= 0) return null;
    return sampleRate / betterTau;
  }

  median3(a, b, c) {
    if (a > b) {
      if (b > c) return b;
      return a > c ? c : a;
    }
    if (a > c) return a;
    return b > c ? c : b;
  }

  snapRatio(freqHz) {
    const midi = 69 + 12 * Math.log2(freqHz / 440);
    let bestMidi = Math.round(midi);
    let bestDist = 999;
    const baseOct = Math.floor(midi / 12) * 12;
    for (let oct = -1; oct <= 1; oct++) {
      for (let k = 0; k < this.scaleClasses.length; k++) {
        const cand = baseOct + oct * 12 + this.scaleClasses[k];
        const dist = Math.abs(cand - midi);
        if (dist < bestDist) {
          bestDist = dist;
          bestMidi = cand;
        }
      }
    }
    const diffSemis = Math.max(-4, Math.min(4, bestMidi - midi));
    return Math.pow(2, diffSemis / 12);
  }

  readRingLinear(pos) {
    const len = this.ringSize;
    let p = pos % len;
    if (p < 0) p += len;
    const i0 = Math.floor(p) & this.ringMask;
    const i1 = (i0 + 1) & this.ringMask;
    const frac = p - Math.floor(p);
    return this.ring[i0] * (1 - frac) + this.ring[i1] * frac;
  }

  process(inputs, outputs, parameters) {
    const input = inputs[0];
    const output = outputs[0];
    if (!input || input.length === 0 || !output || output.length === 0) return true;

    const inCh = input[0];
    const outL = output[0];
    const outR = output[1] || null;
    const blockLen = inCh.length;

    const gateEnabled = parameters.gateEnabled[0] >= 0.5;
    const gateThreshDb = parameters.gateThresholdDb[0];
    const openThreshLin = Math.pow(10, gateThreshDb / 20);
    const closeThreshLin = openThreshLin * 0.62; // ~4.1 dB hysteresis prevents chatter
    const gateReleaseMs = parameters.gateReleaseMs[0];
    const pitchEnabled = parameters.pitchEnabled[0] >= 0.5;
    const retuneSpeed = parameters.retuneSpeed[0];
    const pitchMix = parameters.pitchMix[0];

    const attackCoeff = Math.exp(-1 / Math.max(1, sampleRate * 0.004));
    const releaseCoeff = Math.exp(-1 / Math.max(1, (sampleRate * gateReleaseMs) / 1000));
    const envCoeff = Math.exp(-1 / Math.max(1, sampleRate * 0.012));
    const holdMax = Math.floor(sampleRate * 0.075);

    const ratioAlpha = 0.003 + (1 - retuneSpeed) * 0.055;
    const engageAlpha = Math.exp(-1 / Math.max(1, sampleRate * 0.018));

    for (let i = 0; i < blockLen; i++) {
      // Subsonic 48 Hz high-pass rumble blocker
      const rawIn = inCh[i];
      const hpOut = this.hpAlpha * (this.hpPrevY + rawIn - this.hpPrevX);
      this.hpPrevX = rawIn;
      this.hpPrevY = hpOut;
      let x = hpOut;

      // 1. Musical Downward Expander / Noise Gate with hysteresis
      const absX = Math.abs(x);
      this.envRms = envCoeff * this.envRms + (1 - envCoeff) * absX;

      if (gateEnabled) {
        if (this.gateIsOpen) {
          if (this.envRms >= closeThreshLin) {
            this.holdSamples = holdMax;
          } else if (this.holdSamples > 0) {
            this.holdSamples--;
          } else {
            this.gateIsOpen = false;
          }
        } else if (this.envRms >= openThreshLin) {
          this.gateIsOpen = true;
          this.holdSamples = holdMax;
        }

        if (this.gateIsOpen) {
          this.gateGain = attackCoeff * this.gateGain + (1 - attackCoeff) * 1.0;
        } else {
          // Smooth -36 dB downward expansion floor avoids abrupt pumping/cutoff clicks
          this.gateGain = releaseCoeff * this.gateGain + (1 - releaseCoeff) * 0.015;
        }
        x *= this.gateGain;
      } else {
        this.gateIsOpen = true;
        this.gateGain = 1.0;
      }

      // 2. Write gated vocal into ring buffer
      this.ring[this.writePos] = x;

      if (pitchEnabled) {
        this.detectBuf[this.detectIdx] = x;
        this.detectIdx++;
        if (this.detectIdx >= this.detectSize) this.detectIdx = 0;
        this.detectHop++;

        if (this.detectHop >= 256) {
          this.detectHop = 0;
          const part = this.detectSize - this.detectIdx;
          this.orderedBuf.set(this.detectBuf.subarray(this.detectIdx), 0);
          this.orderedBuf.set(this.detectBuf.subarray(0, this.detectIdx), part);

          const rawHz = this.detectPitchYin(this.orderedBuf);
          if (rawHz && rawHz > 65 && rawHz < 1050) {
            this.freqHist[this.freqHistIdx] = rawHz;
            this.freqHistIdx = (this.freqHistIdx + 1) % 3;
            const medHz =
              this.freqHist[0] > 0 && this.freqHist[1] > 0 && this.freqHist[2] > 0
                ? this.median3(this.freqHist[0], this.freqHist[1], this.freqHist[2])
                : rawHz;

            const medMidi = 69 + 12 * Math.log2(medHz / 440);
            // Reject sudden single-hop octave glitches (> 7 semitones jump without sustain)
            if (this.lastValidMidi === 0 || Math.abs(medMidi - this.lastValidMidi) < 7 || this.unvoicedHops > 10) {
              this.lastValidMidi = medMidi;
              this.targetRatio = this.snapRatio(medHz);
            }
            this.unvoicedHops = 0;
          } else {
            this.unvoicedHops++;
            // Hold last pitched correction briefly (~150 ms) over consonants before gliding back to 1.0
            if (this.unvoicedHops > 28) {
              this.targetRatio = 1.0;
              if (this.unvoicedHops > 80) {
                this.lastValidMidi = 0;
                this.freqHist[0] = 0;
                this.freqHist[1] = 0;
                this.freqHist[2] = 0;
              }
            }
          }
        }

        this.currentRatio += (this.targetRatio - this.currentRatio) * ratioAlpha;
        const needsShift = Math.abs(1 - this.currentRatio) > 0.0018;
        const engageTarget = needsShift ? 1.0 : 0.0;
        this.shiftEngage = engageAlpha * this.shiftEngage + (1 - engageAlpha) * engageTarget;

        // Smoothly crossfade out of shifter when already in tune (eliminates static delay comb filter!)
        if (this.shiftEngage > 0.001) {
          const delta = 1 - this.currentRatio;
          this.phase = (this.phase + delta / this.grainSize) % 1;
          if (this.phase < 0) this.phase += 1;

          const p1 = this.phase;
          const p2 = (this.phase + 0.5) % 1;
          const w1 = 0.5 * (1 - Math.cos(2 * Math.PI * p1));
          const w2 = 0.5 * (1 - Math.cos(2 * Math.PI * p2));

          const read1 = this.writePos - 32 - p1 * this.grainSize;
          const read2 = this.writePos - 32 - p2 * this.grainSize;
          const wet = this.readRingLinear(read1) * w1 + this.readRingLinear(read2) * w2;
          // Phase-aligned dry tap matches average grain group delay so pitchMix < 1 never combs
          const dryAligned = this.readRingLinear(this.writePos - 32 - 0.5 * this.grainSize);
          const shiftedOut = dryAligned * (1 - pitchMix) + wet * pitchMix;
          x = x * (1 - this.shiftEngage) + shiftedOut * this.shiftEngage;
        }
      } else {
        this.currentRatio = 1.0;
        this.targetRatio = 1.0;
        this.shiftEngage = 0.0;
      }

      this.writePos = (this.writePos + 1) & this.ringMask;
      outL[i] = x;
      if (outR) outR[i] = x;
    }

    this.reportedCount += blockLen;
    if (this.reportedCount > sampleRate * 0.06) {
      this.reportedCount = 0;
      const gateOpen = !gateEnabled || this.gateGain > 0.25;
      if (gateOpen !== this.lastGateOpen) {
        this.lastGateOpen = gateOpen;
        this.port.postMessage({ gateOpen });
      }
    }

    return true;
  }
}

class StemlineTrackGateProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'gateEnabled', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'gateThresholdDb', defaultValue: -46, minValue: -64, maxValue: -8, automationRate: 'k-rate' },
      { name: 'gateReleaseMs', defaultValue: 160, minValue: 20, maxValue: 500, automationRate: 'k-rate' },
    ];
  }

  constructor() {
    super();
    this.envRms = 0;
    this.gateGain = 1;
    this.gateIsOpen = true;
    this.holdSamples = 0;
  }

  process(inputs, outputs, parameters) {
    const input = inputs[0];
    const output = outputs[0];
    if (!input || input.length === 0 || !output || output.length === 0) return true;

    const gateEnabled = parameters.gateEnabled[0] >= 0.5;
    const chCount = Math.min(input.length, output.length);
    const len = input[0].length;

    if (!gateEnabled) {
      this.gateIsOpen = true;
      this.gateGain = 1.0;
      for (let ch = 0; ch < chCount; ch++) {
        output[ch].set(input[ch]);
      }
      return true;
    }

    const openThreshLin = Math.pow(10, parameters.gateThresholdDb[0] / 20);
    const closeThreshLin = openThreshLin * 0.62;
    const gateReleaseMs = parameters.gateReleaseMs[0];
    const attackCoeff = Math.exp(-1 / Math.max(1, sampleRate * 0.004));
    const releaseCoeff = Math.exp(-1 / Math.max(1, (sampleRate * gateReleaseMs) / 1000));
    const envCoeff = Math.exp(-1 / Math.max(1, sampleRate * 0.012));
    const holdMax = Math.floor(sampleRate * 0.075);

    const inL = input[0];
    const inR = input[1] || null;
    const outL = output[0];
    const outR = output[1] || null;

    for (let i = 0; i < len; i++) {
      const aL = Math.abs(inL[i]);
      const aR = inR ? Math.abs(inR[i]) : aL;
      const peak = aL > aR ? aL : aR;
      this.envRms = envCoeff * this.envRms + (1 - envCoeff) * peak;

      if (this.gateIsOpen) {
        if (this.envRms >= closeThreshLin) {
          this.holdSamples = holdMax;
        } else if (this.holdSamples > 0) {
          this.holdSamples--;
        } else {
          this.gateIsOpen = false;
        }
      } else if (this.envRms >= openThreshLin) {
        this.gateIsOpen = true;
        this.holdSamples = holdMax;
      }

      if (this.gateIsOpen) {
        this.gateGain = attackCoeff * this.gateGain + (1 - attackCoeff) * 1.0;
      } else {
        this.gateGain = releaseCoeff * this.gateGain + (1 - releaseCoeff) * 0.015;
      }

      outL[i] = inL[i] * this.gateGain;
      if (outR && inR) outR[i] = inR[i] * this.gateGain;
      else if (outR) outR[i] = outL[i];
    }

    return true;
  }
}

registerProcessor('stemline-vocal-processor', StemlineVocalProcessor);
registerProcessor('stemline-track-gate', StemlineTrackGateProcessor);
`;

const registeredContexts = new WeakSet<AudioContext>();
const loadingModules = new WeakMap<AudioContext, Promise<boolean>>();
let cachedWorkletUrl: string | null = null;

function getWorkletUrl(): string {
  if (!cachedWorkletUrl) {
    const blob = new Blob([WORKLET_PROCESSOR_CODE], { type: 'application/javascript' });
    cachedWorkletUrl = URL.createObjectURL(blob);
  }
  return cachedWorkletUrl;
}

export async function ensureVocalWorkletModule(ctx: AudioContext): Promise<boolean> {
  if (typeof AudioWorkletNode === 'undefined' || !ctx.audioWorklet) return false;
  if (registeredContexts.has(ctx)) return true;
  const inflight = loadingModules.get(ctx);
  if (inflight) return inflight;

  const loadPromise = ctx.audioWorklet
    .addModule(getWorkletUrl())
    .then(() => {
      registeredContexts.add(ctx);
      return true;
    })
    .catch(() => false);

  loadingModules.set(ctx, loadPromise);
  return loadPromise;
}

export function createTrackGateWorkletNodeSync(ctx: AudioContext): AudioWorkletNode | null {
  if (!registeredContexts.has(ctx) || typeof AudioWorkletNode === 'undefined') return null;
  try {
    return new AudioWorkletNode(ctx, 'stemline-track-gate', {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      outputChannelCount: [2],
    });
  } catch {
    return null;
  }
}

export async function createLiveVocalWorkletNode(
  ctx: AudioContext,
  rootKey: RootKey,
  scale: ScaleType,
  onGateChange?: (open: boolean) => void
): Promise<AudioWorkletNode | null> {
  const ready = await ensureVocalWorkletModule(ctx);
  if (!ready) return null;
  try {
    const node = new AudioWorkletNode(ctx, 'stemline-vocal-processor', {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      outputChannelCount: [2],
    });
    const scaleClasses = getScalePitchClasses(rootKey, scale);
    node.port.postMessage({ scaleClasses });
    node.port.onmessage = (ev) => {
      if (typeof ev.data?.gateOpen === 'boolean' && onGateChange) {
        onGateChange(ev.data.gateOpen);
      }
    };
    return node;
  } catch {
    return null;
  }
}

export function updateWorkletScale(
  node: AudioWorkletNode | null,
  rootKey: RootKey,
  scale: ScaleType
): void {
  if (!node) return;
  try {
    node.port.postMessage({ scaleClasses: getScalePitchClasses(rootKey, scale) });
  } catch {
    // ignore if port closed
  }
}
