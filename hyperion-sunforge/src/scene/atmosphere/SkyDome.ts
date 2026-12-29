import * as THREE from 'three';
import type { AtmospherePalette, SimulationState } from '../../types';

// ---------------------------------------------------------------------------
// Shared Hash & 3D Noise Utilities for SkyDome, Starfield & Gas Giant
// ---------------------------------------------------------------------------
const GLSL_SKY_UTILS = /* glsl */ `
float hash31(vec3 p) {
  p = fract(p * vec3(443.8975, 397.2973, 491.1871));
  p += dot(p, p.yxz + 19.19);
  return fract((p.x + p.y) * p.z);
}

vec3 hash33(vec3 p) {
  p = fract(p * vec3(443.8975, 397.2973, 491.1871));
  p += dot(p, p.yxz + 19.19);
  return fract(vec3((p.x + p.y) * p.z, (p.x + p.z) * p.y, (p.y + p.z) * p.x));
}

float valueNoise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);

  float n000 = hash31(i + vec3(0.0, 0.0, 0.0));
  float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
  float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
  float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
  float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
  float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
  float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
  float n111 = hash31(i + vec3(1.0, 1.0, 1.0));

  float nx00 = mix(n000, n100, f.x);
  float nx10 = mix(n010, n110, f.x);
  float nx01 = mix(n001, n101, f.x);
  float nx11 = mix(n011, n111, f.x);

  float nxy0 = mix(nx00, nx10, f.y);
  float nxy1 = mix(nx01, nx11, f.y);

  return mix(nxy0, nxy1, f.z);
}

float skyFbm(vec3 p) {
  float sum = 0.0;
  float amp = 0.52;
  for (int i = 0; i < 4; i++) {
    sum += amp * valueNoise3(p);
    p = p * 2.07 + vec3(7.3, -4.1, 9.2);
    amp *= 0.48;
  }
  return sum;
}
`;

// ---------------------------------------------------------------------------
// 1. Atmospheric Sky Dome + Rayleigh/Mie Scattering + Starfield + Nebula Veil
// ---------------------------------------------------------------------------
const SKYDOME_VERT = /* glsl */ `
varying vec3 vDir;

void main() {
  vDir = normalize(position);
  vec4 worldPosition = modelMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * viewMatrix * worldPosition;
}
`;

const SKYDOME_FRAG = /* glsl */ `
uniform float uTime;
uniform float uSolarPower;
uniform float uPulseWave;
uniform vec3 uSkyZenith;
uniform vec3 uSkyHorizon;
uniform vec3 uFogColor;
uniform vec3 uRimLight;
uniform vec3 uStarCorona;
uniform vec3 uAccentGold;

varying vec3 vDir;

${GLSL_SKY_UTILS}

// Procedural 3D Voronoi star layer (zero seam, crisp pinpoint stars with blackbody color & twinkle)
vec3 starLayer(vec3 dir, float gridScale, float densityThreshold, float sizeScale, float time) {
  vec3 scaled = dir * gridScale;
  vec3 cell = floor(scaled);
  vec3 fracPos = fract(scaled);

  vec3 rnd = hash33(cell);
  if (rnd.x < densityThreshold) return vec3(0.0);

  vec3 starPos = 0.18 + 0.64 * hash33(cell + vec3(17.3, 41.9, 9.7));
  float dist = length(fracPos - starPos);

  float radius = mix(0.045, 0.115, rnd.y) * sizeScale;
  float core = smoothstep(radius, radius * 0.12, dist);
  float halo = exp(-dist * dist / max(radius * radius * 2.2, 0.0001)) * 0.35;

  // Subtle organic atmospheric twinkling
  float twinkle = 0.72 + 0.28 * sin(time * (1.4 + rnd.z * 3.8) + rnd.x * 62.83);
  float brightness = (core + halo) * twinkle * mix(0.45, 1.45, rnd.y * rnd.y);

  // Realistic stellar blackbody tint (sapphire-blue -> crisp pearl-white -> warm champagne-gold)
  vec3 starTint = mix(vec3(0.72, 0.86, 1.0), vec3(1.0, 0.96, 0.88), rnd.z);
  starTint = mix(starTint, vec3(1.0, 0.82, 0.62), smoothstep(0.72, 1.0, rnd.z));

  return starTint * brightness;
}

void main() {
  vec3 dir = normalize(vDir);
  float y = dir.y;

  // 1. Rayleigh + Mie Vertical Atmospheric Scattering Gradient
  float horizonBand = exp(-pow(max(abs(y + 0.015) * 6.8, 0.0001), 1.45));
  float upperRayleigh = smoothstep(-0.04, 0.62, y);
  float deepZenith = smoothstep(0.28, 0.94, y);

  // Below horizon blends cleanly into fogColor to match the outer CloudSea seamlessly
  vec3 skyCol = mix(uFogColor, uSkyHorizon, smoothstep(-0.22, 0.02, y));
  skyCol = mix(skyCol, mix(uSkyHorizon, uSkyZenith, 0.55), upperRayleigh);
  skyCol = mix(skyCol, uSkyZenith, deepZenith);

  // Subtle luminous atmospheric haze ribbon right above the cloud sea horizon
  float power = clamp(uSolarPower, 0.0, 1.6);
  vec3 horizonGlowTint = mix(uSkyHorizon * 1.25, mix(uAccentGold, uStarCorona, 0.45), 0.18 + 0.22 * smoothstep(0.3, 1.2, power));
  skyCol += horizonGlowTint * horizonBand * (0.28 + 0.24 * power + 0.22 * uPulseWave);

  // Subtle Mie forward-scattering sheen from upper sun/citadel zenith
  vec3 sunScatterDir = normalize(vec3(0.42, 0.18, 0.88));
  float mieCos = max(dot(dir, sunScatterDir), 0.0001);
  float mieGlow = pow(mieCos, 5.0) * 0.14 + pow(mieCos, 24.0) * 0.12;
  skyCol += mix(uSkyHorizon, uStarCorona, 0.4) * mieGlow * (0.35 + 0.65 * power) * smoothstep(-0.1, 0.35, y);

  // 2. Faint Cosmic Dust Nebula Veil (diagonal galactic band in upper sky)
  float skyMask = smoothstep(0.03, 0.30, y);
  if (skyMask > 0.001) {
    // Rotate coordinates into inclined galactic plane
    vec3 galDir = vec3(
      dir.x * 0.78 - dir.y * 0.62,
      dir.x * 0.62 + dir.y * 0.78,
      dir.z
    );
    float galY = galDir.y * 3.2;
    float galacticPlane = exp(-(galY * galY));
    float dustA = skyFbm(galDir * 3.4 + vec3(1.2, 0.0, -2.5));
    float dustB = skyFbm(galDir * 7.2 - vec3(4.1, 2.8, 1.7));
    float darkLane = smoothstep(0.32, 0.68, dustB);
    float nebulaDensity = galacticPlane * smoothstep(0.36, 0.82, dustA) * (0.45 + 0.55 * darkLane);

    vec3 nebulaCol = mix(uRimLight * 0.32, mix(uSkyHorizon, uAccentGold, 0.35) * 0.36, dustB);
    skyCol += nebulaCol * nebulaDensity * skyMask * 0.42;

    // 3. Multi-Size Crisp Procedural Starfield (3 depth tiers)
    vec3 stars = vec3(0.0);
    stars += starLayer(dir, 62.0, 0.90, 0.95, uTime) * 1.15;
    stars += starLayer(dir + vec3(0.37, -0.19, 0.51), 118.0, 0.84, 0.82, uTime * 1.2) * 0.72;
    stars += starLayer(dir + vec3(-0.61, 0.43, -0.29), 210.0, 0.78, 0.72, uTime * 0.8) * 0.34;

    // Stars gently dim slightly right at blinding Ignition peak for realistic camera exposure
    float starExposureFade = 1.0 - 0.25 * clamp(uPulseWave, 0.0, 1.0);
    skyCol += stars * skyMask * starExposureFade;
  }

  gl_FragColor = vec4(max(skyCol, vec3(0.0)), 1.0);
}
`;

// ---------------------------------------------------------------------------
// 2. Monumental Ringed Gas Giant Planet Shader (with Analytical Ring Shadows!)
// ---------------------------------------------------------------------------
const PLANET_VERT = /* glsl */ `
varying vec3 vLocalPos;
varying vec3 vLocalNormal;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;

void main() {
  vLocalPos = position;
  vLocalNormal = normalize(normal);
  vec4 worldPosition = modelMatrix * vec4(position, 1.0);
  vWorldPos = worldPosition.xyz;
  vWorldNormal = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * worldPosition;
}
`;

const PLANET_FRAG = /* glsl */ `
uniform float uTime;
uniform float uSolarPower;
uniform float uPulseWave;
uniform vec3 uLocalLightDir;
uniform vec3 uWorldLightDir;
uniform vec3 uSkyZenith;
uniform vec3 uSkyHorizon;
uniform vec3 uRimLight;
uniform vec3 uAccentGold;
uniform vec3 uStarCoreMid;

varying vec3 vLocalPos;
varying vec3 vLocalNormal;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;

${GLSL_SKY_UTILS}

// Ring radial density profile used BOTH by rings and by analytical ring shadow on planet
float evaluateRingDensity(float u) {
  float cRing = smoothstep(0.0, 0.08, u) * (1.0 - smoothstep(0.18, 0.23, u)) * 0.28;
  float bRing = smoothstep(0.19, 0.24, u) * (1.0 - smoothstep(0.54, 0.57, u)) * 0.92;
  // Crisp Cassini Division gap around u = 0.56..0.635
  float aRing = smoothstep(0.625, 0.655, u) * (1.0 - smoothstep(0.93, 0.98, u)) * 0.74;
  // Encke division notch inside A-ring
  float enckeD = (u - 0.855) * 75.0;
  float enckeGap = 1.0 - 0.85 * exp(-(enckeD * enckeD));
  float fD = (u - 0.985) * 95.0;
  float fRing = exp(-(fD * fD)) * 0.35;

  float fineRinglets = 0.76 + 0.24 * sin(u * 135.0) * sin(u * 47.0 + 1.2);
  return clamp((cRing + bRing + aRing * enckeGap + fRing) * fineRinglets, 0.0, 1.0);
}

void main() {
  vec3 N = normalize(vWorldNormal);
  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 L = normalize(uWorldLightDir);
  vec3 localN = normalize(vLocalNormal);

  // 1. Gas-Giant Banded Zonal Jet Streams & Swirling Atmospheric Storms
  float lat = localN.y;
  float lon = atan(localN.z, localN.x) + uTime * 0.01;

  // Subtle zonal shear drift
  vec3 sampleP = vec3(cos(lon) * 2.1, lat * 6.5, sin(lon) * 2.1);
  float turb1 = skyFbm(sampleP + vec3(uTime * 0.008, 0.0, -uTime * 0.006));
  float turb2 = skyFbm(sampleP * 2.3 + vec3(turb1 * 1.4, lat * 2.0, -turb1 * 1.1));

  float warpedLat = lat + (turb1 - 0.5) * 0.14 + (turb2 - 0.5) * 0.055;
  float bandsA = sin(warpedLat * 24.0) * 0.5 + 0.5;
  float bandsB = sin(warpedLat * 54.0 + turb1 * 4.2) * 0.5 + 0.5;
  float eqD = warpedLat * 3.8;
  float equatorBelt = exp(-(eqD * eqD));

  // Subtle anticyclonic storm oval
  vec2 stormDelta = vec2((lon + 0.55) * 1.8, (lat + 0.24) * 5.2);
  float stormEye = exp(-dot(stormDelta, stormDelta) * 5.5) * (0.6 + 0.4 * turb2);

  // Refined Saturn/Dune atmospheric gas-giant palette (soft silky bands, not harsh zebra contrast)
  vec3 bandDark = mix(vec3(0.16, 0.18, 0.24), uSkyHorizon * 0.82, 0.48);
  vec3 bandMid = mix(vec3(0.45, 0.39, 0.33), uAccentGold * 0.72, 0.44);
  vec3 bandBright = mix(vec3(0.76, 0.68, 0.56), mix(uAccentGold, vec3(0.92, 0.87, 0.78), 0.55), 0.50);

  vec3 albedo = mix(bandDark, bandMid, smoothstep(0.12, 0.88, bandsA));
  albedo = mix(albedo, bandBright, smoothstep(0.42, 0.96, bandsB * 0.55 + equatorBelt * 0.48));
  albedo = mix(albedo, mix(uStarCoreMid, bandBright, 0.55), stormEye * 0.55);

  // 2. Dramatic Sculptural Crescent / Side-Quarter Illumination
  // Deep shadow terminator cuts crisply across the globe, carving a moody atmospheric night hemisphere!
  float ndotl = dot(N, L);
  float terminator = smoothstep(-0.08, 0.18, ndotl);
  float crescent = pow(clamp((ndotl + 0.04) / 1.04, 0.0001, 1.0), 1.48) * terminator;

  // 3. Analytical Ring Shadow Cast Onto the Planet's Cloud Tops (in planet-local space)
  // Ring plane is y = 0 in planet-local space, innerR = 56, outerR = 104
  float ringShadow = 1.0;
  vec3 localL = normalize(uLocalLightDir);
  if (abs(localL.y) > 0.001) {
    float tPlane = -vLocalPos.y / localL.y;
    if (tPlane > 0.0) {
      vec3 hit = vLocalPos + localL * tPlane;
      float hitR = length(hit.xz);
      if (hitR > 55.0 && hitR < 105.0) {
        float uRing = clamp((hitR - 56.0) / (104.0 - 56.0), 0.0, 1.0);
        float dRing = evaluateRingDensity(uRing);
        ringShadow = 1.0 - dRing * 0.82;
      }
    }
  }

  float power = clamp(uSolarPower, 0.0, 1.5);
  float lightBoost = 0.76 + 0.36 * power + 0.22 * clamp(uPulseWave, 0.0, 1.1);
  vec3 litColor = albedo * crescent * ringShadow * lightBoost;

  // 4. Delicate Atmospheric Limb Rayleigh Glow (brightest along sunlit crescent edge!)
  float ndotv = clamp(dot(N, V), 0.0, 1.0);
  float limb = pow(max(1.0 - ndotv, 0.0001), 3.6);
  float litRimMask = smoothstep(-0.18, 0.42, ndotl);
  // Subtle warm-amber/ice-blue atmospheric scatter right across the terminator twilight band
  float twD = (ndotl - 0.04) * 5.2;
  float twilightEdge = exp(-(twD * twD)) * 0.22;
  vec3 atmoTint = mix(uRimLight * 1.15, mix(uAccentGold, uStarCoreMid, 0.45), 0.30 + 0.35 * smoothstep(0.3, 1.2, power));
  vec3 limbGlow = atmoTint * (limb * litRimMask * (1.25 + 0.45 * power + 0.30 * clamp(uPulseWave, 0.0, 1.1)) + twilightEdge * 0.35);

  // 5. Deep Atmospheric Night-Side Shadow (veiled softly by foreground sky air — dramatic & dimensional!)
  vec3 skyBackdrop = mix(uSkyHorizon, uSkyZenith, 0.68);
  vec3 nightAmbient = skyBackdrop * 0.36 + uSkyZenith * 0.24;
  vec3 planetCol = mix(nightAmbient, litColor + nightAmbient * 0.35, smoothstep(-0.08, 0.35, ndotl)) + limbGlow;
  // Subtle upper-atmosphere aerial perspective
  planetCol = mix(planetCol, skyBackdrop, 0.14);

  gl_FragColor = vec4(max(planetCol, vec3(0.0)), 1.0);
}
`;

// ---------------------------------------------------------------------------
// 3. Multi-Band Planetary Rings Shader (with Real Analytical Planet-Sphere Shadow!)
// ---------------------------------------------------------------------------
const RINGS_VERT = /* glsl */ `
varying vec3 vLocalPos;
varying vec3 vWorldPos;

void main() {
  vLocalPos = position;
  vec4 worldPosition = modelMatrix * vec4(position, 1.0);
  vWorldPos = worldPosition.xyz;
  gl_Position = projectionMatrix * viewMatrix * worldPosition;
}
`;

const RINGS_FRAG = /* glsl */ `
uniform float uTime;
uniform float uSolarPower;
uniform float uPulseWave;
uniform vec3 uLocalLightDir;
uniform vec3 uSkyZenith;
uniform vec3 uSkyHorizon;
uniform vec3 uRimLight;
uniform vec3 uAccentGold;
uniform vec3 uStarCoreMid;

varying vec3 vLocalPos;
varying vec3 vWorldPos;

${GLSL_SKY_UTILS}

void main() {
  // Ring lies in local XZ plane (rotated from RingGeometry XY plane during geometry build)
  float r = length(vLocalPos.xz);
  float innerR = 56.0;
  float outerR = 104.0;
  float u = clamp((r - innerR) / (outerR - innerR), 0.0, 1.0);

  // Multi-band concentric Saturnian ring architecture
  float cRing = smoothstep(0.0, 0.07, u) * (1.0 - smoothstep(0.18, 0.23, u)) * 0.24;
  float bRing = smoothstep(0.19, 0.24, u) * (1.0 - smoothstep(0.54, 0.57, u)) * 0.94;
  // Crisp Cassini Division gap (u = 0.56..0.63)
  float aRing = smoothstep(0.625, 0.655, u) * (1.0 - smoothstep(0.93, 0.975, u)) * 0.72;
  // Encke Division inside outer A-ring
  float enckeD = (u - 0.855) * 75.0;
  float enckeGap = 1.0 - 0.88 * exp(-(enckeD * enckeD));
  float fD = (u - 0.985) * 95.0;
  float fRing = exp(-(fD * fD)) * 0.36;

  float baseDensity = cRing + bRing + aRing * enckeGap + fRing;

  // Fine concentric harmonic ringlets + subtle azimuthal dust-grain shimmer
  float angle = atan(vLocalPos.z, vLocalPos.x);
  float ringlets = 0.74 + 0.26 * (0.6 * sin(u * 150.0) + 0.4 * sin(u * 62.0 + 1.4));
  float dustShimmer = 0.88 + 0.22 * valueNoise3(vec3(cos(angle) * 14.0, u * 48.0, sin(angle) * 14.0 + uTime * 0.04));

  float alpha = clamp(baseDensity * ringlets * dustShimmer * 0.88, 0.0, 0.92);
  if (alpha < 0.008) discard;

  // -------------------------------------------------------------------------
  // TRUE ANALYTICAL PLANET-SPHERE SHADOW CAST CLEANLY ACROSS THE RINGS
  // Planet sphere is at local (0, 0, 0) with radius Rp = 44.0
  // -------------------------------------------------------------------------
  vec3 L = normalize(uLocalLightDir);
  float planetR = 44.0;
  float proj = dot(-vLocalPos, L);
  float planetShadow = 1.0;
  if (proj > 0.0) {
    float perpSq = dot(vLocalPos, vLocalPos) - proj * proj;
    float perpDist = sqrt(max(perpSq, 0.0));
    // Smooth optical penumbra edge across the planet's limb
    planetShadow = smoothstep(planetR - 1.15, planetR + 1.35, perpDist);
  }

  // Ring coloration: dusty ice, champagne gold, warm ochre bands
  vec3 innerTint = mix(uRimLight * 0.65, vec3(0.55, 0.58, 0.66), 0.5);
  vec3 bRingTint = mix(vec3(0.88, 0.79, 0.64), uAccentGold * 1.15, 0.48);
  vec3 aRingTint = mix(vec3(0.74, 0.69, 0.64), uAccentGold * 0.92, 0.38);

  vec3 ringCol = mix(innerTint, bRingTint, smoothstep(0.15, 0.32, u));
  ringCol = mix(ringCol, aRingTint, smoothstep(0.58, 0.70, u));
  ringCol *= (0.86 + 0.26 * sin(u * 95.0));

  float power = clamp(uSolarPower, 0.0, 1.6);
  float illumination = (0.72 + 0.48 * power + 0.38 * uPulseWave) * (0.06 + 0.94 * planetShadow);

  // Shadowed ring segment carries only faint sky-ambient scattering so the shadow reads razor-crisp!
  vec3 skyAmbient = mix(uSkyHorizon, uSkyZenith, 0.58) * 0.42;
  vec3 finalCol = mix(skyAmbient, ringCol * illumination, 0.14 + 0.86 * planetShadow);
  // Subtle warm forward scatter glint along star-facing ring arc
  float starSide = clamp(dot(normalize(vLocalPos.xz), normalize(L.xz + vec2(0.0001))), 0.0, 1.0);
  finalCol += mix(uAccentGold, uStarCoreMid, 0.45) * starSide * planetShadow * (0.12 + 0.18 * power);

  // Gentle upper-atmosphere veil for monumental distant scale
  finalCol = mix(finalCol, mix(uSkyHorizon, uSkyZenith, 0.55), 0.18);

  gl_FragColor = vec4(max(finalCol, vec3(0.0)), alpha * (0.38 + 0.62 * planetShadow));
}
`;

export class SkyDome {
  readonly group: THREE.Group;

  private readonly domeMesh: THREE.Mesh;
  private readonly domeMat: THREE.ShaderMaterial;

  private readonly planetGroup: THREE.Group;
  private readonly planetMesh: THREE.Mesh;
  private readonly planetMat: THREE.ShaderMaterial;

  private readonly ringsMesh: THREE.Mesh;
  private readonly ringsMat: THREE.ShaderMaterial;

  // Scratch vectors & colors
  private readonly planetPos = new THREE.Vector3(-165, 52, -265);
  private readonly worldLightDir = new THREE.Vector3();
  private readonly localLightDir = new THREE.Vector3();
  private readonly invPlanetQuat = new THREE.Quaternion();

  private readonly curZenith = new THREE.Color('#050812');
  private readonly curHorizon = new THREE.Color('#1D2940');
  private readonly curFog = new THREE.Color('#111827');
  private readonly curRim = new THREE.Color('#4B86C4');
  private readonly curCorona = new THREE.Color('#E46A24');
  private readonly curAccent = new THREE.Color('#D9A75B');
  private readonly curStarMid = new THREE.Color('#FF9B3D');
  private readonly tmpColor = new THREE.Color();

  private simTime = 0;
  private paletteInitialized = false;

  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'SkyDome';

    // 1. Atmospheric Sky Dome (radius = 520, BackSide)
    const domeGeo = new THREE.SphereGeometry(520, 64, 40);
    this.domeMat = new THREE.ShaderMaterial({
      vertexShader: SKYDOME_VERT,
      fragmentShader: SKYDOME_FRAG,
      uniforms: {
        uTime: { value: 0 },
        uSolarPower: { value: 0.78 },
        uPulseWave: { value: 0 },
        uSkyZenith: { value: this.curZenith.clone() },
        uSkyHorizon: { value: this.curHorizon.clone() },
        uFogColor: { value: this.curFog.clone() },
        uRimLight: { value: this.curRim.clone() },
        uStarCorona: { value: this.curCorona.clone() },
        uAccentGold: { value: this.curAccent.clone() },
      },
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: true,
    });
    this.domeMesh = new THREE.Mesh(domeGeo, this.domeMat);
    this.domeMesh.name = 'AtmosphericSkyDome';
    this.domeMesh.renderOrder = -10;
    this.group.add(this.domeMesh);

    // 2. Monumental Distant Ringed Gas Giant at (-165, 52, -265)
    this.planetGroup = new THREE.Group();
    this.planetGroup.name = 'RingedGasGiant';
    this.planetGroup.position.copy(this.planetPos);
    // Majestic tilted axial obliquity framing rings diagonally across upper-left horizon
    this.planetGroup.rotation.set(0.34, 0.22, -0.44);
    this.group.add(this.planetGroup);

    // Dramatic side-quarter crescent/gibbous lighting from the right/Sunforge side:
    // carves a deep atmospheric shadowed night hemisphere on the upper-left AND casts a razor-crisp
    // curved planet-sphere shadow visibly across the sweeping upper-left planetary rings!
    this.worldLightDir.set(0.92, -0.18, 0.34).normalize();
    this.invPlanetQuat.copy(this.planetGroup.quaternion).invert();
    this.localLightDir.copy(this.worldLightDir).applyQuaternion(this.invPlanetQuat).normalize();

    // Planet Sphere (radius = 44)
    const planetGeo = new THREE.SphereGeometry(44, 72, 48);
    this.planetMat = new THREE.ShaderMaterial({
      vertexShader: PLANET_VERT,
      fragmentShader: PLANET_FRAG,
      uniforms: {
        uTime: { value: 0 },
        uSolarPower: { value: 0.78 },
        uPulseWave: { value: 0 },
        uLocalLightDir: { value: this.localLightDir.clone() },
        uWorldLightDir: { value: this.worldLightDir.clone() },
        uSkyZenith: { value: this.curZenith.clone() },
        uSkyHorizon: { value: this.curHorizon.clone() },
        uRimLight: { value: this.curRim.clone() },
        uAccentGold: { value: this.curAccent.clone() },
        uStarCoreMid: { value: this.curStarMid.clone() },
      },
      depthWrite: true,
      depthTest: true,
    });
    this.planetMesh = new THREE.Mesh(planetGeo, this.planetMat);
    this.planetMesh.name = 'GasGiantBody';
    this.planetMesh.renderOrder = -8;
    this.planetGroup.add(this.planetMesh);

    // Multi-Band Planetary Rings (inner = 56, outer = 104, in local XZ equatorial plane)
    const ringsGeo = new THREE.RingGeometry(56, 104, 160, 8);
    ringsGeo.rotateX(-Math.PI * 0.5);
    this.ringsMat = new THREE.ShaderMaterial({
      vertexShader: RINGS_VERT,
      fragmentShader: RINGS_FRAG,
      uniforms: {
        uTime: { value: 0 },
        uSolarPower: { value: 0.78 },
        uPulseWave: { value: 0 },
        uLocalLightDir: { value: this.localLightDir.clone() },
        uSkyZenith: { value: this.curZenith.clone() },
        uSkyHorizon: { value: this.curHorizon.clone() },
        uRimLight: { value: this.curRim.clone() },
        uAccentGold: { value: this.curAccent.clone() },
        uStarCoreMid: { value: this.curStarMid.clone() },
      },
      transparent: true,
      depthWrite: false,
      depthTest: true,
      side: THREE.DoubleSide,
    });
    this.ringsMesh = new THREE.Mesh(ringsGeo, this.ringsMat);
    this.ringsMesh.name = 'GasGiantRings';
    this.ringsMesh.renderOrder = -7;
    this.planetGroup.add(this.ringsMesh);
  }

  private lerpColor(target: THREE.Color, hex: string, alpha: number): void {
    this.tmpColor.set(hex);
    target.lerp(this.tmpColor, alpha);
  }

  update(
    dt: number,
    elapsed: number,
    state: SimulationState,
    palette: AtmospherePalette
  ): void {
    const safeDt = Math.min(Math.max(dt, 0), 0.1);
    const timeScale = Math.max(state.timeScale, 0.0);
    this.simTime += safeDt * timeScale;
    const t = dt > 0 ? this.simTime : elapsed;

    const lerpRate = !this.paletteInitialized || safeDt === 0 ? 1.0 : Math.min(1.0, safeDt * 5.0);
    this.lerpColor(this.curZenith, palette.skyZenith, lerpRate);
    this.lerpColor(this.curHorizon, palette.skyHorizon, lerpRate);
    this.lerpColor(this.curFog, palette.fogColor, lerpRate);
    this.lerpColor(this.curRim, palette.rimLight, lerpRate);
    this.lerpColor(this.curCorona, palette.starCorona, lerpRate);
    this.lerpColor(this.curAccent, palette.accentGold, lerpRate);
    this.lerpColor(this.curStarMid, palette.starCoreMid, lerpRate);
    this.paletteInitialized = true;

    // Update SkyDome uniforms
    const dU = this.domeMat.uniforms;
    dU.uTime.value = t;
    dU.uSolarPower.value = state.solarPower;
    dU.uPulseWave.value = state.pulseWave;
    dU.uSkyZenith.value.copy(this.curZenith);
    dU.uSkyHorizon.value.copy(this.curHorizon);
    dU.uFogColor.value.copy(this.curFog);
    dU.uRimLight.value.copy(this.curRim);
    dU.uStarCorona.value.copy(this.curCorona);
    dU.uAccentGold.value.copy(this.curAccent);

    // Keep planetMesh rotation fixed so planet-local space stays locked to ring shadow math
    // (atmospheric storm bands drift continuously inside the fragment shader via uTime!)
    this.invPlanetQuat.copy(this.planetGroup.quaternion).invert();
    this.localLightDir.copy(this.worldLightDir).applyQuaternion(this.invPlanetQuat).normalize();

    // Update Planet uniforms
    const pU = this.planetMat.uniforms;
    pU.uTime.value = t;
    pU.uSolarPower.value = state.solarPower;
    pU.uPulseWave.value = state.pulseWave;
    pU.uLocalLightDir.value.copy(this.localLightDir);
    pU.uWorldLightDir.value.copy(this.worldLightDir);
    pU.uSkyZenith.value.copy(this.curZenith);
    pU.uSkyHorizon.value.copy(this.curHorizon);
    pU.uRimLight.value.copy(this.curRim);
    pU.uAccentGold.value.copy(this.curAccent);
    pU.uStarCoreMid.value.copy(this.curStarMid);

    // Update Rings uniforms
    const rU = this.ringsMat.uniforms;
    rU.uTime.value = t;
    rU.uSolarPower.value = state.solarPower;
    rU.uPulseWave.value = state.pulseWave;
    rU.uLocalLightDir.value.copy(this.localLightDir);
    rU.uSkyZenith.value.copy(this.curZenith);
    rU.uSkyHorizon.value.copy(this.curHorizon);
    rU.uRimLight.value.copy(this.curRim);
    rU.uAccentGold.value.copy(this.curAccent);
    rU.uStarCoreMid.value.copy(this.curStarMid);
  }

  dispose(): void {
    this.domeMesh.geometry.dispose();
    this.domeMat.dispose();
    this.planetMesh.geometry.dispose();
    this.planetMat.dispose();
    this.ringsMesh.geometry.dispose();
    this.ringsMat.dispose();
  }
}
