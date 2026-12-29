import * as THREE from 'three';
import type {
  CameraMode,
  DriveRouteId,
  LandmarkDef,
  LivingSystemsHandle,
  LivingSystemsUpdateResult,
  QualityPreset,
  Season,
  TourCaption,
  UpdateState,
  WeatherType,
} from '../core/types';
import { computeNightFactor, createAtmosphereSystem } from './atmosphere';
import { createAudioSystem } from './audio';
import { createCameraDirector } from './camera';
import { createSubwaySystem } from './subway';
import { createTrafficSystem } from './traffic';
import { createWeatherSystem } from './weather';

export { computeNightFactor } from './atmosphere';

/**
 * Builds and integrates all Beijing Living City Systems:
 * - Dynamic 24h Sky Dome, Sun/Moon, Twinkling Stars, Drifting Clouds, Camera-Following Shadows & Fog
 * - 1,860+ Bidirectional Ring Road & Expressway Vehicles, 6 Articulated Fuxinghao HSR Trains, 14 Dual-Airport Airliners
 * - 8-Line Illuminated 3D Beijing Subway Network & 70 Animated Metro Trains (with X-Ray mode)
 * - GPU-Animated Rain Streaks, Imperial Snowflakes & Morning Mist Bands
 * - Multi-Mode Camera Director (Damped Orbit/WASD Fly, FlyTo, 10-Stop Cinematic Auto-Tour, Ring Road Drive)
 * - Pure Web Audio Procedural Soundscape (Altitude Wind, Urban Ambience, Imperial Pentatonic Shimmer)
 */
export function buildLivingSystems(
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  domElement: HTMLElement
): LivingSystemsHandle {
  const group = new THREE.Group();
  group.name = 'LivingCitySystems';

  const atmosphere = createAtmosphereSystem(scene);
  const traffic = createTrafficSystem();
  const subway = createSubwaySystem();
  const weather = createWeatherSystem();
  const cameraDirector = createCameraDirector(camera, domElement);
  const audio = createAudioSystem();

  group.add(atmosphere.group);
  group.add(traffic.group);
  group.add(subway.group);
  group.add(weather.group);

  function update(
    state: UpdateState,
    targetScene: THREE.Scene,
    activeCamera: THREE.PerspectiveCamera
  ): LivingSystemsUpdateResult {
    // 1. Update camera director first so atmosphere, weather, traffic & audio see latest camera pose
    const camResult = cameraDirector.update(state);

    // 2. Synchronize 24h sky dome, stars, moon, clouds, camera-following shadow frustum & fog
    atmosphere.update(state, targetScene, activeCamera, cameraDirector.getTarget());

    // 3. Update GPU weather particles & snow accumulation
    const snowAmount = weather.update(state, activeCamera);

    // 4. Update ring traffic, Fuxinghao bullet trains & dual-airport aviation
    traffic.update(state, activeCamera);

    // 5. Update 3D Beijing Metro lines & trains
    subway.update(state);

    // 6. Update procedural soundscape (no-op while muted)
    audio.update(state, activeCamera);

    return {
      snowAmount,
      tourActive: camResult.tourActive,
      tourCaption: camResult.tourCaption,
    };
  }

  function setWeather(nextWeather: WeatherType): void {
    weather.setWeather(nextWeather);
  }

  function setSeason(nextSeason: Season): void {
    weather.setSeason(nextSeason);
  }

  function setCameraMode(mode: CameraMode): void {
    cameraDirector.setMode(mode);
    subway.setSubwayXray(mode === 'subway-xray');
  }

  function setRingDriveId(routeId: DriveRouteId): void {
    cameraDirector.setRingDriveId(routeId);
  }

  function flyTo(
    target: THREE.Vector3,
    cameraPos: THREE.Vector3,
    duration?: number
  ): void {
    cameraDirector.flyTo(target, cameraPos, duration);
  }

  function flyToLandmark(landmark: LandmarkDef, duration?: number): void {
    cameraDirector.flyToLandmark(landmark, duration);
  }

  function flyToWorldPos(
    x: number,
    z: number,
    altitude?: number,
    duration?: number
  ): void {
    cameraDirector.flyToWorldPos(x, z, altitude, duration);
  }

  function startTour(): void {
    cameraDirector.startTour();
  }

  function stopTour(): void {
    cameraDirector.stopTour();
  }

  function isTourActive(): boolean {
    return cameraDirector.isTourActive();
  }

  function getTourCaption(): TourCaption | null {
    return cameraDirector.getTourCaption();
  }

  function getCameraTarget(): THREE.Vector3 {
    return cameraDirector.getTarget();
  }

  function setAudioEnabled(enabled: boolean): boolean {
    return audio.setEnabled(enabled);
  }

  function isAudioEnabled(): boolean {
    return audio.isEnabled();
  }

  function setSubwayXray(on: boolean): void {
    subway.setSubwayXray(on);
  }

  function setShadowQuality(preset: QualityPreset): void {
    atmosphere.setShadowQuality(preset);
  }

  function dispose(): void {
    atmosphere.dispose();
    traffic.dispose();
    subway.dispose();
    weather.dispose();
    cameraDirector.dispose();
    audio.dispose();
  }

  return {
    group,
    computeNightFactor,
    update,
    setWeather,
    setSeason,
    setCameraMode,
    setRingDriveId,
    flyTo,
    flyToLandmark,
    flyToWorldPos,
    startTour,
    stopTour,
    isTourActive,
    getTourCaption,
    getCameraTarget,
    setAudioEnabled,
    isAudioEnabled,
    setSubwayXray,
    setShadowQuality,
    dispose,
  };
}
