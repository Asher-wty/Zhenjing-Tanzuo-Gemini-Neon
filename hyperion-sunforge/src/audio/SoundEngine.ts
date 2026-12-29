import type { SimulationState } from '../types';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function getAudioContextCtor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  return win.AudioContext ?? win.webkitAudioContext ?? null;
}

/**
 * Generates a lush 3.8-second stereo algorithmic cathedral impulse response
 * with 18ms pre-delay, warm basalt early reflections, and progressively low-passed tail.
 */
function createCathedralImpulse(ctx: AudioContext, durationSec = 3.8): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.floor(sampleRate * durationSec);
  const buffer = ctx.createBuffer(2, length, sampleRate);
  const preDelaySamples = Math.floor(sampleRate * 0.018);

  const earlyTapTimesMs = [21, 33, 47, 64, 83, 107];
  const earlyTapGains = [0.34, 0.28, 0.24, 0.19, 0.15, 0.11];

  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    let lpState = 0;

    // Seeded pseudo-random noise per channel for rich stereo decorrelation
    let seed = ch === 0 ? 1948273 : 8472917;
    const nextRand = (): number => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return (seed / 0xffffffff) * 2 - 1;
    };

    for (let i = preDelaySamples; i < length; i++) {
      const t = (i - preDelaySamples) / (length - preDelaySamples);
      // Warm progressive damping: highs fade faster than deep lows
      const decay = Math.pow(1 - t, 2.6) * Math.exp(-t * 2.1);
      const raw = nextRand();
      const smoothing = clamp(0.18 + t * 0.72, 0.18, 0.92);
      lpState = lpState * smoothing + raw * (1 - smoothing);
      data[i] = lpState * decay * 0.52;
    }

    // Add distinct architectural early reflections
    for (let k = 0; k < earlyTapTimesMs.length; k++) {
      const offsetMs = earlyTapTimesMs[k] + (ch === 1 ? (k % 2 === 0 ? 4 : -3) : 0);
      const idx = Math.floor((offsetMs / 1000) * sampleRate);
      if (idx >= 0 && idx < length) {
        data[idx] += earlyTapGains[k] * (k % 2 === 0 ? 1 : -1) * 0.35;
      }
    }
  }

  return buffer;
}

/**
 * Generates a seamless looping stereo pink/brown atmospheric wind noise buffer.
 */
function createPinkWindBuffer(ctx: AudioContext, durationSec = 4.5): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.floor(sampleRate * durationSec);
  const buffer = ctx.createBuffer(2, length, sampleRate);

  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    let brown = 0;

    let seed = ch === 0 ? 31415926 : 27182818;
    const nextRand = (): number => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return (seed / 0xffffffff) * 2 - 1;
    };

    for (let i = 0; i < length; i++) {
      const white = nextRand();
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      const pink = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.08;
      b6 = white * 0.115926;

      brown = brown * 0.96 + pink * 0.04;
      data[i] = clamp(pink * 0.65 + brown * 1.85, -1, 1);
    }

    // Seamless circular crossfade over the last 0.25s to eliminate any loop seam click
    const fadeLen = Math.min(Math.floor(sampleRate * 0.25), Math.floor(length / 4));
    for (let i = 0; i < fadeLen; i++) {
      const alpha = i / fadeLen;
      const tailIdx = length - fadeLen + i;
      data[tailIdx] = data[tailIdx] * (1 - alpha) + data[i] * alpha;
    }
  }

  return buffer;
}

/**
 * Generates a smooth warm analog brass soft-clipping transfer curve.
 */
function createWarmSaturationCurve(drive = 2.6): Float32Array<ArrayBuffer> {
  const samples = 1024;
  const buffer = new ArrayBuffer(samples * 4);
  const curve = new Float32Array(buffer);
  const norm = Math.tanh(drive);
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / (samples - 1) - 1;
    curve[i] = Math.tanh(x * drive) / norm;
  }
  return curve;
}

const CHIME_FREQS = [587.33, 659.25, 880.0, 987.77, 1174.66]; // D5, E5, A5, B5, D6

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private initialized = false;
  private disposed = false;
  private muted = true;
  private masterVolume = 0.82;

  // Master & FX buses
  private masterGain: GainNode | null = null;
  private ambientDuckGain: GainNode | null = null;
  private dryBus: GainNode | null = null;
  private reverbSend: GainNode | null = null;
  private reverbNode: ConvolverNode | null = null;
  private reverbWetGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private analyser: AnalyserNode | null = null;
  private analyserData: Uint8Array<ArrayBuffer> | null = null;
  private saturationCurve: Float32Array<ArrayBuffer> | null = null;

  // Layer 1: Sub-Bass & Brass Drone
  private droneFilter: BiquadFilterNode | null = null;
  private droneGain: GainNode | null = null;
  private droneSubGain: GainNode | null = null;

  // Layer 2: Celestial Shimmer Choir Pad
  private choirFilter: BiquadFilterNode | null = null;
  private choirGain: GainNode | null = null;

  // Layer 3: Stratosphere Wind
  private windFilterL: BiquadFilterNode | null = null;
  private windFilterR: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;

  // Layer 4: Mechanical Astrolabe Hum
  private humGain: GainNode | null = null;
  private humLfo: OscillatorNode | null = null;
  private humFilter: BiquadFilterNode | null = null;

  // Layer 5: Vacuum Implosion Tension Riser
  private tensionOsc: OscillatorNode | null = null;
  private tensionGain: GainNode | null = null;

  // Tracked continuous sources for clean teardown
  private readonly continuousSources: AudioScheduledSourceNode[] = [];

  // Visual telemetry energy & state helpers
  private smoothedEnergy = 0;
  private transientEnergyBoost = 0;
  private chimeCursor = 0;
  private lastEnergySampleTime = 0;

  public init(): void {
    if (this.disposed) return;

    if (!this.initialized) {
      const AudioCtx = getAudioContextCtor();
      if (!AudioCtx) {
        return;
      }

      try {
        this.ctx = new AudioCtx();
      } catch {
        this.ctx = null;
        return;
      }

      this.buildAudioGraph(this.ctx);
      this.initialized = true;
      this.muted = false;
      this.applyMasterGain(0.65);
    }

    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {
        // Safely ignore autoplay rejections until next user gesture
      });
    }
  }

  public setMuted(muted: boolean): void {
    if (this.disposed) return;

    if (!muted && !this.initialized) {
      this.init();
    }

    this.muted = muted;

    if (!muted && this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }

    this.applyMasterGain(muted ? 0.14 : 0.28);
  }

  public isMuted(): boolean {
    if (!this.initialized || !this.ctx) return true;
    return this.muted;
  }

  public setMasterVolume(volume: number): void {
    this.masterVolume = clamp(volume, 0, 1);
    this.applyMasterGain(0.12);
  }

  public update(state: SimulationState): void {
    if (!this.initialized || !this.ctx || this.disposed) return;
    if (this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime;
    const smoothTau = 0.18;

    const solar = clamp(state.solarPower, 0, 1.5);
    const solarNorm = clamp(solar / 1.25, 0, 1);
    const align = clamp(state.ringAlignment, 0, 1);
    const storm = clamp(state.cloudStorm, 0, 1);
    const implosion = clamp(state.implosion, 0, 1);
    const pulse = clamp(state.pulseWave, 0, 1);
    const timeScale = clamp(state.manualOverrides.timeScale ?? state.timeScale, 0.1, 2.5);

    // Mood-aware harmonic tinting
    const moodBrightness =
      state.mood === 'dawn'
        ? 1.18
        : state.mood === 'eclipse'
          ? 0.78
          : state.mood === 'nebula'
            ? 0.92
            : 1.0;

    // Implosion vacuum suck-out ducks ambient beds dramatically right before Ignition
    const vacuumAtten = 1 - implosion * 0.62;

    // 1. Sub-Bass & Hans-Zimmer Brass Drone
    if (this.droneFilter && this.droneGain && this.droneSubGain) {
      const baseCutoff = (110 + Math.pow(solarNorm, 1.55) * 1180 + pulse * 520) * moodBrightness;
      const targetCutoff = clamp(baseCutoff * (1 - implosion * 0.55), 85, 2400);
      this.droneFilter.frequency.setTargetAtTime(targetCutoff, now, smoothTau);
      this.droneFilter.Q.setTargetAtTime(1.8 + solarNorm * 1.4 + pulse * 1.5, now, smoothTau);

      const brassGain = (0.14 + solarNorm * 0.24 + pulse * 0.14) * vacuumAtten;
      this.droneGain.gain.setTargetAtTime(brassGain, now, smoothTau);

      const subGain = (0.24 + solarNorm * 0.14) * (1 - implosion * 0.35);
      this.droneSubGain.gain.setTargetAtTime(subGain, now, smoothTau);
    }

    // 2. Celestial Shimmer Choir Pad (swells with ringAlignment & solarPower)
    if (this.choirFilter && this.choirGain) {
      const choirPresence = clamp(align * 0.65 + solarNorm * 0.45, 0, 1.15);
      const targetChoirGain = (0.025 + Math.pow(choirPresence, 1.35) * 0.18) * vacuumAtten;
      const targetChoirFreq = clamp((620 + choirPresence * 1350) * moodBrightness, 450, 2600);
      this.choirGain.gain.setTargetAtTime(targetChoirGain, now, 0.25);
      this.choirFilter.frequency.setTargetAtTime(targetChoirFreq, now, 0.25);
    }

    // 3. Stratosphere Wind (modulated by cloudStorm)
    if (this.windGain && this.windFilterL && this.windFilterR) {
      const targetWindGain = (0.04 + storm * 0.16) * (1 - implosion * 0.72);
      this.windGain.gain.setTargetAtTime(targetWindGain, now, 0.22);
      this.windFilterL.frequency.setTargetAtTime(210 + storm * 340, now, 0.35);
      this.windFilterR.frequency.setTargetAtTime(340 + storm * 480, now, 0.35);
    }

    // 4. Mechanical Astrolabe Hum (modulated by ring motion & alignment)
    if (this.humGain && this.humLfo && this.humFilter) {
      const targetHumGain = (0.025 + align * 0.085) * vacuumAtten;
      const targetRate = (0.45 + align * 1.95) * timeScale;
      this.humGain.gain.setTargetAtTime(targetHumGain, now, 0.2);
      this.humLfo.frequency.setTargetAtTime(targetRate, now, 0.2);
      this.humFilter.frequency.setTargetAtTime(160 + align * 320, now, 0.22);
    }

    // 5. Vacuum Implosion Tension Riser (audible during 40.0s - 42.2s collapse!)
    if (this.tensionOsc && this.tensionGain) {
      const tensionLevel = implosion > 0.02 ? Math.pow(implosion, 1.4) * 0.14 : 0.0001;
      const tensionPitch = 73.42 * (1 + implosion * 2.15);
      this.tensionGain.gain.setTargetAtTime(tensionLevel, now, 0.06);
      this.tensionOsc.frequency.setTargetAtTime(tensionPitch, now, 0.06);
    }

    // Keep energy telemetry smoothly refreshed
    this.transientEnergyBoost *= Math.exp(-0.06);
  }

  /**
   * Unforgettable seismic Ignition climax:
   * 0.24s vacuum duck + sub pull-in -> colossal layered BRAAAM + 34Hz boom + solar crackle + cathedral tail.
   */
  public triggerIgnitionDrop(): void {
    if (this.disposed) return;

    if (!this.initialized || !this.ctx || this.muted) {
      return;
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const dropTime = now + 0.24;

    this.transientEnergyBoost = 1.0;

    // A. Brief 0.24s ambient bus ducking for maximum theatrical impact
    if (this.ambientDuckGain) {
      const g = this.ambientDuckGain.gain;
      g.cancelScheduledValues(now);
      g.setValueAtTime(Math.max(g.value, 0.15), now);
      g.exponentialRampToValueAtTime(0.22, now + 0.18);
      g.setValueAtTime(0.22, dropTime);
      g.exponentialRampToValueAtTime(1.0, dropTime + 2.4);
    }

    // B. 0.24s Vacuum Inhale Whoosh (reverse-feeling bandpass noise sweep + sub pull)
    const inhaleNoise = ctx.createBufferSource();
    inhaleNoise.buffer = this.createOneShotNoiseBuffer(ctx, 0.32);
    const inhaleFilter = ctx.createBiquadFilter();
    inhaleFilter.type = 'bandpass';
    inhaleFilter.Q.value = 3.2;
    inhaleFilter.frequency.setValueAtTime(180, now);
    inhaleFilter.frequency.exponentialRampToValueAtTime(1900, dropTime);

    const inhaleGain = ctx.createGain();
    inhaleGain.gain.setValueAtTime(0.001, now);
    inhaleGain.gain.exponentialRampToValueAtTime(0.32, dropTime - 0.02);
    inhaleGain.gain.exponentialRampToValueAtTime(0.0001, dropTime + 0.06);

    inhaleNoise.connect(inhaleFilter);
    inhaleFilter.connect(inhaleGain);
    if (this.dryBus) inhaleGain.connect(this.dryBus);
    if (this.reverbSend) inhaleGain.connect(this.reverbSend);
    inhaleNoise.start(now);
    inhaleNoise.stop(dropTime + 0.08);
    inhaleNoise.onended = () => {
      inhaleNoise.disconnect();
      inhaleFilter.disconnect();
      inhaleGain.disconnect();
    };

    // C. SEISMIC 34Hz SUB-BASS BOOM (chest-shaking pitch drop!)
    const boomOsc = ctx.createOscillator();
    boomOsc.type = 'sine';
    boomOsc.frequency.setValueAtTime(92, dropTime);
    boomOsc.frequency.exponentialRampToValueAtTime(34.5, dropTime + 0.22);
    boomOsc.frequency.exponentialRampToValueAtTime(27.5, dropTime + 3.2);

    const boomSubTri = ctx.createOscillator();
    boomSubTri.type = 'triangle';
    boomSubTri.frequency.setValueAtTime(73.42, dropTime);
    boomSubTri.frequency.exponentialRampToValueAtTime(36.71, dropTime + 0.35);

    const boomGain = ctx.createGain();
    boomGain.gain.setValueAtTime(0.0001, now);
    boomGain.gain.setValueAtTime(0.0001, dropTime - 0.005);
    boomGain.gain.linearRampToValueAtTime(0.72, dropTime + 0.015);
    boomGain.gain.exponentialRampToValueAtTime(0.28, dropTime + 1.1);
    boomGain.gain.exponentialRampToValueAtTime(0.0001, dropTime + 3.8);

    boomOsc.connect(boomGain);
    boomSubTri.connect(boomGain);
    if (this.dryBus) boomGain.connect(this.dryBus);

    boomOsc.start(dropTime);
    boomSubTri.start(dropTime);
    boomOsc.stop(dropTime + 3.9);
    boomSubTri.stop(dropTime + 3.9);
    boomOsc.onended = () => {
      boomOsc.disconnect();
      boomSubTri.disconnect();
      boomGain.disconnect();
    };

    // D. MASSIVE HANS-ZIMMER BRAAAM BRASS CHORD (D1 + D2 + A2 + D3 + F3 detuned unison)
    const braaamFilter = ctx.createBiquadFilter();
    braaamFilter.type = 'lowpass';
    braaamFilter.Q.value = 3.0;
    braaamFilter.frequency.setValueAtTime(2800, dropTime);
    braaamFilter.frequency.exponentialRampToValueAtTime(950, dropTime + 0.75);
    braaamFilter.frequency.exponentialRampToValueAtTime(210, dropTime + 3.8);

    const braaamShaper = ctx.createWaveShaper();
    braaamShaper.curve = this.saturationCurve ?? createWarmSaturationCurve(3.4);
    braaamShaper.oversample = '2x';

    const braaamGain = ctx.createGain();
    braaamGain.gain.setValueAtTime(0.0001, now);
    braaamGain.gain.setValueAtTime(0.0001, dropTime - 0.005);
    braaamGain.gain.linearRampToValueAtTime(0.46, dropTime + 0.045);
    braaamGain.gain.exponentialRampToValueAtTime(0.22, dropTime + 1.4);
    braaamGain.gain.exponentialRampToValueAtTime(0.0001, dropTime + 4.1);

    const braaamReverbTap = ctx.createGain();
    braaamReverbTap.gain.value = 0.78;

    braaamShaper.connect(braaamFilter);
    braaamFilter.connect(braaamGain);
    if (this.dryBus) braaamGain.connect(this.dryBus);
    if (this.reverbSend) {
      braaamGain.connect(braaamReverbTap);
      braaamReverbTap.connect(this.reverbSend);
    }

    const brassChordSpecs: Array<{ freq: number; detune: number; type: OscillatorType }> = [
      { freq: 36.71, detune: -6, type: 'sawtooth' },
      { freq: 36.71, detune: 7, type: 'sawtooth' },
      { freq: 73.42, detune: -9, type: 'sawtooth' },
      { freq: 73.42, detune: 9, type: 'sawtooth' },
      { freq: 110.0, detune: -5, type: 'sawtooth' },
      { freq: 146.83, detune: 6, type: 'sawtooth' },
      { freq: 174.61, detune: -4, type: 'triangle' },
    ];

    const brassOscs: OscillatorNode[] = [];
    for (const spec of brassChordSpecs) {
      const osc = ctx.createOscillator();
      osc.type = spec.type;
      osc.frequency.setValueAtTime(spec.freq * 1.03, dropTime);
      osc.frequency.exponentialRampToValueAtTime(spec.freq, dropTime + 0.16);
      osc.detune.value = spec.detune;
      osc.connect(braaamShaper);
      osc.start(dropTime);
      osc.stop(dropTime + 4.2);
      brassOscs.push(osc);
    }

    brassOscs[0].onended = () => {
      for (const osc of brassOscs) osc.disconnect();
      braaamShaper.disconnect();
      braaamFilter.disconnect();
      braaamGain.disconnect();
      braaamReverbTap.disconnect();
    };

    // E. SPARKLING SOLAR CRACKLE / PLASMA CORONA BURST
    const sparkNoise = ctx.createBufferSource();
    sparkNoise.buffer = this.createOneShotNoiseBuffer(ctx, 1.3);
    const sparkFilter = ctx.createBiquadFilter();
    sparkFilter.type = 'highpass';
    sparkFilter.frequency.setValueAtTime(2400, dropTime);
    sparkFilter.frequency.exponentialRampToValueAtTime(5800, dropTime + 1.1);

    const sparkGain = ctx.createGain();
    sparkGain.gain.setValueAtTime(0.0001, dropTime);
    sparkGain.gain.linearRampToValueAtTime(0.24, dropTime + 0.012);
    sparkGain.gain.exponentialRampToValueAtTime(0.0001, dropTime + 1.15);

    sparkNoise.connect(sparkFilter);
    sparkFilter.connect(sparkGain);
    if (this.dryBus) sparkGain.connect(this.dryBus);
    if (this.reverbSend) sparkGain.connect(this.reverbSend);
    sparkNoise.start(dropTime);
    sparkNoise.stop(dropTime + 1.25);
    sparkNoise.onended = () => {
      sparkNoise.disconnect();
      sparkFilter.disconnect();
      sparkGain.disconnect();
    };

    // F. Radiant High Harmonic Shimmer Accent (D5 + A5 + E6 celestial cathedral flash)
    const shimmerFreqs = [587.33, 880.0, 1318.51];
    for (const f of shimmerFreqs) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, dropTime);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, dropTime);
      g.gain.linearRampToValueAtTime(0.055, dropTime + 0.06);
      g.gain.exponentialRampToValueAtTime(0.0001, dropTime + 3.0);

      osc.connect(g);
      if (this.reverbSend) g.connect(this.reverbSend);
      osc.start(dropTime);
      osc.stop(dropTime + 3.1);
      osc.onended = () => {
        osc.disconnect();
        g.disconnect();
      };
    }
  }

  /**
   * Subtle horological crystalline metallic ping for UI & canvas resonance interactions.
   */
  public triggerResonanceChime(): void {
    if (this.disposed || !this.initialized || !this.ctx || this.muted) return;

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const rootFreq = CHIME_FREQS[this.chimeCursor % CHIME_FREQS.length];
    this.chimeCursor += 1;

    this.transientEnergyBoost = Math.max(this.transientEnergyBoost, 0.38);

    const partials = [
      { ratio: 1.0, amp: 0.085, decay: 1.35 },
      { ratio: 2.0, amp: 0.042, decay: 0.95 },
      { ratio: 3.01, amp: 0.022, decay: 0.65 },
      { ratio: 4.24, amp: 0.012, decay: 0.42 },
    ];

    const outGain = ctx.createGain();
    outGain.gain.setValueAtTime(1.0, now);
    if (this.dryBus) outGain.connect(this.dryBus);
    if (this.reverbSend) outGain.connect(this.reverbSend);

    let longestOsc: OscillatorNode | null = null;
    const allNodes: AudioNode[] = [outGain];

    for (const p of partials) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(rootFreq * p.ratio, now);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(p.amp, now + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, now + p.decay);

      osc.connect(g);
      g.connect(outGain);
      osc.start(now);
      osc.stop(now + p.decay + 0.05);

      allNodes.push(osc, g);
      if (!longestOsc) longestOsc = osc;
    }

    if (longestOsc) {
      longestOsc.onended = () => {
        for (const n of allNodes) {
          n.disconnect();
        }
      };
    }
  }

  /**
   * Returns a normalized 0..1 live audio energy level for HUD waveform animation.
   */
  public getEnergyLevel(): number {
    if (!this.initialized || !this.ctx || this.muted || this.ctx.state !== 'running') {
      this.smoothedEnergy *= 0.85;
      return this.smoothedEnergy < 0.005 ? 0 : this.smoothedEnergy;
    }

    let rms = 0;
    if (this.analyser && this.analyserData) {
      this.analyser.getByteTimeDomainData(this.analyserData);
      let sumSq = 0;
      for (let i = 0; i < this.analyserData.length; i++) {
        const centered = (this.analyserData[i] - 128) / 128;
        sumSq += centered * centered;
      }
      rms = Math.sqrt(sumSq / this.analyserData.length);
    }

    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const dtSec = this.lastEnergySampleTime
      ? clamp((nowMs - this.lastEnergySampleTime) / 1000, 0.001, 0.1)
      : 0.016;
    this.lastEnergySampleTime = nowMs;
    this.transientEnergyBoost *= Math.exp(-dtSec * 2.2);

    const target = clamp(rms * 4.2 + this.transientEnergyBoost * 0.55, 0.05, 1.0);
    const blend = 1 - Math.exp(-dtSec * 12);
    this.smoothedEnergy += (target - this.smoothedEnergy) * blend;
    return clamp(this.smoothedEnergy, 0, 1);
  }

  private buildAudioGraph(ctx: AudioContext): void {
    this.saturationCurve = createWarmSaturationCurve(2.5);

    // Master Limiter / Dynamics Compressor (prevents digital clipping on Ignition drop)
    this.compressor = ctx.createDynamicsCompressor();
    this.compressor.threshold.value = -10;
    this.compressor.knee.value = 14;
    this.compressor.ratio.value = 6;
    this.compressor.attack.value = 0.004;
    this.compressor.release.value = 0.22;

    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = 0.0001;

    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 256;
    this.analyser.smoothingTimeConstant = 0.72;
    this.analyserData = new Uint8Array(new ArrayBuffer(this.analyser.fftSize));

    this.dryBus = ctx.createGain();
    this.dryBus.gain.value = 0.88;

    this.reverbSend = ctx.createGain();
    this.reverbSend.gain.value = 0.65;

    this.reverbNode = ctx.createConvolver();
    this.reverbNode.buffer = createCathedralImpulse(ctx, 3.8);

    this.reverbWetGain = ctx.createGain();
    this.reverbWetGain.gain.value = 0.58;

    this.ambientDuckGain = ctx.createGain();
    this.ambientDuckGain.gain.value = 1.0;

    // Master routing
    this.dryBus.connect(this.compressor);
    this.reverbSend.connect(this.reverbNode);
    this.reverbNode.connect(this.reverbWetGain);
    this.reverbWetGain.connect(this.compressor);

    this.compressor.connect(this.masterGain);
    this.masterGain.connect(this.analyser);
    this.analyser.connect(ctx.destination);

    // Ambient bus connects to both dry and cathedral reverb
    const ambientReverbSend = ctx.createGain();
    ambientReverbSend.gain.value = 0.52;
    this.ambientDuckGain.connect(this.dryBus);
    this.ambientDuckGain.connect(ambientReverbSend);
    ambientReverbSend.connect(this.reverbSend);

    // --- LAYER 1: HANS-ZIMMER SUB-BASS & BRASS DRONE (D1 / D2 / A2 / D3) ---
    this.droneFilter = ctx.createBiquadFilter();
    this.droneFilter.type = 'lowpass';
    this.droneFilter.frequency.value = 260;
    this.droneFilter.Q.value = 2.2;

    const droneShaper = ctx.createWaveShaper();
    droneShaper.curve = this.saturationCurve;

    this.droneGain = ctx.createGain();
    this.droneGain.gain.value = 0.18;

    droneShaper.connect(this.droneFilter);
    this.droneFilter.connect(this.droneGain);
    this.droneGain.connect(this.ambientDuckGain);

    // Pure D1 sub sine (bypasses waveshaper so sub remains deep and clean)
    const subOsc = ctx.createOscillator();
    subOsc.type = 'sine';
    subOsc.frequency.value = 36.71;
    this.droneSubGain = ctx.createGain();
    this.droneSubGain.gain.value = 0.28;
    subOsc.connect(this.droneSubGain);
    this.droneSubGain.connect(this.ambientDuckGain);
    subOsc.start();
    this.continuousSources.push(subOsc);

    // Detuned brass voices
    const droneVoices: Array<{ freq: number; detune: number; type: OscillatorType; gain: number }> = [
      { freq: 73.42, detune: -5.5, type: 'sawtooth', gain: 0.34 },
      { freq: 73.42, detune: 5.5, type: 'sawtooth', gain: 0.34 },
      { freq: 110.0, detune: -4.0, type: 'triangle', gain: 0.28 },
      { freq: 110.0, detune: 4.5, type: 'sawtooth', gain: 0.16 },
      { freq: 146.83, detune: -6.0, type: 'sawtooth', gain: 0.14 },
    ];

    for (const v of droneVoices) {
      const osc = ctx.createOscillator();
      osc.type = v.type;
      osc.frequency.value = v.freq;
      osc.detune.value = v.detune;
      const g = ctx.createGain();
      g.gain.value = v.gain;
      osc.connect(g);
      g.connect(droneShaper);
      osc.start();
      this.continuousSources.push(osc);
    }

    // Slow organic filter breathing LFO
    const droneLfo = ctx.createOscillator();
    droneLfo.type = 'sine';
    droneLfo.frequency.value = 0.085;
    const droneLfoDepth = ctx.createGain();
    droneLfoDepth.gain.value = 42;
    droneLfo.connect(droneLfoDepth);
    droneLfoDepth.connect(this.droneFilter.frequency);
    droneLfo.start();
    this.continuousSources.push(droneLfo);

    // --- LAYER 2: CELESTIAL SHIMMER CHOIR PAD (D4, A4, E5, F5, A5) ---
    this.choirFilter = ctx.createBiquadFilter();
    this.choirFilter.type = 'lowpass';
    this.choirFilter.frequency.value = 1100;
    this.choirFilter.Q.value = 0.9;

    this.choirGain = ctx.createGain();
    this.choirGain.gain.value = 0.08;

    const choirWetBoost = ctx.createGain();
    choirWetBoost.gain.value = 0.85;

    this.choirFilter.connect(this.choirGain);
    this.choirGain.connect(this.ambientDuckGain);
    this.choirGain.connect(choirWetBoost);
    choirWetBoost.connect(this.reverbSend);

    const choirVoices: Array<{
      freq: number;
      type: OscillatorType;
      pan: number;
      lfoHz: number;
      gain: number;
    }> = [
      { freq: 293.66, type: 'triangle', pan: -0.45, lfoHz: 0.14, gain: 0.22 }, // D4
      { freq: 440.0, type: 'sine', pan: 0.42, lfoHz: 0.19, gain: 0.24 }, // A4
      { freq: 659.25, type: 'sine', pan: -0.62, lfoHz: 0.23, gain: 0.16 }, // E5 (Interstellar 9th)
      { freq: 698.46, type: 'triangle', pan: 0.58, lfoHz: 0.17, gain: 0.11 }, // F5 (D minor aura)
      { freq: 880.0, type: 'sine', pan: 0.0, lfoHz: 0.27, gain: 0.12 }, // A5 shimmer
    ];

    for (const cv of choirVoices) {
      const osc = ctx.createOscillator();
      osc.type = cv.type;
      osc.frequency.value = cv.freq;

      const vib = ctx.createOscillator();
      vib.type = 'sine';
      vib.frequency.value = cv.lfoHz;
      const vibGain = ctx.createGain();
      vibGain.gain.value = 4.2; // gentle ±4.2 cents choir shimmer
      vib.connect(vibGain);
      vibGain.connect(osc.detune);

      const g = ctx.createGain();
      g.gain.value = cv.gain;

      const panner = ctx.createStereoPanner();
      panner.pan.value = cv.pan;

      osc.connect(g);
      g.connect(panner);
      panner.connect(this.choirFilter);

      osc.start();
      vib.start();
      this.continuousSources.push(osc, vib);
    }

    // --- LAYER 3: ATMOSPHERIC STRATOSPHERE WIND ---
    const windBuffer = createPinkWindBuffer(ctx, 4.5);
    const windSourceL = ctx.createBufferSource();
    windSourceL.buffer = windBuffer;
    windSourceL.loop = true;

    const windSourceR = ctx.createBufferSource();
    windSourceR.buffer = windBuffer;
    windSourceR.loop = true;
    windSourceR.loopStart = 0;

    this.windFilterL = ctx.createBiquadFilter();
    this.windFilterL.type = 'bandpass';
    this.windFilterL.frequency.value = 280;
    this.windFilterL.Q.value = 1.6;

    this.windFilterR = ctx.createBiquadFilter();
    this.windFilterR.type = 'bandpass';
    this.windFilterR.frequency.value = 430;
    this.windFilterR.Q.value = 1.9;

    const windPanL = ctx.createStereoPanner();
    windPanL.pan.value = -0.72;
    const windPanR = ctx.createStereoPanner();
    windPanR.pan.value = 0.72;

    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0.09;

    windSourceL.connect(this.windFilterL);
    this.windFilterL.connect(windPanL);
    windPanL.connect(this.windGain);

    windSourceR.connect(this.windFilterR);
    this.windFilterR.connect(windPanR);
    windPanR.connect(this.windGain);

    this.windGain.connect(this.ambientDuckGain);

    // Slow wind sweeping LFOs
    const windLfoL = ctx.createOscillator();
    windLfoL.frequency.value = 0.07;
    const windLfoDepthL = ctx.createGain();
    windLfoDepthL.gain.value = 95;
    windLfoL.connect(windLfoDepthL);
    windLfoDepthL.connect(this.windFilterL.frequency);

    const windLfoR = ctx.createOscillator();
    windLfoR.frequency.value = 0.11;
    const windLfoDepthR = ctx.createGain();
    windLfoDepthR.gain.value = 120;
    windLfoR.connect(windLfoDepthR);
    windLfoDepthR.connect(this.windFilterR.frequency);

    windSourceL.start(0, 0);
    windSourceR.start(0, 2.1); // offset stereo phase
    windLfoL.start();
    windLfoR.start();
    this.continuousSources.push(windSourceL, windSourceR, windLfoL, windLfoR);

    // --- LAYER 4: MECHANICAL ASTROLABE HUM ---
    this.humFilter = ctx.createBiquadFilter();
    this.humFilter.type = 'bandpass';
    this.humFilter.frequency.value = 220;
    this.humFilter.Q.value = 4.5;

    const humPulseGain = ctx.createGain();
    humPulseGain.gain.value = 0.65;

    this.humLfo = ctx.createOscillator();
    this.humLfo.type = 'sine';
    this.humLfo.frequency.value = 0.9;
    const humLfoDepth = ctx.createGain();
    humLfoDepth.gain.value = 0.35;
    this.humLfo.connect(humLfoDepth);
    humLfoDepth.connect(humPulseGain.gain);

    this.humGain = ctx.createGain();
    this.humGain.gain.value = 0.045;

    const humOsc1 = ctx.createOscillator();
    humOsc1.type = 'triangle';
    humOsc1.frequency.value = 55.0; // A1

    const humOsc2 = ctx.createOscillator();
    humOsc2.type = 'sine';
    humOsc2.frequency.value = 165.0; // resonant metallic 3rd harmonic

    humOsc1.connect(this.humFilter);
    humOsc2.connect(this.humFilter);
    this.humFilter.connect(humPulseGain);
    humPulseGain.connect(this.humGain);
    this.humGain.connect(this.ambientDuckGain);

    humOsc1.start();
    humOsc2.start();
    this.humLfo.start();
    this.continuousSources.push(humOsc1, humOsc2, this.humLfo);

    // --- LAYER 5: VACUUM IMPLOSION TENSION RISER ---
    this.tensionOsc = ctx.createOscillator();
    this.tensionOsc.type = 'sawtooth';
    this.tensionOsc.frequency.value = 73.42;

    const tensionFilter = ctx.createBiquadFilter();
    tensionFilter.type = 'bandpass';
    tensionFilter.frequency.value = 520;
    tensionFilter.Q.value = 5.0;

    this.tensionGain = ctx.createGain();
    this.tensionGain.gain.value = 0.0001;

    this.tensionOsc.connect(tensionFilter);
    tensionFilter.connect(this.tensionGain);
    this.tensionGain.connect(this.dryBus);
    this.tensionGain.connect(this.reverbSend);
    this.tensionOsc.start();
    this.continuousSources.push(this.tensionOsc);
  }

  private createOneShotNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
    const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
    }
    return buffer;
  }

  private applyMasterGain(rampSec: number): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const target = this.muted ? 0.0001 : Math.max(0.0001, this.masterVolume);
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setValueAtTime(Math.max(0.0001, this.masterGain.gain.value), now);
    this.masterGain.gain.exponentialRampToValueAtTime(target, now + Math.max(0.02, rampSec));
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    for (const src of this.continuousSources) {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // Ignore already-stopped source errors
      }
    }
    this.continuousSources.length = 0;

    if (this.ctx) {
      const toClose = this.ctx;
      this.ctx = null;
      toClose.close().catch(() => {});
    }

    this.initialized = false;
    this.masterGain = null;
    this.ambientDuckGain = null;
    this.dryBus = null;
    this.reverbSend = null;
    this.reverbNode = null;
    this.reverbWetGain = null;
    this.compressor = null;
    this.analyser = null;
    this.analyserData = null;
  }
}
