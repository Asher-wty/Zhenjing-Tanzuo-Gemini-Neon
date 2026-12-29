import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { buildCityFabric } from '../city';
import { buildImperialLandmarks } from '../landmarks/imperial';
import { buildModernLandmarks } from '../landmarks/modern';
import { buildLivingSystems, computeNightFactor } from '../systems';
import { createUI } from '../ui';
import { buildWorld } from '../world';
import type {
  CameraMode,
  CityModuleHandle,
  DriveRouteId,
  EngineAPI,
  LayerToggles,
  LivingSystemsHandle,
  MeasureState,
  QualityPreset,
  Season,
  TelemetryData,
  UIHandle,
  UpdateState,
  WeatherType,
} from './types';
import {
  KM_PER_WORLD_UNIT,
  LANDMARK_MAP,
  getTerrainHeight,
  getZoneLabel,
} from './worldConfig';

export interface BeijingEngineHandle {
  api: EngineAPI;
  dispose: () => void;
}

function nextPaint(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => setTimeout(resolve, 0));
  });
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

// ---------------------------------------------------------------------------
// 3D Interactive Distance Measurement Overlay (km)
// ---------------------------------------------------------------------------

interface MeasureOverlay {
  group: THREE.Group;
  setPoints(a: THREE.Vector3 | null, b: THREE.Vector3 | null): void;
  update(elapsed: number): void;
  dispose(): void;
}

function createMeasureOverlay(): MeasureOverlay {
  const group = new THREE.Group();
  group.name = 'MeasureOverlay';
  group.visible = false;

  const pinGeo = new THREE.ConeGeometry(2.4, 9.5, 16);
  pinGeo.rotateX(Math.PI);
  pinGeo.translate(0, 4.75, 0);

  const ringGeo = new THREE.RingGeometry(3.2, 5.2, 32);
  ringGeo.rotateX(-Math.PI / 2);

  const pinMat = new THREE.MeshBasicMaterial({
    color: 0xf4c45c,
    depthTest: true,
  });
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xffd77a,
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  const pinA = new THREE.Group();
  const coneA = new THREE.Mesh(pinGeo, pinMat);
  const ringA = new THREE.Mesh(ringGeo, ringMat);
  ringA.position.y = 0.6;
  pinA.add(coneA, ringA);
  pinA.visible = false;

  const pinB = new THREE.Group();
  const coneB = new THREE.Mesh(pinGeo, pinMat);
  const ringB = new THREE.Mesh(ringGeo, ringMat);
  ringB.position.y = 0.6;
  pinB.add(coneB, ringB);
  pinB.visible = false;

  const lineCurveSegments = 48;
  const linePositions = new Float32Array((lineCurveSegments + 1) * 3);
  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute('position', new THREE.BufferAttribute(linePositions, 3));
  const lineMat = new THREE.LineBasicMaterial({
    color: 0xffd77a,
    transparent: true,
    opacity: 0.96,
  });
  const arcLine = new THREE.Line(lineGeo, lineMat);
  arcLine.visible = false;
  arcLine.frustumCulled = false;

  // Elevated glowing tube ribbon along the arc so it stays crisp from high altitude
  let ribbonMesh: THREE.Mesh | null = null;
  const ribbonMat = new THREE.MeshBasicMaterial({
    color: 0xffc857,
    transparent: true,
    opacity: 0.82,
    depthWrite: false,
  });

  group.add(pinA, pinB, arcLine);

  function rebuildArc(a: THREE.Vector3, b: THREE.Vector3): void {
    const dist = a.distanceTo(b);
    const lift = clamp(dist * 0.12, 12, 180);
    const mid = new THREE.Vector3()
      .addVectors(a, b)
      .multiplyScalar(0.5);
    mid.y = Math.max(a.y, b.y) + lift;

    const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
    const pts = curve.getPoints(lineCurveSegments);
    const attr = lineGeo.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < pts.length; i++) {
      attr.setXYZ(i, pts[i].x, pts[i].y, pts[i].z);
    }
    attr.needsUpdate = true;
    arcLine.visible = true;

    if (ribbonMesh) {
      group.remove(ribbonMesh);
      ribbonMesh.geometry.dispose();
    }
    const tubeRadius = clamp(dist * 0.0022, 0.7, 2.6);
    const tubeGeo = new THREE.TubeGeometry(curve, 44, tubeRadius, 6, false);
    ribbonMesh = new THREE.Mesh(tubeGeo, ribbonMat);
    ribbonMesh.frustumCulled = false;
    group.add(ribbonMesh);
  }

  function setPoints(a: THREE.Vector3 | null, b: THREE.Vector3 | null): void {
    group.visible = Boolean(a || b);
    if (a) {
      pinA.position.copy(a);
      pinA.visible = true;
    } else {
      pinA.visible = false;
    }

    if (b) {
      pinB.position.copy(b);
      pinB.visible = true;
    } else {
      pinB.visible = false;
    }

    if (a && b) {
      rebuildArc(a, b);
    } else {
      arcLine.visible = false;
      if (ribbonMesh) {
        group.remove(ribbonMesh);
        ribbonMesh.geometry.dispose();
        ribbonMesh = null;
      }
    }
  }

  function update(elapsed: number): void {
    if (!group.visible) return;
    const pulse = 1 + 0.28 * Math.sin(elapsed * 4.2);
    ringA.scale.setScalar(pulse);
    ringB.scale.setScalar(pulse);
    coneA.position.y = Math.sin(elapsed * 3.0) * 1.1;
    coneB.position.y = Math.cos(elapsed * 3.0) * 1.1;
  }

  function dispose(): void {
    pinGeo.dispose();
    ringGeo.dispose();
    pinMat.dispose();
    ringMat.dispose();
    lineGeo.dispose();
    lineMat.dispose();
    ribbonMat.dispose();
    if (ribbonMesh) {
      ribbonMesh.geometry.dispose();
      ribbonMesh = null;
    }
  }

  return { group, setPoints, update, dispose };
}

// ---------------------------------------------------------------------------
// Main Engine Bootstrap & Orchestrator
// ---------------------------------------------------------------------------

export function startBeijingEngine(container: HTMLElement): BeijingEngineHandle {
  let disposed = false;

  // 1. Core Three.js Renderer, Scene & Camera
  const width = Math.max(container.clientWidth || window.innerWidth, 1);
  const height = Math.max(container.clientHeight || window.innerHeight, 1);

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: 'high-performance',
    stencil: false,
  });
  renderer.setSize(width, height, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b1526);

  const camera = new THREE.PerspectiveCamera(48, width / height, 1.5, 16000);
  camera.position.set(138, 114, 178);
  camera.lookAt(0, 10, -108);

  // 2. Post-Processing Pipeline (MSAA HalfFloat Target + RenderPass + Subtle Bloom + OutputPass)
  let quality: QualityPreset = 'high';
  let bloomEnabled = true;

  const getPixelRatioForQuality = (preset: QualityPreset): number => {
    const dpr = window.devicePixelRatio || 1;
    if (preset === 'ultra') return Math.min(dpr, 2.0);
    if (preset === 'high') return Math.min(dpr, 1.5);
    return Math.min(dpr, 1.0);
  };

  renderer.setPixelRatio(getPixelRatioForQuality(quality));

  const rtWidth = Math.max(Math.floor(width * renderer.getPixelRatio()), 1);
  const rtHeight = Math.max(Math.floor(height * renderer.getPixelRatio()), 1);
  const renderTarget = new THREE.WebGLRenderTarget(rtWidth, rtHeight, {
    type: THREE.HalfFloatType,
    samples: renderer.capabilities.isWebGL2 ? 4 : 0,
  });

  const composer = new EffectComposer(renderer, renderTarget);
  composer.setPixelRatio(renderer.getPixelRatio());
  composer.setSize(width, height);

  const renderPass = new RenderPass(scene, camera);
  let lastSceneTriangles = 0;
  let lastSceneDrawCalls = 0;

  // Intercept RenderPass to capture authentic pre-postprocessing 3D scene draw calls & triangles
  const baseRenderPassRender = renderPass.render.bind(renderPass);
  renderPass.render = (
    r: THREE.WebGLRenderer,
    writeBuffer: THREE.WebGLRenderTarget,
    readBuffer: THREE.WebGLRenderTarget,
    deltaTime: number,
    maskActive: boolean
  ) => {
    baseRenderPassRender(r, writeBuffer, readBuffer, deltaTime, maskActive);
    lastSceneTriangles = r.info.render.triangles;
    lastSceneDrawCalls = r.info.render.calls;
  };

  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(width, height),
    0.10, // subtle daytime sheen (modulated dynamically per frame)
    0.30, // radius
    1.05  // threshold (keeps daytime marble & roofs razor-crisp)
  );
  const outputPass = new OutputPass();

  composer.addPass(renderPass);
  composer.addPass(bloomPass);
  composer.addPass(outputPass);

  // 3. Shared Engine State
  let timeOfDay = 15.8; // Crisp late-afternoon Beijing Blue with warm raking golden sunlight
  let timeAutoCycle = false;
  let weather: WeatherType = 'clear';
  let season: Season = 'summer';
  let snowAmount = 0;
  let lastPropagatedSnow = -1;
  let cameraMode: CameraMode = 'free';
  let ringDriveId: DriveRouteId = 'ring2';
  let audioEnabled = false;
  let measureActive = false;
  let tourActive = false;
  let tourTitle = '';
  let tourSubtitle = '';
  let lastShownTourKey = '';

  const layers: LayerToggles = {
    ringOverlay: false,
    centralAxisLine: false,
    subwayNetwork: false,
    traffic: true,
    labels: true,
    trees: true,
  };

  let measurePointA: THREE.Vector3 | null = null;
  let measurePointB: THREE.Vector3 | null = null;
  let measureDistanceKm: number | null = null;

  const measureOverlay = createMeasureOverlay();
  scene.add(measureOverlay.group);

  // City modules (populated progressively)
  const cityModules: CityModuleHandle[] = [];
  let worldModule: CityModuleHandle | null = null;
  let livingSystems: LivingSystemsHandle | null = null;
  let ui: UIHandle | null = null;

  // Subscriptions
  const telemetryListeners = new Set<(data: TelemetryData) => void>();
  const measureListeners = new Set<(state: MeasureState) => void>();

  // FPS smoothing & reusable math vectors
  let smoothFps = 60;
  let lastFrameMs = performance.now();
  let lastTelemetryEmitMs = 0;
  let elapsed = 0;
  const _forward = new THREE.Vector3();
  const _fallbackTarget = new THREE.Vector3(0, 10, -108);
  const _groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const _raycaster = new THREE.Raycaster();
  const _ndc = new THREE.Vector2();
  const _hitPoint = new THREE.Vector3();

  function buildTelemetry(): TelemetryData {
    camera.getWorldDirection(_forward);
    const cameraYaw = Math.atan2(_forward.x, -_forward.z);
    const target = livingSystems ? livingSystems.getCameraTarget() : _fallbackTarget;
    const nightFactor = livingSystems
      ? livingSystems.computeNightFactor(timeOfDay)
      : computeNightFactor(timeOfDay);

    const groundH = Math.max(0, getTerrainHeight(camera.position.x, camera.position.z));
    const altitudeM = Math.max(0, Math.round((camera.position.y - groundH) * 5.2 + groundH * 2.2));

    return {
      fps: Math.round(smoothFps),
      triangles: lastSceneTriangles || renderer.info.render.triangles,
      drawCalls: lastSceneDrawCalls || renderer.info.render.calls,
      cameraX: camera.position.x,
      cameraY: camera.position.y,
      cameraZ: camera.position.z,
      cameraYaw,
      targetX: target.x,
      targetZ: target.z,
      altitudeM,
      zoneLabel: getZoneLabel(target.x, target.z),
      timeOfDay,
      nightFactor,
      timeAutoCycle,
      weather,
      season,
      snowAmount,
      cameraMode,
      ringDriveId,
      quality,
      layers: { ...layers },
      audioEnabled: livingSystems ? livingSystems.isAudioEnabled() : audioEnabled,
      measureActive,
      tourActive,
      tourTitle,
      tourSubtitle,
    };
  }

  function emitMeasureState(): void {
    const payload: MeasureState = {
      active: measureActive,
      pointA: measurePointA
        ? [measurePointA.x, measurePointA.y, measurePointA.z]
        : null,
      pointB: measurePointB
        ? [measurePointB.x, measurePointB.y, measurePointB.z]
        : null,
      distanceKm: measureDistanceKm,
    };
    measureListeners.forEach((cb) => cb(payload));
  }

  function applySubwayXray(on: boolean): void {
    for (let i = 0; i < cityModules.length; i++) {
      cityModules[i].setSubwayXray?.(on);
    }
    livingSystems?.setSubwayXray(on);
  }

  function applyQuality(preset: QualityPreset): void {
    quality = preset;
    bloomEnabled = preset !== 'balanced';

    const pr = getPixelRatioForQuality(preset);
    const w = Math.max(container.clientWidth || window.innerWidth, 1);
    const h = Math.max(container.clientHeight || window.innerHeight, 1);

    renderer.setPixelRatio(pr);
    renderer.setSize(w, h, false);
    composer.setPixelRatio(pr);
    composer.setSize(w, h);
    bloomPass.resolution.set(w, h);

    livingSystems?.setShadowQuality(preset);
  }

  function renderFrame(): void {
    if (bloomEnabled) {
      composer.render();
    } else {
      renderer.render(scene, camera);
      lastSceneTriangles = renderer.info.render.triangles;
      lastSceneDrawCalls = renderer.info.render.calls;
    }
  }

  // 4. EngineAPI Implementation
  const api: EngineAPI = {
    setTimeOfDay(hours: number) {
      timeOfDay = ((hours % 24) + 24) % 24;
    },

    toggleTimeAutoCycle(enabled?: boolean): boolean {
      timeAutoCycle = typeof enabled === 'boolean' ? enabled : !timeAutoCycle;
      return timeAutoCycle;
    },

    setWeather(nextWeather: WeatherType) {
      weather = nextWeather;
      livingSystems?.setWeather(nextWeather);
    },

    setSeason(nextSeason: Season) {
      season = nextSeason;
      for (let i = 0; i < cityModules.length; i++) {
        cityModules[i].setSeason?.(nextSeason);
      }
      livingSystems?.setSeason(nextSeason);
    },

    setCameraMode(mode: CameraMode) {
      const prevMode = cameraMode;
      cameraMode = mode;

      if (mode === 'tour') {
        tourActive = true;
        livingSystems?.startTour();
      } else {
        if (tourActive) {
          tourActive = false;
          livingSystems?.stopTour();
          tourTitle = '';
          tourSubtitle = '';
          lastShownTourKey = '';
          ui?.showTourCaption('', '');
        }
        livingSystems?.setCameraMode(mode);
      }

      const xrayOn = mode === 'subway-xray';
      if (xrayOn) {
        layers.subwayNetwork = true;
        applySubwayXray(true);
      } else if (prevMode === 'subway-xray') {
        applySubwayXray(false);
      }
    },

    setRingDriveId(routeId: DriveRouteId) {
      ringDriveId = routeId;
      livingSystems?.setRingDriveId(routeId);
    },

    flyToLandmark(landmarkId: string, duration = 1.85) {
      const lm = LANDMARK_MAP[landmarkId];
      if (!lm) return;
      if (cameraMode === 'tour' || cameraMode === 'ring-drive') {
        cameraMode = 'free';
        tourActive = false;
        tourTitle = '';
        tourSubtitle = '';
        lastShownTourKey = '';
        ui?.showTourCaption('', '');
        livingSystems?.stopTour();
        livingSystems?.setCameraMode('free');
      }
      livingSystems?.flyToLandmark(lm, duration);
    },

    flyToWorldPos(x: number, z: number, altitude?: number, duration = 1.25) {
      if (cameraMode === 'tour' || cameraMode === 'ring-drive') {
        cameraMode = 'free';
        tourActive = false;
        tourTitle = '';
        tourSubtitle = '';
        lastShownTourKey = '';
        ui?.showTourCaption('', '');
        livingSystems?.stopTour();
        livingSystems?.setCameraMode('free');
      }
      livingSystems?.flyToWorldPos(x, z, altitude, duration);
    },

    setLayerToggle(key: keyof LayerToggles, enabled: boolean) {
      layers[key] = enabled;
    },

    setQuality(preset: QualityPreset) {
      applyQuality(preset);
    },

    toggleAudio(enabled?: boolean): boolean {
      const target = typeof enabled === 'boolean' ? enabled : !audioEnabled;
      audioEnabled = livingSystems ? livingSystems.setAudioEnabled(target) : target;
      return audioEnabled;
    },

    toggleMeasureMode(enabled?: boolean): boolean {
      measureActive = typeof enabled === 'boolean' ? enabled : !measureActive;
      renderer.domElement.style.cursor = measureActive ? 'crosshair' : '';
      if (!measureActive) {
        measurePointA = null;
        measurePointB = null;
        measureDistanceKm = null;
        measureOverlay.setPoints(null, null);
      }
      emitMeasureState();
      return measureActive;
    },

    captureSnapshot() {
      renderFrame();
      try {
        const dataUrl = renderer.domElement.toDataURL('image/png');
        const link = document.createElement('a');
        const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
        link.download = `beijing-metropolis-3d-${ts}.png`;
        link.href = dataUrl;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
      } catch {
        // Ignore security/sandbox download restrictions cleanly
      }
    },

    startTour() {
      if (cameraMode === 'subway-xray') {
        applySubwayXray(false);
      }
      cameraMode = 'tour';
      tourActive = true;
      livingSystems?.startTour();
    },

    stopTour() {
      tourActive = false;
      tourTitle = '';
      tourSubtitle = '';
      lastShownTourKey = '';
      if (cameraMode === 'tour') {
        cameraMode = 'free';
      }
      livingSystems?.stopTour();
      ui?.showTourCaption('', '');
    },

    getTelemetry(): TelemetryData {
      return buildTelemetry();
    },

    onTelemetry(cb: (data: TelemetryData) => void): () => void {
      telemetryListeners.add(cb);
      cb(buildTelemetry());
      return () => {
        telemetryListeners.delete(cb);
      };
    },

    onMeasureUpdate(cb: (state: MeasureState) => void): () => void {
      measureListeners.add(cb);
      cb({
        active: measureActive,
        pointA: measurePointA
          ? [measurePointA.x, measurePointA.y, measurePointA.z]
          : null,
        pointB: measurePointB
          ? [measurePointB.x, measurePointB.y, measurePointB.z]
          : null,
        distanceKm: measureDistanceKm,
      });
      return () => {
        measureListeners.delete(cb);
      };
    },

    getCamera(): THREE.PerspectiveCamera {
      return camera;
    },

    getRenderer(): THREE.WebGLRenderer {
      return renderer;
    },

    getScene(): THREE.Scene {
      return scene;
    },
  };

  // 5. Measure-Tool Raycast Click Handler (distinguishes genuine click from orbit drag)
  let pointerDownX = 0;
  let pointerDownY = 0;
  let pointerDownTime = 0;

  const onCanvasPointerDown = (e: PointerEvent) => {
    if (!measureActive || e.button !== 0) return;
    pointerDownX = e.clientX;
    pointerDownY = e.clientY;
    pointerDownTime = performance.now();
  };

  const onCanvasPointerUp = (e: PointerEvent) => {
    if (!measureActive || e.button !== 0) return;
    const moved = Math.hypot(e.clientX - pointerDownX, e.clientY - pointerDownY);
    const dt = performance.now() - pointerDownTime;
    if (moved > 6 || dt > 500) return;

    const rect = renderer.domElement.getBoundingClientRect();
    _ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    _ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    _raycaster.setFromCamera(_ndc, camera);

    let picked: THREE.Vector3 | null = null;
    if (worldModule) {
      const hits = _raycaster.intersectObject(worldModule.group, true);
      if (hits.length > 0) {
        picked = hits[0].point.clone();
      }
    }
    if (!picked) {
      if (_raycaster.ray.intersectPlane(_groundPlane, _hitPoint)) {
        const y = getTerrainHeight(_hitPoint.x, _hitPoint.z);
        picked = new THREE.Vector3(_hitPoint.x, Math.max(0, y), _hitPoint.z);
      }
    }
    if (!picked) return;

    // Slight lift above surface for pin clarity
    picked.y = Math.max(0, picked.y) + 0.4;

    if (!measurePointA || (measurePointA && measurePointB)) {
      measurePointA = picked;
      measurePointB = null;
      measureDistanceKm = null;
    } else {
      measurePointB = picked;
      const planarDist = Math.hypot(
        measurePointB.x - measurePointA.x,
        measurePointB.z - measurePointA.z
      );
      measureDistanceKm = Number((planarDist * KM_PER_WORLD_UNIT).toFixed(2));
    }

    measureOverlay.setPoints(measurePointA, measurePointB);
    emitMeasureState();
  };

  renderer.domElement.addEventListener('pointerdown', onCanvasPointerDown);
  renderer.domElement.addEventListener('pointerup', onCanvasPointerUp);

  // 6. Responsive Resize Handler
  const onResize = () => {
    if (disposed) return;
    const w = Math.max(container.clientWidth || window.innerWidth, 1);
    const h = Math.max(container.clientHeight || window.innerHeight, 1);
    const pr = getPixelRatioForQuality(quality);

    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(pr);
    renderer.setSize(w, h, false);
    composer.setPixelRatio(pr);
    composer.setSize(w, h);
    bloomPass.resolution.set(w, h);
  };
  window.addEventListener('resize', onResize);

  // 7. Mount Imperial Glassmorphic UI Immediately (shows elegant loading curtain)
  ui = createUI(api);
  ui.setLoadingProgress?.(8, '初始化京华全境渲染引擎与大气管线...');

  // 8. Main Animation Loop
  let rafId = 0;

  const tick = (nowMs: number) => {
    if (disposed) return;
    rafId = requestAnimationFrame(tick);

    const rawDelta = (nowMs - lastFrameMs) / 1000;
    lastFrameMs = nowMs;
    const delta = clamp(rawDelta, 0.001, 0.1);
    elapsed += delta;

    // Smooth FPS readout
    const instFps = 1 / Math.max(rawDelta, 0.001);
    smoothFps = smoothFps * 0.9 + clamp(instFps, 1, 240) * 0.1;

    // Optional 24h time auto-cycle (~48 seconds per full day)
    if (timeAutoCycle) {
      timeOfDay = (timeOfDay + delta * 0.45) % 24;
    }

    const nightFactor = livingSystems
      ? livingSystems.computeNightFactor(timeOfDay)
      : computeNightFactor(timeOfDay);

    const xrayOn = cameraMode === 'subway-xray';

    const updateState: UpdateState = {
      timeOfDay,
      nightFactor,
      elapsed,
      delta,
      season,
      weather,
      snowAmount,
      cameraPosition: camera.position,
      layers,
      subwayXray: xrayOn,
    };

    // Update Living City Systems (camera, sky/shadows, weather, traffic, subway, audio)
    if (livingSystems) {
      const sysResult = livingSystems.update(updateState, scene, camera);
      snowAmount = sysResult.snowAmount;
      updateState.snowAmount = snowAmount;

      // Sync tour status & chapter caption banner
      if (sysResult.tourActive !== tourActive) {
        tourActive = sysResult.tourActive;
        if (!tourActive && cameraMode === 'tour') {
          cameraMode = 'free';
        }
      }
      if (sysResult.tourActive && sysResult.tourCaption) {
        tourTitle = sysResult.tourCaption.title;
        tourSubtitle = sysResult.tourCaption.subtitle;
        const key = `${sysResult.tourCaption.index}:${tourTitle}`;
        if (key !== lastShownTourKey) {
          lastShownTourKey = key;
          ui?.showTourCaption(tourTitle, tourSubtitle);
        }
      } else if (lastShownTourKey !== '') {
        tourTitle = '';
        tourSubtitle = '';
        lastShownTourKey = '';
        ui?.showTourCaption('', '');
      }
    }

    // Propagate snow smoothly to all architectural/terrain/foliage modules when changed
    if (Math.abs(snowAmount - lastPropagatedSnow) > 0.004) {
      lastPropagatedSnow = snowAmount;
      for (let i = 0; i < cityModules.length; i++) {
        cityModules[i].setSnow?.(snowAmount);
      }
    }

    // Update all city modules (world, imperial, modern, urban fabric)
    for (let i = 0; i < cityModules.length; i++) {
      cityModules[i].update?.(updateState);
    }

    // Update distance measure animation
    measureOverlay.update(elapsed);

    // Dynamically tune bloom & exposure so daytime is crystal-crisp & night glows without white blowout
    if (bloomEnabled) {
      const duskFactor = Math.sin(nightFactor * Math.PI); // peaks at golden hour / blue hour
      const targetThreshold = xrayOn
        ? 0.72
        : THREE.MathUtils.lerp(1.06, 0.92, nightFactor);
      const targetStrength = xrayOn
        ? 0.46
        : THREE.MathUtils.lerp(0.10, 0.36, nightFactor) + duskFactor * 0.06;
      const targetRadius = THREE.MathUtils.lerp(0.30, 0.46, nightFactor);

      bloomPass.threshold = targetThreshold;
      bloomPass.strength = targetStrength;
      bloomPass.radius = targetRadius;
    }
    renderer.toneMappingExposure = THREE.MathUtils.lerp(1.08, 1.12, nightFactor);

    // Render 3D scene
    renderFrame();

    // Update UI (3D projected labels every frame for butter-smooth pin tracking; telemetry throttled ~12Hz)
    const telemetry = buildTelemetry();
    ui?.update(telemetry, camera);

    if (nowMs - lastTelemetryEmitMs >= 85) {
      lastTelemetryEmitMs = nowMs;
      telemetryListeners.forEach((cb) => cb(telemetry));
    }
  };

  // 9. Staged Async World Assembly (keeps loading progress silky-smooth)
  (async () => {
    try {
      await nextPaint();
      if (disposed) return;

      ui?.setLoadingProgress?.(20, '构筑燕山山脉、万里长城与京城水系...');
      await nextPaint();
      if (disposed) return;
      worldModule = buildWorld();
      scene.add(worldModule.group);
      cityModules.push(worldModule);

      ui?.setLoadingProgress?.(40, '雕琢故宫紫禁城、天安门、天坛与颐和园...');
      await nextPaint();
      if (disposed) return;
      const imperialModule = buildImperialLandmarks();
      scene.add(imperialModule.group);
      cityModules.push(imperialModule);

      ui?.setLoadingProgress?.(60, '耸立国贸 CBD、鸟巢水立方与双国际机场...');
      await nextPaint();
      if (disposed) return;
      const modernModule = buildModernLandmarks();
      scene.add(modernModule.group);
      cityModules.push(modernModule);

      ui?.setLoadingProgress?.(78, '铺展二至六环高速网、胡同四合院与城市绿林...');
      await nextPaint();
      if (disposed) return;
      const cityFabricModule = buildCityFabric();
      scene.add(cityFabricModule.group);
      cityModules.push(cityFabricModule);

      ui?.setLoadingProgress?.(92, '唤醒二十四小时天穹、环路车流与北京地铁全网...');
      await nextPaint();
      if (disposed) return;
      livingSystems = buildLivingSystems(scene, camera, renderer.domElement);
      scene.add(livingSystems.group);

      // Sync any user changes made during loading
      livingSystems.setShadowQuality(quality);
      livingSystems.setWeather(weather);
      livingSystems.setSeason(season);
      livingSystems.setRingDriveId(ringDriveId);
      if (season !== 'summer') {
        for (let i = 0; i < cityModules.length; i++) {
          cityModules[i].setSeason?.(season);
        }
      }
      const xrayOn = (cameraMode as CameraMode) === 'subway-xray';
      if (xrayOn) {
        applySubwayXray(true);
      }

      // Warm-up shader compile & initial frame before revealing scene
      ui?.setLoadingProgress?.(100, '京华全境准备就绪');
      const initNight = livingSystems.computeNightFactor(timeOfDay);
      const initState: UpdateState = {
        timeOfDay,
        nightFactor: initNight,
        elapsed: 0,
        delta: 0.016,
        season,
        weather,
        snowAmount: 0,
        cameraPosition: camera.position,
        layers,
        subwayXray: xrayOn,
      };
      livingSystems.update(initState, scene, camera);
      for (let i = 0; i < cityModules.length; i++) {
        cityModules[i].update?.(initState);
      }
      renderFrame();

      await nextPaint();
      if (disposed) return;
      ui?.hideLoading();

      lastFrameMs = performance.now();
      rafId = requestAnimationFrame(tick);
    } catch (err) {
      console.error('[Beijing3D] Failed to initialize city engine:', err);
      ui?.setLoadingProgress?.(100, '场景初始化遇到异常，请查看控制台日志');
      ui?.hideLoading();
    }
  })();

  // 10. Clean Teardown
  function dispose(): void {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(rafId);

    window.removeEventListener('resize', onResize);
    renderer.domElement.removeEventListener('pointerdown', onCanvasPointerDown);
    renderer.domElement.removeEventListener('pointerup', onCanvasPointerUp);

    ui?.destroy();
    livingSystems?.dispose?.();
    for (let i = 0; i < cityModules.length; i++) {
      cityModules[i].dispose?.();
    }
    measureOverlay.dispose();

    composer.dispose();
    renderTarget.dispose();
    renderer.dispose();

    if (renderer.domElement.parentNode === container) {
      container.removeChild(renderer.domElement);
    }
  }

  return { api, dispose };
}
