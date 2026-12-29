/**
 * Real-time AudioWorklet DSP for vocal tracking & playback:
 *  1. `StemlineVocalProcessor`: 48 Hz rumble blocker + smooth hysteresis downward expander/gate +
 *     2x-downsampled zero-allocation YIN CMND AutoPitch (8x lower CPU to prevent audio underruns),
 *     semitone boundary hysteresis, 42ms dual-head Hann granular shifter with cubic Hermite
 *     interpolation, and phase-aligned dry/wet blending (zero comb-filtering or zipper clicks).
 *  2. `StemlineTrackGateProcessor`: zero-latency playback/track downward expander & rumble guard
 *     with gentle hysteresis so soft vocal phrases never chop or crackle.
 */

import { RootKey, ScaleType } from '../types/studio';
import { getScalePitchClasses } from './musicTheory';

const WORKLET_PROCESSOR_CODE = /* js */ `
class StemlineVocalProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'gateEnabled', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'gateThresholdDb', defaultValue: -52, minValue: -64, maxValue: -8, automationRate: 'k-rate' },
      { name: 'gateReleaseMs', defaultValue: 220, minValue: 20, maxValue: 500, automationRate: 'k-rate' },
      { name: 'pitchEnabled', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'retuneSpeed', defaultValue: 0.45, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'pitchMix', defaultValue: 0.75, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
    ];
  }

  constructor() {
    super();
    this.scaleClasses = [0, 2, 3, 5, 7, 8, 10];

    // 48 Hz 1-pole DC / sub-rumble blocker state
    this.hpPrevX = 0;
    this.hpPrevY = 0;
    this.hpAlpha = Math.exp((-2 * Math.PI * 48) / sampleRate);

    // Smooth downward expander / Noise Gate state
    this.envRms = 0;
    this.gateGain = 1;
    this.gateIsOpen = true;
    this.holdSamples = 0;
    this.lastGateOpen = true;

    // Pre-allocated 2x-downsampled YIN pitch buffers (ZERO GC allocations inside process())
    // Running YIN at half sample rate with a 512-sample hop cuts real-time audio-thread CPU ~8x
    this.detectSize = 1536;
    this.dsSize = 768;
    this.dsSr = sampleRate * 0.5;
    this.detectBuf = new Float32Array(this.detectSize);
    this.dsBuf = new Float32Array(this.dsSize);
    this.maxLag = Math.min(Math.floor(this.dsSize / 2) - 2, Math.floor(this.dsSr / 70));
    this.yinCmnd = new Float32Array(this.maxLag + 2);
    this.detectIdx = 0;
    this.detectHop = 0;

    // Median & semitone hysteresis stability state
    this.freqHist = [0, 0, 0];
    this.freqHistIdx = 0;
    this.lastValidMidi = 0;
    this.lastSnappedMidi = -999;
    this.unvoicedHops = 999;

    this.currentRatio = 1;
    this.targetRatio = 1;
    this.shiftEngage = 0;

    // Circular buffer for latency-matched dry & 42ms dual-head Hann cubic granular shifter
    this.ringSize = 8192;
    this.ringMask = this.ringSize - 1;
    this.ring = new Float32Array(this.ringSize);
    this.writePos = 0;
    this.grainSize = Math.max(1024, Math.min(3072, Math.floor(sampleRate * 0.042)));
    this.phase = 0;
    this.reportedCount = 0;

    // Cached AudioParam coefficients to avoid Math.pow/Math.exp on every 128-sample block
    this.cachedGateThreshDb = -999;
    this.cachedOpenThreshLin = 0.0025;
    this.cachedCloseThreshLin = 0.00125;
    this.cachedGateReleaseMs = -1;
    this.cachedReleaseCoeff = Math.exp(-1 / Math.max(1, sampleRate * 0.22));
    this.attackCoeff = Math.exp(-1 / Math.max(1, sampleRate * 0.005));
    this.envCoeff = Math.exp(-1 / Math.max(1, sampleRate * 0.015));
    this.engageAlpha = Math.exp(-1 / Math.max(1, sampleRate * 0.025));
    this.holdMax = Math.floor(sampleRate * 0.11);

    this.port.onmessage = (ev) => {
      if (ev.data && Array.isArray(ev.data.scaleClasses) && ev.data.scaleClasses.length > 0) {
        this.scaleClasses = ev.data.scaleClasses;
        this.lastSnappedMidi = -999;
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
    if (rms < 0.012) return null;

    // Bypass unvoiced sibilance & consonants ("s", "t", "f", breath)
    if (zcrCount / Math.max(1, len - 1) > 0.28) return null;

    const minLag = Math.max(6, Math.floor(this.dsSr / 1000));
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
      let minVal = 0.22;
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
    return this.dsSr / betterTau;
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
    // Semitone boundary hysteresis (±0.14 semi) stops vibrato from fluttering between two notes
    if (this.lastSnappedMidi !== -999 && bestMidi !== this.lastSnappedMidi) {
      const prevDist = Math.abs(this.lastSnappedMidi - midi);
      if (prevDist - bestDist < 0.14) {
        bestMidi = this.lastSnappedMidi;
      }
    }
    this.lastSnappedMidi = bestMidi;
    const diffSemis = Math.max(-4, Math.min(4, bestMidi - midi));
    return Math.pow(2, diffSemis / 12);
  }

  // 4-point cubic Hermite interpolation eliminates linear-interpolation grain raspiness
  readRingCubic(pos) {
    const len = this.ringSize;
    const mask = this.ringMask;
    let p = pos % len;
    if (p < 0) p += len;
    const i1 = Math.floor(p) & mask;
    const t = p - Math.floor(p);
    const i0 = (i1 - 1) & mask;
    const i2 = (i1 + 1) & mask;
    const i3 = (i1 + 2) & mask;
    const y0 = this.ring[i0];
    const y1 = this.ring[i1];
    const y2 = this.ring[i2];
    const y3 = this.ring[i3];
    const c0 = y1;
    const c1 = 0.5 * (y2 - y0);
    const c2 = y0 - 2.5 * y1 + 2 * y2 - 0.5 * y3;
    const c3 = 0.5 * (y3 - y0) + 1.5 * (y1 - y2);
    return ((c3 * t + c2) * t + c1) * t + c0;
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
    const pitchEnabled = parameters.pitchEnabled[0] >= 0.5;

    // Zero-overhead clean bypass fast path when both Gate & Live AutoPitch are off
    if (!gateEnabled && !pitchEnabled) {
      this.gateIsOpen = true;
      this.gateGain = 1.0;
      this.currentRatio = 1.0;
      this.targetRatio = 1.0;
      this.shiftEngage = 0.0;
      this.lastSnappedMidi = -999;
      outL.set(inCh);
      if (outR) outR.set(inCh);
      return true;
    }

    const gateThreshDb = parameters.gateThresholdDb[0];
    if (gateThreshDb !== this.cachedGateThreshDb) {
      this.cachedGateThreshDb = gateThreshDb;
      this.cachedOpenThreshLin = Math.pow(10, gateThreshDb / 20);
      this.cachedCloseThreshLin = this.cachedOpenThreshLin * 0.5;
    }
    const gateReleaseMs = parameters.gateReleaseMs[0];
    if (gateReleaseMs !== this.cachedGateReleaseMs) {
      this.cachedGateReleaseMs = gateReleaseMs;
      this.cachedReleaseCoeff = Math.exp(-1 / Math.max(1, (sampleRate * gateReleaseMs) / 1000));
    }

    const openThreshLin = this.cachedOpenThreshLin;
    const closeThreshLin = this.cachedCloseThreshLin;
    const retuneSpeed = parameters.retuneSpeed[0];
    const pitchMix = parameters.pitchMix[0];

    const attackCoeff = this.attackCoeff;
    const releaseCoeff = this.cachedReleaseCoeff;
    const envCoeff = this.envCoeff;
    const holdMax = this.holdMax;

    const ratioAlpha = 0.002 + (1 - retuneSpeed) * 0.032;
    const engageAlpha = this.engageAlpha;
    const dryDelay = 32 + 0.5 * this.grainSize;

    for (let i = 0; i < blockLen; i++) {
      // Subsonic 48 Hz high-pass rumble blocker with NaN protection
      let rawIn = inCh[i];
      if (!Number.isFinite(rawIn)) rawIn = 0;
      const hpOut = this.hpAlpha * (this.hpPrevY + rawIn - this.hpPrevX);
      this.hpPrevX = rawIn;
      this.hpPrevY = hpOut;
      let x = hpOut;

      // 1. Gentle Downward Expander / Noise Gate with hysteresis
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
          // Smooth -28 dB downward expansion floor avoids hard cutoff clicks on soft syllables
          this.gateGain = releaseCoeff * this.gateGain + (1 - releaseCoeff) * 0.04;
        }
        x *= this.gateGain;
      } else {
        this.gateIsOpen = true;
        this.gateGain = 1.0;
      }

      // 2. Write signal into circular buffer
      this.ring[this.writePos] = x;

      if (pitchEnabled) {
        this.detectBuf[this.detectIdx] = x;
        this.detectIdx++;
        if (this.detectIdx >= this.detectSize) this.detectIdx = 0;
        this.detectHop++;

        if (this.detectHop >= 512) {
          this.detectHop = 0;
          if (this.envRms >= 0.008) {
            // Downsample 2x with simple anti-alias box filter for ~8x lower CPU load
            const dSize = this.detectSize;
            let rIdx = this.detectIdx;
            for (let k = 0; k < this.dsSize; k++) {
              const s0 = this.detectBuf[rIdx];
              rIdx++;
              if (rIdx >= dSize) rIdx = 0;
              const s1 = this.detectBuf[rIdx];
              rIdx++;
              if (rIdx >= dSize) rIdx = 0;
              this.dsBuf[k] = 0.5 * (s0 + s1);
            }

            const rawHz = this.detectPitchYin(this.dsBuf);
            if (rawHz && rawHz > 65 && rawHz < 1050) {
              this.freqHist[this.freqHistIdx] = rawHz;
              this.freqHistIdx = (this.freqHistIdx + 1) % 3;
              const medHz =
                this.freqHist[0] > 0 && this.freqHist[1] > 0 && this.freqHist[2] > 0
                  ? this.median3(this.freqHist[0], this.freqHist[1], this.freqHist[2])
                  : rawHz;

              const medMidi = 69 + 12 * Math.log2(medHz / 440);
              if (
                this.lastValidMidi === 0 ||
                Math.abs(medMidi - this.lastValidMidi) < 7 ||
                this.unvoicedHops > 6
              ) {
                this.lastValidMidi = medMidi;
                this.targetRatio = this.snapRatio(medHz);
              }
              this.unvoicedHops = 0;
            } else {
              this.unvoicedHops++;
              if (this.unvoicedHops > 14) {
                this.targetRatio = 1.0;
                if (this.unvoicedHops > 40) {
                  this.lastValidMidi = 0;
                  this.lastSnappedMidi = -999;
                  this.freqHist[0] = 0;
                  this.freqHist[1] = 0;
                  this.freqHist[2] = 0;
                }
              }
            }
          } else {
            this.unvoicedHops++;
            if (this.unvoicedHops > 14) {
              this.targetRatio = 1.0;
              if (this.unvoicedHops > 40) {
                this.lastValidMidi = 0;
                this.lastSnappedMidi = -999;
                this.freqHist[0] = 0;
                this.freqHist[1] = 0;
                this.freqHist[2] = 0;
              }
            }
          }
        }

        this.currentRatio += (this.targetRatio - this.currentRatio) * ratioAlpha;
        const needsShift = Math.abs(1 - this.currentRatio) > 0.0025;
        const engageTarget = needsShift ? 1.0 : 0.0;
        this.shiftEngage = engageAlpha * this.shiftEngage + (1 - engageAlpha) * engageTarget;

        // Constant latency-aligned dry tap prevents ANY comb-filtering when engaging/disengaging pitch shift
        const dryAligned = this.readRingCubic(this.writePos - dryDelay);
        if (this.shiftEngage > 0.002 && pitchMix > 0.002) {
          const delta = 1 - this.currentRatio;
          this.phase = (this.phase + delta / this.grainSize) % 1;
          if (this.phase < 0) this.phase += 1;

          const p1 = this.phase;
          const p2 = (this.phase + 0.5) % 1;
          const w1 = 0.5 * (1 - Math.cos(2 * Math.PI * p1));
          const w2 = 0.5 * (1 - Math.cos(2 * Math.PI * p2));

          const read1 = this.writePos - 32 - p1 * this.grainSize;
          const read2 = this.writePos - 32 - p2 * this.grainSize;
          const wet = this.readRingCubic(read1) * w1 + this.readRingCubic(read2) * w2;
          const blend = pitchMix * this.shiftEngage;
          x = dryAligned * (1 - blend) + wet * blend;
        } else {
          x = dryAligned;
        }
      } else {
        this.currentRatio = 1.0;
        this.targetRatio = 1.0;
        this.shiftEngage = 0.0;
        this.lastSnappedMidi = -999;
      }

      if (!Number.isFinite(x)) x = 0;
      else if (x > 0.92) x = 0.92 + 0.075 * Math.tanh((x - 0.92) * 8.0);
      else if (x < -0.92) x = -0.92 - 0.075 * Math.tanh((-x - 0.92) * 8.0);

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
      { name: 'gateThresholdDb', defaultValue: -52, minValue: -64, maxValue: -8, automationRate: 'k-rate' },
      { name: 'gateReleaseMs', defaultValue: 220, minValue: 20, maxValue: 500, automationRate: 'k-rate' },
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
    const closeThreshLin = openThreshLin * 0.5;
    const gateReleaseMs = parameters.gateReleaseMs[0];
    const attackCoeff = Math.exp(-1 / Math.max(1, sampleRate * 0.005));
    const releaseCoeff = Math.exp(-1 / Math.max(1, (sampleRate * gateReleaseMs) / 1000));
    const envCoeff = Math.exp(-1 / Math.max(1, sampleRate * 0.015));
    const holdMax = Math.floor(sampleRate * 0.11);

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
        this.gateGain = releaseCoeff * this.gateGain + (1 - releaseCoeff) * 0.04;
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
