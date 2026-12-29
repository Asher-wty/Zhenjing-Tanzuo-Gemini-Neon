import type * as THREE from 'three';

export type Season = 'spring' | 'summer' | 'autumn' | 'winter';
export type WeatherType = 'clear' | 'mist' | 'rain' | 'snow';
export type CameraMode = 'free' | 'tour' | 'ring-drive' | 'subway-xray';
export type QualityPreset = 'ultra' | 'high' | 'balanced';
export type RingId = 'ring2' | 'ring3' | 'ring4' | 'ring5' | 'ring6';
export type DriveRouteId = RingId | 'changan';
export type LandmarkCategory = 'imperial' | 'modern' | 'garden' | 'hub' | 'greatwall';

export interface LayerToggles {
  ringOverlay: boolean;
  centralAxisLine: boolean;
  subwayNetwork: boolean;
  traffic: boolean;
  labels: boolean;
  trees: boolean;
}

export interface LandmarkDef {
  id: string;
  nameZh: string;
  nameEn: string;
  category: LandmarkCategory;
  /** World coordinates [x, y, z]. +X East, -Z North, +Y Up */
  position: [number, number, number];
  /** Ideal camera offset [dx, dy, dz] relative to landmark position */
  cameraOffset: [number, number, number];
  /** Exclusion radius around landmark where procedural buildings will not spawn */
  radius: number;
  /** Ring / region badge label (e.g. '二环内', '东三环', '燕山') */
  ring: string;
  descriptionZh: string;
  facts: string[];
  /** Label decluttering priority: 1 = hero, 2 = major, 3 = regional */
  priority: 1 | 2 | 3;
}

export interface RingDef {
  id: RingId;
  nameZh: string;
  nameEn: string;
  halfWidth: number;
  northZ: number;
  southZ: number;
  cornerRadius: number;
  width: number;
  elevation: number;
  color: number;
  hexColor: string;
  realLengthKm: number;
  nwChamfer?: number;
}

export interface LakeDef {
  id: string;
  nameZh: string;
  points: Array<[number, number]>;
  waterLevel: number;
  kind?: 'lake' | 'moat' | 'river';
}

export interface UpdateState {
  /** Hour of day in [0, 24) */
  timeOfDay: number;
  /** 0 = full daylight, 1 = deep night */
  nightFactor: number;
  /** Total elapsed seconds */
  elapsed: number;
  /** Clamped frame delta in seconds */
  delta: number;
  season: Season;
  weather: WeatherType;
  /** Smoothly interpolated snow coverage in [0, 1] */
  snowAmount: number;
  cameraPosition: THREE.Vector3;
  layers: LayerToggles;
  subwayXray: boolean;
}

export interface CityModuleHandle {
  group: THREE.Group;
  update?: (state: UpdateState) => void;
  setSeason?: (season: Season) => void;
  setSnow?: (amount: number) => void;
  setSubwayXray?: (on: boolean) => void;
  dispose?: () => void;
}

export interface TourCaption {
  title: string;
  subtitle: string;
  index: number;
  total: number;
}

export interface MeasureState {
  active: boolean;
  pointA: [number, number, number] | null;
  pointB: [number, number, number] | null;
  distanceKm: number | null;
}

export interface TelemetryData {
  fps: number;
  triangles: number;
  drawCalls: number;
  cameraX: number;
  cameraY: number;
  cameraZ: number;
  /** Forward heading angle in XZ plane: Math.atan2(forward.x, -forward.z), 0 = North (-Z), +PI/2 = East (+X) */
  cameraYaw: number;
  targetX: number;
  targetZ: number;
  altitudeM: number;
  zoneLabel: string;
  timeOfDay: number;
  nightFactor: number;
  timeAutoCycle: boolean;
  weather: WeatherType;
  season: Season;
  snowAmount: number;
  cameraMode: CameraMode;
  ringDriveId: DriveRouteId;
  quality: QualityPreset;
  layers: LayerToggles;
  audioEnabled: boolean;
  measureActive: boolean;
  tourActive: boolean;
  tourTitle: string;
  tourSubtitle: string;
}

export interface LivingSystemsUpdateResult {
  snowAmount: number;
  tourActive: boolean;
  tourCaption: TourCaption | null;
}

export interface LivingSystemsHandle {
  group: THREE.Group;
  computeNightFactor(timeOfDay: number): number;
  update(
    state: UpdateState,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera
  ): LivingSystemsUpdateResult;
  setWeather(weather: WeatherType): void;
  setSeason(season: Season): void;
  setCameraMode(mode: CameraMode): void;
  setRingDriveId(routeId: DriveRouteId): void;
  flyTo(target: THREE.Vector3, cameraPos: THREE.Vector3, duration?: number): void;
  flyToLandmark(landmark: LandmarkDef, duration?: number): void;
  flyToWorldPos(x: number, z: number, altitude?: number, duration?: number): void;
  startTour(): void;
  stopTour(): void;
  isTourActive(): boolean;
  getTourCaption(): TourCaption | null;
  getCameraTarget(): THREE.Vector3;
  setAudioEnabled(enabled: boolean): boolean;
  isAudioEnabled(): boolean;
  setSubwayXray(on: boolean): void;
  setShadowQuality(preset: QualityPreset): void;
  dispose?: () => void;
}

export interface EngineAPI {
  setTimeOfDay(hours: number): void;
  toggleTimeAutoCycle(enabled?: boolean): boolean;
  setWeather(weather: WeatherType): void;
  setSeason(season: Season): void;
  setCameraMode(mode: CameraMode): void;
  setRingDriveId(routeId: DriveRouteId): void;
  flyToLandmark(landmarkId: string, duration?: number): void;
  flyToWorldPos(x: number, z: number, altitude?: number, duration?: number): void;
  setLayerToggle(key: keyof LayerToggles, enabled: boolean): void;
  setQuality(preset: QualityPreset): void;
  toggleAudio(enabled?: boolean): boolean;
  toggleMeasureMode(enabled?: boolean): boolean;
  captureSnapshot(): void;
  startTour(): void;
  stopTour(): void;
  getTelemetry(): TelemetryData;
  onTelemetry(cb: (data: TelemetryData) => void): () => void;
  onMeasureUpdate(cb: (state: MeasureState) => void): () => void;
  getCamera(): THREE.PerspectiveCamera;
  getRenderer(): THREE.WebGLRenderer;
  getScene(): THREE.Scene;
}

export interface UIHandle {
  update(telemetry: TelemetryData, camera: THREE.PerspectiveCamera): void;
  setLoadingProgress?(progress: number, message: string): void;
  hideLoading(): void;
  showTourCaption(title: string, subtitle: string): void;
  destroy(): void;
}
