import { AutoPitchSettings } from '../types/fx';
import { RootKey, ScaleType } from '../types/studio';
import { AUTOPITCH_EFFECTS_MAP } from './autoPitchCatalog';
import { freqToMidi, snapMidiToScale } from './musicTheory';

export interface PitchCorrectionStats {
  voicedFrames: number;
  correctedFrames: number;
  avgCentsFixed: number;
}

/**
 * Zero-crossing rate guard to keep unvoiced consonants & sibilance ("s", "t", "f", "sh", breath)
 * 100% crisp and untouched so vocals sound human & sweet.
 */
function computeZcr(frame: Float32Array): number {
  let crossings = 0;
  for (let i = 1; i < frame.length; i++) {
    if ((frame[i] >= 0) !== (frame[i - 1] >= 0)) crossings++;
  }
  return crossings / Math.max(1, frame.length - 1);
}

/**
 * Cubic Hermite interpolation on bounded sample array — eliminates grain zipper/aliasing rasp.
 */
function readCubic(arr: Float32Array, pos: number, len: number): number {
  const p = Math.max(0, Math.min(len - 1.0001, pos));
  const i1 = Math.floor(p);
  const t = p - i1;
  const i0 = i1 > 0 ? i1 - 1 : 0;
  const i2 = i1 + 1 < len ? i1 + 1 : len - 1;
  const i3 = i1 + 2 < len ? i1 + 2 : len - 1;
  const y0 = arr[i0];
  const y1 = arr[i1];
  const y2 = arr[i2];
  const y3 = arr[i3];
  const c0 = y1;
  const c1 = 0.5 * (y2 - y0);
  const c2 = y0 - 2.5 * y1 + 2 * y2 - 0.5 * y3;
  const c3 = 0.5 * (y3 - y0) + 1.5 * (y1 - y2);
  return ((c3 * t + c2) * t + c1) * t + c0;
}

/**
 * YIN CMND pitch estimator with parabolic sub-sample interpolation.
 */
function estimatePitchYin(frame: Float32Array, sampleRate: number): number | null {
  const len = frame.length;
  let rmsSq = 0;
  for (let i = 0; i < len; i++) {
    rmsSq += frame[i] * frame[i];
  }
  const rms = Math.sqrt(rmsSq / len);
  if (rms < 0.011) return null;
  if (computeZcr(frame) > 0.23) return null;

  const minLag = Math.max(8, Math.floor(sampleRate / 1000));
  const maxLag = Math.min(Math.floor(len / 2), Math.floor(sampleRate / 70));
  if (maxLag <= minLag + 2) return null;

  const cmnd = new Float32Array(maxLag + 1);
  cmnd[0] = 1;
  let runningSum = 0;
  const limit = len - maxLag;

  for (let tau = 1; tau <= maxLag; tau++) {
    let sum = 0;
    for (let j = 0; j < limit; j++) {
      const d = frame[j] - frame[j + tau];
      sum += d * d;
    }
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
    let minVal = 0.25;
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

function medianOf3(a: number, b: number, c: number): number {
  if (a > b) {
    if (b > c) return b;
    return a > c ? c : a;
  }
  if (a > c) return a;
  return b > c ? c : b;
}

/**
 * Resamples an audio buffer along a smooth time-varying pitch ratio curve using
 * pitch-synchronous WSOLA phase alignment & cubic Hermite grain interpolation.
 */
function renderPitchShiftedVoice(
  srcChannels: Float32Array[],
  numChannels: number,
  totalLen: number,
  sampleRate: number,
  frameStarts: number[],
  freqs: Array<number | null>,
  ratios: Float32Array
): Float32Array[] {
  const outChannels: Float32Array[] = [];
  for (let ch = 0; ch < numChannels; ch++) {
    outChannels.push(new Float32Array(totalLen));
  }
  const weightSum = new Float32Array(totalLen);

  // Cache Hann windows per quantized even-period grain size for fast crystal-clear PSOLA
  const winCache = new Map<number, Float32Array>();
  const getHann = (size: number) => {
    let w = winCache.get(size);
    if (!w) {
      w = new Float32Array(size);
      for (let i = 0; i < size; i++) {
        w[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (size - 1)));
      }
      winCache.set(size, w);
    }
    return w;
  };

  const numFrames = frameStarts.length;
  for (let k = 0; k < numFrames; k++) {
    const start = frameStarts[k];
    const freq = freqs[k];
    const ratio = ratios[k];

    // Quantize synthesis window to an even integer number of pitch periods around ~28ms
    let winSize = 1536;
    if (freq && freq > 70 && freq < 920) {
      const t0 = sampleRate / freq;
      const evenP = 2 * Math.max(1, Math.min(8, Math.round((sampleRate * 0.026) / (2 * t0))));
      winSize = Math.max(512, Math.min(2048, Math.round(evenP * t0) & ~1));
    }
    const hann = getHann(winSize);
    const halfWin = winSize * 0.5;

    // WSOLA phase alignment across overlap region prevents phase cancellation & metallic hollows
    let phaseOffset = 0;
    if (k > 0 && Math.abs(ratio - 1.0) > 0.002 && freq) {
      const maxSearch = Math.min(180, Math.floor(sampleRate / Math.max(100, freq * 0.78)));
      const corrLen = Math.min(256, Math.floor(halfWin));
      const refCh = outChannels[0];
      const srcCh = srcChannels[0];
      let bestScore = -2;
      for (let d = -maxSearch; d <= maxSearch; d += 2) {
        let dot = 0;
        let normA = 0;
        let normB = 0;
        for (let m = 0; m < corrLen; m += 2) {
          const idxOut = start + m;
          if (idxOut >= totalLen) break;
          const prevVal = weightSum[idxOut] > 0.001 ? refCh[idxOut] / weightSum[idxOut] : 0;
          const rPos = start + d + halfWin + (m - halfWin) * ratio;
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

    const centerOut = start + 1024;
    const drawStart = Math.max(0, Math.round(centerOut - halfWin));
    const drawEnd = Math.min(totalLen, drawStart + winSize);
    for (let outIdx = drawStart; outIdx < drawEnd; outIdx++) {
      const i = outIdx - drawStart;
      const w = hann[i];
      const readPos = centerOut + phaseOffset + (i - halfWin) * ratio;
      for (let ch = 0; ch < numChannels; ch++) {
        outChannels[ch][outIdx] += readCubic(srcChannels[ch], readPos, totalLen) * w;
      }
      weightSum[outIdx] += w;
    }
  }

  for (let ch = 0; ch < numChannels; ch++) {
    const wetArr = outChannels[ch];
    const dryArr = srcChannels[ch];
    for (let i = 0; i < totalLen; i++) {
      const w = weightSum[i];
      wetArr[i] = w > 0.001 ? wetArr[i] / w : dryArr[i];
    }
  }
  return outChannels;
}

/**
 * Studio Offline Vocal Pitch Correction (v3):
 *  - YIN CMND + parabolic interpolation + 3-frame median guard
 *  - Comb-filter-free strength scaling (scales semitone correction directly, never blends two conflicting pitches)
 *  - Even-period WSOLA/PSOLA windows + 4-point cubic Hermite interpolation
 *  - Sibilance/consonant protection + expressive humanize
 */
export function applyOfflinePitchCorrection(
  source: AudioBuffer,
  rootKey: RootKey,
  scale: ScaleType,
  options: {
    retuneSpeed: number; // 0 (hard snap) to 1 (natural slow)
    mix: number;         // 0 to 1 correction strength/mix
    humanize?: number;   // 0 to 1 vibrato preservation
  }
): { buffer: AudioBuffer; stats: PitchCorrectionStats } {
  const sampleRate = source.sampleRate;
  const numChannels = source.numberOfChannels;
  const totalLen = source.length;

  const ctx = new OfflineAudioContext(numChannels, totalLen, sampleRate);
  const outBuffer = ctx.createBuffer(numChannels, totalLen, sampleRate);

  const mono = new Float32Array(totalLen);
  const srcChannels: Float32Array[] = [];
  for (let ch = 0; ch < numChannels; ch++) {
    const d = source.getChannelData(ch);
    srcChannels.push(d);
    for (let i = 0; i < totalLen; i++) {
      mono[i] += d[i] / numChannels;
    }
  }

  const winSize = 2048;
  const hopSize = 384;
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
    smoothedFreqs[k] = prev !== null && next !== null ? medianOf3(prev, curr, next) : curr;
  }

  const retuneSpeed = Math.max(0, Math.min(1, options.retuneSpeed));
  const humanize = Math.max(0, Math.min(1, options.humanize ?? 0.2));
  const effMix = Math.max(0, Math.min(1, options.mix));
  // Hop ~8.7ms; 0 = 0.94 snap per hop (~4ms), 1 = 0.14 glide (~65ms)
  const retuneAlpha = 0.14 + Math.pow(1 - retuneSpeed, 1.5) * 0.82;

  const ratios = new Float32Array(numFrames);
  let smoothedRatio = 1.0;
  let voicedFrames = 0;
  let correctedFrames = 0;
  let totalCents = 0;

  for (let k = 0; k < numFrames; k++) {
    const freq = smoothedFreqs[k];
    let targetRatio = 1.0;
    if (freq) {
      voicedFrames++;
      const midiFloat = freqToMidi(freq);
      const { targetMidi, centsOff } = snapMidiToScale(midiFloat, rootKey, scale);
      let semitoneShift = (targetMidi - midiFloat) * effMix;

      if (humanize > 0 && Math.abs(centsOff) < 30) {
        semitoneShift *= 1 - humanize * 0.38;
      }

      if (Math.abs(semitoneShift) <= 3.0) {
        targetRatio = Math.pow(2, semitoneShift / 12);
        if (Math.abs(centsOff) > 4) {
          correctedFrames++;
          totalCents += Math.abs(centsOff);
        }
      }
      smoothedRatio = smoothedRatio + (targetRatio - smoothedRatio) * retuneAlpha;
    } else {
      smoothedRatio = smoothedRatio + (1.0 - smoothedRatio) * 0.55;
    }
    ratios[k] = smoothedRatio;
  }

  const wetChannels = renderPitchShiftedVoice(
    srcChannels,
    numChannels,
    totalLen,
    sampleRate,
    frameStarts,
    smoothedFreqs,
    ratios
  );

  for (let ch = 0; ch < numChannels; ch++) {
    outBuffer.getChannelData(ch).set(wetChannels[ch]);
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

/**
 * Applies full real-time-equivalent AutoPitch + Transpose + Stereo Harmony to a buffer
 * for 1:1 parity during offline WAV export (`wavExporter.ts`).
 */
export function applyOfflineAutoPitchTrackEffect(
  source: AudioBuffer,
  settings: AutoPitchSettings
): AudioBuffer {
  const def = AUTOPITCH_EFFECTS_MAP[settings.effectId];
  const pitchShiftSemis = def?.flavor.pitchShiftSemis ?? 0;
  const detuneCents = def?.flavor.doubleDetuneCents ?? 12;
  const strength = Math.max(0, Math.min(1, settings.strength));
  const wetDry = Math.max(0, Math.min(1, settings.wetDry));
  const harmLevel = Math.max(0, Math.min(1, settings.harmonyLevel));
  const harmInterval = settings.harmonyInterval;

  if (strength * wetDry < 0.01 && Math.abs(pitchShiftSemis) < 0.05 && harmLevel < 0.015) {
    return source;
  }

  const sampleRate = source.sampleRate;
  const totalLen = source.length;
  const numChannels = source.numberOfChannels;
  const outCtx = new OfflineAudioContext(2, totalLen, sampleRate);
  const outBuf = outCtx.createBuffer(2, totalLen, sampleRate);

  const srcL = source.getChannelData(0);
  const srcR = numChannels > 1 ? source.getChannelData(1) : srcL;
  const mono = new Float32Array(totalLen);
  for (let i = 0; i < totalLen; i++) mono[i] = 0.5 * (srcL[i] + srcR[i]);

  const winSize = 2048;
  const hopSize = 384;
  const frameStarts: number[] = [];
  const rawFreqs: Array<number | null> = [];
  for (let start = 0; start < totalLen - winSize; start += hopSize) {
    frameStarts.push(start);
    rawFreqs.push(estimatePitchYin(mono.subarray(start, start + winSize), sampleRate));
  }

  const numFrames = frameStarts.length;
  const smoothedFreqs: Array<number | null> = new Array(numFrames);
  for (let k = 0; k < numFrames; k++) {
    const c = rawFreqs[k];
    if (c === null) {
      smoothedFreqs[k] = null;
      continue;
    }
    const p = k > 0 ? rawFreqs[k - 1] : c;
    const n = k + 1 < numFrames ? rawFreqs[k + 1] : c;
    smoothedFreqs[k] = p !== null && n !== null ? medianOf3(p, c, n) : c;
  }

  const retuneSpeed = Math.max(0, Math.min(1, settings.retuneSpeed));
  const retuneAlpha = 0.14 + Math.pow(1 - retuneSpeed, 1.5) * 0.82;
  const effStrength = strength * wetDry;
  const transposeMult = Math.abs(pitchShiftSemis) > 0.05 ? Math.pow(2, (pitchShiftSemis * wetDry) / 12) : 1.0;

  const leadRatios = new Float32Array(numFrames);
  const harmRatiosL = new Float32Array(numFrames);
  const harmRatiosR = new Float32Array(numFrames);
  const hMultL =
    Math.abs(harmInterval) < 0.25
      ? Math.pow(2, -detuneCents / 1200)
      : Math.pow(2, (harmInterval - 0.07) / 12);
  const hMultR =
    Math.abs(harmInterval) < 0.25
      ? Math.pow(2, detuneCents / 1200)
      : Math.pow(2, (harmInterval + 0.07) / 12);

  let smoothedRatio = 1.0;
  for (let k = 0; k < numFrames; k++) {
    const freq = smoothedFreqs[k];
    let targetRatio = 1.0;
    if (freq) {
      const midiFloat = freqToMidi(freq);
      const { targetMidi } = snapMidiToScale(midiFloat, settings.vocalKey, settings.scaleMode);
      const diffSemis = Math.max(-4, Math.min(4, targetMidi - midiFloat)) * effStrength;
      targetRatio = Math.pow(2, diffSemis / 12);
      smoothedRatio = smoothedRatio + (targetRatio - smoothedRatio) * retuneAlpha;
    } else {
      smoothedRatio = smoothedRatio + (1.0 - smoothedRatio) * 0.55;
    }
    const leadR = smoothedRatio * transposeMult;
    leadRatios[k] = leadR;
    harmRatiosL[k] = leadR * hMultL;
    harmRatiosR[k] = leadR * hMultR;
  }

  const leadStereo = renderPitchShiftedVoice([srcL, srcR], 2, totalLen, sampleRate, frameStarts, smoothedFreqs, leadRatios);
  const outL = outBuf.getChannelData(0);
  const outR = outBuf.getChannelData(1);
  outL.set(leadStereo[0]);
  outR.set(leadStereo[1]);

  if (harmLevel > 0.015) {
    const harmVoiceL = renderPitchShiftedVoice([srcL], 1, totalLen, sampleRate, frameStarts, smoothedFreqs, harmRatiosL)[0];
    const harmVoiceR = renderPitchShiftedVoice([srcR], 1, totalLen, sampleRate, frameStarts, smoothedFreqs, harmRatiosR)[0];
    const hGain = harmLevel * 0.42 * wetDry;
    const hpAlpha = Math.exp((-2 * Math.PI * 210) / sampleRate);
    let hpX = 0;
    let hpY = 0;
    for (let i = 0; i < totalLen; i++) {
      const hm = 0.5 * (harmVoiceL[i] + harmVoiceR[i]);
      const hHp = hpAlpha * (hpY + hm - hpX);
      hpX = hm;
      hpY = hHp;
      const hpOff = hHp - hm;
      outL[i] = outL[i] * (1 - hGain * 0.14) + (harmVoiceL[i] + hpOff) * hGain;
      outR[i] = outR[i] * (1 - hGain * 0.14) + (harmVoiceR[i] + hpOff) * hGain;
    }
  }

  return outBuf;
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
