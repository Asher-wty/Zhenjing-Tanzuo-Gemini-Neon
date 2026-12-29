import * as THREE from 'three';
import {
  RING_MAP,
  getTerrainHeight,
  isPointInExclusionZone,
} from '../core/worldConfig';
import {
  createGlazedRoofTexture,
  createHutongWallTexture,
} from '../core/textures';
import { isNearCityRoad } from './ringRoads';
import type { CityModuleHandle, Season, UpdateState } from '../core/types';

// ---------------------------------------------------------------------------
// Deterministic PRNG
// ---------------------------------------------------------------------------

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------------------
// Low-level Geometry Merger for Authentic 4-Wing Siheyuan Courtyard Archetype
// ---------------------------------------------------------------------------

interface GeoBuf {
  pos: number[];
  norm: number[];
  uv: number[];
  idx: number[];
}

function makeBuf(): GeoBuf {
  return { pos: [], norm: [], uv: [], idx: [] };
}

function toGeometry(b: GeoBuf): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(b.norm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
  g.setIndex(b.idx);
  g.computeBoundingSphere();
  return g;
}

function addQuad(
  b: GeoBuf,
  p0: [number, number, number],
  p1: [number, number, number],
  p2: [number, number, number],
  p3: [number, number, number],
  u0 = 0,
  v0 = 0,
  u1 = 1,
  v1 = 1
): void {
  // Compute outward face normal from (p1-p0) x (p2-p0)
  const ux = p1[0] - p0[0];
  const uy = p1[1] - p0[1];
  const uz = p1[2] - p0[2];
  const vx = p2[0] - p0[0];
  const vy = p2[1] - p0[1];
  const vz = p2[2] - p0[2];
  let nx = uy * vz - uz * vy;
  let ny = uz * vx - ux * vz;
  let nz = ux * vy - uy * vx;
  const len = Math.hypot(nx, ny, nz) || 1;
  nx /= len;
  ny /= len;
  nz /= len;

  const base = b.pos.length / 3;
  b.pos.push(
    p0[0], p0[1], p0[2],
    p1[0], p1[1], p1[2],
    p2[0], p2[1], p2[2],
    p3[0], p3[1], p3[2]
  );
  b.norm.push(
    nx, ny, nz,
    nx, ny, nz,
    nx, ny, nz,
    nx, ny, nz
  );
  b.uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
  b.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

function addTri(
  b: GeoBuf,
  p0: [number, number, number],
  p1: [number, number, number],
  p2: [number, number, number],
  u0 = 0,
  v0 = 0,
  u1 = 1,
  v1 = 0,
  u2 = 0.5,
  v2 = 1
): void {
  const ux = p1[0] - p0[0];
  const uy = p1[1] - p0[1];
  const uz = p1[2] - p0[2];
  const vx = p2[0] - p0[0];
  const vy = p2[1] - p0[1];
  const vz = p2[2] - p0[2];
  let nx = uy * vz - uz * vy;
  let ny = uz * vx - ux * vz;
  let nz = ux * vy - uy * vx;
  const len = Math.hypot(nx, ny, nz) || 1;
  nx /= len;
  ny /= len;
  nz /= len;

  const base = b.pos.length / 3;
  b.pos.push(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2]);
  b.norm.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
  b.uv.push(u0, v0, u1, v1, u2, v2);
  b.idx.push(base, base + 1, base + 2);
}

/** Add a rectangular wall wing box (minX..maxX, y0..y1, minZ..maxZ) with proper wall UVs (v=0 bottom, v=1 top) */
function addWallBox(
  b: GeoBuf,
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  z0: number,
  z1: number
): void {
  const uX = Math.max(0.5, (x1 - x0) * 0.35);
  const uZ = Math.max(0.5, (z1 - z0) * 0.35);
  // Front (+Z)
  addQuad(b, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], 0, 0, uX, 1);
  // Back (-Z)
  addQuad(b, [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], 0, 0, uX, 1);
  // Right (+X)
  addQuad(b, [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], 0, 0, uZ, 1);
  // Left (-X)
  addQuad(b, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], 0, 0, uZ, 1);
}

/**
 * Add an authentic pitched Chinese gable roof (硬山顶) with overhanging eaves.
 * If ridgeAlongX is true, ridge runs East-West along X; else North-South along Z.
 * UV maps v=0 at lower eave (barrel-tile drip discs) and v=1 at roof ridge!
 */
function addPitchedRoof(
  wallBuf: GeoBuf,
  roofBuf: GeoBuf,
  x0: number,
  x1: number,
  eaveY: number,
  ridgeY: number,
  z0: number,
  z1: number,
  ridgeAlongX: boolean,
  overhang = 0.24
): void {
  const ex0 = x0 - overhang;
  const ex1 = x1 + overhang;
  const ez0 = z0 - overhang;
  const ez1 = z1 + overhang;

  if (ridgeAlongX) {
    const mz = (z0 + z1) * 0.5;
    const uTile = Math.max(1, (ex1 - ex0) * 0.55);
    // South slope (+Z facing)
    addQuad(
      roofBuf,
      [ex0, eaveY, ez1],
      [ex1, eaveY, ez1],
      [ex1, ridgeY, mz],
      [ex0, ridgeY, mz],
      0, 0, uTile, 1
    );
    // North slope (-Z facing)
    addQuad(
      roofBuf,
      [ex1, eaveY, ez0],
      [ex0, eaveY, ez0],
      [ex0, ridgeY, mz],
      [ex1, ridgeY, mz],
      0, 0, uTile, 1
    );
    // Gable end triangles (grey brick walls closing the roof ends)
    addTri(wallBuf, [x1, eaveY, z1], [x1, eaveY, z0], [x1, ridgeY, mz]);
    addTri(wallBuf, [x0, eaveY, z0], [x0, eaveY, z1], [x0, ridgeY, mz]);
  } else {
    const mx = (x0 + x1) * 0.5;
    const uTile = Math.max(1, (ez1 - ez0) * 0.55);
    // East slope (+X facing)
    addQuad(
      roofBuf,
      [ex1, eaveY, ez1],
      [ex1, eaveY, ez0],
      [mx, ridgeY, ez0],
      [mx, ridgeY, ez1],
      0, 0, uTile, 1
    );
    // West slope (-X facing)
    addQuad(
      roofBuf,
      [ex0, eaveY, ez0],
      [ex0, eaveY, ez1],
      [mx, ridgeY, ez1],
      [mx, ridgeY, ez0],
      0, 0, uTile, 1
    );
    // Gable end triangles
    addTri(wallBuf, [x0, eaveY, z1], [x1, eaveY, z1], [mx, ridgeY, z1]);
    addTri(wallBuf, [x1, eaveY, z0], [x0, eaveY, z0], [mx, ridgeY, z0]);
  }
}

/**
 * Builds the 4-part prototype geometry of an authentic Beijing Siheyuan (四合院)
 * normalized to ~6.2 × 6.2 footprint centered at (0, 0, 0):
 *  - North Main Hall (正房, taller)
 *  - East & West Side Halls (东西厢房)
 *  - South Gatehouse / Daofang (倒座房)
 *  - Enclosed open inner courtyard (内院)
 *  - Vermilion Entrance Gate (朱红大门) at the SE corner!
 *  - Warm courtyard lattice windows facing inward!
 */
function buildSiheyuanArchetype(): {
  wallGeom: THREE.BufferGeometry;
  roofGeom: THREE.BufferGeometry;
  gateGeom: THREE.BufferGeometry;
  windowGeom: THREE.BufferGeometry;
} {
  const wallBuf = makeBuf();
  const roofBuf = makeBuf();
  const gateBuf = makeBuf();
  const winBuf = makeBuf();

  const S = 3.05; // Outer half-size (~6.1 x 6.1 courtyard block)
  const yBase = -0.35; // Slight skirt below y=0 so zero floating

  // 1. North Main Hall (正房 — tallest, authoritative north wing, z in [-S, -1.25])
  const northH = 2.05;
  addWallBox(wallBuf, -S, S, yBase, northH, -S, -1.25);
  addPitchedRoof(wallBuf, roofBuf, -S, S, northH, northH + 1.05, -S, -1.25, true, 0.22);

  // 2. West Wing Hall (西厢房 — x in [-S, -1.55], z in [-1.15, 1.35])
  const sideH = 1.65;
  addWallBox(wallBuf, -S, -1.55, yBase, sideH, -1.15, 1.35);
  addPitchedRoof(wallBuf, roofBuf, -S, -1.55, sideH, sideH + 0.8, -1.15, 1.35, false, 0.18);

  // 3. East Wing Hall (东厢房 — x in [1.55, S], z in [-1.15, 1.35])
  addWallBox(wallBuf, 1.55, S, yBase, sideH, -1.15, 1.35);
  addPitchedRoof(wallBuf, roofBuf, 1.55, S, sideH, sideH + 0.8, -1.15, 1.35, false, 0.18);

  // 4. South Hall (南倒座房 — x in [-S, 1.3], z in [1.55, S], leaving SE corner for iconic gate!)
  const southH = 1.55;
  addWallBox(wallBuf, -S, 1.35, yBase, southH, 1.55, S);
  addPitchedRoof(wallBuf, roofBuf, -S, 1.35, southH, southH + 0.72, 1.55, S, true, 0.18);

  // 5. SE Corner Gatehouse (宅门 — iconic red door opening south onto the Hutong!)
  const gateH = 1.82;
  addWallBox(wallBuf, 1.38, S, yBase, gateH, 1.65, S);
  addPitchedRoof(wallBuf, roofBuf, 1.38, S, gateH, gateH + 0.68, 1.65, S, true, 0.18);

  // Vermilion Entrance Door Panel (朱红大门) set slightly proud of the south gatehouse face
  addQuad(
    gateBuf,
    [1.72, 0.0, S + 0.06],
    [2.68, 0.0, S + 0.06],
    [2.68, 1.48, S + 0.06],
    [1.72, 1.48, S + 0.06]
  );

  // 6. Courtyard-facing glowing warm lattice windows (facing into the courtyard!)
  // North hall south-facing windows
  addQuad(winBuf, [-1.8, 0.55, -1.21], [-0.45, 0.55, -1.21], [-0.45, 1.55, -1.21], [-1.8, 1.55, -1.21]);
  addQuad(winBuf, [0.45, 0.55, -1.21], [1.8, 0.55, -1.21], [1.8, 1.55, -1.21], [0.45, 1.55, -1.21]);
  // West hall east-facing window
  addQuad(winBuf, [-1.51, 0.48, 0.65], [-1.51, 0.48, -0.55], [-1.51, 1.28, -0.55], [-1.51, 1.28, 0.65]);
  // East hall west-facing window
  addQuad(winBuf, [1.51, 0.48, -0.55], [1.51, 0.48, 0.65], [1.51, 1.28, 0.65], [1.51, 1.28, -0.55]);

  return {
    wallGeom: toGeometry(wallBuf),
    roofGeom: toGeometry(roofBuf),
    gateGeom: toGeometry(gateBuf),
    windowGeom: toGeometry(winBuf),
  };
}

/** Check whether (x, z) lies strictly inside the historic 2nd Ring boundary */
function isInsideRing2(x: number, z: number, margin = 18): boolean {
  const r2 = RING_MAP.ring2;
  const hw = r2.halfWidth - margin;
  const nz = r2.northZ + margin;
  const sz = r2.southZ - margin;
  if (x < -hw || x > hw || z < nz || z > sz) return false;

  // Rounded corners & NW Xizhimen chamfer check
  const cr = r2.cornerRadius;
  const ch = r2.nwChamfer ?? 0;
  // NW chamfer cut
  if (x < -hw + cr + ch && z < nz + cr + ch) {
    if ((x + hw) + (z - nz) < cr + ch - 4) return false;
  }
  // NE, SE, SW rounded corners
  const corners: Array<[number, number]> = [
    [hw - cr, nz + cr],
    [hw - cr, sz - cr],
    [-hw + cr, sz - cr],
  ];
  for (const [cx, cz] of corners) {
    const outX = cx > 0 ? x > cx : x < cx;
    const outZ = cz > 0 ? z > cz : z < cz;
    if (outX && outZ) {
      const dx = x - cx;
      const dz = z - cz;
      if (dx * dx + dz * dz > (cr - 4) * (cr - 4)) return false;
    }
  }
  return true;
}

// ---------------------------------------------------------------------------
// Main Builder: buildHutongs() — 2,500+ Old Beijing Siheyuan Courtyard Houses
// ---------------------------------------------------------------------------

export function buildHutongs(): CityModuleHandle {
  const group = new THREE.Group();
  group.name = 'old-beijing-hutongs';

  const rand = mulberry32(14062025);

  interface SiheyuanPlacement {
    x: number;
    z: number;
    scaleX: number;
    scaleY: number;
    scaleZ: number;
    rotY: number;
    hasTree: boolean;
    hasLantern: boolean;
    isLit: boolean;
    tone: number;
  }

  const placements: SiheyuanPlacement[] = [];

  // Authentic Beijing Hutong grid: East-West lanes with narrow alleys between rows
  // Compact ~6.6 x 6.9 spacing yields ~2,700–3,200 crisp non-overlapping Siheyuan compounds inside Ring 2!
  const stepX = 6.75;
  const stepZ = 7.05;

  let rowIdx = 0;
  for (let z = -468; z <= 368; z += stepZ) {
    rowIdx++;
    // Every 4th row widens slightly to create a breathing historic Hutong lane (胡同主巷)
    const laneShift = (rowIdx % 4 === 0) ? 1.1 : 0;
    const gz = z + laneShift;

    for (let x = -288; x <= 288; x += stepX) {
      const jitterX = (rand() - 0.5) * 0.48;
      const jitterZ = (rand() - 0.5) * 0.36;
      const px = x + jitterX;
      const pz = gz + jitterZ;

      // Occasional tiny open square / pocket alley break (5%) for organic urban rhythm
      if (rand() < 0.045) continue;

      if (!isInsideRing2(px, pz, 15)) continue;

      // Strict collision guard: check center with pad 11 AND corners so NO Siheyuan ever clips landmarks/roads/lakes!
      if (isPointInExclusionZone(px, pz, 11)) continue;
      if (isNearCityRoad(px, pz, 7.5)) continue;

      const tH = getTerrainHeight(px, pz);
      if (tH < -0.1 || tH > 3.5) continue;

      // Also verify 4 courtyard corners stay safely out of exclusion zones
      if (
        isPointInExclusionZone(px + 3.1, pz + 3.1, 7) ||
        isPointInExclusionZone(px - 3.1, pz + 3.1, 7) ||
        isPointInExclusionZone(px + 3.1, pz - 3.1, 7) ||
        isPointInExclusionZone(px - 3.1, pz - 3.1, 7)
      ) {
        continue;
      }

      // Historic district highlights: Nanluoguxiang / Shichahai / Qianmen-Dashilan have extra red lanterns!
      const isLanternDistrict =
        (px > 25 && px < 195 && pz > -455 && pz < -290) || // Nanluoguxiang / Gulou East
        (px < -45 && px > -265 && pz > -455 && pz < -335) || // Shichahai / Houhai
        (Math.abs(px) < 180 && pz > 115 && pz < 240); // Qianmen / Dashilan

      const scaleX = 0.88 + rand() * 0.22;
      const scaleZ = 0.88 + rand() * 0.20;
      const scaleY = 0.88 + rand() * 0.28;
      // Authentic orthogonal Beijing orientation (nearly all face South rotY=0; rare East/West alley entrance)
      const rotY = rand() < 0.86 ? 0 : rand() < 0.5 ? Math.PI : Math.PI * 0.5;

      placements.push({
        x: px,
        z: pz,
        scaleX,
        scaleY,
        scaleZ,
        rotY,
        hasTree: rand() < 0.72,
        hasLantern: isLanternDistrict ? rand() < 0.78 : rand() < 0.26,
        isLit: rand() < 0.62,
        tone: rand(),
      });
    }
  }

  const count = placements.length;
  const archetype = buildSiheyuanArchetype();

  // Materials
  const wallTex = createHutongWallTexture();
  const roofTex = createGlazedRoofTexture('grey');

  const wallMat = new THREE.MeshStandardMaterial({
    color: 0xd8d4cc,
    map: wallTex.map,
    bumpMap: wallTex.bumpMap,
    bumpScale: 0.14,
    roughness: 0.95,
    metalness: 0.0,
  });

  // Authentic matte unglazed Old Beijing clay roof tiles (青砖灰瓦): zero specular glare blowouts!
  const roofMat = new THREE.MeshStandardMaterial({
    map: roofTex.map,
    bumpMap: roofTex.bumpMap,
    bumpScale: 0.16,
    roughness: 0.96,
    metalness: 0.0,
  });
  const baseRoofColor = new THREE.Color(0xa6acb6);
  const snowRoofColor = new THREE.Color(0xedf4fc);
  roofMat.color.copy(baseRoofColor);

  const gateMat = new THREE.MeshStandardMaterial({
    color: 0xa32620, // Imperial vermilion red courtyard gate (朱红大门)
    roughness: 0.58,
    metalness: 0.12,
  });

  const windowMat = new THREE.MeshStandardMaterial({
    color: 0x3b352c,
    emissive: new THREE.Color(0xffbe5c),
    emissiveIntensity: 0.0,
    roughness: 0.4,
    metalness: 0.05,
  });

  const lanternMat = new THREE.MeshStandardMaterial({
    color: 0xd92b24,
    emissive: new THREE.Color(0xff3b24),
    emissiveIntensity: 0.1,
    roughness: 0.35,
    metalness: 0.05,
  });

  const courtyardTreeMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.85,
    metalness: 0.02,
  });

  // InstancedMeshes (only 6 draw calls for ALL 2,500+ authentic Siheyuan courtyard compounds!)
  const wallsMesh = new THREE.InstancedMesh(archetype.wallGeom, wallMat, count);
  const roofsMesh = new THREE.InstancedMesh(archetype.roofGeom, roofMat, count);
  const gatesMesh = new THREE.InstancedMesh(archetype.gateGeom, gateMat, count);

  const litPlacements = placements.filter((p) => p.isLit);
  const treePlacements = placements.filter((p) => p.hasTree);
  const lanternPlacements = placements.filter((p) => p.hasLantern);

  const windowsMesh = new THREE.InstancedMesh(
    archetype.windowGeom,
    windowMat,
    Math.max(1, litPlacements.length)
  );

  const courtyardTreeGeom = new THREE.IcosahedronGeometry(1.15, 0);
  const courtyardTreesMesh = new THREE.InstancedMesh(
    courtyardTreeGeom,
    courtyardTreeMat,
    Math.max(1, treePlacements.length)
  );

  const lanternGeom = new THREE.SphereGeometry(0.24, 6, 5);
  const lanternsMesh = new THREE.InstancedMesh(
    lanternGeom,
    lanternMat,
    Math.max(1, lanternPlacements.length * 2)
  );

  for (const m of [wallsMesh, roofsMesh, gatesMesh, windowsMesh, courtyardTreesMesh, lanternsMesh]) {
    m.frustumCulled = false;
  }
  wallsMesh.castShadow = true;
  wallsMesh.receiveShadow = true;
  roofsMesh.castShadow = true;
  roofsMesh.receiveShadow = true;
  courtyardTreesMesh.receiveShadow = true;

  const dummy = new THREE.Object3D();
  const colorTmp = new THREE.Color();

  for (let i = 0; i < count; i++) {
    const p = placements[i];
    const y = getTerrainHeight(p.x, p.z);
    dummy.position.set(p.x, y, p.z);
    dummy.rotation.set(0, p.rotY, 0);
    dummy.scale.set(p.scaleX, p.scaleY, p.scaleZ);
    dummy.updateMatrix();

    wallsMesh.setMatrixAt(i, dummy.matrix);
    roofsMesh.setMatrixAt(i, dummy.matrix);
    gatesMesh.setMatrixAt(i, dummy.matrix);

    // Subtle sunlit aged masonry & grey-tile patina variation per courtyard
    const wallTone = 0.92 + p.tone * 0.16;
    colorTmp.setRGB(wallTone, wallTone * 0.99, wallTone * 0.98);
    wallsMesh.setColorAt(i, colorTmp);

    const roofTone = 0.90 + (1 - p.tone) * 0.16;
    colorTmp.setRGB(roofTone * 0.98, roofTone * 0.99, roofTone * 1.02);
    roofsMesh.setColorAt(i, colorTmp);
  }

  for (let i = 0; i < litPlacements.length; i++) {
    const p = litPlacements[i];
    const y = getTerrainHeight(p.x, p.z);
    dummy.position.set(p.x, y, p.z);
    dummy.rotation.set(0, p.rotY, 0);
    dummy.scale.set(p.scaleX, p.scaleY, p.scaleZ);
    dummy.updateMatrix();
    windowsMesh.setMatrixAt(i, dummy.matrix);
  }

  // Courtyard scholar/jujube tree tufts nestled right in the hollow middle of each Siheyuan!
  const treeSeeds = new Float32Array(treePlacements.length);
  for (let i = 0; i < treePlacements.length; i++) {
    const p = treePlacements[i];
    const y = getTerrainHeight(p.x, p.z);
    treeSeeds[i] = p.tone;
    const crownSc = 0.85 + p.tone * 0.45;
    dummy.position.set(p.x + (p.tone - 0.5) * 0.5, y + 1.55 * p.scaleY, p.z + 0.15);
    dummy.rotation.set(0, p.tone * Math.PI * 2, 0);
    dummy.scale.set(crownSc, crownSc * 0.82, crownSc);
    dummy.updateMatrix();
    courtyardTreesMesh.setMatrixAt(i, dummy.matrix);
  }

  // Glowing twin red hutong lanterns flanking Siheyuan vermilion entrance gates!
  let lIdx = 0;
  for (let i = 0; i < lanternPlacements.length; i++) {
    const p = lanternPlacements[i];
    const y = getTerrainHeight(p.x, p.z);
    const cosR = Math.cos(p.rotY);
    const sinR = Math.sin(p.rotY);
    for (const localX of [1.55, 2.82]) {
      const lx = localX * p.scaleX;
      const lz = 3.22 * p.scaleZ;
      const wx = p.x + lx * cosR + lz * sinR;
      const wz = p.z - lx * sinR + lz * cosR;
      dummy.position.set(wx, y + 1.52 * p.scaleY, wz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1.25, 1);
      dummy.updateMatrix();
      lanternsMesh.setMatrixAt(lIdx++, dummy.matrix);
    }
  }

  wallsMesh.instanceMatrix.needsUpdate = true;
  roofsMesh.instanceMatrix.needsUpdate = true;
  gatesMesh.instanceMatrix.needsUpdate = true;
  windowsMesh.instanceMatrix.needsUpdate = true;
  courtyardTreesMesh.instanceMatrix.needsUpdate = true;
  lanternsMesh.instanceMatrix.needsUpdate = true;
  if (wallsMesh.instanceColor) wallsMesh.instanceColor.needsUpdate = true;
  if (roofsMesh.instanceColor) roofsMesh.instanceColor.needsUpdate = true;

  group.add(wallsMesh, roofsMesh, gatesMesh, windowsMesh, courtyardTreesMesh, lanternsMesh);

  // -------------------------------------------------------------------------
  // Dynamic Season, Snow, Night, & Subway X-Ray Updates
  // -------------------------------------------------------------------------
  let currentSeason: Season = 'summer';
  let currentSnow = 0;

  const applyCourtyardTreeColors = (): void => {
    const cA = new THREE.Color();
    const cB = new THREE.Color();
    const snowCol = new THREE.Color(0xe6f0fa);

    if (currentSeason === 'spring') {
      cA.setHex(0x6eb856);
      cB.setHex(0x98d66b);
    } else if (currentSeason === 'summer') {
      cA.setHex(0x3a7a38);
      cB.setHex(0x529648);
    } else if (currentSeason === 'autumn') {
      cA.setHex(0xd99b26); // Golden courtyard jujube & persimmon leaves!
      cB.setHex(0xc95f24);
    } else {
      cA.setHex(0x6d7570);
      cB.setHex(0x88948e);
    }

    for (let i = 0; i < treePlacements.length; i++) {
      colorTmp.copy(cA).lerp(cB, treeSeeds[i]);
      if (currentSeason === 'spring' && treeSeeds[i] > 0.82) {
        colorTmp.setHex(0xf4b6c6); // Occasional courtyard crabapple/peach blossom!
      }
      if (currentSnow > 0.01) {
        colorTmp.lerp(snowCol, currentSnow * 0.72);
      }
      courtyardTreesMesh.setColorAt(i, colorTmp);
    }
    if (courtyardTreesMesh.instanceColor) {
      courtyardTreesMesh.instanceColor.needsUpdate = true;
    }
  };
  applyCourtyardTreeColors();

  const update = (state: UpdateState): void => {
    const nf = state.nightFactor;
    // Warm glowing paper-lattice windows inside courtyard houses at dusk & night
    windowMat.emissiveIntensity = nf > 0.08 ? Math.pow(nf, 1.35) * 1.85 : 0;
    // Iconic glowing crimson hutong lanterns!
    lanternMat.emissiveIntensity = 0.12 + Math.pow(nf, 1.15) * 3.1;
    // Hide courtyard green puffs cleanly if trees layer is toggled off
    courtyardTreesMesh.visible = state.layers.trees;
  };

  const setSeason = (season: Season): void => {
    currentSeason = season;
    applyCourtyardTreeColors();
  };

  const setSnow = (amount: number): void => {
    const clamped = Math.max(0, Math.min(1, amount));
    if (Math.abs(clamped - currentSnow) < 0.02 && clamped !== 0 && clamped !== 1) return;
    currentSnow = clamped;
    // Imperial snowfall blankets old Beijing grey-tile roofs in soft matte winter white!
    roofMat.color.copy(baseRoofColor).lerp(snowRoofColor, currentSnow * 0.90);
    roofMat.roughness = 0.96 - currentSnow * 0.10;
    applyCourtyardTreeColors();
  };

  const setSubwayXray = (on: boolean): void => {
    for (const m of [wallMat, roofMat, gateMat, courtyardTreeMat]) {
      m.transparent = on;
      m.opacity = on ? 0.22 : 1.0;
      m.depthWrite = !on;
      m.needsUpdate = true;
    }
  };

  const dispose = (): void => {
    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose());
        } else {
          obj.material.dispose();
        }
      }
    });
  };

  return { group, update, setSeason, setSnow, setSubwayXray, dispose };
}
