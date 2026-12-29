import * as THREE from 'three';
import type { CityModuleHandle, Season, UpdateState } from '../core/types';
import { LAKES, getTerrainHeight } from '../core/worldConfig';

export interface WaterHandle extends CityModuleHandle {
  waterMesh: THREE.Mesh;
}

const DEPTH_MAP_SIZE = 768;
const DEPTH_MIN_X = -1500;
const DEPTH_MAX_X = 1780;
const DEPTH_MIN_Z = -1320;
const DEPTH_MAX_Z = 1520;

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

/**
 * Bakes a 768x768 RGBA DataTexture across all Beijing water bodies:
 *   R = normalized water depth derived from getTerrainHeight (crisp around shores,
 *       Forbidden City moats, Beihai Qionghua Island & Kunming Nanhu Island!)
 *   G = urban modern skyline reflection factor (cyan+gold near CBD/Olympic/Canal vs
 *       warm imperial lantern gold near Forbidden City/Beihai/Shichahai/Kunming)
 */
function buildWaterDepthMap(): THREE.DataTexture {
  const data = new Uint8Array(DEPTH_MAP_SIZE * DEPTH_MAP_SIZE * 4);
  const spanX = DEPTH_MAX_X - DEPTH_MIN_X;
  const spanZ = DEPTH_MAX_Z - DEPTH_MIN_Z;

  let ptr = 0;
  for (let iy = 0; iy < DEPTH_MAP_SIZE; iy++) {
    const v = (iy + 0.5) / DEPTH_MAP_SIZE;
    const z = DEPTH_MIN_Z + v * spanZ;
    for (let ix = 0; ix < DEPTH_MAP_SIZE; ix++) {
      const u = (ix + 0.5) / DEPTH_MAP_SIZE;
      const x = DEPTH_MIN_X + u * spanX;

      const h = getTerrainHeight(x, z);
      const normDepth = clamp((-0.22 - h) / 2.55, 0, 1);

      // Modern cyan-accent reflection zones: Chaoyang Park, Olympic Lake, Tongzhou Canal, Yuyuantan/CCTV
      const chaoyang = Math.exp(-((x - 660) * (x - 660) + (z + 360) * (z + 360)) / (2 * 240 * 240));
      const olympic = Math.exp(-((x * x) + (z + 1090) * (z + 1090)) / (2 * 240 * 240));
      const tongzhou = Math.exp(-((x - 1570) * (x - 1570) + (z - 120) * (z - 120)) / (2 * 380 * 380));
      const yuyuantan = Math.exp(-((x + 480) * (x + 480) + (z + 85) * (z + 85)) / (2 * 180 * 180));
      const modernMask = clamp(Math.max(chaoyang, olympic, tongzhou, yuyuantan * 0.7), 0, 1);

      data[ptr++] = Math.round(normDepth * 255);
      data[ptr++] = Math.round(modernMask * 255);
      data[ptr++] = 0;
      data[ptr++] = 255;
    }
  }

  const tex = new THREE.DataTexture(data, DEPTH_MAP_SIZE, DEPTH_MAP_SIZE, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Merges all 14 LAKES polygons into ONE single-draw-call BufferGeometry.
 * Maps world (px, pz) -> Shape (px, -pz) followed by rotateX(-PI/2) so every vertex
 * lands at exact world (px, waterLevel, pz) with +Y upward normals.
 */
function buildMergedWaterGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const metas: number[] = []; // (flowX, flowZ, kindCode: 0=lake, 1=moat, 2=river)
  const indices: number[] = [];
  let vertexOffset = 0;

  for (const lake of LAKES) {
    if (lake.points.length < 3) continue;
    const shape = new THREE.Shape();
    const [x0, z0] = lake.points[0];
    shape.moveTo(x0, -z0);
    for (let i = 1; i < lake.points.length; i++) {
      const [px, pz] = lake.points[i];
      shape.lineTo(px, -pz);
    }
    shape.closePath();

    const geom = new THREE.ShapeGeometry(shape, 1);
    geom.rotateX(-Math.PI / 2);

    const posAttr = geom.getAttribute('position') as THREE.BufferAttribute;
    const idxAttr = geom.getIndex();

    const kindCode = lake.kind === 'moat' ? 1.0 : lake.kind === 'river' ? 2.0 : 0.0;
    const flowX = lake.kind === 'river' ? 0.06 : 0.0;
    const flowZ = lake.kind === 'river' ? 0.95 : lake.kind === 'moat' ? 0.12 : 0.2;

    for (let i = 0; i < posAttr.count; i++) {
      positions.push(posAttr.getX(i), lake.waterLevel, posAttr.getZ(i));
      metas.push(flowX, flowZ, kindCode);
    }

    if (idxAttr) {
      for (let i = 0; i < idxAttr.count; i++) {
        indices.push(idxAttr.getX(i) + vertexOffset);
      }
    } else {
      for (let i = 0; i < posAttr.count; i++) {
        indices.push(i + vertexOffset);
      }
    }

    vertexOffset += posAttr.count;
    geom.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  merged.setAttribute('aWaterMeta', new THREE.Float32BufferAttribute(metas, 3));
  merged.setIndex(indices);
  merged.computeBoundingSphere();
  return merged;
}

const WATER_VERTEX_SHADER = /* glsl */ `
#include <common>
#include <fog_pars_vertex>

attribute vec3 aWaterMeta;

varying vec3 vWorldPos;
varying vec3 vWaterMeta;

void main() {
  vec4 worldPos = modelMatrix * vec4(position, 1.0);
  vWorldPos = worldPos.xyz;
  vWaterMeta = aWaterMeta;
  vec4 mvPosition = viewMatrix * worldPos;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

const WATER_FRAGMENT_SHADER = /* glsl */ `
#include <common>
#include <fog_pars_fragment>

uniform float uTime;
uniform float uTimeOfDay;
uniform float uNightFactor;
uniform vec3 uSunDir;
uniform vec3 uSeasonDeep;
uniform vec3 uSeasonShallow;
uniform float uFrostAmount;
uniform float uRainRipples;
uniform float uXrayOpacity;
uniform sampler2D uDepthMap;
uniform vec4 uDepthBounds;

varying vec3 vWorldPos;
varying vec3 vWaterMeta;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm2(vec2 p) {
  float v = 0.0;
  float a = 0.55;
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 3; i++) {
    v += a * vnoise(p);
    p = rot * p * 2.04 + vec2(17.1, 31.7);
    a *= 0.48;
  }
  return v;
}

float waveHeight(vec2 xz, float t, vec2 flow, float rainAmt) {
  vec2 p1 = xz * 0.115 + vec2(0.45, 0.25) * t + flow * t * 1.4;
  vec2 p2 = xz * 0.245 + vec2(-0.38, 0.52) * t + flow * t * 2.1;
  vec2 p3 = xz * 0.54 + vec2(0.75, -0.62) * t;

  float w = 0.0;
  w += sin(p1.x * 1.7 + p1.y * 1.1) * 0.42;
  w += sin(p2.x * 1.3 - p2.y * 1.9 + 1.4) * 0.26;
  w += (vnoise(p2 * 0.72) - 0.5) * 0.48;
  w += (vnoise(p3 * 0.85) - 0.5) * 0.22;

  if (rainAmt > 0.02) {
    vec2 cell = floor(xz * 0.42);
    vec2 local = fract(xz * 0.42) - 0.5;
    float seed = hash21(cell);
    float phase = fract(t * 1.35 + seed);
    float dist = length(local);
    float ring = sin((dist - phase * 0.48) * 34.0) * exp(-dist * 7.0) * (1.0 - phase);
    w += ring * rainAmt * 0.32;
  }
  return w;
}

void main() {
  vec2 xz = vWorldPos.xz;
  vec2 flow = vWaterMeta.xy;
  float kind = vWaterMeta.z;

  // Sample baked water depth & modern/imperial night reflection mask
  vec2 depthUv = vec2(
    (xz.x - uDepthBounds.x) * uDepthBounds.z,
    (xz.y - uDepthBounds.y) * uDepthBounds.w
  );
  vec2 depthSample = texture2D(uDepthMap, clamp(depthUv, 0.002, 0.998)).rg;
  float depth = depthSample.r;
  float modernMask = depthSample.g;

  vec3 viewVec = cameraPosition - vWorldPos;
  float camDist = length(viewVec);
  vec3 V = viewVec / max(camDist, 0.001);

  // Distance attenuation prevents far-field ripple aliasing
  float distFade = 1.0 - smoothstep(450.0, 2600.0, camDist);

  // Winter ice freezes inward from shorelines first (like Beijing's Beihai / Shichahai ice rinks)
  float iceNoise = fbm2(xz * 0.032 + vec2(4.2, -7.1));
  float shoreFreeze = (1.0 - depth) * 0.58 + iceNoise * 0.42;
  float iceMask = smoothstep(1.06 - uFrostAmount * 1.24, 1.18 - uFrostAmount * 1.08, shoreFreeze);
  iceMask *= smoothstep(0.05, 0.25, uFrostAmount);

  // Calm ripples on moats and freeze stillness under ice
  float rippleScale = (kind > 0.5 && kind < 1.5 ? 0.58 : 0.88) * (1.0 - iceMask * 0.88) * (0.28 + 0.72 * distFade);
  float eps = 0.55;
  float h0 = waveHeight(xz, uTime, flow, uRainRipples);
  float hx = waveHeight(xz + vec2(eps, 0.0), uTime, flow, uRainRipples);
  float hz = waveHeight(xz + vec2(0.0, eps), uTime, flow, uRainRipples);

  vec3 N = normalize(vec3((h0 - hx) * rippleScale * 0.32, 1.0, (h0 - hz) * rippleScale * 0.32));

  // Sun & golden-hour transition factors
  float dawnGlow = exp(-pow((uTimeOfDay - 6.3) / 1.45, 2.0));
  float duskGlow = exp(-pow((uTimeOfDay - 18.2) / 1.55, 2.0));
  float goldenFactor = clamp(max(dawnGlow, duskGlow), 0.0, 1.0);
  float dayFactor = 1.0 - uNightFactor;

  // Deep-to-shallow water body absorption color
  vec3 shallowCol = uSeasonShallow;
  vec3 deepCol = uSeasonDeep;
  // Slightly warmer jade-slate water for Forbidden City moats
  if (kind > 0.5 && kind < 1.5) {
    shallowCol = mix(shallowCol, vec3(0.09, 0.22, 0.21), 0.45);
    deepCol = mix(deepCol, vec3(0.025, 0.08, 0.10), 0.4);
  }
  vec3 waterBody = mix(shallowCol, deepCol, smoothstep(0.04, 0.72, depth));
  // Darken body naturally into twilight & night
  waterBody *= mix(0.14, 1.0, dayFactor);

  // Dynamic sky reflection color (day azure -> fiery sunset gold -> twilight navy -> night)
  vec3 R = reflect(-V, N);
  float skyElev = clamp(R.y, 0.0, 1.0);

  vec3 dayHorizon = vec3(0.42, 0.66, 0.86);
  vec3 dayZenith = vec3(0.12, 0.34, 0.68);
  vec3 goldenHorizon = vec3(0.95, 0.44, 0.16);
  vec3 goldenZenith = vec3(0.24, 0.22, 0.44);
  vec3 nightHorizon = vec3(0.035, 0.055, 0.11);
  vec3 nightZenith = vec3(0.008, 0.015, 0.038);

  vec3 skyReflDay = mix(dayHorizon, dayZenith, pow(skyElev, 0.6));
  vec3 skyReflGolden = mix(goldenHorizon, goldenZenith, pow(skyElev, 0.55));
  vec3 skyReflNight = mix(nightHorizon, nightZenith, pow(skyElev, 0.65));

  vec3 skyRefl = mix(skyReflDay, skyReflGolden, goldenFactor * 0.82);
  skyRefl = mix(skyRefl, skyReflNight, uNightFactor);

  // Schlick Fresnel
  float NdotV = clamp(dot(N, V), 0.0, 1.0);
  float fresnel = 0.04 + 0.96 * pow(1.0 - NdotV, 4.2);

  vec3 color = mix(waterBody, skyRefl, fresnel * 0.86);

  // Crisp sun / moon specular sparkle path across animated ripples
  vec3 L = normalize(uSunDir);
  vec3 H = normalize(L + V);
  float NdotH = clamp(dot(N, H), 0.0, 1.0);
  float specTight = pow(NdotH, 210.0);
  float specBroad = pow(NdotH, 26.0);

  vec3 sunSpecCol = mix(vec3(1.0, 0.96, 0.86), vec3(1.0, 0.58, 0.24), goldenFactor);
  vec3 moonSpecCol = vec3(0.42, 0.56, 0.78);
  vec3 specCol = mix(sunSpecCol, moonSpecCol, uNightFactor);
  float specStrength = mix(1.35, 0.38, uNightFactor) * (1.0 - iceMask * 0.45);
  color += specCol * (specTight * 1.45 + specBroad * 0.16) * specStrength;

  // Shimmering Beijing night skyline reflections (warm imperial gold + modern CBD cyan)
  if (uNightFactor > 0.04) {
    vec2 reflCoord = vec2(xz.x * 0.042 + N.x * 2.8, xz.y * 0.016 + N.z * 3.4);
    float band1 = pow(vnoise(reflCoord + vec2(0.0, uTime * 0.22)), 2.6);
    float band2 = pow(vnoise(reflCoord * 1.9 + vec2(9.2, -uTime * 0.34)), 3.2);
    float sparkle = pow(vnoise(xz * 0.22 + N.xz * 6.0 + vec2(uTime * 0.6, -uTime * 0.45)), 5.0);

    vec3 imperialGold = vec3(1.0, 0.62, 0.22);
    vec3 imperialCrimson = vec3(0.85, 0.26, 0.14);
    vec3 modernCyan = vec3(0.18, 0.78, 1.0);

    vec3 cityRefl = mix(imperialGold, imperialCrimson, smoothstep(0.35, 0.85, vnoise(xz * 0.025)) * 0.32);
    cityRefl = mix(cityRefl, modernCyan, modernMask * smoothstep(0.32, 0.78, vnoise(xz * 0.038 + 5.1)));

    float reflIntensity = (band1 * 0.42 + band2 * 0.55 + sparkle * 0.65) * (0.28 + 0.72 * fresnel);
    // Keep reflections gently higher near banks/shoreline architecture
    float bankProximity = 0.55 + 0.45 * (1.0 - depth);
    color += cityRefl * reflIntensity * bankProximity * uNightFactor * 0.85 * (1.0 - iceMask * 0.55);
  }

  // Delicate animated shoreline ripple foam along banks & Beihai/Kunming islands
  float shoreWave = sin(depth * 42.0 - uTime * 2.2 + iceNoise * 6.0) * 0.5 + 0.5;
  float foamEdge = (1.0 - smoothstep(0.02, 0.14, depth)) * (0.35 + 0.65 * shoreWave);
  vec3 foamCol = mix(vec3(0.76, 0.86, 0.90), vec3(0.24, 0.30, 0.38), uNightFactor);
  color = mix(color, foamCol, foamEdge * 0.36 * (1.0 - iceMask));

  // Winter ice sheet & frosty pearlescent sheen (Beihai / Shichahai winter ice!)
  if (iceMask > 0.01) {
    float frostGrain = fbm2(xz * 0.18);
    float crackLine = 1.0 - smoothstep(0.0, 0.045, abs(vnoise(xz * 0.09) - 0.5));
    vec3 iceDay = mix(vec3(0.64, 0.76, 0.86), vec3(0.88, 0.93, 0.98), frostGrain * 0.7 + crackLine * 0.3);
    vec3 iceNight = mix(vec3(0.10, 0.16, 0.24), vec3(0.20, 0.28, 0.38), frostGrain);
    vec3 iceCol = mix(iceDay, iceNight, uNightFactor);
    iceCol += specCol * pow(NdotH, 48.0) * 0.28 * (0.5 + 0.5 * fresnel);
    color = mix(color, iceCol, iceMask * 0.86);
  }

  float alpha = mix(0.86, 0.97, smoothstep(0.0, 0.32, depth)) * uXrayOpacity;
  alpha = mix(alpha, 0.96 * uXrayOpacity, iceMask);

  gl_FragColor = vec4(color, alpha);

  #include <fog_fragment>
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export function buildWater(): WaterHandle {
  const group = new THREE.Group();
  group.name = 'beijing-water-group';

  const depthMap = buildWaterDepthMap();
  const geometry = buildMergedWaterGeometry();

  const seasonPalettes: Record<Season, { deep: THREE.Color; shallow: THREE.Color }> = {
    spring: {
      deep: new THREE.Color(0x0c3448),
      shallow: new THREE.Color(0x28787a),
    },
    summer: {
      deep: new THREE.Color(0x0b324a),
      shallow: new THREE.Color(0x247d82),
    },
    autumn: {
      deep: new THREE.Color(0x0d2b40),
      shallow: new THREE.Color(0x2c6472),
    },
    winter: {
      deep: new THREE.Color(0x132c42),
      shallow: new THREE.Color(0x3a647a),
    },
  };

  const uniforms = THREE.UniformsUtils.merge([
    THREE.UniformsLib.fog,
    {
      uTime: { value: 0 },
      uTimeOfDay: { value: 15.0 },
      uNightFactor: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0.5, 0.65, 0.55).normalize() },
      uSeasonDeep: { value: seasonPalettes.summer.deep.clone() },
      uSeasonShallow: { value: seasonPalettes.summer.shallow.clone() },
      uFrostAmount: { value: 0 },
      uRainRipples: { value: 0 },
      uXrayOpacity: { value: 1.0 },
      uDepthMap: { value: depthMap },
      uDepthBounds: {
        value: new THREE.Vector4(
          DEPTH_MIN_X,
          DEPTH_MIN_Z,
          1 / (DEPTH_MAX_X - DEPTH_MIN_X),
          1 / (DEPTH_MAX_Z - DEPTH_MIN_Z)
        ),
      },
    },
  ]);

  const material = new THREE.ShaderMaterial({
    vertexShader: WATER_VERTEX_SHADER,
    fragmentShader: WATER_FRAGMENT_SHADER,
    uniforms,
    transparent: true,
    depthWrite: true,
    fog: true,
    toneMapped: true,
  });

  const waterMesh = new THREE.Mesh(geometry, material);
  waterMesh.name = 'beijing-water-surface';
  waterMesh.renderOrder = 1;
  group.add(waterMesh);

  let currentSeason: Season = 'summer';
  let currentSnow = 0;
  let xrayEnabled = false;

  function syncFrost(): void {
    const winterBase = currentSeason === 'winter' ? 0.58 : 0.0;
    uniforms.uFrostAmount.value = clamp(Math.max(winterBase, currentSnow * 0.92), 0, 1);
  }

  function setSeason(season: Season): void {
    currentSeason = season;
    const pal = seasonPalettes[season];
    (uniforms.uSeasonDeep.value as THREE.Color).copy(pal.deep);
    (uniforms.uSeasonShallow.value as THREE.Color).copy(pal.shallow);
    syncFrost();
  }

  function setSnow(amount: number): void {
    currentSnow = clamp(amount, 0, 1);
    syncFrost();
  }

  function setSubwayXray(on: boolean): void {
    xrayEnabled = on;
    uniforms.uXrayOpacity.value = on ? 0.25 : 1.0;
    material.depthWrite = !on;
  }

  function update(state: UpdateState): void {
    uniforms.uTime.value = state.elapsed;
    uniforms.uTimeOfDay.value = state.timeOfDay;
    uniforms.uNightFactor.value = state.nightFactor;

    // Synchronize sun/moon direction smoothly with Beijing solar arc
    const sunAngle = ((state.timeOfDay - 6) / 24) * Math.PI * 2;
    const sunY = Math.sin(sunAngle);
    const sunX = Math.cos(sunAngle);
    const sunDir = uniforms.uSunDir.value as THREE.Vector3;
    if (sunY >= -0.05) {
      sunDir.set(sunX * 0.85, Math.max(0.08, sunY * 0.92), 0.38).normalize();
    } else {
      // Gentle moonlight reflection from high south-west sky at night
      sunDir.set(-sunX * 0.65, 0.52, -0.42).normalize();
    }

    uniforms.uRainRipples.value = state.weather === 'rain' ? 1.0 : 0.0;

    if (state.season !== currentSeason) {
      setSeason(state.season);
    }
    if (Math.abs(state.snowAmount - currentSnow) > 0.005) {
      setSnow(state.snowAmount);
    }
    if (state.subwayXray !== xrayEnabled) {
      setSubwayXray(state.subwayXray);
    }
  }

  function dispose(): void {
    geometry.dispose();
    material.dispose();
    depthMap.dispose();
  }

  return {
    group,
    waterMesh,
    update,
    setSeason,
    setSnow,
    setSubwayXray,
    dispose,
  };
}
