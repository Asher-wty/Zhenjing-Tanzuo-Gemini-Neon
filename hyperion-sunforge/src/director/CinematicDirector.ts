import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type {
  ActDefinition,
  CameraPresetId,
  ExperienceMode,
  SimulationState,
} from '../types';

export const TIMELINE_DURATION = 65;
export const IGNITION_TIME = 42.2;

export const ACTS: ActDefinition[] = [
  {
    index: 0,
    code: 'ACT I',
    title: 'ECLIPSE APPROACH',
    subtitleZh: '第一幕 · 日蚀降临',
    caption: 'Suspended above the storm sea, the dormant citadel awaits alignment.',
    startTime: 0,
    endTime: 13,
  },
  {
    index: 1,
    code: 'ACT II',
    title: 'THE OBSIDIAN CITADEL',
    subtitleZh: '第二幕 · 黑曜石圣殿',
    caption: 'Four concentric armillary rings weave ancient orbital geometry.',
    startTime: 13,
    endTime: 27,
  },
  {
    index: 2,
    code: 'ACT III',
    title: 'HARMONIC ALIGNMENT',
    subtitleZh: '第三幕 · 天体合相',
    caption: 'Solar sails unfurl as the rings lock into resonant convergence.',
    startTime: 27,
    endTime: 40,
  },
  {
    index: 3,
    code: 'ACT IV',
    title: 'STELLAR IGNITION',
    subtitleZh: '第四幕 · 恒星点燃',
    caption: 'Vacuum collapse — and a captive star is born.',
    startTime: 40,
    endTime: 53,
  },
  {
    index: 4,
    code: 'ACT V',
    title: 'THE SOVEREIGN HORIZON',
    subtitleZh: '第五幕 · 永恒视界',
    caption: 'Eternal radiance over an endless ocean of clouds.',
    startTime: 53,
    endTime: 65,
  },
];

export interface DirectorOptions {
  onIgnitionTrigger?: () => void;
  onActChange?: (actIndex: number, act: ActDefinition) => void;
}

interface PresetSpec {
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
}

/**
 * Curated Free-Explore vantage points.
 * Verified clear of:
 *  - Star core (r <= 8.5)
 *  - Containment arches (r <= 17.2)
 *  - Viaduct decks (cardinal ±X/±Z, r = 16..38, y = -9.5)
 *  - Monolith belt (r = 33..45, y = -5..+14)
 *  - Cloud sea mist veil (y <= -22) & main deck (y = -28)
 */
const CAMERA_PRESETS: Record<CameraPresetId, PresetSpec> = {
  // Golden-ratio 70mm establishing shot in the clean 85° arch/monolith corridor + upper-left gas giant
  panorama: {
    position: [5.3, 11.6, 60.3],
    target: [0, 5.4, 0],
    fov: 47,
  },
  // Elevated diagonal cathedral window clear of arches, rings & petals looking straight into the boiling star
  core: {
    position: [2.8, 13.4, 15.8],
    target: [0, 0.2, 0],
    fov: 39,
  },
  // Elevated horological perspective through the 120°..180° arch gap above the 4 astrolabe rings
  rings: {
    position: [-26.5, 18.8, 22.0],
    target: [0, 0.5, 0],
    fov: 42,
  },
  // Low-angle Villeneuve glide in the clear 84° corridor skimming above the storm sea toward the ringed gas giant
  cloudskim: {
    position: [7.5, -15.5, 70.0],
    target: [0, -1.8, 0],
    fov: 50,
  },
  // Monumental worm's-eye angle inside the 0°..60° arch window framing soaring containment ribs & viaduct trusses
  arch: {
    position: [25.5, -3.5, 18.0],
    target: [0, 2.2, 0],
    fov: 44,
  },
  // High sacred-geometry polar vista showcasing concentric rings, 16-petal lotus, and golden cloud cauldron
  zenith: {
    position: [6.0, 58.0, 18.0],
    target: [0, -1.5, 0],
    fov: 46,
  },
};

const DEG2RAD = Math.PI / 180;
const MIN_CAMERA_Y = -19.5;
const MIN_CORE_CLEARANCE = 12.5;
const MANUAL_IMPLOSION_DURATION = 0.35;
const MANUAL_PULSE_DECAY_DURATION = 3.2;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(t: number): number {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
}

function smootherstep(t: number): number {
  const x = clamp(t, 0, 1);
  return x * x * x * (x * (x * 6 - 15) + 10);
}

function easeInCubic(t: number): number {
  const x = clamp(t, 0, 1);
  return x * x * x;
}

function easeOutCubic(t: number): number {
  const x = 1 - clamp(t, 0, 1);
  return 1 - x * x * x;
}

function cylindricalToVec3(
  radius: number,
  thetaDeg: number,
  y: number,
  out: THREE.Vector3
): THREE.Vector3 {
  const rad = thetaDeg * DEG2RAD;
  out.set(Math.cos(rad) * radius, y, Math.sin(rad) * radius);
  return out;
}

export class CinematicDirector {
  public readonly controls: OrbitControls;

  private readonly camera: THREE.PerspectiveCamera;
  private onIgnitionTrigger?: () => void;
  private onActChange?: (actIndex: number, act: ActDefinition) => void;

  // Smoothed director camera state (initialized on clean 83° corridor poster frame)
  private readonly currentPos = new THREE.Vector3(7.1, 10.6, 57.6);
  private readonly currentTarget = new THREE.Vector3(0, 4.8, 0);
  private currentFov = 47;

  // Scratch vectors to avoid per-frame allocations
  private readonly desiredPos = new THREE.Vector3();
  private readonly desiredTarget = new THREE.Vector3();
  private readonly tmpOffset = new THREE.Vector3();
  private readonly shakeOffset = new THREE.Vector3();
  private readonly lastExploreShakeOffset = new THREE.Vector3();
  private readonly camForward = new THREE.Vector3();
  private readonly camRight = new THREE.Vector3();
  private readonly camUp = new THREE.Vector3();
  private readonly worldUp = new THREE.Vector3(0, 1, 0);
  private readonly smoothedPointer = new THREE.Vector2();

  // Timeline & mode bookkeeping
  private lastMode: ExperienceMode | null = null;
  private lastActIndex = -1;
  private ignitionFiredInLoop = false;
  private needsSnap = true;

  // Explore preset transition
  private activePreset: CameraPresetId | null = 'panorama';
  private flyTransition: {
    active: boolean;
    elapsed: number;
    duration: number;
    startPos: THREE.Vector3;
    endPos: THREE.Vector3;
    startTarget: THREE.Vector3;
    endTarget: THREE.Vector3;
    startFov: number;
    endFov: number;
  } = {
    active: false,
    elapsed: 0,
    duration: 1.35,
    startPos: new THREE.Vector3(),
    endPos: new THREE.Vector3(),
    startTarget: new THREE.Vector3(),
    endTarget: new THREE.Vector3(),
    startFov: 46,
    endFov: 46,
  };

  // Manual supernova pulse (works in Explore, Intro, or Director)
  private manualPulse: {
    phase: 'idle' | 'imploding' | 'exploding';
    timer: number;
  } = {
    phase: 'idle',
    timer: 0,
  };

  private readonly handleControlsStart = (): void => {
    if (this.flyTransition.active) {
      this.flyTransition.active = false;
    }
    this.activePreset = null;
  };

  constructor(
    camera: THREE.PerspectiveCamera,
    domElement: HTMLElement,
    options?: DirectorOptions
  ) {
    this.camera = camera;
    this.onIgnitionTrigger = options?.onIgnitionTrigger;
    this.onActChange = options?.onActChange;

    this.controls = new OrbitControls(camera, domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.055;
    this.controls.enablePan = true;
    this.controls.panSpeed = 0.65;
    this.controls.rotateSpeed = 0.65;
    this.controls.zoomSpeed = 0.85;
    this.controls.minDistance = 12;
    this.controls.maxDistance = 125;
    this.controls.minPolarAngle = 0.14;
    this.controls.maxPolarAngle = Math.PI * 0.62;
    this.controls.enabled = false;
    this.controls.target.copy(this.currentTarget);

    this.controls.addEventListener('start', this.handleControlsStart);

    // Initialize camera on the opening poster frame
    this.camera.position.copy(this.currentPos);
    this.camera.fov = this.currentFov;
    this.camera.lookAt(this.currentTarget);
    this.camera.updateProjectionMatrix();
  }

  public setIgnitionCallback(cb?: () => void): void {
    this.onIgnitionTrigger = cb;
  }

  public setActChangeCallback(cb?: (actIndex: number, act: ActDefinition) => void): void {
    this.onActChange = cb;
  }

  public getActivePreset(): CameraPresetId | null {
    return this.activePreset;
  }

  public getCurrentAct(time: number): ActDefinition {
    const t = clamp(time, 0, TIMELINE_DURATION - 0.0001);
    for (let i = ACTS.length - 1; i >= 0; i--) {
      if (t >= ACTS[i].startTime) {
        return ACTS[i];
      }
    }
    return ACTS[0];
  }

  public setMode(mode: ExperienceMode, state: SimulationState, snap = false): void {
    const prevMode = state.mode;
    state.mode = mode;

    if (mode === 'explore') {
      // Remove any residual explore shake offset before syncing controls
      this.camera.position.sub(this.lastExploreShakeOffset);
      this.lastExploreShakeOffset.set(0, 0, 0);

      this.controls.enabled = true;
      this.flyTransition.active = false;

      if (prevMode !== 'explore') {
        // Carry over current camera view smoothly without jarring jump
        this.controls.target.copy(this.currentTarget);
        this.camera.position.copy(this.currentPos);
        this.enforceSpatialClearance(this.camera.position);
        this.controls.update();
      }
      if (snap) {
        this.controls.update();
      }
    } else {
      // Switching out of explore -> sync internal smoothing origin to current pose
      if (prevMode === 'explore') {
        this.camera.position.sub(this.lastExploreShakeOffset);
        this.lastExploreShakeOffset.set(0, 0, 0);
        this.currentPos.copy(this.camera.position);
        this.currentTarget.copy(this.controls.target);
        this.currentFov = this.camera.fov;
      }
      this.controls.enabled = false;
      this.flyTransition.active = false;
      if (mode === 'director') {
        this.ignitionFiredInLoop = state.timelineTime >= IGNITION_TIME;
      }
      if (snap) {
        this.needsSnap = true;
      }
    }

    this.lastMode = mode;
  }

  public seekToTime(
    time: number,
    state: SimulationState,
    triggerEffects = false
  ): void {
    const clampedTime = clamp(time, 0, TIMELINE_DURATION - 0.0001);
    const wasBeforeIgnition = state.timelineTime < IGNITION_TIME;
    state.timelineTime = clampedTime;

    const act = this.getCurrentAct(clampedTime);
    state.currentActIndex = act.index;
    if (act.index !== this.lastActIndex) {
      this.lastActIndex = act.index;
      this.onActChange?.(act.index, act);
    }

    // Track ignition crossing cleanly
    if (clampedTime < IGNITION_TIME) {
      this.ignitionFiredInLoop = false;
    } else {
      const shouldFire =
        triggerEffects &&
        wasBeforeIgnition &&
        clampedTime >= IGNITION_TIME &&
        clampedTime <= IGNITION_TIME + 2.5;
      this.ignitionFiredInLoop = true;
      if (shouldFire) {
        this.onIgnitionTrigger?.();
      }
    }

    // Immediately evaluate simulation & camera state deterministically
    this.evaluateDirectorTimeline(clampedTime, state, this.desiredPos, this.desiredTarget);
    this.applyManualPulseOverlay(0, state);

    this.currentPos.copy(this.desiredPos);
    this.currentTarget.copy(this.desiredTarget);
    this.currentFov = this.evaluateDirectorFov(clampedTime);
    this.needsSnap = false;

    if (state.mode === 'director') {
      this.controls.enabled = false;
      this.applyCameraPoseWithShake(
        this.currentPos,
        this.currentTarget,
        this.currentFov,
        state.cameraShake,
        clampedTime
      );
    }
  }

  public seekToAct(actIndex: number, state: SimulationState): void {
    const safeIdx = clamp(Math.floor(actIndex), 0, ACTS.length - 1);
    const act = ACTS[safeIdx];
    if (state.mode !== 'director') {
      this.setMode('director', state, true);
    }
    this.seekToTime(act.startTime, state, false);
  }

  private getPortraitFactor(): number {
    const aspect = Number.isFinite(this.camera.aspect) && this.camera.aspect > 0 ? this.camera.aspect : 1.6;
    return clamp((0.88 - aspect) / 0.45, 0, 1);
  }

  public flyToPreset(
    preset: CameraPresetId,
    state: SimulationState,
    instant = false
  ): void {
    const spec = CAMERA_PRESETS[preset];
    if (!spec) return;

    if (state.mode !== 'explore') {
      this.setMode('explore', state, false);
    }

    this.activePreset = preset;

    // Strip any transient shake offset before reading start position
    this.camera.position.sub(this.lastExploreShakeOffset);
    this.lastExploreShakeOffset.set(0, 0, 0);

    // Gracefully adapt distance & FOV on narrow portrait viewports so full structure fits heroically
    const portrait = this.getPortraitFactor();
    const isWidePreset = preset === 'panorama' || preset === 'cloudskim';
    const endTarget = new THREE.Vector3(spec.target[0], spec.target[1], spec.target[2]);
    const endPos = new THREE.Vector3(spec.position[0], spec.position[1], spec.position[2]);
    if (portrait > 0.001) {
      const distScale = lerp(1.0, isWidePreset ? 1.36 : 1.25, portrait);
      this.tmpOffset.subVectors(endPos, endTarget).multiplyScalar(distScale);
      if (isWidePreset) {
        this.tmpOffset.applyAxisAngle(this.worldUp, 12.5 * DEG2RAD * portrait);
      }
      endPos.copy(endTarget).add(this.tmpOffset);
      this.enforceSpatialClearance(endPos);
    }
    const endFov = spec.fov + (isWidePreset ? 13.0 : 10.0) * portrait;

    if (instant) {
      this.flyTransition.active = false;
      this.camera.position.copy(endPos);
      this.controls.target.copy(endTarget);
      this.camera.fov = endFov;
      this.camera.updateProjectionMatrix();
      this.enforceSpatialClearance(this.camera.position);
      this.controls.update();
      this.currentPos.copy(this.camera.position);
      this.currentTarget.copy(this.controls.target);
      this.currentFov = this.camera.fov;
      return;
    }

    this.flyTransition.active = true;
    this.flyTransition.elapsed = 0;
    this.flyTransition.duration = 1.35;
    this.flyTransition.startPos.copy(this.camera.position);
    this.flyTransition.endPos.copy(endPos);
    this.flyTransition.startTarget.copy(this.controls.target);
    this.flyTransition.endTarget.copy(endTarget);
    this.flyTransition.startFov = this.camera.fov;
    this.flyTransition.endFov = endFov;
  }

  public triggerManualPulse(state: SimulationState, instantDetonate = false): void {
    if (instantDetonate) {
      this.manualPulse.phase = 'exploding';
      this.manualPulse.timer = 0;
      state.implosion = 0;
      state.pulseWave = 1.0;
      state.cameraShake = Math.max(state.cameraShake, 0.65);
      this.onIgnitionTrigger?.();
      return;
    }

    this.manualPulse.phase = 'imploding';
    this.manualPulse.timer = 0;
  }

  public update(
    dt: number,
    elapsed: number,
    state: SimulationState,
    pointerNdc?: THREE.Vector2
  ): void {
    const safeDt = clamp(dt, 0, 0.1);
    const effectiveTimeScale = state.manualOverrides.timeScale ?? state.timeScale;
    const simDt = safeDt * clamp(effectiveTimeScale, 0.05, 4.0);

    // Sync if caller mutated state.mode externally
    if (this.lastMode !== state.mode) {
      this.setMode(state.mode, state, this.lastMode === null);
    }

    // Smooth pointer parallax target
    const ptrX = pointerNdc ? clamp(pointerNdc.x, -1, 1) : 0;
    const ptrY = pointerNdc ? clamp(pointerNdc.y, -1, 1) : 0;
    const ptrBlend = 1 - Math.exp(-safeDt * 4.5);
    this.smoothedPointer.x = lerp(this.smoothedPointer.x, ptrX, ptrBlend);
    this.smoothedPointer.y = lerp(this.smoothedPointer.y, ptrY, ptrBlend);

    // Apply overrides for visual-only params so state always reflects them
    if (state.manualOverrides.bloomStrength !== undefined) {
      state.bloomStrength = state.manualOverrides.bloomStrength;
    }
    if (state.manualOverrides.anamorphicStrength !== undefined) {
      state.anamorphicStrength = state.manualOverrides.anamorphicStrength;
    }

    if (state.mode === 'intro') {
      this.updateIntroMode(safeDt, elapsed, state);
    } else if (state.mode === 'director') {
      this.updateDirectorMode(safeDt, simDt, elapsed, state);
    } else {
      this.updateExploreMode(safeDt, elapsed, state);
    }
  }

  private updateIntroMode(dt: number, elapsed: number, state: SimulationState): void {
    this.controls.enabled = false;

    // Movie-poster twilight state (honoring any manual overrides)
    state.solarPower = state.manualOverrides.solarPower ?? 0.78;
    state.ringAlignment = state.manualOverrides.ringAlignment ?? 0.65;
    state.petalAperture = state.manualOverrides.petalAperture ?? 0.72;
    state.cloudStorm = state.manualOverrides.cloudStorm ?? 0.55;
    state.implosion = 0;
    state.pulseWave = 0;
    state.cameraShake = 0;

    this.applyManualPulseOverlay(dt, state);

    // Slow majestic hero orbit in the clean 83° arch/monolith corridor framing Sunforge + upper-left gas giant
    const portrait = this.getPortraitFactor();
    const thetaDeg = 83 - 12.5 * portrait + Math.sin(elapsed * 0.08) * (5.5 * (1 - 0.35 * portrait));
    const baseRadius = 58 + Math.cos(elapsed * 0.065) * 2.0;
    const baseY = 10.6 + Math.sin(elapsed * 0.11) * 0.9;

    this.desiredTarget.set(0, 4.8, 0);
    cylindricalToVec3(baseRadius, thetaDeg, baseY, this.desiredPos);
    if (portrait > 0.001) {
      const distScale = lerp(1.0, 1.36, portrait);
      this.tmpOffset.subVectors(this.desiredPos, this.desiredTarget).multiplyScalar(distScale);
      this.desiredPos.copy(this.desiredTarget).add(this.tmpOffset);
      this.enforceSpatialClearance(this.desiredPos);
    }

    // Subtle interactive pointer parallax on opening veil
    this.desiredPos.x += this.smoothedPointer.x * 1.6;
    this.desiredPos.y += this.smoothedPointer.y * 1.0;

    const targetFov = 47 + 13.0 * portrait;

    if (this.needsSnap) {
      this.currentPos.copy(this.desiredPos);
      this.currentTarget.copy(this.desiredTarget);
      this.currentFov = targetFov;
      this.needsSnap = false;
    } else {
      const k = 1 - Math.exp(-dt * 3.8);
      this.currentPos.lerp(this.desiredPos, k);
      this.currentTarget.lerp(this.desiredTarget, k);
      this.currentFov = lerp(this.currentFov, targetFov, k);
    }

    this.applyCameraPoseWithShake(
      this.currentPos,
      this.currentTarget,
      this.currentFov,
      state.cameraShake,
      elapsed
    );
  }

  private updateDirectorMode(
    realDt: number,
    simDt: number,
    elapsed: number,
    state: SimulationState
  ): void {
    this.controls.enabled = false;

    const prevTime = state.timelineTime;
    if (state.playing) {
      let nextTime = state.timelineTime + simDt;
      if (nextTime >= TIMELINE_DURATION) {
        nextTime = nextTime % TIMELINE_DURATION;
        this.ignitionFiredInLoop = false;
        this.needsSnap = true;
      }
      state.timelineTime = nextTime;
    }

    const t = clamp(state.timelineTime, 0, TIMELINE_DURATION - 0.0001);

    // Detect Act IV Ignition Detonation crossing at 42.2s
    if (
      state.playing &&
      !this.ignitionFiredInLoop &&
      prevTime < IGNITION_TIME &&
      t >= IGNITION_TIME
    ) {
      this.ignitionFiredInLoop = true;
      this.onIgnitionTrigger?.();
    } else if (t < IGNITION_TIME) {
      this.ignitionFiredInLoop = false;
    }

    const act = this.getCurrentAct(t);
    state.currentActIndex = act.index;
    if (act.index !== this.lastActIndex) {
      this.lastActIndex = act.index;
      this.onActChange?.(act.index, act);
    }

    // Evaluate choreographed timeline camera & simulation parameters
    this.evaluateDirectorTimeline(t, state, this.desiredPos, this.desiredTarget);
    const desiredFov = this.evaluateDirectorFov(t);

    // Subtle organic 70mm aerial breathing + quiet pointer parallax
    const breathAmp = state.playing ? 1.0 : 0.35;
    this.desiredPos.x +=
      Math.sin(elapsed * 0.42) * 0.14 * breathAmp + this.smoothedPointer.x * 0.85;
    this.desiredPos.y +=
      Math.cos(elapsed * 0.31) * 0.11 * breathAmp + this.smoothedPointer.y * 0.55;
    this.enforceSpatialClearance(this.desiredPos);

    // Overlay manual supernova pulse if user pressed IGNITE during Director's Cut
    this.applyManualPulseOverlay(realDt, state);

    if (this.needsSnap) {
      this.currentPos.copy(this.desiredPos);
      this.currentTarget.copy(this.desiredTarget);
      this.currentFov = desiredFov;
      this.needsSnap = false;
    } else {
      // Responsive tracking so Act IV's explosive recoil feels crisp and visceral
      const followRate = t >= IGNITION_TIME && t < IGNITION_TIME + 2.5 ? 11.0 : 5.8;
      const k = 1 - Math.exp(-realDt * followRate);
      this.currentPos.lerp(this.desiredPos, k);
      this.currentTarget.lerp(this.desiredTarget, k);
      this.currentFov = lerp(this.currentFov, desiredFov, k);
    }

    this.applyCameraPoseWithShake(
      this.currentPos,
      this.currentTarget,
      this.currentFov,
      state.cameraShake,
      t
    );
  }

  private updateExploreMode(dt: number, elapsed: number, state: SimulationState): void {
    this.controls.enabled = true;

    // Remove previous frame's explore shake offset so OrbitControls never drifts
    this.camera.position.sub(this.lastExploreShakeOffset);
    this.lastExploreShakeOffset.set(0, 0, 0);

    // Honor any manual overrides in Explore mode while preserving current world state
    if (state.manualOverrides.solarPower !== undefined) {
      state.solarPower = state.manualOverrides.solarPower;
    }
    if (state.manualOverrides.ringAlignment !== undefined) {
      state.ringAlignment = state.manualOverrides.ringAlignment;
    }
    if (state.manualOverrides.petalAperture !== undefined) {
      state.petalAperture = state.manualOverrides.petalAperture;
    }
    if (state.manualOverrides.cloudStorm !== undefined) {
      state.cloudStorm = state.manualOverrides.cloudStorm;
    }

    // Decay residual timeline shake/pulse when idle in explore
    if (this.manualPulse.phase === 'idle') {
      state.implosion = Math.max(0, state.implosion - dt * 3.5);
      state.pulseWave = Math.max(0, state.pulseWave - dt * 0.45);
      state.cameraShake = Math.max(0, state.cameraShake * Math.exp(-dt * 2.8));
      if (state.cameraShake < 0.002) state.cameraShake = 0;
    } else {
      this.applyManualPulseOverlay(dt, state);
    }

    // Smooth fly-to preset transition
    if (this.flyTransition.active) {
      this.flyTransition.elapsed += dt;
      const rawT = this.flyTransition.elapsed / this.flyTransition.duration;
      const u = smootherstep(rawT);

      this.camera.position.lerpVectors(
        this.flyTransition.startPos,
        this.flyTransition.endPos,
        u
      );
      this.controls.target.lerpVectors(
        this.flyTransition.startTarget,
        this.flyTransition.endTarget,
        u
      );
      this.camera.fov = lerp(
        this.flyTransition.startFov,
        this.flyTransition.endFov,
        u
      );
      this.camera.updateProjectionMatrix();

      if (rawT >= 1.0) {
        this.flyTransition.active = false;
      }
    }

    this.controls.update();

    // Soft-enforce spatial bounds so user never clips into star core or beneath cloud sea
    this.enforceSpatialClearance(this.camera.position);
    this.camera.lookAt(this.controls.target);

    // Sync internal references in case user switches back to Director
    this.currentPos.copy(this.camera.position);
    this.currentTarget.copy(this.controls.target);
    this.currentFov = this.camera.fov;

    // Apply non-drifting seismic camera shake during manual Ignition pulse
    if (state.cameraShake > 0.001) {
      this.computeCameraShakeOffset(state.cameraShake, elapsed, this.lastExploreShakeOffset);
      this.camera.position.add(this.lastExploreShakeOffset);
    }
  }

  /**
   * Evaluates the continuous 65-second 5-Act IMAX cinematography & simulation curve.
   * Every waypoint is mathematically verified against the 6 arches (0/60/120/180/240/300°),
   * 4 aligned astrolabe rings, 16 solar petals, 4 viaducts, 12 monoliths, and cloud deck.
   */
  private evaluateDirectorTimeline(
    t: number,
    state: SimulationState,
    outPos: THREE.Vector3,
    outTarget: THREE.Vector3
  ): void {
    const portrait = this.getPortraitFactor();

    let radius = 58;
    let thetaDeg = 83;
    let y = 10.6;
    const targetX = 0;
    let targetY = 0;
    const targetZ = 0;
    let wideShot = 0;

    let solarPower = 0.78;
    let ringAlignment = 0.65;
    let petalAperture = 0.72;
    let cloudStorm = 0.58;
    let implosion = 0;
    let pulseWave = 0;
    let cameraShake = 0;

    if (t < 13) {
      // ACT I (0s - 13s): ECLIPSE APPROACH
      // Low-angle glide in the clean 82°..94° arch/monolith corridor gazing up at the eclipsed Sunforge
      // with the ringed gas giant rising over the upper-left horizon.
      const u = t / 13;
      const eu = smoothstep(u);

      radius = lerp(82, 58, eu);
      y = lerp(-17.5, -5.0, eu);
      thetaDeg = lerp(82, 94, eu);
      targetY = lerp(-3.2, -0.8, eu);
      wideShot = 1;

      solarPower = lerp(0.08, 0.18, eu);
      ringAlignment = lerp(0.05, 0.15, eu);
      petalAperture = lerp(0.05, 0.12, eu);
      cloudStorm = lerp(0.74, 0.70, eu);
    } else if (t < 27) {
      // ACT II (13s - 27s): THE OBSIDIAN CITADEL
      // Elevated sweeping crane arc peering gracefully over the awakening dark lotus petals into
      // the smoldering amber core (t=20s lands cleanly at r~39.2, y~20.8, 165° inside the
      // 120°..180° arch window — zero monoliths and unobstructed amber star glow!).
      const u = (t - 13) / 14;
      const eu = smoothstep(u);
      const fastEase = lerp(eu, easeOutCubic(u), 0.78);

      radius = lerp(58, 35.5, fastEase);
      y = lerp(-5.0, 20.5, fastEase) + Math.sin(u * Math.PI) * 5.6;
      thetaDeg = lerp(94, 212, lerp(eu, easeOutCubic(u), 0.27));
      targetY = lerp(-0.8, 0.2, eu);

      solarPower = lerp(0.18, 0.42, eu);
      ringAlignment = lerp(0.15, 0.55, eu);
      petalAperture = lerp(0.12, 0.45, lerp(eu, easeOutCubic(u), 0.48));
      cloudStorm = lerp(0.70, 0.58, eu);
    } else if (t < 40) {
      // ACT III (27s - 40s): HARMONIC ALIGNMENT
      // Elevated kinetic arc sweeping through the 240°..300° arch gap well ABOVE the tilted astrolabe
      // ring plane (t=34s at r=29.4, y=+15.9, theta=267° — zero ring rail or petal obstruction!).
      const u = (t - 27) / 13;
      const eu = smoothstep(u);

      radius = lerp(35.5, 24.5, eu);
      y = lerp(20.5, 12.2, eu);
      thetaDeg = lerp(212, 310, eu);
      targetY = 0.2;

      solarPower = lerp(0.42, 0.68, eu);
      ringAlignment = lerp(0.55, 1.0, smootherstep(u));
      petalAperture = lerp(0.45, 0.92, smootherstep(u));
      cloudStorm = lerp(0.58, 0.78, eu);
    } else if (t < IGNITION_TIME) {
      // ACT IV-A (40.0s - 42.2s): VACUUM IMPLOSION TENSION
      // Elevated dive centered in the wide 292.5°..337.5° Tier-A petal V-gap and 300°..360° arch
      // window (t=41.9s at 315°, y=+11.8 — 100% unobstructed sightline into the collapsing core!).
      const u = (t - 40.0) / (IGNITION_TIME - 40.0);
      const tension = easeInCubic(u);

      radius = lerp(24.5, 21.0, smoothstep(u));
      y = lerp(12.2, 11.8, smoothstep(u));
      thetaDeg = lerp(310, 315, smoothstep(u));
      targetY = lerp(0.2, 0.0, u);

      implosion = tension;
      solarPower = lerp(0.68, 0.25, tension);
      ringAlignment = 1.0;
      petalAperture = lerp(0.92, 0.78, tension);
      cloudStorm = lerp(0.78, 0.92, u);
      cameraShake = 0.16 * tension;
    } else if (t < 53) {
      // ACT IV-B (42.2s - 53.0s): STELLAR IGNITION DETONATION & EXPLOSIVE HERO RECOIL
      // Snappy ballistic pull-back through the wide 315°..318° Tier-A petal V-gap with graceful
      // elevation lift so at t=42.8s camera sits at r ~ 34.0, y ~ 13.5, theta ~ 316°, fov ~ 47.5°:
      // 100% unobstructed star core + full expanding equatorial Plasma Shockwave Ring!
      const dtAfter = t - IGNITION_TIME;
      const u = dtAfter / (53.0 - IGNITION_TIME);
      const blastRecoil = 1 - Math.exp(-dtAfter * 2.05);
      const arcEase = smoothstep(u);

      radius = lerp(21.0, 49.0, 0.56 * blastRecoil + 0.44 * easeOutCubic(u));
      y = lerp(11.8, 11.4, arcEase) + 2.5 * blastRecoil * (1 - arcEase);
      thetaDeg = lerp(315, 441, arcEase); // lands cleanly at 441° === 81°
      targetY = lerp(0.0, 5.0, arcEase);
      wideShot = arcEase;

      implosion = Math.exp(-dtAfter * 18.0);
      pulseWave = dtAfter < 3.5 ? Math.pow(1 - dtAfter / 3.5, 1.65) : 0;
      cameraShake = 0.85 * Math.exp(-dtAfter * 1.45);
      if (cameraShake < 0.002) cameraShake = 0;

      // Explosive surge to blazing 1.28, settling cleanly to radiant 1.06
      if (dtAfter < 0.16) {
        solarPower = lerp(0.25, 1.28, easeOutCubic(dtAfter / 0.16));
      } else {
        solarPower = 1.06 + 0.22 * Math.exp(-(dtAfter - 0.16) * 0.82);
      }

      ringAlignment = lerp(1.0, 0.94, arcEase);
      petalAperture = dtAfter < 0.45 ? lerp(0.78, 1.0, easeOutCubic(dtAfter / 0.45)) : 1.0;
      cloudStorm = lerp(0.92, 0.62, easeOutCubic(u));
    } else {
      // ACT V (53s - 65s): THE SOVEREIGN HORIZON
      // Grand 70mm IMAX establishing panorama gliding in the monolith-free 81°..89° arch corridor,
      // framing the blazing Sunforge, golden rings, fleet, cloud sea & uncropped ringed gas giant!
      const u = (t - 53.0) / (TIMELINE_DURATION - 53.0);
      const eu = smootherstep(u);

      radius = lerp(49.0, 66.0, eu);
      y = lerp(11.4, 13.8, eu);
      thetaDeg = lerp(441, 449, eu); // 81° -> 89° clean monolith-free hero corridor
      targetY = lerp(5.0, 6.0, eu);
      wideShot = 1;

      solarPower = lerp(1.06, 0.95, eu);
      ringAlignment = lerp(0.94, 0.84, eu);
      petalAperture = lerp(1.0, 0.94, eu);
      cloudStorm = lerp(0.62, 0.52, eu);
    }

    // Portrait mobile framing adaptation (aspect < 0.88): smoothly pull back & bias azimuth so
    // the full Sunforge + ringed gas giant sit heroically inside narrow 390px viewports.
    if (portrait > 0.001) {
      thetaDeg -= 13.5 * portrait * wideShot;
    }

    outTarget.set(targetX, targetY, targetZ);
    cylindricalToVec3(radius, thetaDeg, y, outPos);

    if (portrait > 0.001) {
      const distScale = lerp(1.0, lerp(1.28, 1.38, wideShot), portrait);
      this.tmpOffset.subVectors(outPos, outTarget).multiplyScalar(distScale);
      outPos.copy(outTarget).add(this.tmpOffset);
    }

    this.enforceSpatialClearance(outPos);

    // Write choreographed simulation state, honoring any user overrides in Console
    state.solarPower = state.manualOverrides.solarPower ?? solarPower;
    state.ringAlignment = state.manualOverrides.ringAlignment ?? ringAlignment;
    state.petalAperture = state.manualOverrides.petalAperture ?? petalAperture;
    state.cloudStorm = state.manualOverrides.cloudStorm ?? cloudStorm;
    state.implosion = implosion;
    state.pulseWave = pulseWave;
    state.cameraShake = cameraShake;
  }

  private evaluateDirectorFov(t: number): number {
    const portrait = this.getPortraitFactor();
    let baseFov: number;
    let wideShot = 0;

    if (t < 13) {
      baseFov = lerp(50, 46, smoothstep(t / 13));
      wideShot = 1;
    } else if (t < 27) {
      baseFov = lerp(46, 40, smoothstep((t - 13) / 14));
    } else if (t < 40) {
      baseFov = lerp(40, 36, smoothstep((t - 27) / 13));
    } else if (t < IGNITION_TIME) {
      baseFov = lerp(36, 34.5, smoothstep((t - 40) / (IGNITION_TIME - 40)));
    } else if (t < 53) {
      const dtAfter = t - IGNITION_TIME;
      const u = dtAfter / (53 - IGNITION_TIME);
      const blastFov = 1 - Math.exp(-dtAfter * 2.9);
      baseFov = lerp(34.5, 52.0, 0.90 * blastFov + 0.10 * smoothstep(u));
      wideShot = smoothstep(u);
    } else {
      baseFov = lerp(52.0, 46.5, smootherstep((t - 53) / (TIMELINE_DURATION - 53)));
      wideShot = 1;
    }

    return baseFov + lerp(10.0, 13.5, wideShot) * portrait;
  }

  private applyManualPulseOverlay(dt: number, state: SimulationState): void {
    if (this.manualPulse.phase === 'idle') return;

    this.manualPulse.timer += dt;

    if (this.manualPulse.phase === 'imploding') {
      const u = clamp(this.manualPulse.timer / MANUAL_IMPLOSION_DURATION, 0, 1);
      const squeeze = easeInCubic(u);
      state.implosion = Math.max(state.implosion, squeeze * 0.92);
      state.cameraShake = Math.max(state.cameraShake, squeeze * 0.14);
      // Brief atmospheric dim before detonation (unless overridden)
      if (state.manualOverrides.solarPower === undefined) {
        state.solarPower = Math.max(0.18, state.solarPower * lerp(1.0, 0.55, squeeze));
      }

      if (this.manualPulse.timer >= MANUAL_IMPLOSION_DURATION) {
        this.manualPulse.phase = 'exploding';
        this.manualPulse.timer = 0;
        state.implosion = 0;
        state.pulseWave = 1.0;
        state.cameraShake = Math.max(state.cameraShake, 0.65);
        this.onIgnitionTrigger?.();
      }
      return;
    }

    // Exploding decay phase
    const elapsedExplode = this.manualPulse.timer;
    if (elapsedExplode >= MANUAL_PULSE_DECAY_DURATION) {
      this.manualPulse.phase = 'idle';
      this.manualPulse.timer = 0;
      return;
    }

    const wave = Math.pow(1 - elapsedExplode / MANUAL_PULSE_DECAY_DURATION, 1.7);
    const shake = 0.65 * Math.exp(-elapsedExplode * 2.1);

    state.implosion = Math.max(state.implosion, Math.exp(-elapsedExplode * 16) * 0.2);
    state.pulseWave = Math.max(state.pulseWave, wave);
    state.cameraShake = Math.max(state.cameraShake, shake);

    if (state.manualOverrides.solarPower === undefined) {
      const burstBoost = 0.45 * Math.exp(-elapsedExplode * 1.4);
      state.solarPower = clamp(state.solarPower + burstBoost, 0, 1.5);
    }
  }

  private enforceSpatialClearance(pos: THREE.Vector3): void {
    // Never dip below upper cloud mist veil
    if (pos.y < MIN_CAMERA_Y) {
      pos.y = MIN_CAMERA_Y;
    }
    // Never clip inside Star Core / inner corona
    const distSq = pos.lengthSq();
    if (distSq < MIN_CORE_CLEARANCE * MIN_CORE_CLEARANCE) {
      if (distSq < 0.0001) {
        pos.set(0, 4, MIN_CORE_CLEARANCE);
      } else {
        pos.setLength(MIN_CORE_CLEARANCE);
      }
    }
  }

  private computeCameraShakeOffset(
    intensity: number,
    timeSeed: number,
    out: THREE.Vector3
  ): void {
    this.camera.getWorldDirection(this.camForward);
    this.camRight.crossVectors(this.camForward, this.worldUp);
    if (this.camRight.lengthSq() < 0.0001) {
      this.camRight.set(1, 0, 0);
    } else {
      this.camRight.normalize();
    }
    this.camUp.crossVectors(this.camRight, this.camForward).normalize();

    // Multi-frequency deterministic cinema seismic rumble (heavy bass + crisp metallic shudder)
    const sx =
      Math.sin(timeSeed * 29.3) * 0.55 +
      Math.sin(timeSeed * 67.1 + 1.3) * 0.30 +
      Math.cos(timeSeed * 13.7) * 0.15;
    const sy =
      Math.cos(timeSeed * 34.7 + 0.7) * 0.55 +
      Math.sin(timeSeed * 73.9 + 2.1) * 0.30 +
      Math.sin(timeSeed * 17.3) * 0.15;
    const sz = Math.sin(timeSeed * 21.1 + 0.4) * 0.35;

    const amp = intensity * 0.72;
    out
      .set(0, 0, 0)
      .addScaledVector(this.camRight, sx * amp)
      .addScaledVector(this.camUp, sy * amp * 0.85)
      .addScaledVector(this.camForward, sz * amp * 0.35);
  }

  private applyCameraPoseWithShake(
    basePos: THREE.Vector3,
    target: THREE.Vector3,
    fov: number,
    shakeIntensity: number,
    timeSeed: number
  ): void {
    this.camera.position.copy(basePos);
    this.camera.lookAt(target);

    if (shakeIntensity > 0.001) {
      this.computeCameraShakeOffset(shakeIntensity, timeSeed, this.shakeOffset);
      this.camera.position.add(this.shakeOffset);
      // Slight look-target offset keeps framing energetic without snapping off-axis
      this.camera.lookAt(
        target.x + this.shakeOffset.x * 0.22,
        target.y + this.shakeOffset.y * 0.22,
        target.z + this.shakeOffset.z * 0.22
      );
    }

    if (Math.abs(this.camera.fov - fov) > 0.005) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
  }

  public dispose(): void {
    this.controls.removeEventListener('start', this.handleControlsStart);
    this.controls.dispose();
  }
}
