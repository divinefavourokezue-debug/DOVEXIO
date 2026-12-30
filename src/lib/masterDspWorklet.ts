/**
 * Mastering-grade AudioWorklet DSP:
 *  - Mid/Side Stereo Imager with 120 Hz Sub-Bass Mono Maker (keeps kick/808 phase-locked center)
 *  - 5 ms Lookahead True-Peak Brickwall Limiter (catches inter-sample peaks with smooth release)
 *  - Real-time Gain Reduction (GR) reporting to UI meter
 *
 * Also exports an identical offline buffer processor for 100% parity during 24-bit WAV export.
 */

const registeredContexts = new WeakSet<AudioContext>();
const loadingModules = new WeakMap<AudioContext, Promise<boolean>>();
let cachedBlobUrl: string | null = null;

const WORKLET_CODE = `
class StemlineMasterProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'stereoWidth', defaultValue: 1.0, minValue: 0.0, maxValue: 1.8, automationRate: 'k-rate' },
      { name: 'subMono', defaultValue: 1, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'ceilingDb', defaultValue: -1.0, minValue: -6.0, maxValue: -0.05, automationRate: 'k-rate' },
      { name: 'limiterBypass', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
    ];
  }

  constructor() {
    super();
    this.sr = sampleRate;
    // 5 ms lookahead circular buffer (stereo)
    this.lookahead = Math.max(64, Math.floor(this.sr * 0.005));
    this.bufSize = this.lookahead + 4;
    this.bufL = new Float32Array(this.bufSize);
    this.bufR = new Float32Array(this.bufSize);
    this.writeIdx = 0;

    // 2-pole (12 dB/oct) Side low-pass state for tight 120 Hz sub-bass mono lock
    const fc = 120;
    this.lpAlpha = Math.exp((-2 * Math.PI * fc) / this.sr);
    this.sideLow1 = 0;
    this.sideLow2 = 0;

    // 4-point history for Catmull-Rom inter-sample true-peak tracking
    this.hL1 = 0; this.hL2 = 0; this.hL3 = 0;
    this.hR1 = 0; this.hR2 = 0; this.hR3 = 0;
    this.envGain = 1.0;
    this.slowEnv = 1.0;
    this.minGainInBlock = 1.0;
    this.reportCounter = 0;
    this.atkCoeff = Math.exp(-1 / Math.max(1, this.sr * 0.001));
    this.fastRelCoeff = Math.exp(-1 / Math.max(1, this.sr * 0.038));
    this.slowRelCoeff = Math.exp(-1 / Math.max(1, this.sr * 0.115));
    this.failed = false;
  }

  passThrough(inputs, outputs) {
    const input = inputs && inputs[0];
    const output = outputs && outputs[0];
    if (!output || output.length === 0) return true;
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

  process(inputs, outputs, parameters) {
    if (this.failed) {
      return this.passThrough(inputs, outputs);
    }
    try {
      const input = inputs[0];
      const output = outputs[0];
      if (!output || output.length === 0) return true;

      const outL = output[0];
      const outR = output[1] || output[0];
      const inL = input && input[0] ? input[0] : null;
      const inR = input && input[1] ? input[1] : inL;

    const width = parameters.stereoWidth[0];
    const subMono = parameters.subMono[0] >= 0.5;
    const bypass = parameters.limiterBypass[0] >= 0.5;
    const ceilingLin = Math.pow(10, parameters.ceilingDb[0] / 20);
    const kneeStart = ceilingLin * 0.94;
    const kneeRoom = Math.max(1e-5, ceilingLin - kneeStart);
    const lpAlpha = this.lpAlpha;
    const atkCoeff = this.atkCoeff;
    const fastRel = this.fastRelCoeff;
    const slowRel = this.slowRelCoeff;

    const bufL = this.bufL;
    const bufR = this.bufR;
    const bufSize = this.bufSize;
    const lookahead = this.lookahead;
    let wIdx = this.writeIdx;
    let sideLow1 = this.sideLow1;
    let sideLow2 = this.sideLow2;
    let envGain = this.envGain;
    let slowEnv = this.slowEnv;
    let hL1 = this.hL1, hL2 = this.hL2, hL3 = this.hL3;
    let hR1 = this.hR1, hR2 = this.hR2, hR3 = this.hR3;
    let minG = 1.0;

    const len = outL.length;
    for (let i = 0; i < len; i++) {
      let l = inL ? inL[i] : 0;
      let r = inR ? inR[i] : 0;
      if (!Number.isFinite(l)) l = 0;
      if (!Number.isFinite(r)) r = 0;

      // 1. Mid / Side Stereo Imager + 12 dB/oct 120 Hz Sub-Bass Mono Maker
      const mid = 0.5 * (l + r);
      let side = 0.5 * (l - r);
      if (subMono) {
        sideLow1 = lpAlpha * sideLow1 + (1 - lpAlpha) * side;
        sideLow2 = lpAlpha * sideLow2 + (1 - lpAlpha) * sideLow1;
        side = side - sideLow2;
      }
      side *= width;
      l = mid + side;
      r = mid - side;

      bufL[wIdx] = l;
      bufR[wIdx] = r;

      // 2. 4-point Catmull-Rom inter-sample true-peak estimate at midpoint (t = 0.5)
      const tpL = (-hL3 + 9 * hL2 + 9 * hL1 - l) * 0.0625;
      const tpR = (-hR3 + 9 * hR2 + 9 * hR1 - r) * 0.0625;
      hL3 = hL2; hL2 = hL1; hL1 = l;
      hR3 = hR2; hR2 = hR1; hR1 = r;

      const aL = l < 0 ? -l : l;
      const aR = r < 0 ? -r : r;
      const aTpL = tpL < 0 ? -tpL : tpL;
      const aTpR = tpR < 0 ? -tpR : tpR;
      let samplePeak = aL > aR ? aL : aR;
      if (aTpL > samplePeak) samplePeak = aTpL;
      if (aTpR > samplePeak) samplePeak = aTpR;

      let targetGain = 1.0;
      if (!bypass && samplePeak > ceilingLin) {
        targetGain = ceilingLin / samplePeak;
      }

      // Program-dependent dual-stage release: snappy on short spikes, velvet on sustained loudness
      slowEnv = slowEnv * slowRel + targetGain * (1 - slowRel);
      const effRel = targetGain < slowEnv ? fastRel : slowRel;
      if (targetGain < envGain) {
        envGain = atkCoeff * envGain + (1 - atkCoeff) * targetGain;
      } else {
        envGain = effRel * envGain + (1 - effRel) * targetGain;
      }

      if (envGain < minG) minG = envGain;

      let rIdx = wIdx - lookahead;
      if (rIdx < 0) rIdx += bufSize;
      let yL = bufL[rIdx] * envGain;
      let yR = bufR[rIdx] * envGain;

      if (!bypass) {
        // Soft-knee ceiling rounding avoids harsh digital crackle on sudden hot transients
        const ayL = yL < 0 ? -yL : yL;
        if (ayL > kneeStart) {
          yL = (yL < 0 ? -1 : 1) * (kneeStart + kneeRoom * Math.tanh((ayL - kneeStart) / kneeRoom));
        }
        const ayR = yR < 0 ? -yR : yR;
        if (ayR > kneeStart) {
          yR = (yR < 0 ? -1 : 1) * (kneeStart + kneeRoom * Math.tanh((ayR - kneeStart) / kneeRoom));
        }
      }

      outL[i] = Number.isFinite(yL) ? yL : 0;
      outR[i] = Number.isFinite(yR) ? yR : 0;

      wIdx++;
      if (wIdx >= bufSize) wIdx = 0;
    }

    this.writeIdx = wIdx;
    this.sideLow1 = Number.isFinite(sideLow1) ? sideLow1 : 0;
    this.sideLow2 = Number.isFinite(sideLow2) ? sideLow2 : 0;
    this.envGain = Number.isFinite(envGain) ? envGain : 1.0;
    this.slowEnv = Number.isFinite(slowEnv) ? slowEnv : 1.0;
    this.hL1 = hL1; this.hL2 = hL2; this.hL3 = hL3;
    this.hR1 = hR1; this.hR2 = hR2; this.hR3 = hR3;
    if (minG < this.minGainInBlock) this.minGainInBlock = minG;

    this.reportCounter += len;
      if (this.reportCounter >= 2048) {
        const grDb = this.minGainInBlock < 0.999 ? Math.max(-24, 20 * Math.log10(this.minGainInBlock)) : 0;
        this.port.postMessage({ grDb });
        this.minGainInBlock = 1.0;
        this.reportCounter = 0;
      }
      return true;
    } catch {
      if (!this.failed) {
        this.failed = true;
        try {
          this.port.postMessage({ error: true });
        } catch {
          // ignore
        }
      }
      return this.passThrough(inputs, outputs);
    }
  }
}
registerProcessor('stemline-master-processor', StemlineMasterProcessor);
`;

function getWorkletBlobUrl(): string {
  if (!cachedBlobUrl) {
    const blob = new Blob([WORKLET_CODE], { type: 'application/javascript' });
    cachedBlobUrl = URL.createObjectURL(blob);
  }
  return cachedBlobUrl;
}

export async function createMasterDspWorkletNode(
  ctx: AudioContext,
  onGainReduction?: (grDb: number) => void,
  onProcessorError?: () => void
): Promise<AudioWorkletNode | null> {
  if (typeof AudioWorkletNode === 'undefined' || !ctx.audioWorklet || ctx.state === 'closed') {
    return null;
  }
  try {
    if (!registeredContexts.has(ctx)) {
      let inflight = loadingModules.get(ctx);
      if (!inflight) {
        inflight = ctx.audioWorklet
          .addModule(getWorkletBlobUrl())
          .then(() => {
            registeredContexts.add(ctx);
            loadingModules.delete(ctx);
            return true;
          })
          .catch(() => {
            loadingModules.delete(ctx);
            return false;
          });
        loadingModules.set(ctx, inflight);
      }
      const ok = await inflight;
      if (!ok) return null;
    }
    const node = new AudioWorkletNode(ctx, 'stemline-master-processor', {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      outputChannelCount: [2],
    });
    let errorReported = false;
    const notifyError = () => {
      if (errorReported) return;
      errorReported = true;
      if (onProcessorError) onProcessorError();
    };
    node.onprocessorerror = () => notifyError();
    node.port.onmessage = (ev: MessageEvent<{ grDb?: number; error?: boolean }>) => {
      if (ev.data?.error) {
        notifyError();
        return;
      }
      if (onGainReduction && typeof ev.data?.grDb === 'number') {
        onGainReduction(ev.data.grDb);
      }
    };
    return node;
  } catch {
    return null;
  }
}

/**
 * Offline mirror of StemlineMasterProcessor for exact 1:1 parity in 24-bit WAV exports.
 * Applies Mid/Side stereo imaging, 120 Hz sub-bass mono lock, and 5ms lookahead true-peak brickwall limiting.
 */
export function applyOfflineMasterFinalizer(
  buffer: AudioBuffer,
  options: {
    stereoWidth: number;
    subMono: boolean;
    ceilingDb: number;
    bypass: boolean;
  }
): void {
  if (buffer.numberOfChannels < 2) return;
  const sr = buffer.sampleRate;
  const len = buffer.length;
  const dataL = buffer.getChannelData(0);
  const dataR = buffer.getChannelData(1);

  const width = options.stereoWidth;
  const subMono = options.subMono;
  const bypass = options.bypass;
  const ceilingLin = Math.pow(10, options.ceilingDb / 20);
  const kneeStart = ceilingLin * 0.94;
  const kneeRoom = Math.max(1e-5, ceilingLin - kneeStart);
  const lookahead = Math.max(64, Math.floor(sr * 0.005));
  const bufSize = lookahead + 4;
  const bufL = new Float32Array(bufSize);
  const bufR = new Float32Array(bufSize);

  const lpAlpha = Math.exp((-2 * Math.PI * 120) / sr);
  const atkCoeff = Math.exp(-1 / Math.max(1, sr * 0.001));
  const fastRel = Math.exp(-1 / Math.max(1, sr * 0.038));
  const slowRel = Math.exp(-1 / Math.max(1, sr * 0.115));

  let sideLow1 = 0;
  let sideLow2 = 0;
  let wIdx = 0;
  let envGain = 1.0;
  let slowEnv = 1.0;
  let hL1 = 0, hL2 = 0, hL3 = 0;
  let hR1 = 0, hR2 = 0, hR3 = 0;

  const softClamp = (y: number): number => {
    const ay = y < 0 ? -y : y;
    if (ay <= kneeStart) return y;
    return (y < 0 ? -1 : 1) * (kneeStart + kneeRoom * Math.tanh((ay - kneeStart) / kneeRoom));
  };

  // 1. Mid/Side + 12 dB/oct Sub-Mono + 4-point True-Peak Dual-Release Soft-Knee Lookahead Limiter
  for (let i = 0; i < len; i++) {
    let l = Number.isFinite(dataL[i]) ? dataL[i] : 0;
    let r = Number.isFinite(dataR[i]) ? dataR[i] : 0;

    const mid = 0.5 * (l + r);
    let side = 0.5 * (l - r);
    if (subMono) {
      sideLow1 = lpAlpha * sideLow1 + (1 - lpAlpha) * side;
      sideLow2 = lpAlpha * sideLow2 + (1 - lpAlpha) * sideLow1;
      side = side - sideLow2;
    }
    side *= width;
    l = mid + side;
    r = mid - side;

    bufL[wIdx] = l;
    bufR[wIdx] = r;

    const tpL = (-hL3 + 9 * hL2 + 9 * hL1 - l) * 0.0625;
    const tpR = (-hR3 + 9 * hR2 + 9 * hR1 - r) * 0.0625;
    hL3 = hL2; hL2 = hL1; hL1 = l;
    hR3 = hR2; hR2 = hR1; hR1 = r;

    const samplePeak = Math.max(Math.abs(l), Math.abs(r), Math.abs(tpL), Math.abs(tpR));

    let targetGain = 1.0;
    if (!bypass && samplePeak > ceilingLin) {
      targetGain = ceilingLin / samplePeak;
    }

    slowEnv = slowEnv * slowRel + targetGain * (1 - slowRel);
    const effRel = targetGain < slowEnv ? fastRel : slowRel;
    if (targetGain < envGain) {
      envGain = atkCoeff * envGain + (1 - atkCoeff) * targetGain;
    } else {
      envGain = effRel * envGain + (1 - effRel) * targetGain;
    }

    let rIdx = wIdx - lookahead;
    if (rIdx < 0) rIdx += bufSize;
    let yL = bufL[rIdx] * envGain;
    let yR = bufR[rIdx] * envGain;

    if (!bypass) {
      yL = softClamp(yL);
      yR = softClamp(yR);
    }

    if (i >= lookahead) {
      dataL[i - lookahead] = yL;
      dataR[i - lookahead] = yR;
    }

    wIdx++;
    if (wIdx >= bufSize) wIdx = 0;
  }

  // Flush final lookahead tail cleanly
  for (let k = 0; k < lookahead && k < len; k++) {
    let rIdx = wIdx - lookahead;
    if (rIdx < 0) rIdx += bufSize;
    let yL = bufL[rIdx] * envGain;
    let yR = bufR[rIdx] * envGain;
    if (!bypass) {
      yL = softClamp(yL);
      yR = softClamp(yR);
    }
    dataL[len - lookahead + k] = yL;
    dataR[len - lookahead + k] = yR;
    wIdx++;
    if (wIdx >= bufSize) wIdx = 0;
  }
}
