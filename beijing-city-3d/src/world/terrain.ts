import * as THREE from 'three';
import type { CityModuleHandle, Season, UpdateState } from '../core/types';
import { WORLD_BOUNDS, getTerrainHeight } from '../core/worldConfig';
import { createPlazaStoneTexture } from '../core/textures';

export interface TerrainHandle extends CityModuleHandle {
  terrainMesh: THREE.Mesh;
}

const GRID_SEGMENTS_X = 384;
const GRID_SEGMENTS_Z = 384;

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Deterministic PRNG (Mulberry32) */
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

/**
 * Builds a C-infinity smooth non-uniform 1D coordinate array via inverse CDF
 * so the single continuous terrain mesh achieves ~4.2u spacing in the Imperial Core
 * (carving Forbidden City moats, Jingshan, and Beihai cleanly) and ~7.5u along
 * the Great Wall ridge while covering the full 8.4km x 8.2km basin seamlessly.
 */
function buildAdaptiveAxis(
  min: number,
  max: number,
  segments: number,
  weightFn: (coord: number) => number
): Float32Array {
  const fineSteps = 4096;
  const cdf = new Float64Array(fineSteps + 1);
  const span = max - min;
  const step = span / fineSteps;

  cdf[0] = 0;
  let prevW = weightFn(min);
  for (let i = 1; i <= fineSteps; i++) {
    const coord = min + i * step;
    const curW = weightFn(coord);
    cdf[i] = cdf[i - 1] + 0.5 * (prevW + curW) * step;
    prevW = curW;
  }

  const total = cdf[fineSteps];
  const out = new Float32Array(segments + 1);
  out[0] = min;
  out[segments] = max;

  let cursor = 0;
  for (let i = 1; i < segments; i++) {
    const target = (total * i) / segments;
    while (cursor < fineSteps - 1 && cdf[cursor + 1] < target) {
      cursor++;
    }
    const c0 = cdf[cursor];
    const c1 = cdf[cursor + 1];
    const frac = c1 > c0 ? (target - c0) / (c1 - c0) : 0;
    out[i] = min + (cursor + frac) * step;
  }
  return out;
}

/** Neutral tileable micro-grain terrain albedo & bump texture (never darkens vertex colors) */
function createTerrainDetailTextures(): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 512;
  const cMap = document.createElement('canvas');
  cMap.width = size;
  cMap.height = size;
  const ctx = cMap.getContext('2d')!;

  const cBump = document.createElement('canvas');
  cBump.width = size;
  cBump.height = size;
  const bCtx = cBump.getContext('2d')!;

  const rand = mulberry32(8848);

  // Neutral near-white base so vertex colors retain true richness
  ctx.fillStyle = '#f2f1ee';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Soft tileable organic mineral / earth mottling (wrapped across tile seams)
  for (let i = 0; i < 950; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 6 + rand() * 28;
    const bright = rand() > 0.48;
    const alpha = 0.025 + rand() * 0.045;
    const tone = bright ? `rgba(255,254,248,${alpha})` : `rgba(110,104,95,${alpha})`;
    const bShade = Math.floor(bright ? 148 + rand() * 45 : 70 + rand() * 48);
    const bCol = `rgba(${bShade},${bShade},${bShade},0.22)`;

    for (let ox = -1; ox <= 1; ox++) {
      for (let oy = -1; oy <= 1; oy++) {
        const px = x + ox * size;
        const py = y + oy * size;
        if (px + r < 0 || px - r > size || py + r < 0 || py - r > size) continue;
        ctx.fillStyle = tone;
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fill();

        bCtx.fillStyle = bCol;
        bCtx.beginPath();
        bCtx.arc(px, py, r * 0.78, 0, Math.PI * 2);
        bCtx.fill();
      }
    }
  }

  // Fine rock & soil grit
  for (let i = 0; i < 6500; i++) {
    const gx = rand() * size;
    const gy = rand() * size;
    const v = 212 + Math.floor(rand() * 44);
    ctx.fillStyle = `rgba(${v},${v},${v - 2},0.34)`;
    ctx.fillRect(gx, gy, 2, 2);

    const bv = 90 + Math.floor(rand() * 82);
    bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bCtx.fillRect(gx, gy, 2, 2);
  }

  const map = new THREE.CanvasTexture(cMap);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 8;
  map.colorSpace = THREE.SRGBColorSpace;
  map.needsUpdate = true;

  const bumpMap = new THREE.CanvasTexture(cBump);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.anisotropy = 8;
  bumpMap.colorSpace = THREE.NoColorSpace;
  bumpMap.needsUpdate = true;

  return { map, bumpMap };
}

/** Crisp concrete tarmac & taxiway grid texture for Capital Airport T3 & Daxing Airport aprons */
function createAirportTarmacTextures(): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 512;
  const cMap = document.createElement('canvas');
  cMap.width = size;
  cMap.height = size;
  const ctx = cMap.getContext('2d')!;

  const cBump = document.createElement('canvas');
  cBump.width = size;
  cBump.height = size;
  const bCtx = cBump.getContext('2d')!;

  const rand = mulberry32(3300);

  ctx.fillStyle = '#474c54';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#868686';
  bCtx.fillRect(0, 0, size, size);

  // Concrete apron expansion slab grid (clean architectural concrete without loud yellow cross-grid)
  const slabs = 8;
  const step = size / slabs;
  for (let r = 0; r < slabs; r++) {
    for (let c = 0; c < slabs; c++) {
      const shade = 76 + Math.floor((rand() - 0.5) * 10);
      ctx.fillStyle = `rgb(${shade},${shade + 3},${shade + 8})`;
      ctx.fillRect(c * step + 1.5, r * step + 1.5, step - 3, step - 3);
      ctx.strokeStyle = 'rgba(28, 32, 38, 0.42)';
      ctx.lineWidth = 1.6;
      ctx.strokeRect(c * step, r * step, step, step);

      bCtx.strokeStyle = '#484848';
      bCtx.lineWidth = 1.8;
      bCtx.strokeRect(c * step, r * step, step, step);
    }
  }

  // Subtle weathered concrete mineral grain
  for (let i = 0; i < 3200; i++) {
    const gx = rand() * size;
    const gy = rand() * size;
    const v = 64 + Math.floor(rand() * 34);
    ctx.fillStyle = `rgba(${v},${v + 2},${v + 5},0.30)`;
    ctx.fillRect(gx, gy, 2, 2);
  }

  // Delicate low-contrast service apron markings
  ctx.strokeStyle = 'rgba(188, 196, 206, 0.22)';
  ctx.lineWidth = 1.6;
  ctx.setLineDash([14, 14]);
  ctx.beginPath();
  ctx.moveTo(size * 0.5, 0);
  ctx.lineTo(size * 0.5, size);
  ctx.moveTo(0, size * 0.5);
  ctx.lineTo(size, size * 0.5);
  ctx.stroke();

  const map = new THREE.CanvasTexture(cMap);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 8;
  map.colorSpace = THREE.SRGBColorSpace;
  map.needsUpdate = true;

  const bumpMap = new THREE.CanvasTexture(cBump);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.anisotropy = 8;
  bumpMap.colorSpace = THREE.NoColorSpace;
  bumpMap.needsUpdate = true;

  return { map, bumpMap };
}

/** Smooth elliptical soft park mask in [0, 1] */
function ellipseMask(
  x: number,
  z: number,
  cx: number,
  cz: number,
  rx: number,
  rz: number
): number {
  const dx = (x - cx) / rx;
  const dz = (z - cz) / rz;
  const d = Math.hypot(dx, dz);
  return 1 - smoothstep(0.62, 1.0, d);
}

/** Multi-frequency organic spatial noise in [0, 1] */
function organicNoise(x: number, z: number): number {
  const n1 = Math.sin(x * 0.0053 + z * 0.0041) * Math.cos(z * 0.0047 - x * 0.0033);
  const n2 = Math.sin(x * 0.0137 - z * 0.0119 + 1.4) * Math.cos(x * 0.0091 + z * 0.0143);
  const n3 = Math.sin(x * 0.031 + z * 0.027 - 2.1);
  return clamp(0.5 + 0.28 * n1 + 0.15 * n2 + 0.07 * n3, 0, 1);
}

function secondaryNoise(x: number, z: number): number {
  const n1 = Math.cos(x * 0.0079 - z * 0.0067 + 0.9) * Math.sin(x * 0.0061 + z * 0.0083);
  const n2 = Math.sin(x * 0.0193 + z * 0.0221 + 2.3);
  return clamp(0.5 + 0.34 * n1 + 0.16 * n2, 0, 1);
}

interface PlazaEntry {
  mesh: THREE.Mesh;
  material: THREE.MeshStandardMaterial;
  baseColor: THREE.Color;
  snowTint: THREE.Color;
  baseRoughness: number;
}

export function buildTerrain(): TerrainHandle {
  const group = new THREE.Group();
  group.name = 'beijing-terrain-group';

  const { minX, maxX, minZ, maxZ } = WORLD_BOUNDS;

  // 1. Build C-infinity smooth adaptive grid axes
  const xs = buildAdaptiveAxis(minX, maxX, GRID_SEGMENTS_X, (x) => {
    const core = 3.35 * Math.exp(-((x * x) / (310 * 310)));
    const metro = 1.05 * Math.exp(-((x * x) / (1700 * 1700)));
    const kunming = 0.82 * Math.exp(-(((x + 960) * (x + 960)) / (240 * 240)));
    const yongding = 0.75 * Math.exp(-(((x + 1340) * (x + 1340)) / (180 * 180)));
    const westRing6 = 0.55 * Math.exp(-(((x + 1680) * (x + 1680)) / (160 * 160)));
    const canal = 0.75 * Math.exp(-(((x - 1580) * (x - 1580)) / (180 * 180)));
    return 0.2 + metro + core + kunming + yongding + westRing6 + canal;
  });

  const zs = buildAdaptiveAxis(minZ, maxZ, GRID_SEGMENTS_Z, (z) => {
    const core = 3.2 * Math.exp(-(((z + 180) * (z + 180)) / (260 * 260)));
    const greatWall = 2.1 * Math.exp(-(((z + 2250) * (z + 2250)) / (260 * 260)));
    const northGardens = 0.95 * Math.exp(-(((z + 980) * (z + 980)) / (260 * 260)));
    const metro = 0.85 * Math.exp(-(((z + 450) * (z + 450)) / (1750 * 1750)));
    return 0.18 + metro + core + greatWall + northGardens;
  });

  const cols = GRID_SEGMENTS_X + 1;
  const rows = GRID_SEGMENTS_Z + 1;
  const vCount = cols * rows;

  const positions = new Float32Array(vCount * 3);
  const uvs = new Float32Array(vCount * 2);
  const colors = new Float32Array(vCount * 3);

  // Per-vertex cached attributes for lightning-fast season & snow updates
  const heights = new Float32Array(vCount);
  const slopes = new Float32Array(vCount);
  const northAspects = new Float32Array(vCount);
  const noiseA = new Float32Array(vCount);
  const noiseB = new Float32Array(vCount);
  const parkMasks = new Float32Array(vCount);
  const sakuraMasks = new Float32Array(vCount);
  const fragrantMasks = new Float32Array(vCount);
  const urbanTiers = new Float32Array(vCount); // 0 = Ring2 core, 0.5 = mid metro, 1 = outer plain
  const snowMasks = new Float32Array(vCount);
  const winterPeakSnow = new Float32Array(vCount);

  let ptr = 0;
  for (let iz = 0; iz < rows; iz++) {
    const z = zs[iz];
    for (let ix = 0; ix < cols; ix++) {
      const x = xs[ix];
      const y = getTerrainHeight(x, z);

      positions[ptr * 3] = x;
      positions[ptr * 3 + 1] = y;
      positions[ptr * 3 + 2] = z;

      // World-space uniform tiling UVs (distortion-free on adaptive grid)
      uvs[ptr * 2] = (x - minX) / 140;
      uvs[ptr * 2 + 1] = (z - minZ) / 140;

      heights[ptr] = y;
      const nA = organicNoise(x, z);
      const nB = secondaryNoise(x, z);
      noiseA[ptr] = nA;
      noiseB[ptr] = nB;

      // Urban radial tier across Beijing's rings
      const radial = Math.max(Math.abs(x) / 1680, Math.abs(z + 80) / 1720);
      urbanTiers[ptr] = clamp(radial, 0, 1.4);

      // Iconic urban & royal parks
      let park = 0;
      park = Math.max(park, ellipseMask(x, z, 0, -315, 74, 48)); // Jingshan
      park = Math.max(park, ellipseMask(x, z, -185, -310, 108, 96)); // Beihai
      park = Math.max(park, ellipseMask(x, z, 95, 250, 108, 98)); // Temple of Heaven
      park = Math.max(park, ellipseMask(x, z, 0, -1165, 205, 165)); // Olympic Forest Park
      park = Math.max(park, ellipseMask(x, z, 665, -365, 128, 118)); // Chaoyang Park
      park = Math.max(park, ellipseMask(x, z, -468, -86, 94, 68)); // Yuyuantan
      park = Math.max(park, ellipseMask(x, z, -960, -1045, 170, 125)); // Summer Palace & Longevity Hill
      park = Math.max(park, ellipseMask(x, z, -1420, -880, 340, 310)); // Fragrant Hills
      // Subtle riverside greenbelts along Yongding River & Grand Canal
      park = Math.max(park, ellipseMask(x, z, -1320, 260, 88, 720) * 0.65);
      park = Math.max(park, ellipseMask(x, z, 1585, 80, 95, 620) * 0.65);
      parkMasks[ptr] = park;

      sakuraMasks[ptr] = ellipseMask(x, z, -468, -86, 86, 60);
      fragrantMasks[ptr] = Math.max(
        ellipseMask(x, z, -1420, -880, 380, 340),
        smoothstep(-1220, -1620, x) * smoothstep(-250, -1200, z) * 0.78
      );

      ptr++;
    }
  }

  // Index buffer (Uint32Array required since 148,225 > 65,535)
  const indices = new Uint32Array(GRID_SEGMENTS_X * GRID_SEGMENTS_Z * 6);
  let idxPtr = 0;
  for (let iz = 0; iz < GRID_SEGMENTS_Z; iz++) {
    const row0 = iz * cols;
    const row1 = (iz + 1) * cols;
    for (let ix = 0; ix < GRID_SEGMENTS_X; ix++) {
      const a = row0 + ix;
      const b = row0 + ix + 1;
      const c = row1 + ix;
      const d = row1 + ix + 1;
      // Upward (+Y) right-hand winding
      indices[idxPtr++] = a;
      indices[idxPtr++] = c;
      indices[idxPtr++] = b;
      indices[idxPtr++] = b;
      indices[idxPtr++] = c;
      indices[idxPtr++] = d;
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  const colorAttr = new THREE.BufferAttribute(colors, 3);
  geometry.setAttribute('color', colorAttr);
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.computeVertexNormals();

  // Read normals to precompute slope, aspect, and snow accumulation masks
  const normalAttr = geometry.getAttribute('normal') as THREE.BufferAttribute;
  for (let i = 0; i < vCount; i++) {
    const ny = clamp(normalAttr.getY(i), 0, 1);
    const nz = normalAttr.getZ(i);
    const slope = 1 - ny;
    slopes[i] = slope;
    northAspects[i] = clamp(-nz, -1, 1);

    const h = heights[i];
    const nA = noiseA[i];
    const nB = noiseB[i];

    // Water basins do not accumulate terrain snow (water shader handles ice/frost)
    if (h < -0.35) {
      snowMasks[i] = 0;
      winterPeakSnow[i] = 0;
    } else {
      // Sheer cliffs shed snow so dark granite strata pierce dramatically through snow cover
      const cliffShed = 1 - smoothstep(0.24, 0.56, slope);
      const altitudeBoost = smoothstep(35, 190, h) * 0.25;
      const driftVar = 0.82 + 0.18 * nB;
      snowMasks[i] = clamp((0.12 + 0.88 * cliffShed) * driftVar + altitudeBoost, 0, 1);

      // Iconic "西山晴雪" & Yanshan winter snow-dusted ridges even when weather is clear
      const peakFactor = smoothstep(82, 205, h);
      const northShade = 0.65 + 0.35 * clamp(northAspects[i] * 0.7 + 0.3, 0, 1);
      winterPeakSnow[i] = clamp(
        peakFactor * cliffShed * northShade * (0.72 + 0.38 * nA),
        0,
        0.92
      );
    }
  }

  const baseColors = new Float32Array(vCount * 3);

  // Reusable linear working colors (THREE.Color.setHex converts sRGB hex -> linear cleanly)
  const cCoreUrban = new THREE.Color();
  const cMidUrban = new THREE.Color();
  const cOuterSuburb = new THREE.Color();
  const cRuralPlain = new THREE.Color();
  const cParkLush = new THREE.Color();
  const cParkAccent = new THREE.Color();
  const cSakuraTint = new THREE.Color(0xc58d99);
  const cMountainForestA = new THREE.Color();
  const cMountainForestB = new THREE.Color();
  const cAutumnRed = new THREE.Color(0xb8281c);
  const cAutumnOrange = new THREE.Color(0xd96b1f);
  const cAutumnGold = new THREE.Color(0xe0a52c);
  const cCliffLight = new THREE.Color(0x82796e);
  const cCliffDark = new THREE.Color(0x4b4846);
  const cAlpineRidge = new THREE.Color(0x948d83);
  const cBankSand = new THREE.Color(0x8a8171);
  const cLakeBed = new THREE.Color(0x1b2f38);
  const cSnow = new THREE.Color(0xedf3fa);
  const cSnowShadow = new THREE.Color(0xd9e5f2);
  const tmpColor = new THREE.Color();
  const tmpCliff = new THREE.Color();
  const tmpFoliage = new THREE.Color();

  let currentSeason: Season = 'summer';
  let currentSnow = 0;
  let lastAppliedSnow = -1;

  function recomputeSeasonBaseColors(season: Season): void {
    currentSeason = season;

    if (season === 'spring') {
      cCoreUrban.setHex(0x827b70);
      cMidUrban.setHex(0x737679);
      cOuterSuburb.setHex(0x6c7c5e);
      cRuralPlain.setHex(0x61824e);
      cParkLush.setHex(0x457d40);
      cParkAccent.setHex(0x64994f);
      cMountainForestA.setHex(0x3a6c37);
      cMountainForestB.setHex(0x548543);
      cCliffLight.setHex(0x898074);
      cCliffDark.setHex(0x524e4b);
    } else if (season === 'summer') {
      cCoreUrban.setHex(0x7f796e);
      cMidUrban.setHex(0x6e7277);
      cOuterSuburb.setHex(0x5e7258);
      cRuralPlain.setHex(0x517244);
      cParkLush.setHex(0x336637);
      cParkAccent.setHex(0x487f42);
      cMountainForestA.setHex(0x274f2d);
      cMountainForestB.setHex(0x3c6937);
      cCliffLight.setHex(0x847c71);
      cCliffDark.setHex(0x4c4a48);
    } else if (season === 'autumn') {
      cCoreUrban.setHex(0x847a6c);
      cMidUrban.setHex(0x74716d);
      cOuterSuburb.setHex(0x7d7459);
      cRuralPlain.setHex(0x8b7a4e);
      cParkLush.setHex(0x61703b);
      cParkAccent.setHex(0xc98b2d);
      cMountainForestA.setHex(0x5c5b32);
      cMountainForestB.setHex(0xb84c20);
      cCliffLight.setHex(0x8e8171);
      cCliffDark.setHex(0x554e48);
    } else {
      // Winter: crisp Beijing wintry slate, evergreen dark pines, frosty plain
      cCoreUrban.setHex(0x7c7874);
      cMidUrban.setHex(0x707479);
      cOuterSuburb.setHex(0x737672);
      cRuralPlain.setHex(0x7c7b73);
      cParkLush.setHex(0x3b5240);
      cParkAccent.setHex(0x576351);
      cMountainForestA.setHex(0x324338);
      cMountainForestB.setHex(0x4d544a);
      cCliffLight.setHex(0x8a8886);
      cCliffDark.setHex(0x4f5155);
    }

    const isAutumn = season === 'autumn';
    const isSpring = season === 'spring';
    const isWinter = season === 'winter';

    for (let i = 0; i < vCount; i++) {
      const h = heights[i];
      const slope = slopes[i];
      const nA = noiseA[i];
      const nB = noiseB[i];
      const tier = urbanTiers[i];
      const park = parkMasks[i];

      // 1. Base plain / urban / suburban / rural blend
      if (tier < 0.25) {
        tmpColor.copy(cCoreUrban).lerp(cMidUrban, smoothstep(0.14, 0.25, tier));
      } else if (tier < 0.65) {
        tmpColor.copy(cMidUrban).lerp(cOuterSuburb, smoothstep(0.25, 0.65, tier));
      } else {
        tmpColor.copy(cOuterSuburb).lerp(cRuralPlain, smoothstep(0.65, 1.05, tier));
      }

      // Subtle organic ground mottling across city & fields
      const mottle = 0.91 + 0.18 * nA;
      tmpColor.multiplyScalar(mottle);

      // 2. Urban & Royal Park greenery
      if (park > 0.005 && h > -0.2) {
        tmpFoliage.copy(cParkLush).lerp(cParkAccent, nB);
        if (isSpring && sakuraMasks[i] > 0.15) {
          tmpFoliage.lerp(cSakuraTint, sakuraMasks[i] * smoothstep(0.45, 0.82, nA) * 0.55);
        }
        tmpColor.lerp(tmpFoliage, park * 0.88);
      }

      // 3. Hills, Xishan & Yanshan Mountains
      if (h > 3.5) {
        const mtBlend = smoothstep(3.5, 24, h);
        tmpFoliage.copy(cMountainForestA).lerp(cMountainForestB, nA);

        // Legendary Autumn Fragrant Hills & Yanshan crimson/vermilion/gold tapestry
        if (isAutumn) {
          const autumnZone = Math.max(fragrantMasks[i], smoothstep(32, 130, h) * 0.88);
          const patch = clamp(nA * 0.62 + nB * 0.38, 0, 1);
          if (patch > 0.56) {
            tmpFoliage.lerp(cAutumnRed, smoothstep(0.56, 0.82, patch) * autumnZone * 0.92);
          } else if (patch > 0.34) {
            tmpFoliage.lerp(cAutumnOrange, smoothstep(0.34, 0.58, patch) * autumnZone * 0.82);
          } else {
            tmpFoliage.lerp(cAutumnGold, smoothstep(0.14, 0.38, patch) * autumnZone * 0.72);
          }
        } else if (isSpring && h < 120) {
          // Subtle wild mountain peach/apricot blossom patches in spring foothills
          const blossom = smoothstep(0.74, 0.92, nB) * 0.32;
          tmpFoliage.lerp(cSakuraTint, blossom);
        }

        // Geological horizontal granite strata on steep slopes & high mountain cliffs
        const strata = 0.5 + 0.5 * Math.sin(h * 0.24 + nA * 4.2);
        tmpCliff.copy(cCliffDark).lerp(cCliffLight, strata * 0.82 + nB * 0.18);

        // High windswept rocky alpine crests
        const crestFactor = smoothstep(145, 290, h);
        tmpCliff.lerp(cAlpineRidge, crestFactor * 0.52);

        const rockExposure = clamp(
          smoothstep(0.16, 0.42, slope) + smoothstep(175, 315, h) * 0.58,
          0,
          1
        );
        tmpFoliage.lerp(tmpCliff, rockExposure);

        tmpColor.lerp(tmpFoliage, mtBlend);
      }

      // 4. Lake/river beds & sandy-stone shoreline rims
      if (h < 0.25) {
        if (h < -0.25) {
          const depthT = smoothstep(-0.25, -2.5, h);
          tmpColor.copy(cBankSand).lerp(cLakeBed, 0.28 + 0.72 * depthT);
        } else {
          // Subtle stone/sand bank rim transitioning gently into terrain
          const bankRim = (1 - smoothstep(-0.25, 0.25, h)) * 0.35;
          tmpColor.lerp(cBankSand, bankRim);
        }
      }

      // 5. Clear-sky winter alpine snow dusting on high mountain crests (西山晴雪)
      if (isWinter && winterPeakSnow[i] > 0.01) {
        const wSnow = winterPeakSnow[i];
        tmpColor.lerp(cSnow, wSnow * 0.86);
      }

      baseColors[i * 3] = tmpColor.r;
      baseColors[i * 3 + 1] = tmpColor.g;
      baseColors[i * 3 + 2] = tmpColor.b;
    }
  }

  // Build main terrain mesh
  const detailTextures = createTerrainDetailTextures();
  const terrainMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: detailTextures.map,
    bumpMap: detailTextures.bumpMap,
    bumpScale: 1.35,
    roughness: 0.93,
    metalness: 0.02,
  });

  const terrainMesh = new THREE.Mesh(geometry, terrainMaterial);
  terrainMesh.name = 'beijing-terrain-mesh';
  terrainMesh.receiveShadow = true;
  terrainMesh.castShadow = false;
  group.add(terrainMesh);

  // 2. Crisp Ground Plaza Pads & Airport Tarmac Aprons
  const plazaGroup = new THREE.Group();
  plazaGroup.name = 'beijing-plaza-pads';
  group.add(plazaGroup);

  const plazaTex = createPlazaStoneTexture();
  const tarmacTex = createAirportTarmacTextures();
  const plazas: PlazaEntry[] = [];
  const disposableGeoms: THREE.BufferGeometry[] = [geometry];
  const disposableMats: THREE.Material[] = [terrainMaterial];
  const disposableTexs: THREE.Texture[] = [
    detailTextures.map,
    detailTextures.bumpMap,
    tarmacTex.map,
    tarmacTex.bumpMap,
  ];

  function addGroundPad(opts: {
    name: string;
    x: number;
    z: number;
    w: number;
    d: number;
    y?: number;
    tintHex: number;
    snowHex?: number;
    tileSize: number;
    kind: 'plaza' | 'tarmac';
    shape?: 'rect' | 'circle';
    roughness?: number;
  }): void {
    const srcMap = opts.kind === 'tarmac' ? tarmacTex.map : plazaTex.map;
    const srcBump = opts.kind === 'tarmac' ? tarmacTex.bumpMap : plazaTex.bumpMap;

    const mapClone = srcMap.clone();
    mapClone.wrapS = THREE.RepeatWrapping;
    mapClone.wrapT = THREE.RepeatWrapping;
    mapClone.repeat.set(Math.max(1, opts.w / opts.tileSize), Math.max(1, opts.d / opts.tileSize));
    mapClone.needsUpdate = true;

    const bumpClone = srcBump.clone();
    bumpClone.wrapS = THREE.RepeatWrapping;
    bumpClone.wrapT = THREE.RepeatWrapping;
    bumpClone.repeat.copy(mapClone.repeat);
    bumpClone.needsUpdate = true;

    disposableTexs.push(mapClone, bumpClone);

    const baseColor = new THREE.Color(opts.tintHex);
    const snowTint = new THREE.Color(opts.snowHex ?? 0xeaf1f9);
    const baseRoughness = opts.roughness ?? (opts.kind === 'tarmac' ? 0.88 : 0.82);

    const mat = new THREE.MeshStandardMaterial({
      map: mapClone,
      bumpMap: bumpClone,
      bumpScale: opts.kind === 'tarmac' ? 0.28 : 0.45,
      color: baseColor.clone(),
      roughness: baseRoughness,
      metalness: 0.04,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
    });
    disposableMats.push(mat);

    const geom: THREE.BufferGeometry =
      opts.shape === 'circle'
        ? new THREE.CircleGeometry(opts.w * 0.5, 64)
        : new THREE.PlaneGeometry(opts.w, opts.d);
    geom.rotateX(-Math.PI / 2);
    disposableGeoms.push(geom);

    const mesh = new THREE.Mesh(geom, mat);
    mesh.name = opts.name;
    mesh.position.set(opts.x, opts.y ?? 0.06, opts.z);
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    plazaGroup.add(mesh);

    plazas.push({ mesh, material: mat, baseColor, snowTint, baseRoughness });
  }

  // Tiananmen Square Main Flagstone Plaza (clears Chang'an Ave z < 18, NCPA x < -60, Qianmen z = 140)
  addGroundPad({
    name: 'plaza-tiananmen-square',
    x: 0,
    z: 70,
    w: 112,
    d: 104,
    y: 0.06,
    tintHex: 0xd9cebc,
    tileSize: 16,
    kind: 'plaza',
  });

  // Tiananmen Square Ceremonial Inner Granite Carpet along Central Axis
  addGroundPad({
    name: 'plaza-tiananmen-axis-carpet',
    x: 0,
    z: 70,
    w: 24,
    d: 98,
    y: 0.075,
    tintHex: 0xe6dac5,
    tileSize: 10,
    kind: 'plaza',
  });

  // Tiananmen Rostrum Forecourt Apron (north of Chang'an Ave, south of South Moat at -46)
  addGroundPad({
    name: 'plaza-tiananmen-forecourt',
    x: 0,
    z: -31.5,
    w: 124,
    d: 26,
    y: 0.06,
    tintHex: 0xd8cbb6,
    tileSize: 14,
    kind: 'plaza',
  });

  // Forbidden City Imperial Courtyard Flagstone Paving (strictly inside the 5 moat channels)
  addGroundPad({
    name: 'plaza-forbidden-city-courtyard',
    x: 0,
    z: -158,
    w: 210,
    d: 186,
    y: 0.06,
    tintHex: 0xd5c4a6,
    tileSize: 18,
    kind: 'plaza',
  });

  // Forbidden City Meridian Gate South Causeway (between South-W & South-E moats)
  addGroundPad({
    name: 'plaza-forbidden-city-causeway',
    x: 0,
    z: -55,
    w: 34,
    d: 22,
    y: 0.06,
    tintHex: 0xd8c9ae,
    tileSize: 12,
    kind: 'plaza',
  });

  // Olympic Park Central Plaza framing Bird's Nest, Water Cube & Olympic Tower (clears Ring 4 at -960)
  addGroundPad({
    name: 'plaza-olympic-central',
    x: 0,
    z: -845,
    w: 264,
    d: 186,
    y: 0.06,
    tintHex: 0xc9cdd4,
    tileSize: 22,
    kind: 'plaza',
  });

  // Olympic Park Central Dragon-Axis Granite Spine
  addGroundPad({
    name: 'plaza-olympic-spine',
    x: 0,
    z: -848,
    w: 32,
    d: 192,
    y: 0.075,
    tintHex: 0xdde1e7,
    tileSize: 14,
    kind: 'plaza',
  });

  // Beijing Capital International Airport T3 Concentric Concrete Service Collar
  // Cleanly cradles airportsAndHubs.ts main apron (224x316 at y=0.18) with a uniform +10u perimeter
  addGroundPad({
    name: 'tarmac-capital-airport',
    x: 1340,
    z: -1240,
    w: 244,
    d: 336,
    y: 0.045,
    tintHex: 0x9aa0aa,
    snowHex: 0xdde6f0,
    tileSize: 44,
    kind: 'tarmac',
  });

  // Beijing Daxing International Airport Concentric Circular Concrete Perimeter Apron
  // Cleanly matches airportsAndHubs.ts circular Phoenix apron (r=175 at 120, 1865, y=0.18) with zero square corners
  addGroundPad({
    name: 'tarmac-daxing-airport',
    x: 120,
    z: 1865,
    w: 382,
    d: 382,
    y: 0.045,
    tintHex: 0x9aa0aa,
    snowHex: 0xdde6f0,
    tileSize: 48,
    kind: 'tarmac',
    shape: 'circle',
  });

  function applySnowBlend(amount: number, force = false): void {
    const clamped = clamp(amount, 0, 1);
    currentSnow = clamped;

    if (!force && Math.abs(clamped - lastAppliedSnow) < 0.012 && clamped > 0 && clamped < 1) {
      return;
    }
    lastAppliedSnow = clamped;

    const snowR = cSnow.r;
    const snowG = cSnow.g;
    const snowB = cSnow.b;
    const shadR = cSnowShadow.r;
    const shadG = cSnowShadow.g;
    const shadB = cSnowShadow.b;

    if (clamped <= 0.001) {
      colors.set(baseColors);
    } else {
      for (let i = 0; i < vCount; i++) {
        const m = snowMasks[i];
        const i3 = i * 3;
        if (m <= 0.001) {
          colors[i3] = baseColors[i3];
          colors[i3 + 1] = baseColors[i3 + 1];
          colors[i3 + 2] = baseColors[i3 + 2];
          continue;
        }
        // Smooth organic snow blanket (high peaks & gentle slopes whiten first)
        const f = clamp(clamped * (0.68 + 0.52 * m) * m, 0, 0.96);
        const cool = northAspects[i] > 0 ? northAspects[i] * 0.45 : 0;
        const targetR = snowR + (shadR - snowR) * cool;
        const targetG = snowG + (shadG - snowG) * cool;
        const targetB = snowB + (shadB - snowB) * cool;

        colors[i3] = baseColors[i3] + (targetR - baseColors[i3]) * f;
        colors[i3 + 1] = baseColors[i3 + 1] + (targetG - baseColors[i3 + 1]) * f;
        colors[i3 + 2] = baseColors[i3 + 2] + (targetB - baseColors[i3 + 2]) * f;
      }
    }
    colorAttr.needsUpdate = true;

    // Snow dusting on plazas & tarmac aprons
    for (let i = 0; i < plazas.length; i++) {
      const p = plazas[i];
      p.material.color.copy(p.baseColor).lerp(p.snowTint, clamped * 0.74);
      p.material.roughness = p.baseRoughness + (0.94 - p.baseRoughness) * clamped;
    }
  }

  let xrayEnabled = false;
  function setSubwayXray(on: boolean): void {
    if (xrayEnabled === on) return;
    xrayEnabled = on;

    terrainMaterial.transparent = on;
    terrainMaterial.opacity = on ? 0.24 : 1.0;
    terrainMaterial.depthWrite = !on;
    terrainMaterial.needsUpdate = true;

    for (let i = 0; i < plazas.length; i++) {
      const mat = plazas[i].material;
      mat.transparent = on;
      mat.opacity = on ? 0.16 : 1.0;
      mat.depthWrite = !on;
      mat.needsUpdate = true;
    }
  }

  function setSeason(season: Season): void {
    if (season === currentSeason && lastAppliedSnow >= 0) return;
    recomputeSeasonBaseColors(season);
    applySnowBlend(currentSnow, true);
  }

  function setSnow(amount: number): void {
    applySnowBlend(amount, false);
  }

  function update(state: UpdateState): void {
    if (state.season !== currentSeason) {
      setSeason(state.season);
    }
    if (Math.abs(state.snowAmount - currentSnow) >= 0.012 || (state.snowAmount === 0 && currentSnow > 0)) {
      setSnow(state.snowAmount);
    }
    if (state.subwayXray !== xrayEnabled) {
      setSubwayXray(state.subwayXray);
    }
  }

  function dispose(): void {
    for (const g of disposableGeoms) g.dispose();
    for (const m of disposableMats) m.dispose();
    for (const t of disposableTexs) t.dispose();
  }

  // Initialize default summer look cleanly
  recomputeSeasonBaseColors('summer');
  applySnowBlend(0, true);

  return {
    group,
    terrainMesh,
    update,
    setSeason,
    setSnow,
    setSubwayXray,
    dispose,
  };
}
