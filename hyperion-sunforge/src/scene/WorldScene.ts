import * as THREE from 'three';
import {
  ATMOSPHERE_PALETTES,
  createInitialSimulationState,
  type AtmosphereMoodId,
  type AtmospherePalette,
  type CameraPresetId,
  type ExperienceMode,
  type OverridableParamKey,
  type ProceduralTextureSet,
  type SimulationState,
  type TelemetryStats,
} from '../types';
import { createProceduralEnvironment, createProceduralTextures } from './textures';
import { Megastructure } from './megastructure';
import { CloudSea, SkyDome, StarCore } from './atmosphere';
import { VfxSystem } from './vfx';
import { CinematicComposer } from './postprocessing';
import { ACTS, CinematicDirector, IGNITION_TIME, TIMELINE_DURATION } from '../director/CinematicDirector';
import { SoundEngine } from '../audio/SoundEngine';
import { HudController } from '../ui/HudController';

export interface HyperionDebugHandle {
  setTime(seconds: number, pause?: boolean): void;
  setAct(actIndex: number): void;
  setMood(mood: AtmosphereMoodId): void;
  setMode(mode: ExperienceMode): void;
  setPreset(preset: CameraPresetId, instant?: boolean): void;
  triggerIgnition(instant?: boolean): void;
  setConsoleOpen(open: boolean): void;
  setPhotoMode(enabled: boolean): void;
  setPlaying(playing: boolean): void;
  setParams(patch: Partial<SimulationState>): void;
  resetOverrides(): void;
  getStats(): TelemetryStats;
  getState(): SimulationState;
}

declare global {
  interface Window {
    __HYPERION__?: HyperionDebugHandle;
  }
}

const OVERRIDABLE_KEYS: readonly OverridableParamKey[] = [
  'solarPower',
  'ringAlignment',
  'petalAperture',
  'cloudStorm',
  'timeScale',
  'bloomStrength',
  'anamorphicStrength',
];

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export class WorldScene {
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly fog: THREE.FogExp2;

  private readonly textures: ProceduralTextureSet;
  private readonly envCache = new Map<AtmosphereMoodId, THREE.Texture>();

  private readonly megastructure: Megastructure;
  private readonly starCore: StarCore;
  private readonly cloudSea: CloudSea;
  private readonly skyDome: SkyDome;
  private readonly vfx: VfxSystem;
  private readonly composer: CinematicComposer;
  private readonly director: CinematicDirector;
  private readonly sound: SoundEngine;
  private readonly hud: HudController;

  // Dynamic Cinema Lighting Rig
  private readonly starKeyLight: THREE.PointLight;
  private readonly starHotLight: THREE.PointLight;
  private readonly rimDirLight: THREE.DirectionalLight;
  private readonly zenithFillLight: THREE.DirectionalLight;
  private readonly cloudBounceLight: THREE.PointLight;
  private readonly hemiLight: THREE.HemisphereLight;

  private readonly state: SimulationState;
  private readonly stats: TelemetryStats;

  // Pointer tracking & click raycasting
  private readonly pointerNdc = new THREE.Vector2(0, 0);
  private readonly smoothedPointer = new THREE.Vector2(0, 0);
  private readonly raycaster = new THREE.Raycaster();
  private pointerDownInfo: { x: number; y: number; time: number; button: number } | null = null;

  // Working colors (avoid per-frame allocations)
  private readonly tmpColorA = new THREE.Color();
  private readonly tmpColorB = new THREE.Color();

  // Loop & telemetry timing
  private rafId: number | null = null;
  private lastFrameTime = 0;
  private elapsed = 0;
  private smoothedFps = 60;
  private disposed = false;

  // Resize observer & bound event handlers
  private readonly resizeObserver: ResizeObserver | null;
  private readonly boundOnResize: () => void;
  private readonly boundOnPointerMove: (e: PointerEvent) => void;
  private readonly boundOnPointerDown: (e: PointerEvent) => void;
  private readonly boundOnPointerUp: (e: PointerEvent) => void;
  private readonly boundOnContextLost: (e: Event) => void;

  constructor(container: HTMLElement) {
    this.container = container;
    this.state = createInitialSimulationState(TIMELINE_DURATION);

    const width = Math.max(container.clientWidth || window.innerWidth, 1);
    const height = Math.max(container.clientHeight || window.innerHeight, 1);
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);

    this.stats = {
      fps: 60,
      triangles: 0,
      drawCalls: 0,
      resolution: `${width}×${height}`,
    };

    // 1. High-performance cinema WebGLRenderer (composer handles 4x MSAA + ACES OutputPass)
    this.renderer = new THREE.WebGLRenderer({
      antialias: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
      stencil: false,
    });
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(width, height, false);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = ATMOSPHERE_PALETTES[this.state.mood].exposure;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.info.autoReset = false;

    const canvas = this.renderer.domElement;
    canvas.className = 'hyperion-canvas';
    canvas.style.position = 'absolute';
    canvas.style.inset = '0';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    canvas.style.touchAction = 'none';
    this.container.appendChild(canvas);

    // 2. Scene, atmospheric fog & perspective camera
    const initialPalette = this.getActivePalette();
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(initialPalette.skyZenith);
    this.fog = new THREE.FogExp2(initialPalette.fogColor, 0.0022);
    this.scene.fog = this.fog;

    this.camera = new THREE.PerspectiveCamera(46, width / height, 0.5, 1100);
    this.camera.position.set(16.8, 11.4, 58.2);
    this.camera.lookAt(0, 5.5, 0);

    // 3. Procedural PBR textures + cached PMREM HDR IBL environment
    this.textures = createProceduralTextures();
    this.applyEnvironmentMood(this.state.mood);

    // 4. Dynamic Cinema Lighting Rig (disciplined HDR headroom — zero dais glare puddle)
    this.starKeyLight = new THREE.PointLight(initialPalette.starCoreMid, 135, 148, 1.48);
    this.starKeyLight.position.set(0, 0, 0);
    this.scene.add(this.starKeyLight);

    this.starHotLight = new THREE.PointLight(initialPalette.starCoreHot, 48, 40, 1.75);
    this.starHotLight.position.set(0, 0.3, 0);
    this.scene.add(this.starHotLight);

    // Opposing stratospheric cool ion rim light (carves silhouettes even in Act I Eclipse)
    this.rimDirLight = new THREE.DirectionalLight(initialPalette.rimLight, 1.3);
    this.rimDirLight.position.set(-48, 34, -56);
    this.scene.add(this.rimDirLight);

    // Elevated architectural specular key fill
    this.zenithFillLight = new THREE.DirectionalLight(initialPalette.accentGold, 0.56);
    this.zenithFillLight.position.set(34, 62, 42);
    this.scene.add(this.zenithFillLight);

    // Upward molten cloud-cauldron bounce light beneath the citadel
    this.cloudBounceLight = new THREE.PointLight(initialPalette.cloudLit, 46, 92, 1.42);
    this.cloudBounceLight.position.set(0, -23.5, 0);
    this.scene.add(this.cloudBounceLight);

    // Atmospheric ambient hemisphere bounce
    this.hemiLight = new THREE.HemisphereLight(
      initialPalette.skyHorizon,
      initialPalette.cloudLit,
      initialPalette.ambientIntensity
    );
    this.scene.add(this.hemiLight);

    // 5. Instantiate all 3D world modules
    this.skyDome = new SkyDome();
    this.cloudSea = new CloudSea();
    this.starCore = new StarCore();
    this.megastructure = new Megastructure(this.textures);
    this.megastructure.group.updateMatrixWorld(true);
    this.vfx = new VfxSystem(this.megastructure.getAnchorPoints());

    this.scene.add(
      this.skyDome.group,
      this.cloudSea.group,
      this.megastructure.group,
      this.starCore.group,
      this.vfx.group
    );

    // 6. IMAX Anamorphic HDR Post-Processing Pipeline
    this.composer = new CinematicComposer(this.renderer, this.scene, this.camera);
    this.composer.setSize(width, height);

    // 7. Procedural Web Audio Engine
    this.sound = new SoundEngine();

    // 8. 5-Act Film Director & Free-Explore Camera Controller
    this.director = new CinematicDirector(this.camera, canvas, {
      onIgnitionTrigger: () => {
        this.vfx.triggerShockwave();
        this.sound.triggerIgnitionDrop();
      },
      onActChange: () => {
        // Subtle spatial cue handled smoothly through HUD crossfade & score progression
      },
    });

    // 9. Editorial Cinema HUD Controller
    this.hud = new HudController(this.container, ACTS, {
      onStartDirector: () => this.startDirectorExperience(),
      onStartExplore: () => this.startExploreExperience(),
      onTogglePlay: () => {
        this.state.playing = !this.state.playing;
        this.sound.triggerResonanceChime();
      },
      onSeekTime: (seconds) => this.seekTime(seconds, false),
      onSelectAct: (actIndex) => this.selectAct(actIndex),
      onSetMode: (mode) => this.setMode(mode),
      onSelectMood: (mood) => {
        this.setMood(mood);
        this.sound.triggerResonanceChime();
      },
      onSelectCameraPreset: (preset) => {
        this.setPreset(preset, false);
        this.sound.triggerResonanceChime();
      },
      onParamChange: (patch) => this.applyParamPatch(patch),
      onResetOverrides: () => {
        this.resetOverrides();
        this.sound.triggerResonanceChime();
      },
      onTriggerIgnition: () => this.triggerIgnition(false),
      onToggleAudio: () => this.toggleAudio(),
      onCaptureScreenshot: () => this.captureScreenshot(),
    });

    // 10. Event listeners & responsive resize observer
    this.boundOnResize = () => this.handleResize();
    this.boundOnPointerMove = (e: PointerEvent) => this.handlePointerMove(e);
    this.boundOnPointerDown = (e: PointerEvent) => this.handlePointerDown(e);
    this.boundOnPointerUp = (e: PointerEvent) => this.handlePointerUp(e);
    this.boundOnContextLost = (e: Event) => {
      e.preventDefault();
    };

    window.addEventListener('resize', this.boundOnResize);
    window.addEventListener('pointermove', this.boundOnPointerMove, { passive: true });
    canvas.addEventListener('pointerdown', this.boundOnPointerDown);
    canvas.addEventListener('pointerup', this.boundOnPointerUp);
    canvas.addEventListener('webglcontextlost', this.boundOnContextLost);

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.handleResize());
      this.resizeObserver.observe(this.container);
    } else {
      this.resizeObserver = null;
    }

    // 11. Expose deterministic QA & director debug handle
    this.installDebugHandle();

    // Prime initial Intro poster frame immediately before first RAF
    this.stepAndRender(0);
    this.startLoop();
  }

  private getActivePalette(): AtmospherePalette {
    return ATMOSPHERE_PALETTES[this.state.mood];
  }

  private getEnvironmentForMood(mood: AtmosphereMoodId): THREE.Texture {
    const cached = this.envCache.get(mood);
    if (cached) return cached;
    const tex = createProceduralEnvironment(this.renderer, ATMOSPHERE_PALETTES[mood]);
    this.envCache.set(mood, tex);
    return tex;
  }

  private applyEnvironmentMood(mood: AtmosphereMoodId): void {
    const palette = ATMOSPHERE_PALETTES[mood];
    this.scene.environment = this.getEnvironmentForMood(mood);
    this.scene.background = new THREE.Color(palette.skyZenith);
    this.fog.color.set(palette.fogColor);
  }

  private startDirectorExperience(): void {
    this.sound.init();
    this.sound.setMuted(false);
    this.sound.triggerResonanceChime();

    this.state.playing = true;
    this.director.setMode('director', this.state, true);
    this.director.seekToTime(0, this.state, false);
  }

  private startExploreExperience(): void {
    this.sound.init();
    this.sound.setMuted(false);
    this.sound.triggerResonanceChime();

    this.director.setMode('explore', this.state, true);
    this.director.flyToPreset('panorama', this.state, false);
  }

  public setMode(mode: ExperienceMode): void {
    this.director.setMode(mode, this.state, true);
    if (mode === 'director') {
      this.director.seekToTime(this.state.timelineTime, this.state, false);
    }
    this.stepAndRender(0);
  }

  public setMood(mood: AtmosphereMoodId, instant = false): void {
    if (!ATMOSPHERE_PALETTES[mood]) return;
    if (this.state.mood !== mood) {
      this.state.mood = mood;
      this.applyEnvironmentMood(mood);
    }
    if (instant) {
      this.settleVisualPalette();
    }
    this.stepAndRender(0);
  }

  /**
   * Converges smoothly-lerped shader palette uniforms immediately for deterministic
   * mood captures without advancing the director timeline or audio state.
   */
  private settleVisualPalette(): void {
    const palette = this.getActivePalette();
    this.updateLighting(palette);
    for (let i = 0; i < 12; i++) {
      this.skyDome.update(0.1, this.elapsed, this.state, palette);
      this.cloudSea.update(0.1, this.elapsed, this.state, palette, this.camera);
      this.starCore.update(0.1, this.elapsed, this.state, palette, this.camera);
      this.megastructure.update(0.1, this.elapsed, this.state, palette);
      this.vfx.update(0.1, this.elapsed, this.state, palette, this.smoothedPointer);
    }
  }

  public seekTime(seconds: number, pause = false): void {
    const clamped = clamp(seconds, 0, TIMELINE_DURATION - 0.001);
    if (this.state.mode !== 'director') {
      this.director.setMode('director', this.state, true);
    }
    if (pause) {
      this.state.playing = false;
    }

    // Force a clean timeline jump so seek-aware VFX (shockwave ring, cloud ripple) align precisely
    if (clamped >= IGNITION_TIME && clamped <= IGNITION_TIME + 2.8) {
      this.state.timelineTime = Math.max(0, IGNITION_TIME - 1.0);
    }

    this.director.seekToTime(clamped, this.state, false);
    this.elapsed = clamped;

    // Advance one clean deterministic tick so shockwave / particles / rings reflect target time
    this.stepAndRender(0.016);
  }

  public selectAct(actIndex: number): void {
    const safeIndex = clamp(Math.floor(actIndex), 0, ACTS.length - 1);
    this.director.seekToAct(safeIndex, this.state);
    this.elapsed = this.state.timelineTime;
    this.stepAndRender(0.016);
  }

  public setPreset(preset: CameraPresetId, instant = false): void {
    this.director.flyToPreset(preset, this.state, instant);
    if (instant) {
      this.stepAndRender(0);
    }
  }

  public triggerIgnition(instantDetonate = false): void {
    this.sound.init();
    this.sound.triggerResonanceChime();
    this.director.triggerManualPulse(this.state, instantDetonate);
    if (instantDetonate) {
      this.stepAndRender(0.016);
    }
  }

  public toggleAudio(): void {
    this.sound.init();
    const nextMuted = !this.sound.isMuted();
    this.sound.setMuted(nextMuted);
    if (!nextMuted) {
      this.sound.triggerResonanceChime();
    }
  }

  public applyParamPatch(patch: Partial<SimulationState>): void {
    for (const key of OVERRIDABLE_KEYS) {
      const value = patch[key];
      if (typeof value === 'number' && Number.isFinite(value)) {
        this.state[key] = value;
        this.state.manualOverrides[key] = value;
      }
    }
    this.stepAndRender(0);
  }

  public resetOverrides(): void {
    this.state.manualOverrides = {};
    this.state.timeScale = 1.0;
    this.state.bloomStrength = 0.85;
    this.state.anamorphicStrength = 0.82;
    if (this.state.mode === 'director') {
      this.director.seekToTime(this.state.timelineTime, this.state, false);
    }
    this.stepAndRender(0);
  }

  public captureScreenshot(): void {
    // Render one clean frame right before PNG serialization
    this.stepAndRender(0);
    try {
      const dataUrl = this.renderer.domElement.toDataURL('image/png');
      const link = document.createElement('a');
      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      link.download = `hyperion-sunforge-${this.state.mood}-${stamp}.png`;
      link.href = dataUrl;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      this.hud.flashShutter();
      this.sound.triggerResonanceChime();
    } catch {
      // Gracefully ignore if browser restricts programmatic downloads
    }
  }

  private handleResize(): void {
    if (this.disposed) return;
    const width = Math.max(this.container.clientWidth || window.innerWidth, 1);
    const height = Math.max(this.container.clientHeight || window.innerHeight, 1);
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);

    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();

    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(width, height, false);
    this.composer.setSize(width, height);

    this.stats.resolution = `${width}×${height}`;
  }

  private handlePointerMove(event: PointerEvent): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const nx = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -(((event.clientY - rect.top) / rect.height) * 2 - 1);
    this.pointerNdc.set(clamp(nx, -1, 1), clamp(ny, -1, 1));
  }

  private handlePointerDown(event: PointerEvent): void {
    this.pointerDownInfo = {
      x: event.clientX,
      y: event.clientY,
      time: performance.now(),
      button: event.button,
    };
  }

  private handlePointerUp(event: PointerEvent): void {
    const down = this.pointerDownInfo;
    this.pointerDownInfo = null;
    if (!down || down.button !== 0 || this.state.mode === 'intro') return;

    const elapsedMs = performance.now() - down.time;
    const moveDist = Math.hypot(event.clientX - down.x, event.clientY - down.y);
    if (elapsedMs > 320 || moveDist > 6) return;

    // Interactive click raycast against StarCore & Megastructure (or open sky resonance pulse)
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObjects(
      [this.starCore.group, this.megastructure.group],
      true
    );

    this.sound.init();
    this.sound.triggerResonanceChime();
    if (hits.length > 0) {
      // Direct hit on the Star Core or Citadel launches a full Ignition resonance pulse
      this.director.triggerManualPulse(this.state, false);
    } else {
      // Gentle atmospheric shockwave ripple on open-sky tap
      this.director.triggerManualPulse(this.state, false);
    }
  }

  private updateLighting(palette: AtmospherePalette): void {
    const power = clamp(this.state.solarPower, 0, 1.45);
    const pulse = clamp(this.state.pulseWave, 0, 1);
    const implosion = clamp(this.state.implosion, 0, 1);

    // 1. Primary Star Core Point Light — rich molten amber-gold, capped cleanly so dais never pools white
    this.tmpColorA.set(palette.starCoreMid);
    this.tmpColorB.set(palette.starCoreHot);
    this.starKeyLight.color
      .copy(this.tmpColorA)
      .lerp(this.tmpColorB, clamp(power * 0.24 + pulse * 0.22, 0, 0.45));
    const implosionDip = 1 - implosion * 0.44;
    const rawKey = 20 + Math.pow(power, 1.1) * 145 + pulse * 55;
    this.starKeyLight.intensity = clamp(rawKey, 16, 232) * implosionDip;

    // 2. Inner Incandescent Hot Fill (sculpted glints on inner ring & solar petals, capped < 95)
    this.starHotLight.color
      .copy(this.tmpColorA)
      .lerp(this.tmpColorB, 0.65);
    const rawHot = 10 + Math.pow(power, 1.32) * 52 + pulse * 30;
    this.starHotLight.intensity = clamp(rawHot * (1 + implosion * 0.22), 8, 92);

    // 3. Stratospheric Rim Key (keeps dark architecture sculpted & sharp even in Eclipse)
    this.rimDirLight.color.set(palette.rimLight);
    this.rimDirLight.intensity = 1.15 + (1 - Math.min(power, 1)) * 0.35 + pulse * 0.14;

    // 4. Zenith Architectural Specular Key (restrained so dark basalt stays obsidian)
    this.zenithFillLight.color
      .set(palette.accentGold)
      .lerp(this.tmpColorB, clamp(power * 0.22, 0, 0.32));
    this.zenithFillLight.intensity = 0.42 + Math.min(power, 1.2) * 0.25 + pulse * 0.08;

    // 5. Upward Cloud-Cauldron Bounce Light beneath citadel (capped <= 84)
    this.cloudBounceLight.color.set(palette.cloudLit);
    const rawBounce = 16 + Math.pow(power, 1.2) * 44 + pulse * 26;
    this.cloudBounceLight.intensity = clamp(rawBounce, 14, 84);

    // 6. Atmospheric Hemisphere Fill + Fog + IBL intensity
    // Note: CinematicComposer solely owns renderer.toneMappingExposure to avoid double-boosting.
    this.hemiLight.color.set(palette.skyHorizon);
    this.hemiLight.groundColor.set(palette.cloudLit);
    this.hemiLight.intensity = palette.ambientIntensity * (0.78 + Math.min(power, 1.2) * 0.2);

    this.fog.color.set(palette.fogColor);
    this.fog.density = 0.0019 + this.state.cloudStorm * 0.00085;

    this.scene.environmentIntensity = clamp(
      0.68 + Math.min(power, 1.2) * 0.22 + pulse * 0.08,
      0.65,
      1.02
    );
  }

  private stepAndRender(rawDt: number): void {
    const dt = clamp(rawDt, 0, 0.1);
    const effectiveScale = this.state.manualOverrides.timeScale ?? this.state.timeScale;
    const simDt = dt * clamp(effectiveScale, 0.05, 4.0);

    if (this.state.playing || this.state.mode !== 'director') {
      this.elapsed += simDt;
    }

    // Smooth pointer tracking for subtle parallax and particle swirl
    const ptrAlpha = dt > 0 ? 1 - Math.exp(-dt * 6.5) : 1;
    this.smoothedPointer.lerp(this.pointerNdc, ptrAlpha);

    const palette = this.getActivePalette();

    // 1. Director updates camera + timeline simulation state
    this.director.update(dt, this.elapsed, this.state, this.smoothedPointer);

    // 2. Dynamic cinema lighting & atmospheric parameters
    this.updateLighting(palette);

    // 3. Update 3D world assemblies
    this.skyDome.update(simDt, this.elapsed, this.state, palette);
    this.cloudSea.update(simDt, this.elapsed, this.state, palette, this.camera);
    this.starCore.update(simDt, this.elapsed, this.state, palette, this.camera);
    this.megastructure.update(simDt, this.elapsed, this.state, palette);

    // Refresh live world-space anchor points from rotating astrolabe rings & arches for lightning arcs
    this.megastructure.group.updateMatrixWorld(false);
    this.vfx.setAnchorPoints(this.megastructure.getAnchorPoints());
    this.vfx.update(simDt, this.elapsed, this.state, palette, this.smoothedPointer);

    // 4. Render HDR + selective Bloom + Anamorphic Streak + ACES + Finish pass
    this.renderer.info.reset();
    this.composer.render(dt, this.elapsed, this.state, palette);

    // 5. Update telemetry stats
    if (dt > 0.0005) {
      const instFps = clamp(1 / dt, 1, 240);
      this.smoothedFps = this.smoothedFps * 0.92 + instFps * 0.08;
    }
    this.stats.fps = Math.round(this.smoothedFps);
    this.stats.triangles = this.renderer.info.render.triangles;
    this.stats.drawCalls = this.renderer.info.render.calls;

    // 6. Update procedural sound engine & editorial HUD
    this.sound.update(this.state);
    this.hud.update(
      this.state,
      this.stats,
      this.sound.isMuted(),
      this.sound.getEnergyLevel()
    );
  }

  private startLoop(): void {
    this.lastFrameTime = performance.now();
    const tick = (now: number) => {
      if (this.disposed) return;
      const dt = (now - this.lastFrameTime) / 1000;
      this.lastFrameTime = now;
      this.stepAndRender(dt);
      this.rafId = window.requestAnimationFrame(tick);
    };
    this.rafId = window.requestAnimationFrame(tick);
  }

  private installDebugHandle(): void {
    window.__HYPERION__ = {
      setTime: (seconds: number, pause = false) => this.seekTime(seconds, pause),
      setAct: (actIndex: number) => this.selectAct(actIndex),
      setMood: (mood: AtmosphereMoodId) => this.setMood(mood, true),
      setMode: (mode: ExperienceMode) => this.setMode(mode),
      setPreset: (preset: CameraPresetId, instant = true) => this.setPreset(preset, instant),
      triggerIgnition: (instant = true) => this.triggerIgnition(instant),
      setConsoleOpen: (open: boolean) => this.hud.setConsoleOpen(open),
      setPhotoMode: (enabled: boolean) => this.hud.setPhotoMode(enabled),
      setPlaying: (playing: boolean) => {
        this.state.playing = playing;
        this.stepAndRender(0);
      },
      setParams: (patch: Partial<SimulationState>) => this.applyParamPatch(patch),
      resetOverrides: () => this.resetOverrides(),
      getStats: () => ({ ...this.stats }),
      getState: () => ({
        ...this.state,
        manualOverrides: { ...this.state.manualOverrides },
      }),
    };
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    window.removeEventListener('resize', this.boundOnResize);
    window.removeEventListener('pointermove', this.boundOnPointerMove);
    this.renderer.domElement.removeEventListener('pointerdown', this.boundOnPointerDown);
    this.renderer.domElement.removeEventListener('pointerup', this.boundOnPointerUp);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.boundOnContextLost);
    this.resizeObserver?.disconnect();

    this.hud.dispose();
    this.director.dispose();
    this.sound.dispose();
    this.composer.dispose();
    this.vfx.dispose();
    this.megastructure.dispose();
    this.starCore.dispose();
    this.cloudSea.dispose();
    this.skyDome.dispose();
    this.textures.dispose();

    for (const tex of this.envCache.values()) {
      tex.dispose();
    }
    this.envCache.clear();

    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }

    if (window.__HYPERION__) {
      delete window.__HYPERION__;
    }
  }
}
