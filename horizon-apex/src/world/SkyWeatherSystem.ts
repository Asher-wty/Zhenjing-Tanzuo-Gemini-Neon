import * as THREE from 'three';
import type { WeatherPresetId } from '../types';

export interface WeatherPresetConfig {
  id: WeatherPresetId;
  label: string;
  labelZh: string;
  timeOfDay: number; // 0..24 hours
  sunAzimuthDeg: number; // 0 = South (+Z), 180 = North (-Z), -90 = West (-X), +90 = East (+X)
  sunElevationDeg: number;
  zenithColor: string;
  midSkyColor: string;
  horizonColor: string;
  groundBounceColor: string;
  sunColor: string;
  sunDiscColor: string;
  sunIntensity: number;
  hemiSkyColor: string;
  hemiGroundColor: string;
  hemiIntensity: number;
  rimLightColor: string;
  rimLightIntensity: number;
  fogColor: string;
  fogDensity: number;
  cloudCoverage: number;
  cloudSpeed: number;
  cloudColorLit: string;
  cloudColorShadow: string;
  starIntensity: number;
  nightFactor: number;
  wetness: number;
  rainIntensity: number;
  neonIntensity: number;
  sakuraVisibility: number;
  hasLightning: boolean;
  envIntensity: number;
}

export const WEATHER_PRESETS: Record<WeatherPresetId, WeatherPresetConfig> = {
  sakura_sunset: {
    id: 'sakura_sunset',
    label: 'Sakura Sunset',
    labelZh: '樱花日落',
    timeOfDay: 17.85,
    // Low golden-magenta sun just left (West-Northwest) of Mt. Fuji when looking North from Festival
    sunAzimuthDeg: -146,
    sunElevationDeg: 9.2,
    zenithColor: '#161b46',
    midSkyColor: '#6d396e',
    horizonColor: '#ff704e',
    groundBounceColor: '#362139',
    sunColor: '#ff9b5e',
    sunDiscColor: '#ffe2a8',
    sunIntensity: 2.55,
    hemiSkyColor: '#d98eb6',
    hemiGroundColor: '#54425c',
    hemiIntensity: 1.25,
    rimLightColor: '#4be8ff',
    rimLightIntensity: 0.45,
    fogColor: '#c85c6b',
    fogDensity: 0.00052,
    cloudCoverage: 0.44,
    cloudSpeed: 0.011,
    cloudColorLit: '#ff9668',
    cloudColorShadow: '#3f2752',
    starIntensity: 0.35,
    nightFactor: 0.32,
    wetness: 0.22,
    rainIntensity: 0.0,
    neonIntensity: 0.95,
    sakuraVisibility: 1.0,
    hasLightning: false,
    envIntensity: 1.15,
  },
  midnight_rain: {
    id: 'midnight_rain',
    label: 'Midnight Rain',
    labelZh: '午夜暴雨',
    timeOfDay: 23.2,
    sunAzimuthDeg: 145,
    sunElevationDeg: 32.0,
    zenithColor: '#030612',
    midSkyColor: '#0a1430',
    horizonColor: '#1a274d',
    groundBounceColor: '#0b1024',
    sunColor: '#7ea8ff',
    sunDiscColor: '#cfe0ff',
    sunIntensity: 0.88,
    hemiSkyColor: '#3f5ca3',
    hemiGroundColor: '#252c4a',
    hemiIntensity: 1.05,
    rimLightColor: '#ff36a3',
    rimLightIntensity: 0.65,
    fogColor: '#121b38',
    fogDensity: 0.00088,
    cloudCoverage: 0.72,
    cloudSpeed: 0.022,
    cloudColorLit: '#2e4778',
    cloudColorShadow: '#080e20',
    starIntensity: 0.72,
    nightFactor: 0.96,
    wetness: 1.0,
    rainIntensity: 0.85,
    neonIntensity: 1.65,
    sakuraVisibility: 0.25,
    hasLightning: false,
    envIntensity: 1.05,
  },
  fuji_dawn: {
    id: 'fuji_dawn',
    label: 'Fuji Dawn',
    labelZh: '富士破晓',
    timeOfDay: 6.15,
    sunAzimuthDeg: 122,
    sunElevationDeg: 10.5,
    zenithColor: '#25508c',
    midSkyColor: '#8277ab',
    horizonColor: '#ffab88',
    groundBounceColor: '#3f3852',
    sunColor: '#ffbe8a',
    sunDiscColor: '#fff0cc',
    sunIntensity: 2.35,
    hemiSkyColor: '#b9c8f2',
    hemiGroundColor: '#665b6e',
    hemiIntensity: 1.35,
    rimLightColor: '#ff7fb8',
    rimLightIntensity: 0.35,
    fogColor: '#d9989a',
    fogDensity: 0.00058,
    cloudCoverage: 0.36,
    cloudSpeed: 0.009,
    cloudColorLit: '#ffd0b0',
    cloudColorShadow: '#54557a',
    starIntensity: 0.15,
    nightFactor: 0.18,
    wetness: 0.14,
    rainIntensity: 0.0,
    neonIntensity: 0.5,
    sakuraVisibility: 1.0,
    hasLightning: false,
    envIntensity: 1.1,
  },
  alpine_noon: {
    id: 'alpine_noon',
    label: 'Alpine Noon',
    labelZh: '晴空正午',
    timeOfDay: 13.2,
    sunAzimuthDeg: -38,
    sunElevationDeg: 58.0,
    zenithColor: '#1250b8',
    midSkyColor: '#4893e6',
    horizonColor: '#a8dbff',
    groundBounceColor: '#566d5e',
    sunColor: '#fff7e8',
    sunDiscColor: '#ffffff',
    sunIntensity: 3.1,
    hemiSkyColor: '#98d2ff',
    hemiGroundColor: '#6b7a62',
    hemiIntensity: 1.35,
    rimLightColor: '#7fd6ff',
    rimLightIntensity: 0.28,
    fogColor: '#98ccf5',
    fogDensity: 0.00032,
    cloudCoverage: 0.28,
    cloudSpeed: 0.008,
    cloudColorLit: '#ffffff',
    cloudColorShadow: '#88aac9',
    starIntensity: 0.0,
    nightFactor: 0.0,
    wetness: 0.0,
    rainIntensity: 0.0,
    neonIntensity: 0.28,
    sakuraVisibility: 0.85,
    hasLightning: false,
    envIntensity: 1.2,
  },
  cyber_typhoon: {
    id: 'cyber_typhoon',
    label: 'Cyber Typhoon',
    labelZh: '赛博台风',
    timeOfDay: 20.8,
    sunAzimuthDeg: -162,
    sunElevationDeg: 22.0,
    zenithColor: '#050b18',
    midSkyColor: '#112238',
    horizonColor: '#1f3b54',
    groundBounceColor: '#0c1826',
    sunColor: '#6ad8ff',
    sunDiscColor: '#b5f0ff',
    sunIntensity: 0.95,
    hemiSkyColor: '#3a7191',
    hemiGroundColor: '#22364a',
    hemiIntensity: 1.1,
    rimLightColor: '#00f0ff',
    rimLightIntensity: 0.75,
    fogColor: '#162a3d',
    fogDensity: 0.00098,
    cloudCoverage: 0.9,
    cloudSpeed: 0.036,
    cloudColorLit: '#3a6c85',
    cloudColorShadow: '#0a1421',
    starIntensity: 0.12,
    nightFactor: 0.88,
    wetness: 1.0,
    rainIntensity: 1.0,
    neonIntensity: 1.8,
    sakuraVisibility: 0.12,
    hasLightning: true,
    envIntensity: 1.15,
  },
};

const SKY_DOME_VERT = /* glsl */ `
varying vec3 vWorldDir;
void main() {
  vWorldDir = normalize(position);
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
}
`;

const SKY_DOME_FRAG = /* glsl */ `
uniform vec3 uZenithColor;
uniform vec3 uMidSkyColor;
uniform vec3 uHorizonColor;
uniform vec3 uGroundColor;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uSunDiscColor;
uniform vec3 uCloudLitColor;
uniform vec3 uCloudShadowColor;
uniform float uCloudCoverage;
uniform float uCloudSpeed;
uniform float uStarIntensity;
uniform float uNightFactor;
uniform float uTime;
uniform float uLightning;

varying vec3 vWorldDir;

float hash21(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

float noise2D(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.52;
  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
  for (int i = 0; i < 5; i++) {
    v += a * noise2D(p);
    p = rot * p * 2.03 + vec2(13.7, 7.1);
    a *= 0.5;
  }
  return v;
}

void main() {
  vec3 dir = normalize(vWorldDir);
  float y = dir.y;
  float up = clamp(y, 0.0, 1.0);

  // Physically inspired Rayleigh + horizon glow sky gradient
  vec3 lowGrad = mix(uHorizonColor, uMidSkyColor, pow(up, 0.42));
  vec3 skyCol = mix(lowGrad, uZenithColor, smoothstep(0.12, 0.86, up));

  // Below horizon subtle ground atmospheric blend
  if (y < 0.0) {
    skyCol = mix(uHorizonColor * 0.85, uGroundColor, smoothstep(0.0, -0.22, y));
  }

  // Sun / Moon Mie forward-scattering glow + crisp solar/lunar disc
  vec3 sunDir = normalize(uSunDir);
  float sunDot = max(dot(dir, sunDir), 0.0);

  // Broad warm/cool atmospheric scattering around sun
  float mieWide = pow(sunDot, 5.0) * 0.42;
  float mieTight = pow(sunDot, 42.0) * 0.72;
  float horizonBand = exp(-abs(y) * 9.5) * (0.28 + 0.55 * pow(sunDot, 2.5));

  // Crisp glowing solar / lunar disc
  float discRadius = mix(0.99915, 0.99945, uNightFactor);
  float sunDisc = smoothstep(discRadius - 0.00055, discRadius + 0.00025, sunDot);
  float sunCorona = pow(sunDot, 320.0) * 1.45;

  skyCol += uSunColor * (mieWide + mieTight * 0.65 + horizonBand * 0.48) * (1.0 - 0.55 * uNightFactor);
  skyCol += uSunDiscColor * (sunDisc * mix(3.2, 1.65, uNightFactor) + sunCorona * mix(1.0, 0.35, uNightFactor));

  // Twinkling night starfield + faint alpine Milky Way band
  if (uStarIntensity > 0.01 && y > 0.02) {
    vec2 starUv = dir.xz / (y + 0.25) * 62.0;
    vec2 cell = floor(starUv);
    vec2 f = fract(starUv) - 0.5;
    float rnd = hash21(cell);
    if (rnd > 0.968) {
      float d = length(f);
      float twinkle = 0.68 + 0.32 * sin(uTime * (2.5 + fract(rnd * 91.3) * 4.0) + rnd * 62.8);
      float star = smoothstep(0.18, 0.015, d) * twinkle * smoothstep(0.03, 0.28, y);
      vec3 starTint = mix(vec3(0.82, 0.90, 1.0), vec3(1.0, 0.88, 0.78), fract(rnd * 37.0));
      skyCol += starTint * star * uStarIntensity * 1.35;
    }
    // Subtle secondary finer star dust
    vec2 starUv2 = dir.xz / (y + 0.35) * 125.0 + 19.3;
    float rnd2 = hash21(floor(starUv2));
    if (rnd2 > 0.985) {
      float star2 = smoothstep(0.22, 0.02, length(fract(starUv2) - 0.5)) * smoothstep(0.08, 0.35, y);
      skyCol += vec3(0.75, 0.84, 1.0) * star2 * uStarIntensity * 0.6;
    }
  }

  // Animated 2-layer procedural volumetric clouds (cumulus deck + high wispy cirrus)
  if (y > 0.012 && uCloudCoverage > 0.02) {
    vec2 planeUv = dir.xz / (y + 0.14);
    float windT = uTime * uCloudSpeed;

    // Layer 1: High thin cirrus wisps
    vec2 cirrusUv = planeUv * 0.42 + vec2(windT * 0.85, -windT * 0.35);
    float cirrus = fbm(cirrusUv * vec2(1.8, 0.9));
    cirrus = smoothstep(0.54, 0.84, cirrus) * 0.42;

    // Layer 2: Sculpted cumulus cloud deck with sun-edge silver/gold lining
    vec2 cumUv = planeUv * 0.62 + vec2(windT * 1.4, windT * 0.52);
    float warp = fbm(cumUv * 0.75 + vec2(3.1, -2.4));
    float cum = fbm(cumUv + vec2(warp * 0.65, -warp * 0.45));
    float threshold = mix(0.68, 0.28, uCloudCoverage);
    float cloudMask = smoothstep(threshold, threshold + 0.32, cum);

    // Sample offset slightly toward sun for backlit volumetric lighting
    float cumSun = fbm(cumUv + sunDir.xz * 0.14 + vec2(warp * 0.65, -warp * 0.45));
    float selfLit = clamp((cum - cumSun) * 2.2 + 0.52, 0.0, 1.0);
    float silverLining = pow(sunDot, 8.0) * (1.0 - cloudMask * 0.55) * 0.75;

    vec3 cCol = mix(uCloudShadowColor, uCloudLitColor, selfLit);
    cCol += uSunColor * silverLining * (1.0 - 0.6 * uNightFactor);

    // Cyber Typhoon dramatic cloud lightning illumination in northern sky
    if (uLightning > 0.01) {
      float northBolt = smoothstep(-0.1, -0.95, dir.z) * smoothstep(0.05, 0.48, y);
      cCol += vec3(0.62, 0.90, 1.35) * uLightning * (0.45 + 1.35 * northBolt) * (0.35 + cloudMask);
    }

    float horizonFade = smoothstep(0.012, 0.18, y);
    float totalCloud = clamp((cloudMask * 0.88 + cirrus * 0.5) * horizonFade, 0.0, 0.94);
    skyCol = mix(skyCol, cCol, totalCloud);
  }

  // Horizon ambient lightning sky flash during typhoon
  if (uLightning > 0.01) {
    float flashMask = smoothstep(-0.1, -0.9, dir.z) * exp(-abs(y - 0.12) * 3.8);
    skyCol += vec3(0.45, 0.78, 1.15) * uLightning * (0.18 + 0.55 * flashMask);
  }

  // Subtle Tokyo urban horizon neon bounce at night/dusk toward East/South-East bay
  float cityGlowDir = smoothstep(0.1, 0.95, dir.x * 0.8 + dir.z * 0.3);
  float cityBand = exp(-abs(y - 0.03) * 14.0) * uNightFactor * 0.24;
  skyCol += mix(vec3(0.08, 0.55, 0.95), vec3(0.95, 0.16, 0.58), 0.5 + 0.5 * sin(dir.z * 4.0)) * cityGlowDir * cityBand;

  gl_FragColor = vec4(skyCol, 1.0);
}
`;

const RAIN_VERT = /* glsl */ `
attribute vec3 aOffset;
attribute vec2 aParams; // x = speed scale, y = length scale

uniform vec3 uCameraPos;
uniform vec3 uWindVel;
uniform float uTime;
uniform float uRainIntensity;

varying float vAlpha;

void main() {
  // Wrap each raindrop seamlessly inside a 64m x 32m x 64m volume anchored to cameraPos
  vec3 box = vec3(64.0, 32.0, 64.0);
  vec3 dropVel = vec3(uWindVel.x, -28.0 - aParams.x * 11.0, uWindVel.z);
  vec3 animated = aOffset + dropVel * uTime;
  vec3 rel = mod(animated - uCameraPos + box * 0.5, box) - box * 0.5;
  vec3 center = uCameraPos + rel;

  // Build camera-facing elongated streak along drop velocity vector
  vec3 stretchDir = normalize(dropVel);
  vec3 toCam = normalize(uCameraPos - center);
  vec3 side = normalize(cross(stretchDir, toCam));

  float streakLen = (0.75 + aParams.y * 0.7) * (0.65 + 0.55 * uRainIntensity);
  float streakWidth = 0.022;

  vec3 worldPos = center + side * position.x * streakWidth + stretchDir * position.y * streakLen;

  float dist = length(rel.xz);
  float edgeFade = (1.0 - smoothstep(18.0, 31.0, dist)) * smoothstep(1.8, 5.2, dist);
  float vertFade = 1.0 - smoothstep(10.0, 15.8, abs(rel.y));
  vAlpha = edgeFade * vertFade * (0.45 + 0.55 * (position.y + 0.5)) * uRainIntensity;

  gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
}
`;

const RAIN_FRAG = /* glsl */ `
uniform vec3 uRainColor;
uniform float uLightning;

varying float vAlpha;

void main() {
  if (vAlpha < 0.01) discard;
  vec3 col = uRainColor + vec3(0.45, 0.72, 1.0) * uLightning * 0.65;
  gl_FragColor = vec4(col, vAlpha * 0.52);
}
`;

function degToRad(d: number): number {
  return (d * Math.PI) / 180;
}

function directionFromAzimuthElevation(azimuthDeg: number, elevationDeg: number, out: THREE.Vector3): THREE.Vector3 {
  const az = degToRad(azimuthDeg);
  const el = degToRad(elevationDeg);
  const cosEl = Math.cos(el);
  out.set(Math.sin(az) * cosEl, Math.sin(el), Math.cos(az) * cosEl).normalize();
  return out;
}

export class SkyWeatherSystem {
  readonly group: THREE.Group;
  readonly sunLight: THREE.DirectionalLight;
  readonly hemiLight: THREE.HemisphereLight;
  readonly rimLight: THREE.DirectionalLight;

  private readonly scene: THREE.Scene;
  private readonly pmremGenerator: THREE.PMREMGenerator;
  private readonly pmremCache = new Map<string, THREE.WebGLRenderTarget>();

  private presetId: WeatherPresetId = 'sakura_sunset';
  private config: WeatherPresetConfig = WEATHER_PRESETS.sakura_sunset;
  private timeOfDayOverride: number | null = null;

  private readonly skyDome: THREE.Mesh;
  private readonly skyMaterial: THREE.ShaderMaterial;
  private readonly rainMesh: THREE.Mesh;
  private readonly rainMaterial: THREE.ShaderMaterial;
  private readonly fog: THREE.FogExp2;

  private readonly envScene: THREE.Scene;
  private readonly envSkyMat: THREE.ShaderMaterial;
  private readonly envNeonMeshes: THREE.MeshBasicMaterial[] = [];

  private readonly sunDirection = new THREE.Vector3(-0.55, 0.16, -0.82).normalize();
  private readonly sunColor = new THREE.Color('#ff9b5e');
  private readonly horizonColor = new THREE.Color('#ff704e');
  private readonly zenithColor = new THREE.Color('#161b46');
  private readonly fogColor = new THREE.Color('#c85c6b');

  private activeWetness = 0.22;
  private activeRain = 0.0;
  private activeNight = 0.32;
  private activeNeon = 0.95;
  private baseSunIntensity = 2.55;
  private lightningIntensity = 0.0;
  private nextLightningTime = 4.2;
  private lightningDuration = 0.45;
  private lightningTimer = 0.0;
  private activeEnvMap: THREE.Texture | null = null;
  private lastEnvOverrideKey = '';
  private lastCamPos = new THREE.Vector3();
  private hasLastCam = false;

  // Scratch vectors to avoid per-frame allocations
  private readonly tmpVec = new THREE.Vector3();
  private readonly tmpLightPos = new THREE.Vector3();
  private readonly tmpWind = new THREE.Vector3();
  private readonly tmpZenith = new THREE.Color();
  private readonly tmpMid = new THREE.Color();
  private readonly tmpHorizon = new THREE.Color();
  private readonly tmpSun = new THREE.Color();
  private readonly tmpFog = new THREE.Color();

  constructor(scene: THREE.Scene, renderer: THREE.WebGLRenderer) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.name = 'SkyWeatherSystem';

    // Enable crisp PCF soft shadows
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.pmremGenerator = new THREE.PMREMGenerator(renderer);
    this.pmremGenerator.compileEquirectangularShader();

    // Fog synced smoothly to sky horizon
    this.fog = new THREE.FogExp2(this.config.fogColor, this.config.fogDensity);
    this.scene.fog = this.fog;

    // 1. Atmospheric Rayleigh/Mie Sky Dome
    const skyGeo = new THREE.SphereGeometry(3600, 48, 32);
    this.skyMaterial = new THREE.ShaderMaterial({
      vertexShader: SKY_DOME_VERT,
      fragmentShader: SKY_DOME_FRAG,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uZenithColor: { value: new THREE.Color(this.config.zenithColor) },
        uMidSkyColor: { value: new THREE.Color(this.config.midSkyColor) },
        uHorizonColor: { value: new THREE.Color(this.config.horizonColor) },
        uGroundColor: { value: new THREE.Color(this.config.groundBounceColor) },
        uSunDir: { value: this.sunDirection.clone() },
        uSunColor: { value: new THREE.Color(this.config.sunColor) },
        uSunDiscColor: { value: new THREE.Color(this.config.sunDiscColor) },
        uCloudLitColor: { value: new THREE.Color(this.config.cloudColorLit) },
        uCloudShadowColor: { value: new THREE.Color(this.config.cloudColorShadow) },
        uCloudCoverage: { value: this.config.cloudCoverage },
        uCloudSpeed: { value: this.config.cloudSpeed },
        uStarIntensity: { value: this.config.starIntensity },
        uNightFactor: { value: this.config.nightFactor },
        uTime: { value: 0 },
        uLightning: { value: 0 },
      },
    });
    this.skyDome = new THREE.Mesh(skyGeo, this.skyMaterial);
    this.skyDome.frustumCulled = false;
    this.skyDome.renderOrder = -100;
    this.group.add(this.skyDome);

    // 2. Primary Sun/Moon Shadow-Casting Directional Light (2048x2048)
    this.sunLight = new THREE.DirectionalLight(this.config.sunColor, this.config.sunIntensity);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 20;
    this.sunLight.shadow.camera.far = 520;
    const shadowSpan = 105;
    this.sunLight.shadow.camera.left = -shadowSpan;
    this.sunLight.shadow.camera.right = shadowSpan;
    this.sunLight.shadow.camera.top = shadowSpan;
    this.sunLight.shadow.camera.bottom = -shadowSpan;
    this.sunLight.shadow.bias = -0.00038;
    this.sunLight.shadow.normalBias = 0.045;
    this.group.add(this.sunLight);
    this.group.add(this.sunLight.target);

    // 3. Hemisphere Sky/Ground Bounce Light
    this.hemiLight = new THREE.HemisphereLight(
      this.config.hemiSkyColor,
      this.config.hemiGroundColor,
      this.config.hemiIntensity
    );
    this.group.add(this.hemiLight);

    // 4. Stylized Neon / Sky Rim Fill Light (makes cars pop sculpturally from behind)
    this.rimLight = new THREE.DirectionalLight(this.config.rimLightColor, this.config.rimLightIntensity);
    this.rimLight.castShadow = false;
    this.group.add(this.rimLight);

    // 5. GPU-Wrapped 3D Rain Streak Particle Curtain
    this.rainMaterial = new THREE.ShaderMaterial({
      vertexShader: RAIN_VERT,
      fragmentShader: RAIN_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      fog: false,
      uniforms: {
        uCameraPos: { value: new THREE.Vector3() },
        uWindVel: { value: new THREE.Vector3(-4.0, 0, -2.5) },
        uTime: { value: 0 },
        uRainIntensity: { value: 0 },
        uRainColor: { value: new THREE.Color('#9ed4ff') },
        uLightning: { value: 0 },
      },
    });
    this.rainMesh = this.buildRainMesh();
    this.rainMesh.visible = false;
    this.group.add(this.rainMesh);

    // 6. Lightweight Offscreen PMREM Scene (Sky + HDR Sun + Tokyo Neon Accent Strips)
    const { envScene, envSkyMat, neonMats } = this.buildEnvScene();
    this.envScene = envScene;
    this.envSkyMat = envSkyMat;
    this.envNeonMeshes = neonMats;

    this.scene.add(this.group);
    this.setPreset('sakura_sunset');
  }

  private buildRainMesh(): THREE.Mesh {
    const count = 1500;
    const baseGeo = new THREE.PlaneGeometry(1, 1);
    const instGeo = new THREE.InstancedBufferGeometry();
    instGeo.index = baseGeo.index;
    instGeo.attributes.position = baseGeo.attributes.position;

    const offsets = new Float32Array(count * 3);
    const params = new Float32Array(count * 2);

    // Deterministic LCG for crisp repeatable rain distribution
    let seed = 133791;
    const rand = (): number => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967295;
    };

    for (let i = 0; i < count; i++) {
      offsets[i * 3 + 0] = (rand() - 0.5) * 64;
      offsets[i * 3 + 1] = (rand() - 0.5) * 32;
      offsets[i * 3 + 2] = (rand() - 0.5) * 64;
      params[i * 2 + 0] = rand();
      params[i * 2 + 1] = rand();
    }

    instGeo.setAttribute('aOffset', new THREE.InstancedBufferAttribute(offsets, 3));
    instGeo.setAttribute('aParams', new THREE.InstancedBufferAttribute(params, 2));
    instGeo.instanceCount = count;

    baseGeo.dispose();

    const mesh = new THREE.Mesh(instGeo, this.rainMaterial);
    mesh.frustumCulled = false;
    mesh.renderOrder = 25;
    return mesh;
  }

  private buildEnvScene(): {
    envScene: THREE.Scene;
    envSkyMat: THREE.ShaderMaterial;
    neonMats: THREE.MeshBasicMaterial[];
  } {
    const envScene = new THREE.Scene();

    const envSkyMat = new THREE.ShaderMaterial({
      vertexShader: SKY_DOME_VERT,
      fragmentShader: /* glsl */ `
        uniform vec3 uZenithColor;
        uniform vec3 uMidSkyColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uGroundColor;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform vec3 uSunDiscColor;
        uniform float uNightFactor;
        varying vec3 vWorldDir;
        void main() {
          vec3 dir = normalize(vWorldDir);
          float y = dir.y;
          float up = clamp(y, 0.0, 1.0);
          vec3 col = mix(mix(uHorizonColor, uMidSkyColor, pow(up, 0.45)), uZenithColor, smoothstep(0.15, 0.85, up));
          if (y < 0.0) {
            col = mix(uHorizonColor * 0.55, uGroundColor, smoothstep(0.0, -0.35, y));
          }
          float sDot = max(dot(dir, normalize(uSunDir)), 0.0);
          col += uSunColor * pow(sDot, 8.0) * mix(1.4, 0.55, uNightFactor);
          col += uSunDiscColor * pow(sDot, 96.0) * mix(4.2, 1.8, uNightFactor);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uZenithColor: { value: new THREE.Color() },
        uMidSkyColor: { value: new THREE.Color() },
        uHorizonColor: { value: new THREE.Color() },
        uGroundColor: { value: new THREE.Color() },
        uSunDir: { value: new THREE.Vector3(0, 1, 0) },
        uSunColor: { value: new THREE.Color() },
        uSunDiscColor: { value: new THREE.Color() },
        uNightFactor: { value: 0 },
      },
    });
    envScene.add(new THREE.Mesh(new THREE.SphereGeometry(40, 24, 16), envSkyMat));

    // Photorealistic atmospheric sky & delicate Tokyo Bay specular strips (gives cars sleek reflections with ZERO hot-pink/orange road blotches!)
    const neonMats: THREE.MeshBasicMaterial[] = [];
    const stripConfigs: Array<{ pos: [number, number, number]; rotY: number; color: string; w: number; h: number }> = [
      // Subtle Tokyo Bay cool cyan skyline glint to the East (+X)
      { pos: [28, 3.2, 0], rotY: -Math.PI / 2, color: '#3898c8', w: 14, h: 1.1 },
      // Soft atmospheric moonlight / twilight rim strip to the West (-X, cool slate-indigo — NEVER hot pink!)
      { pos: [-28, 7.5, 0], rotY: Math.PI / 2, color: '#5a78a8', w: 12, h: 1.0 },
      // Subtle northern alpine sky sheen toward Mt. Fuji (-Z)
      { pos: [0, 9.5, -28], rotY: 0, color: '#7fa2cc', w: 14, h: 1.1 },
      // Soft festival twilight horizon fill to the South (+Z)
      { pos: [0, 8.5, 28], rotY: Math.PI, color: '#6b7eb0', w: 12, h: 1.0 },
      // Crisp high overhead studio-like cloud specular ribbons for glossy car roof/hood highlights
      { pos: [16, 17.0, -16], rotY: -Math.PI / 4, color: '#dcecff', w: 16, h: 1.6 },
      { pos: [-16, 17.0, 16], rotY: (3 * Math.PI) / 4, color: '#bcd8f5', w: 16, h: 1.6 },
    ];

    for (const cfg of stripConfigs) {
      const mat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(cfg.color),
        side: THREE.DoubleSide,
      });
      neonMats.push(mat);
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(cfg.w, cfg.h), mat);
      plane.position.set(cfg.pos[0], cfg.pos[1], cfg.pos[2]);
      plane.rotation.y = cfg.rotY;
      envScene.add(plane);
    }

    return { envScene, envSkyMat, neonMats };
  }

  private applyEffectiveAtmosphere(refreshEnv: boolean): void {
    const cfg = this.config;
    const hours = this.timeOfDayOverride !== null ? ((this.timeOfDayOverride % 24) + 24) % 24 : cfg.timeOfDay;

    if (this.timeOfDayOverride === null) {
      // Exact art-directed preset look
      directionFromAzimuthElevation(cfg.sunAzimuthDeg, cfg.sunElevationDeg, this.sunDirection);
      this.zenithColor.set(cfg.zenithColor);
      this.tmpMid.set(cfg.midSkyColor);
      this.horizonColor.set(cfg.horizonColor);
      this.sunColor.set(cfg.sunColor);
      this.fogColor.set(cfg.fogColor);
      this.activeNight = cfg.nightFactor;
      this.activeNeon = cfg.neonIntensity;

      this.skyMaterial.uniforms.uZenithColor.value.copy(this.zenithColor);
      this.skyMaterial.uniforms.uMidSkyColor.value.copy(this.tmpMid);
      this.skyMaterial.uniforms.uHorizonColor.value.copy(this.horizonColor);
      this.skyMaterial.uniforms.uGroundColor.value.set(cfg.groundBounceColor);
      this.skyMaterial.uniforms.uSunColor.value.copy(this.sunColor);
      this.skyMaterial.uniforms.uSunDiscColor.value.set(cfg.sunDiscColor);
      this.skyMaterial.uniforms.uCloudLitColor.value.set(cfg.cloudColorLit);
      this.skyMaterial.uniforms.uCloudShadowColor.value.set(cfg.cloudColorShadow);
      this.skyMaterial.uniforms.uCloudCoverage.value = cfg.cloudCoverage;
      this.skyMaterial.uniforms.uCloudSpeed.value = cfg.cloudSpeed;
      this.skyMaterial.uniforms.uStarIntensity.value = cfg.starIntensity;
      this.skyMaterial.uniforms.uNightFactor.value = this.activeNight;

      this.sunLight.color.copy(this.sunColor);
      this.baseSunIntensity = cfg.sunIntensity;
      this.sunLight.intensity = this.baseSunIntensity;
      this.hemiLight.color.set(cfg.hemiSkyColor);
      this.hemiLight.groundColor.set(cfg.hemiGroundColor);
      this.hemiLight.intensity = cfg.hemiIntensity;
      this.rimLight.color.set(cfg.rimLightColor);
      this.rimLight.intensity = cfg.rimLightIntensity;
    } else {
      // Smooth Photo Mode / Manual Time-of-Day sun arc (6h sunrise East -> 12h zenith -> 18h sunset West -> night moon)
      const dayAngle = ((hours - 6) / 12) * Math.PI; // 0 at 6:00, PI/2 at 12:00, PI at 18:00
      const sunSin = Math.sin(dayAngle);
      const isNight = sunSin < -0.05;

      const azDeg = isNight
        ? 150 + ((hours < 6 ? hours + 24 : hours) - 18) * 14
        : 120 - ((hours - 6) / 12) * 265;
      const elDeg = isNight
        ? Math.max(18, Math.min(48, Math.abs(sunSin) * 52 + 16))
        : Math.max(4.5, sunSin * 62);
      directionFromAzimuthElevation(azDeg, elDeg, this.sunDirection);

      // Blend continuously between Dawn (6h), Noon (13h), Sunset (18h), and Midnight (23h)
      const goldenFactor = Math.exp(-Math.pow((hours - 17.9) / 1.5, 2)) + Math.exp(-Math.pow((hours - 6.1) / 1.5, 2));
      const dayFactor = THREE.MathUtils.clamp(sunSin * 1.4 + 0.15, 0, 1);
      const nightFactor = THREE.MathUtils.clamp(1 - dayFactor - goldenFactor * 0.45, 0, 1);
      this.activeNight = nightFactor;
      this.activeNeon = THREE.MathUtils.lerp(0.28, 1.65, Math.min(1, nightFactor + goldenFactor * 0.55));

      this.tmpZenith.set('#1250b8').lerp(new THREE.Color('#161b46'), THREE.MathUtils.clamp(goldenFactor, 0, 1));
      this.tmpZenith.lerp(new THREE.Color('#040817'), nightFactor);

      this.tmpMid.set('#4893e6').lerp(new THREE.Color('#743c72'), THREE.MathUtils.clamp(goldenFactor, 0, 1));
      this.tmpMid.lerp(new THREE.Color('#0d1a38'), nightFactor);

      this.tmpHorizon.set('#a8dbff').lerp(new THREE.Color('#ff724f'), THREE.MathUtils.clamp(goldenFactor, 0, 1));
      this.tmpHorizon.lerp(new THREE.Color('#1a284c'), nightFactor);

      this.tmpSun.set('#fff6e5').lerp(new THREE.Color('#ff9457'), THREE.MathUtils.clamp(goldenFactor, 0, 1));
      this.tmpSun.lerp(new THREE.Color('#80aaff'), nightFactor);

      this.tmpFog.copy(this.tmpHorizon).lerp(this.tmpMid, 0.35);

      this.zenithColor.copy(this.tmpZenith);
      this.horizonColor.copy(this.tmpHorizon);
      this.sunColor.copy(this.tmpSun);
      this.fogColor.copy(this.tmpFog);

      this.skyMaterial.uniforms.uZenithColor.value.copy(this.zenithColor);
      this.skyMaterial.uniforms.uMidSkyColor.value.copy(this.tmpMid);
      this.skyMaterial.uniforms.uHorizonColor.value.copy(this.horizonColor);
      this.skyMaterial.uniforms.uGroundColor.value.copy(this.tmpMid).multiplyScalar(0.45);
      this.skyMaterial.uniforms.uSunColor.value.copy(this.sunColor);
      this.skyMaterial.uniforms.uSunDiscColor.value.copy(this.sunColor).lerp(new THREE.Color('#ffffff'), 0.5);
      this.skyMaterial.uniforms.uCloudLitColor.value.copy(this.sunColor).lerp(new THREE.Color('#ffffff'), dayFactor * 0.5);
      this.skyMaterial.uniforms.uCloudShadowColor.value.copy(this.tmpMid).multiplyScalar(0.55);
      this.skyMaterial.uniforms.uCloudCoverage.value = cfg.cloudCoverage;
      this.skyMaterial.uniforms.uCloudSpeed.value = cfg.cloudSpeed;
      this.skyMaterial.uniforms.uStarIntensity.value = THREE.MathUtils.clamp(nightFactor * 0.85 + goldenFactor * 0.18, 0, 0.9);
      this.skyMaterial.uniforms.uNightFactor.value = nightFactor;

      this.sunLight.color.copy(this.sunColor);
      this.baseSunIntensity = THREE.MathUtils.lerp(0.9, 3.05, dayFactor);
      this.sunLight.intensity = this.baseSunIntensity;
      this.hemiLight.color.copy(this.tmpMid).lerp(new THREE.Color('#ffffff'), 0.25);
      this.hemiLight.groundColor.copy(this.tmpMid).multiplyScalar(0.35);
      this.hemiLight.intensity = THREE.MathUtils.lerp(0.85, 1.25, dayFactor);
      this.rimLight.color.set(nightFactor > 0.5 ? '#ff38a8' : '#4be8ff');
      this.rimLight.intensity = THREE.MathUtils.lerp(0.3, 0.68, nightFactor);
    }

    this.skyMaterial.uniforms.uSunDir.value.copy(this.sunDirection);
    this.activeWetness = cfg.wetness;
    this.activeRain = cfg.rainIntensity;

    // Sync scene exponential fog seamlessly with sky horizon
    this.fog.color.copy(this.fogColor);
    this.fog.density = cfg.fogDensity;

    // Position opposite-side rim light
    this.rimLight.position.set(-this.sunDirection.x * 180, 90, -this.sunDirection.z * 180);

    // Toggle rain curtain visibility
    this.rainMesh.visible = this.activeRain > 0.02;
    this.rainMaterial.uniforms.uRainIntensity.value = this.activeRain;
    this.rainMaterial.uniforms.uRainColor.value.set(
      this.presetId === 'cyber_typhoon' ? '#7ef0ff' : '#a8d0ff'
    );

    if (refreshEnv) {
      this.updatePMREM();
    }
  }

  private updatePMREM(): void {
    const overrideBucket =
      this.timeOfDayOverride === null ? 'preset' : Math.round(this.timeOfDayOverride * 2).toString();
    const cacheKey = `${this.presetId}:${overrideBucket}`;

    if (cacheKey === this.lastEnvOverrideKey && this.activeEnvMap) {
      this.scene.environment = this.activeEnvMap;
      return;
    }

    let rt = this.pmremCache.get(cacheKey);
    if (!rt) {
      this.envSkyMat.uniforms.uZenithColor.value.copy(this.skyMaterial.uniforms.uZenithColor.value);
      this.envSkyMat.uniforms.uMidSkyColor.value.copy(this.skyMaterial.uniforms.uMidSkyColor.value);
      this.envSkyMat.uniforms.uHorizonColor.value.copy(this.skyMaterial.uniforms.uHorizonColor.value);
      this.envSkyMat.uniforms.uGroundColor.value.copy(this.skyMaterial.uniforms.uGroundColor.value);
      this.envSkyMat.uniforms.uSunDir.value.copy(this.sunDirection);
      this.envSkyMat.uniforms.uSunColor.value.copy(this.sunColor);
      this.envSkyMat.uniforms.uSunDiscColor.value.copy(this.skyMaterial.uniforms.uSunDiscColor.value);
      this.envSkyMat.uniforms.uNightFactor.value = this.activeNight;

      // Scale subtle atmospheric specular ribbons cleanly so cars stay glossy while wet tarmac stays photorealistic obsidian!
      const neonScale = Math.max(0.28, Math.min(0.85, 0.35 + this.activeNeon * 0.28));
      const baseColors = ['#3898c8', '#5a78a8', '#7fa2cc', '#6b7eb0', '#dcecff', '#bcd8f5'];
      for (let i = 0; i < this.envNeonMeshes.length; i++) {
        this.envNeonMeshes[i].color.set(baseColors[i]).multiplyScalar(neonScale);
      }

      rt = this.pmremGenerator.fromScene(this.envScene, 0.035);

      // Keep cache compact when scrubbing Photo Mode time slider
      if (this.pmremCache.size > 14 && this.timeOfDayOverride !== null) {
        const firstKey = this.pmremCache.keys().next().value;
        if (firstKey && !firstKey.endsWith(':preset')) {
          this.pmremCache.get(firstKey)?.dispose();
          this.pmremCache.delete(firstKey);
        }
      }
      this.pmremCache.set(cacheKey, rt);
    }

    this.activeEnvMap = rt.texture;
    this.scene.environment = rt.texture;
    if ('environmentIntensity' in this.scene) {
      (this.scene as THREE.Scene & { environmentIntensity: number }).environmentIntensity =
        this.config.envIntensity;
    }
    this.lastEnvOverrideKey = cacheKey;
  }

  setPreset(preset: WeatherPresetId): void {
    this.presetId = preset;
    this.config = WEATHER_PRESETS[preset] ?? WEATHER_PRESETS.sakura_sunset;
    this.lightningIntensity = 0;
    this.lightningTimer = 0;
    this.nextLightningTime = 3.5;
    this.applyEffectiveAtmosphere(true);
  }

  getPreset(): WeatherPresetId {
    return this.presetId;
  }

  getConfig(): WeatherPresetConfig {
    return this.config;
  }

  setTimeOfDayOverride(hours: number | null): void {
    if (this.timeOfDayOverride === hours) return;
    this.timeOfDayOverride = hours;
    this.applyEffectiveAtmosphere(true);
  }

  getTimeOfDay(): number {
    return this.timeOfDayOverride !== null ? this.timeOfDayOverride : this.config.timeOfDay;
  }

  isWet(): boolean {
    return this.activeWetness >= 0.45;
  }

  getWetness(): number {
    return this.activeWetness;
  }

  getRainIntensity(): number {
    return this.activeRain;
  }

  getNightFactor(): number {
    return this.activeNight;
  }

  getNeonIntensity(): number {
    return this.activeNeon;
  }

  getSakuraVisibility(): number {
    return this.config.sakuraVisibility;
  }

  getLightningIntensity(): number {
    return this.lightningIntensity;
  }

  getSunDirection(): THREE.Vector3 {
    return this.sunDirection;
  }

  getSunColor(): THREE.Color {
    return this.sunColor;
  }

  getHorizonColor(): THREE.Color {
    return this.horizonColor;
  }

  getZenithColor(): THREE.Color {
    return this.zenithColor;
  }

  getFogColor(): THREE.Color {
    return this.fogColor;
  }

  getFogDensity(): number {
    return this.fog.density;
  }

  getEnvironmentMap(): THREE.Texture | null {
    return this.activeEnvMap;
  }

  update(
    dt: number,
    elapsedTime: number,
    cameraPos: THREE.Vector3,
    playerPos: THREE.Vector3,
    playerSpeedKmh: number
  ): void {
    // Keep sky dome seamlessly centered around camera
    this.skyDome.position.copy(cameraPos);
    this.skyMaterial.uniforms.uTime.value = elapsedTime;

    // Cyber Typhoon occasional distant lightning double-flash illuminating Mt. Fuji & clouds
    if (this.config.hasLightning) {
      this.nextLightningTime -= dt;
      if (this.nextLightningTime <= 0) {
        this.lightningTimer = this.lightningDuration;
        this.nextLightningTime = 4.8 + ((Math.sin(elapsedTime * 17.3) * 0.5 + 0.5) * 6.5);
      }
      if (this.lightningTimer > 0) {
        this.lightningTimer = Math.max(0, this.lightningTimer - dt);
        const p = 1 - this.lightningTimer / this.lightningDuration;
        // Realistic double-strike lightning envelope
        const strike1 = Math.exp(-Math.pow((p - 0.12) / 0.08, 2));
        const strike2 = Math.exp(-Math.pow((p - 0.46) / 0.14, 2)) * 0.85;
        this.lightningIntensity = Math.min(1.0, strike1 + strike2);
      } else {
        this.lightningIntensity = 0;
      }
    } else {
      this.lightningIntensity = 0;
    }

    this.skyMaterial.uniforms.uLightning.value = this.lightningIntensity;
    this.sunLight.intensity = this.baseSunIntensity + this.lightningIntensity * 2.1;

    // Texel-snapped directional shadow frustum tracking playerPos across the entire 3.6km world
    const shadowStep = 1.6;
    const targetX = Math.round(playerPos.x / shadowStep) * shadowStep;
    const targetY = Math.round(playerPos.y / shadowStep) * shadowStep;
    const targetZ = Math.round(playerPos.z / shadowStep) * shadowStep;

    this.sunLight.target.position.set(targetX, targetY, targetZ);
    this.tmpLightPos.copy(this.sunDirection).multiplyScalar(220);
    // Prevent grazing horizon sun from casting infinitely stretched shadow artifacts
    if (this.tmpLightPos.y < 52) {
      this.tmpLightPos.y = 52;
    }
    this.sunLight.position.set(
      targetX + this.tmpLightPos.x,
      targetY + this.tmpLightPos.y,
      targetZ + this.tmpLightPos.z
    );
    this.sunLight.target.updateMatrixWorld();

    // Update GPU 3D rain curtain around camera with speed-reactive diagonal streak slant
    if (this.rainMesh.visible) {
      const windX = this.presetId === 'cyber_typhoon' ? -13.5 : -3.8;
      const windZ = this.presetId === 'cyber_typhoon' ? -6.5 : -1.8;

      if (this.hasLastCam && dt > 0.0001) {
        this.tmpVec.subVectors(cameraPos, this.lastCamPos).divideScalar(Math.max(dt, 0.016));
        // Clamp velocity influence so streaks slant dramatically at high speed without vanishing
        const speedBias = Math.min(1, playerSpeedKmh / 240);
        this.tmpWind.set(
          windX - THREE.MathUtils.clamp(this.tmpVec.x * 0.25 * speedBias, -14, 14),
          0,
          windZ - THREE.MathUtils.clamp(this.tmpVec.z * 0.25 * speedBias, -14, 14)
        );
      } else {
        this.tmpWind.set(windX, 0, windZ);
      }

      this.rainMaterial.uniforms.uCameraPos.value.copy(cameraPos);
      this.rainMaterial.uniforms.uWindVel.value.copy(this.tmpWind);
      this.rainMaterial.uniforms.uTime.value = elapsedTime;
      this.rainMaterial.uniforms.uLightning.value = this.lightningIntensity;
    }

    this.lastCamPos.copy(cameraPos);
    this.hasLastCam = true;
  }

  dispose(): void {
    this.skyDome.geometry.dispose();
    this.skyMaterial.dispose();
    this.rainMesh.geometry.dispose();
    this.rainMaterial.dispose();
    this.envSkyMat.dispose();
    for (const mat of this.envNeonMeshes) {
      mat.dispose();
    }
    for (const rt of this.pmremCache.values()) {
      rt.dispose();
    }
    this.pmremCache.clear();
    this.pmremGenerator.dispose();
    this.scene.remove(this.group);
  }
}
