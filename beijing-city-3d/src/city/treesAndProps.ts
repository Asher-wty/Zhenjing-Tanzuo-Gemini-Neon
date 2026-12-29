import * as THREE from 'three';
import {
  LANDMARK_MAP,
  RINGS,
  getGreatWallZ,
  getRingPolyline,
  getTerrainHeight,
} from '../core/worldConfig';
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
// Sculpted Low-Poly Botanical Geometries (High Aesthetic Value + 60 FPS!)
// ---------------------------------------------------------------------------

function mergeGeometriesSimple(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let totalVerts = 0;
  let totalIdx = 0;

  const nonIndexedList = geos.map((g) => (g.index ? g.toNonIndexed() : g));
  for (const g of nonIndexedList) {
    totalVerts += g.attributes.position.count;
    totalIdx += g.attributes.position.count;
  }

  const pos = new Float32Array(totalVerts * 3);
  const norm = new Float32Array(totalVerts * 3);
  let offset = 0;

  for (const g of nonIndexedList) {
    g.computeVertexNormals();
    const pAttr = g.attributes.position;
    const nAttr = g.attributes.normal;
    pos.set(pAttr.array as Float32Array, offset * 3);
    norm.set(nAttr.array as Float32Array, offset * 3);
    offset += pAttr.count;
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  merged.computeBoundingSphere();
  // Clean up temporaries
  for (const g of geos) g.dispose();
  for (const g of nonIndexedList) g.dispose();
  void totalIdx;
  return merged;
}

/** 1. Deciduous Scholar Tree / Willow Canopy (multi-lobed organic crown) */
function buildDeciduousCanopyGeometry(): THREE.BufferGeometry {
  const c1 = new THREE.IcosahedronGeometry(1.55, 0);
  c1.scale(1.08, 0.88, 1.05);
  c1.translate(0, 3.15, 0);

  const c2 = new THREE.IcosahedronGeometry(1.15, 0);
  c2.translate(0.75, 2.75, 0.45);

  const c3 = new THREE.IcosahedronGeometry(1.1, 0);
  c3.translate(-0.7, 2.85, -0.4);

  return mergeGeometriesSimple([c1, c2, c3]);
}

/** 2. Imperial Pine & Cypress Canopy (3-tier conical silhouette) */
function buildPineCanopyGeometry(): THREE.BufferGeometry {
  const tier1 = new THREE.ConeGeometry(1.55, 2.4, 6);
  tier1.translate(0, 2.2, 0);

  const tier2 = new THREE.ConeGeometry(1.22, 2.1, 6);
  tier2.translate(0, 3.45, 0);

  const tier3 = new THREE.ConeGeometry(0.82, 1.75, 6);
  tier3.translate(0, 4.65, 0);

  return mergeGeometriesSimple([tier1, tier2, tier3]);
}

/** 3. Beijing Avenue Ginkgo Canopy (graceful tall pyramidal oval crown) */
function buildGinkgoCanopyGeometry(): THREE.BufferGeometry {
  const lower = new THREE.DodecahedronGeometry(1.38, 0);
  lower.scale(0.95, 1.15, 0.95);
  lower.translate(0, 3.05, 0);

  const upper = new THREE.DodecahedronGeometry(1.05, 0);
  upper.scale(0.82, 1.25, 0.82);
  upper.translate(0, 4.35, 0);

  return mergeGeometriesSimple([lower, upper]);
}

/** 4. Broadleaf Mountain Maple / Cherry Blossom Canopy */
function buildMapleBlossomCanopyGeometry(): THREE.BufferGeometry {
  const a = new THREE.IcosahedronGeometry(1.5, 0);
  a.scale(1.18, 0.82, 1.12);
  a.translate(0, 2.85, 0);

  const b = new THREE.IcosahedronGeometry(1.08, 0);
  b.translate(-0.72, 2.48, 0.55);

  return mergeGeometriesSimple([a, b]);
}

/** Shared tapered tree trunk */
function buildTrunkGeometry(): THREE.BufferGeometry {
  const geom = new THREE.CylinderGeometry(0.18, 0.34, 2.4, 5);
  geom.translate(0, 1.1, 0);
  return geom;
}

// ---------------------------------------------------------------------------
// Spatial Safety Guards (Zero trees in water, roads, plazas, airports, or Wall!)
// ---------------------------------------------------------------------------

function isSafeForTree(x: number, z: number, allowMountain = false): boolean {
  // 1. Water & shoreline safety (terrain < 0 inside all lakes, moats & rivers!)
  const h = getTerrainHeight(x, z);
  if (h < -0.04) return false;
  if (!allowMountain && h > 55) return false;
  // Ensure tree doesn't stand right on a submerged bank edge
  if (
    getTerrainHeight(x + 3.5, z) < -0.08 ||
    getTerrainHeight(x - 3.5, z) < -0.08 ||
    getTerrainHeight(x, z + 3.5) < -0.08 ||
    getTerrainHeight(x, z - 3.5) < -0.08
  ) {
    return false;
  }

  // 2. Hard ceremonial plazas & airport aprons
  // Forbidden City interior & moat
  if (Math.abs(x) < 130 && z > -275 && z < -44) return false;
  // Tiananmen Square & Rostrum
  if (Math.abs(x) < 108 && z > -46 && z < 120) return false;
  // Olympic Park central concrete spine (Bird's Nest & Water Cube plaza)
  if (Math.abs(x) < 96 && z > -975 && z < -755) return false;
  // Temple of Heaven entire North–South ceremonial spine & circular marble altars (祈年殿 / 皇乾殿 / 丹陛桥 / 皇穹宇 / 圜丘)
  if (Math.abs(x - 95) < 28 && z > 195 && z < 355) return false;
  if ((x - 95) * (x - 95) + (z - 250) * (z - 250) < 44 * 44) return false; // Hall of Prayer + inner circular courtyard
  if ((x - 95) * (x - 95) + (z - 206) * (z - 206) < 24 * 24) return false; // Hall of Imperial Zenith
  if ((x - 95) * (x - 95) + (z - 292) * (z - 292) < 28 * 28) return false; // Imperial Vault & Echo Wall
  if ((x - 95) * (x - 95) + (z - 326) * (z - 326) < 32 * 32) return false; // Circular Mound Altar (圜丘)
  // Capital Airport T3 runways & aprons
  if ((x - 1340) * (x - 1340) + (z + 1240) * (z + 1240) < 225 * 225) return false;
  // Daxing Airport runways & aprons
  if ((x - 120) * (x - 120) + (z - 1850) * (z - 1850) < 245 * 245) return false;

  // 3. Major road corridors (Chang'an Ave, Central Axis road, Ring Roads, City Arterials)
  if (Math.abs(z) < 13.5 && Math.abs(x) < 1700) return false;
  if (Math.abs(x) < 14 && ((z > -748 && z < -480) || (z > 170 && z < 1630) || (z > -1785 && z < -1270))) {
    return false;
  }
  if (isNearCityRoad(x, z, 4.5)) return false;

  // Quick Ring Road centerline check
  for (let i = 0; i < RINGS.length; i++) {
    const r = RINGS[i];
    const hw = r.halfWidth;
    const pad = r.width * 0.5 + 3.5;
    if (z >= r.northZ - pad && z <= r.southZ + pad && Math.abs(Math.abs(x) - hw) < pad) return false;
    if (Math.abs(x) <= hw + pad && (Math.abs(z - r.northZ) < pad || Math.abs(z - r.southZ) < pad)) return false;
  }

  // 4. Keep clear of Great Wall main ridge stone masonry & Juyongguan Pass gate
  if (z < -1900 && Math.abs(x) < 1880) {
    const gwZ = getGreatWallZ(x);
    if (Math.abs(z - gwZ) < 19) return false;
    // Juyongguan spur corridor
    if (x > -920 && x < -480) {
      const t = (x - -490) / (-910 - -490);
      if (t >= 0 && t <= 1) {
        const spurZ = gwZ + 175 * Math.sin(t * Math.PI) * Math.sin(t * Math.PI);
        if (Math.abs(z - spurZ) < 18) return false;
      }
    }
    // Badaling / Mutianyu / Juyongguan hero watchtower footprints
    if ((x + 320) * (x + 320) + (z - gwZ) * (z - gwZ) < 34 * 34) return false;
    if ((x - 760) * (x - 760) + (z - gwZ) * (z - gwZ) < 34 * 34) return false;
    if ((x + 680) * (x + 680) + (z + 2080) * (z + 2080) < 42 * 42) return false;
  }

  return true;
}

/** Check distance to core built landmarks (avoiding putting trees right through skyscrapers/pavilions) */
function isInsideBuildingLandmarkCore(x: number, z: number): boolean {
  const coreIds = [
    'china-zun', 'cctv-hq', 'guomao-cbd', 'galaxy-soho', 'wangjing-soho',
    'birds-nest', 'water-cube', 'olympic-tower', 'cctv-tower', 'financial-street',
    'zhongguancun', 'shougang', 'tongzhou', 'beijing-south', 'beijing-west',
    'ncpa', 'drum-bell', 'qianmen', 'yongdingmen',
  ];
  for (let i = 0; i < coreIds.length; i++) {
    const lm = LANDMARK_MAP[coreIds[i]];
    if (!lm) continue;
    const dx = x - lm.position[0];
    const dz = z - lm.position[2];
    const r = lm.radius * 0.78;
    if (dx * dx + dz * dz < r * r) return true;
  }
  return false;
}

// ---------------------------------------------------------------------------
// Tree Instance Metadata & Seasonal Color Engine
// ---------------------------------------------------------------------------

interface TreeRecord {
  x: number;
  y: number;
  z: number;
  scale: number;
  rotY: number;
  seed: number;
  /** For mapleBlossom bucket: 1 = Yuyuantan/Park cherry/peach blossom, 0 = Mountain maple/cotinus */
  subKind: number;
}

interface ColorRGB {
  r: number;
  g: number;
  b: number;
}

function hexToRGB(hex: number): ColorRGB {
  return {
    r: ((hex >> 16) & 255) / 255,
    g: ((hex >> 8) & 255) / 255,
    b: (hex & 255) / 255,
  };
}

function writeSeasonalColors(
  mesh: THREE.InstancedMesh,
  records: TreeRecord[],
  kind: 'deciduous' | 'pine' | 'ginkgo' | 'mapleBlossom',
  season: Season,
  snowAmount: number
): void {
  const count = records.length;
  if (count === 0) return;

  if (!mesh.instanceColor) {
    const dummyColor = new THREE.Color(0xffffff);
    for (let i = 0; i < count; i++) mesh.setColorAt(i, dummyColor);
  }
  const attr = mesh.instanceColor!;
  const arr = attr.array as Float32Array;

  // Palettes tuned for rich photographic realism under ACESFilmicToneMapping
  const snowR = 0.90;
  const snowG = 0.94;
  const snowB = 0.99;

  // Precompute palette stops per kind & season
  let palA: ColorRGB;
  let palB: ColorRGB;
  let palC: ColorRGB;
  let snowMixScale = 0.76;

  if (kind === 'pine') {
    snowMixScale = 0.62;
    if (season === 'spring') {
      palA = hexToRGB(0x285936); palB = hexToRGB(0x366e42); palC = hexToRGB(0x1f472b);
    } else if (season === 'summer') {
      palA = hexToRGB(0x1d4a2b); palB = hexToRGB(0x295e37); palC = hexToRGB(0x163b22);
    } else if (season === 'autumn') {
      palA = hexToRGB(0x214a2e); palB = hexToRGB(0x2e5c38); palC = hexToRGB(0x1a3b25);
    } else {
      palA = hexToRGB(0x2a453c); palB = hexToRGB(0x3f5e56); palC = hexToRGB(0x526b68);
    }
  } else if (kind === 'ginkgo') {
    snowMixScale = 0.80;
    if (season === 'spring') {
      palA = hexToRGB(0x7ac253); palB = hexToRGB(0x95d468); palC = hexToRGB(0x63ad44);
    } else if (season === 'summer') {
      palA = hexToRGB(0x3e873c); palB = hexToRGB(0x4fa148); palC = hexToRGB(0x317331);
    } else if (season === 'autumn') {
      // ICONIC BEIJING GOLDEN GINKGO AVENUES!
      palA = hexToRGB(0xf2b718); palB = hexToRGB(0xffd233); palC = hexToRGB(0xe09512);
    } else {
      palA = hexToRGB(0x8c877c); palB = hexToRGB(0xa6a198); palC = hexToRGB(0x757068);
    }
  } else if (kind === 'deciduous') {
    snowMixScale = 0.78;
    if (season === 'spring') {
      palA = hexToRGB(0x5fb04c); palB = hexToRGB(0x84c965); palC = hexToRGB(0x4b9940);
    } else if (season === 'summer') {
      palA = hexToRGB(0x2e6e32); palB = hexToRGB(0x428742); palC = hexToRGB(0x255c2a);
    } else if (season === 'autumn') {
      palA = hexToRGB(0xc49a2b); palB = hexToRGB(0xa37e26); palC = hexToRGB(0x738232);
    } else {
      palA = hexToRGB(0x6e7370); palB = hexToRGB(0x888d8b); palC = hexToRGB(0x5b615f);
    }
  } else {
    // mapleBlossom (subKind 1 = Spring cherry/peach blossoms in Yuyuantan & Parks; 0 = Fragrant Hills & Yanshan Autumn Crimson Maples!)
    snowMixScale = 0.80;
    if (season === 'spring') {
      palA = hexToRGB(0x6eb856); palB = hexToRGB(0x90d16b); palC = hexToRGB(0x5aa649);
    } else if (season === 'summer') {
      palA = hexToRGB(0x2f6b31); palB = hexToRGB(0x3f823e); palC = hexToRGB(0x255728);
    } else if (season === 'autumn') {
      // FIERY FRAGRANT HILLS & BADALING AUTUMN CRIMSON MAPLES!
      palA = hexToRGB(0xc92a1d); palB = hexToRGB(0xe85a1c); palC = hexToRGB(0xf09c1f);
    } else {
      palA = hexToRGB(0x756c69); palB = hexToRGB(0x948c89); palC = hexToRGB(0x615a58);
    }
  }

  // Cherry/Peach blossom override colors for Spring Yuyuantan & Imperial Gardens!
  const blossomA = hexToRGB(0xffb5c8);
  const blossomB = hexToRGB(0xffdbe6);
  const blossomC = hexToRGB(0xf28ba8);

  const winterFrostBoost = season === 'winter' ? 0.24 : 0;
  const effSnow = Math.min(1, snowAmount + winterFrostBoost * (1 - snowAmount));

  for (let i = 0; i < count; i++) {
    const rec = records[i];
    const s = rec.seed;

    let a = palA;
    let b = palB;
    let c = palC;

    if (kind === 'mapleBlossom' && season === 'spring' && rec.subKind === 1) {
      a = blossomA;
      b = blossomB;
      c = blossomC;
    }

    let r: number;
    let g: number;
    let bl: number;
    if (s < 0.5) {
      const t = s * 2;
      r = a.r + (b.r - a.r) * t;
      g = a.g + (b.g - a.g) * t;
      bl = a.b + (b.b - a.b) * t;
    } else {
      const t = (s - 0.5) * 2;
      r = b.r + (c.r - b.r) * t;
      g = b.g + (c.g - b.g) * t;
      bl = b.b + (c.b - b.b) * t;
    }

    if (effSnow > 0.01) {
      const mix = effSnow * snowMixScale * (0.75 + 0.25 * s);
      r = r + (snowR - r) * mix;
      g = g + (snowG - g) * mix;
      bl = bl + (snowB - bl) * mix;
    }

    const idx = i * 3;
    arr[idx] = r;
    arr[idx + 1] = g;
    arr[idx + 2] = bl;
  }

  attr.needsUpdate = true;
}

// ---------------------------------------------------------------------------
// Main Builder: buildTreesAndProps() — 25,000+ Seasonal Urban Forest & Avenues
// ---------------------------------------------------------------------------

export function buildTreesAndProps(): CityModuleHandle {
  const group = new THREE.Group();
  group.name = 'beijing-trees-and-greenery';

  const rand = mulberry32(19890405);

  const deciduous: TreeRecord[] = [];
  const pines: TreeRecord[] = [];
  const ginkgos: TreeRecord[] = [];
  const mapleBlossoms: TreeRecord[] = [];

  const pushTree = (
    list: TreeRecord[],
    x: number,
    z: number,
    scaleMin: number,
    scaleMax: number,
    allowMountain = false,
    subKind = 0
  ): boolean => {
    if (!isSafeForTree(x, z, allowMountain)) return false;
    const y = getTerrainHeight(x, z) - 0.22;
    list.push({
      x,
      y,
      z,
      scale: scaleMin + rand() * (scaleMax - scaleMin),
      rotY: rand() * Math.PI * 2,
      seed: rand(),
      subKind,
    });
    return true;
  };

  // =========================================================================
  // 1. ICONIC BEIJING GOLDEN GINKGO AVENUES (长安街, 钓鱼台, 三里屯, 奥林匹克中轴, 环二环绿道)
  // =========================================================================
  // Chang'an Avenue Outer Ginkgo Boulevards
  for (let x = -1520; x <= 1520; x += 13) {
    if (Math.abs(x) < 118) continue; // Keep Tiananmen Square & Rostrum clean
    pushTree(ginkgos, x + (rand() - 0.5) * 1.5, -16.2, 1.05, 1.45);
    pushTree(ginkgos, x + (rand() - 0.5) * 1.5, 16.2, 1.05, 1.45);
  }

  // Diaoyutai Iconic Golden Ginkgo Avenue (钓鱼台银杏大道, east/north of Yuyuantan)
  for (let i = 0; i < 160; i++) {
    const gx = -418 + (rand() - 0.5) * 44;
    const gz = -148 + rand() * 110;
    pushTree(ginkgos, gx, gz, 1.0, 1.55);
  }

  // Sanlitun Embassy District Ginkgo Lanes (三里屯使馆区)
  for (let i = 0; i < 240; i++) {
    const gx = 370 + rand() * 140;
    const gz = -310 + rand() * 195;
    if (!isInsideBuildingLandmarkCore(gx, gz)) {
      pushTree(ginkgos, gx, gz, 0.95, 1.45);
    }
  }

  // Olympic Central Axis & Forest Park Ginkgo Promenades
  for (let z = -1020; z <= -745; z += 11) {
    pushTree(ginkgos, -112 + (rand() - 0.5) * 4, z, 1.0, 1.45);
    pushTree(ginkgos, 112 + (rand() - 0.5) * 4, z, 1.0, 1.45);
    pushTree(ginkgos, -130 + (rand() - 0.5) * 6, z, 0.95, 1.35);
    pushTree(ginkgos, 130 + (rand() - 0.5) * 6, z, 0.95, 1.35);
  }

  // Ring 2 & Ring 3 Parkway Ginkgo & Scholar Tree Greenways
  for (const rIdx of [0, 1]) {
    const ring = RINGS[rIdx];
    const poly = getRingPolyline(ring, 240);
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      let tx = b[0] - a[0];
      let tz = b[1] - a[1];
      const len = Math.hypot(tx, tz) || 1;
      tx /= len;
      tz /= len;
      const nx = -tz;
      const nz = tx;
      const off = ring.width * 0.5 + 6.5;
      if (i % 2 === 0) {
        pushTree(ginkgos, a[0] + nx * off, a[1] + nz * off, 0.95, 1.35);
        pushTree(ginkgos, a[0] - nx * off, a[1] - nz * off, 0.95, 1.35);
      } else {
        pushTree(deciduous, a[0] + nx * (off + 2.5), a[1] + nz * (off + 2.5), 0.95, 1.35);
        pushTree(deciduous, a[0] - nx * (off + 2.5), a[1] - nz * (off + 2.5), 0.95, 1.35);
      }
    }
  }

  // =========================================================================
  // 2. IMPERIAL GARDENS & HISTORIC CYPRESS / CHERRY BLOSSOM GROVES
  // =========================================================================
  // Temple of Heaven Ancient Cypress Forest (天坛古柏林 — surrounding altars cleanly outside spine & marble tiers)
  for (let i = 0; i < 880; i++) {
    const ang = rand() * Math.PI * 2;
    const rad = 45 + Math.sqrt(rand()) * 72;
    const tx = 95 + Math.cos(ang) * rad;
    const tz = 262 + Math.sin(ang) * rad;
    pushTree(pines, tx, tz, 0.95, 1.55);
  }

  // Jingshan Hill Imperial Cypress & Pine Slopes (景山, peak at (0, -315))
  for (let i = 0; i < 420; i++) {
    const ang = rand() * Math.PI * 2;
    const rad = 16 + Math.sqrt(rand()) * 48;
    const tx = Math.cos(ang) * rad * 1.15;
    const tz = -315 + Math.sin(ang) * rad * 0.78;
    if (Math.abs(tx) < 8 && tz > -315) continue; // Keep south ceremonial steps clear
    pushTree(rand() < 0.72 ? pines : mapleBlossoms, tx, tz, 0.85, 1.35, false, 1);
  }

  // Beihai Qionghua Island & Lake Shores + Shichahai Willows
  for (let i = 0; i < 520; i++) {
    const ang = rand() * Math.PI * 2;
    const rad = 16 + rand() * 88;
    const tx = -185 + Math.cos(ang) * rad;
    const tz = -310 + Math.sin(ang) * rad;
    pushTree(rand() < 0.55 ? pines : rand() < 0.75 ? deciduous : mapleBlossoms, tx, tz, 0.85, 1.35, false, 1);
  }
  for (let i = 0; i < 280; i++) {
    const tx = -260 + rand() * 210;
    const tz = -458 + rand() * 105;
    pushTree(deciduous, tx, tz, 0.85, 1.25);
  }

  // Yuyuantan Iconic Cherry Blossom Park (玉渊潭樱花林 — breathtaking pink blooms in Spring!)
  for (let i = 0; i < 650; i++) {
    const tx = -548 + rand() * 162;
    const tz = -152 + rand() * 126;
    if (isInsideBuildingLandmarkCore(tx, tz)) continue;
    pushTree(rand() < 0.72 ? mapleBlossoms : deciduous, tx, tz, 0.9, 1.4, false, 1);
  }

  // Summer Palace Longevity Hill & Kunming Lake West Dike (颐和园万寿山与西堤)
  for (let i = 0; i < 1450; i++) {
    const tx = -1145 + rand() * 355;
    const tz = -1145 + rand() * 380;
    // Keep Foxiangge Tower summit (-960, -1045) clear
    if ((tx + 960) * (tx + 960) + (tz + 1045) * (tz + 1045) < 26 * 26) continue;
    const r = rand();
    if (r < 0.45) pushTree(pines, tx, tz, 1.0, 1.65, true);
    else if (r < 0.78) pushTree(deciduous, tx, tz, 1.0, 1.55, true);
    else pushTree(mapleBlossoms, tx, tz, 0.95, 1.45, true, 1);
  }

  // Olympic Forest Park (奥林匹克森林公园 — Yangshan Hill + Dragon Lake lush groves)
  for (let i = 0; i < 1600; i++) {
    const tx = -215 + rand() * 430;
    const tz = -1290 + rand() * 290;
    const r = rand();
    if (r < 0.40) pushTree(deciduous, tx, tz, 1.05, 1.65);
    else if (r < 0.65) pushTree(pines, tx, tz, 1.0, 1.55);
    else if (r < 0.84) pushTree(ginkgos, tx, tz, 1.0, 1.5);
    else pushTree(mapleBlossoms, tx, tz, 1.0, 1.55, false, 0);
  }

  // Chaoyang Park Lush Urban Forest (朝阳公园)
  for (let i = 0; i < 820; i++) {
    const ang = rand() * Math.PI * 2;
    const rad = Math.sqrt(rand()) * 135;
    const tx = 665 + Math.cos(ang) * rad;
    const tz = -365 + Math.sin(ang) * rad;
    const r = rand();
    if (r < 0.55) pushTree(deciduous, tx, tz, 1.0, 1.55);
    else if (r < 0.78) pushTree(ginkgos, tx, tz, 1.0, 1.45);
    else pushTree(mapleBlossoms, tx, tz, 0.95, 1.4, false, 1);
  }

  // =========================================================================
  // 3. FRAGRANT HILLS & WESTERN HILLS (香山红叶 + 西山林海) — ~6,500 Mountain Trees!
  // =========================================================================
  for (let i = 0; i < 7800; i++) {
    const tx = -2050 + rand() * 880;
    const tz = -1680 + rand() * 1920;
    const h = getTerrainHeight(tx, tz);
    if (h < 12 || h > 265) continue;

    // Concentrated blazing red smoke-trees & maples around Fragrant Hills (-1420, -880)!
    const distFragrant = Math.hypot(tx + 1420, tz + 880);
    const mapleProb = distFragrant < 440 ? 0.76 : 0.48;

    const r = rand();
    if (r < mapleProb) {
      pushTree(mapleBlossoms, tx, tz, 1.45, 2.55, true, 0);
    } else if (r < mapleProb + 0.36) {
      pushTree(pines, tx, tz, 1.55, 2.75, true);
    } else {
      pushTree(deciduous, tx, tz, 1.4, 2.35, true);
    }
  }

  // =========================================================================
  // 4. YANSHAN MOUNTAINS & GREAT WALL FOOTHILLS (燕山长城林海 — Autumn Crimson & Pines!)
  // =========================================================================
  for (let i = 0; i < 8600; i++) {
    const tx = -1950 + rand() * 3900;
    const gwZ = getGreatWallZ(tx);
    // Dense scenic forest carpeting south & north mountain flanks along the entire Great Wall!
    const tz = gwZ + (rand() - 0.42) * 760;
    if (tz > -1810 || tz < -2780) continue;
    const h = getTerrainHeight(tx, tz);
    if (h < 14 || h > 315) continue;

    const r = rand();
    if (r < 0.48) {
      pushTree(pines, tx, tz, 1.55, 2.85, true);
    } else if (r < 0.88) {
      // Iconic Badaling & Mutianyu fiery crimson autumn mountain foliage!
      pushTree(mapleBlossoms, tx, tz, 1.45, 2.65, true, 0);
    } else {
      pushTree(deciduous, tx, tz, 1.4, 2.4, true);
    }
  }

  // =========================================================================
  // 5. METROPOLITAN GREENBELTS, RIVERWAYS & URBAN STREET TREES (Rings 2–6)
  // =========================================================================
  // Yongding River & Tongzhou Grand Canal Riparian Greenways
  for (let i = 0; i < 1500; i++) {
    const isEast = i % 2 === 0;
    const tx = isEast ? 1480 + rand() * 210 : -1410 + rand() * 195;
    const tz = isEast ? -560 + rand() * 1320 : -520 + rand() * 1880;
    if (isInsideBuildingLandmarkCore(tx, tz)) continue;
    const r = rand();
    if (r < 0.62) pushTree(deciduous, tx, tz, 1.05, 1.65);
    else if (r < 0.85) pushTree(ginkgos, tx, tz, 1.0, 1.5);
    else pushTree(pines, tx, tz, 1.0, 1.6);
  }

  // Rings 3–6 Second Greenbelt Corridors (二道绿隔) & Xiaoqu Pocket Parks
  for (let i = 0; i < 11500; i++) {
    const tx = -1680 + rand() * 3360;
    const tz = -1760 + rand() * 3360;
    if (Math.abs(tx) < 320 && tz > -500 && tz < 400) continue; // Ring 2 handled by hutongs + parks
    if (isInsideBuildingLandmarkCore(tx, tz)) continue;

    // Higher concentration in the 4th-6th ring greenbelt corridors and outer parks!
    const radialDist = Math.hypot(tx, tz);
    const keepProb = radialDist > 1100 ? 0.85 : radialDist > 760 ? 0.58 : 0.34;
    if (rand() > keepProb) continue;

    const r = rand();
    if (r < 0.56) {
      pushTree(deciduous, tx, tz, 1.05, 1.75);
    } else if (r < 0.74) {
      pushTree(ginkgos, tx, tz, 1.0, 1.55);
    } else if (r < 0.90) {
      pushTree(pines, tx, tz, 1.05, 1.7);
    } else {
      pushTree(mapleBlossoms, tx, tz, 1.0, 1.55, false, radialDist < 950 ? 1 : 0);
    }
  }

  // =========================================================================
  // 6. Build Ultra-Fast InstancedMeshes (Only 5 Draw Calls for ~28,000+ Trees!)
  // =========================================================================
  const totalTrunks = deciduous.length + pines.length + ginkgos.length + mapleBlossoms.length;

  const trunkMat = new THREE.MeshStandardMaterial({
    color: 0x574537,
    roughness: 0.94,
    metalness: 0.02,
  });

  const makeCanopyMat = () =>
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.86,
      metalness: 0.02,
      flatShading: true,
    });

  const deciduousMat = makeCanopyMat();
  const pineMat = makeCanopyMat();
  const ginkgoMat = makeCanopyMat();
  const mapleMat = makeCanopyMat();

  const trunkMesh = new THREE.InstancedMesh(buildTrunkGeometry(), trunkMat, Math.max(1, totalTrunks));
  const deciduousMesh = new THREE.InstancedMesh(
    buildDeciduousCanopyGeometry(),
    deciduousMat,
    Math.max(1, deciduous.length)
  );
  const pineMesh = new THREE.InstancedMesh(
    buildPineCanopyGeometry(),
    pineMat,
    Math.max(1, pines.length)
  );
  const ginkgoMesh = new THREE.InstancedMesh(
    buildGinkgoCanopyGeometry(),
    ginkgoMat,
    Math.max(1, ginkgos.length)
  );
  const mapleMesh = new THREE.InstancedMesh(
    buildMapleBlossomCanopyGeometry(),
    mapleMat,
    Math.max(1, mapleBlossoms.length)
  );

  for (const m of [trunkMesh, deciduousMesh, pineMesh, ginkgoMesh, mapleMesh]) {
    m.frustumCulled = false;
    m.receiveShadow = true;
    m.castShadow = false; // Huge 60 FPS shadow-pass optimization across 28,000+ trees!
  }

  const dummy = new THREE.Object3D();
  let trunkIdx = 0;

  const populateMesh = (mesh: THREE.InstancedMesh, list: TreeRecord[]): void => {
    for (let i = 0; i < list.length; i++) {
      const r = list[i];
      dummy.position.set(r.x, r.y, r.z);
      dummy.rotation.set(0, r.rotY, 0);
      dummy.scale.set(r.scale, r.scale * (0.9 + r.seed * 0.25), r.scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      trunkMesh.setMatrixAt(trunkIdx++, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  };

  populateMesh(deciduousMesh, deciduous);
  populateMesh(pineMesh, pines);
  populateMesh(ginkgoMesh, ginkgos);
  populateMesh(mapleMesh, mapleBlossoms);
  trunkMesh.instanceMatrix.needsUpdate = true;

  group.add(trunkMesh, deciduousMesh, pineMesh, ginkgoMesh, mapleMesh);

  // =========================================================================
  // 7. Dynamic 4-Season Foliage & Snow Accumulation
  // =========================================================================
  let currentSeason: Season = 'summer';
  let currentSnow = 0;

  const refreshPalette = (): void => {
    writeSeasonalColors(deciduousMesh, deciduous, 'deciduous', currentSeason, currentSnow);
    writeSeasonalColors(pineMesh, pines, 'pine', currentSeason, currentSnow);
    writeSeasonalColors(ginkgoMesh, ginkgos, 'ginkgo', currentSeason, currentSnow);
    writeSeasonalColors(mapleMesh, mapleBlossoms, 'mapleBlossom', currentSeason, currentSnow);
  };
  refreshPalette();

  const update = (state: UpdateState): void => {
    group.visible = state.layers.trees;
  };

  const setSeason = (season: Season): void => {
    if (season === currentSeason) return;
    currentSeason = season;
    refreshPalette();
  };

  const setSnow = (amount: number): void => {
    const clamped = Math.max(0, Math.min(1, amount));
    if (Math.abs(clamped - currentSnow) < 0.035 && clamped !== 0 && clamped !== 1) return;
    currentSnow = clamped;
    refreshPalette();
  };

  const setSubwayXray = (on: boolean): void => {
    for (const mat of [trunkMat, deciduousMat, pineMat, ginkgoMat, mapleMat]) {
      mat.transparent = on;
      mat.opacity = on ? 0.14 : 1.0;
      mat.depthWrite = !on;
      mat.needsUpdate = true;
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
