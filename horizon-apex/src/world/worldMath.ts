import * as THREE from 'three';
import type {
  BiomeId,
  BonusBoardDef,
  CheckpointDef,
  DangerSignDef,
  DriftZoneDef,
  FastTravelPointDef,
  RoadData,
  RoadId,
  RoadSample,
  SpeedTrapDef,
  SurfaceType,
  Vec3,
  WorldEventDef,
  WorldSurfaceQuery,
} from '../types';

export const WORLD_HALF_SIZE = 1800;
export const WATER_LEVEL = 0;
export const MT_FUJI_POS: Vec3 = { x: -200, y: 0, z: -2100 };

const SAMPLE_SPACING = 3.0;
const GRID_CELL_SIZE = 40.0;
const ROAD_TERRAIN_INNER_MARGIN = 2.0;
const ROAD_TERRAIN_OUTER_MARGIN = 26.0;

interface WaypointDef {
  x: number;
  y: number;
  z: number;
  width: number;
  biome: BiomeId;
  isBridge?: boolean;
}

// ---------------------------------------------------------------------------
// Deterministic Math & Procedural Noise Utilities
// ---------------------------------------------------------------------------

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function headingFromVector(dx: number, dz: number): number {
  return Math.atan2(dx, dz);
}

export function forwardFromHeading(heading: number): Vec3 {
  return { x: Math.sin(heading), y: 0, z: Math.cos(heading) };
}

export function rightFromHeading(heading: number): Vec3 {
  return { x: -Math.cos(heading), y: 0, z: Math.sin(heading) };
}

function hash2D(ix: number, iz: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263);
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function valueNoise2D(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);

  const a = hash2D(ix, iz);
  const b = hash2D(ix + 1, iz);
  const c = hash2D(ix, iz + 1);
  const d = hash2D(ix + 1, iz + 1);

  return lerp(lerp(a, b, ux), lerp(c, d, ux), uz);
}

function fbm2D(x: number, z: number, octaves = 4): number {
  let value = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    value += amp * (valueNoise2D(x * freq, z * freq) * 2 - 1);
    norm += amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return value / norm;
}

// ---------------------------------------------------------------------------
// Biome Classification & Raw Japanese Procedural Terrain
// ---------------------------------------------------------------------------

export function getBiomeAt(x: number, z: number): BiomeId {
  const distFestival = Math.hypot(x, z - 330);
  if (distFestival < 330) return 'festival';
  if (x > 310 && z > -400) return 'wangan';
  if (z <= -360) return 'hakone';
  if (x < -250) return 'kyoto';
  if (z > 100 && x >= -250 && x <= 310) return 'festival';
  return z < -120 ? 'hakone' : 'kyoto';
}

function getBayWaterMask(x: number, z: number): number {
  // South-East Tokyo/Sagami Bay ocean basin under the Wangan Suspension Bridge
  const eastMask = smoothstep(500, 740, x) * smoothstep(-430, -250, z);
  const seDiagMask = smoothstep(790, 1020, x * 0.76 + z * 0.65);
  const farSouthEast = smoothstep(540, 820, z) * smoothstep(260, 560, x);
  const rawBay = Math.max(eastMask, seDiagMask, farSouthEast);

  // Carve out solid land quay for the Daikoku Waterfront Car-Meet Peninsula
  const dxDaikoku = (x - 495) / 205;
  const dzDaikoku = (z - 645) / 165;
  const daikokuDist = Math.hypot(dxDaikoku, dzDaikoku);
  const daikokuLand = 1 - smoothstep(0.68, 1.08, daikokuDist);

  // Keep Horizon Festival basin firmly dry
  const festDist = Math.hypot(x - 20, z - 340);
  const festLand = 1 - smoothstep(260, 440, festDist);

  return clamp(rawBay * (1 - daikokuLand) * (1 - festLand), 0, 1);
}

/**
 * Pure procedural Japanese elevation (before blending into roads):
 * - Horizon Festival flat basin (south-center, y ~ 8m)
 * - Tokyo/Sagami Bay water seabed (south-east, y ~ -7.5m below WATER_LEVEL = 0)
 * - Hakone Sakura mountain ridge (north, rising to y ~ 78..145m)
 * - Mt. Fuji stratovolcano towering far north-northwest at (-200, -2100)
 * - Kyoto rolling bamboo valley hills (west, y ~ 14..46m)
 */
export function getRawTerrainHeight(x: number, z: number): number {
  const broadNoise = fbm2D(x * 0.0014 + 3.1, z * 0.0014 - 1.7, 4);
  const detailNoise = fbm2D(x * 0.0055 - 8.4, z * 0.0055 + 4.2, 3);

  // Base land elevation
  let h = 11.0 + broadNoise * 12.0 + detailNoise * 2.5;

  // 1. Hakone Mountain Ridge in North (z < -120)
  const northSlope = smoothstep(-100, -960, z);
  const hakoneRidge =
    northSlope * (72.0 + 36.0 * smoothstep(-680, -1350, z) + broadNoise * 24.0);
  h += hakoneRidge;

  // 2. Towering Mt. Fuji Stratovolcano at (-200, -2100)
  const fujiDx = x - MT_FUJI_POS.x;
  const fujiDz = z - MT_FUJI_POS.z;
  const fujiR = Math.hypot(fujiDx, fujiDz);
  if (fujiR < 1600) {
    const radialAngle = Math.atan2(fujiDz, fujiDx);
    const volcanicGully = Math.sin(radialAngle * 14) * 3.5 * smoothstep(140, 620, fujiR);
    const fujiCone = 540.0 * Math.exp(-Math.pow(fujiR / 580, 1.62));
    // Subtle summit crater flattening
    const craterDip = fujiR < 85 ? -18.0 * (1 - smoothstep(0, 85, fujiR)) : 0;
    h = Math.max(h, 24.0 + fujiCone + volcanicGully + craterDip);
  }

  // 3. Kyoto Rolling Bamboo Hills in West
  const kyotoMask = smoothstep(-280, -760, x) * (1 - smoothstep(-500, -950, z));
  const kyotoHills =
    kyotoMask * (14.0 + 18.0 * Math.max(0, broadNoise + 0.35) + detailNoise * 3.5);
  h += kyotoHills;

  // Western backdrop range beyond the road
  const farWestPeaks = smoothstep(-960, -1550, x) * (68.0 + broadNoise * 28.0);
  h += farWestPeaks;

  // Southern enclosing scenic hills (away from bay)
  const farSouthHills =
    smoothstep(650, 1450, z) * smoothstep(450, -150, x) * (46.0 + broadNoise * 22.0);
  h += farSouthHills;

  // 4. Flat Horizon Festival Basin around (0, 330)
  const festDist = Math.hypot((x - 10) / 1.15, z - 335);
  const festMask = 1 - smoothstep(180, 370, festDist);
  h = lerp(h, 8.0, festMask);

  // 5. Daikoku Waterfront Quay Plateau around (495, 645)
  const daikokuDist = Math.hypot((x - 495) / 1.25, z - 645);
  const daikokuMask = 1 - smoothstep(105, 195, daikokuDist);
  h = lerp(h, 8.5, daikokuMask);

  // 6. Tokyo / Sagami Bay Seabed (South-East ocean)
  const bayMask = getBayWaterMask(x, z);
  if (bayMask > 0.001) {
    const seabedY = -7.5 + detailNoise * 1.2;
    h = lerp(h, seabedY, bayMask);
  }

  return h;
}

// ---------------------------------------------------------------------------
// Road Network Spline Construction & O(1) Spatial Grid
// ---------------------------------------------------------------------------

const MAIN_LOOP_WAYPOINTS: WaypointDef[] = [
  // Horizon Festival Arena (flat grand straight)
  { x: 0, y: 8.0, z: 340, width: 22, biome: 'festival', isBridge: false },
  { x: 210, y: 8.2, z: 355, width: 22, biome: 'festival', isBridge: false },
  { x: 395, y: 10.2, z: 440, width: 20, biome: 'festival', isBridge: false },
  { x: 540, y: 13.5, z: 525, width: 20, biome: 'wangan', isBridge: false },

  // Shuto Wangan Coastal Suspension Bridge (sweeping over bay water y = 0)
  { x: 730, y: 16.8, z: 560, width: 20, biome: 'wangan', isBridge: true },
  { x: 950, y: 18.4, z: 445, width: 20, biome: 'wangan', isBridge: true },
  { x: 1085, y: 19.0, z: 215, width: 20, biome: 'wangan', isBridge: true },
  { x: 1075, y: 18.4, z: -25, width: 20, biome: 'wangan', isBridge: true },
  { x: 975, y: 17.0, z: -235, width: 20, biome: 'wangan', isBridge: true },
  { x: 830, y: 15.8, z: -380, width: 19, biome: 'wangan', isBridge: false },

  // Hakone Sakura Mountain Touge (dramatic switchbacks climbing to 78m facing Mt. Fuji)
  { x: 690, y: 27.5, z: -575, width: 18, biome: 'hakone', isBridge: false },
  { x: 485, y: 44.5, z: -750, width: 18, biome: 'hakone', isBridge: false },
  { x: 295, y: 58.0, z: -695, width: 18, biome: 'hakone', isBridge: false },
  { x: 215, y: 70.5, z: -905, width: 18, biome: 'hakone', isBridge: false },
  { x: 40, y: 77.5, z: -935, width: 19, biome: 'hakone', isBridge: false },
  { x: -180, y: 78.0, z: -900, width: 19, biome: 'hakone', isBridge: false },
  { x: -390, y: 68.0, z: -790, width: 18, biome: 'hakone', isBridge: false },
  { x: -595, y: 53.0, z: -645, width: 18, biome: 'hakone', isBridge: false },

  // Kyoto Torii & Bamboo Valley (flowing S-bends descending to 10..26m)
  { x: -765, y: 36.0, z: -455, width: 18, biome: 'kyoto', isBridge: false },
  { x: -880, y: 24.5, z: -225, width: 18, biome: 'kyoto', isBridge: false },
  { x: -790, y: 19.5, z: 10, width: 18, biome: 'kyoto', isBridge: false },
  { x: -845, y: 17.5, z: 235, width: 18, biome: 'kyoto', isBridge: false },
  { x: -690, y: 14.0, z: 390, width: 19, biome: 'kyoto', isBridge: false },
  { x: -450, y: 10.8, z: 425, width: 20, biome: 'kyoto', isBridge: false },
  { x: -210, y: 8.4, z: 360, width: 21, biome: 'festival', isBridge: false },
];

// Iconic technical drift hairpins connecting Festival North Gate to Hakone Summit
const TOUGE_DRIFT_WAYPOINTS: WaypointDef[] = [
  { x: 0, y: 8.0, z: 340, width: 18, biome: 'festival', isBridge: false },
  { x: 0, y: 8.2, z: 195, width: 16, biome: 'festival', isBridge: false },
  { x: 0, y: 10.5, z: 60, width: 15, biome: 'festival', isBridge: false },
  { x: -25, y: 16.0, z: -85, width: 14.5, biome: 'hakone', isBridge: false },
  { x: 118, y: 26.5, z: -225, width: 14.5, biome: 'hakone', isBridge: false },
  { x: -128, y: 38.5, z: -360, width: 14.5, biome: 'hakone', isBridge: false },
  { x: 142, y: 50.5, z: -495, width: 14.5, biome: 'hakone', isBridge: false },
  { x: -118, y: 62.5, z: -640, width: 14.5, biome: 'hakone', isBridge: false },
  { x: 122, y: 71.5, z: -775, width: 14.5, biome: 'hakone', isBridge: false },
  { x: 55, y: 76.2, z: -890, width: 15.5, biome: 'hakone', isBridge: false },
  { x: 40, y: 77.5, z: -935, width: 17, biome: 'hakone', isBridge: false },
];

// Daikoku Waterfront Car-Meet & Drift Pad Loop branching off Wangan land approach
const DAIKOKU_LOOP_WAYPOINTS: WaypointDef[] = [
  { x: 430, y: 11.0, z: 465, width: 20, biome: 'wangan', isBridge: false },
  { x: 375, y: 9.0, z: 595, width: 22, biome: 'wangan', isBridge: false },
  { x: 450, y: 8.5, z: 715, width: 24, biome: 'wangan', isBridge: false },
  { x: 580, y: 8.8, z: 705, width: 24, biome: 'wangan', isBridge: false },
  { x: 620, y: 11.4, z: 605, width: 21, biome: 'wangan', isBridge: false },
  { x: 555, y: 13.8, z: 530, width: 20, biome: 'wangan', isBridge: false },
];

function buildRoadData(
  id: RoadId,
  name: string,
  nameZh: string,
  waypoints: WaypointDef[],
  closed: boolean,
  snapEndsToMainLoop?: RoadData
): RoadData {
  const pts = waypoints.map((w) => new THREE.Vector3(w.x, w.y, w.z));

  // Snap open connector endpoints to exact main_loop positions so junctions are seamless
  if (!closed && snapEndsToMainLoop) {
    const startSnap = findClosestSampleBrute(snapEndsToMainLoop, pts[0].x, pts[0].z);
    pts[0].set(startSnap.pos.x, startSnap.pos.y, startSnap.pos.z);

    const lastIdx = pts.length - 1;
    const endSnap = findClosestSampleBrute(
      snapEndsToMainLoop,
      pts[lastIdx].x,
      pts[lastIdx].z
    );
    pts[lastIdx].set(endSnap.pos.x, endSnap.pos.y, endSnap.pos.z);
  }

  const curve = new THREE.CatmullRomCurve3(pts, closed, 'centripetal', 0.5);
  const totalLength = curve.getLength();
  const sampleCount = Math.max(24, Math.round(totalLength / SAMPLE_SPACING));
  const actualSpacing = totalLength / sampleCount;

  // Compute fractional arc-length parameter for each waypoint to interpolate width/bridge/biome
  const wpT: number[] = [];
  const segCount = closed ? waypoints.length : waypoints.length - 1;
  let cumDist = 0;
  const wpDists: number[] = [0];
  for (let i = 0; i < segCount; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    cumDist += a.distanceTo(b);
    wpDists.push(cumDist);
  }
  for (let i = 0; i <= segCount; i++) {
    wpT.push(wpDists[i] / cumDist);
  }

  const rawSamples: RoadSample[] = [];
  const numPts = closed ? sampleCount : sampleCount + 1;

  for (let i = 0; i < numPts; i++) {
    const t = closed ? i / sampleCount : i / sampleCount;
    const p = curve.getPointAt(clamp(t, 0, 1));
    const tan = curve.getTangentAt(clamp(t, 0, 1)).normalize();
    // Horizontal right vector matching coordinate convention: right = tangent × up = (-tz, 0, tx)
    const hLen = Math.hypot(tan.x, tan.z) || 1;
    const rx = -tan.z / hLen;
    const rz = tan.x / hLen;

    // Locate surrounding waypoint segment by parameter t
    let segIdx = 0;
    for (let s = 0; s < segCount; s++) {
      if (t >= wpT[s] && t <= wpT[s + 1] + 1e-6) {
        segIdx = s;
        break;
      }
    }
    const segSpan = Math.max(1e-5, wpT[segIdx + 1] - wpT[segIdx]);
    const localU = clamp((t - wpT[segIdx]) / segSpan, 0, 1);
    const w0 = waypoints[segIdx % waypoints.length];
    const w1 = waypoints[(segIdx + 1) % waypoints.length];

    const width = lerp(w0.width, w1.width, smoothstep(0, 1, localU));
    const biome = localU < 0.5 ? w0.biome : w1.biome;
    const isBridge = Boolean(
      w0.isBridge && w1.isBridge
        ? true
        : w0.isBridge
          ? localU < 0.65
          : w1.isBridge
            ? localU > 0.35
            : false
    );

    rawSamples.push({
      index: i,
      roadId: id,
      t,
      distAlong: t * totalLength,
      pos: { x: p.x, y: p.y, z: p.z },
      tangent: { x: tan.x, y: tan.y, z: tan.z },
      right: { x: rx, y: 0, z: rz },
      width,
      banking: 0,
      biome,
      isBridge,
    });
  }

  // Compute smooth physical banking from local horizontal curvature
  const lookAhead = 4;
  const rawBank = new Float32Array(rawSamples.length);
  for (let i = 0; i < rawSamples.length; i++) {
    const iPrev = closed
      ? (i - lookAhead + rawSamples.length) % rawSamples.length
      : Math.max(0, i - lookAhead);
    const iNext = closed
      ? (i + lookAhead) % rawSamples.length
      : Math.min(rawSamples.length - 1, i + lookAhead);

    const tPrev = rawSamples[iPrev].tangent;
    const tNext = rawSamples[iNext].tangent;
    const r = rawSamples[i].right;

    const dtx = tNext.x - tPrev.x;
    const dtz = tNext.z - tPrev.z;
    const turnRight = dtx * r.x + dtz * r.z;

    // Taper banking to 0 near endpoints of open roads and near Festival junction
    let junctionFade = 1.0;
    if (!closed) {
      const distEnd = Math.min(rawSamples[i].distAlong, totalLength - rawSamples[i].distAlong);
      junctionFade = smoothstep(10, 55, distEnd);
    } else if (rawSamples[i].biome === 'festival') {
      junctionFade = 0.25;
    }

    // Negative banking lifts -right (outer left edge) when turning right
    rawBank[i] = clamp(-turnRight * 0.22, -0.09, 0.09) * junctionFade;
  }

  // Box-filter banking for butter-smooth roll transitions
  for (let i = 0; i < rawSamples.length; i++) {
    let sum = 0;
    let count = 0;
    for (let k = -3; k <= 3; k++) {
      const idx = closed
        ? (i + k + rawSamples.length) % rawSamples.length
        : clamp(i + k, 0, rawSamples.length - 1);
      sum += rawBank[idx];
      count++;
    }
    rawSamples[i].banking = sum / count;
  }

  return {
    id,
    name,
    nameZh,
    closed,
    totalLength,
    sampleSpacing: actualSpacing,
    samples: rawSamples,
  };
}

function findClosestSampleBrute(road: RoadData, x: number, z: number): RoadSample {
  let best = road.samples[0];
  let bestDistSq = Infinity;
  for (let i = 0; i < road.samples.length; i++) {
    const s = road.samples[i];
    const dx = x - s.pos.x;
    const dz = z - s.pos.z;
    const d2 = dx * dx + dz * dz;
    if (d2 < bestDistSq) {
      bestDistSq = d2;
      best = s;
    }
  }
  return best;
}

const mainLoopRoad = buildRoadData(
  'main_loop',
  'Fuji Horizon Ring',
  '富士地平线环岛高速',
  MAIN_LOOP_WAYPOINTS,
  true
);

const tougeDriftRoad = buildRoadData(
  'touge_drift_cut',
  'Hakone Sakura Touge',
  '箱根樱花漂移山道',
  TOUGE_DRIFT_WAYPOINTS,
  false,
  mainLoopRoad
);

const daikokuLoopRoad = buildRoadData(
  'daikoku_loop',
  'Daikoku Waterfront Pad',
  '大黑埠头漂移广场',
  DAIKOKU_LOOP_WAYPOINTS,
  false,
  mainLoopRoad
);

export const ROADS: Record<RoadId, RoadData> = {
  main_loop: mainLoopRoad,
  touge_drift_cut: tougeDriftRoad,
  daikoku_loop: daikokuLoopRoad,
};

export const ROAD_LIST: RoadData[] = [mainLoopRoad, tougeDriftRoad, daikokuLoopRoad];

// Build O(1) 2D Spatial Hash Grid across all road samples
interface GridEntry {
  road: RoadData;
  sampleIndex: number;
}

const spatialGrid = new Map<number, GridEntry[]>();

function cellKey(cx: number, cz: number): number {
  return ((cx + 4096) << 14) | (cz + 4096);
}

for (const road of ROAD_LIST) {
  for (let i = 0; i < road.samples.length; i++) {
    const s = road.samples[i];
    const cx = Math.floor(s.pos.x / GRID_CELL_SIZE);
    const cz = Math.floor(s.pos.z / GRID_CELL_SIZE);
    const key = cellKey(cx, cz);
    let bucket = spatialGrid.get(key);
    if (!bucket) {
      bucket = [];
      spatialGrid.set(key, bucket);
    }
    bucket.push({ road, sampleIndex: i });
  }
}

// ---------------------------------------------------------------------------
// Road Sampling & Continuous Segment Projection
// ---------------------------------------------------------------------------

export function getRoadSampleAt(roadId: RoadId, t: number): RoadSample {
  const road = ROADS[roadId];
  const samples = road.samples;
  const n = samples.length;
  const wrappedT = road.closed ? ((t % 1) + 1) % 1 : clamp(t, 0, 1);

  const fIdx = road.closed ? wrappedT * n : wrappedT * (n - 1);
  const i0 = Math.floor(fIdx) % n;
  const i1 = road.closed ? (i0 + 1) % n : Math.min(n - 1, i0 + 1);
  const frac = fIdx - Math.floor(fIdx);

  const a = samples[i0];
  const b = samples[i1];

  const tx = lerp(a.tangent.x, b.tangent.x, frac);
  const ty = lerp(a.tangent.y, b.tangent.y, frac);
  const tz = lerp(a.tangent.z, b.tangent.z, frac);
  const tLen = Math.hypot(tx, ty, tz) || 1;

  const rx = lerp(a.right.x, b.right.x, frac);
  const rz = lerp(a.right.z, b.right.z, frac);
  const rLen = Math.hypot(rx, rz) || 1;

  return {
    index: i0,
    roadId,
    t: wrappedT,
    distAlong: wrappedT * road.totalLength,
    pos: {
      x: lerp(a.pos.x, b.pos.x, frac),
      y: lerp(a.pos.y, b.pos.y, frac),
      z: lerp(a.pos.z, b.pos.z, frac),
    },
    tangent: { x: tx / tLen, y: ty / tLen, z: tz / tLen },
    right: { x: rx / rLen, y: 0, z: rz / rLen },
    width: lerp(a.width, b.width, frac),
    banking: lerp(a.banking, b.banking, frac),
    biome: frac < 0.5 ? a.biome : b.biome,
    isBridge: frac < 0.5 ? a.isBridge : b.isBridge,
  };
}

export function getMainLoopSample(t: number): RoadSample {
  return getRoadSampleAt('main_loop', t);
}

interface ProjectedRoadHit {
  road: RoadData;
  pos: Vec3;
  tangent: Vec3;
  right: Vec3;
  width: number;
  banking: number;
  biome: BiomeId;
  isBridge: boolean;
  t: number;
  distSq: number;
  dist: number;
  signedOffset: number;
}

function projectOntoRoadSegment(
  road: RoadData,
  sampleIndex: number,
  x: number,
  z: number
): ProjectedRoadHit {
  const samples = road.samples;
  const n = samples.length;
  const cur = samples[sampleIndex];

  // Check both adjacent segments (sampleIndex-1 -> sampleIndex and sampleIndex -> sampleIndex+1)
  const candidates: Array<[number, number]> = [];
  if (road.closed) {
    candidates.push([(sampleIndex - 1 + n) % n, sampleIndex]);
    candidates.push([sampleIndex, (sampleIndex + 1) % n]);
  } else {
    if (sampleIndex > 0) candidates.push([sampleIndex - 1, sampleIndex]);
    if (sampleIndex < n - 1) candidates.push([sampleIndex, sampleIndex + 1]);
  }

  let bestA = cur;
  let bestB = cur;
  let bestU = 0;
  let bestPx = cur.pos.x;
  let bestPz = cur.pos.z;
  let bestDistSq = (x - cur.pos.x) ** 2 + (z - cur.pos.z) ** 2;

  for (let c = 0; c < candidates.length; c++) {
    const a = samples[candidates[c][0]];
    const b = samples[candidates[c][1]];
    const abx = b.pos.x - a.pos.x;
    const abz = b.pos.z - a.pos.z;
    const abLenSq = abx * abx + abz * abz;
    const u =
      abLenSq > 1e-6 ? clamp(((x - a.pos.x) * abx + (z - a.pos.z) * abz) / abLenSq, 0, 1) : 0;
    const px = a.pos.x + abx * u;
    const pz = a.pos.z + abz * u;
    const d2 = (x - px) ** 2 + (z - pz) ** 2;
    if (d2 < bestDistSq) {
      bestDistSq = d2;
      bestA = a;
      bestB = b;
      bestU = u;
      bestPx = px;
      bestPz = pz;
    }
  }

  const py = lerp(bestA.pos.y, bestB.pos.y, bestU);
  const tx = lerp(bestA.tangent.x, bestB.tangent.x, bestU);
  const ty = lerp(bestA.tangent.y, bestB.tangent.y, bestU);
  const tz = lerp(bestA.tangent.z, bestB.tangent.z, bestU);
  const tLen = Math.hypot(tx, ty, tz) || 1;

  const rx = lerp(bestA.right.x, bestB.right.x, bestU);
  const rz = lerp(bestA.right.z, bestB.right.z, bestU);
  const rLen = Math.hypot(rx, rz) || 1;
  const rightX = rx / rLen;
  const rightZ = rz / rLen;

  // Handle wrapped t interpolation across closed loop seam
  let tA = bestA.t;
  let tB = bestB.t;
  if (road.closed && tA > 0.9 && tB < 0.1) tB += 1;
  const tInterp = ((lerp(tA, tB, bestU) % 1) + 1) % 1;

  const signedOffset = (x - bestPx) * rightX + (z - bestPz) * rightZ;

  return {
    road,
    pos: { x: bestPx, y: py, z: bestPz },
    tangent: { x: tx / tLen, y: ty / tLen, z: tz / tLen },
    right: { x: rightX, y: 0, z: rightZ },
    width: lerp(bestA.width, bestB.width, bestU),
    banking: lerp(bestA.banking, bestB.banking, bestU),
    biome: bestU < 0.5 ? bestA.biome : bestB.biome,
    isBridge: bestU < 0.5 ? bestA.isBridge : bestB.isBridge,
    t: road.closed ? tInterp : clamp(lerp(bestA.t, bestB.t, bestU), 0, 1),
    distSq: bestDistSq,
    dist: Math.sqrt(bestDistSq),
    signedOffset,
  };
}

function queryNearestRoad(
  x: number,
  z: number,
  filterRoadId?: RoadId,
  ignoreBridge = false
): ProjectedRoadHit | null {
  const cx = Math.floor(x / GRID_CELL_SIZE);
  const cz = Math.floor(z / GRID_CELL_SIZE);

  // Track best sample per road in 3x3 cell neighborhood (covers >= 40m radius)
  let bestEntry: GridEntry | null = null;
  let bestApproxDistSq = Infinity;

  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      const bucket = spatialGrid.get(cellKey(cx + dx, cz + dz));
      if (!bucket) continue;
      for (let i = 0; i < bucket.length; i++) {
        const entry = bucket[i];
        if (filterRoadId && entry.road.id !== filterRoadId) continue;
        const s = entry.road.samples[entry.sampleIndex];
        if (ignoreBridge && s.isBridge) continue;
        const ddx = x - s.pos.x;
        const ddz = z - s.pos.z;
        const d2 = ddx * ddx + ddz * ddz;
        if (d2 < bestApproxDistSq) {
          bestApproxDistSq = d2;
          bestEntry = entry;
        }
      }
    }
  }

  if (!bestEntry) return null;
  return projectOntoRoadSegment(bestEntry.road, bestEntry.sampleIndex, x, z);
}

export function projectOntoMainLoop(x: number, z: number): {
  sample: RoadSample;
  dist: number;
  signedOffset: number;
  t: number;
} {
  let hit = queryNearestRoad(x, z, 'main_loop', false);
  if (!hit) {
    // Fallback when far off-road (> 40m from main_loop)
    const closest = findClosestSampleBrute(mainLoopRoad, x, z);
    hit = projectOntoRoadSegment(mainLoopRoad, closest.index, x, z);
  }
  return {
    sample: {
      index: Math.round(hit.t * mainLoopRoad.samples.length) % mainLoopRoad.samples.length,
      roadId: 'main_loop',
      t: hit.t,
      distAlong: hit.t * mainLoopRoad.totalLength,
      pos: hit.pos,
      tangent: hit.tangent,
      right: hit.right,
      width: hit.width,
      banking: hit.banking,
      biome: hit.biome,
      isBridge: hit.isBridge,
    },
    dist: hit.dist,
    signedOffset: hit.signedOffset,
    t: hit.t,
  };
}

// ---------------------------------------------------------------------------
// Blended Terrain Height (Ground Never Pokes Through Roads)
// ---------------------------------------------------------------------------

export function getTerrainHeight(x: number, z: number): number {
  const rawY = getRawTerrainHeight(x, z);

  // Blend smoothly into all non-bridge roads nearby so shoulders meet ground seamlessly
  const cx = Math.floor(x / GRID_CELL_SIZE);
  const cz = Math.floor(z / GRID_CELL_SIZE);

  // Evaluate nearest non-bridge hit per road (handles junctions cleanly!)
  let bestWeight = 0;
  let weightedRoadY = 0;
  let weightSum = 0;

  for (let r = 0; r < ROAD_LIST.length; r++) {
    const road = ROAD_LIST[r];
    let nearestIdx = -1;
    let nearestDistSq = Infinity;

    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const bucket = spatialGrid.get(cellKey(cx + dx, cz + dz));
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          const entry = bucket[i];
          if (entry.road !== road) continue;
          const s = road.samples[entry.sampleIndex];
          if (s.isBridge) continue;
          const ddx = x - s.pos.x;
          const ddz = z - s.pos.z;
          const d2 = ddx * ddx + ddz * ddz;
          if (d2 < nearestDistSq) {
            nearestDistSq = d2;
            nearestIdx = entry.sampleIndex;
          }
        }
      }
    }

    if (nearestIdx === -1) continue;
    const hit = projectOntoRoadSegment(road, nearestIdx, x, z);
    if (hit.isBridge) continue;

    const halfW = hit.width * 0.5;
    const innerR = halfW + ROAD_TERRAIN_INNER_MARGIN;
    const outerR = halfW + ROAD_TERRAIN_OUTER_MARGIN;
    if (hit.dist >= outerR) continue;

    const w = 1 - smoothstep(innerR, outerR, hit.dist);
    const clampedLat = clamp(hit.signedOffset, -halfW, halfW);
    // Keep terrain slightly below tarmac surface (0.04m) under road so road mesh never z-fights
    const roadSurfaceY = hit.pos.y + clampedLat * Math.sin(hit.banking) - 0.04;

    if (w > bestWeight) bestWeight = w;
    // Distance-sharpened weight ensures a road directly underfoot dominates over a parallel neighbor
    const dominance = w / (hit.dist * hit.dist + 1.0);
    weightedRoadY += roadSurfaceY * dominance;
    weightSum += dominance;
  }

  if (weightSum <= 1e-5) return rawY;
  const targetRoadY = weightedRoadY / weightSum;
  return lerp(rawY, targetRoadY, bestWeight);
}

// ---------------------------------------------------------------------------
// Integrated Parabolic Danger Sign Stunt Ramps
// ---------------------------------------------------------------------------

function makeDangerSign(
  id: string,
  name: string,
  nameZh: string,
  biome: BiomeId,
  x: number,
  z: number,
  heading: number,
  length: number,
  width: number,
  peakHeight: number,
  starTargetsM: [number, number, number]
): DangerSignDef {
  const baseY = getTerrainHeight(x, z);
  return {
    id,
    name,
    nameZh,
    biome,
    position: { x, y: baseY, z },
    heading,
    length,
    width,
    peakHeight,
    launchPitchRad: Math.atan((2 * peakHeight) / length),
    starTargetsM,
  };
}

export const DANGER_SIGNS: DangerSignDef[] = [
  makeDangerSign(
    'ds_festival_stage',
    'Festival Horizon Launch',
    '嘉年华舞台飞跃台',
    'festival',
    -75,
    275,
    headingFromVector(0.22, -0.975), // Launching North-East across the Festival Arena plaza
    24,
    11,
    5.4,
    [70, 115, 165]
  ),
  makeDangerSign(
    'ds_daikoku_bay',
    'Wangan Bay Sky Leap',
    '大黑湾岸跨海跳台',
    'wangan',
    525,
    675,
    headingFromVector(0.85, -0.52), // Launching across Daikoku quay toward the bay bridge
    26,
    11,
    6.2,
    [85, 135, 195]
  ),
  makeDangerSign(
    'ds_hakone_crest',
    'Mt. Fuji Summit Jump',
    '富士天际绝景飞跃',
    'hakone',
    -168,
    -878,
    headingFromVector(-0.78, 0.62), // Launching off Hakone ridge panoramic shoulder
    25,
    10.5,
    5.8,
    [95, 155, 225]
  ),
];

interface RampEval {
  y: number;
  normal: Vec3;
  boost: number;
}

function evaluateDangerSignRamps(x: number, z: number, currentY?: number): RampEval | null {
  for (let i = 0; i < DANGER_SIGNS.length; i++) {
    const r = DANGER_SIGNS[i];
    const dx = x - r.position.x;
    const dz = z - r.position.z;

    const fwdX = Math.sin(r.heading);
    const fwdZ = Math.cos(r.heading);
    const rightX = -Math.cos(r.heading);
    const rightZ = Math.sin(r.heading);

    const along = dx * fwdX + dz * fwdZ;
    if (along < 0 || along > r.length) continue;

    const across = dx * rightX + dz * rightZ;
    if (Math.abs(across) > r.width * 0.5) continue;

    const u = along / r.length;
    const dh = r.peakHeight * u * u;
    const rampY = r.position.y + dh;

    // Allow driving beneath the elevated tail if significantly below deck
    if (currentY !== undefined && currentY < rampY - 2.6) continue;

    const slope = (2 * r.peakHeight * u) / r.length;
    // Normal tilted backward along -fwd with magnitude normalized
    const nx = -fwdX * slope;
    const ny = 1.0;
    const nz = -fwdZ * slope;
    const nLen = Math.hypot(nx, ny, nz) || 1;

    const boost = u > 0.68 ? clamp((u - 0.68) / 0.32, 0, 1) : 0;

    return {
      y: rampY,
      normal: { x: nx / nLen, y: ny / nLen, z: nz / nLen },
      boost,
    };
  }
  return null;
}

// ---------------------------------------------------------------------------
// Primary Surface & Physics Query (Called every frame per wheel & car)
// ---------------------------------------------------------------------------

function computeTerrainNormal(x: number, z: number): Vec3 {
  const eps = 1.4;
  const hL = getTerrainHeight(x - eps, z);
  const hR = getTerrainHeight(x + eps, z);
  const hD = getTerrainHeight(x, z - eps);
  const hU = getTerrainHeight(x, z + eps);
  const nx = hL - hR;
  const ny = 2 * eps;
  const nz = hD - hU;
  const len = Math.hypot(nx, ny, nz) || 1;
  return { x: nx / len, y: ny / len, z: nz / len };
}

function computeRoadNormal(tangent: Vec3, right: Vec3, banking: number): Vec3 {
  const cosB = Math.cos(banking);
  const sinB = Math.sin(banking);
  const rtx = right.x * cosB;
  const rty = sinB;
  const rtz = right.z * cosB;

  // normal = rightTilted × tangent (points +Y up and leans into banked turns)
  let nx = rty * tangent.z - rtz * tangent.y;
  let ny = rtz * tangent.x - rtx * tangent.z;
  let nz = rtx * tangent.y - rty * tangent.x;
  if (ny < 0) {
    nx = -nx;
    ny = -ny;
    nz = -nz;
  }
  const len = Math.hypot(nx, ny, nz) || 1;
  return { x: nx / len, y: ny / len, z: nz / len };
}

// Overhead landmarks (Festival Grand Arch, Kyoto Grand Torii Corridor, Wangan Towers)
const OVERHEAD_ECHO_ZONES: Array<{ x: number; z: number; radius: number }> = [
  { x: 0, z: 210, radius: 22 }, // Festival North Grand Arch
  { x: 145, z: 340, radius: 22 }, // Festival Start/Finish Gantry
  { x: 900, z: 430, radius: 28 }, // Wangan South Suspension Tower
  { x: 1020, z: -20, radius: 28 }, // Wangan North Suspension Tower
  { x: -765, z: -40, radius: 65 }, // Kyoto Senbon Torii Tunnel
];

function checkOverheadEcho(x: number, z: number): boolean {
  for (let i = 0; i < OVERHEAD_ECHO_ZONES.length; i++) {
    const zne = OVERHEAD_ECHO_ZONES[i];
    const dx = x - zne.x;
    const dz = z - zne.z;
    if (dx * dx + dz * dz <= zne.radius * zne.radius) return true;
  }
  return false;
}

export function queryWorldSurface(
  x: number,
  z: number,
  currentY?: number
): WorldSurfaceQuery {
  const hit = queryNearestRoad(x, z, undefined, false);
  const ramp = evaluateDangerSignRamps(x, z, currentY);
  const fallbackBiome = hit ? hit.biome : getBiomeAt(x, z);

  let groundY = 0;
  let normal: Vec3 = { x: 0, y: 1, z: 0 };
  let surfaceType: SurfaceType = 'grass';
  let isBridge = false;
  let isUnderBridge = checkOverheadEcho(x, z);
  let guardrailLimit = Infinity;
  let resolvedFromRoad = false;

  const distToRoadCenter = hit ? hit.dist : 999;
  const signedLateralOffset = hit ? hit.signedOffset : 0;
  const roadWidth = hit ? hit.width : 18;
  const roadTangent: Vec3 = hit ? hit.tangent : { x: 0, y: 0, z: -1 };
  const roadRight: Vec3 = hit ? hit.right : { x: 1, y: 0, z: 0 };
  const roadBanking = hit ? hit.banking : 0;
  const nearestRoadId: RoadId = hit ? hit.road.id : 'main_loop';
  const nearestSplineT = hit ? hit.t : 0;

  if (hit) {
    const halfW = hit.width * 0.5;
    const clampedLat = clamp(hit.signedOffset, -halfW, halfW);
    const roadDeckY = hit.pos.y + clampedLat * Math.sin(hit.banking);

    if (hit.isBridge) {
      const onDeckHorizontally = hit.dist <= halfW + 1.3;
      const aboveWaterDeck = currentY === undefined || currentY >= roadDeckY - 4.0;
      if (onDeckHorizontally && aboveWaterDeck) {
        groundY = roadDeckY;
        normal = computeRoadNormal(hit.tangent, hit.right, hit.banking);
        surfaceType = hit.dist > halfW - 0.65 ? 'kerb' : 'bridge';
        isBridge = true;
        guardrailLimit = halfW + 0.15;
        resolvedFromRoad = true;
      } else if (onDeckHorizontally) {
        isUnderBridge = true;
      }
    } else {
      if (hit.dist <= halfW - 0.75) {
        groundY = roadDeckY;
        normal = computeRoadNormal(hit.tangent, hit.right, hit.banking);
        surfaceType = 'asphalt';
        resolvedFromRoad = true;
      } else if (hit.dist <= halfW + 0.85) {
        groundY = roadDeckY;
        normal = computeRoadNormal(hit.tangent, hit.right, hit.banking);
        surfaceType = 'kerb';
        resolvedFromRoad = true;
      }

      if (hit.biome === 'hakone' || hit.biome === 'wangan') {
        guardrailLimit = halfW + 2.4;
      }
    }
  }

  // Only evaluate procedural terrain height & gradient when off tarmac / off bridge deck
  if (!resolvedFromRoad) {
    const ty = getTerrainHeight(x, z);
    if (ty <= WATER_LEVEL + 0.12) {
      groundY = WATER_LEVEL;
      normal = { x: 0, y: 1, z: 0 };
      surfaceType = 'water';
    } else {
      groundY = ty;
      normal = computeTerrainNormal(x, z);
      surfaceType =
        hit && !hit.isBridge && hit.dist <= hit.width * 0.5 + 4.8 ? 'dirt' : 'grass';
    }
  }

  // Danger Sign parabolic stunt ramp overrides surface when higher than terrain/road
  let rampBoost = 0;
  if (ramp && ramp.y >= groundY - 0.08) {
    groundY = ramp.y;
    normal = ramp.normal;
    surfaceType = 'ramp';
    rampBoost = ramp.boost;
    guardrailLimit = Infinity;
  }

  return {
    groundY,
    normal,
    surfaceType,
    biome: fallbackBiome,
    distToRoadCenter,
    signedLateralOffset,
    roadWidth,
    roadTangent,
    roadRight,
    roadBanking,
    isBridge,
    isUnderBridge,
    guardrailLimit,
    nearestRoadId,
    nearestSplineT,
    rampBoost,
  };
}

// ---------------------------------------------------------------------------
// Spawn, Events, Speed Traps, Drift Zones, Bonus Boards & Fast Travel Points
// ---------------------------------------------------------------------------

const festivalSpawnSample = getRoadSampleAt('touge_drift_cut', 0.015);
export const FESTIVAL_SPAWN: { position: Vec3; heading: number; biome: BiomeId } = {
  position: {
    x: festivalSpawnSample.pos.x,
    y: festivalSpawnSample.pos.y + 0.35,
    z: festivalSpawnSample.pos.z,
  },
  // Faces straight North through the Horizon Festival Arch toward Mt. Fuji!
  heading: headingFromVector(festivalSpawnSample.tangent.x, festivalSpawnSample.tangent.z),
  biome: 'festival',
};

function buildCheckpointsForRoad(
  roadId: RoadId,
  count: number,
  startT = 0,
  endT = 1
): CheckpointDef[] {
  const road = ROADS[roadId];
  const list: CheckpointDef[] = [];
  for (let i = 0; i < count; i++) {
    const frac = road.closed && startT === 0 && endT === 1
      ? i / count
      : lerp(startT, endT, count > 1 ? i / (count - 1) : 0);
    const s = getRoadSampleAt(roadId, frac);
    list.push({
      index: i,
      position: { x: s.pos.x, y: s.pos.y, z: s.pos.z },
      tangent: { x: s.tangent.x, y: s.tangent.y, z: s.tangent.z },
      width: s.width + 3.0,
      splineT: s.t,
    });
  }
  return list;
}

const grandStart = getMainLoopSample(0.02);
const tougeStart = getRoadSampleAt('touge_drift_cut', 0.06);
const wanganStart = getMainLoopSample(0.09);

export const EVENTS: WorldEventDef[] = [
  {
    id: 'grand_circuit',
    type: 'race',
    name: 'Fuji Horizon Grand Circuit',
    nameZh: '富士地平线环岛大奖赛',
    subtitle: '2 LAPS · ALL 4 BIOMES · 5.8 KM FULL RING',
    biome: 'festival',
    roadId: 'main_loop',
    startPos: { ...grandStart.pos },
    startHeading: headingFromVector(grandStart.tangent.x, grandStart.tangent.z),
    laps: 2,
    checkpoints: buildCheckpointsForRoad('main_loop', 24, 0.02, 1.02),
    rewardCredits: 50000,
    rewardXp: 5000,
  },
  {
    id: 'hakone_drift',
    type: 'drift',
    name: 'Hakone Sakura Touge Drift',
    nameZh: '箱根樱花山道漂移争霸',
    subtitle: 'TECHNICAL HAIRPINS · TARGET 45,000 PTS',
    biome: 'hakone',
    roadId: 'touge_drift_cut',
    startPos: { ...tougeStart.pos },
    startHeading: headingFromVector(tougeStart.tangent.x, tougeStart.tangent.z),
    laps: 1,
    checkpoints: buildCheckpointsForRoad('touge_drift_cut', 12, 0.08, 0.98),
    targetScore: 45000,
    rewardCredits: 35000,
    rewardXp: 3800,
  },
  {
    id: 'wangan_time_attack',
    type: 'time_attack',
    name: 'Shuto Wangan Midnight Sprint',
    nameZh: '首都高湾岸极速计时赛',
    subtitle: 'HIGH-SPEED BAY BRIDGE · BEAT 0:48.0',
    biome: 'wangan',
    roadId: 'main_loop',
    startPos: { ...wanganStart.pos },
    startHeading: headingFromVector(wanganStart.tangent.x, wanganStart.tangent.z),
    laps: 1,
    checkpoints: buildCheckpointsForRoad('main_loop', 10, 0.10, 0.42),
    targetTimeSec: 48,
    rewardCredits: 40000,
    rewardXp: 4200,
  },
];

function makeSpeedTrap(
  id: string,
  name: string,
  nameZh: string,
  roadId: RoadId,
  t: number,
  starTargetsKmh: [number, number, number]
): SpeedTrapDef {
  const s = getRoadSampleAt(roadId, t);
  return {
    id,
    name,
    nameZh,
    biome: s.biome,
    position: { ...s.pos },
    tangent: { ...s.tangent },
    width: s.width + 2,
    starTargetsKmh,
  };
}

export const SPEED_TRAPS: SpeedTrapDef[] = [
  makeSpeedTrap(
    'st_wangan_apex',
    'Wangan Bay Expressway',
    '湾岸大桥极速测速点',
    'main_loop',
    0.22,
    [220, 285, 340]
  ),
  makeSpeedTrap(
    'st_festival_straight',
    'Horizon Festival Straight',
    '嘉年华主直道测速点',
    'main_loop',
    0.035,
    [195, 250, 305]
  ),
  makeSpeedTrap(
    'st_hakone_ridge',
    'Hakone Sky Crest',
    '箱根天际岭测速点',
    'main_loop',
    0.58,
    [165, 215, 265]
  ),
  makeSpeedTrap(
    'st_kyoto_torii',
    'Kyoto Bamboo Corridor',
    '京都竹林鸟居测速点',
    'main_loop',
    0.82,
    [180, 235, 285]
  ),
];

function makeDriftZone(
  id: string,
  name: string,
  nameZh: string,
  roadId: RoadId,
  startT: number,
  endT: number,
  starTargetsPts: [number, number, number]
): DriftZoneDef {
  const startS = getRoadSampleAt(roadId, startT);
  const endS = getRoadSampleAt(roadId, endT);
  return {
    id,
    name,
    nameZh,
    biome: startS.biome,
    roadId,
    startPos: { ...startS.pos },
    endPos: { ...endS.pos },
    startT,
    endT,
    starTargetsPts,
  };
}

export const DRIFT_ZONES: DriftZoneDef[] = [
  makeDriftZone(
    'dz_hakone_touge',
    'Hakone Hairpin Gauntlet',
    '箱根五连发夹弯漂移区',
    'touge_drift_cut',
    0.24,
    0.88,
    [15000, 32000, 55000]
  ),
  makeDriftZone(
    'dz_daikoku_quay',
    'Daikoku PA Drift Oval',
    '大黑埠头海滨漂移区',
    'daikoku_loop',
    0.15,
    0.85,
    [10000, 22000, 38000]
  ),
  makeDriftZone(
    'dz_kyoto_sbends',
    'Kyoto Torii S-Bends',
    '京都竹林S弯漂移区',
    'main_loop',
    0.72,
    0.89,
    [12000, 26000, 44000]
  ),
];

// 20 Smashable Bonus Boards placed along scenic shoulders, apexes, ramps, and shortcuts
interface BoardSeed {
  roadId: RoadId;
  t: number;
  lateralOffset: number;
  kind: 'xp' | 'fast_travel';
  value: number;
}

const BOARD_SEEDS: BoardSeed[] = [
  { roadId: 'main_loop', t: 0.015, lateralOffset: -9.0, kind: 'xp', value: 1000 },
  { roadId: 'main_loop', t: 0.065, lateralOffset: 8.5, kind: 'fast_travel', value: 2500 },
  { roadId: 'main_loop', t: 0.145, lateralOffset: -7.5, kind: 'xp', value: 1500 },
  { roadId: 'main_loop', t: 0.205, lateralOffset: 7.2, kind: 'xp', value: 2000 },
  { roadId: 'main_loop', t: 0.285, lateralOffset: -7.5, kind: 'fast_travel', value: 2500 },
  { roadId: 'main_loop', t: 0.365, lateralOffset: 8.0, kind: 'xp', value: 1500 },
  { roadId: 'main_loop', t: 0.445, lateralOffset: -8.5, kind: 'xp', value: 2500 },
  { roadId: 'main_loop', t: 0.515, lateralOffset: 8.0, kind: 'fast_travel', value: 3000 },
  { roadId: 'main_loop', t: 0.565, lateralOffset: -8.5, kind: 'xp', value: 5000 },
  { roadId: 'main_loop', t: 0.635, lateralOffset: 8.2, kind: 'xp', value: 2000 },
  { roadId: 'main_loop', t: 0.705, lateralOffset: -8.5, kind: 'xp', value: 1500 },
  { roadId: 'main_loop', t: 0.775, lateralOffset: 8.5, kind: 'fast_travel', value: 2500 },
  { roadId: 'main_loop', t: 0.855, lateralOffset: -8.2, kind: 'xp', value: 2000 },
  { roadId: 'main_loop', t: 0.935, lateralOffset: 9.0, kind: 'xp', value: 1000 },
  { roadId: 'touge_drift_cut', t: 0.18, lateralOffset: 6.5, kind: 'xp', value: 1500 },
  { roadId: 'touge_drift_cut', t: 0.42, lateralOffset: -6.5, kind: 'xp', value: 2500 },
  { roadId: 'touge_drift_cut', t: 0.66, lateralOffset: 6.5, kind: 'fast_travel', value: 3000 },
  { roadId: 'touge_drift_cut', t: 0.86, lateralOffset: -6.5, kind: 'xp', value: 5000 },
  { roadId: 'daikoku_loop', t: 0.35, lateralOffset: -8.0, kind: 'xp', value: 2000 },
  { roadId: 'daikoku_loop', t: 0.68, lateralOffset: 8.0, kind: 'xp', value: 3000 },
];

export const BONUS_BOARDS: BonusBoardDef[] = BOARD_SEEDS.map((seed, idx) => {
  const s = getRoadSampleAt(seed.roadId, seed.t);
  const bx = s.pos.x + s.right.x * seed.lateralOffset;
  const bz = s.pos.z + s.right.z * seed.lateralOffset;
  const surf = queryWorldSurface(bx, bz, s.pos.y + 1.0);
  return {
    id: `board_${String(idx + 1).padStart(2, '0')}`,
    kind: seed.kind,
    value: seed.value,
    position: { x: bx, y: surf.groundY, z: bz },
    heading: headingFromVector(s.tangent.x, s.tangent.z),
    biome: s.biome,
  };
});

function makeFastTravel(
  id: string,
  name: string,
  nameZh: string,
  description: string,
  roadId: RoadId,
  t: number
): FastTravelPointDef {
  const s = getRoadSampleAt(roadId, t);
  return {
    id,
    name,
    nameZh,
    biome: s.biome,
    position: { x: s.pos.x, y: s.pos.y + 0.35, z: s.pos.z },
    heading: headingFromVector(s.tangent.x, s.tangent.z),
    description,
  };
}

export const FAST_TRAVEL_POINTS: FastTravelPointDef[] = [
  {
    id: 'ft_festival',
    name: 'Horizon Festival Arena',
    nameZh: '富士地平线嘉年华主场',
    biome: 'festival',
    position: { ...FESTIVAL_SPAWN.position },
    heading: FESTIVAL_SPAWN.heading,
    description: 'Central festival stage, garage pavilion & Mt. Fuji vista',
  },
  makeFastTravel(
    'ft_wangan',
    'Shuto Wangan Bay Bridge',
    '首都高湾岸跨海悬索桥',
    'High-speed coastal expressway suspension span over Tokyo Bay',
    'main_loop',
    0.19
  ),
  makeFastTravel(
    'ft_hakone',
    'Hakone Sakura Summit',
    '箱根樱花峰顶观景台',
    '78m alpine Touge summit overlooking snow-capped Mt. Fuji',
    'main_loop',
    0.55
  ),
  makeFastTravel(
    'ft_kyoto',
    'Kyoto Torii & Bamboo Valley',
    '京都千本鸟居与竹林幽谷',
    'Vermilion Torii gates winding through emerald bamboo S-bends',
    'main_loop',
    0.79
  ),
  makeFastTravel(
    'ft_daikoku',
    'Daikoku Waterfront Drift Meet',
    '大黑埠头海滨车聚漂移广场',
    'Wide bayside car-meet tarmac & open freestyle drift oval',
    'daikoku_loop',
    0.48
  ),
];
