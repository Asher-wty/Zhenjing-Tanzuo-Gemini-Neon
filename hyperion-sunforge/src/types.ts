import * as THREE from 'three';

export type AtmosphereMoodId = 'ignition' | 'eclipse' | 'nebula' | 'dawn';

export type CameraPresetId =
  | 'panorama'
  | 'core'
  | 'rings'
  | 'cloudskim'
  | 'arch'
  | 'zenith';

export type ExperienceMode = 'intro' | 'director' | 'explore';

export type OverridableParamKey =
  | 'solarPower'
  | 'ringAlignment'
  | 'petalAperture'
  | 'cloudStorm'
  | 'timeScale'
  | 'bloomStrength'
  | 'anamorphicStrength';

export interface AtmospherePalette {
  id: AtmosphereMoodId;
  name: string;
  subtitle: string;
  skyZenith: string;
  skyHorizon: string;
  fogColor: string;
  starCoreHot: string;
  starCoreMid: string;
  starCorona: string;
  cloudShadow: string;
  cloudLit: string;
  rimLight: string;
  accentGold: string;
  anamorphicTint: string;
  ambientIntensity: number;
  exposure: number;
}

export const ATMOSPHERE_PALETTES: Record<AtmosphereMoodId, AtmospherePalette> = {
  ignition: {
    id: 'ignition',
    name: 'Solar Ignition',
    subtitle: '恒星烈焰',
    skyZenith: '#050812',
    skyHorizon: '#1D2940',
    fogColor: '#111827',
    starCoreHot: '#FFF7E4',
    starCoreMid: '#FF9B3D',
    starCorona: '#E46A24',
    cloudShadow: '#0C1220',
    cloudLit: '#E5A254',
    rimLight: '#4B86C4',
    accentGold: '#D9A75B',
    anamorphicTint: '#F2B86B',
    ambientIntensity: 0.44,
    exposure: 1.08,
  },
  eclipse: {
    id: 'eclipse',
    name: 'Eclipse Sanctum',
    subtitle: '日蚀圣殿',
    skyZenith: '#03050C',
    skyHorizon: '#111D32',
    fogColor: '#0A101E',
    starCoreHot: '#EAF4FF',
    starCoreMid: '#5E9BE0',
    starCorona: '#C49456',
    cloudShadow: '#070B14',
    cloudLit: '#6189B8',
    rimLight: '#7EB4EE',
    accentGold: '#C79B58',
    anamorphicTint: '#6EA8E8',
    ambientIntensity: 0.36,
    exposure: 1.04,
  },
  nebula: {
    id: 'nebula',
    name: 'Crimson Nebula',
    subtitle: '赤红星云',
    skyZenith: '#0E060A',
    skyHorizon: '#3E1A19',
    fogColor: '#241013',
    starCoreHot: '#FFF0D8',
    starCoreMid: '#EE6A32',
    starCorona: '#B83424',
    cloudShadow: '#160A0D',
    cloudLit: '#D97644',
    rimLight: '#DF955B',
    accentGold: '#D69553',
    anamorphicTint: '#EA6B45',
    ambientIntensity: 0.42,
    exposure: 1.06,
  },
  dawn: {
    id: 'dawn',
    name: 'Celestial Dawn',
    subtitle: '天穹破晓',
    skyZenith: '#0C1728',
    skyHorizon: '#463A38',
    fogColor: '#27242B',
    starCoreHot: '#FFFDF7',
    starCoreMid: '#F4BE6A',
    starCorona: '#E38D48',
    cloudShadow: '#182133',
    cloudLit: '#F0D5B2',
    rimLight: '#8EB8E5',
    accentGold: '#E4B86B',
    anamorphicTint: '#F7D79C',
    ambientIntensity: 0.54,
    exposure: 1.12,
  },
};

export interface SimulationState {
  mode: ExperienceMode;
  mood: AtmosphereMoodId;
  playing: boolean;
  timelineTime: number;
  timelineDuration: number;
  currentActIndex: number;
  solarPower: number;
  ringAlignment: number;
  petalAperture: number;
  cloudStorm: number;
  timeScale: number;
  bloomStrength: number;
  anamorphicStrength: number;
  pulseWave: number;
  implosion: number;
  cameraShake: number;
  manualOverrides: Partial<Record<OverridableParamKey, number>>;
}

export interface ActDefinition {
  index: number;
  code: string;
  title: string;
  subtitleZh: string;
  caption: string;
  startTime: number;
  endTime: number;
}

export interface TelemetryStats {
  fps: number;
  triangles: number;
  drawCalls: number;
  resolution: string;
}

export interface ProceduralTextureSet {
  basaltAlbedo: THREE.CanvasTexture;
  basaltBump: THREE.CanvasTexture;
  basaltRoughness: THREE.CanvasTexture;
  titaniumAlbedo: THREE.CanvasTexture;
  titaniumBump: THREE.CanvasTexture;
  titaniumRoughness: THREE.CanvasTexture;
  goldAlbedo: THREE.CanvasTexture;
  goldBump: THREE.CanvasTexture;
  foilNormal: THREE.CanvasTexture;
  runeEmissive: THREE.CanvasTexture;
  dispose(): void;
}

export function createInitialSimulationState(timelineDuration = 65): SimulationState {
  return {
    mode: 'intro',
    mood: 'ignition',
    playing: true,
    timelineTime: 0,
    timelineDuration,
    currentActIndex: 0,
    solarPower: 0.78,
    ringAlignment: 0.65,
    petalAperture: 0.72,
    cloudStorm: 0.55,
    timeScale: 1.0,
    bloomStrength: 0.85,
    anamorphicStrength: 0.82,
    pulseWave: 0,
    implosion: 0,
    cameraShake: 0,
    manualOverrides: {},
  };
}
