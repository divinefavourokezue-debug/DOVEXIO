import { LoopItem, SYNTH_PRESETS } from '../types/studio';
import { beatsToSeconds } from './musicTheory';
import { triggerDrumHit, triggerSynthNote } from './synthVoices';

export const BUILT_IN_LOOPS: LoopItem[] = [
  // DRUMS
  {
    id: 'loop_trap_drums_140',
    name: 'Midnight 808 Groove',
    category: 'drums',
    genre: 'Trap',
    bpm: 140,
    key: 'C',
    bars: 2,
    color: '#D97B59',
    description: 'Punchy trap bounce with rolling hats and crisp clap',
  },
  {
    id: 'loop_house_drums_124',
    name: 'Warehouse Four-Floor',
    category: 'drums',
    genre: 'House',
    bpm: 124,
    key: 'A',
    bars: 2,
    color: '#D97B59',
    description: 'Driving 909 kick, offbeat open hats, tight club clap',
  },
  {
    id: 'loop_lofi_drums_84',
    name: 'Cassette Dusty Break',
    category: 'drums',
    genre: 'Lo-Fi',
    bpm: 84,
    key: 'F',
    bars: 2,
    color: '#D97B59',
    description: 'Swung boom-bap groove with warm muted snare',
  },
  {
    id: 'loop_afro_drums_108',
    name: 'Lagos Bounce Perc',
    category: 'drums',
    genre: 'Afrobeats',
    bpm: 108,
    key: 'G',
    bars: 2,
    color: '#D97B59',
    description: 'Syncopated rimshot pocket with buoyant kick',
  },
  {
    id: 'loop_pop_drums_116',
    name: 'Neon Drive Beat',
    category: 'drums',
    genre: 'Pop',
    bpm: 116,
    key: 'C',
    bars: 2,
    color: '#D97B59',
    description: 'Tight radio-ready acoustic kick and glossy snare',
  },
  // BASS
  {
    id: 'loop_trap_sub_140',
    name: 'Sub Glide C Minor',
    category: 'bass',
    genre: 'Trap',
    bpm: 140,
    key: 'C',
    bars: 4,
    color: '#38A87A',
    description: 'Deep tuned 808 pattern locked to Cm progression',
  },
  {
    id: 'loop_house_bass_124',
    name: 'Velvet Pulse Bass',
    category: 'bass',
    genre: 'House',
    bpm: 124,
    key: 'A',
    bars: 4,
    color: '#38A87A',
    description: 'Syncopated analog house bassline in A minor',
  },
  {
    id: 'loop_rnb_bass_92',
    name: 'Silky Pocket Sub',
    category: 'bass',
    genre: 'R&B',
    bpm: 92,
    key: 'Eb',
    bars: 4,
    color: '#38A87A',
    description: 'Warm sustained low end following soulful minor 7ths',
  },
  // CHORDS
  {
    id: 'loop_rnb_chords_92',
    name: 'Late Night EP Chords',
    category: 'chords',
    genre: 'R&B',
    bpm: 92,
    key: 'Eb',
    bars: 4,
    color: '#5A8DEE',
    description: 'Lush electric piano voicings with gentle movement',
  },
  {
    id: 'loop_lofi_chords_84',
    name: 'Rainy Window Keys',
    category: 'chords',
    genre: 'Lo-Fi',
    bpm: 84,
    key: 'F',
    bars: 4,
    color: '#5A8DEE',
    description: 'Jazzy Fmaj7–Dm7–Gm9–C9 warm analog keys',
  },
  {
    id: 'loop_pop_chords_116',
    name: 'Golden Hour Pad',
    category: 'chords',
    genre: 'Pop',
    bpm: 116,
    key: 'C',
    bars: 4,
    color: '#5A8DEE',
    description: 'Wide cinematic analog synth chords in C major',
  },
  {
    id: 'loop_house_chords_124',
    name: 'Rooftop Stab Chords',
    category: 'chords',
    genre: 'House',
    bpm: 124,
    key: 'A',
    bars: 4,
    color: '#5A8DEE',
    description: 'Rhythmic offbeat minor 9th house stabs',
  },
  // MELODY
  {
    id: 'loop_trap_pluck_140',
    name: 'Obsidian Bell Arp',
    category: 'melody',
    genre: 'Trap',
    bpm: 140,
    key: 'C',
    bars: 4,
    color: '#9D7BD8',
    description: 'Hypnotic plucked top melody in C minor',
  },
  {
    id: 'loop_afro_pluck_108',
    name: 'Sunset Guitar Pluck',
    category: 'melody',
    genre: 'Afrobeats',
    bpm: 108,
    key: 'G',
    bars: 4,
    color: '#9D7BD8',
    description: 'Bright melodic ostinato tailored for Afrobeats grooves',
  },
  // TEXTURE / FX
  {
    id: 'loop_warm_vinyl_84',
    name: 'Analog Tape Air',
    category: 'texture',
    genre: 'Lo-Fi',
    bpm: 84,
    key: 'C',
    bars: 4,
    color: '#4EA8B8',
    description: 'Soft analog room hiss and subtle vinyl crackle bed',
  },
  {
    id: 'loop_fx_riser_124',
    name: 'Studio Noise Riser',
    category: 'fx',
    genre: 'House',
    bpm: 124,
    key: 'C',
    bars: 4,
    color: '#C9A25E',
    description: 'Filtered stereo sweep built for drop transitions',
  },
  // EXPANDED STUDIO PACK (FM Keys, Analog Strings, Tape Keys, Guitars, Bass, Drums)
  {
    id: 'loop_afro_chords_108',
    name: 'Warm Palm FM Chords',
    category: 'chords',
    genre: 'Afrobeats',
    bpm: 108,
    key: 'G',
    bars: 4,
    color: '#5A8DEE',
    description: 'Glassy syncopated FM electric piano chords in G major',
  },
  {
    id: 'loop_afro_bass_108',
    name: 'Log Drum Bounce',
    category: 'bass',
    genre: 'Afrobeats',
    bpm: 108,
    key: 'G',
    bars: 4,
    color: '#38A87A',
    description: 'Punchy percussive sub-bass pocket inspired by modern Afro-fusion',
  },
  {
    id: 'loop_trap_strings_140',
    name: 'Cinema Minor Strings',
    category: 'chords',
    genre: 'Trap',
    bpm: 140,
    key: 'C',
    bars: 4,
    color: '#5A8DEE',
    description: 'Wide 3-voice analog string bed for dramatic trap intros',
  },
  {
    id: 'loop_lofi_guitar_84',
    name: 'Bedroom Nylon Pluck',
    category: 'melody',
    genre: 'Lo-Fi',
    bpm: 84,
    key: 'F',
    bars: 4,
    color: '#9D7BD8',
    description: 'Soft acoustic-style fingerpick arpeggio in F major',
  },
  {
    id: 'loop_lofi_tape_chords_84',
    name: 'Wobbly Cassette Chords',
    category: 'chords',
    genre: 'Lo-Fi',
    bpm: 84,
    key: 'F',
    bars: 4,
    color: '#5A8DEE',
    description: 'Pitch-drifting wow/flutter tape chords with warm cutoff',
  },
  {
    id: 'loop_pop_bass_116',
    name: 'Synthwave Eighth Bass',
    category: 'bass',
    genre: 'Pop',
    bpm: 116,
    key: 'C',
    bars: 4,
    color: '#38A87A',
    description: 'Driving tight 8th-note analog bass progression in C major',
  },
  {
    id: 'loop_rnb_fm_top_92',
    name: 'Silk Bell Topline',
    category: 'melody',
    genre: 'R&B',
    bpm: 92,
    key: 'Eb',
    bars: 4,
    color: '#9D7BD8',
    description: 'Glassy FM bell counter-melody floating over Eb minor/major',
  },
  {
    id: 'loop_pop_perc_116',
    name: 'Shaker & Rim Pocket',
    category: 'drums',
    genre: 'Pop',
    bpm: 116,
    key: 'C',
    bars: 2,
    color: '#D97B59',
    description: 'Crisp top percussion layer designed to thicken any drum bus',
  },
];

const loopBufferCache = new Map<string, AudioBuffer>();

export async function renderLoopToBuffer(loop: LoopItem, sampleRate = 44100): Promise<AudioBuffer> {
  const cached = loopBufferCache.get(loop.id);
  if (cached) return cached;

  const totalBeats = loop.bars * 4;
  const duration = beatsToSeconds(totalBeats, loop.bpm);
  const offline = new OfflineAudioContext(2, Math.ceil(sampleRate * duration), sampleRate);

  const master = offline.createGain();
  master.gain.value = 0.85;
  master.connect(offline.destination);

  const b = (beat: number) => beatsToSeconds(beat, loop.bpm);

  switch (loop.id) {
    case 'loop_trap_drums_140': {
      const kicks = [0, 2.5, 4, 6.25, 7];
      const snares = [2, 6];
      const claps = [2, 6];
      kicks.forEach((t) => triggerDrumHit(offline, master, 'trap_808', 0, b(t), 0.95));
      snares.forEach((t) => triggerDrumHit(offline, master, 'trap_808', 1, b(t), 0.85));
      claps.forEach((t) => triggerDrumHit(offline, master, 'trap_808', 2, b(t), 0.55));
      for (let i = 0; i < totalBeats * 2; i++) {
        const vel = i % 2 === 0 ? 0.65 : 0.42;
        triggerDrumHit(offline, master, 'trap_808', 3, b(i * 0.5), vel);
      }
      // Trap triplet roll near bar 2 end
      [6.66, 6.83, 7.16, 7.33, 7.5, 7.66].forEach((t) => triggerDrumHit(offline, master, 'trap_808', 3, b(t), 0.38));
      triggerDrumHit(offline, master, 'trap_808', 4, b(3.5), 0.48);
      break;
    }
    case 'loop_house_drums_124': {
      for (let beat = 0; beat < totalBeats; beat++) {
        triggerDrumHit(offline, master, 'house_909', 0, b(beat), 0.95);
        triggerDrumHit(offline, master, 'house_909', 4, b(beat + 0.5), 0.62);
        if (beat % 2 === 1) {
          triggerDrumHit(offline, master, 'house_909', 2, b(beat), 0.82);
        }
      }
      [1.75, 3.75, 5.75, 7.75].forEach((t) => triggerDrumHit(offline, master, 'house_909', 3, b(t), 0.4));
      break;
    }
    case 'loop_lofi_drums_84': {
      const swing = 0.09;
      [0, 1.5, 3.0, 4.0, 5.75].forEach((t) => triggerDrumHit(offline, master, 'lofi_dust', 0, b(t), 0.88));
      [1, 3, 5, 7].forEach((t) => triggerDrumHit(offline, master, 'lofi_dust', 1, b(t), 0.78));
      [0.75, 4.75, 6.5].forEach((t) => triggerDrumHit(offline, master, 'lofi_dust', 5, b(t), 0.45));
      for (let i = 0; i < totalBeats * 2; i++) {
        const sOff = i % 2 === 1 ? swing : 0;
        triggerDrumHit(offline, master, 'lofi_dust', 3, b(i * 0.5 + sOff), i % 2 === 0 ? 0.55 : 0.34);
      }
      break;
    }
    case 'loop_afro_drums_108': {
      [0, 2, 4, 6, 7.5].forEach((t) => triggerDrumHit(offline, master, 'acoustic_studio', 0, b(t), 0.9));
      [0.75, 1.5, 2.75, 3.5, 4.75, 5.5, 6.75].forEach((t) => triggerDrumHit(offline, master, 'acoustic_studio', 5, b(t), 0.72));
      [3, 7].forEach((t) => triggerDrumHit(offline, master, 'acoustic_studio', 1, b(t), 0.45));
      for (let i = 0; i < totalBeats * 2; i++) {
        triggerDrumHit(offline, master, 'acoustic_studio', 3, b(i * 0.5), i % 2 === 0 ? 0.42 : 0.25);
      }
      break;
    }
    case 'loop_pop_drums_116': {
      [0, 1.5, 2.5, 4, 5.5, 6.5].forEach((t) => triggerDrumHit(offline, master, 'acoustic_studio', 0, b(t), 0.92));
      [1, 3, 5, 7].forEach((t) => triggerDrumHit(offline, master, 'acoustic_studio', 1, b(t), 0.84));
      [1, 3, 5, 7].forEach((t) => triggerDrumHit(offline, master, 'acoustic_studio', 2, b(t), 0.38));
      for (let i = 0; i < totalBeats * 2; i++) {
        triggerDrumHit(offline, master, 'acoustic_studio', 3, b(i * 0.5), i % 2 === 0 ? 0.56 : 0.34);
      }
      triggerDrumHit(offline, master, 'acoustic_studio', 4, b(7.5), 0.52);
      break;
    }
    case 'loop_trap_sub_140': {
      const notes: Array<[number, number, number]> = [
        [36, 0, 2.5], [36, 2.75, 1.25], [32, 4, 2.5], [32, 6.5, 1.5],
        [34, 8, 2.5], [34, 10.5, 1.25], [31, 12, 3.0], [36, 15.0, 0.9],
      ];
      notes.forEach(([m, start, dur]) => triggerSynthNote(offline, master, m, SYNTH_PRESETS.sub_bass.settings, b(start), b(dur), 0.92));
      break;
    }
    case 'loop_house_bass_124': {
      const bassPattern: Array<[number, number, number]> = [
        [33, 0.5, 0.45], [33, 1.5, 0.45], [33, 2.5, 0.45], [33, 3.25, 0.4],
        [29, 4.5, 0.45], [29, 5.5, 0.45], [29, 6.5, 0.45], [29, 7.25, 0.4],
        [36, 8.5, 0.45], [36, 9.5, 0.45], [36, 10.5, 0.45], [36, 11.25, 0.4],
        [31, 12.5, 0.45], [31, 13.5, 0.45], [31, 14.5, 0.45], [35, 15.25, 0.4],
      ];
      const s = { ...SYNTH_PRESETS.sub_bass.settings, waveform: 'sawtooth' as OscillatorType, cutoff: 680, resonance: 2.2 };
      bassPattern.forEach(([m, start, dur]) => triggerSynthNote(offline, master, m, s, b(start), b(dur), 0.85));
      break;
    }
    case 'loop_rnb_bass_92': {
      const notes: Array<[number, number, number]> = [
        [39, 0, 3.6], [36, 4, 3.6], [32, 8, 3.6], [34, 12, 3.4],
      ];
      notes.forEach(([m, start, dur]) => triggerSynthNote(offline, master, m, SYNTH_PRESETS.sub_bass.settings, b(start), b(dur), 0.88));
      break;
    }
    case 'loop_rnb_chords_92': {
      const chords = [
        [51, 55, 58, 62], // Ebmaj7
        [48, 51, 55, 58], // Cm7
        [44, 48, 51, 55], // Abmaj7
        [46, 50, 53, 56], // Bb7
      ];
      chords.forEach((chord, idx) => {
        chord.forEach((n, ni) =>
          triggerSynthNote(offline, master, n, SYNTH_PRESETS.rhodes_ep.settings, b(idx * 4 + ni * 0.04), b(3.7), 0.66)
        );
      });
      break;
    }
    case 'loop_lofi_chords_84': {
      const chords = [
        [53, 57, 60, 64], // Fmaj7
        [50, 53, 57, 60], // Dm7
        [55, 58, 62, 65], // Gm7
        [48, 52, 55, 58, 62], // C9
      ];
      chords.forEach((chord, idx) => {
        chord.forEach((n, ni) =>
          triggerSynthNote(offline, master, n, SYNTH_PRESETS.analog_keys.settings, b(idx * 4 + ni * 0.05), b(3.6), 0.58)
        );
      });
      break;
    }
    case 'loop_pop_chords_116': {
      const chords = [
        [48, 55, 60, 64], // C
        [43, 55, 59, 62], // G
        [45, 52, 57, 60], // Am
        [41, 53, 57, 60], // F
      ];
      chords.forEach((chord, idx) => {
        chord.forEach((n) =>
          triggerSynthNote(offline, master, n, SYNTH_PRESETS.warm_pad.settings, b(idx * 4), b(3.85), 0.55)
        );
      });
      break;
    }
    case 'loop_house_chords_124': {
      const chords = [
        [57, 60, 64, 67], // Am7
        [53, 57, 60, 64], // Fmaj7
        [55, 59, 62, 67], // G
        [52, 55, 59, 62], // Em7
      ];
      const st = { ...SYNTH_PRESETS.analog_keys.settings, decay: 0.16, sustain: 0.08, release: 0.14, cutoff: 2600 };
      chords.forEach((chord, idx) => {
        [0.5, 1.5, 2.75, 3.5].forEach((off) => {
          chord.forEach((n) => triggerSynthNote(offline, master, n, st, b(idx * 4 + off), b(0.32), 0.52));
        });
      });
      break;
    }
    case 'loop_trap_pluck_140': {
      const seq = [72, 67, 70, 63, 72, 67, 75, 70, 68, 63, 67, 60, 68, 63, 70, 67];
      seq.forEach((n, i) => {
        triggerSynthNote(offline, master, n, SYNTH_PRESETS.plucked_bell.settings, b(i), b(0.5), i % 4 === 0 ? 0.8 : 0.58);
      });
      break;
    }
    case 'loop_afro_pluck_108': {
      const seq: Array<[number, number]> = [
        [67, 0], [71, 0.75], [74, 1.5], [71, 2.5], [69, 3.0],
        [67, 4], [71, 4.75], [76, 5.5], [74, 6.5], [71, 7.25],
        [64, 8], [67, 8.75], [71, 9.5], [67, 10.5], [69, 11.25],
        [62, 12], [67, 12.75], [71, 13.5], [74, 14.5], [69, 15.25],
      ];
      seq.forEach(([n, t]) =>
        triggerSynthNote(offline, master, n, SYNTH_PRESETS.plucked_bell.settings, b(t), b(0.45), 0.72)
      );
      break;
    }
    case 'loop_warm_vinyl_84': {
      const buf = offline.createBuffer(2, Math.ceil(sampleRate * duration), sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const d = buf.getChannelData(ch);
        let lp = 0;
        for (let i = 0; i < d.length; i++) {
          const white = Math.random() * 2 - 1;
          lp = lp * 0.94 + white * 0.06;
          const crackle = Math.random() > 0.9993 ? (Math.random() * 2 - 1) * 0.25 : 0;
          d[i] = lp * 0.16 + crackle;
        }
      }
      const src = offline.createBufferSource();
      src.buffer = buf;
      src.connect(master);
      src.start(0);
      break;
    }
    case 'loop_fx_riser_124': {
      const buf = offline.createBuffer(2, Math.ceil(sampleRate * duration), sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const d = buf.getChannelData(ch);
        for (let i = 0; i < d.length; i++) {
          d[i] = Math.random() * 2 - 1;
        }
      }
      const src = offline.createBufferSource();
      src.buffer = buf;
      const bp = offline.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 3.2;
      bp.frequency.setValueAtTime(180, 0);
      bp.frequency.exponentialRampToValueAtTime(7500, duration * 0.96);
      const g = offline.createGain();
      g.gain.setValueAtTime(0.01, 0);
      g.gain.exponentialRampToValueAtTime(0.45, duration * 0.94);
      g.gain.exponentialRampToValueAtTime(0.001, duration);
      src.connect(bp).connect(g).connect(master);
      src.start(0);
      break;
    }
    case 'loop_afro_chords_108': {
      const chords = [
        [55, 59, 62, 66], // Gmaj7
        [52, 55, 59, 62], // Em7
        [48, 52, 55, 59], // Cmaj7
        [50, 54, 57, 62], // D
      ];
      chords.forEach((chord, idx) => {
        [0, 1.5, 3].forEach((off) => {
          chord.forEach((n, ni) =>
            triggerSynthNote(offline, master, n, SYNTH_PRESETS.fm_ep.settings, b(idx * 4 + off + ni * 0.02), b(1.1), 0.56)
          );
        });
      });
      break;
    }
    case 'loop_afro_bass_108': {
      const seq: Array<[number, number, number]> = [
        [43, 0, 0.7], [43, 1.5, 0.6], [43, 2.75, 0.6],
        [40, 4, 0.7], [40, 5.5, 0.6], [40, 6.75, 0.6],
        [36, 8, 0.7], [36, 9.5, 0.6], [36, 10.75, 0.6],
        [38, 12, 0.8], [38, 13.5, 0.6], [43, 15, 0.7],
      ];
      seq.forEach(([n, t, d]) =>
        triggerSynthNote(offline, master, n, SYNTH_PRESETS.sub_bass.settings, b(t), b(d), 0.92)
      );
      break;
    }
    case 'loop_trap_strings_140': {
      const chords = [
        [48, 51, 55, 60], // Cm
        [44, 48, 51, 56], // Ab
        [46, 50, 53, 58], // Bb
        [43, 47, 50, 55], // G
      ];
      chords.forEach((chord, idx) => {
        chord.forEach((n) =>
          triggerSynthNote(offline, master, n, SYNTH_PRESETS.analog_strings.settings, b(idx * 4), b(3.9), 0.48)
        );
      });
      break;
    }
    case 'loop_lofi_guitar_84': {
      const arp: Array<[number, number]> = [
        [53, 0], [57, 0.5], [60, 1], [64, 1.5], [60, 2], [57, 2.5], [62, 3], [60, 3.5],
        [50, 4], [53, 4.5], [57, 5], [60, 5.5], [57, 6], [53, 6.5], [59, 7], [57, 7.5],
        [55, 8], [58, 8.5], [62, 9], [65, 9.5], [62, 10], [58, 10.5], [64, 11], [62, 11.5],
        [48, 12], [52, 12.5], [55, 13], [58, 13.5], [55, 14], [52, 14.5], [57, 15], [55, 15.5],
      ];
      arp.forEach(([n, t]) =>
        triggerSynthNote(offline, master, n, SYNTH_PRESETS.guitar_pluck.settings, b(t), b(0.45), 0.65)
      );
      break;
    }
    case 'loop_lofi_tape_chords_84': {
      const chords = [
        [53, 57, 60, 64], // Fmaj7
        [50, 53, 57, 60], // Dm7
        [55, 58, 62, 65], // Gm7
        [48, 52, 55, 58], // C7
      ];
      chords.forEach((chord, idx) => {
        chord.forEach((n, ni) =>
          triggerSynthNote(offline, master, n, SYNTH_PRESETS.lofi_tape.settings, b(idx * 4 + ni * 0.04), b(3.8), 0.6)
        );
      });
      break;
    }
    case 'loop_pop_bass_116': {
      const roots = [36, 31, 33, 29];
      const st = { ...SYNTH_PRESETS.saw_lead.settings, cutoff: 760, decay: 0.16, sustain: 0.35, release: 0.08 };
      roots.forEach((r, bar) => {
        for (let step = 0; step < 8; step++) {
          triggerSynthNote(offline, master, r, st, b(bar * 4 + step * 0.5), b(0.32), step % 2 === 0 ? 0.85 : 0.65);
        }
      });
      break;
    }
    case 'loop_rnb_fm_top_92': {
      const seq: Array<[number, number]> = [
        [75, 0], [74, 1], [70, 1.5], [72, 2.5], [67, 3.5],
        [75, 4], [77, 5], [74, 6], [70, 7],
        [72, 8], [70, 9.5], [67, 10.5], [68, 11.5],
        [70, 12], [74, 13.5], [75, 14.5],
      ];
      seq.forEach(([n, t]) =>
        triggerSynthNote(offline, master, n, SYNTH_PRESETS.fm_ep.settings, b(t), b(0.85), 0.58)
      );
      break;
    }
    case 'loop_pop_perc_116': {
      for (let i = 0; i < totalBeats * 4; i++) {
        triggerDrumHit(offline, master, 'acoustic_studio', 3, b(i * 0.25), i % 4 === 0 ? 0.5 : i % 2 === 0 ? 0.34 : 0.2);
      }
      [0.75, 2.5, 4.75, 6.5, 7.75].forEach((t) =>
        triggerDrumHit(offline, master, 'acoustic_studio', 5, b(t), 0.58)
      );
      break;
    }
  }

  const rendered = await offline.startRendering();
  loopBufferCache.set(loop.id, rendered);
  return rendered;
}
