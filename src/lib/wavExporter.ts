import { MixMetrics, Project } from '../types/studio';
import { beatsToSeconds, dbToGain, gainToDb } from './musicTheory';
import {
  createSaturationCurve,
  createStudioReverbIR,
  triggerDrumHit,
  triggerSynthNote,
} from './synthVoices';
import { applyOfflineMasterFinalizer } from './masterDspWorklet';
import { measureAudioBufferBS1770 } from './loudness';
import { buildFxDspChain } from './fxDspChain';
import { applyOfflineAutoPitchTrackEffect } from './pitchCorrector';
import { createDefaultAutoPitchSettings } from './autoPitchCatalog';
import { applyOfflineDenoise, DenoiseOptions } from './denoiser';

function findProjectDurationBeats(project: Project): number {
  let maxEnd = project.loopEnabled ? project.loopEndBeat : 16;
  for (const track of project.tracks) {
    for (const clip of track.clips) {
      const end = clip.startBeat + clip.durationBeats;
      if (end > maxEnd) maxEnd = end;
    }
  }
  return Math.max(4, maxEnd);
}

function applyOfflineNoiseGate(
  ctx: OfflineAudioContext,
  src: AudioBuffer,
  thresholdDb: number,
  releaseMs: number
): AudioBuffer {
  const out = ctx.createBuffer(src.numberOfChannels, src.length, src.sampleRate);
  const openThreshLin = Math.pow(10, thresholdDb / 20);
  const closeThreshLin = openThreshLin * 0.62;
  const envCoeff = Math.exp(-1 / Math.max(1, src.sampleRate * 0.012));
  const atkCoeff = Math.exp(-1 / Math.max(1, src.sampleRate * 0.004));
  const relCoeff = Math.exp(-1 / Math.max(1, (src.sampleRate * releaseMs) / 1000));
  const holdMax = Math.floor(src.sampleRate * 0.075);

  let env = 0;
  let gateGain = 1;
  let isOpen = true;
  let hold = 0;
  const chDatas: Float32Array[] = [];
  const outDatas: Float32Array[] = [];
  for (let ch = 0; ch < src.numberOfChannels; ch++) {
    chDatas.push(src.getChannelData(ch));
    outDatas.push(out.getChannelData(ch));
  }

  for (let i = 0; i < src.length; i++) {
    let peak = 0;
    for (let ch = 0; ch < src.numberOfChannels; ch++) {
      const a = Math.abs(chDatas[ch][i]);
      if (a > peak) peak = a;
    }
    env = envCoeff * env + (1 - envCoeff) * peak;
    if (isOpen) {
      if (env >= closeThreshLin) {
        hold = holdMax;
      } else if (hold > 0) {
        hold--;
      } else {
        isOpen = false;
      }
    } else if (env >= openThreshLin) {
      isOpen = true;
      hold = holdMax;
    }

    if (isOpen) {
      gateGain = atkCoeff * gateGain + (1 - atkCoeff) * 1.0;
    } else {
      gateGain = relCoeff * gateGain + (1 - relCoeff) * 0.015;
    }

    for (let ch = 0; ch < src.numberOfChannels; ch++) {
      outDatas[ch][i] = chDatas[ch][i] * gateGain;
    }
  }
  return out;
}

export async function renderProjectOffline(
  project: Project,
  assetBuffers: Map<string, AudioBuffer>,
  options?: {
    sampleRate?: 44100 | 48000;
    soloTrackId?: string | null;
    bypassMasterFx?: boolean;
    tailSeconds?: number;
  }
): Promise<AudioBuffer> {
  const sampleRate = options?.sampleRate ?? 44100;
  const tailSeconds = options?.tailSeconds ?? 1.25;
  const totalBeats = findProjectDurationBeats(project);
  const durationSeconds = beatsToSeconds(totalBeats, project.bpm) + tailSeconds;
  const frameCount = Math.max(sampleRate, Math.ceil(durationSeconds * sampleRate));

  const ctx = new OfflineAudioContext(2, frameCount, sampleRate);
  const master = project.master;
  const bypassed = options?.bypassMasterFx ?? master.bypassMasterFx;

  // Master Bus
  const intensity = bypassed ? 0 : Math.max(0, Math.min(1, master.intensity ?? 1));
  const masterIn = ctx.createGain();
  masterIn.gain.value = bypassed ? 1 : dbToGain(master.inputGainDb ?? 0);
  const eqLow = ctx.createBiquadFilter();
  eqLow.type = 'lowshelf';
  eqLow.frequency.value = 120;
  eqLow.gain.value = bypassed ? 0 : master.eqLowGain * intensity;

  const eqMid = ctx.createBiquadFilter();
  eqMid.type = 'peaking';
  eqMid.frequency.value = master.eqMidFreq;
  eqMid.Q.value = 0.85;
  eqMid.gain.value = bypassed ? 0 : master.eqMidGain * intensity;

  const eqHigh = ctx.createBiquadFilter();
  eqHigh.type = 'highshelf';
  eqHigh.frequency.value = 8000;
  eqHigh.gain.value = bypassed ? 0 : master.eqHighGain * intensity;

  const effRatio = 1 + (master.compRatio - 1) * intensity;
  const comp = ctx.createDynamicsCompressor();
  comp.knee.value = 12;
  comp.threshold.value = bypassed ? 0 : master.compThreshold;
  comp.ratio.value = bypassed ? 1 : effRatio;
  comp.attack.value = master.compAttack / 1000;
  comp.release.value = master.compRelease / 1000;

  const warmth = ctx.createWaveShaper();
  warmth.curve = createSaturationCurve(bypassed ? 0 : master.warmth * intensity);
  warmth.oversample = '4x';

  const makeup = ctx.createGain();
  makeup.gain.value = bypassed ? 1 : dbToGain(master.makeupGain * intensity);

  const masterOut = ctx.createGain();
  masterOut.gain.value = dbToGain(master.volumeDb);

  const useMb = !bypassed && Boolean(master.multibandEnabled);
  masterIn
    .connect(eqLow)
    .connect(eqMid)
    .connect(eqHigh);

  if (useMb) {
    // True 24 dB/oct Linkwitz-Riley (LR4) 3-Band Crossover for flat phase-coherent summation
    const makeBiquad = (type: BiquadFilterType, freq: number) => {
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = freq;
      f.Q.value = Math.SQRT1_2;
      return f;
    };

    const mbLow1 = makeBiquad('lowpass', 200);
    const mbLow2 = makeBiquad('lowpass', 200);
    const mbLowComp = ctx.createDynamicsCompressor();
    mbLowComp.knee.value = 10;
    mbLowComp.threshold.value = master.compThreshold - 2;
    mbLowComp.ratio.value = Math.max(1.2, 1 + (Math.max(1, master.compRatio) + 0.8 - 1) * intensity);
    mbLowComp.attack.value = 0.025;
    mbLowComp.release.value = 0.16;

    const mbMidHp1 = makeBiquad('highpass', 200);
    const mbMidHp2 = makeBiquad('highpass', 200);
    const mbMidLp1 = makeBiquad('lowpass', 3200);
    const mbMidLp2 = makeBiquad('lowpass', 3200);
    const mbMidComp = ctx.createDynamicsCompressor();
    mbMidComp.knee.value = 10;
    mbMidComp.threshold.value = master.compThreshold;
    mbMidComp.ratio.value = Math.max(1.1, effRatio);
    mbMidComp.attack.value = 0.014;
    mbMidComp.release.value = 0.12;

    const mbHigh1 = makeBiquad('highpass', 3200);
    const mbHigh2 = makeBiquad('highpass', 3200);
    const mbHighComp = ctx.createDynamicsCompressor();
    mbHighComp.knee.value = 8;
    mbHighComp.threshold.value = master.compThreshold - 1;
    mbHighComp.ratio.value = Math.max(1.2, 1 + (Math.max(1, master.compRatio) + 0.4 - 1) * intensity);
    mbHighComp.attack.value = 0.008;
    mbHighComp.release.value = 0.09;

    const mbSum = ctx.createGain();
    eqHigh.connect(mbLow1).connect(mbLow2).connect(mbLowComp).connect(mbSum);
    eqHigh.connect(mbMidHp1).connect(mbMidHp2).connect(mbMidLp1).connect(mbMidLp2).connect(mbMidComp).connect(mbSum);
    eqHigh.connect(mbHigh1).connect(mbHigh2).connect(mbHighComp).connect(mbSum);
    mbSum.connect(warmth);
  } else {
    eqHigh.connect(comp).connect(warmth);
  }

  // Final limiting + M/S stereo imaging + 120Hz sub-mono lock are applied cleanly
  // after startRendering() via applyOfflineMasterFinalizer for 1:1 parity with the AudioWorklet.
  warmth
    .connect(makeup)
    .connect(masterOut)
    .connect(ctx.destination);

  // Shared Reverb with mud-free return EQ (220Hz HPF + 7.8kHz silk LPF) & selectable studio space
  const revIn = ctx.createGain();
  const revConv = ctx.createConvolver();
  revConv.buffer = createStudioReverbIR(ctx, master.reverbDecay, master.reverbSpace ?? 'plate');
  const revHp = ctx.createBiquadFilter();
  revHp.type = 'highpass';
  revHp.frequency.value = 220;
  revHp.Q.value = 0.7;
  const revLp = ctx.createBiquadFilter();
  revLp.type = 'lowpass';
  revLp.frequency.value = 7800;
  revLp.Q.value = 0.65;
  const revRet = ctx.createGain();
  revRet.gain.value = 0.5;
  revIn.connect(revConv).connect(revHp).connect(revLp).connect(revRet).connect(masterIn);

  const delIn = ctx.createGain();
  const delaySec = Math.max(0.05, Math.min(1.9, beatsToSeconds(master.delayTimeBeats, project.bpm)));
  const pingPong = master.delayPingPong !== false;

  const delNode = ctx.createDelay(2.0);
  delNode.delayTime.value = delaySec;
  const delFilt = ctx.createBiquadFilter();
  delFilt.type = 'lowpass';
  delFilt.frequency.value = 3800;

  const delRet = ctx.createGain();
  delRet.gain.value = 0.45;

  const clampedDelayFb = Math.max(0, Math.min(0.85, master.delayFeedback));
  if (pingPong) {
    const delNodeR = ctx.createDelay(2.0);
    delNodeR.delayTime.value = delaySec;
    const delFiltR = ctx.createBiquadFilter();
    delFiltR.type = 'lowpass';
    delFiltR.frequency.value = 3400;
    const crossLR = ctx.createGain();
    crossLR.gain.value = clampedDelayFb;
    const crossRL = ctx.createGain();
    crossRL.gain.value = clampedDelayFb;
    const panL = ctx.createStereoPanner();
    panL.pan.value = -0.72;
    const panR = ctx.createStereoPanner();
    panR.pan.value = 0.72;

    delIn.connect(delNode);
    delNode.connect(delFilt);
    delNodeR.connect(delFiltR);
    delFilt.connect(crossLR).connect(delNodeR);
    delFiltR.connect(crossRL).connect(delNode);
    delFilt.connect(panL).connect(delRet);
    delFiltR.connect(panR).connect(delRet);
  } else {
    const delFb = ctx.createGain();
    delFb.gain.value = clampedDelayFb;
    delIn.connect(delNode);
    delNode.connect(delFilt).connect(delFb).connect(delNode);
    delFilt.connect(delRet);
  }
  delRet.connect(masterIn);

  const anySolo = project.tracks.some((t) => t.solo);

  // Pre-collect kick hits for rhythmic sidechain ducking parity
  const kickHits: Array<{ when: number; velocity: number }> = [];
  for (const track of project.tracks) {
    const audible = anySolo ? track.solo : !track.muted;
    if (!audible) continue;
    for (const clip of track.clips) {
      if (clip.type !== 'drum' || !clip.drum) continue;
      const drum = clip.drum;
      const kickRow = drum.rows[0];
      if (!kickRow || kickRow.muted) continue;
      const stepLenBeats = 0.25;
      const patternLen = drum.stepCount * stepLenBeats;
      const loops = Math.ceil(clip.durationBeats / patternLen);
      for (let l = 0; l < loops; l++) {
        for (let s = 0; s < drum.stepCount; s++) {
          const swingOffset = s % 2 === 1 ? drum.swing * 0.22 : 0;
          const localBeat = l * patternLen + s * stepLenBeats + swingOffset;
          if (localBeat >= clip.durationBeats) continue;
          const cell = kickRow.steps[s];
          if (cell?.active) {
            kickHits.push({
              when: beatsToSeconds(clip.startBeat + localBeat, project.bpm),
              velocity: cell.velocity,
            });
          }
        }
      }
    }
  }
  kickHits.sort((a, b) => a.when - b.when);

  for (const track of project.tracks) {
    if (options?.soloTrackId) {
      if (track.id !== options.soloTrackId) continue;
    } else {
      const audible = anySolo ? track.solo : !track.muted;
      if (!audible) continue;
    }

    const allOff = Boolean(track.fxAllBypassed);
    const denoiseOff = allOff || Boolean(track.fxBypass?.denoise);
    const gateOff = allOff || Boolean(track.fxBypass?.gate);
    const eqOff = allOff || Boolean(track.fxBypass?.eq);
    const compOff = allOff || Boolean(track.fxBypass?.comp);
    const colorOff = allOff || Boolean(track.fxBypass?.color);
    const spaceOff = allOff || Boolean(track.fxBypass?.space);

    const input = ctx.createGain();
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = eqOff ? 20 : track.eq.highPassFreq;

    const tLow = ctx.createBiquadFilter();
    tLow.type = 'lowshelf';
    tLow.frequency.value = 180;
    tLow.gain.value = eqOff ? 0 : track.eq.lowGain;

    const tMid = ctx.createBiquadFilter();
    tMid.type = 'peaking';
    tMid.frequency.value = track.eq.midFreq;
    tMid.Q.value = 1.1;
    tMid.gain.value = eqOff ? 0 : track.eq.midGain;

    const tHigh = ctx.createBiquadFilter();
    tHigh.type = 'highshelf';
    tHigh.frequency.value = 6000;
    tHigh.gain.value = eqOff ? 0 : track.eq.highGain;

    const hasDynamicDeEsser =
      !allOff && Boolean(track.fxChain?.some((s) => s.enabled && s.effectId === 'deesser'));
    const deEss = ctx.createBiquadFilter();
    deEss.type = 'peaking';
    deEss.Q.value = 2.2;
    deEss.frequency.value = track.vocal?.deEssFreq ?? 6800;
    deEss.gain.value =
      colorOff || hasDynamicDeEsser ? 0 : Math.max(-4.5, track.vocal?.deEssGain ?? 0);

    const drive = ctx.createWaveShaper();
    const satAmt = colorOff ? 0 : Math.min(1, (track.vocal?.drive ?? 0) + (track.fx?.saturation ?? 0));
    drive.curve = createSaturationCurve(satAmt);

    const lofiFilter = ctx.createBiquadFilter();
    lofiFilter.type = 'lowpass';
    const lofi = colorOff ? 0 : track.fx?.lofiTone ?? 0;
    lofiFilter.frequency.value = lofi <= 0.01 ? 20000 : 14000 * Math.pow(0.09, lofi);

    const chorusAmount = spaceOff
      ? 0
      : Math.max(track.fx?.chorus ?? 0, (track.vocal?.doubler ?? 0) * 0.45);

    const tComp = ctx.createDynamicsCompressor();
    tComp.threshold.value = !compOff && track.comp.enabled ? track.comp.threshold : 0;
    tComp.ratio.value = !compOff && track.comp.enabled ? track.comp.ratio : 1;
    tComp.attack.value = track.comp.attack;
    tComp.release.value = track.comp.release;

    const compTrim = ctx.createGain();
    if (!compOff && track.comp.enabled) {
      const excessGainDb = Math.min(
        10,
        Math.max(0, -track.comp.threshold - 6) * (1 - 1 / Math.max(1.05, track.comp.ratio)) * 0.48
      );
      compTrim.gain.value = dbToGain(-excessGainDb);
    } else {
      compTrim.gain.value = 1;
    }

    const pan = ctx.createStereoPanner();
    pan.pan.value = track.pan;
    if (track.automation?.pan?.length) {
      const sorted = [...track.automation.pan].sort((a, b) => a.beat - b.beat);
      pan.pan.setValueAtTime(sorted[0].value, 0);
      sorted.forEach((pt) => {
        pan.pan.linearRampToValueAtTime(pt.value, beatsToSeconds(pt.beat, project.bpm));
      });
    }

    const fader = ctx.createGain();
    fader.gain.value = dbToGain(track.volumeDb);
    if (track.automation?.volume?.length) {
      const sorted = [...track.automation.volume].sort((a, b) => a.beat - b.beat);
      fader.gain.setValueAtTime(dbToGain(sorted[0].value), 0);
      sorted.forEach((pt) => {
        fader.gain.linearRampToValueAtTime(dbToGain(pt.value), beatsToSeconds(pt.beat, project.bpm));
      });
    }

    const revSend = ctx.createGain();
    revSend.gain.value = spaceOff ? 0 : track.reverbSend;

    const delSend = ctx.createGain();
    delSend.gain.value = spaceOff ? 0 : track.delaySend;

    input
      .connect(hp)
      .connect(tLow)
      .connect(tMid)
      .connect(tHigh)
      .connect(deEss)
      .connect(drive)
      .connect(lofiFilter)
      .connect(tComp)
      .connect(compTrim);

    const sidechainGain = ctx.createGain();
    sidechainGain.gain.value = 1;
    if (track.sidechain?.enabled && track.sidechain.amount > 0.01 && kickHits.length > 0) {
      const relSec = Math.max(0.05, (track.sidechain.releaseMs || 180) / 1000);
      for (let hi = 0; hi < kickHits.length; hi++) {
        const hit = kickHits[hi];
        const nextHit = kickHits[hi + 1];
        const gap = nextHit ? Math.max(0.02, nextHit.when - hit.when) : Infinity;
        const effectiveRel = Math.min(relSec, Math.max(0.015, gap - 0.01));
        const duckGain = Math.max(0.06, 1 - Math.min(0.92, track.sidechain.amount * hit.velocity * 0.88));
        sidechainGain.gain.setValueAtTime(1.0, hit.when);
        sidechainGain.gain.linearRampToValueAtTime(duckGain, hit.when + 0.008);
        sidechainGain.gain.exponentialRampToValueAtTime(1.0, hit.when + 0.008 + effectiveRel);
      }
    }

    const scaleForAp: 'major' | 'minor' | 'chromatic' =
      project.scale === 'major'
        ? 'major'
        : project.scale === 'chromatic'
          ? 'chromatic'
          : 'minor';
    const activeAutoPitch =
      !allOff && track.vocal?.pitchCorrectEnabled
        ? (track.vocal.autoPitch ?? {
            ...createDefaultAutoPitchSettings('classic', project.rootKey, scaleForAp),
            retuneSpeed: track.vocal.retuneSpeed ?? 0.22,
            wetDry: track.vocal.pitchMix ?? 0.88,
            strength: Math.max(0.62, track.vocal.pitchMix ?? 0.88),
          })
        : undefined;
    const hasActiveChain =
      !allOff && (Boolean(track.fxChain?.some((s) => s.enabled)) || Boolean(activeAutoPitch));
    const autoVocalClean = track.type === 'vocal' && hasActiveChain && !track.fxBypass?.gate;
    const gateActive = !gateOff && (Boolean(track.gate?.enabled) || autoVocalClean);
    const gateThresholdDb = track.gate?.enabled ? (track.gate.thresholdDb ?? -52) : -52;
    const gateReleaseMs = track.gate?.enabled ? (track.gate.releaseMs ?? 220) : 220;

    // Merge track pre-stage denoiser + any active 'denoiser' slot in fxChain into a single lossless STFT pass
    const rackDenoiserSlot = !allOff
      ? track.fxChain?.find((s) => s.enabled && s.effectId === 'denoiser')
      : undefined;
    const trackDenoiserActive = !denoiseOff && Boolean(track.denoiser?.enabled);
    let effectiveDenoise: DenoiseOptions | null = null;
    if (trackDenoiserActive || rackDenoiserSlot) {
      const a1 = trackDenoiserActive ? (track.denoiser?.amount ?? 0.65) : 0;
      const a2 = rackDenoiserSlot ? (rackDenoiserSlot.params.amount ?? 0.65) : 0;
      const s1 = trackDenoiserActive ? (track.denoiser?.sensitivity ?? 0.55) : 0;
      const s2 = rackDenoiserSlot ? (rackDenoiserSlot.params.sensitivity ?? 0.55) : 0;
      const p1 = trackDenoiserActive ? (track.denoiser?.preserveVoice ?? 0.72) : 0;
      const p2 = rackDenoiserSlot ? (rackDenoiserSlot.params.preserveVoice ?? 0.72) : 0;
      effectiveDenoise = {
        amount: Math.min(1, 1 - (1 - a1) * (1 - a2)),
        sensitivity: Math.max(s1, s2),
        preserveVoice: trackDenoiserActive && rackDenoiserSlot ? Math.max(p1, p2) : p1 || p2,
        rumbleCut:
          (trackDenoiserActive && track.denoiser?.rumbleCut !== false) ||
          Boolean(rackDenoiserSlot && (rackDenoiserSlot.params.rumbleCut ?? 1) >= 0.5),
      };
    }

    const fxChainNode =
      !allOff && ((track.fxChain?.some((s) => s.enabled)) || Boolean(activeAutoPitch))
        ? buildFxDspChain(ctx, track.fxChain, track.fxMix ?? 1, activeAutoPitch)
        : null;
    const tunedClipCache = new Map<string, AudioBuffer>();

    if (fxChainNode) {
      compTrim.connect(fxChainNode.input);
      fxChainNode.output.connect(sidechainGain).connect(pan).connect(fader);
    } else {
      compTrim.connect(sidechainGain).connect(pan).connect(fader);
    }

    if (chorusAmount > 0.01) {
      const chorusHp = ctx.createBiquadFilter();
      chorusHp.type = 'highpass';
      chorusHp.frequency.value = 240;
      chorusHp.Q.value = 0.7;
      const chorusDelayL = ctx.createDelay(0.1);
      chorusDelayL.delayTime.value = 0.013;
      const chorusDelayR = ctx.createDelay(0.1);
      chorusDelayR.delayTime.value = 0.021;
      const chorusPanL = ctx.createStereoPanner();
      chorusPanL.pan.value = -0.72;
      const chorusPanR = ctx.createStereoPanner();
      chorusPanR.pan.value = 0.72;
      const chorusWet = ctx.createGain();
      chorusWet.gain.value = chorusAmount * 0.4;
      const chorusLfo = ctx.createOscillator();
      const chorusDepthL = ctx.createGain();
      const chorusDepthR = ctx.createGain();
      chorusLfo.type = 'sine';
      chorusLfo.frequency.value = 0.36;
      chorusDepthL.gain.value = 0.00095;
      chorusDepthR.gain.value = -0.00095;
      chorusLfo.connect(chorusDepthL).connect(chorusDelayL.delayTime);
      chorusLfo.connect(chorusDepthR).connect(chorusDelayR.delayTime);
      chorusLfo.start(0);

      compTrim.connect(chorusHp);
      chorusHp.connect(chorusDelayL).connect(chorusPanL).connect(chorusWet);
      chorusHp.connect(chorusDelayR).connect(chorusPanR).connect(chorusWet);
      if (fxChainNode) {
        chorusWet.connect(fxChainNode.input);
      } else {
        chorusWet.connect(sidechainGain);
      }
    }

    fader.connect(masterIn);
    fader.connect(revSend).connect(revIn);
    fader.connect(delSend).connect(delIn);

    for (const clip of track.clips) {
      if (clip.type === 'drum' && clip.drum) {
        const drum = clip.drum;
        const stepLenBeats = 0.25;
        const patternLen = drum.stepCount * stepLenBeats;
        const loops = Math.ceil(clip.durationBeats / patternLen);
        for (let l = 0; l < loops; l++) {
          for (let s = 0; s < drum.stepCount; s++) {
            const swingOffset = s % 2 === 1 ? drum.swing * 0.22 : 0;
            const localBeat = l * patternLen + s * stepLenBeats + swingOffset;
            if (localBeat >= clip.durationBeats) continue;
            const when = beatsToSeconds(clip.startBeat + localBeat, project.bpm);
            drum.rows.forEach((row, rIdx) => {
              if (!row.muted && row.steps[s]?.active) {
                triggerDrumHit(ctx, input, drum.kitId, rIdx, when, row.steps[s].velocity, row.pitch, row.gain);
              }
            });
          }
        }
      } else if (clip.type === 'midi' && clip.midi && track.synth) {
        for (const note of clip.midi.notes) {
          if (note.startBeat >= clip.durationBeats) continue;
          const durBeats = Math.min(note.durationBeats, clip.durationBeats - note.startBeat);
          triggerSynthNote(
            ctx,
            input,
            note.pitch,
            track.synth,
            beatsToSeconds(clip.startBeat + note.startBeat, project.bpm),
            beatsToSeconds(durBeats, project.bpm),
            note.velocity
          );
        }
      } else if (clip.type === 'audio' && clip.audio) {
        const rawBuf = assetBuffers.get(clip.audio.assetId);
        if (!rawBuf) continue;
        const denoiseSig = effectiveDenoise
          ? `${effectiveDenoise.amount.toFixed(2)}_${effectiveDenoise.sensitivity.toFixed(2)}_${effectiveDenoise.preserveVoice.toFixed(2)}_${effectiveDenoise.rumbleCut ? 1 : 0}`
          : '0';
        const cacheKey = `${clip.audio.assetId}:${denoiseSig}:${gateActive ? `${gateThresholdDb}_${gateReleaseMs}` : 0}:${activeAutoPitch ? 1 : 0}`;
        let buf = tunedClipCache.get(cacheKey);
        if (!buf) {
          const denoisedBuf = effectiveDenoise
            ? applyOfflineDenoise(rawBuf, effectiveDenoise).buffer
            : rawBuf;
          const gatedBuf = gateActive
            ? applyOfflineNoiseGate(ctx, denoisedBuf, gateThresholdDb, gateReleaseMs)
            : denoisedBuf;
          buf = activeAutoPitch
            ? applyOfflineAutoPitchTrackEffect(gatedBuf, activeAutoPitch)
            : gatedBuf;
          tunedClipCache.set(cacheKey, buf);
        }
        const src = ctx.createBufferSource();
        src.buffer = buf;
        const rate = clip.audio.playbackRate || 1;
        src.playbackRate.value = rate;
        if (clip.audio.pitchSemitones) {
          src.detune.value = clip.audio.pitchSemitones * 100;
        }
        const g = ctx.createGain();
        const targetGain = clip.audio.gain ?? 1;
        const startSec = beatsToSeconds(clip.startBeat, project.bpm);
        const offsetSec = Math.max(0, beatsToSeconds(clip.audio.offsetBeats, project.bpm) * rate);
        const bufferDurSec = Math.min(
          buf.duration - offsetSec,
          beatsToSeconds(clip.durationBeats, project.bpm) * rate
        );
        const durSec = bufferDurSec / rate;
        if (durSec > 0.01 && offsetSec < buf.duration) {
          const fadeInSec = Math.min(durSec * 0.45, beatsToSeconds(clip.audio.fadeIn || 0, project.bpm));
          const fadeOutSec = Math.min(durSec * 0.45, beatsToSeconds(clip.audio.fadeOut || 0, project.bpm));
          const effFadeIn = Math.max(0.003, fadeInSec);
          const effFadeOut = Math.max(0.003, fadeOutSec);
          g.gain.setValueAtTime(0.0001, startSec);
          g.gain.linearRampToValueAtTime(targetGain, startSec + effFadeIn);
          const fadeOutStart = startSec + Math.max(effFadeIn, durSec - effFadeOut);
          g.gain.setValueAtTime(targetGain, fadeOutStart);
          g.gain.linearRampToValueAtTime(0.0001, startSec + durSec);
          src.connect(g).connect(input);
          src.start(startSec, offsetSec, durSec);
        }
      }
    }
  }

  const rendered = await ctx.startRendering();
  const effWidth = 1.0 + (master.stereoWidth - 1.0) * intensity;
  applyOfflineMasterFinalizer(rendered, {
    stereoWidth: bypassed ? 1.0 : effWidth,
    subMono: !bypassed && master.subMonoEnabled !== false,
    ceilingDb: bypassed ? -0.1 : master.limiterCeiling,
    bypass: bypassed,
  });
  return rendered;
}

export function analyzeAudioBufferMetrics(buffer: AudioBuffer): MixMetrics {
  const m = measureAudioBufferBS1770(buffer);
  return {
    peakDb: m.truePeakDb,
    rmsDb: m.rmsDb,
    crestDb: m.crestDb,
    estimatedLufs: m.integratedLufs,
    lowEnergyDb: m.lowEnergyDb,
    midEnergyDb: m.midEnergyDb,
    highEnergyDb: m.highEnergyDb,
    durationSeconds: Number(buffer.duration.toFixed(2)),
  };
}

/**
 * Precision 2-pass ITU-R BS.1770-4 loudness normalization with true-peak lookahead limiting.
 * Brings finished masters accurately to streaming targets (e.g. -14 LUFS Spotify, -9 LUFS Club)
 * while guaranteeing inter-sample peaks never breach ceilingDb.
 */
export function normalizeBufferToTargetLufs(
  buffer: AudioBuffer,
  targetLufs: number,
  ceilingDb = -1.0
): void {
  const chCount = Math.min(2, buffer.numberOfChannels);
  const len = buffer.length;

  for (let pass = 0; pass < 2; pass++) {
    const measured = measureAudioBufferBS1770(buffer);
    if (measured.integratedLufs <= -55) return;
    const diffDb = targetLufs - measured.integratedLufs;
    if (Math.abs(diffDb) < 0.2 && measured.truePeakDb <= ceilingDb + 0.1) break;
    // Cap boost safely so quiet intros never get slammed into distortion
    const safeDiffDb = Math.max(-18, Math.min(18, diffDb));
    const gainLin = dbToGain(safeDiffDb);

    for (let ch = 0; ch < chCount; ch++) {
      const data = buffer.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        data[i] *= gainLin;
      }
    }

    applyOfflineMasterFinalizer(buffer, {
      stereoWidth: 1.0,
      subMono: false,
      ceilingDb,
      bypass: false,
    });
  }
}

export function encodeAudioBufferToWav(buffer: AudioBuffer, bitDepth: 16 | 24 = 24): Blob {
  const numChannels = Math.min(2, buffer.numberOfChannels);
  const sampleRate = buffer.sampleRate;
  const numFrames = buffer.length;
  const bytesPerSample = bitDepth / 8;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = numFrames * blockAlign;
  const arrayBuffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(arrayBuffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true);  // Linear PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitDepth, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  const channels: Float32Array[] = [];
  for (let ch = 0; ch < numChannels; ch++) {
    channels.push(buffer.getChannelData(ch));
  }

  let offset = 44;
  for (let i = 0; i < numFrames; i++) {
    for (let ch = 0; ch < numChannels; ch++) {
      let sample = channels[ch][i];
      if (!Number.isFinite(sample)) sample = 0;
      const absS = sample < 0 ? -sample : sample;
      if (absS > 0.94) {
        const sign = sample < 0 ? -1 : 1;
        sample = sign * (0.94 + 0.058 * Math.tanh((absS - 0.94) * 10));
      }
      sample = Math.max(-1, Math.min(1, sample));
      if (bitDepth === 16) {
        // Subtle TPDF dither for cleaner 16-bit quantization
        const dither = (Math.random() - Math.random()) / 32768;
        sample = Math.max(-1, Math.min(1, sample + dither));
        view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
        offset += 2;
      } else {
        const val = Math.round(sample < 0 ? sample * 0x800000 : sample * 0x7fffff);
        view.setUint8(offset, val & 0xff);
        view.setUint8(offset + 1, (val >> 8) & 0xff);
        view.setUint8(offset + 2, (val >> 16) & 0xff);
        offset += 3;
      }
    }
  }

  return new Blob([arrayBuffer], { type: 'audio/wav' });
}

export function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
