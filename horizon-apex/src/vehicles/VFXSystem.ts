import * as THREE from 'three';
import type { Vec3, VehicleState } from '../types';
import type { CarMeshRig } from './CarBuilder';

// ---------------------------------------------------------------------------
// Pool Sizes (Pre-Allocated Once — Zero Per-Frame GC Allocations!)
// ---------------------------------------------------------------------------

const MAX_SKID_QUADS = 1600;
const MAX_SMOKE_PARTICLES = 480;
const MAX_SPARKS = 260;
const MAX_SAKURA_PETALS = 140;
const MAX_WARP_STREAKS = 90;
const MAX_SMASH_SHARDS = 96;
const MAX_SMASH_RINGS = 4;
const TAIL_TRAIL_SEGMENTS = 14;

interface SkidWheelTracker {
  hasPrev: boolean;
  prevPos: THREE.Vector3;
  prevLeft: THREE.Vector3;
  prevRight: THREE.Vector3;
  prevAlpha: number;
}

interface SmokeParticle {
  active: boolean;
  age: number;
  maxAge: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  startSize: number;
  endSize: number;
  baseAlpha: number;
  rotation: number;
  rotSpeed: number;
  r: number;
  g: number;
  b: number;
}

interface SparkParticle {
  active: boolean;
  age: number;
  maxAge: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  floorY: number;
  r: number;
  g: number;
  b: number;
}

interface SakuraPetal {
  active: boolean;
  age: number;
  maxAge: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  vortexDir: number;
  rx: number;
  ry: number;
  rz: number;
  vrx: number;
  vry: number;
  vrz: number;
  scale: number;
}

interface WarpStreak {
  active: boolean;
  age: number;
  maxAge: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  length: number;
  isNitro: boolean;
}

interface SmashShard {
  active: boolean;
  age: number;
  maxAge: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  vrx: number;
  vry: number;
  vrz: number;
  scale: number;
  floorY: number;
}

interface SmashRing {
  active: boolean;
  age: number;
  maxAge: number;
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
}

interface TailTrailSample {
  valid: boolean;
  leftPos: THREE.Vector3;
  rightPos: THREE.Vector3;
  alpha: number;
  r: number;
  g: number;
  b: number;
}

// ---------------------------------------------------------------------------
// Procedural Soft Puff & Starburst Textures
// ---------------------------------------------------------------------------

function createSmokePuffTexture(): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  // Layered ultra-soft feathered multi-lobe billowing cloud puff (zero hard circular rim!)
  const lobes: Array<[number, number, number, number]> = [
    [64, 64, 58, 0.38],
    [46, 56, 38, 0.28],
    [82, 58, 36, 0.26],
    [62, 46, 36, 0.24],
    [66, 78, 38, 0.26],
  ];
  for (const [cx, cy, rad, alpha] of lobes) {
    const g = ctx.createRadialGradient(cx, cy, rad * 0.05, cx, cy, rad);
    g.addColorStop(0, `rgba(255, 255, 255, ${alpha})`);
    g.addColorStop(0.38, `rgba(246, 249, 255, ${alpha * 0.48})`);
    g.addColorStop(0.72, `rgba(240, 245, 255, ${alpha * 0.14})`);
    g.addColorStop(1, 'rgba(240, 245, 255, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

function createStrobeFlashTexture(): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const half = size * 0.5;

  // Radial bright strobe glow
  const g = ctx.createRadialGradient(half, half, 4, half, half, half);
  g.addColorStop(0, 'rgba(255, 255, 255, 1.0)');
  g.addColorStop(0.18, 'rgba(220, 245, 255, 0.85)');
  g.addColorStop(0.48, 'rgba(140, 215, 255, 0.25)');
  g.addColorStop(1, 'rgba(100, 190, 255, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  // Crisp anamorphic horizontal & vertical camera flare spikes
  const hFlare = ctx.createLinearGradient(0, half, size, half);
  hFlare.addColorStop(0, 'rgba(255,255,255,0)');
  hFlare.addColorStop(0.5, 'rgba(255,255,255,0.95)');
  hFlare.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = hFlare;
  ctx.fillRect(0, half - 5, size, 10);

  const vFlare = ctx.createLinearGradient(half, 0, half, size);
  vFlare.addColorStop(0, 'rgba(255,255,255,0)');
  vFlare.addColorStop(0.5, 'rgba(255,255,255,0.75)');
  vFlare.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = vFlare;
  ctx.fillRect(half - 3, 0, 6, size);

  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

function createSakuraPetalGeometry(): THREE.ShapeGeometry {
  const s = new THREE.Shape();
  s.moveTo(0, -0.09);
  s.bezierCurveTo(0.06, -0.06, 0.08, 0.04, 0.025, 0.09);
  s.lineTo(0, 0.06); // Classic cherry blossom petal notch!
  s.lineTo(-0.025, 0.09);
  s.bezierCurveTo(-0.08, 0.04, -0.06, -0.06, 0, -0.09);
  return new THREE.ShapeGeometry(s, 4);
}

// ---------------------------------------------------------------------------
// Primary Pooled VFX System
// ---------------------------------------------------------------------------

export class VFXSystem {
  private readonly scene: THREE.Scene;
  private readonly group: THREE.Group;

  // 1. Skidmarks (Ring-buffered dynamic ribbon mesh)
  private readonly skidGeo: THREE.BufferGeometry;
  private readonly skidMat: THREE.ShaderMaterial;
  private readonly skidMesh: THREE.Mesh;
  private readonly skidPositions: Float32Array;
  private readonly skidColors: Float32Array;
  private readonly skidAlphas: Float32Array;
  private readonly skidEdges: Float32Array;
  private skidHeadQuad = 0;
  private readonly skidTrackers: SkidWheelTracker[];

  // 2. Smoke & Wet Spray (Custom Points shader pool)
  private readonly smokeGeo: THREE.BufferGeometry;
  private readonly smokeMat: THREE.ShaderMaterial;
  private readonly smokePoints: THREE.Points;
  private readonly smokeTex: THREE.CanvasTexture;
  private readonly smokePosArr: Float32Array;
  private readonly smokeSizeArr: Float32Array;
  private readonly smokeAlphaArr: Float32Array;
  private readonly smokeRotArr: Float32Array;
  private readonly smokeColArr: Float32Array;
  private readonly smokePool: SmokeParticle[];
  private smokeCursor = 0;
  private smokeAccum = 0;
  private readonly smokePrevPos: THREE.Vector3[];
  private readonly smokeHasPrev: boolean[];

  // 3. Collision & Guardrail Sparks (Velocity-aligned InstancedMesh)
  private readonly sparkGeo: THREE.BoxGeometry;
  private readonly sparkMat: THREE.MeshBasicMaterial;
  private readonly sparkMesh: THREE.InstancedMesh;
  private readonly sparkPool: SparkParticle[];
  private sparkCursor = 0;

  // 4. Aerodynamic Sakura Petal Wake (3D InstancedMesh)
  private readonly sakuraGeo: THREE.ShapeGeometry;
  private readonly sakuraMat: THREE.MeshBasicMaterial;
  private readonly sakuraMesh: THREE.InstancedMesh;
  private readonly sakuraPool: SakuraPetal[];
  private sakuraCursor = 0;
  private sakuraAccum = 0;

  // 5. High-Speed Nitrous Warp Streaks (InstancedMesh)
  private readonly warpGeo: THREE.BoxGeometry;
  private readonly warpMat: THREE.MeshBasicMaterial;
  private readonly warpMesh: THREE.InstancedMesh;
  private readonly warpPool: WarpStreak[];
  private warpCursor = 0;
  private warpAccum = 0;

  // 6. Taillight Afterglow Ribbons (Dual additive high-speed light trails)
  private readonly trailGeo: THREE.BufferGeometry;
  private readonly trailMat: THREE.ShaderMaterial;
  private readonly trailMesh: THREE.Mesh;
  private readonly trailPositions: Float32Array;
  private readonly trailColors: Float32Array;
  private readonly trailAlphas: Float32Array;
  private readonly trailCross: Float32Array;
  private readonly trailHistory: TailTrailSample[];
  private trailSampleTimer = 0;

  // 7. Bonus Board Smash Shards + Expanding XP Rings
  private readonly shardGeo: THREE.OctahedronGeometry;
  private readonly shardMat: THREE.MeshBasicMaterial;
  private readonly shardMesh: THREE.InstancedMesh;
  private readonly shardPool: SmashShard[];
  private shardCursor = 0;
  private readonly ringGeo: THREE.RingGeometry;
  private readonly smashRings: SmashRing[];

  // 8. Speed Trap Strobe Flash
  private readonly flashTex: THREE.CanvasTexture;
  private readonly flashMat: THREE.SpriteMaterial;
  private readonly flashSprite: THREE.Sprite;
  private readonly flashLight: THREE.PointLight;
  private flashTimer = 0;
  private readonly flashDuration = 0.42;

  // Reusable scratch objects (Zero allocations in update!)
  private readonly tmpMat4 = new THREE.Matrix4();
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpPos2 = new THREE.Vector3();
  private readonly tmpPos3 = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpEuler = new THREE.Euler();
  private readonly tmpScale = new THREE.Vector3();
  private readonly tmpDir = new THREE.Vector3();
  private readonly unitZ = new THREE.Vector3(0, 0, 1);
  private readonly tmpColor = new THREE.Color();
  private readonly zeroMatrix = new THREE.Matrix4().makeScale(0, 0, 0);
  private readonly prevPlayerPos = new THREE.Vector3();
  private hasPrevPlayerPos = false;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.name = 'VFXSystemGroup';
    this.scene.add(this.group);

    // -----------------------------------------------------------------------
    // 1. Persistent Skidmarks Ring Buffer
    // -----------------------------------------------------------------------
    const vertCount = MAX_SKID_QUADS * 4;
    const idxCount = MAX_SKID_QUADS * 6;
    this.skidPositions = new Float32Array(vertCount * 3);
    this.skidColors = new Float32Array(vertCount * 3);
    this.skidAlphas = new Float32Array(vertCount);
    this.skidEdges = new Float32Array(vertCount);
    const skidIndices = new Uint32Array(idxCount);
    for (let q = 0; q < MAX_SKID_QUADS; q++) {
      const vi = q * 4;
      const ii = q * 6;
      this.skidEdges[vi] = 0;
      this.skidEdges[vi + 1] = 1;
      this.skidEdges[vi + 2] = 0;
      this.skidEdges[vi + 3] = 1;
      skidIndices[ii] = vi;
      skidIndices[ii + 1] = vi + 1;
      skidIndices[ii + 2] = vi + 2;
      skidIndices[ii + 3] = vi + 1;
      skidIndices[ii + 4] = vi + 3;
      skidIndices[ii + 5] = vi + 2;
    }

    this.skidGeo = new THREE.BufferGeometry();
    this.skidGeo.setAttribute('position', new THREE.BufferAttribute(this.skidPositions, 3));
    this.skidGeo.setAttribute('aColor', new THREE.BufferAttribute(this.skidColors, 3));
    this.skidGeo.setAttribute('aAlpha', new THREE.BufferAttribute(this.skidAlphas, 1));
    this.skidGeo.setAttribute('aEdge', new THREE.BufferAttribute(this.skidEdges, 1));
    this.skidGeo.setIndex(new THREE.BufferAttribute(skidIndices, 1));

    this.skidMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      vertexShader: /* glsl */ `
        attribute vec3 aColor;
        attribute float aAlpha;
        attribute float aEdge;
        varying vec3 vColor;
        varying float vAlpha;
        varying float vEdge;
        void main() {
          vColor = aColor;
          vAlpha = aAlpha;
          vEdge = aEdge;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vColor;
        varying float vAlpha;
        varying float vEdge;
        void main() {
          float feather = pow(clamp(sin(vEdge * 3.14159265), 0.0, 1.0), 0.65);
          float alpha = vAlpha * feather;
          if (alpha < 0.008) discard;
          gl_FragColor = vec4(vColor, alpha);
        }
      `,
    });

    this.skidMesh = new THREE.Mesh(this.skidGeo, this.skidMat);
    this.skidMesh.frustumCulled = false;
    this.skidMesh.renderOrder = 2;
    this.group.add(this.skidMesh);

    this.skidTrackers = Array.from({ length: 4 }, () => ({
      hasPrev: false,
      prevPos: new THREE.Vector3(),
      prevLeft: new THREE.Vector3(),
      prevRight: new THREE.Vector3(),
      prevAlpha: 0,
    }));

    // -----------------------------------------------------------------------
    // 2. Volumetric Tire Drift Smoke & Wet Rooster-Tail Spray Pool
    // -----------------------------------------------------------------------
    this.smokeTex = createSmokePuffTexture();
    this.smokePosArr = new Float32Array(MAX_SMOKE_PARTICLES * 3);
    this.smokeSizeArr = new Float32Array(MAX_SMOKE_PARTICLES);
    this.smokeAlphaArr = new Float32Array(MAX_SMOKE_PARTICLES);
    this.smokeRotArr = new Float32Array(MAX_SMOKE_PARTICLES);
    this.smokeColArr = new Float32Array(MAX_SMOKE_PARTICLES * 3);

    this.smokeGeo = new THREE.BufferGeometry();
    this.smokeGeo.setAttribute('position', new THREE.BufferAttribute(this.smokePosArr, 3));
    this.smokeGeo.setAttribute('aSize', new THREE.BufferAttribute(this.smokeSizeArr, 1));
    this.smokeGeo.setAttribute('aAlpha', new THREE.BufferAttribute(this.smokeAlphaArr, 1));
    this.smokeGeo.setAttribute('aRot', new THREE.BufferAttribute(this.smokeRotArr, 1));
    this.smokeGeo.setAttribute('aColor', new THREE.BufferAttribute(this.smokeColArr, 3));

    this.smokeMat = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: this.smokeTex },
        uScale: { value: 420.0 },
      },
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        attribute float aSize;
        attribute float aAlpha;
        attribute float aRot;
        attribute vec3 aColor;
        uniform float uScale;
        varying float vAlpha;
        varying float vRot;
        varying vec3 vColor;
        void main() {
          vAlpha = aAlpha;
          vRot = aRot;
          vColor = aColor;
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mvPos;
          float dist = max(1.0, -mvPos.z);
          gl_PointSize = aAlpha > 0.005 ? clamp((aSize * uScale) / dist, 1.0, 220.0) : 0.0;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        varying float vAlpha;
        varying float vRot;
        varying vec3 vColor;
        void main() {
          if (vAlpha < 0.005) discard;
          vec2 uv = gl_PointCoord - 0.5;
          float c = cos(vRot);
          float s = sin(vRot);
          vec2 ruv = vec2(uv.x * c - uv.y * s, uv.x * s + uv.y * c) + 0.5;
          vec4 tex = texture2D(uMap, ruv);
          float alpha = tex.a * vAlpha;
          if (alpha < 0.005) discard;
          gl_FragColor = vec4(vColor * tex.rgb, alpha);
        }
      `,
    });

    this.smokePoints = new THREE.Points(this.smokeGeo, this.smokeMat);
    this.smokePoints.frustumCulled = false;
    this.smokePoints.renderOrder = 4;
    this.group.add(this.smokePoints);

    this.smokePool = Array.from({ length: MAX_SMOKE_PARTICLES }, () => ({
      active: false,
      age: 0,
      maxAge: 1,
      x: 0,
      y: -999,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      startSize: 0.85,
      endSize: 2.8,
      baseAlpha: 0.3,
      rotation: 0,
      rotSpeed: 0,
      r: 1,
      g: 1,
      b: 1,
    }));
    this.smokePrevPos = Array.from({ length: 4 }, () => new THREE.Vector3());
    this.smokeHasPrev = [false, false, false, false];

    // -----------------------------------------------------------------------
    // 3. Incandescent Collision & Guardrail Sparks
    // -----------------------------------------------------------------------
    this.sparkGeo = new THREE.BoxGeometry(0.035, 0.035, 1.0);
    this.sparkMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.sparkMesh = new THREE.InstancedMesh(this.sparkGeo, this.sparkMat, MAX_SPARKS);
    this.sparkMesh.frustumCulled = false;
    this.sparkMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.sparkPool = Array.from({ length: MAX_SPARKS }, (_, i) => {
      this.sparkMesh.setMatrixAt(i, this.zeroMatrix);
      this.sparkMesh.setColorAt(i, this.tmpColor.setHex(0xffaa33));
      return {
        active: false,
        age: 0,
        maxAge: 0.5,
        x: 0,
        y: -999,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        floorY: 0,
        r: 1,
        g: 0.7,
        b: 0.2,
      };
    });
    this.group.add(this.sparkMesh);

    // -----------------------------------------------------------------------
    // 4. Aerodynamic Sakura Petal Wake Vortex
    // -----------------------------------------------------------------------
    this.sakuraGeo = createSakuraPetalGeometry();
    this.sakuraMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    });
    this.sakuraMesh = new THREE.InstancedMesh(this.sakuraGeo, this.sakuraMat, MAX_SAKURA_PETALS);
    this.sakuraMesh.frustumCulled = false;
    this.sakuraMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const petalPalette = [0xffa6ca, 0xffc6df, 0xff82b6, 0xffe0ee];
    this.sakuraPool = Array.from({ length: MAX_SAKURA_PETALS }, (_, i) => {
      this.sakuraMesh.setMatrixAt(i, this.zeroMatrix);
      this.sakuraMesh.setColorAt(i, this.tmpColor.setHex(petalPalette[i % petalPalette.length]));
      return {
        active: false,
        age: 0,
        maxAge: 1.5,
        x: 0,
        y: -999,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        vortexDir: i % 2 === 0 ? 1 : -1,
        rx: 0,
        ry: 0,
        rz: 0,
        vrx: 0,
        vry: 0,
        vrz: 0,
        scale: 1,
      };
    });
    this.group.add(this.sakuraMesh);

    // -----------------------------------------------------------------------
    // 5. High-Speed Nitrous Warp Streaks
    // -----------------------------------------------------------------------
    this.warpGeo = new THREE.BoxGeometry(0.022, 0.022, 1.0);
    this.warpMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.warpMesh = new THREE.InstancedMesh(this.warpGeo, this.warpMat, MAX_WARP_STREAKS);
    this.warpMesh.frustumCulled = false;
    this.warpMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.warpPool = Array.from({ length: MAX_WARP_STREAKS }, (_, i) => {
      this.warpMesh.setMatrixAt(i, this.zeroMatrix);
      this.warpMesh.setColorAt(i, this.tmpColor.setHex(0x66e8ff));
      return {
        active: false,
        age: 0,
        maxAge: 0.25,
        x: 0,
        y: -999,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        length: 2,
        isNitro: false,
      };
    });
    this.group.add(this.warpMesh);

    // -----------------------------------------------------------------------
    // 6. High-Speed Taillight Afterglow Ribbons (Left + Right Beams)
    // -----------------------------------------------------------------------
    // 2 ribbons * (TAIL_TRAIL_SEGMENTS - 1) quads * 4 verts
    const trailQuads = 2 * (TAIL_TRAIL_SEGMENTS - 1);
    this.trailPositions = new Float32Array(trailQuads * 4 * 3);
    this.trailColors = new Float32Array(trailQuads * 4 * 3);
    this.trailAlphas = new Float32Array(trailQuads * 4);
    this.trailCross = new Float32Array(trailQuads * 4);
    const trailIndices = new Uint16Array(trailQuads * 6);
    for (let q = 0; q < trailQuads; q++) {
      const vi = q * 4;
      const ii = q * 6;
      this.trailCross[vi] = 0;
      this.trailCross[vi + 1] = 1;
      this.trailCross[vi + 2] = 0;
      this.trailCross[vi + 3] = 1;
      trailIndices[ii] = vi;
      trailIndices[ii + 1] = vi + 1;
      trailIndices[ii + 2] = vi + 2;
      trailIndices[ii + 3] = vi + 1;
      trailIndices[ii + 4] = vi + 3;
      trailIndices[ii + 5] = vi + 2;
    }

    this.trailGeo = new THREE.BufferGeometry();
    this.trailGeo.setAttribute('position', new THREE.BufferAttribute(this.trailPositions, 3));
    this.trailGeo.setAttribute('aColor', new THREE.BufferAttribute(this.trailColors, 3));
    this.trailGeo.setAttribute('aAlpha', new THREE.BufferAttribute(this.trailAlphas, 1));
    this.trailGeo.setAttribute('aCross', new THREE.BufferAttribute(this.trailCross, 1));
    this.trailGeo.setIndex(new THREE.BufferAttribute(trailIndices, 1));

    this.trailMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        attribute vec3 aColor;
        attribute float aAlpha;
        attribute float aCross;
        varying vec3 vColor;
        varying float vAlpha;
        varying float vCross;
        void main() {
          vColor = aColor;
          vAlpha = aAlpha;
          vCross = aCross;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vColor;
        varying float vAlpha;
        varying float vCross;
        void main() {
          float soft = exp(-pow((vCross - 0.5) * 3.8, 2.0));
          float alpha = vAlpha * soft;
          if (alpha < 0.005) discard;
          gl_FragColor = vec4(vColor * alpha, alpha);
        }
      `,
    });

    this.trailMesh = new THREE.Mesh(this.trailGeo, this.trailMat);
    this.trailMesh.frustumCulled = false;
    this.trailMesh.renderOrder = 5;
    this.group.add(this.trailMesh);

    this.trailHistory = Array.from({ length: TAIL_TRAIL_SEGMENTS }, () => ({
      valid: false,
      leftPos: new THREE.Vector3(),
      rightPos: new THREE.Vector3(),
      alpha: 0,
      r: 1,
      g: 0.08,
      b: 0.16,
    }));

    // -----------------------------------------------------------------------
    // 7. Bonus Board Smash Shards & Upward Glowing XP Rings
    // -----------------------------------------------------------------------
    this.shardGeo = new THREE.OctahedronGeometry(0.18, 0);
    this.shardMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.shardMesh = new THREE.InstancedMesh(this.shardGeo, this.shardMat, MAX_SMASH_SHARDS);
    this.shardMesh.frustumCulled = false;
    this.shardMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.shardPool = Array.from({ length: MAX_SMASH_SHARDS }, (_, i) => {
      this.shardMesh.setMatrixAt(i, this.zeroMatrix);
      this.shardMesh.setColorAt(i, this.tmpColor.setHex(0xff2e88));
      return {
        active: false,
        age: 0,
        maxAge: 1.2,
        x: 0,
        y: -999,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        rx: 0,
        ry: 0,
        rz: 0,
        vrx: 0,
        vry: 0,
        vrz: 0,
        scale: 1,
        floorY: 0,
      };
    });
    this.group.add(this.shardMesh);

    this.ringGeo = new THREE.RingGeometry(0.76, 1.0, 32);
    this.ringGeo.rotateX(-Math.PI / 2);
    this.smashRings = Array.from({ length: MAX_SMASH_RINGS }, () => {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xff2e88,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(this.ringGeo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      return { active: false, age: 0, maxAge: 0.85, mesh, mat };
    });

    // -----------------------------------------------------------------------
    // 8. Speed Trap Camera Strobe Flash
    // -----------------------------------------------------------------------
    this.flashTex = createStrobeFlashTexture();
    this.flashMat = new THREE.SpriteMaterial({
      map: this.flashTex,
      color: 0xeeffff,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.flashSprite = new THREE.Sprite(this.flashMat);
    this.flashSprite.visible = false;
    this.flashSprite.scale.set(14, 14, 1);
    this.group.add(this.flashSprite);

    this.flashLight = new THREE.PointLight(0xeef8ff, 0, 52, 1.4);
    this.group.add(this.flashLight);
  }

  // -------------------------------------------------------------------------
  // Public Event Emitters
  // -------------------------------------------------------------------------

  public spawnCollisionSparks(pos: Vec3, normal: Vec3, intensity: number): void {
    const clamped = Math.max(0.15, Math.min(2.0, intensity));
    const count = Math.round(18 + clamped * 34);
    const nx = normal.x;
    const ny = Math.max(0.15, normal.y);
    const nz = normal.z;

    for (let i = 0; i < count; i++) {
      const sp = this.sparkPool[this.sparkCursor];
      this.sparkCursor = (this.sparkCursor + 1) % MAX_SPARKS;

      const spread = 0.65 + Math.random() * 0.9;
      const speed = (6.0 + Math.random() * 17.0) * (0.65 + clamped * 0.65);

      sp.active = true;
      sp.age = 0;
      sp.maxAge = 0.24 + Math.random() * 0.44;
      sp.x = pos.x + (Math.random() - 0.5) * 0.25;
      sp.y = pos.y + Math.random() * 0.25;
      sp.z = pos.z + (Math.random() - 0.5) * 0.25;
      sp.vx = (nx + (Math.random() - 0.5) * spread * 2.0) * speed;
      sp.vy = (ny + Math.random() * 1.15) * speed * 0.72;
      sp.vz = (nz + (Math.random() - 0.5) * spread * 2.0) * speed;
      sp.floorY = Math.max(0, pos.y - 0.45);

      const hot = Math.random();
      if (hot > 0.68) {
        // White-hot spark core
        sp.r = 1.0;
        sp.g = 0.95;
        sp.b = 0.78;
      } else if (hot > 0.25) {
        // Blazing amber-gold
        sp.r = 1.0;
        sp.g = 0.64;
        sp.b = 0.14;
      } else {
        // Incandescent fiery orange
        sp.r = 1.0;
        sp.g = 0.32;
        sp.b = 0.05;
      }
    }
  }

  public spawnBoardSmashBurst(pos: Vec3, color = '#ff2e88'): void {
    const baseCol = this.tmpColor.set(color);

    // 48 explosive spinning neon shards
    const count = 48;
    for (let i = 0; i < count; i++) {
      const sh = this.shardPool[this.shardCursor];
      const idx = this.shardCursor;
      this.shardCursor = (this.shardCursor + 1) % MAX_SMASH_SHARDS;

      const theta = Math.random() * Math.PI * 2;
      const horizSpeed = 4.5 + Math.random() * 14.0;
      sh.active = true;
      sh.age = 0;
      sh.maxAge = 0.75 + Math.random() * 0.75;
      sh.x = pos.x + (Math.random() - 0.5) * 1.2;
      sh.y = pos.y + 0.8 + Math.random() * 1.4;
      sh.z = pos.z + (Math.random() - 0.5) * 1.2;
      sh.vx = Math.cos(theta) * horizSpeed;
      sh.vy = 4.5 + Math.random() * 10.5;
      sh.vz = Math.sin(theta) * horizSpeed;
      sh.rx = Math.random() * Math.PI;
      sh.ry = Math.random() * Math.PI;
      sh.rz = Math.random() * Math.PI;
      sh.vrx = (Math.random() - 0.5) * 18;
      sh.vry = (Math.random() - 0.5) * 18;
      sh.vrz = (Math.random() - 0.5) * 18;
      sh.scale = 0.65 + Math.random() * 1.25;
      sh.floorY = pos.y + 0.08;

      if (i % 3 === 0) {
        this.shardMesh.setColorAt(idx, this.tmpColor.setHex(0xffffff));
      } else if (i % 3 === 1) {
        this.shardMesh.setColorAt(idx, this.tmpColor.setHex(0x00e5ff));
      } else {
        this.shardMesh.setColorAt(idx, baseCol);
      }
    }
    if (this.shardMesh.instanceColor) {
      this.shardMesh.instanceColor.needsUpdate = true;
    }

    // Activate an upward-rising glowing XP shockwave ring!
    let targetRing = this.smashRings[0];
    for (let i = 0; i < this.smashRings.length; i++) {
      if (!this.smashRings[i].active) {
        targetRing = this.smashRings[i];
        break;
      }
    }
    targetRing.active = true;
    targetRing.age = 0;
    targetRing.maxAge = 0.82;
    targetRing.mesh.position.set(pos.x, pos.y + 0.3, pos.z);
    targetRing.mesh.scale.set(0.8, 0.8, 0.8);
    targetRing.mat.color.set(color);
    targetRing.mat.opacity = 0.95;
    targetRing.mesh.visible = true;

    // Bonus golden spark flash at board center
    this.spawnCollisionSparks(
      { x: pos.x, y: pos.y + 1.2, z: pos.z },
      { x: 0, y: 1, z: 0 },
      1.15
    );
  }

  public spawnSpeedTrapFlash(pos: Vec3): void {
    this.flashTimer = this.flashDuration;
    this.flashSprite.position.set(pos.x, pos.y + 3.4, pos.z);
    this.flashLight.position.set(pos.x, pos.y + 3.8, pos.z);
    this.flashSprite.visible = true;
  }

  public clearSkidmarks(): void {
    this.skidPositions.fill(0);
    this.skidAlphas.fill(0);
    this.skidHeadQuad = 0;
    for (let i = 0; i < 4; i++) {
      this.skidTrackers[i].hasPrev = false;
    }
    (this.skidGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.skidGeo.attributes.aAlpha as THREE.BufferAttribute).needsUpdate = true;

    for (let i = 0; i < this.trailHistory.length; i++) {
      this.trailHistory[i].valid = false;
      this.trailHistory[i].alpha = 0;
    }
    this.trailAlphas.fill(0);
    (this.trailGeo.attributes.aAlpha as THREE.BufferAttribute).needsUpdate = true;
  }

  // -------------------------------------------------------------------------
  // Main 60FPS Zero-GC Update Loop
  // -------------------------------------------------------------------------

  public update(
    dt: number,
    elapsedTime: number,
    playerState: VehicleState,
    playerRig: CarMeshRig,
    isWet: boolean,
    windDir: THREE.Vector3
  ): void {
    const safeDt = Math.min(Math.max(dt, 0.0001), 0.05);

    // Detect sudden teleport / fast-travel / rewind jump to break trails cleanly
    const curX = playerState.position.x;
    const curY = playerState.position.y;
    const curZ = playerState.position.z;
    let teleported = false;
    if (this.hasPrevPlayerPos) {
      const jumpDistSq =
        (curX - this.prevPlayerPos.x) ** 2 +
        (curY - this.prevPlayerPos.y) ** 2 +
        (curZ - this.prevPlayerPos.z) ** 2;
      if (jumpDistSq > 144) {
        teleported = true;
      }
    }
    this.prevPlayerPos.set(curX, curY, curZ);
    this.hasPrevPlayerPos = true;

    if (teleported) {
      for (let i = 0; i < 4; i++) {
        this.skidTrackers[i].hasPrev = false;
        this.smokeHasPrev[i] = false;
      }
      for (let i = 0; i < this.trailHistory.length; i++) this.trailHistory[i].valid = false;
    }

    // Update world matrices on playerRig before sampling anchor world positions
    playerRig.root.updateMatrixWorld(true);

    // Adjust smoke point-size uniform gently for window height
    if (typeof window !== 'undefined' && window.innerHeight > 0) {
      this.smokeMat.uniforms.uScale.value = window.innerHeight * 0.56;
    }

    this.updateSkidmarks(playerState, isWet);
    this.updateSmokeAndSpray(safeDt, playerState, isWet, windDir);
    this.updateSparks(safeDt);
    this.updateSakuraWake(safeDt, elapsedTime, playerState, playerRig, windDir);
    this.updateWarpStreaks(safeDt, playerState);
    this.updateTailTrails(safeDt, playerState, playerRig);
    this.updateBoardSmash(safeDt);
    this.updateSpeedTrapFlash(safeDt);
  }

  // -------------------------------------------------------------------------
  // 1. Skidmark Ribbons
  // -------------------------------------------------------------------------

  private updateSkidmarks(state: VehicleState, isWet: boolean): void {
    let dirty = false;

    for (let i = 0; i < 4; i++) {
      const w = state.wheels[i];
      const tracker = this.skidTrackers[i];
      const isActive =
        w.grounded &&
        w.surfaceType !== 'water' &&
        (isWet
          ? w.skidIntensity > 0.24 || (state.speedKmh > 120 && w.skidIntensity > 0.14)
          : w.skidIntensity > 0.20);

      if (!isActive) {
        tracker.hasPrev = false;
        continue;
      }

      const wx = w.worldPosition.x;
      const wy = w.worldPosition.y + 0.032;
      const wz = w.worldPosition.z;

      if (!tracker.hasPrev) {
        tracker.prevPos.set(wx, wy, wz);
        // Estimate initial lateral offset from vehicle heading
        const halfW = i < 2 ? 0.135 : 0.155;
        const rx = -Math.cos(state.heading) * halfW;
        const rz = Math.sin(state.heading) * halfW;
        tracker.prevLeft.set(wx - rx, wy, wz - rz);
        tracker.prevRight.set(wx + rx, wy, wz + rz);
        tracker.prevAlpha = 0.0;
        tracker.hasPrev = true;
        continue;
      }

      const dx = wx - tracker.prevPos.x;
      const dy = wy - tracker.prevPos.y;
      const dz = wz - tracker.prevPos.z;
      const distSq = dx * dx + dy * dy + dz * dz;

      if (distSq < 0.08) continue; // Wait until tire travels ~0.28m
      if (distSq > 36.0) {
        tracker.hasPrev = false;
        continue;
      }

      const dist = Math.sqrt(distSq);
      const invD = 1 / dist;
      // Right vector perpendicular to tire travel direction on XZ
      const halfW = i < 2 ? 0.135 : 0.155;
      const rx = (-dz * invD) * halfW;
      const rz = (dx * invD) * halfW;

      const curLeftX = wx - rx;
      const curLeftZ = wz - rz;
      const curRightX = wx + rx;
      const curRightZ = wz + rz;

      // Determine ribbon color & alpha based on surface & wet/dry weather
      let cr = 0.022;
      let cg = 0.022;
      let cb = 0.026;
      let alpha = Math.min(0.62, Math.max(0, w.skidIntensity - 0.16) * 0.85);

      if (w.surfaceType === 'dirt' || w.surfaceType === 'grass') {
        cr = 0.12;
        cg = 0.09;
        cb = 0.055;
        alpha = Math.min(0.42, w.skidIntensity * 0.55);
      } else if (isWet) {
        // Subtle dark cleared-water rubber grooves (NEVER glaring white painter-tape!)
        cr = 0.015;
        cg = 0.018;
        cb = 0.025;
        alpha = Math.min(0.28, Math.max(0.12, (w.skidIntensity - 0.12) * 0.34));
      }

      // Write quad vertices into ring buffer
      const vBase = this.skidHeadQuad * 4;
      const pBase = vBase * 3;
      const p = this.skidPositions;
      const c = this.skidColors;
      const a = this.skidAlphas;

      // 0: prevLeft, 1: prevRight, 2: curLeft, 3: curRight
      p[pBase] = tracker.prevLeft.x;
      p[pBase + 1] = tracker.prevLeft.y;
      p[pBase + 2] = tracker.prevLeft.z;

      p[pBase + 3] = tracker.prevRight.x;
      p[pBase + 4] = tracker.prevRight.y;
      p[pBase + 5] = tracker.prevRight.z;

      p[pBase + 6] = curLeftX;
      p[pBase + 7] = wy;
      p[pBase + 8] = curLeftZ;

      p[pBase + 9] = curRightX;
      p[pBase + 10] = wy;
      p[pBase + 11] = curRightZ;

      for (let k = 0; k < 4; k++) {
        c[pBase + k * 3] = cr;
        c[pBase + k * 3 + 1] = cg;
        c[pBase + k * 3 + 2] = cb;
      }

      a[vBase] = tracker.prevAlpha;
      a[vBase + 1] = tracker.prevAlpha;
      a[vBase + 2] = alpha;
      a[vBase + 3] = alpha;

      this.skidHeadQuad = (this.skidHeadQuad + 1) % MAX_SKID_QUADS;
      dirty = true;

      tracker.prevPos.set(wx, wy, wz);
      tracker.prevLeft.set(curLeftX, wy, curLeftZ);
      tracker.prevRight.set(curRightX, wy, curRightZ);
      tracker.prevAlpha = alpha;
    }

    if (dirty) {
      (this.skidGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      (this.skidGeo.attributes.aColor as THREE.BufferAttribute).needsUpdate = true;
      (this.skidGeo.attributes.aAlpha as THREE.BufferAttribute).needsUpdate = true;
    }
  }

  // -------------------------------------------------------------------------
  // 2. Volumetric Tire Drift Smoke & Wet Rooster-Tail Water Spray
  // -------------------------------------------------------------------------

  private updateSmokeAndSpray(
    dt: number,
    state: VehicleState,
    isWet: boolean,
    windDir: THREE.Vector3
  ): void {
    this.smokeAccum += dt;
    const timeEmit = this.smokeAccum >= 0.028;
    if (timeEmit) {
      this.smokeAccum = 0;
    }

    // Distance-interpolated sub-stepped emission prevents discrete "o-o-o" smoke beads at 160-350 km/h!
    const stepSpacing = 0.42;

    for (let i = 0; i < 4; i++) {
      const w = state.wheels[i];
      if (!w.grounded) {
        this.smokeHasPrev[i] = false;
        continue;
      }

      const isRear = i >= 2;
      const driftSmoke = !isWet && w.skidIntensity > 0.20;
      const wetSpray = isWet && (state.speedKmh > 78 || w.skidIntensity > 0.28);
      const dirtDust =
        (w.surfaceType === 'dirt' || w.surfaceType === 'grass') && state.speedKmh > 28;

      if (!driftSmoke && !wetSpray && !dirtDust) {
        this.smokeHasPrev[i] = false;
        continue;
      }

      if (!isRear && !wetSpray && w.skidIntensity < 0.45) {
        this.smokeHasPrev[i] = false;
        continue;
      }

      const wx = w.worldPosition.x;
      const wy = w.worldPosition.y;
      const wz = w.worldPosition.z;

      let steps = 0;
      let startX = wx;
      let startY = wy;
      let startZ = wz;

      if (this.smokeHasPrev[i]) {
        const dx = wx - this.smokePrevPos[i].x;
        const dy = wy - this.smokePrevPos[i].y;
        const dz = wz - this.smokePrevPos[i].z;
        const dist = Math.hypot(dx, dy, dz);
        if (dist > 8.0) {
          this.smokePrevPos[i].set(wx, wy, wz);
          steps = 1;
        } else if (dist >= stepSpacing) {
          steps = Math.min(5, Math.floor(dist / stepSpacing));
          startX = this.smokePrevPos[i].x;
          startY = this.smokePrevPos[i].y;
          startZ = this.smokePrevPos[i].z;
          this.smokePrevPos[i].set(wx, wy, wz);
        } else if (timeEmit && (driftSmoke || dirtDust)) {
          // Stationary burnout / slow slide emission
          steps = 1;
          this.smokePrevPos[i].set(wx, wy, wz);
        }
      } else {
        this.smokePrevPos[i].set(wx, wy, wz);
        this.smokeHasPrev[i] = true;
        steps = 1;
      }

      if (wetSpray && !isRear && steps > 1) {
        steps = 1;
      }

      for (let s = 1; s <= steps; s++) {
        const frac = steps > 1 ? s / steps : 1;
        const px = startX + (wx - startX) * frac;
        const py = startY + (wy - startY) * frac;
        const pz = startZ + (wz - startZ) * frac;

        const pt = this.smokePool[this.smokeCursor];
        this.smokeCursor = (this.smokeCursor + 1) % MAX_SMOKE_PARTICLES;

        pt.active = true;
        pt.age = 0;
        pt.x = px + (Math.random() - 0.5) * 0.34;
        pt.y = py + 0.16 + Math.random() * 0.14;
        pt.z = pz + (Math.random() - 0.5) * 0.34;
        pt.rotation = Math.random() * Math.PI * 2;
        pt.rotSpeed = (Math.random() - 0.5) * 2.2;

        if (dirtDust) {
          pt.maxAge = 0.65 + Math.random() * 0.4;
          pt.vx = state.velocity.x * 0.14 + (Math.random() - 0.5) * 2.0;
          pt.vy = 0.9 + Math.random() * 1.5;
          pt.vz = state.velocity.z * 0.14 + (Math.random() - 0.5) * 2.0;
          pt.startSize = 0.85;
          pt.endSize = 2.8 + Math.random() * 0.9;
          pt.baseAlpha = 0.24;
          pt.r = 0.66;
          pt.g = 0.54;
          pt.b = 0.40;
        } else if (wetSpray) {
          const speedFactor = Math.min(1.0, Math.max(0, (state.speedKmh - 50) / 220));
          pt.maxAge = 0.28 + Math.random() * 0.22;
          pt.vx = state.velocity.x * 0.24 + (Math.random() - 0.5) * 2.0;
          pt.vy = 1.2 + speedFactor * 3.0 + Math.random() * 1.0;
          pt.vz = state.velocity.z * 0.24 + (Math.random() - 0.5) * 2.0;
          pt.startSize = 0.55 + speedFactor * 0.32;
          pt.endSize = 1.7 + speedFactor * 1.5;
          pt.baseAlpha = Math.min(0.18, 0.06 + speedFactor * 0.09 + w.skidIntensity * 0.06);
          pt.r = 0.68;
          pt.g = 0.78;
          pt.b = 0.90;
        } else {
          // Silky continuous billowing Forza Horizon tire drift plume!
          const intens = Math.min(1, w.skidIntensity);
          pt.maxAge = 0.90 + intens * 0.65 + Math.random() * 0.35;
          pt.vx = state.velocity.x * 0.16 + (Math.random() - 0.5) * 2.4;
          pt.vy = 0.55 + intens * 1.05 + Math.random() * 0.65;
          pt.vz = state.velocity.z * 0.16 + (Math.random() - 0.5) * 2.4;
          pt.startSize = 0.88 + intens * 0.44;
          pt.endSize = 2.9 + intens * 2.3 + Math.random() * 0.7;
          pt.baseAlpha = Math.min(0.36, 0.14 + intens * 0.22);
          pt.r = 0.94;
          pt.g = 0.95;
          pt.b = 0.98;
        }
      }
    }

    // Integrate active smoke puffs & pack GPU attribute arrays
    const wx = windDir.x;
    const wz = windDir.z;
    for (let i = 0; i < MAX_SMOKE_PARTICLES; i++) {
      const pt = this.smokePool[i];
      if (!pt.active) {
        this.smokeAlphaArr[i] = 0;
        continue;
      }

      pt.age += dt;
      if (pt.age >= pt.maxAge) {
        pt.active = false;
        this.smokeAlphaArr[i] = 0;
        continue;
      }

      const u = pt.age / pt.maxAge;
      const drag = Math.max(0, 1 - dt * 2.1);
      pt.vx = pt.vx * drag + wx * dt * 1.2;
      pt.vz = pt.vz * drag + wz * dt * 1.2;
      pt.vy *= Math.max(0, 1 - dt * 1.4);

      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.z += pt.vz * dt;
      pt.rotation += pt.rotSpeed * dt;

      // Smooth fade-in then graceful fade-out
      const fadeIn = Math.min(1, u * 5.5);
      const fadeOut = (1 - u) * (1 - u);
      const alpha = pt.baseAlpha * fadeIn * fadeOut;

      const i3 = i * 3;
      this.smokePosArr[i3] = pt.x;
      this.smokePosArr[i3 + 1] = pt.y;
      this.smokePosArr[i3 + 2] = pt.z;
      this.smokeSizeArr[i] = pt.startSize + (pt.endSize - pt.startSize) * Math.pow(u, 0.72);
      this.smokeAlphaArr[i] = alpha;
      this.smokeRotArr[i] = pt.rotation;
      this.smokeColArr[i3] = pt.r;
      this.smokeColArr[i3 + 1] = pt.g;
      this.smokeColArr[i3 + 2] = pt.b;
    }

    (this.smokeGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.smokeGeo.attributes.aSize as THREE.BufferAttribute).needsUpdate = true;
    (this.smokeGeo.attributes.aAlpha as THREE.BufferAttribute).needsUpdate = true;
    (this.smokeGeo.attributes.aRot as THREE.BufferAttribute).needsUpdate = true;
    (this.smokeGeo.attributes.aColor as THREE.BufferAttribute).needsUpdate = true;
  }

  // -------------------------------------------------------------------------
  // 3. Incandescent Collision & Guardrail Sparks
  // -------------------------------------------------------------------------

  private updateSparks(dt: number): void {
    let anyActive = false;

    for (let i = 0; i < MAX_SPARKS; i++) {
      const sp = this.sparkPool[i];
      if (!sp.active) {
        continue;
      }
      anyActive = true;
      sp.age += dt;
      if (sp.age >= sp.maxAge) {
        sp.active = false;
        this.sparkMesh.setMatrixAt(i, this.zeroMatrix);
        continue;
      }

      sp.vy -= 21.0 * dt; // Gravity
      const drag = Math.max(0, 1 - dt * 1.3);
      sp.vx *= drag;
      sp.vz *= drag;

      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
      sp.z += sp.vz * dt;

      // Ground bounce with hot scatter!
      if (sp.y < sp.floorY) {
        sp.y = sp.floorY;
        sp.vy = Math.abs(sp.vy) * 0.46;
        sp.vx *= 0.78;
        sp.vz *= 0.78;
      }

      const speed = Math.hypot(sp.vx, sp.vy, sp.vz);
      const invS = speed > 0.01 ? 1 / speed : 0;
      const u = sp.age / sp.maxAge;
      const life = 1 - u;

      this.tmpPos.set(sp.x, sp.y, sp.z);
      if (speed > 0.05) {
        this.tmpDir.set(sp.vx * invS, sp.vy * invS, sp.vz * invS);
        this.tmpQuat.setFromUnitVectors(this.unitZ, this.tmpDir);
      } else {
        this.tmpQuat.identity();
      }
      const streakLen = Math.max(0.18, Math.min(1.65, speed * 0.058 * life));
      const thick = 0.55 + life * 0.9;
      this.tmpScale.set(thick, thick, streakLen);
      this.tmpMat4.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      this.sparkMesh.setMatrixAt(i, this.tmpMat4);

      this.tmpColor.setRGB(sp.r * life * 1.4, sp.g * life * 1.3, sp.b * life);
      this.sparkMesh.setColorAt(i, this.tmpColor);
    }

    if (anyActive) {
      this.sparkMesh.instanceMatrix.needsUpdate = true;
      if (this.sparkMesh.instanceColor) {
        this.sparkMesh.instanceColor.needsUpdate = true;
      }
    }
  }

  // -------------------------------------------------------------------------
  // 4. Aerodynamic Sakura Petal Vortex Behind Rear Spoiler
  // -------------------------------------------------------------------------

  private updateSakuraWake(
    dt: number,
    elapsedTime: number,
    state: VehicleState,
    rig: CarMeshRig,
    windDir: THREE.Vector3
  ): void {
    const speed = state.speedKmh;
    const biomeBoost =
      state.currentBiome === 'hakone' || state.currentBiome === 'kyoto' ? 1.0 : 0.35;

    if (speed > 135) {
      const rate =
        ((speed - 135) / 140) * 48 * biomeBoost * (state.boost > 0.1 ? 1.5 : 1.0);
      this.sakuraAccum += dt * Math.min(72, rate);

      const anchors = rig.root.userData.vfxAnchors as
        | { wake?: THREE.Object3D; width?: number }
        | undefined;
      if (anchors?.wake) {
        anchors.wake.getWorldPosition(this.tmpPos);
      } else {
        const fwdX = Math.sin(state.heading);
        const fwdZ = Math.cos(state.heading);
        this.tmpPos.set(
          state.position.x - fwdX * 2.2,
          state.position.y + 1.05,
          state.position.z - fwdZ * 2.2
        );
      }

      const rightX = -Math.cos(state.heading);
      const rightZ = Math.sin(state.heading);
      const halfSpan = (anchors?.width ?? 1.85) * 0.48;

      while (this.sakuraAccum >= 1) {
        this.sakuraAccum -= 1;
        const p = this.sakuraPool[this.sakuraCursor];
        this.sakuraCursor = (this.sakuraCursor + 1) % MAX_SAKURA_PETALS;

        const side = Math.random() > 0.5 ? 1 : -1;
        const lat = side * (halfSpan * (0.65 + Math.random() * 0.55));
        p.active = true;
        p.age = 0;
        p.maxAge = 1.1 + Math.random() * 0.9;
        p.x = this.tmpPos.x + rightX * lat;
        p.y = this.tmpPos.y + (Math.random() - 0.35) * 0.55;
        p.z = this.tmpPos.z + rightZ * lat;
        p.vortexDir = side;

        // Initial swirl velocity pulled into the rear wingtip wake
        p.vx = state.velocity.x * 0.24 + rightX * side * (2.2 + Math.random() * 2.4);
        p.vy = 1.1 + Math.random() * 2.2;
        p.vz = state.velocity.z * 0.24 + rightZ * side * (2.2 + Math.random() * 2.4);

        p.rx = Math.random() * Math.PI * 2;
        p.ry = Math.random() * Math.PI * 2;
        p.rz = Math.random() * Math.PI * 2;
        p.vrx = (Math.random() - 0.5) * 10;
        p.vry = (Math.random() - 0.5) * 12;
        p.vrz = (Math.random() - 0.5) * 10;
        p.scale = 0.55 + Math.random() * 0.45;
      }
    }

    let anyActive = false;
    for (let i = 0; i < MAX_SAKURA_PETALS; i++) {
      const p = this.sakuraPool[i];
      if (!p.active) continue;
      anyActive = true;

      p.age += dt;
      if (p.age >= p.maxAge) {
        p.active = false;
        this.sakuraMesh.setMatrixAt(i, this.zeroMatrix);
        continue;
      }

      const u = p.age / p.maxAge;
      // Helical aerodynamic wingtip swirl + gentle flutter fall
      const swirlAngle = p.age * 7.5 * p.vortexDir + i;
      const swirlAmp = (1 - u) * 5.2;
      p.vx = p.vx * (1 - dt * 1.6) + (Math.cos(swirlAngle) * swirlAmp + windDir.x * 2.2) * dt;
      p.vz = p.vz * (1 - dt * 1.6) + (Math.sin(swirlAngle) * swirlAmp + windDir.z * 2.2) * dt;
      p.vy = p.vy * (1 - dt * 1.4) + (Math.sin(elapsedTime * 5 + i) * 1.6 - 0.85) * dt;

      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.rx += p.vrx * dt;
      p.ry += p.vry * dt;
      p.rz += p.vrz * dt;

      const fadeScale = p.scale * Math.min(1, u * 6) * (1 - u * u);
      this.tmpPos2.set(p.x, p.y, p.z);
      this.tmpEuler.set(p.rx, p.ry, p.rz);
      this.tmpQuat.setFromEuler(this.tmpEuler);
      this.tmpScale.set(fadeScale, fadeScale, fadeScale);
      this.tmpMat4.compose(this.tmpPos2, this.tmpQuat, this.tmpScale);
      this.sakuraMesh.setMatrixAt(i, this.tmpMat4);
    }

    if (anyActive) {
      this.sakuraMesh.instanceMatrix.needsUpdate = true;
    }
  }

  // -------------------------------------------------------------------------
  // 5. High-Speed Nitrous Warp Streaks
  // -------------------------------------------------------------------------

  private updateWarpStreaks(dt: number, state: VehicleState): void {
    const isNitro = state.boost > 0.08;
    const speed = state.speedKmh;

    if (isNitro || speed > 225) {
      const rate = isNitro ? 95 : ((speed - 225) / 140) * 42;
      this.warpAccum += dt * rate;

      const fwdX = Math.sin(state.heading);
      const fwdZ = Math.cos(state.heading);
      const rightX = -Math.cos(state.heading);
      const rightZ = Math.sin(state.heading);

      while (this.warpAccum >= 1) {
        this.warpAccum -= 1;
        const idx = this.warpCursor;
        const w = this.warpPool[idx];
        this.warpCursor = (this.warpCursor + 1) % MAX_WARP_STREAKS;

        const side = (Math.random() > 0.5 ? 1 : -1) * (1.25 + Math.random() * 2.8);
        const ahead = 1.5 + Math.random() * 6.5;
        const height = 0.35 + Math.random() * 1.9;

        w.active = true;
        w.age = 0;
        w.maxAge = isNitro ? 0.20 + Math.random() * 0.14 : 0.16 + Math.random() * 0.12;
        w.x = state.position.x + fwdX * ahead + rightX * side;
        w.y = state.position.y + height;
        w.z = state.position.z + fwdZ * ahead + rightZ * side;

        const streamSpeed = -(35 + speed * 0.25);
        w.vx = fwdX * streamSpeed;
        w.vy = 0;
        w.vz = fwdZ * streamSpeed;
        w.length = isNitro ? 2.6 + Math.random() * 2.8 : 1.5 + Math.random() * 1.8;
        w.isNitro = isNitro;

        this.warpMesh.setColorAt(
          idx,
          this.tmpColor.setHex(
            isNitro ? (Math.random() > 0.35 ? 0x00e5ff : 0xc8f8ff) : 0xeef6ff
          )
        );
      }
      if (this.warpMesh.instanceColor) {
        this.warpMesh.instanceColor.needsUpdate = true;
      }
    }

    let anyActive = false;
    for (let i = 0; i < MAX_WARP_STREAKS; i++) {
      const w = this.warpPool[i];
      if (!w.active) continue;
      anyActive = true;

      w.age += dt;
      if (w.age >= w.maxAge) {
        w.active = false;
        this.warpMesh.setMatrixAt(i, this.zeroMatrix);
        continue;
      }

      w.x += w.vx * dt;
      w.y += w.vy * dt;
      w.z += w.vz * dt;

      const u = w.age / w.maxAge;
      const env = Math.sin(u * Math.PI);
      const speedLen = Math.hypot(w.vx, w.vy, w.vz) || 1;
      this.tmpDir.set(w.vx / speedLen, w.vy / speedLen, w.vz / speedLen);
      this.tmpQuat.setFromUnitVectors(this.unitZ, this.tmpDir);
      this.tmpPos2.set(w.x, w.y, w.z);
      this.tmpScale.set(env * 1.1, env * 1.1, w.length * (0.5 + env * 0.8));
      this.tmpMat4.compose(this.tmpPos2, this.tmpQuat, this.tmpScale);
      this.warpMesh.setMatrixAt(i, this.tmpMat4);
    }

    if (anyActive) {
      this.warpMesh.instanceMatrix.needsUpdate = true;
    }
  }

  // -------------------------------------------------------------------------
  // 6. High-Speed Taillight Afterglow Ribbons
  // -------------------------------------------------------------------------

  private updateTailTrails(dt: number, state: VehicleState, rig: CarMeshRig): void {
    this.trailSampleTimer += dt;
    const sampleStep = 0.014;

    if (this.trailSampleTimer >= sampleStep) {
      this.trailSampleTimer = 0;

      // Shift history ring down (newest at index 0)
      for (let i = TAIL_TRAIL_SEGMENTS - 1; i > 0; i--) {
        const dst = this.trailHistory[i];
        const src = this.trailHistory[i - 1];
        dst.valid = src.valid;
        dst.leftPos.copy(src.leftPos);
        dst.rightPos.copy(src.rightPos);
        dst.alpha = src.alpha * 0.91;
        dst.r = src.r;
        dst.g = src.g;
        dst.b = src.b;
      }

      const intensity =
        state.boost > 0.08
          ? Math.min(0.44, 0.22 + state.boost * 0.24)
          : state.speedKmh > 190
            ? Math.min(0.36, ((state.speedKmh - 190) / 145) * 0.36)
            : 0;

      const head = this.trailHistory[0];
      if (intensity > 0.02) {
        const anchors = rig.root.userData.vfxAnchors as
          | { tailLeft?: THREE.Object3D; tailRight?: THREE.Object3D }
          | undefined;

        if (anchors?.tailLeft && anchors?.tailRight) {
          anchors.tailLeft.getWorldPosition(head.leftPos);
          anchors.tailRight.getWorldPosition(head.rightPos);
        } else {
          const fwdX = Math.sin(state.heading);
          const fwdZ = Math.cos(state.heading);
          const rightX = -Math.cos(state.heading);
          const rightZ = Math.sin(state.heading);
          head.leftPos.set(
            state.position.x - fwdX * 2.2 - rightX * 0.65,
            state.position.y + 0.72,
            state.position.z - fwdZ * 2.2 - rightZ * 0.65
          );
          head.rightPos.set(
            state.position.x - fwdX * 2.2 + rightX * 0.65,
            state.position.y + 0.72,
            state.position.z - fwdZ * 2.2 + rightZ * 0.65
          );
        }

        head.valid = true;
        head.alpha = intensity;
        if (state.boost > 0.08) {
          // Warm sakura-crimson-magenta high-speed nitrous afterglow (NEVER pale cyan laser wires!)
          head.r = 1.0;
          head.g = 0.06;
          head.b = 0.26;
        } else {
          // Iconic Tokyo Wangan deep ruby-crimson LED afterglow streak!
          head.r = 0.96;
          head.g = 0.02;
          head.b = 0.06;
        }
      } else {
        head.valid = false;
        head.alpha = 0;
      }
    }

    // Rebuild dual feathered atmospheric glowing light ribbons
    const halfRibbonH = 0.095;
    let quadIdx = 0;
    const pos = this.trailPositions;
    const col = this.trailColors;
    const alp = this.trailAlphas;

    for (let side = 0; side < 2; side++) {
      for (let i = 0; i < TAIL_TRAIL_SEGMENTS - 1; i++) {
        const s0 = this.trailHistory[i];
        const s1 = this.trailHistory[i + 1];
        const vBase = quadIdx * 4;
        const pBase = vBase * 3;
        quadIdx++;

        if (!s0.valid || !s1.valid || s0.alpha < 0.01) {
          alp[vBase] = 0;
          alp[vBase + 1] = 0;
          alp[vBase + 2] = 0;
          alp[vBase + 3] = 0;
          continue;
        }

        const p0 = side === 0 ? s0.leftPos : s0.rightPos;
        const p1 = side === 0 ? s1.leftPos : s1.rightPos;

        // Guard against long stretched segment after teleport
        if (p0.distanceToSquared(p1) > 49) {
          alp[vBase] = 0;
          alp[vBase + 1] = 0;
          alp[vBase + 2] = 0;
          alp[vBase + 3] = 0;
          continue;
        }

        const taper0 = 1 - i / TAIL_TRAIL_SEGMENTS;
        const taper1 = 1 - (i + 1) / TAIL_TRAIL_SEGMENTS;
        const h0 = halfRibbonH * taper0;
        const h1 = halfRibbonH * taper1;

        pos[pBase] = p0.x;
        pos[pBase + 1] = p0.y - h0;
        pos[pBase + 2] = p0.z;

        pos[pBase + 3] = p0.x;
        pos[pBase + 4] = p0.y + h0;
        pos[pBase + 5] = p0.z;

        pos[pBase + 6] = p1.x;
        pos[pBase + 7] = p1.y - h1;
        pos[pBase + 8] = p1.z;

        pos[pBase + 9] = p1.x;
        pos[pBase + 10] = p1.y + h1;
        pos[pBase + 11] = p1.z;

        col[pBase] = s0.r;
        col[pBase + 1] = s0.g;
        col[pBase + 2] = s0.b;
        col[pBase + 3] = s0.r;
        col[pBase + 4] = s0.g;
        col[pBase + 5] = s0.b;
        col[pBase + 6] = s1.r;
        col[pBase + 7] = s1.g;
        col[pBase + 8] = s1.b;
        col[pBase + 9] = s1.r;
        col[pBase + 10] = s1.g;
        col[pBase + 11] = s1.b;

        const a0 = s0.alpha * Math.pow(taper0, 2.2);
        const a1 = s1.alpha * Math.pow(taper1, 2.2);
        alp[vBase] = a0;
        alp[vBase + 1] = a0;
        alp[vBase + 2] = a1;
        alp[vBase + 3] = a1;
      }
    }

    (this.trailGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.trailGeo.attributes.aColor as THREE.BufferAttribute).needsUpdate = true;
    (this.trailGeo.attributes.aAlpha as THREE.BufferAttribute).needsUpdate = true;
  }

  // -------------------------------------------------------------------------
  // 7. Bonus Board Smash Shards + Expanding XP Rings
  // -------------------------------------------------------------------------

  private updateBoardSmash(dt: number): void {
    let anyShard = false;
    for (let i = 0; i < MAX_SMASH_SHARDS; i++) {
      const sh = this.shardPool[i];
      if (!sh.active) continue;
      anyShard = true;

      sh.age += dt;
      if (sh.age >= sh.maxAge) {
        sh.active = false;
        this.shardMesh.setMatrixAt(i, this.zeroMatrix);
        continue;
      }

      sh.vy -= 18.5 * dt;
      sh.x += sh.vx * dt;
      sh.y += sh.vy * dt;
      sh.z += sh.vz * dt;
      if (sh.y < sh.floorY) {
        sh.y = sh.floorY;
        sh.vy = Math.abs(sh.vy) * 0.42;
        sh.vx *= 0.72;
        sh.vz *= 0.72;
      }

      sh.rx += sh.vrx * dt;
      sh.ry += sh.vry * dt;
      sh.rz += sh.vrz * dt;

      const life = 1 - sh.age / sh.maxAge;
      const sc = sh.scale * Math.pow(life, 0.5);
      this.tmpPos3.set(sh.x, sh.y, sh.z);
      this.tmpEuler.set(sh.rx, sh.ry, sh.rz);
      this.tmpQuat.setFromEuler(this.tmpEuler);
      this.tmpScale.set(sc * 1.4, sc * 0.55, sc);
      this.tmpMat4.compose(this.tmpPos3, this.tmpQuat, this.tmpScale);
      this.shardMesh.setMatrixAt(i, this.tmpMat4);
    }

    if (anyShard) {
      this.shardMesh.instanceMatrix.needsUpdate = true;
    }

    for (let i = 0; i < this.smashRings.length; i++) {
      const r = this.smashRings[i];
      if (!r.active) continue;
      r.age += dt;
      if (r.age >= r.maxAge) {
        r.active = false;
        r.mesh.visible = false;
        continue;
      }
      const u = r.age / r.maxAge;
      const easeOut = 1 - (1 - u) * (1 - u);
      const radius = 0.8 + easeOut * 11.5;
      r.mesh.scale.set(radius, radius, radius);
      r.mesh.position.y += dt * 4.5;
      r.mat.opacity = (1 - u) * (1 - u) * 0.92;
    }
  }

  // -------------------------------------------------------------------------
  // 8. Speed Trap Radar Camera Double-Strobe Flash
  // -------------------------------------------------------------------------

  private updateSpeedTrapFlash(dt: number): void {
    if (this.flashTimer <= 0) {
      if (this.flashSprite.visible) {
        this.flashSprite.visible = false;
        this.flashLight.intensity = 0;
      }
      return;
    }

    this.flashTimer = Math.max(0, this.flashTimer - dt);
    const u = 1 - this.flashTimer / this.flashDuration;

    // Crisp authentic dual-pulse speed-camera strobe!
    let pulse = 0;
    if (u < 0.24) {
      pulse = Math.sin((u / 0.24) * Math.PI);
    } else if (u > 0.34 && u < 0.86) {
      pulse = Math.sin(((u - 0.34) / 0.52) * Math.PI) * 0.82;
    }

    const scale = 8.0 + pulse * 16.0;
    this.flashSprite.scale.set(scale, scale, 1);
    this.flashMat.opacity = Math.min(1, pulse * 1.15);
    this.flashLight.intensity = pulse * 160.0;
  }

  // -------------------------------------------------------------------------
  // Cleanup
  // -------------------------------------------------------------------------

  public dispose(): void {
    this.scene.remove(this.group);

    this.skidGeo.dispose();
    this.skidMat.dispose();
    this.smokeGeo.dispose();
    this.smokeMat.dispose();
    this.smokeTex.dispose();
    this.sparkGeo.dispose();
    this.sparkMat.dispose();
    this.sakuraGeo.dispose();
    this.sakuraMat.dispose();
    this.warpGeo.dispose();
    this.warpMat.dispose();
    this.trailGeo.dispose();
    this.trailMat.dispose();
    this.shardGeo.dispose();
    this.shardMat.dispose();
    this.ringGeo.dispose();
    for (const r of this.smashRings) {
      r.mat.dispose();
    }
    this.flashTex.dispose();
    this.flashMat.dispose();
  }
}
