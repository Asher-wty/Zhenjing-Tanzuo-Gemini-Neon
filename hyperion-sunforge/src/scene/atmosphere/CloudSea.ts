import * as THREE from 'three';
import type { AtmospherePalette, SimulationState } from '../../types';

// ---------------------------------------------------------------------------
// 2D Simplex Noise + Domain-Warped Cloud Billow Field (WebGL2-safe)
// ---------------------------------------------------------------------------
const GLSL_CLOUD_NOISE = /* glsl */ `
vec3 mod289c3(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec2 mod289c2(vec2 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec3 permute3(vec3 x) { return mod289c3(((x * 34.0) + 1.0) * x); }

float snoise2(vec2 v) {
  const vec4 C = vec4(
    0.211324865405187,
    0.366025403784439,
    -0.577350269189626,
    0.024390243902439
  );
  vec2 i = floor(v + dot(v, C.yy));
  vec2 x0 = v - i + dot(i, C.xx);
  vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  vec4 x12 = x0.xyxy + C.xxzz;
  x12.xy -= i1;

  i = mod289c2(i);
  vec3 p = permute3(permute3(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));
  vec3 m = max(0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), 0.0);
  m = m * m;
  m = m * m;

  vec3 x = 2.0 * fract(p * C.www) - 1.0;
  vec3 h = abs(x) - 0.5;
  vec3 ox = floor(x + 0.5);
  vec3 a0 = x - ox;
  m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);

  vec3 g;
  g.x = a0.x * x0.x + h.x * x0.y;
  g.yz = a0.yz * x12.xz + h.yz * x12.yw;
  return 130.0 * dot(m, g);
}

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

vec2 hash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}

// Smooth Worley cellular billows (creates authentic rounded cauliflower cumulus domes!)
float billowWorley(vec2 p) {
  vec2 n = floor(p);
  vec2 f = fract(p);
  float minDist = 1.4;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 o = hash22(n + g);
      vec2 r = g + (0.15 + 0.70 * o) - f;
      float d = dot(r, r);
      minDist = min(minDist, d);
    }
  }
  // Inverted smooth dome profile: rounded puff peak = 1.0, valley crease = 0.0
  float puff = clamp(1.0 - sqrt(max(minDist, 0.0)), 0.0, 1.0);
  return puff * puff * (3.0 - 2.0 * puff);
}

float cloudFbm(vec2 p) {
  float value = 0.0;
  float amp = 0.50;
  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
  for (int i = 0; i < 6; i++) {
    value += amp * snoise2(p);
    p = rot * p * 2.06 + vec2(11.4, -7.8);
    amp *= 0.50;
  }
  return value;
}

// Multi-scale billowing cumulus cloud density & elevation field (macro banks + cauliflower domes + fine fluffy wisps)
vec2 cloudCumulusField(vec2 xz, float t) {
  vec2 wind = vec2(t * 1.45, t * 0.72);
  vec2 p = (xz + wind) * 0.019;

  // Multi-scale turbulent domain warp breaks up any straight/liquid wave linearity!
  vec2 warpLow = vec2(
    snoise2(p * 0.95 + vec2(t * 0.025, -t * 0.018)),
    snoise2(p * 0.95 + vec2(4.7 - t * 0.02, 2.3 + t * 0.024))
  );
  vec2 warpFine = vec2(
    snoise2(p * 2.85 + warpLow * 0.8 + vec2(-t * 0.04, t * 0.03)),
    snoise2(p * 2.85 + warpLow * 0.8 + vec2(9.1, -6.4 - t * 0.035))
  );

  vec2 wp = p + warpLow * 0.58 + warpFine * 0.16;

  // Macro billowing cumulus bank domes (Worley cauliflower cells at two scales)
  float macroDome = billowWorley(wp * 1.45);
  float midPuffs = billowWorley(wp * 3.35 + vec2(2.7, -4.1));
  float fineFluff = billowWorley(wp * 7.20 - vec2(t * 0.05, -t * 0.03));

  // Fine feathery turbulent cloud edges (6-octave FBM)
  float fbmDetail = cloudFbm(wp * 1.75) * 0.5 + 0.5;
  float wispyMicro = snoise2(wp * 11.5 + warpFine * 1.1) * 0.5 + 0.5;

  // Combine into rounded fluffy cumulus puffs carved by soft atmospheric valleys
  float domeShape = macroDome * 0.44 + midPuffs * 0.30 + fineFluff * 0.14 + fbmDetail * 0.12;
  // Fluffy edge erosion makes silhouettes feathery instead of smooth liquid ridges
  float density = smoothstep(0.14, 0.88, domeShape + (fbmDetail - 0.5) * 0.34 + (wispyMicro - 0.5) * 0.14);
  float puffDetail = clamp(midPuffs * 0.55 + fineFluff * 0.30 + wispyMicro * 0.15, 0.0, 1.0);
  return vec2(density, puffDetail);
}
`;

// ---------------------------------------------------------------------------
// 1. Primary Sculpted Cloud Deck Shaders (y = -28, radius = 460)
// ---------------------------------------------------------------------------
const PRIMARY_CLOUD_VERT = /* glsl */ `
uniform float uTime;
uniform float uPulseWave;
uniform float uWaveRadius;
uniform float uMaxRadius;

varying vec3 vWorldPos;
varying vec2 vWorldXZ;
varying float vRadialDist;
varying float vVertexHeight;
varying float vWaveCrest;

${GLSL_CLOUD_NOISE}

void main() {
  vec3 pos = position;
  vec4 baseWorld = modelMatrix * vec4(pos, 1.0);
  vec2 xz = baseWorld.xz;
  float r = length(xz);
  float normR = clamp(r / uMaxRadius, 0.0, 1.0);

  // Taper geometric height gently toward the far horizon so horizon merges seamlessly
  float horizonFlatten = 1.0 - smoothstep(0.45, 0.95, normR);

  // Rolling billowing cumulus cloud bank macro-relief (cellular puffs, not smooth sine waves)
  vec2 drift = vec2(uTime * 1.45, uTime * 0.72);
  vec2 cloudCoord = (xz + drift) * 0.019;
  float domeA = billowWorley(cloudCoord * 1.45);
  float domeB = snoise2(cloudCoord * 2.1 + vec2(3.4, -2.1)) * 0.5 + 0.5;
  float ridge = (domeA * 0.68 + domeB * 0.32) - 0.45;
  float dispY = ridge * 4.8 * horizonFlatten;

  // Radial Ignition Shockwave Ripple blasting outward across the cloud sea
  float waveWidth = 14.0 + uWaveRadius * 0.14;
  float waveDist = r - uWaveRadius;
  float waveEnvelope = exp(-(waveDist * waveDist) / (waveWidth * waveWidth));
  float waveOsc = cos(waveDist * 0.24) * 0.5 + 0.5;
  float waveStrength = clamp(uPulseWave, 0.0, 1.4) * smoothstep(0.95, 0.15, normR);
  float waveCrest = waveEnvelope * waveStrength * (0.65 + 0.35 * waveOsc);
  dispY += waveCrest * 5.2;

  pos.y += dispY;
  vec4 worldPosition = modelMatrix * vec4(pos, 1.0);

  vWorldPos = worldPosition.xyz;
  vWorldXZ = worldPosition.xz;
  vRadialDist = r;
  vVertexHeight = ridge;
  vWaveCrest = waveCrest;

  gl_Position = projectionMatrix * viewMatrix * worldPosition;
}
`;

const PRIMARY_CLOUD_FRAG = /* glsl */ `
uniform float uTime;
uniform float uSolarPower;
uniform float uCloudStorm;
uniform float uPulseWave;
uniform float uWaveRadius;
uniform float uImplosion;
uniform float uMaxRadius;

uniform vec3 uCloudShadow;
uniform vec3 uCloudLit;
uniform vec3 uStarCoreHot;
uniform vec3 uStarCoreMid;
uniform vec3 uStarCorona;
uniform vec3 uRimLight;
uniform vec3 uFogColor;
uniform vec3 uSkyHorizon;

varying vec3 vWorldPos;
varying vec2 vWorldXZ;
varying float vRadialDist;
varying float vVertexHeight;
varying float vWaveCrest;

${GLSL_CLOUD_NOISE}

// Sporadic organic sheet-lightning pulsing beneath dense cloud banks
float stormLightningCell(vec2 xz, float time, float cellSize, float seedOffset) {
  vec2 cell = floor(xz / cellSize);
  vec2 local = fract(xz / cellSize) - 0.5;
  float h = hash21(cell + vec2(seedOffset, seedOffset * 1.7));

  // Only ~32% of cells host active storm pockets
  if (h < 0.68) return 0.0;

  // Offset flash epicenter organically within cell
  vec2 center = vec2(hash21(cell + 13.1) - 0.5, hash21(cell + 29.7) - 0.5) * 0.45;
  float dist = length(local - center);
  float radial = exp(-dist * dist * 13.5);

  // Double-strike asynchronous lightning pulse cadence
  float period = 3.2 + h * 5.4;
  float phase = fract((time + h * 41.7) / period);
  float s1d = (phase - 0.06) * 48.0;
  float s2d = (phase - 0.115) * 34.0;
  float strike1 = exp(-(s1d * s1d));
  float strike2 = exp(-(s2d * s2d)) * 0.72;
  float flicker = 0.75 + 0.25 * sin(time * 75.0 + h * 19.0);

  return radial * (strike1 + strike2) * flicker;
}

void main() {
  float normR = clamp(vRadialDist / uMaxRadius, 0.0, 1.0);

  // High-detail puffy cumulus billow field + velvety analytical normals (NO glossy ocean-wave ripples!)
  float eps = mix(0.95, 3.2, normR);
  vec2 cC = cloudCumulusField(vWorldXZ, uTime);
  vec2 cX = cloudCumulusField(vWorldXZ + vec2(eps, 0.0), uTime);
  vec2 cZ = cloudCumulusField(vWorldXZ + vec2(0.0, eps), uTime);

  float hC = cC.x * 0.68 + cC.y * 0.32;
  float hX = cX.x * 0.68 + cX.y * 0.32;
  float hZ = cZ.x * 0.68 + cZ.y * 0.32;

  // Balanced gentle bump scale + fine puffy cumulus relief = soft tactile volumetric cloud domes
  float bumpScale = mix(2.75, 1.15, smoothstep(0.18, 0.85, normR));
  vec3 N = normalize(vec3((hC - hX) * bumpScale / eps, 1.0, (hC - hZ) * bumpScale / eps));
  vec3 V = normalize(cameraPosition - vWorldPos);

  float cloudTop = clamp(cC.x * 0.82 + cC.y * 0.24 + vVertexHeight * 0.16, 0.0, 1.0);
  float puffCrest = smoothstep(0.28, 0.92, cC.y);
  float creviceAO = smoothstep(0.08, 0.76, cloudTop);

  // -------------------------------------------------------------------------
  // 1. Velvety Multi-Scatter Powder Lighting from Captive Star at (0, 0, 0)
  // -------------------------------------------------------------------------
  vec3 toStar = vec3(0.0, 4.0, 0.0) - vWorldPos;
  float distStar = length(toStar);
  vec3 L = toStar / max(distStar, 0.001);

  // Soft powdery wrap diffuse + Beer-Powder edge silver-lining (zero glossy liquid specular!)
  float ndotl = dot(N, L);
  float wrapDiff = clamp((ndotl + 0.68) / 1.68, 0.0, 1.0);
  float velvetyDiffuse = pow(max(wrapDiff, 0.0001), 0.82);
  // Powder effect: fluffy cumulus shoulders glow softly brighter than slick flats
  float powderScatter = (1.0 - exp(-cloudTop * 2.8)) * (0.45 + 0.55 * puffCrest);
  float forwardScatter = pow(clamp(dot(V, -L), 0.0001, 1.0), 2.4) * 0.35 + 0.65;

  // Radial attenuation from the cauldron beneath the Sunforge outward
  float cauldronAtten = 1.0 / (1.0 + pow(max(vRadialDist / 60.0, 0.0001), 1.72));
  float wideGlowAtten = 1.0 / (1.0 + pow(max(vRadialDist / 142.0, 0.0001), 1.42));

  // Subtle architectural shadow directly beneath the solid sanctuary dais (r < 16)
  float daisShadow = mix(0.46, 1.0, smoothstep(8.0, 21.0, vRadialDist));

  float power = clamp(uSolarPower, 0.0, 1.5);
  // Softly compressed star energy keeps the cloud cauldron rich molten gold without clipping to white
  float rawEnergy = (0.14 + 0.86 * power + 0.55 * clamp(uPulseWave, 0.0, 1.1)) * (1.0 - 0.45 * uImplosion);
  float starEnergy = rawEnergy / (1.0 + rawEnergy * 0.28);

  // Cloud lit hue transitions smoothly from cool moody twilight -> rich molten amber-gold cauldron
  vec3 starLightCol = mix(uCloudLit, uStarCoreMid, smoothstep(0.28, 1.05, power) * cauldronAtten * 0.82);
  starLightCol = mix(starLightCol, uStarCoreHot * 0.92, smoothstep(0.85, 1.4, power) * cauldronAtten * puffCrest * 0.35);

  // Velvety atmospheric cloud deck shading: deep moody valleys + soft skylight-dusted cumulus crowns
  vec3 deepValley = uCloudShadow * 0.68;
  vec3 skyDustedTop = mix(uCloudShadow * 1.18, uRimLight * 0.32 + uSkyHorizon * 0.46, 0.52 + 0.32 * puffCrest);
  vec3 baseCloud = mix(deepValley, skyDustedTop, creviceAO);

  // Add velvety direct star illumination + internal warm cloud subsurface glow
  vec3 directStar = starLightCol * velvetyDiffuse * (0.38 + 0.62 * powderScatter) * (0.36 + 0.64 * creviceAO) * cauldronAtten * starEnergy * daisShadow * 0.95;
  vec3 cauldronSSS = mix(uStarCorona, uStarCoreMid, 0.45) * forwardScatter * wideGlowAtten * (0.24 + 0.76 * cloudTop) * starEnergy * 0.48;

  vec3 color = baseCloud + directStar + cauldronSSS;

  // -------------------------------------------------------------------------
  // 2. Dynamic Sub-Cloud Storm Lightning (pulsing through dense cloud valleys)
  // -------------------------------------------------------------------------
  float stormScale = clamp(uCloudStorm, 0.0, 1.5);
  if (stormScale > 0.01) {
    float flashA = stormLightningCell(vWorldXZ, uTime, 72.0, 1.0);
    float flashB = stormLightningCell(vWorldXZ + vec2(34.0, -21.0), uTime * 1.13, 108.0, 7.3);
    float flash = (flashA + flashB * 0.85) * stormScale;
    float subCloudMask = (1.0 - 0.58 * creviceAO) * smoothstep(0.92, 0.12, normR);
    vec3 boltColor = mix(uRimLight * 1.45, vec3(0.86, 0.93, 1.0) * 1.95, clamp(flash, 0.0, 1.0));
    color += boltColor * flash * subCloudMask * 1.35;
  }

  // -------------------------------------------------------------------------
  // 3. Radial Ignition Shockwave Ring Illumination
  // -------------------------------------------------------------------------
  if (uPulseWave > 0.005) {
    float ringWidth = 11.5 + uWaveRadius * 0.12;
    float dRing = abs(vRadialDist - uWaveRadius);
    float ringGlow = exp(-(dRing * dRing) / (ringWidth * ringWidth));
    float turbulentMist = 0.48 + 0.62 * clamp(puffCrest + 0.25 * snoise2(vWorldXZ * 0.06 - uTime * 0.8), 0.0, 1.0);
    vec3 waveCol = mix(uStarCorona, uStarCoreMid * 1.35, ringGlow * 0.72);
    color += waveCol * (ringGlow * 0.62 + vWaveCrest * 0.65) * turbulentMist * clamp(uPulseWave, 0.0, 1.1) * smoothstep(0.95, 0.15, normR);
  }

  // -------------------------------------------------------------------------
  // 4. Seamless Atmospheric Perspective & Horizon Fog Blend (ZERO mesh edge / rim!)
  // -------------------------------------------------------------------------
  float camDist = length(cameraPosition - vWorldPos);
  float expFog = 1.0 - exp(-pow(max(camDist * 0.0046, 0.0001), 1.55));
  float radialHorizon = smoothstep(0.32, 0.85, normR);
  float fogMix = clamp(max(expFog, radialHorizon), 0.0, 1.0);

  // Taper outer perimeter color smoothly into exact lower-sky uFogColor so zero bright rim appears
  float rimCalm = 1.0 - smoothstep(0.58, 0.92, normR);
  vec3 horizonFogColor = mix(uFogColor, uSkyHorizon, 0.24 * radialHorizon * rimCalm);
  color = mix(color, horizonFogColor, fogMix);

  // Soft wide outer perimeter alpha feathering + subtle translucent deep valleys for abyssal parallax
  float outerAlpha = 1.0 - smoothstep(0.76, 0.99, normR);
  float valleyTranslucency = mix(0.84, 1.0, smoothstep(0.06, 0.34, cloudTop));
  float alpha = outerAlpha * mix(valleyTranslucency, 1.0, fogMix);

  gl_FragColor = vec4(max(color, vec3(0.0)), clamp(alpha, 0.0, 1.0));
}
`;

// ---------------------------------------------------------------------------
// 2. Upper Wispy Mist Veil Layer (y = -21.5, softens architecture -> clouds)
// ---------------------------------------------------------------------------
const MIST_VEIL_VERT = /* glsl */ `
uniform float uTime;
uniform float uPulseWave;
uniform float uWaveRadius;

varying vec3 vWorldPos;
varying vec2 vWorldXZ;
varying float vRadialNorm;

${GLSL_CLOUD_NOISE}

void main() {
  vec3 pos = position;
  vec4 baseWorld = modelMatrix * vec4(pos, 1.0);
  float r = length(baseWorld.xz);
  vRadialNorm = clamp(r / 185.0, 0.0, 1.0);

  // Gentle vertical undulation of drifting cirrus ribbons
  float wave = snoise2((baseWorld.xz + vec2(uTime * 2.2, -uTime * 1.1)) * 0.022);
  pos.y += wave * 1.65 * (1.0 - vRadialNorm);

  // Slight lift from Ignition shockwave
  float dRing = r - uWaveRadius;
  float lift = exp(-(dRing * dRing) / 220.0) * uPulseWave * 2.8;
  pos.y += lift;

  vec4 worldPosition = modelMatrix * vec4(pos, 1.0);
  vWorldPos = worldPosition.xyz;
  vWorldXZ = worldPosition.xz;
  gl_Position = projectionMatrix * viewMatrix * worldPosition;
}
`;

const MIST_VEIL_FRAG = /* glsl */ `
uniform float uTime;
uniform float uSolarPower;
uniform float uPulseWave;
uniform float uWaveRadius;
uniform vec3 uCloudLit;
uniform vec3 uStarCoreMid;
uniform vec3 uStarCoreHot;
uniform vec3 uRimLight;
uniform vec3 uFogColor;

varying vec3 vWorldPos;
varying vec2 vWorldXZ;
varying float vRadialNorm;

${GLSL_CLOUD_NOISE}

void main() {
  vec2 driftA = vec2(uTime * 2.8, uTime * 1.15);
  vec2 driftB = vec2(-uTime * 1.4, uTime * 1.9);

  // Soft powdery wispy cumulus tendrils drifting past lower pylon
  vec2 p = (vWorldXZ + driftA) * 0.024;
  vec2 warp = vec2(snoise2(p * 0.7), snoise2(p * 0.7 + vec2(6.2, -3.4)));
  float puff = billowWorley(p * 1.85 + warp * 0.65);
  float n1 = snoise2(p * 1.65 + warp * 0.85) * 0.5 + 0.5;
  float n2 = snoise2((vWorldXZ + driftB) * 0.048 + warp * 0.6) * 0.5 + 0.5;

  float wisps = smoothstep(0.36, 0.86, puff * 0.52 + n1 * 0.32 + n2 * 0.16);

  // Soft outer fade + gentle hollow fade right around camera so camera never clips a sharp quad
  float outerBase = 1.0 - smoothstep(0.28, 0.98, vRadialNorm);
  float outerFade = pow(max(outerBase, 0.0001), 1.6) * step(0.001, outerBase);
  float camFade = smoothstep(4.5, 16.0, length(cameraPosition - vWorldPos));
  float alpha = wisps * outerFade * camFade * 0.36;

  if (alpha < 0.004) discard;

  float r = length(vWorldXZ);
  float starAtten = 1.0 / (1.0 + pow(max(r / 48.0, 0.0001), 1.65));
  float power = clamp(uSolarPower, 0.0, 1.6);

  vec3 mistBase = mix(uFogColor * 1.15, uRimLight * 0.52, 0.45);
  vec3 sunlitMist = mix(uCloudLit, uStarCoreMid, 0.5) * (0.28 + 1.05 * power) * starAtten;

  // Shockwave flash through mist veil
  float dRing = abs(r - uWaveRadius);
  float ringFlash = exp(-(dRing * dRing) / 180.0) * uPulseWave;
  vec3 waveGlow = mix(uStarCoreMid, uStarCoreHot, 0.65) * ringFlash * 1.4;

  vec3 color = mistBase + sunlitMist + waveGlow;
  gl_FragColor = vec4(max(color, vec3(0.0)), clamp(alpha + ringFlash * 0.25 * outerFade, 0.0, 0.72));
}
`;

// ---------------------------------------------------------------------------
// 3. Deep Under-Deck Abyssal Cloud Layer (y = -42, rich Act I parallax depth)
// ---------------------------------------------------------------------------
const ABYSSAL_CLOUD_VERT = /* glsl */ `
varying vec3 vWorldPos;
varying vec2 vWorldXZ;
varying float vRadialNorm;

void main() {
  vec4 worldPosition = modelMatrix * vec4(position, 1.0);
  vWorldPos = worldPosition.xyz;
  vWorldXZ = worldPosition.xz;
  vRadialNorm = clamp(length(worldPosition.xz) / 460.0, 0.0, 1.0);
  gl_Position = projectionMatrix * viewMatrix * worldPosition;
}
`;

const ABYSSAL_CLOUD_FRAG = /* glsl */ `
uniform float uTime;
uniform float uSolarPower;
uniform float uCloudStorm;
uniform vec3 uCloudShadow;
uniform vec3 uStarCorona;
uniform vec3 uRimLight;
uniform vec3 uFogColor;

varying vec3 vWorldPos;
varying vec2 vWorldXZ;
varying float vRadialNorm;

${GLSL_CLOUD_NOISE}

void main() {
  vec2 p = (vWorldXZ + vec2(uTime * 0.85, uTime * 0.42)) * 0.011;
  float n = snoise2(p) * 0.6 + snoise2(p * 2.1 + vec2(2.3, -4.1)) * 0.4;
  float density = clamp(0.5 + 0.5 * n, 0.0, 1.0);

  float r = length(vWorldXZ);
  float coreScatter = 1.0 / (1.0 + pow(max(r / 75.0, 0.0001), 1.8));
  float stormGlow = (0.5 + 0.5 * sin(uTime * 2.4 + n * 6.0)) * clamp(uCloudStorm, 0.0, 1.5) * 0.15;

  vec3 abyss = mix(uCloudShadow * 0.45, uCloudShadow * 0.92, density);
  abyss += uStarCorona * coreScatter * (0.12 + 0.48 * clamp(uSolarPower, 0.0, 1.5));
  abyss += uRimLight * stormGlow * (1.0 - vRadialNorm);

  float fogMix = smoothstep(0.30, 0.84, vRadialNorm);
  vec3 color = mix(abyss, uFogColor, fogMix);
  float alpha = 1.0 - smoothstep(0.76, 0.99, vRadialNorm);

  gl_FragColor = vec4(max(color, vec3(0.0)), alpha);
}
`;

/**
 * Generates a high-density radial polar disc in the XZ plane with non-linear radial distribution:
 * dense vertex resolution near the Sunforge cauldron (r = 0..150), tapering smoothly to outerRadius.
 */
function createRadialDiscGeometry(
  outerRadius: number,
  radialSegments: number,
  ringSegments: number,
  radialPower = 1.85
): THREE.BufferGeometry {
  const vertices: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  // Center vertex (index 0)
  vertices.push(0, 0, 0);
  uvs.push(0.5, 0.5);

  for (let rIdx = 1; rIdx <= ringSegments; rIdx++) {
    const t = rIdx / ringSegments;
    const radius = outerRadius * Math.pow(t, radialPower);

    for (let aIdx = 0; aIdx < radialSegments; aIdx++) {
      const theta = (aIdx / radialSegments) * Math.PI * 2.0;
      const x = Math.cos(theta) * radius;
      const z = Math.sin(theta) * radius;
      vertices.push(x, 0, z);
      uvs.push(0.5 + (x / (outerRadius * 2.0)), 0.5 + (z / (outerRadius * 2.0)));
    }
  }

  // Center fan triangles (CCW looking from +Y -> normal points +Y)
  for (let aIdx = 0; aIdx < radialSegments; aIdx++) {
    const nextA = (aIdx + 1) % radialSegments;
    indices.push(0, 1 + nextA, 1 + aIdx);
  }

  // Concentric quad rings
  for (let rIdx = 1; rIdx < ringSegments; rIdx++) {
    const innerStart = 1 + (rIdx - 1) * radialSegments;
    const outerStart = 1 + rIdx * radialSegments;
    for (let aIdx = 0; aIdx < radialSegments; aIdx++) {
      const nextA = (aIdx + 1) % radialSegments;
      const i0 = innerStart + aIdx;
      const i1 = innerStart + nextA;
      const o0 = outerStart + aIdx;
      const o1 = outerStart + nextA;
      indices.push(i0, i1, o1);
      indices.push(i0, o1, o0);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export class CloudSea {
  readonly group: THREE.Group;

  private readonly primaryMesh: THREE.Mesh;
  private readonly primaryMat: THREE.ShaderMaterial;

  private readonly mistMesh: THREE.Mesh;
  private readonly mistMat: THREE.ShaderMaterial;

  private readonly abyssalMesh: THREE.Mesh;
  private readonly abyssalMat: THREE.ShaderMaterial;

  // Scratch colors for smooth palette blending
  private readonly curCloudShadow = new THREE.Color('#0C1220');
  private readonly curCloudLit = new THREE.Color('#E5A254');
  private readonly curStarHot = new THREE.Color('#FFF7E4');
  private readonly curStarMid = new THREE.Color('#FF9B3D');
  private readonly curStarCorona = new THREE.Color('#E46A24');
  private readonly curRim = new THREE.Color('#4B86C4');
  private readonly curFog = new THREE.Color('#111827');
  private readonly curSkyHorizon = new THREE.Color('#1D2940');

  private readonly tmpColor = new THREE.Color();
  private simTime = 0;
  private paletteInitialized = false;

  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'CloudSea';

    const maxRadius = 460;

    // 1. Primary Sculpted Volumetric Cloud Deck (y = -28)
    const primaryGeo = createRadialDiscGeometry(maxRadius, 144, 108, 1.85);
    this.primaryMat = new THREE.ShaderMaterial({
      vertexShader: PRIMARY_CLOUD_VERT,
      fragmentShader: PRIMARY_CLOUD_FRAG,
      uniforms: {
        uTime: { value: 0 },
        uSolarPower: { value: 0.78 },
        uCloudStorm: { value: 0.55 },
        uPulseWave: { value: 0 },
        uWaveRadius: { value: 0 },
        uImplosion: { value: 0 },
        uMaxRadius: { value: maxRadius },
        uCloudShadow: { value: this.curCloudShadow.clone() },
        uCloudLit: { value: this.curCloudLit.clone() },
        uStarCoreHot: { value: this.curStarHot.clone() },
        uStarCoreMid: { value: this.curStarMid.clone() },
        uStarCorona: { value: this.curStarCorona.clone() },
        uRimLight: { value: this.curRim.clone() },
        uFogColor: { value: this.curFog.clone() },
        uSkyHorizon: { value: this.curSkyHorizon.clone() },
      },
      transparent: true,
      depthWrite: true,
      depthTest: true,
    });
    this.primaryMesh = new THREE.Mesh(primaryGeo, this.primaryMat);
    this.primaryMesh.name = 'PrimaryCloudDeck';
    this.primaryMesh.position.y = -28.0;
    this.primaryMesh.renderOrder = -2;
    this.group.add(this.primaryMesh);

    // 2. Upper Wispy Mist Veil Layer (y = -21.5, radius = 185)
    const mistGeo = createRadialDiscGeometry(185, 88, 42, 1.45);
    this.mistMat = new THREE.ShaderMaterial({
      vertexShader: MIST_VEIL_VERT,
      fragmentShader: MIST_VEIL_FRAG,
      uniforms: {
        uTime: { value: 0 },
        uSolarPower: { value: 0.78 },
        uPulseWave: { value: 0 },
        uWaveRadius: { value: 0 },
        uCloudLit: { value: this.curCloudLit.clone() },
        uStarCoreMid: { value: this.curStarMid.clone() },
        uStarCoreHot: { value: this.curStarHot.clone() },
        uRimLight: { value: this.curRim.clone() },
        uFogColor: { value: this.curFog.clone() },
      },
      transparent: true,
      depthWrite: false,
      depthTest: true,
      side: THREE.DoubleSide,
    });
    this.mistMesh = new THREE.Mesh(mistGeo, this.mistMat);
    this.mistMesh.name = 'UpperMistVeil';
    this.mistMesh.position.y = -21.5;
    this.mistMesh.renderOrder = 2;
    this.group.add(this.mistMesh);

    // 3. Deep Under-Deck Abyssal Cloud Layer (y = -42, radius = 460)
    const abyssalGeo = createRadialDiscGeometry(maxRadius, 72, 32, 1.75);
    this.abyssalMat = new THREE.ShaderMaterial({
      vertexShader: ABYSSAL_CLOUD_VERT,
      fragmentShader: ABYSSAL_CLOUD_FRAG,
      uniforms: {
        uTime: { value: 0 },
        uSolarPower: { value: 0.78 },
        uCloudStorm: { value: 0.55 },
        uCloudShadow: { value: this.curCloudShadow.clone() },
        uStarCorona: { value: this.curStarCorona.clone() },
        uRimLight: { value: this.curRim.clone() },
        uFogColor: { value: this.curFog.clone() },
      },
      transparent: true,
      depthWrite: true,
      depthTest: true,
    });
    this.abyssalMesh = new THREE.Mesh(abyssalGeo, this.abyssalMat);
    this.abyssalMesh.name = 'AbyssalCloudLayer';
    this.abyssalMesh.position.y = -42.0;
    this.abyssalMesh.renderOrder = -4;
    this.group.add(this.abyssalMesh);
  }

  private lerpColor(target: THREE.Color, hex: string, alpha: number): void {
    this.tmpColor.set(hex);
    target.lerp(this.tmpColor, alpha);
  }

  update(
    dt: number,
    elapsed: number,
    state: SimulationState,
    palette: AtmospherePalette,
    _camera: THREE.Camera
  ): void {
    const safeDt = Math.min(Math.max(dt, 0), 0.1);
    const timeScale = Math.max(state.timeScale, 0.0);
    this.simTime += safeDt * timeScale;
    const t = dt > 0 ? this.simTime : elapsed;

    const lerpRate = !this.paletteInitialized || safeDt === 0 ? 1.0 : Math.min(1.0, safeDt * 5.0);
    this.lerpColor(this.curCloudShadow, palette.cloudShadow, lerpRate);
    this.lerpColor(this.curCloudLit, palette.cloudLit, lerpRate);
    this.lerpColor(this.curStarHot, palette.starCoreHot, lerpRate);
    this.lerpColor(this.curStarMid, palette.starCoreMid, lerpRate);
    this.lerpColor(this.curStarCorona, palette.starCorona, lerpRate);
    this.lerpColor(this.curRim, palette.rimLight, lerpRate);
    this.lerpColor(this.curFog, palette.fogColor, lerpRate);
    this.lerpColor(this.curSkyHorizon, palette.skyHorizon, lerpRate);
    this.paletteInitialized = true;

    // Deterministic expanding shockwave radius derived smoothly from pulseWave (1.0 -> 0.0)
    // Guarantees exact visual framing on both live animation and seekToTime() captures!
    const pulse = Math.max(0, state.pulseWave);
    const waveProgress = pulse > 0.002 ? Math.min(1.0, Math.max(0.0, 1.0 - pulse)) : 0.0;
    const waveRadius = 10.0 + Math.pow(waveProgress, 0.82) * 235.0;

    // Update Primary Cloud Deck
    const pU = this.primaryMat.uniforms;
    pU.uTime.value = t;
    pU.uSolarPower.value = state.solarPower;
    pU.uCloudStorm.value = state.cloudStorm;
    pU.uPulseWave.value = pulse;
    pU.uWaveRadius.value = waveRadius;
    pU.uImplosion.value = state.implosion;
    pU.uCloudShadow.value.copy(this.curCloudShadow);
    pU.uCloudLit.value.copy(this.curCloudLit);
    pU.uStarCoreHot.value.copy(this.curStarHot);
    pU.uStarCoreMid.value.copy(this.curStarMid);
    pU.uStarCorona.value.copy(this.curStarCorona);
    pU.uRimLight.value.copy(this.curRim);
    pU.uFogColor.value.copy(this.curFog);
    pU.uSkyHorizon.value.copy(this.curSkyHorizon);

    // Update Upper Mist Veil
    const mU = this.mistMat.uniforms;
    mU.uTime.value = t;
    mU.uSolarPower.value = state.solarPower;
    mU.uPulseWave.value = pulse;
    mU.uWaveRadius.value = waveRadius;
    mU.uCloudLit.value.copy(this.curCloudLit);
    mU.uStarCoreMid.value.copy(this.curStarMid);
    mU.uStarCoreHot.value.copy(this.curStarHot);
    mU.uRimLight.value.copy(this.curRim);
    mU.uFogColor.value.copy(this.curFog);

    // Update Abyssal Cloud Layer
    const aU = this.abyssalMat.uniforms;
    aU.uTime.value = t;
    aU.uSolarPower.value = state.solarPower;
    aU.uCloudStorm.value = state.cloudStorm;
    aU.uCloudShadow.value.copy(this.curCloudShadow);
    aU.uStarCorona.value.copy(this.curStarCorona);
    aU.uRimLight.value.copy(this.curRim);
    aU.uFogColor.value.copy(this.curFog);
  }

  dispose(): void {
    this.primaryMesh.geometry.dispose();
    this.primaryMat.dispose();
    this.mistMesh.geometry.dispose();
    this.mistMat.dispose();
    this.abyssalMesh.geometry.dispose();
    this.abyssalMat.dispose();
  }
}
