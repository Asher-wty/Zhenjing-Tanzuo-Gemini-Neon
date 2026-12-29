import * as THREE from 'three';
import type { AtmospherePalette, ProceduralTextureSet, SimulationState } from '../../types';

const _e1 = new THREE.Vector3();
const _e2 = new THREE.Vector3();
const _fn = new THREE.Vector3();

function pushOrientedQuad(
  positions: number[],
  normals: number[],
  uvs: number[],
  p0: THREE.Vector3,
  p1: THREE.Vector3,
  p2: THREE.Vector3,
  p3: THREE.Vector3,
  uv0: [number, number],
  uv1: [number, number],
  uv2: [number, number],
  uv3: [number, number],
  outwardHint: THREE.Vector3
): void {
  _e1.subVectors(p1, p0);
  _e2.subVectors(p2, p0);
  _fn.crossVectors(_e1, _e2);
  const len = _fn.length();
  if (len < 1e-8) return;
  _fn.divideScalar(len);

  const flip = _fn.dot(outwardHint) < 0;
  if (flip) _fn.negate();

  const pushTri = (
    a: THREE.Vector3,
    b: THREE.Vector3,
    c: THREE.Vector3,
    ua: [number, number],
    ub: [number, number],
    uc: [number, number]
  ) => {
    positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    normals.push(_fn.x, _fn.y, _fn.z, _fn.x, _fn.y, _fn.z, _fn.x, _fn.y, _fn.z);
    uvs.push(ua[0], ua[1], ub[0], ub[1], uc[0], uc[1]);
  };

  if (!flip) {
    pushTri(p0, p1, p2, uv0, uv1, uv2);
    pushTri(p0, p2, p3, uv0, uv2, uv3);
  } else {
    pushTri(p0, p2, p1, uv0, uv2, uv1);
    pushTri(p0, p3, p2, uv0, uv3, uv2);
  }
}

function pushOrientedTri(
  positions: number[],
  normals: number[],
  uvs: number[],
  p0: THREE.Vector3,
  p1: THREE.Vector3,
  p2: THREE.Vector3,
  uv0: [number, number],
  uv1: [number, number],
  uv2: [number, number],
  outwardHint: THREE.Vector3
): void {
  _e1.subVectors(p1, p0);
  _e2.subVectors(p2, p0);
  _fn.crossVectors(_e1, _e2);
  const len = _fn.length();
  if (len < 1e-8) return;
  _fn.divideScalar(len);

  const flip = _fn.dot(outwardHint) < 0;
  if (flip) _fn.negate();

  if (!flip) {
    positions.push(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z, p2.x, p2.y, p2.z);
    uvs.push(uv0[0], uv0[1], uv1[0], uv1[1], uv2[0], uv2[1]);
  } else {
    positions.push(p0.x, p0.y, p0.z, p2.x, p2.y, p2.z, p1.x, p1.y, p1.z);
    uvs.push(uv0[0], uv0[1], uv2[0], uv2[1], uv1[0], uv1[1]);
  }
  normals.push(_fn.x, _fn.y, _fn.z, _fn.x, _fn.y, _fn.z, _fn.x, _fn.y, _fn.z);
}

/**
 * Push a chamfered 8-edge rectangular beam segment between two 3D points `start -> end`
 * with independent start/end width (side) and depth (normal) taper and crisp faceted bevels.
 */
function pushChamferedBeam(
  positions: number[],
  normals: number[],
  uvs: number[],
  start: THREE.Vector3,
  end: THREE.Vector3,
  hwStart: number,
  hdStart: number,
  hwEnd: number,
  hdEnd: number,
  bevelRatio = 0.22,
  uvScale = 0.35,
  upHint?: THREE.Vector3
): void {
  const axis = new THREE.Vector3().subVectors(end, start);
  const len = axis.length();
  if (len < 1e-5) return;
  axis.divideScalar(len);

  const ref = upHint ?? (Math.abs(axis.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0));
  const side = new THREE.Vector3().crossVectors(axis, ref).normalize();
  const depthDir = new THREE.Vector3().crossVectors(side, axis).normalize();

  const makeRing = (center: THREE.Vector3, hw: number, hd: number): THREE.Vector3[] => {
    const bw = hw * bevelRatio;
    const bd = hd * bevelRatio;
    const pts2d: Array<[number, number]> = [
      [-hw + bw, -hd],
      [hw - bw, -hd],
      [hw, -hd + bd],
      [hw, hd - bd],
      [hw - bw, hd],
      [-hw + bw, hd],
      [-hw, hd - bd],
      [-hw, -hd + bd],
    ];
    return pts2d.map(([s, d]) =>
      center.clone().addScaledVector(side, s).addScaledVector(depthDir, d)
    );
  };

  const r0 = makeRing(start, hwStart, hdStart);
  const r1 = makeRing(end, hwEnd, hdEnd);
  const count = r0.length;

  for (let i = 0; i < count; i++) {
    const j = (i + 1) % count;
    const mid0 = r0[i].clone().add(r0[j]).multiplyScalar(0.5);
    const outHint = mid0.sub(start).normalize();
    pushOrientedQuad(
      positions,
      normals,
      uvs,
      r0[i],
      r0[j],
      r1[j],
      r1[i],
      [i / count, 0],
      [(i + 1) / count, 0],
      [(i + 1) / count, len * uvScale],
      [i / count, len * uvScale],
      outHint
    );
  }

  // Octagonal end caps (clean non-degenerate fan from center)
  const capTri = (ring: THREE.Vector3[], center: THREE.Vector3, dir: THREE.Vector3) => {
    for (let i = 0; i < count; i++) {
      const j = (i + 1) % count;
      pushOrientedTri(
        positions,
        normals,
        uvs,
        center,
        ring[i],
        ring[j],
        [0.5, 0.5],
        [0, 0],
        [1, 0],
        dir
      );
    }
  };
  capTri(r0, start, axis.clone().negate());
  capTri(r1, end, axis);
}

/**
 * Sweep an 8-point chamfered cross-section continuously along a 3D curve with
 * smoothly varying width/depth scale and razor-sharp creased cross-section normals.
 */
function pushSweptChamferedSpline(
  positions: number[],
  normals: number[],
  uvs: number[],
  samples: Array<{
    pos: THREE.Vector3;
    tangent: THREE.Vector3;
    normal: THREE.Vector3; // radial-plane normal
    binormal: THREE.Vector3; // tangential side
    hw: number;
    hd: number;
  }>,
  bevelRatio = 0.24,
  uvRepeatLen = 0.22
): void {
  const rings: THREE.Vector3[][] = [];
  const arcLens: number[] = [0];

  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    if (i > 0) {
      arcLens.push(arcLens[i - 1] + s.pos.distanceTo(samples[i - 1].pos));
    }
    const hw = s.hw;
    const hd = s.hd;
    const bw = hw * bevelRatio;
    const bd = hd * bevelRatio;

    // 8-vertex beveled octagon in (binormal, normal) plane
    const pts2d: Array<[number, number]> = [
      [-hw + bw, -hd],
      [hw - bw, -hd],
      [hw, -hd + bd],
      [hw, hd - bd],
      [hw - bw, hd],
      [-hw + bw, hd],
      [-hw, hd - bd],
      [-hw, -hd + bd],
    ];
    rings.push(
      pts2d.map(([u, v]) =>
        s.pos.clone().addScaledVector(s.binormal, u).addScaledVector(s.normal, v)
      )
    );
  }

  const sides = 8;
  for (let i = 0; i < samples.length - 1; i++) {
    const v0 = arcLens[i] * uvRepeatLen;
    const v1 = arcLens[i + 1] * uvRepeatLen;
    const cMid = samples[i].pos.clone().lerp(samples[i + 1].pos, 0.5);

    for (let k = 0; k < sides; k++) {
      const kNext = (k + 1) % sides;
      const p0 = rings[i][k];
      const p1 = rings[i][kNext];
      const p2 = rings[i + 1][kNext];
      const p3 = rings[i + 1][k];

      const faceCenter = p0.clone().add(p1).add(p2).add(p3).multiplyScalar(0.25);
      const outHint = faceCenter.sub(cMid).normalize();

      pushOrientedQuad(
        positions,
        normals,
        uvs,
        p0,
        p1,
        p2,
        p3,
        [k / sides, v0],
        [(k + 1) / sides, v0],
        [(k + 1) / sides, v1],
        [k / sides, v1],
        outHint
      );
    }
  }

  // Cap start and end cleanly without degenerate triangles
  const first = samples[0];
  const last = samples[samples.length - 1];
  for (let k = 0; k < sides; k++) {
    const kNext = (k + 1) % sides;
    pushOrientedTri(
      positions,
      normals,
      uvs,
      first.pos,
      rings[0][k],
      rings[0][kNext],
      [0.5, 0.5],
      [0, 0],
      [1, 0],
      first.tangent.clone().negate()
    );
    pushOrientedTri(
      positions,
      normals,
      uvs,
      last.pos,
      rings[rings.length - 1][k],
      rings[rings.length - 1][kNext],
      [0.5, 0.5],
      [0, 0],
      [1, 0],
      last.tangent
    );
  }
}

/**
 * Faceted polygonal lathe builder (for stepped octagonal / 16-sided basalt terraces,
 * underside stabilizer tiers, and chamfered bevel moldings).
 */
function createFacetedLatheGeometry(
  profile: ReadonlyArray<readonly [number, number]>,
  sides: number,
  uvRepeatAround: number,
  angleOffset = 0
): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];

  for (let p = 0; p < profile.length - 1; p++) {
    const [r0, y0] = profile[p];
    const [r1, y1] = profile[p + 1];
    const segLen = Math.hypot(r1 - r0, y1 - y0);
    if (segLen < 1e-6) continue;

    // Outward 2D normal assuming profile walks from bottom->top along outer wall
    // (or top->bottom along inner wall) — we compute outward hint cleanly per face!
    const dr = r1 - r0;
    const dy = y1 - y0;
    const nr2 = dy / segLen;
    const ny2 = -dr / segLen;

    for (let i = 0; i < sides; i++) {
      const t0 = i / sides;
      const t1 = (i + 1) / sides;
      const a0 = t0 * Math.PI * 2 + angleOffset;
      const a1 = t1 * Math.PI * 2 + angleOffset;
      const aMid = (a0 + a1) * 0.5;

      const p00 = new THREE.Vector3(Math.cos(a0) * r0, y0, Math.sin(a0) * r0);
      const p10 = new THREE.Vector3(Math.cos(a1) * r0, y0, Math.sin(a1) * r0);
      const p11 = new THREE.Vector3(Math.cos(a1) * r1, y1, Math.sin(a1) * r1);
      const p01 = new THREE.Vector3(Math.cos(a0) * r1, y1, Math.sin(a0) * r1);

      const hint = new THREE.Vector3(Math.cos(aMid) * nr2, ny2, Math.sin(aMid) * nr2);
      pushOrientedQuad(
        positions,
        normals,
        uvs,
        p00,
        p10,
        p11,
        p01,
        [t0 * uvRepeatAround, p * 0.5],
        [t1 * uvRepeatAround, p * 0.5],
        [t1 * uvRepeatAround, (p + 1) * 0.5],
        [t0 * uvRepeatAround, (p + 1) * 0.5],
        hint
      );
    }
  }

  return buildGeo(positions, normals, uvs);
}

/**
 * Create a flat horizontal annular ring mapped cleanly for seamless circular rune strips.
 */
function createHorizontalRuneRing(
  innerR: number,
  outerR: number,
  y: number,
  segments: number,
  uvRepeatAround: number
): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const a = t * Math.PI * 2;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const u = t * uvRepeatAround;

    positions.push(c * innerR, y, s * innerR);
    normals.push(0, 1, 0);
    uvs.push(u, 0);

    positions.push(c * outerR, y, s * outerR);
    normals.push(0, 1, 0);
    uvs.push(u, 1);
  }

  for (let i = 0; i < segments; i++) {
    const a = i * 2;
    const c = a + 1;
    const b = (i + 1) * 2;
    const d = b + 1;
    // Looking from +Y, increasing theta goes clockwise, so (a, b, c) faces +Y
    indices.push(a, b, c, c, b, d);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

function buildGeo(positions: number[], normals: number[], uvs: number[]): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  return geo;
}

function createChamferedPrism(w: number, h: number, d: number, bevel = 0.08): THREE.BufferGeometry {
  const pos: number[] = [];
  const norm: number[] = [];
  const uv: number[] = [];
  const ratio = Math.min(0.32, bevel / Math.max(Math.min(w, d) * 0.5, 0.02));
  pushChamferedBeam(
    pos,
    norm,
    uv,
    new THREE.Vector3(0, -h * 0.5, 0),
    new THREE.Vector3(0, h * 0.5, 0),
    w * 0.5,
    d * 0.5,
    w * 0.5,
    d * 0.5,
    ratio,
    0.4,
    new THREE.Vector3(1, 0, 0)
  );
  return buildGeo(pos, norm, uv);
}

interface MonolithDescriptor {
  baseAngle: number;
  radius: number;
  baseY: number;
  heightScale: number;
  widthScale: number;
  orbitSpeed: number;
  bobAmp: number;
  bobFreq: number;
  phase: number;
  spinOffset: number;
}

export class CitadelArchitecture {
  readonly group = new THREE.Group();

  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];

  // Materials
  private readonly basaltMat: THREE.MeshStandardMaterial;
  private readonly obsidianMirrorMat: THREE.MeshStandardMaterial;
  private readonly titaniumMat: THREE.MeshStandardMaterial;
  private readonly goldMat: THREE.MeshStandardMaterial;
  private readonly energyConduitMat: THREE.MeshStandardMaterial;
  private readonly beaconMat: THREE.MeshStandardMaterial;
  private readonly fractureMat: THREE.MeshStandardMaterial;
  private readonly runeFloorMat: THREE.MeshBasicMaterial;
  private readonly holoRingMat: THREE.MeshBasicMaterial;
  private readonly holoBeamMat: THREE.MeshBasicMaterial;
  private readonly floorRuneTex: THREE.CanvasTexture;
  private readonly holoRuneTex: THREE.CanvasTexture;

  // Animated handles
  private readonly monoliths: MonolithDescriptor[] = [];
  private monolithStoneMesh!: THREE.InstancedMesh;
  private monolithGoldMesh!: THREE.InstancedMesh;
  private monolithFractureMesh!: THREE.InstancedMesh;

  private beaconCapstoneMesh!: THREE.InstancedMesh;
  private readonly beaconAngles = [
    (18 * Math.PI) / 180,
    (72 * Math.PI) / 180,
    (108 * Math.PI) / 180,
    (162 * Math.PI) / 180,
    (198 * Math.PI) / 180,
    (252 * Math.PI) / 180,
    (288 * Math.PI) / 180,
    (342 * Math.PI) / 180,
  ];

  private readonly holoGroup = new THREE.Group();
  private readonly holoRings: THREE.Object3D[] = [];
  private holoCoreCrystal!: THREE.Mesh;

  // Fixed world-space architectural anchor points (arch crown spires + inner arch containment nodes)
  private readonly archAnchorsLocal: THREE.Vector3[] = [];

  private readonly dummy = new THREE.Object3D();
  private readonly tmpColorA = new THREE.Color();
  private readonly tmpColorB = new THREE.Color();
  private readonly tmpVec = new THREE.Vector3();

  constructor(textures: ProceduralTextureSet) {
    this.group.name = 'CitadelArchitecture';

    this.floorRuneTex = textures.runeEmissive.clone();
    this.floorRuneTex.needsUpdate = true;
    this.holoRuneTex = textures.runeEmissive.clone();
    this.holoRuneTex.needsUpdate = true;

    this.basaltMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#252B36'),
      map: textures.basaltAlbedo,
      bumpMap: textures.basaltBump,
      bumpScale: 0.095,
      roughnessMap: textures.basaltRoughness,
      metalness: 0.26,
      roughness: 0.74,
      envMapIntensity: 0.88,
    });

    this.obsidianMirrorMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#101520'),
      map: textures.basaltAlbedo,
      bumpMap: textures.basaltBump,
      bumpScale: 0.02,
      metalness: 0.74,
      roughness: 0.22,
      envMapIntensity: 1.25,
    });

    this.titaniumMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#3F4858'),
      map: textures.titaniumAlbedo,
      bumpMap: textures.titaniumBump,
      bumpScale: 0.055,
      roughnessMap: textures.titaniumRoughness,
      metalness: 0.86,
      roughness: 0.38,
      envMapIntensity: 1.15,
    });

    this.goldMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#D5A85D'),
      map: textures.goldAlbedo,
      bumpMap: textures.goldBump,
      bumpScale: 0.048,
      metalness: 0.93,
      roughness: 0.28,
      envMapIntensity: 1.2,
    });

    this.energyConduitMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#28180A'),
      emissive: new THREE.Color('#E47824'),
      emissiveIntensity: 0.85,
      metalness: 0.28,
      roughness: 0.24,
    });

    this.beaconMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#382410'),
      emissive: new THREE.Color('#E59E48'),
      emissiveIntensity: 1.05,
      metalness: 0.22,
      roughness: 0.2,
    });

    this.fractureMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#241408'),
      emissive: new THREE.Color('#E2822E'),
      emissiveIntensity: 0.72,
      metalness: 0.24,
      roughness: 0.24,
    });

    this.runeFloorMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#D9A452'),
      map: this.floorRuneTex,
      transparent: true,
      opacity: 0.44,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    this.holoRingMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#E0B060'),
      map: this.holoRuneTex,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    this.holoBeamMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#D49E4E'),
      transparent: true,
      opacity: 0.1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    this.materials.push(
      this.basaltMat,
      this.obsidianMirrorMat,
      this.titaniumMat,
      this.goldMat,
      this.energyConduitMat,
      this.beaconMat,
      this.fractureMat,
      this.runeFloorMat,
      this.holoRingMat,
      this.holoBeamMat
    );

    this.buildSanctuaryDaisAndStabilizer();
    this.buildContainmentArches();
    this.buildCantileveredViaducts();
    this.buildLevitatingMonoliths();
    this.buildHolographicAstrolabe();
  }

  private trackGeo<T extends THREE.BufferGeometry>(geo: T): T {
    this.geometries.push(geo);
    return geo;
  }

  /**
   * 1. LOWER STEPPED SANCTUARY DAIS, OBSERVATORY, BEACON OBELISKS & UNDERSIDE STABILIZER
   * Spans y = -21.2 up to y = -8.0 (dais radius 9..18.6, mirror basin 0..9).
   */
  private buildSanctuaryDaisAndStabilizer(): void {
    const daisGroup = new THREE.Group();
    daisGroup.name = 'SanctuaryDais';
    this.group.add(daisGroup);

    // Multi-tiered chamfered 16-sided stepped basalt citadel plinth (y = -13.5 to -8.0)
    const daisProfile: ReadonlyArray<readonly [number, number]> = [
      [14.2, -13.5],
      [18.2, -13.5],
      [18.8, -12.8],
      [18.8, -11.7],
      [18.1, -11.2],
      [17.9, -10.2],
      [17.1, -9.7],
      [16.8, -8.95],
      [16.3, -8.65],
      [11.2, -8.65],
      [10.7, -8.0],
      [9.1, -8.0],
      [8.65, -8.58],
      [0.01, -8.58],
    ];
    const daisGeo = this.trackGeo(createFacetedLatheGeometry(daisProfile, 16, 12, Math.PI / 16));
    daisGroup.add(new THREE.Mesh(daisGeo, this.basaltMat));

    // Central polished dark obsidian solar reflection well floor (r = 0..8.62, y = -8.55)
    const wellGeo = this.trackGeo(new THREE.CylinderGeometry(8.62, 8.62, 0.08, 32));
    const wellMesh = new THREE.Mesh(wellGeo, this.obsidianMirrorMat);
    wellMesh.position.y = -8.56;
    daisGroup.add(wellMesh);

    // Architectural beveled champagne-gold cornice trim bands hugging each sanctuary terrace lip
    const trimLevels: Array<[number, number, number]> = [
      [18.92, -12.25, 0.24],
      [18.02, -10.7, 0.2],
      [16.92, -9.25, 0.18],
      [10.78, -8.22, 0.18],
      [9.02, -8.12, 0.14],
    ];
    const trimPos: number[] = [];
    const trimNorm: number[] = [];
    const trimUv: number[] = [];
    for (const [r, y, h] of trimLevels) {
      const bandProfile: ReadonlyArray<readonly [number, number]> = [
        [r - 0.18, y - h * 0.5],
        [r, y - h * 0.5],
        [r + 0.12, y],
        [r, y + h * 0.5],
        [r - 0.18, y + h * 0.5],
      ];
      const g = createFacetedLatheGeometry(bandProfile, 16, 16, Math.PI / 16);
      const p = g.attributes.position.array as Float32Array;
      const n = g.attributes.normal.array as Float32Array;
      const u = g.attributes.uv.array as Float32Array;
      for (let i = 0; i < p.length; i++) trimPos.push(p[i]);
      for (let i = 0; i < n.length; i++) trimNorm.push(n[i]);
      for (let i = 0; i < u.length; i++) trimUv.push(u[i]);
      g.dispose();
    }
    // Add inlaid concentric bronze compass rings & 8 radial meridians inside the mirror well
    for (const ringR of [2.9, 5.4, 7.9]) {
      const ringP: ReadonlyArray<readonly [number, number]> = [
        [ringR - 0.14, -8.52],
        [ringR + 0.14, -8.52],
        [ringR + 0.1, -8.45],
        [ringR - 0.1, -8.45],
        [ringR - 0.14, -8.52],
      ];
      const g = createFacetedLatheGeometry(ringP, 32, 16, 0);
      const p = g.attributes.position.array as Float32Array;
      const n = g.attributes.normal.array as Float32Array;
      const u = g.attributes.uv.array as Float32Array;
      for (let i = 0; i < p.length; i++) trimPos.push(p[i]);
      for (let i = 0; i < n.length; i++) trimNorm.push(n[i]);
      for (let i = 0; i < u.length; i++) trimUv.push(u[i]);
      g.dispose();
    }
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      pushChamferedBeam(
        trimPos,
        trimNorm,
        trimUv,
        new THREE.Vector3(Math.cos(a) * 1.4, -8.5, Math.sin(a) * 1.4),
        new THREE.Vector3(Math.cos(a) * 8.5, -8.5, Math.sin(a) * 8.5),
        0.09,
        0.05,
        0.09,
        0.05,
        0.2,
        0.5
      );
    }
    daisGroup.add(new THREE.Mesh(this.trackGeo(buildGeo(trimPos, trimNorm, trimUv)), this.goldMat));

    // Recessed glowing rune floor channels on observatory promenade & inner altar
    const runeFloor1 = this.trackGeo(createHorizontalRuneRing(11.6, 13.1, -8.61, 64, 8));
    const runeFloor2 = this.trackGeo(createHorizontalRuneRing(14.5, 15.5, -8.61, 64, 10));
    const runeFloor3 = this.trackGeo(createHorizontalRuneRing(5.8, 7.2, -8.48, 64, 6));
    daisGroup.add(
      new THREE.Mesh(runeFloor1, this.runeFloorMat),
      new THREE.Mesh(runeFloor2, this.runeFloorMat),
      new THREE.Mesh(runeFloor3, this.runeFloorMat)
    );

    // Perimeter Observatory Balustrade Posts (44 chamfered monolith bollards + gold cap finials, clearing viaduct entrances)
    const postGeo = this.trackGeo(createChamferedPrism(0.32, 1.25, 0.32, 0.05));
    const capGeo = this.trackGeo(createChamferedPrism(0.38, 0.16, 0.38, 0.05));
    const validPostAngles: number[] = [];
    const postSlots = 48;
    for (let i = 0; i < postSlots; i++) {
      const a = (i / postSlots) * Math.PI * 2;
      // Leave clean portal entry gaps along +X, -X, +Z, -Z viaduct approaches
      const mod90 = Math.abs(((a + Math.PI / 4) % (Math.PI / 2)) - Math.PI / 4);
      if (mod90 < 0.12) continue;
      validPostAngles.push(a);
    }
    const posts = new THREE.InstancedMesh(postGeo, this.titaniumMat, validPostAngles.length);
    const caps = new THREE.InstancedMesh(capGeo, this.goldMat, validPostAngles.length);
    for (let i = 0; i < validPostAngles.length; i++) {
      const a = validPostAngles[i];
      const r = 16.05;
      this.dummy.position.set(Math.cos(a) * r, -8.04, Math.sin(a) * r);
      this.dummy.rotation.set(0, -a, 0);
      this.dummy.scale.set(1, 1, 1);
      this.dummy.updateMatrix();
      posts.setMatrixAt(i, this.dummy.matrix);

      this.dummy.position.set(Math.cos(a) * r, -7.36, Math.sin(a) * r);
      this.dummy.updateMatrix();
      caps.setMatrixAt(i, this.dummy.matrix);
    }
    posts.instanceMatrix.needsUpdate = true;
    caps.instanceMatrix.needsUpdate = true;
    daisGroup.add(posts, caps);

    // 8 Vertical Sanctuary Beacon Obelisks flanking the 4 viaduct gateways (r = 17.3, y = -11.5 -> -3.4)
    const obShaftPos: number[] = [];
    const obShaftNorm: number[] = [];
    const obShaftUv: number[] = [];
    pushChamferedBeam(
      obShaftPos,
      obShaftNorm,
      obShaftUv,
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 2.2, 0),
      0.86,
      0.86,
      0.66,
      0.66,
      0.24,
      0.35,
      new THREE.Vector3(1, 0, 0)
    );
    pushChamferedBeam(
      obShaftPos,
      obShaftNorm,
      obShaftUv,
      new THREE.Vector3(0, 2.2, 0),
      new THREE.Vector3(0, 7.6, 0),
      0.62,
      0.62,
      0.28,
      0.28,
      0.26,
      0.35,
      new THREE.Vector3(1, 0, 0)
    );
    const obShaftGeo = this.trackGeo(buildGeo(obShaftPos, obShaftNorm, obShaftUv));

    const obGoldPos: number[] = [];
    const obGoldNorm: number[] = [];
    const obGoldUv: number[] = [];
    for (const [cy, cr] of [
      [2.15, 0.78],
      [4.9, 0.56],
      [7.4, 0.38],
    ]) {
      pushChamferedBeam(
        obGoldPos,
        obGoldNorm,
        obGoldUv,
        new THREE.Vector3(0, cy - 0.16, 0),
        new THREE.Vector3(0, cy + 0.16, 0),
        cr,
        cr,
        cr * 0.94,
        cr * 0.94,
        0.24,
        0.5,
        new THREE.Vector3(1, 0, 0)
      );
    }
    const obGoldGeo = this.trackGeo(buildGeo(obGoldPos, obGoldNorm, obGoldUv));

    const obSlitGeo = this.trackGeo(createChamferedPrism(0.14, 4.9, 0.96, 0.03));

    const obCount = this.beaconAngles.length;
    const obShafts = new THREE.InstancedMesh(obShaftGeo, this.basaltMat, obCount);
    const obGolds = new THREE.InstancedMesh(obGoldGeo, this.goldMat, obCount);
    const obSlits = new THREE.InstancedMesh(obSlitGeo, this.energyConduitMat, obCount);

    // Floating octahedron diamond micro-capstones hovering above the 8 beacon obelisks
    const capOctGeo = new THREE.OctahedronGeometry(0.42, 0);
    const capOctFaceted = this.trackGeo(capOctGeo.index ? capOctGeo.toNonIndexed() : capOctGeo);
    if (capOctFaceted !== capOctGeo) capOctGeo.dispose();
    capOctFaceted.computeVertexNormals();
    this.beaconCapstoneMesh = new THREE.InstancedMesh(capOctFaceted, this.beaconMat, obCount);

    for (let i = 0; i < obCount; i++) {
      const a = this.beaconAngles[i];
      const r = 17.3;
      this.dummy.position.set(Math.cos(a) * r, -11.4, Math.sin(a) * r);
      this.dummy.rotation.set(0, -a, 0);
      this.dummy.scale.set(1, 1, 1);
      this.dummy.updateMatrix();
      obShafts.setMatrixAt(i, this.dummy.matrix);
      obGolds.setMatrixAt(i, this.dummy.matrix);

      this.dummy.position.set(Math.cos(a) * r, -6.5, Math.sin(a) * r);
      this.dummy.updateMatrix();
      obSlits.setMatrixAt(i, this.dummy.matrix);
    }
    obShafts.instanceMatrix.needsUpdate = true;
    obGolds.instanceMatrix.needsUpdate = true;
    obSlits.instanceMatrix.needsUpdate = true;
    daisGroup.add(obShafts, obGolds, obSlits, this.beaconCapstoneMesh);

    // UNDERSIDE GRAVITY STABILIZER / THRUSTER CORE (y = -13.5 down to y = -21.2)
    const underProfile: ReadonlyArray<readonly [number, number]> = [
      [0.01, -21.2],
      [0.65, -20.0],
      [2.2, -19.2],
      [3.6, -18.5],
      [3.9, -17.7],
      [6.4, -17.0],
      [7.2, -16.2],
      [10.2, -15.4],
      [11.4, -14.5],
      [14.4, -13.5],
    ];
    const underGeo = this.trackGeo(createFacetedLatheGeometry(underProfile, 16, 10, Math.PI / 16));
    daisGroup.add(new THREE.Mesh(underGeo, this.titaniumMat));

    // 8 Monumental Underside Diagonal Keel Buttress Fins radiating under the citadel
    const keelPos: number[] = [];
    const keelNorm: number[] = [];
    const keelUv: number[] = [];
    const underConduitPos: number[] = [];
    const underConduitNorm: number[] = [];
    const underConduitUv: number[] = [];

    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const pTop = new THREE.Vector3(c * 16.8, -12.6, s * 16.8);
      const pMid = new THREE.Vector3(c * 10.6, -15.6, s * 10.6);
      const pBot = new THREE.Vector3(c * 3.1, -18.9, s * 3.1);

      pushChamferedBeam(keelPos, keelNorm, keelUv, pTop, pMid, 0.56, 0.92, 0.44, 0.72, 0.22, 0.3);
      pushChamferedBeam(keelPos, keelNorm, keelUv, pMid, pBot, 0.44, 0.72, 0.32, 0.48, 0.22, 0.3);

      // Glowing downward anchor plasma conduit hugging each keel spine
      pushChamferedBeam(
        underConduitPos,
        underConduitNorm,
        underConduitUv,
        new THREE.Vector3(c * 14.8, -13.7, s * 14.8),
        new THREE.Vector3(c * 2.4, -19.5, s * 2.4),
        0.13,
        0.16,
        0.1,
        0.13,
        0.2,
        0.4
      );
    }

    // 3 Concentric Underside Glowing Stabilizer Containment Rings
    for (const [rr, ry] of [
      [11.3, -14.75],
      [7.15, -16.45],
      [3.75, -18.1],
    ]) {
      const ringP: ReadonlyArray<readonly [number, number]> = [
        [rr - 0.16, ry - 0.14],
        [rr + 0.16, ry - 0.14],
        [rr + 0.22, ry],
        [rr + 0.16, ry + 0.14],
        [rr - 0.16, ry + 0.14],
      ];
      const g = createFacetedLatheGeometry(ringP, 24, 12, 0);
      const p = g.attributes.position.array as Float32Array;
      const n = g.attributes.normal.array as Float32Array;
      const u = g.attributes.uv.array as Float32Array;
      for (let i = 0; i < p.length; i++) underConduitPos.push(p[i]);
      for (let i = 0; i < n.length; i++) underConduitNorm.push(n[i]);
      for (let i = 0; i < u.length; i++) underConduitUv.push(u[i]);
      g.dispose();
    }

    daisGroup.add(new THREE.Mesh(this.trackGeo(buildGeo(keelPos, keelNorm, keelUv)), this.basaltMat));
    daisGroup.add(
      new THREE.Mesh(
        this.trackGeo(buildGeo(underConduitPos, underConduitNorm, underConduitUv)),
        this.energyConduitMat
      )
    );

    // Central downward plasma stabilizer focusing crystal at y = -20.8
    const emitterGeo = new THREE.OctahedronGeometry(0.95, 0);
    emitterGeo.scale(1, 2.2, 1);
    const emitterFaceted = this.trackGeo(emitterGeo.index ? emitterGeo.toNonIndexed() : emitterGeo);
    if (emitterFaceted !== emitterGeo) emitterGeo.dispose();
    emitterFaceted.computeVertexNormals();
    const emitter = new THREE.Mesh(emitterFaceted, this.beaconMat);
    emitter.position.y = -20.5;
    daisGroup.add(emitter);
  }

  /**
   * 2. SIX COLOSSAL SOARING CONTAINMENT RIB ARCHES (0, 60, 120, 180, 240, 300 deg)
   * Sweeps from lower dais perimeter (r = 16.5, y = -11.4), splits into twin Gothic portal
   * ribs straddling the +X/-X viaduct bridges cleanly, flares outward to r = 29.2 around
   * the equator (clearing Ring 4 at r = 26.0!), then arches heroically inward to y = +16.6
   * crowned with triple gilded spires & plasma lightning electrodes.
   */
  private buildContainmentArches(): void {
    // Master arch built in +X radial plane (X = radial r, Y = height, Z = tangential split)
    const spineCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(16.5, -11.4, 0),
      new THREE.Vector3(23.2, -7.8, 0),
      new THREE.Vector3(28.6, -1.6, 0),
      new THREE.Vector3(29.3, 4.4, 0),
      new THREE.Vector3(25.6, 10.6, 0),
      new THREE.Vector3(19.6, 14.9, 0),
      new THREE.Vector3(13.8, 16.6, 0),
    ]);

    const steps = 42;
    const stonePos: number[] = [];
    const stoneNorm: number[] = [];
    const stoneUv: number[] = [];

    const titPos: number[] = [];
    const titNorm: number[] = [];
    const titUv: number[] = [];

    const goldPos: number[] = [];
    const goldNorm: number[] = [];
    const goldUv: number[] = [];

    const energyPos: number[] = [];
    const energyNorm: number[] = [];
    const energyUv: number[] = [];

    const leftSamples: Array<{
      pos: THREE.Vector3;
      tangent: THREE.Vector3;
      normal: THREE.Vector3;
      binormal: THREE.Vector3;
      hw: number;
      hd: number;
    }> = [];
    const rightSamples: typeof leftSamples = [];
    const dorsalFinSamples: typeof leftSamples = [];
    const conduitSamples: typeof leftSamples = [];

    const zBinormal = new THREE.Vector3(0, 0, 1);

    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const pt = spineCurve.getPoint(t);
      const tan = spineCurve.getTangent(t).normalize();
      // Radial-plane normal pointing outward from star core
      const radNormal = new THREE.Vector3().crossVectors(tan, zBinormal).normalize();
      // Ensure radNormal points generally outward away from (0,0,0)
      if (radNormal.dot(pt) < 0) radNormal.negate();

      // Twin-rib tangential half-spacing: wide at base (±2.15) to straddle viaduct roadways cleanly,
      // tapering gracefully to ±0.88 at the soaring cathedral crown!
      const splay = THREE.MathUtils.lerp(2.15, 0.88, Math.pow(t, 0.72));
      const ribHW = THREE.MathUtils.lerp(0.68, 0.36, t);
      const ribHD = THREE.MathUtils.lerp(1.22, 0.62, Math.pow(t, 0.85));

      leftSamples.push({
        pos: pt.clone().addScaledVector(zBinormal, -splay),
        tangent: tan.clone(),
        normal: radNormal.clone(),
        binormal: zBinormal.clone(),
        hw: ribHW,
        hd: ribHD,
      });
      rightSamples.push({
        pos: pt.clone().addScaledVector(zBinormal, splay),
        tangent: tan.clone(),
        normal: radNormal.clone(),
        binormal: zBinormal.clone(),
        hw: ribHW,
        hd: ribHD,
      });

      // Outer soaring dorsal flying-buttress fin crest (adds dramatic Dune silhouette thickness!)
      if (t >= 0.14 && t <= 0.92) {
        const finEnv = Math.sin(((t - 0.14) / 0.78) * Math.PI);
        dorsalFinSamples.push({
          pos: pt.clone().addScaledVector(radNormal, ribHD * 0.95 + finEnv * 0.95),
          tangent: tan.clone(),
          normal: radNormal.clone(),
          binormal: zBinormal.clone(),
          hw: 0.26 + finEnv * 0.22,
          hd: 0.35 + finEnv * 0.82,
        });
      }

      // Recessed inner star-facing glowing golden plasma conduit channel (sleek refined gauge)
      if (t >= 0.08) {
        conduitSamples.push({
          pos: pt.clone().addScaledVector(radNormal, -ribHD * 0.44),
          tangent: tan.clone(),
          normal: radNormal.clone(),
          binormal: zBinormal.clone(),
          hw: 0.115,
          hd: 0.12,
        });
      }
    }

    // Sweep twin chamfered dark-basalt ribs + dorsal flying-buttress crest
    pushSweptChamferedSpline(stonePos, stoneNorm, stoneUv, leftSamples, 0.24, 0.18);
    pushSweptChamferedSpline(stonePos, stoneNorm, stoneUv, rightSamples, 0.24, 0.18);
    pushSweptChamferedSpline(stonePos, stoneNorm, stoneUv, dorsalFinSamples, 0.26, 0.2);

    // Sweep continuous inner star-facing luminous plasma energy spine
    pushSweptChamferedSpline(energyPos, energyNorm, energyUv, conduitSamples, 0.22, 0.25);

    // Heavy Structural Base Anchor Footing Pedestals for each split leg (r = 16.5, y = -12.6..-9.8)
    for (const sgn of [-1, 1]) {
      pushChamferedBeam(
        stonePos,
        stoneNorm,
        stoneUv,
        new THREE.Vector3(16.2, -13.0, sgn * 2.2),
        new THREE.Vector3(17.1, -10.4, sgn * 2.15),
        0.95,
        1.55,
        0.82,
        1.32,
        0.24,
        0.25
      );
    }

    // Titanium Horizontal Cross-Truss Tie-Beams & X-Bracing between twin ribs
    // Starting from i = 8 (y > -5.5) so the +X/-X viaduct bridges pass underneath with massive clearance!
    for (let i = 8; i <= steps - 1; i += 2) {
      const L = leftSamples[i];
      const R = rightSamples[i];
      const t = i / steps;
      const beamR = THREE.MathUtils.lerp(0.28, 0.16, t);

      pushChamferedBeam(titPos, titNorm, titUv, L.pos, R.pos, beamR, beamR * 1.3, beamR, beamR * 1.3, 0.22, 0.4);

      // Structural diagonal X-brace struts every other bay
      if (i + 2 <= steps - 1) {
        const L2 = leftSamples[i + 2];
        const R2 = rightSamples[i + 2];
        pushChamferedBeam(
          titPos,
          titNorm,
          titUv,
          L.pos,
          R2.pos,
          beamR * 0.48,
          beamR * 0.48,
          beamR * 0.48,
          beamR * 0.48,
          0.2,
          0.5
        );
        pushChamferedBeam(
          titPos,
          titNorm,
          titUv,
          R.pos,
          L2.pos,
          beamR * 0.48,
          beamR * 0.48,
          beamR * 0.48,
          beamR * 0.48,
          0.2,
          0.5
        );
      }

      // Sleek flush-wrapped chamfered bronze rib clasp straps + Gothic dorsal spire pinnacles every 6 stations
      if (i % 6 === 0) {
        const outerL = L.pos.clone().addScaledVector(L.normal, L.hd * 0.88);
        const outerR = R.pos.clone().addScaledVector(R.normal, R.hd * 0.88);
        pushChamferedBeam(goldPos, goldNorm, goldUv, outerL, outerR, 0.14, 0.16, 0.14, 0.16, 0.26, 0.5);

        const innerL = L.pos.clone().addScaledVector(L.normal, -L.hd * 0.84);
        const innerR = R.pos.clone().addScaledVector(R.normal, -R.hd * 0.84);
        pushChamferedBeam(goldPos, goldNorm, goldUv, innerL, innerR, 0.13, 0.15, 0.13, 0.15, 0.26, 0.5);

        // Stepped Gothic dorsal buttress pinnacle fins projecting off the outer arch back
        if (i >= 12 && i <= 30) {
          const midOuter = outerL.clone().lerp(outerR, 0.5);
          const finTip = midOuter
            .clone()
            .addScaledVector(L.normal, 1.85)
            .addScaledVector(L.tangent, 1.15);
          pushChamferedBeam(stonePos, stoneNorm, stoneUv, midOuter, finTip, 0.34, 0.52, 0.08, 0.12, 0.24, 0.35);
          // Gleaming gold pinnacle finial edge
          const goldTip = finTip.clone().addScaledVector(L.normal, 0.55).addScaledVector(L.tangent, 0.35);
          pushChamferedBeam(goldPos, goldNorm, goldUv, finTip, goldTip, 0.09, 0.12, 0.03, 0.04, 0.24, 0.5);
        }
      }
    }

    // Monumental Gothic Crown Apex Headstock & Triple Needle Spires at (13.8, 16.6, 0)
    const apex = new THREE.Vector3(13.8, 16.6, 0);
    // Heavy chamfered basalt crown housing
    pushChamferedBeam(
      stonePos,
      stoneNorm,
      stoneUv,
      new THREE.Vector3(15.2, 16.1, 0),
      new THREE.Vector3(12.6, 17.2, 0),
      1.25,
      0.95,
      0.85,
      0.68,
      0.24,
      0.3
    );
    // Gilded crown reliquary collar
    pushChamferedBeam(
      goldPos,
      goldNorm,
      goldUv,
      new THREE.Vector3(14.3, 16.3, 0),
      new THREE.Vector3(13.3, 16.9, 0),
      1.38,
      1.08,
      1.32,
      1.02,
      0.24,
      0.5
    );
    // Central soaring golden needle crown spire reaching y = +21.6
    pushChamferedBeam(
      goldPos,
      goldNorm,
      goldUv,
      new THREE.Vector3(13.9, 17.1, 0),
      new THREE.Vector3(12.2, 21.8, 0),
      0.34,
      0.42,
      0.04,
      0.05,
      0.25,
      0.4
    );
    // Flanking secondary cathedral twin spire needles
    for (const sgn of [-1, 1]) {
      pushChamferedBeam(
        titPos,
        titNorm,
        titUv,
        new THREE.Vector3(14.6, 16.7, sgn * 0.92),
        new THREE.Vector3(13.4, 20.1, sgn * 0.65),
        0.2,
        0.24,
        0.03,
        0.035,
        0.25,
        0.5
      );
    }
    // Star-facing glowing plasma containment prong / emitter crystal at crown tip (12.1, 17.0, 0)
    pushChamferedBeam(
      energyPos,
      energyNorm,
      energyUv,
      apex.clone().add(new THREE.Vector3(-0.6, 0.2, 0)),
      new THREE.Vector3(11.6, 17.2, 0),
      0.24,
      0.24,
      0.08,
      0.08,
      0.25,
      0.6
    );
    // Mid-arch inward plasma emitter node facing Ring 3/4
    pushChamferedBeam(
      energyPos,
      energyNorm,
      energyUv,
      new THREE.Vector3(28.3, 4.4, 0),
      new THREE.Vector3(26.6, 4.2, 0),
      0.26,
      0.26,
      0.1,
      0.1,
      0.25,
      0.6
    );

    const archStoneGeo = this.trackGeo(buildGeo(stonePos, stoneNorm, stoneUv));
    const archTitGeo = this.trackGeo(buildGeo(titPos, titNorm, titUv));
    const archGoldGeo = this.trackGeo(buildGeo(goldPos, goldNorm, goldUv));
    const archEnergyGeo = this.trackGeo(buildGeo(energyPos, energyNorm, energyUv));

    const archCount = 6;
    const archStoneMesh = new THREE.InstancedMesh(archStoneGeo, this.basaltMat, archCount);
    const archTitMesh = new THREE.InstancedMesh(archTitGeo, this.titaniumMat, archCount);
    const archGoldMesh = new THREE.InstancedMesh(archGoldGeo, this.goldMat, archCount);
    const archEnergyMesh = new THREE.InstancedMesh(archEnergyGeo, this.energyConduitMat, archCount);

    // Placed at 0, 60, 120, 180, 240, 300 deg:
    // - Straddles +X (0) and -X (180) viaducts cleanly via split twin-rib portal bases!
    // - Symmetrically frames +Z/-Z camera views at ±30 deg so the star core is never obstructed!
    for (let i = 0; i < archCount; i++) {
      const a = (i / archCount) * Math.PI * 2;
      this.dummy.position.set(0, 0, 0);
      this.dummy.rotation.set(0, -a, 0);
      this.dummy.scale.set(1, 1, 1);
      this.dummy.updateMatrix();
      archStoneMesh.setMatrixAt(i, this.dummy.matrix);
      archTitMesh.setMatrixAt(i, this.dummy.matrix);
      archGoldMesh.setMatrixAt(i, this.dummy.matrix);
      archEnergyMesh.setMatrixAt(i, this.dummy.matrix);

      // Register exact world-space anchor points for VFX plasma containment lightning!
      const crownTip = new THREE.Vector3(11.6, 17.2, 0).applyAxisAngle(
        new THREE.Vector3(0, 1, 0),
        -a
      );
      this.archAnchorsLocal.push(crownTip);

      // Also expose alternating mid-arch containment nodes
      if (i % 2 === 0) {
        const midNode = new THREE.Vector3(26.6, 4.2, 0).applyAxisAngle(
          new THREE.Vector3(0, 1, 0),
          -a
        );
        this.archAnchorsLocal.push(midNode);
      }
    }

    archStoneMesh.instanceMatrix.needsUpdate = true;
    archTitMesh.instanceMatrix.needsUpdate = true;
    archGoldMesh.instanceMatrix.needsUpdate = true;
    archEnergyMesh.instanceMatrix.needsUpdate = true;

    this.group.add(archStoneMesh, archTitMesh, archGoldMesh, archEnergyMesh);
  }

  /**
   * 3. FOUR CANTILEVERED VIADUCT BRIDGES (+X, -X, +Z, -Z, r = 15.8 -> 38.0, y = -9.5)
   * Complete with chamfered causeway deck, tapered underside Warren spaceframe truss,
   * mid-span monolithic pylon gateway, hexagonal outer landing pad, and deck guide-lights.
   */
  private buildCantileveredViaducts(): void {
    // Master viaduct aligned along +X from x = 15.6 to x = 42.2 at y = -9.5
    const deckPos: number[] = [];
    const deckNorm: number[] = [];
    const deckUv: number[] = [];

    const trussPos: number[] = [];
    const trussNorm: number[] = [];
    const trussUv: number[] = [];

    const goldPos: number[] = [];
    const goldNorm: number[] = [];
    const goldUv: number[] = [];

    const glowPos: number[] = [];
    const glowNorm: number[] = [];
    const glowUv: number[] = [];

    const deckY = -9.5;

    // Main chamfered basalt causeway slab (r = 15.6 .. 35.0)
    pushChamferedBeam(
      deckPos,
      deckNorm,
      deckUv,
      new THREE.Vector3(15.6, deckY - 0.22, 0),
      new THREE.Vector3(35.0, deckY - 0.22, 0),
      1.48,
      0.34,
      1.36,
      0.28,
      0.24,
      0.25
    );

    // Side parapet curbs along the bridge causeway
    for (const sgn of [-1, 1]) {
      pushChamferedBeam(
        deckPos,
        deckNorm,
        deckUv,
        new THREE.Vector3(16.0, deckY + 0.24, sgn * 1.38),
        new THREE.Vector3(34.6, deckY + 0.24, sgn * 1.28),
        0.16,
        0.22,
        0.15,
        0.2,
        0.24,
        0.3
      );
      // Inlaid burnished champagne-gold roadway guide rails
      pushChamferedBeam(
        goldPos,
        goldNorm,
        goldUv,
        new THREE.Vector3(16.0, deckY + 0.14, sgn * 0.72),
        new THREE.Vector3(34.8, deckY + 0.14, sgn * 0.66),
        0.07,
        0.05,
        0.07,
        0.05,
        0.2,
        0.5
      );
    }

    // Tapered Underside Warren Spaceframe Truss Cage (x = 16.4 -> 35.2)
    const trussBays = 9;
    const xStart = 16.4;
    const xEnd = 35.0;
    const trussDepthAt = (t: number) => THREE.MathUtils.lerp(3.15, 1.15, Math.pow(t, 0.85));

    for (const sgn of [-1, 1]) {
      const zOff = sgn * 1.02;
      // Lower chord girder tapering upward toward the outer landing pad
      pushChamferedBeam(
        trussPos,
        trussNorm,
        trussUv,
        new THREE.Vector3(xStart, deckY - trussDepthAt(0), zOff * 0.82),
        new THREE.Vector3(xEnd, deckY - trussDepthAt(1), zOff * 0.82),
        0.16,
        0.18,
        0.13,
        0.14,
        0.22,
        0.4
      );

      for (let b = 0; b < trussBays; b++) {
        const t0 = b / trussBays;
        const t1 = (b + 1) / trussBays;
        const x0 = THREE.MathUtils.lerp(xStart, xEnd, t0);
        const x1 = THREE.MathUtils.lerp(xStart, xEnd, t1);
        const yBot0 = deckY - trussDepthAt(t0);
        const yBot1 = deckY - trussDepthAt(t1);

        const top0 = new THREE.Vector3(x0, deckY - 0.35, zOff);
        const top1 = new THREE.Vector3(x1, deckY - 0.35, zOff);
        const bot0 = new THREE.Vector3(x0, yBot0, zOff * 0.82);
        const bot1 = new THREE.Vector3(x1, yBot1, zOff * 0.82);

        // Vertical stanchion + alternating Warren diagonal
        pushChamferedBeam(trussPos, trussNorm, trussUv, top0, bot0, 0.1, 0.1, 0.09, 0.09, 0.2, 0.5);
        if (b % 2 === 0) {
          pushChamferedBeam(trussPos, trussNorm, trussUv, top0, bot1, 0.09, 0.09, 0.09, 0.09, 0.2, 0.5);
        } else {
          pushChamferedBeam(trussPos, trussNorm, trussUv, bot0, top1, 0.09, 0.09, 0.09, 0.09, 0.2, 0.5);
        }
      }
    }

    // Transverse bottom cross-ties stitching left & right underside trusses
    for (let b = 0; b <= trussBays; b += 2) {
      const t = b / trussBays;
      const x = THREE.MathUtils.lerp(xStart, xEnd, t);
      const yBot = deckY - trussDepthAt(t);
      pushChamferedBeam(
        trussPos,
        trussNorm,
        trussUv,
        new THREE.Vector3(x, yBot, -0.84),
        new THREE.Vector3(x, yBot, 0.84),
        0.1,
        0.1,
        0.1,
        0.1,
        0.2,
        0.5
      );
    }

    // Mid-Span Monolithic Pylon Gate at x = 25.5
    const gateX = 25.5;
    for (const sgn of [-1, 1]) {
      // Tapered basalt portal obelisk pillar
      pushChamferedBeam(
        deckPos,
        deckNorm,
        deckUv,
        new THREE.Vector3(gateX, deckY - 2.3, sgn * 1.85),
        new THREE.Vector3(gateX, deckY + 4.8, sgn * 1.58),
        0.64,
        0.58,
        0.38,
        0.38,
        0.24,
        0.35,
        new THREE.Vector3(1, 0, 0)
      );
      // Gilded collar ring on pylon
      pushChamferedBeam(
        goldPos,
        goldNorm,
        goldUv,
        new THREE.Vector3(gateX, deckY + 3.1, sgn * 1.66),
        new THREE.Vector3(gateX, deckY + 3.45, sgn * 1.64),
        0.54,
        0.52,
        0.52,
        0.5,
        0.24,
        0.5,
        new THREE.Vector3(1, 0, 0)
      );
      // Recessed vertical glowing beacon strip on pylon face
      pushChamferedBeam(
        glowPos,
        glowNorm,
        glowUv,
        new THREE.Vector3(gateX, deckY + 0.4, sgn * 1.54),
        new THREE.Vector3(gateX, deckY + 4.1, sgn * 1.46),
        0.09,
        0.14,
        0.07,
        0.11,
        0.2,
        0.5,
        new THREE.Vector3(1, 0, 0)
      );
    }
    // Overhead cantilevered lintel arch spanning the viaduct gateway
    pushChamferedBeam(
      deckPos,
      deckNorm,
      deckUv,
      new THREE.Vector3(gateX, deckY + 4.55, -2.1),
      new THREE.Vector3(gateX, deckY + 4.55, 2.1),
      0.55,
      0.42,
      0.55,
      0.42,
      0.24,
      0.4
    );
    pushChamferedBeam(
      goldPos,
      goldNorm,
      goldUv,
      new THREE.Vector3(gateX, deckY + 4.98, -2.25),
      new THREE.Vector3(gateX, deckY + 4.98, 2.25),
      0.26,
      0.16,
      0.26,
      0.16,
      0.24,
      0.5
    );

    // Outer Hexagonal Landing Pad centered at (38.0, deckY, 0), circumradius = 4.25
    const padCenter = new THREE.Vector3(38.0, deckY, 0);
    const hexProfile: ReadonlyArray<readonly [number, number]> = [
      [0.01, -1.75],
      [1.4, -1.55],
      [3.35, -0.82],
      [4.28, -0.35],
      [4.28, 0.08],
      [3.92, 0.24],
      [0.01, 0.24],
    ];
    const padHexGeo = createFacetedLatheGeometry(hexProfile, 6, 6, 0);
    padHexGeo.translate(padCenter.x, padCenter.y, padCenter.z);
    {
      const p = padHexGeo.attributes.position.array as Float32Array;
      const n = padHexGeo.attributes.normal.array as Float32Array;
      const u = padHexGeo.attributes.uv.array as Float32Array;
      for (let i = 0; i < p.length; i++) deckPos.push(p[i]);
      for (let i = 0; i < n.length; i++) deckNorm.push(n[i]);
      for (let i = 0; i < u.length; i++) deckUv.push(u[i]);
      padHexGeo.dispose();
    }

    // Inlaid golden hexagonal landing-circle trim + central luminous landing beacon ring
    const padGoldTrim = createFacetedLatheGeometry(
      [
        [3.75, 0.24],
        [4.12, 0.24],
        [4.02, 0.34],
        [3.82, 0.34],
        [3.75, 0.24],
      ],
      6,
      6,
      0
    );
    padGoldTrim.translate(padCenter.x, padCenter.y, padCenter.z);
    {
      const p = padGoldTrim.attributes.position.array as Float32Array;
      const n = padGoldTrim.attributes.normal.array as Float32Array;
      const u = padGoldTrim.attributes.uv.array as Float32Array;
      for (let i = 0; i < p.length; i++) goldPos.push(p[i]);
      for (let i = 0; i < n.length; i++) goldNorm.push(n[i]);
      for (let i = 0; i < u.length; i++) goldUv.push(u[i]);
      padGoldTrim.dispose();
    }

    const padGlowRing = createFacetedLatheGeometry(
      [
        [2.05, 0.24],
        [2.32, 0.24],
        [2.28, 0.32],
        [2.09, 0.32],
        [2.05, 0.24],
      ],
      6,
      6,
      0
    );
    padGlowRing.translate(padCenter.x, padCenter.y, padCenter.z);
    {
      const p = padGlowRing.attributes.position.array as Float32Array;
      const n = padGlowRing.attributes.normal.array as Float32Array;
      const u = padGlowRing.attributes.uv.array as Float32Array;
      for (let i = 0; i < p.length; i++) glowPos.push(p[i]);
      for (let i = 0; i < n.length; i++) glowNorm.push(n[i]);
      for (let i = 0; i < u.length; i++) glowUv.push(u[i]);
      padGlowRing.dispose();
    }

    // 6 Underside Radial Stabilizer Fins + 6 Corner Approach Beacon Posts on the Hexagonal Pad
    for (let k = 0; k < 6; k++) {
      const ka = (k / 6) * Math.PI * 2;
      const kc = Math.cos(ka);
      const ks = Math.sin(ka);
      pushChamferedBeam(
        trussPos,
        trussNorm,
        trussUv,
        new THREE.Vector3(padCenter.x + kc * 4.0, padCenter.y - 0.3, padCenter.z + ks * 4.0),
        new THREE.Vector3(padCenter.x + kc * 1.1, padCenter.y - 1.95, padCenter.z + ks * 1.1),
        0.16,
        0.26,
        0.12,
        0.18,
        0.22,
        0.5
      );

      // Corner approach strobe bollard
      const bx = padCenter.x + kc * 3.92;
      const bz = padCenter.z + ks * 3.92;
      pushChamferedBeam(
        glowPos,
        glowNorm,
        glowUv,
        new THREE.Vector3(bx, padCenter.y + 0.24, bz),
        new THREE.Vector3(bx, padCenter.y + 0.68, bz),
        0.12,
        0.12,
        0.08,
        0.08,
        0.22,
        0.5,
        new THREE.Vector3(1, 0, 0)
      );
    }

    // 14 pairs of runway deck edge guide-light studs along the viaduct parapets
    for (let s = 0; s < 14; s++) {
      const lx = THREE.MathUtils.lerp(16.8, 34.0, s / 13);
      for (const sgn of [-1, 1]) {
        pushChamferedBeam(
          glowPos,
          glowNorm,
          glowUv,
          new THREE.Vector3(lx - 0.12, deckY + 0.44, sgn * 1.33),
          new THREE.Vector3(lx + 0.12, deckY + 0.44, sgn * 1.33),
          0.075,
          0.065,
          0.075,
          0.065,
          0.22,
          0.5
        );
      }
    }

    const deckGeo = this.trackGeo(buildGeo(deckPos, deckNorm, deckUv));
    const trussGeo = this.trackGeo(buildGeo(trussPos, trussNorm, trussUv));
    const goldGeo = this.trackGeo(buildGeo(goldPos, goldNorm, goldUv));
    const glowGeo = this.trackGeo(buildGeo(glowPos, glowNorm, glowUv));

    const count = 4;
    const decks = new THREE.InstancedMesh(deckGeo, this.basaltMat, count);
    const trusses = new THREE.InstancedMesh(trussGeo, this.titaniumMat, count);
    const golds = new THREE.InstancedMesh(goldGeo, this.goldMat, count);
    const glows = new THREE.InstancedMesh(glowGeo, this.beaconMat, count);

    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2; // +X, +Z, -X, -Z
      this.dummy.position.set(0, 0, 0);
      this.dummy.rotation.set(0, -a, 0);
      this.dummy.scale.set(1, 1, 1);
      this.dummy.updateMatrix();
      decks.setMatrixAt(i, this.dummy.matrix);
      trusses.setMatrixAt(i, this.dummy.matrix);
      golds.setMatrixAt(i, this.dummy.matrix);
      glows.setMatrixAt(i, this.dummy.matrix);
    }
    decks.instanceMatrix.needsUpdate = true;
    trusses.instanceMatrix.needsUpdate = true;
    golds.instanceMatrix.needsUpdate = true;
    glows.instanceMatrix.needsUpdate = true;

    this.group.add(decks, trusses, golds, glows);
  }

  /**
   * 4. TWELVE LEVITATING CARVED MONOLITH OBELISKS (r = 37.5..44.5, y = -3.5..+13.0)
   * Sleek asymmetric chiseled basalt steles with true open-air levitating crown gaps,
   * burnished bronze architectural collars, and razor-thin recessed golden tectonic
   * fracture veins. Curated cleanly outside the hero establishing corridor (55..108 deg).
   */
  private buildLevitatingMonoliths(): void {
    // Master sculpted monolith stele (normalized height ~ 10.6 units centered around y = 0)
    const stonePos: number[] = [];
    const stoneNorm: number[] = [];
    const stoneUv: number[] = [];

    const goldPos: number[] = [];
    const goldNorm: number[] = [];
    const goldUv: number[] = [];

    const fracPos: number[] = [];
    const fracNorm: number[] = [];
    const fracUv: number[] = [];

    // Sleek tapered lower anchor keel (-5.3 -> -1.75) with open hairline fracture notch
    pushChamferedBeam(
      stonePos,
      stoneNorm,
      stoneUv,
      new THREE.Vector3(0.06, -5.3, 0),
      new THREE.Vector3(0, -1.78, 0),
      0.24,
      0.18,
      0.86,
      0.62,
      0.28,
      0.24,
      new THREE.Vector3(1, 0, 0)
    );
    // Lower dark-basalt recessed tectonic neck (keeps narrow 0.07 glowing fissure, never a blocky stripe)
    pushChamferedBeam(
      stonePos,
      stoneNorm,
      stoneUv,
      new THREE.Vector3(0, -1.78, 0),
      new THREE.Vector3(0, -1.62, 0),
      0.66,
      0.48,
      0.68,
      0.5,
      0.26,
      0.25,
      new THREE.Vector3(1, 0, 0)
    );
    // Main chiseled basalt monolith torso (-1.62 -> +2.45)
    pushChamferedBeam(
      stonePos,
      stoneNorm,
      stoneUv,
      new THREE.Vector3(0, -1.62, 0),
      new THREE.Vector3(-0.07, 2.45, 0.03),
      0.92,
      0.66,
      0.66,
      0.5,
      0.28,
      0.24,
      new THREE.Vector3(1, 0, 0)
    );
    // Asymmetric carved vertical stepped basalt flank buttresses (Arrakeen monolithic silhouette)
    pushChamferedBeam(
      stonePos,
      stoneNorm,
      stoneUv,
      new THREE.Vector3(0.52, -2.6, 0.08),
      new THREE.Vector3(0.42, 1.55, 0.08),
      0.34,
      0.42,
      0.22,
      0.28,
      0.26,
      0.25,
      new THREE.Vector3(1, 0, 0)
    );
    pushChamferedBeam(
      stonePos,
      stoneNorm,
      stoneUv,
      new THREE.Vector3(-0.46, -0.8, -0.06),
      new THREE.Vector3(-0.38, 2.25, -0.04),
      0.26,
      0.32,
      0.18,
      0.22,
      0.26,
      0.25,
      new THREE.Vector3(1, 0, 0)
    );
    // Severed floating upper monolith crown (+2.86 -> +5.55) hovering over an OPEN AIR gravity chasm!
    pushChamferedBeam(
      stonePos,
      stoneNorm,
      stoneUv,
      new THREE.Vector3(-0.07, 2.86, 0.03),
      new THREE.Vector3(-0.12, 5.55, 0),
      0.62,
      0.46,
      0.11,
      0.08,
      0.3,
      0.25,
      new THREE.Vector3(1, 0, 0)
    );

    // Sleek burnished bronze architectural collar inlays hugging the carved stone
    for (const [by, bw, bd] of [
      [-1.18, 0.95, 0.69],
      [2.12, 0.71, 0.54],
      [3.18, 0.6, 0.45],
    ]) {
      pushChamferedBeam(
        goldPos,
        goldNorm,
        goldUv,
        new THREE.Vector3(0, by - 0.085, 0),
        new THREE.Vector3(0, by + 0.085, 0),
        bw,
        bd,
        bw * 0.98,
        bd * 0.98,
        0.24,
        0.4,
        new THREE.Vector3(1, 0, 0)
      );
    }

    // RAZOR-SLEEK RECESSED GOLDEN TECTONIC FRACTURE VEINS (no chunky blocky stripes!)
    // 1. Hairline lower tectonic rift groove (-1.73 .. -1.67)
    pushChamferedBeam(
      fracPos,
      fracNorm,
      fracUv,
      new THREE.Vector3(0, -1.735, 0),
      new THREE.Vector3(0, -1.665, 0),
      0.74,
      0.54,
      0.75,
      0.55,
      0.24,
      0.5,
      new THREE.Vector3(1, 0, 0)
    );
    // 2. Delicate central vertical levitation filament bridging the open air chasm (+2.42 .. +2.90)
    pushChamferedBeam(
      fracPos,
      fracNorm,
      fracUv,
      new THREE.Vector3(-0.07, 2.42, 0.03),
      new THREE.Vector3(-0.07, 2.9, 0.03),
      0.06,
      0.06,
      0.045,
      0.045,
      0.24,
      0.5,
      new THREE.Vector3(1, 0, 0)
    );
    // Subtle lip hairline rim along the underside of the floating crown
    pushChamferedBeam(
      fracPos,
      fracNorm,
      fracUv,
      new THREE.Vector3(-0.07, 2.83, 0.03),
      new THREE.Vector3(-0.07, 2.89, 0.03),
      0.46,
      0.34,
      0.44,
      0.32,
      0.24,
      0.5,
      new THREE.Vector3(1, 0, 0)
    );
    // 3. Asymmetric razor-thin diagonal & stepped golden fracture seams incised down the torso
    pushChamferedBeam(
      fracPos,
      fracNorm,
      fracUv,
      new THREE.Vector3(-0.26, -1.45, 0),
      new THREE.Vector3(0.2, 2.28, 0),
      0.042,
      0.68,
      0.035,
      0.52,
      0.22,
      0.5,
      new THREE.Vector3(1, 0, 0)
    );
    pushChamferedBeam(
      fracPos,
      fracNorm,
      fracUv,
      new THREE.Vector3(0.02, -0.95, -0.14),
      new THREE.Vector3(-0.05, 2.15, 0.14),
      0.93,
      0.038,
      0.68,
      0.032,
      0.22,
      0.5,
      new THREE.Vector3(1, 0, 0)
    );
    // Fine vertical tectonic hairline on the floating crown spire
    pushChamferedBeam(
      fracPos,
      fracNorm,
      fracUv,
      new THREE.Vector3(-0.07, 2.95, 0.03),
      new THREE.Vector3(-0.1, 4.75, 0.01),
      0.03,
      0.44,
      0.02,
      0.16,
      0.22,
      0.5,
      new THREE.Vector3(1, 0, 0)
    );

    const monoStoneGeo = this.trackGeo(buildGeo(stonePos, stoneNorm, stoneUv));
    const monoGoldGeo = this.trackGeo(buildGeo(goldPos, goldNorm, goldUv));
    const monoFracGeo = this.trackGeo(buildGeo(fracPos, fracNorm, fracUv));

    // 12 Curated Outer-Ring Monolith Positions:
    // - Hero establishing corridor (55..108 deg) kept COMPLETELY CLEAR so no foreground
    //   monolith ever blocks Intro, Act V, panorama, or 390px mobile framing!
    // - All 4 cardinal viaduct outer landing pads (0, 90, 180, 270 deg) cleared cleanly!
    const curatedAnglesDeg = [18, 38, 118, 140, 162, 198, 222, 248, 288, 310, 330, 346];
    const curatedRadii = [39.5, 43.5, 43.0, 39.0, 44.0, 38.5, 43.0, 37.5, 42.5, 38.0, 44.5, 40.0];
    const curatedHeights = [1.14, 1.32, 1.24, 0.94, 1.28, 1.06, 1.38, 0.92, 1.22, 1.04, 1.34, 0.96];
    const curatedBaseY = [2.0, 9.2, 7.6, -1.6, 11.4, 3.6, 10.6, -2.6, 8.6, 1.4, 12.2, -2.8];

    for (let i = 0; i < 12; i++) {
      this.monoliths.push({
        baseAngle: (curatedAnglesDeg[i] * Math.PI) / 180,
        radius: curatedRadii[i],
        baseY: curatedBaseY[i],
        heightScale: curatedHeights[i],
        widthScale: 0.84 + (i % 3) * 0.14,
        // Gentle celestial libration rate so monoliths stay safely clear of the hero corridor
        orbitSpeed: 0.032 + (i % 4) * 0.006,
        bobAmp: 0.78 + (i % 4) * 0.22,
        bobFreq: 0.34 + (i % 5) * 0.06,
        phase: i * 1.13,
        spinOffset: (i % 3) * 0.35 - 0.35,
      });
    }

    const total = this.monoliths.length;
    this.monolithStoneMesh = new THREE.InstancedMesh(monoStoneGeo, this.basaltMat, total);
    this.monolithGoldMesh = new THREE.InstancedMesh(monoGoldGeo, this.goldMat, total);
    this.monolithFractureMesh = new THREE.InstancedMesh(monoFracGeo, this.fractureMat, total);

    this.monolithStoneMesh.frustumCulled = false;
    this.monolithGoldMesh.frustumCulled = false;
    this.monolithFractureMesh.frustumCulled = false;

    this.group.add(this.monolithStoneMesh, this.monolithGoldMesh, this.monolithFractureMesh);
    this.updateMonolithTransforms(0, 0.78, 0);
  }

  /**
   * 5. FLOATING HOLOGRAPHIC ASTROLABE PROJECTION above the sanctuary dais (y = -7.2)
   * Ultra-thin additive concentric astronomical rune bands, meridian crosshair rings,
   * rising conic projection veil, and sacred geometric polyhedral core.
   */
  private buildHolographicAstrolabe(): void {
    this.holoGroup.name = 'HolographicAstrolabe';
    this.holoGroup.position.set(0, -7.2, 0);
    this.group.add(this.holoGroup);

    const ringSpecs: Array<{ inner: number; outer: number; y: number; rep: number }> = [
      { inner: 2.1, outer: 2.95, y: 0.35, rep: 4 },
      { inner: 4.1, outer: 5.25, y: 0.0, rep: 6 },
      { inner: 6.4, outer: 7.7, y: -0.35, rep: 8 },
    ];

    for (const spec of ringSpecs) {
      const geo = this.trackGeo(createHorizontalRuneRing(spec.inner, spec.outer, 0, 72, spec.rep));
      const mesh = new THREE.Mesh(geo, this.holoRingMat);
      mesh.position.y = spec.y;
      this.holoGroup.add(mesh);
      this.holoRings.push(mesh);
    }

    // Fine projected conic light-beam rising delicately from the obsidian mirror well (y = -8.5 -> -6.4)
    const beamGeo = this.trackGeo(new THREE.CylinderGeometry(7.6, 3.2, 2.2, 32, 1, true));
    const beamMesh = new THREE.Mesh(beamGeo, this.holoBeamMat);
    beamMesh.position.y = -0.3;
    this.holoGroup.add(beamMesh);

    // Delicate inner sacred-geometry holographic wireframe octahedron
    const octGeo = this.trackGeo(new THREE.OctahedronGeometry(1.15, 0));
    const wireMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#E2B262'),
      wireframe: true,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.materials.push(wireMat);
    this.holoCoreCrystal = new THREE.Mesh(octGeo, wireMat);
    this.holoCoreCrystal.position.y = 0.65;
    this.holoGroup.add(this.holoCoreCrystal);
  }

  private updateMonolithTransforms(elapsed: number, solarPower: number, pulseWave: number): void {
    // Monoliths subtly bow/tilt inward toward the blazing star as solar power & pulse surge!
    const inwardTilt = 0.06 + Math.min(0.24, solarPower * 0.14 + pulseWave * 0.16);

    for (let i = 0; i < this.monoliths.length; i++) {
      const m = this.monoliths[i];
      // Graceful celestial harmonic libration (±3.4 deg) so monoliths stay alive without crossing hero sightlines
      const theta = m.baseAngle + Math.sin(elapsed * m.orbitSpeed + m.phase) * 0.06;
      const bobY = Math.sin(elapsed * m.bobFreq + m.phase) * m.bobAmp;
      // Subtle radial magnetic pull during pulse
      const r = m.radius - pulseWave * 1.05;

      this.dummy.position.set(Math.cos(theta) * r, m.baseY + bobY, Math.sin(theta) * r);
      this.dummy.rotation.order = 'YXZ';
      // Local -X faces toward origin when rotation.y = -theta, so +rotZ tilts top (+Y) inward toward star!
      const swayZ = Math.sin(elapsed * 0.3 + m.phase) * 0.04;
      this.dummy.rotation.set(
        Math.cos(elapsed * 0.25 + m.phase) * 0.035,
        -theta + m.spinOffset,
        inwardTilt + swayZ
      );
      this.dummy.scale.set(m.widthScale, m.heightScale, m.widthScale);
      this.dummy.updateMatrix();

      this.monolithStoneMesh.setMatrixAt(i, this.dummy.matrix);
      this.monolithGoldMesh.setMatrixAt(i, this.dummy.matrix);
      this.monolithFractureMesh.setMatrixAt(i, this.dummy.matrix);
    }

    this.monolithStoneMesh.instanceMatrix.needsUpdate = true;
    this.monolithGoldMesh.instanceMatrix.needsUpdate = true;
    this.monolithFractureMesh.instanceMatrix.needsUpdate = true;
  }

  update(_dt: number, elapsed: number, state: SimulationState, palette: AtmospherePalette): void {
    const power = Math.max(0, state.solarPower);
    const align = THREE.MathUtils.clamp(state.ringAlignment, 0, 1);
    const pulse = Math.max(0, state.pulseWave);
    const implosion = Math.max(0, state.implosion);

    // 1. Animate 12 Levitating Outer Monolith Obelisks
    this.updateMonolithTransforms(elapsed, power, pulse);

    // 2. Animate 8 Floating Beacon Diamond Capstones hovering over sanctuary obelisks
    for (let i = 0; i < this.beaconAngles.length; i++) {
      const a = this.beaconAngles[i];
      const r = 17.3;
      const hover = Math.sin(elapsed * 1.45 + i * 0.85) * 0.26;
      this.dummy.position.set(Math.cos(a) * r, -2.85 + hover, Math.sin(a) * r);
      this.dummy.rotation.set(0, elapsed * 0.8 + i, Math.PI * 0.06);
      const s = 1 + pulse * 0.28;
      this.dummy.scale.set(s, s * 1.35, s);
      this.dummy.updateMatrix();
      this.beaconCapstoneMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.beaconCapstoneMesh.instanceMatrix.needsUpdate = true;

    // 3. Animate Floating Holographic Astrolabe Projection above the Sanctuary Dais
    const holoSpeed = 1 + align * 1.1 + pulse * 1.4;
    if (this.holoRings.length >= 3) {
      this.holoRings[0].rotation.y = elapsed * 0.28 * holoSpeed;
      this.holoRings[1].rotation.y = -elapsed * 0.17 * holoSpeed;
      this.holoRings[2].rotation.y = elapsed * 0.11 * holoSpeed;
    }
    this.holoCoreCrystal.rotation.y = elapsed * 0.55;
    this.holoCoreCrystal.rotation.x = Math.sin(elapsed * 0.4) * 0.35;
    this.holoCoreCrystal.position.y = 0.65 + Math.sin(elapsed * 1.2) * 0.16;

    // 4. Disciplined emissive hierarchy: rich molten burnished gold/amber against dark obsidian basalt
    // (never clipping white at solarPower >= 1.0, never muddying warm amber with cool blue in Eclipse!)
    const pNorm = Math.min(1.15, power);

    this.tmpColorA.set(palette.accentGold);
    this.goldMat.color.lerpColors(this.tmpColorB.set('#D8AA5E'), this.tmpColorA, 0.38);

    const energyColor = this.tmpColorA
      .set(palette.starCorona)
      .lerp(this.tmpColorB.set(palette.accentGold), 0.32)
      .lerp(this.tmpColorB.set('#FFD89A'), pulse * 0.22);
    this.energyConduitMat.emissive.copy(energyColor);
    this.energyConduitMat.emissiveIntensity =
      0.24 + pNorm * 0.64 + align * 0.18 + pulse * 0.72 + implosion * 0.24;

    const beaconColor = this.tmpColorA
      .set(palette.accentGold)
      .lerp(this.tmpColorB.set(palette.starCorona), 0.28)
      .lerp(this.tmpColorB.set('#FFE3AC'), Math.min(0.35, pNorm * 0.12 + pulse * 0.26));
    this.beaconMat.emissive.copy(beaconColor);
    this.beaconMat.emissiveIntensity =
      0.42 + pNorm * 0.7 + pulse * 0.85 + Math.sin(elapsed * 2.4) * 0.08;

    // Monolith narrow tectonic fracture veins: smoldering antique amber in Eclipse -> glowing molten gold in Ignition
    const fracColor = this.tmpColorA
      .set(palette.starCorona)
      .lerp(this.tmpColorB.set(palette.accentGold), 0.38)
      .lerp(this.tmpColorB.set('#FFD68A'), pulse * 0.28);
    this.fractureMat.emissive.copy(fracColor);
    this.fractureMat.emissiveIntensity =
      0.2 + pNorm * 0.66 + pulse * 0.82 + implosion * 0.2;

    // Floor & Holographic Runes (crisp glowing gold filigree, never washing out mirror well)
    this.floorRuneTex.offset.x = (elapsed * 0.015) % 1;
    this.holoRuneTex.offset.x = (-elapsed * 0.025) % 1;

    this.runeFloorMat.color
      .set(palette.accentGold)
      .lerp(this.tmpColorB.set('#FFE0A4'), pulse * 0.24);
    this.runeFloorMat.opacity = Math.min(0.56, 0.15 + pNorm * 0.26 + align * 0.1 + pulse * 0.18);

    this.holoRingMat.color
      .set(palette.accentGold)
      .lerp(this.tmpColorB.set(palette.rimLight), (1 - Math.min(1, power)) * 0.32)
      .lerp(this.tmpColorB.set('#FFE2AA'), pulse * 0.25);
    this.holoRingMat.opacity = Math.min(0.54, 0.16 + pNorm * 0.24 + align * 0.12 + pulse * 0.18);

    this.holoBeamMat.color.set(palette.accentGold);
    this.holoBeamMat.opacity = Math.min(0.16, 0.04 + pNorm * 0.065 + pulse * 0.07);

    const wireMat = this.holoCoreCrystal.material as THREE.MeshBasicMaterial;
    wireMat.color.copy(this.holoRingMat.color);
    wireMat.opacity = Math.min(0.62, 0.2 + pNorm * 0.24 + align * 0.14);
  }

  collectAnchorPoints(target: THREE.Vector3[]): void {
    this.group.updateMatrixWorld(true);
    for (let i = 0; i < this.archAnchorsLocal.length; i++) {
      this.tmpVec.copy(this.archAnchorsLocal[i]).applyMatrix4(this.group.matrixWorld);
      target.push(this.tmpVec.clone());
    }
  }

  dispose(): void {
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
    this.floorRuneTex.dispose();
    this.holoRuneTex.dispose();
  }
}
