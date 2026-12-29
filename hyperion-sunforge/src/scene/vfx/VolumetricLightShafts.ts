import * as THREE from 'three';
import type { AtmospherePalette, SimulationState } from '../../types';

interface ShaftSpec {
  azimuth: number;
  elevation: number;
  length: number;
  startRadius: number;
  nearWidth: number;
  farWidth: number;
  weight: number;
  seed: number;
}

const SHAFT_VERTEX_SHADER = /* glsl */ `
attribute float aSeed;
attribute float aWeight;

varying vec2 vUv;
varying vec3 vNormalView;
varying vec3 vViewDir;
varying float vSeed;
varying float vWeight;

uniform float uTime;
uniform float uSolarPower;

void main() {
  vUv = uv;
  vSeed = aSeed;
  vWeight = aWeight;

  // Subtle organic breathing expansion along the beam normal as solar output rises
  float breath = sin(uTime * 0.42 + aSeed * 19.3 + uv.y * 2.4) * 0.12 * (0.35 + clamp(uSolarPower, 0.0, 1.3) * 0.65);
  vec3 pos = position + normal * (breath * uv.y * 1.5);

  vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
  vNormalView = normalize(normalMatrix * normal);
  vViewDir = normalize(-mvPosition.xyz);

  gl_Position = projectionMatrix * mvPosition;
}
`;

const SHAFT_FRAGMENT_SHADER = /* glsl */ `
varying vec2 vUv;
varying vec3 vNormalView;
varying vec3 vViewDir;
varying float vSeed;
varying float vWeight;

uniform float uTime;
uniform float uSolarPower;
uniform float uPulseWave;
uniform float uRingAlignment;
uniform vec3 uColorHot;
uniform vec3 uColorMid;
uniform vec3 uColorCorona;
uniform vec3 uColorGold;
uniform vec3 uColorRim;

float hash21(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

float valueNoise(vec2 p) {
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
  float amp = 0.52;
  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
  for (int i = 0; i < 3; i++) {
    v += amp * valueNoise(p);
    p = rot * p * 2.07 + vec2(13.7, 7.3);
    amp *= 0.5;
  }
  return v;
}

void main() {
  // Distance along shaft: 0.0 near inner aperture -> 1.0 far outer sky tip
  float dist = clamp(vUv.y, 0.0, 1.0);

  // Smooth view-angle Fresnel edge fade so cone edges NEVER appear as hard polygons
  // Also naturally fades end-on views (ndotv -> 0 when looking down cone axis)
  float ndotv = abs(dot(normalize(vNormalView), normalize(vViewDir)));
  float edgeFade = pow(clamp(ndotv, 0.0, 1.0), 2.55);

  // Generous entry ramp keeps the central star core uncluttered; long graceful sky tail
  float nearFade = smoothstep(0.0, 0.24, dist);
  float farFade = pow(1.0 - dist, 1.45) * smoothstep(1.0, 0.58, dist);
  float longitudinal = nearFade * farFade;

  // Multi-harmonic crepuscular cathedral ray flutes (sunbeams sliced by astrolabe tracery)
  float angle = vUv.x * 6.2831853;
  float fluteA = 0.5 + 0.5 * sin(angle * 3.0 + vSeed * 11.4 + uTime * 0.18);
  float fluteB = 0.5 + 0.5 * sin(angle * 7.0 - vSeed * 23.1 - uTime * 0.26);
  float fluteC = 0.5 + 0.5 * sin(angle * 11.0 + vSeed * 7.3 + uTime * 0.14);
  float flutes = mix(0.42, 1.24, fluteA * 0.50 + fluteB * 0.32 + fluteC * 0.18);

  // Seamless scrolling atmospheric dust wisps drifting outward along the shaft (polar coords = zero UV seam)
  vec2 cylCoord = vec2(cos(angle), sin(angle));
  vec2 dustUv = cylCoord * 1.9 + vec2(dist * 3.2 - uTime * (0.09 + clamp(uSolarPower, 0.0, 1.2) * 0.08), vSeed * 5.7);
  float dust = fbm2(dustUv);
  float dustMod = mix(0.64, 1.28, dust);

  // Rotating astrolabe shadow sweeps gliding softly across the cathedral beams
  float shadowSweep = 0.5 + 0.5 * sin(uTime * 0.45 + vSeed * 17.0 - dist * 2.2);
  float ringShadow = mix(0.74, 1.12, shadowSweep);

  // Traveling golden pulse crest along the beams during Ignition shockwave (restrained so zero whiteout)
  float pulseWavePos = clamp((1.0 - uPulseWave) * 0.85, 0.0, 1.0);
  float pulseFront = exp(-pow((dist - pulseWavePos) * 4.5, 2.0)) * uPulseWave;

  // Power envelope: faint cool atmospheric shafts in Eclipse -> luminous golden cathedral rays in Act IV & V
  float solarClamped = clamp(uSolarPower, 0.0, 1.35);
  float solarCurve = smoothstep(0.05, 1.12, solarClamped);
  float powerGain = mix(0.14, 1.0, pow(solarCurve, 1.15));
  powerGain *= 1.0 + uRingAlignment * 0.14;

  // Rich burnished cathedral-gold spectrum (stays cleanly below bloom whiteout while gleaming against dark sky)
  vec3 innerWarm = mix(uColorMid, uColorGold, smoothstep(0.05, 0.42, dist));
  vec3 midBeam = mix(innerWarm, uColorCorona, smoothstep(0.32, 0.72, dist) * 0.55);
  vec3 finalColor = mix(midBeam, uColorRim, smoothstep(0.65, 1.0, dist) * 0.38);

  // Quiet Eclipse shifts subtly toward cool stratospheric silver-blue
  float eclipseFactor = clamp(1.0 - uSolarPower * 2.3, 0.0, 1.0);
  finalColor = mix(finalColor, mix(uColorRim, uColorGold, 0.28), eclipseFactor * 0.62);

  // Warm champagne highlight on the traveling pulse front
  finalColor = mix(finalColor, uColorHot, pulseFront * 0.36);

  // Linear additive alpha (AdditiveBlending multiplies rgb * alpha, so do NOT premultiply rgb!)
  // Divided for DoubleSide front+back accumulation: peak per-shaft linear luminance ~0.12-0.17 (rich gold, zero wash)
  float baseAlpha = edgeFade * longitudinal * flutes * dustMod * ringShadow * vWeight * powerGain * 0.145;
  float pulseAlpha = edgeFade * longitudinal * pulseFront * vWeight * 0.085;
  float alpha = clamp(baseAlpha + pulseAlpha, 0.0, 0.28);

  if (alpha < 0.0015) discard;

  gl_FragColor = vec4(finalColor, alpha);
}
`;

function createShaftSpecs(): ShaftSpec[] {
  const specs: ShaftSpec[] = [];
  const deg = Math.PI / 180;

  // 1) 8 Grand Upper Cathedral God Rays — fanning through arch gaps high into the dark upper sky
  //    Starting at r=8.2..9.5 keeps the central star core crisp while beams soar 62–86u past the arches!
  const upperAzimuths = [22, 62, 108, 152, 202, 248, 294, 336];
  const upperElevations = [28, 44, 24, 48, 30, 42, 26, 52];
  for (let i = 0; i < 8; i++) {
    specs.push({
      azimuth: upperAzimuths[i] * deg,
      elevation: upperElevations[i] * deg,
      length: 66 + (i % 3) * 10,
      startRadius: 8.6 + (i % 2) * 1.0,
      nearWidth: 1.55,
      farWidth: 10.6 + (i % 3) * 1.9,
      weight: 1.02 + (i % 2) * 0.16,
      seed: 0.13 + i * 0.173,
    });
  }

  // 2) 6 Sweeping Mid-Sky / Horizon Cathedral Rays — pouring past astrolabe rings & monolith silhouettes
  for (let i = 0; i < 6; i++) {
    const az = (i * 60 + 16 + (i % 2 === 0 ? -6 : 8)) * deg;
    const el = (4 + ((i * 2) % 3) * 6.5) * deg;
    specs.push({
      azimuth: az,
      elevation: el,
      length: 64 + (i % 2) * 16,
      startRadius: 9.2,
      nearWidth: 1.7,
      farWidth: 12.2 + (i % 3) * 1.6,
      weight: 0.92 + (i % 3) * 0.09,
      seed: 1.41 + i * 0.219,
    });
  }

  // 3) 4 Restrained Downward Cloud-Cauldron Rays — softly grazing past viaduct gaps without washing out the dais
  for (let i = 0; i < 4; i++) {
    const az = (i * 90 + 45) * deg;
    const el = (-28 - (i % 2) * 10) * deg;
    specs.push({
      azimuth: az,
      elevation: el,
      length: 34 + (i % 2) * 8,
      startRadius: 9.5,
      nearWidth: 1.4,
      farWidth: 8.2 + (i % 2) * 1.5,
      weight: 0.56 + (i % 2) * 0.08,
      seed: 2.77 + i * 0.191,
    });
  }

  return specs;
}

function buildMergedShaftGeometry(specs: ShaftSpec[]): THREE.BufferGeometry {
  const radialSegments = 30;
  const heightSegments = 4;

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const seeds: number[] = [];
  const weights: number[] = [];
  const indices: number[] = [];

  const upAxis = new THREE.Vector3(0, 1, 0);
  const dir = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const vPos = new THREE.Vector3();
  const vNorm = new THREE.Vector3();
  const centerOffset = new THREE.Vector3();

  let vertexOffset = 0;

  for (const spec of specs) {
    // Open-ended tapered cone: bottom (y = -length/2, uv.y = 0) near star, top (y = +length/2, uv.y = 1) far sky
    const cone = new THREE.CylinderGeometry(
      spec.farWidth,
      spec.nearWidth,
      spec.length,
      radialSegments,
      heightSegments,
      true,
    );

    const cosEl = Math.cos(spec.elevation);
    dir.set(
      Math.cos(spec.azimuth) * cosEl,
      Math.sin(spec.elevation),
      Math.sin(spec.azimuth) * cosEl,
    ).normalize();

    quat.setFromUnitVectors(upAxis, dir);
    centerOffset.copy(dir).multiplyScalar(spec.startRadius + spec.length * 0.5);

    const posAttr = cone.getAttribute('position');
    const normAttr = cone.getAttribute('normal');
    const uvAttr = cone.getAttribute('uv');
    const idxAttr = cone.getIndex();

    for (let i = 0; i < posAttr.count; i++) {
      vPos.fromBufferAttribute(posAttr, i).applyQuaternion(quat).add(centerOffset);
      vNorm.fromBufferAttribute(normAttr, i).applyQuaternion(quat).normalize();

      positions.push(vPos.x, vPos.y, vPos.z);
      normals.push(vNorm.x, vNorm.y, vNorm.z);
      uvs.push(uvAttr.getX(i), uvAttr.getY(i));
      seeds.push(spec.seed);
      weights.push(spec.weight);
    }

    if (idxAttr) {
      for (let i = 0; i < idxAttr.count; i++) {
        indices.push(idxAttr.getX(i) + vertexOffset);
      }
    }

    vertexOffset += posAttr.count;
    cone.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  merged.setAttribute('aSeed', new THREE.Float32BufferAttribute(seeds, 1));
  merged.setAttribute('aWeight', new THREE.Float32BufferAttribute(weights, 1));
  merged.setIndex(indices);
  merged.computeBoundingSphere();

  return merged;
}

export class VolumetricLightShafts {
  readonly group: THREE.Group;

  private readonly mesh: THREE.Mesh;
  private readonly geometry: THREE.BufferGeometry;
  private readonly material: THREE.ShaderMaterial;

  private readonly targetHot = new THREE.Color();
  private readonly targetMid = new THREE.Color();
  private readonly targetCorona = new THREE.Color();
  private readonly targetGold = new THREE.Color();
  private readonly targetRim = new THREE.Color();
  private initializedPalette = false;

  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'VolumetricLightShafts';

    const specs = createShaftSpecs();
    this.geometry = buildMergedShaftGeometry(specs);

    this.material = new THREE.ShaderMaterial({
      vertexShader: SHAFT_VERTEX_SHADER,
      fragmentShader: SHAFT_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0.0 },
        uSolarPower: { value: 0.78 },
        uPulseWave: { value: 0.0 },
        uRingAlignment: { value: 0.65 },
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

    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.name = 'CrepuscularShaftsMesh';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
    this.group.add(this.mesh);
  }

  update(dt: number, elapsed: number, state: SimulationState, palette: AtmospherePalette): void {
    const uniforms = this.material.uniforms;
    uniforms.uTime.value = elapsed;
    uniforms.uSolarPower.value = state.solarPower;
    uniforms.uPulseWave.value = state.pulseWave;
    uniforms.uRingAlignment.value = state.ringAlignment;

    // Gentle glacial precession mimicking rotating astrolabe apertures slicing starlight
    this.group.rotation.y = elapsed * 0.02;
    this.group.rotation.z = Math.sin(elapsed * 0.07) * 0.03;

    this.targetHot.set(palette.starCoreHot);
    this.targetMid.set(palette.starCoreMid);
    this.targetCorona.set(palette.starCorona);
    this.targetGold.set(palette.accentGold);
    this.targetRim.set(palette.rimLight);

    if (!this.initializedPalette) {
      uniforms.uColorHot.value.copy(this.targetHot);
      uniforms.uColorMid.value.copy(this.targetMid);
      uniforms.uColorCorona.value.copy(this.targetCorona);
      uniforms.uColorGold.value.copy(this.targetGold);
      uniforms.uColorRim.value.copy(this.targetRim);
      this.initializedPalette = true;
    } else {
      const lerpAlpha = Math.min(1.0, dt * 4.5);
      uniforms.uColorHot.value.lerp(this.targetHot, lerpAlpha);
      uniforms.uColorMid.value.lerp(this.targetMid, lerpAlpha);
      uniforms.uColorCorona.value.lerp(this.targetCorona, lerpAlpha);
      uniforms.uColorGold.value.lerp(this.targetGold, lerpAlpha);
      uniforms.uColorRim.value.lerp(this.targetRim, lerpAlpha);
    }
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
