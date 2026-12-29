import * as THREE from 'three';
import {
  DANGER_SIGNS,
  ROADS,
  WATER_LEVEL,
  getBiomeAt,
  getMainLoopSample,
  getTerrainHeight,
  headingFromVector,
  queryWorldSurface,
} from './worldMath';
import type { RoadSample } from '../types';

// Deterministic PRNG so world prop placement is 100% reproducible and free of jitter
function makeRng(seedStart: number): () => number {
  let s = seedStart >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967295;
  };
}

function mergeSimpleGeometries(geometries: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let totalVerts = 0;
  let totalIndices = 0;
  let hasUv = true;

  const nonIndexedOrIndexed = geometries.map((g) => {
    const pos = g.getAttribute('position');
    if (!g.getAttribute('uv')) hasUv = false;
    totalVerts += pos.count;
    totalIndices += g.index ? g.index.count : pos.count;
    return g;
  });

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = hasUv ? new Float32Array(totalVerts * 2) : null;
  const indices = new Uint32Array(totalIndices);

  let vOffset = 0;
  let iOffset = 0;

  for (const g of nonIndexedOrIndexed) {
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    const pos = g.getAttribute('position');
    const norm = g.getAttribute('normal');
    const uv = g.getAttribute('uv');

    for (let i = 0; i < pos.count; i++) {
      positions[(vOffset + i) * 3 + 0] = pos.getX(i);
      positions[(vOffset + i) * 3 + 1] = pos.getY(i);
      positions[(vOffset + i) * 3 + 2] = pos.getZ(i);
      normals[(vOffset + i) * 3 + 0] = norm.getX(i);
      normals[(vOffset + i) * 3 + 1] = norm.getY(i);
      normals[(vOffset + i) * 3 + 2] = norm.getZ(i);
      if (uvs && uv) {
        uvs[(vOffset + i) * 2 + 0] = uv.getX(i);
        uvs[(vOffset + i) * 2 + 1] = uv.getY(i);
      }
    }

    if (g.index) {
      for (let i = 0; i < g.index.count; i++) {
        indices[iOffset + i] = g.index.getX(i) + vOffset;
      }
      iOffset += g.index.count;
    } else {
      for (let i = 0; i < pos.count; i++) {
        indices[iOffset + i] = vOffset + i;
      }
      iOffset += pos.count;
    }

    vOffset += pos.count;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  if (uvs) merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  merged.setIndex(new THREE.BufferAttribute(indices, 1));
  return merged;
}

function makeCanvasSignTexture(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    draw(ctx, width, height);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function findClosestRoadSample(samples: RoadSample[], x: number, z: number): RoadSample {
  let best = samples[0];
  let bestD2 = Infinity;
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    const dx = s.pos.x - x;
    const dz = s.pos.z - z;
    const d2 = dx * dx + dz * dz;
    if (d2 < bestD2) {
      bestD2 = d2;
      best = s;
    }
  }
  return best;
}

function isNearDangerSignZone(x: number, z: number): boolean {
  for (let i = 0; i < DANGER_SIGNS.length; i++) {
    const r = DANGER_SIGNS[i];
    const fwdX = Math.sin(r.heading);
    const fwdZ = Math.cos(r.heading);
    const rightX = -Math.cos(r.heading);
    const rightZ = Math.sin(r.heading);
    const dx = x - r.position.x;
    const dz = z - r.position.z;
    const along = dx * fwdX + dz * fwdZ;
    const across = Math.abs(dx * rightX + dz * rightZ);
    // Keep ramp approach, deck, and 120m landing corridor crystal clear!
    if (along > -25 && along < r.length + 125 && across < r.width * 0.5 + 14) {
      return true;
    }
  }
  return false;
}

const SAKURA_PETAL_VERT = /* glsl */ `
attribute vec3 aOffset;
attribute vec3 aSeed; // x = speed, y = phase, z = size

uniform vec3 uCameraPos;
uniform float uTime;
uniform float uVisibility;

varying float vAlpha;
varying float vTint;

void main() {
  vec3 box = vec3(120.0, 34.0, 120.0);
  float t = uTime;
  float spd = 0.65 + aSeed.x * 0.9;
  float ph = aSeed.y * 6.28318;

  // Gentle swirling Japanese mountain breeze
  vec3 drift = vec3(
    t * (2.6 + aSeed.x * 2.1) + sin(t * 0.9 + ph) * 3.8,
    -t * (1.25 + aSeed.x * 0.85) + cos(t * 1.15 + ph * 1.3) * 0.7,
    t * (1.4 + aSeed.z * 1.6) + cos(t * 0.75 + ph * 0.7) * 3.4
  );

  vec3 rel = mod(aOffset + drift - uCameraPos + box * 0.5, box) - box * 0.5;
  vec3 center = uCameraPos + rel;

  // Individual 3D fluttering petal tumble
  float a1 = t * (2.2 * spd) + ph;
  float a2 = t * (1.7 * spd) + ph * 1.7;
  float ca1 = cos(a1), sa1 = sin(a1);
  float ca2 = cos(a2), sa2 = sin(a2);

  vec3 p = position * (0.12 + aSeed.z * 0.14);
  // Rotate around Y then X for authentic drifting cherry-blossom flutter
  vec3 p1 = vec3(p.x * ca1 - p.z * sa1, p.y, p.x * sa1 + p.z * ca1);
  vec3 p2 = vec3(p1.x, p1.y * ca2 - p1.z * sa2, p1.y * sa2 + p1.z * ca2);

  vec3 worldPos = center + p2;

  // Fade out softly near camera, far volume edges, and below water
  float dist = length(rel.xz);
  float distFade = (1.0 - smoothstep(38.0, 58.0, dist)) * smoothstep(2.0, 6.0, dist);
  float vertFade = (1.0 - smoothstep(11.0, 16.5, abs(rel.y))) * smoothstep(0.5, 4.0, worldPos.y);
  vAlpha = distFade * vertFade * uVisibility;
  vTint = aSeed.z;

  gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
}
`;

const SAKURA_PETAL_FRAG = /* glsl */ `
varying float vAlpha;
varying float vTint;

void main() {
  if (vAlpha < 0.02) discard;
  vec3 col = mix(vec3(1.0, 0.72, 0.86), vec3(1.0, 0.90, 0.96), vTint);
  gl_FragColor = vec4(col, vAlpha * 0.92);
}
`;

const SEARCHLIGHT_VERT = /* glsl */ `
varying vec2 vUv;
varying vec3 vNormalV;
varying vec3 vViewDir;

void main() {
  vUv = uv;
  vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
  vNormalV = normalize(normalMatrix * normal);
  vViewDir = normalize(-mvPos.xyz);
  gl_Position = projectionMatrix * mvPos;
}
`;

const SEARCHLIGHT_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;

varying vec2 vUv;
varying vec3 vNormalV;
varying vec3 vViewDir;

void main() {
  // Soft volumetric cone edge falloff + smooth fade toward upper sky
  float edge = pow(abs(dot(normalize(vNormalV), normalize(vViewDir))), 1.75);
  float heightFade = smoothstep(0.0, 0.14, vUv.y) * pow(1.0 - vUv.y, 1.45);
  float alpha = edge * heightFade * uOpacity;
  gl_FragColor = vec4(uColor * 1.4, alpha);
}
`;

const FIREWORK_VERT = /* glsl */ `
attribute vec3 aOrigin;
attribute vec3 aVelocity;
attribute vec3 aColor;
attribute float aPhase;

uniform float uTime;
uniform float uIntensity;

varying vec3 vColor;
varying float vAlpha;

void main() {
  float cycle = 6.2;
  float localT = mod(uTime + aPhase * cycle, cycle);
  // Launch 0..1.2s, burst 1.2..4.6s, pause 4.6..6.2s
  float burstT = localT - 1.15;

  vec3 pos = aOrigin;
  float alpha = 0.0;
  float pSize = 0.0;

  if (burstT > 0.0 && burstT < 3.4) {
    float u = burstT / 3.4;
    // Exponential air drag + gentle gravity drift
    float drag = 1.0 - exp(-burstT * 1.65);
    pos = aOrigin + aVelocity * drag * 0.92 + vec3(0.0, -4.8 * burstT * burstT * 0.35, 0.0);
    float twinkle = 0.72 + 0.28 * sin(uTime * 22.0 + aPhase * 120.0 + aVelocity.x);
    alpha = smoothstep(0.0, 0.08, u) * pow(1.0 - u, 1.35) * twinkle * uIntensity;
    pSize = mix(11.0, 3.5, u) * (0.8 + 0.4 * twinkle);
  }

  vColor = aColor;
  vAlpha = alpha;

  vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
  gl_Position = projectionMatrix * mvPos;
  gl_PointSize = clamp(pSize * (280.0 / max(-mvPos.z, 10.0)), 1.0, 26.0);
}
`;

const FIREWORK_FRAG = /* glsl */ `
varying vec3 vColor;
varying float vAlpha;

void main() {
  if (vAlpha < 0.01) discard;
  vec2 c = gl_PointCoord - 0.5;
  float r = length(c);
  if (r > 0.5) discard;
  float glow = exp(-r * r * 14.0);
  gl_FragColor = vec4(vColor * (1.2 + glow * 1.4), glow * vAlpha);
}
`;

const SKYLINE_VERT = /* glsl */ `
varying vec3 vLocalPos;
varying vec3 vWorldPos;
varying vec3 vWorldNorm;
varying vec3 vInstColor;

void main() {
  vLocalPos = position;
  #ifdef USE_INSTANCING
    vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
    vWorldNorm = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
  #else
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldNorm = normalize(mat3(modelMatrix) * normal);
  #endif
  #ifdef USE_INSTANCING_COLOR
    vInstColor = instanceColor;
  #else
    vInstColor = vec3(0.15, 0.22, 0.35);
  #endif
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const SKYLINE_FRAG = /* glsl */ `
uniform float uNeonIntensity;
uniform float uTime;
uniform vec3 uFogColor;
uniform float uFogDensity;

varying vec3 vLocalPos;
varying vec3 vWorldPos;
varying vec3 vWorldNorm;
varying vec3 vInstColor;

float sHash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

void main() {
  // Sleek dark Tokyo architectural glass-curtain skyscraper with crisp horizontal office floor bands!
  float isSide = 1.0 - smoothstep(0.65, 0.9, abs(vWorldNorm.y));
  vec3 V = normalize(cameraPosition - vWorldPos);
  float rimSheen = pow(1.0 - abs(dot(normalize(vWorldNorm), V)), 2.5);

  // Deep obsidian-slate glass curtain facade with subtle steel vertical mullions
  float mullion = step(0.10, fract((vWorldPos.x + vWorldPos.z) * 0.28));
  vec3 glassBase = vec3(0.016, 0.024, 0.046) * (0.75 + 0.25 * mullion);
  glassBase += vec3(0.025, 0.045, 0.085) * rimSheen * 0.65;

  // Authentic horizontal Tokyo office floors (dark concrete floor slab + clustered lit office suites at ~22% density!)
  float floorY = vWorldPos.y * 0.24;
  float floorIdx = floor(floorY);
  float floorFrac = fract(floorY);
  float windowBand = step(0.32, floorFrac) * step(floorFrac, 0.74);

  // Horizontal office suite strips (wide 12m suites rather than noisy 1-pixel confetti!)
  float suiteX = floor((vWorldPos.x + vWorldPos.z) * 0.11);
  float suitePane = step(0.14, fract((vWorldPos.x + vWorldPos.z) * 0.44));
  float floorActivity = sHash(vec2(floorIdx, floor(vWorldPos.z * 0.03)));
  float suiteRnd = sHash(vec2(suiteX, floorIdx * 1.7));

  float litMask =
    step(0.75, suiteRnd + floorActivity * 0.12) *
    windowBand *
    suitePane *
    isSide *
    step(8.0, vWorldPos.y) *
    step(vLocalPos.y, 0.44);

  // Tasteful warm golden-amber corporate floors + cool white-cyan tech offices (zero bloom blowout!)
  vec3 winTint = suiteRnd > 0.92
    ? vec3(0.45, 0.85, 1.05)
    : (suiteRnd > 0.86 ? vec3(0.95, 0.42, 0.68) : vec3(1.05, 0.82, 0.50));

  float neonScale = clamp(uNeonIntensity, 0.2, 1.5);
  vec3 col = glassBase + winTint * litMask * (0.38 + 0.44 * neonScale);

  // Crisp slim neon rooftop architectural crown trim + subtle pulse
  float crownBand = smoothstep(0.465, 0.482, vLocalPos.y) * (1.0 - smoothstep(0.492, 0.502, vLocalPos.y));
  col += vInstColor * crownBand * (0.55 + 0.65 * neonScale) * (0.88 + 0.12 * sin(uTime * 1.8 + vWorldPos.z * 0.02));

  // Smooth Tokyo Bay distance atmospheric haze so skyline frames Tokyo Tower gracefully
  float dist = length(cameraPosition - vWorldPos);
  float fogF = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist * 0.55);
  col = mix(col, uFogColor, clamp(fogF, 0.0, 0.78));

  gl_FragColor = vec4(col, 1.0);
}
`;

const LANTERN_HALO_VERT = /* glsl */ `
uniform float uTime;
attribute float aPhase;
varying float vFlicker;
varying float vDistFade;

void main() {
  vFlicker = 0.84 + 0.16 * sin(uTime * 3.8 + aPhase * 6.28318);
  vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
  float dist = max(-mvPos.z, 1.0);
  vDistFade = 1.0 - smoothstep(140.0, 380.0, dist);
  gl_Position = projectionMatrix * mvPos;
  gl_PointSize = clamp(240.0 / max(dist, 8.0), 3.0, 42.0);
}
`;

const LANTERN_HALO_FRAG = /* glsl */ `
uniform float uOpacity;
varying float vFlicker;
varying float vDistFade;

void main() {
  if (vDistFade < 0.01) discard;
  vec2 c = gl_PointCoord - 0.5;
  float r = length(c);
  if (r > 0.5) discard;
  float glow = exp(-r * r * 11.5);
  vec3 col = mix(vec3(1.15, 0.42, 0.08), vec3(1.4, 0.85, 0.35), glow);
  gl_FragColor = vec4(col, glow * uOpacity * vFlicker * vDistFade);
}
`;

export class EnvironmentProps {
  readonly group: THREE.Group;

  private readonly disposables: Array<{ dispose(): void }> = [];
  private readonly animatedNeonMaterials: Array<{ mat: THREE.MeshStandardMaterial; baseIntensity: number }> = [];
  private readonly beatPulseMaterials: Array<{ mat: THREE.MeshStandardMaterial; base: number; boost: number }> = [];
  private readonly eqBars: Array<{ mesh: THREE.Mesh; phase: number; baseScaleY: number }> = [];
  private readonly searchlights: Array<{
    pivot: THREE.Object3D;
    baseYaw: number;
    basePitch: number;
    speed: number;
    phase: number;
    mat: THREE.ShaderMaterial;
  }> = [];

  private ferrisWheelRotor: THREE.Group | null = null;
  private readonly ferrisCabins: THREE.Object3D[] = [];
  private readonly aviationBeacons: THREE.MeshStandardMaterial[] = [];

  private sakuraPetalsMat: THREE.ShaderMaterial | null = null;
  private fireworksMat: THREE.ShaderMaterial | null = null;
  private skylineMat: THREE.ShaderMaterial | null = null;
  private lanternHaloMat: THREE.ShaderMaterial | null = null;

  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'EnvironmentProps';

    this.buildFestivalArena();
    this.buildWanganBridgeLandmarksAndSkyline();
    this.buildKyotoShrineAndBambooValley();
    this.buildInstancedForestAndTougeProps();
    this.buildSakuraPetalsSystem();
    this.buildFireworksSystem();
  }

  private track<T extends { dispose(): void }>(obj: T): T {
    this.disposables.push(obj);
    return obj;
  }

  private createNeonMat(color: string, emissiveIntensity = 1.8, beatBoost = 0): THREE.MeshStandardMaterial {
    const mat = this.track(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(color),
        emissive: new THREE.Color(color),
        emissiveIntensity,
        roughness: 0.25,
        metalness: 0.2,
      })
    );
    this.animatedNeonMaterials.push({ mat, baseIntensity: emissiveIntensity });
    if (beatBoost > 0) {
      this.beatPulseMaterials.push({ mat, base: emissiveIntensity, boost: beatBoost });
    }
    return mat;
  }

  // -------------------------------------------------------------------------
  // 1. HORIZON FESTIVAL ARENA (Grand Arch, Ferris Wheel, Searchlights, Stage)
  // -------------------------------------------------------------------------
  private buildFestivalArena(): void {
    const festGroup = new THREE.Group();
    festGroup.name = 'FestivalArena';
    this.group.add(festGroup);

    const darkSteelMat = this.track(
      new THREE.MeshStandardMaterial({ color: '#1b1f2c', roughness: 0.35, metalness: 0.78 })
    );
    const whiteSteelMat = this.track(
      new THREE.MeshStandardMaterial({ color: '#dce4f2', roughness: 0.32, metalness: 0.55 })
    );
    const magentaNeon = this.createNeonMat('#ff2a8d', 2.2, 0.9);
    const cyanNeon = this.createNeonMat('#00eaff', 2.2, 0.9);
    const goldNeon = this.createNeonMat('#ffb830', 2.0, 0.65);

    // --- A. MASSIVE GLOWING "HORIZON VI" MAIN ARCHWAY AT (0, 8.2, 210) ---
    // Right in front of FESTIVAL_SPAWN looking straight North toward Mt. Fuji!
    const archSample = findClosestRoadSample(ROADS.touge_drift_cut.samples, 0, 210);
    const archGroup = new THREE.Group();
    archGroup.position.set(archSample.pos.x, archSample.pos.y, archSample.pos.z);
    archGroup.rotation.y = headingFromVector(archSample.tangent.x, archSample.tangent.z);
    festGroup.add(archGroup);

    const spanHalf = archSample.width * 0.5 + 4.8; // generous clearance!
    const archHeight = 18.5;

    // Slanted futuristic carbon-steel twin legs
    const legGeo = this.track(new THREE.BoxGeometry(2.6, archHeight + 2.0, 3.6));
    for (const side of [-1, 1]) {
      const leg = new THREE.Mesh(legGeo, darkSteelMat);
      leg.position.set(side * (spanHalf + 1.1), archHeight * 0.5, 0);
      leg.rotation.z = side * 0.14;
      leg.castShadow = true;
      archGroup.add(leg);

      // Glowing vertical neon strips running up both arch pylons
      const strip = new THREE.Mesh(
        this.track(new THREE.BoxGeometry(0.42, archHeight + 1.2, 3.85)),
        side < 0 ? cyanNeon : magentaNeon
      );
      strip.position.set(side * (spanHalf - 0.15), archHeight * 0.5, 0);
      strip.rotation.z = side * 0.14;
      archGroup.add(strip);

      // Beat-reactive vertical Equalizer Bars on the inner face of each pylon!
      for (let b = 0; b < 5; b++) {
        const barH = 1.8 + b * 0.65;
        const barMat = b % 2 === 0 ? cyanNeon : magentaNeon;
        const barMesh = new THREE.Mesh(this.track(new THREE.BoxGeometry(0.45, 1.0, 0.45)), barMat);
        barMesh.position.set(side * (spanHalf - 0.7), 2.2 + b * 2.7, side * 1.4 - 1.2);
        barMesh.scale.y = barH;
        archGroup.add(barMesh);
        this.eqBars.push({ mesh: barMesh, phase: b * 0.9 + (side > 0 ? 1.5 : 0), baseScaleY: barH });
      }
    }

    // Sweeping upper truss beam + Horizon VI luminous marquee banner
    const topSpan = spanHalf * 2 + 6.5;
    const beam = new THREE.Mesh(this.track(new THREE.BoxGeometry(topSpan, 3.8, 3.2)), darkSteelMat);
    beam.position.set(0, archHeight, 0);
    beam.castShadow = true;
    archGroup.add(beam);

    // Top & bottom neon accent rails across the arch
    const railGeo = this.track(new THREE.BoxGeometry(topSpan + 1.2, 0.38, 3.55));
    const railTop = new THREE.Mesh(railGeo, magentaNeon);
    railTop.position.set(0, archHeight + 2.05, 0);
    archGroup.add(railTop);
    const railBot = new THREE.Mesh(railGeo, cyanNeon);
    railBot.position.set(0, archHeight - 2.0, 0);
    archGroup.add(railBot);

    // Canvas-textured luminous "HORIZON VI · FUJI APEX" marquee (both front & back)
    const marqueeTex = this.track(
      makeCanvasSignTexture(1024, 256, (ctx, w, h) => {
        const grad = ctx.createLinearGradient(0, 0, w, 0);
        grad.addColorStop(0, '#09142b');
        grad.addColorStop(0.5, '#1d0d2e');
        grad.addColorStop(1, '#09142b');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);

        // Glowing top & bottom border accent
        const bGrad = ctx.createLinearGradient(0, 0, w, 0);
        bGrad.addColorStop(0, '#00f0ff');
        bGrad.addColorStop(0.5, '#ff2e93');
        bGrad.addColorStop(1, '#ffb830');
        ctx.fillStyle = bGrad;
        ctx.fillRect(0, 0, w, 12);
        ctx.fillRect(0, h - 12, w, 12);

        // Diagonal cyber chevrons
        ctx.fillStyle = 'rgba(0, 240, 255, 0.16)';
        for (let i = 0; i < 6; i++) {
          ctx.beginPath();
          ctx.moveTo(40 + i * 32, h);
          ctx.lineTo(75 + i * 32, 0);
          ctx.lineTo(92 + i * 32, 0);
          ctx.lineTo(57 + i * 32, h);
          ctx.fill();
        }

        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.shadowColor = '#ff2e93';
        ctx.shadowBlur = 22;
        ctx.fillStyle = '#ffffff';
        ctx.font = '900 92px Orbitron, "Arial Black", sans-serif';
        ctx.fillText('HORIZON VI', w * 0.5, h * 0.42);

        ctx.shadowColor = '#00eaff';
        ctx.shadowBlur = 14;
        ctx.fillStyle = '#7bf5ff';
        ctx.font = '700 40px Rajdhani, "Noto Sans SC", sans-serif';
        ctx.fillText('FUJI APEX  ·  富士地平线嘉年华', w * 0.5, h * 0.78);
      })
    );

    const marqueeMat = this.track(
      new THREE.MeshStandardMaterial({
        map: marqueeTex,
        emissiveMap: marqueeTex,
        emissive: new THREE.Color('#ffffff'),
        emissiveIntensity: 1.55,
        roughness: 0.2,
      })
    );
    this.animatedNeonMaterials.push({ mat: marqueeMat, baseIntensity: 1.55 });

    const signPlaneGeo = this.track(new THREE.PlaneGeometry(topSpan - 2.4, 3.2));
    const signFront = new THREE.Mesh(signPlaneGeo, marqueeMat);
    signFront.position.set(0, archHeight, 1.66);
    archGroup.add(signFront);
    const signBack = new THREE.Mesh(signPlaneGeo, marqueeMat);
    signBack.position.set(0, archHeight, -1.66);
    signBack.rotation.y = Math.PI;
    archGroup.add(signBack);

    // --- B. START/FINISH GRAND GANTRY ON MAIN_LOOP NEAR (145, 340) ---
    const startSample = getMainLoopSample(0.025);
    const gantryGroup = new THREE.Group();
    gantryGroup.position.set(startSample.pos.x, startSample.pos.y, startSample.pos.z);
    gantryGroup.rotation.y = headingFromVector(startSample.tangent.x, startSample.tangent.z);
    festGroup.add(gantryGroup);

    const gHalf = startSample.width * 0.5 + 3.6;
    const gH = 13.5;
    const gLegGeo = this.track(new THREE.BoxGeometry(1.6, gH, 2.2));
    for (const side of [-1, 1]) {
      const gl = new THREE.Mesh(gLegGeo, darkSteelMat);
      gl.position.set(side * gHalf, gH * 0.5, 0);
      gl.castShadow = true;
      gantryGroup.add(gl);
    }
    const gTop = new THREE.Mesh(this.track(new THREE.BoxGeometry(gHalf * 2 + 2.4, 2.6, 2.2)), darkSteelMat);
    gTop.position.set(0, gH, 0);
    gantryGroup.add(gTop);
    const gStrip = new THREE.Mesh(this.track(new THREE.BoxGeometry(gHalf * 2 + 2.6, 0.34, 2.4)), goldNeon);
    gStrip.position.set(0, gH - 1.45, 0);
    gantryGroup.add(gStrip);

    // 5 iconic motorsport start light pods
    const podGeo = this.track(new THREE.CylinderGeometry(0.35, 0.35, 0.4, 12));
    podGeo.rotateX(Math.PI / 2);
    for (let i = -2; i <= 2; i++) {
      const pod = new THREE.Mesh(podGeo, i === 0 ? cyanNeon : magentaNeon);
      pod.position.set(i * 2.8, gH - 0.1, 1.25);
      gantryGroup.add(pod);
    }

    // --- C. GIANT ROTATING ILLUMINATED FERRIS WHEEL AT (108, 8.0, 212) ---
    const fwX = 108;
    const fwZ = 212;
    const fwY = getTerrainHeight(fwX, fwZ);
    const ferrisRoot = new THREE.Group();
    ferrisRoot.position.set(fwX, fwY, fwZ);
    ferrisRoot.rotation.y = -0.56;
    festGroup.add(ferrisRoot);

    const hubHeight = 52;
    const wheelRadius = 40;

    // Sculpted A-frame steel support towers
    const aLegGeo = this.track(new THREE.CylinderGeometry(1.05, 1.85, hubHeight * 1.12, 10));
    for (const zSide of [-4.6, 4.6]) {
      for (const xLean of [-1, 1]) {
        const leg = new THREE.Mesh(aLegGeo, whiteSteelMat);
        leg.position.set(xLean * 12.5, hubHeight * 0.5, zSide);
        leg.rotation.z = xLean * 0.24;
        leg.castShadow = true;
        ferrisRoot.add(leg);
      }
    }

    // Rotating wheel assembly
    const rotor = new THREE.Group();
    rotor.position.set(0, hubHeight, 0);
    ferrisRoot.add(rotor);
    this.ferrisWheelRotor = rotor;

    // Outer & inner glowing rings
    const outerRimGeo = this.track(new THREE.TorusGeometry(wheelRadius, 0.72, 10, 64));
    const innerRimGeo = this.track(new THREE.TorusGeometry(wheelRadius * 0.62, 0.45, 8, 48));
    for (const zOff of [-2.4, 2.4]) {
      const rimOut = new THREE.Mesh(outerRimGeo, whiteSteelMat);
      rimOut.position.z = zOff;
      rotor.add(rimOut);

      const rimNeon = new THREE.Mesh(
        this.track(new THREE.TorusGeometry(wheelRadius - 0.9, 0.32, 8, 64)),
        zOff > 0 ? magentaNeon : cyanNeon
      );
      rimNeon.position.z = zOff * 1.12;
      rotor.add(rimNeon);

      const rimIn = new THREE.Mesh(innerRimGeo, zOff > 0 ? cyanNeon : goldNeon);
      rimIn.position.z = zOff;
      rotor.add(rimIn);
    }

    // Central luminous axle hub
    const hubMesh = new THREE.Mesh(
      this.track(new THREE.CylinderGeometry(4.2, 4.2, 11.5, 24)).rotateX(Math.PI / 2),
      magentaNeon
    );
    rotor.add(hubMesh);

    // 24 glowing radial spokes + 24 illuminated hanging passenger cabins!
    const spokeCount = 24;
    const spokeGeo = this.track(new THREE.CylinderGeometry(0.16, 0.16, wheelRadius, 6));
    const cabinGeo = this.track(new THREE.BoxGeometry(2.6, 2.8, 3.6));
    const cabinRoofGeo = this.track(new THREE.BoxGeometry(3.0, 0.45, 4.0));
    const spokePalette = [magentaNeon, cyanNeon, goldNeon];

    for (let i = 0; i < spokeCount; i++) {
      const angle = (i / spokeCount) * Math.PI * 2;
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);
      const sMat = spokePalette[i % spokePalette.length];

      for (const zOff of [-2.3, 2.3]) {
        const spoke = new THREE.Mesh(spokeGeo, sMat);
        spoke.position.set(cosA * wheelRadius * 0.5, sinA * wheelRadius * 0.5, zOff);
        spoke.rotation.z = angle - Math.PI * 0.5;
        rotor.add(spoke);
      }

      // Cabin pivot stays upright as rotor spins
      const cabinPivot = new THREE.Group();
      cabinPivot.position.set(cosA * wheelRadius, sinA * wheelRadius, 0);
      const cabinBody = new THREE.Mesh(cabinGeo, i % 2 === 0 ? cyanNeon : magentaNeon);
      cabinBody.position.y = -1.6;
      cabinPivot.add(cabinBody);
      const cabinRoof = new THREE.Mesh(cabinRoofGeo, darkSteelMat);
      cabinRoof.position.y = -0.15;
      cabinPivot.add(cabinRoof);
      rotor.add(cabinPivot);
      this.ferrisCabins.push(cabinPivot);
    }

    // --- D. 6 VOLUMETRIC SWEEPING SKY SEARCHLIGHT BEAMS ---
    const beamSpots: Array<[number, number, string, number]> = [
      [-55, 208, '#00f0ff', 0.4],
      [55, 208, '#ff2e93', 1.6],
      [-125, 295, '#ff8e38', 2.8],
      [135, 290, '#00f0ff', 3.9],
      [-82, 392, '#ff2e93', 5.1],
      [92, 395, '#8c52ff', 0.9],
    ];
    const coneGeo = this.track(new THREE.CylinderGeometry(18.0, 0.85, 220, 20, 1, true));
    coneGeo.translate(0, 110, 0);
    const projectorGeo = this.track(new THREE.CylinderGeometry(1.4, 1.8, 2.6, 12));

    for (let i = 0; i < beamSpots.length; i++) {
      const [bx, bz, col, phase] = beamSpots[i];
      const by = getTerrainHeight(bx, bz);
      const base = new THREE.Mesh(projectorGeo, darkSteelMat);
      base.position.set(bx, by + 1.3, bz);
      festGroup.add(base);

      const pivot = new THREE.Group();
      pivot.position.set(bx, by + 2.4, bz);
      festGroup.add(pivot);

      const mat = this.track(
        new THREE.ShaderMaterial({
          vertexShader: SEARCHLIGHT_VERT,
          fragmentShader: SEARCHLIGHT_FRAG,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          fog: false,
          uniforms: {
            uColor: { value: new THREE.Color(col) },
            uOpacity: { value: 0.24 },
          },
        })
      );

      const cone = new THREE.Mesh(coneGeo, mat);
      pivot.add(cone);
      this.searchlights.push({
        pivot,
        baseYaw: i * 1.05,
        basePitch: 0.26 + (i % 3) * 0.08,
        speed: 0.38 + (i % 4) * 0.11,
        phase,
        mat,
      });
    }

    // --- E. FESTIVAL GRANDSTANDS & HOLOGRAPHIC SPONSOR PYLONS ---
    const stands: Array<{ x: number; z: number; rotY: number; len: number }> = [
      { x: -30, z: 262, rotY: Math.PI * 0.5, len: 52 },
      { x: 30, z: 262, rotY: -Math.PI * 0.5, len: 52 },
      { x: -72, z: 378, rotY: Math.PI, len: 64 },
      { x: 74, z: 378, rotY: Math.PI, len: 64 },
    ];
    for (const st of stands) {
      const sy = getTerrainHeight(st.x, st.z);
      const sg = new THREE.Group();
      sg.position.set(st.x, sy, st.z);
      sg.rotation.y = st.rotY;
      festGroup.add(sg);

      // 4 stepped concrete tiers + grounded steel structural columns, cantilever trusses & neon canopy roof!
      for (let t = 0; t < 4; t++) {
        const tier = new THREE.Mesh(
          this.track(new THREE.BoxGeometry(st.len, 1.35, 2.8)),
          t % 2 === 0 ? darkSteelMat : whiteSteelMat
        );
        tier.position.set(0, 0.65 + t * 1.35, -t * 2.5);
        tier.castShadow = true;
        tier.receiveShadow = true;
        sg.add(tier);
      }

      // Grounded structural back wall + steel rear columns & angled cantilever roof trusses (ZERO floating roof!)
      const backWall = new THREE.Mesh(
        this.track(new THREE.BoxGeometry(st.len + 0.6, 5.6, 0.7)),
        darkSteelMat
      );
      backWall.position.set(0, 2.8, -9.2);
      backWall.castShadow = true;
      sg.add(backWall);

      const colCount = Math.max(5, Math.round(st.len / 11) + 1);
      const colGeo = this.track(new THREE.BoxGeometry(0.68, 11.4, 0.85));
      const trussGeo = this.track(new THREE.BoxGeometry(0.42, 0.55, 11.0));
      const braceGeo = this.track(new THREE.BoxGeometry(0.36, 4.4, 0.36));
      for (let c = 0; c < colCount; c++) {
        const cx = THREE.MathUtils.lerp(-st.len * 0.48, st.len * 0.48, c / (colCount - 1));
        const col = new THREE.Mesh(colGeo, darkSteelMat);
        col.position.set(cx, 4.8, -9.1);
        col.castShadow = true;
        sg.add(col);

        // Cantilever roof beam connecting rear column forward to canopy front edge
        const truss = new THREE.Mesh(trussGeo, whiteSteelMat);
        truss.position.set(cx, 9.85, -4.1);
        truss.rotation.x = 0.12;
        sg.add(truss);

        // Diagonal knee-brace anchoring column to cantilevered truss
        const brace = new THREE.Mesh(braceGeo, darkSteelMat);
        brace.position.set(cx, 7.6, -7.2);
        brace.rotation.x = 0.68;
        sg.add(brace);
      }

      // Sleek architectural end-caps anchoring left & right sides of grandstand
      const endWallGeo = this.track(new THREE.BoxGeometry(0.55, 6.2, 10.2));
      for (const sEnd of [-1, 1]) {
        const ew = new THREE.Mesh(endWallGeo, darkSteelMat);
        ew.position.set(sEnd * (st.len * 0.5), 3.0, -4.4);
        sg.add(ew);
      }

      const roof = new THREE.Mesh(this.track(new THREE.BoxGeometry(st.len + 2, 0.58, 11.8)), darkSteelMat);
      roof.position.set(0, 10.2, -4.1);
      roof.rotation.x = 0.12;
      roof.castShadow = true;
      sg.add(roof);

      const roofTrim = new THREE.Mesh(
        this.track(new THREE.BoxGeometry(st.len + 2.2, 0.34, 0.48)),
        st.x < 0 ? cyanNeon : magentaNeon
      );
      roofTrim.position.set(0, 10.85, 1.7);
      sg.add(roofTrim);

      // Subtle glowing fascia bar along the front tier barrier
      const frontTrim = new THREE.Mesh(
        this.track(new THREE.BoxGeometry(st.len, 0.22, 0.22)),
        st.x < 0 ? magentaNeon : cyanNeon
      );
      frontTrim.position.set(0, 1.38, 1.45);
      sg.add(frontTrim);
    }

    // 8 Tall Holographic Japanese Sponsor Towers flanking Festival Plaza
    const sponsorLabels = [
      ['APEX VI', '富士极速', '#00f0ff'],
      ['TOUGE', '箱根山道', '#ff2e93'],
      ['WANGAN', '湾岸午夜', '#ffb830'],
      ['SAKURA', '樱吹雪', '#ff75b5'],
    ];
    const pylonSpots: Array<[number, number, number]> = [
      [-40, 175, 0.25],
      [40, 175, -0.25],
      [-132, 232, 0.7],
      [148, 280, -0.75],
      [-148, 322, 0.4],
      [168, 310, -0.5],
      [-28, 316, 0.15],
      [28, 316, -0.15],
    ];
    const pylonBodyGeo = this.track(new THREE.BoxGeometry(2.8, 22, 2.8));
    for (let i = 0; i < pylonSpots.length; i++) {
      const [px, pz, rot] = pylonSpots[i];
      const py = getTerrainHeight(px, pz);
      const [en, zh, accent] = sponsorLabels[i % sponsorLabels.length];

      const tex = this.track(
        makeCanvasSignTexture(256, 512, (ctx, w, h) => {
          ctx.fillStyle = '#0a0f1f';
          ctx.fillRect(0, 0, w, h);
          ctx.strokeStyle = accent;
          ctx.lineWidth = 10;
          ctx.strokeRect(10, 10, w - 20, h - 20);
          ctx.fillStyle = accent;
          ctx.fillRect(10, 10, w - 20, 48);
          ctx.fillStyle = '#08101c';
          ctx.font = '900 32px Orbitron, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('HORIZON', w * 0.5, 45);
          ctx.fillStyle = '#ffffff';
          ctx.shadowColor = accent;
          ctx.shadowBlur = 18;
          ctx.font = '900 54px Orbitron, sans-serif';
          ctx.fillText(en, w * 0.5, h * 0.46);
          ctx.fillStyle = accent;
          ctx.font = '700 44px "Noto Sans SC", sans-serif';
          ctx.fillText(zh, w * 0.5, h * 0.68);
        })
      );
      const sMat = this.track(
        new THREE.MeshStandardMaterial({
          map: tex,
          emissiveMap: tex,
          emissive: new THREE.Color('#ffffff'),
          emissiveIntensity: 1.35,
          roughness: 0.22,
        })
      );
      this.animatedNeonMaterials.push({ mat: sMat, baseIntensity: 1.35 });

      const tower = new THREE.Mesh(pylonBodyGeo, [sMat, sMat, darkSteelMat, darkSteelMat, sMat, sMat]);
      tower.position.set(px, py + 11, pz);
      tower.rotation.y = rot;
      tower.castShadow = true;
      festGroup.add(tower);
    }
  }

  // -------------------------------------------------------------------------
  // 2. SHUTO WANGAN SUSPENSION BRIDGE PYLONS, GANTRIES, LAMPS & TOKYO SKYLINE
  // -------------------------------------------------------------------------
  private buildWanganBridgeLandmarksAndSkyline(): void {
    const wanganGroup = new THREE.Group();
    wanganGroup.name = 'WanganAndSkyline';
    this.group.add(wanganGroup);

    const bridgeSteelMat = this.track(
      new THREE.MeshStandardMaterial({ color: '#cfd9e8', roughness: 0.34, metalness: 0.62 })
    );
    const darkCableMat = this.track(
      new THREE.MeshStandardMaterial({ color: '#242c3b', roughness: 0.45, metalness: 0.72 })
    );
    const cyanNeon = this.createNeonMat('#00eaff', 2.0, 0.4);
    const magentaNeon = this.createNeonMat('#ff2a8d', 2.0, 0.4);
    const beaconRedMat = this.track(
      new THREE.MeshStandardMaterial({
        color: '#ff2233',
        emissive: new THREE.Color('#ff1a2a'),
        emissiveIntensity: 3.0,
      })
    );
    this.aviationBeacons.push(beaconRedMat);

    // Find exact bridge samples closest to the two Wangan Suspension Tower echo zones!
    const mainSamples = ROADS.main_loop.samples;
    const bridgeSamples = mainSamples.filter((s) => s.isBridge);
    const southTowerSample = findClosestRoadSample(bridgeSamples, 900, 430);
    const northTowerSample = findClosestRoadSample(bridgeSamples, 1020, -20);
    const towerSamples = [southTowerSample, northTowerSample];

    const towerPeakOffset = 94; // rises ~112m above bay water!
    const colLat = 13.0; // outside 20m bridge width (halfW = 10m)

    // --- A. TWIN TOWERING SUSPENSION BRIDGE PYLONS ---
    const towerPeaksLeft: THREE.Vector3[] = [];
    const towerPeaksRight: THREE.Vector3[] = [];

    for (let t = 0; t < towerSamples.length; t++) {
      const s = towerSamples[t];
      const heading = headingFromVector(s.tangent.x, s.tangent.z);
      const pylonGroup = new THREE.Group();
      pylonGroup.position.set(s.pos.x, s.pos.y, s.pos.z);
      pylonGroup.rotation.y = heading;
      wanganGroup.add(pylonGroup);

      const baseDepth = s.pos.y + 12; // goes cleanly down into seabed
      const totalH = baseDepth + towerPeakOffset;
      const colGeo = this.track(new THREE.BoxGeometry(3.4, totalH, 4.6));

      for (const side of [-1, 1]) {
        const col = new THREE.Mesh(colGeo, bridgeSteelMat);
        col.position.set(side * colLat, totalH * 0.5 - baseDepth, 0);
        col.castShadow = true;
        pylonGroup.add(col);

        // Glowing architectural LED spine along each suspension tower!
        const led = new THREE.Mesh(
          this.track(new THREE.BoxGeometry(0.55, towerPeakOffset - 4, 4.95)),
          t === 0 ? cyanNeon : magentaNeon
        );
        led.position.set(side * (colLat - side * 1.55), towerPeakOffset * 0.5, 0);
        pylonGroup.add(led);

        // Flashing crimson aviation beacon atop each pylon peak
        const beacon = new THREE.Mesh(this.track(new THREE.SphereGeometry(0.85, 10, 8)), beaconRedMat);
        beacon.position.set(side * colLat, towerPeakOffset + 1.2, 0);
        pylonGroup.add(beacon);

        // World-space top saddle point for sweeping catenary cables
        const worldPeak = new THREE.Vector3(
          s.pos.x + s.right.x * (side * colLat),
          s.pos.y + towerPeakOffset - 2.0,
          s.pos.z + s.right.z * (side * colLat)
        );
        if (side < 0) towerPeaksLeft.push(worldPeak);
        else towerPeaksRight.push(worldPeak);
      }

      // 3 Architectural horizontal cross-beams + diagonal X-bracing above bridge deck
      const crossBeamGeo = this.track(new THREE.BoxGeometry(colLat * 2 + 2.0, 2.8, 3.4));
      for (const hFrac of [0.34, 0.66, 0.96]) {
        const cb = new THREE.Mesh(crossBeamGeo, bridgeSteelMat);
        cb.position.set(0, towerPeakOffset * hFrac, 0);
        cb.castShadow = true;
        pylonGroup.add(cb);

        const cbGlow = new THREE.Mesh(
          this.track(new THREE.BoxGeometry(colLat * 2 - 2.6, 0.42, 3.65)),
          t === 0 ? magentaNeon : cyanNeon
        );
        cbGlow.position.set(0, towerPeakOffset * hFrac - 1.5, 0);
        pylonGroup.add(cbGlow);
      }
    }

    // --- B. SWEEPING MAIN CATENARY CABLES & VERTICAL HANGER CABLES ---
    const idxStart = bridgeSamples[0].index;
    const idxT1 = southTowerSample.index;
    const idxT2 = northTowerSample.index;
    const idxEnd = bridgeSamples[bridgeSamples.length - 1].index;

    const hangerTransforms: Array<{ pos: THREE.Vector3; height: number }> = [];

    for (const side of [-1, 1]) {
      const cablePts: THREE.Vector3[] = [];
      for (let idx = idxStart; idx <= idxEnd; idx += 3) {
        const s = mainSamples[idx];
        let yCable = s.pos.y + 4.0;
        const peakY = s.pos.y + towerPeakOffset - 2.5;
        const sagMinY = s.pos.y + 10.5;

        if (idx <= idxT1) {
          const u = Math.max(0, Math.min(1, (idx - idxStart) / Math.max(1, idxT1 - idxStart)));
          yCable = THREE.MathUtils.lerp(s.pos.y + 3.5, peakY, u * u);
        } else if (idx <= idxT2) {
          const u = (idx - idxT1) / Math.max(1, idxT2 - idxT1);
          const parabola = 4 * (u - 0.5) * (u - 0.5); // 1 at towers, 0 at midspan
          yCable = THREE.MathUtils.lerp(sagMinY, peakY, parabola);
        } else {
          const u = Math.max(0, Math.min(1, (idx - idxT2) / Math.max(1, idxEnd - idxT2)));
          const inv = 1 - u;
          yCable = THREE.MathUtils.lerp(s.pos.y + 3.5, peakY, inv * inv);
        }

        const lat = side * (s.width * 0.5 + 1.45);
        const px = s.pos.x + s.right.x * lat;
        const pz = s.pos.z + s.right.z * lat;
        cablePts.push(new THREE.Vector3(px, yCable, pz));

        // Vertical suspender hanger every 6 samples (~18m)
        if ((idx - idxStart) % 6 === 0 && yCable - s.pos.y > 4.5) {
          hangerTransforms.push({
            pos: new THREE.Vector3(px, (yCable + s.pos.y) * 0.5, pz),
            height: yCable - s.pos.y,
          });
        }
      }

      if (cablePts.length >= 4) {
        const curve = new THREE.CatmullRomCurve3(cablePts);
        const tubeGeo = this.track(new THREE.TubeGeometry(curve, 96, 0.42, 6, false));
        const cableMesh = new THREE.Mesh(tubeGeo, darkCableMat);
        wanganGroup.add(cableMesh);
      }
    }

    // Instanced vertical suspender hanger cables (1 draw call!)
    if (hangerTransforms.length > 0) {
      const hangerGeo = this.track(new THREE.CylinderGeometry(0.11, 0.11, 1.0, 5));
      const hangerInst = new THREE.InstancedMesh(hangerGeo, darkCableMat, hangerTransforms.length);
      const dummy = new THREE.Object3D();
      for (let i = 0; i < hangerTransforms.length; i++) {
        const h = hangerTransforms[i];
        dummy.position.copy(h.pos);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, h.height, 1);
        dummy.updateMatrix();
        hangerInst.setMatrixAt(i, dummy.matrix);
      }
      hangerInst.instanceMatrix.needsUpdate = true;
      wanganGroup.add(hangerInst);
    }

    // --- C. JAPANESE EXPRESSWAY OVERHEAD NEON GANTRY SIGNS ---
    const gantryConfigs: Array<{ t: number; topLine: string; subLine: string; accent: string }> = [
      { t: 0.09, topLine: '湾岸線  WANGAN BAY', subLine: '大黑 PA ↗   箱根 HAKONE ↑', accent: '#00f0ff' },
      { t: 0.175, topLine: '首都高湾岸大桥  BRIDGE', subLine: 'TOKYO BAY EXPRESSWAY  C1', accent: '#10e888' },
      { t: 0.295, topLine: '箱根樱花山道  HAKONE ↑', subLine: 'MT. FUJI PANORAMA  500m', accent: '#ff5eb5' },
      { t: 0.66, topLine: '京都千本鸟居  KYOTO ↓', subLine: 'BAMBOO VALLEY  S-BENDS', accent: '#ff7030' },
      { t: 0.92, topLine: '富士地平线  FESTIVAL ↑', subLine: 'HORIZON VI MAIN ARENA', accent: '#00f0ff' },
    ];
    const gantrySteelMat = this.track(
      new THREE.MeshStandardMaterial({ color: '#2b3342', roughness: 0.42, metalness: 0.68 })
    );
    for (const g of gantryConfigs) {
      const s = getMainLoopSample(g.t);
      const grp = new THREE.Group();
      grp.position.set(s.pos.x, s.pos.y, s.pos.z);
      grp.rotation.y = headingFromVector(s.tangent.x, s.tangent.z);
      wanganGroup.add(grp);

      const hw = s.width * 0.5 + 1.8;
      const gh = 10.6;
      const postGeo = this.track(new THREE.CylinderGeometry(0.38, 0.44, gh, 8));
      for (const side of [-1, 1]) {
        const p = new THREE.Mesh(postGeo, gantrySteelMat);
        p.position.set(side * hw, gh * 0.5, 0);
        grp.add(p);
      }
      const truss = new THREE.Mesh(this.track(new THREE.BoxGeometry(hw * 2 + 1.2, 0.75, 0.75)), gantrySteelMat);
      truss.position.set(0, gh, 0);
      grp.add(truss);

      const signTex = this.track(
        makeCanvasSignTexture(512, 160, (ctx, w, h) => {
          ctx.fillStyle = '#064e3b';
          ctx.fillRect(0, 0, w, h);
          ctx.strokeStyle = '#ecfdf5';
          ctx.lineWidth = 8;
          ctx.strokeRect(8, 8, w - 16, h - 16);
          ctx.fillStyle = g.accent;
          ctx.fillRect(14, 14, 14, h - 28);
          ctx.fillStyle = '#ffffff';
          ctx.font = '800 40px "Noto Sans SC", Orbitron, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(g.topLine, w * 0.52, 68);
          ctx.fillStyle = '#a7f3d0';
          ctx.font = '700 26px Rajdhani, "Noto Sans SC", sans-serif';
          ctx.fillText(g.subLine, w * 0.52, 122);
        })
      );
      const signMat = this.track(
        new THREE.MeshStandardMaterial({
          map: signTex,
          emissiveMap: signTex,
          emissive: new THREE.Color('#ffffff'),
          emissiveIntensity: 1.15,
          roughness: 0.28,
        })
      );
      this.animatedNeonMaterials.push({ mat: signMat, baseIntensity: 1.15 });

      const board = new THREE.Mesh(this.track(new THREE.BoxGeometry(11.5, 3.2, 0.35)), [
        gantrySteelMat,
        gantrySteelMat,
        gantrySteelMat,
        gantrySteelMat,
        signMat,
        signMat,
      ]);
      board.position.set(0, gh - 0.1, 0);
      grp.add(board);
    }

    // --- D. INSTANCED STREET LAMPS ALONG WANGAN BRIDGE, FESTIVAL & DAIKOKU ---
    const lampTransforms: Array<{ pos: THREE.Vector3; rotY: number }> = [];
    for (let i = 0; i < mainSamples.length; i += 14) {
      const s = mainSamples[i];
      if (s.biome !== 'wangan' && s.biome !== 'festival') continue;
      const lat = s.width * 0.5 + 1.15;
      const hdg = headingFromVector(s.tangent.x, s.tangent.z);
      for (const side of [-1, 1]) {
        // Alternate sides on festival, both sides on Wangan Bridge!
        if (s.biome === 'festival' && side === (i % 28 === 0 ? 1 : -1)) continue;
        lampTransforms.push({
          pos: new THREE.Vector3(
            s.pos.x + s.right.x * side * lat,
            s.pos.y + Math.sin(s.banking) * side * (s.width * 0.5),
            s.pos.z + s.right.z * side * lat
          ),
          rotY: hdg + (side > 0 ? 0 : Math.PI),
        });
      }
    }
    if (lampTransforms.length > 0) {
      const poleParts = [
        new THREE.CylinderGeometry(0.11, 0.17, 9.2, 6).translate(0, 4.6, 0),
        new THREE.BoxGeometry(2.6, 0.14, 0.14).translate(-1.2, 9.15, 0),
      ];
      const poleGeo = this.track(mergeSimpleGeometries(poleParts));
      const bulbGeo = this.track(new THREE.BoxGeometry(1.15, 0.18, 0.42).translate(-2.1, 9.02, 0));

      const poleInst = new THREE.InstancedMesh(poleGeo, gantrySteelMat, lampTransforms.length);
      const lampGlowMat = this.createNeonMat('#dff6ff', 2.4, 0);
      const bulbInst = new THREE.InstancedMesh(bulbGeo, lampGlowMat, lampTransforms.length);

      const dummy = new THREE.Object3D();
      for (let i = 0; i < lampTransforms.length; i++) {
        dummy.position.copy(lampTransforms[i].pos);
        dummy.rotation.set(0, lampTransforms[i].rotY, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        poleInst.setMatrixAt(i, dummy.matrix);
        bulbInst.setMatrixAt(i, dummy.matrix);
      }
      poleInst.instanceMatrix.needsUpdate = true;
      bulbInst.instanceMatrix.needsUpdate = true;
      wanganGroup.add(poleInst, bulbInst);
    }

    // --- E. DRAMATIC TOKYO BAY SKYLINE + ICONIC ILLUMINATED TOKYO TOWER ---
    const rng = makeRng(80802026);
    const bldgCount = 86;
    const bldgGeo = this.track(new THREE.BoxGeometry(1, 1, 1));
    this.skylineMat = this.track(
      new THREE.ShaderMaterial({
        vertexShader: SKYLINE_VERT,
        fragmentShader: SKYLINE_FRAG,
        fog: false,
        uniforms: {
          uNeonIntensity: { value: 0.95 },
          uTime: { value: 0 },
          uFogColor: { value: new THREE.Color('#c85c6b') },
          uFogDensity: { value: 0.00052 },
        },
      })
    );
    const skylineInst = new THREE.InstancedMesh(bldgGeo, this.skylineMat, bldgCount);
    const dummy = new THREE.Object3D();
    const crownPalette = [
      new THREE.Color('#00f0ff'),
      new THREE.Color('#ff2e93'),
      new THREE.Color('#ffb830'),
      new THREE.Color('#7a5cff'),
      new THREE.Color('#2ef2b0'),
    ];

    for (let i = 0; i < bldgCount; i++) {
      // Sweeping Tokyo Bay eastern skyline arc visible across the bay from Wangan & Festival
      const frac = i / bldgCount;
      const z = THREE.MathUtils.lerp(-440, 740, frac) + (rng() - 0.5) * 45;
      const row = i % 3;
      const x = 1480 + row * 95 + (rng() - 0.5) * 48;
      // Cluster tallest towers around the downtown center near z = 100
      const downtownBoost = Math.exp(-Math.pow((z - 90) / 360, 2));
      const h = 42 + rng() * 95 + downtownBoost * (75 + rng() * 85);
      const w = 22 + rng() * 26;
      const d = 22 + rng() * 26;

      dummy.position.set(x, h * 0.5 - 4, z);
      dummy.rotation.set(0, (rng() - 0.5) * 0.25, 0);
      dummy.scale.set(w, h, d);
      dummy.updateMatrix();
      skylineInst.setMatrixAt(i, dummy.matrix);
      skylineInst.setColorAt(i, crownPalette[i % crownPalette.length]);
    }
    skylineInst.instanceMatrix.needsUpdate = true;
    if (skylineInst.instanceColor) skylineInst.instanceColor.needsUpdate = true;
    wanganGroup.add(skylineInst);

    // ICONIC ILLUMINATED TOKYO TOWER positioned prominently along bayfront at (1435, 0, 185) rising 295m!
    const ttGroup = new THREE.Group();
    ttGroup.position.set(1435, -3, 185);
    wanganGroup.add(ttGroup);

    // Calibrated international-orange & crisp white so ACES + Bloom keep Tokyo Tower's iconic stripes razor-sharp!
    const ttRedMat = this.createNeonMat('#ff2f0e', 0.82, 0.12);
    const ttWhiteMat = this.createNeonMat('#e6dfd5', 0.38, 0.05);
    const ttAmberDeckMat = this.createNeonMat('#ffa828', 1.12, 0.18);

    // 7 alternating international-orange & white tapered structural sections
    const sections: Array<[number, number, number, number, boolean]> = [
      [0, 54, 38, 22, true],
      [54, 98, 22, 15.5, false],
      [98, 142, 15.5, 11.2, true],
      [142, 182, 11.2, 7.6, false],
      [182, 220, 7.6, 5.0, true],
      [220, 256, 5.0, 2.4, false],
      [256, 298, 2.0, 0.5, true],
    ];
    for (const [y0, y1, rBot, rTop, isRed] of sections) {
      const segH = y1 - y0;
      const seg = new THREE.Mesh(
        this.track(new THREE.CylinderGeometry(rTop, rBot, segH, 4, 1, false)),
        isRed ? ttRedMat : ttWhiteMat
      );
      seg.position.y = y0 + segH * 0.5;
      seg.rotation.y = Math.PI * 0.25;
      ttGroup.add(seg);
    }
    // Main Observatory Deck (136m) & Top Deck (218m) glowing warm golden windows
    const mainDeck = new THREE.Mesh(this.track(new THREE.BoxGeometry(26, 12.5, 26)), ttAmberDeckMat);
    mainDeck.position.y = 136;
    ttGroup.add(mainDeck);
    const topDeck = new THREE.Mesh(this.track(new THREE.BoxGeometry(14.5, 9.5, 14.5)), ttAmberDeckMat);
    topDeck.position.y = 218;
    ttGroup.add(topDeck);
    const spireBeacon = new THREE.Mesh(this.track(new THREE.SphereGeometry(2.8, 10, 8)), beaconRedMat);
    spireBeacon.position.y = 300;
    ttGroup.add(spireBeacon);
  }

  // -------------------------------------------------------------------------
  // 3. KYOTO SENBON TORII CORRIDOR, BAMBOO GROVES, LANTERNS & 5-TIER PAGODA
  // -------------------------------------------------------------------------
  private buildKyotoShrineAndBambooValley(): void {
    const kyotoGroup = new THREE.Group();
    kyotoGroup.name = 'KyotoValley';
    this.group.add(kyotoGroup);

    const vermilionMat = this.track(
      new THREE.MeshStandardMaterial({
        color: '#d92818',
        emissive: new THREE.Color('#6b0f06'),
        emissiveIntensity: 0.28,
        roughness: 0.42,
        metalness: 0.08,
      })
    );
    const darkStoneMat = this.track(
      new THREE.MeshStandardMaterial({ color: '#1b1d22', roughness: 0.68, metalness: 0.12 })
    );
    const goldPlaqueMat = this.track(
      new THREE.MeshStandardMaterial({
        color: '#f5c242',
        emissive: new THREE.Color('#d48e1a'),
        emissiveIntensity: 0.65,
        roughness: 0.25,
        metalness: 0.85,
      })
    );

    // --- A. VERMILION TORII GATE CORRIDOR STRADDLING KYOTO MAIN_LOOP ---
    // Collect ~42 gates, dense Senbon Torii tunnel around (-765, -40) plus scenic spacing through Kyoto!
    const toriiSamples: RoadSample[] = [];
    const mainSamples = ROADS.main_loop.samples;
    for (let i = 0; i < mainSamples.length; i++) {
      const s = mainSamples[i];
      if (s.biome !== 'kyoto') continue;
      const distEcho = Math.hypot(s.pos.x + 765, s.pos.z + 40);
      const stride = distEcho < 145 ? 5 : 16; // ~15m tunnel spacing near echo zone, ~48m elsewhere
      if (i % stride === 0) {
        toriiSamples.push(s);
      }
    }

    if (toriiSamples.length > 0) {
      // Build museum-grade Kyoto Myojin Torii Gate with DEEP 7.5m ground-anchored pillars (ZERO floating on slopes!)
      const halfSpan = 11.4;
      const pillarH = 11.8;
      const undergroundExt = 7.5;
      const fullPillarH = pillarH + undergroundExt;
      const pillarCenterY = (pillarH - undergroundExt) * 0.5;

      const vermilionParts = [
        // Deep-anchored twin vermilion pillars extending -7.5m underground!
        new THREE.CylinderGeometry(0.45, 0.58, fullPillarH, 12).translate(-halfSpan, pillarCenterY, 0),
        new THREE.CylinderGeometry(0.45, 0.58, fullPillarH, 12).translate(halfSpan, pillarCenterY, 0),
        // Secondary tie-beam (nuki) with protruding end-wedges (kusabi)
        new THREE.BoxGeometry(halfSpan * 2 + 4.8, 0.68, 0.66).translate(0, pillarH - 2.35, 0),
        // Upper vermilion lintel beam (shimaki) with curved upturned wing ends
        new THREE.BoxGeometry(halfSpan * 2 + 5.6, 0.85, 1.04).translate(0, pillarH - 0.12, 0),
        new THREE.BoxGeometry(2.8, 0.82, 1.04)
          .rotateZ(0.22)
          .translate(-(halfSpan + 3.6), pillarH + 0.24, 0),
        new THREE.BoxGeometry(2.8, 0.82, 1.04)
          .rotateZ(-0.22)
          .translate(halfSpan + 3.6, pillarH + 0.24, 0),
        // Central vertical strut (gakuzuka) + collar rings (daiwa) at pillar tops
        new THREE.BoxGeometry(0.56, 1.85, 0.58).translate(0, pillarH - 1.25, 0),
      ];
      const darkParts = [
        // Deep-anchored black volcanic stone bases (kamebara) wrapping smoothly from y=+1.35 down to y=-7.5!
        new THREE.CylinderGeometry(0.72, 0.94, 1.35 + undergroundExt, 12).translate(
          -halfSpan,
          (1.35 - undergroundExt) * 0.5,
          0
        ),
        new THREE.CylinderGeometry(0.72, 0.94, 1.35 + undergroundExt, 12).translate(
          halfSpan,
          (1.35 - undergroundExt) * 0.5,
          0
        ),
        // Traditional black collar bands (daiwa) around pillar tops
        new THREE.CylinderGeometry(0.56, 0.56, 0.55, 12).translate(-halfSpan, pillarH - 0.75, 0),
        new THREE.CylinderGeometry(0.56, 0.56, 0.55, 12).translate(halfSpan, pillarH - 0.75, 0),
        // Sweeping curved black double-tier roof lintel cap (kasagi) with graceful upturned eaves
        new THREE.BoxGeometry(halfSpan * 2 + 6.2, 0.52, 1.36).translate(0, pillarH + 0.52, 0),
        new THREE.BoxGeometry(3.2, 0.54, 1.38)
          .rotateZ(0.26)
          .translate(-(halfSpan + 4.1), pillarH + 0.98, 0),
        new THREE.BoxGeometry(3.2, 0.54, 1.38)
          .rotateZ(-0.26)
          .translate(halfSpan + 4.1, pillarH + 0.98, 0),
      ];

      // Sleek lacquered black-and-gold Kyoto Shrine Tablet (Gakuzuka Kanji Plaque) instead of boxy yellow block!
      const shrineTabletTex = this.track(
        makeCanvasSignTexture(128, 224, (ctx, w, h) => {
          ctx.fillStyle = '#101218';
          ctx.fillRect(0, 0, w, h);
          ctx.strokeStyle = '#e8b944';
          ctx.lineWidth = 10;
          ctx.strokeRect(8, 8, w - 16, h - 16);
          ctx.strokeStyle = '#8c6214';
          ctx.lineWidth = 3;
          ctx.strokeRect(18, 18, w - 36, h - 36);
          ctx.fillStyle = '#f5cb5c';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.font = '700 40px "Noto Sans SC", serif';
          ctx.fillText('富', w * 0.5, h * 0.25);
          ctx.fillText('士', w * 0.5, h * 0.45);
          ctx.fillText('稲', w * 0.5, h * 0.65);
          ctx.fillText('荷', w * 0.5, h * 0.83);
        })
      );
      const tabletFaceMat = this.track(
        new THREE.MeshStandardMaterial({
          map: shrineTabletTex,
          emissiveMap: shrineTabletTex,
          emissive: new THREE.Color('#ffd87a'),
          emissiveIntensity: 0.45,
          roughness: 0.3,
          metalness: 0.45,
        })
      );
      const plaqueGeo = this.track(new THREE.BoxGeometry(1.15, 1.85, 0.28).translate(0, pillarH - 1.25, 0));

      const toriiRedGeo = this.track(mergeSimpleGeometries(vermilionParts));
      const toriiDarkGeo = this.track(mergeSimpleGeometries(darkParts));

      const redInst = new THREE.InstancedMesh(toriiRedGeo, vermilionMat, toriiSamples.length);
      const darkInst = new THREE.InstancedMesh(toriiDarkGeo, darkStoneMat, toriiSamples.length);
      const plaqueInst = new THREE.InstancedMesh(
        plaqueGeo,
        [darkStoneMat, darkStoneMat, darkStoneMat, darkStoneMat, tabletFaceMat, tabletFaceMat],
        toriiSamples.length
      );
      redInst.castShadow = true;
      redInst.receiveShadow = true;

      const dummy = new THREE.Object3D();
      for (let i = 0; i < toriiSamples.length; i++) {
        const s = toriiSamples[i];
        dummy.position.set(s.pos.x, s.pos.y - 0.15, s.pos.z);
        dummy.rotation.set(0, headingFromVector(s.tangent.x, s.tangent.z), 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        redInst.setMatrixAt(i, dummy.matrix);
        darkInst.setMatrixAt(i, dummy.matrix);
        plaqueInst.setMatrixAt(i, dummy.matrix);
      }
      redInst.instanceMatrix.needsUpdate = true;
      darkInst.instanceMatrix.needsUpdate = true;
      plaqueInst.instanceMatrix.needsUpdate = true;
      kyotoGroup.add(redInst, darkInst, plaqueInst);
    }

    // --- B. GLOWING PAPER LANTERNS (CHOCHIN) ON TIMBER POSTS + WARM TWILIGHT HALO SPRITES ---
    const lanternPositions: Array<{ pos: THREE.Vector3; rotY: number }> = [];
    for (let i = 0; i < mainSamples.length; i += 8) {
      const s = mainSamples[i];
      if (s.biome !== 'kyoto') continue;
      const hdg = headingFromVector(s.tangent.x, s.tangent.z);
      const lat = s.width * 0.5 + 2.4;
      for (const side of [-1, 1]) {
        const lx = s.pos.x + s.right.x * side * lat;
        const lz = s.pos.z + s.right.z * side * lat;
        const ly = getTerrainHeight(lx, lz);
        if (ly > WATER_LEVEL + 0.5) {
          lanternPositions.push({
            pos: new THREE.Vector3(lx, ly, lz),
            rotY: hdg + (side > 0 ? 0 : Math.PI),
          });
        }
      }
    }

    if (lanternPositions.length > 0) {
      const postParts = [
        // Extend lantern post 2.5m downward into hillside embankments so zero posts float
        new THREE.BoxGeometry(0.24, 6.9, 0.24).translate(0, 0.95, 0),
        new THREE.BoxGeometry(1.15, 0.18, 0.18).translate(-0.48, 4.25, 0),
      ];
      const postGeo = this.track(mergeSimpleGeometries(postParts));
      const lanternBodyGeo = this.track(
        new THREE.SphereGeometry(0.46, 10, 8).scale(0.85, 1.38, 0.85).translate(-0.92, 3.55, 0)
      );

      const timberMat = this.track(new THREE.MeshStandardMaterial({ color: '#2b1d15', roughness: 0.85 }));
      const lanternGlowMat = this.createNeonMat('#ff7a24', 2.3, 0.2);

      const postInst = new THREE.InstancedMesh(postGeo, timberMat, lanternPositions.length);
      const lanternInst = new THREE.InstancedMesh(lanternBodyGeo, lanternGlowMat, lanternPositions.length);

      const haloPos = new Float32Array(lanternPositions.length * 3);
      const haloPhases = new Float32Array(lanternPositions.length);
      const dummy = new THREE.Object3D();
      const localLanternOff = new THREE.Vector3(-0.92, 3.55, 0);
      const worldLanternPos = new THREE.Vector3();

      for (let i = 0; i < lanternPositions.length; i++) {
        dummy.position.copy(lanternPositions[i].pos);
        dummy.rotation.set(0, lanternPositions[i].rotY, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        postInst.setMatrixAt(i, dummy.matrix);
        lanternInst.setMatrixAt(i, dummy.matrix);

        worldLanternPos.copy(localLanternOff).applyMatrix4(dummy.matrix);
        haloPos[i * 3 + 0] = worldLanternPos.x;
        haloPos[i * 3 + 1] = worldLanternPos.y;
        haloPos[i * 3 + 2] = worldLanternPos.z;
        haloPhases[i] = i * 0.37;
      }
      postInst.instanceMatrix.needsUpdate = true;
      lanternInst.instanceMatrix.needsUpdate = true;
      kyotoGroup.add(postInst, lanternInst);

      // Soft warm additive candlelight glow halos around every Kyoto Chochin lantern!
      const haloGeo = this.track(new THREE.BufferGeometry());
      haloGeo.setAttribute('position', new THREE.BufferAttribute(haloPos, 3));
      haloGeo.setAttribute('aPhase', new THREE.BufferAttribute(haloPhases, 1));
      this.lanternHaloMat = this.track(
        new THREE.ShaderMaterial({
          vertexShader: LANTERN_HALO_VERT,
          fragmentShader: LANTERN_HALO_FRAG,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          fog: false,
          uniforms: {
            uTime: { value: 0 },
            uOpacity: { value: 0.65 },
          },
        })
      );
      const haloPts = new THREE.Points(haloGeo, this.lanternHaloMat);
      kyotoGroup.add(haloPts);
    }

    // --- C. TOWERING EMERALD BAMBOO GROVES IN KYOTO VALLEY (~1000 STALKS) ---
    const rng = makeRng(77112026);
    const bambooMats: THREE.Matrix4[] = [];
    const bambooColors: THREE.Color[] = [];
    // Vibrant lifted jade-emerald palette so bamboo groves shimmer richly in dawn/sunset light!
    const bambooPalette = [
      new THREE.Color('#429e52'),
      new THREE.Color('#56b862'),
      new THREE.Color('#348746'),
      new THREE.Color('#6ec96c'),
    ];
    const dummy = new THREE.Object3D();

    // Cluster dense emerald bamboo groves tightly along Kyoto roadsides & hillsides
    for (let i = 0; i < mainSamples.length; i += 4) {
      const s = mainSamples[i];
      if (s.biome !== 'kyoto') continue;
      for (const side of [-1, 1]) {
        const groveBaseLat = s.width * 0.5 + 6.5 + rng() * 24;
        const gx = s.pos.x + s.right.x * side * groveBaseLat;
        const gz = s.pos.z + s.right.z * side * groveBaseLat;
        // 7-10 tightly clustered bamboo stalks per clump
        const stalks = 7 + Math.floor(rng() * 4);
        for (let k = 0; k < stalks; k++) {
          if (bambooMats.length >= 1050) break;
          const bx = gx + (rng() - 0.5) * 9.0;
          const bz = gz + (rng() - 0.5) * 9.0;
          const surf = queryWorldSurface(bx, bz);
          if (surf.distToRoadCenter < surf.roadWidth * 0.5 + 4.8 || surf.groundY < WATER_LEVEL + 1.0) {
            continue;
          }
          const h = 12 + rng() * 14;
          const rad = 0.75 + rng() * 0.5;
          dummy.position.set(bx, surf.groundY - 0.3, bz);
          dummy.rotation.set((rng() - 0.5) * 0.14, rng() * Math.PI * 2, (rng() - 0.5) * 0.14);
          dummy.scale.set(rad, h, rad);
          dummy.updateMatrix();
          bambooMats.push(dummy.matrix.clone());
          bambooColors.push(bambooPalette[Math.floor(rng() * bambooPalette.length)]);
        }
      }
    }

    if (bambooMats.length > 0) {
      const stalkGeo = this.track(new THREE.CylinderGeometry(0.11, 0.16, 1.0, 5).translate(0, 0.5, 0));
      const leafGeo = this.track(
        mergeSimpleGeometries([
          new THREE.ConeGeometry(0.95, 0.24, 5).translate(0.35, 0.92, 0.15),
          new THREE.ConeGeometry(0.85, 0.22, 5).translate(-0.32, 0.84, -0.22),
          new THREE.ConeGeometry(0.75, 0.2, 5).translate(0.1, 0.98, -0.28),
        ])
      );
      const bambooMat = this.track(
        new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.58, metalness: 0.04 })
      );
      const stalkInst = new THREE.InstancedMesh(stalkGeo, bambooMat, bambooMats.length);
      const leafInst = new THREE.InstancedMesh(leafGeo, bambooMat, bambooMats.length);
      stalkInst.castShadow = true;

      for (let i = 0; i < bambooMats.length; i++) {
        stalkInst.setMatrixAt(i, bambooMats[i]);
        stalkInst.setColorAt(i, bambooColors[i]);
        leafInst.setMatrixAt(i, bambooMats[i]);
        leafInst.setColorAt(i, bambooColors[i]);
      }
      stalkInst.instanceMatrix.needsUpdate = true;
      leafInst.instanceMatrix.needsUpdate = true;
      if (stalkInst.instanceColor) stalkInst.instanceColor.needsUpdate = true;
      if (leafInst.instanceColor) leafInst.instanceColor.needsUpdate = true;
      kyotoGroup.add(stalkInst, leafInst);
    }

    // --- D. ICONIC 5-TIERED JAPANESE PAGODA (GOJUNOTO) OVERLOOKING KYOTO VALLEY ---
    const pagX = -670;
    const pagZ = -130;
    const pagY = getTerrainHeight(pagX, pagZ);
    const pagoda = new THREE.Group();
    pagoda.position.set(pagX, pagY - 0.5, pagZ);
    kyotoGroup.add(pagoda);

    const roofTileMat = this.track(
      new THREE.MeshStandardMaterial({ color: '#212733', roughness: 0.52, metalness: 0.24 })
    );
    const shojiGlowMat = this.createNeonMat('#ffaa44', 1.65, 0);

    // Stone temple plinth
    const plinth = new THREE.Mesh(this.track(new THREE.BoxGeometry(20, 3.2, 20)), darkStoneMat);
    plinth.position.y = 1.6;
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    pagoda.add(plinth);

    let curY = 3.2;
    for (let tier = 0; tier < 5; tier++) {
      const shrink = Math.pow(0.84, tier);
      const coreW = 11.5 * shrink;
      const coreH = 5.4 * (0.94 - tier * 0.04);
      const roofW = 19.5 * shrink;

      // Vermilion frame + glowing warm shoji screen walls
      const core = new THREE.Mesh(this.track(new THREE.BoxGeometry(coreW, coreH, coreW)), vermilionMat);
      core.position.y = curY + coreH * 0.5;
      core.castShadow = true;
      pagoda.add(core);

      const windowBand = new THREE.Mesh(
        this.track(new THREE.BoxGeometry(coreW + 0.16, coreH * 0.48, coreW * 0.72)),
        shojiGlowMat
      );
      windowBand.position.y = curY + coreH * 0.5;
      pagoda.add(windowBand);

      const windowBand2 = new THREE.Mesh(
        this.track(new THREE.BoxGeometry(coreW * 0.72, coreH * 0.48, coreW + 0.16)),
        shojiGlowMat
      );
      windowBand2.position.y = curY + coreH * 0.5;
      pagoda.add(windowBand2);

      // Wide sweeping pyramidal Japanese tiled eave roof
      const roof = new THREE.Mesh(
        this.track(new THREE.ConeGeometry(roofW * 0.75, 2.9 * shrink, 4)),
        roofTileMat
      );
      roof.position.y = curY + coreH + 1.15 * shrink;
      roof.rotation.y = Math.PI * 0.25;
      roof.castShadow = true;
      pagoda.add(roof);

      curY += coreH + 1.35 * shrink;
    }

    // Golden Buddhist temple spire (Sorin)
    const spire = new THREE.Mesh(this.track(new THREE.CylinderGeometry(0.18, 0.55, 11.5, 8)), goldPlaqueMat);
    spire.position.y = curY + 5.8;
    pagoda.add(spire);
  }

  // -------------------------------------------------------------------------
  // 4. INSTANCED SAKURA TREES, AUTUMN MAPLES, CEDAR PINES & TOUGE SAFETY PROPS
  // -------------------------------------------------------------------------
  private buildInstancedForestAndTougeProps(): void {
    const forestGroup = new THREE.Group();
    forestGroup.name = 'JapaneseForestAndTouge';
    this.group.add(forestGroup);

    const rng = makeRng(20260919);
    const sakuraXforms: Array<{ m: THREE.Matrix4; c: THREE.Color }> = [];
    const mapleXforms: Array<{ m: THREE.Matrix4; c: THREE.Color }> = [];
    const cedarXforms: Array<{ m: THREE.Matrix4; c: THREE.Color }> = [];

    // Subtle luminous tints multiplied over our painterly dappled blossom/maple CanvasTextures (avoids double-saturation!)
    const sakuraColors = [
      new THREE.Color('#fff5fa'),
      new THREE.Color('#ffe4f0'),
      new THREE.Color('#ffd4e6'),
      new THREE.Color('#ffffff'),
      new THREE.Color('#f7dce8'),
    ];
    const mapleColors = [
      new THREE.Color('#fff0e4'),
      new THREE.Color('#ffd8c2'),
      new THREE.Color('#ffe6b8'),
      new THREE.Color('#ffcab8'),
      new THREE.Color('#f5d5c6'),
    ];
    const cedarColors = [
      new THREE.Color('#2d6140'),
      new THREE.Color('#36724b'),
      new THREE.Color('#255336'),
      new THREE.Color('#3f7d52'),
    ];

    const dummy = new THREE.Object3D();

    const tryAddTree = (
      x: number,
      z: number,
      kind: 'sakura' | 'maple' | 'cedar',
      minRoadMargin: number,
      scaleMul = 1.0
    ): void => {
      if (Math.abs(x) > 1680 || Math.abs(z) > 1680) return;
      if (isNearDangerSignZone(x, z)) return;
      const surf = queryWorldSurface(x, z);
      if (surf.groundY < WATER_LEVEL + 1.6 || surf.groundY > 118) return;
      if (surf.distToRoadCenter < surf.roadWidth * 0.5 + minRoadMargin) return;
      // Avoid Ferris wheel footprint & Festival core runway
      if (Math.hypot(x - 108, z - 212) < 42) return;
      if (Math.hypot(x - 0, z - 260) < 44) return;
      if (Math.hypot(x + 670, z + 130) < 28) return; // Pagoda hilltop

      const s = (0.82 + rng() * 0.65) * scaleMul;
      dummy.position.set(x, surf.groundY - 0.35, z);
      dummy.rotation.set((rng() - 0.5) * 0.08, rng() * Math.PI * 2, (rng() - 0.5) * 0.08);
      dummy.scale.set(s, s * (0.9 + rng() * 0.25), s);
      dummy.updateMatrix();

      if (kind === 'sakura') {
        sakuraXforms.push({ m: dummy.matrix.clone(), c: sakuraColors[Math.floor(rng() * sakuraColors.length)] });
      } else if (kind === 'maple') {
        mapleXforms.push({ m: dummy.matrix.clone(), c: mapleColors[Math.floor(rng() * mapleColors.length)] });
      } else {
        cedarXforms.push({ m: dummy.matrix.clone(), c: cedarColors[Math.floor(rng() * cedarColors.length)] });
      }
    };

    // Pass 1: Scenic Hero Roadside Sakura & Momiji lining Hakone Touge, Festival Boulevard & Kyoto!
    for (const road of [ROADS.main_loop, ROADS.touge_drift_cut]) {
      const stride = road.id === 'touge_drift_cut' ? 5 : 9;
      for (let i = 0; i < road.samples.length; i += stride) {
        const s = road.samples[i];
        if (s.isBridge) continue;
        for (const side of [-1, 1]) {
          if (rng() > 0.72) continue;
          const dist = s.width * 0.5 + 5.8 + rng() * 18.0;
          const tx = s.pos.x + s.right.x * side * dist;
          const tz = s.pos.z + s.right.z * side * dist;

          if (s.biome === 'hakone') {
            const r = rng();
            tryAddTree(tx, tz, r < 0.56 ? 'sakura' : r < 0.84 ? 'maple' : 'cedar', 4.8, 1.15);
          } else if (s.biome === 'festival') {
            tryAddTree(tx, tz, 'sakura', 6.5, 1.12);
          } else if (s.biome === 'kyoto') {
            if (rng() < 0.65) tryAddTree(tx, tz, rng() < 0.55 ? 'maple' : 'sakura', 5.5, 1.05);
          }
        }
      }
    }

    // Pass 2: Broad Scenic Japanese Forest Blanket across Hakone Mountains, Kyoto Hills & Outer Ridges
    for (let i = 0; i < 1650; i++) {
      const x = (rng() - 0.5) * 2950;
      const z = (rng() - 0.5) * 2950;
      const biome = getBiomeAt(x, z);
      const r = rng();

      if (biome === 'hakone') {
        if (r < 0.34 && sakuraXforms.length < 440) {
          tryAddTree(x, z, 'sakura', 7.5, 1.18);
        } else if (r < 0.56 && mapleXforms.length < 280) {
          tryAddTree(x, z, 'maple', 7.5, 1.15);
        } else if (cedarXforms.length < 520) {
          tryAddTree(x, z, 'cedar', 8.0, 1.35);
        }
      } else if (biome === 'kyoto') {
        if (r < 0.42 && mapleXforms.length < 280) {
          tryAddTree(x, z, 'maple', 7.5, 1.1);
        } else if (r < 0.72 && cedarXforms.length < 520) {
          tryAddTree(x, z, 'cedar', 8.0, 1.25);
        } else if (sakuraXforms.length < 440) {
          tryAddTree(x, z, 'sakura', 7.5, 1.05);
        }
      } else if (biome === 'festival') {
        if (r < 0.4 && sakuraXforms.length < 440) {
          tryAddTree(x, z, 'sakura', 12.0, 1.05);
        }
      } else if (cedarXforms.length < 520) {
        tryAddTree(x, z, 'cedar', 9.0, 1.2);
      }
    }

    const trunkMat = this.track(
      new THREE.MeshStandardMaterial({ color: '#3d2c25', roughness: 0.96, metalness: 0.0 })
    );

    // Procedural matte painterly blossom/leaf dappled CanvasTexture so Sakura & Momiji canopies look lush & soft (ZERO plastic balloons!)
    const makePainterlyFoliageTex = (
      baseBg: string,
      palette: string[],
      seedVal: number
    ): THREE.CanvasTexture => {
      const fRng = makeRng(seedVal);
      return this.track(
        makeCanvasSignTexture(256, 256, (ctx, w, h) => {
          ctx.fillStyle = baseBg;
          ctx.fillRect(0, 0, w, h);
          // Paint hundreds of overlapping organic soft blossom/leaf brush dabs with depth shading
          for (let i = 0; i < 680; i++) {
            const x = fRng() * w;
            const y = fRng() * h;
            const rx = 5 + fRng() * 14;
            const ry = 4 + fRng() * 11;
            const rot = fRng() * Math.PI * 2;
            ctx.save();
            ctx.translate(x, y);
            ctx.rotate(rot);
            ctx.fillStyle = palette[Math.floor(fRng() * palette.length)];
            ctx.globalAlpha = 0.42 + fRng() * 0.48;
            ctx.beginPath();
            ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }
          // Subtle dark twig shadow accents for inner depth
          ctx.globalAlpha = 0.16;
          ctx.strokeStyle = '#2e1620';
          ctx.lineWidth = 2;
          for (let i = 0; i < 36; i++) {
            ctx.beginPath();
            const sx = fRng() * w;
            const sy = fRng() * h;
            ctx.moveTo(sx, sy);
            ctx.lineTo(sx + (fRng() - 0.5) * 42, sy + (fRng() - 0.5) * 42);
            ctx.stroke();
          }
        })
      );
    };

    const sakuraFoliageTex = makePainterlyFoliageTex(
      '#d97ea8',
      ['#ffeef6', '#ffd0e6', '#ff9ec8', '#e66c9e', '#b84b7a', '#ffffff'],
      44102
    );
    sakuraFoliageTex.wrapS = THREE.RepeatWrapping;
    sakuraFoliageTex.wrapT = THREE.RepeatWrapping;

    const mapleFoliageTex = makePainterlyFoliageTex(
      '#a8251a',
      ['#ff6d24', '#f23d1d', '#d41b1b', '#ffaa2b', '#871616', '#ffd25c'],
      88214
    );
    mapleFoliageTex.wrapS = THREE.RepeatWrapping;
    mapleFoliageTex.wrapT = THREE.RepeatWrapping;

    // Helper to build lush, ruffled 15-cluster organic painterly deciduous trees (Sakura / Momiji) with baked canopy AO!
    const buildBroadleafLayer = (
      list: Array<{ m: THREE.Matrix4; c: THREE.Color }>,
      foliageTex: THREE.CanvasTexture,
      emissiveHex: string,
      emissiveInt: number,
      seedBase: number
    ): void => {
      if (list.length === 0) return;

      // Gnarled spreading Japanese cherry/maple trunk + 5 sculpted reaching branches (extended -1.5m into slope!)
      const trunkGeo = this.track(
        mergeSimpleGeometries([
          new THREE.CylinderGeometry(0.32, 0.62, 5.8, 7).translate(0, 1.4, 0),
          new THREE.CylinderGeometry(0.14, 0.28, 3.6, 5).rotateZ(0.58).rotateY(0.2).translate(-1.25, 4.7, 0.35),
          new THREE.CylinderGeometry(0.14, 0.26, 3.5, 5).rotateZ(-0.54).rotateY(-0.3).translate(1.25, 4.6, -0.45),
          new THREE.CylinderGeometry(0.13, 0.24, 3.2, 5).rotateX(0.52).translate(0.2, 4.5, 1.15),
          new THREE.CylinderGeometry(0.12, 0.23, 3.1, 5).rotateX(-0.55).translate(-0.3, 4.6, -1.15),
          new THREE.CylinderGeometry(0.12, 0.22, 2.8, 5).rotateZ(0.22).translate(-0.2, 5.4, 0.1),
        ])
      );

      // 15 varied asymmetrically layered & organically ruffled sub-clusters (replaces plastic balloon spheres!)
      const puffSpecs: Array<[number, number, number, number, number, number]> = [
        // [x, y, z, rx, ry, rz] — airy spreading tiered Japanese cherry silhouette!
        [0.0, 7.6, 0.0, 2.0, 1.15, 1.9],
        [-2.35, 6.2, 0.75, 1.95, 1.05, 1.75],
        [2.3, 6.3, -0.65, 1.9, 1.05, 1.8],
        [0.55, 6.1, 2.25, 1.85, 1.0, 1.75],
        [-0.65, 6.2, -2.15, 1.85, 1.02, 1.7],
        [-3.45, 5.15, -0.55, 1.55, 0.85, 1.45],
        [3.35, 5.25, 0.95, 1.55, 0.85, 1.5],
        [1.95, 5.3, 2.25, 1.45, 0.82, 1.4],
        [-1.85, 5.2, -2.2, 1.45, 0.82, 1.45],
        [-1.35, 7.35, -1.05, 1.55, 0.95, 1.5],
        [1.45, 7.25, 1.1, 1.5, 0.92, 1.45],
        [0.15, 8.45, -0.25, 1.45, 0.88, 1.4],
        [-2.65, 6.8, 1.75, 1.25, 0.76, 1.25],
        [2.65, 6.7, -1.75, 1.25, 0.78, 1.25],
        [0.0, 5.35, 0.1, 1.75, 0.85, 1.75],
      ];

      const pRng = makeRng(seedBase);
      const puffGeos: THREE.BufferGeometry[] = [];
      for (let p = 0; p < puffSpecs.length; p++) {
        const [px, py, pz, rx, ry, rz] = puffSpecs[p];
        const g = new THREE.IcosahedronGeometry(1.0, 1);
        const posAttr = g.attributes.position as THREE.BufferAttribute;
        // Organically ruffle every vertex so clusters read as airy feathery blossom sprays, NEVER smooth balls!
        for (let vi = 0; vi < posAttr.count; vi++) {
          const vx = posAttr.getX(vi);
          const vy = posAttr.getY(vi);
          const vz = posAttr.getZ(vi);
          const ruffle =
            0.84 +
            0.28 * Math.sin(vx * 5.2 + p * 1.7) * Math.cos(vz * 4.7 - p) +
            0.16 * Math.sin(vy * 6.3 + vx * 3.1);
          // Flatten underside slightly like authentic horizontal Japanese cherry boughs
          const flatBot = vy < 0 ? 0.78 : 1.06;
          posAttr.setXYZ(vi, vx * rx * ruffle + px, vy * ry * ruffle * flatBot + py, vz * rz * ruffle + pz);
        }
        g.computeVertexNormals();
        puffGeos.push(g);
        void pRng;
      }

      const canopyGeo = this.track(mergeSimpleGeometries(puffGeos));

      // Bake soft vertical + radial canopy Ambient Occlusion into vertex colors (deep shaded undersides, sunlit tops!)
      const cPos = canopyGeo.attributes.position as THREE.BufferAttribute;
      const cNorm = canopyGeo.attributes.normal as THREE.BufferAttribute;
      const aoColors = new Float32Array(cPos.count * 3);
      for (let i = 0; i < cPos.count; i++) {
        const y = cPos.getY(i);
        const ny = cNorm.getY(i);
        const heightAo = THREE.MathUtils.clamp((y - 4.3) / 4.5, 0, 1);
        const upAo = ny * 0.5 + 0.5;
        const shade = 0.52 + 0.48 * (heightAo * 0.62 + upAo * 0.38);
        // Slightly cooler shadow tone underneath, crisp luminous blossom highlight on top
        aoColors[i * 3 + 0] = Math.min(1.0, shade * 1.03);
        aoColors[i * 3 + 1] = shade * 0.96;
        aoColors[i * 3 + 2] = Math.min(1.0, shade * 1.02);
      }
      canopyGeo.setAttribute('color', new THREE.BufferAttribute(aoColors, 3));

      const canopyMat = this.track(
        new THREE.MeshStandardMaterial({
          color: '#ffffff',
          map: foliageTex,
          vertexColors: true,
          emissive: new THREE.Color(emissiveHex),
          emissiveIntensity: emissiveInt,
          roughness: 0.96, // Completely matte organic blossoms — ZERO plastic shine!
          metalness: 0.0,
          envMapIntensity: 0.45,
        })
      );

      const tInst = new THREE.InstancedMesh(trunkGeo, trunkMat, list.length);
      const cInst = new THREE.InstancedMesh(canopyGeo, canopyMat, list.length);
      tInst.castShadow = true;
      cInst.castShadow = true;
      cInst.receiveShadow = true;

      for (let i = 0; i < list.length; i++) {
        tInst.setMatrixAt(i, list[i].m);
        cInst.setMatrixAt(i, list[i].m);
        cInst.setColorAt(i, list[i].c);
      }
      tInst.instanceMatrix.needsUpdate = true;
      cInst.instanceMatrix.needsUpdate = true;
      if (cInst.instanceColor) cInst.instanceColor.needsUpdate = true;
      forestGroup.add(tInst, cInst);
    };

    // Painterly Sakura cherry blossoms & crimson Momiji autumn maples!
    buildBroadleafLayer(sakuraXforms, sakuraFoliageTex, '#4a1b34', 0.14, 12345);
    buildBroadleafLayer(mapleXforms, mapleFoliageTex, '#3a0d08', 0.10, 67890);

    // Towering tiered Japanese Cedar (Sugi) Pines
    if (cedarXforms.length > 0) {
      const cTrunkGeo = this.track(new THREE.CylinderGeometry(0.24, 0.45, 5.0, 6).translate(0, 2.5, 0));
      const cCrownGeo = this.track(
        mergeSimpleGeometries([
          new THREE.ConeGeometry(3.4, 6.2, 7).translate(0, 6.2, 0),
          new THREE.ConeGeometry(2.7, 5.6, 7).translate(0, 9.6, 0),
          new THREE.ConeGeometry(1.9, 4.8, 7).translate(0, 12.6, 0),
        ])
      );
      const cedarMat = this.track(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.88 }));

      const ctInst = new THREE.InstancedMesh(cTrunkGeo, trunkMat, cedarXforms.length);
      const ccInst = new THREE.InstancedMesh(cCrownGeo, cedarMat, cedarXforms.length);
      ccInst.castShadow = true;
      ccInst.receiveShadow = true;

      for (let i = 0; i < cedarXforms.length; i++) {
        ctInst.setMatrixAt(i, cedarXforms[i].m);
        ccInst.setMatrixAt(i, cedarXforms[i].m);
        ccInst.setColorAt(i, cedarXforms[i].c);
      }
      ctInst.instanceMatrix.needsUpdate = true;
      ccInst.instanceMatrix.needsUpdate = true;
      if (ccInst.instanceColor) ccInst.instanceColor.needsUpdate = true;
      forestGroup.add(ctInst, ccInst);
    }

    // --- TOUGE HAIRPIN SAFETY MIRRORS & GLOWING CHEVRON TURN WARNING BOARDS ---
    const mirrorMats: THREE.Matrix4[] = [];
    const chevronMats: THREE.Matrix4[] = [];

    for (const road of [ROADS.touge_drift_cut, ROADS.main_loop]) {
      const samples = road.samples;
      for (let i = 4; i < samples.length - 4; i += 4) {
        const s = samples[i];
        if (s.biome !== 'hakone') continue;

        const prev = samples[i - 4];
        const next = samples[i + 4];
        const turnDot = (next.tangent.x - prev.tangent.x) * s.right.x + (next.tangent.z - prev.tangent.z) * s.right.z;
        const absTurn = Math.abs(turnDot);

        if (absTurn > 0.16) {
          // Outer curve side is opposite to turn direction
          const outerSide = turnDot > 0 ? -1 : 1;
          const lat = s.width * 0.5 + 2.15;
          const px = s.pos.x + s.right.x * outerSide * lat;
          const pz = s.pos.z + s.right.z * outerSide * lat;
          const py = getTerrainHeight(px, pz);
          const hdg = headingFromVector(s.tangent.x, s.tangent.z);

          dummy.position.set(px, py, pz);
          dummy.rotation.set(0, hdg + (outerSide > 0 ? -0.35 : 0.35), 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          chevronMats.push(dummy.matrix.clone());

          if (absTurn > 0.36 && i % 8 === 0) {
            mirrorMats.push(dummy.matrix.clone());
          }
        }
      }
    }

    if (chevronMats.length > 0) {
      const chevTex = this.track(
        makeCanvasSignTexture(128, 128, (ctx, w, h) => {
          ctx.fillStyle = '#14171f';
          ctx.fillRect(0, 0, w, h);
          ctx.fillStyle = '#ffbe1a';
          ctx.beginPath();
          ctx.moveTo(22, 16);
          ctx.lineTo(74, 16);
          ctx.lineTo(112, h * 0.5);
          ctx.lineTo(74, h - 16);
          ctx.lineTo(22, h - 16);
          ctx.lineTo(60, h * 0.5);
          ctx.closePath();
          ctx.fill();
        })
      );
      const chevMat = this.track(
        new THREE.MeshStandardMaterial({
          map: chevTex,
          emissiveMap: chevTex,
          emissive: new THREE.Color('#ffbe1a'),
          emissiveIntensity: 0.95,
          roughness: 0.3,
        })
      );
      this.animatedNeonMaterials.push({ mat: chevMat, baseIntensity: 0.95 });

      const chevBoardGeo = this.track(new THREE.BoxGeometry(1.15, 1.15, 0.14).translate(0, 1.9, 0));
      const chevPoleGeo = this.track(new THREE.CylinderGeometry(0.06, 0.06, 1.9, 6).translate(0, 0.95, 0));
      const steelMat = this.track(new THREE.MeshStandardMaterial({ color: '#8892a4', metalness: 0.7, roughness: 0.4 }));

      const bInst = new THREE.InstancedMesh(chevBoardGeo, chevMat, chevronMats.length);
      const pInst = new THREE.InstancedMesh(chevPoleGeo, steelMat, chevronMats.length);
      for (let i = 0; i < chevronMats.length; i++) {
        bInst.setMatrixAt(i, chevronMats[i]);
        pInst.setMatrixAt(i, chevronMats[i]);
      }
      bInst.instanceMatrix.needsUpdate = true;
      pInst.instanceMatrix.needsUpdate = true;
      forestGroup.add(bInst, pInst);
    }

    if (mirrorMats.length > 0) {
      // Iconic Japanese Touge Orange-Rimmed Convex Mirror Pole!
      const mPoleGeo = this.track(new THREE.CylinderGeometry(0.08, 0.09, 3.6, 8).translate(0, 1.8, 0));
      const mRimGeo = this.track(
        new THREE.CylinderGeometry(0.62, 0.62, 0.14, 16).rotateX(Math.PI * 0.5).translate(0, 3.55, 0.08)
      );
      const mGlassGeo = this.track(new THREE.CircleGeometry(0.52, 16).translate(0, 3.55, 0.16));

      const yellowPoleMat = this.track(new THREE.MeshStandardMaterial({ color: '#e6b822', roughness: 0.45 }));
      const orangeRimMat = this.track(
        new THREE.MeshStandardMaterial({
          color: '#ff5511',
          emissive: new THREE.Color('#cc3300'),
          emissiveIntensity: 0.45,
          roughness: 0.35,
        })
      );
      const mirrorGlassMat = this.track(
        new THREE.MeshStandardMaterial({
          color: '#e0f0ff',
          metalness: 0.98,
          roughness: 0.05,
          side: THREE.DoubleSide,
        })
      );

      const mpInst = new THREE.InstancedMesh(mPoleGeo, yellowPoleMat, mirrorMats.length);
      const mrInst = new THREE.InstancedMesh(mRimGeo, orangeRimMat, mirrorMats.length);
      const mgInst = new THREE.InstancedMesh(mGlassGeo, mirrorGlassMat, mirrorMats.length);

      for (let i = 0; i < mirrorMats.length; i++) {
        mpInst.setMatrixAt(i, mirrorMats[i]);
        mrInst.setMatrixAt(i, mirrorMats[i]);
        mgInst.setMatrixAt(i, mirrorMats[i]);
      }
      mpInst.instanceMatrix.needsUpdate = true;
      mrInst.instanceMatrix.needsUpdate = true;
      mgInst.instanceMatrix.needsUpdate = true;
      forestGroup.add(mpInst, mrInst, mgInst);
    }
  }

  // -------------------------------------------------------------------------
  // 5. GPU-DRIFTING SAKURA PETALS SYSTEM (2,400 PETALS, 1 DRAW CALL!)
  // -------------------------------------------------------------------------
  private buildSakuraPetalsSystem(): void {
    const count = 2400;
    const baseGeo = new THREE.PlaneGeometry(1, 0.62);
    const instGeo = this.track(new THREE.InstancedBufferGeometry());
    instGeo.index = baseGeo.index;
    instGeo.attributes.position = baseGeo.attributes.position;
    baseGeo.dispose();

    const offsets = new Float32Array(count * 3);
    const seeds = new Float32Array(count * 3);
    const rng = makeRng(559922);

    for (let i = 0; i < count; i++) {
      offsets[i * 3 + 0] = (rng() - 0.5) * 120;
      offsets[i * 3 + 1] = (rng() - 0.5) * 34;
      offsets[i * 3 + 2] = (rng() - 0.5) * 120;
      seeds[i * 3 + 0] = rng();
      seeds[i * 3 + 1] = rng();
      seeds[i * 3 + 2] = rng();
    }

    instGeo.setAttribute('aOffset', new THREE.InstancedBufferAttribute(offsets, 3));
    instGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 3));
    instGeo.instanceCount = count;

    this.sakuraPetalsMat = this.track(
      new THREE.ShaderMaterial({
        vertexShader: SAKURA_PETAL_VERT,
        fragmentShader: SAKURA_PETAL_FRAG,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        fog: false,
        uniforms: {
          uCameraPos: { value: new THREE.Vector3() },
          uTime: { value: 0 },
          uVisibility: { value: 1.0 },
        },
      })
    );

    const mesh = new THREE.Mesh(instGeo, this.sakuraPetalsMat);
    mesh.frustumCulled = false;
    mesh.renderOrder = 15;
    this.group.add(mesh);
  }

  // -------------------------------------------------------------------------
  // 6. FESTIVAL CELEBRATORY FIREWORKS SYSTEM (1 DRAW CALL!)
  // -------------------------------------------------------------------------
  private buildFireworksSystem(): void {
    const burstCenters: Array<{ pos: [number, number, number]; colorA: string; colorB: string; phase: number }> = [
      { pos: [-135, 165, 55], colorA: '#ff369b', colorB: '#ffb84d', phase: 0.0 },
      { pos: [195, 155, 115], colorA: '#00f0ff', colorB: '#a66bff', phase: 0.34 },
      { pos: [25, 185, -45], colorA: '#ff85c0', colorB: '#ffe26a', phase: 0.67 },
    ];

    const perBurst = 180;
    const total = burstCenters.length * perBurst;
    const positions = new Float32Array(total * 3);
    const origins = new Float32Array(total * 3);
    const velocities = new Float32Array(total * 3);
    const colors = new Float32Array(total * 3);
    const phases = new Float32Array(total);

    const rng = makeRng(991044);
    const cA = new THREE.Color();
    const cB = new THREE.Color();
    const cMix = new THREE.Color();

    let idx = 0;
    for (const b of burstCenters) {
      cA.set(b.colorA);
      cB.set(b.colorB);
      for (let i = 0; i < perBurst; i++) {
        // Uniform spherical chrysanthemum shell distribution
        const u = rng() * 2 - 1;
        const theta = rng() * Math.PI * 2;
        const rad = Math.sqrt(Math.max(0, 1 - u * u));
        const speed = 28 + rng() * 34;

        positions[idx * 3 + 0] = b.pos[0];
        positions[idx * 3 + 1] = b.pos[1];
        positions[idx * 3 + 2] = b.pos[2];

        origins[idx * 3 + 0] = b.pos[0];
        origins[idx * 3 + 1] = b.pos[1];
        origins[idx * 3 + 2] = b.pos[2];

        velocities[idx * 3 + 0] = rad * Math.cos(theta) * speed;
        velocities[idx * 3 + 1] = u * speed;
        velocities[idx * 3 + 2] = rad * Math.sin(theta) * speed;

        cMix.copy(cA).lerp(cB, rng());
        colors[idx * 3 + 0] = cMix.r;
        colors[idx * 3 + 1] = cMix.g;
        colors[idx * 3 + 2] = cMix.b;

        phases[idx] = b.phase;
        idx++;
      }
    }

    const geo = this.track(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aOrigin', new THREE.BufferAttribute(origins, 3));
    geo.setAttribute('aVelocity', new THREE.BufferAttribute(velocities, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

    this.fireworksMat = this.track(
      new THREE.ShaderMaterial({
        vertexShader: FIREWORK_VERT,
        fragmentShader: FIREWORK_FRAG,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        fog: false,
        uniforms: {
          uTime: { value: 0 },
          uIntensity: { value: 0.9 },
        },
      })
    );

    const pts = new THREE.Points(geo, this.fireworksMat);
    pts.frustumCulled = false;
    pts.renderOrder = 18;
    this.group.add(pts);
  }

  update(
    dt: number,
    elapsedTime: number,
    cameraPos: THREE.Vector3,
    radioBeatPhase: number,
    neonIntensity: number,
    sakuraVisibility: number,
    nightFactor: number,
    fogColor: THREE.Color,
    fogDensity: number
  ): void {
    // Smooth rhythmic beat pulse synced to Horizon Radio BPM
    const beatPulse = Math.pow(Math.max(0, 1 - ((radioBeatPhase % 1) + 1) % 1), 2.4);

    // Rotate giant Festival Ferris Wheel + keep cabins hanging upright!
    if (this.ferrisWheelRotor) {
      this.ferrisWheelRotor.rotation.z += dt * 0.14;
      const counterZ = -this.ferrisWheelRotor.rotation.z;
      for (let i = 0; i < this.ferrisCabins.length; i++) {
        this.ferrisCabins[i].rotation.z = counterZ;
      }
    }

    // Scale neon materials smoothly with weather neonIntensity & radio beat pulse
    const neonScale = Math.max(0.25, neonIntensity);
    for (let i = 0; i < this.animatedNeonMaterials.length; i++) {
      const item = this.animatedNeonMaterials[i];
      item.mat.emissiveIntensity = item.baseIntensity * neonScale;
    }
    for (let i = 0; i < this.beatPulseMaterials.length; i++) {
      const item = this.beatPulseMaterials[i];
      item.mat.emissiveIntensity = (item.base + item.boost * beatPulse) * neonScale;
    }

    // Animate Festival Main Archway vertical equalizer bars
    for (let i = 0; i < this.eqBars.length; i++) {
      const b = this.eqBars[i];
      const wave = 0.55 + 0.45 * Math.sin(elapsedTime * 5.2 + b.phase);
      b.mesh.scale.y = b.baseScaleY * (0.45 + 0.55 * wave + beatPulse * 0.45);
    }

    // Sweep volumetric Festival sky searchlight cones
    const searchOpacity = THREE.MathUtils.clamp((0.12 + nightFactor * 0.24 + beatPulse * 0.08) * neonScale, 0.04, 0.36);
    for (let i = 0; i < this.searchlights.length; i++) {
      const sl = this.searchlights[i];
      sl.pivot.rotation.y = sl.baseYaw + Math.sin(elapsedTime * sl.speed + sl.phase) * 0.72;
      sl.pivot.rotation.z = Math.cos(elapsedTime * sl.speed * 0.75 + sl.phase) * sl.basePitch;
      sl.mat.uniforms.uOpacity.value = searchOpacity;
    }

    // Pulse red aviation warning beacons atop Wangan Bridge towers & Tokyo Tower
    const beaconPulse = 0.35 + 2.85 * Math.pow(Math.sin(elapsedTime * 2.4) * 0.5 + 0.5, 4.0);
    for (let i = 0; i < this.aviationBeacons.length; i++) {
      this.aviationBeacons[i].emissiveIntensity = beaconPulse;
    }

    // Update GPU Sakura Petals
    if (this.sakuraPetalsMat) {
      this.sakuraPetalsMat.uniforms.uCameraPos.value.copy(cameraPos);
      this.sakuraPetalsMat.uniforms.uTime.value = elapsedTime;
      this.sakuraPetalsMat.uniforms.uVisibility.value = sakuraVisibility;
    }

    // Update Festival Fireworks (vivid at dusk/sunset/night, subtle at midday)
    if (this.fireworksMat) {
      this.fireworksMat.uniforms.uTime.value = elapsedTime;
      this.fireworksMat.uniforms.uIntensity.value = THREE.MathUtils.clamp(
        0.15 + nightFactor * 0.85 + (neonIntensity > 0.7 ? 0.35 : 0),
        0.12,
        1.15
      );
    }

    // Update Tokyo Bay Skyline windows & fog match
    if (this.skylineMat) {
      this.skylineMat.uniforms.uNeonIntensity.value = neonIntensity;
      this.skylineMat.uniforms.uTime.value = elapsedTime;
      this.skylineMat.uniforms.uFogColor.value.copy(fogColor);
      this.skylineMat.uniforms.uFogDensity.value = fogDensity;
    }

    // Update Kyoto warm Chochin lantern glow halos
    if (this.lanternHaloMat) {
      this.lanternHaloMat.uniforms.uTime.value = elapsedTime;
      this.lanternHaloMat.uniforms.uOpacity.value = THREE.MathUtils.clamp(
        0.22 + nightFactor * 0.62 + neonIntensity * 0.18,
        0.18,
        0.88
      );
    }
  }

  dispose(): void {
    for (const d of this.disposables) {
      d.dispose();
    }
    this.disposables.length = 0;
  }
}
