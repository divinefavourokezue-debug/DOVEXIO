import React, { useId, useRef, useState } from 'react';

interface RotaryKnobProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  defaultValue?: number;
  bipolar?: boolean;
  size?: 'sm' | 'md' | 'lg';
  accent?: 'violet' | 'cyan' | 'blue' | 'red' | 'emerald' | 'amber';
  disabled?: boolean;
  formatValue?: (val: number) => string;
  onChange: (val: number) => void;
}

const ACCENT_HEX: Record<NonNullable<RotaryKnobProps['accent']>, string> = {
  violet: '#3B82F6',
  blue: '#3B82F6',
  cyan: '#EF4444',
  red: '#EF4444',
  emerald: '#22C55E',
  amber: '#F59E0B',
};

export const RotaryKnob: React.FC<RotaryKnobProps> = ({
  label,
  value,
  min,
  max,
  step = 0.01,
  defaultValue,
  bipolar = false,
  size = 'md',
  accent = 'violet',
  disabled = false,
  formatValue,
  onChange,
}) => {
  const uid = useId().replace(/:/g, '');
  const knobCapId = `knob-cap-${uid}`;
  const [dragging, setDragging] = useState(false);
  const startYRef = useRef(0);
  const startValRef = useRef(value);

  const clamped = Math.max(min, Math.min(max, value));
  const norm = max === min ? 0 : (clamped - min) / (max - min);
  const px = size === 'sm' ? 40 : size === 'lg' ? 62 : 50;
  const cx = px / 2;
  const cy = px / 2;
  const r = px * 0.37;

  // Sweep from -135 deg to +135 deg (270 deg total)
  const startAngle = -135;
  const endAngle = 135;
  const angle = startAngle + norm * (endAngle - startAngle);
  const originAngle = bipolar ? startAngle + (0.5 * (endAngle - startAngle)) : startAngle;

  const polar = (deg: number, radius = r) => {
    const rad = ((deg - 90) * Math.PI) / 180;
    return {
      x: cx + radius * Math.cos(rad),
      y: cy + radius * Math.sin(rad),
    };
  };

  const arcPath = (degA: number, degB: number) => {
    const a = Math.min(degA, degB);
    const b = Math.max(degA, degB);
    if (Math.abs(b - a) < 0.5) return '';
    const p1 = polar(a);
    const p2 = polar(b);
    const largeArc = b - a > 180 ? 1 : 0;
    return `M ${p1.x.toFixed(2)} ${p1.y.toFixed(2)} A ${r.toFixed(2)} ${r.toFixed(2)} 0 ${largeArc} 1 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
  };

  const quantize = (raw: number) => {
    const clampedNext = Math.max(min, Math.min(max, raw));
    const snapped = Math.round((clampedNext - min) / step) * step + min;
    return Number(Math.max(min, Math.min(max, snapped)).toFixed(4));
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    startYRef.current = e.clientY;
    startValRef.current = clamped;
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging || disabled) return;
    const dy = startYRef.current - e.clientY;
    const range = max - min;
    const sensitivity = e.shiftKey ? 340 : 140;
    const delta = (dy / sensitivity) * range;
    onChange(quantize(startValRef.current + delta));
  };

  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    setDragging(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    const fine = e.shiftKey ? step : Math.max(step, (max - min) / 30);
    if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
      e.preventDefault();
      onChange(quantize(clamped + fine));
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
      e.preventDefault();
      onChange(quantize(clamped - fine));
    } else if (e.key === 'Home') {
      e.preventDefault();
      onChange(min);
    } else if (e.key === 'End') {
      e.preventDefault();
      onChange(max);
    }
  };

  const resetVal = defaultValue ?? (bipolar ? (min + max) / 2 : min);
  const pointerOuter = polar(angle, r * 0.78);
  const pointerInner = polar(angle, r * 0.3);
  const trackD = arcPath(startAngle, endAngle);
  const activeD = arcPath(originAngle, angle);
  const strokeColor = ACCENT_HEX[accent];
  const displayValue = formatValue ? formatValue(clamped) : `${Math.round(clamped * 100) / 100}`;

  return (
    <div
      className={`flex flex-col items-center select-none ${disabled ? 'opacity-45 pointer-events-none' : ''}`}
    >
      <div
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={clamped}
        aria-valuetext={displayValue}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onDoubleClick={() => onChange(resetVal)}
        onKeyDown={handleKeyDown}
        title={`${label}: ${displayValue} (drag or double-click to reset)`}
        className="relative cursor-ns-resize touch-none rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]"
        style={{ width: px, height: px }}
      >
        <svg width={px} height={px} viewBox={`0 0 ${px} ${px}`} className="overflow-visible">
          <defs>
            <radialGradient id={knobCapId} cx="38%" cy="32%" r="70%">
              <stop offset="0%" stopColor={dragging ? 'var(--knob-hi-active)' : 'var(--knob-hi)'} />
              <stop offset="62%" stopColor={dragging ? 'var(--dial-bg-active)' : 'var(--dial-bg)'} />
              <stop offset="100%" stopColor="var(--knob-lo)" />
            </radialGradient>
          </defs>

          {/* Silkscreen perimeter tick dots around 270-degree sweep */}
          {Array.from({ length: 11 }).map((_, idx) => {
            const tickT = idx / 10;
            const ang = -135 + tickT * 270;
            const p0 = polar(ang, r + (size === 'sm' ? 3.5 : 4.5));
            const isActiveTick = bipolar
              ? ang >= Math.min(0, angle) - 2 && ang <= Math.max(0, angle) + 2
              : tickT <= norm + 0.005;
            return (
              <circle
                key={idx}
                cx={p0.x}
                cy={p0.y}
                r={idx === 0 || idx === 5 || idx === 10 ? 1.25 : 0.85}
                fill={isActiveTick ? strokeColor : 'var(--border-subtle)'}
                fillOpacity={isActiveTick ? 0.95 : 0.75}
              />
            );
          })}

          {/* Background sweep track */}
          <path
            d={trackD}
            fill="none"
            stroke="var(--border-subtle)"
            strokeWidth={size === 'sm' ? 3.2 : 3.8}
            strokeLinecap="round"
          />
          {/* Subtle halo + active sweep arc */}
          {activeD && (
            <>
              <path
                d={activeD}
                fill="none"
                stroke={strokeColor}
                strokeOpacity={dragging ? 0.42 : 0.28}
                strokeWidth={size === 'sm' ? 7 : 8.5}
                strokeLinecap="round"
              />
              <path
                d={activeD}
                fill="none"
                stroke={strokeColor}
                strokeWidth={size === 'sm' ? 3.2 : 3.8}
                strokeLinecap="round"
              />
            </>
          )}
          {/* Inner machined metallic dial cap */}
          <circle
            cx={cx}
            cy={cy}
            r={r * 0.75}
            fill={`url(#${knobCapId})`}
            stroke={dragging ? strokeColor : 'var(--border-subtle)'}
            strokeOpacity={dragging ? 0.8 : 1}
            strokeWidth={1.35}
          />
          <circle
            cx={cx}
            cy={cy}
            r={r * 0.58}
            fill="none"
            stroke="var(--knob-inner-ring)"
            strokeWidth={0.85}
          />
          {/* Precision luminous pointer line */}
          <line
            x1={pointerInner.x}
            y1={pointerInner.y}
            x2={pointerOuter.x}
            y2={pointerOuter.y}
            stroke={strokeColor}
            strokeWidth={2.4}
            strokeLinecap="round"
          />
          <circle
            cx={pointerOuter.x}
            cy={pointerOuter.y}
            r={1.15}
            fill="#FFFFFF"
            fillOpacity={0.85}
          />
        </svg>
      </div>
      <div className="mt-1.5 text-center leading-tight">
        <div className="font-mono text-[10px] font-semibold text-[#F1F3F9] tabular-nums">
          {displayValue}
        </div>
        <div className="mt-0.5 text-[10px] font-medium text-[#9299AB] truncate max-w-[74px]">{label}</div>
      </div>
    </div>
  );
};
