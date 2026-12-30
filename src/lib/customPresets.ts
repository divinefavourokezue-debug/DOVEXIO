import { Track } from '../types/studio';
import { generateId } from './musicTheory';
import { FxPresetCategory, TrackFxPreset } from './presetLibrary';
import { triggerDownload } from './wavExporter';

import type { FxSlot } from '../types/fx';
import type { EnhancedFxPreset } from '../types/fx';

export interface CustomTrackFxPreset extends TrackFxPreset {
  isCustom: true;
  createdAt: number;
  updatedAt: number;
  fxBypass?: {
    denoise?: boolean;
    gate?: boolean;
    eq?: boolean;
    comp?: boolean;
    color?: boolean;
    space?: boolean;
  };
  gate?: Track['gate'];
  denoiser?: Track['denoiser'];
  sidechain?: Track['sidechain'];
  fxChain?: FxSlot[];
  fxMix?: number;
}

const STORAGE_KEY = 'stemline.customFxPresets.v1';

export function isCustomPresetId(id: string | undefined): boolean {
  return Boolean(id && id.startsWith('usr_'));
}

export function loadCustomPresets(): CustomTrackFxPreset[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is CustomTrackFxPreset => Boolean(item?.id && item?.name && item?.eq && item?.comp))
      .map((item) => ({
        ...item,
        isCustom: true as const,
        fx: item.fx ?? { saturation: 0, chorus: 0, lofiTone: 0 },
        reverbSend: typeof item.reverbSend === 'number' ? item.reverbSend : 0,
        delaySend: typeof item.delaySend === 'number' ? item.delaySend : 0,
      }))
      .sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    return [];
  }
}

function persist(list: CustomTrackFxPreset[]): CustomTrackFxPreset[] {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage quota errors gracefully
  }
  return list;
}

const DEFAULT_DISABLED_GATE = {
  enabled: false,
  thresholdDb: -42,
  releaseMs: 140,
};

const DEFAULT_DISABLED_SIDECHAIN = {
  enabled: false,
  amount: 0,
  releaseMs: 170,
};

const DEFAULT_DISABLED_DENOISER = {
  enabled: false,
  amount: 0.65,
  sensitivity: 0.55,
  preserveVoice: 0.72,
  rumbleCut: true,
};

export function cloneVocalSettings(vocal: NonNullable<Track['vocal']>): NonNullable<Track['vocal']> {
  return {
    ...vocal,
    autoPitch: vocal.autoPitch ? { ...vocal.autoPitch } : undefined,
  };
}

/**
 * Builds a complete, deterministic track patch when applying any preset.
 * Explicitly resets optional modules (gate, sidechain, denoiser, and vocal.autoPitch)
 * so previous preset state never stays stuck active after switching presets.
 */
export function buildTrackPresetPatch(
  track: Track,
  preset: TrackFxPreset | CustomTrackFxPreset | EnhancedFxPreset
): Partial<Track> {
  const isRawPreset = preset.id === 'vox_raw_clean';
  const presetBypass =
    'fxBypass' in preset && preset.fxBypass ? { ...preset.fxBypass } : undefined;
  const presetGate =
    'gate' in preset && preset.gate ? { ...preset.gate } : undefined;
  const presetSc =
    'sidechain' in preset && preset.sidechain ? { ...preset.sidechain } : undefined;
  const presetDenoiser =
    'denoiser' in preset && preset.denoiser ? { ...preset.denoiser } : undefined;
  const presetChain =
    'fxChain' in preset && Array.isArray(preset.fxChain)
      ? preset.fxChain.map((slot) => ({ ...slot, params: { ...slot.params } }))
      : undefined;
  const presetMix =
    'fxMix' in preset && typeof preset.fxMix === 'number' ? preset.fxMix : undefined;

  const patch: Partial<Track> = {
    eq: { ...preset.eq },
    comp: { ...preset.comp },
    fx: { ...preset.fx },
    fxBypass: presetBypass ?? {
      denoise: false,
      gate: false,
      eq: false,
      comp: false,
      color: false,
      space: false,
    },
    gate: isRawPreset ? { ...DEFAULT_DISABLED_GATE } : (presetGate ?? { ...DEFAULT_DISABLED_GATE }),
    sidechain: isRawPreset ? { ...DEFAULT_DISABLED_SIDECHAIN } : (presetSc ?? { ...DEFAULT_DISABLED_SIDECHAIN }),
    denoiser: isRawPreset ? { ...DEFAULT_DISABLED_DENOISER } : (presetDenoiser ?? { ...DEFAULT_DISABLED_DENOISER }),
    fxChain: isRawPreset ? [] : (presetChain ?? []),
    fxMix: presetMix ?? 1,
    fxAllBypassed: isRawPreset,
    reverbSend: preset.reverbSend,
    delaySend: preset.delaySend,
    fxPresetId: preset.id,
    fxPresetName: isRawPreset ? 'Raw Voice' : preset.name,
  };

  if (track.type === 'vocal') {
    if (preset.vocal) {
      patch.vocal = cloneVocalSettings(preset.vocal);
      if (isRawPreset) {
        patch.vocal.pitchCorrectEnabled = false;
      }
    } else if (isRawPreset && track.vocal) {
      patch.vocal = {
        ...track.vocal,
        pitchCorrectEnabled: false,
        autoPitch: undefined,
      };
    }
  }

  return patch;
}

export function createCustomPresetFromTrack(
  track: Track,
  meta: {
    name: string;
    category: FxPresetCategory;
    genre: string;
    description: string;
  }
): CustomTrackFxPreset {
  const now = Date.now();
  return {
    id: generateId('usr'),
    name: meta.name.trim() || 'Untitled Preset',
    category: meta.category,
    genre: meta.genre.trim() || 'Custom',
    description: meta.description.trim() || `Custom FX chain saved from ${track.name}.`,
    eq: { ...track.eq },
    comp: { ...track.comp },
    fx: {
      saturation: track.fx?.saturation ?? 0,
      chorus: track.fx?.chorus ?? 0,
      lofiTone: track.fx?.lofiTone ?? 0,
    },
    fxBypass: track.fxBypass ? { ...track.fxBypass } : undefined,
    gate: track.gate ? { ...track.gate } : undefined,
    denoiser: track.denoiser ? { ...track.denoiser } : undefined,
    sidechain: track.sidechain ? { ...track.sidechain } : undefined,
    reverbSend: track.reverbSend,
    delaySend: track.delaySend,
    vocal: track.vocal ? cloneVocalSettings(track.vocal) : undefined,
    fxChain: track.fxChain ? track.fxChain.map((s) => ({ ...s, params: { ...s.params } })) : undefined,
    fxMix: track.fxMix,
    isCustom: true,
    createdAt: now,
    updatedAt: now,
  };
}

export function addCustomPreset(
  current: CustomTrackFxPreset[],
  preset: CustomTrackFxPreset
): CustomTrackFxPreset[] {
  return persist([preset, ...current.filter((p) => p.id !== preset.id)]);
}

export function updateCustomPreset(
  current: CustomTrackFxPreset[],
  id: string,
  patch: Partial<CustomTrackFxPreset>
): CustomTrackFxPreset[] {
  const next = current
    .map((p) =>
      p.id === id ? { ...p, ...patch, id: p.id, isCustom: true as const, updatedAt: Date.now() } : p
    )
    .sort((a, b) => b.updatedAt - a.updatedAt);
  return persist(next);
}

export function duplicateCustomPreset(
  current: CustomTrackFxPreset[],
  id: string
): { list: CustomTrackFxPreset[]; copy: CustomTrackFxPreset | null } {
  const target = current.find((p) => p.id === id);
  if (!target) return { list: current, copy: null };
  const now = Date.now();
  const copy: CustomTrackFxPreset = {
    ...target,
    id: generateId('usr'),
    name: `${target.name} Copy`,
    eq: { ...target.eq },
    comp: { ...target.comp },
    fx: { ...target.fx },
    fxBypass: target.fxBypass ? { ...target.fxBypass } : undefined,
    gate: target.gate ? { ...target.gate } : undefined,
    denoiser: target.denoiser ? { ...target.denoiser } : undefined,
    sidechain: target.sidechain ? { ...target.sidechain } : undefined,
    vocal: target.vocal ? cloneVocalSettings(target.vocal) : undefined,
    fxChain: target.fxChain ? target.fxChain.map((s) => ({ ...s, params: { ...s.params } })) : undefined,
    fxMix: target.fxMix,
    createdAt: now,
    updatedAt: now,
  };
  return { list: persist([copy, ...current]), copy };
}

export function removeCustomPreset(
  current: CustomTrackFxPreset[],
  id: string
): CustomTrackFxPreset[] {
  return persist(current.filter((p) => p.id !== id));
}

export function exportCustomPresetsFile(presets: CustomTrackFxPreset[]): void {
  const payload = {
    format: 'stemline-fx-presets',
    version: 1,
    exportedAt: new Date().toISOString(),
    presets,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  triggerDownload(blob, 'stemline-my-presets.json');
}

export async function importCustomPresetsFile(
  file: File,
  current: CustomTrackFxPreset[]
): Promise<{ list: CustomTrackFxPreset[]; importedCount: number }> {
  const text = await file.text();
  const parsed = JSON.parse(text);
  const rawList: unknown[] = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.presets)
      ? parsed.presets
      : [];
  if (rawList.length === 0) {
    throw new Error('No presets found in this file.');
  }

  const validCats: FxPresetCategory[] = ['vocals', 'bass_guitar', 'keys', 'drums', 'creative'];
  const now = Date.now();
  const imported: CustomTrackFxPreset[] = [];

  for (const item of rawList) {
    const rec = item as Partial<CustomTrackFxPreset>;
    if (!rec?.name || !rec?.eq || !rec?.comp) continue;
    imported.push({
      id: generateId('usr'),
      name: String(rec.name).slice(0, 60),
      category: validCats.includes(rec.category as FxPresetCategory)
        ? (rec.category as FxPresetCategory)
        : 'vocals',
      genre: String(rec.genre || 'Imported').slice(0, 32),
      description: String(rec.description || 'Imported custom FX preset.').slice(0, 140),
      eq: {
        lowGain: Number(rec.eq.lowGain) || 0,
        midGain: Number(rec.eq.midGain) || 0,
        midFreq: Number(rec.eq.midFreq) || 1200,
        highGain: Number(rec.eq.highGain) || 0,
        highPassFreq: Number(rec.eq.highPassFreq) || 80,
      },
      comp: {
        enabled: Boolean(rec.comp.enabled),
        threshold: Number(rec.comp.threshold) || -18,
        ratio: Number(rec.comp.ratio) || 3,
        attack: Number(rec.comp.attack) || 0.015,
        release: Number(rec.comp.release) || 0.16,
      },
      fx: {
        saturation: Number(rec.fx?.saturation) || 0,
        chorus: Number(rec.fx?.chorus) || 0,
        lofiTone: Number(rec.fx?.lofiTone) || 0,
      },
      fxBypass: rec.fxBypass ? { ...rec.fxBypass } : undefined,
      gate: rec.gate ? { ...rec.gate } : undefined,
      denoiser: rec.denoiser ? { ...rec.denoiser } : undefined,
      sidechain: rec.sidechain ? { ...rec.sidechain } : undefined,
      reverbSend: Number(rec.reverbSend) || 0,
      delaySend: Number(rec.delaySend) || 0,
      vocal: rec.vocal ? cloneVocalSettings(rec.vocal) : undefined,
      fxChain: Array.isArray(rec.fxChain)
        ? rec.fxChain.map((s) => ({
            id: String(s.id || generateId('fx')),
            effectId: s.effectId,
            enabled: Boolean(s.enabled),
            params: typeof s.params === 'object' && s.params ? { ...s.params } : {},
          }))
        : undefined,
      fxMix: typeof rec.fxMix === 'number' ? Math.max(0, Math.min(1, rec.fxMix)) : undefined,
      isCustom: true,
      createdAt: now,
      updatedAt: now,
    });
  }

  if (imported.length === 0) {
    throw new Error('This file does not contain valid DOVEXIO FX presets.');
  }

  const next = persist([...imported, ...current]);
  return { list: next, importedCount: imported.length };
}
