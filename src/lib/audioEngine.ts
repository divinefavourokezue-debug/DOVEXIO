import {
  Clip,
  DrumKitId,
  EngineMeters,
  MasterSettings,
  Project,
  ReverbSpaceId,
  RootKey,
  ScaleType,
  SynthSettings,
  Track,
} from '../types/studio';
import {
  beatsToSeconds,
  computeEffectiveTotalBeats,
  dbToGain,
  evaluateAutomation,
  freqToMidi,
  gainToDb,
  getBeatsPerBar,
  midiToNoteName,
  secondsToBeats,
  snapMidiToScale,
} from './musicTheory';
import {
  createSaturationCurve,
  createStudioReverbIR,
  triggerDrumHit,
  triggerMetronomeClick,
  triggerSynthNote,
} from './synthVoices';
import {
  createDenoiserWorkletNodeSync,
  createLiveVocalWorkletNode,
  createTrackAutoPitchWorkletNodeSync,
  createTrackGateWorkletNodeSync,
  ensureVocalWorkletModule,
  updateWorkletScale,
} from './livePitchWorklet';
import { createMasterDspWorkletNode } from './masterDspWorklet';
import {
  createPcmRecorderNode,
  ensurePcmRecorderModule,
  PcmCaptureSession,
} from './pcmRecorderWorklet';
import { encodeAudioBufferToWav } from './wavExporter';
import { getAsset } from './storage';
import {
  BuiltFxChain,
  buildFxDspChain,
  computeFxChainSignature,
  updateBuiltFxChainAutoPitch,
  updateBuiltFxChainMix,
} from './fxDspChain';
import { createDefaultAutoPitchSettings } from './autoPitchCatalog';

interface FadingFxChainEntry {
  handle: BuiltFxChain;
  timer: number;
}

interface TrackNodes {
  input: GainNode;
  hpFilter: BiquadFilterNode;
  trackDenoiser: AudioWorkletNode | null;
  trackGate: AudioWorkletNode | null;
  denoiserConnected: boolean;
  gateConnected: boolean;
  denoiserFailed: boolean;
  gateFailed: boolean;
  eqLow: BiquadFilterNode;
  eqMid: BiquadFilterNode;
  eqHigh: BiquadFilterNode;
  deEss: BiquadFilterNode;
  driveIn: GainNode;
  driveDry: GainNode;
  drive: WaveShaperNode;
  driveWet: GainNode;
  driveOut: GainNode;
  lofiFilter: BiquadFilterNode;
  comp: DynamicsCompressorNode;
  compTrim: GainNode;
  chorusHp: BiquadFilterNode;
  chorusDelayL: DelayNode;
  chorusDelayR: DelayNode;
  chorusDepthL: GainNode;
  chorusDepthR: GainNode;
  chorusPanL: StereoPannerNode;
  chorusPanR: StereoPannerNode;
  chorusWet: GainNode;
  chorusLfo: OscillatorNode | null;
  fxChainIn: GainNode;
  fxChainOut: GainNode;
  fxChainBypassGain: GainNode;
  safetyLimiter: DynamicsCompressorNode;
  fxChainHandle: BuiltFxChain | null;
  activeChainInput: AudioNode | null;
  fadingOutHandles: Set<FadingFxChainEntry>;
  pendingChainTimer: number | null;
  fxChainSig: string;
  trackAutoPitch: AudioWorkletNode | null;
  autoPitchWarm: boolean;
  waitingForAutoPitchCrossfade: boolean;
  autoPitchAttachedAt: number;
  autoPitchHeartbeatAt: number;
  sidechainGain: GainNode;
  rawBypassGain: GainNode;
  fxBusGain: GainNode;
  pan: StereoPannerNode;
  fader: GainNode;
  reverbSend: GainNode;
  delaySend: GainNode;
  analyser: AnalyserNode;
  dataArray: globalThis.Float32Array;
  chorusConnected: boolean;
  lastParams: Record<string, number>;
}

function safeDisconnect(node: AudioNode | null | undefined, dest?: AudioNode): void {
  if (!node) return;
  try {
    if (dest) {
      node.disconnect(dest);
    } else {
      node.disconnect();
    }
  } catch {
    // ignore if already disconnected or invalid edge
  }
}

function smoothRampTo(
  param: AudioParam,
  target: number,
  now: number,
  durationSec = 0.014
): void {
  try {
    const p = param as AudioParam & { cancelAndHoldAtTime?: (t: number) => AudioParam };
    if (typeof p.cancelAndHoldAtTime === 'function') {
      p.cancelAndHoldAtTime(now);
    } else {
      const current = Number.isFinite(param.value) ? param.value : target;
      param.cancelScheduledValues(now);
      param.setValueAtTime(current, now);
    }
    param.linearRampToValueAtTime(target, now + durationSec);
  } catch {
    try {
      param.value = target;
    } catch {
      // ignore
    }
  }
}

function setParamTargetIfChanged(
  param: AudioParam | undefined,
  cache: Record<string, number>,
  key: string,
  value: number,
  now: number,
  tau: number
): void {
  if (!param || !Number.isFinite(value)) return;
  const prev = cache[key];
  if (prev !== undefined && Math.abs(prev - value) < 1e-5) return;
  cache[key] = value;
  try {
    param.setTargetAtTime(value, now, tau);
  } catch {
    param.value = value;
  }
}

function setParamValueIfChanged(
  param: AudioParam | undefined,
  cache: Record<string, number>,
  key: string,
  value: number,
  now: number
): void {
  if (!param || !Number.isFinite(value)) return;
  const prev = cache[key];
  if (prev !== undefined && Math.abs(prev - value) < 1e-5) return;
  cache[key] = value;
  try {
    param.setValueAtTime(value, now);
  } catch {
    param.value = value;
  }
}

let cachedSafetySoftClipCurve: Float32Array<ArrayBuffer> | null = null;
/**
 * Builds a C1-continuous -0.8 dBFS safety ceiling curve operating on 0.5x attenuated input
 * (covering peaks up to +6 dBFS without flat-topping so mobile & Bluetooth codecs never crackle).
 */
function getMasterSafetySoftClipCurve(): Float32Array<ArrayBuffer> {
  if (cachedSafetySoftClipCurve) return cachedSafetySoftClipCurve;
  const n = 2049;
  const mid = (n - 1) >> 1;
  const curve = new Float32Array(new ArrayBuffer(n * 4));
  const knee = 0.76; // Linear 1:1 below -2.38 dBFS
  const room = 0.152; // Asymptotic ceiling at 0.912 (-0.80 dBFS)
  for (let i = 0; i < n; i++) {
    const u = (i * 2) / (n - 1) - 1; // -1..+1 representing -2..+2 real signal
    const x = u * 2;
    const ax = Math.abs(x);
    if (ax <= knee) {
      curve[i] = x;
    } else {
      const sign = x < 0 ? -1 : 1;
      curve[i] = sign * (knee + room * Math.tanh((ax - knee) / room));
    }
  }
  curve[mid] = 0;
  cachedSafetySoftClipCurve = curve;
  return curve;
}

function computeMasterCompAutoMakeupDb(thresholdDb: number, ratio: number): number {
  if (ratio <= 1.05 || thresholdDb >= -6) return 0;
  return Math.min(10, Math.max(0, -thresholdDb - 6) * (1 - 1 / Math.max(1.05, ratio)) * 0.46);
}

interface ActiveLiveVoice {
  stop: () => void;
}

/**
 * Autocorrelation-based monophonic pitch detector tuned for human vocals (75Hz - 1100Hz).
 */
function detectPitchHz(buffer: Float32Array, sampleRate: number): number | null {
  const size = buffer.length;
  let rms = 0;
  for (let i = 0; i < size; i++) {
    rms += buffer[i] * buffer[i];
  }
  rms = Math.sqrt(rms / size);
  if (rms < 0.015) return null;

  // Trim quiet edges for cleaner autocorrelation
  let r1 = 0;
  let r2 = size - 1;
  const threshold = 0.2;
  for (let i = 0; i < size / 2; i++) {
    if (Math.abs(buffer[i]) < threshold) {
      r1 = i;
      break;
    }
  }
  for (let i = 1; i < size / 2; i++) {
    if (Math.abs(buffer[size - i]) < threshold) {
      r2 = size - i;
      break;
    }
  }

  const trimmed = buffer.subarray(r1, r2);
  const len = trimmed.length;
  if (len < 128) return null;

  // 4x downsample cuts O(n^2) autocorrelation CPU by ~16x with full vocal accuracy (70–1100 Hz)
  const stride = 4;
  const dsSr = sampleRate / stride;
  const dsLen = Math.floor(len / stride);
  if (dsLen < 64) return null;

  const minLag = Math.max(2, Math.floor(dsSr / 1100));
  const maxLag = Math.min(Math.floor(dsLen / 2), Math.floor(dsSr / 70));
  if (maxLag <= minLag) return null;

  let bestOffset = -1;
  let bestCorr = 0;
  let lastCorr = 1;
  let foundGood = false;

  for (let offset = minLag; offset < maxLag; offset++) {
    let corr = 0;
    let norm = 0;
    const limit = dsLen - offset;
    for (let i = 0; i < limit; i++) {
      const a = trimmed[i * stride];
      const b = trimmed[(i + offset) * stride];
      corr += a * b;
      norm += a * a + b * b;
    }
    corr = norm > 0 ? (2 * corr) / norm : 0;

    if (corr > 0.8 && corr > lastCorr) {
      foundGood = true;
      if (corr > bestCorr) {
        bestCorr = corr;
        bestOffset = offset;
      }
    } else if (foundGood && corr < bestCorr * 0.9) {
      break;
    }
    lastCorr = corr;
  }

  if (bestOffset === -1 || bestCorr < 0.72) return null;
  return dsSr / bestOffset;
}

class StudioAudioEngine {
  private ctx: AudioContext | null = null;
  private trackNodes = new Map<string, TrackNodes>();
  private assetBuffers = new Map<string, AudioBuffer>();

  // Shared sends & master bus
  private reverbInput: GainNode | null = null;
  private reverbConvolver: ConvolverNode | null = null;
  private reverbReturn: GainNode | null = null;
  private delayInput: GainNode | null = null;
  private delayNode: DelayNode | null = null;
  private delayNodeR: DelayNode | null = null;
  private delayFeedback: GainNode | null = null;
  private delayFeedbackR: GainNode | null = null;
  private delayCrossLtoR: GainNode | null = null;
  private delayCrossRtoL: GainNode | null = null;
  private delayPanL: StereoPannerNode | null = null;
  private delayPanR: StereoPannerNode | null = null;
  private delayFilter: BiquadFilterNode | null = null;
  private delayFilterR: BiquadFilterNode | null = null;
  private delayReturn: GainNode | null = null;
  private reverbBusConnected = false;
  private delayBusConnected = false;

  private masterBusIn: GainNode | null = null;
  private masterEqLow: BiquadFilterNode | null = null;
  private masterEqMid: BiquadFilterNode | null = null;
  private masterEqHigh: BiquadFilterNode | null = null;
  private masterComp: DynamicsCompressorNode | null = null;
  private masterCompBypassGain: GainNode | null = null;
  private masterMbInput: GainNode | null = null;
  private masterMbSum: GainNode | null = null;
  private masterMbEnableGain: GainNode | null = null;
  private masterMbLowComp: DynamicsCompressorNode | null = null;
  private masterMbMidComp: DynamicsCompressorNode | null = null;
  private masterMbHighComp: DynamicsCompressorNode | null = null;
  private masterMbConnected = false;
  private masterCompTrim: GainNode | null = null;
  private masterWarmthIn: GainNode | null = null;
  private masterWarmthDry: GainNode | null = null;
  private masterWarmth: WaveShaperNode | null = null;
  private masterWarmthWet: GainNode | null = null;
  private masterWarmthOut: GainNode | null = null;
  private masterMakeup: GainNode | null = null;
  private masterLimiter: DynamicsCompressorNode | null = null;
  private masterSafetyPre: GainNode | null = null;
  private masterSafetyGuard: WaveShaperNode | null = null;
  private masterDspWorklet: AudioWorkletNode | null = null;
  private masterDspReadyPromise: Promise<void> | null = null;
  private masterGrDb = 0;
  private masterOut: GainNode | null = null;
  private monitorMixGain: GainNode | null = null;
  private monitorMonoGain: GainNode | null = null;
  private monitorDimGain: GainNode | null = null;
  private monoMonitorEnabled = false;
  private dimMonitorEnabled = false;
  private refBuffer: AudioBuffer | null = null;
  private refName: string | null = null;
  private refGainNode: GainNode | null = null;
  private refSource: AudioBufferSourceNode | null = null;
  private refMode: 'mix' | 'ref' = 'mix';
  private refMatchGain = 1.0;
  private masterAnalyserL: AnalyserNode | null = null;
  private masterAnalyserR: AnalyserNode | null = null;
  private masterFreqAnalyser: AnalyserNode | null = null;
  private masterDataL: Float32Array<ArrayBuffer> | null = null;
  private masterDataR: Float32Array<ArrayBuffer> | null = null;
  private masterFreqData: Float32Array<ArrayBuffer> | null = null;
  private currentReverbDecay = 1.9;
  private currentReverbSpace: ReverbSpaceId = 'plate';
  private lastMasterParams: Record<string, number> = {};
  private ensureCtxPromise: Promise<AudioContext> | null = null;
  private lifecycleListenersBound = false;
  private rebuiltWorkletContexts = new WeakSet<AudioContext>();
  private masterDspFailed = false;
  private masterDspAttachedAt = 0;
  private lastMasterHeartbeatAt = 0;
  private isMobileDevice =
    typeof navigator !== 'undefined' &&
    (/iPhone|iPad|iPod|Android/i.test(navigator.userAgent || '') ||
      (navigator.maxTouchPoints > 1 && /Macintosh/i.test(navigator.userAgent || '')));
  private disabledWorkletsByCtx = new WeakMap<AudioContext, Set<string>>();

  // Scheduler state
  private project: Project | null = null;
  private isPlaying = false;
  private isRecording = false;
  private needsInsideResync = false;
  private schedulerTimer: number | null = null;
  private currentBeat = 0;
  private lastScheduledBeat = -0.001;
  private lastTickContextTime = 0;
  private scheduledAudioSources = new Set<AudioBufferSourceNode>();
  private previewSource: AudioBufferSourceNode | null = null;
  private liveVoices = new Map<string, ActiveLiveVoice>();
  private beatListeners = new Set<(beat: number) => void>();

  // Microphone, real-time AudioWorklet AutoPitch/Gate & pitch detection
  private micStream: MediaStream | null = null;
  private micSource: MediaStreamAudioSourceNode | null = null;
  private micWorklet: AudioWorkletNode | null = null;
  private micRecordDest: MediaStreamAudioDestinationNode | null = null;
  private micSilentSink: GainNode | null = null;
  private pcmRecorder: PcmCaptureSession | null = null;
  private micAnalyser: AnalyserNode | null = null;
  private micMonitorGain: GainNode | null = null;
  private micData: Float32Array<ArrayBuffer> | null = null;
  private lastMicParams: Record<string, number> = {};
  private mediaRecorder: MediaRecorder | null = null;
  private recordedChunks: Blob[] = [];
  private monitorEnabled = false;
  private liveAutoPitchEnabled = false;
  private liveGateOpen = true;
  private micActive = false;
  private micTargetTrackId: string | null = null;
  private recordDryLossless = true;
  private micProfile: 'clean_voice' | 'headphones_clean' | 'studio_raw' = (() => {
    try {
      const saved = window.localStorage.getItem('dovexio.micProfile.v2');
      if (saved === 'studio_raw' || saved === 'headphones_clean' || saved === 'clean_voice') {
        return saved;
      }
      return 'studio_raw';
    } catch {
      return 'studio_raw';
    }
  })();
  private micInputGain = (() => {
    try {
      const saved = window.localStorage.getItem('dovexio.micInputGain.v1');
      const parsed = saved ? Number(saved) : 1;
      return Number.isFinite(parsed) ? Math.max(0.25, Math.min(2.0, parsed)) : 1;
    } catch {
      return 1;
    }
  })();
  private lastTakeClipped = false;
  private lastPitchDetectAt = 0;
  private cachedDetectedFreq: number | null = null;
  private cachedDetectedNote: string | null = null;
  private cachedTargetNote: string | null = null;
  private cachedCentsOff = 0;
  private micLatencyOffsetMs = (() => {
    try {
      const saved = window.localStorage.getItem('stemline.micLatencyMs.v1');
      const parsed = saved ? Number(saved) : 0;
      return Number.isFinite(parsed) ? Math.max(0, Math.min(180, parsed)) : 0;
    } catch {
      return 0;
    }
  })();
  private phaseCorrSmooth = 1.0;
  private selectedInputDeviceId = '';
  private selectedOutputDeviceId = '';

  // Metering cache
  private trackPeaks: Record<string, number> = {};
  private cachedTrackMeters: Record<string, { peak: number; rms: number }> = {};
  private lufsWindow: number[] = [];
  private lastSpectrumPullAt = 0;
  private cachedMeters: EngineMeters = {
    tracks: {},
    masterLeft: 0,
    masterRight: 0,
    masterPeakDb: -60,
    masterRmsDb: -60,
    estimatedLufs: -60,
    limiterGrDb: 0,
    phaseCorrelation: 1,
    spectrum: null,
    micLevel: 0,
    detectedFreq: null,
    detectedNote: null,
    targetNote: null,
    centsOff: 0,
  };

  private bindLifecycleListeners(): void {
    if (this.lifecycleListenersBound || typeof window === 'undefined') return;
    this.lifecycleListenersBound = true;
    const tryResume = () => {
      if (!this.ctx || this.ctx.state === 'closed') return;
      const state = this.ctx.state as AudioContextState | 'interrupted';
      if (state === 'suspended' || state === 'interrupted') {
        this.ctx.resume().then(() => {
          if (this.ctx && this.ctx.state === 'running' && this.project) {
            this.lastTickContextTime = this.ctx.currentTime;
            this.syncProject(this.project);
          }
        }).catch(() => {
          // Will retry on next user gesture
        });
      }
    };
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') tryResume();
    });
    window.addEventListener('pageshow', tryResume);
    window.addEventListener('pointerdown', tryResume, { passive: true });
    window.addEventListener('keydown', tryResume, { passive: true });
    try {
      navigator.mediaDevices?.addEventListener?.('devicechange', () => {
        // Keep Bluetooth A2DP/HFP switches smooth: resume context & realign scheduler clock
        window.setTimeout(() => {
          if (!this.ctx || this.ctx.state === 'closed') return;
          this.lastTickContextTime = this.ctx.currentTime;
          tryResume();
        }, 120);
      });
    } catch {
      // ignore if mediaDevices unavailable
    }
  }

  private resetForClosedContext(): void {
    for (const [id, nodes] of this.trackNodes.entries()) {
      this.disposeTrackNodes(id, nodes);
    }
    this.trackNodes.clear();
    this.masterBusIn = null;
    this.masterEqLow = null;
    this.masterEqMid = null;
    this.masterEqHigh = null;
    this.masterComp = null;
    this.masterCompBypassGain = null;
    this.masterMbInput = null;
    this.masterMbSum = null;
    this.masterMbEnableGain = null;
    this.masterMbLowComp = null;
    this.masterMbMidComp = null;
    this.masterMbHighComp = null;
    this.masterMbConnected = false;
    this.masterCompTrim = null;
    this.masterWarmthIn = null;
    this.masterWarmthDry = null;
    this.masterWarmth = null;
    this.masterWarmthWet = null;
    this.masterWarmthOut = null;
    this.masterMakeup = null;
    this.masterLimiter = null;
    this.masterSafetyPre = null;
    this.masterSafetyGuard = null;
    if (this.masterDspWorklet) {
      this.masterDspWorklet.onprocessorerror = null;
      this.masterDspWorklet.port.onmessage = null;
      safeDisconnect(this.masterDspWorklet);
      this.masterDspWorklet = null;
    }
    this.masterDspFailed = false;
    this.masterDspAttachedAt = 0;
    this.lastMasterHeartbeatAt = 0;
    this.masterDspReadyPromise = null;
    this.masterOut = null;
    this.reverbInput = null;
    this.reverbConvolver = null;
    this.reverbReturn = null;
    this.delayInput = null;
    this.delayNode = null;
    this.delayNodeR = null;
    this.delayFeedback = null;
    this.delayFeedbackR = null;
    this.delayCrossLtoR = null;
    this.delayCrossRtoL = null;
    this.delayPanL = null;
    this.delayPanR = null;
    this.delayFilter = null;
    this.delayFilterR = null;
    this.delayReturn = null;
    this.reverbBusConnected = false;
    this.delayBusConnected = false;
    this.lastMasterParams = {};
    this.ctx = null;
  }

  public getIsMobileDevice(): boolean {
    return this.isMobileDevice;
  }

  public async ensureContext(): Promise<AudioContext> {
    this.bindLifecycleListeners();
    if (this.ensureCtxPromise) return this.ensureCtxPromise;

    const run = async (): Promise<AudioContext> => {
      if (this.ctx && this.ctx.state === 'closed') {
        this.resetForClosedContext();
      }
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        // Use playback buffer headroom everywhere for crack-free recording & mixing
        const newCtx = new AudioCtx({ latencyHint: 'playback' });
        this.ctx = newCtx;
        newCtx.addEventListener('statechange', () => {
          if (this.ctx !== newCtx) return;
          if (newCtx.state === 'running' && this.project) {
            this.lastTickContextTime = newCtx.currentTime;
            this.syncProject(this.project);
          }
        });
        this.setupMasterGraph(newCtx);
      }
      const state = this.ctx.state as AudioContextState | 'interrupted';
      if (state === 'suspended' || state === 'interrupted') {
        try {
          await this.ctx.resume();
        } catch {
          // Browsers may block resume outside user gestures; visibility/gesture handler retries automatically
        }
      }
      const [workletsReady] = await Promise.all([
        ensureVocalWorkletModule(this.ctx),
        ensurePcmRecorderModule(this.ctx),
      ]);
      if (this.masterDspReadyPromise) {
        await this.masterDspReadyPromise;
      }
      if (this.ctx && this.ctx.state !== 'closed') {
        this.ensureTrackWorkletsAttached(workletsReady);
        if (this.project) {
          this.syncProject(this.project);
        }
      }
      return this.ctx!;
    };

    this.ensureCtxPromise = run().finally(() => {
      this.ensureCtxPromise = null;
    });
    return this.ensureCtxPromise;
  }

  private getDisabledWorklets(ctx: AudioContext): Set<string> {
    let set = this.disabledWorkletsByCtx.get(ctx);
    if (!set) {
      set = new Set<string>();
      this.disabledWorkletsByCtx.set(ctx, set);
    }
    return set;
  }

  private fallbackToMasterLimiter(ctx: AudioContext): void {
    if (this.ctx !== ctx || this.masterDspFailed) return;
    this.masterDspFailed = true;
    const broken = this.masterDspWorklet;
    this.masterDspWorklet = null;
    if (broken) {
      broken.onprocessorerror = null;
      broken.port.onmessage = null;
      safeDisconnect(broken);
    }
    const postLimiterTarget = this.masterSafetyPre ?? this.masterOut;
    if (this.masterMakeup && this.masterLimiter && postLimiterTarget) {
      safeDisconnect(this.masterMakeup, this.masterLimiter);
      safeDisconnect(this.masterLimiter, postLimiterTarget);
      this.masterMakeup.connect(this.masterLimiter).connect(postLimiterTarget);
      this.lastMasterParams = {};
      if (this.project) {
        this.applyMasterSettings(this.project.master, this.project.bpm);
      }
    }
  }

  private syncTrackInsertRouting(
    trackId: string,
    nodes: TrackNodes,
    needDenoiser: boolean,
    needGate: boolean
  ): void {
    // Lazily create denoiser/gate AudioWorkletNodes ONLY when actually enabled on this track
    if (this.ctx && this.ctx.state !== 'closed') {
      const disabled = this.getDisabledWorklets(this.ctx);
      if (needDenoiser && !nodes.trackDenoiser && !nodes.denoiserFailed && !disabled.has('denoiser')) {
        const dnNode = createDenoiserWorkletNodeSync(this.ctx, () => {
          const n = this.trackNodes.get(trackId);
          if (n) {
            n.denoiserFailed = true;
            this.syncTrackInsertRouting(trackId, n, false, n.gateConnected);
          }
        });
        if (dnNode) {
          nodes.trackDenoiser = dnNode;
        }
      }
      if (needGate && !nodes.trackGate && !nodes.gateFailed && !disabled.has('gate')) {
        const gateNode = createTrackGateWorkletNodeSync(this.ctx, () => {
          const n = this.trackNodes.get(trackId);
          if (n) {
            n.gateFailed = true;
            this.syncTrackInsertRouting(trackId, n, n.denoiserConnected, false);
          }
        });
        if (gateNode) {
          nodes.trackGate = gateNode;
        }
      }
    }

    const useDn = needDenoiser && Boolean(nodes.trackDenoiser) && !nodes.denoiserFailed;
    const useGate = needGate && Boolean(nodes.trackGate) && !nodes.gateFailed;
    if (useDn === nodes.denoiserConnected && useGate === nodes.gateConnected) {
      return;
    }
    try {
      safeDisconnect(nodes.hpFilter);
      if (nodes.trackDenoiser) safeDisconnect(nodes.trackDenoiser);
      if (nodes.trackGate) safeDisconnect(nodes.trackGate);

      let cursor: AudioNode = nodes.hpFilter;
      if (useDn && nodes.trackDenoiser) {
        cursor = cursor.connect(nodes.trackDenoiser);
      }
      if (useGate && nodes.trackGate) {
        cursor = cursor.connect(nodes.trackGate);
      }
      cursor.connect(nodes.eqLow);

      nodes.denoiserConnected = useDn;
      nodes.gateConnected = useGate;

      delete nodes.lastParams['dnOn'];
      delete nodes.lastParams['dnAmt'];
      delete nodes.lastParams['dnSens'];
      delete nodes.lastParams['dnPres'];
      delete nodes.lastParams['dnRumble'];
      delete nodes.lastParams['gateOn'];
      delete nodes.lastParams['gateThr'];
      delete nodes.lastParams['gateRel'];
    } catch {
      // Ignore if graph already disposed
    }
  }

  private ensureTrackWorkletsAttached(workletsReady = false): void {
    if (!this.ctx || this.ctx.state === 'closed') return;
    const disabled = this.getDisabledWorklets(this.ctx);
    // Attach denoiser/gate only on tracks that explicitly have them enabled (zero idle worklets on beat/dry tracks)
    if (this.project) {
      for (const track of this.project.tracks) {
        const nodes = this.trackNodes.get(track.id);
        if (!nodes) continue;
        const allOff = Boolean(track.fxAllBypassed);
        const needDn = !allOff && !track.fxBypass?.denoise && Boolean(track.denoiser?.enabled) && !nodes.denoiserFailed;
        const needGate = !allOff && !track.fxBypass?.gate && Boolean(track.gate?.enabled) && !nodes.gateFailed;
        if (needDn || needGate) {
          this.syncTrackInsertRouting(track.id, nodes, needDn, needGate);
        }
      }
    }

    // Rebuild once per context any FX chain built before the AudioWorklet module finished loading
    if (workletsReady && !this.rebuiltWorkletContexts.has(this.ctx)) {
      this.rebuiltWorkletContexts.add(this.ctx);
      if (this.project) {
        for (const track of this.project.tracks) {
          const nodes = this.trackNodes.get(track.id);
          if (!nodes || !nodes.fxChainHandle || track.fxAllBypassed) continue;
          const needsAutoPitch = Boolean(track.vocal?.pitchCorrectEnabled) && !disabled.has('autopitch');
          const needsSlotWorklet = Boolean(
            track.fxChain?.some(
              (s) =>
                s.enabled &&
                ((s.effectId === 'denoiser' && !disabled.has('denoiser')) ||
                  (s.effectId === 'deesser' && !this.isMobileDevice && !disabled.has('deesser')))
            )
          );
          if ((needsAutoPitch && !nodes.fxChainHandle.autoPitchNode) || needsSlotWorklet) {
            nodes.fxChainSig = '';
          }
        }
      }
    }
  }

  private setupMasterGraph(ctx: AudioContext): void {
    this.masterBusIn = ctx.createGain();
    this.masterEqLow = ctx.createBiquadFilter();
    this.masterEqLow.type = 'lowshelf';
    this.masterEqLow.frequency.value = 120;

    this.masterEqMid = ctx.createBiquadFilter();
    this.masterEqMid.type = 'peaking';
    this.masterEqMid.frequency.value = 1200;
    this.masterEqMid.Q.value = 0.85;

    this.masterEqHigh = ctx.createBiquadFilter();
    this.masterEqHigh.type = 'highshelf';
    this.masterEqHigh.frequency.value = Math.min(8000, ctx.sampleRate * 0.44);

    this.masterComp = ctx.createDynamicsCompressor();
    this.masterComp.knee.value = 12;
    this.masterCompBypassGain = ctx.createGain();
    this.masterCompBypassGain.gain.value = 1;

    // True 24 dB/oct Linkwitz-Riley (LR4) 3-Band Crossover (Low < 200Hz | Mid 200-3200Hz | High > 3200Hz)
    // In Web Audio API, BiquadFilterNode.Q for lowpass/highpass is in dB; Butterworth = -3.0103 dB (flat 0.0 dB sum).
    const BUTTERWORTH_Q_DB = 20 * Math.log10(Math.SQRT1_2);
    const makeBiquad = (type: BiquadFilterType, freq: number) => {
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = freq;
      f.Q.value = BUTTERWORTH_Q_DB;
      return f;
    };

    const mbLow1 = makeBiquad('lowpass', 200);
    const mbLow2 = makeBiquad('lowpass', 200);

    const mbMidHp1 = makeBiquad('highpass', 200);
    const mbMidHp2 = makeBiquad('highpass', 200);
    const mbMidLp1 = makeBiquad('lowpass', 3200);
    const mbMidLp2 = makeBiquad('lowpass', 3200);

    const mbHigh1 = makeBiquad('highpass', 3200);
    const mbHigh2 = makeBiquad('highpass', 3200);

    this.masterMbLowComp = ctx.createDynamicsCompressor();
    this.masterMbLowComp.knee.value = 10;
    this.masterMbLowComp.threshold.value = -18;
    this.masterMbLowComp.ratio.value = 3.0;
    this.masterMbLowComp.attack.value = 0.025;
    this.masterMbLowComp.release.value = 0.16;

    this.masterMbMidComp = ctx.createDynamicsCompressor();
    this.masterMbMidComp.knee.value = 10;
    this.masterMbMidComp.threshold.value = -16;
    this.masterMbMidComp.ratio.value = 2.4;
    this.masterMbMidComp.attack.value = 0.014;
    this.masterMbMidComp.release.value = 0.12;

    this.masterMbHighComp = ctx.createDynamicsCompressor();
    this.masterMbHighComp.knee.value = 8;
    this.masterMbHighComp.threshold.value = -18;
    this.masterMbHighComp.ratio.value = 2.8;
    this.masterMbHighComp.attack.value = 0.008;
    this.masterMbHighComp.release.value = 0.09;

    this.masterMbInput = ctx.createGain();
    this.masterMbSum = ctx.createGain();
    this.masterMbEnableGain = ctx.createGain();
    this.masterMbEnableGain.gain.value = 0;

    this.masterCompTrim = ctx.createGain();
    this.masterCompTrim.gain.value = 1;

    // Parallel static-curve warmth stage so switching mastering profiles never swaps WaveShaper.curve live
    this.masterWarmthIn = ctx.createGain();
    this.masterWarmthDry = ctx.createGain();
    this.masterWarmthDry.gain.value = 0.88;
    this.masterWarmth = ctx.createWaveShaper();
    this.masterWarmth.curve = createSaturationCurve(0.85);
    this.masterWarmth.oversample = 'none';
    this.masterWarmthWet = ctx.createGain();
    this.masterWarmthWet.gain.value = 0.12;
    this.masterWarmthOut = ctx.createGain();

    this.masterMakeup = ctx.createGain();

    this.masterLimiter = ctx.createDynamicsCompressor();
    this.masterLimiter.knee.value = 6;
    this.masterLimiter.ratio.value = 20;
    this.masterLimiter.attack.value = 0.002;
    this.masterLimiter.release.value = 0.14;
    this.masterLimiter.threshold.value = -1.2;

    // Zero-latency -0.8 dBFS analog soft ceiling prevents transient OS/Bluetooth SBC/AAC clipping
    this.masterSafetyPre = ctx.createGain();
    this.masterSafetyPre.gain.value = 0.5;
    this.masterSafetyGuard = ctx.createWaveShaper();
    this.masterSafetyGuard.curve = getMasterSafetySoftClipCurve();
    this.masterSafetyGuard.oversample = 'none';

    this.masterOut = ctx.createGain();

    const splitter = ctx.createChannelSplitter(2);
    this.masterAnalyserL = ctx.createAnalyser();
    this.masterAnalyserL.fftSize = 1024;
    this.masterAnalyserR = ctx.createAnalyser();
    this.masterAnalyserR.fftSize = 1024;
    this.masterFreqAnalyser = ctx.createAnalyser();
    this.masterFreqAnalyser.fftSize = 512;
    this.masterFreqAnalyser.smoothingTimeConstant = 0.78;

    this.masterDataL = new Float32Array(new ArrayBuffer(this.masterAnalyserL.fftSize * 4));
    this.masterDataR = new Float32Array(new ArrayBuffer(this.masterAnalyserR.fftSize * 4));
    this.masterFreqData = new Float32Array(new ArrayBuffer(this.masterFreqAnalyser.frequencyBinCount * 4));

    // Reverb bus with mud-free return EQ (220Hz HPF + 7.8kHz silk LPF)
    this.reverbInput = ctx.createGain();
    this.reverbConvolver = ctx.createConvolver();
    const initialRevDecay = this.isMobileDevice ? 1.15 : 1.9;
    this.currentReverbDecay = initialRevDecay;
    this.reverbConvolver.buffer = createStudioReverbIR(ctx, initialRevDecay, 'plate');
    const revHp = ctx.createBiquadFilter();
    revHp.type = 'highpass';
    revHp.frequency.value = 220;
    revHp.Q.value = 0.7;
    const revLp = ctx.createBiquadFilter();
    revLp.type = 'lowpass';
    revLp.frequency.value = Math.min(7800, ctx.sampleRate * 0.44);
    revLp.Q.value = 0.65;
    this.reverbReturn = ctx.createGain();
    this.reverbReturn.gain.value = 0.5;
    this.reverbBusConnected = false;
    this.reverbInput
      .connect(this.reverbConvolver)
      .connect(revHp)
      .connect(revLp)
      .connect(this.reverbReturn);

    // Stereo BPM-Synced Ping-Pong / Mono Delay Bus
    this.delayInput = ctx.createGain();
    this.delayNode = ctx.createDelay(2.0);
    this.delayNode.delayTime.value = 0.25;
    this.delayNodeR = ctx.createDelay(2.0);
    this.delayNodeR.delayTime.value = 0.25;

    this.delayFilter = ctx.createBiquadFilter();
    this.delayFilter.type = 'lowpass';
    this.delayFilter.frequency.value = 3800;
    this.delayFilterR = ctx.createBiquadFilter();
    this.delayFilterR.type = 'lowpass';
    this.delayFilterR.frequency.value = 3400;

    this.delayFeedback = ctx.createGain();
    this.delayFeedback.gain.value = 0.0;
    this.delayFeedbackR = ctx.createGain();
    this.delayFeedbackR.gain.value = 0.0;
    this.delayCrossLtoR = ctx.createGain();
    this.delayCrossLtoR.gain.value = 0.28;
    this.delayCrossRtoL = ctx.createGain();
    this.delayCrossRtoL.gain.value = 0.28;

    this.delayPanL = ctx.createStereoPanner();
    this.delayPanL.pan.value = -0.68;
    this.delayPanR = ctx.createStereoPanner();
    this.delayPanR.pan.value = 0.68;

    this.delayReturn = ctx.createGain();
    this.delayReturn.gain.value = 0.45;

    this.delayInput.connect(this.delayNode);
    this.delayNode.connect(this.delayFilter);
    this.delayNodeR.connect(this.delayFilterR);

    // Mono self-feedback (active when ping-pong off)
    this.delayFilter.connect(this.delayFeedback).connect(this.delayNode);
    this.delayFilterR.connect(this.delayFeedbackR).connect(this.delayNodeR);
    // Ping-pong cross-feedback (active when ping-pong on)
    this.delayFilter.connect(this.delayCrossLtoR).connect(this.delayNodeR);
    this.delayFilterR.connect(this.delayCrossRtoL).connect(this.delayNode);

    this.delayFilter.connect(this.delayPanL).connect(this.delayReturn);
    this.delayFilterR.connect(this.delayPanR).connect(this.delayReturn);
    this.delayBusConnected = false;

    // Master chain wiring (supports instant toggle between single glue comp & 3-band multiband comp)
    this.masterBusIn
      .connect(this.masterEqLow)
      .connect(this.masterEqMid)
      .connect(this.masterEqHigh);

    // Single-band path
    this.masterEqHigh.connect(this.masterComp).connect(this.masterCompBypassGain).connect(this.masterCompTrim);

    // 3-band LR4 multiband parallel path (disconnected unless multibandEnabled is true so 0 CPU when off)
    this.masterMbInput.connect(mbLow1).connect(mbLow2).connect(this.masterMbLowComp).connect(this.masterMbSum);
    this.masterMbInput.connect(mbMidHp1).connect(mbMidHp2).connect(mbMidLp1).connect(mbMidLp2).connect(this.masterMbMidComp).connect(this.masterMbSum);
    this.masterMbInput.connect(mbHigh1).connect(mbHigh2).connect(this.masterMbHighComp).connect(this.masterMbSum);
    this.masterMbSum.connect(this.masterMbEnableGain).connect(this.masterCompTrim);
    this.masterMbConnected = false;

    this.masterCompTrim.connect(this.masterWarmthIn);
    this.masterWarmthIn.connect(this.masterWarmthDry).connect(this.masterWarmthOut);
    this.masterWarmthIn.connect(this.masterWarmth).connect(this.masterWarmthWet).connect(this.masterWarmthOut);

    this.masterWarmthOut
      .connect(this.masterMakeup)
      .connect(this.masterLimiter)
      .connect(this.masterSafetyPre)
      .connect(this.masterSafetyGuard)
      .connect(this.masterOut);

    // On mobile phones, keep the native C++ DynamicsCompressorNode limiter + soft ceiling guard
    // so JS AudioWorklet CPU spikes/stalls can never crackle or clip Bluetooth/speaker output.
    this.masterDspFailed = false;
    this.masterDspAttachedAt = 0;
    this.lastMasterHeartbeatAt = 0;
    if (this.isMobileDevice) {
      this.masterDspReadyPromise = null;
    } else {
      this.masterDspReadyPromise = createMasterDspWorkletNode(
        ctx,
        (grDb) => {
          this.masterGrDb = grDb;
          this.lastMasterHeartbeatAt = performance.now();
        },
        () => {
          this.fallbackToMasterLimiter(ctx);
        }
      )
        .then((node) => {
          if (
            this.ctx !== ctx ||
            this.masterDspFailed ||
            !node ||
            !this.masterMakeup ||
            !this.masterLimiter ||
            !this.masterSafetyPre
          ) {
            if (node) {
              node.onprocessorerror = null;
              node.port.onmessage = null;
              safeDisconnect(node);
            }
            return;
          }
          this.masterDspWorklet = node;
          this.masterDspAttachedAt = performance.now();
          this.lastMasterHeartbeatAt = this.masterDspAttachedAt;
          safeDisconnect(this.masterMakeup, this.masterLimiter);
          safeDisconnect(this.masterLimiter, this.masterSafetyPre);
          this.masterMakeup.connect(node).connect(this.masterSafetyPre);
          this.lastMasterParams = {};
          if (this.project) {
            this.applyMasterSettings(this.project.master, this.project.bpm);
          }
        })
        .catch(() => {
          // Fallback smoothly to Web Audio limiter node
        });
    }

    // Control-room monitor bus (MONO sum check, DIM -12dB, Reference Track A/B)
    // Meters stay tapped pre-monitor on masterOut so LUFS/Peak/Phase readouts reflect true stereo export.
    this.monitorMixGain = ctx.createGain();
    this.monitorMixGain.gain.value = 1;

    this.monitorMonoGain = ctx.createGain();
    this.monitorMonoGain.gain.value = 0;

    // True L+R mono sum network
    const monoSplit = ctx.createChannelSplitter(2);
    const monoSumL = ctx.createGain();
    const monoSumR = ctx.createGain();
    monoSumL.gain.value = 0.5;
    monoSumR.gain.value = 0.5;
    const monoMerge = ctx.createChannelMerger(2);
    this.masterOut.connect(monoSplit);
    monoSplit.connect(monoSumL, 0);
    monoSplit.connect(monoSumR, 1);
    monoSumL.connect(monoMerge, 0, 0);
    monoSumR.connect(monoMerge, 0, 0);
    monoSumL.connect(monoMerge, 0, 1);
    monoSumR.connect(monoMerge, 0, 1);
    monoMerge.connect(this.monitorMonoGain);

    this.monitorDimGain = ctx.createGain();
    this.monitorDimGain.gain.value = 1;

    this.refGainNode = ctx.createGain();
    this.refGainNode.gain.value = 0;

    this.masterOut.connect(this.monitorMixGain);
    this.monitorMixGain.connect(this.monitorDimGain);
    this.monitorMonoGain.connect(this.monitorDimGain);
    this.refGainNode.connect(this.monitorDimGain);
    this.monitorDimGain.connect(ctx.destination);

    this.masterOut.connect(splitter);
    this.masterOut.connect(this.masterFreqAnalyser);
    splitter.connect(this.masterAnalyserL, 0);
    splitter.connect(this.masterAnalyserR, 1);
  }

  private syncMonitorRouting(): void {
    if (!this.ctx || !this.monitorMixGain || !this.monitorMonoGain || !this.monitorDimGain || !this.refGainNode) return;
    const now = this.ctx.currentTime;
    const listeningRef = this.refMode === 'ref' && Boolean(this.refBuffer);
    const mixStereoTarget = listeningRef ? 0 : this.monoMonitorEnabled ? 0 : 1;
    const mixMonoTarget = listeningRef ? 0 : this.monoMonitorEnabled ? 1 : 0;
    const refTarget = listeningRef ? this.refMatchGain : 0;
    const dimTarget = this.dimMonitorEnabled ? 0.251 : 1.0; // -12 dB

    this.monitorMixGain.gain.setTargetAtTime(mixStereoTarget, now, 0.015);
    this.monitorMonoGain.gain.setTargetAtTime(mixMonoTarget, now, 0.015);
    this.refGainNode.gain.setTargetAtTime(refTarget, now, 0.015);
    this.monitorDimGain.gain.setTargetAtTime(dimTarget, now, 0.015);
  }

  public setMonoMonitor(enabled: boolean): void {
    this.monoMonitorEnabled = enabled;
    this.syncMonitorRouting();
  }

  public isMonoMonitor(): boolean {
    return this.monoMonitorEnabled;
  }

  public setDimMonitor(enabled: boolean): void {
    this.dimMonitorEnabled = enabled;
    this.syncMonitorRouting();
  }

  public isDimMonitor(): boolean {
    return this.dimMonitorEnabled;
  }

  public setMonitorMode(mode: 'mix' | 'ref'): void {
    this.refMode = mode === 'ref' && this.refBuffer ? 'ref' : 'mix';
    this.syncMonitorRouting();
  }

  public getMonitorMode(): 'mix' | 'ref' {
    return this.refMode;
  }

  public getReferenceInfo(): { name: string; duration: number } | null {
    if (!this.refBuffer || !this.refName) return null;
    return { name: this.refName, duration: this.refBuffer.duration };
  }

  public async loadReferenceFile(file: File): Promise<{ name: string; duration: number }> {
    const ctx = await this.ensureContext();
    const arr = await file.arrayBuffer();
    if (this.ctx !== ctx || ctx.state === 'closed') {
      throw new Error('Audio context changed while loading reference track.');
    }
    const buf = await ctx.decodeAudioData(arr.slice(0));
    if (this.ctx !== ctx || (ctx.state as AudioContextState) === 'closed') {
      throw new Error('Audio context changed while decoding reference track.');
    }
    this.stopReferenceSource();
    this.refBuffer = buf;
    this.refName = file.name.replace(/\.[^.]+$/, '');

    // Compute quick RMS loudness match target (~ -14 dBFS RMS so A/B flip is fair)
    const ch0 = buf.getChannelData(0);
    let sumSq = 0;
    const step = Math.max(1, Math.floor(ch0.length / 200000));
    let count = 0;
    for (let i = 0; i < ch0.length; i += step) {
      sumSq += ch0[i] * ch0[i];
      count++;
    }
    const rms = Math.sqrt(sumSq / Math.max(1, count));
    const targetRms = 0.2; // ~ -14 dBFS
    this.refMatchGain = rms > 0.005 ? Math.max(0.25, Math.min(1.4, targetRms / rms)) : 1.0;

    if (this.isPlaying) {
      this.startReferenceSource();
    }
    this.syncMonitorRouting();
    return { name: this.refName, duration: buf.duration };
  }

  public clearReferenceTrack(): void {
    this.stopReferenceSource();
    this.refBuffer = null;
    this.refName = null;
    this.refMode = 'mix';
    this.syncMonitorRouting();
  }

  private startReferenceSource(): void {
    if (!this.ctx || this.ctx.state === 'closed' || !this.refBuffer || !this.refGainNode || !this.project) return;
    this.stopReferenceSource();
    const src = this.ctx.createBufferSource();
    src.buffer = this.refBuffer;
    src.loop = true;
    const offsetSec = beatsToSeconds(this.currentBeat, this.project.bpm) % Math.max(0.1, this.refBuffer.duration);
    src.connect(this.refGainNode);
    try {
      src.start(this.ctx.currentTime, offsetSec);
      this.refSource = src;
    } catch {
      safeDisconnect(src);
    }
  }

  private stopReferenceSource(): void {
    if (this.refSource) {
      try {
        this.refSource.stop();
        this.refSource.disconnect();
      } catch {
        // ignore
      }
      this.refSource = null;
    }
  }

  private getOrCreateTrackNodes(track: Track): TrackNodes | null {
    if (!this.ctx || !this.masterBusIn || !this.reverbInput || !this.delayInput) return null;
    const existing = this.trackNodes.get(track.id);
    if (existing) return existing;

    const ctx = this.ctx;
    const input = ctx.createGain();
    const hpFilter = ctx.createBiquadFilter();
    hpFilter.type = 'highpass';
    hpFilter.Q.value = 0.7;

    // Denoiser & gate AudioWorkletNodes are created lazily ONLY when explicitly enabled on a track
    const trackDenoiser: AudioWorkletNode | null = null;
    const trackGate: AudioWorkletNode | null = null;

    const eqLow = ctx.createBiquadFilter();
    eqLow.type = 'lowshelf';
    eqLow.frequency.value = 180;

    const eqMid = ctx.createBiquadFilter();
    eqMid.type = 'peaking';
    eqMid.Q.value = 1.1;

    const eqHigh = ctx.createBiquadFilter();
    eqHigh.type = 'highshelf';
    eqHigh.frequency.value = Math.min(6000, ctx.sampleRate * 0.44);

    const deEss = ctx.createBiquadFilter();
    deEss.type = 'peaking';
    deEss.Q.value = 2.2;

    const driveIn = ctx.createGain();
    const driveDry = ctx.createGain();
    driveDry.gain.value = 1;
    const drive = ctx.createWaveShaper();
    drive.curve = createSaturationCurve(0.82);
    drive.oversample = 'none';
    const driveWet = ctx.createGain();
    driveWet.gain.value = 0;
    const driveOut = ctx.createGain();

    const lofiFilter = ctx.createBiquadFilter();
    lofiFilter.type = 'lowpass';
    lofiFilter.frequency.value = Math.min(20000, ctx.sampleRate * 0.44);
    lofiFilter.Q.value = 0.8;

    const comp = ctx.createDynamicsCompressor();
    comp.knee.value = 8;

    const compTrim = ctx.createGain();
    compTrim.gain.value = 1;

    // True stereo post-compressor chorus/doubler:
    // High-passed at 240 Hz + slow quadrature LFO (±0.95 ms @ 0.36 Hz) keeps center fundamental phase-locked & solid
    const chorusHp = ctx.createBiquadFilter();
    chorusHp.type = 'highpass';
    chorusHp.frequency.value = 240;
    chorusHp.Q.value = 0.7;

    const chorusDelayL = ctx.createDelay(0.1);
    chorusDelayL.delayTime.value = 0.013;
    const chorusDelayR = ctx.createDelay(0.1);
    chorusDelayR.delayTime.value = 0.021;

    const chorusPanL = ctx.createStereoPanner();
    chorusPanL.pan.value = -0.72;
    const chorusPanR = ctx.createStereoPanner();
    chorusPanR.pan.value = 0.72;

    const chorusWet = ctx.createGain();
    chorusWet.gain.value = 0;

    // Chorus LFO OscillatorNode is created lazily only when chorus/doubler is enabled (> 0.005)
    const chorusDepthL = ctx.createGain();
    const chorusDepthR = ctx.createGain();
    chorusDepthL.gain.value = 0.00095;
    chorusDepthR.gain.value = -0.00095; // Inverted L/R modulation widens stereo without mono comb-sweep
    chorusDepthL.connect(chorusDelayL.delayTime);
    chorusDepthR.connect(chorusDelayR.delayTime);
    const chorusLfo: OscillatorNode | null = null;

    const sidechainGain = ctx.createGain();
    sidechainGain.gain.value = 1;

    const pan = ctx.createStereoPanner();
    const fader = ctx.createGain();
    const reverbSend = ctx.createGain();
    const delaySend = ctx.createGain();

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    const dataArray = new Float32Array(analyser.fftSize);

    // Start with pure native Web Audio bypass (hpFilter -> eqLow).
    // trackDenoiser and trackGate are spliced in ONLY when actually enabled on this track!
    input
      .connect(hpFilter)
      .connect(eqLow)
      .connect(eqMid)
      .connect(eqHigh)
      .connect(deEss)
      .connect(driveIn);

    driveIn.connect(driveDry).connect(driveOut);
    driveIn.connect(drive).connect(driveWet).connect(driveOut);
    driveOut
      .connect(lofiFilter)
      .connect(comp)
      .connect(compTrim);

    const fxChainIn = ctx.createGain();
    const fxChainOut = ctx.createGain();
    const fxChainBypassGain = ctx.createGain();
    const safetyLimiter = ctx.createDynamicsCompressor();
    safetyLimiter.threshold.value = -1.2;
    safetyLimiter.ratio.value = 16;
    safetyLimiter.knee.value = 4.0;
    safetyLimiter.attack.value = 0.002;
    safetyLimiter.release.value = 0.11;

    fxChainIn.connect(fxChainBypassGain).connect(fxChainOut);
    fxChainBypassGain.gain.value = 1;

    // True zero-latency direct raw voice path vs processed FX bus
    const rawBypassGain = ctx.createGain();
    rawBypassGain.gain.value = track.fxAllBypassed ? 1 : 0;
    const fxBusGain = ctx.createGain();
    fxBusGain.gain.value = track.fxAllBypassed ? 0 : 1;

    // Direct untouched path (skips HPF, denoiser, gate, EQ, comp, drive, chorus, FX chain completely)
    input.connect(rawBypassGain).connect(pan);

    // Center direct vocal -> modular FX DSP chain -> safety limiter -> sidechain -> fxBusGain -> pan -> fader
    compTrim.connect(fxChainIn);
    fxChainOut.connect(safetyLimiter).connect(sidechainGain).connect(fxBusGain).connect(pan).connect(fader);

    // Parallel post-comp stereo chorus/doubler (only connected when amount > 0.005 to save real-time CPU)
    chorusHp.connect(chorusDelayL).connect(chorusPanL).connect(chorusWet);
    chorusHp.connect(chorusDelayR).connect(chorusPanR).connect(chorusWet);
    chorusWet.connect(fxChainIn);

    fader.connect(analyser);
    fader.connect(this.masterBusIn);
    fader.connect(reverbSend).connect(this.reverbInput);
    fader.connect(delaySend).connect(this.delayInput);

    const nodes: TrackNodes = {
      input,
      hpFilter,
      trackDenoiser,
      trackGate,
      denoiserConnected: false,
      gateConnected: false,
      denoiserFailed: false,
      gateFailed: false,
      eqLow,
      eqMid,
      eqHigh,
      deEss,
      driveIn,
      driveDry,
      drive,
      driveWet,
      driveOut,
      lofiFilter,
      comp,
      compTrim,
      chorusHp,
      chorusDelayL,
      chorusDelayR,
      chorusDepthL,
      chorusDepthR,
      chorusPanL,
      chorusPanR,
      chorusWet,
      chorusLfo,
      fxChainIn,
      fxChainOut,
      fxChainBypassGain,
      safetyLimiter,
      fxChainHandle: null,
      activeChainInput: null,
      fadingOutHandles: new Set(),
      pendingChainTimer: null,
      fxChainSig: 'BYPASSED',
      trackAutoPitch: null,
      autoPitchWarm: false,
      waitingForAutoPitchCrossfade: false,
      autoPitchAttachedAt: 0,
      autoPitchHeartbeatAt: 0,
      sidechainGain,
      rawBypassGain,
      fxBusGain,
      pan,
      fader,
      reverbSend,
      delaySend,
      analyser,
      dataArray,
      chorusConnected: false,
      lastParams: {},
    };
    this.trackNodes.set(track.id, nodes);
    return nodes;
  }

  private retireFxChainHandle(
    nodes: TrackNodes,
    handle: BuiltFxChain,
    immediate: boolean
  ): void {
    const finalize = () => {
      safeDisconnect(nodes.fxChainIn, handle.input);
      safeDisconnect(handle.output, nodes.fxChainOut);
      if (nodes.activeChainInput === handle.input) {
        nodes.activeChainInput = null;
      }
      handle.dispose();
    };

    if (immediate || !this.ctx || this.ctx.state !== 'running') {
      finalize();
      return;
    }

    // Cap to 1 fading chain so rapid preset switching never stacks multiple heavy graphs live
    while (nodes.fadingOutHandles.size >= 1) {
      const oldest = nodes.fadingOutHandles.values().next().value;
      if (!oldest) break;
      window.clearTimeout(oldest.timer);
      nodes.fadingOutHandles.delete(oldest);
      safeDisconnect(nodes.fxChainIn, oldest.handle.input);
      safeDisconnect(oldest.handle.output, nodes.fxChainOut);
      oldest.handle.dispose();
    }

    const now = this.ctx.currentTime;
    smoothRampTo(handle.output.gain, 0, now, 0.012);
    const entry: FadingFxChainEntry = {
      handle,
      timer: 0,
    };
    entry.timer = window.setTimeout(() => {
      nodes.fadingOutHandles.delete(entry);
      finalize();
    }, 28);
    nodes.fadingOutHandles.add(entry);
  }

  private disposeTrackNodes(id: string, nodes: TrackNodes): void {
    if (nodes.pendingChainTimer !== null) {
      window.clearTimeout(nodes.pendingChainTimer);
      nodes.pendingChainTimer = null;
    }
    for (const entry of nodes.fadingOutHandles) {
      window.clearTimeout(entry.timer);
      safeDisconnect(nodes.fxChainIn, entry.handle.input);
      safeDisconnect(entry.handle.output, nodes.fxChainOut);
      entry.handle.dispose();
    }
    nodes.fadingOutHandles.clear();

    if (nodes.fxChainHandle) {
      safeDisconnect(nodes.fxChainIn, nodes.fxChainHandle.input);
      safeDisconnect(nodes.fxChainHandle.output, nodes.fxChainOut);
      nodes.fxChainHandle.dispose();
      nodes.fxChainHandle = null;
    }
    if (nodes.activeChainInput) {
      safeDisconnect(nodes.fxChainIn, nodes.activeChainInput);
      nodes.activeChainInput = null;
    }

    if (nodes.chorusLfo) {
      try {
        nodes.chorusLfo.stop();
      } catch {
        // ignore if already stopped
      }
      nodes.chorusLfo.disconnect();
      nodes.chorusLfo = null;
    }
    if (nodes.trackDenoiser) {
      nodes.trackDenoiser.onprocessorerror = null;
      nodes.trackDenoiser.port.onmessage = null;
    }
    if (nodes.trackGate) {
      nodes.trackGate.onprocessorerror = null;
      nodes.trackGate.port.onmessage = null;
    }
    if (nodes.trackAutoPitch) {
      nodes.trackAutoPitch.onprocessorerror = null;
      nodes.trackAutoPitch.port.onmessage = null;
      safeDisconnect(nodes.trackAutoPitch);
      nodes.trackAutoPitch = null;
    }

    const allNodes: Array<AudioNode | null> = [
      nodes.input,
      nodes.hpFilter,
      nodes.trackDenoiser,
      nodes.trackGate,
      nodes.eqLow,
      nodes.eqMid,
      nodes.eqHigh,
      nodes.deEss,
      nodes.driveIn,
      nodes.driveDry,
      nodes.drive,
      nodes.driveWet,
      nodes.driveOut,
      nodes.lofiFilter,
      nodes.comp,
      nodes.compTrim,
      nodes.chorusHp,
      nodes.chorusDelayL,
      nodes.chorusDelayR,
      nodes.chorusDepthL,
      nodes.chorusDepthR,
      nodes.chorusPanL,
      nodes.chorusPanR,
      nodes.chorusWet,
      nodes.chorusLfo,
      nodes.fxChainIn,
      nodes.fxChainOut,
      nodes.fxChainBypassGain,
      nodes.safetyLimiter,
      nodes.sidechainGain,
      nodes.rawBypassGain,
      nodes.fxBusGain,
      nodes.pan,
      nodes.fader,
      nodes.reverbSend,
      nodes.delaySend,
      nodes.analyser,
    ];
    for (const n of allNodes) safeDisconnect(n);

    this.trackNodes.delete(id);
    delete this.trackPeaks[id];
    delete this.cachedTrackMeters[id];
    if (this.micTargetTrackId === id) {
      this.routeMicrophoneToTrack(null);
    }
  }

  public syncProject(project: Project): void {
    this.project = project;
    if (!this.ctx || this.ctx.state === 'closed') return;
    const now = this.ctx.currentTime;
    const anySolo = project.tracks.some((t) => t.solo);

    // Clean up deleted tracks completely (including fading chains, timers, chorus LFO & meter maps)
    const validIds = new Set(project.tracks.map((t) => t.id));
    for (const [id, nodes] of Array.from(this.trackNodes.entries())) {
      if (!validIds.has(id)) {
        this.disposeTrackNodes(id, nodes);
      }
    }

    let anyReverbSend = false;
    let anyDelaySend = false;
    for (const track of project.tracks) {
      const nodes = this.getOrCreateTrackNodes(track);
      if (!nodes) continue;
      const lp = nodes.lastParams;

      const allOff = Boolean(track.fxAllBypassed);
      // Smoothly crossfade between pure direct Raw Voice wire & full FX processing bus
      setParamTargetIfChanged(nodes.rawBypassGain.gain, lp, 'rawBypass', allOff ? 1 : 0, now, 0.015);
      setParamTargetIfChanged(nodes.fxBusGain.gain, lp, 'fxBus', allOff ? 0 : 1, now, 0.015);
      const denoiseOff = allOff || Boolean(track.fxBypass?.denoise);
      const gateOff = allOff || Boolean(track.fxBypass?.gate);
      const eqOff = allOff || Boolean(track.fxBypass?.eq);
      const compOff = allOff || Boolean(track.fxBypass?.comp);
      const colorOff = allOff || Boolean(track.fxBypass?.color);
      const spaceOff = allOff || Boolean(track.fxBypass?.space);

      const clampFin = (v: number | undefined, lo: number, hi: number, fb: number) =>
        typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : fb;
      const nyquistSafe = this.ctx ? this.ctx.sampleRate * 0.44 : 18000;

      setParamTargetIfChanged(
        nodes.hpFilter.frequency,
        lp,
        'hpFreq',
        eqOff ? 20 : clampFin(track.eq.highPassFreq, 20, 2000, 80),
        now,
        0.02
      );

      const scaleForAp: 'major' | 'minor' | 'chromatic' =
        project.scale === 'major'
          ? 'major'
          : project.scale === 'chromatic'
            ? 'chromatic'
            : 'minor';
      const activeAutoPitch =
        !allOff && track.vocal?.pitchCorrectEnabled
          ? (track.vocal.autoPitch ?? {
              ...createDefaultAutoPitchSettings('classic', project.rootKey, scaleForAp),
              retuneSpeed: track.vocal.retuneSpeed ?? 0.22,
              wetDry: track.vocal.pitchMix ?? 0.88,
              strength: Math.max(0.62, track.vocal.pitchMix ?? 0.88),
            })
          : undefined;
      const hasDynamicDeEsser =
        !allOff && Boolean(track.fxChain?.some((s) => s.enabled && s.effectId === 'deesser'));

      const dn = track.denoiser;
      const dnEnabled = !denoiseOff && Boolean(dn?.enabled) && !nodes.denoiserFailed;
      const gateEnabled = !gateOff && Boolean(track.gate?.enabled) && !nodes.gateFailed;

      // Physically splice denoiser / gate worklets in series ONLY when explicitly enabled
      this.syncTrackInsertRouting(track.id, nodes, dnEnabled, gateEnabled);

      if (nodes.trackDenoiser && nodes.denoiserConnected) {
        const dp = nodes.trackDenoiser.parameters;
        setParamValueIfChanged(dp.get('denoiseEnabled'), lp, 'dnOn', dnEnabled ? 1 : 0, now);
        setParamTargetIfChanged(dp.get('amount'), lp, 'dnAmt', dn?.amount ?? 0.65, now, 0.02);
        setParamTargetIfChanged(dp.get('sensitivity'), lp, 'dnSens', dn?.sensitivity ?? 0.55, now, 0.02);
        setParamTargetIfChanged(dp.get('preserveVoice'), lp, 'dnPres', dn?.preserveVoice ?? 0.72, now, 0.02);
        setParamValueIfChanged(dp.get('rumbleCut'), lp, 'dnRumble', dn?.rumbleCut === false ? 0 : 1, now);
      }

      if (nodes.trackGate && nodes.gateConnected) {
        const gp = nodes.trackGate.parameters;
        const gateThresh = track.gate?.thresholdDb ?? -52;
        const gateRel = track.gate?.releaseMs ?? 220;
        setParamValueIfChanged(gp.get('gateEnabled'), lp, 'gateOn', gateEnabled ? 1 : 0, now);
        setParamTargetIfChanged(gp.get('gateThresholdDb'), lp, 'gateThr', gateThresh, now, 0.02);
        setParamTargetIfChanged(gp.get('gateReleaseMs'), lp, 'gateRel', gateRel, now, 0.02);
      }

      setParamTargetIfChanged(nodes.eqLow.gain, lp, 'eqLow', eqOff ? 0 : clampFin(track.eq.lowGain, -18, 18, 0), now, 0.02);
      setParamTargetIfChanged(nodes.eqMid.frequency, lp, 'eqMidF', clampFin(track.eq.midFreq, 80, Math.min(14000, nyquistSafe), 1200), now, 0.02);
      setParamTargetIfChanged(nodes.eqMid.gain, lp, 'eqMidG', eqOff ? 0 : clampFin(track.eq.midGain, -18, 18, 0), now, 0.02);
      setParamTargetIfChanged(nodes.eqHigh.gain, lp, 'eqHigh', eqOff ? 0 : clampFin(track.eq.highGain, -18, 18, 0), now, 0.02);

      const fxSat = clampFin(track.fx?.saturation, 0, 1, 0);
      const vocalDrive = clampFin(track.vocal?.drive, 0, 1, 0);
      if (!colorOff && track.vocal && !hasDynamicDeEsser) {
        setParamTargetIfChanged(nodes.deEss.frequency, lp, 'deEssF', clampFin(track.vocal.deEssFreq, 2500, Math.min(12000, nyquistSafe), 6800), now, 0.02);
        setParamTargetIfChanged(nodes.deEss.gain, lp, 'deEssG', Math.max(-4.5, clampFin(track.vocal.deEssGain, -12, 0, 0)), now, 0.02);
      } else {
        setParamTargetIfChanged(nodes.deEss.gain, lp, 'deEssG', 0, now, 0.02);
      }

      const nextDrive = colorOff ? 0 : Math.min(1, vocalDrive + fxSat);
      setParamTargetIfChanged(nodes.driveDry.gain, lp, 'driveDry', 1 - nextDrive, now, 0.025);
      setParamTargetIfChanged(nodes.driveWet.gain, lp, 'driveWet', nextDrive, now, 0.025);

      const lofi = colorOff ? 0 : clampFin(track.fx?.lofiTone, 0, 1, 0);
      const lofiFreq = lofi <= 0.01 ? 20000 : Math.max(400, 14000 * Math.pow(0.09, lofi));
      setParamTargetIfChanged(nodes.lofiFilter.frequency, lp, 'lofiF', Math.min(nyquistSafe, lofiFreq), now, 0.025);

      const stereoAmount = spaceOff
        ? 0
        : Math.max(track.fx?.chorus ?? 0, (track.vocal?.doubler ?? 0) * 0.45);
      const needsChorus = stereoAmount > 0.005;
      if (needsChorus !== nodes.chorusConnected) {
        nodes.chorusConnected = needsChorus;
        try {
          if (needsChorus && this.ctx) {
            if (!nodes.chorusLfo) {
              const lfo = this.ctx.createOscillator();
              lfo.type = 'sine';
              lfo.frequency.value = 0.36;
              lfo.connect(nodes.chorusDepthL);
              lfo.connect(nodes.chorusDepthR);
              lfo.start();
              nodes.chorusLfo = lfo;
            }
            nodes.compTrim.connect(nodes.chorusHp);
          } else {
            nodes.compTrim.disconnect(nodes.chorusHp);
          }
        } catch {
          // ignore if already in desired state
        }
      }
      setParamTargetIfChanged(nodes.chorusWet.gain, lp, 'chorusWet', stereoAmount * 0.4, now, 0.025);

      if (!compOff && track.comp.enabled) {
        const compThr = clampFin(track.comp.threshold, -60, 0, -18);
        const compRat = clampFin(track.comp.ratio, 1, 20, 3);
        const compAtk = clampFin(track.comp.attack, 0.0005, 1, 0.012);
        const compRel = clampFin(track.comp.release, 0.01, 1, 0.16);
        setParamTargetIfChanged(nodes.comp.threshold, lp, 'compThr', compThr, now, 0.02);
        setParamTargetIfChanged(nodes.comp.ratio, lp, 'compRat', compRat, now, 0.02);
        setParamTargetIfChanged(nodes.comp.attack, lp, 'compAtk', compAtk, now, 0.02);
        setParamTargetIfChanged(nodes.comp.release, lp, 'compRel', compRel, now, 0.02);
        // Compensate Web Audio DynamicsCompressor's excess internal static auto-makeup so quiet noise doesn't surge
        const excessGainDb = Math.min(
          10,
          Math.max(0, -compThr - 6) * (1 - 1 / Math.max(1.05, compRat)) * 0.48
        );
        setParamTargetIfChanged(nodes.compTrim.gain, lp, 'compTrim', dbToGain(-excessGainDb), now, 0.025);
      } else {
        setParamTargetIfChanged(nodes.comp.threshold, lp, 'compThr', 0, now, 0.02);
        setParamTargetIfChanged(nodes.comp.ratio, lp, 'compRat', 1, now, 0.02);
        setParamTargetIfChanged(nodes.compTrim.gain, lp, 'compTrim', 1, now, 0.025);
      }

      setParamTargetIfChanged(nodes.pan.pan, lp, 'pan', clampFin(track.pan, -1, 1, 0), now, 0.02);
      const audible = anySolo ? track.solo : !track.muted;
      const gain = audible ? dbToGain(clampFin(track.volumeDb, -60, 12, 0)) : 0;
      setParamTargetIfChanged(nodes.fader.gain, lp, 'fader', gain, now, 0.015);
      const revSendVal = spaceOff ? 0 : clampFin(track.reverbSend, 0, 1, 0);
      const delSendVal = spaceOff ? 0 : clampFin(track.delaySend, 0, 1, 0);
      if (audible && revSendVal > 0.002) anyReverbSend = true;
      if (audible && delSendVal > 0.002) anyDelaySend = true;
      setParamTargetIfChanged(nodes.reverbSend.gain, lp, 'revSend', revSendVal, now, 0.02);
      setParamTargetIfChanged(nodes.delaySend.gain, lp, 'delSend', delSendVal, now, 0.02);

      // Sync modular 42-effect DSP insert chain + AutoPitch v2 vocal flavor
      const nextSig = computeFxChainSignature(
        track.fxChain,
        track.fxMix,
        activeAutoPitch,
        allOff
      );
      if (nextSig !== nodes.fxChainSig && this.ctx) {
        const ctxRef = this.ctx;
        const oldHandle = nodes.fxChainHandle;
        const hasChain = !allOff && ((track.fxChain?.some((s) => s.enabled)) || Boolean(activeAutoPitch));
        const isRunning = ctxRef.state === 'running';
        const disabledWorklets = this.getDisabledWorklets(ctxRef);
        const wantAutoPitchWorklet = Boolean(activeAutoPitch) && !disabledWorklets.has('autopitch');

        // Smooth 16ms crossfade to bypass BEFORE rewiring shared persistent AutoPitch node so switching presets NEVER clicks!
        if (
          isRunning &&
          oldHandle &&
          hasChain &&
          wantAutoPitchWorklet &&
          nodes.trackAutoPitch &&
          oldHandle.autoPitchNode === nodes.trackAutoPitch
        ) {
          nodes.fxChainSig = nextSig;
          smoothRampTo(nodes.fxChainBypassGain.gain, 1, now, 0.012);
          smoothRampTo(oldHandle.output.gain, 0, now, 0.012);
          if (nodes.pendingChainTimer !== null) {
            window.clearTimeout(nodes.pendingChainTimer);
          }
          nodes.pendingChainTimer = window.setTimeout(() => {
            nodes.pendingChainTimer = null;
            if (this.ctx !== ctxRef || this.trackNodes.get(track.id) !== nodes || !this.project) return;
            if (nodes.fxChainHandle) {
              this.retireFxChainHandle(nodes, nodes.fxChainHandle, true);
              nodes.fxChainHandle = null;
            }
            nodes.fxChainSig = '';
            this.syncProject(this.project);
          }, 16);
          continue;
        }

        if (nodes.pendingChainTimer !== null) {
          window.clearTimeout(nodes.pendingChainTimer);
          nodes.pendingChainTimer = null;
        }
        nodes.fxChainSig = nextSig;
        let oldRetired = false;

        if (hasChain) {
          // Create and keep ONE persistent AutoPitch worklet per track so switching presets never
          // pays cold AudioWorklet JIT spikes or destroys active pitch state.
          if (wantAutoPitchWorklet && !nodes.trackAutoPitch) {
            nodes.autoPitchWarm = false;
            const persistentAp = createTrackAutoPitchWorkletNodeSync(
              ctxRef,
              activeAutoPitch!.vocalKey,
              activeAutoPitch!.scaleMode as ScaleType,
              () => {
                if (this.ctx !== ctxRef || this.trackNodes.get(track.id) !== nodes) return;
                disabledWorklets.add('autopitch');
                const broken = nodes.trackAutoPitch;
                nodes.trackAutoPitch = null;
                nodes.autoPitchWarm = false;
                nodes.waitingForAutoPitchCrossfade = false;
                if (broken) {
                  broken.onprocessorerror = null;
                  broken.port.onmessage = null;
                  safeDisconnect(broken);
                }
                try {
                  nodes.fxChainBypassGain.gain.setValueAtTime(1, ctxRef.currentTime);
                } catch {
                  // ignore
                }
                nodes.fxChainSig = '';
                if (this.project) {
                  this.syncProject(this.project);
                }
              },
              () => {
                if (this.ctx !== ctxRef || this.trackNodes.get(track.id) !== nodes) return;
                nodes.autoPitchHeartbeatAt = performance.now();
                nodes.autoPitchWarm = true;
                if (nodes.waitingForAutoPitchCrossfade && nodes.fxChainHandle) {
                  nodes.waitingForAutoPitchCrossfade = false;
                  const tNow = ctxRef.currentTime;
                  smoothRampTo(nodes.fxChainHandle.output.gain, 1, tNow, 0.014);
                  smoothRampTo(nodes.fxChainBypassGain.gain, 0, tNow, 0.014);
                }
              }
            );
            nodes.trackAutoPitch = persistentAp;
          }

          if (oldHandle && wantAutoPitchWorklet && nodes.trackAutoPitch && oldHandle.autoPitchNode === nodes.trackAutoPitch) {
            this.retireFxChainHandle(nodes, oldHandle, true);
            oldRetired = true;
          }

          const built = buildFxDspChain(
            ctxRef,
            track.fxChain,
            track.fxMix ?? 1,
            activeAutoPitch,
            {
              disabledWorklets,
              preferNativeDeEsser: this.isMobileDevice,
              preferLiteReverb: this.isMobileDevice,
              existingAutoPitchNode: wantAutoPitchWorklet ? nodes.trackAutoPitch : null,
              onWorkletError: (kind) => {
                if (this.ctx !== ctxRef || this.trackNodes.get(track.id) !== nodes) return;
                disabledWorklets.add(kind);
                try {
                  nodes.fxChainBypassGain.gain.setValueAtTime(1, ctxRef.currentTime);
                } catch {
                  // ignore
                }
                nodes.fxChainSig = '';
                if (this.project) {
                  this.syncProject(this.project);
                }
              },
            }
          );
          if (isRunning) {
            nodes.fxChainIn.connect(built.input);
            built.output.connect(nodes.fxChainOut);
            if (built.autoPitchNode && !nodes.autoPitchWarm) {
              // Keep clean bypass audible until the AutoPitch worklet sends its first processed block!
              built.output.gain.setValueAtTime(0, now);
              nodes.fxChainBypassGain.gain.cancelScheduledValues(now);
              nodes.fxChainBypassGain.gain.setValueAtTime(1, now);
              nodes.waitingForAutoPitchCrossfade = true;
            } else {
              nodes.waitingForAutoPitchCrossfade = false;
              built.output.gain.setValueAtTime(0, now);
              smoothRampTo(built.output.gain, 1, now, 0.014);
              smoothRampTo(nodes.fxChainBypassGain.gain, 0, now, 0.014);
            }
          } else {
            nodes.waitingForAutoPitchCrossfade = false;
            built.output.gain.setValueAtTime(1, now);
            nodes.fxChainIn.connect(built.input);
            built.output.connect(nodes.fxChainOut);
            nodes.fxChainBypassGain.gain.cancelScheduledValues(now);
            nodes.fxChainBypassGain.gain.setValueAtTime(0, now);
          }
          nodes.fxChainHandle = built;
          nodes.activeChainInput = built.input;
          nodes.autoPitchAttachedAt = built.autoPitchNode ? performance.now() : 0;
          nodes.autoPitchHeartbeatAt = nodes.autoPitchAttachedAt;
        } else {
          // Deterministically crossfade back to clean zero-latency direct bypass
          nodes.waitingForAutoPitchCrossfade = false;
          if (isRunning) {
            smoothRampTo(nodes.fxChainBypassGain.gain, 1, now, 0.014);
          } else {
            nodes.fxChainBypassGain.gain.cancelScheduledValues(now);
            nodes.fxChainBypassGain.gain.setValueAtTime(1, now);
          }
          nodes.fxChainHandle = null;
          nodes.activeChainInput = null;
          nodes.autoPitchAttachedAt = 0;
          nodes.autoPitchHeartbeatAt = 0;
        }

        // Properly disconnect fxChainIn -> oldHandle.input and dispose all internal nodes after fade
        if (oldHandle && !oldRetired) {
          this.retireFxChainHandle(nodes, oldHandle, !isRunning);
        }
      }
      updateBuiltFxChainMix(nodes.fxChainHandle, track.fxMix ?? 1, now);
      updateBuiltFxChainAutoPitch(
        nodes.fxChainHandle,
        activeAutoPitch,
        project.rootKey,
        project.scale,
        now
      );
    }

    // Disconnect shared master reverb Convolver & stereo delay when zero tracks send to them (0 idle FFT CPU!)
    if (this.reverbReturn && this.masterBusIn && anyReverbSend !== this.reverbBusConnected) {
      try {
        if (anyReverbSend) {
          this.reverbReturn.connect(this.masterBusIn);
        } else {
          this.reverbReturn.disconnect(this.masterBusIn);
        }
        this.reverbBusConnected = anyReverbSend;
      } catch {
        // ignore if context closed
      }
    }
    if (this.delayReturn && this.masterBusIn && anyDelaySend !== this.delayBusConnected) {
      try {
        if (anyDelaySend) {
          this.delayReturn.connect(this.masterBusIn);
        } else {
          this.delayReturn.disconnect(this.masterBusIn);
        }
        this.delayBusConnected = anyDelaySend;
      } catch {
        // ignore if context closed
      }
    }

    this.applyMasterSettings(project.master, project.bpm);
    this.syncLiveWorkletParams();
  }

  private syncLiveWorkletParams(): void {
    if (!this.micWorklet || !this.ctx || !this.project) return;
    const now = this.ctx.currentTime;

    const targetTrack =
      (this.micTargetTrackId
        ? this.project.tracks.find((t) => t.id === this.micTargetTrackId)
        : undefined) ??
      this.project.tracks.find((t) => t.type === 'vocal');

    const ap = targetTrack?.vocal?.autoPitch;
    const activeKey: RootKey = ap?.vocalKey ?? this.project.rootKey;
    const activeScale: ScaleType = ap?.scaleMode ?? this.project.scale;
    updateWorkletScale(this.micWorklet, activeKey, activeScale);

    const targetTrackNodes = targetTrack ? this.trackNodes.get(targetTrack.id) : undefined;
    const allOff = Boolean(targetTrack?.fxAllBypassed);
    const gateOff = allOff || Boolean(targetTrack?.fxBypass?.gate);
    // Avoid double-gating and double-pitch-correcting when the destination track already has its own AudioWorklets
    const trackHasGate = Boolean(targetTrackNodes?.trackGate);
    const trackHasAutoPitch = Boolean(targetTrackNodes?.fxChainHandle?.autoPitchNode);
    const gateEnabled = !trackHasGate && !gateOff && Boolean(targetTrack?.gate?.enabled);
    const pitchEnabled =
      !allOff &&
      !trackHasAutoPitch &&
      this.liveAutoPitchEnabled &&
      Boolean(targetTrack?.vocal?.pitchCorrectEnabled);

    const retuneSpeed = ap ? ap.retuneSpeed : (targetTrack?.vocal?.retuneSpeed ?? 0.45);
    const effectiveMix = ap
      ? Math.max(0, Math.min(1, ap.wetDry * ap.strength))
      : (targetTrack?.vocal?.pitchMix ?? 0.7);

    const params = this.micWorklet.parameters;
    const mp = this.lastMicParams;
    setParamValueIfChanged(params.get('gateEnabled'), mp, 'gateOn', gateEnabled ? 1 : 0, now);
    setParamTargetIfChanged(params.get('gateThresholdDb'), mp, 'gateThr', targetTrack?.gate?.thresholdDb ?? -52, now, 0.02);
    setParamTargetIfChanged(params.get('gateReleaseMs'), mp, 'gateRel', targetTrack?.gate?.releaseMs ?? 220, now, 0.02);
    setParamValueIfChanged(params.get('pitchEnabled'), mp, 'pitchOn', pitchEnabled ? 1 : 0, now);
    setParamTargetIfChanged(params.get('retuneSpeed'), mp, 'retune', retuneSpeed, now, 0.02);
    setParamTargetIfChanged(params.get('pitchMix'), mp, 'pitchMix', effectiveMix, now, 0.02);
  }

  private applyMasterSettings(master: MasterSettings, bpm: number): void {
    if (!this.ctx || this.ctx.state === 'closed' || !this.masterBusIn || !this.masterEqLow || !this.masterEqMid || !this.masterEqHigh || !this.masterComp || !this.masterWarmth || !this.masterMakeup || !this.masterLimiter || !this.masterOut) {
      return;
    }
    const clampFin = (v: number | undefined, lo: number, hi: number, fb: number) =>
      typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : fb;
    const now = this.ctx.currentTime;
    const mp = this.lastMasterParams;
    const bypassed = Boolean(master.bypassMasterFx);
    const intensity = bypassed ? 0 : clampFin(master.intensity, 0, 1, 1);

    // On mobile phones, keep ALL mastering profiles on the bulletproof native single-band master bus
    // (avoiding dynamic live connect/disconnect of the 8-biquad + 3-compressor multiband subtree that
    // causes stalling/complete mute on mobile WebKit/Chromium). Offline 24-bit WAV export still runs full LR4 3-band.
    let useMb = !bypassed && !this.isMobileDevice && Boolean(master.multibandEnabled);

    const inGainDb = clampFin(master.inputGainDb, -18, 12, 0);
    const eqLowDb = clampFin(master.eqLowGain, -12, 12, 0);
    const eqMidHz = clampFin(master.eqMidFreq, 80, Math.min(14000, this.ctx.sampleRate * 0.44), 1200);
    const eqMidDb = clampFin(master.eqMidGain, -12, 12, 0);
    const eqHighDb = clampFin(master.eqHighGain, -12, 12, 0);
    const compThr = clampFin(master.compThreshold, -48, 0, -14);
    const safeCompRatio = clampFin(master.compRatio, 1, 16, 2);
    const compAtkSec = clampFin(master.compAttack, 0.5, 500, 22) / 1000;
    const compRelSec = clampFin(master.compRelease, 10, 1000, 160) / 1000;
    const warmthVal = clampFin(master.warmth, 0, 1, 0.12);
    const makeupDb = clampFin(master.makeupGain, -18, 18, 0);
    const ceilDb = clampFin(master.limiterCeiling, -12, -0.05, -1.0);
    const volDb = clampFin(master.volumeDb, -60, 6, 0);
    const widthVal = clampFin(master.stereoWidth, 0, 1.8, 1.0);

    setParamTargetIfChanged(this.masterBusIn.gain, mp, 'inGain', bypassed ? 1 : dbToGain(inGainDb), now, 0.025);

    setParamTargetIfChanged(this.masterEqLow.gain, mp, 'eqLow', bypassed ? 0 : eqLowDb * intensity, now, 0.025);
    setParamTargetIfChanged(this.masterEqMid.frequency, mp, 'eqMidF', eqMidHz, now, 0.025);
    setParamTargetIfChanged(this.masterEqMid.gain, mp, 'eqMidG', bypassed ? 0 : eqMidDb * intensity, now, 0.025);
    setParamTargetIfChanged(this.masterEqHigh.gain, mp, 'eqHigh', bypassed ? 0 : eqHighDb * intensity, now, 0.025);

    const effRatio = 1 + (safeCompRatio - 1) * intensity;
    setParamTargetIfChanged(this.masterComp.threshold, mp, 'compThr', bypassed ? 0 : compThr, now, 0.025);
    setParamTargetIfChanged(this.masterComp.ratio, mp, 'compRat', bypassed ? 1 : effRatio, now, 0.025);
    setParamTargetIfChanged(this.masterComp.attack, mp, 'compAtk', compAtkSec, now, 0.025);
    setParamTargetIfChanged(this.masterComp.release, mp, 'compRel', compRelSec, now, 0.025);

    // Only flip masterMbConnected AFTER connect/disconnect succeeds; if connect throws, stay on single-band so audio never mutes!
    if (this.masterMbInput && useMb !== this.masterMbConnected) {
      try {
        if (useMb) {
          this.masterEqHigh.connect(this.masterMbInput);
          this.masterMbConnected = true;
        } else {
          this.masterEqHigh.disconnect(this.masterMbInput);
          this.masterMbConnected = false;
        }
      } catch {
        if (useMb) {
          useMb = false;
          this.masterMbConnected = false;
        }
      }
    }
    if (useMb && !this.masterMbConnected) {
      useMb = false;
    }

    setParamTargetIfChanged(this.masterCompBypassGain?.gain, mp, 'compByp', useMb ? 0 : 1, now, 0.025);
    setParamTargetIfChanged(this.masterMbEnableGain?.gain, mp, 'mbEn', useMb ? 1 : 0, now, 0.025);
    if (useMb && this.masterMbLowComp && this.masterMbMidComp && this.masterMbHighComp) {
      setParamTargetIfChanged(this.masterMbLowComp.threshold, mp, 'mbLThr', Math.max(-48, compThr - 2), now, 0.025);
      setParamTargetIfChanged(this.masterMbLowComp.ratio, mp, 'mbLRat', Math.min(20, Math.max(1.2, 1 + (safeCompRatio + 0.8 - 1) * intensity)), now, 0.025);
      setParamTargetIfChanged(this.masterMbMidComp.threshold, mp, 'mbMThr', compThr, now, 0.025);
      setParamTargetIfChanged(this.masterMbMidComp.ratio, mp, 'mbMRat', Math.min(20, Math.max(1.1, effRatio)), now, 0.025);
      setParamTargetIfChanged(this.masterMbHighComp.threshold, mp, 'mbHThr', Math.max(-48, compThr - 1), now, 0.025);
      setParamTargetIfChanged(this.masterMbHighComp.ratio, mp, 'mbHRat', Math.min(20, Math.max(1.2, 1 + (safeCompRatio + 0.4 - 1) * intensity)), now, 0.025);
    }

    const compAutoTrimDb = bypassed ? 0 : computeMasterCompAutoMakeupDb(compThr, effRatio);
    setParamTargetIfChanged(this.masterCompTrim?.gain, mp, 'compTrim', dbToGain(-compAutoTrimDb), now, 0.03);

    const nextWarmth = bypassed ? 0 : warmthVal * intensity;
    setParamTargetIfChanged(this.masterWarmthDry?.gain, mp, 'warmthDry', 1 - nextWarmth, now, 0.03);
    setParamTargetIfChanged(this.masterWarmthWet?.gain, mp, 'warmthWet', nextWarmth, now, 0.03);

    const mobileSafeCeil = this.isMobileDevice ? Math.min(-1.0, ceilDb) : Math.min(-0.3, ceilDb);
    setParamTargetIfChanged(this.masterMakeup.gain, mp, 'makeup', bypassed ? 1 : dbToGain(makeupDb * intensity), now, 0.045);
    setParamTargetIfChanged(this.masterLimiter.threshold, mp, 'limThr', bypassed ? -0.5 : mobileSafeCeil, now, 0.045);

    if (this.masterDspWorklet) {
      const p = this.masterDspWorklet.parameters;
      const effWidth = 1.0 + (widthVal - 1.0) * intensity;
      setParamTargetIfChanged(p.get('stereoWidth'), mp, 'msWidth', bypassed ? 1.0 : Math.max(0, Math.min(1.8, effWidth)), now, 0.04);
      setParamValueIfChanged(p.get('subMono'), mp, 'subMono', !bypassed && master.subMonoEnabled !== false ? 1 : 0, now);
      setParamTargetIfChanged(p.get('ceilingDb'), mp, 'ceilDb', bypassed ? -0.2 : ceilDb, now, 0.025);
      setParamValueIfChanged(p.get('limiterBypass'), mp, 'limByp', bypassed ? 1 : 0, now);
    }

    setParamTargetIfChanged(this.masterOut.gain, mp, 'mOut', dbToGain(volDb), now, 0.035);

    if (this.delayNode && this.delayNodeR && this.delayFeedback && this.delayFeedbackR && this.delayCrossLtoR && this.delayCrossRtoL && this.delayPanL && this.delayPanR) {
      const delaySec = Math.max(0.05, Math.min(1.9, beatsToSeconds(master.delayTimeBeats, bpm)));
      const clampedFb = Math.max(0, Math.min(0.85, master.delayFeedback));
      const pingPong = master.delayPingPong !== false;
      setParamTargetIfChanged(this.delayNode.delayTime, mp, 'delT', delaySec, now, 0.04);
      setParamTargetIfChanged(this.delayNodeR.delayTime, mp, 'delTR', delaySec, now, 0.04);
      setParamTargetIfChanged(this.delayFeedback.gain, mp, 'delFb', pingPong ? 0 : clampedFb, now, 0.03);
      setParamTargetIfChanged(this.delayFeedbackR.gain, mp, 'delFbR', 0, now, 0.03);
      setParamTargetIfChanged(this.delayCrossLtoR.gain, mp, 'delXLR', pingPong ? clampedFb : 0, now, 0.03);
      setParamTargetIfChanged(this.delayCrossRtoL.gain, mp, 'delXRL', pingPong ? clampedFb : 0, now, 0.03);
      setParamTargetIfChanged(this.delayPanL.pan, mp, 'delPanL', pingPong ? -0.72 : 0, now, 0.03);
      setParamTargetIfChanged(this.delayPanR.pan, mp, 'delPanR', pingPong ? 0.72 : 0, now, 0.03);
    }

    const desiredSpace: ReverbSpaceId = master.reverbSpace ?? 'plate';
    const rawRevDecay = clampFin(master.reverbDecay, 0.25, 4.5, 1.9);
    const targetRevDecay = this.isMobileDevice ? Math.min(1.2, rawRevDecay) : rawRevDecay;
    if (
      this.reverbConvolver &&
      (Math.abs(this.currentReverbDecay - targetRevDecay) > 0.15 ||
        this.currentReverbSpace !== desiredSpace)
    ) {
      this.currentReverbDecay = targetRevDecay;
      this.currentReverbSpace = desiredSpace;
      this.reverbConvolver.buffer = createStudioReverbIR(this.ctx, targetRevDecay, desiredSpace);
    }
  }

  public setAssetBuffer(assetId: string, buffer: AudioBuffer): void {
    this.assetBuffers.set(assetId, buffer);
  }

  public getAssetBuffer(assetId: string): AudioBuffer | undefined {
    return this.assetBuffers.get(assetId);
  }

  public getAllAssetBuffers(): Map<string, AudioBuffer> {
    return this.assetBuffers;
  }

  public async ensureProjectAssetsLoaded(project: Project): Promise<void> {
    const missingIds = new Set<string>();
    for (const track of project.tracks) {
      for (const clip of track.clips) {
        const aid = clip.audio?.assetId;
        if (aid && !this.assetBuffers.has(aid)) {
          missingIds.add(aid);
        }
        const origId = clip.audio?.originalAssetId;
        if (origId && !this.assetBuffers.has(origId)) {
          missingIds.add(origId);
        }
      }
    }
    if (missingIds.size === 0) return;

    await Promise.all(
      Array.from(missingIds).map(async (assetId) => {
        try {
          const asset = await getAsset(assetId);
          if (asset?.blob) {
            const buffer = await this.decodeBlob(asset.blob);
            this.assetBuffers.set(assetId, buffer);
          }
        } catch {
          // Ignore single corrupted/missing asset gracefully
        }
      })
    );
  }

  public async decodeBlob(blob: Blob): Promise<AudioBuffer> {
    const ctx = await this.ensureContext();
    const arrayBuffer = await blob.arrayBuffer();
    return ctx.decodeAudioData(arrayBuffer.slice(0));
  }

  public onBeatChange(listener: (beat: number) => void): () => void {
    this.beatListeners.add(listener);
    return () => this.beatListeners.delete(listener);
  }

  public getCurrentBeat(): number {
    if (this.isPlaying && this.ctx && this.project) {
      const elapsedSec = Math.max(0, this.ctx.currentTime - this.lastTickContextTime);
      const liveBeat = this.currentBeat + secondsToBeats(elapsedSec, this.project.bpm);
      if (!this.isRecording && this.project.loopEnabled) {
        const span = Math.max(1, this.project.loopEndBeat - this.project.loopStartBeat);
        if (liveBeat >= this.project.loopEndBeat) {
          return this.project.loopStartBeat + ((liveBeat - this.project.loopEndBeat) % span);
        }
      }
      return liveBeat;
    }
    return this.currentBeat;
  }

  public getIsPlaying(): boolean {
    return this.isPlaying;
  }

  public seekToBeat(beat: number): void {
    this.currentBeat = Math.max(0, beat);
    this.lastScheduledBeat = this.currentBeat - 0.001;
    this.needsInsideResync = true;
    this.stopScheduledAudioSources();
    if (this.ctx) {
      this.lastTickContextTime = this.ctx.currentTime;
    }
    this.beatListeners.forEach((fn) => fn(this.currentBeat));
  }

  private stopScheduledAudioSources(): void {
    this.scheduledAudioSources.forEach((src) => {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // already stopped
      }
    });
    this.scheduledAudioSources.clear();
  }

  public async play(fromBeat?: number): Promise<void> {
    const ctx = await this.ensureContext();
    if (!this.project) return;
    if (typeof fromBeat === 'number') {
      this.currentBeat = Math.max(0, fromBeat);
    } else if (!this.isRecording) {
      const contentEnd = computeEffectiveTotalBeats(this.project);
      const useLoop =
        this.project.loopEnabled && this.project.loopEndBeat > this.project.loopStartBeat;
      if (!useLoop && this.currentBeat >= contentEnd - 0.01) {
        this.currentBeat = 0;
      }
    }
    this.isPlaying = true;
    this.needsInsideResync = true;
    this.lastScheduledBeat = this.currentBeat - 0.001;
    this.lastTickContextTime = ctx.currentTime;
    const playStartPerf = performance.now();
    this.lastMasterHeartbeatAt = playStartPerf;
    for (const nodes of this.trackNodes.values()) {
      if (nodes.autoPitchAttachedAt > 0) {
        nodes.autoPitchHeartbeatAt = playStartPerf;
      }
    }

    if (this.schedulerTimer !== null) {
      window.clearInterval(this.schedulerTimer);
    }
    this.runSchedulerTick();
    this.schedulerTimer = window.setInterval(() => this.runSchedulerTick(), 25);
    if (this.refBuffer) {
      this.startReferenceSource();
    }
  }

  public pause(): void {
    if (this.isPlaying && this.ctx && this.project) {
      const elapsedSec = Math.max(0, this.ctx.currentTime - this.lastTickContextTime);
      this.currentBeat += secondsToBeats(elapsedSec, this.project.bpm);
      this.lastTickContextTime = this.ctx.currentTime;
    }
    this.isPlaying = false;
    if (this.schedulerTimer !== null) {
      window.clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
    this.stopScheduledAudioSources();
    this.stopReferenceSource();
    this.beatListeners.forEach((fn) => fn(this.currentBeat));
  }

  public stop(): void {
    this.pause();
    this.seekToBeat(0);
  }

  private runSchedulerTick(): void {
    if (!this.isPlaying || !this.ctx || !this.project) return;
    const ctx = this.ctx;
    const project = this.project;
    const now = ctx.currentTime;
    const elapsedSec = Math.max(0, now - this.lastTickContextTime);
    this.lastTickContextTime = now;

    const deltaBeats = secondsToBeats(elapsedSec, project.bpm);
    this.currentBeat += deltaBeats;

    // Watchdog: if masterDspWorklet silently stalls on desktop without firing onprocessorerror,
    // immediately restore the native C++ masterLimiter so playback cannot stay muted.
    const nowPerf = performance.now();
    const lastMasterAlive = Math.max(this.lastMasterHeartbeatAt, this.masterDspAttachedAt);
    if (
      this.masterDspWorklet &&
      ctx.state === 'running' &&
      lastMasterAlive > 0 &&
      nowPerf - lastMasterAlive > 1500
    ) {
      this.fallbackToMasterLimiter(ctx);
    }

    // Watchdog: if any track AutoPitch AudioWorklet stops sending heartbeats during playback,
    // bypass autopitch on this context and rebuild that track cleanly so vocals never stay muted.
    if (ctx.state === 'running') {
      const disabled = this.getDisabledWorklets(ctx);
      if (!disabled.has('autopitch')) {
        for (const nodes of this.trackNodes.values()) {
          if (!nodes.fxChainHandle?.autoPitchNode || nodes.autoPitchAttachedAt <= 0) continue;
          const lastApAlive = Math.max(nodes.autoPitchHeartbeatAt, nodes.autoPitchAttachedAt);
          if (nowPerf - lastApAlive > 1800) {
            disabled.add('autopitch');
            try {
              nodes.fxChainBypassGain.gain.setValueAtTime(1, now);
            } catch {
              // ignore
            }
            nodes.fxChainSig = '';
            this.syncProject(project);
            break;
          }
        }
      }
    }

    const contentEndBeats = computeEffectiveTotalBeats(project);
    const useLoop = !this.isRecording && project.loopEnabled && project.loopEndBeat > project.loopStartBeat;
    const loopStart = useLoop ? project.loopStartBeat : 0;
    const loopEnd = useLoop ? project.loopEndBeat : contentEndBeats;

    if (!this.isRecording && this.currentBeat >= loopEnd) {
      if (useLoop) {
        this.currentBeat =
          loopStart + ((this.currentBeat - loopEnd) % Math.max(1, loopEnd - loopStart));
        this.lastScheduledBeat = this.currentBeat - 0.001;
        this.needsInsideResync = true;
        this.stopScheduledAudioSources();
      } else {
        // Keep expanding slightly past end if playback hasn't been stopped, or stop cleanly at end
        this.currentBeat = loopEnd;
        this.pause();
        return;
      }
    }

    const lookaheadSec = this.isMobileDevice ? 0.24 : 0.14;
    const lookaheadBeats = secondsToBeats(lookaheadSec, project.bpm);
    const windowStart = this.lastScheduledBeat;
    const windowEnd = this.isRecording
      ? this.currentBeat + lookaheadBeats
      : Math.min(this.currentBeat + lookaheadBeats, loopEnd);

    if (windowEnd > windowStart || this.needsInsideResync) {
      this.scheduleWindow(project, windowStart, Math.max(windowEnd, this.currentBeat + 0.05), now);
      this.lastScheduledBeat = Math.max(this.lastScheduledBeat, windowEnd);
      this.needsInsideResync = false;
    }

    this.beatListeners.forEach((fn) => fn(this.currentBeat));
  }

  private scheduleWindow(project: Project, startBeat: number, endBeat: number, nowCtxTime: number): void {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const bpm = project.bpm;
    const beatsPerBar = getBeatsPerBar(project.timeSignature);

    const toCtxTime = (beat: number) => nowCtxTime + Math.max(0, beatsToSeconds(beat - this.currentBeat, bpm));

    // Metronome
    if (project.metronomeEnabled && this.masterOut) {
      const firstBeat = Math.ceil(startBeat);
      for (let b = firstBeat; b < endBeat; b++) {
        if (b >= startBeat && b <= endBeat) {
          triggerMetronomeClick(ctx, this.masterOut, toCtxTime(b), b % beatsPerBar === 0);
        }
      }
    }

    const anySolo = project.tracks.some((t) => t.solo);
    for (const track of project.tracks) {
      const nodes = this.getOrCreateTrackNodes(track);
      if (!nodes) continue;

      // Apply live track volume & pan automation at current beat
      const audible = anySolo ? track.solo : !track.muted;
      if (audible && track.automation?.volume?.length) {
        const autoDb = evaluateAutomation(track.automation.volume, this.currentBeat, track.volumeDb);
        nodes.fader.gain.setTargetAtTime(dbToGain(autoDb), nowCtxTime, 0.02);
        delete nodes.lastParams['fader'];
      }
      if (track.automation?.pan?.length) {
        const autoPan = evaluateAutomation(track.automation.pan, this.currentBeat, track.pan);
        nodes.pan.pan.setTargetAtTime(autoPan, nowCtxTime, 0.02);
        delete nodes.lastParams['pan'];
      }

      for (const clip of track.clips) {
        const clipStart = clip.startBeat;
        const clipEnd = clip.startBeat + clip.durationBeats;
        if (clipEnd <= startBeat || clipStart >= endBeat) continue;

        if (clip.type === 'drum' && clip.drum) {
          this.scheduleDrumClip(ctx, nodes.input, clip, startBeat, endBeat, bpm, toCtxTime);
        } else if (clip.type === 'midi' && clip.midi && track.synth) {
          this.scheduleMidiClip(ctx, nodes.input, clip, track.synth, startBeat, endBeat, bpm, toCtxTime);
        } else if (clip.type === 'audio' && clip.audio) {
          this.scheduleAudioClip(ctx, nodes.input, clip, startBeat, endBeat, bpm, toCtxTime);
        }
      }
    }
  }

  private scheduleDrumClip(
    ctx: AudioContext,
    dest: AudioNode,
    clip: Clip,
    windowStart: number,
    windowEnd: number,
    _bpm: number,
    toCtxTime: (b: number) => number
  ): void {
    const drum = clip.drum!;
    const stepCount = drum.stepCount;
    const stepLenBeats = 0.25; // 16th notes
    const patternLenBeats = stepCount * stepLenBeats;

    const relStart = Math.max(0, windowStart - clip.startBeat);
    const relEnd = Math.min(clip.durationBeats, windowEnd - clip.startBeat);
    if (relEnd <= relStart) return;

    const firstLoop = Math.floor(relStart / patternLenBeats);
    const lastLoop = Math.floor(relEnd / patternLenBeats);

    for (let loopIdx = firstLoop; loopIdx <= lastLoop; loopIdx++) {
      for (let step = 0; step < stepCount; step++) {
        const swingOffset = step % 2 === 1 ? drum.swing * 0.22 : 0;
        const localBeat = loopIdx * patternLenBeats + step * stepLenBeats + swingOffset;
        const absBeat = clip.startBeat + localBeat;
        if (absBeat <= windowStart || absBeat > windowEnd || localBeat >= clip.durationBeats) continue;

        const when = toCtxTime(absBeat);
        drum.rows.forEach((row, rowIdx) => {
          if (row.muted) return;
          const cell = row.steps[step];
          if (cell?.active) {
            triggerDrumHit(ctx, dest, drum.kitId, rowIdx, when, cell.velocity, row.pitch, row.gain);
            // Trigger rhythmic sidechain ducking on all tracks subscribed to kick ducking
            if (rowIdx === 0 && this.project) {
              this.triggerSidechainDuck(when, cell.velocity);
            }
          }
        });
      }
    }
  }

  private triggerSidechainDuck(when: number, velocity: number): void {
    if (!this.project || !this.ctx) return;
    const safeWhen = Math.max(this.ctx.currentTime, when);
    for (const track of this.project.tracks) {
      if (!track.sidechain?.enabled || track.sidechain.amount <= 0.01) continue;
      const nodes = this.trackNodes.get(track.id);
      if (!nodes) continue;
      const duckGain = Math.max(0.06, 1 - Math.min(0.92, track.sidechain.amount * velocity * 0.88));
      const relSec = Math.max(0.05, (track.sidechain.releaseMs || 180) / 1000);
      const param = nodes.sidechainGain.gain;
      try {
        const cancellable = param as AudioParam & { cancelAndHoldAtTime?: (t: number) => AudioParam };
        if (typeof cancellable.cancelAndHoldAtTime === 'function') {
          cancellable.cancelAndHoldAtTime(safeWhen);
        } else {
          param.cancelScheduledValues(safeWhen);
          param.setValueAtTime(Math.max(0.06, Math.min(1, param.value)), safeWhen);
        }
        param.linearRampToValueAtTime(duckGain, safeWhen + 0.008);
        param.exponentialRampToValueAtTime(1.0, safeWhen + 0.008 + relSec);
      } catch {
        // ignore overlapping automation errors
      }
    }
  }

  private scheduleMidiClip(
    ctx: AudioContext,
    dest: AudioNode,
    clip: Clip,
    synth: SynthSettings,
    windowStart: number,
    windowEnd: number,
    bpm: number,
    toCtxTime: (b: number) => number
  ): void {
    for (const note of clip.midi!.notes) {
      const absStart = clip.startBeat + note.startBeat;
      if (absStart > windowStart && absStart <= windowEnd && note.startBeat < clip.durationBeats) {
        const durBeats = Math.min(note.durationBeats, clip.durationBeats - note.startBeat);
        triggerSynthNote(
          ctx,
          dest,
          note.pitch,
          synth,
          toCtxTime(absStart),
          beatsToSeconds(durBeats, bpm),
          note.velocity
        );
      }
    }
  }

  private scheduleAudioClip(
    ctx: AudioContext,
    dest: AudioNode,
    clip: Clip,
    windowStart: number,
    windowEnd: number,
    bpm: number,
    toCtxTime: (b: number) => number
  ): void {
    const audio = clip.audio!;
    const buffer = this.assetBuffers.get(audio.assetId);
    if (!buffer) return;

    const absStart = clip.startBeat;
    // Start clip either when window crosses clipStart OR when seeking/resuming inside clip
    const isEntering = absStart > windowStart && absStart <= windowEnd;
    const isInsideOnFirstTick =
      this.needsInsideResync &&
      this.currentBeat >= absStart &&
      this.currentBeat < absStart + clip.durationBeats;

    if (!isEntering && !isInsideOnFirstTick) return;

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const rate = audio.playbackRate || 1;
    src.playbackRate.value = rate;
    if (audio.pitchSemitones) {
      src.detune.value = audio.pitchSemitones * 100;
    }

    const playFromBeat = isInsideOnFirstTick ? this.currentBeat : absStart;
    const offsetBeats = Math.max(0, audio.offsetBeats + (playFromBeat - absStart));
    const offsetSec = beatsToSeconds(offsetBeats, bpm) * rate;
    const remainingBeats = clip.durationBeats - (playFromBeat - absStart);
    const bufferDurSec = Math.max(
      0.02,
      Math.min(buffer.duration - offsetSec, beatsToSeconds(remainingBeats, bpm) * rate)
    );
    const durSec = bufferDurSec / rate;

    if (offsetSec >= buffer.duration || bufferDurSec <= 0.01) return;

    const clipGain = ctx.createGain();
    const targetGain = audio.gain ?? 1;
    const startTime = toCtxTime(playFromBeat);
    const fadeInSec = Math.min(durSec * 0.45, beatsToSeconds(audio.fadeIn || 0, bpm));
    const fadeOutSec = Math.min(durSec * 0.45, beatsToSeconds(audio.fadeOut || 0, bpm));

    const effFadeIn = isInsideOnFirstTick ? 0.006 : Math.max(0.006, fadeInSec);
    const effFadeOut = Math.max(0.006, fadeOutSec);

    clipGain.gain.setValueAtTime(0.0001, startTime);
    clipGain.gain.linearRampToValueAtTime(targetGain, startTime + effFadeIn);

    const fadeOutStart = startTime + Math.max(effFadeIn, durSec - effFadeOut);
    clipGain.gain.setValueAtTime(targetGain, fadeOutStart);
    clipGain.gain.linearRampToValueAtTime(0.0001, startTime + durSec);

    src.connect(clipGain).connect(dest);
    try {
      src.start(startTime, offsetSec, durSec);
      this.scheduledAudioSources.add(src);
    } catch {
      safeDisconnect(src);
      safeDisconnect(clipGain);
      return;
    }
    src.onended = () => {
      this.scheduledAudioSources.delete(src);
      safeDisconnect(src);
      safeDisconnect(clipGain);
    };
  }

  // Live auditioning
  public async auditionSynthNote(midiNote: number, settings: SynthSettings, velocity = 0.8, durationSec = 0.55): Promise<void> {
    const ctx = await this.ensureContext();
    if (!this.masterBusIn) return;
    triggerSynthNote(ctx, this.masterBusIn, midiNote, settings, ctx.currentTime, durationSec, velocity);
  }

  public async liveNoteOn(key: string, midiNote: number, settings: SynthSettings, velocity = 0.82): Promise<void> {
    const ctx = await this.ensureContext();
    if (!this.masterBusIn) return;
    this.liveNoteOff(key);

    const freq = 440 * Math.pow(2, (midiNote - 69) / 12);
    const now = ctx.currentTime;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(settings.cutoff, now);
    filter.Q.setValueAtTime(settings.resonance, now);

    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0.0001, now);
    amp.gain.linearRampToValueAtTime(velocity * 0.25, now + Math.max(0.005, settings.attack));

    const osc1 = ctx.createOscillator();
    osc1.type = settings.waveform;
    osc1.frequency.setValueAtTime(freq, now);
    osc1.detune.setValueAtTime(-settings.detune * 0.5, now);

    const osc2 = ctx.createOscillator();
    osc2.type = settings.waveform === 'sine' ? 'triangle' : settings.waveform;
    osc2.frequency.setValueAtTime(freq, now);
    osc2.detune.setValueAtTime(settings.detune * 0.5, now);

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(amp).connect(this.masterBusIn);
    osc1.start(now);
    osc2.start(now);

    let stopped = false;
    osc1.onended = () => {
      safeDisconnect(osc1);
      safeDisconnect(osc2);
      safeDisconnect(filter);
      safeDisconnect(amp);
    };

    this.liveVoices.set(key, {
      stop: () => {
        if (stopped) return;
        stopped = true;
        const t = ctx.currentTime;
        const rel = Math.max(0.04, settings.release);
        amp.gain.cancelScheduledValues(t);
        amp.gain.setTargetAtTime(0.0001, t, rel * 0.35);
        try {
          osc1.stop(t + rel + 0.05);
          osc2.stop(t + rel + 0.05);
        } catch {
          safeDisconnect(osc1);
          safeDisconnect(osc2);
          safeDisconnect(filter);
          safeDisconnect(amp);
        }
      },
    });
  }

  public liveNoteOff(key: string): void {
    const voice = this.liveVoices.get(key);
    if (voice) {
      voice.stop();
      this.liveVoices.delete(key);
    }
  }

  public async auditionDrumHit(kitId: DrumKitId, rowIndex: number, velocity = 0.88, pitch = 0): Promise<void> {
    const ctx = await this.ensureContext();
    if (!this.masterBusIn) return;
    triggerDrumHit(ctx, this.masterBusIn, kitId, rowIndex, ctx.currentTime, velocity, pitch, 1.0);
  }

  public async previewChord(midiNotes: number[], settings: SynthSettings): Promise<void> {
    const ctx = await this.ensureContext();
    if (!this.masterBusIn) return;
    const now = ctx.currentTime;
    midiNotes.forEach((n, idx) => {
      triggerSynthNote(ctx, this.masterBusIn!, n, settings, now + idx * 0.03, 1.3, 0.65);
    });
  }

  public async previewBuffer(buffer: AudioBuffer): Promise<void> {
    const ctx = await this.ensureContext();
    if (!this.masterOut) return;
    this.stopPreview();
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const g = ctx.createGain();
    g.gain.value = 0.8;
    src.connect(g).connect(this.masterOut);
    src.start(0);
    this.previewSource = src;
    src.onended = () => {
      if (this.previewSource === src) this.previewSource = null;
      g.disconnect();
    };
  }

  public stopPreview(): void {
    if (this.previewSource) {
      try {
        this.previewSource.stop();
        this.previewSource.disconnect();
      } catch {
        // ignore
      }
      this.previewSource = null;
    }
  }

  // Microphone input + Recording + Live Vocal Tuner
  public async enableMicrophone(targetTrackId?: string, deviceId?: string): Promise<void> {
    const ctx = await this.ensureContext();
    const desiredId = typeof deviceId === 'string' ? deviceId : this.selectedInputDeviceId;
    if (deviceId !== undefined && deviceId !== this.selectedInputDeviceId && this.micStream) {
      this.disableMicrophone();
    }
    this.selectedInputDeviceId = desiredId;

    if (this.micStream) {
      if (targetTrackId) this.routeMicrophoneToTrack(targetTrackId);
      return;
    }

    const isEchoCancel = this.micProfile === 'clean_voice';
    const isNoiseSuppress =
      this.micProfile === 'clean_voice' || this.micProfile === 'headphones_clean';
    const isAutoGain = this.micProfile === 'clean_voice';
    const audioConstraints: MediaTrackConstraints = {
      channelCount: { ideal: 1 },
      sampleRate: { ideal: ctx.sampleRate },
      echoCancellation: isEchoCancel,
      noiseSuppression: isNoiseSuppress,
      autoGainControl: isAutoGain,
      ...(desiredId ? { deviceId: { exact: desiredId } } : {}),
    };

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints });
    } catch {
      // Fallback for older devices/browsers that reject strict ideal/exact constraints
      stream = await navigator.mediaDevices.getUserMedia({
        audio: desiredId ? { deviceId: { exact: desiredId } } : true,
      });
    }

    if (this.ctx !== ctx || ctx.state === 'closed') {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }

    this.micStream = stream;
    this.micSource = ctx.createMediaStreamSource(stream);
    this.micAnalyser = ctx.createAnalyser();
    this.micAnalyser.fftSize = 2048;
    this.micData = new Float32Array(new ArrayBuffer(this.micAnalyser.fftSize * 4));
    this.micMonitorGain = ctx.createGain();
    // Start at 0 and let syncMicMonitoringGraph fade smoothly to avoid mic-open clicks
    this.micMonitorGain.gain.value = 0;

    // Attach lossless uncompressed PCM AudioWorklet recorder directly to raw micSource
    // Wired to a 0-gain silent sink so iOS Safari & Android Chrome pull every block reliably
    const pcmRec = await createPcmRecorderNode(ctx);
    if (this.ctx !== ctx || (ctx.state as AudioContextState) === 'closed' || this.micStream !== stream) {
      pcmRec?.dispose();
      return;
    }
    this.pcmRecorder = pcmRec;
    this.micSilentSink = ctx.createGain();
    this.micSilentSink.gain.value = 0;
    this.micSilentSink.connect(ctx.destination);

    this.micSource.connect(this.micAnalyser);
    if (this.pcmRecorder) {
      this.pcmRecorder.setInputGain(this.micInputGain);
      this.micSource.connect(this.pcmRecorder.node);
      this.pcmRecorder.node.connect(this.micSilentSink);
    }

    // Only instantiate & run the live monitoring/pitch-correction AudioWorklet when monitoring
    // or Print-FX live tuning is actually active — keeps raw recording whisper-light and crack-free!
    this.micWorklet = null;
    this.micRecordDest = null;
    this.lastMicParams = {};
    this.micActive = true;
    this.routeMicrophoneToTrack(targetTrackId ?? null);
    await this.syncMicMonitoringGraph();
  }

  private async syncMicMonitoringGraph(): Promise<void> {
    if (!this.ctx || !this.micSource || !this.micMonitorGain || !this.micStream) return;
    const ctx = this.ctx;
    const stream = this.micStream;
    const needLiveMonitor = this.monitorEnabled;
    const needProcessedPrint = !this.recordDryLossless && this.liveAutoPitchEnabled;
    const needWorklet = needLiveMonitor || needProcessedPrint;

    safeDisconnect(this.micSource, this.micMonitorGain);
    if (this.micWorklet) {
      safeDisconnect(this.micSource, this.micWorklet);
      safeDisconnect(this.micWorklet, this.micMonitorGain);
      if (this.micRecordDest) safeDisconnect(this.micWorklet, this.micRecordDest);
    }

    if (!needWorklet) {
      // Pure direct recording path: zero live worklet CPU overhead when headphones monitoring is off
      this.micMonitorGain.gain.setTargetAtTime(0, ctx.currentTime, 0.01);
      return;
    }

    if (!this.micWorklet) {
      const rootKey = this.project?.rootKey ?? 'C';
      const scale = this.project?.scale ?? 'minor';
      const liveWorklet = await createLiveVocalWorkletNode(
        ctx,
        rootKey,
        scale,
        (open) => {
          this.liveGateOpen = open;
        },
        () => {
          if (this.ctx !== ctx || this.micStream !== stream || !this.micSource || !this.micMonitorGain) return;
          const broken = this.micWorklet;
          this.micWorklet = null;
          if (broken) {
            broken.onprocessorerror = null;
            broken.port.onmessage = null;
            safeDisconnect(broken);
          }
          try {
            if (this.monitorEnabled) this.micSource.connect(this.micMonitorGain);
          } catch {
            // ignore
          }
        }
      );
      if (this.ctx !== ctx || (ctx.state as AudioContextState) === 'closed' || this.micStream !== stream) {
        if (liveWorklet) {
          liveWorklet.port.onmessage = null;
          safeDisconnect(liveWorklet);
        }
        return;
      }
      if (this.micWorklet) {
        liveWorklet?.port && (liveWorklet.port.onmessage = null);
        safeDisconnect(liveWorklet);
      } else {
        this.micWorklet = liveWorklet;
        this.lastMicParams = {};
      }
    }

    if (this.micWorklet) {
      this.micSource.connect(this.micWorklet);
      if (needLiveMonitor) {
        this.micWorklet.connect(this.micMonitorGain);
      }
      if (needProcessedPrint) {
        if (!this.micRecordDest) {
          this.micRecordDest = ctx.createMediaStreamDestination();
        }
        this.micWorklet.connect(this.micRecordDest);
      }
    } else if (needLiveMonitor) {
      this.micSource.connect(this.micMonitorGain);
    }

    if (needLiveMonitor) {
      const target = Math.min(1.25, 0.85 * this.micInputGain);
      this.micMonitorGain.gain.setTargetAtTime(target, ctx.currentTime, 0.02);
    }
    this.syncLiveWorkletParams();
  }

  public routeMicrophoneToTrack(targetTrackId: string | null): void {
    this.micTargetTrackId = targetTrackId;
    this.syncLiveWorkletParams();
    if (!this.micMonitorGain) return;
    try {
      this.micMonitorGain.disconnect();
    } catch {
      // ignore if not connected
    }
    if (targetTrackId && this.trackNodes.has(targetTrackId)) {
      this.micMonitorGain.connect(this.trackNodes.get(targetTrackId)!.input);
    } else if (this.masterBusIn) {
      this.micMonitorGain.connect(this.masterBusIn);
    }
  }

  public setLiveAutoPitchEnabled(enabled: boolean): void {
    this.liveAutoPitchEnabled = enabled;
    if (this.micActive) {
      void this.syncMicMonitoringGraph();
    } else {
      this.syncLiveWorkletParams();
    }
  }

  public isLiveAutoPitchEnabled(): boolean {
    return this.liveAutoPitchEnabled;
  }

  public isLiveGateOpen(): boolean {
    return this.liveGateOpen;
  }

  public disableMicrophone(): void {
    if (this.micStream) {
      this.micStream.getTracks().forEach((t) => t.stop());
      this.micStream = null;
    }
    if (this.micWorklet) {
      this.micWorklet.port.onmessage = null;
    }
    safeDisconnect(this.micSource);
    safeDisconnect(this.micAnalyser);
    safeDisconnect(this.micWorklet);
    safeDisconnect(this.micMonitorGain);
    safeDisconnect(this.micRecordDest);
    safeDisconnect(this.micSilentSink);
    this.pcmRecorder?.dispose();
    this.micSource = null;
    this.micWorklet = null;
    this.micRecordDest = null;
    this.micSilentSink = null;
    this.pcmRecorder = null;
    this.micAnalyser = null;
    this.micData = null;
    this.lastMicParams = {};
    this.micMonitorGain = null;
    this.micTargetTrackId = null;
    this.liveGateOpen = true;
    this.micActive = false;
    this.cachedDetectedFreq = null;
    this.cachedDetectedNote = null;
    this.cachedTargetNote = null;
    this.cachedCentsOff = 0;
  }

  public getSystemLatencyMs(): number {
    if (!this.ctx) return 0;
    const base = (this.ctx.baseLatency ?? 0) * 1000;
    const out = (this.ctx.outputLatency ?? 0) * 1000;
    return Math.round(Math.min(180, base + out));
  }

  public getMicLatencyOffsetMs(): number {
    return this.micLatencyOffsetMs;
  }

  public setMicLatencyOffsetMs(ms: number): void {
    this.micLatencyOffsetMs = Math.max(0, Math.min(180, Math.round(ms)));
    try {
      window.localStorage.setItem('stemline.micLatencyMs.v1', String(this.micLatencyOffsetMs));
    } catch {
      // ignore storage errors
    }
  }

  public getMicProfile(): 'clean_voice' | 'headphones_clean' | 'studio_raw' {
    return this.micProfile;
  }

  public async setMicProfile(
    profile: 'clean_voice' | 'headphones_clean' | 'studio_raw'
  ): Promise<void> {
    this.micProfile = profile;
    try {
      window.localStorage.setItem('dovexio.micProfile.v2', profile);
    } catch {
      // ignore storage errors
    }
    if (this.micActive && !this.isRecording) {
      const target = this.micTargetTrackId ?? undefined;
      this.disableMicrophone();
      await this.enableMicrophone(target);
    }
  }

  public getMicInputGain(): number {
    return this.micInputGain;
  }

  public setMicInputGain(gain: number): void {
    const clamped = Math.max(0.25, Math.min(2.0, gain));
    this.micInputGain = clamped;
    this.pcmRecorder?.setInputGain(clamped);
    if (this.micMonitorGain && this.ctx && this.monitorEnabled) {
      this.micMonitorGain.gain.setTargetAtTime(
        Math.min(1.25, 0.85 * clamped),
        this.ctx.currentTime,
        0.02
      );
    }
    try {
      window.localStorage.setItem('dovexio.micInputGain.v1', String(clamped));
    } catch {
      // ignore storage errors
    }
  }

  public getLastTakeClipped(): boolean {
    return this.lastTakeClipped;
  }

  public isPcmLosslessActive(): boolean {
    return Boolean(this.pcmRecorder) && this.recordDryLossless;
  }

  public getRecordDryLossless(): boolean {
    return this.recordDryLossless;
  }

  public setRecordDryLossless(enabled: boolean): void {
    this.recordDryLossless = enabled;
    if (this.micActive) {
      void this.syncMicMonitoringGraph();
    }
  }

  public setMicMonitor(enabled: boolean): void {
    this.monitorEnabled = enabled;
    if (this.micActive) {
      void this.syncMicMonitoringGraph();
    } else if (this.micMonitorGain && this.ctx) {
      const target = enabled ? Math.min(1.25, 0.85 * this.micInputGain) : 0;
      this.micMonitorGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.02);
    }
  }

  public isMicrophoneActive(): boolean {
    return this.micActive;
  }

  public getSelectedInputDeviceId(): string {
    return this.selectedInputDeviceId;
  }

  public setSelectedInputDeviceId(deviceId: string): void {
    this.selectedInputDeviceId = deviceId;
  }

  public getSelectedOutputDeviceId(): string {
    return this.selectedOutputDeviceId;
  }

  public async setOutputDeviceId(deviceId: string): Promise<boolean> {
    this.selectedOutputDeviceId = deviceId;
    if (!this.ctx) return true;
    const sinkCtx = this.ctx as AudioContext & { setSinkId?: (id: string) => Promise<void> };
    if (typeof sinkCtx.setSinkId === 'function') {
      try {
        await sinkCtx.setSinkId(deviceId || '');
        return true;
      } catch {
        return false;
      }
    }
    return false;
  }

  public async startRecording(targetTrackId: string): Promise<void> {
    if (!this.micStream) {
      await this.enableMicrophone(targetTrackId);
    }
    if (!this.micStream) {
      throw new Error('Microphone stream is unavailable.');
    }

    // Primary studio path: Lossless uncompressed 32-bit float PCM AudioWorklet capture (saved as 24-bit WAV)
    // Keeps raw vocal dry & untouched while you monitor live through AutoPitch + Noise Gate + FX chain!
    if (this.pcmRecorder && this.recordDryLossless) {
      this.mediaRecorder = null;
      this.pcmRecorder.start();
      this.isRecording = true;
      return;
    }

    // Secondary path: print live processed stream (or fallback if AudioWorklet unavailable) at high 256kbps
    const useProcessedStream = Boolean(this.micRecordDest && this.liveAutoPitchEnabled && !this.recordDryLossless);
    const streamToRecord = useProcessedStream ? this.micRecordDest!.stream : this.micStream;

    this.recordedChunks = [];
    const mimeCandidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];
    const supportedMime = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m));
    const recorder = supportedMime
      ? new MediaRecorder(streamToRecord, { mimeType: supportedMime, audioBitsPerSecond: 256000 })
      : new MediaRecorder(streamToRecord, { audioBitsPerSecond: 256000 });

    recorder.ondataavailable = (ev) => {
      if (ev.data.size > 0) this.recordedChunks.push(ev.data);
    };
    this.mediaRecorder = recorder;
    this.isRecording = true;
    // Larger 500ms slices avoid Opus frame-boundary clicks/crackles on mobile browsers
    recorder.start(500);
  }

  public async stopRecording(): Promise<{ blob: Blob; buffer: AudioBuffer; clipped?: boolean } | null> {
    if (!this.isRecording) return null;

    if (!this.mediaRecorder && this.pcmRecorder && this.ctx) {
      this.isRecording = false;
      const totalTrimMs = this.getSystemLatencyMs() + this.micLatencyOffsetMs;
      const result = await this.pcmRecorder.stopAndBuildBuffer(this.ctx, totalTrimMs);
      if (!result) return null;
      this.lastTakeClipped = result.clipped;
      const blob = encodeAudioBufferToWav(result.buffer, 24);
      return { blob, buffer: result.buffer, clipped: result.clipped };
    }

    if (!this.mediaRecorder) return null;
    const recorder = this.mediaRecorder;
    this.isRecording = false;

    const blob = await new Promise<Blob>((resolve) => {
      recorder.onstop = () => {
        const mime = recorder.mimeType || 'audio/webm';
        resolve(new Blob(this.recordedChunks, { type: mime }));
      };
      recorder.stop();
    });

    this.mediaRecorder = null;
    this.recordedChunks = [];
    this.lastTakeClipped = false;
    if (blob.size === 0) return null;

    const buffer = await this.decodeBlob(blob);
    return { blob, buffer, clipped: false };
  }

  public getIsRecording(): boolean {
    return this.isRecording;
  }

  public getMeters(rootKey: RootKey = 'C', scale: ScaleType = 'minor'): EngineMeters {
    const active = this.isPlaying || this.micActive;
    const nowMs = performance.now();
    const tracks = this.cachedTrackMeters;

    if (active) {
      for (const [id, nodes] of this.trackNodes.entries()) {
        // Skip muted tracks unless solo/audible so AnalyserNode copies never burn idle CPU
        if (nodes.fader.gain.value <= 0.0002 && !this.micActive) {
          const prevPeak = this.trackPeaks[id] || 0;
          const next = prevPeak * 0.82 < 0.0005 ? 0 : prevPeak * 0.82;
          this.trackPeaks[id] = next;
          const entry = tracks[id];
          if (entry) {
            entry.peak = next;
            entry.rms = 0;
          }
          continue;
        }
        nodes.analyser.getFloatTimeDomainData(nodes.dataArray as any);
        let sum = 0;
        let peak = 0;
        const arr = nodes.dataArray;
        // Stride by 2 on track peak meters halves main-thread work with identical meter feel
        for (let i = 0; i < arr.length; i += 2) {
          const raw = arr[i];
          const v = raw < 0 ? -raw : raw;
          if (v > peak) peak = v;
          sum += raw * raw;
        }
        const rms = Math.sqrt((sum * 2) / arr.length);
        const prevPeak = this.trackPeaks[id] || 0;
        const smoothPeak = peak > prevPeak ? peak : prevPeak * 0.88;
        this.trackPeaks[id] = smoothPeak;
        const entry = tracks[id];
        if (entry) {
          entry.peak = smoothPeak;
          entry.rms = rms;
        } else {
          tracks[id] = { peak: smoothPeak, rms };
        }
      }
    } else {
      for (const id of Object.keys(tracks)) {
        const next = (this.trackPeaks[id] || 0) * 0.82;
        this.trackPeaks[id] = next < 0.0005 ? 0 : next;
        tracks[id].peak = this.trackPeaks[id];
        tracks[id].rms = 0;
      }
    }

    let masterLeft = 0;
    let masterRight = 0;
    let masterRms = 0;

    if (active && this.masterAnalyserL && this.masterAnalyserR && this.masterDataL && this.masterDataR) {
      this.masterAnalyserL.getFloatTimeDomainData(this.masterDataL);
      this.masterAnalyserR.getFloatTimeDomainData(this.masterDataR);
      const dL = this.masterDataL;
      const dR = this.masterDataR;
      let sumL = 0;
      let sumR = 0;
      let dotLR = 0;
      for (let i = 0; i < dL.length; i += 2) {
        const rawL = dL[i];
        const rawR = dR[i];
        const l = rawL < 0 ? -rawL : rawL;
        const r = rawR < 0 ? -rawR : rawR;
        if (l > masterLeft) masterLeft = l;
        if (r > masterRight) masterRight = r;
        sumL += rawL * rawL;
        sumR += rawR * rawR;
        dotLR += rawL * rawR;
      }
      masterRms = Math.sqrt((sumL + sumR) / dL.length);
      const denom = Math.sqrt(sumL * sumR);
      if (denom > 1e-6) {
        const instCorr = Math.max(-1, Math.min(1, dotLR / denom));
        this.phaseCorrSmooth = this.phaseCorrSmooth * 0.85 + instCorr * 0.15;
      }
    }

    const masterPeak = Math.max(masterLeft, masterRight);
    const masterPeakDb = gainToDb(masterPeak);
    const masterRmsDb = gainToDb(masterRms);

    // Sliding window approximation of integrated LUFS (K-weighted offset approx)
    if (this.isPlaying && masterRms > 0.0005) {
      this.lufsWindow.push(masterRms * masterRms);
      if (this.lufsWindow.length > 90) this.lufsWindow.shift();
    }
    const meanSq =
      this.lufsWindow.length > 0
        ? this.lufsWindow.reduce((a, b) => a + b, 0) / this.lufsWindow.length
        : 0;
    const estimatedLufs = meanSq > 0.000001 ? Math.max(-60, 10 * Math.log10(meanSq) - 0.691) : -60;

    // Throttle FFT spectrum read to ~20 fps and only when playing or monitoring
    if (active && this.masterFreqAnalyser && this.masterFreqData && nowMs - this.lastSpectrumPullAt >= 50) {
      this.lastSpectrumPullAt = nowMs;
      this.masterFreqAnalyser.getFloatFrequencyData(this.masterFreqData);
    }

    // Mic level & throttled 4x-downsampled vocal pitch detection (~8 Hz, <0.3 ms on mobile)
    let micLevel = 0;
    let detectedFreq: number | null = this.cachedDetectedFreq;
    let detectedNote: string | null = this.cachedDetectedNote;
    let targetNote: string | null = this.cachedTargetNote;
    let centsOff = this.cachedCentsOff;

    if (this.micAnalyser && this.micData && this.ctx) {
      this.micAnalyser.getFloatTimeDomainData(this.micData);
      let sum = 0;
      const md = this.micData;
      for (let i = 0; i < md.length; i += 4) {
        sum += md[i] * md[i];
      }
      micLevel = Math.min(1, Math.sqrt((sum * 4) / md.length) * 4);
      if (
        (this.monitorEnabled || this.liveAutoPitchEnabled) &&
        nowMs - this.lastPitchDetectAt >= 150
      ) {
        this.lastPitchDetectAt = nowMs;
        if (micLevel > 0.04) {
          detectedFreq = detectPitchHz(this.micData, this.ctx.sampleRate);
          if (detectedFreq) {
            const midiFloat = freqToMidi(detectedFreq);
            detectedNote = midiToNoteName(midiFloat);
            const snapped = snapMidiToScale(midiFloat, rootKey, scale);
            targetNote = midiToNoteName(snapped.targetMidi);
            centsOff = snapped.centsOff;
          } else {
            detectedNote = null;
            targetNote = null;
            centsOff = 0;
          }
        } else {
          detectedFreq = null;
          detectedNote = null;
          targetNote = null;
          centsOff = 0;
        }
        this.cachedDetectedFreq = detectedFreq;
        this.cachedDetectedNote = detectedNote;
        this.cachedTargetNote = targetNote;
        this.cachedCentsOff = centsOff;
      }
    } else {
      detectedFreq = null;
      detectedNote = null;
      targetNote = null;
      centsOff = 0;
    }

    const limiterGrDb = this.masterDspWorklet
      ? this.masterGrDb
      : this.masterLimiter
        ? Math.min(0, this.masterLimiter.reduction)
        : 0;

    // Reuse cached object to avoid allocating fresh GC garbage every meter tick
    const m = this.cachedMeters;
    m.tracks = tracks;
    m.masterLeft = masterLeft;
    m.masterRight = masterRight;
    m.masterPeakDb = masterPeakDb;
    m.masterRmsDb = masterRmsDb;
    m.estimatedLufs = estimatedLufs;
    m.limiterGrDb = limiterGrDb;
    m.phaseCorrelation = this.phaseCorrSmooth;
    m.spectrum = this.masterFreqData;
    m.micLevel = micLevel;
    m.detectedFreq = detectedFreq;
    m.detectedNote = detectedNote;
    m.targetNote = targetNote;
    m.centsOff = centsOff;
    return m;
  }
}

export const audioEngine = new StudioAudioEngine();
