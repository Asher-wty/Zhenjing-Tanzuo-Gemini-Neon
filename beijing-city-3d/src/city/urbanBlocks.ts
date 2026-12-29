import * as THREE from 'three';
import {
  RINGS,
  RING_MAP,
  getTerrainHeight,
  isPointInExclusionZone,
} from '../core/worldConfig';
import {
  createResidentialTextures,
  createSkyscraperTextures,
} from '../core/textures';
import { isNearCityRoad } from './ringRoads';
import type { CityModuleHandle, UpdateState } from '../core/types';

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
// Multi-Material Architectural Building Geometries (Group 0 = Facade, Group 1 = Roof)
// Zero windows on rooftops; proper bottom-to-top UV orientation!
// ---------------------------------------------------------------------------

interface MultiGeoBuf {
  pos: number[];
  norm: number[];
  uv: number[];
  wallIdx: number[];
  roofIdx: number[];
}

function createMultiBuf(): MultiGeoBuf {
  return { pos: [], norm: [], uv: [], wallIdx: [], roofIdx: [] };
}

function finalizeMultiBuf(b: MultiGeoBuf): THREE.BufferGeometry {
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
  geom.setAttribute('normal', new THREE.Float32BufferAttribute(b.norm, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));

  const combined = new Array<number>(b.wallIdx.length + b.roofIdx.length);
  for (let i = 0; i < b.wallIdx.length; i++) combined[i] = b.wallIdx[i];
  const roofStart = b.wallIdx.length;
  for (let i = 0; i < b.roofIdx.length; i++) combined[roofStart + i] = b.roofIdx[i];

  geom.setIndex(combined);
  geom.addGroup(0, b.wallIdx.length, 0);
  geom.addGroup(roofStart, b.roofIdx.length, 1);
  geom.computeBoundingSphere();
  return geom;
}

function pushMultiQuad(
  b: MultiGeoBuf,
  isRoof: boolean,
  p0: [number, number, number],
  p1: [number, number, number],
  p2: [number, number, number],
  p3: [number, number, number],
  n: [number, number, number],
  u0: number,
  v0: number,
  u1: number,
  v1: number
): void {
  const base = b.pos.length / 3;
  b.pos.push(
    p0[0], p0[1], p0[2],
    p1[0], p1[1], p1[2],
    p2[0], p2[1], p2[2],
    p3[0], p3[1], p3[2]
  );
  b.norm.push(
    n[0], n[1], n[2],
    n[0], n[1], n[2],
    n[0], n[1], n[2],
    n[0], n[1], n[2]
  );
  b.uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
  const target = isRoof ? b.roofIdx : b.wallIdx;
  target.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

/** Add a clean axis-aligned architectural box (walls -> group 0, top roof -> group 1) */
function addArchitecturalPrism(
  b: MultiGeoBuf,
  hx: number,
  hz: number,
  y0: number,
  y1: number,
  uRepeatX: number,
  uRepeatZ: number,
  vRepeat: number
): void {
  // +Z Front wall
  pushMultiQuad(b, false, [-hx, y0, hz], [hx, y0, hz], [hx, y1, hz], [-hx, y1, hz], [0, 0, 1], 0, 0, uRepeatX, vRepeat);
  // -Z Back wall
  pushMultiQuad(b, false, [hx, y0, -hz], [-hx, y0, -hz], [-hx, y1, -hz], [hx, y1, -hz], [0, 0, -1], 0, 0, uRepeatX, vRepeat);
  // +X Right wall
  pushMultiQuad(b, false, [hx, y0, hz], [hx, y0, -hz], [hx, y1, -hz], [hx, y1, hz], [1, 0, 0], 0, 0, uRepeatZ, vRepeat);
  // -X Left wall
  pushMultiQuad(b, false, [-hx, y0, -hz], [-hx, y0, hz], [-hx, y1, hz], [-hx, y1, -hz], [-1, 0, 0], 0, 0, uRepeatZ, vRepeat);
  // +Y Roof surface (group 1 -> crisp concrete/snow roof material, ZERO painted windows!)
  pushMultiQuad(b, true, [-hx, y1, hz], [hx, y1, hz], [hx, y1, -hz], [-hx, y1, -hz], [0, 1, 0], 0, 0, 1, 1);
}

/** Archetype A: Stepped Modern Skyscraper (main shaft + setback crown tier) */
function buildSteppedTowerGeometry(): THREE.BufferGeometry {
  const b = createMultiBuf();
  addArchitecturalPrism(b, 0.5, 0.5, 0, 0.82, 1, 1, 1.8);
  addArchitecturalPrism(b, 0.39, 0.39, 0.82, 1.0, 1, 1, 0.5);
  return finalizeMultiBuf(b);
}

/** Archetype B: Chamfered Octagonal-Corner Luxury Tower */
function buildChamferedTowerGeometry(): THREE.BufferGeometry {
  const b = createMultiBuf();
  const c = 0.5;
  const k = 0.34;
  const ring: Array<[number, number]> = [
    [-k, c],
    [k, c],
    [c, k],
    [c, -k],
    [k, -c],
    [-k, -c],
    [-c, -k],
    [-c, k],
  ];
  // 8 vertical beveled faces
  for (let i = 0; i < 8; i++) {
    const a = ring[i];
    const next = ring[(i + 1) % 8];
    const dx = next[0] - a[0];
    const dz = next[1] - a[1];
    const len = Math.hypot(dx, dz);
    // Outward normal in XZ for CCW ring around +Y (ring goes (-k,c)->(k,c) which is +X -> outward is +Z)
    const nx = -dz / len;
    const nz = dx / len;
    const uSpan = i % 2 === 0 ? 0.75 : 0.35;
    pushMultiQuad(
      b,
      false,
      [a[0], 0, a[1]],
      [next[0], 0, next[1]],
      [next[0], 1, next[1]],
      [a[0], 1, a[1]],
      [nx, 0, nz],
      0,
      0,
      uSpan,
      2.0
    );
  }
  // Roof cap fan (group 1)
  const centerIdx = b.pos.length / 3;
  b.pos.push(0, 1, 0);
  b.norm.push(0, 1, 0);
  b.uv.push(0.5, 0.5);
  for (let i = 0; i < 8; i++) {
    b.pos.push(ring[i][0], 1, ring[i][1]);
    b.norm.push(0, 1, 0);
    b.uv.push(ring[i][0] + 0.5, ring[i][1] + 0.5);
  }
  for (let i = 0; i < 8; i++) {
    const cur = centerIdx + 1 + i;
    const nxt = centerIdx + 1 + ((i + 1) % 8);
    b.roofIdx.push(centerIdx, cur, nxt);
  }
  return finalizeMultiBuf(b);
}

/** Archetype C: Podium + Corporate Tower (Financial Street / Civic / Tech HQ) */
function buildPodiumTowerGeometry(): THREE.BufferGeometry {
  const b = createMultiBuf();
  addArchitecturalPrism(b, 0.54, 0.54, 0, 0.26, 1.2, 1.2, 0.55);
  addArchitecturalPrism(b, 0.42, 0.44, 0.26, 1.0, 1.0, 1.0, 1.55);
  return finalizeMultiBuf(b);
}

/** Archetype D: Classic Beijing Residential Slab (板楼) — crisp horizontal balcony rhythm */
function buildResidentialSlabGeometry(): THREE.BufferGeometry {
  const b = createMultiBuf();
  addArchitecturalPrism(b, 0.5, 0.5, 0, 1.0, 1.6, 0.75, 1.15);
  return finalizeMultiBuf(b);
}

/** Archetype E: Cross / Winged Residential Point Tower (塔楼) */
function buildResidentialPointTowerGeometry(): THREE.BufferGeometry {
  const b = createMultiBuf();
  // Intersecting wings giving rich light/shadow depth on all 4 facades
  addArchitecturalPrism(b, 0.5, 0.30, 0, 1.0, 1.0, 0.65, 1.25);
  addArchitecturalPrism(b, 0.30, 0.5, 0, 0.96, 0.65, 1.0, 1.2);
  return finalizeMultiBuf(b);
}

// ---------------------------------------------------------------------------
// Beijing Urban Geography & Zoning Helpers
// ---------------------------------------------------------------------------

/** Analytical check if (x, z) is inside Ring N's bounding envelope */
function insideRingApprox(x: number, z: number, ringIdx: number, margin = 0): boolean {
  const r = RINGS[ringIdx];
  return (
    Math.abs(x) <= r.halfWidth - margin &&
    z >= r.northZ + margin &&
    z <= r.southZ - margin
  );
}

/** Preserve Beijing's major urban parks and green lungs strictly free of procedural blocks */
function isInsideUrbanPark(x: number, z: number): boolean {
  // Chaoyang Park (朝阳公园)
  if ((x - 665) * (x - 665) + (z + 365) * (z + 365) < 125 * 125) return true;
  // Olympic Forest Park & North Axis Green Wedge
  if (Math.abs(x) < 185 && z > -1285 && z < -985) return true;
  // Yuyuantan Park (玉渊潭)
  if ((x + 468) * (x + 468) + (z + 82) * (z + 82) < 92 * 92) return true;
  // Summer Palace & Yuanmingyuan NW Imperial Garden Wedge
  if ((x + 960) * (x + 960) + (z + 980) * (z + 980) < 215 * 215) return true;
  if ((x + 760) * (x + 760) + (z + 1020) * (z + 1020) < 115 * 115) return true;
  // Zizhuyuan & Beijing Zoo Green Corridor
  if ((x + 450) * (x + 450) + (z + 440) * (z + 440) < 72 * 72) return true;
  // Nanyuan / Nanhaizi Wetland Greenbelt (South 5th-6th Ring)
  if ((x - 240) * (x - 240) + (z - 1290) * (z - 1290) < 130 * 130) return true;
  return false;
}

interface SatelliteCenter {
  x: number;
  z: number;
  radius: number;
  heightScale: number;
  isTech: boolean;
}

/** Authentic Beijing Ring 5–6 Outer Satellite Towns & Business Sub-Centers */
const SATELLITE_TOWNS: SatelliteCenter[] = [
  { x: -430, z: -1480, radius: 245, heightScale: 1.05, isTech: false }, // 回龙观 Huilongguan
  { x: 95, z: -1495, radius: 255, heightScale: 1.08, isTech: false },   // 天通苑 Tiantongyuan
  { x: -690, z: -1580, radius: 195, heightScale: 0.85, isTech: true },  // 沙河/昌平 Changping
  { x: 1020, z: -1460, radius: 220, heightScale: 0.85, isTech: true },  // 顺义西/后沙峪 Shunyi
  { x: 1380, z: -1540, radius: 190, heightScale: 0.82, isTech: false }, // 顺义新城 Shunyi Town
  { x: 1390, z: -160, radius: 240, heightScale: 1.25, isTech: true },   // 通州北/运河新城 Tongzhou North
  { x: 1370, z: 320, radius: 250, heightScale: 1.18, isTech: false },   // 通州南/梨园 Tongzhou South
  { x: 760, z: 1290, radius: 270, heightScale: 1.15, isTech: true },    // 亦庄经开区 Yizhuang E-Town
  { x: -160, z: 1360, radius: 265, heightScale: 1.05, isTech: false },  // 大兴新城/黄村 Daxing New Town
  { x: -940, z: 1020, radius: 240, heightScale: 0.92, isTech: false },  // 丰台西/长辛店/房山 Fangshan
  { x: -1020, z: 420, radius: 210, heightScale: 0.95, isTech: false },  // 丰台科技园 Fengtai Tech
  { x: -1310, z: 220, radius: 155, heightScale: 0.88, isTech: false },  // 石景山/门头沟东 Shijingshan
];

function evaluateSatelliteFactor(x: number, z: number): { density: number; heightScale: number; isTech: boolean } {
  let bestInfluence = 0;
  let bestHeight = 0.72;
  let isTech = false;

  for (let i = 0; i < SATELLITE_TOWNS.length; i++) {
    const st = SATELLITE_TOWNS[i];
    const dx = x - st.x;
    const dz = z - st.z;
    const dist = Math.hypot(dx, dz);
    if (dist < st.radius) {
      const inf = 1 - dist / st.radius;
      const smooth = inf * inf * (3 - 2 * inf);
      if (smooth > bestInfluence) {
        bestInfluence = smooth;
        bestHeight = st.heightScale;
        isTech = st.isTech;
      }
    }
  }

  // Greenbelt corridors between satellite towns stay sparse (~16% density) while towns are vibrant (~82%)!
  return {
    density: 0.16 + bestInfluence * 0.68,
    heightScale: 0.68 + bestInfluence * bestHeight * 0.55,
    isTech,
  };
}

// ---------------------------------------------------------------------------
// Main Builder: buildUrbanBlocks() — 12,000+ Rings 2–6 Metropolitan Buildings
// ---------------------------------------------------------------------------

interface BuildingInstance {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  rotY: number;
  bucket: number; // 0..3 Skyscrapers, 4..7 Residential
  tint: number;
  hasPenthouse: boolean;
  hasBeacon: boolean;
}

export function buildUrbanBlocks(): CityModuleHandle {
  const group = new THREE.Group();
  group.name = 'beijing-urban-blocks';

  const rand = mulberry32(20080808);
  const buckets: BuildingInstance[][] = [[], [], [], [], [], [], [], []];
  const penthouses: Array<{ x: number; y: number; z: number; w: number; h: number; d: number; rotY: number }> = [];
  const beaconsA: Array<[number, number, number]> = [];
  const beaconsB: Array<[number, number, number]> = [];

  const canPlaceFootprint = (x: number, z: number, halfW: number, halfD: number): boolean => {
    const pad = Math.max(halfW, halfD) + 4.5;
    if (isPointInExclusionZone(x, z, pad)) return false;
    if (isNearCityRoad(x, z, Math.max(halfW, halfD) + 3.5)) return false;
    if (isInsideUrbanPark(x, z)) return false;

    const h0 = getTerrainHeight(x, z);
    if (h0 < -0.08 || h0 > 5.5) return false;
    // Check corners so zero building corners overhang lakes or hills
    if (
      getTerrainHeight(x + halfW, z + halfD) < -0.15 ||
      getTerrainHeight(x - halfW, z - halfD) < -0.15 ||
      getTerrainHeight(x + halfW, z - halfD) < -0.15 ||
      getTerrainHeight(x - halfW, z + halfD) < -0.15
    ) {
      return false;
    }
    return true;
  };

  // Multi-zone structured urban fabric sampling across Rings 2–6
  const sampleZone = (
    ringOuterIdx: number, // 1=ring3, 2=ring4, 3=ring5, 4=ring6
    step: number
  ): void => {
    const outer = RINGS[ringOuterIdx];
    const minX = -outer.halfWidth + 24;
    const maxX = outer.halfWidth - 24;
    const minZ = outer.northZ + 24;
    const maxZ = outer.southZ - 24;

    for (let gz = minZ; gz <= maxZ; gz += step) {
      for (let gx = minX; gx <= maxX; gx += step) {
        // Strictly inside outer ring AND outside inner ring (and outside Ring 2)
        if (!insideRingApprox(gx, gz, ringOuterIdx, 18)) continue;
        if (insideRingApprox(gx, gz, ringOuterIdx - 1, -12)) continue;
        if (insideRingApprox(gx, gz, 0, -14)) continue;

        const jx = (rand() - 0.5) * (step * 0.34);
        const jz = (rand() - 0.5) * (step * 0.34);
        const x = gx + jx;
        const z = gz + jz;

        // Regional landmark district proximity boosts
        const distGuomao = Math.hypot(x - 540, z - 10);
        const distSanlitun = Math.hypot(x - 445, z + 210);
        const distFinStreet = Math.hypot(x + 380, z + 25);
        const distZGC = Math.hypot(x + 560, z + 760);
        const distWangjing = Math.hypot(x - 790, z + 860);
        const distTongzhou = Math.hypot(x - 1440, z - 95);
        const distYizhuang = Math.hypot(x - 740, z - 1250);
        const distShangdi = Math.hypot(x + 540, z + 1110);

        // Determine local density & architectural character
        let spawnProb = 0.78;
        let commercialRatio = 0.35;
        let minH = 12;
        let maxH = 30;

        if (ringOuterIdx === 1) {
          // 2nd – 3rd Ring: Dense office towers, ministries, embassies, commercial plazas
          spawnProb = 0.84;
          commercialRatio = 0.68;
          minH = 14;
          maxH = 38;
          if (distGuomao < 220) {
            minH = 24;
            maxH = 52;
            commercialRatio = 0.92;
          } else if (distSanlitun < 170 || distFinStreet < 185) {
            minH = 20;
            maxH = 46;
            commercialRatio = 0.86;
          }
          // Restrain height right outside historic 2nd Ring perimeter (respecting Old City skyline)
          const r2 = RING_MAP.ring2;
          const distR2 = Math.min(
            Math.abs(Math.abs(x) - r2.halfWidth),
            Math.abs(z - r2.northZ),
            Math.abs(z - r2.southZ)
          );
          if (distR2 < 52 && distGuomao > 170) {
            maxH = Math.min(maxH, 24);
          }
        } else if (ringOuterIdx === 2) {
          // 3rd – 4th Ring: High-rise residential compounds, Haidian universities, CBD East extensions
          spawnProb = 0.82;
          commercialRatio = 0.42;
          minH = 14;
          maxH = 34;
          if (distGuomao < 280) {
            // CBD East Extension (Dawang / Sihui) — frames China Zun & CCTV cleanly without blocking them
            minH = 22;
            maxH = 50;
            commercialRatio = 0.86;
          } else if (distZGC < 240) {
            // Zhongguancun & Haidian University Campuses
            minH = 15;
            maxH = 44;
            commercialRatio = 0.72;
          } else if (z < -690 && Math.abs(x) < 340) {
            // Yayuncun / Olympic residential towers
            minH = 18;
            maxH = 38;
            commercialRatio = 0.45;
          }
        } else if (ringOuterIdx === 3) {
          // 4th – 5th Ring: Clustered Xiaoqu residential communities, Wangjing, Shangdi, shopping nodes
          // Subtle macro-neighborhood modulation so organic green strips appear between Xiaoqu blocks
          const clusterWave =
            0.55 +
            0.25 * Math.sin(x * 0.0085 + 0.6) * Math.cos(z * 0.0085 - 0.4) +
            0.2 * Math.cos((x + z) * 0.0055);
          spawnProb = 0.56 + clusterWave * 0.34;
          commercialRatio = 0.28;
          minH = 11;
          maxH = 28;
          if (distWangjing < 260) {
            spawnProb = 0.86;
            minH = 20;
            maxH = 48;
            commercialRatio = 0.78;
          } else if (distShangdi < 220) {
            spawnProb = 0.80;
            minH = 12;
            maxH = 30;
            commercialRatio = 0.76;
          } else if (x > 820 && Math.abs(z) < 260) {
            // Chaoyang East / Shuangqiao commercial corridor
            minH = 14;
            maxH = 34;
            commercialRatio = 0.48;
          }
        } else {
          // 5th – 6th Ring: Outer Satellite Towns separated by lush Beijing Greenbelt Corridors!
          const sat = evaluateSatelliteFactor(x, z);
          spawnProb = sat.density;
          commercialRatio = sat.isTech ? 0.55 : 0.22;
          minH = 7.5 * sat.heightScale;
          maxH = 24 * sat.heightScale;
          if (distTongzhou < 260) {
            spawnProb = 0.82;
            minH = 15;
            maxH = 42;
            commercialRatio = 0.76;
          } else if (distYizhuang < 240) {
            spawnProb = 0.80;
            minH = 12;
            maxH = 32;
            commercialRatio = 0.68;
          }
        }

        if (rand() > spawnProb) continue;

        // Determine architectural archetype & proportions
        const isCommercial = rand() < commercialRatio;
        let bucket: number;
        let w: number;
        let d: number;
        let h: number;
        let rotY = 0;

        const heightRand = Math.pow(rand(), 1.35); // Natural urban skyline power-law distribution
        h = minH + heightRand * (maxH - minH);

        if (isCommercial) {
          // Skyscraper / Office / Tech / Ministry tower (buckets 0..3)
          if (distFinStreet < 210 || (ringOuterIdx === 1 && Math.abs(z) < 160 && x < 0)) {
            bucket = 3; // Prestigious Financial Street granite & glass
          } else if (distZGC < 260 || distWangjing < 260 || distShangdi < 230 || distYizhuang < 240) {
            bucket = rand() < 0.6 ? 2 : 0; // Deep obsidian-cyan / cerulean tech skyscrapers
          } else if (distGuomao < 280 || distTongzhou < 250) {
            bucket = rand() < 0.45 ? 1 : rand() < 0.75 ? 0 : 2; // Champagne-gold & cerulean CBD towers
          } else {
            bucket = Math.floor(rand() * 4);
          }

          const footBase = 5.4 + rand() * 4.2;
          w = footBase * (0.85 + rand() * 0.32);
          d = footBase * (0.85 + rand() * 0.32);
          // Occasional bold 45-deg rotated landmark accent tower
          rotY = rand() < 0.88 ? (rand() < 0.5 ? 0 : Math.PI * 0.5) : Math.PI * 0.25;
        } else {
          // Beijing Residential High-Rise Slab (板楼) or Point Tower (塔楼) (buckets 4..7)
          bucket = 4 + Math.floor(rand() * 4);
          const isSlab = bucket === 4 || bucket === 5;
          if (isSlab) {
            // Iconic south-facing Beijing 板楼 (wide along E-W X axis to maximize winter sunlight!)
            w = 7.6 + rand() * 4.2;
            d = 4.0 + rand() * 1.9;
            rotY = rand() < 0.85 ? 0 : Math.PI * 0.5;
          } else {
            // Residential point tower (塔楼)
            const s = 5.6 + rand() * 3.2;
            w = s;
            d = s * (0.88 + rand() * 0.22);
            rotY = rand() < 0.5 ? 0 : Math.PI * 0.5;
          }
        }

        const halfW = (rotY === Math.PI * 0.5 ? d : w) * 0.5;
        const halfD = (rotY === Math.PI * 0.5 ? w : d) * 0.5;
        if (!canPlaceFootprint(x, z, halfW, halfD)) continue;

        const baseY = getTerrainHeight(x, z) - 0.55; // Slight foundation sink -> zero floating!
        const hasPenthouse = h > 16 && rand() < 0.58;
        // Restrict red aviation warning beacons strictly to tall towers (height > 48)
        const hasBeacon = h > 48 && isCommercial;
        const pentH = hasPenthouse ? 1.5 + rand() * 2.1 : 0;

        buckets[bucket].push({
          x,
          y: baseY,
          z,
          w,
          h: h + 0.55,
          d,
          rotY,
          bucket,
          tint: rand(),
          hasPenthouse,
          hasBeacon,
        });

        if (hasPenthouse) {
          penthouses.push({
            x,
            y: baseY + h + 0.55,
            z,
            w: w * (0.28 + rand() * 0.22),
            h: pentH,
            d: d * (0.28 + rand() * 0.22),
            rotY,
          });
        }

        if (hasBeacon) {
          const beaconY = baseY + h + 0.55 + (hasPenthouse ? pentH + 0.55 : 0.65);
          if ((beaconsA.length + beaconsB.length) % 2 === 0) {
            beaconsA.push([x, beaconY, z]);
          } else {
            beaconsB.push([x, beaconY, z]);
          }
        }
      }
    }
  };

  // Sample Rings 2->3, 3->4, 4->5, 5->6 -> yields 13,500+ varied buildings across Beijing!
  sampleZone(1, 12.6); // 2nd–3rd Ring
  sampleZone(2, 14.2); // 3rd–4th Ring
  sampleZone(3, 16.4); // 4th–5th Ring
  sampleZone(4, 17.8); // 5th–6th Ring (Satellite towns + greenbelt corridors)

  // -------------------------------------------------------------------------
  // Build Shared Roof Material & 8 Distinct PBR Facade Materials
  // -------------------------------------------------------------------------
  const roofMat = new THREE.MeshStandardMaterial({
    color: 0x9aa2ad,
    roughness: 0.9,
    metalness: 0.04,
  });
  const baseRoofColor = new THREE.Color(0x9aa2ad);
  const snowRoofColor = new THREE.Color(0xedf4fc);

  const penthouseMat = new THREE.MeshStandardMaterial({
    color: 0x878f9c,
    roughness: 0.86,
    metalness: 0.08,
  });
  const basePenthouseColor = new THREE.Color(0x878f9c);
  const snowPenthouseColor = new THREE.Color(0xe1ebf8);

  const facadeMaterials: THREE.MeshStandardMaterial[] = [];
  const isSkyscraperMat: boolean[] = [];

  // 4 Skyscraper curtain-wall PBR materials (low metalness so sunlit glass reads crisp without IBL envMap!)
  const skyBaseTints = [0xe2eefc, 0xf6ebd8, 0xd8e8f6, 0xf2ece2];
  const skyEmissiveTints = [0xd4ecff, 0xffe0aa, 0xc4eeff, 0xffe6c4];
  for (let v = 0; v < 4; v++) {
    const tex = createSkyscraperTextures(v);
    const mat = new THREE.MeshStandardMaterial({
      color: skyBaseTints[v],
      map: tex.map,
      bumpMap: tex.bumpMap,
      bumpScale: 0.12,
      roughnessMap: tex.roughnessMap,
      roughness: v === 3 ? 0.58 : 0.44,
      metalness: v === 3 ? 0.12 : 0.18,
      emissive: new THREE.Color(skyEmissiveTints[v]),
      emissiveMap: tex.emissiveMap,
      emissiveIntensity: 0.0,
    });
    facadeMaterials.push(mat);
    isSkyscraperMat.push(true);
  }

  // 4 Beijing Residential high-rise PBR materials (buckets 4..7)
  const resBaseTints = [0xf7f1e8, 0xf2f5fa, 0xf4e2d6, 0xebedf2];
  const resEmissiveTints = [0xffd896, 0xffe4b5, 0xffcf88, 0xffdfaa];
  for (let v = 0; v < 4; v++) {
    const tex = createResidentialTextures(v);
    const mat = new THREE.MeshStandardMaterial({
      color: resBaseTints[v],
      map: tex.map,
      bumpMap: tex.bumpMap,
      bumpScale: 0.14,
      roughnessMap: tex.roughnessMap,
      roughness: 0.84,
      metalness: 0.05,
      emissive: new THREE.Color(resEmissiveTints[v]),
      emissiveMap: tex.emissiveMap,
      emissiveIntensity: 0.0,
    });
    facadeMaterials.push(mat);
    isSkyscraperMat.push(false);
  }

  // Geometries assigned cleanly per architectural bucket
  const bucketGeometries: THREE.BufferGeometry[] = [
    buildSteppedTowerGeometry(),          // 0: CBD cerulean glass stepped tower
    buildChamferedTowerGeometry(),        // 1: Champagne-gold chamfered luxury tower
    buildSteppedTowerGeometry(),          // 2: Tech obsidian-cyan stepped tower
    buildPodiumTowerGeometry(),           // 3: Financial Street podium + tower
    buildResidentialSlabGeometry(),       // 4: Travertine cream residential slab (板楼)
    buildResidentialSlabGeometry(),       // 5: Off-white slate residential slab (板楼)
    buildResidentialPointTowerGeometry(), // 6: Terracotta residential point tower (塔楼)
    buildResidentialPointTowerGeometry(), // 7: Modern grey-taupe residential tower (塔楼)
  ];

  const dummy = new THREE.Object3D();
  const colorTmp = new THREE.Color();

  for (let b = 0; b < 8; b++) {
    const list = buckets[b];
    if (list.length === 0) continue;

    // Multi-material InstancedMesh: [facadeMat, roofMat] -> zero windows on rooftops!
    const mesh = new THREE.InstancedMesh(
      bucketGeometries[b],
      [facadeMaterials[b], roofMat],
      list.length
    );
    mesh.name = `urban-blocks-bucket-${b}`;
    mesh.frustumCulled = false;
    mesh.castShadow = true;
    mesh.receiveShadow = true;

    for (let i = 0; i < list.length; i++) {
      const item = list[i];
      dummy.position.set(item.x, item.y, item.z);
      dummy.rotation.set(0, item.rotY, 0);
      dummy.scale.set(item.w, item.h, item.d);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);

      // Sunlit architectural materiality brightness & warm/cool shift per building
      const lum = 0.92 + item.tint * 0.18;
      const warmShift = (item.tint - 0.5) * 0.05;
      colorTmp.setRGB(lum + warmShift, lum, lum - warmShift * 0.6);
      mesh.setColorAt(i, colorTmp);
    }

    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    group.add(mesh);
  }

  // -------------------------------------------------------------------------
  // Rooftop Mechanical Penthouses (机房 / 屋顶构筑)
  // -------------------------------------------------------------------------
  if (penthouses.length > 0) {
    const pentGeom = new THREE.BoxGeometry(1, 1, 1);
    pentGeom.translate(0, 0.5, 0);
    const pentMesh = new THREE.InstancedMesh(pentGeom, penthouseMat, penthouses.length);
    pentMesh.name = 'urban-rooftop-penthouses';
    pentMesh.frustumCulled = false;
    pentMesh.receiveShadow = true;

    for (let i = 0; i < penthouses.length; i++) {
      const p = penthouses[i];
      dummy.position.set(p.x, p.y - 0.1, p.z);
      dummy.rotation.set(0, p.rotY, 0);
      dummy.scale.set(p.w, p.h, p.d);
      dummy.updateMatrix();
      pentMesh.setMatrixAt(i, dummy.matrix);
    }
    pentMesh.instanceMatrix.needsUpdate = true;
    group.add(pentMesh);
  }

  // -------------------------------------------------------------------------
  // Blinking Red Rooftop Aviation Warning Beacons (tall towers > 48m, crisp subtle scale)
  // -------------------------------------------------------------------------
  const beaconGeom = new THREE.SphereGeometry(0.28, 6, 5);
  const beaconMatA = new THREE.MeshBasicMaterial({ color: 0xff2233 });
  const beaconMatB = new THREE.MeshBasicMaterial({ color: 0xff2233 });

  const buildBeaconMesh = (pts: Array<[number, number, number]>, mat: THREE.MeshBasicMaterial, name: string) => {
    if (pts.length === 0) return null;
    const m = new THREE.InstancedMesh(beaconGeom, mat, pts.length);
    m.name = name;
    m.frustumCulled = false;
    for (let i = 0; i < pts.length; i++) {
      dummy.position.set(pts[i][0], pts[i][1], pts[i][2]);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
    group.add(m);
    return m;
  };

  const beaconMeshA = buildBeaconMesh(beaconsA, beaconMatA, 'aviation-beacons-a');
  const beaconMeshB = buildBeaconMesh(beaconsB, beaconMatB, 'aviation-beacons-b');

  // -------------------------------------------------------------------------
  // Module Lifecycle: update / setSnow / setSubwayXray / dispose
  // -------------------------------------------------------------------------
  const update = (state: UpdateState): void => {
    const nf = state.nightFactor;
    // Balanced night glow so procedural skyline shimmers cleanly while CBD hero landmarks dominate!
    const skyGlow = nf > 0.05 ? Math.pow(nf, 1.25) * 0.62 : 0.0;
    const resGlow = nf > 0.06 ? Math.pow(nf, 1.3) * 0.52 : 0.0;

    for (let i = 0; i < facadeMaterials.length; i++) {
      facadeMaterials[i].emissiveIntensity = isSkyscraperMat[i] ? skyGlow : resGlow;
    }

    // Subtle staggered red aviation warning beacons blinking ONLY on tall Beijing towers!
    const beaconsVisible = nf > 0.22;
    if (beaconMeshA) beaconMeshA.visible = beaconsVisible;
    if (beaconMeshB) beaconMeshB.visible = beaconsVisible;

    if (beaconsVisible) {
      const pulseA = 0.22 + 0.78 * Math.pow(Math.max(0, Math.sin(state.elapsed * 2.8)), 3);
      const pulseB = 0.22 + 0.78 * Math.pow(Math.max(0, Math.sin(state.elapsed * 2.8 + 2.2)), 3);
      beaconMatA.color.setRGB(1.25 * pulseA * nf, 0.1 * pulseA, 0.12 * pulseA);
      beaconMatB.color.setRGB(1.25 * pulseB * nf, 0.1 * pulseB, 0.12 * pulseB);
    }
  };

  const setSnow = (amount: number): void => {
    const a = Math.max(0, Math.min(1, amount));
    roofMat.color.copy(baseRoofColor).lerp(snowRoofColor, a * 0.94);
    roofMat.roughness = 0.88 - a * 0.24;
    penthouseMat.color.copy(basePenthouseColor).lerp(snowPenthouseColor, a * 0.85);
  };

  const setSubwayXray = (on: boolean): void => {
    const opacity = on ? 0.16 : 1.0;
    for (const mat of facadeMaterials) {
      mat.transparent = on;
      mat.opacity = opacity;
      mat.depthWrite = !on;
      mat.needsUpdate = true;
    }
    roofMat.transparent = on;
    roofMat.opacity = opacity;
    roofMat.depthWrite = !on;
    roofMat.needsUpdate = true;

    penthouseMat.transparent = on;
    penthouseMat.opacity = opacity;
    penthouseMat.depthWrite = !on;
    penthouseMat.needsUpdate = true;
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

  return { group, update, setSnow, setSubwayXray, dispose };
}
