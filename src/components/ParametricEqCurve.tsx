import React, { useMemo, useRef, useState } from 'react';
import { TrackEQ } from '../types/studio';

interface ParametricEqCurveProps {
  eq: TrackEQ;
  deEssFreq?: number;
  deEssGain?: number;
  bypassed?: boolean;
  onChangeEq: (patch: Partial<TrackEQ>) => void;
  onChangeDeEss?: (freq: number, gain: number) => void;
}

const WIDTH = 300;
const HEIGHT = 112;
const MIN_FREQ = 20;
const MAX_FREQ = 20000;
const MIN_DB = -14;
const MAX_DB = 14;
const SAMPLE_RATE = 48000;

function freqToX(freq: number): number {
  const clamped = Math.max(MIN_FREQ, Math.min(MAX_FREQ, freq));
  return (Math.log10(clamped / MIN_FREQ) / Math.log10(MAX_FREQ / MIN_FREQ)) * WIDTH;
}

function xToFreq(x: number): number {
  const t = Math.max(0, Math.min(1, x / WIDTH));
  return MIN_FREQ * Math.pow(MAX_FREQ / MIN_FREQ, t);
}

function dbToY(db: number): number {
  const clamped = Math.max(MIN_DB, Math.min(MAX_DB, db));
  return HEIGHT - ((clamped - MIN_DB) / (MAX_DB - MIN_DB)) * HEIGHT;
}

function yToDb(y: number): number {
  const t = Math.max(0, Math.min(1, 1 - y / HEIGHT));
  return MIN_DB + t * (MAX_DB - MIN_DB);
}

function biquadMagDb(
  type: 'highpass' | 'lowshelf' | 'peaking' | 'highshelf',
  f0: number,
  q: number,
  gainDb: number,
  f: number
): number {
  const w0 = (2 * Math.PI * f0) / SAMPLE_RATE;
  const cosw0 = Math.cos(w0);
  const sinw0 = Math.sin(w0);
  const alpha = sinw0 / (2 * q);
  const A = Math.pow(10, gainDb / 40);

  let b0 = 1, b1 = 0, b2 = 0, a0 = 1, a1 = 0, a2 = 0;

  if (type === 'highpass') {
    b0 = (1 + cosw0) / 2;
    b1 = -(1 + cosw0);
    b2 = (1 + cosw0) / 2;
    a0 = 1 + alpha;
    a1 = -2 * cosw0;
    a2 = 1 - alpha;
  } else if (type === 'peaking') {
    b0 = 1 + alpha * A;
    b1 = -2 * cosw0;
    b2 = 1 - alpha * A;
    a0 = 1 + alpha / A;
    a1 = -2 * cosw0;
    a2 = 1 - alpha / A;
  } else if (type === 'lowshelf') {
    const sq = 2 * Math.sqrt(A) * alpha;
    b0 = A * ((A + 1) - (A - 1) * cosw0 + sq);
    b1 = 2 * A * ((A - 1) - (A + 1) * cosw0);
    b2 = A * ((A + 1) - (A - 1) * cosw0 - sq);
    a0 = (A + 1) + (A - 1) * cosw0 + sq;
    a1 = -2 * ((A - 1) + (A + 1) * cosw0);
    a2 = (A + 1) + (A - 1) * cosw0 - sq;
  } else if (type === 'highshelf') {
    const sq = 2 * Math.sqrt(A) * alpha;
    b0 = A * ((A + 1) + (A - 1) * cosw0 + sq);
    b1 = -2 * A * ((A - 1) + (A + 1) * cosw0);
    b2 = A * ((A + 1) + (A - 1) * cosw0 - sq);
    a0 = (A + 1) - (A - 1) * cosw0 + sq;
    a1 = 2 * ((A - 1) - (A + 1) * cosw0);
    a2 = (A + 1) - (A - 1) * cosw0 - sq;
  }

  const w = (2 * Math.PI * f) / SAMPLE_RATE;
  const cw = Math.cos(w);
  const sw = Math.sin(w);
  const c2w = Math.cos(2 * w);
  const s2w = Math.sin(2 * w);

  const numRe = (b0 + b1 * cw + b2 * c2w) / a0;
  const numIm = (-b1 * sw - b2 * s2w) / a0;
  const denRe = 1 + (a1 * cw + a2 * c2w) / a0;
  const denIm = (-a1 * sw - a2 * s2w) / a0;

  const numMagSq = numRe * numRe + numIm * numIm;
  const denMagSq = Math.max(1e-12, denRe * denRe + denIm * denIm);
  return 10 * Math.log10(Math.max(1e-8, numMagSq / denMagSq));
}

type NodeKey = 'hpf' | 'low' | 'mid' | 'high' | 'deess';

export const ParametricEqCurve: React.FC<ParametricEqCurveProps> = ({
  eq,
  deEssFreq = 6800,
  deEssGain = 0,
  bypassed = false,
  onChangeEq,
  onChangeDeEss,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [dragging, setDragging] = useState<NodeKey | null>(null);

  const { linePath, areaPath } = useMemo(() => {
    const pts: string[] = [];
    const steps = 76;
    for (let i = 0; i <= steps; i++) {
      const f = MIN_FREQ * Math.pow(MAX_FREQ / MIN_FREQ, i / steps);
      const db =
        biquadMagDb('highpass', eq.highPassFreq, 0.7, 0, f) +
        biquadMagDb('lowshelf', 180, 0.707, eq.lowGain, f) +
        biquadMagDb('peaking', eq.midFreq, 1.1, eq.midGain, f) +
        biquadMagDb('highshelf', 6000, 0.707, eq.highGain, f) +
        (onChangeDeEss ? biquadMagDb('peaking', deEssFreq, 3.2, deEssGain, f) : 0);
      const x = (i / steps) * WIDTH;
      const y = dbToY(db);
      pts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
    }
    const zeroY = dbToY(0).toFixed(1);
    return {
      linePath: `M ${pts.join(' L ')}`,
      areaPath: `M 0,${zeroY} L ${pts.join(' L ')} L ${WIDTH},${zeroY} Z`,
    };
  }, [deEssFreq, deEssGain, eq.highGain, eq.highPassFreq, eq.lowGain, eq.midFreq, eq.midGain, onChangeDeEss]);

  const startDrag = (node: NodeKey) => (e: React.PointerEvent<SVGCircleElement>) => {
    e.stopPropagation();
    const svg = svgRef.current;
    if (!svg) return;
    setDragging(node);

    const onMove = (ev: PointerEvent) => {
      const rect = svg.getBoundingClientRect();
      const x = ((ev.clientX - rect.left) / rect.width) * WIDTH;
      const y = ((ev.clientY - rect.top) / rect.height) * HEIGHT;
      const freq = xToFreq(x);
      const db = Math.max(-12, Math.min(12, Math.round(yToDb(y) * 2) / 2));

      if (node === 'hpf') {
        onChangeEq({ highPassFreq: Math.max(20, Math.min(300, Math.round(freq / 5) * 5)) });
      } else if (node === 'low') {
        onChangeEq({ lowGain: db });
      } else if (node === 'mid') {
        onChangeEq({
          midFreq: Math.max(250, Math.min(5000, Math.round(freq / 50) * 50)),
          midGain: db,
        });
      } else if (node === 'high') {
        onChangeEq({ highGain: db });
      } else if (node === 'deess' && onChangeDeEss) {
        onChangeDeEss(
          Math.max(4500, Math.min(9000, Math.round(freq / 100) * 100)),
          Math.max(-10, Math.min(0, Math.round(db * 2) / 2))
        );
      }
    };

    const onUp = () => {
      setDragging(null);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const zeroY = dbToY(0);
  const nodes: Array<{ key: NodeKey; x: number; y: number; color: string; title: string }> = [
    { key: 'hpf', x: freqToX(eq.highPassFreq), y: zeroY, color: '#9299AB', title: `HPF ${eq.highPassFreq} Hz` },
    { key: 'low', x: freqToX(180), y: dbToY(eq.lowGain), color: '#3B82F6', title: `Low ${eq.lowGain.toFixed(1)} dB` },
    { key: 'mid', x: freqToX(eq.midFreq), y: dbToY(eq.midGain), color: '#22C55E', title: `Mid ${eq.midFreq} Hz (${eq.midGain.toFixed(1)} dB)` },
    { key: 'high', x: freqToX(6000), y: dbToY(eq.highGain), color: '#EF4444', title: `Air ${eq.highGain.toFixed(1)} dB` },
  ];
  if (onChangeDeEss) {
    nodes.push({
      key: 'deess',
      x: freqToX(deEssFreq),
      y: dbToY(deEssGain),
      color: '#FF4057',
      title: `De-Ess ${deEssFreq} Hz (${deEssGain.toFixed(1)} dB)`,
    });
  }

  return (
    <div className="rounded-lg border border-[#303542] bg-[#0B0D12] overflow-hidden select-none">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        className={`block h-24 w-full ${bypassed ? 'opacity-45' : ''}`}
      >
        {[100, 500, 1000, 5000, 10000].map((f) => {
          const x = freqToX(f);
          return (
            <g key={f}>
              <line x1={x} y1={0} x2={x} y2={HEIGHT} stroke="var(--eq-grid)" strokeWidth={1} />
              <text
                x={x + 2}
                y={HEIGHT - 3}
                fill="var(--text-muted)"
                fontSize={8}
                fontFamily="monospace"
              >
                {f >= 1000 ? `${f / 1000}k` : f}
              </text>
            </g>
          );
        })}

        {[-6, 0, 6].map((db) => (
          <line
            key={db}
            x1={0}
            y1={dbToY(db)}
            x2={WIDTH}
            y2={dbToY(db)}
            stroke={db === 0 ? 'var(--border-subtle)' : 'var(--eq-grid)'}
            strokeWidth={db === 0 ? 1 : 0.75}
            strokeDasharray={db === 0 ? undefined : '3 3'}
          />
        ))}

        <path d={areaPath} fill={bypassed ? '#646D82' : '#3B82F6'} fillOpacity={0.18} />
        <path
          d={linePath}
          fill="none"
          stroke={bypassed ? '#646D82' : '#3B82F6'}
          strokeWidth={1.9}
          strokeLinejoin="round"
        />

        {nodes.map((n) => (
          <circle
            key={n.key}
            cx={n.x}
            cy={n.y}
            r={dragging === n.key ? 6 : 4.5}
            fill="var(--bg-app)"
            stroke={n.color}
            strokeWidth={2}
            className="cursor-grab active:cursor-grabbing"
            onPointerDown={startDrag(n.key)}
          >
            <title>{n.title}</title>
          </circle>
        ))}
      </svg>
    </div>
  );
};
