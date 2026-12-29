import * as THREE from 'three';
import type { QualityPreset, UpdateState, WeatherType } from '../core/types';

export interface AtmosphereSystem {
  group: THREE.Group;
  sunLight: THREE.DirectionalLight;
  hemiLight: THREE.HemisphereLight;
  computeNightFactor(timeOfDay: number): number;
  setShadowQuality(preset: QualityPreset): void;
  update(
    state: UpdateState,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    cameraTarget: THREE.Vector3
  ): void;
  dispose(): void;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Computes continuous nightFactor in [0, 1]:
 * - 0.0 during full Beijing daylight (07:00 - 17:00)
 * - Smooth golden/rose twilight across Dawn (04:30 - 07:00) and Sunset (17:00 - 19:30)
 * - 1.0 during deep velvet night (19:30 - 04:30)
 */
export function computeNightFactor(timeOfDay: number): number {
  const t = ((timeOfDay % 24) + 24) % 24;
  if (t >= 7.0 && t <= 17.0) return 0;
  if (t > 19.5 || t < 4.5) return 1;
  if (t < 7.0) {
    // Dawn: 4.5 -> 7.0 transitions 1 -> 0
    return 1 - smoothstep(4.5, 7.0, t);
  }
  // Sunset/Dusk: 17.0 -> 19.5 transitions 0 -> 1
  return smoothstep(17.0, 19.5, t);
}

interface SkyPalette {
  zenith: THREE.Color;
  midSky: THREE.Color;
  horizon: THREE.Color;
  ground: THREE.Color;
  sunGlow: THREE.Color;
  sunLight: THREE.Color;
  hemiSky: THREE.Color;
  hemiGround: THREE.Color;
  fog: THREE.Color;
  cloudLit: THREE.Color;
  cloudShadow: THREE.Color;
}

const PALETTE_NIGHT: SkyPalette = {
  zenith: new THREE.Color(0x050918),
  midSky: new THREE.Color(0x0c1836),
  horizon: new THREE.Color(0x1b2d52),
  ground: new THREE.Color(0x0c1426),
  sunGlow: new THREE.Color(0x4a6fa8),
  sunLight: new THREE.Color(0x9ac2fa),
  hemiSky: new THREE.Color(0x2d4b82),
  hemiGround: new THREE.Color(0x1c2434),
  fog: new THREE.Color(0x111d36),
  cloudLit: new THREE.Color(0x324972),
  cloudShadow: new THREE.Color(0x111b32),
};

const PALETTE_DAWN: SkyPalette = {
  zenith: new THREE.Color(0x1b2b5e),
  midSky: new THREE.Color(0x635884),
  horizon: new THREE.Color(0xf69a74),
  ground: new THREE.Color(0x4a3d49),
  sunGlow: new THREE.Color(0xffb478),
  sunLight: new THREE.Color(0xffb885),
  hemiSky: new THREE.Color(0xdc9984),
  hemiGround: new THREE.Color(0x4f3d38),
  fog: new THREE.Color(0xd89c86),
  cloudLit: new THREE.Color(0xffcfb0),
  cloudShadow: new THREE.Color(0x6e5977),
};

const PALETTE_DAY: SkyPalette = {
  // Crisp "Beijing Blue" (北京蓝) cerulean sky with gentle luminous horizon haze
  zenith: new THREE.Color(0x1b62b8),
  midSky: new THREE.Color(0x4b94dc),
  horizon: new THREE.Color(0xc5e1f7),
  ground: new THREE.Color(0x9ab0c4),
  sunGlow: new THREE.Color(0xfff5db),
  sunLight: new THREE.Color(0xfff7e8),
  hemiSky: new THREE.Color(0x8ac2f5),
  hemiGround: new THREE.Color(0x8c7f6f),
  fog: new THREE.Color(0xbcd8ee),
  cloudLit: new THREE.Color(0xffffff),
  cloudShadow: new THREE.Color(0xb8cae0),
};

const PALETTE_SUNSET: SkyPalette = {
  // Fiery amber-crimson Golden Hour over Forbidden City & Yanshan Great Wall
  zenith: new THREE.Color(0x1e2c62),
  midSky: new THREE.Color(0x7d4868),
  horizon: new THREE.Color(0xff7d42),
  ground: new THREE.Color(0x523430),
  sunGlow: new THREE.Color(0xffa44a),
  sunLight: new THREE.Color(0xff9a52),
  hemiSky: new THREE.Color(0xf4986a),
  hemiGround: new THREE.Color(0x5e3c2e),
  fog: new THREE.Color(0xdc855e),
  cloudLit: new THREE.Color(0xffbd7a),
  cloudShadow: new THREE.Color(0x6e435c),
};

const SKY_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldDir;
  void main() {
    vWorldDir = normalize(position);
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const SKY_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uSunDir;
  uniform vec3 uMoonDir;
  uniform vec3 uZenithColor;
  uniform vec3 uMidSkyColor;
  uniform vec3 uHorizonColor;
  uniform vec3 uGroundColor;
  uniform vec3 uSunGlowColor;
  uniform float uNightFactor;
  uniform float uSunsetFactor;
  uniform float uOvercast;

  varying vec3 vWorldDir;

  void main() {
    vec3 dir = normalize(vWorldDir);
    float y = dir.y;

    // Physically-inspired multi-stop Rayleigh gradient
    float upperT = pow(clamp(y, 0.0, 1.0), 0.52);
    float midT = smoothstep(0.0, 0.34, y);
    vec3 sky = mix(uHorizonColor, uMidSkyColor, midT);
    sky = mix(sky, uZenithColor, pow(upperT, 1.25));

    // Warm atmospheric scattering band along horizon
    float horizonBand = exp(-abs(y) * 9.5);
    sky = mix(sky, uHorizonColor * 1.08, horizonBand * 0.45);

    // Mie forward-scattering solar aureole + subtle solar disc
    float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
    float dayVis = (1.0 - smoothstep(0.55, 0.96, uNightFactor)) * (1.0 - uOvercast * 0.72);
    float mieWide = pow(sunDot, 5.0) * (0.28 + 0.42 * uSunsetFactor) * dayVis;
    float mieTight = pow(sunDot, 48.0) * (0.48 + 0.35 * uSunsetFactor) * dayVis;
    float sunDisc = smoothstep(0.9982, 0.9994, sunDot) * 1.55 * dayVis;

    // Extra fiery horizon scattering on sun azimuth during dawn/sunset
    float sunHorizonScatter = pow(sunDot, 2.5) * exp(-max(y, 0.0) * 5.0) * uSunsetFactor * 0.55;

    sky += uSunGlowColor * (mieWide + mieTight + sunHorizonScatter);
    sky += vec3(1.0, 0.96, 0.86) * sunDisc;

    // Soft lunar halo at night
    float moonDot = max(dot(dir, normalize(uMoonDir)), 0.0);
    float moonVis = smoothstep(0.35, 0.85, uNightFactor) * (1.0 - uOvercast * 0.8);
    float moonHalo = (pow(moonDot, 14.0) * 0.14 + pow(moonDot, 120.0) * 0.32) * moonVis;
    sky += vec3(0.62, 0.78, 1.0) * moonHalo;

    // Subtle lower-hemisphere ground haze blend so horizon never shows a harsh black cut
    float below = smoothstep(0.02, -0.22, y);
    sky = mix(sky, uGroundColor, below);

    gl_FragColor = vec4(sky, 1.0);
  }
`;

const STAR_VERTEX_SHADER = /* glsl */ `
  attribute float aSize;
  attribute float aPhase;
  attribute vec3 aColor;

  uniform float uTime;
  uniform float uOpacity;
  uniform float uPixelRatio;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vColor = aColor;
    float twinkle = 0.62 + 0.38 * sin(uTime * (1.4 + mod(aPhase, 2.2)) + aPhase * 6.2831);
    vAlpha = uOpacity * twinkle;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = clamp(aSize * uPixelRatio * (1.0 + 0.25 * twinkle), 1.0, 5.5);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const STAR_FRAGMENT_SHADER = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d = length(uv);
    if (d > 0.5) discard;
    float core = exp(-d * d * 22.0);
    float halo = smoothstep(0.5, 0.0, d) * 0.35;
    float a = (core + halo) * vAlpha;
    if (a < 0.01) discard;
    gl_FragColor = vec4(vColor * (1.0 + core * 0.5), a);
  }
`;

function createMoonTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const cx = size * 0.5;
    const cy = size * 0.5;
    const r = size * 0.42;

    // Outer gentle glow
    const glow = ctx.createRadialGradient(cx, cy, r * 0.75, cx, cy, size * 0.5);
    glow.addColorStop(0, 'rgba(225, 238, 255, 0.55)');
    glow.addColorStop(0.5, 'rgba(180, 208, 255, 0.14)');
    glow.addColorStop(1, 'rgba(140, 180, 255, 0.0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, size, size);

    // Lunar disc
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.clip();

    const disc = ctx.createRadialGradient(cx - r * 0.2, cy - r * 0.2, r * 0.1, cx, cy, r);
    disc.addColorStop(0, '#fffdf5');
    disc.addColorStop(0.75, '#e8eef8');
    disc.addColorStop(1, '#bcc9de');
    ctx.fillStyle = disc;
    ctx.fillRect(0, 0, size, size);

    // Subtle lunar maria patches
    const maria: Array<[number, number, number, number]> = [
      [-0.22, -0.14, 0.26, 0.14],
      [0.14, -0.22, 0.21, 0.12],
      [0.18, 0.08, 0.28, 0.11],
      [-0.12, 0.24, 0.18, 0.1],
      [0.02, -0.02, 0.2, 0.09],
      [-0.32, 0.08, 0.15, 0.12],
    ];
    for (const [mx, my, mr, alpha] of maria) {
      const g = ctx.createRadialGradient(
        cx + mx * r,
        cy + my * r,
        0,
        cx + mx * r,
        cy + my * r,
        mr * r
      );
      g.addColorStop(0, `rgba(110, 128, 155, ${alpha})`);
      g.addColorStop(1, 'rgba(110, 128, 155, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx + mx * r, cy + my * r, mr * r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createCloudTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    const puffs: Array<[number, number, number, number]> = [
      [0.5, 0.52, 0.34, 0.42],
      [0.34, 0.56, 0.25, 0.35],
      [0.67, 0.55, 0.26, 0.35],
      [0.43, 0.42, 0.23, 0.32],
      [0.58, 0.44, 0.22, 0.3],
      [0.24, 0.6, 0.18, 0.22],
      [0.77, 0.6, 0.18, 0.22],
    ];
    for (const [px, py, pr, a] of puffs) {
      const gx = px * size;
      const gy = py * size;
      const gr = pr * size;
      const grad = ctx.createRadialGradient(gx, gy, gr * 0.1, gx, gy, gr);
      grad.addColorStop(0, `rgba(255, 255, 255, ${a})`);
      grad.addColorStop(0.55, `rgba(246, 249, 255, ${a * 0.52})`);
      grad.addColorStop(1, 'rgba(235, 242, 255, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(gx, gy, gr, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function seededRandom(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

interface CloudPuffData {
  x: number;
  y: number;
  z: number;
  scaleX: number;
  scaleZ: number;
  speed: number;
  rotY: number;
  tintMix: number;
}

export function createAtmosphereSystem(scene: THREE.Scene): AtmosphereSystem {
  const group = new THREE.Group();
  group.name = 'AtmosphereSystem';

  // 1. Custom GLSL Sky Dome
  const skyGeo = new THREE.SphereGeometry(6800, 48, 32);
  const skyUniforms = {
    uSunDir: { value: new THREE.Vector3(0.4, 0.6, 0.4).normalize() },
    uMoonDir: { value: new THREE.Vector3(-0.35, 0.65, -0.45).normalize() },
    uZenithColor: { value: PALETTE_DAY.zenith.clone() },
    uMidSkyColor: { value: PALETTE_DAY.midSky.clone() },
    uHorizonColor: { value: PALETTE_DAY.horizon.clone() },
    uGroundColor: { value: PALETTE_DAY.ground.clone() },
    uSunGlowColor: { value: PALETTE_DAY.sunGlow.clone() },
    uNightFactor: { value: 0 },
    uSunsetFactor: { value: 0 },
    uOvercast: { value: 0 },
  };
  const skyMat = new THREE.ShaderMaterial({
    vertexShader: SKY_VERTEX_SHADER,
    fragmentShader: SKY_FRAGMENT_SHADER,
    uniforms: skyUniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  skyDome.frustumCulled = false;
  skyDome.renderOrder = -100;
  group.add(skyDome);

  // 2. 2,500 Twinkling Stars on upper dome
  const STAR_COUNT = 2500;
  const starRng = seededRandom(88482025);
  const starPositions = new Float32Array(STAR_COUNT * 3);
  const starSizes = new Float32Array(STAR_COUNT);
  const starPhases = new Float32Array(STAR_COUNT);
  const starColors = new Float32Array(STAR_COUNT * 3);

  const starPalette = [
    new THREE.Color(0xdbeafe), // cool blue-white
    new THREE.Color(0xffffff), // pure white
    new THREE.Color(0xfef3c7), // warm gold-white
    new THREE.Color(0xbfdbfe), // sapphire tint
    new THREE.Color(0xfde68a), // amber star
  ];

  const starRadius = 6200;
  for (let i = 0; i < STAR_COUNT; i++) {
    // 25% concentrated subtly along an inclined Milky Way band
    const isBand = i < STAR_COUNT * 0.25;
    let theta = starRng() * Math.PI * 2;
    let y: number;
    if (isBand) {
      const u = (starRng() - 0.5) * Math.PI;
      const spread = (starRng() - 0.5) * 0.28;
      const vx = Math.cos(u);
      const vy = Math.sin(u) * 0.78 + spread;
      const vz = Math.sin(u) * 0.62 - spread * 0.5;
      const len = Math.hypot(vx, vy, vz);
      y = Math.abs(vy / len);
      theta = Math.atan2(vz, vx);
      y = clamp(y, 0.04, 0.995);
    } else {
      y = 0.04 + Math.pow(starRng(), 0.68) * 0.96;
    }
    const rHoriz = Math.sqrt(Math.max(0, 1 - y * y));
    starPositions[i * 3] = Math.cos(theta) * rHoriz * starRadius;
    starPositions[i * 3 + 1] = y * starRadius;
    starPositions[i * 3 + 2] = Math.sin(theta) * rHoriz * starRadius;

    starSizes[i] = isBand ? 1.1 + starRng() * 1.8 : 1.3 + Math.pow(starRng(), 2.2) * 3.4;
    starPhases[i] = starRng() * 10.0;

    const c = starPalette[Math.floor(starRng() * starPalette.length)];
    starColors[i * 3] = c.r;
    starColors[i * 3 + 1] = c.g;
    starColors[i * 3 + 2] = c.b;
  }

  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
  starGeo.setAttribute('aSize', new THREE.BufferAttribute(starSizes, 1));
  starGeo.setAttribute('aPhase', new THREE.BufferAttribute(starPhases, 1));
  starGeo.setAttribute('aColor', new THREE.BufferAttribute(starColors, 3));

  const starUniforms = {
    uTime: { value: 0 },
    uOpacity: { value: 0 },
    uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
  };
  const starMat = new THREE.ShaderMaterial({
    vertexShader: STAR_VERTEX_SHADER,
    fragmentShader: STAR_FRAGMENT_SHADER,
    uniforms: starUniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
  const starField = new THREE.Points(starGeo, starMat);
  starField.frustumCulled = false;
  starField.renderOrder = -90;
  group.add(starField);

  // 3. Glowing Lunar Disc Sprite
  const moonTex = createMoonTexture();
  const moonMat = new THREE.SpriteMaterial({
    map: moonTex,
    color: new THREE.Color(0xf0f6ff),
    transparent: true,
    opacity: 0,
    depthWrite: false,
    fog: false,
    blending: THREE.AdditiveBlending,
  });
  const moonSprite = new THREE.Sprite(moonMat);
  moonSprite.scale.set(420, 420, 1);
  moonSprite.frustumCulled = false;
  moonSprite.renderOrder = -85;
  group.add(moonSprite);

  // 4. Drifting High-Altitude Soft Cloud Layer (InstancedMesh)
  const CLOUD_CLUSTERS = 30;
  const PUFFS_PER_CLUSTER = 5;
  const CLOUD_COUNT = CLOUD_CLUSTERS * PUFFS_PER_CLUSTER;
  const cloudRng = seededRandom(20250903);
  const cloudTex = createCloudTexture();
  const cloudGeo = new THREE.PlaneGeometry(1, 1);
  cloudGeo.rotateX(-Math.PI / 2);

  const cloudMat = new THREE.MeshBasicMaterial({
    map: cloudTex,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: true,
  });

  const cloudMesh = new THREE.InstancedMesh(cloudGeo, cloudMat, CLOUD_COUNT);
  cloudMesh.frustumCulled = false;
  cloudMesh.renderOrder = -10;

  const clouds: CloudPuffData[] = [];
  for (let c = 0; c < CLOUD_CLUSTERS; c++) {
    const cx = (cloudRng() - 0.5) * 7600;
    const cz = (cloudRng() - 0.5) * 7600;
    const cy = 620 + cloudRng() * 290;
    const baseSpeed = 4.5 + cloudRng() * 6.5;
    for (let p = 0; p < PUFFS_PER_CLUSTER; p++) {
      const ox = (cloudRng() - 0.5) * 320;
      const oz = (cloudRng() - 0.5) * 210;
      const oy = (cloudRng() - 0.5) * 28;
      clouds.push({
        x: cx + ox,
        y: cy + oy,
        z: cz + oz,
        scaleX: 290 + cloudRng() * 340,
        scaleZ: 180 + cloudRng() * 230,
        speed: baseSpeed,
        rotY: cloudRng() * Math.PI * 2,
        tintMix: 0.2 + cloudRng() * 0.8,
      });
    }
  }
  group.add(cloudMesh);

  // 5. Synchronized Lighting Rig (Sun/Moon Directional + Hemisphere + Ambient + Rim Fill)
  const sunLight = new THREE.DirectionalLight(0xfff6e5, 2.2);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 50;
  sunLight.shadow.camera.far = 3600;
  sunLight.shadow.camera.left = -520;
  sunLight.shadow.camera.right = 520;
  sunLight.shadow.camera.top = 520;
  sunLight.shadow.camera.bottom = -520;
  sunLight.shadow.bias = -0.0005;
  sunLight.shadow.normalBias = 0.045;
  group.add(sunLight);
  group.add(sunLight.target);

  const hemiLight = new THREE.HemisphereLight(0x8ac2f5, 0x7d7265, 0.72);
  group.add(hemiLight);

  const ambientLight = new THREE.AmbientLight(0xdbeafe, 0.22);
  group.add(ambientLight);

  // Subtle counter-azimuth rim light (no shadow) for sculpted architecture
  const rimLight = new THREE.DirectionalLight(0x7cb8ff, 0.32);
  rimLight.position.set(-400, 320, -450);
  group.add(rimLight);

  // Dynamic FogExp2 attached to scene
  const fog = new THREE.FogExp2(PALETTE_DAY.fog.getHex(), 0.00014);
  scene.fog = fog;

  // Reusable scratch objects (zero per-frame allocations)
  const tmpSunDir = new THREE.Vector3();
  const tmpMoonDir = new THREE.Vector3();
  const tmpLightDir = new THREE.Vector3();
  const tmpZenith = new THREE.Color();
  const tmpMid = new THREE.Color();
  const tmpHorizon = new THREE.Color();
  const tmpGround = new THREE.Color();
  const tmpSunGlow = new THREE.Color();
  const tmpSunColor = new THREE.Color();
  const tmpHemiSky = new THREE.Color();
  const tmpHemiGround = new THREE.Color();
  const tmpFogColor = new THREE.Color();
  const tmpCloudLit = new THREE.Color();
  const tmpCloudShadow = new THREE.Color();
  const tmpCloudColor = new THREE.Color();
  const overcastTint = new THREE.Color(0x9eaab8);
  const snowFogTint = new THREE.Color(0xd2dde8);
  const rainFogTint = new THREE.Color(0x6e7e92);
  const nightOvercastTint = new THREE.Color(0x162238);
  const dummy = new THREE.Object3D();

  let currentOvercast = 0;
  let currentFogDensity = 0.00014;
  let currentShadowRes = 2048;

  function blendPalettes(
    out: THREE.Color,
    key: keyof SkyPalette,
    wNight: number,
    wDawn: number,
    wDay: number,
    wSunset: number
  ): THREE.Color {
    out.setRGB(
      PALETTE_NIGHT[key].r * wNight +
        PALETTE_DAWN[key].r * wDawn +
        PALETTE_DAY[key].r * wDay +
        PALETTE_SUNSET[key].r * wSunset,
      PALETTE_NIGHT[key].g * wNight +
        PALETTE_DAWN[key].g * wDawn +
        PALETTE_DAY[key].g * wDay +
        PALETTE_SUNSET[key].g * wSunset,
      PALETTE_NIGHT[key].b * wNight +
        PALETTE_DAWN[key].b * wDawn +
        PALETTE_DAY[key].b * wDay +
        PALETTE_SUNSET[key].b * wSunset
    );
    return out;
  }

  function getWeatherOvercast(weather: WeatherType): number {
    switch (weather) {
      case 'rain':
        return 0.72;
      case 'snow':
        return 0.58;
      case 'mist':
        return 0.42;
      default:
        return 0.0;
    }
  }

  function getTargetFogDensity(
    weather: WeatherType,
    nightFactor: number,
    sunsetFactor: number
  ): number {
    const baseClear = 0.000135 + sunsetFactor * 0.000035 + nightFactor * 0.000025;
    switch (weather) {
      case 'mist':
        return 0.00056;
      case 'rain':
        return 0.00036;
      case 'snow':
        return 0.00042;
      default:
        return baseClear;
    }
  }

  function setShadowQuality(preset: QualityPreset): void {
    const targetRes = preset === 'balanced' ? 1024 : 2048;
    if (targetRes !== currentShadowRes) {
      currentShadowRes = targetRes;
      sunLight.shadow.mapSize.set(targetRes, targetRes);
      if (sunLight.shadow.map) {
        sunLight.shadow.map.dispose();
        sunLight.shadow.map = null;
      }
      sunLight.shadow.needsUpdate = true;
    }
  }

  function update(
    state: UpdateState,
    targetScene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    cameraTarget: THREE.Vector3
  ): void {
    const t = ((state.timeOfDay % 24) + 24) % 24;
    const night = state.nightFactor;

    // 1. Compute 4-way time-of-day weights (Night, Dawn, Day, Sunset) summing to 1.0
    const dawnBell =
      smoothstep(4.3, 5.9, t) * (1 - smoothstep(6.2, 8.2, t));
    const sunsetBell =
      smoothstep(16.2, 17.85, t) * (1 - smoothstep(18.2, 20.0, t));
    const dayCore =
      smoothstep(6.4, 8.4, t) * (1 - smoothstep(16.1, 18.0, t));

    const wDawn = dawnBell;
    const wSunset = sunsetBell;
    const wDay = dayCore;
    const wNight = clamp(1 - (wDawn + wSunset + wDay), 0, 1);
    const wSum = wNight + wDawn + wDay + wSunset + 1e-6;
    const nW = wNight / wSum;
    const daW = wDawn / wSum;
    const dW = wDay / wSum;
    const sW = wSunset / wSum;
    const twilightFactor = clamp((wDawn + wSunset) * 1.15, 0, 1);

    // Smooth weather overcast transition
    const dt = Math.min(state.delta, 0.1);
    const targetOvercast = getWeatherOvercast(state.weather);
    currentOvercast += (targetOvercast - currentOvercast) * Math.min(1, dt * 2.5);

    // 2. Solar & Lunar orbital vectors (Beijing 40°N: Sunrise ENE, Noon High South, Sunset WNW)
    const sunPhase = ((t - 5.5) / 13.0) * Math.PI;
    const sinSun = Math.sin(sunPhase);
    const cosSun = Math.cos(sunPhase);
    tmpSunDir
      .set(cosSun * 0.92, sinSun * 0.88, sinSun * 0.44 - 0.16)
      .normalize();

    // Moon arcs across the Southern night sky (+Z) so cool moonlight rakes across
    // South-facing Yanshan Great Wall mountain ridges, Forbidden City & CBD skyline
    const moonPhase = ((t + 6.5) / 13.0) * Math.PI;
    const moonElev = 0.46 + 0.22 * Math.sin(moonPhase * 0.7);
    tmpMoonDir
      .set(-Math.cos(moonPhase) * 0.62, moonElev, 0.44 + 0.16 * Math.sin(moonPhase))
      .normalize();

    // 3. Blend all sky & lighting colors
    blendPalettes(tmpZenith, 'zenith', nW, daW, dW, sW);
    blendPalettes(tmpMid, 'midSky', nW, daW, dW, sW);
    blendPalettes(tmpHorizon, 'horizon', nW, daW, dW, sW);
    blendPalettes(tmpGround, 'ground', nW, daW, dW, sW);
    blendPalettes(tmpSunGlow, 'sunGlow', nW, daW, dW, sW);
    blendPalettes(tmpSunColor, 'sunLight', nW, daW, dW, sW);
    blendPalettes(tmpHemiSky, 'hemiSky', nW, daW, dW, sW);
    blendPalettes(tmpHemiGround, 'hemiGround', nW, daW, dW, sW);
    blendPalettes(tmpFogColor, 'fog', nW, daW, dW, sW);
    blendPalettes(tmpCloudLit, 'cloudLit', nW, daW, dW, sW);
    blendPalettes(tmpCloudShadow, 'cloudShadow', nW, daW, dW, sW);

    // Apply weather atmospheric tinting (rain/snow/mist)
    if (currentOvercast > 0.001) {
      const targetTint =
        state.weather === 'snow'
          ? snowFogTint
          : state.weather === 'rain'
            ? rainFogTint
            : overcastTint;
      const weatherTint = tmpCloudColor.copy(targetTint).lerp(nightOvercastTint, night * 0.82);
      const ov = currentOvercast;
      tmpZenith.lerp(weatherTint, ov * 0.68);
      tmpMid.lerp(weatherTint, ov * 0.62);
      tmpHorizon.lerp(weatherTint, ov * 0.55);
      tmpFogColor.lerp(weatherTint, ov * 0.65);
    }

    // Update sky dome position & uniforms
    skyDome.position.set(camera.position.x, 0, camera.position.z);
    skyUniforms.uSunDir.value.copy(tmpSunDir);
    skyUniforms.uMoonDir.value.copy(tmpMoonDir);
    skyUniforms.uZenithColor.value.copy(tmpZenith);
    skyUniforms.uMidSkyColor.value.copy(tmpMid);
    skyUniforms.uHorizonColor.value.copy(tmpHorizon);
    skyUniforms.uGroundColor.value.copy(tmpGround);
    skyUniforms.uSunGlowColor.value.copy(tmpSunGlow);
    skyUniforms.uNightFactor.value = night;
    skyUniforms.uSunsetFactor.value = twilightFactor;
    skyUniforms.uOvercast.value = currentOvercast;

    // 4. Update stars & moon
    const starVis = smoothstep(0.32, 0.88, night) * (1 - currentOvercast * 0.86);
    starField.visible = starVis > 0.01;
    if (starField.visible) {
      starField.position.copy(camera.position);
      starUniforms.uTime.value = state.elapsed;
      starUniforms.uOpacity.value = starVis;
    }

    const moonVis = smoothstep(0.35, 0.82, night) * (1 - currentOvercast * 0.75);
    moonSprite.visible = moonVis > 0.01;
    if (moonSprite.visible) {
      moonSprite.position
        .copy(camera.position)
        .addScaledVector(tmpMoonDir, 5600);
      moonMat.opacity = moonVis * 0.92;
    }

    // 5. Update drifting high-altitude clouds
    const cloudOpacity = clamp(
      (0.38 + currentOvercast * 0.28) * (1 - night * 0.42),
      0.16,
      0.72
    );
    cloudMat.opacity = cloudOpacity;
    const windSpeedMult = state.weather === 'rain' ? 2.1 : state.weather === 'snow' ? 1.4 : 1.0;

    for (let i = 0; i < CLOUD_COUNT; i++) {
      const c = clouds[i];
      c.x += c.speed * windSpeedMult * dt;
      if (c.x > 3900) c.x -= 7800;

      dummy.position.set(c.x, c.y, c.z);
      dummy.rotation.set(0, c.rotY, 0);
      dummy.scale.set(c.scaleX, 1, c.scaleZ);
      dummy.updateMatrix();
      cloudMesh.setMatrixAt(i, dummy.matrix);

      tmpCloudColor.copy(tmpCloudShadow).lerp(tmpCloudLit, c.tintMix);
      if (currentOvercast > 0.05) {
        const overcastCloud = state.weather === 'snow' ? snowFogTint : overcastTint;
        tmpCloudColor.lerp(overcastCloud, currentOvercast * 0.35 * (1 - night * 0.7));
      }
      cloudMesh.setColorAt(i, tmpCloudColor);
    }
    cloudMesh.instanceMatrix.needsUpdate = true;
    if (cloudMesh.instanceColor) cloudMesh.instanceColor.needsUpdate = true;

    // 6. Synchronize Directional Sun/Moon Light & Camera-Following Shadow Frustum
    const useMoon = night > 0.72;
    if (useMoon) {
      tmpLightDir.copy(tmpMoonDir);
    } else {
      tmpLightDir.copy(tmpSunDir);
      // Keep minimum shadow elevation angle so shadows never stretch infinitely at grazing dusk
      if (tmpLightDir.y < 0.16) {
        tmpLightDir.y = 0.16;
        tmpLightDir.normalize();
      }
    }

    // Dynamic shadow frustum radius scaled smoothly by camera altitude, texel-snapped to eliminate crawl
    const camAlt = Math.max(25, camera.position.y);
    const frustumHalf = clamp(240 + camAlt * 1.15, 280, 1250);
    const texelWorldSize = (frustumHalf * 2) / currentShadowRes;

    const focusX = clamp(cameraTarget.x, -2600, 2600);
    const focusZ = clamp(cameraTarget.z, -2800, 2400);
    const snappedX = Math.round(focusX / texelWorldSize) * texelWorldSize;
    const snappedZ = Math.round(focusZ / texelWorldSize) * texelWorldSize;

    sunLight.target.position.set(snappedX, 0, snappedZ);
    sunLight.position.set(
      snappedX + tmpLightDir.x * 1650,
      tmpLightDir.y * 1650,
      snappedZ + tmpLightDir.z * 1650
    );

    if (Math.abs(sunLight.shadow.camera.right - frustumHalf) > 20) {
      sunLight.shadow.camera.left = -frustumHalf;
      sunLight.shadow.camera.right = frustumHalf;
      sunLight.shadow.camera.top = frustumHalf;
      sunLight.shadow.camera.bottom = -frustumHalf;
      sunLight.shadow.camera.updateProjectionMatrix();
    }

    // Smooth intensity curve across day / twilight / night / weather
    const weatherDim = 1 - currentOvercast * 0.42;
    const daySunIntensity = (1.68 + 0.85 * clamp(sinSun, 0, 1)) * weatherDim;
    const twilightBoost = twilightFactor * 0.35;
    const nightMoonIntensity = 0.96 * (1 - currentOvercast * 0.3);

    const sunTransition = smoothstep(0.55, 0.85, night);
    sunLight.intensity =
      (daySunIntensity + twilightBoost) * (1 - sunTransition) +
      nightMoonIntensity * sunTransition;
    sunLight.color.copy(tmpSunColor);

    hemiLight.color.copy(tmpHemiSky);
    hemiLight.groundColor.copy(tmpHemiGround);
    hemiLight.intensity = (0.86 * (1 - night) + 0.58 * night) * (1 - currentOvercast * 0.12);

    ambientLight.color.copy(tmpMid).lerp(tmpHemiSky, 0.55);
    ambientLight.intensity = 0.28 * (1 - night) + 0.32 * night;

    rimLight.color.copy(tmpHorizon).lerp(tmpSunColor, night * 0.45);
    rimLight.intensity = (0.38 * (1 - night) + 0.44 * night) * (1 - currentOvercast * 0.25);
    rimLight.position.set(-tmpLightDir.x * 800, 380, -tmpLightDir.z * 800);

    // 7. Update Dynamic FogExp2
    const targetDensity = getTargetFogDensity(state.weather, night, twilightFactor);
    currentFogDensity += (targetDensity - currentFogDensity) * Math.min(1, dt * 2.2);
    fog.color.copy(tmpFogColor);
    fog.density = currentFogDensity;
    if (targetScene.fog !== fog) {
      targetScene.fog = fog;
    }
  }

  function dispose(): void {
    skyGeo.dispose();
    skyMat.dispose();
    starGeo.dispose();
    starMat.dispose();
    moonTex.dispose();
    moonMat.dispose();
    cloudGeo.dispose();
    cloudTex.dispose();
    cloudMat.dispose();
  }

  return {
    group,
    sunLight,
    hemiLight,
    computeNightFactor,
    setShadowQuality,
    update,
    dispose,
  };
}
