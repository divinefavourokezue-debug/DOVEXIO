import React, { useState } from 'react';
import { Save, X } from 'lucide-react';
import { Track } from '../types/studio';
import { FxPresetCategory } from '../lib/presetLibrary';
import { CustomTrackFxPreset } from '../lib/customPresets';

interface SavePresetModalProps {
  track: Track;
  editingPreset?: CustomTrackFxPreset | null;
  onClose: () => void;
  onSave: (meta: {
    name: string;
    category: FxPresetCategory;
    genre: string;
    description: string;
  }) => void;
}

const CATEGORY_OPTIONS: Array<{ id: FxPresetCategory; label: string }> = [
  { id: 'vocals', label: 'Vocals' },
  { id: 'bass_guitar', label: 'Bass & Guitar' },
  { id: 'keys', label: 'Keys & Synth' },
  { id: 'drums', label: 'Drums & Perc' },
  { id: 'creative', label: 'Creative FX' },
];

export const SavePresetModal: React.FC<SavePresetModalProps> = ({
  track,
  editingPreset,
  onClose,
  onSave,
}) => {
  const defaultCategory: FxPresetCategory =
    editingPreset?.category ??
    (track.type === 'vocal'
      ? 'vocals'
      : track.type === 'drum'
        ? 'drums'
        : track.type === 'synth'
          ? 'keys'
          : 'creative');

  const [name, setName] = useState(
    editingPreset?.name ??
      (track.fxPresetName
        ? `${track.fxPresetName.replace(/\s*\*$/, '')} Custom`
        : `${track.name} Chain`)
  );
  const [category, setCategory] = useState<FxPresetCategory>(defaultCategory);
  const [genre, setGenre] = useState(editingPreset?.genre ?? 'Custom');
  const [description, setDescription] = useState(editingPreset?.description ?? '');

  const summaryParts: string[] = [];
  if (track.vocal?.pitchCorrectEnabled) summaryParts.push('Tune ON');
  if (!track.fxBypass?.eq) summaryParts.push('EQ');
  if (!track.fxBypass?.comp && track.comp.enabled) summaryParts.push('Comp');
  if (!track.fxBypass?.color && ((track.vocal?.drive ?? 0) + (track.fx?.saturation ?? 0)) > 0.05) {
    summaryParts.push('Drive');
  }
  if (!track.fxBypass?.color && (track.fx?.lofiTone ?? 0) > 0.05) summaryParts.push('Lo-Fi');
  if (!track.fxBypass?.space && (track.fx?.chorus ?? 0) > 0.05) summaryParts.push('Chorus');
  if (!track.fxBypass?.space && track.reverbSend > 0.05) {
    summaryParts.push(`Rev ${Math.round(track.reverbSend * 100)}%`);
  }
  if (!track.fxBypass?.space && track.delaySend > 0.05) {
    summaryParts.push(`Dly ${Math.round(track.delaySend * 100)}%`);
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onSave({
      name: name.trim(),
      category,
      genre: genre.trim() || 'Custom',
      description: description.trim() || `Saved from ${track.name}.`,
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={editingPreset ? 'Edit Custom Preset' : 'Save FX Preset'}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 p-0 sm:p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92dvh] w-full max-w-md flex-col rounded-t-3xl sm:rounded-2xl border border-[#303542] bg-[#151821] pb-[env(safe-area-inset-bottom)] sm:pb-0 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex justify-center pt-2.5 sm:hidden" aria-hidden="true">
          <div className="h-1 w-10 rounded-full bg-[#303542]" />
        </div>
        <div className="flex items-center justify-between border-b border-[#303542] px-4 py-3.5">
          <div>
            <h2 className="font-display text-sm font-semibold text-[#F1F3F9]">
              {editingPreset ? 'Edit Custom Preset' : 'Save FX Preset'}
            </h2>
            <p className="text-[11px] text-[#9299AB]">
              Stored locally on your device · Zero cloud lock-in
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 sm:h-7 sm:w-7 shrink-0 items-center justify-center rounded-lg text-[#9299AB] hover:bg-[#20242F] hover:text-[#F1F3F9]"
            aria-label="Close save preset modal"
          >
            <X className="h-4.5 w-4.5 sm:h-4 sm:w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto overscroll-contain p-4 space-y-3.5 text-xs">
          <label className="block space-y-1">
            <span className="text-[11px] font-medium text-[#9299AB]">Preset Name</span>
            <input
              type="text"
              autoFocus
              required
              maxLength={48}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Late Night Hook Vocal"
              className="h-10 sm:h-9 w-full rounded-lg border border-[#303542] bg-[#0B0D12] px-3 text-base sm:text-xs text-[#F1F3F9] placeholder:text-[#646D82] focus:border-[#3B82F6] focus:outline-none"
            />
          </label>

          <div className="grid grid-cols-1 min-[380px]:grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-[#9299AB]">Category</span>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as FxPresetCategory)}
                className="h-10 sm:h-9 w-full rounded-lg border border-[#303542] bg-[#0B0D12] px-2.5 text-sm sm:text-xs text-[#F1F3F9] focus:border-[#3B82F6] focus:outline-none"
              >
                {CATEGORY_OPTIONS.map((c) => (
                  <option key={c.id} value={c.id} className="bg-[#151821]">
                    {c.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-[#9299AB]">Genre / Vibe Tag</span>
              <input
                type="text"
                maxLength={24}
                value={genre}
                onChange={(e) => setGenre(e.target.value)}
                placeholder="e.g., Afrobeats, Trap, R&B"
                className="h-10 sm:h-9 w-full rounded-lg border border-[#303542] bg-[#0B0D12] px-3 text-base sm:text-xs text-[#F1F3F9] placeholder:text-[#646D82] focus:border-[#3B82F6] focus:outline-none"
              />
            </label>
          </div>

          <label className="block space-y-1">
            <span className="text-[11px] font-medium text-[#9299AB]">Notes (optional)</span>
            <input
              type="text"
              maxLength={120}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Short note on when to use this chain..."
              className="h-10 sm:h-9 w-full rounded-lg border border-[#303542] bg-[#0B0D12] px-3 text-base sm:text-xs text-[#F1F3F9] placeholder:text-[#646D82] focus:border-[#3B82F6] focus:outline-none"
            />
          </label>

          {!editingPreset && (
            <div className="rounded-lg border border-[#303542] bg-[#0B0D12] px-3 py-2">
              <div className="text-[10px] text-[#646D82]">Chain Snapshot · {track.name}</div>
              <div className="mt-0.5 font-mono text-[10px] text-[#60A5FA]">
                {summaryParts.length > 0 ? summaryParts.join(' · ') : 'Clean Chain'}
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 sm:flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="h-10 sm:h-9 rounded-lg border border-[#303542] bg-[#20242F] px-3.5 text-xs text-[#9299AB] hover:text-[#F1F3F9]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="flex h-10 sm:h-9 items-center justify-center gap-1.5 rounded-lg studio-brand-gradient px-4 text-xs font-semibold text-white shadow-lg shadow-[#2563EB]/25 hover:brightness-110 transition-all"
            >
              <Save className="h-3.5 w-3.5" />
              <span>{editingPreset ? 'Save Changes' : 'Save Preset'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
