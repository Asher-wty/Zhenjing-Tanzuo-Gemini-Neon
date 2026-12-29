import * as THREE from 'three';
import type {
  AudioTelemetry,
  CameraMode,
  ControlInput,
  GameMode,
  HUDState,
  PhotoModeState,
  RadioStationId,
  TuningConfig,
  WeatherPresetId,
} from '../types';
import { getCarById } from '../config/cars';
import {
  FAST_TRAVEL_POINTS,
  FESTIVAL_SPAWN,
  getRoadSampleAt,
  headingFromVector,
  queryWorldSurface,
} from '../world/worldMath';
import { WorldRenderer } from '../world/WorldRenderer';
import { buildCarRig, type CarMeshRig } from '../vehicles/CarBuilder';
import { VFXSystem } from '../vehicles/VFXSystem';
import { TrafficManager } from '../vehicles/TrafficManager';
import { InputManager } from '../physics/InputManager';
import { VehiclePhysics } from '../physics/VehiclePhysics';
import { RewindSystem } from '../physics/RewindSystem';
import { AIManager } from '../physics/AIDriver';
import { AudioEngine } from '../audio/AudioEngine';
import { HorizonHUD } from '../ui/HUD';
import { CameraRig } from './CameraRig';
import { PostProcessing } from './PostProcessing';
import { GameplayLoop } from './GameplayLoop';

const WEATHER_ORDER: readonly WeatherPresetId[] = [
  'sakura_sunset',
  'midnight_rain',
  'fuji_dawn',
  'alpine_noon',
  'cyber_typhoon',
];

const WEATHER_LABELS: Record<WeatherPresetId, { zh: string; en: string }> = {
  sakura_sunset: { zh: '樱花暮色', en: 'SAKURA SUNSET' },
  midnight_rain: { zh: '东京雨夜', en: 'MIDNIGHT RAIN' },
  fuji_dawn: { zh: '富士晨曦', en: 'FUJI DAWN' },
  alpine_noon: { zh: '晴空正午', en: 'ALPINE NOON' },
  cyber_typhoon: { zh: '赛博台风', en: 'CYBER TYPHOON' },
};

const WIND_DIR = new THREE.Vector3(0.75, 0.05, 0.65).normalize();

export interface HorizonDebugAPI {
  getState(): Record<string, unknown>;
  enterGame(): void;
  setMode(mode: GameMode): void;
  selectCar(carId: string): void;
  setWeather(preset: WeatherPresetId): void;
  setCameraMode(mode: CameraMode): void;
  startEvent(eventId: string): void;
  abandonEvent(): void;
  fastTravel(pointId: string): void;
  setRadio(stationId: RadioStationId): void;
  capturePhoto(): string;
  teleport(x: number, z: number, heading?: number): void;
}

declare global {
  interface Window {
    __HORIZON__?: HorizonDebugAPI;
  }
}

export class GameEngine {
  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly post: PostProcessing;
  private readonly world: WorldRenderer;
  private readonly vfx: VFXSystem;
  private readonly traffic: TrafficManager;
  private readonly input: InputManager;
  private readonly physics: VehiclePhysics;
  private readonly rewind: RewindSystem;
  private readonly aiManager: AIManager;
  private readonly audio: AudioEngine;
  private readonly cameraRig: CameraRig;
  private readonly gameplay: GameplayLoop;
  private readonly hud: HorizonHUD;

  private playerRig: CarMeshRig;
  private aiRigs = new Map<string, CarMeshRig>();

  private mode: GameMode = 'intro';
  private previousDrivingMode: GameMode = 'freeroam';
  private weather: WeatherPresetId = 'sakura_sunset';
  private isRewinding = false;
  private audioUnlocked = false;
  private photo: PhotoModeState;
  private lastSyncedEventId: string | null = null;
  private lastSyncedCheckpointIdx = -1;

  // Timing & FPS
  private rafId = 0;
  private running = false;
  private lastTimestamp = 0;
  private elapsedTime = 0;
  private fps = 60;
  private fpsAccum = 0;
  private fpsFrames = 0;
  private renderedFrameCount = 0;
  private onFirstFramesReady?: () => void;

  // Scratch vectors
  private readonly tmpPlayerPos = new THREE.Vector3();

  // Bound window listeners
  private readonly onResizeBound: () => void;
  private readonly onFirstGestureBound: () => void;
  private readonly onGlobalKeyBound: (e: KeyboardEvent) => void;

  constructor(
    canvas: HTMLCanvasElement,
    uiRoot: HTMLElement,
    onProgress?: (pct: number, label: string) => void
  ) {
    this.canvas = canvas;
    onProgress?.(22, 'INITIALIZING WEBGL2 RENDERER...');

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      powerPreference: 'high-performance',
      stencil: false,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(
      58,
      window.innerWidth / Math.max(1, window.innerHeight),
      0.18,
      4600
    );

    onProgress?.(42, 'SCULPTING MT. FUJI, WANGAN & HAKONE...');
    this.world = new WorldRenderer(this.scene, this.renderer);
    this.world.setWeather(this.weather);

    onProgress?.(60, 'CONFIGURING CINEMATIC POST-PROCESSING & VFX...');
    this.post = new PostProcessing(this.renderer, this.scene, this.camera);
    this.vfx = new VFXSystem(this.scene);
    this.traffic = new TrafficManager(this.scene);
    this.audio = new AudioEngine();
    this.rewind = new RewindSystem(6.5);
    this.aiManager = new AIManager();

    this.gameplay = new GameplayLoop({
      onSkillCombo: (tier) => this.audio.playSkillCombo(tier),
      onSkillBank: () => this.audio.playSkillBank(),
      onCountdownBeep: (go) => this.audio.playCountdownBeep(go),
      onCheckpoint: () => this.audio.playCheckpoint(),
      onSpeedTrapFlash: (pos) => {
        this.audio.playSpeedTrapFlash();
        this.vfx.spawnSpeedTrapFlash(pos);
      },
      onBoardSmash: (boardId, pos) => {
        this.world.triggerBoardSmash(boardId);
        this.vfx.spawnBoardSmashBurst(pos, '#a855f7');
        this.audio.playBonusBoardSmash();
        this.cameraRig.triggerShake(0.45);
      },
      onEventFinish: () => {
        this.audio.playSkillBank();
        this.world.clearEventCheckpoints();
      },
    });

    // Apply previously smashed bonus boards from LocalStorage
    this.world.setSmashedBoards(new Set(this.gameplay.profile.smashedBoardIds));

    onProgress?.(78, 'ASSEMBLING SUPERCAR & 120HZ PHYSICS...');
    const initialCar = getCarById(this.gameplay.profile.selectedCarId);
    const initialTuning = this.gameplay.getTuningForCar(initialCar.id);
    this.physics = new VehiclePhysics(initialCar, initialTuning);
    this.physics.resetTo(FESTIVAL_SPAWN.position, FESTIVAL_SPAWN.heading);
    this.physics.setWetness(this.world.isWet() ? 1 : 0);

    this.playerRig = buildCarRig(initialCar, initialTuning, true);
    this.scene.add(this.playerRig.root);
    this.playerRig.updateFromState(
      this.physics.getState(),
      0.016,
      0,
      this.isNightOrRain()
    );

    this.cameraRig = new CameraRig(this.camera, this.canvas);
    this.cameraRig.snapBehindVehicle(this.physics.getState());

    this.photo = this.createDefaultPhotoState();

    this.input = new InputManager({
      onCycleCamera: () => {
        if (this.isDrivingMode()) {
          this.cameraRig.cycleCameraMode();
          this.audio.playUIClick();
        }
      },
      onToggleGarage: () => this.toggleOverlayMode('garage'),
      onToggleMap: () => this.toggleOverlayMode('map'),
      onTogglePhotoMode: () => this.toggleOverlayMode('photo'),
      onCycleWeather: () => this.cycleWeather(),
      onCycleRadio: () => this.cycleRadio(),
      onToggleTelemetry: () => {
        if (this.isDrivingMode()) {
          this.hud.toggleTelemetry();
          this.audio.playUIClick();
        }
      },
      onToggleMute: () => this.toggleMute(),
      onInteractEvent: () => {
        if (this.mode === 'intro') {
          this.enterGame();
        } else if (this.mode === 'freeroam' && this.gameplay.nearbyEvent) {
          this.startEvent(this.gameplay.nearbyEvent.id);
        }
      },
      onResetCar: () => {
        if (this.isDrivingMode()) {
          this.resetCarOntoNearestRoad();
        }
      },
      onPauseOrBack: () => this.handleEscapeOrBack(),
      onToggleLanguage: () => {
        this.hud.toggleLanguage();
        this.audio.playUIClick();
      },
    });
    this.input.setGameplayEnabled(false);

    onProgress?.(92, 'MOUNTING MOTORSPORT HUD & RADIO...');
    this.hud = new HorizonHUD(uiRoot, {
      onStartGame: () => this.enterGame(),
      onSelectCar: (carId: string) => this.selectCar(carId),
      onUpdateTuning: (tuning: TuningConfig) => this.updateTuning(tuning),
      onSetWeather: (preset: WeatherPresetId) => this.setWeather(preset),
      onCycleCamera: () => {
        this.cameraRig.cycleCameraMode();
        this.audio.playUIClick();
      },
      onCycleRadio: () => this.cycleRadio(),
      onToggleMute: () => this.toggleMute(),
      onStartEvent: (eventId: string) => this.startEvent(eventId),
      onAbandonEvent: () => this.abandonEvent(),
      onFastTravel: (pointId: string) => this.fastTravel(pointId),
      onCloseOverlay: () => this.closeOverlay(),
      onOpenGarage: () => this.setOverlayMode('garage'),
      onOpenMap: () => this.setOverlayMode('map'),
      onOpenPhotoMode: () => this.setOverlayMode('photo'),
      onUpdatePhotoState: (patch: Partial<PhotoModeState>) => this.updatePhotoState(patch),
      onCapturePhoto: () => {
        this.capturePhoto();
      },
      onResetCar: () => this.resetCarOntoNearestRoad(),
    });

    this.onResizeBound = () => this.handleResize();
    this.onFirstGestureBound = () => this.unlockAudio();
    this.onGlobalKeyBound = (e) => this.handleGlobalKey(e);

    window.addEventListener('resize', this.onResizeBound);
    window.addEventListener('pointerdown', this.onFirstGestureBound, { passive: true });
    window.addEventListener('keydown', this.onFirstGestureBound, { passive: true });
    window.addEventListener('keydown', this.onGlobalKeyBound);

    this.installDebugHandle();
    onProgress?.(100, 'READY — ENTER HORIZON VI: FUJI APEX');
  }

  private createDefaultPhotoState(): PhotoModeState {
    const pos = this.physics.getState().position;
    return {
      active: false,
      cameraPos: { x: pos.x, y: pos.y + 2, z: pos.z + 6 },
      targetPos: { x: pos.x, y: pos.y + 0.9, z: pos.z },
      yaw: 0,
      pitch: -0.1,
      distance: 6,
      heightOffset: 1.5,
      fov: 46,
      roll: 0,
      exposure: 1.05,
      contrast: 1.08,
      saturation: 1.12,
      vignette: 0.3,
      bloomBoost: 0.15,
      filterPreset: 'none',
      hideHud: false,
      showRuleOfThirds: true,
      weatherOverride: null,
      timeOfDayOverride: null,
    };
  }

  public start(onFirstFramesReady?: () => void): void {
    if (this.running) return;
    this.running = true;
    this.onFirstFramesReady = onFirstFramesReady;
    this.lastTimestamp = performance.now();
    this.rafId = requestAnimationFrame((ts) => this.tick(ts));
  }

  private tick(timestamp: number): void {
    if (!this.running) return;
    this.rafId = requestAnimationFrame((ts) => this.tick(ts));

    const rawDt = (timestamp - this.lastTimestamp) / 1000;
    this.lastTimestamp = timestamp;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

    // FPS meter
    this.fpsAccum += rawDt;
    this.fpsFrames++;
    if (this.fpsAccum >= 0.4) {
      this.fps = Math.round(this.fpsFrames / this.fpsAccum);
      this.fpsAccum = 0;
      this.fpsFrames = 0;
    }

    const frozen = this.mode === 'photo';
    if (!frozen) {
      this.elapsedTime += dt;
    }

    const activeWeather =
      this.mode === 'photo' && this.photo.weatherOverride
        ? this.photo.weatherOverride
        : this.weather;
    const isNightOrRain =
      activeWeather === 'midnight_rain' ||
      activeWeather === 'cyber_typhoon' ||
      activeWeather === 'sakura_sunset';

    const inputState = this.input.poll(dt);
    const carSpec = getCarById(this.gameplay.profile.selectedCarId);
    const tuning = this.gameplay.getTuningForCar(carSpec.id);

    // 1. Physics / Rewind / AI / Traffic Simulation
    if (this.isDrivingMode()) {
      const inCountdown =
        this.gameplay.race.active && this.gameplay.race.phase === 'countdown';
      const inFinished =
        this.gameplay.race.active && this.gameplay.race.phase === 'finished';

      // Handle Time Rewind (`R` held while driving outside countdown/finish)
      if (inputState.rewind && !inCountdown && !inFinished && this.rewind.canRewind()) {
        if (!this.isRewinding) {
          this.isRewinding = true;
          this.audio.playRewindLoop(true);
        }
        const frame = this.rewind.stepRewind(dt);
        if (frame) {
          this.physics.applyRewindFrame(frame);
        }
      } else {
        if (this.isRewinding) {
          this.isRewinding = false;
          this.audio.playRewindLoop(false);
        }

        // During race countdown, allow engine revving with brakes held!
        const effectiveInput: ControlInput = inCountdown
          ? {
              ...inputState,
              brake: 1,
              handbrake: 1,
              steer: 0,
              nitro: false,
            }
          : inFinished
            ? {
                throttle: 0,
                brake: 0.85,
                steer: 0,
                handbrake: 0.4,
                nitro: false,
                shiftUp: false,
                shiftDown: false,
                rewind: false,
                lookBack: false,
              }
            : inputState;

        // Manual gear paddle shifts
        if (!inCountdown && !inFinished && tuning.transmission === 'manual') {
          if (this.input.consumeShiftUp()) effectiveInput.shiftUp = true;
          if (this.input.consumeShiftDown()) effectiveInput.shiftDown = true;
        }

        const trafficVehicles =
          this.mode === 'freeroam' ? this.traffic.getVehicles() : [];
        const activeAiCars =
          this.mode === 'race' ? this.aiManager.getCars() : [];

        const events = this.physics.step(
          dt,
          effectiveInput,
          trafficVehicles,
          activeAiCars
        );

        // Step Audio / VFX / Haptics reactions from physics events
        if (events.shifted) {
          this.audio.playShiftSound(events.shifted === 'up');
        }
        if (events.backfired) {
          this.audio.triggerBackfire(0.9);
        }
        if (events.collisionIntensity > 0.08 && events.collisionPos && events.collisionNormal) {
          this.audio.playCollision(events.collisionIntensity);
          this.vfx.spawnCollisionSparks(
            events.collisionPos,
            events.collisionNormal,
            events.collisionIntensity
          );
          this.cameraRig.triggerShake(events.collisionIntensity * 0.9);
          this.input.triggerRumble(
            Math.min(1, events.collisionIntensity),
            Math.min(1, events.collisionIntensity * 0.7),
            160
          );
          this.gameplay.handleCollision(events.collisionIntensity);
        }
        if (events.landedImpact > 0.25) {
          this.cameraRig.triggerShake(Math.min(0.8, events.landedImpact * 0.6));
          this.input.triggerRumble(0.5, 0.3, 110);
        }

        const curState = this.physics.getState();

        // Update AI Racers during Race mode
        const activeEvent = this.gameplay.getActiveEvent();
        if (this.mode === 'race' && activeEvent) {
          this.aiManager.update(
            dt,
            curState,
            activeEvent,
            this.gameplay.race.phase === 'running',
            this.world.isWet() ? 1 : 0
          );
          this.syncAIRigs(dt, isNightOrRain);
        }

        // Record rewind buffer in active driving
        if (!inCountdown && !inFinished) {
          this.rewind.record(curState, dt);
        }

        // Update Gameplay Progression (Skill Chain, Checkpoints, Speed Traps, Drift Zones, Boards)
        this.gameplay.update(
          dt,
          curState,
          trafficVehicles,
          activeAiCars,
          this.mode === 'freeroam'
        );

        // Sync active checkpoint gate visuals only when checkpoint changes
        if (
          activeEvent &&
          this.gameplay.race.active &&
          this.gameplay.race.phase !== 'finished'
        ) {
          if (
            this.lastSyncedEventId !== activeEvent.id ||
            this.lastSyncedCheckpointIdx !== this.gameplay.race.currentCheckpoint
          ) {
            this.lastSyncedEventId = activeEvent.id;
            this.lastSyncedCheckpointIdx = this.gameplay.race.currentCheckpoint;
            this.world.setActiveEventCheckpoints(
              activeEvent.checkpoints,
              this.gameplay.race.currentCheckpoint
            );
          }
        }
      }
    } else if (this.isRewinding) {
      this.isRewinding = false;
      this.audio.playRewindLoop(false);
    }

    const playerState = this.physics.getState();
    this.tmpPlayerPos.set(
      playerState.position.x,
      playerState.position.y,
      playerState.position.z
    );

    // 2. Traffic updates (enabled in Intro & Freeroam)
    this.traffic.setEnabled(this.mode === 'freeroam' || this.mode === 'intro');
    if (!frozen && (this.mode === 'freeroam' || this.mode === 'intro')) {
      this.traffic.update(dt, this.tmpPlayerPos, isNightOrRain);
    }

    // 3. Player Car Visual Rig & VFX
    const activeCamMode = this.cameraRig.getCameraMode();
    const isMountedCam =
      this.isDrivingMode() &&
      (activeCamMode === 'hood' ||
        activeCamMode === 'bumper' ||
        activeCamMode === 'cockpit');
    this.playerRig.root.userData.cameraMode = activeCamMode;
    this.playerRig.root.userData.hideHeadlightCones = isMountedCam;

    if (!frozen) {
      this.playerRig.updateFromState(playerState, dt, this.elapsedTime, isNightOrRain);
      this.applyMountedCameraRigVisibility(isMountedCam);
      this.vfx.update(
        dt,
        this.elapsedTime,
        playerState,
        this.playerRig,
        this.world.isWet(),
        WIND_DIR
      );
    } else {
      this.applyMountedCameraRigVisibility(false);
    }

    // 4. Camera Rig
    this.cameraRig.update(
      dt,
      this.elapsedTime,
      this.mode,
      playerState,
      this.playerRig,
      this.isDrivingMode() ? inputState.lookBack : false,
      this.photo
    );

    // 5. World Environment, Sky, Weather, Shadows & Radio Beat Sync
    const beatPhase = this.audio.radio.getBeatPhase();
    this.world.update(
      frozen ? 0 : dt,
      this.elapsedTime,
      this.camera.position,
      this.tmpPlayerPos,
      playerState.speedKmh,
      beatPhase
    );

    // 6. Audio Telemetry Sync
    this.updateAudio(dt, playerState, carSpec);

    // 7. Post-Processing & Render
    this.post.update(
      {
        elapsedTime: this.elapsedTime,
        speedKmh: playerState.speedKmh,
        boost: playerState.boost,
        isRewinding: this.isRewinding,
        damageFlash: playerState.damageFlash,
        weather: activeWeather,
        photo: this.photo,
      },
      dt
    );
    this.post.render();

    // 8. HUD Update
    const hudState: HUDState = {
      mode: this.mode,
      car: carSpec,
      vehicle: playerState,
      tuning,
      weather: activeWeather,
      cameraMode: this.cameraRig.getCameraMode(),
      skillChain: this.gameplay.skillChain,
      race: this.gameplay.race,
      profile: this.gameplay.profile,
      radio: this.audio.radio.getStationInfo(),
      radioBeatPhase: beatPhase,
      aiCars: this.mode === 'race' ? this.aiManager.getCars() : [],
      isRewinding: this.isRewinding,
      rewindCharge: this.rewind.getCharge(),
      nearbyEvent: this.gameplay.nearbyEvent,
      activeZone: this.gameplay.activeZone,
      toasts: this.gameplay.toasts,
      fps: this.fps,
      muted: this.audio.isMuted(),
      photo: this.photo,
      smashedBoardIds: this.gameplay.profile.smashedBoardIds,
    };
    this.hud.update(hudState, dt);

    // Notify splash screen fade-out after 2 warm frames
    if (this.renderedFrameCount < 3) {
      this.renderedFrameCount++;
      if (this.renderedFrameCount === 2 && this.onFirstFramesReady) {
        const cb = this.onFirstFramesReady;
        this.onFirstFramesReady = undefined;
        cb();
      }
    }
  }

  private updateAudio(
    dt: number,
    state: ReturnType<VehiclePhysics['getState']>,
    carSpec: ReturnType<typeof getCarById>
  ): void {
    const surface = queryWorldSurface(
      state.position.x,
      state.position.z,
      state.position.y + 0.5
    );
    let maxSkid = 0;
    for (let i = 0; i < state.wheels.length; i++) {
      if (state.wheels[i].skidIntensity > maxSkid) {
        maxSkid = state.wheels[i].skidIntensity;
      }
    }

    const inMenu =
      this.mode === 'garage' ||
      this.mode === 'map' ||
      this.mode === 'photo' ||
      (this.gameplay.race.active && this.gameplay.race.phase === 'countdown');
    this.audio.radio.setDucked(inMenu || this.isRewinding);

    const telemetry: AudioTelemetry = {
      speedKmh: this.isDrivingMode() ? state.speedKmh : 0,
      rpm: this.isDrivingMode() ? state.rpm : carSpec.idleRpm,
      idleRpm: carSpec.idleRpm,
      redlineRpm: carSpec.redlineRpm,
      throttle: this.isDrivingMode() ? state.throttle : 0,
      brake: this.isDrivingMode() ? state.brake : 0,
      gear: state.gear,
      engineType: carSpec.engineType,
      turboPsi: this.isDrivingMode() ? state.turboPsi : 0,
      turboMaxPsi: carSpec.turboPsiMax,
      slipIntensity: this.isDrivingMode() ? maxSkid : 0,
      surfaceType: surface.surfaceType,
      isWet: this.world.isWet(),
      airborne: state.airborne,
      revLimiter: this.isDrivingMode() ? state.revLimiterHit : false,
      nitroActive: this.isDrivingMode() ? state.boost > 0.1 : false,
      isUnderBridge: surface.isUnderBridge,
      masterMuted: this.audio.isMuted() || this.mode === 'photo',
    };
    this.audio.update(telemetry, dt);
  }

  private syncAIRigs(dt: number, isNightOrRain: boolean): void {
    const cars = this.aiManager.getCars();
    for (let i = 0; i < cars.length; i++) {
      const ai = cars[i];
      let rig = this.aiRigs.get(ai.id);
      if (!rig) {
        const spec = getCarById(ai.carId);
        const aiTuning: TuningConfig = {
          ...this.gameplay.getTuningForCar(spec.id),
          paintColor: ai.color,
          underglowEnabled: isNightOrRain,
        };
        rig = buildCarRig(spec, aiTuning, false);
        this.scene.add(rig.root);
        this.aiRigs.set(ai.id, rig);
      }
      rig.updateFromState(ai.state, dt, this.elapsedTime, isNightOrRain);
    }
  }

  private applyMountedCameraRigVisibility(hideCones: boolean): void {
    const maybeToggle = (
      this.playerRig as CarMeshRig & {
        setHeadlightConesVisible?: (visible: boolean) => void;
      }
    ).setHeadlightConesVisible;
    if (typeof maybeToggle === 'function') {
      maybeToggle(!hideCones);
      return;
    }
    if (!hideCones) return;
    // Fallback: suppress any volumetric headlight cone child meshes during Hood/Bumper/Cockpit cams
    this.playerRig.bodyGroup.traverse((obj) => {
      if (
        obj.userData.isHeadlightCone ||
        obj.name.toLowerCase().includes('headlightcone')
      ) {
        obj.visible = false;
      }
    });
  }

  private clearAIRigs(): void {
    for (const rig of this.aiRigs.values()) {
      this.scene.remove(rig.root);
      rig.dispose();
    }
    this.aiRigs.clear();
  }

  private isDrivingMode(): boolean {
    return (
      this.mode === 'freeroam' ||
      this.mode === 'race' ||
      this.mode === 'drift' ||
      this.mode === 'time_attack'
    );
  }

  private isNightOrRain(): boolean {
    return (
      this.weather === 'midnight_rain' ||
      this.weather === 'cyber_typhoon' ||
      this.weather === 'sakura_sunset'
    );
  }

  private unlockAudio(): void {
    if (this.audioUnlocked) {
      void this.audio.resume();
      return;
    }
    if (this.audio.init()) {
      this.audioUnlocked = true;
      this.audio.radio.setStation('pulse');
    }
  }

  // -------------------------------------------------------------------------
  // Public Actions (wired from HUD, Hotkeys, and Debug API)
  // -------------------------------------------------------------------------

  public enterGame(): void {
    this.unlockAudio();
    this.audio.playUIClick();
    this.mode = 'freeroam';
    this.previousDrivingMode = 'freeroam';
    this.input.setGameplayEnabled(true);
    this.cameraRig.snapBehindVehicle(this.physics.getState());
    this.gameplay.pushToast(
      'WELCOME TO HORIZON VI: FUJI APEX',
      'WASD 驾驶 · 空格 漂移 · Shift 氮气 · R 时光倒流 · G 车库 · M 地图',
      '#ff2e88',
      undefined,
      6.0
    );
  }

  public selectCar(carId: string): void {
    const spec = getCarById(carId);
    const tuning = this.gameplay.getTuningForCar(spec.id);
    this.gameplay.setSelectedCar(spec.id);

    this.scene.remove(this.playerRig.root);
    this.playerRig.dispose();

    this.physics.setCar(spec, tuning, true);
    this.playerRig = buildCarRig(spec, tuning, true);
    this.scene.add(this.playerRig.root);
    this.playerRig.updateFromState(
      this.physics.getState(),
      0.016,
      this.elapsedTime,
      this.isNightOrRain()
    );
    this.vfx.clearSkidmarks();
    this.audio.playUIClick();
  }

  public updateTuning(tuning: TuningConfig): void {
    const carId = this.gameplay.profile.selectedCarId;
    this.gameplay.setCarTuning(carId, tuning);
    this.physics.setTuning(tuning);
    this.playerRig.applyTuning(tuning);
  }

  public setWeather(preset: WeatherPresetId): void {
    this.weather = preset;
    this.world.setWeather(preset);
    this.physics.setWetness(this.world.isWet() ? 1 : 0);
    const lbl = WEATHER_LABELS[preset];
    this.gameplay.pushToast(
      `${lbl.zh} · ${lbl.en}`,
      this.world.isWet() ? '湿滑路面模式 · WET GRIP ACTIVE' : '极速干燥路面 · DRY GRIP',
      '#00e5ff',
      undefined,
      3.0
    );
  }

  public cycleWeather(): void {
    const idx = WEATHER_ORDER.indexOf(this.weather);
    const next = WEATHER_ORDER[(idx + 1) % WEATHER_ORDER.length];
    this.setWeather(next);
    this.audio.playUIClick();
  }

  public cycleRadio(): void {
    this.unlockAudio();
    const info = this.audio.radio.nextStation();
    this.audio.playUIClick();
    this.gameplay.pushToast(
      `RADIO · ${info.name}`,
      `${info.trackTitle} — ${info.artist}`,
      info.accentColor,
      undefined,
      3.0
    );
  }

  public toggleMute(): void {
    this.audio.setMuted(!this.audio.isMuted());
  }

  public startEvent(eventId: string): void {
    this.unlockAudio();
    const def = this.gameplay.startEvent(eventId);
    if (!def) return;

    this.clearAIRigs();
    this.aiManager.clear();
    this.rewind.clear();
    this.vfx.clearSkidmarks();

    // Place player on starting grid
    const gridPos = {
      x: def.startPos.x,
      y: def.startPos.y + 0.35,
      z: def.startPos.z,
    };
    this.physics.resetTo(gridPos, def.startHeading);

    // Spawn 7 AI Drivatars for full circuit race
    if (def.type === 'race') {
      this.aiManager.spawnRaceField(def, this.gameplay.profile.selectedCarId, 7);
      this.syncAIRigs(0.016, this.isNightOrRain());
    }

    const initialCp = 1 % def.checkpoints.length;
    this.lastSyncedEventId = def.id;
    this.lastSyncedCheckpointIdx = initialCp;
    this.world.setActiveEventCheckpoints(def.checkpoints, initialCp);

    this.mode = def.type;
    this.previousDrivingMode = def.type;
    this.photo.active = false;
    this.input.setGameplayEnabled(true);
    this.cameraRig.snapBehindVehicle(this.physics.getState());
    this.audio.playUIClick();
  }

  public abandonEvent(): void {
    this.gameplay.abandonEvent();
    this.aiManager.clear();
    this.clearAIRigs();
    this.lastSyncedEventId = null;
    this.lastSyncedCheckpointIdx = -1;
    this.world.clearEventCheckpoints();
    this.mode = 'freeroam';
    this.previousDrivingMode = 'freeroam';
    this.input.setGameplayEnabled(true);
    this.audio.playUIClick();
  }

  public fastTravel(pointId: string): void {
    const pt = FAST_TRAVEL_POINTS.find((p) => p.id === pointId);
    if (!pt) return;

    if (this.gameplay.race.active) {
      this.abandonEvent();
    }
    this.physics.resetTo(pt.position, pt.heading);
    this.rewind.clear();
    this.vfx.clearSkidmarks();
    this.mode = 'freeroam';
    this.previousDrivingMode = 'freeroam';
    this.photo.active = false;
    this.input.setGameplayEnabled(true);
    this.cameraRig.snapBehindVehicle(this.physics.getState());
    this.audio.playCheckpoint();
    this.gameplay.pushToast(
      `FAST TRAVEL · ${pt.nameZh}`,
      pt.name,
      '#00e5ff',
      undefined,
      3.5
    );
  }

  public resetCarOntoNearestRoad(): void {
    const cur = this.physics.getState();
    const surf = queryWorldSurface(cur.position.x, cur.position.z, cur.position.y + 2);
    const sample = getRoadSampleAt(surf.nearestRoadId, surf.nearestSplineT);
    const heading = headingFromVector(sample.tangent.x, sample.tangent.z);
    this.physics.resetTo(
      { x: sample.pos.x, y: sample.pos.y + 0.4, z: sample.pos.z },
      heading
    );
    this.cameraRig.snapBehindVehicle(this.physics.getState());
    this.audio.playUIClick();
  }

  private setOverlayMode(target: 'garage' | 'map' | 'photo'): void {
    if (this.mode === 'intro') return;
    if (this.isDrivingMode()) {
      this.previousDrivingMode = this.mode;
    }

    if (target === 'garage') {
      this.cameraRig.enterGarageMode(this.physics.getState());
    } else if (target === 'photo') {
      this.photo.active = true;
      this.photo.hideHud = false;
      this.photo.weatherOverride = null;
      this.photo.timeOfDayOverride = null;
      this.cameraRig.enterPhotoMode(this.physics.getState(), this.photo);
    } else {
      this.photo.active = false;
    }

    this.mode = target;
    this.input.setGameplayEnabled(false);
    this.audio.playUIClick();
  }

  private toggleOverlayMode(target: 'garage' | 'map' | 'photo'): void {
    if (this.mode === target) {
      this.closeOverlay();
    } else {
      this.setOverlayMode(target);
    }
  }

  public closeOverlay(): void {
    if (this.mode === 'photo') {
      this.photo.active = false;
      this.photo.hideHud = false;
      this.world.setTimeOfDayOverride(null);
      if (this.photo.weatherOverride) {
        this.world.setWeather(this.weather);
        this.photo.weatherOverride = null;
      }
    }
    this.mode = this.previousDrivingMode;
    this.input.setGameplayEnabled(true);
    this.audio.playUIClick();
  }

  private handleEscapeOrBack(): void {
    if (this.mode === 'garage' || this.mode === 'map' || this.mode === 'photo') {
      this.closeOverlay();
    } else if (
      this.mode === 'race' ||
      this.mode === 'drift' ||
      this.mode === 'time_attack'
    ) {
      this.abandonEvent();
    }
  }

  private updatePhotoState(patch: Partial<PhotoModeState>): void {
    Object.assign(this.photo, patch);
    if ('weatherOverride' in patch) {
      this.world.setWeather(this.photo.weatherOverride ?? this.weather);
    }
    if ('timeOfDayOverride' in patch) {
      this.world.setTimeOfDayOverride(this.photo.timeOfDayOverride);
    }
  }

  public capturePhoto(): string {
    this.audio.playShutterClick();
    // Synchronously render a clean frame right before reading canvas bytes
    this.post.render();
    const dataUrl = this.renderer.domElement.toDataURL('image/png');
    try {
      const a = document.createElement('a');
      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      a.href = dataUrl;
      a.download = `horizon-vi-fuji-apex-${stamp}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch {
      // Ignore headless download restrictions
    }
    this.gameplay.pushToast(
      'PHOTO CAPTURED!',
      '高清摄影大片已保存为 PNG',
      '#ff2e88',
      undefined,
      3.5
    );
    return dataUrl;
  }

  private handleGlobalKey(e: KeyboardEvent): void {
    const isButton =
      e.target instanceof HTMLElement && e.target.tagName === 'BUTTON';
    if (this.mode === 'intro' && e.code === 'Space' && !isButton) {
      e.preventDefault();
      this.enterGame();
    } else if (this.mode === 'photo' && e.code === 'KeyH') {
      this.photo.hideHud = !this.photo.hideHud;
    }
  }

  private handleResize(): void {
    const w = window.innerWidth;
    const h = Math.max(1, window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h, false);
    this.post.resize(w, h);
  }

  private installDebugHandle(): void {
    window.__HORIZON__ = {
      getState: () => {
        const st = this.physics.getState();
        return {
          mode: this.mode,
          fps: this.fps,
          carId: this.gameplay.profile.selectedCarId,
          weather: this.weather,
          cameraMode: this.cameraRig.getCameraMode(),
          speedKmh: Math.round(st.speedKmh),
          rpm: Math.round(st.rpm),
          gear: st.gear,
          biome: st.currentBiome,
          position: st.position,
          heading: st.heading,
          isDrifting: st.isDrifting,
          driftAngleDeg: Math.round(st.driftAngleDeg),
          airborne: st.airborne,
          credits: this.gameplay.profile.credits,
          level: this.gameplay.profile.level,
          smashedBoards: this.gameplay.profile.smashedBoardIds.length,
          ...this.post.getSceneStats(),
        };
      },
      enterGame: () => this.enterGame(),
      setMode: (mode: GameMode) => {
        if (mode === 'garage' || mode === 'map' || mode === 'photo') {
          this.setOverlayMode(mode);
        } else if (mode === 'freeroam') {
          this.closeOverlay();
          if (this.gameplay.race.active) this.abandonEvent();
        } else {
          this.mode = mode;
        }
      },
      selectCar: (carId: string) => this.selectCar(carId),
      setWeather: (preset: WeatherPresetId) => this.setWeather(preset),
      setCameraMode: (mode: CameraMode) => this.cameraRig.setCameraMode(mode),
      startEvent: (eventId: string) => this.startEvent(eventId),
      abandonEvent: () => this.abandonEvent(),
      fastTravel: (pointId: string) => this.fastTravel(pointId),
      setRadio: (stationId: RadioStationId) => {
        this.unlockAudio();
        this.audio.radio.setStation(stationId);
      },
      capturePhoto: () => this.capturePhoto(),
      teleport: (x: number, z: number, heading?: number) => {
        const surf = queryWorldSurface(x, z);
        const h =
          heading ??
          headingFromVector(surf.roadTangent.x, surf.roadTangent.z);
        this.physics.resetTo({ x, y: surf.groundY + 0.4, z }, h);
        this.cameraRig.snapBehindVehicle(this.physics.getState());
      },
    };
  }

  public dispose(): void {
    this.running = false;
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.onResizeBound);
    window.removeEventListener('pointerdown', this.onFirstGestureBound);
    window.removeEventListener('keydown', this.onFirstGestureBound);
    window.removeEventListener('keydown', this.onGlobalKeyBound);

    this.gameplay.saveProfileNow();
    this.clearAIRigs();
    this.playerRig.dispose();
    this.world.dispose();
    this.vfx.dispose();
    this.traffic.dispose();
    this.input.dispose();
    this.cameraRig.dispose();
    this.post.dispose();
    this.hud.dispose();
    this.audio.dispose();
    this.renderer.dispose();
  }
}
