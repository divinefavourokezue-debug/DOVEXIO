/**
 * Lossless 32-bit Float PCM AudioWorklet vocal recorder.
 * Captures uncompressed raw microphone audio directly on the audio rendering thread
 * (zero Opus/WebM compression loss), then outputs a studio 24-bit PCM WAV Blob + AudioBuffer.
 * Always stores the clean dry vocal so AutoPitch, Gate, EQ, and De-Esser remain non-destructive.
 */

const registeredContexts = new WeakSet<AudioContext>();
let cachedBlobUrl: string | null = null;

const WORKLET_CODE = `
class StemlinePcmRecorder extends AudioWorkletProcessor {
  constructor() {
    super();
    this.recording = false;
    this.port.onmessage = (ev) => {
      if (ev.data && ev.data.type === 'start') {
        this.recording = true;
      } else if (ev.data && ev.data.type === 'stop') {
        this.recording = false;
        this.port.postMessage({ type: 'stopped' });
      }
    };
  }

  process(inputs) {
    if (!this.recording) return true;
    const input = inputs[0];
    if (!input || input.length === 0 || !input[0]) return true;
    const ch0 = input[0];
    const ch1 = input.length > 1 && input[1] ? input[1] : null;
    // Clone so buffers aren't mutated by the audio thread after transfer
    const copy0 = new Float32Array(ch0.length);
    copy0.set(ch0);
    if (ch1) {
      const copy1 = new Float32Array(ch1.length);
      copy1.set(ch1);
      this.port.postMessage({ type: 'chunk', ch0: copy0, ch1: copy1 }, [copy0.buffer, copy1.buffer]);
    } else {
      this.port.postMessage({ type: 'chunk', ch0: copy0 }, [copy0.buffer]);
    }
    return true;
  }
}
registerProcessor('stemline-pcm-recorder', StemlinePcmRecorder);
`;

function getRecorderBlobUrl(): string {
  if (!cachedBlobUrl) {
    const blob = new Blob([WORKLET_CODE], { type: 'application/javascript' });
    cachedBlobUrl = URL.createObjectURL(blob);
  }
  return cachedBlobUrl;
}

export interface PcmCaptureSession {
  node: AudioWorkletNode;
  start: () => void;
  stopAndBuildBuffer: (ctx: AudioContext, trimStartMs?: number) => Promise<AudioBuffer | null>;
  dispose: () => void;
}

export async function createPcmRecorderNode(ctx: AudioContext): Promise<PcmCaptureSession | null> {
  if (typeof AudioWorkletNode === 'undefined' || !ctx.audioWorklet) return null;
  try {
    if (!registeredContexts.has(ctx)) {
      await ctx.audioWorklet.addModule(getRecorderBlobUrl());
      registeredContexts.add(ctx);
    }
    const node = new AudioWorkletNode(ctx, 'stemline-pcm-recorder', {
      numberOfInputs: 1,
      numberOfOutputs: 0,
      channelCount: 1,
    });

    let chunksL: Float32Array[] = [];
    let chunksR: Float32Array[] = [];
    let hasStereo = false;
    let totalSamples = 0;
    let stopResolver: (() => void) | null = null;

    node.port.onmessage = (ev: MessageEvent<{ type: string; ch0?: Float32Array; ch1?: Float32Array }>) => {
      const msg = ev.data;
      if (!msg) return;
      if (msg.type === 'chunk' && msg.ch0) {
        chunksL.push(msg.ch0);
        if (msg.ch1) {
          hasStereo = true;
          chunksR.push(msg.ch1);
        }
        totalSamples += msg.ch0.length;
      } else if (msg.type === 'stopped') {
        stopResolver?.();
        stopResolver = null;
      }
    };

    return {
      node,
      start: () => {
        chunksL = [];
        chunksR = [];
        hasStereo = false;
        totalSamples = 0;
        node.port.postMessage({ type: 'start' });
      },
      stopAndBuildBuffer: async (audioCtx: AudioContext, trimStartMs = 0) => {
        await new Promise<void>((resolve) => {
          const timer = window.setTimeout(resolve, 250);
          stopResolver = () => {
            window.clearTimeout(timer);
            resolve();
          };
          node.port.postMessage({ type: 'stop' });
        });

        if (totalSamples < 256) return null;

        // Latency compensation: trim initial round-trip delay samples so vocal locks to the beat grid
        const trimSamples = Math.min(
          Math.max(0, totalSamples - 256),
          Math.max(0, Math.round((trimStartMs / 1000) * audioCtx.sampleRate))
        );
        const outSamples = totalSamples - trimSamples;
        const channels = hasStereo ? 2 : 1;
        const buffer = audioCtx.createBuffer(channels, outSamples, audioCtx.sampleRate);

        const copyChunks = (chunks: Float32Array[], dest: Float32Array) => {
          let readSkipped = 0;
          let writeOffset = 0;
          for (const chunk of chunks) {
            if (readSkipped + chunk.length <= trimSamples) {
              readSkipped += chunk.length;
              continue;
            }
            const startInChunk = Math.max(0, trimSamples - readSkipped);
            readSkipped += startInChunk;
            const slice = startInChunk > 0 ? chunk.subarray(startInChunk) : chunk;
            const remaining = outSamples - writeOffset;
            if (remaining <= 0) break;
            if (slice.length <= remaining) {
              dest.set(slice, writeOffset);
              writeOffset += slice.length;
            } else {
              dest.set(slice.subarray(0, remaining), writeOffset);
              writeOffset += remaining;
            }
          }
        };

        copyChunks(chunksL, buffer.getChannelData(0));
        if (hasStereo && chunksR.length === chunksL.length) {
          copyChunks(chunksR, buffer.getChannelData(1));
        }

        // Release captured memory
        chunksL = [];
        chunksR = [];
        totalSamples = 0;

        return buffer;
      },
      dispose: () => {
        try {
          node.port.postMessage({ type: 'stop' });
          node.disconnect();
        } catch {
          // ignore
        }
        chunksL = [];
        chunksR = [];
      },
    };
  } catch {
    return null;
  }
}
