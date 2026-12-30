import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  GripVertical,
  Plus,
  Power,
  RotateCcw,
  Save,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { FxCategory, FxEffectId, FxSlot } from '../types/fx';
import { Track } from '../types/studio';
import {
  FX_CATALOG,
  FX_CATALOG_MAP,
  FX_CATEGORIES,
  createFxSlot,
} from '../lib/fxCatalog';
import { RotaryKnob } from './RotaryKnob';

interface FxChainEditorProps {
  track: Track;
  compact?: boolean;
  onUpdateTrack: (trackId: string, patch: Partial<Track>) => void;
  onSavePreset?: () => void;
}

export const FxChainEditor: React.FC<FxChainEditorProps> = ({
  track,
  compact = false,
  onUpdateTrack,
  onSavePreset,
}) => {
  const [expandedId, setExpandedId] = useState<string | null>(
    track.fxChain?.[0]?.id ?? null
  );
  useEffect(() => {
    setExpandedId(track.fxChain?.[0]?.id ?? null);
  }, [track.id]);
  const [showAddPicker, setShowAddPicker] = useState(false);
  const [addCategory, setAddCategory] = useState<FxCategory | 'all'>('all');
  const [addQuery, setAddQuery] = useState('');
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);

  const chain = track.fxChain ?? [];
  const fxMix = track.fxMix ?? 1;
  const allBypassed = Boolean(track.fxAllBypassed);

  const filteredCatalog = useMemo(() => {
    const q = addQuery.trim().toLowerCase();
    return FX_CATALOG.filter((fx) => {
      if (addCategory !== 'all' && fx.category !== addCategory) return false;
      if (!q) return true;
      return (
        fx.name.toLowerCase().includes(q) ||
        fx.description.toLowerCase().includes(q) ||
        fx.category.toLowerCase().includes(q)
      );
    });
  }, [addCategory, addQuery]);

  const commitChain = (next: FxSlot[]) => {
    const baseName = (track.fxPresetName ?? 'Custom').replace(/\s*\*$/, '');
    onUpdateTrack(track.id, {
      fxChain: next,
      fxPresetName: baseName === 'Custom' ? 'Custom' : `${baseName} *`,
    });
  };

  const addEffect = (effectId: FxEffectId) => {
    const slot = createFxSlot(effectId);
    const baseName = (track.fxPresetName ?? 'Custom').replace(/\s*\*$/, '');
    onUpdateTrack(track.id, {
      fxChain: [...chain, slot],
      fxAllBypassed: false,
      fxPresetName: baseName === 'Custom' ? 'Custom' : `${baseName} *`,
    });
    setExpandedId(slot.id);
    setShowAddPicker(false);
    setAddQuery('');
  };

  const removeSlot = (slotId: string) => {
    commitChain(chain.filter((s) => s.id !== slotId));
    if (expandedId === slotId) setExpandedId(null);
  };

  const toggleSlot = (slotId: string) => {
    commitChain(chain.map((s) => (s.id === slotId ? { ...s, enabled: !s.enabled } : s)));
  };

  const updateSlotParam = (slotId: string, key: string, value: number) => {
    commitChain(
      chain.map((s) =>
        s.id === slotId ? { ...s, params: { ...s.params, [key]: value } } : s
      )
    );
  };

  const resetSlot = (slotId: string) => {
    const slot = chain.find((s) => s.id === slotId);
    if (!slot) return;
    const def = FX_CATALOG_MAP[slot.effectId];
    if (!def) return;
    const params: Record<string, number> = {};
    def.params.forEach((p) => {
      params[p.key] = p.defaultValue;
    });
    commitChain(chain.map((s) => (s.id === slotId ? { ...s, params } : s)));
  };

  const moveSlot = (from: number, to: number) => {
    if (from === to || from < 0 || to < 0 || from >= chain.length || to >= chain.length) {
      return;
    }
    const next = [...chain];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    commitChain(next);
  };

  return (
    <div className="flex flex-col gap-2.5">
      {/* Top Toolbar: A/B Compare, Overall FX Mix, Save, Add */}
      <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2.5 sm:gap-2 rounded-xl border border-[#303542] bg-[#0B0D12] p-3 sm:px-3 sm:py-2">
        <div className="flex flex-wrap items-center gap-2.5 sm:gap-2">
          <button
            type="button"
            onClick={() => onUpdateTrack(track.id, { fxAllBypassed: !allBypassed })}
            className={`flex h-9 sm:h-7 items-center gap-1.5 rounded-xl sm:rounded-lg border px-3 sm:px-2.5 text-xs sm:text-[11px] font-semibold transition-colors whitespace-nowrap ${
              allBypassed
                ? 'border-[#303542] bg-[#151821] text-[#9299AB]'
                : 'border-[#22C55E]/60 bg-[#22C55E]/15 text-[#22C55E]'
            }`}
            title="Compare original dry audio (A) vs processed FX chain (B)"
          >
            <Power className="h-3.5 w-3.5 sm:h-3 sm:w-3" />
            <span>{allBypassed ? 'Original (A)' : 'Processed (B)'}</span>
          </button>

          <label className="flex flex-1 sm:flex-initial min-w-[140px] items-center gap-2 text-xs sm:text-[10px] text-[#9299AB]">
            <span className="whitespace-nowrap">FX Blend</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={fxMix}
              onChange={(e) => onUpdateTrack(track.id, { fxMix: Number(e.target.value) })}
              className="studio-slider flex-1 sm:w-24"
            />
            <span className="w-9 sm:w-8 font-mono text-[#F1F3F9] tabular-nums text-right" style={{ fontStyle: 'normal' }}>
              {Math.round(fxMix * 100)}%
            </span>
          </label>
        </div>

        <div className="flex items-center gap-2 sm:gap-1.5">
          {onSavePreset && (
            <button
              type="button"
              onClick={onSavePreset}
              className="flex h-9 sm:h-7 flex-1 sm:flex-initial items-center justify-center gap-1.5 sm:gap-1 rounded-xl sm:rounded-lg border border-[#303542] bg-[#151821] px-3 sm:px-2 text-xs sm:text-[11px] text-[#F1F3F9] hover:border-[#3B82F6]"
            >
              <Save className="h-3.5 w-3.5 sm:h-3 sm:w-3 text-[#60A5FA]" />
              <span>Save</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowAddPicker((v) => !v)}
            className="flex h-9 sm:h-7 flex-1 sm:flex-initial items-center justify-center gap-1.5 sm:gap-1 rounded-xl sm:rounded-lg studio-brand-gradient px-3 sm:px-2.5 text-xs sm:text-[11px] font-semibold text-white hover:brightness-110"
          >
            {showAddPicker ? <X className="h-3.5 w-3.5 sm:h-3 sm:w-3" /> : <Plus className="h-3.5 w-3.5 sm:h-3 sm:w-3" />}
            <span>{showAddPicker ? 'Close' : 'Add Effect'}</span>
          </button>
        </div>
      </div>

      {/* Add Effect Picker */}
      {showAddPicker && (
        <div className="rounded-xl border border-[#3B82F6]/50 bg-[#151821] p-3 space-y-2.5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#646D82]" />
            <input
              type="text"
              value={addQuery}
              onChange={(e) => setAddQuery(e.target.value)}
              placeholder="Search 42 effects (Compressor, Shimmer, BA-2A, Tape...)"
              className="h-10 sm:h-8 w-full rounded-xl sm:rounded-lg border border-[#303542] bg-[#0B0D12] pl-8 pr-3 text-base sm:text-xs text-[#F1F3F9] placeholder:text-[#646D82] focus:border-[#3B82F6] focus:outline-none"
            />
          </div>
          <div className="flex items-center gap-1 overflow-x-auto pb-0.5 studio-scroll">
            <button
              type="button"
              onClick={() => setAddCategory('all')}
              className={`rounded-md px-2 py-1 text-[10px] font-semibold whitespace-nowrap ${
                addCategory === 'all'
                  ? 'bg-[#3B82F6] text-white'
                  : 'bg-[#0B0D12] text-[#9299AB] hover:text-[#F1F3F9]'
              }`}
            >
              All ({FX_CATALOG.length})
            </button>
            {FX_CATEGORIES.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setAddCategory(c.id)}
                className={`rounded-md px-2 py-1 text-[10px] font-semibold whitespace-nowrap ${
                  addCategory === c.id
                    ? 'bg-[#3B82F6] text-white'
                    : 'bg-[#0B0D12] text-[#9299AB] hover:text-[#F1F3F9]'
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>
          <div className="grid max-h-52 grid-cols-1 sm:grid-cols-2 gap-1.5 overflow-y-auto studio-scroll pr-1">
            {filteredCatalog.map((fx) => {
              const cat = FX_CATEGORIES.find((c) => c.id === fx.category);
              return (
                <button
                  key={fx.id}
                  type="button"
                  onClick={() => addEffect(fx.id)}
                  className="flex flex-col items-start rounded-lg border border-[#303542] bg-[#0B0D12] px-2.5 py-1.5 text-left transition-colors hover:border-[#3B82F6] hover:bg-[#20242F]"
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-[#F1F3F9] truncate">
                      {fx.name}
                    </span>
                    <span
                      className="text-[9px] font-mono font-semibold shrink-0"
                      style={{ color: cat?.accent ?? '#60A5FA', fontStyle: 'normal' }}
                    >
                      {cat?.short}
                    </span>
                  </div>
                  <span className="text-[9px] text-[#9299AB] line-clamp-1">{fx.description}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Drag-and-Drop FX Rack Chain */}
      {chain.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#303542] bg-[#0B0D12]/60 px-4 py-6 text-center text-xs text-[#9299AB]">
          No insert effects loaded on <span className="text-[#F1F3F9]">{track.name}</span>. Click{' '}
          <strong className="text-[#60A5FA]">Add Effect</strong> or pick a preset from the Preset Library.
        </div>
      ) : (
        <div className={`space-y-2 ${allBypassed ? 'opacity-55' : ''}`}>
          {chain.map((slot, idx) => {
            const def = FX_CATALOG_MAP[slot.effectId];
            if (!def) return null;
            const cat = FX_CATEGORIES.find((c) => c.id === def.category);
            const isOpen = expandedId === slot.id;
            const isDragTarget = dragOverIndex === idx && dragIndex !== idx;

            return (
              <div
                key={slot.id}
                draggable
                onDragStart={() => setDragIndex(idx)}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (dragOverIndex !== idx) setDragOverIndex(idx);
                }}
                onDragLeave={() => {
                  if (dragOverIndex === idx) setDragOverIndex(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  if (dragIndex !== null && dragIndex !== idx) {
                    moveSlot(dragIndex, idx);
                  }
                  setDragIndex(null);
                  setDragOverIndex(null);
                }}
                onDragEnd={() => {
                  setDragIndex(null);
                  setDragOverIndex(null);
                }}
                className={`rounded-xl border studio-rack-panel transition-all ${
                  isDragTarget
                    ? 'border-[#3B82F6] ring-1 ring-[#3B82F6]/60'
                    : slot.enabled
                      ? 'border-[#303542]'
                      : 'border-[#303542]/60 opacity-65'
                }`}
              >
                {/* Slot Header */}
                <div className="flex items-center justify-between gap-2 px-2.5 py-2.5 sm:py-2">
                  <div className="flex min-w-0 items-center gap-2 sm:gap-1.5">
                    <span
                      className="hidden sm:inline cursor-grab text-[#646D82] hover:text-[#F1F3F9] active:cursor-grabbing"
                      title="Drag to reorder effect in signal chain"
                    >
                      <GripVertical className="h-3.5 w-3.5" />
                    </span>
                    <button
                      type="button"
                      onClick={() => toggleSlot(slot.id)}
                      className={`flex h-8 w-8 sm:h-5 sm:w-5 shrink-0 items-center justify-center rounded-lg sm:rounded-md border transition-colors ${
                        slot.enabled
                          ? 'border-[#22C55E]/70 bg-[#22C55E]/20 text-[#22C55E]'
                          : 'border-[#303542] bg-[#0B0D12] text-[#646D82]'
                      }`}
                      title={slot.enabled ? 'Bypass effect' : 'Enable effect'}
                    >
                      <Power className="h-3.5 w-3.5 sm:h-3 sm:w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setExpandedId(isOpen ? null : slot.id)}
                      className="flex min-w-0 items-center gap-1.5 text-left"
                    >
                      <span
                        className="font-mono text-[10px] sm:text-[9px] font-semibold px-1.5 py-0.5 rounded bg-[#0B0D12]"
                        style={{ color: cat?.accent ?? '#60A5FA', fontStyle: 'normal' }}
                      >
                        {idx + 1}
                      </span>
                      <span className="truncate text-xs font-semibold text-[#F1F3F9]">
                        {def.name}
                      </span>
                      {!compact && (
                        <span className="hidden sm:inline text-[10px] text-[#646D82] shrink-0">
                          {cat?.label}
                        </span>
                      )}
                    </button>
                  </div>

                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveSlot(idx, idx - 1)}
                      className="flex h-8 w-8 sm:h-auto sm:w-auto items-center justify-center rounded-lg sm:rounded p-1 text-[#9299AB] hover:bg-[#20242F] hover:text-[#F1F3F9] disabled:opacity-25"
                      title="Move earlier in chain"
                    >
                      <ArrowUp className="h-3.5 w-3.5 sm:h-3 sm:w-3" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === chain.length - 1}
                      onClick={() => moveSlot(idx, idx + 1)}
                      className="flex h-8 w-8 sm:h-auto sm:w-auto items-center justify-center rounded-lg sm:rounded p-1 text-[#9299AB] hover:bg-[#20242F] hover:text-[#F1F3F9] disabled:opacity-25"
                      title="Move later in chain"
                    >
                      <ArrowDown className="h-3.5 w-3.5 sm:h-3 sm:w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => resetSlot(slot.id)}
                      className="flex h-8 w-8 sm:h-auto sm:w-auto items-center justify-center rounded-lg sm:rounded p-1 text-[#9299AB] hover:bg-[#20242F] hover:text-[#F1F3F9]"
                      title="Reset parameters to default"
                    >
                      <RotateCcw className="h-3.5 w-3.5 sm:h-3 sm:w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeSlot(slot.id)}
                      className="flex h-8 w-8 sm:h-auto sm:w-auto items-center justify-center rounded-lg sm:rounded p-1 text-[#9299AB] hover:bg-[#EF4444]/15 hover:text-[#EF4444]"
                      title="Remove effect"
                    >
                      <Trash2 className="h-3.5 w-3.5 sm:h-3 sm:w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setExpandedId(isOpen ? null : slot.id)}
                      className="flex h-8 w-8 sm:h-auto sm:w-auto items-center justify-center rounded-lg sm:rounded p-1 text-[#9299AB] hover:bg-[#20242F] hover:text-[#F1F3F9]"
                      aria-label={isOpen ? 'Collapse effect' : 'Expand effect'}
                    >
                      {isOpen ? (
                        <ChevronUp className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                      ) : (
                        <ChevronDown className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                      )}
                    </button>
                  </div>
                </div>

                {/* Expanded Parameter Controls */}
                {isOpen && (
                  <div className="border-t border-[#303542]/80 bg-[#0B0D12]/65 px-3 py-3 space-y-2.5">
                    <p className="text-[10px] text-[#9299AB]">{def.description}</p>

                    {/* Knobs */}
                    {def.params.some((p) => !p.control || p.control === 'knob') && (
                      <div className="flex flex-wrap items-start justify-start gap-3.5">
                        {def.params
                          .filter((p) => !p.control || p.control === 'knob')
                          .map((p) => {
                            const val = slot.params[p.key] ?? p.defaultValue;
                            return (
                              <RotaryKnob
                                key={p.key}
                                label={p.label}
                                size={def.params.length === 1 ? 'lg' : 'sm'}
                                accent={def.accent}
                                bipolar={p.bipolar}
                                value={val}
                                min={p.min}
                                max={p.max}
                                step={p.step}
                                defaultValue={p.defaultValue}
                                formatValue={p.format}
                                onChange={(nextVal) => updateSlotParam(slot.id, p.key, nextVal)}
                              />
                            );
                          })}
                      </div>
                    )}

                    {/* Sliders (e.g. Graphic EQ bands) */}
                    {def.params.some((p) => p.control === 'slider') && (
                      <div className="grid grid-cols-1 gap-1.5 pt-1">
                        {def.params
                          .filter((p) => p.control === 'slider')
                          .map((p) => {
                            const val = slot.params[p.key] ?? p.defaultValue;
                            return (
                              <label key={p.key} className="flex items-center gap-2 text-[10px]">
                                <span className="w-12 text-[#9299AB] shrink-0">{p.label}</span>
                                <input
                                  type="range"
                                  min={p.min}
                                  max={p.max}
                                  step={p.step}
                                  value={val}
                                  onChange={(e) =>
                                    updateSlotParam(slot.id, p.key, Number(e.target.value))
                                  }
                                  className="studio-slider flex-1"
                                />
                                <span
                                  className="w-12 text-right font-mono text-[#F1F3F9] tabular-nums shrink-0"
                                  style={{ fontStyle: 'normal' }}
                                >
                                  {p.format ? p.format(val) : val}
                                </span>
                              </label>
                            );
                          })}
                      </div>
                    )}

                    {/* Selects & Toggles */}
                    {def.params.some((p) => p.control === 'select' || p.control === 'toggle') && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {def.params
                          .filter((p) => p.control === 'select')
                          .map((p) => (
                            <label key={p.key} className="flex items-center gap-1.5 text-[10px] text-[#9299AB]">
                              <span>{p.label}</span>
                              <select
                                value={Math.round(slot.params[p.key] ?? p.defaultValue)}
                                onChange={(e) =>
                                  updateSlotParam(slot.id, p.key, Number(e.target.value))
                                }
                                className="h-7 rounded-lg border border-[#303542] bg-[#151821] px-2 text-[11px] text-[#F1F3F9] focus:border-[#3B82F6] focus:outline-none"
                              >
                                {(p.options ?? []).map((opt) => (
                                  <option key={opt.value} value={opt.value} className="bg-[#151821]">
                                    {opt.label}
                                  </option>
                                ))}
                              </select>
                            </label>
                          ))}
                        {def.params
                          .filter((p) => p.control === 'toggle')
                          .map((p) => {
                            const active = (slot.params[p.key] ?? p.defaultValue) >= 0.5;
                            return (
                              <button
                                key={p.key}
                                type="button"
                                onClick={() => updateSlotParam(slot.id, p.key, active ? 0 : 1)}
                                className={`h-7 rounded-lg border px-2.5 text-[10px] font-semibold transition-colors ${
                                  active
                                    ? 'border-[#3B82F6] bg-[#3B82F6]/20 text-[#F1F3F9]'
                                    : 'border-[#303542] bg-[#151821] text-[#9299AB]'
                                }`}
                              >
                                {p.label}: {active ? 'ON' : 'OFF'}
                              </button>
                            );
                          })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {chain.length > 0 && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => commitChain([])}
            className="text-[10px] text-[#646D82] hover:text-[#EF4444] transition-colors"
          >
            Clear All Effects ({chain.length})
          </button>
        </div>
      )}
    </div>
  );
};
