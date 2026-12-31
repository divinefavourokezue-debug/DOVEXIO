/**
 * Real-time AudioWorklet DSP suite for sweet, smooth studio vocals:
 *  1. `StemlineVocalProcessor`: 48 Hz rumble blocker + smooth hysteresis downward expander/gate +
 *     2x-downsampled zero-allocation YIN CMND pitch tracking with ZCR consonant guard +
 *     even-period Pitch-Synchronous Overlap-Add (2*m*T0 Hann grains + cubic Hermite interpolation)
 *     and comb-filter-free strength scaling.
 *  2. `StemlineTrackAutoPitchProcessor`: Real-time playback & live-FX AutoPitch + Formant +
 *     Stereo Pitched Harmony generator (Duet detune, 3rds, 5ths, ±Octaves, Chip/Gorgon shifts).
 *  3. `StemlineDynamicDeEsserProcessor`: True dynamic sidechain sibilance controller that ducks
 *     only sharp "S/SH/T" spikes while keeping vocal air wide open on vowels.
 *  4. `StemlineTrackGateProcessor`: Zero-latency downward expander & rumble guard.
 */

import { RootKey, ScaleType } from '../types/studio';
import { getScalePitchClasses } from './musicTheory';

const WORKLET_PROCESSOR_CODE = /* js */ `
function passDryBlock(inputs, outputs) {
  const input = inputs && inputs[0];
  const output = outputs && outputs[0];
  if (!output || output.length === 0 || !output[0]) return true;
  const outL = output[0];
  const outR = output[1] || null;
  if (!input || input.length === 0 || !input[0]) {
    outL.fill(0);
    if (outR) outR.fill(0);
    return true;
  }
  outL.set(input[0]);
  if (outR && outR !== outL) {
    outR.set(input[1] || input[0]);
  }
  return true;
}

function yinDetect(buf, dsSr, maxLag, cmnd) {
  const len = buf.length;
  let rmsSq = 0;
  let zcrCount = 0;
  for (let i = 0; i < len; i++) {
    const v = buf[i];
    if ((i & 1) === 0) rmsSq += v * v;
    if (i > 0 && (v >= 0) !== (buf[i - 1] >= 0)) zcrCount++;
  }
  const rms = Math.sqrt((rmsSq * 2) / len);
  if (rms < 0.0045) return null;

  // Leave unvoiced sibilants & consonants ("s", "t", "f", "ch", breath) untouched for natural clarity
  // Sample-rate-invariant equivalent of ~2600 Hz average crossing rate
  if ((zcrCount * dsSr) / Math.max(1, 2 * (len - 1)) > 2600) return null;

  const minLag = Math.max(8, Math.floor(dsSr / 980));
  if (maxLag <= minLag + 2) return null;

  cmnd[0] = 1;
  const limit = len - maxLag;

  // Base cumulative energy approximation for sub-minLag range
  let initSum = 0;
  for (let j = 0; j < limit; j += 4) {
    const d = buf[j] - buf[j + minLag];
    initSum += d * d;
  }
  let runningSum = initSum * 4 * minLag;

  for (let tau = 1; tau < minLag; tau++) {
    cmnd[tau] = 1.0;
  }

  for (let tau = minLag; tau <= maxLag; tau++) {
    let sum = 0;
    // Step j by 2 cuts inner loop ops by 50% while preserving difference curve shape
    for (let j = 0; j < limit; j += 2) {
      const d = buf[j] - buf[j + tau];
      sum += d * d;
    }
    sum *= 2;
    runningSum += sum;
    cmnd[tau] = runningSum > 1e-8 ? (sum * tau) / runningSum : 1;
  }

  let tauEstimate = -1;
  for (let tau = minLag; tau < maxLag; tau++) {
    if (cmnd[tau] < 0.13) {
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
  if (tauEstimate > minLag && tauEstimate < maxLag) {
    const s0 = cmnd[tauEstimate - 1];
    const s1 = cmnd[tauEstimate];
    const s2 = cmnd[tauEstimate + 1];
    const denom = 2 * (2 * s1 - s2 - s0);
    if (Math.abs(denom) > 1e-6) {
      betterTau = tauEstimate + (s2 - s0) / denom;
    }
  }
  if (betterTau <= 0) return null;
  return dsSr / betterTau;
}

function median3Val(a, b, c) {
  if (a > b) {
    if (b > c) return b;
    return a > c ? c : a;
  }
  if (a > c) return a;
  return b > c ? c : b;
}

function readRingCubicBuf(ring, ringMask, pos) {
  const pFloor = Math.floor(pos);
  const t = pos - pFloor;
  const i1 = pFloor & ringMask;
  const i0 = (i1 - 1) & ringMask;
  const i2 = (i1 + 1) & ringMask;
  const i3 = (i1 + 2) & ringMask;
  const y0 = ring[i0];
  const y1 = ring[i1];
  const y2 = ring[i2];
  const y3 = ring[i3];
  const c0 = y1;
  const c1 = 0.5 * (y2 - y0);
  const c2 = y0 - 2.5 * y1 + 2 * y2 - 0.5 * y3;
  const c3 = 0.5 * (y3 - y0) + 1.5 * (y1 - y2);
  return ((c3 * t + c2) * t + c1) * t + c0;
}

function readRingLinBuf(ring, ringMask, pos) {
  const pFloor = Math.floor(pos);
  const t = pos - pFloor;
  const i0 = pFloor & ringMask;
  const i1 = (pFloor + 1) & ringMask;
  return ring[i0] + (ring[i1] - ring[i0]) * t;
}

function readHannLin(hann, phase) {
  const f = (phase - Math.floor(phase)) * 2048;
  const i0 = Math.floor(f) & 2047;
  const i1 = (i0 + 1) & 2047;
  const frac = f - Math.floor(f);
  return hann[i0] + (hann[i1] - hann[i0]) * frac;
}

function computeEvenPeriodGrainSize(freqHz, sr) {
  const t0 = sr / Math.max(70, Math.min(920, freqHz || 190));
  const targetWindow = sr * 0.026;
  const evenPeriods = 2 * Math.max(1, Math.min(10, Math.round(targetWindow / (2 * t0))));
  const minG = Math.max(240, Math.floor(sr * 0.016));
  const maxG = Math.max(minG + 64, Math.min(2048, Math.floor(sr * 0.044)));
  return Math.max(minG, Math.min(maxG, evenPeriods * t0));
}

class StemlineVocalProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'gateEnabled', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'gateThresholdDb', defaultValue: -52, minValue: -64, maxValue: -8, automationRate: 'k-rate' },
      { name: 'gateReleaseMs', defaultValue: 220, minValue: 20, maxValue: 500, automationRate: 'k-rate' },
      { name: 'pitchEnabled', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'retuneSpeed', defaultValue: 0.25, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'pitchMix', defaultValue: 0.85, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
    ];
  }

  constructor() {
    super();
    this.scaleClasses = [0, 2, 3, 5, 7, 8, 10];

    this.hpPrevX = 0;
    this.hpPrevY = 0;
    this.hpAlpha = Math.exp((-2 * Math.PI * 48) / sampleRate);

    this.envRms = 0;
    this.gateGain = 1;
    this.gateIsOpen = true;
    this.holdSamples = 0;
    this.lastGateOpen = true;

    this.detectSize = 1536;
    this.dsSize = 384;
    this.dsSr = sampleRate * 0.25;
    this.detectBuf = new Float32Array(this.detectSize);
    this.dsBuf = new Float32Array(this.dsSize);
    this.maxLag = Math.min(Math.floor(this.dsSize / 2) - 2, Math.floor(this.dsSr / 70));
    this.yinCmnd = new Float32Array(this.maxLag + 2);
    this.detectIdx = 0;
    this.detectHop = 0;
    this.hopSamples = Math.max(256, Math.min(512, Math.floor(sampleRate * 0.011)));

    this.freqHist = [0, 0, 0];
    this.freqHistIdx = 0;
    this.lastValidMidi = 0;
    this.lastSnappedMidi = -999;
    this.pendingJumpMidi = 0;
    this.pendingJumpCount = 0;
    this.isVoicedFrame = false;
    this.unvoicedHops = 999;

    this.currentRatio = 1;
    this.targetRatio = 1;
    this.shiftEngage = 0;
    this.cachedRetuneSpeed = -1;
    this.cachedRatioCoeff = Math.exp(-1 / Math.max(1, sampleRate * 0.018));

    this.ringSize = 8192;
    this.ringMask = this.ringSize - 1;
    this.ring = new Float32Array(this.ringSize);
    this.writePos = 0;
    this.baseGrainSize = Math.max(768, Math.min(1800, Math.floor(sampleRate * 0.026)));
    this.grainSize = this.baseGrainSize;
    this.targetGrainSize = this.baseGrainSize;
    this.phase = 0;
    this.reportedCount = 0;

    this.cachedGateThreshDb = -999;
    this.cachedOpenThreshLin = 0.0025;
    this.cachedCloseThreshLin = 0.00125;
    this.cachedGateReleaseMs = -1;
    this.cachedReleaseCoeff = Math.exp(-1 / Math.max(1, sampleRate * 0.22));
    this.attackCoeff = Math.exp(-1 / Math.max(1, sampleRate * 0.005));
    this.envCoeff = Math.exp(-1 / Math.max(1, sampleRate * 0.015));
    this.engageAlpha = Math.exp(-1 / Math.max(1, sampleRate * 0.026));
    this.holdMax = Math.floor(sampleRate * 0.11);

    this.hannTab = new Float32Array(2048);
    for (let i = 0; i < 2048; i++) {
      this.hannTab[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / 2048));
    }

    this.failed = false;
    this.port.onmessage = (ev) => {
      if (ev.data && Array.isArray(ev.data.scaleClasses) && ev.data.scaleClasses.length > 0) {
        this.scaleClasses = ev.data.scaleClasses;
        this.lastSnappedMidi = -999;
      }
    };
  }

  snapRatio(freqHz, pitchMix) {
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
    if (this.lastSnappedMidi !== -999 && bestMidi !== this.lastSnappedMidi) {
      const prevDist = Math.abs(this.lastSnappedMidi - midi);
      if (prevDist - bestDist < 0.14) {
        bestMidi = this.lastSnappedMidi;
      }
    }
    this.lastSnappedMidi = bestMidi;
    const strength = Math.max(0, Math.min(1, pitchMix));
    const diffSemis = Math.max(-4, Math.min(4, bestMidi - midi)) * strength;
    return Math.pow(2, diffSemis / 12);
  }

  process(inputs, outputs, parameters) {
    if (this.failed) return passDryBlock(inputs, outputs);
    try {
      const input = inputs[0];
      const output = outputs[0];
      if (!input || input.length === 0 || !input[0] || !output || output.length === 0 || !output[0]) return true;

      const inCh = input[0];
      const outL = output[0];
      const outR = output[1] || null;
      const blockLen = inCh.length;

    const gateEnabled = parameters.gateEnabled[0] >= 0.5;
    const pitchEnabled = parameters.pitchEnabled[0] >= 0.5;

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
    if (retuneSpeed !== this.cachedRetuneSpeed) {
      this.cachedRetuneSpeed = retuneSpeed;
      // Fixed polarity matching UI & catalogs:
      const s = Math.max(0, Math.min(1, retuneSpeed));
      const tauSec = 0.007 + Math.pow(s, 1.65) * 0.081;
      this.cachedRatioCoeff = Math.exp(-1 / Math.max(1, sampleRate * tauSec));
    }
    const pitchMix = parameters.pitchMix[0];

    const attackCoeff = this.attackCoeff;
    const releaseCoeff = this.cachedReleaseCoeff;
    const envCoeff = this.envCoeff;
    const holdMax = this.holdMax;

    const ratioCoeff = this.cachedRatioCoeff;
    const engageAlpha = this.engageAlpha;
    const hann = this.hannTab;

    for (let i = 0; i < blockLen; i++) {
      let rawIn = inCh[i];
      if (!Number.isFinite(rawIn)) rawIn = 0;
      const hpOut = this.hpAlpha * (this.hpPrevY + rawIn - this.hpPrevX);
      this.hpPrevX = rawIn;
      this.hpPrevY = hpOut;
      let x = hpOut;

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
          this.gateGain = releaseCoeff * this.gateGain + (1 - releaseCoeff) * 0.04;
        }
        x *= this.gateGain;
      } else {
        this.gateIsOpen = true;
        this.gateGain = 1.0;
      }

      this.ring[this.writePos] = x;

      if (pitchEnabled) {
        this.detectBuf[this.detectIdx] = x;
        this.detectIdx++;
        if (this.detectIdx >= this.detectSize) this.detectIdx = 0;
        this.detectHop++;

        if (this.detectHop >= this.hopSamples) {
          this.detectHop = 0;
          if (this.envRms >= 0.005) {
            const dSize = this.detectSize;
            let rIdx = this.detectIdx;
            for (let k = 0; k < this.dsSize; k++) {
              const s0 = this.detectBuf[rIdx];
              rIdx = rIdx + 1 >= dSize ? 0 : rIdx + 1;
              const s1 = this.detectBuf[rIdx];
              rIdx = rIdx + 1 >= dSize ? 0 : rIdx + 1;
              const s2 = this.detectBuf[rIdx];
              rIdx = rIdx + 1 >= dSize ? 0 : rIdx + 1;
              const s3 = this.detectBuf[rIdx];
              rIdx = rIdx + 1 >= dSize ? 0 : rIdx + 1;
              this.dsBuf[k] = 0.25 * (s0 + s1 + s2 + s3);
            }

            const rawHz = yinDetect(this.dsBuf, this.dsSr, this.maxLag, this.yinCmnd);
            if (rawHz && rawHz > 65 && rawHz < 1020) {
              this.isVoicedFrame = true;
              this.freqHist[this.freqHistIdx] = rawHz;
              this.freqHistIdx = (this.freqHistIdx + 1) % 3;
              const medHz =
                this.freqHist[0] > 0 && this.freqHist[1] > 0 && this.freqHist[2] > 0
                  ? median3Val(this.freqHist[0], this.freqHist[1], this.freqHist[2])
                  : rawHz;

              const medMidi = 69 + 12 * Math.log2(medHz / 440);
              const nextRatio = this.snapRatio(medHz, pitchMix);
              const jumpSemis = this.lastValidMidi > 0 ? Math.abs(medMidi - this.lastValidMidi) : 0;

              if (this.lastValidMidi === 0 || jumpSemis < 5.5 || this.unvoicedHops > 7) {
                this.lastValidMidi = medMidi;
                this.targetRatio = nextRatio;
                this.targetGrainSize = computeEvenPeriodGrainSize(medHz, sampleRate);
                this.pendingJumpCount = 0;
              } else {
                if (this.pendingJumpCount > 0 && Math.abs(medMidi - this.pendingJumpMidi) < 2.2) {
                  this.lastValidMidi = medMidi;
                  this.targetRatio = nextRatio;
                  this.targetGrainSize = computeEvenPeriodGrainSize(medHz, sampleRate);
                  this.pendingJumpCount = 0;
                } else {
                  this.pendingJumpMidi = medMidi;
                  this.pendingJumpCount = 1;
                }
              }
              this.unvoicedHops = 0;
            } else {
              this.isVoicedFrame = false;
              this.pendingJumpCount = 0;
              this.unvoicedHops++;
              if (this.unvoicedHops > 8) {
                this.targetRatio = 1.0;
                if (this.unvoicedHops > 32) {
                  this.lastValidMidi = 0;
                  this.lastSnappedMidi = -999;
                  this.freqHist[0] = 0;
                  this.freqHist[1] = 0;
                  this.freqHist[2] = 0;
                }
              }
            }
          } else {
            this.isVoicedFrame = false;
            this.pendingJumpCount = 0;
            this.unvoicedHops++;
            if (this.unvoicedHops > 8) {
              this.targetRatio = 1.0;
              if (this.unvoicedHops > 32) {
                this.lastValidMidi = 0;
                this.lastSnappedMidi = -999;
                this.freqHist[0] = 0;
                this.freqHist[1] = 0;
                this.freqHist[2] = 0;
              }
            }
          }
        }

        // Smooth pitch-period-locked grain size adjustment
        this.grainSize += (this.targetGrainSize - this.grainSize) * 0.00055;
        this.currentRatio = ratioCoeff * this.currentRatio + (1 - ratioCoeff) * this.targetRatio;

        const voicedActive = this.isVoicedFrame || this.unvoicedHops <= 8;
        const needsShift = voicedActive && Math.abs(1 - this.currentRatio) > 0.0018 && pitchMix > 0.005;
        const engageTarget = needsShift ? 1.0 : 0.0;
        this.shiftEngage = engageAlpha * this.shiftEngage + (1 - engageAlpha) * engageTarget;

        const dryDelay = 32 + 0.5 * this.grainSize;
        const dryAligned = readRingCubicBuf(this.ring, this.ringMask, this.writePos - dryDelay);

        if (this.shiftEngage > 0.002) {
          const delta = 1 - this.currentRatio;
          this.phase = (this.phase + delta / this.grainSize) % 1;
          if (this.phase < 0) this.phase += 1;

          const p1 = this.phase;
          const p2 = (this.phase + 0.5) % 1;
          const w1 = readHannLin(hann, p1);
          const w2 = readHannLin(hann, p2);

          const read1 = this.writePos - 32 - p1 * this.grainSize;
          const read2 = this.writePos - 32 - p2 * this.grainSize;
          const wet =
            readRingCubicBuf(this.ring, this.ringMask, read1) * w1 +
            readRingCubicBuf(this.ring, this.ringMask, read2) * w2;
          // Note: correction strength already scales diffSemis directly in snapRatio,
          // so crossfading shiftEngage only happens gracefully at unvoiced boundaries (0 comb-filtering!).
          x = dryAligned * (1 - this.shiftEngage) + wet * this.shiftEngage;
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
    } catch {
      if (!this.failed) {
        this.failed = true;
        try { this.port.postMessage({ processorError: true }); } catch { /* ignore */ }
      }
      return passDryBlock(inputs, outputs);
    }
  }
}

class StemlineTrackAutoPitchProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'enabled', defaultValue: 1, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'strength', defaultValue: 0.85, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'retuneSpeed', defaultValue: 0.16, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'wetDry', defaultValue: 0.92, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'pitchShiftSemis', defaultValue: 0, minValue: -12, maxValue: 12, automationRate: 'k-rate' },
      { name: 'harmonyLevel', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'harmonyInterval', defaultValue: 0, minValue: -12, maxValue: 12, automationRate: 'k-rate' },
      { name: 'doubleDetuneCents', defaultValue: 12, minValue: 0, maxValue: 35, automationRate: 'k-rate' },
    ];
  }

  constructor() {
    super();
    this.scaleClasses = [0, 2, 3, 5, 7, 8, 10];
    this.envRms = 0;
    this.detectSize = 1344;
    this.dsSize = 224;
    this.dsSr = sampleRate / 6;
    this.detectBuf = new Float32Array(this.detectSize);
    this.dsBuf = new Float32Array(this.dsSize);
    this.maxLag = Math.min(Math.floor(this.dsSize / 2) - 2, Math.floor(this.dsSr / 70));
    this.yinCmnd = new Float32Array(this.maxLag + 2);
    this.detectIdx = 0;
    this.detectHop = 0;
    this.hopSamples = Math.max(256, Math.min(1024, Math.floor(sampleRate * 0.02)));
    this.silentSamples = 0;
    this.ringsCleared = false;

    this.freqHist = [0, 0, 0];
    this.freqHistIdx = 0;
    this.lastValidMidi = 0;
    this.lastSnappedMidi = -999;
    this.pendingJumpMidi = 0;
    this.pendingJumpCount = 0;
    this.isVoicedFrame = false;
    this.unvoicedHops = 999;

    this.currentCorrRatio = 1;
    this.targetCorrRatio = 1;
    this.shiftEngage = 0;
    this.harmEngage = 0;
    this.cachedRetuneSpeed = -1;
    this.cachedRatioCoeff = Math.exp(-1 / Math.max(1, sampleRate * 0.015));

    this.ringSize = 8192;
    this.ringMask = this.ringSize - 1;
    this.ringL = new Float32Array(this.ringSize);
    this.ringR = new Float32Array(this.ringSize);
    this.writePos = 0;

    this.grainSize = Math.max(768, Math.min(1800, Math.floor(sampleRate * 0.026)));
    this.targetGrainSize = this.grainSize;
    this.phaseLead = 0;
    this.phaseHarmL = 0;
    this.phaseHarmR = 0.25;

    this.envCoeff = Math.exp(-1 / Math.max(1, sampleRate * 0.012));
    this.engageAlpha = Math.exp(-1 / Math.max(1, sampleRate * 0.028));

    this.hannTab = new Float32Array(2048);
    for (let i = 0; i < 2048; i++) {
      this.hannTab[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / 2048));
    }

    // Independent stereo high-pass shimmer filters on harmony voices so bass stays crisp & stereo image stays clean
    this.harmHpXL = 0;
    this.harmHpYL = 0;
    this.harmHpXR = 0;
    this.harmHpYR = 0;
    this.harmHpAlpha = Math.exp((-2 * Math.PI * 220) / sampleRate);
    this.hbCounter = 0;
    this.hbInterval = Math.max(4096, Math.floor(sampleRate * 0.25));
    this.sentFirstHb = false;

    this.failed = false;
    this.port.onmessage = (ev) => {
      if (ev.data && Array.isArray(ev.data.scaleClasses) && ev.data.scaleClasses.length > 0) {
        this.scaleClasses = ev.data.scaleClasses;
        this.lastSnappedMidi = -999;
      }
    };
  }

  snapShiftSemis(freqHz, effectiveStrength) {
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
    if (this.lastSnappedMidi !== -999 && bestMidi !== this.lastSnappedMidi) {
      const prevDist = Math.abs(this.lastSnappedMidi - midi);
      if (prevDist - bestDist < 0.14) {
        bestMidi = this.lastSnappedMidi;
      }
    }
    this.lastSnappedMidi = bestMidi;
    const diffSemis = Math.max(-4, Math.min(4, bestMidi - midi)) * effectiveStrength;
    return Math.pow(2, diffSemis / 12);
  }

  process(inputs, outputs, parameters) {
    if (this.failed) return passDryBlock(inputs, outputs);
    try {
      const input = inputs[0];
      const output = outputs[0];
      if (!input || input.length === 0 || !input[0] || !output || output.length === 0 || !output[0]) return true;

      const inL = input[0];
      const hasStereoIn = Boolean(input[1] && input[1] !== inL);
      const inR = hasStereoIn ? input[1] : inL;
      const outL = output[0];
      const outR = output[1] || output[0];
      const blockLen = inL.length;

      const enabled = parameters.enabled[0] >= 0.5;
      if (!enabled) {
        outL.set(inL);
        if (outR !== outL) outR.set(inR);
        this.hbCounter += blockLen;
        if (!this.sentFirstHb || this.hbCounter >= this.hbInterval) {
          this.sentFirstHb = true;
          this.hbCounter = 0;
          try { this.port.postMessage({ hb: 1 }); } catch { /* ignore */ }
        }
        return true;
      }

      const strength = parameters.strength[0];
      const retuneSpeed = parameters.retuneSpeed[0];
      const wetDry = parameters.wetDry[0];
      const pitchShiftSemis = parameters.pitchShiftSemis[0];
      const harmLevel = parameters.harmonyLevel[0];
      const harmInterval = parameters.harmonyInterval[0];
      const detuneCents = parameters.doubleDetuneCents[0];

      const effCorrStrength = Math.max(0, Math.min(1, strength * wetDry));
      const useHarm = harmLevel > 0.015;
      const hasTranspose = Math.abs(pitchShiftSemis) > 0.05;

      // Zero-CPU fast pass-through when correction, transpose, and harmony are all off
      // (still writes ringL/ringR so re-engaging mid-phrase has zero silence gap)
      if (effCorrStrength <= 0.005 && !hasTranspose && !useHarm) {
        let wp = this.writePos;
        const mask = this.ringMask;
        for (let i = 0; i < blockLen; i++) {
          const sL = Number.isFinite(inL[i]) ? inL[i] : 0;
          const sR = hasStereoIn ? (Number.isFinite(inR[i]) ? inR[i] : 0) : sL;
          this.ringL[wp] = sL;
          this.ringR[wp] = sR;
          outL[i] = sL;
          if (outR !== outL) outR[i] = sR;
          wp = (wp + 1) & mask;
        }
        this.writePos = wp;
        this.hbCounter += blockLen;
        if (!this.sentFirstHb || this.hbCounter >= this.hbInterval) {
          this.sentFirstHb = true;
          this.hbCounter = 0;
          try { this.port.postMessage({ hb: 1 }); } catch { /* ignore */ }
        }
        return true;
      }

      // Fast O(1) silence sleep: when track is completely idle between vocal phrases, skip per-sample ring & PSOLA math
      if (this.envRms < 0.00018 && this.shiftEngage < 0.002 && this.harmEngage < 0.002) {
        let blockPeak = 0;
        for (let i = 0; i < blockLen; i++) {
          const vL = inL[i];
          const aL = vL < 0 ? -vL : vL;
          if (aL > blockPeak) blockPeak = aL;
          if (hasStereoIn) {
            const vR = inR[i];
            const aR = vR < 0 ? -vR : vR;
            if (aR > blockPeak) blockPeak = aR;
          }
        }
        if (blockPeak < 0.00025) {
          this.silentSamples += blockLen;
          if (this.silentSamples >= this.ringSize) {
            if (!this.ringsCleared) {
              this.ringL.fill(0);
              this.ringR.fill(0);
              this.detectBuf.fill(0);
              this.ringsCleared = true;
            }
            outL.fill(0);
            if (outR !== outL) outR.fill(0);
            this.hbCounter += blockLen;
            if (!this.sentFirstHb || this.hbCounter >= this.hbInterval) {
              this.sentFirstHb = true;
              this.hbCounter = 0;
              try { this.port.postMessage({ hb: 1 }); } catch { /* ignore */ }
            }
            return true;
          }
        } else {
          this.silentSamples = 0;
          this.ringsCleared = false;
        }
      } else {
        this.silentSamples = 0;
        this.ringsCleared = false;
      }

      if (retuneSpeed !== this.cachedRetuneSpeed) {
        this.cachedRetuneSpeed = retuneSpeed;
        const s = Math.max(0, Math.min(1, retuneSpeed));
        const tauSec = 0.008 + Math.pow(s, 1.65) * 0.080;
        this.cachedRatioCoeff = Math.exp(-1 / Math.max(1, sampleRate * tauSec));
      }

      const ratioCoeff = this.cachedRatioCoeff;
      const envCoeff = this.envCoeff;
      const engageAlpha = this.engageAlpha;
      const hann = this.hannTab;
      const transposeRatio = hasTranspose ? Math.pow(2, (pitchShiftSemis * wetDry) / 12) : 1.0;

      // Stereo harmony ratios: when harmonyInterval === 0 (Duet/Ocean), create plush ±detune stereo doubles;
      // otherwise pitch-shift smoothly to the harmony interval with subtle stereo spread
      const harmRatioL =
        Math.abs(harmInterval) < 0.25
          ? Math.pow(2, -detuneCents / 1200)
          : Math.pow(2, (harmInterval - 0.07) / 12);
      const harmRatioR =
        Math.abs(harmInterval) < 0.25
          ? Math.pow(2, detuneCents / 1200)
          : Math.pow(2, (harmInterval + 0.07) / 12);

    for (let i = 0; i < blockLen; i++) {
      let sL = inL[i];
      let sR = inR[i];
      if (!Number.isFinite(sL)) sL = 0;
      if (!Number.isFinite(sR)) sR = 0;
      const mono = 0.5 * (sL + sR);
      const absM = mono < 0 ? -mono : mono;
      this.envRms = envCoeff * this.envRms + (1 - envCoeff) * absM;

      this.ringL[this.writePos] = sL;
      this.ringR[this.writePos] = sR;

      this.detectBuf[this.detectIdx] = mono;
      this.detectIdx++;
      if (this.detectIdx >= this.detectSize) this.detectIdx = 0;
      this.detectHop++;

      if (this.detectHop >= this.hopSamples) {
        this.detectHop = 0;
        if (this.envRms >= 0.005) {
          const dSize = this.detectSize;
          let rIdx = this.detectIdx;
          const inv6 = 1 / 6;
          for (let k = 0; k < this.dsSize; k++) {
            const x0 = this.detectBuf[rIdx];
            rIdx = rIdx + 1 >= dSize ? 0 : rIdx + 1;
            const x1 = this.detectBuf[rIdx];
            rIdx = rIdx + 1 >= dSize ? 0 : rIdx + 1;
            const x2 = this.detectBuf[rIdx];
            rIdx = rIdx + 1 >= dSize ? 0 : rIdx + 1;
            const x3 = this.detectBuf[rIdx];
            rIdx = rIdx + 1 >= dSize ? 0 : rIdx + 1;
            const x4 = this.detectBuf[rIdx];
            rIdx = rIdx + 1 >= dSize ? 0 : rIdx + 1;
            const x5 = this.detectBuf[rIdx];
            rIdx = rIdx + 1 >= dSize ? 0 : rIdx + 1;
            this.dsBuf[k] = (x0 + x1 + x2 + x3 + x4 + x5) * inv6;
          }

          const rawHz = yinDetect(this.dsBuf, this.dsSr, this.maxLag, this.yinCmnd);
          if (rawHz && rawHz > 65 && rawHz < 1020) {
            this.isVoicedFrame = true;
            this.freqHist[this.freqHistIdx] = rawHz;
            this.freqHistIdx = (this.freqHistIdx + 1) % 3;
            const medHz =
              this.freqHist[0] > 0 && this.freqHist[1] > 0 && this.freqHist[2] > 0
                ? median3Val(this.freqHist[0], this.freqHist[1], this.freqHist[2])
                : rawHz;

            const medMidi = 69 + 12 * Math.log2(medHz / 440);
            const nextRatio = this.snapShiftSemis(medHz, effCorrStrength);
            const jumpSemis = this.lastValidMidi > 0 ? Math.abs(medMidi - this.lastValidMidi) : 0;

            if (this.lastValidMidi === 0 || jumpSemis < 5.5 || this.unvoicedHops > 7) {
              this.lastValidMidi = medMidi;
              this.targetCorrRatio = nextRatio;
              this.targetGrainSize = computeEvenPeriodGrainSize(medHz, sampleRate);
              this.pendingJumpCount = 0;
            } else if (this.pendingJumpCount > 0 && Math.abs(medMidi - this.pendingJumpMidi) < 2.2) {
              this.lastValidMidi = medMidi;
              this.targetCorrRatio = nextRatio;
              this.targetGrainSize = computeEvenPeriodGrainSize(medHz, sampleRate);
              this.pendingJumpCount = 0;
            } else {
              this.pendingJumpMidi = medMidi;
              this.pendingJumpCount = 1;
            }
            this.unvoicedHops = 0;
          } else {
            this.isVoicedFrame = false;
            this.pendingJumpCount = 0;
            this.unvoicedHops++;
            if (this.unvoicedHops > 8) {
              this.targetCorrRatio = 1.0;
              if (this.unvoicedHops > 32) {
                this.lastValidMidi = 0;
                this.lastSnappedMidi = -999;
                this.freqHist[0] = 0;
                this.freqHist[1] = 0;
                this.freqHist[2] = 0;
              }
            }
          }
        } else {
          this.isVoicedFrame = false;
          this.pendingJumpCount = 0;
          this.unvoicedHops++;
          if (this.unvoicedHops > 8) {
            this.targetCorrRatio = 1.0;
          }
        }
      }

      this.grainSize += (this.targetGrainSize - this.grainSize) * 0.00028;
      this.currentCorrRatio = ratioCoeff * this.currentCorrRatio + (1 - ratioCoeff) * this.targetCorrRatio;

      const voicedActive = this.isVoicedFrame || this.unvoicedHops <= 4;
      const leadRatio = this.currentCorrRatio * transposeRatio;
      const needsLeadShift =
        (voicedActive && Math.abs(1 - leadRatio) > 0.0018) || Math.abs(1 - transposeRatio) > 0.002;
      this.shiftEngage = engageAlpha * this.shiftEngage + (1 - engageAlpha) * (needsLeadShift ? 1.0 : 0.0);

      const needsHarm = useHarm && (voicedActive || Math.abs(harmInterval) > 0.5);
      this.harmEngage = engageAlpha * this.harmEngage + (1 - engageAlpha) * (needsHarm ? 1.0 : 0.0);

      let outLeadL = 0;
      let outLeadR = 0;

      if (this.shiftEngage < 0.998) {
        const dryDelay = 32 + 0.5 * this.grainSize;
        outLeadL = readRingLinBuf(this.ringL, this.ringMask, this.writePos - dryDelay);
        outLeadR = hasStereoIn
          ? readRingLinBuf(this.ringR, this.ringMask, this.writePos - dryDelay)
          : outLeadL;
      }

      if (this.shiftEngage > 0.002) {
        const deltaLead = 1 - leadRatio;
        this.phaseLead = (this.phaseLead + deltaLead / this.grainSize) % 1;
        if (this.phaseLead < 0 || !Number.isFinite(this.phaseLead)) this.phaseLead = 0;

        const p1 = this.phaseLead;
        const p2 = (this.phaseLead + 0.5) % 1;
        const w1 = readHannLin(hann, p1);
        const w2 = readHannLin(hann, p2);
        const r1 = this.writePos - 32 - p1 * this.grainSize;
        const r2 = this.writePos - 32 - p2 * this.grainSize;

        const wetL =
          readRingCubicBuf(this.ringL, this.ringMask, r1) * w1 +
          readRingCubicBuf(this.ringL, this.ringMask, r2) * w2;
        const wetR = hasStereoIn
          ? readRingCubicBuf(this.ringR, this.ringMask, r1) * w1 +
            readRingCubicBuf(this.ringR, this.ringMask, r2) * w2
          : wetL;

        if (this.shiftEngage >= 0.998) {
          outLeadL = wetL;
          outLeadR = wetR;
        } else {
          outLeadL = outLeadL * (1 - this.shiftEngage) + wetL * this.shiftEngage;
          outLeadR = hasStereoIn
            ? outLeadR * (1 - this.shiftEngage) + wetR * this.shiftEngage
            : outLeadL;
        }
      }

      if (useHarm && this.harmEngage > 0.002) {
        const ratioL = leadRatio * harmRatioL;
        const ratioR = leadRatio * harmRatioR;

        this.phaseHarmL = (this.phaseHarmL + (1 - ratioL) / this.grainSize) % 1;
        if (this.phaseHarmL < 0 || !Number.isFinite(this.phaseHarmL)) this.phaseHarmL = 0;
        this.phaseHarmR = (this.phaseHarmR + (1 - ratioR) / this.grainSize) % 1;
        if (this.phaseHarmR < 0 || !Number.isFinite(this.phaseHarmR)) this.phaseHarmR = 0;

        const l1 = this.phaseHarmL;
        const l2 = (this.phaseHarmL + 0.5) % 1;
        const lw1 = readHannLin(hann, l1);
        const lw2 = readHannLin(hann, l2);
        const rawHL =
          readRingLinBuf(this.ringL, this.ringMask, this.writePos - 48 - l1 * this.grainSize) * lw1 +
          readRingLinBuf(this.ringL, this.ringMask, this.writePos - 48 - l2 * this.grainSize) * lw2;

        const r1 = this.phaseHarmR;
        const r2 = (this.phaseHarmR + 0.5) % 1;
        const rw1 = readHannLin(hann, r1);
        const rw2 = readHannLin(hann, r2);
        const rawHR =
          readRingLinBuf(this.ringR, this.ringMask, this.writePos - 72 - r1 * this.grainSize) * rw1 +
          readRingLinBuf(this.ringR, this.ringMask, this.writePos - 72 - r2 * this.grainSize) * rw2;

        // Clean independent per-channel 220 Hz HPF on harmony voices (preserves stereo image & avoids low-end mud)
        const sHL = Number.isFinite(rawHL) ? rawHL : 0;
        const hL = this.harmHpAlpha * (this.harmHpYL + sHL - this.harmHpXL);
        this.harmHpXL = sHL;
        this.harmHpYL = Number.isFinite(hL) ? hL : 0;

        const sHR = Number.isFinite(rawHR) ? rawHR : 0;
        const hR = this.harmHpAlpha * (this.harmHpYR + sHR - this.harmHpXR);
        this.harmHpXR = sHR;
        this.harmHpYR = Number.isFinite(hR) ? hR : 0;

        const hGain = harmLevel * 0.38 * this.harmEngage * wetDry;
        outLeadL = outLeadL * (1 - hGain * 0.12) + this.harmHpYL * hGain;
        outLeadR = outLeadR * (1 - hGain * 0.12) + this.harmHpYR * hGain;
      }

      if (!Number.isFinite(outLeadL)) {
        outLeadL = 0;
      } else {
        const axL = outLeadL < 0 ? -outLeadL : outLeadL;
        if (axL > 0.88) {
          outLeadL = (outLeadL < 0 ? -1 : 1) * (0.88 + 0.11 * Math.tanh((axL - 0.88) * 6));
        }
      }
      if (!Number.isFinite(outLeadR)) {
        outLeadR = 0;
      } else {
        const axR = outLeadR < 0 ? -outLeadR : outLeadR;
        if (axR > 0.88) {
          outLeadR = (outLeadR < 0 ? -1 : 1) * (0.88 + 0.11 * Math.tanh((axR - 0.88) * 6));
        }
      }

      this.writePos = (this.writePos + 1) & this.ringMask;
      outL[i] = outLeadL;
      if (outR !== outL) outR[i] = outLeadR;
    }

      this.hbCounter += blockLen;
      if (!this.sentFirstHb || this.hbCounter >= this.hbInterval) {
        this.sentFirstHb = true;
        this.hbCounter = 0;
        try { this.port.postMessage({ hb: 1 }); } catch { /* ignore */ }
      }
      return true;
    } catch {
      if (!this.failed) {
        this.failed = true;
        try { this.port.postMessage({ processorError: true }); } catch { /* ignore */ }
      }
      return passDryBlock(inputs, outputs);
    }
  }
}

class StemlineDynamicDeEsserProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'frequency', defaultValue: 6800, minValue: 4200, maxValue: 10000, automationRate: 'k-rate' },
      { name: 'reduction', defaultValue: -5, minValue: -12, maxValue: 0, automationRate: 'k-rate' },
      { name: 'mix', defaultValue: 1, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
    ];
  }

  constructor() {
    super();
    this.lpL = 0;
    this.lpR = 0;
    this.hpPrevL = 0;
    this.hpOutL = 0;
    this.sibEnv = 0;
    this.bodyEnv = 0;
    this.gainSmooth = 1.0;

    this.cachedFreq = -1;
    this.lpAlpha = Math.exp((-2 * Math.PI * 4600) / sampleRate);
    this.sibHpAlpha = Math.exp((-2 * Math.PI * 5200) / sampleRate);
    this.atkCoeff = Math.exp(-1 / Math.max(1, sampleRate * 0.0018));
    this.relCoeff = Math.exp(-1 / Math.max(1, sampleRate * 0.045));
    this.bodyCoeff = Math.exp(-1 / Math.max(1, sampleRate * 0.015));
    this.failed = false;
  }

  process(inputs, outputs, parameters) {
    if (this.failed) return passDryBlock(inputs, outputs);
    try {
      const input = inputs[0];
      const output = outputs[0];
      if (!input || input.length === 0 || !input[0] || !output || output.length === 0 || !output[0]) return true;

    const freq = parameters.frequency[0];
    const reductionDb = parameters.reduction[0];
    const mix = parameters.mix[0];

    const inL = input[0];
    const inR = input[1] || inL;
    const outL = output[0];
    const outR = output[1] || output[0];
    const len = inL.length;

    if (reductionDb > -0.25 || mix <= 0.01) {
      outL.set(inL);
      if (outR !== outL) outR.set(inR);
      return true;
    }

    if (Math.abs(freq - this.cachedFreq) > 40) {
      this.cachedFreq = freq;
      const splitHz = Math.max(3600, Math.min(8200, freq * 0.72));
      this.lpAlpha = Math.exp((-2 * Math.PI * splitHz) / sampleRate);
      this.sibHpAlpha = Math.exp((-2 * Math.PI * Math.max(4400, freq * 0.85)) / sampleRate);
    }

    const lpAlpha = this.lpAlpha;
    const sibHpAlpha = this.sibHpAlpha;
    const maxAtten = Math.pow(10, Math.max(-14, Math.min(0, reductionDb)) / 20);
    const atkCoeff = this.atkCoeff;
    const relCoeff = this.relCoeff;
    const bodyCoeff = this.bodyCoeff;

    for (let i = 0; i < len; i++) {
      let xL = inL[i];
      let xR = inR[i];
      if (!Number.isFinite(xL)) xL = 0;
      if (!Number.isFinite(xR)) xR = 0;

      // Split into warm low/mid band + high sibilant band
      this.lpL = lpAlpha * this.lpL + (1 - lpAlpha) * xL;
      this.lpR = lpAlpha * this.lpR + (1 - lpAlpha) * xR;
      const highL = xL - this.lpL;
      const highR = xR - this.lpR;

      // Isolate harsh sibilance band > 5.2 kHz
      const monoH = 0.5 * (highL + highR);
      const sibBand = sibHpAlpha * (this.hpOutL + monoH - this.hpPrevL);
      this.hpPrevL = monoH;
      this.hpOutL = sibBand;

      const absSib = sibBand < 0 ? -sibBand : sibBand;
      const absBody = this.lpL < 0 ? -this.lpL : this.lpL;
      this.sibEnv = (absSib > this.sibEnv ? atkCoeff : relCoeff) * this.sibEnv +
        (1 - (absSib > this.sibEnv ? atkCoeff : relCoeff)) * absSib;
      this.bodyEnv = bodyCoeff * this.bodyEnv + (1 - bodyCoeff) * absBody;

      // Trigger dynamic reduction ONLY when high-frequency sibilance rises above vocal body + noise floor
      const excess = this.sibEnv - Math.max(0.012, this.bodyEnv * 0.24);
      let targetHighGain = 1.0;
      if (excess > 0) {
        const amt = Math.min(1, excess * 16);
        targetHighGain = 1.0 - amt * (1.0 - maxAtten);
      }
      const gCoeff = targetHighGain < this.gainSmooth ? atkCoeff : relCoeff;
      this.gainSmooth = gCoeff * this.gainSmooth + (1 - gCoeff) * targetHighGain;

      const effHighGain = 1.0 - mix * (1.0 - this.gainSmooth);
      const yL = this.lpL + highL * effHighGain;
      const yR = this.lpR + highR * effHighGain;
      outL[i] = Number.isFinite(yL) ? yL : 0;
      if (outR !== outL) outR[i] = Number.isFinite(yR) ? yR : 0;
    }
    if (!Number.isFinite(this.lpL)) this.lpL = 0;
    if (!Number.isFinite(this.lpR)) this.lpR = 0;
    if (!Number.isFinite(this.hpOutL)) this.hpOutL = 0;
    if (!Number.isFinite(this.hpPrevL)) this.hpPrevL = 0;
    if (!Number.isFinite(this.sibEnv)) this.sibEnv = 0;
    if (!Number.isFinite(this.bodyEnv)) this.bodyEnv = 0;
    if (!Number.isFinite(this.gainSmooth)) this.gainSmooth = 1.0;

      return true;
    } catch {
      if (!this.failed) {
        this.failed = true;
        try { this.port.postMessage({ processorError: true }); } catch { /* ignore */ }
      }
      return passDryBlock(inputs, outputs);
    }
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
    this.attackCoeff = Math.exp(-1 / Math.max(1, sampleRate * 0.005));
    this.envCoeff = Math.exp(-1 / Math.max(1, sampleRate * 0.015));
    this.holdMax = Math.floor(sampleRate * 0.11);
    this.cachedThreshDb = null;
    this.cachedOpenLin = 0.0025;
    this.cachedCloseLin = 0.00125;
    this.cachedReleaseMs = null;
    this.cachedReleaseCoeff = Math.exp(-1 / Math.max(1, sampleRate * 0.22));
    this.failed = false;
  }

  process(inputs, outputs, parameters) {
    if (this.failed) return passDryBlock(inputs, outputs);
    try {
      const input = inputs[0];
      const output = outputs[0];
      if (!input || input.length === 0 || !input[0] || !output || output.length === 0 || !output[0]) return true;

    const gateEnabled = parameters.gateEnabled[0] >= 0.5;
    const chCount = Math.min(input.length, output.length);
    const len = input[0].length;

    if (!gateEnabled) {
      this.gateIsOpen = true;
      this.gateGain = 1.0;
      for (let ch = 0; ch < chCount; ch++) {
        output[ch].set(input[ch]);
      }
      if (output.length > 1 && input.length === 1 && output[1]) {
        output[1].set(input[0]);
      }
      return true;
    }

    const threshDb = parameters.gateThresholdDb[0];
    if (threshDb !== this.cachedThreshDb) {
      this.cachedThreshDb = threshDb;
      this.cachedOpenLin = Math.pow(10, threshDb / 20);
      this.cachedCloseLin = this.cachedOpenLin * 0.5;
    }
    const gateReleaseMs = parameters.gateReleaseMs[0];
    if (gateReleaseMs !== this.cachedReleaseMs) {
      this.cachedReleaseMs = gateReleaseMs;
      this.cachedReleaseCoeff = Math.exp(-1 / Math.max(1, (sampleRate * gateReleaseMs) / 1000));
    }

    const openThreshLin = this.cachedOpenLin;
    const closeThreshLin = this.cachedCloseLin;
    const attackCoeff = this.attackCoeff;
    const releaseCoeff = this.cachedReleaseCoeff;
    const envCoeff = this.envCoeff;
    const holdMax = this.holdMax;

    const inL = input[0];
    const inR = input[1] || null;
    const outL = output[0];
    const outR = output[1] || null;

    for (let i = 0; i < len; i++) {
      let sL = inL[i];
      if (!Number.isFinite(sL)) sL = 0;
      let sR = inR ? inR[i] : sL;
      if (!Number.isFinite(sR)) sR = 0;
      const aL = sL < 0 ? -sL : sL;
      const aR = sR < 0 ? -sR : sR;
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

      outL[i] = sL * this.gateGain;
      if (outR) outR[i] = inR ? sR * this.gateGain : outL[i];
    }

      return true;
    } catch {
      if (!this.failed) {
        this.failed = true;
        try { this.port.postMessage({ processorError: true }); } catch { /* ignore */ }
      }
      return passDryBlock(inputs, outputs);
    }
  }
}

class StemlineDenoiserProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'denoiseEnabled', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'amount', defaultValue: 0.65, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'sensitivity', defaultValue: 0.55, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'preserveVoice', defaultValue: 0.72, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'rumbleCut', defaultValue: 1, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
    ];
  }

  constructor() {
    super();
    this.fftSize = 512;
    this.hopSize = 128;
    this.ringSize = 1024;
    this.ringMask = 1023;
    this.numBins = 257;

    this.inRingL = new Float32Array(this.ringSize);
    this.inRingR = new Float32Array(this.ringSize);
    this.dryRingL = new Float32Array(this.ringSize);
    this.dryRingR = new Float32Array(this.ringSize);
    this.outRingL = new Float32Array(this.ringSize);
    this.outRingR = new Float32Array(this.ringSize);

    this.writePos = 512;
    this.readPos = 0;
    this.hopCount = 0;
    this.bypassMix = 0;

    // 75 Hz 1-pole high-pass rumble state
    const dt = 1 / sampleRate;
    const rc = 1 / (2 * Math.PI * 75);
    this.hpAlpha = rc / (rc + dt);
    this.hpPrevInL = 0;
    this.hpPrevOutL = 0;
    this.hpPrevInR = 0;
    this.hpPrevOutR = 0;

    // Pre-computed FFT tables (zero allocations in process)
    this.win = new Float32Array(this.fftSize);
    for (let i = 0; i < this.fftSize; i++) {
      this.win[i] = Math.sin((Math.PI * (i + 0.5)) / this.fftSize);
    }

    this.bitRev = new Uint16Array(this.fftSize);
    const bits = 9; // log2(512)
    for (let i = 0; i < this.fftSize; i++) {
      let r = 0;
      for (let b = 0; b < bits; b++) {
        r = (r << 1) | ((i >> b) & 1);
      }
      this.bitRev[i] = r;
    }

    const half = this.fftSize / 2;
    this.cosTab = new Float32Array(half);
    this.sinTab = new Float32Array(half);
    for (let i = 0; i < half; i++) {
      const ang = (-2 * Math.PI * i) / this.fftSize;
      this.cosTab[i] = Math.cos(ang);
      this.sinTab[i] = Math.sin(ang);
    }

    this.reL = new Float32Array(this.fftSize);
    this.imL = new Float32Array(this.fftSize);
    this.reR = new Float32Array(this.fftSize);
    this.imR = new Float32Array(this.fftSize);

    this.framePow = new Float32Array(this.numBins);
    this.noisePsd = new Float32Array(this.numBins).fill(1e-8);
    this.minTrack = new Float32Array(this.numBins).fill(1e-8);
    this.subMin = new Float32Array(this.numBins).fill(1e9);
    this.prevCleanPow = new Float32Array(this.numBins);
    this.instGain = new Float32Array(this.numBins).fill(1);
    this.freqGain = new Float32Array(this.numBins).fill(1);
    this.smoothGain = new Float32Array(this.numBins).fill(1);

    this.minFramesCounter = 0;
    this.minFramesPeriod = Math.max(24, Math.floor((0.5 * sampleRate) / this.hopSize));
    this.prevSpeechEnergy = 0;
    this.warmupFrames = 0;
    this.failed = false;

    this.vocalLowBin = Math.max(1, Math.floor((140 * this.fftSize) / sampleRate));
    this.vocalHighBin = Math.min(this.numBins - 1, Math.floor((4500 * this.fftSize) / sampleRate));
    this.airStartBin = Math.min(this.numBins - 1, Math.floor((6500 * this.fftSize) / sampleRate));
  }

  fftInPlace(re, im, inverse) {
    const n = this.fftSize;
    const bitRev = this.bitRev;
    const cosTab = this.cosTab;
    const sinTab = this.sinTab;

    for (let i = 0; i < n; i++) {
      const j = bitRev[i];
      if (j > i) {
        const tr = re[i];
        re[i] = re[j];
        re[j] = tr;
        const ti = im[i];
        im[i] = im[j];
        im[j] = ti;
      }
    }

    for (let size = 2; size <= n; size <<= 1) {
      const halfSize = size >> 1;
      const step = n / size;
      for (let i = 0; i < n; i += size) {
        for (let k = 0; k < halfSize; k++) {
          const idx = k * step;
          const wr = cosTab[idx];
          const wi = inverse ? -sinTab[idx] : sinTab[idx];
          const evenIdx = i + k;
          const oddIdx = evenIdx + halfSize;
          const tr = wr * re[oddIdx] - wi * im[oddIdx];
          const ti = wr * im[oddIdx] + wi * re[oddIdx];
          re[oddIdx] = re[evenIdx] - tr;
          im[oddIdx] = im[evenIdx] - ti;
          re[evenIdx] += tr;
          im[evenIdx] += ti;
        }
      }
    }

    if (inverse) {
      const invN = 1 / n;
      for (let i = 0; i < n; i++) {
        re[i] *= invN;
        im[i] *= invN;
      }
    }
  }

  processHop(hasStereo, amount, sensitivity, preserveVoice, rumbleCut) {
    const n = this.fftSize;
    const mask = this.ringMask;
    const win = this.win;
    const startIdx = (this.writePos - n) & mask;

    const reL = this.reL;
    const imL = this.imL;
    const reR = this.reR;
    const imR = this.imR;

    let stereoDiff = false;
    for (let i = 0; i < n; i++) {
      const idx = (startIdx + i) & mask;
      const w = win[i];
      const sL = this.inRingL[idx];
      reL[i] = sL * w;
      imL[i] = 0;
      if (hasStereo) {
        const sR = this.inRingR[idx];
        if (!stereoDiff && Math.abs(sL - sR) > 1e-4) stereoDiff = true;
        reR[i] = sR * w;
        imR[i] = 0;
      }
    }
    const useStereoFft = hasStereo && stereoDiff;

    this.fftInPlace(reL, imL, false);
    if (useStereoFft) {
      this.fftInPlace(reR, imR, false);
    }

    const numBins = this.numBins;
    const framePow = this.framePow;
    let totalPow = 0;
    let speechBandEnergy = 0;

    for (let k = 0; k < numBins; k++) {
      let p = reL[k] * reL[k] + imL[k] * imL[k];
      if (useStereoFft) {
        p = 0.5 * (p + reR[k] * reR[k] + imR[k] * imR[k]);
      }
      framePow[k] = p;
      if (k >= 1) totalPow += p;
      if (k >= this.vocalLowBin && k <= this.vocalHighBin) {
        speechBandEnergy += p;
      }
    }

    // Skip FFT on silent frames WITHOUT zeroing outRing — process() already drains outRing to 0
    // sample-by-sample, so returning preserves the overlap-add tail from the prior active hop (no phrase-end click!)
    const avgBinPow = totalPow / (numBins - 1);
    const isActiveAudio = avgBinPow > 1e-11;
    if (!isActiveAudio) {
      return;
    }

    let noiseAvgPow = 0;
    for (let k = this.vocalLowBin; k <= this.vocalHighBin; k++) {
      noiseAvgPow += this.noisePsd[k];
    }
    const speechNoiseRatio = speechBandEnergy / (noiseAvgPow + 1e-11);
    const likelySpeech = speechNoiseRatio > 3.2;

    // Never learn loud vocal frames as background noise! Only track genuinely quiet room-noise frames.
    // Thresholds are calibrated for unnormalized 512-pt sine-windowed FFT power (Parseval: avgBinPow ≈ 256 * rms²):
    //   -42 dBFS hiss  => avgBinPow ≈ 0.016
    //   -16 dBFS vocal => avgBinPow ≈ 6.4
    // Note: checking avgBinPow < 0.02 also breaks the bootstrap deadlock when noisePsd starts at 1e-8.
    const isQuietNoiseCandidate = avgBinPow < 0.02 || (avgBinPow < 0.06 && !likelySpeech);
    this.warmupFrames++;
    if (isQuietNoiseCandidate) {
      for (let k = 0; k < numBins; k++) {
        const p = framePow[k];
        if (p < this.subMin[k]) this.subMin[k] = p;
        const coeff = p < this.noisePsd[k] ? 0.16 : 0.08;
        this.noisePsd[k] = Math.min(0.05, Math.max(1e-10, (1 - coeff) * this.noisePsd[k] + coeff * p));
      }
    } else {
      // During active singing/speech, only let the tracked noise floor drift DOWN if energy falls below it
      for (let k = 0; k < numBins; k++) {
        if (framePow[k] < this.noisePsd[k]) {
          this.noisePsd[k] = Math.max(1e-10, 0.85 * this.noisePsd[k] + 0.15 * framePow[k]);
        }
      }
    }

    this.minFramesCounter++;
    if (this.minFramesCounter >= this.minFramesPeriod) {
      this.minFramesCounter = 0;
      for (let k = 0; k < numBins; k++) {
        if (this.subMin[k] < 1e8) {
          this.minTrack[k] = Math.min(0.05, 0.65 * this.minTrack[k] + 0.35 * this.subMin[k]);
          const minFloor = Math.min(0.05, this.minTrack[k] * 1.25);
          this.noisePsd[k] = Math.max(1e-10, 0.72 * this.noisePsd[k] + 0.28 * minFloor);
        }
        this.subMin[k] = 1e9;
      }
    }

    const transientBoost =
      this.prevSpeechEnergy > 1e-10 && speechBandEnergy > this.prevSpeechEnergy * 2.2
        ? Math.min(1, (speechBandEnergy / this.prevSpeechEnergy - 2.2) * 0.35)
        : 0;
    this.prevSpeechEnergy = 0.6 * this.prevSpeechEnergy + 0.4 * speechBandEnergy;

    const sensitivityScale = 0.55 + sensitivity * 1.35;
    const maxAttenDb = -4 - amount * 16;
    const baseMinGain = Math.pow(10, maxAttenDb / 20);

    for (let k = 0; k < numBins; k++) {
      const magSq = framePow[k];
      const leftN = this.noisePsd[k > 0 ? k - 1 : 0];
      const rightN = this.noisePsd[k < numBins - 1 ? k + 1 : numBins - 1];
      const nPsd = (0.22 * leftN + 0.56 * this.noisePsd[k] + 0.22 * rightN) * sensitivityScale;
      const postSnr = magSq / (nPsd + 1e-12);

      const inVocal = k >= this.vocalLowBin && k <= this.vocalHighBin;
      const inAir = k >= this.airStartBin;
      let bandProtect = 1;
      if (inVocal) {
        bandProtect = 1.25 + preserveVoice * 1.2 + transientBoost * 1.0;
      } else if (inAir) {
        bandProtect = 1.0 + preserveVoice * 0.5 + transientBoost * 0.6;
      }

      const priorSnr =
        0.9 * (this.prevCleanPow[k] / (nPsd + 1e-12)) +
        0.1 * Math.max(0, postSnr - 1) * bandProtect;

      const gRaw = priorSnr / (priorSnr + 1.0);
      const localMin = inVocal
        ? Math.max(baseMinGain, Math.min(0.85, baseMinGain + preserveVoice * 0.22))
        : baseMinGain;
      this.instGain[k] = Math.max(localMin, Math.min(1, gRaw));
    }

    for (let k = 0; k < numBins; k++) {
      const gL = this.instGain[k > 0 ? k - 1 : 0];
      const gM = this.instGain[k];
      const gR = this.instGain[k < numBins - 1 ? k + 1 : numBins - 1];
      this.freqGain[k] = 0.2 * gL + 0.6 * gM + 0.2 * gR;
    }

    const half = n >> 1;
    for (let k = 0; k < numBins; k++) {
      const target = this.freqGain[k];
      const prev = this.smoothGain[k];
      const coeff = target > prev ? 0.65 : 0.24;
      const g = prev + coeff * (target - prev);
      this.smoothGain[k] = g;

      let gEff = 1 - amount + amount * g;
      if (rumbleCut >= 0.5 && k <= 1) {
        gEff *= 0.25;
      }

      reL[k] *= gEff;
      imL[k] *= gEff;
      if (useStereoFft) {
        reR[k] *= gEff;
        imR[k] *= gEff;
      }

      if (k > 0 && k < half) {
        const sym = n - k;
        reL[sym] *= gEff;
        imL[sym] *= gEff;
        if (useStereoFft) {
          reR[sym] *= gEff;
          imR[sym] *= gEff;
        }
      }

      let cleanP = reL[k] * reL[k] + imL[k] * imL[k];
      if (useStereoFft) {
        cleanP = 0.5 * (cleanP + reR[k] * reR[k] + imR[k] * imR[k]);
      }
      this.prevCleanPow[k] = cleanP;
    }

    this.fftInPlace(reL, imL, true);
    if (useStereoFft) {
      this.fftInPlace(reR, imR, true);
    }

    const colaInv = 0.5;
    for (let i = 0; i < n; i++) {
      const idx = (startIdx + i) & mask;
      const wScale = win[i] * colaInv;
      const outValL = reL[i] * wScale;
      this.outRingL[idx] += outValL;
      if (hasStereo) {
        this.outRingR[idx] += useStereoFft ? reR[i] * wScale : outValL;
      }
    }
  }

  process(inputs, outputs, parameters) {
    if (this.failed) return passDryBlock(inputs, outputs);
    try {
      const input = inputs[0];
      const output = outputs[0];
      if (!output || output.length === 0) return true;

      const outL = output[0];
      const outR = output[1] || null;
      const len = outL.length;

      if (!input || input.length === 0 || !input[0]) {
        outL.fill(0);
        if (outR) outR.fill(0);
        return true;
      }

      const inL = input[0];
      const inR = input[1] || null;
      const hasStereo = Boolean(inR && inR !== inL);

      const enabled = (parameters.denoiseEnabled ? parameters.denoiseEnabled[0] : 0) >= 0.5;
      const amount = parameters.amount ? parameters.amount[0] : 0.65;
      const sensitivity = parameters.sensitivity ? parameters.sensitivity[0] : 0.55;
      const preserveVoice = parameters.preserveVoice ? parameters.preserveVoice[0] : 0.72;
      const rumbleCut = parameters.rumbleCut ? parameters.rumbleCut[0] : 1;

      // Fast path if denoiser has been completely bypassed & crossfaded out
      if ((!enabled || amount <= 0.01) && this.bypassMix <= 0.0005) {
      for (let i = 0; i < len; i++) {
        const sL = Number.isFinite(inL[i]) ? inL[i] : 0;
        const sR = hasStereo ? (Number.isFinite(inR[i]) ? inR[i] : 0) : sL;
        this.inRingL[this.writePos] = sL;
        this.inRingR[this.writePos] = sR;
        this.writePos = (this.writePos + 1) & this.ringMask;
        this.readPos = (this.readPos + 1) & this.ringMask;
        this.outRingL[this.readPos] = 0;
        this.outRingR[this.readPos] = 0;
        outL[i] = sL;
        if (outR) outR[i] = sR;
      }
      this.hopCount = 0;
      this.warmupFrames = 0;
      return true;
    }

    const targetMix = enabled ? 1 : 0;
    const mixStep = enabled ? 0.0025 : 0.004;
    const hpAlpha = this.hpAlpha;
    const applyHp = rumbleCut >= 0.5;
    const mask = this.ringMask;

    for (let i = 0; i < len; i++) {
      const rawL = Number.isFinite(inL[i]) ? inL[i] : 0;
      const rawR = hasStereo ? (Number.isFinite(inR[i]) ? inR[i] : 0) : rawL;

      let procL = rawL;
      let procR = rawR;
      if (applyHp) {
        const yL = hpAlpha * (this.hpPrevOutL + rawL - this.hpPrevInL);
        this.hpPrevInL = rawL;
        this.hpPrevOutL = yL;
        procL = yL;

        if (hasStereo) {
          const yR = hpAlpha * (this.hpPrevOutR + rawR - this.hpPrevInR);
          this.hpPrevInR = rawR;
          this.hpPrevOutR = yR;
          procR = yR;
        } else {
          procR = yL;
        }
      }

      this.inRingL[this.writePos] = procL;
      this.inRingR[this.writePos] = procR;

      const wetL = this.outRingL[this.readPos];
      const wetR = hasStereo ? this.outRingR[this.readPos] : wetL;

      this.outRingL[this.readPos] = 0;
      this.outRingR[this.readPos] = 0;

      this.bypassMix += mixStep * (targetMix - this.bypassMix);
      const m = this.bypassMix;

      const yOutL = rawL + m * (wetL - rawL);
      const yOutR = rawR + m * (wetR - rawR);

      outL[i] = Number.isFinite(yOutL) ? yOutL : 0;
      if (outR) outR[i] = Number.isFinite(yOutR) ? yOutR : 0;

      this.writePos = (this.writePos + 1) & mask;
      this.readPos = (this.readPos + 1) & mask;
      this.hopCount++;

      if (this.hopCount >= this.hopSize) {
        this.hopCount = 0;
        this.processHop(hasStereo, amount, sensitivity, preserveVoice, rumbleCut);
      }
    }

    if (!Number.isFinite(this.hpPrevOutL)) this.hpPrevOutL = 0;
    if (!Number.isFinite(this.hpPrevOutR)) this.hpPrevOutR = 0;
    if (!Number.isFinite(this.bypassMix)) this.bypassMix = enabled ? 1 : 0;

      return true;
    } catch {
      if (!this.failed) {
        this.failed = true;
        try { this.port.postMessage({ processorError: true }); } catch { /* ignore */ }
      }
      return passDryBlock(inputs, outputs);
    }
  }
}

registerProcessor('stemline-vocal-processor', StemlineVocalProcessor);
registerProcessor('stemline-track-autopitch', StemlineTrackAutoPitchProcessor);
registerProcessor('stemline-dynamic-deesser', StemlineDynamicDeEsserProcessor);
registerProcessor('stemline-track-gate', StemlineTrackGateProcessor);
registerProcessor('stemline-denoiser', StemlineDenoiserProcessor);
`;

const registeredContexts = new WeakSet<AudioContext>();
const loadingModules = new WeakMap<AudioContext, Promise<boolean>>();
const lastScaleKeyMap = new WeakMap<AudioWorkletNode, string>();
let cachedWorkletUrl: string | null = null;

function getWorkletUrl(): string {
  if (!cachedWorkletUrl) {
    const blob = new Blob([WORKLET_PROCESSOR_CODE], { type: 'application/javascript' });
    cachedWorkletUrl = URL.createObjectURL(blob);
  }
  return cachedWorkletUrl;
}

export async function ensureVocalWorkletModule(ctx: AudioContext): Promise<boolean> {
  if (typeof AudioWorkletNode === 'undefined' || !ctx.audioWorklet || ctx.state === 'closed') {
    return false;
  }
  if (registeredContexts.has(ctx)) return true;
  const inflight = loadingModules.get(ctx);
  if (inflight) return inflight;

  const loadPromise = ctx.audioWorklet
    .addModule(getWorkletUrl())
    .then(() => {
      registeredContexts.add(ctx);
      loadingModules.delete(ctx);
      return true;
    })
    .catch(() => {
      loadingModules.delete(ctx);
      return false;
    });

  loadingModules.set(ctx, loadPromise);
  return loadPromise;
}

function attachWorkletErrorHandler(
  node: AudioWorkletNode,
  onProcessorError?: () => void,
  onMessage?: (ev: MessageEvent) => void
): void {
  let reported = false;
  const fire = () => {
    if (reported) return;
    reported = true;
    if (onProcessorError) onProcessorError();
  };
  node.onprocessorerror = () => fire();
  node.port.onmessage = (ev: MessageEvent) => {
    if (ev.data?.processorError) {
      fire();
      return;
    }
    if (onMessage) onMessage(ev);
  };
}

export function createTrackGateWorkletNodeSync(
  ctx: AudioContext,
  onProcessorError?: () => void
): AudioWorkletNode | null {
  if (!registeredContexts.has(ctx) || typeof AudioWorkletNode === 'undefined') return null;
  try {
    const node = new AudioWorkletNode(ctx, 'stemline-track-gate', {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      outputChannelCount: [2],
    });
    attachWorkletErrorHandler(node, onProcessorError);
    return node;
  } catch {
    return null;
  }
}

export function createDenoiserWorkletNodeSync(
  ctx: AudioContext,
  onProcessorError?: () => void
): AudioWorkletNode | null {
  if (!registeredContexts.has(ctx) || typeof AudioWorkletNode === 'undefined') return null;
  try {
    const node = new AudioWorkletNode(ctx, 'stemline-denoiser', {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      outputChannelCount: [2],
    });
    attachWorkletErrorHandler(node, onProcessorError);
    return node;
  } catch {
    return null;
  }
}

export function createTrackAutoPitchWorkletNodeSync(
  ctx: AudioContext,
  rootKey: RootKey = 'C',
  scale: ScaleType = 'minor',
  onProcessorError?: () => void,
  onHeartbeat?: () => void
): AudioWorkletNode | null {
  if (!registeredContexts.has(ctx) || typeof AudioWorkletNode === 'undefined') return null;
  try {
    const node = new AudioWorkletNode(ctx, 'stemline-track-autopitch', {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      outputChannelCount: [2],
    });
    attachWorkletErrorHandler(
      node,
      onProcessorError,
      onHeartbeat
        ? (ev) => {
            if (ev.data?.hb) onHeartbeat();
          }
        : undefined
    );
    const scaleKey = `${rootKey}:${scale}`;
    node.port.postMessage({ scaleClasses: getScalePitchClasses(rootKey, scale) });
    lastScaleKeyMap.set(node, scaleKey);
    return node;
  } catch {
    return null;
  }
}

export function createDynamicDeEsserWorkletNodeSync(
  ctx: AudioContext,
  onProcessorError?: () => void
): AudioWorkletNode | null {
  if (!registeredContexts.has(ctx) || typeof AudioWorkletNode === 'undefined') return null;
  try {
    const node = new AudioWorkletNode(ctx, 'stemline-dynamic-deesser', {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      outputChannelCount: [2],
    });
    attachWorkletErrorHandler(node, onProcessorError);
    return node;
  } catch {
    return null;
  }
}

export async function createLiveVocalWorkletNode(
  ctx: AudioContext,
  rootKey: RootKey,
  scale: ScaleType,
  onGateChange?: (open: boolean) => void,
  onProcessorError?: () => void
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
    lastScaleKeyMap.set(node, `${rootKey}:${scale}`);
    attachWorkletErrorHandler(node, onProcessorError, (ev) => {
      if (typeof ev.data?.gateOpen === 'boolean' && onGateChange) {
        onGateChange(ev.data.gateOpen);
      }
    });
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
  const key = `${rootKey}:${scale}`;
  if (lastScaleKeyMap.get(node) === key) return;
  lastScaleKeyMap.set(node, key);
  try {
    node.port.postMessage({ scaleClasses: getScalePitchClasses(rootKey, scale) });
  } catch {
    // ignore if port closed
  }
}
