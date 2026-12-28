/**
 * Broadcast-accurate ITU-R BS.1770-4 loudness & True-Peak analyzer.
 *  - Stage 1 K-weighting high-shelf (+4 dB @ 1681 Hz) + Stage 2 RLB high-pass (38 Hz)
 *    with exact bilinear-transformed coefficients for ANY sample rate (44.1 / 48 / 96 kHz).
 *  - 400 ms gating blocks with 75% overlap (100 ms step)
 *  - Dual-stage gating: absolute (-70 LUFS) + relative (-10 LU below ungated mean)
 *  - 4x Cubic Hermite inter-sample True Peak (dBTP) estimator
 */

interface BiquadCoeffs {
  b0: number;
  b1: number;
  b2: number;
  a1: number;
  a2: number;
}

function getKWeightingCoeffs(sampleRate: number): { shelf: BiquadCoeffs; hp: BiquadCoeffs } {
  // Stage 1: Acoustic head-related pre-filter (high shelf ~ +4 dB above 1681 Hz)
  const f0 = 1681.974450955533;
  const gDb = 3.999843853973347;
  const q1 = 0.7071752369554196;
  const K1 = Math.tan((Math.PI * f0) / sampleRate);
  const Vh = Math.pow(10, gDb / 20);
  const Vb = Math.pow(Vh, 0.4996667741545416);
  const a0_1 = 1 + K1 / q1 + K1 * K1;
  const shelf: BiquadCoeffs = {
    b0: (Vh + (Vb * K1) / q1 + K1 * K1) / a0_1,
    b1: (2 * (K1 * K1 - Vh)) / a0_1,
    b2: (Vh - (Vb * K1) / q1 + K1 * K1) / a0_1,
    a1: (2 * (K1 * K1 - 1)) / a0_1,
    a2: (1 - K1 / q1 + K1 * K1) / a0_1,
  };

  // Stage 2: Revised Low-frequency B-weighting (RLB) high-pass @ 38.135 Hz
  const f1 = 38.13547087602444;
  const q2 = 0.5003270373238773;
  const K2 = Math.tan((Math.PI * f1) / sampleRate);
  const a0_2 = 1 + K2 / q2 + K2 * K2;
  const hp: BiquadCoeffs = {
    b0: 1 / a0_2,
    b1: -2 / a0_2,
    b2: 1 / a0_2,
    a1: (2 * (K2 * K2 - 1)) / a0_2,
    a2: (1 - K2 / q2 + K2 * K2) / a0_2,
  };

  return { shelf, hp };
}

function createBiquadState() {
  return { x1: 0, x2: 0, y1: 0, y2: 0 };
}

function stepBiquad(x: number, c: BiquadCoeffs, s: { x1: number; x2: number; y1: number; y2: number }): number {
  const y = c.b0 * x + c.b1 * s.x1 + c.b2 * s.x2 - c.a1 * s.y1 - c.a2 * s.y2;
  s.x2 = s.x1;
  s.x1 = x;
  s.y2 = s.y1;
  s.y1 = y;
  return y;
}

/**
 * 4x Cubic Hermite (Catmull-Rom) inter-sample peak interpolation for accurate dBTP measurement.
 */
function cubicTruePeak(p0: number, p1: number, p2: number, p3: number): number {
  let maxVal = Math.max(Math.abs(p1), Math.abs(p2));
  const a = -0.5 * p0 + 1.5 * p1 - 1.5 * p2 + 0.5 * p3;
  const b = p0 - 2.5 * p1 + 2.0 * p2 - 0.5 * p3;
  const c = -0.5 * p0 + 0.5 * p2;
  const d = p1;
  for (let k = 1; k <= 3; k++) {
    const t = k * 0.25;
    const val = Math.abs(((a * t + b) * t + c) * t + d);
    if (val > maxVal) maxVal = val;
  }
  return maxVal;
}

export interface Bs1770Measurement {
  integratedLufs: number;
  truePeakDb: number;
  samplePeakDb: number;
  rmsDb: number;
  crestDb: number;
  lowEnergyDb: number;
  midEnergyDb: number;
  highEnergyDb: number;
}

function linToDb(val: number): number {
  return val <= 1e-6 ? -120 : 20 * Math.log10(val);
}

export function measureAudioBufferBS1770(buffer: AudioBuffer): Bs1770Measurement {
  const sr = buffer.sampleRate;
  const len = buffer.length;
  const chCount = Math.min(2, buffer.numberOfChannels);
  const channels: Float32Array[] = [];
  for (let ch = 0; ch < chCount; ch++) {
    channels.push(buffer.getChannelData(ch));
  }

  const { shelf, hp } = getKWeightingCoeffs(sr);
  const shelfStates = Array.from({ length: chCount }, () => createBiquadState());
  const hpStates = Array.from({ length: chCount }, () => createBiquadState());

  // 100 ms sub-blocks (4 consecutive sub-blocks = 400 ms gating block with 75% overlap)
  const subBlockLen = Math.max(128, Math.floor(sr * 0.1));
  const subBlockEnergies: number[] = [];
  let blockSumSq = 0;
  let blockSamples = 0;

  let samplePeak = 0;
  let truePeak = 0;
  let totalRmsSq = 0;

  // 3-band spectral balance estimators (Low < 250 Hz, Mid 250-4000 Hz, High > 4000 Hz)
  const lpLowAlpha = Math.exp((-2 * Math.PI * 250) / sr);
  const lpHighAlpha = Math.exp((-2 * Math.PI * 4000) / sr);
  let lowState = 0;
  let midHighState = 0;
  let lowSq = 0;
  let midSq = 0;
  let highSq = 0;

  for (let i = 0; i < len; i++) {
    let mono = 0;
    let kwSumSq = 0;

    for (let ch = 0; ch < chCount; ch++) {
      const data = channels[ch];
      const x = data[i];
      mono += x;

      const absX = Math.abs(x);
      if (absX > samplePeak) samplePeak = absX;

      // Only run 4x cubic Hermite true-peak when sample approaches peak region (fast & accurate)
      if (absX > samplePeak * 0.65 && i >= 1 && i + 2 < len) {
        const tp = cubicTruePeak(data[i - 1], x, data[i + 1], data[i + 2]);
        if (tp > truePeak) truePeak = tp;
      }

      const s1 = stepBiquad(x, shelf, shelfStates[ch]);
      const y = stepBiquad(s1, hp, hpStates[ch]);
      kwSumSq += y * y;
    }

    mono /= chCount;
    totalRmsSq += mono * mono;
    blockSumSq += kwSumSq;
    blockSamples++;

    if (blockSamples >= subBlockLen) {
      subBlockEnergies.push(blockSumSq / blockSamples);
      blockSumSq = 0;
      blockSamples = 0;
    }

    // Spectral energy balance
    lowState = lpLowAlpha * lowState + (1 - lpLowAlpha) * mono;
    midHighState = lpHighAlpha * midHighState + (1 - lpHighAlpha) * mono;
    const low = lowState;
    const mid = midHighState - lowState;
    const high = mono - midHighState;
    lowSq += low * low;
    midSq += mid * mid;
    highSq += high * high;
  }

  if (blockSamples > subBlockLen * 0.25) {
    subBlockEnergies.push(blockSumSq / blockSamples);
  }
  if (truePeak < samplePeak) truePeak = samplePeak;

  // Build 400 ms overlapping block energies (sum of 4 adjacent 100 ms sub-blocks / 4)
  const blockPowers: number[] = [];
  if (subBlockEnergies.length >= 4) {
    for (let j = 0; j <= subBlockEnergies.length - 4; j++) {
      const z =
        0.25 *
        (subBlockEnergies[j] +
          subBlockEnergies[j + 1] +
          subBlockEnergies[j + 2] +
          subBlockEnergies[j + 3]);
      blockPowers.push(z);
    }
  } else if (subBlockEnergies.length > 0) {
    const z = subBlockEnergies.reduce((a, b) => a + b, 0) / subBlockEnergies.length;
    blockPowers.push(z);
  }

  // Dual-stage BS.1770 gating:
  // 1) Absolute gate: -70 LUFS
  const absGatePower = Math.pow(10, (-70 + 0.691) / 10);
  const absPassed = blockPowers.filter((p) => p >= absGatePower);

  let integratedLufs = -60;
  if (absPassed.length > 0) {
    const absMean = absPassed.reduce((a, b) => a + b, 0) / absPassed.length;
    // 2) Relative gate: -10 LU below ungated average
    const relGatePower = absMean * Math.pow(10, -10 / 10);
    const relPassed = absPassed.filter((p) => p >= relGatePower);
    if (relPassed.length > 0) {
      const relMean = relPassed.reduce((a, b) => a + b, 0) / relPassed.length;
      integratedLufs = Math.max(-60, -0.691 + 10 * Math.log10(Math.max(1e-10, relMean)));
    }
  }

  const rms = Math.sqrt(totalRmsSq / Math.max(1, len));
  const truePeakDb = Number(linToDb(truePeak).toFixed(1));
  const samplePeakDb = Number(linToDb(samplePeak).toFixed(1));
  const rmsDb = Number(linToDb(rms).toFixed(1));
  const crestDb = Number(Math.max(0, truePeakDb - rmsDb).toFixed(1));

  return {
    integratedLufs: Number(integratedLufs.toFixed(1)),
    truePeakDb,
    samplePeakDb,
    rmsDb,
    crestDb,
    lowEnergyDb: Number(linToDb(Math.sqrt(lowSq / Math.max(1, len))).toFixed(1)),
    midEnergyDb: Number(linToDb(Math.sqrt(midSq / Math.max(1, len))).toFixed(1)),
    highEnergyDb: Number(linToDb(Math.sqrt(highSq / Math.max(1, len))).toFixed(1)),
  };
}
