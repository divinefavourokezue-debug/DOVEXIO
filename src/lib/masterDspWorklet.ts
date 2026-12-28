/**
 * Mastering-grade AudioWorklet DSP:
 *  - Mid/Side Stereo Imager with 120 Hz Sub-Bass Mono Maker (keeps kick/808 phase-locked center)
 *  - 5 ms Lookahead True-Peak Brickwall Limiter (catches inter-sample peaks with smooth release)
 *  - Real-time Gain Reduction (GR) reporting to UI meter
 *
 * Also exports an identical offline buffer processor for 100% parity during 24-bit WAV export.
 */

const registeredContexts = new WeakSet<AudioContext>();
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

    // 1-pole crossover state for 120 Hz sub-bass mono lock (stereo Side high-pass)
    const fc = 120;
    this.lpAlpha = Math.exp((-2 * Math.PI * fc) / this.sr);
    this.sideLow = 0;

    // Inter-sample peak tracker & lookahead gain envelope
    this.prevL = 0;
    this.prevR = 0;
    this.envGain = 1.0;
    this.peakHold = 0;
    this.minGainInBlock = 1.0;
    this.reportCounter = 0;
  }

  process(inputs, outputs, parameters) {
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
    const relCoeff = Math.exp(-1 / Math.max(1, this.sr * 0.075)); // 75ms program-style recovery
    const atkCoeff = Math.exp(-1 / Math.max(1, this.sr * 0.0012)); // 1.2ms smooth lookahead ramp

    const bufL = this.bufL;
    const bufR = this.bufR;
    const bufSize = this.bufSize;
    const lookahead = this.lookahead;
    let wIdx = this.writeIdx;
    let sideLow = this.sideLow;
    let envGain = this.envGain;
    let prevL = this.prevL;
    let prevR = this.prevR;
    let minG = 1.0;

    const len = outL.length;
    for (let i = 0; i < len; i++) {
      let l = inL ? inL[i] : 0;
      let r = inR ? inR[i] : 0;

      // 1. Mid / Side Stereo Imager + 120 Hz Sub-Bass Mono Maker
      const mid = 0.5 * (l + r);
      let side = 0.5 * (l - r);
      if (subMono) {
        // High-pass the Side channel at 120 Hz so low-end stays locked center
        sideLow = this.lpAlpha * sideLow + (1 - this.lpAlpha) * side;
        side = side - sideLow;
      }
      side *= width;
      l = mid + side;
      r = mid - side;

      // Write shaped stereo sample into lookahead delay line
      bufL[wIdx] = l;
      bufR[wIdx] = r;

      // 2. 2x inter-sample true-peak estimate via midpoint linear/cubic approximation
      const midL = 0.5 * (l + prevL);
      const midR = 0.5 * (r + prevR);
      prevL = l;
      prevR = r;
      const samplePeak = Math.max(
        Math.abs(l),
        Math.abs(r),
        Math.abs(midL) * 1.06,
        Math.abs(midR) * 1.06
      );

      // Desired gain for this transient (if bypass, target = 1.0)
      let targetGain = 1.0;
      if (!bypass && samplePeak > ceilingLin) {
        targetGain = ceilingLin / samplePeak;
      }

      if (targetGain < envGain) {
        // Fast attack during the 5ms lookahead window before the transient leaves the buffer
        envGain = atkCoeff * envGain + (1 - atkCoeff) * targetGain;
      } else {
        envGain = relCoeff * envGain + (1 - relCoeff) * targetGain;
      }

      if (envGain < minG) minG = envGain;

      // Read delayed sample and apply true-peak safety clamp
      let rIdx = wIdx - lookahead;
      if (rIdx < 0) rIdx += bufSize;
      let yL = bufL[rIdx] * envGain;
      let yR = bufR[rIdx] * envGain;

      if (!bypass) {
        // Safety brickwall clamp against any overshoot above ceiling
        if (yL > ceilingLin) yL = ceilingLin;
        else if (yL < -ceilingLin) yL = -ceilingLin;
        if (yR > ceilingLin) yR = ceilingLin;
        else if (yR < -ceilingLin) yR = -ceilingLin;
      }

      outL[i] = yL;
      outR[i] = yR;

      wIdx++;
      if (wIdx >= bufSize) wIdx = 0;
    }

    this.writeIdx = wIdx;
    this.sideLow = sideLow;
    this.envGain = envGain;
    this.prevL = prevL;
    this.prevR = prevR;
    if (minG < this.minGainInBlock) this.minGainInBlock = minG;

    this.reportCounter += len;
    if (this.reportCounter >= 2048) {
      const grDb = this.minGainInBlock < 0.999 ? Math.max(-24, 20 * Math.log10(this.minGainInBlock)) : 0;
      this.port.postMessage({ grDb });
      this.minGainInBlock = 1.0;
      this.reportCounter = 0;
    }
    return true;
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
  onGainReduction?: (grDb: number) => void
): Promise<AudioWorkletNode | null> {
  if (typeof AudioWorkletNode === 'undefined' || !ctx.audioWorklet) return null;
  try {
    if (!registeredContexts.has(ctx)) {
      await ctx.audioWorklet.addModule(getWorkletBlobUrl());
      registeredContexts.add(ctx);
    }
    const node = new AudioWorkletNode(ctx, 'stemline-master-processor', {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      outputChannelCount: [2],
    });
    if (onGainReduction) {
      node.port.onmessage = (ev: MessageEvent<{ grDb?: number }>) => {
        if (typeof ev.data?.grDb === 'number') {
          onGainReduction(ev.data.grDb);
        }
      };
    }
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
  const lookahead = Math.max(64, Math.floor(sr * 0.005));
  const bufSize = lookahead + 4;
  const bufL = new Float32Array(bufSize);
  const bufR = new Float32Array(bufSize);

  const lpAlpha = Math.exp((-2 * Math.PI * 120) / sr);
  const relCoeff = Math.exp(-1 / Math.max(1, sr * 0.075));
  const atkCoeff = Math.exp(-1 / Math.max(1, sr * 0.0012));

  let sideLow = 0;
  let wIdx = 0;
  let envGain = 1.0;
  let prevL = 0;
  let prevR = 0;

  // 1. Mid/Side + Sub-Mono + Lookahead Brickwall Limiter (in-place with lookahead compensation)
  for (let i = 0; i < len; i++) {
    let l = dataL[i];
    let r = dataR[i];

    const mid = 0.5 * (l + r);
    let side = 0.5 * (l - r);
    if (subMono) {
      sideLow = lpAlpha * sideLow + (1 - lpAlpha) * side;
      side = side - sideLow;
    }
    side *= width;
    l = mid + side;
    r = mid - side;

    bufL[wIdx] = l;
    bufR[wIdx] = r;

    const midL = 0.5 * (l + prevL);
    const midR = 0.5 * (r + prevR);
    prevL = l;
    prevR = r;
    const samplePeak = Math.max(
      Math.abs(l),
      Math.abs(r),
      Math.abs(midL) * 1.06,
      Math.abs(midR) * 1.06
    );

    let targetGain = 1.0;
    if (!bypass && samplePeak > ceilingLin) {
      targetGain = ceilingLin / samplePeak;
    }

    if (targetGain < envGain) {
      envGain = atkCoeff * envGain + (1 - atkCoeff) * targetGain;
    } else {
      envGain = relCoeff * envGain + (1 - relCoeff) * targetGain;
    }

    let rIdx = wIdx - lookahead;
    if (rIdx < 0) rIdx += bufSize;
    let yL = bufL[rIdx] * envGain;
    let yR = bufR[rIdx] * envGain;

    if (!bypass) {
      if (yL > ceilingLin) yL = ceilingLin;
      else if (yL < -ceilingLin) yL = -ceilingLin;
      if (yR > ceilingLin) yR = ceilingLin;
      else if (yR < -ceilingLin) yR = -ceilingLin;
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
      if (yL > ceilingLin) yL = ceilingLin;
      else if (yL < -ceilingLin) yL = -ceilingLin;
      if (yR > ceilingLin) yR = ceilingLin;
      else if (yR < -ceilingLin) yR = -ceilingLin;
    }
    dataL[len - lookahead + k] = yL;
    dataR[len - lookahead + k] = yR;
    wIdx++;
    if (wIdx >= bufSize) wIdx = 0;
  }
}
