/**
 * HORIZON VI: FUJI APEX — Procedural Web Audio Festival Radio
 * Zero-dependency Web Audio synthesizer & lookahead step sequencer with 4 modes:
 *  - 'pulse'    : HORIZON PULSE (126 BPM Tokyo Synthwave / Outrun)
 *  - 'eurobeat' : TOUGE EUROBEAT (152 BPM Initial D / Hakone Drift)
 *  - 'kyoto'    : KYOTO MIDNIGHT (94 BPM Japanese Pentatonic Lo-Fi + Vinyl)
 *  - 'off'      : Radio Off (Pure Engine Symphony)
 */

import type { RadioStationId, RadioStationInfo } from '../types';

export type { RadioStationId, RadioStationInfo };

const STATION_ORDER: readonly RadioStationId[] = ['pulse', 'eurobeat', 'kyoto', 'off'];

const STATIONS: Record<RadioStationId, RadioStationInfo> = {
  pulse: {
    id: 'pulse',
    name: 'HORIZON PULSE',
    trackTitle: 'Shibuya Horizon (VIP Mix)',
    artist: 'KAZE & THE NEON RUNNERS',
    bpm: 126,
    accentColor: '#ff2d75',
  },
  eurobeat: {
    id: 'eurobeat',
    name: 'TOUGE EUROBEAT',
    trackTitle: 'HAKONE OVERDRIVE',
    artist: 'AKINA SUPER EURO',
    bpm: 152,
    accentColor: '#ff9500',
  },
  kyoto: {
    id: 'kyoto',
    name: 'KYOTO MIDNIGHT',
    trackTitle: 'Lanterns Over Arashiyama',
    artist: 'SORA LO-FI',
    bpm: 94,
    accentColor: '#7c6cff',
  },
  off: {
    id: 'off',
    name: 'RADIO OFF',
    trackTitle: 'Pure Engine Symphony',
    artist: 'FUJI APEX',
    bpm: 0,
    accentColor: '#8e9aaf',
  },
};

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

// ============================================================================
// MUSICAL COMPOSITIONS (8-bar / 128-step evolving arrangements)
// ============================================================================

// --- 1. HORIZON PULSE (126 BPM, A minor Synthwave / Outrun) ---
const PULSE_BASS_ROOTS = [33, 29, 36, 31, 33, 29, 38, 28]; // A1, F1, C2, G1, A1, F1, D2, E1
const PULSE_CHORDS: readonly (readonly number[])[] = [
  [57, 60, 64, 67, 71], // Am9
  [53, 57, 60, 64, 69], // Fmaj7
  [55, 60, 64, 67, 71], // Cmaj7
  [55, 59, 62, 64, 67], // G6
  [57, 60, 64, 67, 71], // Am9
  [53, 57, 60, 64, 69], // Fmaj7
  [53, 57, 60, 62, 69], // Dm9
  [56, 59, 64, 67, 71], // E7#9-ish euphoric turnaround
];
const PULSE_ARP_PATTERN = [0, 2, 3, 4, 2, 3, 4, 1, 0, 2, 4, 3, 2, 4, 3, 1];
// 64-step melodic hook (plays over bars 0-3 softly, bars 4-7 soaring octave up)
// -1 = rest
const PULSE_LEAD_NOTES: readonly number[] = [
  // Bar 0 (Am9)
  76, -1, -1, 79, -1, -1, 81, -1, 79, -1, 76, -1, 72, -1, -1, -1,
  // Bar 1 (Fmaj7)
  74, -1, -1, 76, -1, -1, 72, -1, -1, -1, 69, -1, 72, -1, 74, -1,
  // Bar 2 (Cmaj7)
  76, -1, -1, 79, -1, -1, 83, -1, 81, -1, 79, -1, 76, -1, -1, -1,
  // Bar 3 (G6)
  74, -1, 76, -1, 74, -1, 71, -1, -1, -1, 67, -1, 71, -1, 74, -1,
  // Bar 4 (Am9 - soaring chorus)
  81, -1, -1, 83, -1, -1, 84, -1, 83, -1, 81, -1, 79, -1, 76, -1,
  // Bar 5 (Fmaj7)
  81, -1, -1, 79, -1, -1, 76, -1, -1, -1, 72, -1, 76, -1, 79, -1,
  // Bar 6 (Dm9)
  81, -1, -1, 84, -1, -1, 86, -1, 84, -1, 81, -1, 79, -1, 77, -1,
  // Bar 7 (E7 turnaround)
  76, -1, 79, -1, 80, -1, 83, -1, 88, -1, -1, -1, 83, -1, 79, -1,
];

// --- 2. TOUGE EUROBEAT (152 BPM, D minor Super Eurobeat) ---
const EURO_BASS_ROOTS = [38, 34, 36, 33, 38, 34, 36, 33]; // D2, Bb1, C2, A1 x2
const EURO_CHORDS: readonly (readonly number[])[] = [
  [62, 65, 69, 74], // Dm
  [58, 62, 65, 70], // Bb
  [60, 64, 67, 72], // C
  [57, 60, 64, 69], // Am
  [62, 65, 69, 74], // Dm
  [58, 62, 65, 70], // Bb
  [60, 64, 67, 72], // C
  [57, 61, 64, 69], // A7
];
// Iconic rapid-fire Eurobeat brassy supersaw riff (128 steps)
const EURO_RIFF_NOTES: readonly number[] = [
  // Bar 0 (Dm)
  74, -1, 77, -1, 81, -1, 79, 77, 74, -1, 77, 79, 81, -1, 86, -1,
  // Bar 1 (Bb)
  82, -1, 81, -1, 77, -1, 74, -1, 77, -1, 79, -1, 81, -1, 77, -1,
  // Bar 2 (C)
  79, -1, 76, -1, 72, -1, 76, 79, 84, -1, 83, -1, 79, -1, 76, -1,
  // Bar 3 (Am)
  81, -1, -1, 79, 77, -1, 76, -1, 72, -1, 76, -1, 79, -1, 81, -1,
  // Bar 4 (Dm - high energy octave)
  86, -1, 84, 81, 86, -1, 88, -1, 89, -1, 86, -1, 84, -1, 81, -1,
  // Bar 5 (Bb)
  82, -1, 81, 79, 82, -1, 86, -1, 82, -1, 81, -1, 77, -1, 74, -1,
  // Bar 6 (C)
  84, -1, 83, 79, 84, -1, 86, -1, 88, -1, 86, -1, 84, -1, 79, -1,
  // Bar 7 (A7 dramatic climax)
  85, -1, 81, -1, 85, -1, 88, -1, 93, -1, 88, -1, 85, -1, 81, -1,
];

// --- 3. KYOTO MIDNIGHT (94 BPM, Japanese Lo-Fi / Hirajoshi + Jazzy Minor 9ths) ---
const KYOTO_BASS_ROOTS = [38, 38, 34, 33, 31, 36, 29, 33]; // D, D, Bb, A, G, C, F, A
const KYOTO_CHORDS: readonly (readonly number[])[] = [
  [50, 57, 60, 64, 69], // Dm9
  [50, 57, 60, 64, 67], // Dm11
  [46, 53, 57, 62, 64], // Bbmaj7#11
  [45, 52, 55, 61, 64], // A7
  [43, 50, 53, 57, 62], // Gm9
  [48, 52, 58, 62, 69], // C13
  [41, 48, 52, 55, 64], // Fmaj9
  [45, 52, 55, 58, 64], // A7b9
];
// Delicate Japanese pentatonic koto/bell plucks (D, E, F, A, Bb, C, D)
const KYOTO_KOTO_NOTES: readonly number[] = [
  // Bar 0
  -1, -1, 74, -1, -1, 77, -1, -1, 81, -1, -1, -1, 77, -1, 76, -1,
  // Bar 1
  74, -1, -1, -1, -1, -1, 69, -1, 74, -1, -1, 76, -1, -1, -1, -1,
  // Bar 2
  -1, -1, 82, -1, -1, 81, -1, -1, 77, -1, -1, 74, -1, -1, -1, -1,
  // Bar 3
  76, -1, -1, 77, -1, -1, 76, -1, 69, -1, -1, -1, -1, -1, 74, -1,
  // Bar 4
  -1, -1, 77, -1, -1, 81, -1, -1, 86, -1, -1, 82, 81, -1, 77, -1,
  // Bar 5
  76, -1, -1, -1, 79, -1, -1, 76, -1, -1, 74, -1, -1, -1, -1, -1,
  // Bar 6
  -1, -1, 81, -1, -1, 84, -1, -1, 86, -1, -1, 81, -1, 77, -1, -1,
  // Bar 7
  76, -1, -1, 74, -1, -1, 73, -1, -1, -1, 69, -1, -1, -1, -1, -1,
];

export class HorizonRadio {
  private ctx: AudioContext | null = null;
  private destination: AudioNode | null = null;

  // Persistent routing graph
  private outputGain: GainNode | null = null;
  private duckGain: GainNode | null = null;
  private stationFadeGain: GainNode | null = null;
  private sidechainBus: GainNode | null = null;
  private dryBus: GainNode | null = null;
  private delaySend: GainNode | null = null;
  private delayNodeL: DelayNode | null = null;
  private delayNodeR: DelayNode | null = null;
  private delayFeedback: GainNode | null = null;
  private delayFilter: BiquadFilterNode | null = null;
  private delayWetGain: GainNode | null = null;

  // Continuous vinyl crackle bed for Kyoto Midnight
  private vinylSource: AudioBufferSourceNode | null = null;
  private vinylGain: GainNode | null = null;

  // Shared pre-generated noise buffers (zero runtime buffer allocation)
  private whiteNoiseBuffer: AudioBuffer | null = null;
  private vinylNoiseBuffer: AudioBuffer | null = null;

  // Sequencer state
  private stationId: RadioStationId = 'pulse';
  private isDucked = false;
  private timerId: number | null = null;
  private nextStepTime = 0;
  private currentStep = 0;
  private beatOriginTime = 0;

  private readonly lookaheadMs = 25;
  private readonly scheduleAheadSec = 0.13;

  /**
   * Connects the procedural radio into an active AudioContext & destination bus.
   * Safe to call once on audio unlock; re-calling cleanly re-routes.
   */
  public connect(ctx: AudioContext, destination: AudioNode): void {
    if (this.ctx === ctx && this.destination === destination) {
      this.ensureSchedulerRunning();
      return;
    }

    this.disconnectInternal();
    this.ctx = ctx;
    this.destination = destination;

    this.createSharedBuffers(ctx);
    this.buildRoutingGraph(ctx, destination);

    const now = ctx.currentTime;
    this.beatOriginTime = now + 0.05;
    this.nextStepTime = now + 0.05;
    this.currentStep = 0;

    this.applyDuckState(true);
    this.updateVinylAmbience(true);
    this.updateDelayTiming();
    this.ensureSchedulerRunning();
  }

  /** Switch immediately to a specific station with a clean radio dial transition. */
  public setStation(id: RadioStationId): void {
    if (!STATIONS[id]) return;
    const changed = this.stationId !== id;
    this.stationId = id;

    if (!this.ctx || !this.stationFadeGain) return;

    const now = this.ctx.currentTime;
    if (changed) {
      this.playTuningChirp(now);
      // Brief clean dip & fade back up so switching feels like tuning a real car radio
      this.stationFadeGain.gain.cancelScheduledValues(now);
      this.stationFadeGain.gain.setTargetAtTime(0.0001, now, 0.025);

      if (id !== 'off') {
        this.currentStep = 0;
        this.nextStepTime = now + 0.09;
        this.beatOriginTime = this.nextStepTime;
        this.updateDelayTiming();
        this.stationFadeGain.gain.setTargetAtTime(1.0, now + 0.08, 0.06);
      }
    }

    this.updateVinylAmbience(false);
    this.ensureSchedulerRunning();
  }

  /** Cycle forward to the next station and return its info. */
  public nextStation(): RadioStationInfo {
    const idx = STATION_ORDER.indexOf(this.stationId);
    const nextId = STATION_ORDER[(idx + 1) % STATION_ORDER.length];
    this.setStation(nextId);
    return this.getStationInfo();
  }

  /** Cycle backward to the previous station and return its info. */
  public prevStation(): RadioStationInfo {
    const idx = STATION_ORDER.indexOf(this.stationId);
    const prevId = STATION_ORDER[(idx - 1 + STATION_ORDER.length) % STATION_ORDER.length];
    this.setStation(prevId);
    return this.getStationInfo();
  }

  /** Return metadata for the active radio station. */
  public getStationInfo(): RadioStationInfo {
    return { ...STATIONS[this.stationId] };
  }

  /** Return metadata list for all 4 stations. */
  public getAllStations(): RadioStationInfo[] {
    return STATION_ORDER.map((id) => ({ ...STATIONS[id] }));
  }

  /** Smoothly dip music volume during menus, countdowns, rewinds, or heavy crashes. */
  public setDucked(ducked: boolean): void {
    if (this.isDucked === ducked) return;
    this.isDucked = ducked;
    this.applyDuckState(false);
  }

  /**
   * Returns 0..1 live beat phase synchronized to the active station's BPM.
   * 0.0 occurs right on each quarter-note beat hit, advancing smoothly to 1.0 before the next beat.
   * Returns 0 when radio is off or not yet unlocked.
   */
  public getBeatPhase(): number {
    const info = STATIONS[this.stationId];
    if (!this.ctx || this.stationId === 'off' || info.bpm <= 0 || this.ctx.state !== 'running') {
      return 0;
    }
    const beatSec = 60 / info.bpm;
    const elapsed = this.ctx.currentTime - this.beatOriginTime;
    if (elapsed < 0) return 0;
    const phase = (elapsed % beatSec) / beatSec;
    return phase >= 0 && phase <= 1 ? phase : 0;
  }

  /**
   * Convenience helper returning an exponentially decaying 1 -> 0 kick-energy pulse on every beat,
   * ideal for driving festival spotlights and HUD equalizer glows directly.
   */
  public getBeatPulse(): number {
    if (this.stationId === 'off' || !this.ctx || this.ctx.state !== 'running') return 0;
    const phase = this.getBeatPhase();
    return Math.pow(1 - phase, 2.4);
  }

  /** Stop timers and disconnect all persistent radio nodes cleanly. */
  public dispose(): void {
    this.disconnectInternal();
  }

  // ============================================================================
  // INTERNAL GRAPH & BUFFER SETUP
  // ============================================================================

  private createSharedBuffers(ctx: AudioContext): void {
    const sr = ctx.sampleRate;

    // 1.5s white noise buffer for snares, hats, claps, crashes, tuning static
    const noiseLen = Math.floor(sr * 1.5);
    const white = ctx.createBuffer(1, noiseLen, sr);
    const wData = white.getChannelData(0);
    for (let i = 0; i < noiseLen; i++) {
      wData[i] = Math.random() * 2 - 1;
    }
    this.whiteNoiseBuffer = white;

    // 4.0s warm vinyl crackle + gentle tape hiss loop for Kyoto Midnight
    const vinylLen = Math.floor(sr * 4.0);
    const vinyl = ctx.createBuffer(1, vinylLen, sr);
    const vData = vinyl.getChannelData(0);
    let last = 0;
    for (let i = 0; i < vinylLen; i++) {
      // Soft pink-ish hiss floor
      const rand = Math.random() * 2 - 1;
      last = last * 0.92 + rand * 0.08;
      let sample = last * 0.16;
      // Sparse delicate vinyl dust pops
      const r = Math.random();
      if (r < 0.00045) {
        sample += (Math.random() * 0.75 + 0.25) * (Math.random() < 0.5 ? 1 : -1);
      } else if (r < 0.0012) {
        sample += (Math.random() * 0.25) * (Math.random() < 0.5 ? 1 : -1);
      }
      vData[i] = Math.max(-1, Math.min(1, sample));
    }
    this.vinylNoiseBuffer = vinyl;
  }

  private buildRoutingGraph(ctx: AudioContext, destination: AudioNode): void {
    const outputGain = ctx.createGain();
    outputGain.gain.value = 0.78;

    const duckGain = ctx.createGain();
    duckGain.gain.value = this.isDucked ? 0.28 : 1.0;

    const stationFadeGain = ctx.createGain();
    stationFadeGain.gain.value = this.stationId === 'off' ? 0.0001 : 1.0;

    // Dry bus (drums, lead transients) & Sidechain bus (bass, pads, arps that pump to kick)
    const dryBus = ctx.createGain();
    dryBus.gain.value = 1.0;

    const sidechainBus = ctx.createGain();
    sidechainBus.gain.value = 1.0;

    // Warm stereo ping-pong-ish delay bus for synthwave arps, eurobeat brass, and Kyoto koto
    const delaySend = ctx.createGain();
    delaySend.gain.value = 0.28;

    const delayNodeL = ctx.createDelay(1.0);
    const delayNodeR = ctx.createDelay(1.0);
    delayNodeL.delayTime.value = 0.238;
    delayNodeR.delayTime.value = 0.357;

    const delayFilter = ctx.createBiquadFilter();
    delayFilter.type = 'lowpass';
    delayFilter.frequency.value = 2800;
    delayFilter.Q.value = 0.7;

    const delayFeedback = ctx.createGain();
    delayFeedback.gain.value = 0.32;

    const delayWetGain = ctx.createGain();
    delayWetGain.gain.value = 0.52;

    // Merge delay channels cleanly
    const merger = ctx.createChannelMerger(2);
    delaySend.connect(delayFilter);
    delayFilter.connect(delayNodeL);
    delayNodeL.connect(delayNodeR);
    delayNodeR.connect(delayFeedback);
    delayFeedback.connect(delayFilter);

    delayNodeL.connect(merger, 0, 0);
    delayNodeR.connect(merger, 0, 1);
    merger.connect(delayWetGain);

    // Master radio chain
    dryBus.connect(stationFadeGain);
    sidechainBus.connect(stationFadeGain);
    delayWetGain.connect(stationFadeGain);
    stationFadeGain.connect(duckGain);
    duckGain.connect(outputGain);
    outputGain.connect(destination);

    // Continuous vinyl crackle node (softly gated by vinylGain)
    const vinylGain = ctx.createGain();
    vinylGain.gain.value = 0.0;
    const vinylFilter = ctx.createBiquadFilter();
    vinylFilter.type = 'bandpass';
    vinylFilter.frequency.value = 2600;
    vinylFilter.Q.value = 0.55;

    if (this.vinylNoiseBuffer) {
      const vinylSource = ctx.createBufferSource();
      vinylSource.buffer = this.vinylNoiseBuffer;
      vinylSource.loop = true;
      vinylSource.connect(vinylFilter);
      vinylFilter.connect(vinylGain);
      vinylGain.connect(stationFadeGain);
      vinylSource.start();
      this.vinylSource = vinylSource;
    }

    this.outputGain = outputGain;
    this.duckGain = duckGain;
    this.stationFadeGain = stationFadeGain;
    this.sidechainBus = sidechainBus;
    this.dryBus = dryBus;
    this.delaySend = delaySend;
    this.delayNodeL = delayNodeL;
    this.delayNodeR = delayNodeR;
    this.delayFeedback = delayFeedback;
    this.delayFilter = delayFilter;
    this.delayWetGain = delayWetGain;
    this.vinylGain = vinylGain;
  }

  private disconnectInternal(): void {
    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
    if (this.vinylSource) {
      try {
        this.vinylSource.stop();
        this.vinylSource.disconnect();
      } catch {
        // Ignore already-stopped source
      }
      this.vinylSource = null;
    }
    const nodes: Array<AudioNode | null> = [
      this.outputGain,
      this.duckGain,
      this.stationFadeGain,
      this.sidechainBus,
      this.dryBus,
      this.delaySend,
      this.delayNodeL,
      this.delayNodeR,
      this.delayFeedback,
      this.delayFilter,
      this.delayWetGain,
      this.vinylGain,
    ];
    for (const node of nodes) {
      if (node) {
        try {
          node.disconnect();
        } catch {
          // Ignore
        }
      }
    }
    this.outputGain = null;
    this.duckGain = null;
    this.stationFadeGain = null;
    this.sidechainBus = null;
    this.dryBus = null;
    this.delaySend = null;
    this.delayNodeL = null;
    this.delayNodeR = null;
    this.delayFeedback = null;
    this.delayFilter = null;
    this.delayWetGain = null;
    this.vinylGain = null;
    this.ctx = null;
    this.destination = null;
  }

  private applyDuckState(immediate: boolean): void {
    if (!this.ctx || !this.duckGain) return;
    const now = this.ctx.currentTime;
    const target = this.isDucked ? 0.26 : 1.0;
    if (immediate) {
      this.duckGain.gain.setValueAtTime(target, now);
    } else {
      this.duckGain.gain.setTargetAtTime(target, now, this.isDucked ? 0.08 : 0.16);
    }
  }

  private updateVinylAmbience(immediate: boolean): void {
    if (!this.ctx || !this.vinylGain) return;
    const now = this.ctx.currentTime;
    const target = this.stationId === 'kyoto' ? 0.14 : 0.0;
    if (immediate) {
      this.vinylGain.gain.setValueAtTime(target, now);
    } else {
      this.vinylGain.gain.setTargetAtTime(target, now, 0.18);
    }
  }

  private updateDelayTiming(): void {
    if (!this.ctx || !this.delayNodeL || !this.delayNodeR || !this.delayFeedback || !this.delayFilter) return;
    const info = STATIONS[this.stationId];
    if (info.bpm <= 0) return;
    const now = this.ctx.currentTime;
    const eighth = 60 / info.bpm / 2;
    // Dotted eighth & quarter rhythmic stereo echo
    this.delayNodeL.delayTime.setTargetAtTime(Math.min(0.95, eighth * 0.75), now, 0.05);
    this.delayNodeR.delayTime.setTargetAtTime(Math.min(0.95, eighth * 1.5), now, 0.05);
    if (this.stationId === 'kyoto') {
      this.delayFeedback.gain.setTargetAtTime(0.36, now, 0.05);
      this.delayFilter.frequency.setTargetAtTime(1900, now, 0.05);
    } else if (this.stationId === 'eurobeat') {
      this.delayFeedback.gain.setTargetAtTime(0.24, now, 0.05);
      this.delayFilter.frequency.setTargetAtTime(3600, now, 0.05);
    } else {
      this.delayFeedback.gain.setTargetAtTime(0.32, now, 0.05);
      this.delayFilter.frequency.setTargetAtTime(2800, now, 0.05);
    }
  }

  private ensureSchedulerRunning(): void {
    if (this.stationId === 'off' || !this.ctx) {
      if (this.timerId !== null) {
        window.clearInterval(this.timerId);
        this.timerId = null;
      }
      return;
    }

    if (this.timerId === null) {
      this.timerId = window.setInterval(() => this.schedulerTick(), this.lookaheadMs);
    }
  }

  // ============================================================================
  // LOOKAHEAD SEQUENCER CORE
  // ============================================================================

  private schedulerTick(): void {
    const ctx = this.ctx;
    if (!ctx || this.stationId === 'off') return;
    if (ctx.state !== 'running') return;

    const info = STATIONS[this.stationId];
    if (info.bpm <= 0) return;

    const now = ctx.currentTime;
    // Guard against background-tab catch-up storm
    if (this.nextStepTime < now - 0.25) {
      this.nextStepTime = now + 0.04;
      this.beatOriginTime = this.nextStepTime;
    }

    const sixteenthSec = 60 / info.bpm / 4;
    const horizon = now + this.scheduleAheadSec;

    while (this.nextStepTime < horizon) {
      const step = this.currentStep;
      // Anchor beat origin accurately on every quarter-note downbeat
      if (step % 4 === 0) {
        this.beatOriginTime = this.nextStepTime;
      }

      // Apply authentic lo-fi swing only for Kyoto Midnight
      let swungTime = this.nextStepTime;
      if (this.stationId === 'kyoto' && step % 2 === 1) {
        swungTime += sixteenthSec * 0.28;
      }

      this.scheduleStep(step, swungTime, sixteenthSec);

      this.nextStepTime += sixteenthSec;
      this.currentStep = (this.currentStep + 1) % 128;
    }
  }

  private scheduleStep(step: number, time: number, stepDur: number): void {
    if (this.stationId === 'pulse') {
      this.schedulePulseStep(step, time, stepDur);
    } else if (this.stationId === 'eurobeat') {
      this.scheduleEurobeatStep(step, time, stepDur);
    } else if (this.stationId === 'kyoto') {
      this.scheduleKyotoStep(step, time, stepDur);
    }
  }

  // ============================================================================
  // STATION 1: HORIZON PULSE (126 BPM Tokyo Synthwave / Outrun)
  // ============================================================================

  private schedulePulseStep(step: number, time: number, stepDur: number): void {
    const bar = Math.floor(step / 16);
    const beatStep = step % 16;
    const root = PULSE_BASS_ROOTS[bar];
    const chord = PULSE_CHORDS[bar];

    // 1. Four-on-the-floor punchy kick + sidechain pump
    if (beatStep % 4 === 0 || step === 126) {
      this.triggerKick(time, 138, 43, 0.22, 0.72);
      this.triggerSidechainPump(time, stepDur * 3.8, 0.22);
    }

    // 2. Gated synthwave snare on beats 2 & 4 (+ turnaround fill at end of bar 7)
    if (beatStep === 4 || beatStep === 12) {
      this.triggerGatedSnare(time, 0.48);
    } else if (bar === 7 && (beatStep === 13 || beatStep === 14 || beatStep === 15)) {
      const fillVel = 0.22 + (beatStep - 13) * 0.1;
      this.triggerGatedSnare(time, fillVel, 0.11);
    }

    // 3. Driving synthwave hi-hats
    if (beatStep % 4 === 2) {
      this.triggerHiHat(time, 0.13, 0.16); // Open hat on offbeat
    } else if (beatStep % 2 === 0) {
      this.triggerHiHat(time, 0.04, 0.09);
    } else {
      this.triggerHiHat(time, 0.03, 0.055);
    }

    // 4. Rolling 16th-note analog Outrun bassline
    const octaveJump = beatStep % 4 === 2 ? 12 : 0;
    const passingNote = beatStep === 15 ? 2 : 0;
    const bassMidi = root + octaveJump + passingNote;
    const filterSweep = 480 + (bar >= 4 ? 420 : 0) + (beatStep % 4 === 2 ? 320 : 0);
    this.triggerSynthBass(time, midiToFreq(bassMidi), stepDur * 0.88, filterSweep, 0.28, 'sawtooth');

    // 5. Lush sidechained analog synth pad on bar downbeats
    if (beatStep === 0) {
      this.triggerPadChord(time, chord, stepDur * 15.8, 0.15, 1900);
      if (bar === 0 || bar === 4) {
        this.triggerCrash(time, 0.18, 1.4);
      }
    }

    // 6. Shimmering 16th-note arpeggio
    const arpIdx = PULSE_ARP_PATTERN[beatStep];
    const arpMidi = chord[arpIdx % chord.length] + (beatStep >= 8 && bar % 2 === 1 ? 12 : 0);
    this.triggerArpNote(time, midiToFreq(arpMidi), stepDur * 1.15, 0.095, 3200);

    // 7. Euphoric Outrun lead melody
    const leadMidi = PULSE_LEAD_NOTES[step];
    if (leadMidi > 0) {
      const leadGain = bar >= 4 ? 0.15 : 0.1;
      this.triggerSynthLead(time, midiToFreq(leadMidi), stepDur * 2.4, leadGain, false);
    }
  }

  // ============================================================================
  // STATION 2: TOUGE EUROBEAT (152 BPM Initial D / Hakone Drift)
  // ============================================================================

  private scheduleEurobeatStep(step: number, time: number, stepDur: number): void {
    const bar = Math.floor(step / 16);
    const beatStep = step % 16;
    const root = EURO_BASS_ROOTS[bar];
    const chord = EURO_CHORDS[bar];

    // 1. High-energy 152 BPM Eurobeat kick
    if (beatStep % 4 === 0) {
      this.triggerKick(time, 165, 48, 0.16, 0.74);
      this.triggerSidechainPump(time, stepDur * 3.5, 0.34);
    }

    // 2. Snappy Eurobeat snare/clap on 2 & 4 + rapid drum roll on bar 7
    if (beatStep === 4 || beatStep === 12) {
      this.triggerGatedSnare(time, 0.44, 0.14);
    } else if (bar === 7 && beatStep >= 10) {
      this.triggerGatedSnare(time, 0.2 + (beatStep - 10) * 0.05, 0.08);
    }

    // 3. Iconic frantic offbeat Eurobeat open hi-hat
    if (beatStep % 4 === 2) {
      this.triggerHiHat(time, 0.11, 0.18);
    } else {
      this.triggerHiHat(time, 0.025, 0.065);
    }

    // 4. Relentless Eurobeat octave-bouncing synth bass (low-high-low-high!)
    const isHighOctave = beatStep % 2 === 1;
    const bassMidi = root + (isHighOctave ? 12 : 0);
    this.triggerSynthBass(
      time,
      midiToFreq(bassMidi),
      stepDur * 0.82,
      isHighOctave ? 1450 : 780,
      0.29,
      'sawtooth'
    );

    // 5. Brassy supersaw chord stab on downbeats + syncopated upbeat
    if (beatStep === 0 || beatStep === 6) {
      this.triggerEuroBrassStab(time, chord, stepDur * 2.2, beatStep === 0 ? 0.12 : 0.08);
    }
    if (beatStep === 0 && (bar === 0 || bar === 4)) {
      this.triggerCrash(time, 0.2, 1.1);
    }

    // 6. Signature Eurobeat brassy supersaw riff hook
    const riffMidi = EURO_RIFF_NOTES[step];
    if (riffMidi > 0) {
      this.triggerEuroBrassLead(time, midiToFreq(riffMidi), stepDur * 1.9, 0.145);
    }

    // 7. Sparkling high-energy background synth arp
    if (beatStep % 2 === 0) {
      const arpMidi = chord[(beatStep / 2) % chord.length] + 12;
      this.triggerArpNote(time, midiToFreq(arpMidi), stepDur * 0.9, 0.065, 4200);
    }
  }

  // ============================================================================
  // STATION 3: KYOTO MIDNIGHT (94 BPM Japanese Pentatonic Lo-Fi)
  // ============================================================================

  private scheduleKyotoStep(step: number, time: number, stepDur: number): void {
    const bar = Math.floor(step / 16);
    const beatStep = step % 16;
    const root = KYOTO_BASS_ROOTS[bar];
    const chord = KYOTO_CHORDS[bar];

    // 1. Chilled boom-bap lo-fi kick pattern
    if (beatStep === 0 || beatStep === 10 || (bar % 2 === 1 && beatStep === 7)) {
      const vel = beatStep === 0 ? 0.56 : 0.42;
      this.triggerKick(time, 98, 42, 0.24, vel);
      this.triggerSidechainPump(time, stepDur * 3.0, 0.52);
    }

    // 2. Dusty rimshot / brushed snare on 2 & 4 + soft ghost taps
    if (beatStep === 4 || beatStep === 12) {
      this.triggerLofiSnare(time, 0.28);
    } else if (beatStep === 15 && bar % 2 === 1) {
      this.triggerLofiSnare(time, 0.1);
    }

    // 3. Swung soft brushed hi-hats
    if (beatStep % 2 === 0) {
      this.triggerHiHat(time, 0.032, beatStep % 4 === 2 ? 0.075 : 0.045, 5200);
    } else if (beatStep === 7 || beatStep === 15) {
      this.triggerHiHat(time, 0.028, 0.04, 4600);
    }

    // 4. Warm strummed Rhodes electric piano chords
    if (beatStep === 0) {
      this.triggerRhodesChord(time, chord, stepDur * 14.5, 0.14);
    } else if (beatStep === 10 && bar % 2 === 0) {
      // Gentle soulful chord re-touch
      this.triggerRhodesChord(time, chord.slice(1), stepDur * 5.2, 0.075);
    }

    // 5. Warm deep sine sub-bass
    if (beatStep === 0 || beatStep === 10) {
      this.triggerSubBass(time, midiToFreq(root), stepDur * (beatStep === 0 ? 9.5 : 5.5), 0.34);
    }

    // 6. Soulful Japanese pentatonic koto / electric bell melody
    const kotoMidi = KYOTO_KOTO_NOTES[step];
    if (kotoMidi > 0) {
      this.triggerKotoPluck(time, midiToFreq(kotoMidi), 0.15);
    }
  }

  // ============================================================================
  // SYNTHESIS INSTRUMENTS (Self-cleaning Web Audio transient voices)
  // ============================================================================

  private triggerSidechainPump(time: number, recoverySec: number, depth: number): void {
    if (!this.sidechainBus) return;
    const g = this.sidechainBus.gain;
    g.cancelScheduledValues(time);
    g.setValueAtTime(1.0, time);
    g.linearRampToValueAtTime(depth, time + 0.012);
    g.exponentialRampToValueAtTime(1.0, time + Math.max(0.06, recoverySec));
  }

  private triggerKick(
    time: number,
    startHz: number,
    endHz: number,
    dur: number,
    vol: number
  ): void {
    const ctx = this.ctx;
    if (!ctx || !this.dryBus) return;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(startHz, time);
    osc.frequency.exponentialRampToValueAtTime(endHz, time + 0.055);
    osc.frequency.exponentialRampToValueAtTime(32, time + dur);

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(vol, time + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    osc.connect(gain);
    gain.connect(this.dryBus);

    osc.start(time);
    osc.stop(time + dur + 0.02);
    osc.onended = () => {
      osc.disconnect();
      gain.disconnect();
    };
  }

  private triggerGatedSnare(time: number, vol: number, tailDur = 0.21): void {
    const ctx = this.ctx;
    if (!ctx || !this.dryBus || !this.whiteNoiseBuffer) return;

    // Pitched drum body
    const bodyOsc = ctx.createOscillator();
    const bodyGain = ctx.createGain();
    bodyOsc.type = 'triangle';
    bodyOsc.frequency.setValueAtTime(220, time);
    bodyOsc.frequency.exponentialRampToValueAtTime(115, time + 0.07);
    bodyGain.gain.setValueAtTime(vol * 0.65, time);
    bodyGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.09);
    bodyOsc.connect(bodyGain);
    bodyGain.connect(this.dryBus);
    bodyOsc.start(time);
    bodyOsc.stop(time + 0.1);
    bodyOsc.onended = () => {
      bodyOsc.disconnect();
      bodyGain.disconnect();
    };

    // Gated 80s noise burst
    const noise = ctx.createBufferSource();
    noise.buffer = this.whiteNoiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1950, time);
    filter.Q.value = 0.85;

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.0001, time);
    noiseGain.gain.linearRampToValueAtTime(vol * 0.85, time + 0.004);
    // Hold briefly then sharp 80s gate drop
    noiseGain.gain.setValueAtTime(vol * 0.65, time + tailDur * 0.65);
    noiseGain.gain.exponentialRampToValueAtTime(0.0001, time + tailDur);

    noise.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(this.dryBus);
    noise.start(time, Math.random() * 0.5, tailDur + 0.02);
    noise.onended = () => {
      noise.disconnect();
      filter.disconnect();
      noiseGain.disconnect();
    };
  }

  private triggerLofiSnare(time: number, vol: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.dryBus || !this.whiteNoiseBuffer) return;

    // Warm rim/wood pop
    const osc = ctx.createOscillator();
    const oGain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(340, time);
    osc.frequency.exponentialRampToValueAtTime(150, time + 0.04);
    oGain.gain.setValueAtTime(vol * 0.6, time);
    oGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.055);
    osc.connect(oGain);
    oGain.connect(this.dryBus);
    osc.start(time);
    osc.stop(time + 0.065);
    osc.onended = () => {
      osc.disconnect();
      oGain.disconnect();
    };

    // Dusty muffled brush noise
    const noise = ctx.createBufferSource();
    noise.buffer = this.whiteNoiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1400;
    filter.Q.value = 1.1;

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(vol * 0.55, time);
    nGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.13);
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.dryBus);
    noise.start(time, Math.random() * 0.5, 0.14);
    noise.onended = () => {
      noise.disconnect();
      filter.disconnect();
      nGain.disconnect();
    };
  }

  private triggerHiHat(time: number, dur: number, vol: number, cutoffHz = 8200): void {
    const ctx = this.ctx;
    if (!ctx || !this.dryBus || !this.whiteNoiseBuffer) return;

    const noise = ctx.createBufferSource();
    noise.buffer = this.whiteNoiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = cutoffHz;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(vol, time + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.dryBus);
    noise.start(time, Math.random() * 0.7, dur + 0.02);
    noise.onended = () => {
      noise.disconnect();
      filter.disconnect();
      gain.disconnect();
    };
  }

  private triggerCrash(time: number, vol: number, dur: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.dryBus || !this.whiteNoiseBuffer) return;

    const noise = ctx.createBufferSource();
    noise.buffer = this.whiteNoiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 5400;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(vol, time + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.dryBus);
    noise.start(time, 0, Math.min(dur + 0.02, 1.45));
    noise.onended = () => {
      noise.disconnect();
      filter.disconnect();
      gain.disconnect();
    };
  }

  private triggerSynthBass(
    time: number,
    freq: number,
    dur: number,
    cutoffHz: number,
    vol: number,
    type: OscillatorType
  ): void {
    const ctx = this.ctx;
    if (!ctx || !this.sidechainBus) return;

    const osc = ctx.createOscillator();
    const sub = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, time);
    sub.type = 'sine';
    sub.frequency.setValueAtTime(freq * 0.5, time);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 3.2;
    filter.frequency.setValueAtTime(cutoffHz * 2.1, time);
    filter.frequency.exponentialRampToValueAtTime(Math.max(140, cutoffHz * 0.55), time + dur);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(vol, time + 0.006);
    gain.gain.setValueAtTime(vol * 0.85, time + dur * 0.7);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    const subGain = ctx.createGain();
    subGain.gain.value = 0.5;

    osc.connect(filter);
    sub.connect(subGain);
    subGain.connect(filter);
    filter.connect(gain);
    gain.connect(this.sidechainBus);

    osc.start(time);
    sub.start(time);
    osc.stop(time + dur + 0.02);
    sub.stop(time + dur + 0.02);
    osc.onended = () => {
      osc.disconnect();
      sub.disconnect();
      subGain.disconnect();
      filter.disconnect();
      gain.disconnect();
    };
  }

  private triggerSubBass(time: number, freq: number, dur: number, vol: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.sidechainBus) return;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, time);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(vol, time + 0.025);
    gain.gain.setValueAtTime(vol * 0.82, time + dur * 0.72);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    osc.connect(gain);
    gain.connect(this.sidechainBus);

    osc.start(time);
    osc.stop(time + dur + 0.03);
    osc.onended = () => {
      osc.disconnect();
      gain.disconnect();
    };
  }

  private triggerPadChord(
    time: number,
    midiNotes: readonly number[],
    dur: number,
    vol: number,
    cutoffHz: number
  ): void {
    const ctx = this.ctx;
    if (!ctx || !this.sidechainBus) return;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoffHz * 0.55, time);
    filter.frequency.linearRampToValueAtTime(cutoffHz, time + dur * 0.45);
    filter.frequency.linearRampToValueAtTime(cutoffHz * 0.65, time + dur);
    filter.Q.value = 0.8;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(vol, time + 0.16);
    gain.gain.setValueAtTime(vol * 0.9, time + dur - 0.18);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    filter.connect(gain);
    gain.connect(this.sidechainBus);

    const perVoiceGain = 1 / Math.max(1, midiNotes.length);
    const oscs: OscillatorNode[] = [];
    const vGains: GainNode[] = [];
    for (let i = 0; i < midiNotes.length; i++) {
      const f = midiToFreq(midiNotes[i]);
      const oscA = ctx.createOscillator();
      oscA.type = 'sawtooth';
      oscA.frequency.setValueAtTime(f, time);
      oscA.detune.value = (i % 2 === 0 ? -7 : 7);

      const vGain = ctx.createGain();
      vGain.gain.value = perVoiceGain;
      oscA.connect(vGain);
      vGain.connect(filter);
      oscA.start(time);
      oscA.stop(time + dur + 0.03);
      oscs.push(oscA);
      vGains.push(vGain);
    }

    if (oscs.length > 0) {
      oscs[0].onended = () => {
        for (const o of oscs) {
          o.disconnect();
        }
        for (const vg of vGains) {
          vg.disconnect();
        }
        filter.disconnect();
        gain.disconnect();
      };
    }
  }

  private triggerArpNote(
    time: number,
    freq: number,
    dur: number,
    vol: number,
    cutoffHz: number
  ): void {
    const ctx = this.ctx;
    if (!ctx || !this.sidechainBus) return;

    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, time);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoffHz, time);
    filter.frequency.exponentialRampToValueAtTime(700, time + dur);
    filter.Q.value = 2.0;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(vol, time + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.sidechainBus);
    if (this.delaySend) {
      gain.connect(this.delaySend);
    }

    osc.start(time);
    osc.stop(time + dur + 0.02);
    osc.onended = () => {
      osc.disconnect();
      filter.disconnect();
      gain.disconnect();
    };
  }

  private triggerSynthLead(
    time: number,
    freq: number,
    dur: number,
    vol: number,
    bright: boolean
  ): void {
    const ctx = this.ctx;
    if (!ctx || !this.dryBus) return;

    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc2.type = 'triangle';
    osc1.frequency.setValueAtTime(freq, time);
    osc2.frequency.setValueAtTime(freq * 1.004, time);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(bright ? 4800 : 3200, time);
    filter.frequency.exponentialRampToValueAtTime(1400, time + dur);
    filter.Q.value = 1.6;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(vol, time + 0.015);
    gain.gain.setValueAtTime(vol * 0.78, time + dur * 0.65);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(this.dryBus);
    if (this.delaySend) {
      gain.connect(this.delaySend);
    }

    osc1.start(time);
    osc2.start(time);
    osc1.stop(time + dur + 0.03);
    osc2.stop(time + dur + 0.03);
    osc1.onended = () => {
      osc1.disconnect();
      osc2.disconnect();
      filter.disconnect();
      gain.disconnect();
    };
  }

  private triggerEuroBrassLead(time: number, freq: number, dur: number, vol: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.dryBus) return;

    // Classic Initial D brassy supersaw with quick upward pitch scoop
    const detunes = [-11, 0, 11];
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1100, time);
    filter.frequency.exponentialRampToValueAtTime(5800, time + 0.028);
    filter.frequency.exponentialRampToValueAtTime(2400, time + dur);
    filter.Q.value = 2.2;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(vol, time + 0.01);
    gain.gain.setValueAtTime(vol * 0.85, time + dur * 0.7);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    filter.connect(gain);
    gain.connect(this.dryBus);
    if (this.delaySend) {
      gain.connect(this.delaySend);
    }

    const oscs: OscillatorNode[] = [];
    for (const dt of detunes) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq * 0.975, time);
      osc.frequency.exponentialRampToValueAtTime(freq, time + 0.022);
      osc.detune.value = dt;
      osc.connect(filter);
      osc.start(time);
      osc.stop(time + dur + 0.02);
      oscs.push(osc);
    }

    oscs[0].onended = () => {
      for (const o of oscs) o.disconnect();
      filter.disconnect();
      gain.disconnect();
    };
  }

  private triggerEuroBrassStab(
    time: number,
    midiNotes: readonly number[],
    dur: number,
    vol: number
  ): void {
    const ctx = this.ctx;
    if (!ctx || !this.sidechainBus) return;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(4800, time);
    filter.frequency.exponentialRampToValueAtTime(1200, time + dur);
    filter.Q.value = 1.5;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(vol, time + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    filter.connect(gain);
    gain.connect(this.sidechainBus);

    const oscs: OscillatorNode[] = [];
    for (let i = 0; i < midiNotes.length; i++) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(midiToFreq(midiNotes[i]), time);
      osc.detune.value = i % 2 === 0 ? -8 : 8;
      osc.connect(filter);
      osc.start(time);
      osc.stop(time + dur + 0.02);
      oscs.push(osc);
    }

    if (oscs.length > 0) {
      oscs[0].onended = () => {
        for (const o of oscs) o.disconnect();
        filter.disconnect();
        gain.disconnect();
      };
    }
  }

  private triggerRhodesChord(
    time: number,
    midiNotes: readonly number[],
    dur: number,
    vol: number
  ): void {
    const ctx = this.ctx;
    if (!ctx || !this.sidechainBus) return;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1750;
    filter.Q.value = 0.6;
    filter.connect(this.sidechainBus);

    const perVoice = vol / Math.max(1, midiNotes.length);
    let remaining = midiNotes.length;
    for (let i = 0; i < midiNotes.length; i++) {
      const t = time + i * 0.016; // Warm human piano roll/strum
      const f = midiToFreq(midiNotes[i]);

      const body = ctx.createOscillator();
      body.type = 'sine';
      body.frequency.setValueAtTime(f, t);

      // Soft Rhodes bell tine overtone
      const tine = ctx.createOscillator();
      tine.type = 'triangle';
      tine.frequency.setValueAtTime(f * 3, t);

      const tineGain = ctx.createGain();
      tineGain.gain.setValueAtTime(perVoice * 0.28, t);
      tineGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(perVoice * 1.15, t + 0.018);
      env.gain.exponentialRampToValueAtTime(perVoice * 0.45, t + dur * 0.5);
      env.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      body.connect(env);
      tine.connect(tineGain);
      tineGain.connect(filter);
      env.connect(filter);

      body.start(t);
      tine.start(t);
      body.stop(t + dur + 0.04);
      tine.stop(t + 0.26);

      body.onended = () => {
        body.disconnect();
        tine.disconnect();
        tineGain.disconnect();
        env.disconnect();
        remaining -= 1;
        if (remaining <= 0) {
          filter.disconnect();
        }
      };
    }
  }

  private triggerKotoPluck(time: number, freq: number, vol: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.dryBus) return;

    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, time);
    // Subtle Japanese koto string bend shimmer
    osc.frequency.exponentialRampToValueAtTime(freq * 1.006, time + 0.035);
    osc.frequency.exponentialRampToValueAtTime(freq, time + 0.14);

    const overtone = ctx.createOscillator();
    overtone.type = 'sine';
    overtone.frequency.setValueAtTime(freq * 2, time);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(3800, time);
    filter.frequency.exponentialRampToValueAtTime(900, time + 0.55);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(vol, time + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.65);

    const otGain = ctx.createGain();
    otGain.gain.setValueAtTime(vol * 0.35, time);
    otGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.18);

    osc.connect(filter);
    overtone.connect(otGain);
    otGain.connect(filter);
    filter.connect(gain);
    gain.connect(this.dryBus);
    if (this.delaySend) {
      gain.connect(this.delaySend);
    }

    osc.start(time);
    overtone.start(time);
    osc.stop(time + 0.7);
    overtone.stop(time + 0.22);
    osc.onended = () => {
      osc.disconnect();
      overtone.disconnect();
      otGain.disconnect();
      filter.disconnect();
      gain.disconnect();
    };
  }

  private playTuningChirp(time: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.duckGain || !this.whiteNoiseBuffer) return;

    const noise = ctx.createBufferSource();
    noise.buffer = this.whiteNoiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1200, time);
    bp.frequency.exponentialRampToValueAtTime(3400, time + 0.07);
    bp.Q.value = 3.0;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(0.14, time + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.085);

    noise.connect(bp);
    bp.connect(gain);
    gain.connect(this.duckGain);
    noise.start(time, Math.random() * 0.5, 0.1);
    noise.onended = () => {
      noise.disconnect();
      bp.disconnect();
      gain.disconnect();
    };
  }
}
