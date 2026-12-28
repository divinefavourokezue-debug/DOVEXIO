import {
  DEFAULT_DRUM_ROWS_META,
  DEFAULT_MASTER,
  DrumClipData,
  DrumKitId,
  DrumRow,
  MidiNote,
  Project,
  RootKey,
  SYNTH_PRESETS,
  TRACK_COLORS,
  Track,
  VOCAL_PRESETS,
} from '../types/studio';
import { generateId } from './musicTheory';

export function makeEmptyDrumRows(stepCount: 16 | 32 = 16): DrumRow[] {
  return DEFAULT_DRUM_ROWS_META.map((m) => ({
    id: m.id,
    name: m.name,
    shortName: m.shortName,
    muted: false,
    gain: m.id === 'chh' || m.id === 'ohh' ? 0.85 : 1.0,
    pitch: 0,
    steps: Array.from({ length: stepCount }, () => ({ active: false, velocity: 0.82 })),
  }));
}

export function buildPresetDrumClip(
  kitId: DrumKitId,
  style: 'trap' | 'house' | 'lofi' | 'pop' | 'empty',
  startBeat = 0,
  color = TRACK_COLORS[3]
): DrumClipData {
  const rows = makeEmptyDrumRows(16);
  const activate = (rowIdx: number, steps: number[], vel = 0.88) => {
    steps.forEach((s) => {
      if (rows[rowIdx]?.steps[s]) {
        rows[rowIdx].steps[s] = { active: true, velocity: vel };
      }
    });
  };

  if (style === 'trap') {
    activate(0, [0, 7, 10], 0.96);
    activate(1, [4, 12], 0.86);
    activate(2, [4, 12], 0.62);
    activate(3, [0, 2, 4, 6, 8, 9, 10, 12, 14, 15], 0.66);
    activate(4, [14], 0.55);
  } else if (style === 'house') {
    activate(0, [0, 4, 8, 12], 0.96);
    activate(2, [4, 12], 0.86);
    activate(3, [3, 7, 11, 15], 0.48);
    activate(4, [2, 6, 10, 14], 0.72);
    activate(5, [6, 13], 0.5);
  } else if (style === 'lofi') {
    activate(0, [0, 6, 10], 0.88);
    activate(1, [4, 12], 0.8);
    activate(3, [0, 2, 4, 6, 8, 10, 12, 14], 0.56);
    activate(5, [3, 15], 0.48);
  } else if (style === 'pop') {
    activate(0, [0, 6, 8, 14], 0.92);
    activate(1, [4, 12], 0.84);
    activate(2, [4, 12], 0.45);
    activate(3, [0, 2, 4, 6, 8, 10, 12, 14], 0.6);
    activate(4, [14], 0.5);
  }
  void startBeat;
  void color;
  return {
    kitId,
    stepCount: 16,
    swing: style === 'lofi' ? 0.14 : style === 'house' ? 0.06 : 0,
    rows,
  };
}

function makeNotes(spec: Array<[number, number, number, number?]>): MidiNote[] {
  return spec.map(([pitch, startBeat, durationBeats, velocity = 0.78]) => ({
    id: generateId('note'),
    pitch,
    startBeat,
    durationBeats,
    velocity,
  }));
}

export function createTrack(type: Track['type'], name: string, colorIndex = 0): Track {
  const color = TRACK_COLORS[colorIndex % TRACK_COLORS.length];
  const base: Track = {
    id: generateId('trk'),
    name,
    type,
    color,
    volumeDb: -1.5,
    pan: 0,
    muted: false,
    solo: false,
    armed: type === 'vocal',
    eq: { lowGain: 0, midGain: 0, midFreq: 1200, highGain: 0, highPassFreq: type === 'vocal' ? 90 : 30 },
    comp: { enabled: type === 'vocal', threshold: -18, ratio: 3.0, attack: 0.015, release: 0.16 },
    reverbSend: type === 'vocal' ? 0.2 : type === 'synth' ? 0.18 : 0.06,
    delaySend: type === 'vocal' ? 0.08 : 0,
    clips: [],
  };

  if (type === 'drum') {
    base.drumKitId = 'trap_808';
    base.clips = [
      {
        id: generateId('clip'),
        name: 'Drum Pattern',
        type: 'drum',
        startBeat: 0,
        durationBeats: 16,
        color,
        drum: buildPresetDrumClip('trap_808', 'trap'),
      },
    ];
  } else if (type === 'synth') {
    base.synth = { ...SYNTH_PRESETS.analog_keys.settings };
  } else if (type === 'vocal') {
    const preset = VOCAL_PRESETS.studio_warm;
    base.eq = { ...preset.eq };
    base.comp = { ...preset.comp };
    base.gate = { enabled: true, thresholdDb: -46, releaseMs: 160 };
    base.reverbSend = preset.reverbSend;
    base.delaySend = preset.delaySend;
    base.vocal = { ...preset.vocal };
  }
  return base;
}

export type TemplateId =
  | 'blank'
  | 'vocal_rec'
  | 'afrobeat'
  | 'trap_banger'
  | 'rnb_session'
  | 'gospel'
  | 'lofi_chill'
  | 'import_instrumental';

export interface ProjectTemplateMeta {
  id: TemplateId;
  name: string;
  genre: string;
  bpm: number;
  key: string;
  rootKey: RootKey;
  scale: Project['scale'];
  description: string;
  accentColor: string;
}

export const PROJECT_TEMPLATES: ProjectTemplateMeta[] = [
  {
    id: 'blank',
    name: 'Blank Studio',
    genre: 'Open',
    bpm: 120,
    key: 'C Minor',
    rootKey: 'C',
    scale: 'minor',
    description: 'Balanced 4-track arrangement ready for fresh recordings, loops, or beats.',
    accentColor: '#3B82F6',
  },
  {
    id: 'vocal_rec',
    name: 'Vocal Recording',
    genre: 'Vocal',
    bpm: 100,
    key: 'Eb Major',
    rootKey: 'Eb',
    scale: 'major',
    description: 'Beat stem lane alongside armed Lead + Double vocal tracks with live AutoPitch.',
    accentColor: '#EF4444',
  },
  {
    id: 'afrobeat',
    name: 'Afrobeat Production',
    genre: 'Afrobeats',
    bpm: 108,
    key: 'G Major',
    rootKey: 'G',
    scale: 'major',
    description: 'Syncopated Lagos rim pocket, warm FM chords, log-bass pulse, and Afrobeat vocal chain.',
    accentColor: '#10B981',
  },
  {
    id: 'trap_banger',
    name: 'Hip-Hop / Trap',
    genre: 'Trap',
    bpm: 138,
    key: 'D Minor',
    rootKey: 'D',
    scale: 'minor',
    description: 'Hard 808 drums, sliding sub bassline, dark bell arpeggio, and Radio Rap lead.',
    accentColor: '#EC4899',
  },
  {
    id: 'rnb_session',
    name: 'R&B',
    genre: 'R&B',
    bpm: 94,
    key: 'C Minor',
    rootKey: 'C',
    scale: 'minor',
    description: 'Swung groove, warm electric piano chords, deep sub, and Studio Warm vocal chain.',
    accentColor: '#3B82F6',
  },
  {
    id: 'gospel',
    name: 'Gospel',
    genre: 'Gospel',
    bpm: 76,
    key: 'Ab Major',
    rootKey: 'Ab',
    scale: 'major',
    description: 'Rich Rhodes 9th voicings, warm sub bass, tight studio kit, and Gospel Lead vocal stack.',
    accentColor: '#F59E0B',
  },
  {
    id: 'lofi_chill',
    name: 'Lo-Fi',
    genre: 'Lo-Fi',
    bpm: 84,
    key: 'F Major',
    rootKey: 'F',
    scale: 'major',
    description: 'Dusty boom-bap kit, jazzy 7th chords, and mellow analog tape warmth.',
    accentColor: '#14B8A6',
  },
  {
    id: 'import_instrumental',
    name: 'Import Instrumental',
    genre: 'Two-Track',
    bpm: 120,
    key: 'C Minor',
    rootKey: 'C',
    scale: 'minor',
    description: 'Drop a ready-made WAV or MP3 beat right onto Beat Stem and record Lead + Adlib vocals.',
    accentColor: '#EF4444',
  },
];

export interface NewProjectConfig {
  name?: string;
  bpm?: number;
  rootKey?: RootKey;
  scale?: Project['scale'];
  timeSignature?: Project['timeSignature'];
}

export function createProjectWithConfig(
  templateId: TemplateId,
  config: NewProjectConfig = {}
): Project {
  const project = createProjectFromTemplate(templateId, config.name);
  return {
    ...project,
    ...(config.name?.trim() ? { name: config.name.trim() } : {}),
    ...(typeof config.bpm === 'number' && config.bpm >= 40 && config.bpm <= 220
      ? { bpm: Math.round(config.bpm) }
      : {}),
    ...(config.rootKey ? { rootKey: config.rootKey } : {}),
    ...(config.scale ? { scale: config.scale } : {}),
    ...(config.timeSignature ? { timeSignature: config.timeSignature } : {}),
  };
}

export function createProjectFromTemplate(templateId: TemplateId, customName?: string): Project {
  const now = Date.now();
  const base: Project = {
    id: generateId('prj'),
    name: customName || PROJECT_TEMPLATES.find((t) => t.id === templateId)?.name || 'Untitled Session',
    bpm: 94,
    timeSignature: '4/4',
    rootKey: 'C',
    scale: 'minor',
    totalBars: 16,
    loopEnabled: true,
    loopStartBeat: 0,
    loopEndBeat: 16,
    metronomeEnabled: false,
    countInEnabled: true,
    master: { ...DEFAULT_MASTER },
    tracks: [],
    genre: 'rnb',
    lyrics: '',
    createdAt: now,
    updatedAt: now,
  };

  if (templateId === 'rnb_session') {
    const drums: Track = {
      ...createTrack('drum', 'Drum Kit', 3),
      drumKitId: 'lofi_dust',
      volumeDb: -1.5,
      reverbSend: 0.08,
      clips: [
        {
          id: generateId('clip'),
          name: 'Pocket Groove',
          type: 'drum',
          startBeat: 0,
          durationBeats: 16,
          color: TRACK_COLORS[3],
          drum: buildPresetDrumClip('lofi_dust', 'lofi'),
        },
      ],
    };

    const chords: Track = {
      ...createTrack('synth', 'Electric EP', 0),
      volumeDb: -4.5,
      reverbSend: 0.28,
      delaySend: 0.14,
      synth: { ...SYNTH_PRESETS.rhodes_ep.settings },
      clips: [
        {
          id: generateId('clip'),
          name: 'Cm9 — Fm9 Chords',
          type: 'midi',
          startBeat: 0,
          durationBeats: 16,
          color: TRACK_COLORS[0],
          midi: {
            notes: makeNotes([
              [48, 0, 3.8, 0.72], [55, 0.04, 3.8, 0.68], [58, 0.08, 3.8, 0.66], [62, 0.12, 3.8, 0.65],
              [53, 4, 3.8, 0.72], [56, 4.04, 3.8, 0.66], [60, 4.08, 3.8, 0.68], [63, 4.12, 3.8, 0.64],
              [51, 8, 3.8, 0.72], [55, 8.04, 3.8, 0.68], [58, 8.08, 3.8, 0.64], [62, 8.12, 3.8, 0.66],
              [50, 12, 3.7, 0.7], [55, 12.04, 3.7, 0.65], [59, 12.08, 3.7, 0.68], [62, 12.12, 3.7, 0.64],
            ]),
          },
        },
      ],
    };

    const bass: Track = {
      ...createTrack('synth', 'Sub Bass', 2),
      volumeDb: -3.2,
      reverbSend: 0,
      synth: { ...SYNTH_PRESETS.sub_bass.settings },
      clips: [
        {
          id: generateId('clip'),
          name: 'Warm Sub Line',
          type: 'midi',
          startBeat: 0,
          durationBeats: 16,
          color: TRACK_COLORS[2],
          midi: {
            notes: makeNotes([
              [36, 0, 3.6, 0.88], [41, 4, 3.6, 0.86], [39, 8, 3.6, 0.86], [43, 12, 3.6, 0.84],
            ]),
          },
        },
      ],
    };

    const vocal: Track = {
      ...createTrack('vocal', 'Lead Vocal', 1),
      volumeDb: 0,
      armed: true,
    };

    return { ...base, bpm: 94, rootKey: 'C', scale: 'minor', genre: 'rnb', tracks: [vocal, chords, bass, drums] };
  }

  if (templateId === 'afrobeat') {
    const afroDrum = buildPresetDrumClip('acoustic_studio', 'pop');
    afroDrum.swing = 0.12;
    const drums: Track = {
      ...createTrack('drum', 'Afro Perc Kit', 3),
      drumKitId: 'acoustic_studio',
      volumeDb: -1.0,
      clips: [
        {
          id: generateId('clip'),
          name: 'Lagos Rim Groove',
          type: 'drum',
          startBeat: 0,
          durationBeats: 16,
          color: TRACK_COLORS[3],
          drum: afroDrum,
        },
      ],
    };

    const keys: Track = {
      ...createTrack('synth', 'Palm FM Keys', 1),
      volumeDb: -4.2,
      reverbSend: 0.24,
      delaySend: 0.18,
      synth: { ...SYNTH_PRESETS.fm_ep.settings },
      clips: [
        {
          id: generateId('clip'),
          name: 'G Major Bounce Chords',
          type: 'midi',
          startBeat: 0,
          durationBeats: 16,
          color: TRACK_COLORS[1],
          midi: {
            notes: makeNotes([
              [55, 0, 1.5, 0.72], [59, 0, 1.5, 0.68], [62, 0, 1.5, 0.66], [66, 0, 1.5, 0.62],
              [55, 2.5, 1.25, 0.68], [59, 2.5, 1.25, 0.64], [62, 2.5, 1.25, 0.62],
              [52, 4, 1.5, 0.7], [55, 4, 1.5, 0.66], [59, 4, 1.5, 0.64], [62, 4, 1.5, 0.6],
              [48, 8, 1.5, 0.72], [52, 8, 1.5, 0.68], [55, 8, 1.5, 0.65], [59, 8, 1.5, 0.62],
              [50, 12, 1.5, 0.72], [54, 12, 1.5, 0.66], [57, 12, 1.5, 0.64], [60, 12, 1.5, 0.6],
            ]),
          },
        },
      ],
    };

    const logBass: Track = {
      ...createTrack('synth', 'Log Sub Bass', 2),
      volumeDb: -2.2,
      reverbSend: 0,
      synth: { ...SYNTH_PRESETS.sub_bass.settings },
      clips: [
        {
          id: generateId('clip'),
          name: 'Log Bassline',
          type: 'midi',
          startBeat: 0,
          durationBeats: 16,
          color: TRACK_COLORS[2],
          midi: {
            notes: makeNotes([
              [43, 0, 1.25, 0.92], [43, 1.5, 0.75, 0.86], [43, 3.0, 0.75, 0.88],
              [40, 4, 1.5, 0.9], [40, 6.5, 1.0, 0.86],
              [36, 8, 1.5, 0.92], [36, 10.5, 1.0, 0.86],
              [38, 12, 1.5, 0.9], [43, 14.5, 1.0, 0.88],
            ]),
          },
        },
      ],
    };

    const vocal: Track = {
      ...createTrack('vocal', 'Afrobeat Vocal', 0),
      volumeDb: 0,
      armed: true,
      fxPresetId: 'vox_afro_smooth',
      fxPresetName: 'Afrobeat Vocal',
    };

    return { ...base, bpm: 108, rootKey: 'G', scale: 'major', genre: 'afrobeats', tracks: [vocal, drums, keys, logBass] };
  }

  if (templateId === 'gospel') {
    const drums: Track = {
      ...createTrack('drum', 'Studio Kit', 3),
      drumKitId: 'acoustic_studio',
      volumeDb: -2.0,
      reverbSend: 0.2,
      clips: [
        {
          id: generateId('clip'),
          name: 'Warm Pocket Kit',
          type: 'drum',
          startBeat: 0,
          durationBeats: 16,
          color: TRACK_COLORS[3],
          drum: buildPresetDrumClip('acoustic_studio', 'lofi'),
        },
      ],
    };

    const keys: Track = {
      ...createTrack('synth', 'Gospel Rhodes', 5),
      volumeDb: -3.8,
      reverbSend: 0.34,
      synth: { ...SYNTH_PRESETS.rhodes_ep.settings },
      clips: [
        {
          id: generateId('clip'),
          name: 'Ab9 — DbMaj9 Progression',
          type: 'midi',
          startBeat: 0,
          durationBeats: 16,
          color: TRACK_COLORS[5],
          midi: {
            notes: makeNotes([
              [44, 0, 3.8, 0.72], [51, 0.04, 3.8, 0.68], [55, 0.08, 3.8, 0.66], [60, 0.12, 3.8, 0.66],
              [49, 4, 3.8, 0.72], [53, 4.04, 3.8, 0.68], [56, 4.08, 3.8, 0.66], [60, 4.12, 3.8, 0.66],
              [46, 8, 3.8, 0.7], [53, 8.04, 3.8, 0.66], [56, 8.08, 3.8, 0.65], [60, 8.12, 3.8, 0.65],
              [51, 12, 3.8, 0.72], [55, 12.04, 3.8, 0.68], [58, 12.08, 3.8, 0.66], [63, 12.12, 3.8, 0.66],
            ]),
          },
        },
      ],
    };

    const vocal: Track = {
      ...createTrack('vocal', 'Gospel Lead', 0),
      volumeDb: 0,
      armed: true,
      fxPresetId: 'vox_gospel_lead',
      fxPresetName: 'Gospel Lead',
    };

    const choir: Track = {
      ...createTrack('vocal', 'Backing Choir', 1),
      volumeDb: -5,
      pan: 0.18,
      armed: false,
      reverbSend: 0.44,
    };

    return { ...base, bpm: 76, rootKey: 'Ab', scale: 'major', genre: 'gospel', tracks: [vocal, choir, keys, drums] };
  }

  if (templateId === 'vocal_rec' || templateId === 'import_instrumental') {
    const beatLane: Track = {
      ...createTrack('audio', 'Instrumental Stem', 1),
      volumeDb: -2.0,
      reverbSend: 0,
      delaySend: 0,
      armed: false,
    };
    const leadVocal: Track = {
      ...createTrack('vocal', 'Lead Vocal', 0),
      volumeDb: 0,
      armed: true,
    };
    const adlibVocal: Track = {
      ...createTrack('vocal', 'Ad-Lib / Stack', 4),
      volumeDb: -4.5,
      pan: -0.22,
      armed: false,
      reverbSend: 0.36,
      delaySend: 0.24,
    };
    return {
      ...base,
      bpm: templateId === 'vocal_rec' ? 100 : 120,
      rootKey: templateId === 'vocal_rec' ? 'Eb' : 'C',
      scale: templateId === 'vocal_rec' ? 'major' : 'minor',
      genre: templateId === 'vocal_rec' ? 'pop' : 'hip_hop',
      tracks: [beatLane, leadVocal, adlibVocal],
    };
  }

  if (templateId === 'lofi_chill') {
    const drums: Track = {
      ...createTrack('drum', 'Dusty Drums', 3),
      drumKitId: 'lofi_dust',
      volumeDb: -2,
      clips: [
        {
          id: generateId('clip'),
          name: 'Dusty Break',
          type: 'drum',
          startBeat: 0,
          durationBeats: 16,
          color: TRACK_COLORS[3],
          drum: buildPresetDrumClip('lofi_dust', 'lofi'),
        },
      ],
    };

    const keys: Track = {
      ...createTrack('synth', 'Tape Keys', 0),
      volumeDb: -4.2,
      reverbSend: 0.34,
      synth: { ...SYNTH_PRESETS.analog_keys.settings, cutoff: 1950 },
      clips: [
        {
          id: generateId('clip'),
          name: 'Fmaj7 Progression',
          type: 'midi',
          startBeat: 0,
          durationBeats: 16,
          color: TRACK_COLORS[0],
          midi: {
            notes: makeNotes([
              [53, 0, 3.6, 0.65], [57, 0.05, 3.6, 0.62], [60, 0.1, 3.6, 0.62], [64, 0.14, 3.6, 0.6],
              [50, 4, 3.6, 0.65], [53, 4.05, 3.6, 0.62], [57, 4.1, 3.6, 0.62], [60, 4.14, 3.6, 0.6],
              [55, 8, 3.6, 0.65], [58, 8.05, 3.6, 0.62], [62, 8.1, 3.6, 0.62], [65, 8.14, 3.6, 0.6],
              [48, 12, 3.6, 0.65], [52, 12.05, 3.6, 0.62], [55, 12.1, 3.6, 0.62], [58, 12.14, 3.6, 0.6],
            ]),
          },
        },
      ],
    };

    const pad: Track = {
      ...createTrack('synth', 'Cloud Pad', 4),
      volumeDb: -8,
      reverbSend: 0.48,
      synth: { ...SYNTH_PRESETS.warm_pad.settings },
      clips: [
        {
          id: generateId('clip'),
          name: 'Ambient Swell',
          type: 'midi',
          startBeat: 0,
          durationBeats: 16,
          color: TRACK_COLORS[4],
          midi: {
            notes: makeNotes([
              [60, 0, 7.6, 0.45], [64, 0, 7.6, 0.42],
              [62, 8, 7.6, 0.45], [65, 8, 7.6, 0.42],
            ]),
          },
        },
      ],
    };

    return { ...base, bpm: 84, rootKey: 'F', scale: 'major', genre: 'lofi', tracks: [drums, keys, pad] };
  }

  if (templateId === 'trap_banger') {
    const drums: Track = {
      ...createTrack('drum', '808 Kit', 3),
      drumKitId: 'trap_808',
      volumeDb: -0.5,
      clips: [
        {
          id: generateId('clip'),
          name: 'Trap Pattern A',
          type: 'drum',
          startBeat: 0,
          durationBeats: 16,
          color: TRACK_COLORS[3],
          drum: buildPresetDrumClip('trap_808', 'trap'),
        },
      ],
    };

    const sub: Track = {
      ...createTrack('synth', '808 Sub', 2),
      volumeDb: -2,
      reverbSend: 0,
      synth: { ...SYNTH_PRESETS.sub_bass.settings },
      clips: [
        {
          id: generateId('clip'),
          name: 'Dark 808 Line',
          type: 'midi',
          startBeat: 0,
          durationBeats: 16,
          color: TRACK_COLORS[2],
          midi: {
            notes: makeNotes([
              [38, 0, 2.5, 0.96], [38, 2.75, 1.15, 0.88],
              [34, 4, 2.5, 0.94], [34, 6.5, 1.4, 0.85],
              [36, 8, 2.5, 0.94], [36, 10.75, 1.15, 0.86],
              [33, 12, 3.6, 0.92],
            ]),
          },
        },
      ],
    };

    const bell: Track = {
      ...createTrack('synth', 'Dark Bell', 4),
      volumeDb: -5,
      reverbSend: 0.36,
      delaySend: 0.22,
      synth: { ...SYNTH_PRESETS.plucked_bell.settings },
      clips: [
        {
          id: generateId('clip'),
          name: 'Bell Arp',
          type: 'midi',
          startBeat: 0,
          durationBeats: 16,
          color: TRACK_COLORS[4],
          midi: {
            notes: makeNotes([
              [62, 0, 0.5, 0.78], [65, 1, 0.5, 0.68], [69, 2, 0.5, 0.74], [65, 3, 0.5, 0.62],
              [62, 4, 0.5, 0.78], [65, 5, 0.5, 0.68], [70, 6, 0.5, 0.76], [69, 7, 0.5, 0.64],
              [60, 8, 0.5, 0.76], [64, 9, 0.5, 0.68], [67, 10, 0.5, 0.74], [64, 11, 0.5, 0.62],
              [61, 12, 0.5, 0.74], [64, 13, 0.5, 0.66], [69, 14, 0.5, 0.8], [67, 15, 0.5, 0.6],
            ]),
          },
        },
      ],
    };

    const vocal: Track = {
      ...createTrack('vocal', 'Vocal Lead', 1),
      volumeDb: 0,
      eq: { ...VOCAL_PRESETS.radio_rap.eq },
      comp: { ...VOCAL_PRESETS.radio_rap.comp },
      reverbSend: VOCAL_PRESETS.radio_rap.reverbSend,
      delaySend: VOCAL_PRESETS.radio_rap.delaySend,
      vocal: { ...VOCAL_PRESETS.radio_rap.vocal },
      armed: true,
    };

    return { ...base, bpm: 138, rootKey: 'D', scale: 'minor', genre: 'trap', tracks: [vocal, drums, sub, bell] };
  }

  // Blank Studio
  return {
    ...base,
    bpm: 120,
    rootKey: 'C',
    scale: 'minor',
    genre: 'pop',
    tracks: [
      createTrack('vocal', 'Lead Vocal', 0),
      createTrack('audio', 'Audio / Loop', 1),
      createTrack('synth', 'Synth Keys', 2),
      { ...createTrack('drum', 'Drum Machine', 3), clips: [] },
    ],
  };
}
