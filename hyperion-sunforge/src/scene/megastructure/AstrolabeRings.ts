import * as THREE from 'three';
import type { AtmospherePalette, ProceduralTextureSet, SimulationState } from '../../types';

/**
 * Create a closed circular ring geometry by sweeping a 2D cross-section profile
 * `[radialOffset, heightOffset]` around the Y axis.
 *
 * Cross-section vertices MUST be wound counter-clockwise in the (r, y) plane
 * so outward normals point cleanly away from the solid interior.
 * Each profile segment receives flat/creased cross-section normals while
 * maintaining silky-smooth radial curvature around the circumference, producing
 * crisp horological bevel catch-edges.
 */
function createProfiledRingGeometry(
  radius: number,
  profile: ReadonlyArray<readonly [number, number]>,
  radialSegments: number,
  uvRepeatAround: number
): THREE.BufferGeometry {
  const segCount = profile.length;
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  // Precompute cumulative arc length around profile for clean V mapping
  const edgeLens: number[] = [];
  let totalPerimeter = 0;
  for (let p = 0; p < segCount; p++) {
    const [r0, y0] = profile[p];
    const [r1, y1] = profile[(p + 1) % segCount];
    const len = Math.hypot(r1 - r0, y1 - y0);
    edgeLens.push(len);
    totalPerimeter += len;
  }
  const safePerimeter = Math.max(totalPerimeter, 1e-4);

  let vAccum = 0;
  let vertexOffset = 0;

  for (let p = 0; p < segCount; p++) {
    const [r0Off, y0] = profile[p];
    const [r1Off, y1] = profile[(p + 1) % segCount];
    const r0 = radius + r0Off;
    const r1 = radius + r1Off;

    const dr = r1Off - r0Off;
    const dy = y1 - y0;
    const len = Math.max(edgeLens[p], 1e-6);

    // Outward 2D normal for CCW profile in (r, y)
    const nr = dy / len;
    const ny = -dr / len;

    const v0 = vAccum / safePerimeter;
    const v1 = (vAccum + edgeLens[p]) / safePerimeter;
    vAccum += edgeLens[p];

    const rowStride = radialSegments + 1;

    for (let i = 0; i <= radialSegments; i++) {
      const t = i / radialSegments;
      const theta = t * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);
      const u = t * uvRepeatAround;

      const nx = nr * cosT;
      const nz = nr * sinT;

      // Vertex at p0
      positions.push(r0 * cosT, y0, r0 * sinT);
      normals.push(nx, ny, nz);
      uvs.push(u, v0);

      // Vertex at p1
      positions.push(r1 * cosT, y1, r1 * sinT);
      normals.push(nx, ny, nz);
      uvs.push(u, v1);
    }

    // Verified CCW outward winding: (A, C, B) and (C, D, B)
    for (let i = 0; i < radialSegments; i++) {
      const base0 = vertexOffset + i * 2;
      const base1 = vertexOffset + (i + 1) * 2;
      const a = base0;
      const c = base0 + 1;
      const b = base1;
      const d = base1 + 1;
      indices.push(a, c, b);
      indices.push(c, d, b);
    }

    vertexOffset += rowStride * 2;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/**
 * Create a flat cylindrical band ring with crisp UVs tailored for seamless
 * horizontal astronomical rune strips (`textures.runeEmissive`).
 */
function createRuneBandGeometry(
  radius: number,
  height: number,
  radialSegments: number,
  uvRepeatAround: number,
  facingInward: boolean
): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const halfH = height * 0.5;

  for (let i = 0; i <= radialSegments; i++) {
    const t = i / radialSegments;
    const theta = t * Math.PI * 2;
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);
    const nx = facingInward ? -cosT : cosT;
    const nz = facingInward ? -sinT : sinT;
    const u = t * uvRepeatAround;

    positions.push(radius * cosT, -halfH, radius * sinT);
    normals.push(nx, 0, nz);
    uvs.push(u, 0);

    positions.push(radius * cosT, halfH, radius * sinT);
    normals.push(nx, 0, nz);
    uvs.push(u, 1);
  }

  for (let i = 0; i < radialSegments; i++) {
    const a = i * 2;
    const c = a + 1;
    const b = (i + 1) * 2;
    const d = b + 1;
    if (facingInward) {
      indices.push(a, b, c);
      indices.push(c, b, d);
    } else {
      indices.push(a, c, b);
      indices.push(c, d, b);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/**
 * Create a precision chamfered block using ExtrudeGeometry with 45-degree bevels
 * centered at the origin, ensuring specular catch-edges on every strut, tooth, and pod.
 */
function createChamferedBlockGeometry(
  width: number,
  height: number,
  depth: number,
  bevel: number
): THREE.BufferGeometry {
  const b = Math.min(bevel, width * 0.28, height * 0.28, depth * 0.28);
  const hw = Math.max(width * 0.5 - b, 0.002);
  const hh = Math.max(height * 0.5 - b, 0.002);
  const innerDepth = Math.max(depth - b * 2, 0.004);

  const shape = new THREE.Shape();
  shape.moveTo(-hw, -hh);
  shape.lineTo(hw, -hh);
  shape.lineTo(hw, hh);
  shape.lineTo(-hw, hh);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: innerDepth,
    bevelEnabled: true,
    bevelThickness: b,
    bevelSize: b,
    bevelSegments: 1,
    curveSegments: 1,
  });

  geo.translate(0, 0, -innerDepth * 0.5);
  // Ensure non-indexed for crisp machined flat facets on bevels without warnings
  const faceted = geo.index ? geo.toNonIndexed() : geo;
  if (faceted !== geo) geo.dispose();
  faceted.computeVertexNormals();
  return faceted;
}

/**
 * Create a tapered octagonal bevel-capped housing for horological containment pods & bearings.
 */
function createContainmentPodGeometry(
  radiusOuter: number,
  radiusInner: number,
  length: number
): THREE.BufferGeometry {
  // Lathe along Y, then rotate so axis lies along X (radial)
  const halfL = length * 0.5;
  const pts = [
    new THREE.Vector2(0.001, -halfL),
    new THREE.Vector2(radiusInner * 0.72, -halfL),
    new THREE.Vector2(radiusInner, -halfL + length * 0.14),
    new THREE.Vector2(radiusOuter, -halfL + length * 0.28),
    new THREE.Vector2(radiusOuter, halfL - length * 0.28),
    new THREE.Vector2(radiusInner, halfL - length * 0.14),
    new THREE.Vector2(radiusInner * 0.72, halfL),
    new THREE.Vector2(0.001, halfL),
  ];
  const lathe = new THREE.LatheGeometry(pts, 8);
  lathe.rotateZ(Math.PI * 0.5);
  const faceted = lathe.index ? lathe.toNonIndexed() : lathe;
  if (faceted !== lathe) lathe.dispose();
  faceted.computeVertexNormals();
  return faceted;
}

/**
 * Merge multiple non-indexed or indexed BufferGeometries (matching attributes: position, normal, uv)
 * into a single draw-call geometry.
 */
function mergeSimpleGeometries(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const nonIndexed = geos.map((g) => (g.index ? g.toNonIndexed() : g.clone()));
  let totalVerts = 0;
  for (const g of nonIndexed) {
    totalVerts += g.attributes.position.count;
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);

  let vOff = 0;
  for (const g of nonIndexed) {
    const pos = g.attributes.position;
    const norm = g.attributes.normal;
    const uv = g.attributes.uv;
    const count = pos.count;

    positions.set(pos.array as Float32Array, vOff * 3);
    if (norm) {
      normals.set(norm.array as Float32Array, vOff * 3);
    }
    if (uv) {
      uvs.set(uv.array as Float32Array, vOff * 2);
    }
    vOff += count;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  return merged;
}

interface RingAssembly {
  gimbal: THREE.Group;
  spin: THREE.Group;
  radius: number;
  baseTiltX: number;
  baseTiltZ: number;
  precessFreqX: number;
  precessFreqZ: number;
  precessPhase: number;
  tumbleSpeed: number;
  alignedSpeed: number;
  alignedTiltX: number;
  alignedTiltZ: number;
  spinAngle: number;
  nodeLocals: THREE.Vector3[];
}

export class AstrolabeRings {
  readonly group = new THREE.Group();

  private readonly rings: RingAssembly[] = [];
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];

  // Shared materials driven dynamically in update()
  private readonly goldMat: THREE.MeshStandardMaterial;
  private readonly darkGoldMat: THREE.MeshStandardMaterial;
  private readonly titaniumMat: THREE.MeshStandardMaterial;
  private readonly brushedSteelMat: THREE.MeshStandardMaterial;
  private readonly conduitMat: THREE.MeshStandardMaterial;
  private readonly nodeGlowMat: THREE.MeshStandardMaterial;
  private readonly runeBandMat: THREE.MeshBasicMaterial;
  private readonly runeTex: THREE.CanvasTexture;

  private readonly tmpColorA = new THREE.Color();
  private readonly tmpColorB = new THREE.Color();
  private readonly tmpVec = new THREE.Vector3();

  constructor(textures: ProceduralTextureSet) {
    this.group.name = 'AstrolabeRings';

    // Clone rune texture wrapper so we can scroll offset cleanly without affecting Citadel
    this.runeTex = textures.runeEmissive.clone();
    this.runeTex.needsUpdate = true;

    this.goldMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#D9AF64'),
      map: textures.goldAlbedo,
      bumpMap: textures.goldBump,
      bumpScale: 0.048,
      metalness: 0.94,
      roughness: 0.26,
      envMapIntensity: 1.2,
    });

    this.darkGoldMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#A87F40'),
      map: textures.goldAlbedo,
      bumpMap: textures.goldBump,
      bumpScale: 0.055,
      metalness: 0.9,
      roughness: 0.36,
      envMapIntensity: 1.05,
    });

    this.titaniumMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#444E5F'),
      map: textures.titaniumAlbedo,
      bumpMap: textures.titaniumBump,
      bumpScale: 0.055,
      roughnessMap: textures.titaniumRoughness,
      metalness: 0.88,
      roughness: 0.36,
      envMapIntensity: 1.15,
    });

    this.brushedSteelMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#667184'),
      map: textures.titaniumAlbedo,
      bumpMap: textures.titaniumBump,
      bumpScale: 0.038,
      roughnessMap: textures.titaniumRoughness,
      metalness: 0.92,
      roughness: 0.28,
      envMapIntensity: 1.25,
    });

    this.conduitMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#28180A'),
      emissive: new THREE.Color('#E47A28'),
      emissiveIntensity: 0.9,
      metalness: 0.32,
      roughness: 0.24,
    });

    this.nodeGlowMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#3B2410'),
      emissive: new THREE.Color('#E8A048'),
      emissiveIntensity: 1.2,
      metalness: 0.25,
      roughness: 0.18,
    });

    this.runeBandMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#D9A75B'),
      map: this.runeTex,
      transparent: true,
      opacity: 0.45,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    this.materials.push(
      this.goldMat,
      this.darkGoldMat,
      this.titaniumMat,
      this.brushedSteelMat,
      this.conduitMat,
      this.nodeGlowMat,
      this.runeBandMat
    );

    this.buildRing1InnerPrecision();
    this.buildRing2MainArmillary();
    this.buildRing3OuterTruss();
    this.buildRing4GrandHalo();
  }

  private trackGeo<T extends THREE.BufferGeometry>(geo: T): T {
    this.geometries.push(geo);
    return geo;
  }

  /**
   * RING 1 (r = 9.2): Inner Precision Horological Escapement Ring
   * Dual chamfered champagne-gold girder rails, inner escapement teeth, radial struts,
   * calibration ticks, recessed plasma conduit, and 4 precision gimbal containment pods.
   */
  private buildRing1InnerPrecision(): void {
    const R = 9.2;
    const gimbal = new THREE.Group();
    const spin = new THREE.Group();
    gimbal.name = 'AstrolabeRing1_Inner';
    gimbal.add(spin);
    this.group.add(gimbal);

    // Flanged chamfered rail cross-section (CCW in r,y)
    const outerRailProfile: ReadonlyArray<readonly [number, number]> = [
      [0.24, -0.26],
      [0.44, -0.26],
      [0.52, -0.18],
      [0.52, 0.18],
      [0.44, 0.26],
      [0.24, 0.26],
      [0.18, 0.19],
      [0.18, -0.19],
    ];
    const innerRailProfile: ReadonlyArray<readonly [number, number]> = [
      [-0.44, -0.22],
      [-0.24, -0.22],
      [-0.18, -0.16],
      [-0.18, 0.16],
      [-0.24, 0.22],
      [-0.44, 0.22],
      [-0.5, 0.14],
      [-0.5, -0.14],
    ];
    const spineProfile: ReadonlyArray<readonly [number, number]> = [
      [-0.2, -0.11],
      [0.2, -0.11],
      [0.2, 0.11],
      [-0.2, 0.11],
    ];
    const conduitProfile: ReadonlyArray<readonly [number, number]> = [
      [-0.08, -0.155],
      [0.08, -0.155],
      [0.11, -0.125],
      [0.11, 0.125],
      [0.08, 0.155],
      [-0.08, 0.155],
      [-0.11, 0.125],
      [-0.11, -0.125],
    ];

    const goldRailsGeo = this.trackGeo(
      mergeSimpleGeometries([
        createProfiledRingGeometry(R, outerRailProfile, 144, 18),
        createProfiledRingGeometry(R, innerRailProfile, 144, 18),
      ])
    );
    const goldRails = new THREE.Mesh(goldRailsGeo, this.goldMat);
    spin.add(goldRails);

    const spineGeo = this.trackGeo(createProfiledRingGeometry(R, spineProfile, 128, 16));
    spin.add(new THREE.Mesh(spineGeo, this.titaniumMat));

    const conduitGeo = this.trackGeo(createProfiledRingGeometry(R, conduitProfile, 128, 12));
    spin.add(new THREE.Mesh(conduitGeo, this.conduitMat));

    // 48 Instanced Radial Truss Struts bridging inner & outer rails
    const strutGeo = this.trackGeo(createChamferedBlockGeometry(0.76, 0.14, 0.11, 0.025));
    const strutCount = 48;
    const struts = new THREE.InstancedMesh(strutGeo, this.brushedSteelMat, strutCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < strutCount; i++) {
      const a = (i / strutCount) * Math.PI * 2;
      dummy.position.set(Math.cos(a) * R, 0, Math.sin(a) * R);
      dummy.rotation.set(0, -a, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      struts.setMatrixAt(i, dummy.matrix);
    }
    struts.instanceMatrix.needsUpdate = true;
    spin.add(struts);

    // 96 Instanced Horological Escapement Gear Teeth notched on inner edge
    const toothGeo = this.trackGeo(createChamferedBlockGeometry(0.24, 0.13, 0.09, 0.02));
    const toothCount = 96;
    const teeth = new THREE.InstancedMesh(toothGeo, this.goldMat, toothCount);
    for (let i = 0; i < toothCount; i++) {
      const a = (i / toothCount) * Math.PI * 2;
      const toothR = R - 0.56;
      dummy.position.set(Math.cos(a) * toothR, 0, Math.sin(a) * toothR);
      // Slight horological ratchet cant
      dummy.rotation.set(0, -a + 0.18, 0);
      dummy.scale.set(1, i % 4 === 0 ? 1.35 : 0.9, 1);
      dummy.updateMatrix();
      teeth.setMatrixAt(i, dummy.matrix);
    }
    teeth.instanceMatrix.needsUpdate = true;
    spin.add(teeth);

    // 72 Instanced Degree Calibration Ticks (top & bottom = 144 instances in 1 draw call)
    const tickGeo = this.trackGeo(createChamferedBlockGeometry(0.18, 0.055, 0.045, 0.01));
    const tickPairs = 72;
    const ticks = new THREE.InstancedMesh(tickGeo, this.goldMat, tickPairs * 2);
    let idx = 0;
    for (let i = 0; i < tickPairs; i++) {
      const a = (i / tickPairs) * Math.PI * 2;
      const major = i % 6 === 0;
      const tr = R + 0.34;
      for (const sgn of [-1, 1]) {
        dummy.position.set(Math.cos(a) * tr, sgn * 0.275, Math.sin(a) * tr);
        dummy.rotation.set(0, -a, 0);
        dummy.scale.set(major ? 1.45 : 0.85, major ? 1.35 : 0.9, major ? 1.3 : 0.9);
        dummy.updateMatrix();
        ticks.setMatrixAt(idx++, dummy.matrix);
      }
    }
    ticks.instanceMatrix.needsUpdate = true;
    spin.add(ticks);

    // 4 Precision Gimbal Containment Node Pods (0, 90, 180, 270 deg)
    const podCount = 4;
    const podBodyGeo = this.trackGeo(createContainmentPodGeometry(0.46, 0.32, 1.38));
    const podCollarGeo = this.trackGeo(createChamferedBlockGeometry(0.92, 0.56, 0.56, 0.08));
    const podCoreGeo = this.trackGeo(createContainmentPodGeometry(0.19, 0.14, 1.56));

    const podBodies = new THREE.InstancedMesh(podBodyGeo, this.titaniumMat, podCount);
    const podCollars = new THREE.InstancedMesh(podCollarGeo, this.goldMat, podCount);
    const podCores = new THREE.InstancedMesh(podCoreGeo, this.nodeGlowMat, podCount);

    const nodeLocals: THREE.Vector3[] = [];
    for (let i = 0; i < podCount; i++) {
      const a = (i / podCount) * Math.PI * 2;
      const cx = Math.cos(a) * R;
      const cz = Math.sin(a) * R;
      dummy.position.set(cx, 0, cz);
      dummy.rotation.set(0, -a, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      podBodies.setMatrixAt(i, dummy.matrix);
      podCollars.setMatrixAt(i, dummy.matrix);
      podCores.setMatrixAt(i, dummy.matrix);

      // Anchor point sits on the inner star-facing electrode tip of each pod
      nodeLocals.push(new THREE.Vector3(Math.cos(a) * (R - 0.78), 0, Math.sin(a) * (R - 0.78)));
    }
    podBodies.instanceMatrix.needsUpdate = true;
    podCollars.instanceMatrix.needsUpdate = true;
    podCores.instanceMatrix.needsUpdate = true;
    spin.add(podBodies, podCollars, podCores);

    this.rings.push({
      gimbal,
      spin,
      radius: R,
      baseTiltX: 0.74,
      baseTiltZ: 0.36,
      precessFreqX: 0.19,
      precessFreqZ: 0.14,
      precessPhase: 0.4,
      tumbleSpeed: 0.34,
      alignedSpeed: 0.56,
      alignedTiltX: 0.24,
      alignedTiltZ: -0.09,
      spinAngle: 0.2,
      nodeLocals,
    });
  }

  /**
   * RING 2 (r = 13.8): Main Engraved Armillary Ring
   * Broad twin beveled brass bezel rails, recessed dark titanium web, glowing engraved
   * astronomical rune strip, 128 diagonal truss struts, 120 graduation ticks,
   * 12 zodiac medallion plaques, and 6 heavy gimbal trunnion bearings.
   */
  private buildRing2MainArmillary(): void {
    const R = 13.8;
    const gimbal = new THREE.Group();
    const spin = new THREE.Group();
    gimbal.name = 'AstrolabeRing2_Armillary';
    gimbal.add(spin);
    this.group.add(gimbal);

    // Broad horological outer & inner engraved brass bezels
    const outerBezel: ReadonlyArray<readonly [number, number]> = [
      [0.32, -0.44],
      [0.62, -0.44],
      [0.74, -0.32],
      [0.74, 0.32],
      [0.62, 0.44],
      [0.32, 0.44],
      [0.24, 0.34],
      [0.24, -0.34],
    ];
    const innerBezel: ReadonlyArray<readonly [number, number]> = [
      [-0.64, -0.38],
      [-0.34, -0.38],
      [-0.24, -0.28],
      [-0.24, 0.28],
      [-0.34, 0.38],
      [-0.64, 0.38],
      [-0.72, 0.26],
      [-0.72, -0.26],
    ];
    const centralWeb: ReadonlyArray<readonly [number, number]> = [
      [-0.3, -0.18],
      [0.3, -0.18],
      [0.3, 0.18],
      [-0.3, 0.18],
    ];
    const innerConduit: ReadonlyArray<readonly [number, number]> = [
      [-0.76, -0.09],
      [-0.68, -0.09],
      [-0.68, 0.09],
      [-0.76, 0.09],
    ];
    const upperConduit: ReadonlyArray<readonly [number, number]> = [
      [-0.09, 0.18],
      [0.09, 0.18],
      [0.09, 0.24],
      [-0.09, 0.24],
    ];
    const lowerConduit: ReadonlyArray<readonly [number, number]> = [
      [-0.09, -0.24],
      [0.09, -0.24],
      [0.09, -0.18],
      [-0.09, -0.18],
    ];

    const bezelsGeo = this.trackGeo(
      mergeSimpleGeometries([
        createProfiledRingGeometry(R, outerBezel, 168, 24),
        createProfiledRingGeometry(R, innerBezel, 168, 24),
      ])
    );
    spin.add(new THREE.Mesh(bezelsGeo, this.goldMat));

    const webGeo = this.trackGeo(createProfiledRingGeometry(R, centralWeb, 144, 24));
    spin.add(new THREE.Mesh(webGeo, this.titaniumMat));

    const conduitsGeo = this.trackGeo(
      mergeSimpleGeometries([
        createProfiledRingGeometry(R, innerConduit, 144, 16),
        createProfiledRingGeometry(R, upperConduit, 144, 16),
        createProfiledRingGeometry(R, lowerConduit, 144, 16),
      ])
    );
    spin.add(new THREE.Mesh(conduitsGeo, this.conduitMat));

    // Luminous engraved astronomical rune band wrapping outer & inner vertical wall
    const runeOuterGeo = this.trackGeo(createRuneBandGeometry(R + 0.76, 0.56, 160, 12, false));
    const runeInnerGeo = this.trackGeo(createRuneBandGeometry(R - 0.74, 0.44, 160, 12, true));
    spin.add(new THREE.Mesh(runeOuterGeo, this.runeBandMat));
    spin.add(new THREE.Mesh(runeInnerGeo, this.runeBandMat));

    // 128 Instanced Diagonal Cross-Truss Web Struts (64 X-bays)
    const diagGeo = this.trackGeo(createChamferedBlockGeometry(0.95, 0.11, 0.09, 0.02));
    const bayCount = 64;
    const diagStruts = new THREE.InstancedMesh(diagGeo, this.brushedSteelMat, bayCount * 2);
    const dummy = new THREE.Object3D();
    let dIdx = 0;
    for (let i = 0; i < bayCount; i++) {
      const a = (i / bayCount) * Math.PI * 2;
      const cx = Math.cos(a) * R;
      const cz = Math.sin(a) * R;
      for (const tilt of [-0.52, 0.52]) {
        dummy.position.set(cx, 0, cz);
        dummy.rotation.set(0, -a + tilt, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        diagStruts.setMatrixAt(dIdx++, dummy.matrix);
      }
    }
    diagStruts.instanceMatrix.needsUpdate = true;
    spin.add(diagStruts);

    // 120 Instanced Precision Calibration Ticks on top & bottom shoulders (240 instances)
    const tickGeo = this.trackGeo(createChamferedBlockGeometry(0.24, 0.06, 0.05, 0.012));
    const tickCount = 120;
    const ticks = new THREE.InstancedMesh(tickGeo, this.goldMat, tickCount * 2);
    let tIdx = 0;
    for (let i = 0; i < tickCount; i++) {
      const a = (i / tickCount) * Math.PI * 2;
      const major = i % 10 === 0;
      const tr = R + 0.48;
      for (const sgn of [-1, 1]) {
        dummy.position.set(Math.cos(a) * tr, sgn * 0.46, Math.sin(a) * tr);
        dummy.rotation.set(0, -a, 0);
        dummy.scale.set(major ? 1.55 : 0.85, major ? 1.4 : 0.85, major ? 1.4 : 0.85);
        dummy.updateMatrix();
        ticks.setMatrixAt(tIdx++, dummy.matrix);
      }
    }
    ticks.instanceMatrix.needsUpdate = true;
    spin.add(ticks);

    // 12 Sculpted Zodiacal Medallion Plaques around the outer rim
    const plaqueGeo = this.trackGeo(createChamferedBlockGeometry(0.32, 0.72, 1.05, 0.08));
    const plaques = new THREE.InstancedMesh(plaqueGeo, this.darkGoldMat, 12);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + Math.PI / 12;
      dummy.position.set(Math.cos(a) * (R + 0.68), 0, Math.sin(a) * (R + 0.68));
      dummy.rotation.set(0, -a, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      plaques.setMatrixAt(i, dummy.matrix);
    }
    plaques.instanceMatrix.needsUpdate = true;
    spin.add(plaques);

    // 6 Heavy Gimbal Bearing & Containment Emitter Nodes every 60 deg
    const nodeCount = 6;
    const housingGeo = this.trackGeo(createChamferedBlockGeometry(1.75, 0.96, 0.92, 0.14));
    const trunnionGeo = this.trackGeo(createContainmentPodGeometry(0.58, 0.42, 2.05));
    const lensGeo = this.trackGeo(createContainmentPodGeometry(0.24, 0.18, 2.24));

    const housings = new THREE.InstancedMesh(housingGeo, this.titaniumMat, nodeCount);
    const trunnions = new THREE.InstancedMesh(trunnionGeo, this.goldMat, nodeCount);
    const lenses = new THREE.InstancedMesh(lensGeo, this.nodeGlowMat, nodeCount);

    const nodeLocals: THREE.Vector3[] = [];
    for (let i = 0; i < nodeCount; i++) {
      const a = (i / nodeCount) * Math.PI * 2;
      dummy.position.set(Math.cos(a) * R, 0, Math.sin(a) * R);
      dummy.rotation.set(0, -a, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      housings.setMatrixAt(i, dummy.matrix);
      trunnions.setMatrixAt(i, dummy.matrix);
      lenses.setMatrixAt(i, dummy.matrix);

      if (i % 2 === 0 || i === 1) {
        nodeLocals.push(new THREE.Vector3(Math.cos(a) * (R - 1.05), 0, Math.sin(a) * (R - 1.05)));
      }
    }
    housings.instanceMatrix.needsUpdate = true;
    trunnions.instanceMatrix.needsUpdate = true;
    lenses.instanceMatrix.needsUpdate = true;
    spin.add(housings, trunnions, lenses);

    this.rings.push({
      gimbal,
      spin,
      radius: R,
      baseTiltX: -0.56,
      baseTiltZ: 0.48,
      precessFreqX: 0.15,
      precessFreqZ: 0.12,
      precessPhase: 1.7,
      tumbleSpeed: -0.22,
      alignedSpeed: -0.38,
      alignedTiltX: 0.24,
      alignedTiltZ: -0.09,
      spinAngle: 1.1,
      nodeLocals,
    });
  }

  /**
   * RING 3 (r = 19.2): Outer Truss & Containment Node Ring
   * Heavy anodized titanium spaceframe box-girders edged in burnished gold trim fillets,
   * open Warren lattice truss web, dual recessed plasma conduits, and 8 heavy containment pods.
   */
  private buildRing3OuterTruss(): void {
    const R = 19.2;
    const gimbal = new THREE.Group();
    const spin = new THREE.Group();
    gimbal.name = 'AstrolabeRing3_OuterTruss';
    gimbal.add(spin);
    this.group.add(gimbal);

    const outerGirder: ReadonlyArray<readonly [number, number]> = [
      [0.42, -0.52],
      [0.78, -0.52],
      [0.92, -0.36],
      [0.92, 0.36],
      [0.78, 0.52],
      [0.42, 0.52],
      [0.32, 0.4],
      [0.32, -0.4],
    ];
    const innerGirder: ReadonlyArray<readonly [number, number]> = [
      [-0.78, -0.46],
      [-0.42, -0.46],
      [-0.32, -0.34],
      [-0.32, 0.34],
      [-0.42, 0.46],
      [-0.78, 0.46],
      [-0.9, 0.32],
      [-0.9, -0.32],
    ];
    // Crisp champagne-gold bevel trim fillets along top/bottom of both box girders
    const makeFillet = (rCenter: number, yCenter: number): ReadonlyArray<readonly [number, number]> => [
      [rCenter - 0.12, yCenter - 0.055],
      [rCenter + 0.12, yCenter - 0.055],
      [rCenter + 0.16, yCenter],
      [rCenter + 0.12, yCenter + 0.055],
      [rCenter - 0.12, yCenter + 0.055],
      [rCenter - 0.16, yCenter],
    ];

    const girdersGeo = this.trackGeo(
      mergeSimpleGeometries([
        createProfiledRingGeometry(R, outerGirder, 180, 32),
        createProfiledRingGeometry(R, innerGirder, 180, 32),
      ])
    );
    spin.add(new THREE.Mesh(girdersGeo, this.titaniumMat));

    const goldTrimGeo = this.trackGeo(
      mergeSimpleGeometries([
        createProfiledRingGeometry(R, makeFillet(0.6, 0.54), 180, 32),
        createProfiledRingGeometry(R, makeFillet(0.6, -0.54), 180, 32),
        createProfiledRingGeometry(R, makeFillet(-0.6, 0.48), 180, 32),
        createProfiledRingGeometry(R, makeFillet(-0.6, -0.48), 180, 32),
      ])
    );
    spin.add(new THREE.Mesh(goldTrimGeo, this.goldMat));

    const conduitInner: ReadonlyArray<readonly [number, number]> = [
      [-0.94, -0.11],
      [-0.86, -0.11],
      [-0.86, 0.11],
      [-0.94, 0.11],
    ];
    const conduitOuter: ReadonlyArray<readonly [number, number]> = [
      [0.88, -0.11],
      [0.96, -0.11],
      [0.96, 0.11],
      [0.88, 0.11],
    ];
    const conduitsGeo = this.trackGeo(
      mergeSimpleGeometries([
        createProfiledRingGeometry(R, conduitInner, 160, 20),
        createProfiledRingGeometry(R, conduitOuter, 160, 20),
      ])
    );
    spin.add(new THREE.Mesh(conduitsGeo, this.conduitMat));

    // Open-lattice Warren Truss: 80 radial bulkheads + 160 angled lattice chords
    const radialStrutGeo = this.trackGeo(createChamferedBlockGeometry(1.16, 0.24, 0.14, 0.03));
    const bayCount = 80;
    const radialMesh = new THREE.InstancedMesh(radialStrutGeo, this.brushedSteelMat, bayCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < bayCount; i++) {
      const a = (i / bayCount) * Math.PI * 2;
      dummy.position.set(Math.cos(a) * R, 0, Math.sin(a) * R);
      dummy.rotation.set(0, -a, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      radialMesh.setMatrixAt(i, dummy.matrix);
    }
    radialMesh.instanceMatrix.needsUpdate = true;
    spin.add(radialMesh);

    const braceGeo = this.trackGeo(createChamferedBlockGeometry(1.38, 0.09, 0.09, 0.02));
    const braces = new THREE.InstancedMesh(braceGeo, this.darkGoldMat, bayCount * 2);
    let bIdx = 0;
    for (let i = 0; i < bayCount; i++) {
      const a = ((i + 0.5) / bayCount) * Math.PI * 2;
      const cx = Math.cos(a) * R;
      const cz = Math.sin(a) * R;
      // Upper diagonal and lower counter-diagonal forming a 3D spaceframe
      dummy.position.set(cx, 0.24, cz);
      dummy.rotation.set(0, -a + 0.68, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      braces.setMatrixAt(bIdx++, dummy.matrix);

      dummy.position.set(cx, -0.24, cz);
      dummy.rotation.set(0, -a - 0.68, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      braces.setMatrixAt(bIdx++, dummy.matrix);
    }
    braces.instanceMatrix.needsUpdate = true;
    spin.add(braces);

    // 8 Massive Bolted Magnetic Containment Node Pods every 45 deg
    const podCount = 8;
    const podShellGeo = this.trackGeo(createChamferedBlockGeometry(2.35, 1.32, 1.28, 0.18));
    const podCoilGeo = this.trackGeo(createContainmentPodGeometry(0.72, 0.52, 2.55));
    const podCoreGeo = this.trackGeo(createContainmentPodGeometry(0.28, 0.2, 2.76));
    const finGeo = this.trackGeo(createChamferedBlockGeometry(0.65, 2.35, 0.14, 0.03));

    const podShells = new THREE.InstancedMesh(podShellGeo, this.titaniumMat, podCount);
    const podCoils = new THREE.InstancedMesh(podCoilGeo, this.goldMat, podCount);
    const podCores = new THREE.InstancedMesh(podCoreGeo, this.nodeGlowMat, podCount);
    const podFins = new THREE.InstancedMesh(finGeo, this.brushedSteelMat, podCount);

    const nodeLocals: THREE.Vector3[] = [];
    for (let i = 0; i < podCount; i++) {
      const a = (i / podCount) * Math.PI * 2;
      const cx = Math.cos(a) * R;
      const cz = Math.sin(a) * R;
      dummy.position.set(cx, 0, cz);
      dummy.rotation.set(0, -a, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      podShells.setMatrixAt(i, dummy.matrix);
      podCoils.setMatrixAt(i, dummy.matrix);
      podCores.setMatrixAt(i, dummy.matrix);

      // Stabilizing outer dorsal/ventral antenna fin
      dummy.position.set(Math.cos(a) * (R + 0.78), 0, Math.sin(a) * (R + 0.78));
      dummy.updateMatrix();
      podFins.setMatrixAt(i, dummy.matrix);

      if (i % 2 === 0) {
        nodeLocals.push(new THREE.Vector3(Math.cos(a) * (R - 1.32), 0, Math.sin(a) * (R - 1.32)));
      }
    }
    podShells.instanceMatrix.needsUpdate = true;
    podCoils.instanceMatrix.needsUpdate = true;
    podCores.instanceMatrix.needsUpdate = true;
    podFins.instanceMatrix.needsUpdate = true;
    spin.add(podShells, podCoils, podCores, podFins);

    this.rings.push({
      gimbal,
      spin,
      radius: R,
      baseTiltX: 0.4,
      baseTiltZ: -0.44,
      precessFreqX: 0.11,
      precessFreqZ: 0.09,
      precessPhase: 3.1,
      tumbleSpeed: 0.14,
      alignedSpeed: 0.24,
      alignedTiltX: 0.24,
      alignedTiltZ: -0.09,
      spinAngle: 2.4,
      nodeLocals,
    });
  }

  /**
   * RING 4 (r = 26.0): Grand Equatorial Halo Ring
   * Colossal triple-tiered anodized titanium + champagne-gold halo enclosing the inner rings
   * cleanly inside the 6 Containment Rib Arches (which sweep to r = 29.2).
   * Features 96 radial bulkhead ribs, 96 outer radiator fins, 12 orbital sensor pylons,
   * and 4 grand equatorial gimbal trunnion bearings.
   */
  private buildRing4GrandHalo(): void {
    const R = 26.0;
    const gimbal = new THREE.Group();
    const spin = new THREE.Group();
    gimbal.name = 'AstrolabeRing4_GrandHalo';
    gimbal.add(spin);
    this.group.add(gimbal);

    const outerHalo: ReadonlyArray<readonly [number, number]> = [
      [0.34, -0.62],
      [0.86, -0.62],
      [1.06, -0.42],
      [1.06, 0.42],
      [0.86, 0.62],
      [0.34, 0.62],
      [0.2, 0.46],
      [0.2, -0.46],
    ];
    const innerGoldRim: ReadonlyArray<readonly [number, number]> = [
      [-0.86, -0.38],
      [-0.36, -0.38],
      [-0.24, -0.26],
      [-0.24, 0.26],
      [-0.36, 0.38],
      [-0.86, 0.38],
      [-0.98, 0.22],
      [-0.98, -0.22],
    ];
    const meridianConduit: ReadonlyArray<readonly [number, number]> = [
      [-0.14, -0.22],
      [0.14, -0.22],
      [0.14, 0.22],
      [-0.14, 0.22],
    ];
    const innerEdgeGlow: ReadonlyArray<readonly [number, number]> = [
      [-1.02, -0.09],
      [-0.95, -0.09],
      [-0.95, 0.09],
      [-1.02, 0.09],
    ];

    const outerHaloGeo = this.trackGeo(createProfiledRingGeometry(R, outerHalo, 192, 42));
    spin.add(new THREE.Mesh(outerHaloGeo, this.titaniumMat));

    const innerRimGeo = this.trackGeo(createProfiledRingGeometry(R, innerGoldRim, 192, 36));
    spin.add(new THREE.Mesh(innerRimGeo, this.goldMat));

    const conduitsGeo = this.trackGeo(
      mergeSimpleGeometries([
        createProfiledRingGeometry(R, meridianConduit, 180, 24),
        createProfiledRingGeometry(R, innerEdgeGlow, 180, 24),
      ])
    );
    spin.add(new THREE.Mesh(conduitsGeo, this.conduitMat));

    // Delicate glowing rune strip on outer equator of Ring 4
    const outerRuneGeo = this.trackGeo(createRuneBandGeometry(R + 1.09, 0.68, 192, 18, false));
    spin.add(new THREE.Mesh(outerRuneGeo, this.runeBandMat));

    // 96 Instanced Heavy Radial Bulkhead Ribs
    const ribGeo = this.trackGeo(createChamferedBlockGeometry(1.45, 0.42, 0.16, 0.035));
    const ribCount = 96;
    const ribs = new THREE.InstancedMesh(ribGeo, this.brushedSteelMat, ribCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < ribCount; i++) {
      const a = (i / ribCount) * Math.PI * 2;
      dummy.position.set(Math.cos(a) * R, 0, Math.sin(a) * R);
      dummy.rotation.set(0, -a, 0);
      dummy.scale.set(1, i % 4 === 0 ? 1.35 : 0.92, i % 4 === 0 ? 1.3 : 1);
      dummy.updateMatrix();
      ribs.setMatrixAt(i, dummy.matrix);
    }
    ribs.instanceMatrix.needsUpdate = true;
    spin.add(ribs);

    // 96 Instanced Outer Serrated Radiator Fins (gives razor-crisp silhouette in wide shots)
    const radFinGeo = this.trackGeo(createChamferedBlockGeometry(0.54, 0.22, 0.12, 0.025));
    const radFins = new THREE.InstancedMesh(radFinGeo, this.darkGoldMat, ribCount);
    for (let i = 0; i < ribCount; i++) {
      const a = ((i + 0.5) / ribCount) * Math.PI * 2;
      dummy.position.set(Math.cos(a) * (R + 1.18), 0, Math.sin(a) * (R + 1.18));
      dummy.rotation.set(0, -a, 0);
      dummy.scale.set(i % 2 === 0 ? 1.25 : 0.85, 1, 1);
      dummy.updateMatrix();
      radFins.setMatrixAt(i, dummy.matrix);
    }
    radFins.instanceMatrix.needsUpdate = true;
    spin.add(radFins);

    // 12 Orbital Sensor & Beacon Pylons every 30 deg
    const pylonCount = 12;
    const pylonGeo = this.trackGeo(createChamferedBlockGeometry(1.05, 1.95, 0.44, 0.08));
    const beaconGeo = this.trackGeo(createChamferedBlockGeometry(0.26, 0.34, 0.26, 0.05));
    const pylons = new THREE.InstancedMesh(pylonGeo, this.titaniumMat, pylonCount);
    const beacons = new THREE.InstancedMesh(beaconGeo, this.nodeGlowMat, pylonCount * 2);
    let bkIdx = 0;
    for (let i = 0; i < pylonCount; i++) {
      const a = (i / pylonCount) * Math.PI * 2 + Math.PI / 12;
      const px = Math.cos(a) * (R + 0.72);
      const pz = Math.sin(a) * (R + 0.72);
      dummy.position.set(px, 0, pz);
      dummy.rotation.set(0, -a, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      pylons.setMatrixAt(i, dummy.matrix);

      for (const sgn of [-1, 1]) {
        dummy.position.set(px, sgn * 1.06, pz);
        dummy.updateMatrix();
        beacons.setMatrixAt(bkIdx++, dummy.matrix);
      }
    }
    pylons.instanceMatrix.needsUpdate = true;
    beacons.instanceMatrix.needsUpdate = true;
    spin.add(pylons, beacons);

    // 4 Monumental Equatorial Gimbal Trunnion Bearings (0, 90, 180, 270 deg)
    const trunCount = 4;
    const trunBlockGeo = this.trackGeo(createChamferedBlockGeometry(2.65, 1.68, 1.65, 0.22));
    const trunAxleGeo = this.trackGeo(createContainmentPodGeometry(0.84, 0.62, 3.05));
    const trunBlocks = new THREE.InstancedMesh(trunBlockGeo, this.titaniumMat, trunCount);
    const trunAxles = new THREE.InstancedMesh(trunAxleGeo, this.goldMat, trunCount);
    for (let i = 0; i < trunCount; i++) {
      const a = (i / trunCount) * Math.PI * 2;
      dummy.position.set(Math.cos(a) * R, 0, Math.sin(a) * R);
      dummy.rotation.set(0, -a, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      trunBlocks.setMatrixAt(i, dummy.matrix);
      trunAxles.setMatrixAt(i, dummy.matrix);
    }
    trunBlocks.instanceMatrix.needsUpdate = true;
    trunAxles.instanceMatrix.needsUpdate = true;
    spin.add(trunBlocks, trunAxles);

    // 192 Instanced Micro-Machined Gold Rivet Studs lining top & bottom bevel shoulders of Ring 4
    const studGeo = this.trackGeo(createChamferedBlockGeometry(0.16, 0.08, 0.16, 0.025));
    const studPairs = 96;
    const studs = new THREE.InstancedMesh(studGeo, this.goldMat, studPairs * 2);
    let sIdx = 0;
    for (let i = 0; i < studPairs; i++) {
      const a = (i / studPairs) * Math.PI * 2;
      const sr = R + 0.6;
      for (const sgn of [-1, 1]) {
        dummy.position.set(Math.cos(a) * sr, sgn * 0.64, Math.sin(a) * sr);
        dummy.rotation.set(0, -a, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        studs.setMatrixAt(sIdx++, dummy.matrix);
      }
    }
    studs.instanceMatrix.needsUpdate = true;
    spin.add(studs);

    this.rings.push({
      gimbal,
      spin,
      radius: R,
      baseTiltX: -0.17,
      baseTiltZ: 0.14,
      precessFreqX: 0.08,
      precessFreqZ: 0.07,
      precessPhase: 4.6,
      tumbleSpeed: -0.075,
      alignedSpeed: -0.13,
      alignedTiltX: 0.24,
      alignedTiltZ: -0.09,
      spinAngle: 0.65,
      nodeLocals: [],
    });
  }

  /**
   * Update ring precession, harmonic alignment lock, spin kinematics, and emissive energy channels.
   */
  update(dt: number, elapsed: number, state: SimulationState, palette: AtmospherePalette): void {
    const align = THREE.MathUtils.clamp(state.ringAlignment, 0, 1);
    // Smooth quintic lock curve for dramatic final alignment snap
    const alignEase = align * align * (3 - 2 * align);
    const power = Math.max(0, state.solarPower);
    const pulse = Math.max(0, state.pulseWave);
    const implosion = Math.max(0, state.implosion);

    // Subtle implosion compression vibration right before Ignition
    const tensionScale = 1 - implosion * 0.032 + pulse * 0.015;
    this.group.scale.setScalar(tensionScale);

    // Spin & precession update
    const clampedDt = Math.min(Math.max(dt, 0), 0.1);
    const speedBoost = 1 + pulse * 1.15 + implosion * 0.85;

    for (let i = 0; i < this.rings.length; i++) {
      const ring = this.rings[i];

      // Graceful oblique precession when unaligned, tapering to crisp sacred lock at align = 1
      const tumbleWeight = 1 - alignEase;
      const wobX = Math.sin(elapsed * ring.precessFreqX + ring.precessPhase) * 0.22 * tumbleWeight;
      const wobZ = Math.cos(elapsed * ring.precessFreqZ + ring.precessPhase * 1.3) * 0.22 * tumbleWeight;

      const targetTiltX = THREE.MathUtils.lerp(ring.baseTiltX + wobX, ring.alignedTiltX, alignEase);
      const targetTiltZ = THREE.MathUtils.lerp(ring.baseTiltZ + wobZ, ring.alignedTiltZ, alignEase);

      ring.gimbal.rotation.x = targetTiltX;
      ring.gimbal.rotation.z = targetTiltZ;

      const spinRate = THREE.MathUtils.lerp(ring.tumbleSpeed, ring.alignedSpeed, alignEase) * speedBoost;
      ring.spinAngle += clampedDt * spinRate * state.timeScale;
      ring.spin.rotation.y = ring.spinAngle;
    }

    // Dynamic metallic gold tint subtly harmonized with active atmosphere palette
    this.tmpColorA.set(palette.accentGold);
    this.goldMat.color.lerpColors(this.tmpColorB.set('#DDB46A'), this.tmpColorA, 0.38);

    // Disciplined emissive hierarchy: rich saturated burnished amber-gold so conduits
    // accentuate machined obsidian/titanium geometry without clipping white or competing with StarCore.
    const pNorm = Math.min(1.15, power);
    const lockResonance = Math.pow(align, 2.2);
    const conduitColor = this.tmpColorA
      .set(palette.starCorona)
      .lerp(this.tmpColorB.set(palette.accentGold), 0.35 + lockResonance * 0.2)
      .lerp(this.tmpColorB.set('#FFD89A'), pulse * 0.22);
    this.conduitMat.emissive.copy(conduitColor);
    this.conduitMat.emissiveIntensity =
      0.26 + pNorm * 0.64 + lockResonance * 0.34 + pulse * 0.72 + implosion * 0.28;

    // Containment node crystals glow forged amber-gold, flaring cleanly on resonance & pulse
    const nodeColor = this.tmpColorA
      .set(palette.accentGold)
      .lerp(this.tmpColorB.set(palette.starCorona), 0.25)
      .lerp(this.tmpColorB.set('#FFE4B0'), Math.min(0.4, pNorm * 0.14 + pulse * 0.3));
    this.nodeGlowMat.emissive.copy(nodeColor);
    this.nodeGlowMat.emissiveIntensity =
      0.46 + pNorm * 0.78 + lockResonance * 0.38 + pulse * 0.92 + implosion * 0.32;

    // Scroll astronomical rune bands along ring circumference
    this.runeTex.offset.x = (elapsed * 0.032) % 1;
    this.runeBandMat.color
      .set(palette.accentGold)
      .lerp(this.tmpColorB.set('#FFE2AA'), pulse * 0.28);
    this.runeBandMat.opacity = Math.min(0.62, 0.16 + pNorm * 0.28 + lockResonance * 0.14 + pulse * 0.2);
  }

  /**
   * Append current world-space coordinates of inner & mid ring containment node emitter tips
   * so VFX plasma lightning arcs directly onto spinning horological electrodes.
   */
  collectAnchorPoints(target: THREE.Vector3[]): void {
    this.group.updateMatrixWorld(true);
    for (let i = 0; i < this.rings.length; i++) {
      const ring = this.rings[i];
      for (let j = 0; j < ring.nodeLocals.length; j++) {
        this.tmpVec.copy(ring.nodeLocals[j]).applyMatrix4(ring.spin.matrixWorld);
        target.push(this.tmpVec.clone());
      }
    }
  }

  dispose(): void {
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
    this.runeTex.dispose();
  }
}
