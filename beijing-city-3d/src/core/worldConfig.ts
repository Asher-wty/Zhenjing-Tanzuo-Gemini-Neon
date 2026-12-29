import type { LakeDef, LandmarkDef, RingDef, RingId } from './types';

/**
 * SINGLE SOURCE OF TRUTH FOR ALL BEIJING 3D COORDINATES & TOPOGRAPHY
 *
 * Coordinate System:
 *   Origin (0, 0, 0) = Tiananmen / Chang'an Avenue Center
 *   +X = East  | -X = West
 *   +Z = South | -Z = North
 *   +Y = Up
 */

export const WORLD_BOUNDS = {
  minX: -4200,
  maxX: 4200,
  minZ: -4400,
  maxZ: 3800,
} as const;

/** Approximate real-world scale across the metropolitan rings (1 world unit ≈ 11 meters) */
export const KM_PER_WORLD_UNIT = 0.011;

export const RINGS: RingDef[] = [
  {
    id: 'ring2',
    nameZh: '二环路',
    nameEn: '2nd Ring Road',
    halfWidth: 310,
    northZ: -490,
    southZ: 390,
    cornerRadius: 55,
    width: 16,
    elevation: 0.6,
    color: 0x3b82f6,
    hexColor: '#3b82f6',
    realLengthKm: 32.7,
    nwChamfer: 35,
  },
  {
    id: 'ring3',
    nameZh: '三环路',
    nameEn: '3rd Ring Road',
    halfWidth: 540,
    northZ: -690,
    southZ: 570,
    cornerRadius: 85,
    width: 18,
    elevation: 0.8,
    color: 0x06b6d4,
    hexColor: '#06b6d4',
    realLengthKm: 48.3,
  },
  {
    id: 'ring4',
    nameZh: '四环路',
    nameEn: '4th Ring Road',
    halfWidth: 820,
    northZ: -960,
    southZ: 820,
    cornerRadius: 115,
    width: 20,
    elevation: 1.0,
    color: 0x10b981,
    hexColor: '#10b981',
    realLengthKm: 65.3,
  },
  {
    id: 'ring5',
    nameZh: '五环路',
    nameEn: '5th Ring Road',
    halfWidth: 1180,
    northZ: -1300,
    southZ: 1150,
    cornerRadius: 160,
    width: 20,
    elevation: 1.2,
    color: 0xf59e0b,
    hexColor: '#f59e0b',
    realLengthKm: 98.6,
  },
  {
    id: 'ring6',
    nameZh: '六环路',
    nameEn: '6th Ring Road',
    halfWidth: 1680,
    northZ: -1780,
    southZ: 1620,
    cornerRadius: 230,
    width: 22,
    elevation: 1.4,
    color: 0xef4444,
    hexColor: '#ef4444',
    realLengthKm: 187.6,
  },
];

export const RING_MAP: Record<RingId, RingDef> = {
  ring2: RINGS[0],
  ring3: RINGS[1],
  ring4: RINGS[2],
  ring5: RINGS[3],
  ring6: RINGS[4],
};

/**
 * Beijing's lakes, moats, and rivers.
 * Every polygon is strictly simple (non-self-intersecting, no holes) so ShapeGeometry works directly.
 * Forbidden City Moat is split into 5 clean channels around the palace walls & central causeway.
 */
export const LAKES: LakeDef[] = [
  // Forbidden City Moat (筒子河)
  {
    id: 'forbidden-moat-north',
    nameZh: '筒子河北段',
    kind: 'moat',
    waterLevel: -0.25,
    points: [
      [-126, -271],
      [126, -271],
      [126, -254],
      [-126, -254],
    ],
  },
  {
    id: 'forbidden-moat-west',
    nameZh: '筒子河西段',
    kind: 'moat',
    waterLevel: -0.25,
    points: [
      [-126, -254],
      [-108, -254],
      [-108, -46],
      [-126, -46],
    ],
  },
  {
    id: 'forbidden-moat-east',
    nameZh: '筒子河东段',
    kind: 'moat',
    waterLevel: -0.25,
    points: [
      [108, -254],
      [126, -254],
      [126, -46],
      [108, -46],
    ],
  },
  {
    id: 'forbidden-moat-south-w',
    nameZh: '筒子河南西段',
    kind: 'moat',
    waterLevel: -0.25,
    points: [
      [-108, -62],
      [-20, -62],
      [-20, -46],
      [-108, -46],
    ],
  },
  {
    id: 'forbidden-moat-south-e',
    nameZh: '筒子河南东段',
    kind: 'moat',
    waterLevel: -0.25,
    points: [
      [20, -62],
      [108, -62],
      [108, -46],
      [20, -46],
    ],
  },
  // Shichahai / Houhai (什刹海)
  {
    id: 'shichahai',
    nameZh: '什刹海',
    kind: 'lake',
    waterLevel: -0.35,
    points: [
      [-235, -438],
      [-175, -445],
      [-115, -425],
      [-70, -395],
      [-82, -365],
      [-135, -372],
      [-190, -392],
      [-245, -408],
    ],
  },
  // Beihai Lake (北海) — encloses Qionghua Island at (-185, -310)
  {
    id: 'beihai-lake',
    nameZh: '北海',
    kind: 'lake',
    waterLevel: -0.35,
    points: [
      [-248, -342],
      [-212, -366],
      [-148, -364],
      [-116, -330],
      [-118, -274],
      [-152, -242],
      [-214, -242],
      [-252, -280],
    ],
  },
  // Zhongnanhai (中南海)
  {
    id: 'zhongnanhai',
    nameZh: '中南海',
    kind: 'lake',
    waterLevel: -0.35,
    points: [
      [-244, -222],
      [-170, -225],
      [-146, -182],
      [-150, -108],
      [-162, -52],
      [-228, -55],
      [-248, -112],
      [-246, -172],
    ],
  },
  // Kunming Lake at Summer Palace (昆明湖) — encloses Nanhu Island at (-915, -875)
  {
    id: 'kunming-lake',
    nameZh: '昆明湖',
    kind: 'lake',
    waterLevel: -0.35,
    points: [
      [-1088, -965],
      [-1020, -996],
      [-925, -998],
      [-845, -968],
      [-826, -895],
      [-842, -818],
      [-910, -778],
      [-1005, -792],
      [-1082, -848],
      [-1108, -912],
    ],
  },
  // Olympic Forest Park Lake (奥海)
  {
    id: 'olympic-forest-lake',
    nameZh: '奥林匹克森林公园奥海',
    kind: 'lake',
    waterLevel: -0.35,
    points: [
      [-135, -1128],
      [-72, -1158],
      [25, -1152],
      [118, -1132],
      [142, -1085],
      [98, -1042],
      [12, -1032],
      [-85, -1045],
      [-142, -1082],
    ],
  },
  // Chaoyang Park Lake (朝阳公园湖)
  {
    id: 'chaoyang-park-lake',
    nameZh: '朝阳公园湖',
    kind: 'lake',
    waterLevel: -0.35,
    points: [
      [612, -432],
      [685, -442],
      [732, -392],
      [726, -322],
      [675, -286],
      [614, -304],
      [598, -368],
    ],
  },
  // Yuyuantan Lake (玉渊潭)
  {
    id: 'yuyuantan-lake',
    nameZh: '玉渊潭',
    kind: 'lake',
    waterLevel: -0.35,
    points: [
      [-516, -112],
      [-468, -124],
      [-416, -108],
      [-412, -62],
      [-458, -46],
      [-518, -58],
    ],
  },
  // Yongding River West Channel (永定河)
  {
    id: 'yongding-river',
    nameZh: '永定河',
    kind: 'river',
    waterLevel: -0.45,
    points: [
      [-1355, -520],
      [-1295, -520],
      [-1285, -140],
      [-1298, 260],
      [-1272, 760],
      [-1215, 1380],
      [-1285, 1390],
      [-1342, 760],
      [-1365, 260],
      [-1355, -140],
    ],
  },
  // Tongzhou Grand Canal (京杭大运河通州段)
  {
    id: 'tongzhou-grand-canal',
    nameZh: '通州大运河',
    kind: 'river',
    waterLevel: -0.4,
    points: [
      [1520, -560],
      [1585, -550],
      [1600, -80],
      [1618, 280],
      [1650, 760],
      [1585, 768],
      [1552, 280],
      [1535, -80],
    ],
  },
];

// ---------------------------------------------------------------------------
// Deterministic Mathematical Helpers for Topography & Great Wall Ridge
// ---------------------------------------------------------------------------

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** Compactly supported C2 bell kernel: 1 at center, 0 outside ellipse (rx, rz) */
function compactHill(
  x: number,
  z: number,
  cx: number,
  cz: number,
  rx: number,
  rz: number,
  height: number
): number {
  const dx = (x - cx) / rx;
  const dz = (z - cz) / rz;
  const r2 = dx * dx + dz * dz;
  if (r2 >= 1) return 0;
  const k = 1 - r2;
  return height * k * k * k;
}

/** Deterministic trigonometric ridged terrain noise (fast, continuous, artifact-free) */
function ridgedMountainNoise(x: number, z: number): number {
  const n1 = Math.sin(x * 0.0029 + z * 0.0018) * Math.cos(z * 0.0026 - x * 0.0014);
  const n2 = Math.sin(x * 0.0063 - z * 0.0049 + 1.3) * Math.cos(x * 0.0038 + z * 0.0057);
  const n3 = Math.sin(x * 0.0135 + z * 0.0112 + 2.7) * Math.cos(z * 0.0148 - x * 0.0091);
  const r1 = 1 - Math.abs(n1);
  const r2 = 1 - Math.abs(n2);
  const r3 = 1 - Math.abs(n3);
  return r1 * r1 * 0.56 + r2 * r2 * 0.30 + r3 * r3 * 0.14;
}

/**
 * Exact Z coordinate of the Great Wall main ridge spine for any x in [-1850, 1850].
 * Engineered to pass precisely through Badaling (-320, -2260) and Mutianyu (760, -2340).
 */
export function getGreatWallZ(x: number): number {
  const u = x + 320;
  return (
    -2270 -
    85 * Math.sin(u * 0.00145) +
    25 * Math.sin(u * 0.0027) +
    10 * Math.cos(u * 0.0055)
  );
}

// Precompute lake bounding boxes for fast terrain depression & exclusion queries
interface LakeBounds {
  lake: LakeDef;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

const LAKE_BOUNDS: LakeBounds[] = LAKES.map((lake) => {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const [px, pz] of lake.points) {
    if (px < minX) minX = px;
    if (px > maxX) maxX = px;
    if (pz < minZ) minZ = pz;
    if (pz > maxZ) maxZ = pz;
  }
  return { lake, minX, maxX, minZ, maxZ };
});

function pointInPolygon(x: number, z: number, pts: Array<[number, number]>): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i][0];
    const zi = pts[i][1];
    const xj = pts[j][0];
    const zj = pts[j][1];
    const intersect =
      zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function distSqToSegment(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number
): number {
  const abx = bx - ax;
  const abz = bz - az;
  const apx = px - ax;
  const apz = pz - az;
  const abLenSq = abx * abx + abz * abz;
  const t = abLenSq > 1e-9 ? Math.max(0, Math.min(1, (apx * abx + apz * abz) / abLenSq)) : 0;
  const cx = ax + t * abx;
  const cz = az + t * abz;
  const dx = px - cx;
  const dz = pz - cz;
  return dx * dx + dz * dz;
}

function distToPolygonEdges(x: number, z: number, pts: Array<[number, number]>): number {
  let minDistSq = Infinity;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const d2 = distSqToSegment(x, z, pts[j][0], pts[j][1], pts[i][0], pts[i][1]);
    if (d2 < minDistSq) minDistSq = d2;
  }
  return Math.sqrt(minDistSq);
}

/**
 * Deterministic continuous heightfield for all of Beijing:
 * - Flat y = 0 across the central Beijing plain & Rings 2–6
 * - Imperial hills: Jingshan (peak 26), Beihai Qionghua Island (peak 18),
 *   Longevity Hill (peak 48), Olympic Yangshan (peak 22), Kunming Nanhu Island (peak 4.5)
 * - Western Hills (Xishan / Fragrant Hills ~160–320m west of x = -1180)
 * - Yanshan Mountains & Great Wall scenic ridge (rising north of z = -1820 up to 380m+)
 * - Shallow smooth depressions (-2.6m) inside lakes & canals
 */
export function getTerrainHeight(x: number, z: number): number {
  let h = 0;

  // 1. Lake basin depressions (fast AABB rejected)
  for (let i = 0; i < LAKE_BOUNDS.length; i++) {
    const lb = LAKE_BOUNDS[i];
    if (x < lb.minX || x > lb.maxX || z < lb.minZ || z > lb.maxZ) continue;
    if (pointInPolygon(x, z, lb.lake.points)) {
      const edgeDist = distToPolygonEdges(x, z, lb.lake.points);
      const bankFactor = smoothstep(0, 14, edgeDist);
      const depth = lb.lake.kind === 'moat' ? -2.2 : -2.8;
      h = Math.min(h, depth * (0.35 + 0.65 * bankFactor));
      break;
    }
  }

  // 2. Imperial park hills & lake islands (compact support = zero bleed onto nearby roads!)
  // Jingshan Hill (景山): cleanly north of Forbidden City north moat (-271)
  h += compactHill(x, z, 0, -315, 64, 41, 26);

  // Beihai Qionghua Island (北海琼华岛): rises out of Beihai Lake
  const qionghua = compactHill(x, z, -185, -310, 40, 36, 20.8);
  if (qionghua > 0) {
    h = Math.max(h, qionghua - 2.8);
  }

  // Kunming Lake Nanhu Island (南湖岛): destination of the 17-Arch Bridge
  const nanhu = compactHill(x, z, -918, -875, 28, 24, 7.2);
  if (nanhu > 0) {
    h = Math.max(h, nanhu - 2.6);
  }

  // Summer Palace Longevity Hill (万寿山)
  h += compactHill(x, z, -960, -1055, 118, 66, 48);

  // Olympic Forest Park Yangshan (奥森仰山)
  h += compactHill(x, z, 0, -1210, 125, 68, 22);

  // 3. Western Hills (西山 / 香山) — sculpted cleanly around Yongding River valley & Ring 6 West corridor
  // Foothill edge curves east in NW (-1240 around Fragrant Hills) and retreats west of Yongding River (-1395)
  const shougangCutout =
    210 * Math.exp(-((z - 80) * (z - 80)) / (2 * 440 * 440));
  const westEdgeX = -1240 - shougangCutout + 75 * Math.sin(z * 0.0018);

  // Smoothly carve a flat scenic highway valley along Ring 6 West/NW (x=-1680) so Ring 6 never climbs cliffs
  const ring6Dist = distToRoundedRectBorder(x, z, RING_MAP.ring6);
  const ring6ValleyMask = smoothstep(34, 152, ring6Dist);

  // Keep Yongding River valley floor flat so the western river flows smoothly at waterLevel
  let yongdingValleyMask = 1;
  if (x > -1470 && x < -1160 && z > -640 && z < 1500) {
    const ydCenterX = -1322 + 32 * smoothstep(260, 1380, z);
    const ydDist = Math.abs(x - ydCenterX);
    const ydZFade = smoothstep(-640, -510, z) * (1 - smoothstep(1380, 1500, z));
    const carved = smoothstep(46, 138, ydDist);
    yongdingValleyMask = 1 - ydZFade * (1 - carved);
  }
  const westernCorridorMask = ring6ValleyMask * yongdingValleyMask;

  if (x < westEdgeX) {
    const westBlend = smoothstep(westEdgeX, westEdgeX - 480, x);
    // Keep southern outer plain gently rolling while NW/W Xishan soars
    const latBoost = smoothstep(1400, -400, z);
    const noise = ridgedMountainNoise(x * 0.95, z * 0.95);
    const xishanH =
      (westBlend * (45 + 245 * noise) * (0.35 + 0.65 * latBoost) +
        smoothstep(westEdgeX - 420, -2600, x) * (95 + 115 * noise)) *
      westernCorridorMask;
    h = Math.max(h, xishanH);
  }

  // Fragrant Hills iconic Xianglu Peak (香炉峰) around (-1420, -880) -> ~160m (well inside Ring 6 valley)
  const fragrantPeak = compactHill(x, z, -1420, -880, 235, 225, 118) * ring6ValleyMask;
  if (fragrantPeak > 0) {
    h = Math.max(
      h,
      h * 0.55 + (fragrantPeak + 44 * smoothstep(-1220, -1420, x)) * westernCorridorMask
    );
  }

  // 4. Yanshan Mountains (燕山山脉) & Continuous Great Wall Ridge — begins cleanly north of Ring 6 (z = -1780)
  if (z < -1815) {
    const northBlend = smoothstep(-1815, -2140, z);
    const gwZ = getGreatWallZ(x);
    const distFromRidge = Math.abs(z - gwZ);

    // Sculpted mountain ridge crest right along the Great Wall spine
    const ridgeProfile = Math.exp(-(distFromRidge * distFromRidge) / (2 * 165 * 165));
    const ridgeUndulation =
      0.55 +
      0.26 * Math.sin(x * 0.0031 + 0.8) +
      0.19 * Math.cos(x * 0.0074 - 0.5);

    // Dramatic strategic valley pass dip at Juyongguan (-680, -2080)
    const passDistSq = (x + 680) * (x + 680) + (z + 2080) * (z + 2080);
    const juyongPassDip = 1 - 0.45 * Math.exp(-passDistSq / (2 * 130 * 130));

    const ridgeElevation = (128 + 118 * ridgeUndulation) * ridgeProfile * juyongPassDip;

    // General Yanshan mountain massif & towering northern backdrop peaks behind the Wall
    const noise = ridgedMountainNoise(x * 1.05 + 400, z * 1.05 - 200);
    const massifH = northBlend * (42 + 195 * noise) * juyongPassDip;
    const farNorthBackdrop =
      smoothstep(gwZ - 80, gwZ - 950, z) * (120 + 185 * ridgedMountainNoise(x * 0.72, z * 0.82));

    const yanshanH = Math.max(massifH, ridgeElevation * northBlend) + farNorthBackdrop;
    h = Math.max(h, yanshanH);
  }

  return h;
}

/**
 * Generates a deterministic 3D spine for the Great Wall along the Yanshan Mountain ridge
 * spanning x in [-1850, 1850].
 */
export function getGreatWallSpine(samples = 180): Array<[number, number, number]> {
  const pts: Array<[number, number, number]> = [];
  const startX = -1850;
  const endX = 1850;
  for (let i = 0; i <= samples; i++) {
    const t = i / samples;
    const x = startX + (endX - startX) * t;
    const z = getGreatWallZ(x);
    const y = getTerrainHeight(x, z);
    pts.push([x, y, z]);
  }
  return pts;
}

/**
 * Generates the Juyongguan strategic fortress pass branch spur looping south from the main
 * ridge around (-500) down through Juyongguan Pass (-680, -2080) and back to (-900).
 */
export function getGreatWallSpur(samples = 48): Array<[number, number, number]> {
  const pts: Array<[number, number, number]> = [];
  const xStart = -490;
  const xEnd = -910;
  for (let i = 0; i <= samples; i++) {
    const t = i / samples;
    const x = xStart + (xEnd - xStart) * t;
    const baseZ = getGreatWallZ(x);
    const loopBulge = Math.sin(t * Math.PI);
    const z = baseZ + 175 * loopBulge * loopBulge;
    const y = getTerrainHeight(x, z);
    pts.push([x, y, z]);
  }
  return pts;
}

// ---------------------------------------------------------------------------
// Ring Road Polyline Generator (Uniformly Resampled Rounded Rectangle + NW Chamfer)
// ---------------------------------------------------------------------------

const ringPolylineCache = new Map<string, Array<[number, number]>>();

/**
 * Returns a closed clockwise [x, z] polyline for a Beijing Ring Road with rounded corners
 * and optional historical Northwest chamfer (Xizhimen on 2nd Ring).
 */
export function getRingPolyline(ring: RingDef, segments = 160): Array<[number, number]> {
  const cacheKey = `${ring.id}:${segments}`;
  const cached = ringPolylineCache.get(cacheKey);
  if (cached) return cached;

  const { halfWidth: hw, northZ: nz, southZ: sz, cornerRadius: r } = ring;
  const raw: Array<[number, number]> = [];

  const addArc = (
    cx: number,
    cz: number,
    rad: number,
    startAng: number,
    endAng: number,
    steps: number
  ) => {
    for (let i = 0; i <= steps; i++) {
      const a = startAng + ((endAng - startAng) * i) / steps;
      raw.push([cx + Math.cos(a) * rad, cz + Math.sin(a) * rad]);
    }
  };

  // Clockwise starting at NW corner going East along North edge:
  // Note: in (x, z) with +X right and +Z down (South):
  //   angle -PI/2 = North (0, -1)
  //   angle 0     = East  (1, 0)
  //   angle +PI/2 = South (0, 1)
  //   angle PI    = West  (-1, 0)

  const ch = ring.nwChamfer ?? 0;

  // 1. NW corner (optional chamfered Xizhimen cut)
  if (ch > 0) {
    const cRad = Math.max(18, r * 0.5);
    // West side approach to chamfer
    addArc(-hw + cRad, nz + r + ch, cRad, Math.PI, Math.PI * 1.25, 8);
    // Chamfer diagonal into north side
    addArc(-hw + r + ch, nz + cRad, cRad, Math.PI * 1.25, Math.PI * 1.5, 8);
  } else {
    addArc(-hw + r, nz + r, r, Math.PI, Math.PI * 1.5, 16);
  }

  // 2. NE corner
  addArc(hw - r, nz + r, r, -Math.PI * 0.5, 0, 16);

  // 3. SE corner
  addArc(hw - r, sz - r, r, 0, Math.PI * 0.5, 16);

  // 4. SW corner
  addArc(-hw + r, sz - r, r, Math.PI * 0.5, Math.PI, 16);

  // Close loop
  raw.push([raw[0][0], raw[0][1]]);

  // Compute cumulative arc length and resample uniformly
  const cumLen: number[] = [0];
  let totalLen = 0;
  for (let i = 1; i < raw.length; i++) {
    const dx = raw[i][0] - raw[i - 1][0];
    const dz = raw[i][1] - raw[i - 1][1];
    totalLen += Math.hypot(dx, dz);
    cumLen.push(totalLen);
  }

  const resampled: Array<[number, number]> = [];
  let segIdx = 0;
  for (let i = 0; i < segments; i++) {
    const targetDist = (totalLen * i) / segments;
    while (segIdx < cumLen.length - 2 && cumLen[segIdx + 1] < targetDist) {
      segIdx++;
    }
    const segStart = cumLen[segIdx];
    const segEnd = cumLen[segIdx + 1];
    const frac = segEnd > segStart ? (targetDist - segStart) / (segEnd - segStart) : 0;
    const x = raw[segIdx][0] + (raw[segIdx + 1][0] - raw[segIdx][0]) * frac;
    const z = raw[segIdx][1] + (raw[segIdx + 1][1] - raw[segIdx][1]) * frac;
    resampled.push([x, z]);
  }

  ringPolylineCache.set(cacheKey, resampled);
  return resampled;
}

// ---------------------------------------------------------------------------
// 32 Iconic Beijing Landmarks (Exact Non-Overlapping Coordinates)
// ---------------------------------------------------------------------------

const badalingZ = getGreatWallZ(-320);
const mutianyuZ = getGreatWallZ(760);

export const LANDMARKS: LandmarkDef[] = [
  // ==================== IMPERIAL & CENTRAL AXIS ====================
  {
    id: 'tiananmen',
    nameZh: '天安门城楼',
    nameEn: 'Tiananmen Rostrum',
    category: 'imperial',
    position: [0, 0, -28],
    cameraOffset: [42, 34, 88],
    radius: 44,
    ring: '二环内 · 中轴核心',
    descriptionZh:
      '明清皇城正门，始建于永乐十五年（1417年），重檐歇山琉璃瓦顶配红墙五阙与汉白玉金水桥，为北京中轴线最具象征意义的起点地标。',
    facts: ['始建于1417年', '重檐歇山鎏金屋顶', '五孔汉白玉金水桥与双华表'],
    priority: 1,
  },
  {
    id: 'tiananmen-square',
    nameZh: '天安门广场',
    nameEn: 'Tiananmen Square',
    category: 'imperial',
    position: [0, 0, 35],
    cameraOffset: [88, 62, 118],
    radius: 65,
    ring: '二环内 · 中轴核心',
    descriptionZh:
      '世界最大的城市中心广场之一，人民英雄纪念碑巍然耸立中轴之上，西临人民大会堂，东接中国国家博物馆。',
    facts: ['面积约44万平方米', '人民英雄纪念碑高37.94米', '东西对称礼制格局'],
    priority: 2,
  },
  {
    id: 'forbidden-city',
    nameZh: '故宫紫禁城',
    nameEn: 'The Forbidden City',
    category: 'imperial',
    position: [0, 0, -155],
    cameraOffset: [165, 118, 175],
    radius: 130,
    ring: '二环内 · 皇城中轴',
    descriptionZh:
      '明清两代皇家宫殿建筑群，中轴严格对称，以太和殿三台须弥座与重檐庑殿顶为尊，四角角楼飞檐叠翠，四周筒子河环绕。',
    facts: ['占地72万平方米 · 980座建筑', '太和殿为最高等级重檐庑殿顶', '世界文化遗产 · 1987'],
    priority: 1,
  },
  {
    id: 'jingshan',
    nameZh: '景山万春亭',
    nameEn: 'Jingshan Park & Wanchun Pavilion',
    category: 'imperial',
    position: [0, getTerrainHeight(0, -315), -315],
    cameraOffset: [78, 52, 84],
    radius: 75,
    ring: '二环内 · 中轴制高点',
    descriptionZh:
      '北京老城中轴线最高点，五座御亭依山脊排列，中央三重檐万春亭俯瞰整座紫禁城金色殿宇与京华天际线。',
    facts: ['明清老城中轴最高峰', '五方亭对称布局', '俯瞰故宫全景绝佳视角'],
    priority: 2,
  },
  {
    id: 'beihai',
    nameZh: '北海公园白塔',
    nameEn: 'Beihai Park White Dagoba',
    category: 'garden',
    position: [-185, getTerrainHeight(-185, -310), -310],
    cameraOffset: [95, 58, 95],
    radius: 95,
    ring: '二环内 · 皇家苑囿',
    descriptionZh:
      '中国现存历史最悠久、保存最完整的古典皇家园林之一，琼华岛巅藏式白塔倒映碧波，与永安桥构成经典画卷。',
    facts: ['始建于辽金时期 · 距今近千年', '白塔高35.9米', '“一池三山”古典造园范式'],
    priority: 2,
  },
  {
    id: 'drum-bell',
    nameZh: '鼓楼与钟楼',
    nameEn: 'Drum & Bell Towers',
    category: 'imperial',
    position: [0, 0, -455],
    cameraOffset: [68, 48, 76],
    radius: 45,
    ring: '二环内 · 中轴北端',
    descriptionZh:
      '元明清三代京城报时中心，“暮鼓晨钟”回荡胡同四合院之间，红墙重檐鼓楼与灰石拱券钟楼南北相望。',
    facts: ['元大都中心台遗址延续', '鼓楼高46.7米 · 钟楼高47.9米', '传统中轴线北端点'],
    priority: 2,
  },
  {
    id: 'qianmen',
    nameZh: '正阳门与箭楼',
    nameEn: 'Qianmen Gate & Arrow Tower',
    category: 'imperial',
    position: [0, 0, 140],
    cameraOffset: [65, 42, 74],
    radius: 42,
    ring: '二环内 · 内城正南门',
    descriptionZh:
      '明清北京内城九门之首，正阳门城楼与箭楼南北峙立，绿琉璃剪边灰瓦尽显古都雄姿。',
    facts: ['俗称“前门”', '城楼高42米 · 老北京最高城门', '大栅栏历史商业街区门户'],
    priority: 3,
  },
  {
    id: 'temple-of-heaven',
    nameZh: '天坛祈年殿',
    nameEn: 'Temple of Heaven',
    category: 'imperial',
    position: [95, 0, 250],
    cameraOffset: [95, 62, 108],
    radius: 95,
    ring: '二环内 · 南城祭天圣地',
    descriptionZh:
      '明清帝王祭天祈谷之坛，祈年殿以三层汉白玉祈谷坛承托三重檐宝蓝琉璃攒尖顶，蕴含“天圆地方”东方宇宙观。',
    facts: ['占地273万平方米 · 故宫四倍', '全木结构无大梁柱网', '世界文化遗产 · 1998'],
    priority: 1,
  },
  {
    id: 'yongdingmen',
    nameZh: '永定门城楼',
    nameEn: 'Yongdingmen Gate',
    category: 'imperial',
    position: [0, 0, 365],
    cameraOffset: [58, 38, 72],
    radius: 38,
    ring: '南二环 · 中轴南起点',
    descriptionZh:
      '明清外城正中南门，亦是7.8公里北京传统中轴线的南端起点，与北端钟鼓楼遥相呼应。',
    facts: ['外城七门中规模最大', '传统中轴线南端起点', '2004年复建重现古都礼序'],
    priority: 3,
  },
  {
    id: 'ncpa',
    nameZh: '国家大剧院',
    nameEn: 'National Centre for the Performing Arts',
    category: 'modern',
    position: [-112, 0, 22],
    cameraOffset: [-68, 46, 86],
    radius: 52,
    ring: '二环内 · 西长安街',
    descriptionZh:
      '法国建筑师保罗·安德鲁设计的钛金属与玻璃半椭球体“水上明珠”，静卧镜面人工湖中，古今建筑隔街对话。',
    facts: ['东西长212.2米 · 高46.68米', '18,000余块钛金属板构成壳体', '水下玻璃廊道步入剧院'],
    priority: 2,
  },

  // ==================== MODERN CBD, OLYMPIC & DISTRICTS ====================
  {
    id: 'china-zun',
    nameZh: '中国尊 (中信大厦)',
    nameEn: 'China Zun (CITIC Tower)',
    category: 'modern',
    position: [565, 22, 12],
    cameraOffset: [-265, 118, 285],
    radius: 45,
    ring: '东三环 · 国贸CBD',
    descriptionZh:
      '北京第一高楼，灵感源自中国古代青铜礼器“尊”，束腰微弧、顶底外张，斜交网格幕墙在夜幕下绽放流光塔冠。',
    facts: ['建筑高度528米 · 北京天际线之巅', '仿古青铜“尊”形体比例', '地上108层超级摩天大楼'],
    priority: 1,
  },
  {
    id: 'cctv-hq',
    nameZh: '中央广播电视总台总部',
    nameEn: 'CCTV Headquarters',
    category: 'modern',
    position: [555, 14, -78],
    cameraOffset: [152, 76, -142],
    radius: 50,
    ring: '东三环 · 国贸CBD',
    descriptionZh:
      '雷姆·库哈斯设计的三维连续折叠悬挑环体地标，两座6度倾斜塔楼于高空直角合龙，构成世界建筑史上极具辨识度的立体雕塑。',
    facts: ['高234米 · 75米高空L型悬挑', '非均匀斜交网格结构幕墙', '东三环最具辨识度现代地标'],
    priority: 1,
  },
  {
    id: 'guomao-cbd',
    nameZh: '国贸 CBD 建筑群',
    nameEn: 'Guomao CBD Skyline',
    category: 'modern',
    position: [510, 18, 28],
    cameraOffset: [-305, 138, 315],
    radius: 110,
    ring: '东三环 · 商务核心区',
    descriptionZh:
      '首都现代化国际商务核心，集结中国尊、国贸三期A/B座、银泰中心与CCTV总部，夜幕降临车水马龙与摩天灯幕交相辉映。',
    facts: ['跨越东三环与长安街东延线', '国贸三期A座高330米', '世界级金融与跨国总部集群'],
    priority: 2,
  },
  {
    id: 'galaxy-soho',
    nameZh: '银河 SOHO',
    nameEn: 'Galaxy SOHO',
    category: 'modern',
    position: [340, 0, -120],
    cameraOffset: [86, 56, 86],
    radius: 48,
    ring: '东二环 · 朝阳门',
    descriptionZh:
      '扎哈·哈迪德设计的流线型有机建筑综合体，四座连绵起伏的纯白铝板体量以空中连桥柔和贯通，宛若梯田层叠。',
    facts: ['扎哈·哈迪德标志性曲面建筑', '360度无转角连续流动空间', '夜间水平灯带勾勒未来感轮廓'],
    priority: 3,
  },
  {
    id: 'wangjing-soho',
    nameZh: '望京 SOHO',
    nameEn: 'Wangjing SOHO',
    category: 'modern',
    position: [780, 0, -880],
    cameraOffset: [115, 78, 125],
    radius: 60,
    ring: '东北四至五环 · 望京',
    descriptionZh:
      '三座如流云山峦般流线挺拔的纯白曲面塔楼，迎接来自首都机场的旅客，成为北京东北部最具活力的科创门户。',
    facts: ['最高塔楼200米', '三座流线体量如“山水鹅卵石”', '首都机场高速进入京城第一门户'],
    priority: 2,
  },
  {
    id: 'birds-nest',
    nameZh: '国家体育场 · 鸟巢',
    nameEn: "Bird's Nest National Stadium",
    category: 'modern',
    position: [68, 0, -825],
    cameraOffset: [162, 112, 178],
    radius: 80,
    ring: '北四环 · 奥林匹克公园',
    descriptionZh:
      '世界唯一“双奥”开闭幕式主场馆，编织状钢结构马鞍形巨碗气势磅礴，夜间朱红内胆透射璀璨华光。',
    facts: ['2008夏奥 & 2022冬奥开闭幕式主场馆', '用钢量4.2万吨编织网壳', '可容纳9.1万名观众'],
    priority: 1,
  },
  {
    id: 'water-cube',
    nameZh: '国家游泳中心 · 水立方',
    nameEn: 'Water Cube / Ice Cube',
    category: 'modern',
    position: [-68, 0, -825],
    cameraOffset: [-125, 76, 132],
    radius: 62,
    ring: '北四环 · 奥林匹克公园',
    descriptionZh:
      '以泡沫气泡几何构筑的ETFE膜结构晶莹方盒，与圆形“鸟巢”共构“天圆地方”，夜色中流转冰蓝与紫罗兰幻彩。',
    facts: ['3000余个ETFE充气膜气枕', '夏奥泳池变身冬奥“冰立方”', '中轴线北延标志性双子馆'],
    priority: 2,
  },
  {
    id: 'olympic-tower',
    nameZh: '北京奥林匹克塔',
    nameEn: 'Beijing Olympic Tower',
    category: 'modern',
    position: [0, 0, -945],
    cameraOffset: [138, 122, 162],
    radius: 50,
    ring: '北四至五环 · 奥森中轴',
    descriptionZh:
      '由五座高低错落的独立塔体组合成“生命之树”，顶冠悬挑圆盘与五环标志矗立中轴北端，遥望奥海与燕山。',
    facts: ['塔高246.8米', '五座独立塔柱象征奥运五环', '中轴北延线观景地标'],
    priority: 2,
  },
  {
    id: 'cctv-tower',
    nameZh: '中央广播电视塔',
    nameEn: 'Central Radio & TV Tower',
    category: 'modern',
    position: [-568, 0, -95],
    cameraOffset: [108, 92, 112],
    radius: 42,
    ring: '西三环 · 玉渊潭畔',
    descriptionZh:
      '矗立西三环与玉渊潭湖畔的经典京西高塔，宫灯式观景球楼融合东方意蕴与现代电视塔工程之美。',
    facts: ['塔总高405米（含天线桅杆）', '238米露天环形观景台', '玉渊潭樱花映塔经典景致'],
    priority: 2,
  },
  {
    id: 'financial-street',
    nameZh: '北京金融街',
    nameEn: 'Beijing Financial Street',
    category: 'modern',
    position: [-360, 0, -25],
    cameraOffset: [-110, 82, 118],
    radius: 70,
    ring: '西二环 · 金融核心',
    descriptionZh:
      '中国金融决策与资本管理核心区，厚重石材与镜面玻璃总部楼宇整齐林立于西二环内侧。',
    facts: ['国家金融管理中心', '汇聚央行及国有大行总部', '典雅庄重的现代金融建筑风貌'],
    priority: 3,
  },
  {
    id: 'zhongguancun',
    nameZh: '中关村与高校区',
    nameEn: 'Zhongguancun & Universities',
    category: 'modern',
    position: [-560, 0, -760],
    cameraOffset: [125, 86, 130],
    radius: 95,
    ring: '西北四环 · 海淀科创',
    descriptionZh:
      '“中国硅谷”与百年学府交汇之地，科技摩天楼宇毗邻清华二校门与北大未名湖博雅塔。',
    facts: ['中国首个国家级高新区', '毗邻清华大学与北京大学', '人工智能与前沿科技高地'],
    priority: 2,
  },
  {
    id: 'shougang',
    nameZh: '首钢园与滑雪大跳台',
    nameEn: 'Shougang Park & Big Air',
    category: 'modern',
    position: [-1220, 0, 30],
    cameraOffset: [115, 76, 125],
    radius: 90,
    ring: '西五至六环 · 石景山',
    descriptionZh:
      '百年钢铁工业遗存华丽转身冬奥地标，“雪飞天”滑雪大跳台以敦煌飞天飘带曲线腾跃于冷却塔群之间。',
    facts: ['世界首座永久保留的滑雪大跳台', '工业冷却塔与冰雪赛道奇观融合', '永定河畔京西新地标'],
    priority: 2,
  },
  {
    id: 'tongzhou',
    nameZh: '城市副中心 · 运河商务区',
    nameEn: 'Tongzhou Sub-Center',
    category: 'modern',
    position: [1460, 0, 110],
    cameraOffset: [-140, 95, 145],
    radius: 110,
    ring: '东五至六环 · 通州大运河',
    descriptionZh:
      '京杭大运河北首崭新崛起的滨水摩天群，千载漕运古韵与绿色智慧城市天际线在此交融。',
    facts: ['北京城市副中心核心滨水区', '坐落京杭大运河五河交汇处', '长安街东延线终点新门户'],
    priority: 2,
  },

  // ==================== ROYAL GARDENS & WESTERN HILLS ====================
  {
    id: 'summer-palace',
    nameZh: '颐和园 · 佛香阁',
    nameEn: 'Summer Palace',
    category: 'garden',
    position: [-960, 0, -980],
    cameraOffset: [155, 92, 185],
    radius: 185,
    ring: '西北四至五环 · 三山五园',
    descriptionZh:
      '清代皇家园林巅峰之作，万寿山巅三层八角佛香阁凌空俯瞰昆明湖烟波，长廊蜿蜒水岸，十七孔桥飞跨南湖岛。',
    facts: ['占地约3平方公里 · 水面占四分之三', '佛香阁高41米 · 园林视觉中心', '世界文化遗产 · 1998'],
    priority: 1,
  },
  {
    id: 'fragrant-hills',
    nameZh: '香山红叶 · 西山',
    nameEn: 'Fragrant Hills (Xishan)',
    category: 'garden',
    position: [-1420, getTerrainHeight(-1420, -880), -880],
    cameraOffset: [210, 130, 210],
    radius: 140,
    ring: '西山 · 皇家山林',
    descriptionZh:
      '北京西山巍峨屏障，每至深秋漫山黄栌枫叶层林尽染，化作“西山晴雪”与“香山红叶”传世绝景。',
    facts: ['香炉峰海拔575米', '燕京八景“西山晴雪”所在地', '切换“秋”季可赏漫山红叶'],
    priority: 2,
  },

  // ==================== AVIATION & HIGH-SPEED RAIL HUBS ====================
  {
    id: 'capital-airport',
    nameZh: '北京首都国际机场 T3',
    nameEn: 'Beijing Capital Airport T3',
    category: 'hub',
    position: [1340, 0, -1240],
    cameraOffset: [-210, 145, 225],
    radius: 210,
    ring: '东北五至六环 · 顺义',
    descriptionZh:
      '诺曼·福斯特设计的巨龙形朱红鎏金双曲航站楼，三座航站楼与平行跑道构筑中国最具历史底蕴的国际航空国门。',
    facts: ['T3航站楼如腾飞的红色巨龙', '多跑道实时航班起降', '机场高速与快轨直连东直门'],
    priority: 1,
  },
  {
    id: 'daxing-airport',
    nameZh: '北京大兴国际机场',
    nameEn: 'Beijing Daxing Airport',
    category: 'hub',
    position: [120, 0, 1850],
    cameraOffset: [-210, 165, 240],
    radius: 230,
    ring: '南六环外 · 京南新国门',
    descriptionZh:
      '扎哈·哈迪德设计的金色六指放射形“凤凰展翅”超级枢纽，穹顶流线采光与五纵一横指廊兼具美学与极致步行效率。',
    facts: ['世界最大单体航站楼', '“凤凰展翅”五指廊放射构型', '位居中轴线最南端延伸'],
    priority: 1,
  },
  {
    id: 'beijing-south',
    nameZh: '北京南站',
    nameEn: 'Beijing South Railway Station',
    category: 'hub',
    position: [-85, 0, 460],
    cameraOffset: [95, 62, 105],
    radius: 68,
    ring: '南二至三环 · 高铁枢纽',
    descriptionZh:
      '椭圆流线钢玻璃飞碟式现代高铁枢纽，京津城际与京沪高铁“复兴号”动车由此疾驰而出。',
    facts: ['中国首座高标准现代高铁站', '京沪高铁复兴号始发枢纽', '流线椭圆形悬挑屋盖'],
    priority: 3,
  },
  {
    id: 'beijing-west',
    nameZh: '北京西站',
    nameEn: 'Beijing West Railway Station',
    category: 'hub',
    position: [-455, 0, 145],
    cameraOffset: [98, 62, 102],
    radius: 68,
    ring: '西二至三环 · 铁路枢纽',
    descriptionZh:
      '兼具现代交通尺度与传统亭阁神韵的京西门户，中央高耸的中华牌楼式主楼与钟塔极具时代印记。',
    facts: ['京广高铁与进藏列车始发站', '标志性中式亭阁大屋顶主楼', '横跨莲花池东路'],
    priority: 3,
  },

  // ==================== GREAT WALL & YANSHAN MOUNTAINS ====================
  {
    id: 'great-wall-badaling',
    nameZh: '八达岭万里长城',
    nameEn: 'Badaling Great Wall',
    category: 'greatwall',
    position: [-320, getTerrainHeight(-320, badalingZ), badalingZ],
    cameraOffset: [165, 105, 195],
    radius: 90,
    ring: '燕山 · 居庸外镇',
    descriptionZh:
      '万里长城最负盛名的雄关险段，青灰条石城墙顺燕山险峰龙腾起伏，敌楼烽燧屹立群峦之巅，“不到长城非好汉”。',
    facts: ['明长城精华 · 军都山险峰', '北八楼为最高海拔敌楼', '世界文化遗产 · 1987'],
    priority: 1,
  },
  {
    id: 'great-wall-mutianyu',
    nameZh: '慕田峪长城',
    nameEn: 'Mutianyu Great Wall',
    category: 'greatwall',
    position: [760, getTerrainHeight(760, mutianyuZ), mutianyuZ],
    cameraOffset: [-175, 108, 195],
    radius: 90,
    ring: '燕山 · 怀柔险岭',
    descriptionZh:
      '以正关台三座并列敌楼与双面垛口闻名，群山林海苍翠欲滴，黄昏残阳与秋日红叶映照城砖美不胜收。',
    facts: ['明初徐达督建 · 戚继光重修', '敌楼密集且植被覆盖率超90%', '夕阳与红叶摄影圣地'],
    priority: 1,
  },
  {
    id: 'juyongguan',
    nameZh: '居庸关长城',
    nameEn: 'Juyongguan Pass',
    category: 'greatwall',
    position: [-680, getTerrainHeight(-680, -2080), -2080],
    cameraOffset: [145, 92, 165],
    radius: 85,
    ring: '燕山 · 天下第一雄关',
    descriptionZh:
      '京北太行八陉之军都陉要冲，长城关城跨谷锁峡，“居庸叠翠”为燕京八景之一。',
    facts: ['“天下第一雄关”', '燕京八景“居庸叠翠”', '京藏高速直通的关隘门户'],
    priority: 2,
  },
];

export const LANDMARK_MAP: Record<string, LandmarkDef> = Object.fromEntries(
  LANDMARKS.map((lm) => [lm.id, lm])
);

// ---------------------------------------------------------------------------
// Fast Exclusion Zone Check for Procedural Urban Fabric & Hutongs
// ---------------------------------------------------------------------------

/** Analytical signed distance to a rounded rectangle border (zero on centerline) */
function distToRoundedRectBorder(x: number, z: number, ring: RingDef): number {
  const cx = 0;
  const cz = (ring.northZ + ring.southZ) * 0.5;
  const hx = ring.halfWidth;
  const hz = (ring.southZ - ring.northZ) * 0.5;
  const r = ring.cornerRadius;

  const px = Math.abs(x - cx) - (hx - r);
  const pz = Math.abs(z - cz) - (hz - r);
  const outDist = Math.hypot(Math.max(px, 0), Math.max(pz, 0));
  const inDist = Math.min(Math.max(px, pz), 0);
  let sdf = Math.abs(outDist + inDist - r);

  // Account for 2nd Ring NW chamfer diagonal around Xizhimen
  if (ring.nwChamfer && x < -hx + r + ring.nwChamfer + 30 && z < ring.northZ + r + ring.nwChamfer + 30) {
    // Diagonal line passing through (-hx, northZ + r + ch) and (-hx + r + ch, northZ)
    const dLine =
      Math.abs((x + hx) + (z - ring.northZ) - (r + ring.nwChamfer)) * Math.SQRT1_2;
    sdf = Math.min(sdf, dLine);
  }
  return sdf;
}

/**
 * Fast spatial collision check returning true if (x, z) is inside or within `pad` units of:
 * - any Landmark exclusion radius
 * - Forbidden City, Tiananmen Square, or Olympic Park ceremonial plazas
 * - any Lake, Moat, or River
 * - any Ring Road (2nd–6th) or major arterial expressway (Chang'an Ave, Central Axis, G6, Airport Expy, Daxing Expy)
 * - steep mountain terrain or outer metropolitan boundary
 */
export function isPointInExclusionZone(x: number, z: number, pad = 10): boolean {
  // 1. Metropolitan procedural outer limits
  if (Math.abs(x) > 1760 || z < -1815 || z > 1690) return true;

  // 2. Ceremonial Core Rectangles (Forbidden City + Moat, Tiananmen Square, Olympic Park Spine)
  if (Math.abs(x) < 134 + pad && z > -278 - pad && z < -42 + pad) return true;
  if (Math.abs(x) < 112 + pad && z > -46 - pad && z < 124 + pad) return true;
  if (Math.abs(x) < 148 + pad && z > -1265 - pad && z < -745 + pad) return true;

  // 3. Chang'an Avenue (East–West) & Central Axis Boulevard (North–South)
  if (Math.abs(z) < 26 + pad && Math.abs(x) < 1720) return true;
  if (Math.abs(x) < 22 + pad && z > -1060 && z < 430) return true;

  // 4. Key radial expressways (G6 Badaling, Capital Airport Expy, Daxing Airport Expy)
  const radPad = 14 + pad;
  const radPadSq = radPad * radPad;
  // G6 Badaling Expy: (-80, -490) -> (-680, -2080)
  if (z < -480 && x < -40 && x > -760) {
    if (distSqToSegment(x, z, -80, -490, -680, -2080) < radPadSq) return true;
  }
  // Capital Airport Expy: (310, -490) -> (1340, -1240)
  if (z < -470 && x > 280 && x < 1400) {
    if (distSqToSegment(x, z, 310, -490, 1340, -1240) < radPadSq) return true;
  }
  // Daxing Airport Expy: (40, 390) -> (120, 1850)
  if (z > 380 && Math.abs(x - 80) < 120) {
    if (distSqToSegment(x, z, 40, 390, 120, 1850) < radPadSq) return true;
  }

  // 5. All 5 Concentric Ring Roads (analytical O(1) distance check)
  for (let i = 0; i < RINGS.length; i++) {
    const ring = RINGS[i];
    const halfRoad = ring.width * 0.5 + pad + 4;
    if (distToRoundedRectBorder(x, z, ring) < halfRoad) return true;
  }

  // 6. All Landmarks exclusion discs
  for (let i = 0; i < LANDMARKS.length; i++) {
    const lm = LANDMARKS[i];
    const r = lm.radius + pad;
    const dx = x - lm.position[0];
    const dz = z - lm.position[2];
    if (dx * dx + dz * dz < r * r) return true;
  }

  // 7. All Lakes, Moats, and Rivers (AABB + polygon + margin)
  for (let i = 0; i < LAKE_BOUNDS.length; i++) {
    const lb = LAKE_BOUNDS[i];
    if (
      x < lb.minX - pad ||
      x > lb.maxX + pad ||
      z < lb.minZ - pad ||
      z > lb.maxZ + pad
    ) {
      continue;
    }
    if (
      pointInPolygon(x, z, lb.lake.points) ||
      distToPolygonEdges(x, z, lb.lake.points) < pad + 4
    ) {
      return true;
    }
  }

  // 8. Avoid steep mountain slopes / hill peaks
  if (getTerrainHeight(x, z) > 8) return true;

  return false;
}

/**
 * Classifies any world coordinate (x, z) into a poetic, accurate Beijing zone label
 * for live HUD telemetry.
 */
export function getZoneLabel(x: number, z: number): string {
  if (z < -1840) {
    if (x < -480) return '燕山 · 居庸关长城';
    if (x < 280) return '燕山 · 八达岭万里长城';
    return '燕山 · 慕田峪长城';
  }
  if (x < -1260 && z < -450) return '西山 · 香山风景区';
  if (Math.hypot(x - 120, z - 1850) < 340) return '京南 · 大兴国际机场';
  if (Math.hypot(x - 1340, z + 1240) < 340) return '顺义 · 首都国际机场 T3';
  if (Math.hypot(x + 960, z + 980) < 260) return '海淀 · 颐和园与昆明湖';
  if (Math.hypot(x - 535, z - 5) < 165) return '东三环 · 国贸 CBD';
  if (Math.abs(x) < 165 && z > -1180 && z < -740) return '北四环 · 奥林匹克公园';
  if (Math.hypot(x - 1460, z - 110) < 220) return '通州 · 城市副中心';
  if (Math.hypot(x + 1220, z - 30) < 180) return '石景山 · 首钢园';
  if (Math.hypot(x + 560, z + 760) < 170) return '海淀 · 中关村科创区';
  if (Math.hypot(x - 780, z + 880) < 160) return '朝阳 · 望京商务区';

  // Inside Ring 2
  if (Math.abs(x) <= 310 && z >= -490 && z <= 390) {
    if (Math.abs(x) < 135 && z > -275 && z < -45) return '二环内 · 故宫紫禁城';
    if (Math.abs(x) < 115 && z >= -45 && z < 115) return '二环内 · 天安门广场';
    if (x > 20 && z > 165 && z < 355) return '二环内 · 天坛公园';
    if (x < -105 && z < -210 && z > -435) return '二环内 · 北海与什刹海';
    if (Math.abs(x) < 70 && z < -275) return '二环内 · 景山与钟鼓楼';
    return '二环内 · 京城老城胡同';
  }

  // Ring classification
  const dirX = x > 220 ? '东' : x < -220 ? '西' : '';
  const dirZ = z < -220 ? '北' : z > 220 ? '南' : '';
  const dir = dirZ + dirX || '中';

  if (Math.abs(x) <= 540 && z >= -690 && z <= 570) return `${dir}三环 · 中心城区`;
  if (Math.abs(x) <= 820 && z >= -960 && z <= 820) return `${dir}四环 · 都市核心`;
  if (Math.abs(x) <= 1180 && z >= -1300 && z <= 1150) return `${dir}五环 · 环城绿带`;
  if (Math.abs(x) <= 1680 && z >= -1780 && z <= 1620) return `${dir}六环 · 京郊新城`;
  return '京华全域 · 燕山畿辅';
}
