import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  Clock,
  Copy,
  Download,
  Heart,
  Pencil,
  Play,
  Plus,
  Power,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import { AutoPitchGroup, EnhancedFxPreset, FxCategory, FxEffectId } from '../types/fx';
import { MasterSettings, RootKey, SynthSettings, Track } from '../types/studio';
import {
  MASTER_LIBRARY_PRESETS,
  MasterLibraryPreset,
  PresetDrawerCategory,
  SYNTH_TONE_PRESETS,
  SynthTonePreset,
  TRACK_FX_PRESETS,
  TrackFxPreset,
} from '../lib/presetLibrary';
import { CustomTrackFxPreset } from '../lib/customPresets';
import { FX_CATALOG, FX_CATEGORIES, createFxSlot } from '../lib/fxCatalog';
import {
  FX_LIBRARY_PRESETS,
  MASTERING_PROFILES,
  loadFavoriteFxPresetIds,
  loadRecentFxPresetIds,
  pushRecentFxPresetId,
  toggleFavoriteFxPresetId,
} from '../lib/fxPresetsCatalog';
import {
  AUTOPITCH_EFFECTS,
  AUTOPITCH_GROUPS,
  createDefaultAutoPitchSettings,
  detectVocalKeyFromBuffer,
} from '../lib/autoPitchCatalog';
import { ROOT_KEYS } from '../lib/musicTheory';
import { audioEngine } from '../lib/audioEngine';
import { FxChainEditor } from './FxChainEditor';
import { RotaryKnob } from './RotaryKnob';

type SuiteTab =
  | 'presets'
  | 'fx'
  | 'autopitch'
  | 'mastering'
  | 'mine'
  | 'recent'
  | 'favorites';

interface PresetLibraryDrawerProps {
  selectedTrack: Track | undefined;
  activeMasterPresetName: string | undefined;
  masterSettings?: MasterSettings;
  projectRootKey?: RootKey;
  customPresets: CustomTrackFxPreset[];
  initialCategory?: PresetDrawerCategory;
  onClose: () => void;
  onUpdateTrack?: (trackId: string, patch: Partial<Track>) => void;
  onApplyTrackFx: (preset: TrackFxPreset | CustomTrackFxPreset | EnhancedFxPreset) => void;
  onApplySynthTone: (preset: SynthTonePreset) => void;
  onApplyMasterPreset: (preset: MasterLibraryPreset) => void;
  onUpdateMaster?: (patch: Partial<MasterSettings>) => void;
  onOpenSavePresetModal: (editing?: CustomTrackFxPreset | null) => void;
  onDuplicateCustomPreset: (id: string) => void;
  onDeleteCustomPreset: (id: string) => void;
  onExportCustomPresets: () => void;
  onImportCustomPresets: (file: File) => void;
}

const SUITE_TABS: Array<{ id: SuiteTab; label: string }> = [
  { id: 'presets', label: 'Presets' },
  { id: 'fx', label: 'FX Rack' },
  { id: 'autopitch', label: 'AutoPitch' },
  { id: 'mastering', label: 'Master' },
  { id: 'mine', label: 'My Presets' },
  { id: 'recent', label: 'Recent' },
  { id: 'favorites', label: 'Favs' },
];

const PRESET_CATS: Array<{ id: PresetDrawerCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'vocals', label: 'Vocals' },
  { id: 'bass_guitar', label: 'Bass/Gtr' },
  { id: 'keys', label: 'Keys' },
  { id: 'drums', label: 'Drums' },
  { id: 'creative', label: 'Creative' },
  { id: 'synth', label: 'Synth' },
  { id: 'master', label: 'Master' },
];

const FX_TAG_LABELS: Record<TrackFxPreset['category'], string> = {
  vocals: 'Vocal',
  bass_guitar: 'Bass/Gtr',
  keys: 'Keys',
  drums: 'Drums',
  creative: 'FX',
};

function summarizePreset(preset: TrackFxPreset | EnhancedFxPreset): string {
  if ('fxChain' in preset && preset.fxChain.length > 0) {
    return `${preset.fxChain.length} FX · ${preset.fxChain
      .slice(0, 3)
      .map((s) => s.effectId.replace('ok_', '').replace(/_/g, ' '))
      .join(' · ')}`;
  }
  const parts: string[] = [];
  if (preset.vocal?.pitchCorrectEnabled) parts.push('Tune');
  if (preset.comp.enabled) parts.push('Comp');
  if (preset.fx.saturation >= 0.25) parts.push('Drive');
  if (preset.fx.chorus >= 0.2) parts.push('Chorus');
  if (preset.reverbSend >= 0.2) parts.push(`Rev ${Math.round(preset.reverbSend * 100)}%`);
  if (preset.delaySend >= 0.2) parts.push(`Dly ${Math.round(preset.delaySend * 100)}%`);
  return parts.length > 0 ? parts.slice(0, 4).join(' · ') : 'Clean EQ';
}

export const PresetLibraryDrawer: React.FC<PresetLibraryDrawerProps> = ({
  selectedTrack,
  activeMasterPresetName,
  masterSettings,
  projectRootKey = 'C',
  customPresets,
  initialCategory = 'all',
  onClose,
  onUpdateTrack,
  onApplyTrackFx,
  onApplySynthTone,
  onApplyMasterPreset,
  onUpdateMaster,
  onOpenSavePresetModal,
  onDuplicateCustomPreset,
  onDeleteCustomPreset,
  onExportCustomPresets,
  onImportCustomPresets,
}) => {
  const initialTab: SuiteTab =
    initialCategory === 'mine'
      ? 'mine'
      : initialCategory === 'master'
        ? 'mastering'
        : 'presets';

  const [activeTab, setActiveTab] = useState<SuiteTab>(initialTab);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<PresetDrawerCategory>(
    initialCategory === 'mine' || initialCategory === 'master' ? 'all' : initialCategory
  );
  const [fxCat, setFxCat] = useState<FxCategory | 'all'>('all');
  const [apGroup, setApGroup] = useState<AutoPitchGroup | 'all'>('all');
  const [favIds, setFavIds] = useState<string[]>(() => loadFavoriteFxPresetIds());
  const [recentIds, setRecentIds] = useState<string[]>(() => loadRecentFxPresetIds());
  const [lastAppliedId, setLastAppliedId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [previewBackup, setPreviewBackup] = useState<Partial<Track> | null>(null);
  const [detectStatus, setDetectStatus] = useState<string | null>(null);
  const importInputRef = useRef<HTMLInputElement>(null);

  const q = query.trim().toLowerCase();

  const allLibraryPresets = useMemo<Array<EnhancedFxPreset | TrackFxPreset>>(
    () => [...FX_LIBRARY_PRESETS, ...TRACK_FX_PRESETS],
    []
  );

  const handleToggleFav = (id: string) => {
    setFavIds(toggleFavoriteFxPresetId(id));
  };

  const applyWithHistory = (
    preset: TrackFxPreset | CustomTrackFxPreset | EnhancedFxPreset,
    keepPreview = false
  ) => {
    if (!keepPreview) {
      setPreviewBackup(null);
      setRecentIds(pushRecentFxPresetId(preset.id));
    }
    onApplyTrackFx(preset);
    setLastAppliedId(preset.id);
  };

  const startPreview = (preset: TrackFxPreset | CustomTrackFxPreset | EnhancedFxPreset) => {
    if (!selectedTrack) return;
    if (!previewBackup) {
      setPreviewBackup({
        eq: { ...selectedTrack.eq },
        comp: { ...selectedTrack.comp },
        fx: selectedTrack.fx ? { ...selectedTrack.fx } : undefined,
        reverbSend: selectedTrack.reverbSend,
        delaySend: selectedTrack.delaySend,
        fxChain: selectedTrack.fxChain ? selectedTrack.fxChain.map((s) => ({ ...s, params: { ...s.params } })) : undefined,
        fxMix: selectedTrack.fxMix,
        fxPresetId: selectedTrack.fxPresetId,
        fxPresetName: selectedTrack.fxPresetName,
        fxBypass: selectedTrack.fxBypass ? { ...selectedTrack.fxBypass } : undefined,
        fxAllBypassed: selectedTrack.fxAllBypassed,
        gate: selectedTrack.gate ? { ...selectedTrack.gate } : undefined,
        denoiser: selectedTrack.denoiser ? { ...selectedTrack.denoiser } : undefined,
        sidechain: selectedTrack.sidechain ? { ...selectedTrack.sidechain } : undefined,
        vocal: selectedTrack.vocal ? { ...selectedTrack.vocal } : undefined,
      });
    }
    applyWithHistory(preset, true);
  };

  const revertPreview = () => {
    if (selectedTrack && previewBackup && onUpdateTrack) {
      onUpdateTrack(selectedTrack.id, previewBackup);
    }
    setPreviewBackup(null);
  };

  const filteredPresets = useMemo(() => {
    return allLibraryPresets.filter((p) => {
      if (category !== 'all' && category !== 'synth' && category !== 'master' && p.category !== category) {
        return false;
      }
      if (category === 'synth' || category === 'master') return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.genre.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        FX_TAG_LABELS[p.category].toLowerCase().includes(q)
      );
    });
  }, [allLibraryPresets, category, q]);

  const filteredSynth = useMemo(() => {
    if (category !== 'all' && category !== 'synth') return [];
    return SYNTH_TONE_PRESETS.filter((p) => {
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.group.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q)
      );
    });
  }, [category, q]);

  const filteredMasterLib = useMemo(() => {
    if (category !== 'all' && category !== 'master') return [];
    return MASTER_LIBRARY_PRESETS.filter((p) => {
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.genre.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q)
      );
    });
  }, [category, q]);

  const filteredCustom = useMemo(() => {
    return customPresets.filter((p) => {
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.genre.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q)
      );
    });
  }, [customPresets, q]);

  const filteredFxCatalog = useMemo(() => {
    return FX_CATALOG.filter((fx) => {
      if (fxCat !== 'all' && fx.category !== fxCat) return false;
      if (!q) return true;
      return (
        fx.name.toLowerCase().includes(q) ||
        fx.description.toLowerCase().includes(q) ||
        fx.category.toLowerCase().includes(q)
      );
    });
  }, [fxCat, q]);

  const filteredAutoPitch = useMemo(() => {
    return AUTOPITCH_EFFECTS.filter((ef) => {
      if (apGroup !== 'all' && ef.group !== apGroup) return false;
      if (!q) return true;
      return (
        ef.name.toLowerCase().includes(q) ||
        ef.description.toLowerCase().includes(q) ||
        ef.group.toLowerCase().includes(q)
      );
    });
  }, [apGroup, q]);

  const recentPresets = useMemo(() => {
    const all = [...customPresets, ...allLibraryPresets];
    return recentIds
      .map((id) => all.find((p) => p.id === id))
      .filter((p): p is TrackFxPreset | CustomTrackFxPreset | EnhancedFxPreset => Boolean(p));
  }, [allLibraryPresets, customPresets, recentIds]);

  const favoritePresets = useMemo(() => {
    const all = [...customPresets, ...allLibraryPresets];
    return favIds
      .map((id) => all.find((p) => p.id === id))
      .filter((p): p is TrackFxPreset | CustomTrackFxPreset | EnhancedFxPreset => Boolean(p));
  }, [allLibraryPresets, customPresets, favIds]);

  const addEffectToTrack = (effectId: FxEffectId) => {
    if (!selectedTrack || !onUpdateTrack) return;
    const nextChain = [...(selectedTrack.fxChain ?? []), createFxSlot(effectId)];
    onUpdateTrack(selectedTrack.id, {
      fxChain: nextChain,
      fxAllBypassed: false,
    });
    setLastAppliedId(effectId);
  };

  const auditionSynth = (settings: SynthSettings) => {
    void audioEngine.auditionSynthNote(60, settings, 0.65, 0.45);
    void audioEngine.auditionSynthNote(63, settings, 0.55, 0.45);
    void audioEngine.auditionSynthNote(67, settings, 0.55, 0.45);
  };

  const activeAutoPitch =
    selectedTrack?.vocal?.autoPitch ??
    createDefaultAutoPitchSettings('classic', projectRootKey, 'minor');

  const patchAutoPitch = (patch: Partial<typeof activeAutoPitch>) => {
    if (!selectedTrack || !onUpdateTrack) return;
    const baseVocal = selectedTrack.vocal ?? {
      presetId: 'studio_warm' as const,
      drive: 0.14,
      pitchCorrectEnabled: true,
      retuneSpeed: 0.2,
      humanize: 0.25,
      pitchMix: 0.9,
      doubler: 0.1,
      deEssFreq: 6800,
      deEssGain: -3,
    };
    const nextAp = { ...activeAutoPitch, ...patch };
    onUpdateTrack(selectedTrack.id, {
      fxAllBypassed: false,
      vocal: {
        ...baseVocal,
        pitchCorrectEnabled: true,
        retuneSpeed: nextAp.retuneSpeed,
        pitchMix: nextAp.wetDry,
        autoPitch: nextAp,
      },
    });
  };

  const handleAutoDetectKey = () => {
    if (!selectedTrack) return;
    const audioClip = selectedTrack.clips.find((c) => c.type === 'audio' && c.audio);
    if (!audioClip?.audio) {
      setDetectStatus('Add or record a vocal clip first.');
      return;
    }
    const buf = audioEngine.getAssetBuffer(audioClip.audio.assetId);
    if (!buf) {
      setDetectStatus('Clip audio buffer is still loading.');
      return;
    }
    const result = detectVocalKeyFromBuffer(buf);
    patchAutoPitch({ vocalKey: result.key, scaleMode: result.scaleMode });
    setDetectStatus(`Detected ${result.key} ${result.scaleMode} (${Math.round(result.confidence * 100)}%)`);
  };

  const renderPresetRow = (preset: TrackFxPreset | CustomTrackFxPreset | EnhancedFxPreset) => {
    const applied =
      lastAppliedId === preset.id || selectedTrack?.fxPresetId === preset.id;
    const isFav = favIds.includes(preset.id);
    const isCustom = 'isCustom' in preset && preset.isCustom;
    const confirming = confirmDeleteId === preset.id;

    return (
      <div
        key={preset.id}
        className="px-3.5 py-3 sm:px-3 sm:py-2.5 hover:bg-[#20242F]/70 transition-colors space-y-2 sm:space-y-1.5"
      >
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-start sm:justify-between sm:gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => handleToggleFav(preset.id)}
                className={`flex h-8 w-8 sm:h-auto sm:w-auto -ml-1.5 sm:ml-0 items-center justify-center rounded-lg sm:rounded-none shrink-0 transition-colors ${
                  isFav ? 'text-[#EF4444]' : 'text-[#646D82] hover:text-[#F1F3F9]'
                }`}
                aria-label={isFav ? 'Remove from favorites' : 'Add to favorites'}
              >
                <Heart className={`h-4 w-4 sm:h-3 sm:w-3 ${isFav ? 'fill-current' : ''}`} />
              </button>
              <span className="truncate text-sm sm:text-xs font-semibold text-[#F1F3F9]">
                {preset.name}
              </span>
              <span className="text-[11px] sm:text-[10px] text-[#646D82] shrink-0">{preset.genre}</span>
            </div>
            <p className="mt-0.5 text-xs sm:text-[10px] leading-snug text-[#9299AB] line-clamp-2">
              {preset.description}
            </p>
            <div className="mt-1 font-mono text-[10px] sm:text-[9px] text-[#60A5FA]/90 tabular-nums" style={{ fontStyle: 'normal' }}>
              {summarizePreset(preset)}
            </div>
          </div>

          <div className="flex items-center gap-2 sm:flex-col sm:items-stretch sm:gap-1 shrink-0">
            <button
              type="button"
              disabled={!selectedTrack}
              onClick={() => applyWithHistory(preset)}
              className={`flex h-10 sm:h-6.5 flex-1 sm:flex-initial items-center justify-center gap-1.5 sm:gap-1 rounded-xl sm:rounded-lg border px-3 sm:px-2.5 text-xs sm:text-[10px] font-semibold transition-colors disabled:opacity-35 ${
                applied
                  ? 'border-[#22C55E] bg-[#22C55E]/15 text-[#22C55E]'
                  : 'border-[#303542] bg-[#0B0D12] text-[#F1F3F9] hover:border-[#3B82F6]'
              }`}
            >
              {applied ? <Check className="h-3.5 w-3.5 sm:h-3 sm:w-3" /> : null}
              <span>{applied ? 'Active' : 'Apply'}</span>
            </button>
            {selectedTrack && onUpdateTrack && (
              <button
                type="button"
                onClick={() => startPreview(preset)}
                className="flex h-10 sm:h-5.5 flex-1 sm:flex-initial items-center justify-center rounded-xl sm:rounded-md border border-[#303542] bg-[#151821] px-3 sm:px-2 text-xs sm:text-[9px] font-medium text-[#9299AB] hover:border-[#3B82F6] hover:text-[#F1F3F9]"
              >
                Preview
              </button>
            )}
          </div>
        </div>

        {isCustom && (
          <div className="grid grid-cols-3 sm:flex items-center gap-1.5 pt-0.5">
            <button
              type="button"
              onClick={() => onOpenSavePresetModal(preset)}
              className="flex h-9 sm:h-auto items-center justify-center gap-1 rounded-lg sm:rounded border border-[#303542] bg-[#0B0D12] px-2 py-1 sm:py-0.5 text-xs sm:text-[10px] text-[#9299AB] hover:border-[#3B82F6] hover:text-[#F1F3F9]"
            >
              <Pencil className="h-3 w-3 sm:h-2.5 sm:w-2.5" />
              <span>Edit</span>
            </button>
            <button
              type="button"
              onClick={() => onDuplicateCustomPreset(preset.id)}
              className="flex h-9 sm:h-auto items-center justify-center gap-1 rounded-lg sm:rounded border border-[#303542] bg-[#0B0D12] px-2 py-1 sm:py-0.5 text-xs sm:text-[10px] text-[#9299AB] hover:border-[#3B82F6] hover:text-[#F1F3F9]"
            >
              <Copy className="h-3 w-3 sm:h-2.5 sm:w-2.5" />
              <span>Duplicate</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (confirming) {
                  onDeleteCustomPreset(preset.id);
                  setConfirmDeleteId(null);
                } else {
                  setConfirmDeleteId(preset.id);
                }
              }}
              className={`flex h-9 sm:h-auto items-center justify-center gap-1 rounded-lg sm:rounded border px-2 py-1 sm:py-0.5 text-xs sm:text-[10px] transition-colors ${
                confirming
                  ? 'border-[#FF4057] bg-[#FF4057] font-semibold text-white'
                  : 'border-[#303542] bg-[#0B0D12] text-[#9299AB] hover:border-[#FF4057]/60 hover:text-[#FF4057]'
              }`}
            >
              <Trash2 className="h-3 w-3 sm:h-2.5 sm:w-2.5" />
              <span>{confirming ? 'Confirm' : 'Delete'}</span>
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <aside className="flex h-full min-h-0 w-full md:w-[390px] shrink-0 flex-col md:border-l border-[#303542] bg-[#151821]">
      {/* Header */}
      <div className="flex shrink-0 items-center justify-between border-b border-[#303542] px-4 py-2.5 sm:px-3.5">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <Sparkles className="h-4 w-4 sm:h-3.5 sm:w-3.5 text-[#3B82F6]" />
            <h2 className="font-display text-base sm:text-sm font-semibold text-[#F1F3F9]">
              FX &amp; Preset Suite
            </h2>
          </div>
          <p className="truncate text-xs sm:text-[10px] text-[#9299AB]">
            {activeTab === 'mastering'
              ? 'Target: Master Bus (8 Profiles)'
              : selectedTrack
                ? `Target: ${selectedTrack.name} · ${(selectedTrack.fxChain?.length ?? 0)} FX active`
                : 'Select a track to apply live FX'}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="flex h-9 w-9 sm:h-auto sm:w-auto items-center justify-center rounded-xl sm:rounded-lg p-1.5 text-[#9299AB] hover:bg-[#20242F] hover:text-[#F1F3F9]"
          aria-label="Close FX and preset suite"
        >
          <X className="h-5 w-5 sm:h-4 sm:w-4" />
        </button>
      </div>

      {/* Preview Revert Banner */}
      {previewBackup && (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[#F59E0B]/40 bg-[#F59E0B]/12 px-3.5 py-2 sm:py-1.5 text-xs sm:text-[10px]">
          <span className="text-[#F1F3F9]">Previewing preset (non-destructive)</span>
          <div className="flex items-center gap-2 sm:gap-1.5">
            <button
              type="button"
              onClick={revertPreview}
              className="flex h-8 sm:h-auto items-center gap-1 rounded-lg sm:rounded border border-[#303542] bg-[#0B0D12] px-3 sm:px-2 py-1 sm:py-0.5 text-[#F1F3F9] hover:border-[#EF4444]"
            >
              <RotateCcw className="h-3 w-3 sm:h-2.5 sm:w-2.5" />
              <span>Revert</span>
            </button>
            <button
              type="button"
              onClick={() => setPreviewBackup(null)}
              className="h-8 sm:h-auto rounded-lg sm:rounded bg-[#22C55E] px-3 sm:px-2 py-1 sm:py-0.5 font-semibold text-[#0B0D12]"
            >
              Keep
            </button>
          </div>
        </div>
      )}

      {/* Quick 1-Tap Raw Voice Reset (sing raw first, add preset anytime) */}
      {selectedTrack && (selectedTrack.type === 'vocal' || selectedTrack.type === 'audio') && onUpdateTrack && (
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[#303542] bg-[#0B0D12] px-3 py-2">
          <div className="min-w-0">
            <div className="text-[11px] font-semibold text-[#F1F3F9] truncate">
              {selectedTrack.fxAllBypassed || selectedTrack.fxPresetId === 'vox_raw_clean'
                ? 'Raw Voice Active (No FX)'
                : `Active: ${selectedTrack.fxPresetName?.replace(/\s*\*$/, '') || 'Custom Preset'}`}
            </div>
            <div className="text-[10px] text-[#646D82]">
              Record clean raw vocals first or tap any preset below.
            </div>
          </div>
          <button
            type="button"
            onClick={() =>
              onUpdateTrack(selectedTrack.id, {
                fxAllBypassed: true,
                fxPresetId: 'vox_raw_clean',
                fxPresetName: 'Raw Voice',
                reverbSend: 0,
                delaySend: 0,
              })
            }
            className={`h-8 shrink-0 rounded-lg border px-2.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${
              selectedTrack.fxAllBypassed || selectedTrack.fxPresetId === 'vox_raw_clean'
                ? 'border-[#22C55E]/60 bg-[#22C55E]/15 text-[#22C55E]'
                : 'border-[#303542] bg-[#151821] text-[#F1F3F9] hover:border-[#22C55E]/60 hover:text-[#22C55E]'
            }`}
          >
            {selectedTrack.fxAllBypassed || selectedTrack.fxPresetId === 'vox_raw_clean'
              ? 'Raw Voice ✓'
              : 'Use Raw Voice'}
          </button>
        </div>
      )}

      {/* Main Suite Tabs */}
      <div className="flex shrink-0 items-center gap-1.5 sm:gap-1 overflow-x-auto border-b border-[#303542] bg-[#0B0D12] px-3 py-2 sm:px-2.5 sm:py-1.5 studio-scroll snap-x">
        {SUITE_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id)}
            className={`min-h-[36px] sm:min-h-0 rounded-xl sm:rounded-lg px-3 py-1.5 sm:px-2 sm:py-1 text-xs sm:text-[10px] font-semibold transition-colors whitespace-nowrap shrink-0 snap-start ${
              activeTab === t.id
                ? 'bg-[#3B82F6] text-white'
                : 'bg-[#151821] text-[#9299AB] hover:text-[#F1F3F9]'
            }`}
          >
            {t.id === 'favorites' && favIds.length > 0
              ? `${t.label} (${favIds.length})`
              : t.id === 'mine' && customPresets.length > 0
                ? `${t.label} (${customPresets.length})`
                : t.label}
          </button>
        ))}
      </div>

      {/* Toolbar: Search + Save/Import/Export */}
      <div className="shrink-0 border-b border-[#303542] p-3 sm:p-2.5 space-y-2.5 sm:space-y-2">
        <div className="flex items-center gap-2 sm:gap-1.5">
          <button
            type="button"
            disabled={!selectedTrack}
            onClick={() => onOpenSavePresetModal(null)}
            className="flex h-10 sm:h-7 flex-1 items-center justify-center gap-1.5 sm:gap-1 rounded-xl sm:rounded-lg studio-brand-gradient px-3 sm:px-2 text-xs sm:text-[10px] font-semibold text-white hover:brightness-110 disabled:opacity-40 whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5 sm:h-3 sm:w-3" />
            <span>Save Chain</span>
          </button>
          <input
            ref={importInputRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onImportCustomPresets(file);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => importInputRef.current?.click()}
            className="flex h-10 sm:h-7 items-center gap-1.5 sm:gap-1 rounded-xl sm:rounded-lg border border-[#303542] bg-[#20242F] px-3 sm:px-2 text-xs sm:text-[10px] text-[#9299AB] hover:border-[#3B82F6] hover:text-[#F1F3F9]"
          >
            <Upload className="h-3.5 w-3.5 sm:h-3 sm:w-3" />
            <span>Import</span>
          </button>
          <button
            type="button"
            disabled={customPresets.length === 0}
            onClick={onExportCustomPresets}
            className="flex h-10 sm:h-7 items-center gap-1.5 sm:gap-1 rounded-xl sm:rounded-lg border border-[#303542] bg-[#20242F] px-3 sm:px-2 text-xs sm:text-[10px] text-[#9299AB] hover:border-[#3B82F6] hover:text-[#F1F3F9] disabled:opacity-35"
          >
            <Download className="h-3.5 w-3.5 sm:h-3 sm:w-3" />
            <span>Export</span>
          </button>
        </div>

        {(activeTab === 'presets' || activeTab === 'fx' || activeTab === 'autopitch' || activeTab === 'mine') && (
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 sm:left-2.5 top-1/2 h-4 w-4 sm:h-3.5 sm:w-3.5 -translate-y-1/2 text-[#646D82]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                activeTab === 'fx'
                  ? 'Search 42 effects (EQ, BA-2A, Shimmer, Echo...)'
                  : activeTab === 'autopitch'
                    ? 'Search 24 AutoPitch modes...'
                    : 'Search 58+ presets, genres, vibes...'
              }
              className="h-10 sm:h-8 w-full rounded-xl sm:rounded-lg border border-[#303542] bg-[#0B0D12] pl-9 sm:pl-8 pr-3 text-base sm:text-xs text-[#F1F3F9] placeholder:text-[#646D82] focus:border-[#3B82F6] focus:outline-none"
            />
          </div>
        )}

        {activeTab === 'presets' && (
          <div className="flex items-center gap-1.5 sm:gap-1 overflow-x-auto pb-0.5 studio-scroll">
            {PRESET_CATS.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategory(cat.id)}
                className={`min-h-[34px] sm:min-h-0 rounded-lg sm:rounded-md px-3 py-1 sm:px-2 sm:py-0.5 text-xs sm:text-[10px] font-medium whitespace-nowrap shrink-0 ${
                  category === cat.id
                    ? 'bg-[#EF4444] text-white'
                    : 'bg-[#20242F] text-[#9299AB] hover:text-[#F1F3F9]'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>
        )}

        {activeTab === 'fx' && (
          <div className="flex items-center gap-1.5 sm:gap-1 overflow-x-auto pb-0.5 studio-scroll">
            <button
              type="button"
              onClick={() => setFxCat('all')}
              className={`min-h-[34px] sm:min-h-0 rounded-lg sm:rounded-md px-3 py-1 sm:px-2 sm:py-0.5 text-xs sm:text-[10px] font-medium whitespace-nowrap shrink-0 ${
                fxCat === 'all' ? 'bg-[#3B82F6] text-white' : 'bg-[#20242F] text-[#9299AB]'
              }`}
            >
              All (42)
            </button>
            {FX_CATEGORIES.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setFxCat(c.id)}
                className={`min-h-[34px] sm:min-h-0 rounded-lg sm:rounded-md px-3 py-1 sm:px-2 sm:py-0.5 text-xs sm:text-[10px] font-medium whitespace-nowrap shrink-0 ${
                  fxCat === c.id ? 'bg-[#3B82F6] text-white' : 'bg-[#20242F] text-[#9299AB]'
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>
        )}

        {activeTab === 'autopitch' && (
          <div className="flex items-center gap-1.5 sm:gap-1 overflow-x-auto pb-0.5 studio-scroll">
            <button
              type="button"
              onClick={() => setApGroup('all')}
              className={`min-h-[34px] sm:min-h-0 rounded-lg sm:rounded-md px-3 py-1 sm:px-2 sm:py-0.5 text-xs sm:text-[10px] font-medium whitespace-nowrap shrink-0 ${
                apGroup === 'all' ? 'bg-[#3B82F6] text-white' : 'bg-[#20242F] text-[#9299AB]'
              }`}
            >
              All (24)
            </button>
            {AUTOPITCH_GROUPS.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => setApGroup(g.id)}
                className={`min-h-[34px] sm:min-h-0 rounded-lg sm:rounded-md px-3 py-1 sm:px-2 sm:py-0.5 text-xs sm:text-[10px] font-medium whitespace-nowrap shrink-0 ${
                  apGroup === g.id ? 'text-white' : 'bg-[#20242F] text-[#9299AB]'
                }`}
                style={apGroup === g.id ? { backgroundColor: g.color } : undefined}
              >
                {g.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Main Content Area */}
      <div className="flex-1 min-h-0 overflow-y-auto studio-scroll overscroll-contain pb-6 sm:pb-2">
        {/* PRESET LIBRARY TAB */}
        {activeTab === 'presets' && (
          <div className="divide-y divide-[#303542]/70">
            <div className="bg-[#0B0D12] px-3 py-1.5 text-[9px] text-[#9299AB]">
              Independently designed DSP preset profiles — non-destructive &amp; editable.
            </div>
            {filteredPresets.map(renderPresetRow)}
            {filteredSynth.length > 0 && (
              <div>
                <div className="bg-[#0B0D12] px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#646D82]">
                  Synth &amp; Instrument Tones ({filteredSynth.length})
                </div>
                <div className="divide-y divide-[#303542]/60">
                  {filteredSynth.map((preset) => (
                    <div
                      key={preset.id}
                      className="flex items-center gap-2 px-3 py-2.5 hover:bg-[#20242F]/70"
                    >
                      <button
                        type="button"
                        onClick={() => auditionSynth(preset.settings)}
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[#303542] bg-[#0B0D12] text-[#F1F3F9] hover:border-[#EF4444]"
                        aria-label={`Preview ${preset.name}`}
                      >
                        <Play className="h-3 w-3 fill-current ml-0.5" />
                      </button>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-semibold text-[#F1F3F9]">{preset.name}</div>
                        <div className="truncate text-[10px] text-[#9299AB]">{preset.description}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onApplySynthTone(preset)}
                        className="rounded-lg border border-[#303542] bg-[#0B0D12] px-2.5 py-1 text-[10px] font-semibold text-[#F1F3F9] hover:border-[#3B82F6]"
                      >
                        Load
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {filteredMasterLib.length > 0 && (
              <div>
                <div className="bg-[#0B0D12] px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#646D82]">
                  Studio Master Chains ({filteredMasterLib.length})
                </div>
                <div className="divide-y divide-[#303542]/60">
                  {filteredMasterLib.map((preset) => (
                    <div key={preset.id} className="flex items-center justify-between gap-2 px-3 py-2.5">
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-semibold text-[#F1F3F9]">{preset.name}</div>
                        <div className="truncate text-[10px] text-[#9299AB]">{preset.description}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onApplyMasterPreset(preset)}
                        className="rounded-lg border border-[#303542] bg-[#0B0D12] px-2.5 py-1 text-[10px] font-semibold text-[#F1F3F9] hover:border-[#3B82F6]"
                      >
                        Apply
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* FX LIBRARY + DRAG-AND-DROP CHAIN EDITOR TAB */}
        {activeTab === 'fx' && (
          <div className="p-3 space-y-4">
            {selectedTrack && onUpdateTrack && (
              <div className="space-y-2">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#60A5FA]">
                  Active Insert Chain · {selectedTrack.name}
                </div>
                <FxChainEditor
                  track={selectedTrack}
                  compact
                  onUpdateTrack={onUpdateTrack}
                  onSavePreset={() => onOpenSavePresetModal(null)}
                />
              </div>
            )}

            <div className="space-y-1.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#9299AB]">
                Add Effects ({filteredFxCatalog.length})
              </div>
              <div className="grid grid-cols-1 gap-1.5">
                {filteredFxCatalog.map((fx) => {
                  const cat = FX_CATEGORIES.find((c) => c.id === fx.category);
                  return (
                    <div
                      key={fx.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-[#303542] bg-[#0B0D12] px-3 py-2"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-xs font-semibold text-[#F1F3F9]">
                            {fx.name}
                          </span>
                          <span
                            className="text-[9px] font-mono font-semibold shrink-0"
                            style={{ color: cat?.accent ?? '#60A5FA', fontStyle: 'normal' }}
                          >
                            {cat?.short}
                          </span>
                        </div>
                        <p className="text-[10px] text-[#9299AB] line-clamp-1">{fx.description}</p>
                      </div>
                      <button
                        type="button"
                        disabled={!selectedTrack || !onUpdateTrack}
                        onClick={() => addEffectToTrack(fx.id)}
                        className="flex h-9 sm:h-7 items-center gap-1 rounded-xl sm:rounded-lg border border-[#303542] bg-[#151821] px-3 sm:px-2.5 text-xs sm:text-[10px] font-semibold text-[#F1F3F9] hover:border-[#3B82F6] disabled:opacity-35 shrink-0"
                      >
                        <Plus className="h-3.5 w-3.5 sm:h-3 sm:w-3" />
                        <span>Add</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* AUTOPITCH 24-EFFECT ENGINE TAB */}
        {activeTab === 'autopitch' && (
          <div className="p-3 space-y-3">
            {/* Live AutoPitch Controls */}
            <div className="rounded-xl border border-[#303542] studio-rack-panel p-3 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#F1F3F9]">AutoPitch Engine</span>
                <button
                  type="button"
                  disabled={!selectedTrack}
                  onClick={handleAutoDetectKey}
                  className="flex h-6.5 items-center gap-1 rounded-lg border border-[#3B82F6]/60 bg-[#3B82F6]/15 px-2 text-[10px] font-semibold text-[#F1F3F9] hover:bg-[#3B82F6]/25 disabled:opacity-35"
                >
                  <Wand2 className="h-3 w-3 text-[#60A5FA]" />
                  <span>Auto Key</span>
                </button>
              </div>
              {detectStatus && (
                <div className="text-[10px] font-mono text-[#22C55E]" style={{ fontStyle: 'normal' }}>
                  {detectStatus}
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1 text-[10px] text-[#9299AB]">
                  <span>Key</span>
                  <select
                    value={activeAutoPitch.vocalKey}
                    onChange={(e) => patchAutoPitch({ vocalKey: e.target.value as RootKey })}
                    className="h-8 w-full rounded-lg border border-[#303542] bg-[#0B0D12] px-2 text-xs text-[#F1F3F9]"
                  >
                    {ROOT_KEYS.map((k) => (
                      <option key={k} value={k} className="bg-[#151821]">
                        {k}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1 text-[10px] text-[#9299AB]">
                  <span>Scale</span>
                  <select
                    value={activeAutoPitch.scaleMode}
                    onChange={(e) =>
                      patchAutoPitch({ scaleMode: e.target.value as 'major' | 'minor' | 'chromatic' })
                    }
                    className="h-8 w-full rounded-lg border border-[#303542] bg-[#0B0D12] px-2 text-xs text-[#F1F3F9]"
                  >
                    <option value="major" className="bg-[#151821]">Major</option>
                    <option value="minor" className="bg-[#151821]">Minor</option>
                    <option value="chromatic" className="bg-[#151821]">Chromatic</option>
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-1 py-1.5 sm:py-1 justify-items-center">
                <RotaryKnob
                  label="Strength"
                  size="sm"
                  accent="red"
                  value={activeAutoPitch.strength}
                  min={0}
                  max={1}
                  step={0.02}
                  defaultValue={0.9}
                  formatValue={(v) => `${Math.round(v * 100)}%`}
                  onChange={(strength) => patchAutoPitch({ strength })}
                />
                <RotaryKnob
                  label="Retune"
                  size="sm"
                  accent="blue"
                  value={activeAutoPitch.retuneSpeed}
                  min={0}
                  max={1}
                  step={0.02}
                  defaultValue={0.14}
                  formatValue={(v) => (v < 0.15 ? 'Fast' : v < 0.5 ? 'Med' : 'Slow')}
                  onChange={(retuneSpeed) => patchAutoPitch({ retuneSpeed })}
                />
                <RotaryKnob
                  label="Formant"
                  size="sm"
                  accent="violet"
                  bipolar
                  value={activeAutoPitch.formant}
                  min={-12}
                  max={12}
                  step={0.5}
                  defaultValue={0}
                  formatValue={(v) => `${v > 0 ? '+' : ''}${v.toFixed(1)}`}
                  onChange={(formant) => patchAutoPitch({ formant })}
                />
                <RotaryKnob
                  label="Mix"
                  size="sm"
                  accent="cyan"
                  value={activeAutoPitch.wetDry}
                  min={0}
                  max={1}
                  step={0.02}
                  defaultValue={0.9}
                  formatValue={(v) => `${Math.round(v * 100)}%`}
                  onChange={(wetDry) => patchAutoPitch({ wetDry })}
                />
              </div>

              <label className="flex items-center gap-2 text-[10px] text-[#9299AB]">
                <span className="shrink-0">Harmony</span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={activeAutoPitch.harmonyLevel}
                  onChange={(e) => patchAutoPitch({ harmonyLevel: Number(e.target.value) })}
                  className="studio-slider flex-1"
                />
                <span className="w-8 font-mono text-[#F1F3F9] tabular-nums" style={{ fontStyle: 'normal' }}>
                  {Math.round(activeAutoPitch.harmonyLevel * 100)}%
                </span>
              </label>
            </div>

            {/* 24 AutoPitch Mode Cards */}
            <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-2 sm:gap-1.5">
              {filteredAutoPitch.map((ef) => {
                const groupMeta = AUTOPITCH_GROUPS.find((g) => g.id === ef.group);
                const isActive = activeAutoPitch.effectId === ef.id;
                return (
                  <button
                    key={ef.id}
                    type="button"
                    disabled={!selectedTrack || !onUpdateTrack}
                    onClick={() =>
                      patchAutoPitch({
                        effectId: ef.id,
                        ...ef.defaults,
                      })
                    }
                    className={`rounded-xl border p-2.5 text-left transition-all disabled:opacity-40 ${
                      isActive
                        ? 'border-[#3B82F6] bg-[#3B82F6]/18 text-[#F1F3F9]'
                        : 'border-[#303542] bg-[#0B0D12] text-[#9299AB] hover:border-[#3B82F6]/60 hover:text-[#F1F3F9]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="truncate text-xs font-semibold text-[#F1F3F9]">{ef.name}</span>
                      <span
                        className="h-2 w-2 rounded-full shrink-0"
                        style={{ backgroundColor: groupMeta?.color ?? '#3B82F6' }}
                      />
                    </div>
                    <p className="mt-1 text-[9px] leading-snug text-[#9299AB] line-clamp-2">
                      {ef.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* MASTERING 8 PROFILES TAB */}
        {activeTab === 'mastering' && (
          <div className="p-3 space-y-3">
            {masterSettings && onUpdateMaster && (
              <div className="rounded-xl border border-[#303542] studio-rack-panel p-3 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#F1F3F9]">Master Controls</span>
                  <button
                    type="button"
                    onClick={() => onUpdateMaster({ bypassMasterFx: !masterSettings.bypassMasterFx })}
                    className={`flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-semibold ${
                      masterSettings.bypassMasterFx
                        ? 'border-[#303542] bg-[#0B0D12] text-[#9299AB]'
                        : 'border-[#22C55E]/60 bg-[#22C55E]/15 text-[#22C55E]'
                    }`}
                  >
                    <Power className="h-2.5 w-2.5" />
                    <span>{masterSettings.bypassMasterFx ? 'Before (Bypass)' : 'After (Active)'}</span>
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-2 sm:gap-1 justify-items-center">
                  <RotaryKnob
                    label="Intensity"
                    size="sm"
                    accent="red"
                    value={masterSettings.intensity ?? 1}
                    min={0}
                    max={1}
                    step={0.02}
                    defaultValue={1}
                    formatValue={(v) => `${Math.round(v * 100)}%`}
                    onChange={(intensity) => onUpdateMaster({ intensity })}
                  />
                  <RotaryKnob
                    label="In Gain"
                    size="sm"
                    accent="blue"
                    bipolar
                    value={masterSettings.inputGainDb ?? 0}
                    min={-12}
                    max={12}
                    step={0.5}
                    defaultValue={0}
                    formatValue={(v) => `${v > 0 ? '+' : ''}${v.toFixed(1)}dB`}
                    onChange={(inputGainDb) => onUpdateMaster({ inputGainDb })}
                  />
                  <RotaryKnob
                    label="Out Gain"
                    size="sm"
                    accent="emerald"
                    value={masterSettings.makeupGain}
                    min={-3}
                    max={12}
                    step={0.2}
                    defaultValue={2.0}
                    formatValue={(v) => `${v > 0 ? '+' : ''}${v.toFixed(1)}dB`}
                    onChange={(makeupGain) => onUpdateMaster({ makeupGain })}
                  />
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-2">
              {MASTERING_PROFILES.map((mp) => {
                const isActive =
                  masterSettings?.profileId === mp.id || activeMasterPresetName === mp.name;
                return (
                  <button
                    key={mp.id}
                    type="button"
                    onClick={() => {
                      if (onUpdateMaster) {
                        onUpdateMaster({
                          ...mp.settings,
                          profileId: mp.id,
                          presetName: mp.name,
                          intensity: masterSettings?.intensity ?? 1,
                          bypassMasterFx: false,
                        });
                      } else {
                        onApplyMasterPreset({
                          id: mp.id,
                          name: mp.name,
                          genre: mp.tagline,
                          description: mp.description,
                          settings: { ...mp.settings, presetName: mp.name },
                        });
                      }
                    }}
                    className={`rounded-xl border p-2.5 text-left transition-all ${
                      isActive
                        ? 'border-[#3B82F6] bg-[#3B82F6]/15 text-[#F1F3F9]'
                        : 'border-[#303542] bg-[#0B0D12] text-[#9299AB] hover:border-[#3B82F6]/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-bold text-[#F1F3F9]">{mp.name}</span>
                      <span
                        className="font-mono text-[9px] font-semibold"
                        style={{ color: mp.accent, fontStyle: 'normal' }}
                      >
                        {mp.targetLufs} LUFS
                      </span>
                    </div>
                    <div className="mt-0.5 text-[10px] font-medium text-[#60A5FA]">{mp.tagline}</div>
                    <p className="mt-1 text-[9px] leading-snug text-[#9299AB] line-clamp-2">
                      {mp.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* MY PRESETS TAB */}
        {activeTab === 'mine' && (
          <div className="divide-y divide-[#303542]/70">
            {filteredCustom.length === 0 ? (
              <div className="px-4 py-10 text-center text-xs text-[#646D82]">
                No custom presets saved yet. Build an FX chain and click Save Chain.
              </div>
            ) : (
              filteredCustom.map(renderPresetRow)
            )}
          </div>
        )}

        {/* RECENT TAB */}
        {activeTab === 'recent' && (
          <div className="divide-y divide-[#303542]/70">
            {recentPresets.length === 0 ? (
              <div className="flex flex-col items-center gap-2 px-4 py-10 text-center text-xs text-[#646D82]">
                <Clock className="h-5 w-5 opacity-50" />
                <span>Applied presets appear here for quick recall.</span>
              </div>
            ) : (
              recentPresets.map(renderPresetRow)
            )}
          </div>
        )}

        {/* FAVORITES TAB */}
        {activeTab === 'favorites' && (
          <div className="divide-y divide-[#303542]/70">
            {favoritePresets.length === 0 ? (
              <div className="flex flex-col items-center gap-2 px-4 py-10 text-center text-xs text-[#646D82]">
                <Heart className="h-5 w-5 opacity-50" />
                <span>Tap the heart on any preset to pin it here.</span>
              </div>
            ) : (
              favoritePresets.map(renderPresetRow)
            )}
          </div>
        )}
      </div>
    </aside>
  );
};
