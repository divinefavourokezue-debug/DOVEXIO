import { RootKey, ScaleType } from '../types/studio';
import { freqToMidi, snapMidiToScale } from './musicTheory';

export interface PitchCorrectionStats {
  voicedFrames: number;
  correctedFrames: number;
  avgCentsFixed: number;
}

/**
 * Compute zero-crossing rate (ZCR) of a frame to identify unvoiced consonants / sibilance
 * ("s", "t", "f", "sh", breaths). Leaving unvoiced transients untouched eliminates robotic lisp.
 */
function computeZcr(frame: Float32Array): number {
  let crossings = 0;
  for (let i = 1; i < frame.length; i++) {
    if ((frame[i] >= 0) !== (frame[i - 1] >= 0)) crossings++;
  }
  return crossings / Math.max(1, frame.length - 1);
}

/**
 * Studio-grade YIN pitch estimator (Cumulative Mean Normalized Difference Function)
 * with parabolic sub-sample interpolation for accurate cent-level vocal tracking
 * and dramatically fewer octave errors than plain autocorrelation.
 */
function estimatePitchYin(frame: Float32Array, sampleRate: number): number | null {
  const len = frame.length;
  let rmsSq = 0;
  for (let i = 0; i < len; i++) {
    rmsSq += frame[i] * frame[i];
  }
  const rms = Math.sqrt(rmsSq / len);
  if (rms < 0.014) return null;

  // Skip high-frequency sibilance / unvoiced breaths (s, t, f, k, ch)
  if (computeZcr(frame) > 0.22) return null;

  const minLag = Math.max(8, Math.floor(sampleRate / 1050)); // ~1050 Hz ceiling
  const maxLag = Math.min(Math.floor(len / 2), Math.floor(sampleRate / 70)); // ~70 Hz floor
  if (maxLag <= minLag + 2) return null;

  const diff = new Float32Array(maxLag + 1);
  const cmnd = new Float32Array(maxLag + 1);
  cmnd[0] = 1;

  let runningSum = 0;
  for (let tau = 1; tau <= maxLag; tau++) {
    let sum = 0;
    const limit = len - maxLag;
    for (let j = 0; j < limit; j++) {
      const d = frame[j] - frame[j + tau];
      sum += d * d;
    }
    diff[tau] = sum;
    runningSum += sum;
    cmnd[tau] = runningSum > 0 ? (sum * tau) / runningSum : 1;
  }

  // Absolute threshold method (YIN standard: 0.14 catches crisp vocals while rejecting noise)
  const threshold = 0.14;
  let tauEstimate = -1;
  for (let tau = minLag; tau < maxLag; tau++) {
    if (cmnd[tau] < threshold) {
      while (tau + 1 < maxLag && cmnd[tau + 1] < cmnd[tau]) {
        tau++;
      }
      tauEstimate = tau;
      break;
    }
  }

  // Fallback to global minimum if slightly breathy voiced note exceeded threshold
  if (tauEstimate < 0) {
    let minVal = 0.28;
    for (let tau = minLag; tau < maxLag; tau++) {
      if (cmnd[tau] < minVal) {
        minVal = cmnd[tau];
        tauEstimate = tau;
      }
    }
  }
  if (tauEstimate < 0) return null;

  // Parabolic interpolation around tauEstimate for sub-sample precision (< 1 cent resolution)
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

function medianOf3(a: number, b: number, c: number): number {
  if (a > b) {
    if (b > c) return b;
    return a > c ? c : a;
  }
  if (a > c) return a;
  return b > c ? c : b;
}

/**
 * Studio Offline Vocal Pitch Correction (v2):
 *  - YIN CMND pitch tracking + parabolic sub-sample interpolation
 *  - 3-frame median octave-error rejection
 *  - Zero-crossing sibilance/consonant protection (preserves crisp "s", "t", breaths)
 *  - Humanize vibrato preservation & smooth Hann overlap-add grain alignment
 */
export function applyOfflinePitchCorrection(
  source: AudioBuffer,
  rootKey: RootKey,
  scale: ScaleType,
  options: {
    retuneSpeed: number; // 0 (hard snap) to 1 (natural slow)
    mix: number;         // 0 to 1 dry/wet
    humanize?: number;   // 0 to 1 vibrato / natural drift preservation
  }
): { buffer: AudioBuffer; stats: PitchCorrectionStats } {
  const sampleRate = source.sampleRate;
  const numChannels = source.numberOfChannels;
  const totalLen = source.length;

  const ctx = new OfflineAudioContext(numChannels, totalLen, sampleRate);
  const outBuffer = ctx.createBuffer(numChannels, totalLen, sampleRate);

  // Mix to mono for pitch detection
  const mono = new Float32Array(totalLen);
  for (let ch = 0; ch < numChannels; ch++) {
    const d = source.getChannelData(ch);
    for (let i = 0; i < totalLen; i++) {
      mono[i] += d[i] / numChannels;
    }
  }

  const winSize = 2048;
  const hopSize = 512; // 75% overlap for silky phase coherence
  const hann = new Float32Array(winSize);
  for (let i = 0; i < winSize; i++) {
    hann[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (winSize - 1)));
  }

  const retuneSpeed = Math.max(0, Math.min(1, options.retuneSpeed));
  const humanize = Math.max(0, Math.min(1, options.humanize ?? 0.25));
  const retuneAlpha = 0.1 + (1 - retuneSpeed) * 0.85;
  const wetMix = Math.max(0, Math.min(1, options.mix));

  // Pass 1: track all frame pitches via YIN so we can apply 3-frame median octave-error rejection
  const frameStarts: number[] = [];
  const rawFreqs: Array<number | null> = [];
  for (let start = 0; start < totalLen - winSize; start += hopSize) {
    frameStarts.push(start);
    rawFreqs.push(estimatePitchYin(mono.subarray(start, start + winSize), sampleRate));
  }

  const numFrames = frameStarts.length;
  const smoothedFreqs: Array<number | null> = new Array(numFrames);
  for (let k = 0; k < numFrames; k++) {
    const curr = rawFreqs[k];
    if (curr === null) {
      smoothedFreqs[k] = null;
      continue;
    }
    const prev = k > 0 ? rawFreqs[k - 1] : curr;
    const next = k + 1 < numFrames ? rawFreqs[k + 1] : curr;
    if (prev !== null && next !== null) {
      smoothedFreqs[k] = medianOf3(prev, curr, next);
    } else {
      smoothedFreqs[k] = curr;
    }
  }

  // Pass 2: Hann-windowed overlap-add synthesis with sibilance pass-through & humanize
  let smoothedRatio = 1.0;
  let voicedFrames = 0;
  let correctedFrames = 0;
  let totalCents = 0;

  const outChannels: Float32Array[] = [];
  const srcChannels: Float32Array[] = [];
  for (let ch = 0; ch < numChannels; ch++) {
    outChannels.push(new Float32Array(totalLen));
    srcChannels.push(source.getChannelData(ch));
  }
  const weightSum = new Float32Array(totalLen);

  for (let k = 0; k < numFrames; k++) {
    const start = frameStarts[k];
    const freq = smoothedFreqs[k];
    let targetRatio = 1.0;

    if (freq) {
      voicedFrames++;
      const midiFloat = freqToMidi(freq);
      const { targetMidi, centsOff } = snapMidiToScale(midiFloat, rootKey, scale);
      let semitoneShift = targetMidi - midiFloat;

      // Subtle humanize: let tiny expressive pitch drifts (< 12 cents) breathe naturally
      if (humanize > 0 && Math.abs(centsOff) < 35) {
        const preserve = humanize * 0.42;
        semitoneShift *= 1 - preserve;
      }

      if (Math.abs(semitoneShift) <= 2.5) {
        targetRatio = Math.pow(2, semitoneShift / 12);
        if (Math.abs(centsOff) > 4) {
          correctedFrames++;
          totalCents += Math.abs(centsOff);
        }
      }
      smoothedRatio = smoothedRatio + (targetRatio - smoothedRatio) * retuneAlpha;
    } else {
      // Unvoiced sibilant/breath frame: glide cleanly back to 1.0 (unmodified crisp consonants!)
      smoothedRatio = smoothedRatio + (1.0 - smoothedRatio) * 0.65;
    }

    // WSOLA phase alignment: when shifting pitch across overlapping frames, align the leading
    // edge of the new frame with the already-synthesized overlap region to prevent phase cancellation.
    let phaseOffset = 0;
    if (k > 0 && Math.abs(smoothedRatio - 1.0) > 0.002 && freq) {
      const maxSearch = Math.min(180, Math.floor(sampleRate / Math.max(120, freq * 0.8)));
      const corrLen = Math.min(256, hopSize);
      const refCh = outChannels[0];
      const srcCh = srcChannels[0];
      let bestScore = -1;
      for (let d = -maxSearch; d <= maxSearch; d += 2) {
        let dot = 0;
        let normA = 0;
        let normB = 0;
        for (let m = 0; m < corrLen; m += 2) {
          const idxOut = start + m;
          const prevVal = weightSum[idxOut] > 0.001 ? refCh[idxOut] / weightSum[idxOut] : 0;
          const rPos = start + d + winSize * 0.5 + (m - winSize * 0.5) * smoothedRatio;
          const ri = Math.max(0, Math.min(totalLen - 1, Math.round(rPos)));
          const candVal = srcCh[ri];
          dot += prevVal * candVal;
          normA += prevVal * prevVal;
          normB += candVal * candVal;
        }
        const denom = Math.sqrt(normA * normB);
        const score = denom > 1e-6 ? dot / denom : 0;
        if (score > bestScore) {
          bestScore = score;
          phaseOffset = d;
        }
      }
    }

    for (let i = 0; i < winSize; i++) {
      const w = hann[i];
      const outIdx = start + i;
      const readPos = start + phaseOffset + winSize * 0.5 + (i - winSize * 0.5) * smoothedRatio;
      const r0 = Math.floor(readPos);
      const frac = readPos - r0;
      const c0 = Math.max(0, Math.min(totalLen - 1, r0));
      const c1 = Math.max(0, Math.min(totalLen - 1, r0 + 1));

      for (let ch = 0; ch < numChannels; ch++) {
        const s = srcChannels[ch][c0] * (1 - frac) + srcChannels[ch][c1] * frac;
        outChannels[ch][outIdx] += s * w;
      }
      weightSum[outIdx] += w;
    }
  }

  // Normalize OLA window sum and blend dry/wet smoothly
  for (let ch = 0; ch < numChannels; ch++) {
    const dst = outBuffer.getChannelData(ch);
    const wetArr = outChannels[ch];
    const dryArr = srcChannels[ch];
    for (let i = 0; i < totalLen; i++) {
      const w = weightSum[i];
      const wet = w > 0.001 ? wetArr[i] / w : dryArr[i];
      dst[i] = dryArr[i] * (1 - wetMix) + wet * wetMix;
    }
  }

  return {
    buffer: outBuffer,
    stats: {
      voicedFrames,
      correctedFrames,
      avgCentsFixed: correctedFrames > 0 ? Math.round(totalCents / correctedFrames) : 0,
    },
  };
}

export function reverseAudioBuffer(source: AudioBuffer): AudioBuffer {
  const ctx = new OfflineAudioContext(source.numberOfChannels, source.length, source.sampleRate);
  const out = ctx.createBuffer(source.numberOfChannels, source.length, source.sampleRate);
  for (let ch = 0; ch < source.numberOfChannels; ch++) {
    const s = source.getChannelData(ch);
    const d = out.getChannelData(ch);
    for (let i = 0; i < s.length; i++) {
      d[i] = s[s.length - 1 - i];
    }
  }
  return out;
}
