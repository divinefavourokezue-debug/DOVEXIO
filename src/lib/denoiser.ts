export interface DenoiseOptions {
  /** Wet reduction depth (0..1). Default 0.65. */
  amount: number;
  /** Noise threshold aggressiveness (0..1). Default 0.55. */
  sensitivity: number;
  /** Vocal/transient formant protection (0..1). Default 0.72. */
  preserveVoice: number;
  /** 75 Hz Butterworth sub-rumble high-pass pre-filter. Default true. */
  rumbleCut: boolean;
}

export interface DenoiseStats {
  framesProcessed: number;
  noiseFloorDb: number;
  avgReductionDb: number;
}

export const DEFAULT_DENOISE_OPTIONS: DenoiseOptions = {
  amount: 0.65,
  sensitivity: 0.55,
  preserveVoice: 0.72,
  rumbleCut: true,
};

const FFT_SIZE = 1024;
const HOP_SIZE = 256; // 75% overlap -> exact sqrt-Hann COLA sum = 2.0
const NUM_BINS = FFT_SIZE / 2 + 1;
const COLA_INV = 0.5;
const NUM_BUCKETS = 12;

interface FftTables {
  win: Float32Array;
  bitRev: Uint16Array;
  cosTab: Float32Array;
  sinTab: Float32Array;
}

let cachedTables: FftTables | null = null;

function getFftTables(): FftTables {
  if (cachedTables) return cachedTables;

  const win = new Float32Array(FFT_SIZE);
  for (let i = 0; i < FFT_SIZE; i++) {
    win[i] = Math.sin((Math.PI * (i + 0.5)) / FFT_SIZE);
  }

  const bitRev = new Uint16Array(FFT_SIZE);
  const bits = Math.log2(FFT_SIZE);
  for (let i = 0; i < FFT_SIZE; i++) {
    let r = 0;
    for (let b = 0; b < bits; b++) {
      r = (r << 1) | ((i >> b) & 1);
    }
    bitRev[i] = r;
  }

  const half = FFT_SIZE / 2;
  const cosTab = new Float32Array(half);
  const sinTab = new Float32Array(half);
  for (let i = 0; i < half; i++) {
    const angle = (-2 * Math.PI * i) / FFT_SIZE;
    cosTab[i] = Math.cos(angle);
    sinTab[i] = Math.sin(angle);
  }

  cachedTables = { win, bitRev, cosTab, sinTab };
  return cachedTables;
}

function fftInPlace(
  re: Float32Array,
  im: Float32Array,
  inverse: boolean,
  tables: FftTables
): void {
  const { bitRev, cosTab, sinTab } = tables;
  const n = FFT_SIZE;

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

function applyButterworthHighPass75(input: Float32Array, sampleRate: number): Float32Array {
  const out = new Float32Array(input.length);
  const fc = Math.min(75, sampleRate * 0.25);
  const w0 = (2 * Math.PI * fc) / sampleRate;
  const cosW0 = Math.cos(w0);
  const alpha = Math.sin(w0) / (2 * Math.SQRT1_2);
  const a0 = 1 + alpha;
  const b0 = (1 + cosW0) * 0.5 / a0;
  const b1 = -(1 + cosW0) / a0;
  const b2 = b0;
  const a1 = (-2 * cosW0) / a0;
  const a2 = (1 - alpha) / a0;

  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;

  for (let i = 0; i < input.length; i++) {
    const x0 = input[i];
    const y0 = b0 * x0 + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1;
    x1 = x0;
    y2 = y1;
    y1 = y0;
    out[i] = y0;
  }

  return out;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function denoiseMonoChannel(
  channelData: Float32Array,
  sampleRate: number,
  opts: DenoiseOptions
): { cleaned: Float32Array; frames: number; noiseFloorDb: number; avgReductionDb: number } {
  const length = channelData.length;
  if (length === 0) {
    return { cleaned: new Float32Array(0), frames: 0, noiseFloorDb: -96, avgReductionDb: 0 };
  }

  const tables = getFftTables();
  const { win } = tables;

  // Check if buffer is pure digital silence
  let peak = 0;
  for (let i = 0; i < length; i++) {
    const a = Math.abs(channelData[i]);
    if (a > peak) peak = a;
  }
  if (peak < 1e-7) {
    return { cleaned: new Float32Array(channelData), frames: 0, noiseFloorDb: -96, avgReductionDb: 0 };
  }

  const preFiltered = opts.rumbleCut
    ? applyButterworthHighPass75(channelData, sampleRate)
    : channelData;

  const padBefore = FFT_SIZE - HOP_SIZE; // 768 samples so sample 0 receives full 4-frame overlap
  const numFrames = Math.max(1, Math.ceil((length + padBefore) / HOP_SIZE) + 1);
  const paddedLen = (numFrames - 1) * HOP_SIZE + FFT_SIZE;
  const padded = new Float32Array(paddedLen);
  padded.set(preFiltered, padBefore);

  const re = new Float32Array(FFT_SIZE);
  const im = new Float32Array(FFT_SIZE);

  // Pass 1: Minimum-statistics tracker + log-energy quantile buckets (zero huge matrix alloc)
  const minSubWindow = Math.max(12, Math.floor((0.45 * sampleRate) / HOP_SIZE));
  const subMin1 = new Float32Array(NUM_BINS).fill(1e12);
  const subMin2 = new Float32Array(NUM_BINS).fill(1e12);
  const subMin3 = new Float32Array(NUM_BINS).fill(1e12);
  const minTrack = new Float32Array(NUM_BINS).fill(1e12);

  // Log-energy buckets from -90 dBFS to 0 dBFS
  const bucketPsd: Float32Array[] = [];
  const bucketCounts = new Uint32Array(NUM_BUCKETS);
  for (let b = 0; b < NUM_BUCKETS; b++) {
    bucketPsd.push(new Float32Array(NUM_BINS));
  }

  const binLowCut = Math.max(1, Math.floor((60 * FFT_SIZE) / sampleRate));
  const binHighCut = Math.min(NUM_BINS - 1, Math.floor((14000 * FFT_SIZE) / sampleRate));
  const normEnergy = 1 / (FFT_SIZE * FFT_SIZE);

  let nonSilentFrames = 0;

  for (let f = 0; f < numFrames; f++) {
    const start = f * HOP_SIZE;
    for (let i = 0; i < FFT_SIZE; i++) {
      re[i] = padded[start + i] * win[i];
      im[i] = 0;
    }
    fftInPlace(re, im, false, tables);

    let bandPow = 0;
    for (let k = binLowCut; k <= binHighCut; k++) {
      bandPow += re[k] * re[k] + im[k] * im[k];
    }
    const meanPow = (bandPow / Math.max(1, binHighCut - binLowCut + 1)) * normEnergy;
    const db = 10 * Math.log10(meanPow + 1e-13);

    if (db > -92) {
      nonSilentFrames++;
      // Map [-92 .. -8] dB into [0 .. NUM_BUCKETS - 1]
      const bIdx = Math.max(
        0,
        Math.min(NUM_BUCKETS - 1, Math.floor(((db + 92) / 84) * NUM_BUCKETS))
      );
      bucketCounts[bIdx]++;
      const targetBucket = bucketPsd[bIdx];
      for (let k = 0; k < NUM_BINS; k++) {
        const p = re[k] * re[k] + im[k] * im[k];
        targetBucket[k] += p;
        if (p < subMin1[k]) subMin1[k] = p;
      }
    }

    if ((f + 1) % minSubWindow === 0) {
      for (let k = 0; k < NUM_BINS; k++) {
        const m = Math.min(subMin1[k], subMin2[k], subMin3[k]);
        if (m < 1e11) {
          minTrack[k] = minTrack[k] > 1e11 ? m : 0.7 * minTrack[k] + 0.3 * m;
        }
        subMin3[k] = subMin2[k];
        subMin2[k] = subMin1[k];
        subMin1[k] = 1e12;
      }
    }
  }

  // Finalize minimum tracker for short clips (< 1.3s)
  for (let k = 0; k < NUM_BINS; k++) {
    const m = Math.min(subMin1[k], subMin2[k], subMin3[k]);
    if (minTrack[k] > 1e11) {
      minTrack[k] = m < 1e11 ? m : 1e-9;
    } else if (m < 1e11) {
      minTrack[k] = Math.min(minTrack[k], m * 1.15);
    }
  }

  // Combine lowest ~18% non-silent frame energy buckets to get true stationary noise PSD
  const quietNoisePsd = new Float32Array(NUM_BINS);
  const targetQuietCount = Math.max(2, Math.ceil(nonSilentFrames * 0.18));
  let collected = 0;
  for (let b = 0; b < NUM_BUCKETS && collected < targetQuietCount; b++) {
    const count = bucketCounts[b];
    if (count === 0) continue;
    const src = bucketPsd[b];
    for (let k = 0; k < NUM_BINS; k++) {
      quietNoisePsd[k] += src[k];
    }
    collected += count;
  }

  const rawNoisePsd = new Float32Array(NUM_BINS);
  const minBias = 1.45;
  if (collected > 0) {
    const invCollected = 1 / collected;
    for (let k = 0; k < NUM_BINS; k++) {
      const qMean = quietNoisePsd[k] * invCollected;
      const mFloor = minTrack[k] * minBias;
      // Blend quiet-bucket mean and sliding minimum so continuous vocals don't leak into noise PSD
      rawNoisePsd[k] = Math.max(1e-12, Math.min(qMean, mFloor * 2.2) * 0.72 + mFloor * 0.28);
    }
  } else {
    for (let k = 0; k < NUM_BINS; k++) {
      rawNoisePsd[k] = Math.max(1e-12, minTrack[k] * minBias);
    }
  }

  // Smooth noise PSD across adjacent bins [k-1, k, k+1] to avoid hollow notches
  const noisePsd = new Float32Array(NUM_BINS);
  for (let k = 0; k < NUM_BINS; k++) {
    const left = rawNoisePsd[Math.max(0, k - 1)];
    const mid = rawNoisePsd[k];
    const right = rawNoisePsd[Math.min(NUM_BINS - 1, k + 1)];
    noisePsd[k] = 0.22 * left + 0.56 * mid + 0.22 * right;
  }

  // Estimate noise floor dBFS for reporting
  let noiseSum = 0;
  for (let k = binLowCut; k <= binHighCut; k++) {
    noiseSum += noisePsd[k];
  }
  const avgNoiseBin = (noiseSum / Math.max(1, binHighCut - binLowCut + 1)) * normEnergy;
  const noiseFloorDb = Math.max(-96, Math.min(-12, 10 * Math.log10(avgNoiseBin + 1e-13)));

  // Pass 2: Ephraim-Malah decision-directed spectral denoiser + 2D gain smoothing + OLA
  const amount = clamp01(opts.amount);
  const sensitivity = clamp01(opts.sensitivity);
  const preserveVoice = clamp01(opts.preserveVoice);

  const vocalLowBin = Math.max(1, Math.floor((140 * FFT_SIZE) / sampleRate));
  const vocalHighBin = Math.min(NUM_BINS - 1, Math.floor((4500 * FFT_SIZE) / sampleRate));
  const airStartBin = Math.min(NUM_BINS - 1, Math.floor((6500 * FFT_SIZE) / sampleRate));

  const sensitivityScale = 0.55 + sensitivity * 1.45; // 0.55 .. 2.0
  const maxAttenDb = -6 - amount * 28; // -6 dB .. -34 dB
  const baseMinGain = Math.pow(10, maxAttenDb / 20);

  const prevCleanPow = new Float32Array(NUM_BINS);
  const instGain = new Float32Array(NUM_BINS).fill(1);
  const freqGain = new Float32Array(NUM_BINS).fill(1);
  const smoothGain = new Float32Array(NUM_BINS).fill(1);

  const outAccum = new Float32Array(paddedLen);
  let prevSpeechBandEnergy = 0;
  let gainDbAccum = 0;
  let gainSamplesCount = 0;

  for (let f = 0; f < numFrames; f++) {
    const start = f * HOP_SIZE;
    for (let i = 0; i < FFT_SIZE; i++) {
      re[i] = padded[start + i] * win[i];
      im[i] = 0;
    }
    fftInPlace(re, im, false, tables);

    // Detect consonant/vocal onset surges so transients stay crisp and airy
    let speechBandEnergy = 0;
    for (let k = vocalLowBin; k <= vocalHighBin; k++) {
      speechBandEnergy += re[k] * re[k] + im[k] * im[k];
    }
    const transientBoost =
      prevSpeechBandEnergy > 1e-9 && speechBandEnergy > prevSpeechBandEnergy * 2.2
        ? Math.min(1, (speechBandEnergy / prevSpeechBandEnergy - 2.2) * 0.35)
        : 0;
    prevSpeechBandEnergy = 0.6 * prevSpeechBandEnergy + 0.4 * speechBandEnergy;

    // 1. Decision-directed a-priori SNR + Wiener gain
    for (let k = 0; k < NUM_BINS; k++) {
      const magSq = re[k] * re[k] + im[k] * im[k];
      const nPsd = noisePsd[k] * sensitivityScale;
      const postSnr = magSq / (nPsd + 1e-12);

      // Preserve vocal core & transients by nudging effective SNR when preserveVoice is high
      const inVocalBand = k >= vocalLowBin && k <= vocalHighBin;
      const inAirBand = k >= airStartBin;
      let bandProtect = 1;
      if (inVocalBand) {
        bandProtect = 1 + preserveVoice * 0.85 + transientBoost * 0.9;
      } else if (inAirBand) {
        bandProtect = 1 + preserveVoice * 0.35 + transientBoost * 0.6;
      }

      const priorSnr =
        0.92 * (prevCleanPow[k] / (nPsd + 1e-12)) +
        0.08 * Math.max(0, postSnr - 1) * bandProtect;

      // Wiener spectral gain with soft floor
      const gRaw = priorSnr / (priorSnr + 1.0);
      const localMinGain = inVocalBand
        ? Math.max(baseMinGain, baseMinGain + preserveVoice * 0.08)
        : baseMinGain;
      instGain[k] = Math.max(localMinGain, Math.min(1, gRaw));
    }

    // 2. Frequency-axis smoothing [0.2, 0.6, 0.2] eliminates "musical noise" chimes
    for (let k = 0; k < NUM_BINS; k++) {
      const gL = instGain[Math.max(0, k - 1)];
      const gM = instGain[k];
      const gR = instGain[Math.min(NUM_BINS - 1, k + 1)];
      freqGain[k] = 0.2 * gL + 0.6 * gM + 0.2 * gR;
    }

    // 3. Asymmetric temporal smoothing (fast open on voice onset, smooth release on decay)
    let frameGainSum = 0;
    for (let k = 0; k < NUM_BINS; k++) {
      const target = freqGain[k];
      const prev = smoothGain[k];
      const coeff = target > prev ? 0.65 : 0.24;
      const g = prev + coeff * (target - prev);
      smoothGain[k] = g;

      // Linear wet/dry gain blend in STFT domain keeps phase untouched
      const gEff = 1 - amount + amount * g;

      re[k] *= gEff;
      im[k] *= gEff;
      if (k > 0 && k < FFT_SIZE / 2) {
        const sym = FFT_SIZE - k;
        re[sym] *= gEff;
        im[sym] *= gEff;
      }

      prevCleanPow[k] = re[k] * re[k] + im[k] * im[k];
      if (k >= binLowCut && k <= binHighCut) {
        frameGainSum += gEff;
      }
    }

    const meanFrameGain = frameGainSum / Math.max(1, binHighCut - binLowCut + 1);
    gainDbAccum += -20 * Math.log10(Math.max(1e-4, meanFrameGain));
    gainSamplesCount++;

    fftInPlace(re, im, true, tables);

    // Synthesis sqrt-Hann window + COLA normalization
    for (let i = 0; i < FFT_SIZE; i++) {
      outAccum[start + i] += re[i] * win[i] * COLA_INV;
    }
  }

  const cleaned = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    const s = outAccum[padBefore + i];
    cleaned[i] = Number.isFinite(s) ? Math.max(-1, Math.min(1, s)) : 0;
  }

  const avgReductionDb =
    gainSamplesCount > 0 ? Number((gainDbAccum / gainSamplesCount).toFixed(1)) : 0;

  return {
    cleaned,
    frames: numFrames,
    noiseFloorDb: Number(noiseFloorDb.toFixed(1)),
    avgReductionDb,
  };
}

/**
 * High-precision offline STFT spectral denoiser using Minimum Statistics +
 * Ephraim-Malah decision-directed a-priori SNR estimation.
 * Zero external dependencies, bit-exact unity COLA, safe on mono or stereo buffers.
 */
export function applyOfflineDenoise(
  source: AudioBuffer,
  options?: Partial<DenoiseOptions>
): { buffer: AudioBuffer; stats: DenoiseStats } {
  const opts: DenoiseOptions = {
    amount: options?.amount ?? DEFAULT_DENOISE_OPTIONS.amount,
    sensitivity: options?.sensitivity ?? DEFAULT_DENOISE_OPTIONS.sensitivity,
    preserveVoice: options?.preserveVoice ?? DEFAULT_DENOISE_OPTIONS.preserveVoice,
    rumbleCut: options?.rumbleCut ?? DEFAULT_DENOISE_OPTIONS.rumbleCut,
  };

  const out = new AudioBuffer({
    length: source.length,
    numberOfChannels: source.numberOfChannels,
    sampleRate: source.sampleRate,
  });

  if (source.length === 0 || (opts.amount <= 0.001 && !opts.rumbleCut)) {
    for (let ch = 0; ch < source.numberOfChannels; ch++) {
      out.copyToChannel(source.getChannelData(ch), ch);
    }
    return {
      buffer: out,
      stats: { framesProcessed: 0, noiseFloorDb: -96, avgReductionDb: 0 },
    };
  }

  let totalFrames = 0;
  let noiseFloorSum = 0;
  let reductionSum = 0;

  for (let ch = 0; ch < source.numberOfChannels; ch++) {
    const channelData = source.getChannelData(ch);
    const res = denoiseMonoChannel(channelData, source.sampleRate, opts);
    out.copyToChannel(new Float32Array(res.cleaned), ch);
    totalFrames += res.frames;
    noiseFloorSum += res.noiseFloorDb;
    reductionSum += res.avgReductionDb;
  }

  const chCount = Math.max(1, source.numberOfChannels);
  return {
    buffer: out,
    stats: {
      framesProcessed: totalFrames,
      noiseFloorDb: Number((noiseFloorSum / chCount).toFixed(1)),
      avgReductionDb: Number((reductionSum / chCount).toFixed(1)),
    },
  };
}
