import React, { useMemo } from 'react';

interface WaveformLinesProps {
  /** Real decoded AudioBuffer when available (produces high-density BandLab-style lines). */
  buffer?: AudioBuffer;
  /** Offset into the AudioBuffer in seconds (accounts for left trim). */
  offsetSec?: number;
  /** Visible duration of the audio segment in seconds (accounts for trim & playback rate). */
  durationSec?: number;
  /** Fallback peak array (0..1) when AudioBuffer isn't decoded yet or during live recording. */
  peaks?: number[];
  /** Displayed pixel width of the clip so line spacing stays crisp at every zoom level. */
  widthPx: number;
  /** Optional stroke color (defaults to crisp white). */
  color?: string;
  /** Show subtle translucent envelope fill behind the vertical lines. */
  showEnvelope?: boolean;
  /** Render the crisp thin baseline down the middle. */
  showCenterLine?: boolean;
}

const bufferMaxCache = new WeakMap<AudioBuffer, number>();

function getBufferGlobalMax(buffer: AudioBuffer): number {
  const cached = bufferMaxCache.get(buffer);
  if (cached !== undefined) return cached;

  let globalMax = 0.001;
  const total = buffer.length;
  // Stride-sample for instant computation even on long 5+ minute stems
  const stride = Math.max(1, Math.floor(total / 24000));
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < total; i += stride) {
      const abs = Math.abs(data[i]);
      if (abs > globalMax) globalMax = abs;
    }
  }
  bufferMaxCache.set(buffer, globalMax);
  return globalMax;
}

function sampleBufferLines(
  buffer: AudioBuffer,
  offsetSec: number,
  durationSec: number,
  lineCount: number
): Array<[number, number]> {
  const sr = buffer.sampleRate;
  const total = buffer.length;
  const startSample = Math.max(0, Math.min(total - 1, Math.floor(offsetSec * sr)));
  const endSample = Math.max(
    startSample + 1,
    Math.min(total, Math.floor((offsetSec + Math.max(0.01, durationSec)) * sr))
  );
  const span = Math.max(1, endSample - startSample);
  const globalMax = getBufferGlobalMax(buffer);
  const channels = buffer.numberOfChannels;
  const channelData: Float32Array[] = [];
  for (let ch = 0; ch < channels; ch++) {
    channelData.push(buffer.getChannelData(ch));
  }

  const out: Array<[number, number]> = new Array(lineCount);
  const bucketSize = span / lineCount;

  for (let i = 0; i < lineCount; i++) {
    const s0 = startSample + Math.floor(i * bucketSize);
    const s1 = Math.max(s0 + 1, startSample + Math.floor((i + 1) * bucketSize));
    const step = Math.max(1, Math.floor((s1 - s0) / 48));
    let minVal = 0;
    let maxVal = 0;

    for (let ch = 0; ch < channels; ch++) {
      const data = channelData[ch];
      for (let s = s0; s < s1; s += step) {
        const v = data[s];
        if (v < minVal) minVal = v;
        if (v > maxVal) maxVal = v;
      }
    }

    const neg = Math.min(1, Math.abs(minVal) / globalMax);
    const pos = Math.min(1, maxVal / globalMax);
    out[i] = [neg, pos];
  }
  return out;
}

function resamplePeaksToLines(peaks: number[], targetCount: number): Array<[number, number]> {
  if (peaks.length === 0) return [];
  if (peaks.length >= targetCount) {
    return peaks.map((p) => {
      const v = Math.min(1, Math.max(0, p));
      return [v, v];
    });
  }
  // Smoothly interpolate so zoomed-in peak arrays still read as tight vertical lines
  const out: Array<[number, number]> = new Array(targetCount);
  const lastIdx = peaks.length - 1;
  for (let i = 0; i < targetCount; i++) {
    const t = lastIdx === 0 ? 0 : (i / (targetCount - 1)) * lastIdx;
    const i0 = Math.floor(t);
    const i1 = Math.min(lastIdx, i0 + 1);
    const frac = t - i0;
    const v = Math.min(1, Math.max(0, peaks[i0] * (1 - frac) + peaks[i1] * frac));
    out[i] = [v, v];
  }
  return out;
}

function ensureWaveformContrastColor(color: string): string {
  const hex = color.trim();
  const match = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!match) return color;
  const num = parseInt(match[1], 16);
  let r = (num >> 16) & 255;
  let g = (num >> 8) & 255;
  let b = num & 255;
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  // Lift only ultra-dark colors so voice waves never disappear into dark clip panes
  if (luminance < 0.28) {
    const lift = 0.52;
    r = Math.round(r + (255 - r) * lift);
    g = Math.round(g + (255 - g) * lift);
    b = Math.round(b + (255 - b) * lift);
    return `rgb(${r}, ${g}, ${b})`;
  }
  return hex;
}

export const WaveformLines: React.FC<WaveformLinesProps> = ({
  buffer,
  offsetSec = 0,
  durationSec = 0,
  peaks,
  widthPx,
  color = '#FFFFFF',
  showEnvelope = true,
  showCenterLine = true,
}) => {
  const strokeColor = useMemo(() => ensureWaveformContrastColor(color), [color]);
  // Aim for crisp ~2.5–3px spacing between vertical waveform lines, just like BandLab
  const targetLines = Math.min(520, Math.max(16, Math.round(widthPx / 2.8)));

  const { linesPath, fillPath, count } = useMemo(() => {
    const samples =
      buffer && buffer.duration > 0.01 && durationSec > 0.01
        ? sampleBufferLines(buffer, offsetSec, durationSec, targetLines)
        : peaks && peaks.length > 0
          ? resamplePeaksToLines(peaks, Math.min(targetLines, Math.max(peaks.length, Math.round(widthPx / 3.2))))
          : [];

    const n = samples.length;
    if (n === 0) return { linesPath: '', fillPath: '', count: 0 };

    const mid = 20;
    const ampScale = 17.5;
    const verticalSegs: string[] = new Array(n);
    const topPts: string[] = new Array(n);
    const bottomPts: string[] = new Array(n);

    for (let i = 0; i < n; i++) {
      const [neg, pos] = samples[i];
      const x = (i + 0.5).toFixed(2);
      const yTop = (mid - Math.max(0.65, pos * ampScale)).toFixed(2);
      const yBot = (mid + Math.max(0.65, neg * ampScale)).toFixed(2);
      verticalSegs[i] = `M${x},${yTop}L${x},${yBot}`;
      topPts[i] = `${x},${yTop}`;
      bottomPts[n - 1 - i] = `${x},${yBot}`;
    }

    const envelope = `M${topPts.join('L')}L${bottomPts.join('L')}Z`;
    return {
      linesPath: verticalSegs.join(''),
      fillPath: envelope,
      count: n,
    };
  }, [buffer, durationSec, offsetSec, peaks, targetLines, widthPx]);

  return (
    <svg
      className="h-full w-full overflow-visible"
      viewBox={`0 0 ${Math.max(1, count)} 40`}
      preserveAspectRatio="none"
    >
      {showCenterLine && (
        <line
          x1={0}
          y1={20}
          x2={Math.max(1, count)}
          y2={20}
          stroke={strokeColor}
          strokeOpacity={0.34}
          strokeWidth={1}
          vectorEffect="non-scaling-stroke"
        />
      )}
      {showEnvelope && fillPath && (
        <path d={fillPath} fill={strokeColor} fillOpacity={0.2} />
      )}
      {linesPath && (
        <path
          d={linesPath}
          stroke={strokeColor}
          strokeOpacity={0.98}
          strokeWidth={1.2}
          strokeLinecap="round"
          fill="none"
          vectorEffect="non-scaling-stroke"
        />
      )}
    </svg>
  );
};
