import * as THREE from 'three';
import type { AtmospherePalette, SimulationState } from '../../types';

const AMBIENT_COUNT = 4800;
const SPARK_COUNT = 1700;

const AMBIENT_VERTEX_SHADER = /* glsl */ `
attribute vec3 aSeed;
attribute float aSize;
attribute float aColorBias;

varying float vAlpha;
varying float vColorBias;
varying float vTwinkle;

uniform float uTime;
uniform float uPixelRatio;
uniform float uSolarPower;
uniform float uPulseWave;
uniform float uImplosion;
uniform vec2 uPointerNdc;
uniform float uPointerStrength;

// Divergence-free trigonometric curl-noise field for silky atmospheric convection
vec3 trigCurl(vec3 p, float t) {
  vec3 q = p * 0.055;
  float cx = sin(q.y * 1.9 + t * 0.42) * cos(q.z * 1.7 - t * 0.31)
           + 0.5 * sin(q.z * 3.1 + t * 0.63);
  float cy = sin(q.z * 1.8 - t * 0.37) * cos(q.x * 2.1 + t * 0.29)
           + 0.5 * cos(q.x * 2.9 - t * 0.54);
  float cz = sin(q.x * 2.0 + t * 0.33) * cos(q.y * 1.6 + t * 0.45)
           + 0.5 * sin(q.y * 3.3 - t * 0.49);
  return vec3(cx, cy, cz);
}

void main() {
  vec3 basePos = position;

  // Slow orbital procession around the Sunforge vertical axis
  float radialDist = max(length(basePos.xz), 0.001);
  float orbitSpeed = (0.016 + 0.022 * aSeed.x) * (24.0 / (radialDist + 14.0));
  float orbitAngle = uTime * orbitSpeed;
  float ca = cos(orbitAngle);
  float sa = sin(orbitAngle);

  vec3 pos = vec3(
    basePos.x * ca - basePos.z * sa,
    basePos.y,
    basePos.x * sa + basePos.z * ca
  );

  // GPU curl-noise turbulence drift
  vec3 curl = trigCurl(pos + aSeed * 19.0, uTime * (0.75 + uSolarPower * 0.45));
  pos += curl * (1.8 + aSeed.y * 2.6);

  // Gentle vertical thermal updraft looping seamlessly inside [-24, +45]
  float updraft = uTime * (0.28 + aSeed.z * 0.42) * (0.45 + uSolarPower * 0.85);
  pos.y = mod(pos.y + updraft + 24.0, 69.0) - 24.0;

  // Radial seismic gust on Ignition shockwave + subtle vacuum inhale during implosion
  vec3 radialDir = normalize(pos + vec3(0.0001));
  float distFromCore = length(pos);
  float waveBand = exp(-pow((distFromCore - (1.0 - uPulseWave) * 72.0) * 0.11, 2.0));
  pos += radialDir * (waveBand * uPulseWave * 4.8);
  pos -= radialDir * (uImplosion * smoothstep(42.0, 9.0, distFromCore) * 3.4);

  vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);

  // Interactive pointer vortex swirl in view space
  if (uPointerStrength > 0.001) {
    vec4 clipPos = projectionMatrix * mvPosition;
    float invW = 1.0 / max(abs(clipPos.w), 0.001);
    vec2 ndc = clipPos.xy * invW;
    vec2 delta = ndc - uPointerNdc;
    float ptrDist = length(delta);
    if (ptrDist < 0.42 && ptrDist > 0.0005 && mvPosition.z < -2.0) {
      float influence = pow(1.0 - ptrDist / 0.42, 2.0) * uPointerStrength;
      vec2 tangent2D = vec2(-delta.y, delta.x) / ptrDist;
      vec2 attract2D = -delta / ptrDist;
      float depthScale = clamp(-mvPosition.z * 0.045, 0.35, 2.8);
      mvPosition.xy += (tangent2D * 1.15 + attract2D * 0.42) * influence * depthScale;
    }
  }

  gl_Position = projectionMatrix * mvPosition;

  // Distance attenuation & boundary softness
  float viewDist = max(-mvPosition.z, 1.0);
  float edgeHeightFade = smoothstep(-24.0, -18.0, pos.y) * smoothstep(45.0, 36.0, pos.y);
  float coreClearFade = smoothstep(6.2, 10.0, distFromCore);
  float outerFade = smoothstep(88.0, 62.0, distFromCore);

  float twinkle = 0.62 + 0.38 * sin(uTime * (1.8 + aSeed.x * 3.4) + aSeed.y * 43.0);
  vTwinkle = twinkle;
  vColorBias = aColorBias;

  float baseVis = mix(0.42, 0.92, clamp(uSolarPower, 0.0, 1.25));
  vAlpha = edgeHeightFade * coreClearFade * outerFade * baseVis * (0.7 + waveBand * uPulseWave * 0.9);

  float ptSize = aSize * (1.0 + uSolarPower * 0.25 + waveBand * uPulseWave * 0.55) * (240.0 / viewDist);
  gl_PointSize = clamp(ptSize * uPixelRatio, 1.1, 16.0 * uPixelRatio);
}
`;

const AMBIENT_FRAGMENT_SHADER = /* glsl */ `
varying float vAlpha;
varying float vColorBias;
varying float vTwinkle;

uniform float uSolarPower;
uniform vec3 uColorHot;
uniform vec3 uColorGold;
uniform vec3 uColorRim;

void main() {
  vec2 uv = gl_PointCoord - vec2(0.5);
  float r2 = dot(uv, uv) * 4.0;
  if (r2 > 1.0) discard;

  // Soft circular optical bokeh with warm incandescent core & color-shifted outer halo
  float core = exp(-r2 * 13.5);
  float halo = exp(-r2 * 3.6) * (1.0 - r2);

  vec3 outerTint = mix(uColorGold, uColorRim, vColorBias);
  vec3 hotCore = mix(uColorHot, uColorGold, 0.22);
  vec3 col = mix(outerTint, hotCore, core);

  // Subtle shift toward cool atmospheric dust in deep Eclipse
  float eclipseMix = clamp(1.0 - uSolarPower * 1.9, 0.0, 1.0);
  col = mix(col, mix(uColorRim, uColorHot, core * 0.6), eclipseMix * 0.45);

  float alpha = (core * 0.95 + halo * 0.52) * vAlpha * vTwinkle;
  if (alpha < 0.004) discard;

  gl_FragColor = vec4(col * alpha * 1.25, alpha);
}
`;

const SPARK_VERTEX_SHADER = /* glsl */ `
attribute vec3 aDirection;
attribute vec3 aSeed; // x: lifeOffset, y: speed, z: spiralBias
attribute float aSize;

varying float vLife;
varying float vAlpha;
varying float vSeed;

uniform float uTime;
uniform float uPixelRatio;
uniform float uSolarPower;
uniform float uPulseWave;
uniform float uImplosion;
uniform vec2 uPointerNdc;
uniform float uPointerStrength;

void main() {
  vSeed = aSeed.x;

  // Continuous ballistic burst cycle from r=4.8 out to r=58
  float speedRate = (0.14 + aSeed.y * 0.24) * (0.45 + uSolarPower * 0.85 + uPulseWave * 1.15);
  float life = fract(aSeed.x + uTime * speedRate);
  vLife = life;

  // Ease-out radial expansion so sparks erupt fast from the star and decelerate gracefully in outer space
  float travel = pow(life, 0.72);
  float maxRange = 28.0 + aSeed.y * 32.0 + uPulseWave * 10.0;
  float radius = 4.9 + travel * maxRange;

  // Implosion compression pulls emerging sparks tightly inward before detonation
  radius *= (1.0 - uImplosion * 0.34 * (1.0 - life));

  // Spiral magnetic curl around the star axis
  float swirlAngle = life * (1.6 + aSeed.z * 2.2) + uTime * 0.22;
  float ca = cos(swirlAngle);
  float sa = sin(swirlAngle);

  vec3 dir = normalize(aDirection);
  vec3 spunDir = vec3(
    dir.x * ca - dir.z * sa,
    dir.y + sin(life * 6.2831 + aSeed.x * 15.0) * 0.14,
    dir.x * sa + dir.z * ca
  );
  vec3 pos = normalize(spunDir) * radius;

  // Small curl perturbation for electric solar wind feel
  pos += vec3(
    sin(uTime * 1.7 + aSeed.x * 31.0 + life * 8.0),
    cos(uTime * 1.5 + aSeed.y * 27.0 + life * 7.0),
    sin(uTime * 1.9 + aSeed.z * 23.0 - life * 9.0)
  ) * (life * 2.2);

  vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);

  // Subtle interactive pointer swirl
  if (uPointerStrength > 0.001) {
    vec4 clipPos = projectionMatrix * mvPosition;
    float invW = 1.0 / max(abs(clipPos.w), 0.001);
    vec2 ndc = clipPos.xy * invW;
    vec2 delta = ndc - uPointerNdc;
    float ptrDist = length(delta);
    if (ptrDist < 0.36 && ptrDist > 0.0005 && mvPosition.z < -2.0) {
      float influence = pow(1.0 - ptrDist / 0.36, 2.0) * uPointerStrength;
      vec2 tangent2D = vec2(-delta.y, delta.x) / ptrDist;
      mvPosition.xy += tangent2D * influence * clamp(-mvPosition.z * 0.05, 0.4, 2.6);
    }
  }

  gl_Position = projectionMatrix * mvPosition;

  // Lifecycle visibility envelope
  float lifeFade = smoothstep(0.0, 0.09, life) * pow(1.0 - life, 1.65);

  // High-energy sparks stay understated in Eclipse and erupt brilliantly during Ignition & pulseWave
  float activeMask = smoothstep(0.08, 0.72, uSolarPower + uPulseWave * 0.85);
  float sparseEclipse = step(0.84, aSeed.x) * 0.28;
  float powerVis = max(activeMask, sparseEclipse) * (0.75 + uPulseWave * 0.95 + uImplosion * 0.65);

  vAlpha = lifeFade * powerVis;

  float viewDist = max(-mvPosition.z, 1.0);
  float sizeScale = (1.15 - life * 0.45) * (0.85 + uSolarPower * 0.35 + uPulseWave * 0.55);
  gl_PointSize = clamp(aSize * sizeScale * (270.0 / viewDist) * uPixelRatio, 1.2, 18.0 * uPixelRatio);
}
`;

const SPARK_FRAGMENT_SHADER = /* glsl */ `
varying float vLife;
varying float vAlpha;
varying float vSeed;

uniform vec3 uColorHot;
uniform vec3 uColorMid;
uniform vec3 uColorGold;
uniform vec3 uColorRim;

void main() {
  vec2 uv = gl_PointCoord - vec2(0.5);
  float r2 = dot(uv, uv) * 4.0;
  if (r2 > 1.0) discard;

  float core = exp(-r2 * 18.0);
  float midGlow = exp(-r2 * 5.0) * (1.0 - r2);

  // Cooling color progression as spark travels outward from photosphere
  vec3 hotStage = mix(uColorHot, uColorMid, smoothstep(0.0, 0.35, vLife));
  vec3 coolStage = mix(uColorGold, uColorRim, smoothstep(0.45, 1.0, vLife) * 0.65);
  vec3 bodyColor = mix(hotStage, coolStage, smoothstep(0.22, 0.78, vLife));
  vec3 finalColor = mix(bodyColor, uColorHot, core * 0.85);

  float flicker = 0.82 + 0.18 * sin(vLife * 42.0 + vSeed * 80.0);
  float alpha = (core * 1.1 + midGlow * 0.65) * vAlpha * flicker;
  if (alpha < 0.004) discard;

  gl_FragColor = vec4(finalColor * alpha * 1.45, alpha);
}
`;

function seededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export class EmberField {
  readonly group: THREE.Group;

  private readonly ambientGeometry: THREE.BufferGeometry;
  private readonly ambientMaterial: THREE.ShaderMaterial;
  private readonly ambientPoints: THREE.Points;

  private readonly sparkGeometry: THREE.BufferGeometry;
  private readonly sparkMaterial: THREE.ShaderMaterial;
  private readonly sparkPoints: THREE.Points;

  private readonly targetHot = new THREE.Color();
  private readonly targetMid = new THREE.Color();
  private readonly targetGold = new THREE.Color();
  private readonly targetRim = new THREE.Color();
  private readonly smoothedPointer = new THREE.Vector2(0, 0);
  private pointerStrength = 0;
  private initializedPalette = false;

  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'EmberField';

    const pixelRatio = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;

    // 1) 4,800 Ambient atmospheric solar dust & drifting golden embers
    this.ambientGeometry = this.buildAmbientGeometry();
    this.ambientMaterial = new THREE.ShaderMaterial({
      vertexShader: AMBIENT_VERTEX_SHADER,
      fragmentShader: AMBIENT_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0.0 },
        uPixelRatio: { value: pixelRatio },
        uSolarPower: { value: 0.78 },
        uPulseWave: { value: 0.0 },
        uImplosion: { value: 0.0 },
        uPointerNdc: { value: new THREE.Vector2(0, 0) },
        uPointerStrength: { value: 0.0 },
        uColorHot: { value: new THREE.Color('#FFF7E4') },
        uColorGold: { value: new THREE.Color('#D9A75B') },
        uColorRim: { value: new THREE.Color('#4B86C4') },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.ambientPoints = new THREE.Points(this.ambientGeometry, this.ambientMaterial);
    this.ambientPoints.name = 'AmbientSolarEmbers';
    this.ambientPoints.frustumCulled = false;
    this.ambientPoints.renderOrder = 8;
    this.group.add(this.ambientPoints);

    // 2) 1,700 High-energy Ignition Corona Sparks
    this.sparkGeometry = this.buildSparkGeometry();
    this.sparkMaterial = new THREE.ShaderMaterial({
      vertexShader: SPARK_VERTEX_SHADER,
      fragmentShader: SPARK_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0.0 },
        uPixelRatio: { value: pixelRatio },
        uSolarPower: { value: 0.78 },
        uPulseWave: { value: 0.0 },
        uImplosion: { value: 0.0 },
        uPointerNdc: { value: new THREE.Vector2(0, 0) },
        uPointerStrength: { value: 0.0 },
        uColorHot: { value: new THREE.Color('#FFF7E4') },
        uColorMid: { value: new THREE.Color('#FF9B3D') },
        uColorGold: { value: new THREE.Color('#D9A75B') },
        uColorRim: { value: new THREE.Color('#4B86C4') },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.sparkPoints = new THREE.Points(this.sparkGeometry, this.sparkMaterial);
    this.sparkPoints.name = 'IgnitionCoronaSparks';
    this.sparkPoints.frustumCulled = false;
    this.sparkPoints.renderOrder = 9;
    this.group.add(this.sparkPoints);
  }

  private buildAmbientGeometry(): THREE.BufferGeometry {
    const rng = seededRandom(88103);
    const positions = new Float32Array(AMBIENT_COUNT * 3);
    const seeds = new Float32Array(AMBIENT_COUNT * 3);
    const sizes = new Float32Array(AMBIENT_COUNT);
    const colorBias = new Float32Array(AMBIENT_COUNT);

    for (let i = 0; i < AMBIENT_COUNT; i++) {
      // Stratified distribution: richer around citadel (r=11..46) with atmospheric halo out to r=85
      const u = rng();
      const radius = u < 0.65
        ? 8.5 + Math.pow(rng(), 0.78) * 37.5
        : 36.0 + rng() * 49.0;

      const theta = rng() * Math.PI * 2.0;
      const yBias = (rng() - 0.42);
      const y = THREE.MathUtils.clamp(yBias * 74.0, -23.5, 44.0);

      positions[i * 3] = Math.cos(theta) * radius;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = Math.sin(theta) * radius;

      seeds[i * 3] = rng();
      seeds[i * 3 + 1] = rng();
      seeds[i * 3 + 2] = rng();

      // Jewel-like size distribution: mostly fine luminous dust + occasional larger bokeh embers
      const szRoll = rng();
      sizes[i] = szRoll > 0.92 ? 1.45 + rng() * 1.35 : 0.48 + rng() * 0.88;
      // 72% warm gold embers, 28% cool stratospheric ion motes
      colorBias[i] = rng() < 0.72 ? rng() * 0.28 : 0.65 + rng() * 0.35;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aColorBias', new THREE.BufferAttribute(colorBias, 1));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 8, 0), 95);
    return geo;
  }

  private buildSparkGeometry(): THREE.BufferGeometry {
    const rng = seededRandom(59217);
    const positions = new Float32Array(SPARK_COUNT * 3);
    const directions = new Float32Array(SPARK_COUNT * 3);
    const seeds = new Float32Array(SPARK_COUNT * 3);
    const sizes = new Float32Array(SPARK_COUNT);

    for (let i = 0; i < SPARK_COUNT; i++) {
      // Spherical burst biased gently toward equatorial plane & cathedral sky for dramatic composition
      const theta = rng() * Math.PI * 2.0;
      const z = (rng() * 2.0 - 1.0);
      const yCompressed = z * (rng() < 0.6 ? 0.58 : 0.96);
      const xyLen = Math.sqrt(Math.max(0.0001, 1.0 - yCompressed * yCompressed));

      const dx = Math.cos(theta) * xyLen;
      const dy = yCompressed;
      const dz = Math.sin(theta) * xyLen;

      positions[i * 3] = dx * 5.0;
      positions[i * 3 + 1] = dy * 5.0;
      positions[i * 3 + 2] = dz * 5.0;

      directions[i * 3] = dx;
      directions[i * 3 + 1] = dy;
      directions[i * 3 + 2] = dz;

      seeds[i * 3] = rng(); // phase
      seeds[i * 3 + 1] = rng(); // speed
      seeds[i * 3 + 2] = (rng() - 0.5) * 2.0; // spiral direction

      const roll = rng();
      sizes[i] = roll > 0.88 ? 1.55 + rng() * 1.1 : 0.58 + rng() * 0.82;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aDirection', new THREE.BufferAttribute(directions, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 75);
    return geo;
  }

  update(
    dt: number,
    elapsed: number,
    state: SimulationState,
    palette: AtmospherePalette,
    pointerNdc: THREE.Vector2,
  ): void {
    const pixelRatio = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;
    const ptrAlpha = Math.min(1.0, dt * 7.0);
    this.smoothedPointer.lerp(pointerNdc, ptrAlpha);
    const hasPointerMoved = pointerNdc.lengthSq() > 0.0004;
    const targetPtrStrength = hasPointerMoved ? 1.0 : 0.0;
    this.pointerStrength += (targetPtrStrength - this.pointerStrength) * Math.min(1.0, dt * 4.0);

    const au = this.ambientMaterial.uniforms;
    au.uTime.value = elapsed;
    au.uPixelRatio.value = pixelRatio;
    au.uSolarPower.value = state.solarPower;
    au.uPulseWave.value = state.pulseWave;
    au.uImplosion.value = state.implosion;
    au.uPointerNdc.value.copy(this.smoothedPointer);
    au.uPointerStrength.value = this.pointerStrength;

    const su = this.sparkMaterial.uniforms;
    su.uTime.value = elapsed;
    su.uPixelRatio.value = pixelRatio;
    su.uSolarPower.value = state.solarPower;
    su.uPulseWave.value = state.pulseWave;
    su.uImplosion.value = state.implosion;
    su.uPointerNdc.value.copy(this.smoothedPointer);
    su.uPointerStrength.value = this.pointerStrength;

    this.targetHot.set(palette.starCoreHot);
    this.targetMid.set(palette.starCoreMid);
    this.targetGold.set(palette.accentGold);
    this.targetRim.set(palette.rimLight);

    if (!this.initializedPalette) {
      au.uColorHot.value.copy(this.targetHot);
      au.uColorGold.value.copy(this.targetGold);
      au.uColorRim.value.copy(this.targetRim);

      su.uColorHot.value.copy(this.targetHot);
      su.uColorMid.value.copy(this.targetMid);
      su.uColorGold.value.copy(this.targetGold);
      su.uColorRim.value.copy(this.targetRim);
      this.initializedPalette = true;
    } else {
      const lerpAlpha = Math.min(1.0, dt * 4.5);
      au.uColorHot.value.lerp(this.targetHot, lerpAlpha);
      au.uColorGold.value.lerp(this.targetGold, lerpAlpha);
      au.uColorRim.value.lerp(this.targetRim, lerpAlpha);

      su.uColorHot.value.lerp(this.targetHot, lerpAlpha);
      su.uColorMid.value.lerp(this.targetMid, lerpAlpha);
      su.uColorGold.value.lerp(this.targetGold, lerpAlpha);
      su.uColorRim.value.lerp(this.targetRim, lerpAlpha);
    }
  }

  dispose(): void {
    this.ambientGeometry.dispose();
    this.ambientMaterial.dispose();
    this.sparkGeometry.dispose();
    this.sparkMaterial.dispose();
  }
}
