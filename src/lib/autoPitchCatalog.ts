import {
  AutoPitchEffectDef,
  AutoPitchEffectId,
  AutoPitchGroup,
  AutoPitchSettings,
} from '../types/fx';
import { RootKey } from '../types/studio';
import { ROOT_KEYS, freqToMidi } from './musicTheory';

export const AUTOPITCH_GROUPS: Array<{ id: AutoPitchGroup; label: string; color: string }> = [
  { id: 'essentials', label: 'Essentials', color: '#3B82F6' },
  { id: 'hiphop', label: 'Hip Hop', color: '#EF4444' },
  { id: 'hyperpop', label: 'Hyperpop', color: '#A855F7' },
  { id: 'scifi', label: 'Sci-Fi', color: '#06B6D4' },
];

export const AUTOPITCH_EFFECTS: AutoPitchEffectDef[] = [
  // ================= ESSENTIALS (6) =================
  {
    id: 'classic',
    name: 'Classic',
    group: 'essentials',
    description: 'Signature tight pitch snap with clean pop-rap clarity.',
    defaults: { strength: 0.88, retuneSpeed: 0.14, formant: 0, wetDry: 0.92, harmonyLevel: 0, harmonyInterval: 0 },
    flavor: { chorus: 0.05 },
  },
  {
    id: 'duet',
    name: 'Duet',
    group: 'essentials',
    description: 'Subtle stereo vocal double blended smoothly beneath the lead.',
    defaults: { strength: 0.78, retuneSpeed: 0.26, formant: 0, wetDry: 0.88, harmonyLevel: 0.32, harmonyInterval: 0 },
    flavor: { doubleDetuneCents: 11, chorus: 0.16 },
  },
  {
    id: 'big_harmony',
    name: 'Big Harmony',
    group: 'essentials',
    description: 'Wide layered harmony stack balanced cleanly around the lead.',
    defaults: { strength: 0.84, retuneSpeed: 0.22, formant: 0, wetDry: 0.88, harmonyLevel: 0.42, harmonyInterval: 4 },
    flavor: { doubleDetuneCents: 9, chorus: 0.22 },
  },
  {
    id: 'natural',
    name: 'Natural',
    group: 'essentials',
    description: 'Transparent pitch polishing that preserves natural vibrato.',
    defaults: { strength: 0.62, retuneSpeed: 0.52, formant: 0, wetDry: 0.78, harmonyLevel: 0, harmonyInterval: 0 },
    flavor: {},
  },
  {
    id: 'third',
    name: 'Third',
    group: 'essentials',
    description: 'Melodic major/minor third harmony voiced cleanly above lead.',
    defaults: { strength: 0.84, retuneSpeed: 0.2, formant: 0.3, wetDry: 0.88, harmonyLevel: 0.38, harmonyInterval: 3 },
    flavor: { chorus: 0.1 },
  },
  {
    id: 'chip',
    name: 'Chip',
    group: 'essentials',
    description: 'High bright formant-shifted pitched vocal character.',
    defaults: { strength: 0.96, retuneSpeed: 0.05, formant: 5.5, wetDry: 0.95, harmonyLevel: 0, harmonyInterval: 12 },
    flavor: { pitchShiftSemis: 5, shimmerBoost: 0.18 },
  },

  // ================= HIP HOP (6) =================
  {
    id: 'modern_rap',
    name: 'Modern Rap',
    group: 'hiphop',
    description: 'Crisp melodic trap tuning with tight transients and forward warmth.',
    defaults: { strength: 0.92, retuneSpeed: 0.08, formant: 0, wetDry: 0.94, harmonyLevel: 0.1, harmonyInterval: -12 },
    flavor: { drive: 0.1, chorus: 0.08 },
  },
  {
    id: 'stone',
    name: 'Stone',
    group: 'hiphop',
    description: 'Heavy locked pitch effect with darker low-mid formant weight.',
    defaults: { strength: 0.96, retuneSpeed: 0.03, formant: -2.0, wetDry: 0.94, harmonyLevel: 0.2, harmonyInterval: -12 },
    flavor: { drive: 0.14 },
  },
  {
    id: 'yummy',
    name: 'Yummy',
    group: 'hiphop',
    description: 'Silky sweet glossy vocal tune with airy high-end stereo width.',
    defaults: { strength: 0.86, retuneSpeed: 0.16, formant: 1.0, wetDry: 0.9, harmonyLevel: 0.22, harmonyInterval: 7 },
    flavor: { chorus: 0.18, shimmerBoost: 0.15 },
  },
  {
    id: 'play_card',
    name: 'Play Card',
    group: 'hiphop',
    description: 'Playful bouncy formant tilt with edgy hard-tuned transitions.',
    defaults: { strength: 0.94, retuneSpeed: 0.04, formant: 2.8, wetDry: 0.95, harmonyLevel: 0.14, harmonyInterval: 12 },
    flavor: { drive: 0.16, chorus: 0.12 },
  },
  {
    id: 'ocean',
    name: 'Ocean',
    group: 'hiphop',
    description: 'Wavy submerged chorus-tuned vocal swimming in wide space.',
    defaults: { strength: 0.82, retuneSpeed: 0.24, formant: -0.8, wetDry: 0.9, harmonyLevel: 0.28, harmonyInterval: -5 },
    flavor: { chorus: 0.36, doubleDetuneCents: 14 },
  },
  {
    id: 'telephone',
    name: 'Telephone',
    group: 'hiphop',
    description: 'Tight lo-fi bandpass radio voice with gritty midrange tuning.',
    defaults: { strength: 0.92, retuneSpeed: 0.1, formant: 0.8, wetDry: 0.94, harmonyLevel: 0, harmonyInterval: 0 },
    flavor: { bandpassTelephone: true, drive: 0.3 },
  },

  // ================= HYPERPOP (6) =================
  {
    id: 'simulacrum',
    name: 'Simulacrum',
    group: 'hyperpop',
    description: 'Glassy hyper-synthetic double with bright razor formant shift.',
    defaults: { strength: 1.0, retuneSpeed: 0.01, formant: 3.2, wetDry: 0.98, harmonyLevel: 0.34, harmonyInterval: 12 },
    flavor: { chorus: 0.26, shimmerBoost: 0.24, drive: 0.1 },
  },
  {
    id: 'ultrashift',
    name: 'Ultrashift',
    group: 'hyperpop',
    description: 'Extreme fast pitch jump with high octave shimmer layer.',
    defaults: { strength: 1.0, retuneSpeed: 0.0, formant: 4.5, wetDry: 0.96, harmonyLevel: 0.36, harmonyInterval: 12 },
    flavor: { pitchShiftSemis: 3, shimmerBoost: 0.3 },
  },
  {
    id: 'hyper',
    name: 'Hyper',
    group: 'hyperpop',
    description: 'Energetic glitter-pop tuning with wide detuned sheen.',
    defaults: { strength: 0.98, retuneSpeed: 0.02, formant: 2.4, wetDry: 0.96, harmonyLevel: 0.28, harmonyInterval: 7 },
    flavor: { chorus: 0.32, drive: 0.14 },
  },
  {
    id: 'bitz',
    name: 'Bitz',
    group: 'hyperpop',
    description: 'Bitcrushed digital hyperpop vocal with razor glitch artifacts.',
    defaults: { strength: 1.0, retuneSpeed: 0.01, formant: 1.8, wetDry: 0.95, harmonyLevel: 0.18, harmonyInterval: 12 },
    flavor: { bitCrush: 0.42, drive: 0.2 },
  },
  {
    id: 'amped',
    name: 'Amped',
    group: 'hyperpop',
    description: 'Saturated aggressive hyperpop lead with screaming presence.',
    defaults: { strength: 0.96, retuneSpeed: 0.03, formant: 1.2, wetDry: 0.95, harmonyLevel: 0.24, harmonyInterval: 5 },
    flavor: { drive: 0.4, chorus: 0.16 },
  },
  {
    id: 'applex',
    name: 'AppleX',
    group: 'hyperpop',
    description: 'Bright futuristic candy-coated vocal with glassy formant lift.',
    defaults: { strength: 0.97, retuneSpeed: 0.02, formant: 3.6, wetDry: 0.95, harmonyLevel: 0.26, harmonyInterval: 4 },
    flavor: { shimmerBoost: 0.28, chorus: 0.22 },
  },

  // ================= SCI-FI (6) =================
  {
    id: 'robot',
    name: 'Robot',
    group: 'scifi',
    description: 'Classic metallic ring-modulated android voice.',
    defaults: { strength: 1.0, retuneSpeed: 0.0, formant: -1, wetDry: 0.98, harmonyLevel: 0.18, harmonyInterval: 0 },
    flavor: { ringModHz: 110, ringModMix: 0.48 },
  },
  {
    id: 'futurescape',
    name: 'Futurescape',
    group: 'scifi',
    description: 'Wide cinematic cyber-vocal with ethereal shimmer and fifth.',
    defaults: { strength: 0.94, retuneSpeed: 0.06, formant: -1.8, wetDry: 0.92, harmonyLevel: 0.38, harmonyInterval: 7 },
    flavor: { chorus: 0.38, shimmerBoost: 0.34, ringModHz: 68, ringModMix: 0.14 },
  },
  {
    id: 'krafty',
    name: 'Krafty',
    group: 'scifi',
    description: 'Precision vocoder-inspired synth voice with robotic phrasing.',
    defaults: { strength: 1.0, retuneSpeed: 0.0, formant: 0.5, wetDry: 0.96, harmonyLevel: 0.28, harmonyInterval: -12 },
    flavor: { ringModHz: 165, ringModMix: 0.36, bitCrush: 0.18 },
  },
  {
    id: 'gorgon',
    name: 'Gorgon',
    group: 'scifi',
    description: 'Monster deep formant-dropped sub vocal with menacing grit.',
    defaults: { strength: 0.96, retuneSpeed: 0.05, formant: -7.0, wetDry: 0.95, harmonyLevel: 0.42, harmonyInterval: -12 },
    flavor: { pitchShiftSemis: -4, drive: 0.28, ringModHz: 46, ringModMix: 0.18 },
  },
  {
    id: 'halo',
    name: 'Halo',
    group: 'scifi',
    description: 'Angelic shimmering high-octave choir halo surrounding lead.',
    defaults: { strength: 0.88, retuneSpeed: 0.14, formant: 2.0, wetDry: 0.9, harmonyLevel: 0.46, harmonyInterval: 12 },
    flavor: { shimmerBoost: 0.42, chorus: 0.28 },
  },
  {
    id: 'drone',
    name: 'Drone',
    group: 'scifi',
    description: 'Hypnotic sustained metallic resonator locked to the track key.',
    defaults: { strength: 0.96, retuneSpeed: 0.02, formant: -2.5, wetDry: 0.94, harmonyLevel: 0.36, harmonyInterval: -5 },
    flavor: { droneMix: 0.4, chorus: 0.26, ringModHz: 82, ringModMix: 0.18 },
  },
];

export const AUTOPITCH_EFFECTS_MAP: Record<AutoPitchEffectId, AutoPitchEffectDef> =
  AUTOPITCH_EFFECTS.reduce((acc, item) => {
    acc[item.id] = item;
    return acc;
  }, {} as Record<AutoPitchEffectId, AutoPitchEffectDef>);

export function createDefaultAutoPitchSettings(
  effectId: AutoPitchEffectId = 'classic',
  vocalKey: RootKey = 'C',
  scaleMode: 'major' | 'minor' | 'chromatic' = 'minor'
): AutoPitchSettings {
  const def = AUTOPITCH_EFFECTS_MAP[effectId] ?? AUTOPITCH_EFFECTS[0];
  return {
    effectId: def.id,
    strength: def.defaults.strength,
    retuneSpeed: def.defaults.retuneSpeed,
    vocalKey,
    scaleMode,
    formant: def.defaults.formant,
    wetDry: def.defaults.wetDry,
    harmonyLevel: def.defaults.harmonyLevel,
    harmonyInterval: def.defaults.harmonyInterval,
    monitorEnabled: false,
  };
}

// Krumhansl-Kessler tonal pitch-class profiles for automatic key & scale detection
const MAJOR_PROFILE = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR_PROFILE = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

function correlateProfile(hist: number[], profile: number[], shift: number): number {
  let meanH = 0;
  let meanP = 0;
  for (let i = 0; i < 12; i++) {
    meanH += hist[i];
    meanP += profile[i];
  }
  meanH /= 12;
  meanP /= 12;
  let num = 0;
  let denH = 0;
  let denP = 0;
  for (let i = 0; i < 12; i++) {
    const h = hist[(i + shift) % 12] - meanH;
    const p = profile[i] - meanP;
    num += h * p;
    denH += h * h;
    denP += p * p;
  }
  const denom = Math.sqrt(denH * denP);
  return denom > 1e-8 ? num / denom : 0;
}

/**
 * Automatic vocal key detection from an AudioBuffer using autocorrelation pitch tracking
 * and Krumhansl-Kessler Major/Minor histogram correlation across all 12 keys.
 */
export function detectVocalKeyFromBuffer(buffer: AudioBuffer): {
  key: RootKey;
  scaleMode: 'major' | 'minor';
  confidence: number;
} {
  const sr = buffer.sampleRate;
  const ch = buffer.getChannelData(0);
  const hist = new Array<number>(12).fill(0);
  const winSize = 2048;
  const hop = Math.max(winSize, Math.floor(ch.length / 80));
  const minLag = Math.max(12, Math.floor(sr / 950));
  const maxLag = Math.min(Math.floor(winSize / 2) - 1, Math.floor(sr / 75));

  let voicedCount = 0;
  for (let start = 0; start + winSize < ch.length; start += hop) {
    let rms = 0;
    for (let i = 0; i < winSize; i++) {
      const s = ch[start + i];
      rms += s * s;
    }
    rms = Math.sqrt(rms / winSize);
    if (rms < 0.018) continue;

    let bestLag = -1;
    let bestCorr = 0;
    for (let lag = minLag; lag < maxLag; lag++) {
      let dot = 0;
      let norm = 0;
      for (let i = 0; i < winSize - lag; i += 2) {
        const a = ch[start + i];
        const b = ch[start + i + lag];
        dot += a * b;
        norm += a * a + b * b;
      }
      const corr = norm > 0 ? (2 * dot) / norm : 0;
      if (corr > bestCorr) {
        bestCorr = corr;
        bestLag = lag;
      }
    }
    if (bestLag > 0 && bestCorr > 0.62) {
      const freq = sr / bestLag;
      const midi = Math.round(freqToMidi(freq));
      const pc = ((midi % 12) + 12) % 12;
      hist[pc] += bestCorr * rms;
      voicedCount++;
    }
  }

  if (voicedCount < 2) {
    return { key: 'C', scaleMode: 'minor', confidence: 0.2 };
  }

  let bestKey: RootKey = 'C';
  let bestScale: 'major' | 'minor' = 'minor';
  let bestScore = -2;
  let secondScore = -2;

  for (let i = 0; i < 12; i++) {
    const maj = correlateProfile(hist, MAJOR_PROFILE, i);
    const min = correlateProfile(hist, MINOR_PROFILE, i);
    if (maj > bestScore) {
      secondScore = bestScore;
      bestScore = maj;
      bestKey = ROOT_KEYS[i];
      bestScale = 'major';
    } else if (maj > secondScore) {
      secondScore = maj;
    }
    if (min > bestScore) {
      secondScore = bestScore;
      bestScore = min;
      bestKey = ROOT_KEYS[i];
      bestScale = 'minor';
    } else if (min > secondScore) {
      secondScore = min;
    }
  }

  const confidence = Math.max(0.25, Math.min(0.98, 0.5 + (bestScore - Math.max(0, secondScore)) * 0.9 + Math.max(0, bestScore) * 0.25));
  return { key: bestKey, scaleMode: bestScale, confidence };
}
