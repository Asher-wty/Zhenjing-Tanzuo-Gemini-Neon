import * as THREE from 'three';
import type { AtmospherePalette, ProceduralTextureSet, SimulationState } from '../../types';

const _e1 = new THREE.Vector3();
const _e2 = new THREE.Vector3();
const _fn = new THREE.Vector3();

/**
 * Push a flat-shaded crisp quad (2 triangles) whose winding is mathematically
 * guaranteed to match `outwardHint`, eliminating any chance of inverted normals.
 */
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

/**
 * Build a tapered box-beam segment along two 3D points `start -> end` with local
 * half-width `hw` (along Z) and half-depth `hd` (along X) for structural ribs & glowing veins.
 */
function pushStrutBox(
  positions: number[],
  normals: number[],
  uvs: number[],
  start: THREE.Vector3,
  end: THREE.Vector3,
  hwStart: number,
  hdStart: number,
  hwEnd: number,
  hdEnd: number,
  uScale = 1
): void {
  const axis = new THREE.Vector3().subVectors(end, start);
  const len = axis.length();
  if (len < 1e-5) return;
  axis.divideScalar(len);

  // Build local orthonormal frame
  const ref = Math.abs(axis.x) < 0.85 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
  const side = new THREE.Vector3().crossVectors(axis, ref).normalize();
  const depthDir = new THREE.Vector3().crossVectors(side, axis).normalize();

  const corners = (center: THREE.Vector3, hw: number, hd: number): THREE.Vector3[] => [
    center.clone().addScaledVector(side, -hw).addScaledVector(depthDir, -hd),
    center.clone().addScaledVector(side, hw).addScaledVector(depthDir, -hd),
    center.clone().addScaledVector(side, hw).addScaledVector(depthDir, hd),
    center.clone().addScaledVector(side, -hw).addScaledVector(depthDir, hd),
  ];

  const c0 = corners(start, hwStart, hdStart);
  const c1 = corners(end, hwEnd, hdEnd);

  const hints = [
    depthDir.clone().negate(),
    side.clone(),
    depthDir.clone(),
    side.clone().negate(),
  ];

  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    pushOrientedQuad(
      positions,
      normals,
      uvs,
      c0[i],
      c0[j],
      c1[j],
      c1[i],
      [0, 0],
      [1, 0],
      [1, len * uScale],
      [0, len * uScale],
      hints[i]
    );
  }
  // End caps
  pushOrientedQuad(
    positions,
    normals,
    uvs,
    c0[0],
    c0[3],
    c0[2],
    c0[1],
    [0, 0],
    [0, 1],
    [1, 1],
    [1, 0],
    axis.clone().negate()
  );
  pushOrientedQuad(
    positions,
    normals,
    uvs,
    c1[0],
    c1[1],
    c1[2],
    c1[3],
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1],
    axis
  );
}

function finalizeGeometry(
  positions: number[],
  normals: number[],
  uvs: number[]
): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  return geo;
}

/**
 * Evaluate the parametric sculptural lotus sail blade profile in local petal space:
 * - Y in [0, length]: span from hinge root to spear tip
 * - -X: concave inner gold-foil collector face (faces Star Core)
 * - +X: faceted outer dark-titanium armor carapace
 * - Z: symmetric width [-halfWidth(s), +halfWidth(s)]
 */
function sampleBladeProfile(s: number, length: number): {
  y: number;
  spineX: number;
  halfWidth: number;
  thickness: number;
  cupDepth: number;
} {
  const y = s * length;

  // Sweeping gothic scimitar inward camber toward the star (-X)
  const spineX = -1.65 * Math.pow(Math.sin(s * Math.PI * 0.68), 1.25) - 0.18 * s * s;

  // Aerodynamic cathedral-lancet / Dune ornithopter width curve with subtle stepped chine
  let halfWidth: number;
  if (s < 0.08) {
    halfWidth = THREE.MathUtils.lerp(0.62, 1.32, s / 0.08);
  } else if (s < 0.44) {
    const t = (s - 0.08) / 0.36;
    halfWidth = 1.32 + Math.sin(t * Math.PI * 0.5) * 1.28;
  } else if (s < 0.78) {
    const t = (s - 0.44) / 0.34;
    // Slight architectural notch break at s ~ 0.62
    const notch = t > 0.48 && t < 0.58 ? -0.14 : 0;
    halfWidth = THREE.MathUtils.lerp(2.6, 1.26, Math.pow(t, 1.15)) + notch;
  } else {
    const t = (s - 0.78) / 0.22;
    halfWidth = THREE.MathUtils.lerp(1.26, 0.05, Math.pow(t, 1.05));
  }

  // Structural depth tapers gracefully from heavy root spar to razor-thin wing tip
  const thickness = THREE.MathUtils.lerp(0.54, 0.09, Math.pow(s, 0.85));
  // Parabolic concavity cups gold foil toward the star core
  const cupDepth = 0.48 * Math.sin(s * Math.PI * 0.88 + 0.12);

  return { y, spineX, halfWidth, thickness, cupDepth };
}

interface PetalGeometries {
  carapaceGeo: THREE.BufferGeometry;
  goldFoilGeo: THREE.BufferGeometry;
  goldTrimGeo: THREE.BufferGeometry;
  veinsGeo: THREE.BufferGeometry;
}

/**
 * Construct the 4-layer museum-grade sculpted solar petal blade geometry set:
 * 1. `carapaceGeo`: Dark anodized titanium faceted outer armor shell + dorsal keel + hinge knuckle + transverse ribs
 * 2. `goldFoilGeo`: Recessed concave faceted golden mirror collector facets (mapped for `textures.foilNormal`)
 * 3. `goldTrimGeo`: Beveled champagne-gold perimeter edge rails, central spine inlay, and spear finial
 * 4. `veinsGeo`: Recessed glowing plasma energy spine + branching chevron collector veins
 */
function buildSculptedPetalGeometries(length: number): PetalGeometries {
  const stations = 18;
  const chordSteps = 6; // Even number -> crisp central spine + 3 facets each side

  const carPos: number[] = [];
  const carNorm: number[] = [];
  const carUv: number[] = [];

  const foilPos: number[] = [];
  const foilNorm: number[] = [];
  const foilUv: number[] = [];

  const trimPos: number[] = [];
  const trimNorm: number[] = [];
  const trimUv: number[] = [];

  const veinPos: number[] = [];
  const veinNorm: number[] = [];
  const veinUv: number[] = [];

  // Sample inner & outer loft grids
  const innerGrid: THREE.Vector3[][] = [];
  const outerGrid: THREE.Vector3[][] = [];
  const foilGrid: THREE.Vector3[][] = [];

  for (let i = 0; i <= stations; i++) {
    const s = i / stations;
    const p = sampleBladeProfile(s, length);

    const innerRow: THREE.Vector3[] = [];
    const outerRow: THREE.Vector3[] = [];
    const foilRow: THREE.Vector3[] = [];

    for (let j = 0; j <= chordSteps; j++) {
      const u = (j / chordSteps) * 2 - 1; // -1 .. +1
      const absU = Math.abs(u);
      const z = u * p.halfWidth;

      // Concave inner parabolic mirror face (edges curve slightly toward star -X)
      const innerX = p.spineX - p.cupDepth * (u * u) * 0.85;
      // Faceted outer stealth-chine carapace (central keel ridge projects toward +X)
      const chine = 1.0 - 0.72 * Math.pow(absU, 1.18);
      const outerX = innerX + p.thickness * Math.max(0.14, chine);

      innerRow.push(new THREE.Vector3(innerX, p.y, z));
      outerRow.push(new THREE.Vector3(outerX, p.y, z));

      // Recessed inner collector foil sits neatly inset inside the beveled gold edge frame
      const foilU = u * 0.88;
      const foilZ = foilU * p.halfWidth;
      const foilX = p.spineX - p.cupDepth * (foilU * foilU) * 0.85 - 0.025;
      foilRow.push(new THREE.Vector3(foilX, p.y, foilZ));
    }

    innerGrid.push(innerRow);
    outerGrid.push(outerRow);
    foilGrid.push(foilRow);
  }

  const outOuterHint = new THREE.Vector3(1, 0, 0);
  const outInnerHint = new THREE.Vector3(-1, 0, 0);

  // 1. Loft Outer Titanium Armored Carapace + Side Chamfered Edge Walls + Inner Recessed Foil
  for (let i = 0; i < stations; i++) {
    const s0 = i / stations;
    const s1 = (i + 1) / stations;

    for (let j = 0; j < chordSteps; j++) {
      const u0 = j / chordSteps;
      const u1 = (j + 1) / chordSteps;

      // Outer dark titanium faceted carapace
      pushOrientedQuad(
        carPos,
        carNorm,
        carUv,
        outerGrid[i][j],
        outerGrid[i][j + 1],
        outerGrid[i + 1][j + 1],
        outerGrid[i + 1][j],
        [u0 * 2, s0 * 5],
        [u1 * 2, s0 * 5],
        [u1 * 2, s1 * 5],
        [u0 * 2, s1 * 5],
        outOuterHint
      );

      // Inner dark structural backing behind foil
      pushOrientedQuad(
        carPos,
        carNorm,
        carUv,
        innerGrid[i][j],
        innerGrid[i + 1][j],
        innerGrid[i + 1][j + 1],
        innerGrid[i][j + 1],
        [u0 * 2, s0 * 5],
        [u0 * 2, s1 * 5],
        [u1 * 2, s1 * 5],
        [u1 * 2, s0 * 5],
        outInnerHint
      );

      // Faceted Golden Collector Foil panels (inset slightly from root & very tip)
      if (i >= 1 && i < stations - 1) {
        pushOrientedQuad(
          foilPos,
          foilNorm,
          foilUv,
          foilGrid[i][j],
          foilGrid[i + 1][j],
          foilGrid[i + 1][j + 1],
          foilGrid[i][j + 1],
          [u0 * 3, s0 * 7],
          [u0 * 3, s1 * 7],
          [u1 * 3, s1 * 7],
          [u1 * 3, s0 * 7],
          outInnerHint
        );
      }
    }

    // Left (-Z) and Right (+Z) beveled perimeter edge caps in gleaming champagne gold!
    pushOrientedQuad(
      trimPos,
      trimNorm,
      trimUv,
      innerGrid[i][0],
      outerGrid[i][0],
      outerGrid[i + 1][0],
      innerGrid[i + 1][0],
      [0, s0 * 6],
      [0.4, s0 * 6],
      [0.4, s1 * 6],
      [0, s1 * 6],
      new THREE.Vector3(0, 0, -1)
    );
    pushOrientedQuad(
      trimPos,
      trimNorm,
      trimUv,
      innerGrid[i][chordSteps],
      innerGrid[i + 1][chordSteps],
      outerGrid[i + 1][chordSteps],
      outerGrid[i][chordSteps],
      [0, s0 * 6],
      [0, s1 * 6],
      [0.4, s1 * 6],
      [0.4, s0 * 6],
      new THREE.Vector3(0, 0, 1)
    );
  }

  // Root cap (y = 0) closing the blade solid
  for (let j = 0; j < chordSteps; j++) {
    pushOrientedQuad(
      carPos,
      carNorm,
      carUv,
      innerGrid[0][j],
      innerGrid[0][j + 1],
      outerGrid[0][j + 1],
      outerGrid[0][j],
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
      new THREE.Vector3(0, -1, 0)
    );
  }

  // 2. Sculptural Dorsal Keel Spine & Transverse Titanium Structural Spars
  const midJ = chordSteps / 2;
  for (let i = 0; i < stations; i++) {
    const s0 = i / stations;
    const s1 = (i + 1) / stations;
    const w0 = THREE.MathUtils.lerp(0.18, 0.05, s0);
    const w1 = THREE.MathUtils.lerp(0.18, 0.05, s1);
    const d0 = THREE.MathUtils.lerp(0.24, 0.06, s0);
    const d1 = THREE.MathUtils.lerp(0.24, 0.06, s1);

    // Outer raised titanium dorsal keel ridge
    const oA = outerGrid[i][midJ].clone().add(new THREE.Vector3(0.08, 0, 0));
    const oB = outerGrid[i + 1][midJ].clone().add(new THREE.Vector3(0.08, 0, 0));
    pushStrutBox(carPos, carNorm, carUv, oA, oB, w0, d0, w1, d1, 0.5);

    // Inner raised gold spine rib splitting the concave mirror cleanly into twin wings
    const iA = innerGrid[i][midJ].clone().add(new THREE.Vector3(-0.04, 0, 0));
    const iB = innerGrid[i + 1][midJ].clone().add(new THREE.Vector3(-0.04, 0, 0));
    pushStrutBox(trimPos, trimNorm, trimUv, iA, iB, w0 * 0.72, d0 * 0.36, w1 * 0.72, d1 * 0.36, 0.5);

    // Beveled champagne-gold outer wing-edge trim rails
    for (const edgeJ of [0, chordSteps]) {
      const eA = innerGrid[i][edgeJ].clone().lerp(outerGrid[i][edgeJ], 0.5);
      const eB = innerGrid[i + 1][edgeJ].clone().lerp(outerGrid[i + 1][edgeJ], 0.5);
      pushStrutBox(trimPos, trimNorm, trimUv, eA, eB, 0.065, 0.08, 0.055, 0.065, 0.8);
    }
  }

  // 5 Sculpted Transverse Structural Cross-Spars across both outer armor & inner gold foil
  const ribStations = [3, 6, 9, 12, 15];
  for (const rs of ribStations) {
    const leftOuter = outerGrid[rs][0];
    const centerOuter = outerGrid[rs][midJ].clone().add(new THREE.Vector3(0.1, 0, 0));
    const rightOuter = outerGrid[rs][chordSteps];

    pushStrutBox(carPos, carNorm, carUv, leftOuter, centerOuter, 0.09, 0.08, 0.12, 0.11, 0.6);
    pushStrutBox(carPos, carNorm, carUv, centerOuter, rightOuter, 0.12, 0.11, 0.09, 0.08, 0.6);

    const leftInner = innerGrid[rs][0].clone().add(new THREE.Vector3(-0.03, 0, 0));
    const centerInner = innerGrid[rs][midJ].clone().add(new THREE.Vector3(-0.06, 0, 0));
    const rightInner = innerGrid[rs][chordSteps].clone().add(new THREE.Vector3(-0.03, 0, 0));
    pushStrutBox(trimPos, trimNorm, trimUv, leftInner, centerInner, 0.055, 0.045, 0.075, 0.055, 0.8);
    pushStrutBox(trimPos, trimNorm, trimUv, centerInner, rightInner, 0.075, 0.055, 0.055, 0.045, 0.8);
  }

  // 3. Heavy Mechanical Hinge Root Collar & Pivot Knuckle at y = -0.35 .. +0.65
  pushStrutBox(
    carPos,
    carNorm,
    carUv,
    new THREE.Vector3(0.22, -0.32, 0),
    new THREE.Vector3(0.16, 0.72, 0),
    0.72,
    0.44,
    0.82,
    0.36,
    0.5
  );
  pushStrutBox(
    trimPos,
    trimNorm,
    trimUv,
    new THREE.Vector3(0.22, -0.1, -0.92),
    new THREE.Vector3(0.22, -0.1, 0.92),
    0.22,
    0.22,
    0.22,
    0.22,
    0.5
  );

  // 4. Recessed Luminous Gold-Plasma Energy Veins (sleek central filigree + 4 symmetric chevron veins)
  for (let i = 1; i < stations - 1; i++) {
    const vA = innerGrid[i][midJ].clone().add(new THREE.Vector3(-0.088, 0, 0));
    const vB = innerGrid[i + 1][midJ].clone().add(new THREE.Vector3(-0.088, 0, 0));
    const vw = THREE.MathUtils.lerp(0.038, 0.017, i / stations);
    pushStrutBox(veinPos, veinNorm, veinUv, vA, vB, vw, 0.025, vw * 0.92, 0.022, 1);

    // Subtle dorsal spine plasma slit visible from outer side in Eclipse & Act II
    const dA = outerGrid[i][midJ].clone().add(new THREE.Vector3(0.21, 0, 0));
    const dB = outerGrid[i + 1][midJ].clone().add(new THREE.Vector3(0.21, 0, 0));
    pushStrutBox(veinPos, veinNorm, veinUv, dA, dB, vw * 0.58, 0.022, vw * 0.52, 0.02, 1);
  }

  // 4 Symmetric Chevron Energy Tributaries branching cleanly across the golden inner collector
  const chevronStations = [3, 6, 9, 12];
  for (const cs of chevronStations) {
    const origin = innerGrid[cs][midJ].clone().add(new THREE.Vector3(-0.085, 0, 0));
    const targetStation = Math.min(stations - 1, cs + 2);
    const leftTip = innerGrid[targetStation][1].clone().add(new THREE.Vector3(-0.065, 0, 0));
    const rightTip = innerGrid[targetStation][chordSteps - 1].clone().add(new THREE.Vector3(-0.065, 0, 0));

    pushStrutBox(veinPos, veinNorm, veinUv, origin, leftTip, 0.024, 0.02, 0.013, 0.015, 1);
    pushStrutBox(veinPos, veinNorm, veinUv, origin, rightTip, 0.024, 0.02, 0.013, 0.015, 1);
  }

  return {
    carapaceGeo: finalizeGeometry(carPos, carNorm, carUv),
    goldFoilGeo: finalizeGeometry(foilPos, foilNorm, foilUv),
    goldTrimGeo: finalizeGeometry(trimPos, trimNorm, trimUv),
    veinsGeo: finalizeGeometry(veinPos, veinNorm, veinUv),
  };
}

/**
 * Slender chamfered structural hinge mounting collar ring so all 16 petals
 * are physically anchored to precision orbital hardware rather than floating.
 */
function createSlenderCollarGeometry(radius: number, halfW: number, halfH: number): THREE.BufferGeometry {
  const segs = 96;
  const profile: ReadonlyArray<readonly [number, number]> = [
    [-halfW, -halfH * 0.7],
    [-halfW * 0.65, -halfH],
    [halfW * 0.65, -halfH],
    [halfW, -halfH * 0.7],
    [halfW, halfH * 0.7],
    [halfW * 0.65, halfH],
    [-halfW * 0.65, halfH],
    [-halfW, halfH * 0.7],
  ];

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let vOff = 0;

  for (let p = 0; p < profile.length; p++) {
    const [r0Off, y0] = profile[p];
    const [r1Off, y1] = profile[(p + 1) % profile.length];
    const r0 = radius + r0Off;
    const r1 = radius + r1Off;
    const dr = r1Off - r0Off;
    const dy = y1 - y0;
    const len = Math.max(Math.hypot(dr, dy), 1e-6);
    const nr = dy / len;
    const ny = -dr / len;

    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const theta = t * Math.PI * 2;
      const c = Math.cos(theta);
      const s = Math.sin(theta);

      positions.push(r0 * c, y0, r0 * s, r1 * c, y1, r1 * s);
      normals.push(nr * c, ny, nr * s, nr * c, ny, nr * s);
      uvs.push(t * 24, 0, t * 24, 1);
    }

    for (let i = 0; i < segs; i++) {
      const a = vOff + i * 2;
      const c = a + 1;
      const b = vOff + (i + 1) * 2;
      const d = b + 1;
      indices.push(a, c, b, c, d, b);
    }
    vOff += (segs + 1) * 2;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

interface PetalDescriptor {
  tier: 'A' | 'B';
  angle: number;
  hingeRadius: number;
  hingeY: number;
  scaleLength: number;
  scaleWidth: number;
  phaseOffset: number;
}

export class SolarPetals {
  readonly group = new THREE.Group();

  private readonly petals: PetalDescriptor[] = [];
  private readonly carapaceMesh: THREE.InstancedMesh;
  private readonly goldFoilMesh: THREE.InstancedMesh;
  private readonly goldTrimMesh: THREE.InstancedMesh;
  private readonly veinsMesh: THREE.InstancedMesh;

  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];

  private readonly carapaceMat: THREE.MeshStandardMaterial;
  private readonly goldFoilMat: THREE.MeshStandardMaterial;
  private readonly goldTrimMat: THREE.MeshStandardMaterial;
  private readonly veinsMat: THREE.MeshStandardMaterial;

  private readonly dummy = new THREE.Object3D();
  private readonly tmpColorA = new THREE.Color();
  private readonly tmpColorB = new THREE.Color();

  constructor(textures: ProceduralTextureSet) {
    this.group.name = 'SolarPetals';

    this.carapaceMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#2B3342'),
      map: textures.titaniumAlbedo,
      bumpMap: textures.titaniumBump,
      bumpScale: 0.058,
      roughnessMap: textures.titaniumRoughness,
      metalness: 0.88,
      roughness: 0.35,
      envMapIntensity: 1.15,
    });

    this.goldFoilMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#E5B65E'),
      map: textures.goldAlbedo,
      normalMap: textures.foilNormal,
      normalScale: new THREE.Vector2(1.15, 1.15),
      metalness: 0.95,
      roughness: 0.24,
      envMapIntensity: 1.32,
    });

    this.goldTrimMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#D6A85C'),
      map: textures.goldAlbedo,
      bumpMap: textures.goldBump,
      bumpScale: 0.042,
      metalness: 0.93,
      roughness: 0.26,
      envMapIntensity: 1.2,
    });

    this.veinsMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#2A190A'),
      emissive: new THREE.Color('#E47B2A'),
      emissiveIntensity: 0.85,
      metalness: 0.28,
      roughness: 0.22,
    });

    this.materials.push(this.carapaceMat, this.goldFoilMat, this.goldTrimMat, this.veinsMat);

    // Master petal blade geometry (base length = 11.4 units)
    const petalGeos = buildSculptedPetalGeometries(11.4);
    this.geometries.push(
      petalGeos.carapaceGeo,
      petalGeos.goldFoilGeo,
      petalGeos.goldTrimGeo,
      petalGeos.veinsGeo
    );

    // Tier A: 8 upper-equatorial petals hinged at r = 12.2, y = +1.8
    for (let i = 0; i < 8; i++) {
      this.petals.push({
        tier: 'A',
        angle: (i / 8) * Math.PI * 2 + Math.PI / 8,
        hingeRadius: 12.2,
        hingeY: 1.8,
        scaleLength: 1.0,
        scaleWidth: 0.94,
        phaseOffset: i * 0.785,
      });
    }

    // Tier B: 8 lower-equatorial staggered petals hinged at r = 12.8, y = -2.2
    for (let i = 0; i < 8; i++) {
      this.petals.push({
        tier: 'B',
        angle: (i / 8) * Math.PI * 2,
        hingeRadius: 12.8,
        hingeY: -2.2,
        scaleLength: 1.12,
        scaleWidth: 1.06,
        phaseOffset: i * 0.785 + 0.4,
      });
    }

    const total = this.petals.length;
    this.carapaceMesh = new THREE.InstancedMesh(petalGeos.carapaceGeo, this.carapaceMat, total);
    this.goldFoilMesh = new THREE.InstancedMesh(petalGeos.goldFoilGeo, this.goldFoilMat, total);
    this.goldTrimMesh = new THREE.InstancedMesh(petalGeos.goldTrimGeo, this.goldTrimMat, total);
    this.veinsMesh = new THREE.InstancedMesh(petalGeos.veinsGeo, this.veinsMat, total);

    this.carapaceMesh.frustumCulled = false;
    this.goldFoilMesh.frustumCulled = false;
    this.goldTrimMesh.frustumCulled = false;
    this.veinsMesh.frustumCulled = false;

    this.group.add(this.carapaceMesh, this.goldFoilMesh, this.goldTrimMesh, this.veinsMesh);

    // Slender precision hinge mounting collars anchoring Tier A & Tier B roots
    const collarAGeo = createSlenderCollarGeometry(12.2, 0.24, 0.22);
    const collarBGeo = createSlenderCollarGeometry(12.8, 0.28, 0.24);
    this.geometries.push(collarAGeo, collarBGeo);

    const collarA = new THREE.Mesh(collarAGeo, this.carapaceMat);
    collarA.position.y = 1.8;
    const collarB = new THREE.Mesh(collarBGeo, this.carapaceMat);
    collarB.position.y = -2.2;
    this.group.add(collarA, collarB);

    // 8 Slender Vertical Titanium Struts bridging Collar A and Collar B cleanly between Tier A/B hinges
    const tieGeo = new THREE.CylinderGeometry(0.11, 0.14, 4.1, 6);
    const tieFaceted = tieGeo.index ? tieGeo.toNonIndexed() : tieGeo;
    if (tieFaceted !== tieGeo) tieGeo.dispose();
    tieFaceted.computeVertexNormals();
    this.geometries.push(tieFaceted);

    const ties = new THREE.InstancedMesh(tieFaceted, this.goldTrimMat, 8);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 16;
      const rMid = 12.5;
      this.dummy.position.set(Math.cos(a) * rMid, -0.2, Math.sin(a) * rMid);
      this.dummy.rotation.set(0, -a, 0.14);
      this.dummy.scale.set(1, 1, 1);
      this.dummy.updateMatrix();
      ties.setMatrixAt(i, this.dummy.matrix);
    }
    ties.instanceMatrix.needsUpdate = true;
    this.group.add(ties);

    // Initialize default pose cleanly
    this.applyPetalKinematics(0, 0.72, 0, 0);
  }

  private applyPetalKinematics(
    elapsed: number,
    aperture: number,
    pulse: number,
    implosion: number
  ): void {
    // Smooth architectural articulation curve
    const ap = THREE.MathUtils.clamp(aperture, 0, 1);
    const apEase = ap * ap * (3 - 2 * ap);

    // Very slow majestic collective lotus precession (applied to whole group so collars & hinges stay locked)
    this.group.rotation.y = elapsed * 0.018;

    for (let i = 0; i < this.petals.length; i++) {
      const p = this.petals[i];
      const theta = p.angle;

      // Subtle living harmonic breathing + dramatic implosion pinch / pulse flare
      const breathe = Math.sin(elapsed * 0.85 + p.phaseOffset) * (0.018 + ap * 0.022);
      const shockKick = -pulse * 0.12 + implosion * 0.16;

      // Tier A (upper): closed = +0.06 rad (tall armored gothic crown, r ~ 10.1), open = -1.08 rad (blossomed golden rose to r ~ 22.8, y ~ +8.5)
      // Tier B (lower): closed = -0.05 rad (outer staggered calyx sepals), open = -1.56 rad (wide sweeping solar fan to r ~ 25.4, y ~ -4.0, clear of dais at y = -8)
      const closedAngle = p.tier === 'A' ? 0.06 : -0.05;
      const openAngle = p.tier === 'A' ? -1.08 : -1.56;
      const pitch = THREE.MathUtils.lerp(closedAngle, openAngle, apEase) + breathe + shockKick;

      this.dummy.position.set(
        Math.cos(theta) * p.hingeRadius,
        p.hingeY,
        Math.sin(theta) * p.hingeRadius
      );
      this.dummy.rotation.order = 'YXZ';
      this.dummy.rotation.set(0, -theta, pitch);
      this.dummy.scale.set(1, p.scaleLength, p.scaleWidth);
      this.dummy.updateMatrix();

      this.carapaceMesh.setMatrixAt(i, this.dummy.matrix);
      this.goldFoilMesh.setMatrixAt(i, this.dummy.matrix);
      this.goldTrimMesh.setMatrixAt(i, this.dummy.matrix);
      this.veinsMesh.setMatrixAt(i, this.dummy.matrix);
    }

    this.carapaceMesh.instanceMatrix.needsUpdate = true;
    this.goldFoilMesh.instanceMatrix.needsUpdate = true;
    this.goldTrimMesh.instanceMatrix.needsUpdate = true;
    this.veinsMesh.instanceMatrix.needsUpdate = true;
  }

  update(_dt: number, elapsed: number, state: SimulationState, palette: AtmospherePalette): void {
    const power = Math.max(0, state.solarPower);
    const pulse = Math.max(0, state.pulseWave);
    const implosion = Math.max(0, state.implosion);

    this.applyPetalKinematics(elapsed, state.petalAperture, pulse, implosion);

    // Harmonize gilded foil warmth with active atmosphere palette
    this.tmpColorA.set(palette.accentGold);
    this.goldFoilMat.color.lerpColors(this.tmpColorB.set('#E9BB63'), this.tmpColorA, 0.36);
    this.goldTrimMat.color.lerpColors(this.tmpColorB.set('#D8AA5E'), this.tmpColorA, 0.38);

    // Disciplined emissive hierarchy: rich molten amber-gold petal veins (never flat white washout)
    const pNorm = Math.min(1.15, power);
    const veinColor = this.tmpColorA
      .set(palette.starCorona)
      .lerp(this.tmpColorB.set(palette.accentGold), 0.38)
      .lerp(this.tmpColorB.set('#FFDAA0'), pulse * 0.24);
    this.veinsMat.emissive.copy(veinColor);
    this.veinsMat.emissiveIntensity =
      0.18 + pNorm * 0.72 + state.petalAperture * 0.16 + pulse * 0.78 + implosion * 0.24;
  }

  dispose(): void {
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
  }
}
