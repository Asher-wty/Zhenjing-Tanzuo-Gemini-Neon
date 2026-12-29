import * as THREE from 'three';
import type { AtmospherePalette, SimulationState } from '../../types';

const WAVE_POOL_SIZE = 3;
const WAVE_DURATION = 2.85;

const PRIMARY_ARC_COUNT = 10;
const BRANCH_ARC_COUNT = 6;
const TOTAL_ARC_COUNT = PRIMARY_ARC_COUNT + BRANCH_ARC_COUNT;
const ARC_SEGMENTS = 20;
const ARC_POINTS = ARC_SEGMENTS + 1;

const VENT_PLUME_COUNT = 56;

const SHOCKWAVE_RING_VERTEX_SHADER = /* glsl */ `
varying vec2 vLocalXZ;
varying float vRadiusNorm;
varying float vAngle;

void main() {
  // RingGeometry is rotated into XZ so position.xz is planar radial
  vLocalXZ = position.xz;
  vRadiusNorm = length(position.xz);
  vAngle = atan(position.z, position.x);

  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const SHOCKWAVE_RING_FRAGMENT_SHADER = /* glsl */ `
varying vec2 vLocalXZ;
varying float vRadiusNorm;
varying float vAngle;

uniform float uTime;
uniform float uProgress;
uniform float uSeed;
uniform vec3 uColorHot;
uniform vec3 uColorMid;
uniform vec3 uColorCorona;
uniform vec3 uColorGold;
uniform vec3 uColorRim;

float hash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.5);
  return fract(p.x * p.y);
}

float noise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.55;
  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
  for (int i = 0; i < 3; i++) {
    v += a * noise2(p);
    p = rot * p * 2.12 + vec2(9.2, 5.7);
    a *= 0.48;
  }
  return v;
}

void main() {
  float r = clamp(vRadiusNorm, 0.0, 1.0);

  // Seamless polar coordinates (zero seam across +/- PI)
  vec2 dir = vec2(cos(vAngle), sin(vAngle));
  float swirl = fbm(dir * 5.0 + vec2(r * 6.0 - uTime * 2.1, uSeed * 13.0));
  float fineFlames = fbm(dir * 14.0 - vec2(r * 11.5 - uTime * 3.8, uSeed * 7.0));

  // Subtle organic shock front distortion
  float rWarped = r + (swirl - 0.5) * 0.056 + (fineFlames - 0.5) * 0.022;

  // 1) Razor-crisp supersonic Mach shock front at r ~ 0.93 (hot champagne-gold ridge kissing selective bloom)
  float machCrest = exp(-pow((rWarped - 0.93) * 30.0, 2.0));
  float machShoulder = exp(-pow((rWarped - 0.895) * 13.5, 2.0));

  // 2) Sculpted fiery turbulent plasma wake trailing between r = 0.44..0.92 with rich dark contrast canyons
  float wakeEnvelope = smoothstep(0.42, 0.85, rWarped) * smoothstep(0.975, 0.90, rWarped);
  float plasmaNoise = swirl * 0.58 + fineFlames * 0.42;
  float plasmaDetail = pow(smoothstep(0.22, 0.84, plasmaNoise), 1.15);

  // 3) High-contrast radial plasma filaments & shock streamers shooting backward from the Mach front
  float filA = pow(0.5 + 0.5 * sin(vAngle * 26.0 + swirl * 7.2 - uTime * 2.8), 3.6);
  float filB = pow(0.5 + 0.5 * sin(vAngle * 54.0 - fineFlames * 5.6 + uTime * 3.6), 4.5);
  float filaments = (filA * 0.78 + filB * 0.56) * smoothstep(0.45, 0.92, rWarped) * smoothstep(0.98, 0.915, rWarped);

  // 4) Crisp secondary concentric acoustic harmonic ring trailing at r ~ 0.67
  float harmonicRing = exp(-pow((rWarped - 0.67) * 21.0, 2.0)) * (0.48 + 0.52 * fineFlames);

  float outerClip = smoothstep(1.0, 0.955, r);
  float lifeIn = smoothstep(0.0, 0.045, uProgress);
  float lifeOut = pow(clamp(1.0 - uProgress, 0.0, 1.0), 1.25);
  float lifeAlpha = lifeIn * lifeOut;

  // Deeply saturated molten amber-gold & fiery plasma orange (only the razor-thin Mach crest kisses hot cream-gold)
  vec3 deepFire = mix(uColorCorona * 1.12, uColorMid, clamp(plasmaDetail * 1.08, 0.0, 1.0));
  vec3 goldStreaks = mix(deepFire, uColorGold * 1.15, clamp(filaments * 0.82 + harmonicRing * 0.62, 0.0, 1.0));
  goldStreaks = mix(goldStreaks, uColorRim, smoothstep(0.58, 0.98, uProgress) * 0.24);

  // Punched-up HDR emission (~40% stronger contrast & Mach presence) while staying rich golden-amber (never flat white)
  vec3 emission =
      goldStreaks * (wakeEnvelope * plasmaDetail * 0.76 + filaments * 1.02 + harmonicRing * 0.64 + machShoulder * 0.92)
    + mix(uColorMid, uColorHot, 0.58) * (machCrest * 1.72);

  // Soft-compress extreme channel peaks so ACES preserves fiery gold chroma rather than washing to white
  emission *= outerClip * lifeAlpha;
  emission = emission / (vec3(1.0) + emission * 0.22);

  float peakLum = max(emission.r, max(emission.g, emission.b));
  if (peakLum < 0.004) discard;

  gl_FragColor = vec4(emission, 1.0);
}
`;

const SHOCKWAVE_SHELL_VERTEX_SHADER = /* glsl */ `
varying vec3 vNormalView;
varying vec3 vViewDir;
varying vec3 vObjPos;

void main() {
  vObjPos = normalize(position);
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  vNormalView = normalize(normalMatrix * normal);
  vViewDir = normalize(-mvPosition.xyz);
  gl_Position = projectionMatrix * mvPosition;
}
`;

const SHOCKWAVE_SHELL_FRAGMENT_SHADER = /* glsl */ `
varying vec3 vNormalView;
varying vec3 vViewDir;
varying vec3 vObjPos;

uniform float uTime;
uniform float uProgress;
uniform vec3 uColorHot;
uniform vec3 uColorMid;
uniform vec3 uColorCorona;
uniform vec3 uColorRim;

void main() {
  float ndotv = abs(dot(normalize(vNormalView), normalize(vViewDir)));

  // Razor-clean Fresnel 3D compression limb: clear center over the star, luminous golden-amber shock dome rim
  float fresnel = pow(clamp(1.0 - ndotv, 0.0, 1.0), 3.35);
  float innerSheen = pow(clamp(1.0 - ndotv, 0.0, 1.0), 5.6);

  // Subtle plasma latitude ripples & caustic energy bands sweeping across the spherical compression front
  float rippleA = 0.68 + 0.32 * sin(vObjPos.y * 22.0 - uTime * 4.5 + vObjPos.x * 8.0);
  float rippleB = 0.78 + 0.22 * cos(atan(vObjPos.z, vObjPos.x) * 12.0 + vObjPos.y * 10.0 + uTime * 2.2);
  float equatorFocus = 0.76 + 0.52 * exp(-vObjPos.y * vObjPos.y * 4.5);

  float lifeIn = smoothstep(0.0, 0.055, uProgress);
  float lifeOut = pow(clamp(1.0 - uProgress, 0.0, 1.0), 1.45);

  // Fiery amber-gold primary rim with delicate stratospheric ion refraction tint as dome expands
  vec3 shellCol = mix(uColorCorona, uColorMid, 0.58);
  shellCol = mix(shellCol, uColorRim, smoothstep(0.36, 0.94, uProgress) * 0.32);
  shellCol = mix(shellCol, uColorHot, innerSheen * 0.52);

  float alpha = fresnel * rippleA * rippleB * equatorFocus * lifeIn * lifeOut * 0.58;
  if (alpha < 0.003) discard;

  // Non-premultiplied alpha with AdditiveBlending (SRC_ALPHA, ONE) for crisp, non-muddy Fresnel rim
  gl_FragColor = vec4(shellCol, clamp(alpha, 0.0, 0.68));
}
`;

const LIGHTNING_VERTEX_SHADER = /* glsl */ `
attribute vec3 aTangent;
attribute float aSide;
attribute float aProgress;
attribute float aWidth;
attribute float aArcIntensity;
attribute float aArcSeed;

varying float vSide;
varying float vProgress;
varying float vIntensity;
varying float vSeed;

uniform float uPulseWave;
uniform float uSolarPower;

void main() {
  vSide = aSide;
  vProgress = aProgress;
  vIntensity = aArcIntensity;
  vSeed = aArcSeed;

  vec4 worldPos = modelMatrix * vec4(position, 1.0);
  vec3 worldTan = normalize(mat3(modelMatrix) * aTangent);
  vec3 toCam = normalize(cameraPosition - worldPos.xyz);

  vec3 rawSide = cross(worldTan, toCam);
  float lenSide = length(rawSide);
  vec3 sideDir = lenSide > 0.001 ? rawSide / lenSide : vec3(0.0, 1.0, 0.0);

  // Taper wider at star attachment & spire contact, razor-crisp crackling filament mid-span
  float endFlare = 1.0 + 0.42 * pow(abs(aProgress * 2.0 - 1.0), 2.5);
  float powerScale = 0.78 + clamp(uSolarPower, 0.0, 1.3) * 0.28 + uPulseWave * 0.36;
  float halfWidth = aWidth * endFlare * powerScale;

  worldPos.xyz += sideDir * (aSide * halfWidth);
  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`;

const LIGHTNING_FRAGMENT_SHADER = /* glsl */ `
varying float vSide;
varying float vProgress;
varying float vIntensity;
varying float vSeed;

uniform float uTime;
uniform float uSolarPower;
uniform float uPulseWave;
uniform vec3 uColorHot;
uniform vec3 uColorMid;
uniform vec3 uColorRim;

void main() {
  if (vIntensity <= 0.002) discard;

  float across = abs(vSide);

  // Incandescent inner plasma filament + ionized amber/blue corona sheath
  float coreWire = exp(-across * across * 26.0);
  float plasmaHalo = exp(-across * across * 4.2);

  // High-speed discharge surges racing from star core toward architectural spires
  float surgeA = 0.65 + 0.35 * sin(vProgress * 16.0 - uTime * 22.0 + vSeed * 41.0);
  float surgeB = 0.78 + 0.22 * sin(vProgress * 31.0 + uTime * 35.0 - vSeed * 19.0);
  float surge = surgeA * surgeB;

  float endSoft = smoothstep(0.0, 0.04, vProgress) * smoothstep(1.0, 0.94, vProgress);

  float warmFactor = clamp(uSolarPower * 1.15 + uPulseWave * 0.75, 0.0, 1.0);
  vec3 haloCol = mix(uColorRim, uColorMid, warmFactor * 0.76);
  vec3 col = mix(haloCol, uColorHot, clamp(coreWire * 1.15, 0.0, 1.0));

  float energy = (coreWire * 1.25 + plasmaHalo * 0.48) * min(vIntensity, 1.2) * surge * endSoft;
  if (energy < 0.005) discard;

  gl_FragColor = vec4(col * energy, 1.0);
}
`;

const PLUME_VERTEX_SHADER = /* glsl */ `
attribute vec3 aOrigin;
attribute vec2 aCorner;
attribute vec3 aSeed; // x: phase, y: riseSpeed, z: baseSize

varying vec2 vCorner;
varying float vLife;
varying float vSeed;

uniform float uTime;
uniform float uSolarPower;
uniform float uCloudStorm;

void main() {
  vCorner = aCorner;
  vSeed = aSeed.x;

  float speed = aSeed.y * (0.75 + uCloudStorm * 0.55 + clamp(uSolarPower, 0.0, 1.2) * 0.22);
  float life = fract(aSeed.x + uTime * speed);
  vLife = life;

  // Gentle buoyant rise & outward thermal drift from lower dais & stabilizer vents
  vec3 radialOut = normalize(vec3(aOrigin.x, 0.0, aOrigin.z) + vec3(0.0001, 0.0, 0.0));
  vec3 worldCenter = aOrigin;
  worldCenter.y += life * (4.6 + aSeed.z * 0.9);
  worldCenter += radialOut * (life * 2.2);
  worldCenter.x += sin(uTime * 0.65 + aSeed.x * 29.0 + life * 3.0) * 0.75 * life;
  worldCenter.z += cos(uTime * 0.58 + aSeed.x * 19.0 + life * 3.0) * 0.75 * life;

  float size = aSeed.z * mix(0.65, 2.25, pow(life, 0.78));

  float rot = aSeed.x * 6.2831 + life * (aSeed.y > 0.14 ? 0.65 : -0.65);
  float cr = cos(rot);
  float sr = sin(rot);
  vec2 rotatedCorner = vec2(
    aCorner.x * cr - aCorner.y * sr,
    aCorner.x * sr + aCorner.y * cr
  );

  vec4 mvCenter = modelViewMatrix * vec4(worldCenter, 1.0);
  mvCenter.xy += rotatedCorner * size;

  gl_Position = projectionMatrix * mvCenter;
}
`;

const PLUME_FRAGMENT_SHADER = /* glsl */ `
varying vec2 vCorner;
varying float vLife;
varying float vSeed;

uniform float uTime;
uniform float uSolarPower;
uniform float uCloudStorm;
uniform vec3 uColorLit;
uniform vec3 uColorRim;
uniform vec3 uColorCorona;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

void main() {
  float r2 = dot(vCorner, vCorner);
  if (r2 > 1.0) discard;

  vec2 p = vCorner * 2.4 + vec2(vSeed * 13.7, -uTime * 0.25 + vLife * 1.4);
  float n = noise2(p) * 0.65 + noise2(p * 2.15 + vec2(4.2, 7.1)) * 0.35;

  float radialMask = pow(clamp(1.0 - r2, 0.0, 1.0), 2.3);
  float lifeEnvelope = smoothstep(0.0, 0.22, vLife) * pow(clamp(1.0 - vLife, 0.0, 1.0), 1.65);

  vec3 mistBase = mix(uColorRim, uColorLit, 0.45 + clamp(uSolarPower, 0.0, 1.0) * 0.32);
  vec3 col = mix(mistBase, uColorCorona, smoothstep(0.3, 1.1, uSolarPower) * 0.25);

  // Restrained delicate vapor wisps so lower dais stays crisp & sculpted (never hazy white puddle)
  float alpha = radialMask * smoothstep(0.24, 0.86, n) * lifeEnvelope * (0.055 + uCloudStorm * 0.035 + clamp(uSolarPower, 0.0, 1.0) * 0.02);
  if (alpha < 0.002) discard;

  gl_FragColor = vec4(col, alpha);
}
`;

interface ShockwaveSlot {
  active: boolean;
  progress: number;
  ringMesh: THREE.Mesh;
  ringMaterial: THREE.ShaderMaterial;
  shellMesh: THREE.Mesh;
  shellMaterial: THREE.ShaderMaterial;
  tiltX: number;
  tiltZ: number;
}

interface ArcRuntime {
  isBranch: boolean;
  parentIndex: number;
  anchorIndex: number;
  nextRefreshAt: number;
  refreshInterval: number;
  seed: number;
  width: number;
  jitterAmp: number;
  catenaryLift: number;
  points: Float32Array;
  intensity: number;
}

function seededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Architectural fallback anchors aligned with the Spatial Contract:
 * 6 containment arch crown spires (r ≈ 11.2, y ≈ +15.2) + 4 inner astrolabe containment nodes (r ≈ 13.8, y ≈ ±2.2)
 */
function createFallbackAnchors(): THREE.Vector3[] {
  const anchors: THREE.Vector3[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2.0;
    anchors.push(new THREE.Vector3(Math.cos(a) * 11.2, 15.2, Math.sin(a) * 11.2));
  }
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2.0 + Math.PI * 0.25;
    const y = i % 2 === 0 ? 2.6 : -2.6;
    anchors.push(new THREE.Vector3(Math.cos(a) * 13.8, y, Math.sin(a) * 13.8));
  }
  return anchors;
}

export class ShockwaveEffects {
  readonly group: THREE.Group;

  // Shockwave pool (3 simultaneous overlapping seismic waves)
  private readonly waveSlots: ShockwaveSlot[] = [];
  private readonly sharedRingGeometry: THREE.RingGeometry;
  private readonly sharedShellGeometry: THREE.SphereGeometry;
  private nextWaveCursor = 0;
  private prevPulseWave = 0;
  private prevTimelineTime = -1;
  private lastAutoWaveElapsed = -10;

  // Magnetic Containment Lightning (10 primary arcs + 6 subtle plasma forks in 1 draw call)
  private readonly arcs: ArcRuntime[] = [];
  private readonly fallbackAnchors: THREE.Vector3[];
  private activeAnchors: THREE.Vector3[];
  private readonly lightningGeometry: THREE.BufferGeometry;
  private readonly lightningMaterial: THREE.ShaderMaterial;
  private readonly lightningMesh: THREE.Mesh;
  private readonly lightningPosArray: Float32Array;
  private readonly lightningTanArray: Float32Array;
  private readonly lightningIntArray: Float32Array;
  private readonly lightningPosAttr: THREE.BufferAttribute;
  private readonly lightningTanAttr: THREE.BufferAttribute;
  private readonly lightningIntAttr: THREE.BufferAttribute;
  private arcsDirty = true;

  // Lower Citadel Ion/Steam Vent Plumes
  private readonly plumeGeometry: THREE.BufferGeometry;
  private readonly plumeMaterial: THREE.ShaderMaterial;
  private readonly plumeMesh: THREE.Mesh;

  // Scratch vectors (zero per-frame heap allocations)
  private readonly tmpStart = new THREE.Vector3();
  private readonly tmpEnd = new THREE.Vector3();
  private readonly tmpDir = new THREE.Vector3();
  private readonly tmpPerpA = new THREE.Vector3();
  private readonly tmpPerpB = new THREE.Vector3();
  private readonly tmpTan = new THREE.Vector3();
  private readonly worldUp = new THREE.Vector3(0, 1, 0);

  private readonly targetHot = new THREE.Color();
  private readonly targetMid = new THREE.Color();
  private readonly targetCorona = new THREE.Color();
  private readonly targetGold = new THREE.Color();
  private readonly targetRim = new THREE.Color();
  private readonly targetCloudLit = new THREE.Color();
  private initializedPalette = false;

  constructor(anchorPoints?: THREE.Vector3[]) {
    this.group = new THREE.Group();
    this.group.name = 'ShockwaveEffects';

    this.fallbackAnchors = createFallbackAnchors();
    this.activeAnchors =
      anchorPoints && anchorPoints.length > 0
        ? anchorPoints.map((p) => p.clone())
        : this.fallbackAnchors;

    // 1) Pooled Expanding Plasma Shockwave Rings + Translucent Spherical Compression Shells
    this.sharedRingGeometry = new THREE.RingGeometry(0.32, 1.0, 112, 8);
    this.sharedRingGeometry.rotateX(-Math.PI / 2);

    this.sharedShellGeometry = new THREE.SphereGeometry(1.0, 48, 32);

    const tilts: Array<[number, number]> = [
      [0.135, -0.085],
      [-0.11, 0.095],
      [0.08, 0.125],
    ];

    for (let i = 0; i < WAVE_POOL_SIZE; i++) {
      const ringMaterial = new THREE.ShaderMaterial({
        vertexShader: SHOCKWAVE_RING_VERTEX_SHADER,
        fragmentShader: SHOCKWAVE_RING_FRAGMENT_SHADER,
        uniforms: {
          uTime: { value: 0.0 },
          uProgress: { value: 1.0 },
          uSeed: { value: 0.31 + i * 1.47 },
          uColorHot: { value: new THREE.Color('#FFF7E4') },
          uColorMid: { value: new THREE.Color('#FF9B3D') },
          uColorCorona: { value: new THREE.Color('#E46A24') },
          uColorGold: { value: new THREE.Color('#D9A75B') },
          uColorRim: { value: new THREE.Color('#4B86C4') },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });

      const ringMesh = new THREE.Mesh(this.sharedRingGeometry, ringMaterial);
      ringMesh.name = `PlasmaShockwaveRing_${i}`;
      ringMesh.visible = false;
      ringMesh.frustumCulled = false;
      ringMesh.renderOrder = 10;
      ringMesh.rotation.set(tilts[i][0], i * 1.1, tilts[i][1]);
      this.group.add(ringMesh);

      const shellMaterial = new THREE.ShaderMaterial({
        vertexShader: SHOCKWAVE_SHELL_VERTEX_SHADER,
        fragmentShader: SHOCKWAVE_SHELL_FRAGMENT_SHADER,
        uniforms: {
          uTime: { value: 0.0 },
          uProgress: { value: 1.0 },
          uColorHot: { value: new THREE.Color('#FFF7E4') },
          uColorMid: { value: new THREE.Color('#FF9B3D') },
          uColorCorona: { value: new THREE.Color('#E46A24') },
          uColorRim: { value: new THREE.Color('#4B86C4') },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.FrontSide,
      });

      const shellMesh = new THREE.Mesh(this.sharedShellGeometry, shellMaterial);
      shellMesh.name = `CompressionHaloShell_${i}`;
      shellMesh.visible = false;
      shellMesh.frustumCulled = false;
      shellMesh.renderOrder = 11;
      this.group.add(shellMesh);

      this.waveSlots.push({
        active: false,
        progress: 1.0,
        ringMesh,
        ringMaterial,
        shellMesh,
        shellMaterial,
        tiltX: tilts[i][0],
        tiltZ: tilts[i][1],
      });
    }

    // 2) Magnetic Containment Plasma Lightning Ribbons (10 primary tethers + 6 fine forks)
    const rng = seededRandom(73319);
    for (let i = 0; i < TOTAL_ARC_COUNT; i++) {
      const isBranch = i >= PRIMARY_ARC_COUNT;
      this.arcs.push({
        isBranch,
        parentIndex: isBranch ? i - PRIMARY_ARC_COUNT : -1,
        anchorIndex: i % PRIMARY_ARC_COUNT,
        nextRefreshAt: -1,
        refreshInterval: isBranch ? 0.065 + rng() * 0.055 : 0.08 + rng() * 0.065,
        seed: rng() * 100.0 + i * 7.13,
        width: isBranch ? 0.09 : 0.15 + rng() * 0.05,
        jitterAmp: isBranch ? 0.85 : 1.05 + rng() * 0.45,
        catenaryLift: isBranch ? (rng() - 0.5) * 1.4 : (rng() - 0.45) * 1.9,
        points: new Float32Array(ARC_POINTS * 3),
        intensity: 0.5,
      });
    }

    const totalArcVerts = TOTAL_ARC_COUNT * ARC_POINTS * 2;
    this.lightningPosArray = new Float32Array(totalArcVerts * 3);
    this.lightningTanArray = new Float32Array(totalArcVerts * 3);
    this.lightningIntArray = new Float32Array(totalArcVerts);
    const sides = new Float32Array(totalArcVerts);
    const progresses = new Float32Array(totalArcVerts);
    const widths = new Float32Array(totalArcVerts);
    const seeds = new Float32Array(totalArcVerts);
    const indices: number[] = [];

    for (let a = 0; a < TOTAL_ARC_COUNT; a++) {
      const arc = this.arcs[a];
      const baseVert = a * ARC_POINTS * 2;
      for (let p = 0; p < ARC_POINTS; p++) {
        const t = p / ARC_SEGMENTS;
        const vL = baseVert + p * 2;
        const vR = vL + 1;

        sides[vL] = -1.0;
        sides[vR] = 1.0;
        progresses[vL] = t;
        progresses[vR] = t;
        widths[vL] = arc.width;
        widths[vR] = arc.width;
        seeds[vL] = arc.seed;
        seeds[vR] = arc.seed;

        if (p < ARC_SEGMENTS) {
          const nL = vL + 2;
          const nR = vR + 2;
          indices.push(vL, vR, nL);
          indices.push(vR, nR, nL);
        }
      }
    }

    this.lightningGeometry = new THREE.BufferGeometry();
    this.lightningPosAttr = new THREE.BufferAttribute(this.lightningPosArray, 3);
    this.lightningPosAttr.setUsage(THREE.DynamicDrawUsage);
    this.lightningTanAttr = new THREE.BufferAttribute(this.lightningTanArray, 3);
    this.lightningTanAttr.setUsage(THREE.DynamicDrawUsage);
    this.lightningIntAttr = new THREE.BufferAttribute(this.lightningIntArray, 1);
    this.lightningIntAttr.setUsage(THREE.DynamicDrawUsage);

    this.lightningGeometry.setAttribute('position', this.lightningPosAttr);
    this.lightningGeometry.setAttribute('aTangent', this.lightningTanAttr);
    this.lightningGeometry.setAttribute('aSide', new THREE.BufferAttribute(sides, 1));
    this.lightningGeometry.setAttribute('aProgress', new THREE.BufferAttribute(progresses, 1));
    this.lightningGeometry.setAttribute('aWidth', new THREE.BufferAttribute(widths, 1));
    this.lightningGeometry.setAttribute('aArcIntensity', this.lightningIntAttr);
    this.lightningGeometry.setAttribute('aArcSeed', new THREE.BufferAttribute(seeds, 1));
    this.lightningGeometry.setIndex(indices);

    this.lightningMaterial = new THREE.ShaderMaterial({
      vertexShader: LIGHTNING_VERTEX_SHADER,
      fragmentShader: LIGHTNING_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0.0 },
        uSolarPower: { value: 0.78 },
        uPulseWave: { value: 0.0 },
        uColorHot: { value: new THREE.Color('#FFF7E4') },
        uColorMid: { value: new THREE.Color('#FF9B3D') },
        uColorRim: { value: new THREE.Color('#4B86C4') },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });

    this.lightningMesh = new THREE.Mesh(this.lightningGeometry, this.lightningMaterial);
    this.lightningMesh.name = 'MagneticContainmentLightning';
    this.lightningMesh.frustumCulled = false;
    this.lightningMesh.renderOrder = 9;
    this.group.add(this.lightningMesh);

    // 3) Lower Citadel Ion/Steam Vent Plumes
    this.plumeGeometry = this.buildVentPlumeGeometry();
    this.plumeMaterial = new THREE.ShaderMaterial({
      vertexShader: PLUME_VERTEX_SHADER,
      fragmentShader: PLUME_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0.0 },
        uSolarPower: { value: 0.78 },
        uCloudStorm: { value: 0.55 },
        uColorLit: { value: new THREE.Color('#E5A254') },
        uColorRim: { value: new THREE.Color('#4B86C4') },
        uColorCorona: { value: new THREE.Color('#E46A24') },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.plumeMesh = new THREE.Mesh(this.plumeGeometry, this.plumeMaterial);
    this.plumeMesh.name = 'CitadelVentPlumes';
    this.plumeMesh.frustumCulled = false;
    this.plumeMesh.renderOrder = 5;
    this.group.add(this.plumeMesh);
  }

  private buildVentPlumeGeometry(): THREE.BufferGeometry {
    const rng = seededRandom(90411);
    const origins = new Float32Array(VENT_PLUME_COUNT * 4 * 3);
    const positions = new Float32Array(VENT_PLUME_COUNT * 4 * 3);
    const corners = new Float32Array(VENT_PLUME_COUNT * 4 * 2);
    const seeds = new Float32Array(VENT_PLUME_COUNT * 4 * 3);
    const indices: number[] = [];

    const quadCorners: Array<[number, number]> = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ];

    for (let i = 0; i < VENT_PLUME_COUNT; i++) {
      const isStabilizer = i >= 40;
      let ox: number;
      let oy: number;
      let oz: number;

      if (!isStabilizer) {
        const ventIdx = i % 8;
        const baseAngle = (ventIdx / 8) * Math.PI * 2.0 + 0.39;
        const angle = baseAngle + (rng() - 0.5) * 0.24;
        const r = 12.0 + rng() * 5.2;
        ox = Math.cos(angle) * r;
        oy = -14.2 + rng() * 1.8;
        oz = Math.sin(angle) * r;
      } else {
        const ventIdx = i % 4;
        const baseAngle = (ventIdx / 4) * Math.PI * 2.0 + 0.785;
        const angle = baseAngle + (rng() - 0.5) * 0.35;
        const r = 4.6 + rng() * 4.4;
        ox = Math.cos(angle) * r;
        oy = -18.4 + rng() * 2.6;
        oz = Math.sin(angle) * r;
      }

      const phase = rng();
      const riseSpeed = 0.085 + rng() * 0.095;
      const baseSize = isStabilizer ? 2.6 + rng() * 1.8 : 2.1 + rng() * 1.6;

      const baseVert = i * 4;
      for (let c = 0; c < 4; c++) {
        const v = baseVert + c;
        origins[v * 3] = ox;
        origins[v * 3 + 1] = oy;
        origins[v * 3 + 2] = oz;

        positions[v * 3] = ox;
        positions[v * 3 + 1] = oy;
        positions[v * 3 + 2] = oz;

        corners[v * 2] = quadCorners[c][0];
        corners[v * 2 + 1] = quadCorners[c][1];

        seeds[v * 3] = phase;
        seeds[v * 3 + 1] = riseSpeed;
        seeds[v * 3 + 2] = baseSize;
      }

      indices.push(baseVert, baseVert + 1, baseVert + 2);
      indices.push(baseVert, baseVert + 2, baseVert + 3);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aOrigin', new THREE.BufferAttribute(origins, 3));
    geo.setAttribute('aCorner', new THREE.BufferAttribute(corners, 2));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 3));
    geo.setIndex(indices);
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, -14, 0), 28);
    return geo;
  }

  setAnchorPoints(points: THREE.Vector3[]): void {
    if (points && points.length > 0) {
      this.activeAnchors = points.map((p) => p.clone());
    } else {
      this.activeAnchors = this.fallbackAnchors;
    }
    this.arcsDirty = true;
  }

  triggerShockwave(initialProgress = 0.0): void {
    const slot = this.waveSlots[this.nextWaveCursor];
    this.nextWaveCursor = (this.nextWaveCursor + 1) % WAVE_POOL_SIZE;

    slot.active = true;
    slot.progress = THREE.MathUtils.clamp(initialProgress, 0.0, 0.92);
    slot.ringMesh.visible = true;
    slot.shellMesh.visible = true;
    // Stable deterministic azimuth per slot so scrubbed Ignition shots frame cleanly
    slot.ringMesh.rotation.y = this.nextWaveCursor * 2.094;
    this.applyWaveSlotTransform(slot);
  }

  private applyWaveSlotTransform(slot: ShockwaveSlot): void {
    const p = THREE.MathUtils.clamp(slot.progress, 0.0, 1.0);
    // Calibrated supersonic expansion curve: at t=42.8s (0.6s post-detonation, p=0.21),
    // ring reaches r~24.4u (Mach crest ~22.7u) & Fresnel shell reaches r~18.0u — framing
    // the entire 360° fiery detonation wave squarely inside the Act IV 1440×900 viewport!
    const easeRing = 1.0 - Math.pow(1.0 - p, 1.09);
    const easeShell = 1.0 - Math.pow(1.0 - p, 1.04);

    const ringRadius = THREE.MathUtils.lerp(4.4, 92.0, easeRing);
    slot.ringMesh.scale.set(ringRadius, 1.0, ringRadius);
    slot.ringMaterial.uniforms.uProgress.value = p;

    const shellRadius = THREE.MathUtils.lerp(4.6, 66.0, easeShell);
    slot.shellMesh.scale.setScalar(shellRadius);
    slot.shellMaterial.uniforms.uProgress.value = p;
  }

  private regenerateArcPath(arc: ArcRuntime, arcIdx: number, elapsed: number, implosion: number): void {
    const anchors = this.activeAnchors.length > 0 ? this.activeAnchors : this.fallbackAnchors;

    if (!arc.isBranch) {
      const mappedIdx = Math.floor((arc.anchorIndex / PRIMARY_ARC_COUNT) * anchors.length) % anchors.length;
      this.tmpEnd.copy(anchors[mappedIdx]);

      const starSurfaceR = 4.35 * (1.0 - implosion * 0.24);
      this.tmpStart.copy(this.tmpEnd);
      if (this.tmpStart.lengthSq() < 1e-4) {
        this.tmpStart.set(1, 0, 0);
      } else {
        this.tmpStart.normalize();
      }
      this.tmpStart.multiplyScalar(starSurfaceR);
    } else {
      const parent = this.arcs[arc.parentIndex];
      const forkStep = 5 + (arcIdx % 6);
      const p3 = forkStep * 3;
      this.tmpStart.set(parent.points[p3], parent.points[p3 + 1], parent.points[p3 + 2]);

      const endStep = ARC_SEGMENTS * 3;
      this.tmpEnd.set(parent.points[endStep], parent.points[endStep + 1], parent.points[endStep + 2]);
      const deflAngle = arc.seed * 1.9 + Math.floor(elapsed * 9.0) * 1.37;
      this.tmpEnd.x += Math.cos(deflAngle) * 3.8;
      this.tmpEnd.y += Math.sin(deflAngle * 0.7) * 2.6;
      this.tmpEnd.z += Math.sin(deflAngle) * 3.8;
      this.tmpEnd.lerp(this.tmpStart, 0.48);
    }

    this.tmpDir.subVectors(this.tmpEnd, this.tmpStart);
    const chordLen = Math.max(this.tmpDir.length(), 0.01);
    this.tmpDir.divideScalar(chordLen);

    this.tmpPerpA.crossVectors(this.tmpDir, this.worldUp);
    if (this.tmpPerpA.lengthSq() < 1e-4) {
      this.tmpPerpA.set(1, 0, 0);
    } else {
      this.tmpPerpA.normalize();
    }
    this.tmpPerpB.crossVectors(this.tmpDir, this.tmpPerpA).normalize();

    const tick = Math.floor(elapsed / Math.max(arc.refreshInterval, 0.04));
    const rng = seededRandom(((tick * 7919 + arcIdx * 104729 + Math.floor(arc.seed * 131)) >>> 0) || 1);

    const pts = arc.points;
    const dispA = new Float32Array(ARC_POINTS);
    const dispB = new Float32Array(ARC_POINTS);

    const k1a = (rng() - 0.5) * 2.0;
    const k1b = (rng() - 0.5) * 2.0;
    const k2a = (rng() - 0.5) * 2.0;
    const k2b = (rng() - 0.5) * 2.0;
    const phaseA = rng() * Math.PI * 2.0;
    const phaseB = rng() * Math.PI * 2.0;

    for (let i = 0; i < ARC_POINTS; i++) {
      const t = i / ARC_SEGMENTS;
      const env = Math.sin(t * Math.PI);
      const bow = env * arc.catenaryLift * 0.45;
      const midWaveA = Math.sin(t * Math.PI * 2.0 + phaseA) * k1a * 0.55 + Math.sin(t * Math.PI * 4.0) * k2a * 0.25;
      const midWaveB = Math.sin(t * Math.PI * 2.0 + phaseB) * k1b * 0.55 + Math.cos(t * Math.PI * 3.0) * k2b * 0.25;
      const jaggedA = (rng() - 0.5) * 0.95;
      const jaggedB = (rng() - 0.5) * 0.95;

      dispA[i] = env * ((midWaveA + jaggedA) * arc.jitterAmp);
      dispB[i] = bow + env * ((midWaveB + jaggedB) * arc.jitterAmp);
    }

    for (let i = 0; i < ARC_POINTS; i++) {
      const t = i / ARC_SEGMENTS;
      let a = dispA[i];
      let b = dispB[i];
      if (i > 0 && i < ARC_SEGMENTS) {
        a = dispA[i - 1] * 0.2 + dispA[i] * 0.6 + dispA[i + 1] * 0.2;
        b = dispB[i - 1] * 0.2 + dispB[i] * 0.6 + dispB[i + 1] * 0.2;
      }

      const px =
        this.tmpStart.x +
        (this.tmpEnd.x - this.tmpStart.x) * t +
        this.tmpPerpA.x * a +
        this.tmpPerpB.x * b;
      const py =
        this.tmpStart.y +
        (this.tmpEnd.y - this.tmpStart.y) * t +
        this.tmpPerpA.y * a +
        this.tmpPerpB.y * b;
      const pz =
        this.tmpStart.z +
        (this.tmpEnd.z - this.tmpStart.z) * t +
        this.tmpPerpA.z * a +
        this.tmpPerpB.z * b;

      pts[i * 3] = px;
      pts[i * 3 + 1] = py;
      pts[i * 3 + 2] = pz;
    }
  }

  private writeArcToBuffers(arc: ArcRuntime, arcIdx: number): void {
    const pts = arc.points;
    const baseVert = arcIdx * ARC_POINTS * 2;
    const posArr = this.lightningPosArray;
    const tanArr = this.lightningTanArray;
    const intArr = this.lightningIntArray;

    for (let p = 0; p < ARC_POINTS; p++) {
      const iPrev = Math.max(0, p - 1) * 3;
      const iNext = Math.min(ARC_SEGMENTS, p + 1) * 3;

      this.tmpTan.set(
        pts[iNext] - pts[iPrev],
        pts[iNext + 1] - pts[iPrev + 1],
        pts[iNext + 2] - pts[iPrev + 2],
      );
      if (this.tmpTan.lengthSq() < 1e-6) {
        this.tmpTan.set(0, 1, 0);
      } else {
        this.tmpTan.normalize();
      }

      const p3 = p * 3;
      const vL = baseVert + p * 2;
      const vR = vL + 1;
      const vL3 = vL * 3;
      const vR3 = vR * 3;

      posArr[vL3] = pts[p3];
      posArr[vL3 + 1] = pts[p3 + 1];
      posArr[vL3 + 2] = pts[p3 + 2];
      posArr[vR3] = pts[p3];
      posArr[vR3 + 1] = pts[p3 + 1];
      posArr[vR3 + 2] = pts[p3 + 2];

      tanArr[vL3] = this.tmpTan.x;
      tanArr[vL3 + 1] = this.tmpTan.y;
      tanArr[vL3 + 2] = this.tmpTan.z;
      tanArr[vR3] = this.tmpTan.x;
      tanArr[vR3 + 1] = this.tmpTan.y;
      tanArr[vR3 + 2] = this.tmpTan.z;

      intArr[vL] = arc.intensity;
      intArr[vR] = arc.intensity;
    }
  }

  update(dt: number, elapsed: number, state: SimulationState, palette: AtmospherePalette): void {
    // Smooth palette transitions
    this.targetHot.set(palette.starCoreHot);
    this.targetMid.set(palette.starCoreMid);
    this.targetCorona.set(palette.starCorona);
    this.targetGold.set(palette.accentGold);
    this.targetRim.set(palette.rimLight);
    this.targetCloudLit.set(palette.cloudLit);

    const colorLerp = this.initializedPalette ? Math.min(1.0, dt * 4.5) : 1.0;

    // 1) Detect Ignition / pulseWave triggers & deterministic timeline seeks for Shockwave Pool
    const timelineJumped =
      this.prevTimelineTime >= 0 && Math.abs(state.timelineTime - this.prevTimelineTime) > 0.35;
    const isFirstFrame = this.prevTimelineTime < 0;

    if ((timelineJumped || isFirstFrame) && state.pulseWave > 0.06) {
      // Clear stale waves on seek and place an active shockwave at exact physical post-detonation radius!
      // Analytical inverse of director pulseWave = (1 - dtAfter / 3.5)^1.65
      for (const slot of this.waveSlots) {
        slot.active = false;
        slot.ringMesh.visible = false;
        slot.shellMesh.visible = false;
      }
      const dtAfterDetonation = 3.5 * (1.0 - Math.pow(THREE.MathUtils.clamp(state.pulseWave, 0.01, 1.0), 1.0 / 1.65));
      const seekProgress = THREE.MathUtils.clamp(dtAfterDetonation / WAVE_DURATION, 0.05, 0.88);
      this.triggerShockwave(seekProgress);
      this.lastAutoWaveElapsed = elapsed;
    } else if (
      state.pulseWave > 0.28 &&
      this.prevPulseWave <= 0.28 &&
      elapsed - this.lastAutoWaveElapsed > 0.45
    ) {
      this.triggerShockwave(0.0);
      this.lastAutoWaveElapsed = elapsed;
    }

    this.prevPulseWave = state.pulseWave;
    this.prevTimelineTime = state.timelineTime;

    // Advance active shockwaves
    for (const slot of this.waveSlots) {
      slot.ringMaterial.uniforms.uTime.value = elapsed;
      slot.shellMaterial.uniforms.uTime.value = elapsed;

      slot.ringMaterial.uniforms.uColorHot.value.lerp(this.targetHot, colorLerp);
      slot.ringMaterial.uniforms.uColorMid.value.lerp(this.targetMid, colorLerp);
      slot.ringMaterial.uniforms.uColorCorona.value.lerp(this.targetCorona, colorLerp);
      slot.ringMaterial.uniforms.uColorGold.value.lerp(this.targetGold, colorLerp);
      slot.ringMaterial.uniforms.uColorRim.value.lerp(this.targetRim, colorLerp);

      slot.shellMaterial.uniforms.uColorHot.value.lerp(this.targetHot, colorLerp);
      slot.shellMaterial.uniforms.uColorMid.value.lerp(this.targetMid, colorLerp);
      slot.shellMaterial.uniforms.uColorCorona.value.lerp(this.targetCorona, colorLerp);
      slot.shellMaterial.uniforms.uColorRim.value.lerp(this.targetRim, colorLerp);

      if (!slot.active) continue;

      slot.progress += dt / WAVE_DURATION;
      if (slot.progress >= 1.0) {
        slot.active = false;
        slot.ringMesh.visible = false;
        slot.shellMesh.visible = false;
      } else {
        this.applyWaveSlotTransform(slot);
      }
    }

    // 2) Update Magnetic Containment Plasma Lightning Arcs
    const lu = this.lightningMaterial.uniforms;
    lu.uTime.value = elapsed;
    lu.uSolarPower.value = state.solarPower;
    lu.uPulseWave.value = state.pulseWave;
    lu.uColorHot.value.lerp(this.targetHot, colorLerp);
    lu.uColorMid.value.lerp(this.targetMid, colorLerp);
    lu.uColorRim.value.lerp(this.targetRim, colorLerp);

    const energyDrive = THREE.MathUtils.clamp(
      state.solarPower * 0.78 + state.ringAlignment * 0.20 + state.pulseWave * 0.72 + state.implosion * 0.60,
      0.0,
      1.35,
    );

    let geometryUpdated = false;
    for (let i = 0; i < TOTAL_ARC_COUNT; i++) {
      const arc = this.arcs[i];

      const flickerWave =
        0.55 +
        0.45 *
          Math.sin(elapsed * (9.5 + (i % 5) * 2.7) + arc.seed * 3.1) *
          Math.cos(elapsed * (4.2 + (i % 3) * 1.9) - arc.seed);

      let gate = 1.0;
      if (arc.isBranch) {
        gate = THREE.MathUtils.smoothstep(energyDrive, 0.45, 0.95) * (flickerWave > 0.42 ? 0.68 : 0.14);
      } else if (state.solarPower < 0.35 && state.pulseWave < 0.1) {
        const sparseGate = Math.sin(elapsed * 0.9 + i * 1.73) > -0.15 ? 1.0 : 0.12;
        gate = 0.24 * sparseGate;
      }

      arc.intensity = THREE.MathUtils.clamp(
        (0.16 + energyDrive * 0.64) * flickerWave * gate,
        0.0,
        1.25,
      );

      if (this.arcsDirty || timelineJumped || elapsed >= arc.nextRefreshAt) {
        this.regenerateArcPath(arc, i, elapsed, state.implosion);
        arc.nextRefreshAt = elapsed + arc.refreshInterval;
        geometryUpdated = true;
      }

      this.writeArcToBuffers(arc, i);
    }

    this.arcsDirty = false;
    if (geometryUpdated) {
      this.lightningPosAttr.needsUpdate = true;
      this.lightningTanAttr.needsUpdate = true;
    }
    this.lightningIntAttr.needsUpdate = true;

    // 3) Update Lower Citadel Ion/Steam Vent Plumes
    const pu = this.plumeMaterial.uniforms;
    pu.uTime.value = elapsed;
    pu.uSolarPower.value = state.solarPower;
    pu.uCloudStorm.value = state.cloudStorm;
    pu.uColorLit.value.lerp(this.targetCloudLit, colorLerp);
    pu.uColorRim.value.lerp(this.targetRim, colorLerp);
    pu.uColorCorona.value.lerp(this.targetCorona, colorLerp);

    this.initializedPalette = true;
  }

  dispose(): void {
    this.sharedRingGeometry.dispose();
    this.sharedShellGeometry.dispose();
    for (const slot of this.waveSlots) {
      slot.ringMaterial.dispose();
      slot.shellMaterial.dispose();
    }
    this.lightningGeometry.dispose();
    this.lightningMaterial.dispose();
    this.plumeGeometry.dispose();
    this.plumeMaterial.dispose();
  }
}
