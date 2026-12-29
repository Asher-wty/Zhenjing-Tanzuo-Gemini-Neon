import * as THREE from 'three';
import type { UpdateState } from '../core/types';
import { LANDMARKS } from '../core/worldConfig';

export interface AudioSystem {
  setEnabled(enabled: boolean): boolean;
  isEnabled(): boolean;
  update(state: UpdateState, camera: THREE.PerspectiveCamera): void;
  dispose(): void;
}

// D Major Pentatonic (古韵五声: D4, E4, F#4, A4, B4, D5, E5, A5)
const PENTATONIC_HZ = [293.66, 329.63, 369.99, 440.0, 493.88, 587.33, 659.25, 880.0];

// Pre-filter heritage landmarks that trigger subtle guzheng/bell shimmer
const HERITAGE_ANCHORS = LANDMARKS.filter(
  (lm) =>
    lm.category === 'imperial' ||
    lm.category === 'garden' ||
    lm.category === 'greatwall'
).map((lm) => ({
  x: lm.position[0],
  y: lm.position[1],
  z: lm.position[2],
}));

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function createPinkNoiseBuffer(ctx: AudioContext, seconds = 4): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.05;
      b6 = white * 0.115926;
    }
  }
  return buffer;
}

/**
 * Pure Web Audio API Procedural Beijing Soundscape:
 * - Starts muted by default (zero autoplay warnings, lazy AudioContext creation)
 * - Layer 1: Altitude-reactive filtered pink-noise wind + subtle rain patter
 * - Layer 2: Soft low-altitude metropolitan urban ambience near Rings 2-5
 * - Layer 3: Serene occasional pentatonic bell / guzheng harmonic shimmer near imperial landmarks & Great Wall
 */
export function createAudioSystem(): AudioSystem {
  let enabled = false;
  let ctx: AudioContext | null = null;
  let masterGain: GainNode | null = null;
  let windGain: GainNode | null = null;
  let windFilter: BiquadFilterNode | null = null;
  let urbanGain: GainNode | null = null;
  let urbanFilter: BiquadFilterNode | null = null;
  let rainGain: GainNode | null = null;
  let chimeInput: GainNode | null = null;
  let noiseSources: AudioBufferSourceNode[] = [];

  let nextChimeCountdown = 2.2;
  let lastNoteIdx = 3;

  function initAudioGraph(): boolean {
    if (ctx) return true;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return false;

    try {
      ctx = new AudioCtx();
    } catch {
      return false;
    }

    masterGain = ctx.createGain();
    masterGain.gain.value = 0.0001;
    masterGain.connect(ctx.destination);

    const pinkBuffer = createPinkNoiseBuffer(ctx, 5);

    // 1. Altitude Wind Channel
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = pinkBuffer;
    windSrc.loop = true;

    windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 340;
    windFilter.Q.value = 0.85;

    windGain = ctx.createGain();
    windGain.gain.value = 0.18;

    windSrc.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(masterGain);
    windSrc.start();
    noiseSources.push(windSrc);

    // 2. Urban Ambience Channel (warm low city murmur)
    const urbanSrc = ctx.createBufferSource();
    urbanSrc.buffer = pinkBuffer;
    urbanSrc.loop = true;

    urbanFilter = ctx.createBiquadFilter();
    urbanFilter.type = 'lowpass';
    urbanFilter.frequency.value = 165;
    urbanFilter.Q.value = 0.6;

    urbanGain = ctx.createGain();
    urbanGain.gain.value = 0.22;

    urbanSrc.connect(urbanFilter);
    urbanFilter.connect(urbanGain);
    urbanGain.connect(masterGain);
    urbanSrc.start(0, 1.3);
    noiseSources.push(urbanSrc);

    // 3. Soft Rain Shimmer Channel (high-band filtered noise)
    const rainSrc = ctx.createBufferSource();
    rainSrc.buffer = pinkBuffer;
    rainSrc.loop = true;

    const rainFilter = ctx.createBiquadFilter();
    rainFilter.type = 'highpass';
    rainFilter.frequency.value = 1850;

    rainGain = ctx.createGain();
    rainGain.gain.value = 0.0001;

    rainSrc.connect(rainFilter);
    rainFilter.connect(rainGain);
    rainGain.connect(masterGain);
    rainSrc.start(0, 2.7);
    noiseSources.push(rainSrc);

    // 4. Imperial Pentatonic Chime / Guzheng Echo Bus
    chimeInput = ctx.createGain();
    chimeInput.gain.value = 0.24;

    const delayL = ctx.createDelay(1.0);
    delayL.delayTime.value = 0.38;
    const delayFeedback = ctx.createGain();
    delayFeedback.gain.value = 0.36;
    const delayTone = ctx.createBiquadFilter();
    delayTone.type = 'lowpass';
    delayTone.frequency.value = 1600;

    chimeInput.connect(masterGain);
    chimeInput.connect(delayL);
    delayL.connect(delayTone);
    delayTone.connect(delayFeedback);
    delayFeedback.connect(delayL);
    delayTone.connect(masterGain);

    return true;
  }

  function triggerImperialChime(proximity: number): void {
    if (!ctx || !chimeInput || ctx.state !== 'running') return;

    // Pick a harmonious step in D major pentatonic
    const step = Math.floor(Math.random() * 4) - 1;
    const idx = clamp(
      (lastNoteIdx + (step === 0 ? 2 : step) + PENTATONIC_HZ.length) %
        PENTATONIC_HZ.length,
      0,
      PENTATONIC_HZ.length - 1
    );
    lastNoteIdx = idx;
    const freq = PENTATONIC_HZ[idx];
    const now = ctx.currentTime;
    const peak = 0.055 * proximity;

    // Fundamental + delicate 2nd harmonic (guzheng / bronze chime shimmer)
    const osc1 = ctx.createOscillator();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(freq, now);

    const osc2 = ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(freq * 2.0, now);

    const env1 = ctx.createGain();
    env1.gain.setValueAtTime(0.0001, now);
    env1.gain.exponentialRampToValueAtTime(peak, now + 0.035);
    env1.gain.exponentialRampToValueAtTime(0.0001, now + 3.4);

    const env2 = ctx.createGain();
    env2.gain.setValueAtTime(0.0001, now);
    env2.gain.exponentialRampToValueAtTime(peak * 0.22, now + 0.02);
    env2.gain.exponentialRampToValueAtTime(0.0001, now + 1.3);

    osc1.connect(env1);
    osc2.connect(env2);
    env1.connect(chimeInput);
    env2.connect(chimeInput);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + 3.6);
    osc2.stop(now + 1.5);
  }

  function setEnabled(next: boolean): boolean {
    if (next === enabled) return enabled;
    if (next) {
      const ok = initAudioGraph();
      if (!ok || !ctx || !masterGain) {
        enabled = false;
        return false;
      }
      if (ctx.state === 'suspended') {
        void ctx.resume();
      }
      const now = ctx.currentTime;
      masterGain.gain.cancelScheduledValues(now);
      masterGain.gain.setValueAtTime(Math.max(masterGain.gain.value, 0.0001), now);
      masterGain.gain.linearRampToValueAtTime(0.55, now + 0.75);
      enabled = true;
    } else {
      enabled = false;
      if (ctx && masterGain) {
        const now = ctx.currentTime;
        masterGain.gain.cancelScheduledValues(now);
        masterGain.gain.setValueAtTime(masterGain.gain.value, now);
        masterGain.gain.linearRampToValueAtTime(0.0001, now + 0.45);
      }
    }
    return enabled;
  }

  function isEnabled(): boolean {
    return enabled;
  }

  function update(state: UpdateState, camera: THREE.PerspectiveCamera): void {
    if (!enabled || !ctx || !windGain || !windFilter || !urbanGain || !urbanFilter || !rainGain) {
      return;
    }
    if (ctx.state !== 'running') return;

    const now = ctx.currentTime;
    const alt = Math.max(0, camera.position.y);
    const radialDist = Math.hypot(camera.position.x, camera.position.z);

    // 1. Altitude Wind modulation
    const altNorm = clamp(alt / 500, 0, 1);
    const windTarget = 0.08 + altNorm * 0.28 + (state.weather === 'snow' ? 0.08 : 0);
    const windFreq = 220 + altNorm * 420 + Math.sin(state.elapsed * 0.35) * 45;
    windGain.gain.setTargetAtTime(windTarget, now, 0.25);
    windFilter.frequency.setTargetAtTime(windFreq, now, 0.3);

    // 2. Urban Ambience modulation (richer near city center & low altitude, quieter at night)
    const urbanFactor =
      (1 - clamp(alt / 340, 0, 1)) *
      (1 - clamp((radialDist - 700) / 1400, 0, 1)) *
      (1 - state.nightFactor * 0.35);
    urbanGain.gain.setTargetAtTime(0.03 + urbanFactor * 0.28, now, 0.3);
    urbanFilter.frequency.setTargetAtTime(125 + urbanFactor * 110, now, 0.3);

    // 3. Rain Patter modulation
    const rainTarget = state.weather === 'rain' ? 0.22 : 0.0001;
    rainGain.gain.setTargetAtTime(rainTarget, now, 0.45);

    // 4. Imperial Heritage Pentatonic Shimmer
    let minHeritageDist = Infinity;
    for (let i = 0; i < HERITAGE_ANCHORS.length; i++) {
      const h = HERITAGE_ANCHORS[i];
      const d = Math.hypot(camera.position.x - h.x, camera.position.y - h.y, camera.position.z - h.z);
      if (d < minHeritageDist) minHeritageDist = d;
    }

    if (minHeritageDist < 520) {
      nextChimeCountdown -= Math.min(state.delta, 0.1);
      if (nextChimeCountdown <= 0) {
        const proximity = clamp(1 - minHeritageDist / 520, 0.25, 1.0);
        triggerImperialChime(proximity);
        nextChimeCountdown = 3.2 + Math.random() * 3.8;
      }
    } else {
      nextChimeCountdown = Math.min(nextChimeCountdown, 1.8);
    }
  }

  function dispose(): void {
    for (const src of noiseSources) {
      try {
        src.stop();
      } catch {
        // ignore if already stopped
      }
    }
    noiseSources = [];
    if (ctx) {
      void ctx.close();
      ctx = null;
    }
    enabled = false;
  }

  return {
    setEnabled,
    isEnabled,
    update,
    dispose,
  };
}
