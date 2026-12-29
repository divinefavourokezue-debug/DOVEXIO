import React, { useCallback, useRef, useState } from 'react';

interface HardwareFaderProps {
  value: number;
  min: number;
  max: number;
  step?: number;
  defaultValue?: number;
  accent?: 'blue' | 'red' | 'master';
  height?: number;
  ariaLabel: string;
  onChange: (value: number) => void;
}

export const HardwareFader: React.FC<HardwareFaderProps> = ({
  value,
  min,
  max,
  step = 0.5,
  defaultValue = 0,
  accent = 'blue',
  height = 104,
  ariaLabel,
  onChange,
}) => {
  const trackRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);

  const clampAndSnap = useCallback(
    (raw: number) => {
      const clamped = Math.max(min, Math.min(max, raw));
      const snapped = Math.round(clamped / step) * step;
      return Number(snapped.toFixed(3));
    },
    [min, max, step]
  );

  const norm = Math.max(0, Math.min(1, (value - min) / (max - min)));
  const zeroNorm =
    0 >= min && 0 <= max ? Math.max(0, Math.min(1, (0 - min) / (max - min))) : null;

  const updateFromClientY = useCallback(
    (clientY: number) => {
      const el = trackRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const pad = 12;
      const usable = Math.max(1, rect.height - pad * 2);
      const ratio = 1 - (clientY - rect.top - pad) / usable;
      const next = min + Math.max(0, Math.min(1, ratio)) * (max - min);
      onChange(clampAndSnap(next));
    },
    [min, max, onChange, clampAndSnap]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    updateFromClientY(e.clientY);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    e.stopPropagation();
    updateFromClientY(e.clientY);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    e.stopPropagation();
    setDragging(false);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const coarse = e.shiftKey ? step * 4 : step;
    if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
      e.preventDefault();
      onChange(clampAndSnap(value + coarse));
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
      e.preventDefault();
      onChange(clampAndSnap(value - coarse));
    } else if (e.key === 'Home') {
      e.preventDefault();
      onChange(min);
    } else if (e.key === 'End') {
      e.preventDefault();
      onChange(max);
    } else if (e.key === '0' || e.key === 'Enter') {
      e.preventDefault();
      onChange(defaultValue);
    }
  };

  const capHeight = 24;
  const travel = Math.max(20, height - capHeight);
  const thumbBottom = norm * travel;

  const glowColor =
    accent === 'red'
      ? '#EF4444'
      : accent === 'master'
        ? '#60A5FA'
        : '#3B82F6';

  return (
    <div
      ref={trackRef}
      role="slider"
      tabIndex={0}
      aria-label={ariaLabel}
      aria-orientation="vertical"
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-valuetext={`${value.toFixed(1)} dB`}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onDoubleClick={(e) => {
        e.stopPropagation();
        onChange(defaultValue);
      }}
      onKeyDown={handleKeyDown}
      onWheel={(e) => {
        e.stopPropagation();
        const delta = e.deltaY < 0 ? step : -step;
        onChange(clampAndSnap(value + delta));
      }}
      style={{ height }}
      title={`${ariaLabel}: ${value.toFixed(1)} dB (drag or double-click for 0 dB)`}
      className="relative flex w-9 cursor-ns-resize touch-none items-center justify-center select-none rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]"
    >
      {/* Silkscreen side calibration ticks */}
      <div className="pointer-events-none absolute inset-y-3 left-0.5 right-0.5 flex flex-col justify-between">
        {[0, 1, 2, 3, 4].map((t) => (
          <div key={t} className="flex items-center justify-between opacity-55">
            <span className="h-px w-1.5 bg-[#646D82]" />
            <span className="h-px w-1.5 bg-[#646D82]" />
          </div>
        ))}
      </div>

      {/* Unity 0 dB calibration hairline */}
      {zeroNorm !== null && (
        <div
          className="pointer-events-none absolute left-0 right-0 h-px bg-[#22C55E]/55"
          style={{ bottom: zeroNorm * travel + capHeight / 2 }}
        />
      )}

      {/* Recessed brushed metal fader track slot */}
      <div className="pointer-events-none relative h-full w-2.5 overflow-hidden rounded-full border border-[#303542] bg-[#06080E] shadow-[inset_0_2px_4px_rgba(0,0,0,0.85)]">
        <div
          className="absolute bottom-0 left-0 right-0 rounded-full transition-[opacity] duration-150"
          style={{
            height: `${Math.round(norm * 100)}%`,
            background:
              accent === 'master'
                ? 'linear-gradient(to top, #2563EB, #9333EA 58%, #EF4444)'
                : glowColor,
            opacity: dragging ? 0.96 : 0.72,
            boxShadow: `0 0 8px ${glowColor}`,
          }}
        />
      </div>

      {/* Machined 3D Fader Cap */}
      <div
        className={`pointer-events-none absolute left-1/2 flex h-6.5 w-8.5 -translate-x-1/2 flex-col items-center justify-center rounded-[6px] border transition-shadow ${
          dragging
            ? 'border-[#60A5FA] shadow-[0_0_12px_rgba(59,130,246,0.45)]'
            : 'border-[#485269]'
        }`}
        style={{
          bottom: thumbBottom,
          background:
            accent === 'master'
              ? 'linear-gradient(180deg, #434C63 0%, #202636 48%, #121622 100%)'
              : 'linear-gradient(180deg, #3A4256 0%, #1C2230 50%, #10141E 100%)',
          boxShadow:
            'inset 0 1px 0 rgba(255,255,255,0.28), inset 0 -1px 0 rgba(0,0,0,0.65), 0 4px 8px rgba(0,0,0,0.6)',
        }}
      >
        <span className="h-px w-4.5 bg-black/50" />
        <span
          className="my-0.5 h-[2.5px] w-6 rounded-full"
          style={{
            backgroundColor:
              accent === 'master'
                ? '#F8FAFC'
                : accent === 'red'
                  ? '#FB7185'
                  : '#60A5FA',
            boxShadow: `0 0 8px ${glowColor}`,
          }}
        />
        <span className="h-px w-4.5 bg-black/50" />
      </div>
    </div>
  );
};
