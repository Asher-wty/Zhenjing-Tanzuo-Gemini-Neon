/**
 * HORIZON VI: FUJI APEX — AAA Procedural Web Audio Engine
 * Zero-dependency Web Audio API engine synthesizer, tire/surface acoustics,
 * atmosphere/tunnel reverb, event SFX suite, and integrated HorizonRadio.
 *
 * All continuous audio nodes are created once on unlock (`init()`) and smoothly
 * parameter-modulated via `setTargetAtTime` — zero per-frame allocations or leaks.
 */

import type {
  AudioTelemetry,
  EngineType,
  RadioStationId,
  RadioStationInfo,
  SkillTier,
  SurfaceType,
} from '../types';
import { HorizonRadio } from './HorizonRadio';

export { HorizonRadio };
export type {
  AudioTelemetry,
  EngineType,
  RadioStationId,
  RadioStationInfo,
  SkillTier,
  SurfaceType,
};

interface EngineProfile {
  /** Primary combustion pulses per crankshaft revolution */
  firingMult: number;
  /** Frequency multipliers relative to primary firing frequency [sub, fund, h2, h3, h4] */
  harmonics: readonly [number, number, number, number, number];
  /** Harmonic gains at low RPM [sub, fund, h2, h3, h4] */
  baseGains: readonly [number, number, number, number, number];
  /** Delta harmonic gains added as RPM approaches redline */
  highRpmBoost: readonly [number, number, number, number, number];
  /** Exhaust Helmholtz primary resonance */
  formant1Hz: number;
  formant1Q: number;
  formant1Gain: number;
  /** Metallic / scream upper-mid formant */
  formant2Hz: number;
  formant2Q: number;
  formant2Gain: number;
  /** Load-sensitive exhaust lowpass cutoff range */
  cutoffIdle: number;
  cutoffWot: number;
  /** Pre-waveshaper load drive range */
  driveIdle: number;
  driveWot: number;
  /** Throttle-coupled intake induction roar */
  intakeGain: number;
  intakeFreqBase: number;
  intakeFreqTop: number;
  /** Idle cam / bridge-port rotary brap pulse */
  idleLopeHz: number;
  idleLopeDepth: number;
  /** Forced induction presence */
  turboStrength: number;
  bovStrength: number;
  /** Straight-cut gearbox whine prominence */
  gearboxWhine: number;
  /** Exhaust overrun/shift pop intensity multiplier */
  backfireIntensity: number;
}

const ENGINE_PROFILES: Record<EngineType, EngineProfile> = {
  // Nissan GT-R R35 NISMO — Deep muscular twin-turbo V6 + high spool + sutututu BOV
  v6_tt: {
    firingMult: 3.0,
    harmonics: [0.5, 1.0, 1.5, 2.0, 3.0],
    baseGains: [0.42, 0.56, 0.34, 0.28, 0.14],
    highRpmBoost: [-0.06, 0.12, 0.24, 0.32, 0.28],
    formant1Hz: 245,
    formant1Q: 2.1,
    formant1Gain: 6.5,
    formant2Hz: 1080,
    formant2Q: 1.9,
    formant2Gain: 4.5,
    cutoffIdle: 430,
    cutoffWot: 3900,
    driveIdle: 1.0,
    driveWot: 2.75,
    intakeGain: 0.14,
    intakeFreqBase: 540,
    intakeFreqTop: 2450,
    idleLopeHz: 9.2,
    idleLopeDepth: 0.16,
    turboStrength: 1.0,
    bovStrength: 1.0,
    gearboxWhine: 0.08,
    backfireIntensity: 0.9,
  },

  // Mazda RX-7 FD3S AMEMIYA — Bridge-port rotary brap-brap idle + 9,500 RPM banshee howl
  rotary_13b: {
    firingMult: 2.0,
    harmonics: [0.5, 1.0, 2.0, 3.0, 4.5],
    baseGains: [0.22, 0.54, 0.44, 0.34, 0.22],
    highRpmBoost: [-0.14, 0.1, 0.3, 0.44, 0.52],
    formant1Hz: 690,
    formant1Q: 3.2,
    formant1Gain: 7.2,
    formant2Hz: 2380,
    formant2Q: 2.7,
    formant2Gain: 6.8,
    cutoffIdle: 560,
    cutoffWot: 6400,
    driveIdle: 1.1,
    driveWot: 2.55,
    intakeGain: 0.18,
    intakeFreqBase: 700,
    intakeFreqTop: 3450,
    idleLopeHz: 11.4,
    idleLopeDepth: 0.58,
    turboStrength: 0.72,
    bovStrength: 0.92,
    gearboxWhine: 0.09,
    backfireIntensity: 1.0,
  },

  // Lamborghini Revuelto APEX V12 — Symphonic F1-like 3rd / 6th / 12th order Italian choir
  v12_na: {
    firingMult: 6.0,
    harmonics: [0.25, 0.5, 1.0, 1.5, 2.0], // Crank orders: 1.5, 3rd, 6th, 9th, 12th!
    baseGains: [0.28, 0.46, 0.58, 0.3, 0.36],
    highRpmBoost: [-0.14, 0.08, 0.26, 0.34, 0.56],
    formant1Hz: 520,
    formant1Q: 2.3,
    formant1Gain: 5.8,
    formant2Hz: 2680,
    formant2Q: 2.4,
    formant2Gain: 7.6,
    cutoffIdle: 640,
    cutoffWot: 7800,
    driveIdle: 0.95,
    driveWot: 2.4,
    intakeGain: 0.16,
    intakeFreqBase: 820,
    intakeFreqTop: 3900,
    idleLopeHz: 14.0,
    idleLopeDepth: 0.08,
    turboStrength: 0.0,
    bovStrength: 0.0,
    gearboxWhine: 0.11,
    backfireIntensity: 0.92,
  },

  // Porsche 911 GT3 RS WEISSACH — Raw raspy motorsport boxer metallic bark + intake snarl
  flat6_na: {
    firingMult: 3.0,
    harmonics: [0.5, 1.0, 1.5, 2.5, 4.0],
    baseGains: [0.3, 0.52, 0.38, 0.35, 0.24],
    highRpmBoost: [-0.1, 0.14, 0.28, 0.42, 0.5],
    formant1Hz: 1180,
    formant1Q: 3.4,
    formant1Gain: 7.4,
    formant2Hz: 3120,
    formant2Q: 2.5,
    formant2Gain: 6.6,
    cutoffIdle: 540,
    cutoffWot: 6900,
    driveIdle: 1.15,
    driveWot: 2.9,
    intakeGain: 0.35,
    intakeFreqBase: 860,
    intakeFreqTop: 3700,
    idleLopeHz: 10.6,
    idleLopeDepth: 0.22,
    turboStrength: 0.0,
    bovStrength: 0.0,
    gearboxWhine: 0.14,
    backfireIntensity: 0.8,
  },

  // Toyota AE86 Trueno FUJIWARA — Crisp 4A-GE 20V ITB 11,000 RPM induction scream
  i4_itb: {
    firingMult: 2.0,
    harmonics: [0.5, 1.0, 2.0, 3.0, 5.0],
    baseGains: [0.24, 0.54, 0.38, 0.32, 0.25],
    highRpmBoost: [-0.12, 0.12, 0.28, 0.4, 0.5],
    formant1Hz: 940,
    formant1Q: 2.8,
    formant1Gain: 6.6,
    formant2Hz: 2880,
    formant2Q: 2.2,
    formant2Gain: 6.8,
    cutoffIdle: 520,
    cutoffWot: 7300,
    driveIdle: 1.05,
    driveWot: 2.6,
    intakeGain: 0.48,
    intakeFreqBase: 680,
    intakeFreqTop: 4300,
    idleLopeHz: 12.2,
    idleLopeDepth: 0.24,
    turboStrength: 0.0,
    bovStrength: 0.0,
    gearboxWhine: 0.1,
    backfireIntensity: 0.74,
  },
};

function clamp(v: number, min: number, max: number, fallback = min): number {
  if (!Number.isFinite(v)) return fallback;
  return v < min ? min : v > max ? max : v;
}

function makeSoftClipCurve(amount: number, samples = 1024): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(new ArrayBuffer(samples * 4));
  const k = Math.max(0.5, amount);
  const norm = Math.tanh(k);
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / (samples - 1) - 1;
    // Slight asymmetric even-harmonic warmth (authentic exhaust wave shaping)
    const shaped = Math.tanh((x + 0.08 * x * x) * k) / norm;
    curve[i] = Math.max(-1, Math.min(1, shaped));
  }
  return curve;
}

function makeLimiterCurve(samples = 1024): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(new ArrayBuffer(samples * 4));
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / (samples - 1) - 1;
    // Linear cleanly up to ~0.75, smooth brickwall tanh ceiling at 0.96
    curve[i] = Math.tanh(x * 1.15) * 0.96;
  }
  return curve;
}

export class AudioEngine {
  /** Integrated procedural Festival Radio connected automatically to `radioBus` on `init()`. */
  public readonly radio: HorizonRadio = new HorizonRadio();

  private ctx: AudioContext | null = null;
  private initialized = false;

  // Volume & mute state (stored safely even prior to init)
  private masterVolume = 0.85;
  private engineVolume = 0.88;
  private sfxVolume = 0.85;
  private radioVolume = 0.58;
  private muted = false;
  private telemetryMuted = false;

  // Master dynamics chain
  private engineBus: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private radioBus: GainNode | null = null;
  private masterGain: GainNode | null = null;
  private persistentNodes: AudioNode[] = [];

  // Under-bridge / tunnel resonant stereo echo bus
  private bridgeInputBus: GainNode | null = null;
  private bridgeWetGain: GainNode | null = null;

  // Shared noise buffers, distortion curves & custom engine periodic waves
  private whiteNoiseBuffer: AudioBuffer | null = null;
  private pinkNoiseBuffer: AudioBuffer | null = null;
  private backfireCurve: Float32Array<ArrayBuffer> | null = null;
  private crashCurve: Float32Array<ArrayBuffer> | null = null;
  private engineWaves: Partial<Record<EngineType, PeriodicWave>> = {};

  // Persistent Engine Synth Voice Rig (zero per-frame allocations)
  private activeEngineType: EngineType = 'v6_tt';
  private engineActiveGain: GainNode | null = null;
  private engineOscs: OscillatorNode[] = [];
  private engineHarmGains: GainNode[] = [];
  private engineLoadPreGain: GainNode | null = null;
  private engineLowpass: BiquadFilterNode | null = null;
  private engineFormant1: BiquadFilterNode | null = null;
  private engineFormant2: BiquadFilterNode | null = null;
  private engineIdleLopeGate: GainNode | null = null;
  private engineIdleLopeOsc: OscillatorNode | null = null;
  private engineIdleLopeDepth: GainNode | null = null;
  private engineRevGate: GainNode | null = null;
  private engineRevLfo: OscillatorNode | null = null;
  private engineRevDepth: GainNode | null = null;

  // Intake induction air roar
  private intakeNoise: AudioBufferSourceNode | null = null;
  private intakeFilter: BiquadFilterNode | null = null;
  private intakeGain: GainNode | null = null;

  // Twin-turbo spool whine
  private turboOsc1: OscillatorNode | null = null;
  private turboOsc2: OscillatorNode | null = null;
  private turboNoise: AudioBufferSourceNode | null = null;
  private turboNoiseFilter: BiquadFilterNode | null = null;
  private turboGain: GainNode | null = null;

  // Straight-cut race transmission whine
  private gearboxOsc: OscillatorNode | null = null;
  private gearboxFilter: BiquadFilterNode | null = null;
  private gearboxGain: GainNode | null = null;

  // Nitrous oxide jet roar
  private nitroNoise: AudioBufferSourceNode | null = null;
  private nitroBandpass: BiquadFilterNode | null = null;
  private nitroSubOsc: OscillatorNode | null = null;
  private nitroGain: GainNode | null = null;

  // Tire, Surface & Atmosphere persistent layer
  private tireNoise: AudioBufferSourceNode | null = null;
  private tireScreechF1: BiquadFilterNode | null = null;
  private tireScreechF2: BiquadFilterNode | null = null;
  private tireHowlOsc: OscillatorNode | null = null;
  private tireScreechGain: GainNode | null = null;

  private wetSprayFilter: BiquadFilterNode | null = null;
  private wetSprayGain: GainNode | null = null;

  private gravelFilter: BiquadFilterNode | null = null;
  private gravelGain: GainNode | null = null;
  private gravelAmOsc: OscillatorNode | null = null;
  private gravelAmDepth: GainNode | null = null;

  private kerbOsc: OscillatorNode | null = null;
  private kerbGate: GainNode | null = null;
  private kerbLfo: OscillatorNode | null = null;
  private kerbLfoDepth: GainNode | null = null;
  private kerbMasterGain: GainNode | null = null;

  private windNoise: AudioBufferSourceNode | null = null;
  private windLowFilter: BiquadFilterNode | null = null;
  private windHighFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;

  private rainNoise: AudioBufferSourceNode | null = null;
  private rainGain: GainNode | null = null;

  // Persistent VHS/tape rewind scrub loop
  private rewindActive = false;
  private rewindOsc: OscillatorNode | null = null;
  private rewindLfo: OscillatorNode | null = null;
  private rewindNoise: AudioBufferSourceNode | null = null;
  private rewindFilter: BiquadFilterNode | null = null;
  private rewindGain: GainNode | null = null;

  // Telemetry state tracking for automatic BOV flutter, shifts, backfires & edges
  private prevThrottle = 0;
  private prevGear = 1;
  private prevTurboNorm = 0;
  private recentPeakBoost = 0;
  private prevRevLimiter = false;
  private prevNitroActive = false;
  private lastBovTime = -10;
  private lastBackfireTime = -10;
  private lastBackfireEmitTime = -10;
  private lastShiftSoundTime = -10;
  private lastRevPopTime = -10;
  private hasReceivedTelemetry = false;

  // ============================================================================
  // INITIALIZATION & LIFECYCLE
  // ============================================================================

  /**
   * Lazily initializes the Web Audio graph on first user gesture.
   * Safe to call multiple times; never throws on autoplay-restricted browsers.
   */
  public init(): boolean {
    if (this.initialized && this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return true;
    }

    if (typeof window === 'undefined') return false;
    const AudioCtxCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtxCtor) return false;

    try {
      const ctx = new AudioCtxCtor();
      this.ctx = ctx;

      this.createSharedBuffers(ctx);
      this.createEngineWaves(ctx);
      this.buildMasterChain(ctx);
      this.buildEngineGraph(ctx);
      this.buildSurfaceAndAtmosphereGraph(ctx);
      this.buildRewindGraph(ctx);

      if (this.radioBus) {
        this.radio.connect(ctx, this.radioBus);
      }

      this.initialized = true;
      this.applyEngineProfile('v6_tt', true);
      this.applyVolumes(true);

      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      return true;
    } catch {
      return false;
    }
  }

  /** Unlocks and resumes the AudioContext (ideal for click/keydown gesture handlers). */
  public async resume(): Promise<void> {
    if (!this.initialized) {
      this.init();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      try {
        await this.ctx.resume();
      } catch {
        // Browser still awaiting a user gesture
      }
    }
  }

  public isInitialized(): boolean {
    return this.initialized;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public getContext(): AudioContext | null {
    return this.ctx;
  }

  public getRadioBus(): GainNode | null {
    return this.radioBus;
  }

  // ============================================================================
  // VOLUME & MUTE CONTROLS
  // ============================================================================

  public setMasterVolume(v: number): void {
    this.masterVolume = clamp(v, 0, 1, 0.85);
    this.applyVolumes(false);
  }

  public setEngineVolume(v: number): void {
    this.engineVolume = clamp(v, 0, 1, 0.88);
    this.applyVolumes(false);
  }

  public setSfxVolume(v: number): void {
    this.sfxVolume = clamp(v, 0, 1, 0.85);
    this.applyVolumes(false);
  }

  public setRadioVolume(v: number): void {
    this.radioVolume = clamp(v, 0, 1, 0.58);
    this.applyVolumes(false);
  }

  public setMuted(m: boolean): void {
    this.muted = Boolean(m);
    this.applyVolumes(false);
  }

  public getVolumes(): {
    master: number;
    engine: number;
    sfx: number;
    radio: number;
    muted: boolean;
  } {
    return {
      master: this.masterVolume,
      engine: this.engineVolume,
      sfx: this.sfxVolume,
      radio: this.radioVolume,
      muted: this.isMuted(),
    };
  }

  private applyVolumes(immediate: boolean): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;
    const effectiveMuted = this.muted || this.telemetryMuted;
    const masterTarget = effectiveMuted ? 0 : this.masterVolume;

    const setParam = (node: GainNode | null, value: number): void => {
      if (!node) return;
      if (immediate) {
        node.gain.setValueAtTime(value, now);
      } else {
        node.gain.setTargetAtTime(value, now, 0.03);
      }
    };

    setParam(this.masterGain, masterTarget);
    setParam(this.engineBus, this.engineVolume * (this.rewindActive ? 0.24 : 1.0));
    setParam(this.sfxBus, this.sfxVolume);
    setParam(this.radioBus, this.radioVolume * (this.rewindActive ? 0.45 : 1.0));
  }

  // ============================================================================
  // 60FPS TELEMETRY UPDATE (ZERO ALLOCATIONS)
  // ============================================================================

  public update(telemetry: AudioTelemetry, dt = 1 / 60): void {
    const tMuted = Boolean(telemetry.masterMuted);
    if (tMuted !== this.telemetryMuted) {
      this.telemetryMuted = tMuted;
      this.applyVolumes(false);
    }

    if (!this.initialized || !this.ctx || this.ctx.state !== 'running') {
      return;
    }

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const safeDt = clamp(dt, 0.001, 0.1, 1 / 60);

    // Sanitize all telemetry inputs defensively so Web Audio AudioParams never throw
    const speedKmh = clamp(telemetry.speedKmh, 0, 500, 0);
    const idleRpm = clamp(telemetry.idleRpm, 400, 3000, 900);
    const redlineRpm = Math.max(idleRpm + 1000, clamp(telemetry.redlineRpm, 3000, 14000, 8000));
    const rpm = clamp(telemetry.rpm, 0, redlineRpm * 1.18, idleRpm);
    const throttle = clamp(telemetry.throttle, 0, 1, 0);
    const gear = Number.isFinite(telemetry.gear) ? Math.round(telemetry.gear) : 1;
    const engineType: EngineType = ENGINE_PROFILES[telemetry.engineType]
      ? telemetry.engineType
      : 'v6_tt';
    const turboMaxPsi = clamp(telemetry.turboMaxPsi, 0, 60, 0);
    const turboPsi = clamp(telemetry.turboPsi, 0, Math.max(turboMaxPsi, 1), 0);
    const turboNorm = turboMaxPsi > 0.1 ? clamp(turboPsi / turboMaxPsi, 0, 1, 0) : 0;
    const slip = clamp(telemetry.slipIntensity, 0, 1.5, 0);
    const surface: SurfaceType = telemetry.surfaceType ?? 'asphalt';
    const isWet = Boolean(telemetry.isWet);
    const airborne = Boolean(telemetry.airborne);
    const revLimiter = Boolean(telemetry.revLimiter);
    const nitroActive = Boolean(telemetry.nitroActive);
    const isUnderBridge = Boolean(telemetry.isUnderBridge);

    // Switch engine voice profile smoothly if vehicle changed
    if (engineType !== this.activeEngineType) {
      this.applyEngineProfile(engineType, false);
    }
    const profile = ENGINE_PROFILES[engineType];

    // 1. Engine Fade-In / Shutdown
    const engineRunning = rpm > 50;
    const rpmClamped = Math.max(idleRpm * 0.65, rpm);
    const rpmNorm = clamp((rpmClamped - idleRpm) / (redlineRpm - idleRpm), 0, 1.12, 0);

    if (this.engineActiveGain) {
      // Slightly hotter presence under throttle & high RPM
      const presence = engineRunning ? 0.62 + throttle * 0.28 + Math.min(1, rpmNorm) * 0.18 : 0;
      this.engineActiveGain.gain.setTargetAtTime(presence, now, 0.04);
    }

    // 2. Combustion Harmonic Oscillators
    const firingFreq = (rpmClamped / 60) * profile.firingMult;
    for (let i = 0; i < this.engineOscs.length; i++) {
      const osc = this.engineOscs[i];
      const harmGain = this.engineHarmGains[i];
      const targetFreq = clamp(firingFreq * profile.harmonics[i], 18, 9500, 60);
      osc.frequency.setTargetAtTime(targetFreq, now, 0.014);

      const gBase = profile.baseGains[i] + profile.highRpmBoost[i] * Math.min(1, rpmNorm);
      // Throttle brings out upper harmonics dramatically; coasting stays warmer & deeper
      const loadColor = i <= 1 ? 0.8 + throttle * 0.25 : 0.45 + throttle * 0.7;
      harmGain.gain.setTargetAtTime(Math.max(0.01, gBase * loadColor), now, 0.025);
    }

    // 3. Load-Sensitive Waveshaper Drive & Exhaust Lowpass Filter
    if (this.engineLoadPreGain) {
      const drive =
        profile.driveIdle + (profile.driveWot - profile.driveIdle) * (throttle * 0.78 + rpmNorm * 0.22);
      this.engineLoadPreGain.gain.setTargetAtTime(drive, now, 0.025);
    }
    if (this.engineLowpass) {
      const cutoff =
        profile.cutoffIdle +
        (profile.cutoffWot - profile.cutoffIdle) * Math.pow(throttle * 0.62 + Math.min(1, rpmNorm) * 0.38, 1.25);
      this.engineLowpass.frequency.setTargetAtTime(clamp(cutoff, 250, 9500, 800), now, 0.025);
    }

    // Slightly track upper formant upward with high RPM for singing exhaust resonance
    if (this.engineFormant2) {
      const f2 = profile.formant2Hz * (0.85 + Math.min(1, rpmNorm) * 0.32);
      this.engineFormant2.frequency.setTargetAtTime(clamp(f2, 500, 6000, 2000), now, 0.04);
    }

    // 4. Rotary "Brap-Brap" / Idle Cam Lope Modulation
    if (this.engineIdleLopeGate && this.engineIdleLopeDepth && this.engineIdleLopeOsc) {
      // Strongest near idle, fades away smoothly by 35% of rev range
      const idleFactor = clamp(1 - rpmNorm / 0.34, 0, 1, 0) * (1 - throttle * 0.55);
      const lopeDepth = profile.idleLopeDepth * idleFactor;
      const lopeFreq = profile.idleLopeHz * (0.88 + rpmNorm * 0.8);
      this.engineIdleLopeOsc.frequency.setTargetAtTime(clamp(lopeFreq, 5, 24, 11), now, 0.04);
      this.engineIdleLopeGate.gain.setTargetAtTime(1 - lopeDepth * 0.5, now, 0.03);
      this.engineIdleLopeDepth.gain.setTargetAtTime(lopeDepth * 0.5, now, 0.03);
    }

    // 5. Intake Air Induction Roar (ITB / GT3 airbox bark!)
    if (this.intakeFilter && this.intakeGain) {
      const intakeFreq =
        profile.intakeFreqBase + (profile.intakeFreqTop - profile.intakeFreqBase) * Math.min(1, rpmNorm);
      this.intakeFilter.frequency.setTargetAtTime(clamp(intakeFreq, 200, 6500, 1000), now, 0.025);
      const intakeVol = engineRunning
        ? profile.intakeGain * (0.08 + throttle * 0.92) * (0.25 + Math.min(1, rpmNorm) * 0.85)
        : 0;
      this.intakeGain.gain.setTargetAtTime(intakeVol, now, 0.025);
    }

    // 6. Rev-Limiter Fuel-Cut Bounce (~16.5 Hz motorsport stutter)
    if (this.engineRevGate && this.engineRevDepth) {
      if (revLimiter && engineRunning) {
        this.engineRevGate.gain.setTargetAtTime(0.56, now, 0.008);
        this.engineRevDepth.gain.setTargetAtTime(0.44, now, 0.008);
        if (!this.prevRevLimiter || now - this.lastRevPopTime > 0.14) {
          this.triggerBackfire(0.52 * profile.backfireIntensity);
          this.lastRevPopTime = now;
        }
      } else {
        this.engineRevGate.gain.setTargetAtTime(1.0, now, 0.015);
        this.engineRevDepth.gain.setTargetAtTime(0.0, now, 0.015);
      }
    }

    // 7. Twin-Turbo Spool Whine & Automatic BOV Flutter ("Sutututu!")
    const effectiveTurbo = turboNorm * profile.turboStrength;
    if (this.turboOsc1 && this.turboOsc2 && this.turboNoiseFilter && this.turboGain) {
      const turboFreq = 2450 + turboNorm * 4150; // 2.45 kHz -> 6.6 kHz
      this.turboOsc1.frequency.setTargetAtTime(turboFreq, now, 0.035);
      this.turboOsc2.frequency.setTargetAtTime(turboFreq * 1.498, now, 0.035);
      this.turboNoiseFilter.frequency.setTargetAtTime(turboFreq * 0.92, now, 0.035);
      const spoolGain = engineRunning ? Math.pow(effectiveTurbo, 1.35) * 0.11 : 0;
      this.turboGain.gain.setTargetAtTime(spoolGain, now, 0.04);
    }

    // Track decaying peak boost to catch rapid throttle lifts cleanly
    this.recentPeakBoost = Math.max(turboNorm, this.recentPeakBoost - safeDt * 1.6);
    if (this.hasReceivedTelemetry) {
      const throttleDrop = this.prevThrottle - throttle;
      const boostAvailable = Math.max(this.prevTurboNorm, this.recentPeakBoost);

      // Automatic Blow-Off Valve Flutter ("sutututu!") on rapid lift from high boost
      if (
        profile.bovStrength > 0.05 &&
        turboMaxPsi > 0.1 &&
        boostAvailable > 0.42 &&
        (throttleDrop > 0.22 || (throttle < 0.12 && this.prevThrottle > 0.35)) &&
        now - this.lastBovTime > 0.38
      ) {
        this.triggerTurboFlutter(clamp(boostAvailable * profile.bovStrength, 0.35, 1.0, 0.7));
        this.lastBovTime = now;
        this.recentPeakBoost = 0;
      }

      // Automatic Shift Sound & Exhaust Pop on gear transitions (debounced if caller already triggered playShiftSound)
      if (
        gear !== this.prevGear &&
        gear > 0 &&
        this.prevGear > 0 &&
        speedKmh > 18 &&
        now - this.lastShiftSoundTime > 0.09
      ) {
        const up = gear > this.prevGear;
        this.playShiftSound(up);
      }

      // Automatic High-RPM Overrun Exhaust Crackle & Pops on sudden throttle lift
      if (
        rpmNorm > 0.62 &&
        throttleDrop > 0.28 &&
        throttle < 0.18 &&
        now - this.lastBackfireTime > 0.45
      ) {
        this.scheduleOverrunCrackles(profile.backfireIntensity * clamp(rpmNorm, 0.5, 1.0, 0.7));
        this.lastBackfireTime = now;
      }
    }

    // 8. Straight-Cut Race Transmission Whine
    if (this.gearboxOsc && this.gearboxFilter && this.gearboxGain) {
      const gearRatioFactor = gear > 0 ? 1 + (7 - Math.min(7, gear)) * 0.075 : 1.35;
      const whineHz = clamp(380 + speedKmh * 6.8 * gearRatioFactor, 320, 3200, 500);
      this.gearboxOsc.frequency.setTargetAtTime(whineHz, now, 0.03);
      this.gearboxFilter.frequency.setTargetAtTime(whineHz, now, 0.03);
      const speedFactor = clamp((speedKmh - 28) / 240, 0, 1, 0);
      // Slight extra mechanical whine on engine braking/off-throttle decel
      const loadFactor = 0.65 + (1 - throttle) * 0.35;
      const whineGain = engineRunning ? profile.gearboxWhine * speedFactor * loadFactor : 0;
      this.gearboxGain.gain.setTargetAtTime(whineGain, now, 0.04);
    }

    // 9. Nitrous Oxide Jet Roar
    if (this.nitroGain && this.nitroBandpass && this.nitroSubOsc) {
      if (nitroActive && !this.prevNitroActive) {
        this.triggerNitroIgnition();
      }
      const nTarget = nitroActive ? 0.42 : 0;
      this.nitroGain.gain.setTargetAtTime(nTarget, now, nitroActive ? 0.05 : 0.12);
      const jetFreq = 420 + clamp(speedKmh / 360, 0, 1, 0) * 1150;
      this.nitroBandpass.frequency.setTargetAtTime(jetFreq, now, 0.06);
      this.nitroSubOsc.frequency.setTargetAtTime(52 + clamp(speedKmh / 360, 0, 1, 0) * 38, now, 0.06);
    }

    // 10. Tires, Surfaces & Kerb Rumble
    this.updateSurfaceLayer(now, speedKmh, slip, surface, isWet, airborne);

    // 11. Aerodynamic Wind Rush, Rain Ambiance & Under-Bridge Echo
    this.updateAtmosphereLayer(now, speedKmh, isWet, airborne, isUnderBridge);

    // Save frame state for next tick's edge detection
    this.prevThrottle = throttle;
    this.prevGear = gear;
    this.prevTurboNorm = turboNorm;
    this.prevRevLimiter = revLimiter;
    this.prevNitroActive = nitroActive;
    this.hasReceivedTelemetry = true;
  }

  private updateSurfaceLayer(
    now: number,
    speedKmh: number,
    slip: number,
    surface: SurfaceType,
    isWet: boolean,
    airborne: boolean
  ): void {
    const movingNorm = clamp(speedKmh / 140, 0, 1, 0);
    const grounded = !airborne && speedKmh > 3;

    // A. Dry / Wet Asphalt Tire Screech
    if (this.tireScreechGain && this.tireScreechF1 && this.tireScreechF2 && this.tireHowlOsc) {
      const isPaved =
        surface === 'asphalt' || surface === 'bridge' || surface === 'kerb' || surface === 'ramp';
      const screechDrive = grounded && isPaved ? clamp((slip - 0.14) / 0.86, 0, 1, 0) : 0;
      const wetDamp = isWet ? 0.58 : 1.0;
      const screechLevel = Math.pow(screechDrive, 1.15) * 0.34 * wetDamp * Math.min(1, speedKmh / 25);

      const baseScreech = (isWet ? 1280 : 940) + screechDrive * 360 + movingNorm * 220;
      this.tireScreechF1.frequency.setTargetAtTime(clamp(baseScreech, 650, 2600, 1000), now, 0.025);
      this.tireScreechF2.frequency.setTargetAtTime(
        clamp(baseScreech * 1.54, 950, 3800, 1550),
        now,
        0.025
      );
      this.tireHowlOsc.frequency.setTargetAtTime(clamp(baseScreech * 0.98, 600, 2400, 960), now, 0.025);
      this.tireScreechGain.gain.setTargetAtTime(screechLevel, now, 0.025);
    }

    // B. Wet Tire Hiss & Water Spray
    if (this.wetSprayGain && this.wetSprayFilter) {
      const onWater = surface === 'water';
      let sprayVol = 0;
      if (grounded && (isWet || onWater)) {
        const base = onWater ? 0.44 : 0.2;
        sprayVol = base * Math.pow(clamp(speedKmh / 180, 0, 1.3, 0), 0.9) * (1 + slip * 0.5);
      }
      const sprayHz = onWater ? 1500 + movingNorm * 2400 : 2200 + movingNorm * 2600;
      this.wetSprayFilter.frequency.setTargetAtTime(clamp(sprayHz, 900, 6000, 2400), now, 0.04);
      this.wetSprayGain.gain.setTargetAtTime(clamp(sprayVol, 0, 0.5, 0), now, 0.04);
    }

    // C. Gravel / Dirt / Grass Crunch
    if (this.gravelGain && this.gravelFilter && this.gravelAmOsc && this.gravelAmDepth) {
      const isOffroad = surface === 'dirt' || surface === 'grass';
      let offroadVol = 0;
      if (grounded && isOffroad) {
        const surfaceScale = surface === 'dirt' ? 0.34 : 0.24;
        offroadVol = surfaceScale * clamp(speedKmh / 95, 0, 1.2, 0) * (1 + slip * 0.65);
      }
      const crunchHz = surface === 'dirt' ? 460 + movingNorm * 580 : 320 + movingNorm * 420;
      this.gravelFilter.frequency.setTargetAtTime(clamp(crunchHz, 180, 1800, 480), now, 0.035);
      this.gravelAmOsc.frequency.setTargetAtTime(clamp(16 + speedKmh * 0.35, 14, 65, 24), now, 0.04);
      this.gravelAmDepth.gain.setTargetAtTime(offroadVol * 0.42, now, 0.035);
      this.gravelGain.gain.setTargetAtTime(clamp(offroadVol, 0, 0.45, 0), now, 0.035);
    }

    // D. Rumble-Strip Kerb Rhythmic Thud
    if (this.kerbMasterGain && this.kerbLfo && this.kerbLfoDepth && this.kerbGate) {
      const onKerb = grounded && surface === 'kerb' && speedKmh > 12;
      if (onKerb) {
        const thudHz = clamp(speedKmh * 0.42, 8, 58, 22);
        const kerbLevel = clamp(speedKmh / 150, 0.2, 1, 0.5) * 0.38;
        this.kerbLfo.frequency.setTargetAtTime(thudHz, now, 0.02);
        this.kerbGate.gain.setTargetAtTime(0.55, now, 0.015);
        this.kerbLfoDepth.gain.setTargetAtTime(0.45, now, 0.015);
        this.kerbMasterGain.gain.setTargetAtTime(kerbLevel, now, 0.02);
      } else {
        this.kerbMasterGain.gain.setTargetAtTime(0, now, 0.03);
      }
    }
  }

  private updateAtmosphereLayer(
    now: number,
    speedKmh: number,
    isWet: boolean,
    airborne: boolean,
    isUnderBridge: boolean
  ): void {
    // A. Rising Stereo Aerodynamic Wind Rush (dramatic ramp above 140 km/h!)
    if (this.windGain && this.windLowFilter && this.windHighFilter) {
      const gentle = clamp((speedKmh - 65) / 140, 0, 1, 0) * 0.08;
      const highSpeedRush = Math.pow(clamp((speedKmh - 135) / 215, 0, 1.2, 0), 1.45) * 0.34;
      const airBoost = airborne ? 1.28 : 1.0;
      const bridgeBoost = isUnderBridge ? 1.2 : 1.0;
      const windLevel = clamp((gentle + highSpeedRush) * airBoost * bridgeBoost, 0, 0.48, 0);

      const lowFreq = (isUnderBridge ? 220 : 280) + clamp(speedKmh / 360, 0, 1, 0) * 420;
      const highFreq = (isUnderBridge ? 1150 : 1450) + clamp(speedKmh / 360, 0, 1, 0) * 1850;
      this.windLowFilter.frequency.setTargetAtTime(lowFreq, now, 0.06);
      this.windHighFilter.frequency.setTargetAtTime(highFreq, now, 0.06);
      this.windGain.gain.setTargetAtTime(windLevel, now, 0.06);
    }

    // B. Wet Rain Ambiance
    if (this.rainGain) {
      this.rainGain.gain.setTargetAtTime(isWet ? 0.12 : 0, now, 0.25);
    }

    // C. Resonant Under-Bridge / Tunnel Echo Send
    if (this.bridgeWetGain) {
      this.bridgeWetGain.gain.setTargetAtTime(isUnderBridge ? 0.42 : 0, now, 0.08);
    }
  }

  // ============================================================================
  // DYNAMIC ENGINE & TURBO EVENT FX
  // ============================================================================

  /** Exhaust crackle & concussive backfire pop (intensity 0.1..1.0). */
  public triggerBackfire(intensity = 0.8): void {
    const ctx = this.ctx;
    if (!ctx || !this.engineBus || !this.whiteNoiseBuffer || ctx.state !== 'running') return;

    const now = ctx.currentTime;
    if (now - this.lastBackfireEmitTime < 0.045) return;
    this.lastBackfireEmitTime = now;
    const amp = clamp(intensity, 0.1, 1.0, 0.75);

    // 1. Sub-bass exhaust pressure thump
    const thump = ctx.createOscillator();
    const thumpGain = ctx.createGain();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(125 + Math.random() * 35, now);
    thump.frequency.exponentialRampToValueAtTime(34, now + 0.075);

    thumpGain.gain.setValueAtTime(0.0001, now);
    thumpGain.gain.linearRampToValueAtTime(amp * 0.45, now + 0.004);
    thumpGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.095);

    thump.connect(thumpGain);
    thumpGain.connect(this.engineBus);
    thump.start(now);
    thump.stop(now + 0.11);
    thump.onended = () => {
      thump.disconnect();
      thumpGain.disconnect();
    };

    // 2. Concussive gunshot exhaust crack
    const noise = ctx.createBufferSource();
    noise.buffer = this.whiteNoiseBuffer;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(950 + Math.random() * 850, now);
    bp.Q.value = 1.4;

    const shaper = ctx.createWaveShaper();
    shaper.curve = this.backfireCurve ?? makeSoftClipCurve(4.2, 256);

    const nGain = ctx.createGain();
    const dur = 0.055 + Math.random() * 0.045;
    nGain.gain.setValueAtTime(0.0001, now);
    nGain.gain.linearRampToValueAtTime(amp * 0.58, now + 0.003);
    nGain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    noise.connect(bp);
    bp.connect(shaper);
    shaper.connect(nGain);
    nGain.connect(this.engineBus);

    noise.start(now, Math.random() * 0.6, dur + 0.02);
    noise.onended = () => {
      noise.disconnect();
      bp.disconnect();
      shaper.disconnect();
      nGain.disconnect();
    };
  }

  private scheduleOverrunCrackles(intensity: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.engineBus || !this.whiteNoiseBuffer || ctx.state !== 'running') return;

    const now = ctx.currentTime;
    const count = 2 + Math.floor(Math.random() * 3); // 2..4 crisp staggered pops
    let offset = 0.03;

    for (let i = 0; i < count; i++) {
      const t = now + offset;
      const popAmp = clamp(intensity * (0.75 - i * 0.14), 0.18, 0.85, 0.45);
      const noise = ctx.createBufferSource();
      noise.buffer = this.whiteNoiseBuffer;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(800 + Math.random() * 1400, t);
      bp.Q.value = 2.0;

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(popAmp * 0.48, t + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.045 + Math.random() * 0.03);

      noise.connect(bp);
      bp.connect(g);
      g.connect(this.engineBus);
      noise.start(t, Math.random() * 0.6, 0.09);
      noise.onended = () => {
        noise.disconnect();
        bp.disconnect();
        g.disconnect();
      };

      offset += 0.055 + Math.random() * 0.08;
    }
  }

  /** Signature JDM Blow-Off Valve / Turbo Compressor Surge Flutter ("su-tu-tu-tu!"). */
  private triggerTurboFlutter(strength: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.engineBus || !this.whiteNoiseBuffer || ctx.state !== 'running') return;

    const now = ctx.currentTime;
    const pulses = 5;
    const dur = 0.42;

    // Pressurized air surge noise carrier
    const noise = ctx.createBufferSource();
    noise.buffer = this.whiteNoiseBuffer;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 5.5;
    bp.frequency.setValueAtTime(3400, now);
    bp.frequency.exponentialRampToValueAtTime(1650, now + dur);

    // Metallic compressor blade whistle tone
    const whistle = ctx.createOscillator();
    whistle.type = 'triangle';
    whistle.frequency.setValueAtTime(3150, now);
    whistle.frequency.exponentialRampToValueAtTime(1520, now + dur);

    const whistleGain = ctx.createGain();
    whistleGain.gain.value = 0.24;

    const flutterGain = ctx.createGain();
    flutterGain.gain.setValueAtTime(0.0001, now);

    // Schedule rhythmic damped "su-tu-tu-tu-tu!" pulses
    let t = now;
    for (let i = 0; i < pulses; i++) {
      const decay = Math.pow(0.72, i);
      const peak = strength * 0.24 * decay;
      const stepDur = 0.055 + i * 0.011;
      flutterGain.gain.linearRampToValueAtTime(peak, t + 0.01);
      flutterGain.gain.exponentialRampToValueAtTime(Math.max(0.001, peak * 0.14), t + stepDur);
      t += stepDur;
    }
    flutterGain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    noise.connect(bp);
    bp.connect(flutterGain);
    whistle.connect(whistleGain);
    whistleGain.connect(flutterGain);
    flutterGain.connect(this.engineBus);

    noise.start(now, Math.random() * 0.5, dur + 0.03);
    whistle.start(now);
    whistle.stop(now + dur + 0.03);

    whistle.onended = () => {
      noise.disconnect();
      bp.disconnect();
      whistle.disconnect();
      whistleGain.disconnect();
      flutterGain.disconnect();
    };
  }

  private triggerNitroIgnition(): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxBus || !this.pinkNoiseBuffer || ctx.state !== 'running') return;
    const now = ctx.currentTime;

    // Sub-bass turbine ignition boom
    const sub = ctx.createOscillator();
    const sGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(110, now);
    sub.frequency.exponentialRampToValueAtTime(38, now + 0.24);
    sGain.gain.setValueAtTime(0.0001, now);
    sGain.gain.linearRampToValueAtTime(0.42, now + 0.015);
    sGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
    sub.connect(sGain);
    sGain.connect(this.sfxBus);
    sub.start(now);
    sub.stop(now + 0.3);
    sub.onended = () => {
      sub.disconnect();
      sGain.disconnect();
    };

    // High-pressure purge whoosh
    const noise = ctx.createBufferSource();
    noise.buffer = this.pinkNoiseBuffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.setValueAtTime(900, now);
    hp.frequency.exponentialRampToValueAtTime(3400, now + 0.18);
    hp.Q.value = 1.6;
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.0001, now);
    nGain.gain.linearRampToValueAtTime(0.32, now + 0.02);
    nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);
    noise.connect(hp);
    hp.connect(nGain);
    nGain.connect(this.sfxBus);
    noise.start(now, Math.random() * 0.5, 0.28);
    noise.onended = () => {
      noise.disconnect();
      hp.disconnect();
      nGain.disconnect();
    };
  }

  // ============================================================================
  // EVENT SOUND EFFECTS API
  // ============================================================================

  /** Crisp pneumatic dual-clutch shift crack + exhaust pop. */
  public playShiftSound(up: boolean): void {
    const ctx = this.ctx;
    if (!ctx || !this.engineBus || !this.whiteNoiseBuffer || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    if (now - this.lastShiftSoundTime < 0.085) return;
    this.lastShiftSoundTime = now;

    // 1. Pneumatic mechanical actuator clack
    const clack = ctx.createBufferSource();
    clack.buffer = this.whiteNoiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(up ? 2400 : 1800, now);
    bp.Q.value = 3.2;

    const cGain = ctx.createGain();
    cGain.gain.setValueAtTime(0.0001, now);
    cGain.gain.linearRampToValueAtTime(0.24, now + 0.003);
    cGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.038);

    clack.connect(bp);
    bp.connect(cGain);
    cGain.connect(this.engineBus);
    clack.start(now, Math.random() * 0.5, 0.045);
    clack.onended = () => {
      clack.disconnect();
      bp.disconnect();
      cGain.disconnect();
    };

    // 2. Dual-clutch ignition-cut crack on upshift / rev-match bark on downshift
    const profile = ENGINE_PROFILES[this.activeEngineType];
    if (up) {
      this.triggerBackfire(0.62 * profile.backfireIntensity);
    } else {
      const blip = ctx.createOscillator();
      const bGain = ctx.createGain();
      blip.type = 'sawtooth';
      blip.frequency.setValueAtTime(175, now);
      blip.frequency.exponentialRampToValueAtTime(290, now + 0.055);
      blip.frequency.exponentialRampToValueAtTime(210, now + 0.11);

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 1200;

      bGain.gain.setValueAtTime(0.0001, now);
      bGain.gain.linearRampToValueAtTime(0.18, now + 0.015);
      bGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);

      blip.connect(lp);
      lp.connect(bGain);
      bGain.connect(this.engineBus);
      blip.start(now);
      blip.stop(now + 0.13);
      blip.onended = () => {
        blip.disconnect();
        lp.disconnect();
        bGain.disconnect();
      };
      this.triggerBackfire(0.45 * profile.backfireIntensity);
    }
  }

  /** Layered low-end impact punch + metallic chassis crunch (intensity 0..1). */
  public playCollision(intensity: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxBus || !this.whiteNoiseBuffer || ctx.state !== 'running') return;

    const now = ctx.currentTime;
    const amp = clamp(intensity, 0.08, 1.0, 0.5);

    // 1. Sub-bass impact punch
    const punch = ctx.createOscillator();
    const pGain = ctx.createGain();
    punch.type = 'sine';
    punch.frequency.setValueAtTime(98 + amp * 42, now);
    punch.frequency.exponentialRampToValueAtTime(26, now + 0.16 + amp * 0.12);

    pGain.gain.setValueAtTime(0.0001, now);
    pGain.gain.linearRampToValueAtTime(amp * 0.68, now + 0.005);
    pGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22 + amp * 0.14);

    punch.connect(pGain);
    pGain.connect(this.sfxBus);
    punch.start(now);
    punch.stop(now + 0.38);
    punch.onended = () => {
      punch.disconnect();
      pGain.disconnect();
    };

    // 2. Distorted metallic chassis crunch
    const noise = ctx.createBufferSource();
    noise.buffer = this.whiteNoiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(650 + amp * 900, now);
    bp.frequency.exponentialRampToValueAtTime(260, now + 0.24);
    bp.Q.value = 1.2;

    const shaper = ctx.createWaveShaper();
    shaper.curve = this.crashCurve ?? makeSoftClipCurve(3.5, 256);

    const nGain = ctx.createGain();
    const crunchDur = 0.14 + amp * 0.22;
    nGain.gain.setValueAtTime(0.0001, now);
    nGain.gain.linearRampToValueAtTime(amp * 0.52, now + 0.006);
    nGain.gain.exponentialRampToValueAtTime(0.0001, now + crunchDur);

    noise.connect(bp);
    bp.connect(shaper);
    shaper.connect(nGain);
    nGain.connect(this.sfxBus);
    noise.start(now, Math.random() * 0.5, crunchDur + 0.03);
    noise.onended = () => {
      noise.disconnect();
      bp.disconnect();
      shaper.disconnect();
      nGain.disconnect();
    };

    // 3. Inharmonic metallic clang ring
    const clangFreqs = [387, 619, 943];
    for (const f of clangFreqs) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f * (0.94 + Math.random() * 0.12), now);
      osc.frequency.exponentialRampToValueAtTime(f * 0.72, now + 0.18);
      g.gain.setValueAtTime(amp * 0.12, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.19);
      osc.connect(g);
      g.connect(this.sfxBus);
      osc.start(now);
      osc.stop(now + 0.21);
      osc.onended = () => {
        osc.disconnect();
        g.disconnect();
      };
    }
  }

  /** Sparkling glass/wood shatter + euphoric Horizon chime on Bonus Board smash! */
  public playBonusBoardSmash(): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxBus || !this.whiteNoiseBuffer || ctx.state !== 'running') return;
    const now = ctx.currentTime;

    // 1. Wood board snap + glass shatter burst
    const noise = ctx.createBufferSource();
    noise.buffer = this.whiteNoiseBuffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(2200, now);

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.0001, now);
    nGain.gain.linearRampToValueAtTime(0.42, now + 0.006);
    nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);

    noise.connect(hp);
    hp.connect(nGain);
    nGain.connect(this.sfxBus);
    noise.start(now, Math.random() * 0.4, 0.28);
    noise.onended = () => {
      noise.disconnect();
      hp.disconnect();
      nGain.disconnect();
    };

    // 2. Sparkling glass shards (staggered high glassy pings)
    for (let i = 0; i < 6; i++) {
      const t = now + i * 0.022 + Math.random() * 0.015;
      const shard = ctx.createOscillator();
      const sGain = ctx.createGain();
      shard.type = 'sine';
      shard.frequency.setValueAtTime(2800 + Math.random() * 3400, t);
      sGain.gain.setValueAtTime(0.08, t);
      sGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
      shard.connect(sGain);
      sGain.connect(this.sfxBus);
      shard.start(t);
      shard.stop(t + 0.14);
      shard.onended = () => {
        shard.disconnect();
        sGain.disconnect();
      };
    }

    // 3. Euphoric Forza Horizon ascending major-9th chime! (E5 -> G#5 -> B5 -> D#6 -> F#6)
    const chimeNotes = [659.25, 830.61, 987.77, 1244.51, 1479.98];
    chimeNotes.forEach((freq, idx) => {
      const t = now + 0.03 + idx * 0.052;
      const osc = ctx.createOscillator();
      const harm = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      harm.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      harm.frequency.setValueAtTime(freq * 2, t);

      const hGain = ctx.createGain();
      hGain.gain.value = 0.22;

      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.18, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.58);

      osc.connect(g);
      harm.connect(hGain);
      hGain.connect(g);
      g.connect(this.sfxBus!);

      osc.start(t);
      harm.start(t);
      osc.stop(t + 0.62);
      harm.stop(t + 0.62);
      osc.onended = () => {
        osc.disconnect();
        harm.disconnect();
        hGain.disconnect();
        g.disconnect();
      };
    });
  }

  /** Ascending melodic harmonic ping scaled by skill tier. */
  public playSkillCombo(tier: SkillTier): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxBus || ctx.state !== 'running') return;
    const now = ctx.currentTime;

    const chordMap: Record<SkillTier, readonly number[]> = {
      normal: [587.33, 880.0], // D5, A5
      great: [659.25, 987.77, 1318.51], // E5, B5, E6
      awesome: [783.99, 1174.66, 1567.98, 1975.53], // G5, D6, G6, B6
      ultimate: [880.0, 1108.73, 1318.51, 1760.0, 2217.46], // A5 major9 euphoric cascade
    };

    const notes = chordMap[tier] ?? chordMap.normal;
    notes.forEach((freq, i) => {
      const t = now + i * 0.036;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = i === notes.length - 1 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, t);

      const peak = tier === 'ultimate' ? 0.16 : 0.13;
      const tail = tier === 'ultimate' ? 0.5 : 0.34;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(peak, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + tail);

      osc.connect(g);
      g.connect(this.sfxBus!);
      osc.start(t);
      osc.stop(t + tail + 0.03);
      osc.onended = () => {
        osc.disconnect();
        g.disconnect();
      };
    });
  }

  /** Warm rewarding major-9th chord swell when banking a Skill Chain! */
  public playSkillBank(): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxBus || ctx.state !== 'running') return;
    const now = ctx.currentTime;

    // Warm A major 9 chord swell (A3, E4, C#5, G#5, B5)
    const freqs = [220.0, 329.63, 554.37, 830.61, 987.77];
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(900, now);
    lp.frequency.exponentialRampToValueAtTime(4200, now + 0.24);
    lp.frequency.exponentialRampToValueAtTime(1400, now + 1.05);
    lp.connect(this.sfxBus);

    let remaining = freqs.length;
    freqs.forEach((f, idx) => {
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      osc1.type = 'sawtooth';
      osc2.type = 'triangle';
      osc1.frequency.setValueAtTime(f, now);
      osc2.frequency.setValueAtTime(f * 1.004, now);

      const g = ctx.createGain();
      const t = now + idx * 0.028;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.075, t + 0.14);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.95);

      osc1.connect(g);
      osc2.connect(g);
      g.connect(lp);

      osc1.start(t);
      osc2.start(t);
      osc1.stop(t + 1.0);
      osc2.stop(t + 1.0);
      osc1.onended = () => {
        osc1.disconnect();
        osc2.disconnect();
        g.disconnect();
        remaining -= 1;
        if (remaining <= 0) {
          lp.disconnect();
        }
      };
    });
  }

  /** Race start countdown tones (3-2-1 low crisp beep, GO soaring double-tone!). */
  public playCountdownBeep(go: boolean): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxBus || ctx.state !== 'running') return;
    const now = ctx.currentTime;

    const baseHz = go ? 1174.66 : 587.33; // D6 on GO, D5 on 3-2-1
    const dur = go ? 0.52 : 0.19;

    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    osc1.type = go ? 'sawtooth' : 'sine';
    osc2.type = 'triangle';
    osc1.frequency.setValueAtTime(baseHz, now);
    osc2.frequency.setValueAtTime(go ? baseHz * 1.5 : baseHz * 2, now);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(go ? 5200 : 2600, now);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(go ? 0.28 : 0.24, now + 0.008);
    g.gain.setValueAtTime(go ? 0.24 : 0.18, now + dur * 0.55);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc1.connect(lp);
    osc2.connect(lp);
    lp.connect(g);
    g.connect(this.sfxBus);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + dur + 0.03);
    osc2.stop(now + dur + 0.03);
    osc1.onended = () => {
      osc1.disconnect();
      osc2.disconnect();
      lp.disconnect();
      g.disconnect();
    };
  }

  /** Speed trap camera shutter + futuristic radar flash chime! */
  public playSpeedTrapFlash(): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxBus || ctx.state !== 'running') return;
    const now = ctx.currentTime;

    // Shutter snap
    this.playShutterClick();

    // Futuristic radar telemetry sweep + bright harmonic chime
    const sweep = ctx.createOscillator();
    const sGain = ctx.createGain();
    sweep.type = 'sine';
    sweep.frequency.setValueAtTime(720, now + 0.015);
    sweep.frequency.exponentialRampToValueAtTime(2480, now + 0.16);
    sGain.gain.setValueAtTime(0.0001, now + 0.015);
    sGain.gain.linearRampToValueAtTime(0.22, now + 0.03);
    sGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.34);

    sweep.connect(sGain);
    sGain.connect(this.sfxBus);
    sweep.start(now + 0.015);
    sweep.stop(now + 0.36);
    sweep.onended = () => {
      sweep.disconnect();
      sGain.disconnect();
    };

    const ping = ctx.createOscillator();
    const pGain = ctx.createGain();
    ping.type = 'triangle';
    ping.frequency.setValueAtTime(1975.53, now + 0.08);
    pGain.gain.setValueAtTime(0.0001, now + 0.08);
    pGain.gain.linearRampToValueAtTime(0.18, now + 0.095);
    pGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.52);

    ping.connect(pGain);
    pGain.connect(this.sfxBus);
    ping.start(now + 0.08);
    ping.stop(now + 0.55);
    ping.onended = () => {
      ping.disconnect();
      pGain.disconnect();
    };
  }

  /** Crisp futuristic Horizon checkpoint synth chirp. */
  public playCheckpoint(): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxBus || ctx.state !== 'running') return;
    const now = ctx.currentTime;

    const freqs = [880, 1318.51]; // Crisp upward perfect fifth
    freqs.forEach((f, idx) => {
      const t = now + idx * 0.055;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, t);
      osc.frequency.exponentialRampToValueAtTime(f * 1.03, t + 0.14);

      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.2, t + 0.007);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);

      osc.connect(g);
      g.connect(this.sfxBus!);
      osc.start(t);
      osc.stop(t + 0.26);
      osc.onended = () => {
        osc.disconnect();
        g.disconnect();
      };
    });
  }

  /** Persistent VHS/tape reverse pitch-scrub sweep (safe to call every frame or on toggle). */
  public playRewindLoop(active: boolean): void {
    const ctx = this.ctx;
    if (!ctx || !this.rewindGain || !this.rewindOsc || !this.rewindFilter || ctx.state !== 'running') {
      if (!active) {
        this.rewindActive = false;
      }
      return;
    }
    if (this.rewindActive === active) return;
    this.rewindActive = active;

    const now = ctx.currentTime;
    if (active) {
      // Tape reverse spool-up pitch sweep
      this.rewindOsc.frequency.cancelScheduledValues(now);
      this.rewindOsc.frequency.setValueAtTime(220, now);
      this.rewindOsc.frequency.exponentialRampToValueAtTime(760, now + 0.18);

      this.rewindFilter.frequency.cancelScheduledValues(now);
      this.rewindFilter.frequency.setValueAtTime(650, now);
      this.rewindFilter.frequency.exponentialRampToValueAtTime(2200, now + 0.18);

      this.rewindGain.gain.setTargetAtTime(0.26, now, 0.045);
      this.applyVolumes(false);
    } else {
      // Tape brake wind-down
      this.rewindOsc.frequency.cancelScheduledValues(now);
      this.rewindOsc.frequency.setTargetAtTime(160, now, 0.05);
      this.rewindGain.gain.setTargetAtTime(0, now, 0.04);
      this.applyVolumes(false);
    }
  }

  /** Authentic Photo Mode DSLR dual-curtain mechanical shutter & mirror slap. */
  public playShutterClick(): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxBus || !this.whiteNoiseBuffer || ctx.state !== 'running') return;
    if (this.muted) return;
    const now = ctx.currentTime;

    // In Photo Mode, GameEngine passes telemetry.masterMuted=true to silence world audio;
    // bypass masterGain cleanly so the DSLR shutter click is still crisp unless user-muted.
    const bypassPhotoMute = this.telemetryMuted;
    const targetNode: AudioNode = bypassPhotoMute ? ctx.destination : this.sfxBus;
    const levelScale = bypassPhotoMute ? this.masterVolume * this.sfxVolume * 0.85 : 1.0;
    if (levelScale <= 0.001) return;

    // Two ultra-crisp micro-clicks (mirror up + shutter curtain close ~38ms apart)
    const offsets = [0, 0.038];
    offsets.forEach((off, idx) => {
      const t = now + off;
      const noise = ctx.createBufferSource();
      noise.buffer = this.whiteNoiseBuffer!;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(idx === 0 ? 3400 : 2600, t);
      bp.Q.value = 1.8;

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime((idx === 0 ? 0.34 : 0.24) * levelScale, t + 0.002);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.024);

      noise.connect(bp);
      bp.connect(g);
      g.connect(targetNode);
      noise.start(t, Math.random() * 0.5, 0.03);
      noise.onended = () => {
        noise.disconnect();
        bp.disconnect();
        g.disconnect();
      };
    });
  }

  /** Subtle tactile menu click tick. */
  public playUIClick(): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxBus || ctx.state !== 'running') return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1450, now);
    osc.frequency.exponentialRampToValueAtTime(620, now + 0.022);

    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.14, now + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.028);

    osc.connect(g);
    g.connect(this.sfxBus);
    osc.start(now);
    osc.stop(now + 0.032);
    osc.onended = () => {
      osc.disconnect();
      g.disconnect();
    };
  }

  /** Cleanly shuts down all persistent audio nodes and closes the AudioContext. */
  public dispose(): void {
    this.radio.dispose();
    const stoppables: Array<AudioScheduledSourceNode | null> = [
      ...this.engineOscs,
      this.engineIdleLopeOsc,
      this.engineRevLfo,
      this.intakeNoise,
      this.turboOsc1,
      this.turboOsc2,
      this.turboNoise,
      this.gearboxOsc,
      this.nitroNoise,
      this.nitroSubOsc,
      this.tireNoise,
      this.tireHowlOsc,
      this.gravelAmOsc,
      this.kerbOsc,
      this.kerbLfo,
      this.windNoise,
      this.rainNoise,
      this.rewindOsc,
      this.rewindLfo,
      this.rewindNoise,
    ];
    for (const s of stoppables) {
      if (s) {
        try {
          s.stop();
          s.disconnect();
        } catch {
          // Ignore already stopped
        }
      }
    }
    for (const node of this.persistentNodes) {
      try {
        node.disconnect();
      } catch {
        // Ignore already disconnected
      }
    }
    this.persistentNodes = [];
    this.engineOscs = [];
    this.engineHarmGains = [];
    this.rewindActive = false;
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.initialized = false;
  }

  // ============================================================================
  // INTERNAL PERSISTENT GRAPH CONSTRUCTION
  // ============================================================================

  private createSharedBuffers(ctx: AudioContext): void {
    const sr = ctx.sampleRate;
    const len = Math.floor(sr * 2.0);

    // Seamless looping white noise buffer
    const white = ctx.createBuffer(1, len, sr);
    const w = white.getChannelData(0);
    for (let i = 0; i < len; i++) {
      w[i] = Math.random() * 2 - 1;
    }
    this.whiteNoiseBuffer = white;

    // Seamless Paul Kellet pink noise buffer (warm aerodynamic wind, rain, nitrous, intake)
    const pink = ctx.createBuffer(1, len, sr);
    const p = pink.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    for (let i = 0; i < len; i++) {
      const wn = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + wn * 0.0555179;
      b1 = 0.99332 * b1 + wn * 0.0750759;
      b2 = 0.969 * b2 + wn * 0.153852;
      b3 = 0.8665 * b3 + wn * 0.3104856;
      b4 = 0.55 * b4 + wn * 0.5329522;
      b5 = -0.7616 * b5 - wn * 0.016898;
      p[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + wn * 0.5362) * 0.11;
      b6 = wn * 0.115926;
    }
    this.pinkNoiseBuffer = pink;

    // Pre-generate waveshaper curves once so backfires/crashes allocate zero TypedArrays
    this.backfireCurve = makeSoftClipCurve(4.2, 256);
    this.crashCurve = makeSoftClipCurve(3.5, 256);
  }

  private createEngineWaves(ctx: AudioContext): void {
    // Custom PeriodicWaves give each engine an authentic combustion harmonic timbre
    const buildWave = (amps: number[]): PeriodicWave => {
      const real = new Float32Array(amps.length + 1);
      const imag = new Float32Array(amps.length + 1);
      for (let i = 0; i < amps.length; i++) {
        imag[i + 1] = amps[i];
      }
      return ctx.createPeriodicWave(real, imag, { disableNormalization: false });
    };

    // Deep muscular twin-turbo V6 combustion wave
    this.engineWaves.v6_tt = buildWave([1.0, 0.72, 0.56, 0.35, 0.24, 0.18, 0.12, 0.08, 0.05]);
    // Sharp metallic triangular-rotor Wankel pulse wave
    this.engineWaves.rotary_13b = buildWave([1.0, 0.84, 0.72, 0.58, 0.46, 0.38, 0.3, 0.22, 0.16, 0.11]);
    // Symphonic Italian V12 brassy trumpet/choir spectrum
    this.engineWaves.v12_na = buildWave([1.0, 0.65, 0.88, 0.44, 0.36, 0.62, 0.24, 0.18, 0.28, 0.14]);
    // Raw raspy GT3 flat-6 boxer bark spectrum
    this.engineWaves.flat6_na = buildWave([1.0, 0.58, 0.78, 0.52, 0.48, 0.32, 0.28, 0.18, 0.14, 0.09]);
    // Crisp high-revving 4-cylinder ITB intake wave
    this.engineWaves.i4_itb = buildWave([1.0, 0.74, 0.62, 0.48, 0.38, 0.28, 0.22, 0.16, 0.12]);
  }

  private buildMasterChain(ctx: AudioContext): void {
    const engineBus = ctx.createGain();
    const sfxBus = ctx.createGain();
    const radioBus = ctx.createGain();
    const preMasterBus = ctx.createGain();

    // Master glue compressor — keeps engine + tire screech + music + crash cohesive
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -12;
    compressor.knee.value = 14;
    compressor.ratio.value = 4.5;
    compressor.attack.value = 0.004;
    compressor.release.value = 0.14;

    // Soft brickwall limiter — guarantees zero digital clipping
    const softLimiter = ctx.createWaveShaper();
    softLimiter.curve = makeLimiterCurve(1024);
    softLimiter.oversample = '2x';

    const masterGain = ctx.createGain();
    masterGain.gain.value = 0;

    // Resonant stereo under-bridge / tunnel echo send
    const bridgeInputBus = ctx.createGain();
    bridgeInputBus.gain.value = 1.0;

    const bridgeWetGain = ctx.createGain();
    bridgeWetGain.gain.value = 0;
    const bridgeFilter = ctx.createBiquadFilter();
    bridgeFilter.type = 'bandpass';
    bridgeFilter.frequency.value = 1100;
    bridgeFilter.Q.value = 0.75;

    const bridgeDelayL = ctx.createDelay(0.25);
    const bridgeDelayR = ctx.createDelay(0.25);
    bridgeDelayL.delayTime.value = 0.034;
    bridgeDelayR.delayTime.value = 0.049;

    const bridgeFeedback = ctx.createGain();
    bridgeFeedback.gain.value = 0.4;

    const bridgeMerger = ctx.createChannelMerger(2);
    engineBus.connect(bridgeInputBus);
    bridgeInputBus.connect(bridgeFilter);
    bridgeFilter.connect(bridgeDelayL);
    bridgeDelayL.connect(bridgeDelayR);
    bridgeDelayR.connect(bridgeFeedback);
    bridgeFeedback.connect(bridgeFilter);
    bridgeDelayL.connect(bridgeMerger, 0, 0);
    bridgeDelayR.connect(bridgeMerger, 0, 1);
    bridgeMerger.connect(bridgeWetGain);
    bridgeWetGain.connect(preMasterBus);

    // Connect main sub-mix buses
    engineBus.connect(preMasterBus);
    sfxBus.connect(preMasterBus);
    radioBus.connect(preMasterBus);

    preMasterBus.connect(compressor);
    compressor.connect(softLimiter);
    softLimiter.connect(masterGain);
    masterGain.connect(ctx.destination);

    this.engineBus = engineBus;
    this.sfxBus = sfxBus;
    this.radioBus = radioBus;
    this.masterGain = masterGain;
    this.bridgeInputBus = bridgeInputBus;
    this.bridgeWetGain = bridgeWetGain;
    this.persistentNodes.push(
      engineBus,
      sfxBus,
      radioBus,
      preMasterBus,
      compressor,
      softLimiter,
      masterGain,
      bridgeInputBus,
      bridgeFilter,
      bridgeDelayL,
      bridgeDelayR,
      bridgeFeedback,
      bridgeMerger,
      bridgeWetGain
    );
  }

  private buildEngineGraph(ctx: AudioContext): void {
    if (!this.engineBus || !this.pinkNoiseBuffer) return;

    const combustionSum = ctx.createGain();
    combustionSum.gain.value = 0.42;

    // 5 synchronized harmonic oscillators (sub + fundamental + 3 upper harmonics)
    for (let i = 0; i < 5; i++) {
      const osc = ctx.createOscillator();
      if (i === 0) {
        osc.type = 'triangle'; // Clean chest-thump sub-octave
      } else {
        osc.type = 'sawtooth';
      }
      osc.frequency.value = 50 * (i + 1);

      const hGain = ctx.createGain();
      hGain.gain.value = 0.2;

      osc.connect(hGain);
      hGain.connect(combustionSum);
      osc.start();

      this.engineOscs.push(osc);
      this.engineHarmGains.push(hGain);
    }

    // Load-sensitive exhaust waveshaper & resonant exhaust pipe formants
    const loadPreGain = ctx.createGain();
    loadPreGain.gain.value = 1.0;

    const shaper = ctx.createWaveShaper();
    shaper.curve = makeSoftClipCurve(2.2, 1024);
    shaper.oversample = '2x';

    const lowpass = ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.value = 800;
    lowpass.Q.value = 0.9;

    const formant1 = ctx.createBiquadFilter();
    formant1.type = 'peaking';
    formant1.frequency.value = 300;
    formant1.Q.value = 2.0;
    formant1.gain.value = 6.0;

    const formant2 = ctx.createBiquadFilter();
    formant2.type = 'peaking';
    formant2.frequency.value = 1400;
    formant2.Q.value = 2.0;
    formant2.gain.value = 5.0;

    // Idle cam / Rotary brap-brap amplitude modulation gate
    const idleLopeGate = ctx.createGain();
    idleLopeGate.gain.value = 1.0;
    const idleLopeOsc = ctx.createOscillator();
    idleLopeOsc.type = 'sine';
    idleLopeOsc.frequency.value = 11.0;
    const idleLopeDepth = ctx.createGain();
    idleLopeDepth.gain.value = 0.0;
    idleLopeOsc.connect(idleLopeDepth);
    idleLopeDepth.connect(idleLopeGate.gain);
    idleLopeOsc.start();

    // Rev-limiter 16.5 Hz fuel-cut bounce gate
    const revGate = ctx.createGain();
    revGate.gain.value = 1.0;
    const revLfo = ctx.createOscillator();
    revLfo.type = 'square';
    revLfo.frequency.value = 16.5;
    const revSmooth = ctx.createBiquadFilter();
    revSmooth.type = 'lowpass';
    revSmooth.frequency.value = 150;
    const revDepth = ctx.createGain();
    revDepth.gain.value = 0.0;
    revLfo.connect(revSmooth);
    revSmooth.connect(revDepth);
    revDepth.connect(revGate.gain);
    revLfo.start();

    // Engine presence master gate (starts at 0 until telemetry arrives!)
    const activeGain = ctx.createGain();
    activeGain.gain.value = 0.0;

    combustionSum.connect(loadPreGain);
    loadPreGain.connect(shaper);
    shaper.connect(lowpass);
    lowpass.connect(formant1);
    formant1.connect(formant2);
    formant2.connect(idleLopeGate);
    idleLopeGate.connect(revGate);
    revGate.connect(activeGain);
    activeGain.connect(this.engineBus);

    // Intake air induction layer (roars on throttle — iconic on AE86 ITB & GT3 RS!)
    const intakeNoise = ctx.createBufferSource();
    intakeNoise.buffer = this.pinkNoiseBuffer;
    intakeNoise.loop = true;
    const intakeFilter = ctx.createBiquadFilter();
    intakeFilter.type = 'bandpass';
    intakeFilter.frequency.value = 900;
    intakeFilter.Q.value = 1.4;
    const intakeGain = ctx.createGain();
    intakeGain.gain.value = 0.0;
    intakeNoise.connect(intakeFilter);
    intakeFilter.connect(intakeGain);
    intakeGain.connect(revGate);
    intakeNoise.start();

    // Twin-Turbo spool whine layer (2.5 - 6.6 kHz)
    const turboOsc1 = ctx.createOscillator();
    turboOsc1.type = 'sine';
    turboOsc1.frequency.value = 2800;
    const turboOsc2 = ctx.createOscillator();
    turboOsc2.type = 'triangle';
    turboOsc2.frequency.value = 4200;
    const turboOsc2Gain = ctx.createGain();
    turboOsc2Gain.gain.value = 0.25;

    const turboNoise = ctx.createBufferSource();
    turboNoise.buffer = this.pinkNoiseBuffer;
    turboNoise.loop = true;
    const turboNoiseFilter = ctx.createBiquadFilter();
    turboNoiseFilter.type = 'bandpass';
    turboNoiseFilter.frequency.value = 2800;
    turboNoiseFilter.Q.value = 7.5;
    const turboNoiseGain = ctx.createGain();
    turboNoiseGain.gain.value = 0.45;

    const turboGain = ctx.createGain();
    turboGain.gain.value = 0.0;

    turboOsc1.connect(turboGain);
    turboOsc2.connect(turboOsc2Gain);
    turboOsc2Gain.connect(turboGain);
    turboNoise.connect(turboNoiseFilter);
    turboNoiseFilter.connect(turboNoiseGain);
    turboNoiseGain.connect(turboGain);
    turboGain.connect(this.engineBus);

    turboOsc1.start();
    turboOsc2.start();
    turboNoise.start();

    // Straight-cut race transmission whine
    const gearboxOsc = ctx.createOscillator();
    gearboxOsc.type = 'triangle';
    gearboxOsc.frequency.value = 600;
    const gearboxFilter = ctx.createBiquadFilter();
    gearboxFilter.type = 'bandpass';
    gearboxFilter.frequency.value = 600;
    gearboxFilter.Q.value = 6.0;
    const gearboxGain = ctx.createGain();
    gearboxGain.gain.value = 0.0;
    gearboxOsc.connect(gearboxFilter);
    gearboxFilter.connect(gearboxGain);
    gearboxGain.connect(this.engineBus);
    gearboxOsc.start();

    // Nitrous oxide jet turbine roar
    const nitroNoise = ctx.createBufferSource();
    nitroNoise.buffer = this.pinkNoiseBuffer;
    nitroNoise.loop = true;
    const nitroBandpass = ctx.createBiquadFilter();
    nitroBandpass.type = 'bandpass';
    nitroBandpass.frequency.value = 720;
    nitroBandpass.Q.value = 1.2;
    const nitroHighpass = ctx.createBiquadFilter();
    nitroHighpass.type = 'highpass';
    nitroHighpass.frequency.value = 2600;
    const nitroHighGain = ctx.createGain();
    nitroHighGain.gain.value = 0.38;

    const nitroSubOsc = ctx.createOscillator();
    nitroSubOsc.type = 'sine';
    nitroSubOsc.frequency.value = 62;
    const nitroSubGain = ctx.createGain();
    nitroSubGain.gain.value = 0.42;

    const nitroGain = ctx.createGain();
    nitroGain.gain.value = 0.0;

    nitroNoise.connect(nitroBandpass);
    nitroBandpass.connect(nitroGain);
    nitroNoise.connect(nitroHighpass);
    nitroHighpass.connect(nitroHighGain);
    nitroHighGain.connect(nitroGain);
    nitroSubOsc.connect(nitroSubGain);
    nitroSubGain.connect(nitroGain);
    nitroGain.connect(this.engineBus);

    nitroNoise.start();
    nitroSubOsc.start();

    this.engineActiveGain = activeGain;
    this.engineLoadPreGain = loadPreGain;
    this.engineLowpass = lowpass;
    this.engineFormant1 = formant1;
    this.engineFormant2 = formant2;
    this.engineIdleLopeGate = idleLopeGate;
    this.engineIdleLopeOsc = idleLopeOsc;
    this.engineIdleLopeDepth = idleLopeDepth;
    this.engineRevGate = revGate;
    this.engineRevLfo = revLfo;
    this.engineRevDepth = revDepth;
    this.intakeNoise = intakeNoise;
    this.intakeFilter = intakeFilter;
    this.intakeGain = intakeGain;
    this.turboOsc1 = turboOsc1;
    this.turboOsc2 = turboOsc2;
    this.turboNoise = turboNoise;
    this.turboNoiseFilter = turboNoiseFilter;
    this.turboGain = turboGain;
    this.gearboxOsc = gearboxOsc;
    this.gearboxFilter = gearboxFilter;
    this.gearboxGain = gearboxGain;
    this.nitroNoise = nitroNoise;
    this.nitroBandpass = nitroBandpass;
    this.nitroSubOsc = nitroSubOsc;
    this.nitroGain = nitroGain;
    this.persistentNodes.push(
      combustionSum,
      loadPreGain,
      shaper,
      lowpass,
      formant1,
      formant2,
      idleLopeGate,
      idleLopeDepth,
      revGate,
      revSmooth,
      revDepth,
      activeGain,
      intakeFilter,
      intakeGain,
      turboOsc2Gain,
      turboNoiseFilter,
      turboNoiseGain,
      turboGain,
      gearboxFilter,
      gearboxGain,
      nitroBandpass,
      nitroHighpass,
      nitroHighGain,
      nitroSubGain,
      nitroGain
    );
  }

  private buildSurfaceAndAtmosphereGraph(ctx: AudioContext): void {
    if (!this.sfxBus || !this.whiteNoiseBuffer || !this.pinkNoiseBuffer) return;

    // Shared looped white noise source feeding tire screech, wet spray & gravel
    const tireNoise = ctx.createBufferSource();
    tireNoise.buffer = this.whiteNoiseBuffer;
    tireNoise.loop = true;

    // 1. Dual detuned resonant tire screech + rubber howl oscillator
    const tireScreechF1 = ctx.createBiquadFilter();
    tireScreechF1.type = 'bandpass';
    tireScreechF1.frequency.value = 1020;
    tireScreechF1.Q.value = 10.5;

    const tireScreechF2 = ctx.createBiquadFilter();
    tireScreechF2.type = 'bandpass';
    tireScreechF2.frequency.value = 1580;
    tireScreechF2.Q.value = 13.5;

    const tireHowlOsc = ctx.createOscillator();
    tireHowlOsc.type = 'triangle';
    tireHowlOsc.frequency.value = 980;
    const tireHowlMix = ctx.createGain();
    tireHowlMix.gain.value = 0.09;

    const tireScreechGain = ctx.createGain();
    tireScreechGain.gain.value = 0.0;

    tireNoise.connect(tireScreechF1);
    tireNoise.connect(tireScreechF2);
    tireScreechF1.connect(tireScreechGain);
    tireScreechF2.connect(tireScreechGain);
    tireHowlOsc.connect(tireHowlMix);
    tireHowlMix.connect(tireScreechGain);
    tireScreechGain.connect(this.sfxBus);
    if (this.bridgeInputBus) {
      tireScreechGain.connect(this.bridgeInputBus);
    }

    // 2. Wet tire hiss & water spray
    const wetSprayFilter = ctx.createBiquadFilter();
    wetSprayFilter.type = 'bandpass';
    wetSprayFilter.frequency.value = 2600;
    wetSprayFilter.Q.value = 0.85;
    const wetSprayGain = ctx.createGain();
    wetSprayGain.gain.value = 0.0;
    tireNoise.connect(wetSprayFilter);
    wetSprayFilter.connect(wetSprayGain);
    wetSprayGain.connect(this.sfxBus);

    // 3. Gravel / dirt / grass granular crunch
    const gravelFilter = ctx.createBiquadFilter();
    gravelFilter.type = 'bandpass';
    gravelFilter.frequency.value = 520;
    gravelFilter.Q.value = 1.1;
    const gravelGain = ctx.createGain();
    gravelGain.gain.value = 0.0;

    const gravelAmOsc = ctx.createOscillator();
    gravelAmOsc.type = 'triangle';
    gravelAmOsc.frequency.value = 28;
    const gravelAmDepth = ctx.createGain();
    gravelAmDepth.gain.value = 0.0;
    gravelAmOsc.connect(gravelAmDepth);
    gravelAmDepth.connect(gravelGain.gain);

    tireNoise.connect(gravelFilter);
    gravelFilter.connect(gravelGain);
    gravelGain.connect(this.sfxBus);

    tireNoise.start();
    tireHowlOsc.start();
    gravelAmOsc.start();

    // 4. Rumble-strip Kerb rhythmic thud
    const kerbOsc = ctx.createOscillator();
    kerbOsc.type = 'sawtooth';
    kerbOsc.frequency.value = 88;
    const kerbFilter = ctx.createBiquadFilter();
    kerbFilter.type = 'lowpass';
    kerbFilter.frequency.value = 185;
    const kerbGate = ctx.createGain();
    kerbGate.gain.value = 0.55;

    const kerbLfo = ctx.createOscillator();
    kerbLfo.type = 'square';
    kerbLfo.frequency.value = 24;
    const kerbLfoDepth = ctx.createGain();
    kerbLfoDepth.gain.value = 0.45;
    kerbLfo.connect(kerbLfoDepth);
    kerbLfoDepth.connect(kerbGate.gain);

    const kerbMasterGain = ctx.createGain();
    kerbMasterGain.gain.value = 0.0;

    kerbOsc.connect(kerbFilter);
    kerbFilter.connect(kerbGate);
    kerbGate.connect(kerbMasterGain);
    kerbMasterGain.connect(this.sfxBus);

    kerbOsc.start();
    kerbLfo.start();

    // 5. Aerodynamic Wind Rush (dual-band pink noise)
    const windNoise = ctx.createBufferSource();
    windNoise.buffer = this.pinkNoiseBuffer;
    windNoise.loop = true;

    const windLowFilter = ctx.createBiquadFilter();
    windLowFilter.type = 'bandpass';
    windLowFilter.frequency.value = 340;
    windLowFilter.Q.value = 0.7;

    const windHighFilter = ctx.createBiquadFilter();
    windHighFilter.type = 'bandpass';
    windHighFilter.frequency.value = 1650;
    windHighFilter.Q.value = 1.4;
    const windHighMix = ctx.createGain();
    windHighMix.gain.value = 0.35;

    const windGain = ctx.createGain();
    windGain.gain.value = 0.0;

    windNoise.connect(windLowFilter);
    windLowFilter.connect(windGain);
    windNoise.connect(windHighFilter);
    windHighFilter.connect(windHighMix);
    windHighMix.connect(windGain);
    windGain.connect(this.sfxBus);
    windNoise.start();

    // 6. Wet Rain Ambiance
    const rainNoise = ctx.createBufferSource();
    rainNoise.buffer = this.pinkNoiseBuffer;
    rainNoise.loop = true;
    const rainFilter = ctx.createBiquadFilter();
    rainFilter.type = 'bandpass';
    rainFilter.frequency.value = 2800;
    rainFilter.Q.value = 0.55;
    const rainGain = ctx.createGain();
    rainGain.gain.value = 0.0;
    rainNoise.connect(rainFilter);
    rainFilter.connect(rainGain);
    rainGain.connect(this.sfxBus);
    rainNoise.start();

    this.tireNoise = tireNoise;
    this.tireScreechF1 = tireScreechF1;
    this.tireScreechF2 = tireScreechF2;
    this.tireHowlOsc = tireHowlOsc;
    this.tireScreechGain = tireScreechGain;
    this.wetSprayFilter = wetSprayFilter;
    this.wetSprayGain = wetSprayGain;
    this.gravelFilter = gravelFilter;
    this.gravelGain = gravelGain;
    this.gravelAmOsc = gravelAmOsc;
    this.gravelAmDepth = gravelAmDepth;
    this.kerbOsc = kerbOsc;
    this.kerbGate = kerbGate;
    this.kerbLfo = kerbLfo;
    this.kerbLfoDepth = kerbLfoDepth;
    this.kerbMasterGain = kerbMasterGain;
    this.windNoise = windNoise;
    this.windLowFilter = windLowFilter;
    this.windHighFilter = windHighFilter;
    this.windGain = windGain;
    this.rainNoise = rainNoise;
    this.rainGain = rainGain;
    this.persistentNodes.push(
      tireScreechF1,
      tireScreechF2,
      tireHowlMix,
      tireScreechGain,
      wetSprayFilter,
      wetSprayGain,
      gravelFilter,
      gravelGain,
      gravelAmDepth,
      kerbFilter,
      kerbGate,
      kerbLfoDepth,
      kerbMasterGain,
      windLowFilter,
      windHighFilter,
      windHighMix,
      windGain,
      rainFilter,
      rainGain
    );
  }

  private buildRewindGraph(ctx: AudioContext): void {
    if (!this.sfxBus || !this.whiteNoiseBuffer) return;

    const rewindOsc = ctx.createOscillator();
    rewindOsc.type = 'sawtooth';
    rewindOsc.frequency.value = 520;

    // Tape warble & reverse chop LFO
    const rewindLfo = ctx.createOscillator();
    rewindLfo.type = 'sine';
    rewindLfo.frequency.value = 8.5;
    const lfoPitchDepth = ctx.createGain();
    lfoPitchDepth.gain.value = 185;
    rewindLfo.connect(lfoPitchDepth);
    lfoPitchDepth.connect(rewindOsc.frequency);

    const rewindNoise = ctx.createBufferSource();
    rewindNoise.buffer = this.whiteNoiseBuffer;
    rewindNoise.loop = true;
    const noiseMix = ctx.createGain();
    noiseMix.gain.value = 0.28;

    const rewindFilter = ctx.createBiquadFilter();
    rewindFilter.type = 'bandpass';
    rewindFilter.frequency.value = 1400;
    rewindFilter.Q.value = 2.6;

    const rewindGain = ctx.createGain();
    rewindGain.gain.value = 0.0;

    rewindOsc.connect(rewindFilter);
    rewindNoise.connect(noiseMix);
    noiseMix.connect(rewindFilter);
    rewindFilter.connect(rewindGain);
    rewindGain.connect(this.sfxBus);

    rewindOsc.start();
    rewindLfo.start();
    rewindNoise.start();

    this.rewindOsc = rewindOsc;
    this.rewindLfo = rewindLfo;
    this.rewindNoise = rewindNoise;
    this.rewindFilter = rewindFilter;
    this.rewindGain = rewindGain;
    this.persistentNodes.push(lfoPitchDepth, noiseMix, rewindFilter, rewindGain);
  }

  private applyEngineProfile(type: EngineType, immediate: boolean): void {
    this.activeEngineType = type;
    const ctx = this.ctx;
    if (!ctx) return;

    const profile = ENGINE_PROFILES[type];
    const wave = this.engineWaves[type];
    const now = ctx.currentTime;

    // Assign bespoke combustion PeriodicWave to harmonic oscillators 1..4 (keeping sub clean triangle)
    if (wave) {
      for (let i = 1; i < this.engineOscs.length; i++) {
        this.engineOscs[i].setPeriodicWave(wave);
      }
    }

    if (this.engineFormant1) {
      if (immediate) {
        this.engineFormant1.frequency.setValueAtTime(profile.formant1Hz, now);
        this.engineFormant1.Q.setValueAtTime(profile.formant1Q, now);
        this.engineFormant1.gain.setValueAtTime(profile.formant1Gain, now);
      } else {
        this.engineFormant1.frequency.setTargetAtTime(profile.formant1Hz, now, 0.05);
        this.engineFormant1.Q.setTargetAtTime(profile.formant1Q, now, 0.05);
        this.engineFormant1.gain.setTargetAtTime(profile.formant1Gain, now, 0.05);
      }
    }
    if (this.engineFormant2) {
      if (immediate) {
        this.engineFormant2.frequency.setValueAtTime(profile.formant2Hz, now);
        this.engineFormant2.Q.setValueAtTime(profile.formant2Q, now);
        this.engineFormant2.gain.setValueAtTime(profile.formant2Gain, now);
      } else {
        this.engineFormant2.frequency.setTargetAtTime(profile.formant2Hz, now, 0.05);
        this.engineFormant2.Q.setTargetAtTime(profile.formant2Q, now, 0.05);
        this.engineFormant2.gain.setTargetAtTime(profile.formant2Gain, now, 0.05);
      }
    }
  }
}
