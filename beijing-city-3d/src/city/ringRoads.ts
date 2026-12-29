import * as THREE from 'three';
import {
  RINGS,
  RING_MAP,
  getRingPolyline,
  getTerrainHeight,
  isPointInExclusionZone,
} from '../core/worldConfig';
import { createRoadTexture } from '../core/textures';
import type { CityModuleHandle, RingDef, UpdateState } from '../core/types';

// ---------------------------------------------------------------------------
// Shared City Road Registry (exported so hutongs/urbanBlocks/trees never clip roads)
// ---------------------------------------------------------------------------

export interface RoadSegment2D {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  halfWidth: number;
}

export interface InterchangeNode {
  nameZh: string;
  x: number;
  z: number;
  radius: number;
  baseY: number;
  rotY: number;
  scale: number;
  stacked: boolean;
}

const registeredRoadSegments: RoadSegment2D[] = [];
const registeredInterchanges: InterchangeNode[] = [];

function registerPolylineAsExclusion(pts: Array<[number, number]>, halfWidth: number): void {
  for (let i = 0; i < pts.length - 1; i++) {
    registeredRoadSegments.push({
      ax: pts[i][0],
      az: pts[i][1],
      bx: pts[i + 1][0],
      bz: pts[i + 1][1],
      halfWidth,
    });
  }
}

function distSqToSeg(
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
  const lenSq = abx * abx + abz * abz;
  const t = lenSq > 1e-8 ? Math.max(0, Math.min(1, (apx * abx + apz * abz) / lenSq)) : 0;
  const dx = px - (ax + t * abx);
  const dz = pz - (az + t * abz);
  return dx * dx + dz * dz;
}

/**
 * Fast spatial check against all extra city expressways, urban grid avenues,
 * and elevated multi-level interchanges built by ringRoads.ts.
 */
export function isNearCityRoad(x: number, z: number, pad = 4): boolean {
  for (let i = 0; i < registeredInterchanges.length; i++) {
    const ic = registeredInterchanges[i];
    const r = ic.radius + pad;
    const dx = x - ic.x;
    const dz = z - ic.z;
    if (dx * dx + dz * dz < r * r) return true;
  }
  for (let i = 0; i < registeredRoadSegments.length; i++) {
    const s = registeredRoadSegments[i];
    const margin = s.halfWidth + pad;
    const minX = (s.ax < s.bx ? s.ax : s.bx) - margin;
    const maxX = (s.ax > s.bx ? s.ax : s.bx) + margin;
    if (x < minX || x > maxX) continue;
    const minZ = (s.az < s.bz ? s.az : s.bz) - margin;
    const maxZ = (s.az > s.bz ? s.az : s.bz) + margin;
    if (z < minZ || z > maxZ) continue;
    if (distSqToSeg(x, z, s.ax, s.az, s.bx, s.bz) < margin * margin) return true;
  }
  return false;
}

export function getInterchangeNodes(): readonly InterchangeNode[] {
  return registeredInterchanges;
}

// ---------------------------------------------------------------------------
// Low-level Geometry Builders (Merged Buffers for High 60 FPS Throughput)
// ---------------------------------------------------------------------------

interface BufferBuilder {
  positions: number[];
  normals: number[];
  uvs: number[];
  indices: number[];
}

function createBuilder(): BufferBuilder {
  return { positions: [], normals: [], uvs: [], indices: [] };
}

function finalizeBuilder(b: BufferBuilder): THREE.BufferGeometry {
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(b.positions, 3));
  geom.setAttribute('normal', new THREE.Float32BufferAttribute(b.normals, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(b.uvs, 2));
  geom.setIndex(b.indices);
  geom.computeBoundingSphere();
  return geom;
}

function pushQuad(
  b: BufferBuilder,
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
  const base = b.positions.length / 3;
  b.positions.push(
    p0[0], p0[1], p0[2],
    p1[0], p1[1], p1[2],
    p2[0], p2[1], p2[2],
    p3[0], p3[1], p3[2]
  );
  b.normals.push(
    n[0], n[1], n[2],
    n[0], n[1], n[2],
    n[0], n[1], n[2],
    n[0], n[1], n[2]
  );
  b.uvs.push(u0, v0, u1, v0, u1, v1, u0, v1);
  b.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

interface RibbonPoint3D {
  x: number;
  y: number;
  z: number;
  nx: number; // unit right normal in XZ
  nz: number;
  tx: number; // unit forward tangent in XZ
  tz: number;
  dist: number;
  terrainY: number;
}

function computeRibbonFrames(
  pts: Array<[number, number, number]>,
  closed: boolean
): RibbonPoint3D[] {
  const n = pts.length;
  const out: RibbonPoint3D[] = [];
  let cumDist = 0;

  for (let i = 0; i < n; i++) {
    const prev = pts[closed ? (i - 1 + n) % n : Math.max(0, i - 1)];
    const curr = pts[i];
    const next = pts[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];

    if (i > 0) {
      cumDist += Math.hypot(curr[0] - pts[i - 1][0], curr[2] - pts[i - 1][2]);
    }

    let tx = next[0] - prev[0];
    let tz = next[2] - prev[2];
    const tLen = Math.hypot(tx, tz) || 1;
    tx /= tLen;
    tz /= tLen;

    // Right-hand perpendicular in XZ (+X east, +Z south -> right of +Z is -X, right of +X is +Z: (-tz, tx))
    const nx = -tz;
    const nz = tx;

    out.push({
      x: curr[0],
      y: curr[1],
      z: curr[2],
      nx,
      nz,
      tx,
      tz,
      dist: cumDist,
      terrainY: getTerrainHeight(curr[0], curr[2]),
    });
  }
  return out;
}

interface RoadRibbonOptions {
  width: number;
  closed: boolean;
  tileLength?: number;
  hasMedian?: boolean;
  hasGuardrails?: boolean;
  skirtDepth?: number;
  concreteBuilder: BufferBuilder;
  deckBuilder: BufferBuilder;
  pierPositions?: Array<{ x: number; z: number; topY: number; bottomY: number; rotY: number; width: number }>;
  pierMinClearance?: number;
  pierSpacing?: number;
}

function appendRoadRibbon(pts: Array<[number, number, number]>, opts: RoadRibbonOptions): void {
  if (pts.length < 2) return;
  const frames = computeRibbonFrames(pts, opts.closed);
  const hw = opts.width * 0.5;
  const tileLen = opts.tileLength ?? 28;
  const skirtDepth = opts.skirtDepth ?? 1.4;
  const deck = opts.deckBuilder;
  const conc = opts.concreteBuilder;

  const segCount = opts.closed ? frames.length : frames.length - 1;
  const totalRingDist =
    opts.closed && frames.length > 1
      ? frames[frames.length - 1].dist +
        Math.hypot(frames[0].x - frames[frames.length - 1].x, frames[0].z - frames[frames.length - 1].z)
      : frames[frames.length - 1].dist;

  let lastPierDist = -999;
  const pierSpacing = opts.pierSpacing ?? 32;
  const pierMinClear = opts.pierMinClearance ?? 1.25;

  for (let i = 0; i < segCount; i++) {
    const a = frames[i];
    const b = frames[(i + 1) % frames.length];
    const v0 = a.dist / tileLen;
    const v1 = (i === segCount - 1 && opts.closed ? totalRingDist : b.dist) / tileLen;

    // 1. Top Asphalt Deck (facing +Y)
    const aL: [number, number, number] = [a.x - a.nx * hw, a.y, a.z - a.nz * hw];
    const aR: [number, number, number] = [a.x + a.nx * hw, a.y, a.z + a.nz * hw];
    const bL: [number, number, number] = [b.x - b.nx * hw, b.y, b.z - b.nz * hw];
    const bR: [number, number, number] = [b.x + b.nx * hw, b.y, b.z + b.nz * hw];

    // Cross product check: (aR - aL) x (bR - aL) -> let's orient CCW upward (+Y)
    // With nx = -tz, nz = tx: Right vector is (-tz, 0, tx), Forward is (tx, 0, tz).
    // (Right) x (Forward) = (-tz*tz - tx*tx) * (0, -1, 0) -> Wait:
    // Let's compute explicit cross: R = (nx, 0, nz), F = (tx, 0, tz).
    // R x F = (0, nz*tx - nx*tz, 0) = (0, tx*tx + tz*tz, 0) = (0, +1, 0)!
    // So triangle (aL, aR, bR) has (aR-aL) x (bR-aL) ≈ R x F = +Y! Wait:
    // In right-handed coords: (1,0,0) x (0,0,1) = (0,-1,0)! Let's check carefully:
    // cx = ay*bz - az*by; cy = az*bx - ax*bz; cz = ax*by - ay*bx.
    // For R=(nx,0,nz) and F=(tx,0,tz): cy = nz*tx - nx*tz = tx*tx - (-tz)*tz = +1!
    // Wait: check if F = (0,0,1) (+Z south): tx=0, tz=1 -> nx=-1, nz=0 -> R=(-1,0,0) (West, right when facing South!).
    // R x F = (-1,0,0) x (0,0,1) -> cy = 0*0 - (-1)*1 = +1! YES! CCW = (aL, aR, bR, bL)!
    pushQuad(deck, aL, aR, bR, bL, [0, 1, 0], 0, v0, 1, v1);

    // 2. Box-girder concrete side fascia / underside depth
    const aBotY = Math.min(a.y - skirtDepth, a.terrainY > -0.4 && a.y - a.terrainY < 2.2 ? a.terrainY - 0.8 : a.y - skirtDepth);
    const bBotY = Math.min(b.y - skirtDepth, b.terrainY > -0.4 && b.y - b.terrainY < 2.2 ? b.terrainY - 0.8 : b.y - skirtDepth);

    const railH = opts.hasGuardrails ? 0.55 : 0.12;
    const curbOut = hw + (opts.hasGuardrails ? 0.45 : 0.15);

    // Left outer fascia (facing -R = (-nx, 0, -nz))
    const aLO_top: [number, number, number] = [a.x - a.nx * curbOut, a.y + railH, a.z - a.nz * curbOut];
    const bLO_top: [number, number, number] = [b.x - b.nx * curbOut, b.y + railH, b.z - b.nz * curbOut];
    const aLO_bot: [number, number, number] = [a.x - a.nx * curbOut, aBotY, a.z - a.nz * curbOut];
    const bLO_bot: [number, number, number] = [b.x - b.nx * curbOut, bBotY, b.z - b.nz * curbOut];
    pushQuad(conc, aLO_bot, aLO_top, bLO_top, bLO_bot, [-a.nx, 0, -a.nz], 0, 0, 1, 1);

    // Right outer fascia (facing +R = (nx, 0, nz))
    const aRO_top: [number, number, number] = [a.x + a.nx * curbOut, a.y + railH, a.z + a.nz * curbOut];
    const bRO_top: [number, number, number] = [b.x + b.nx * curbOut, b.y + railH, b.z + b.nz * curbOut];
    const aRO_bot: [number, number, number] = [a.x + a.nx * curbOut, aBotY, a.z + a.nz * curbOut];
    const bRO_bot: [number, number, number] = [b.x + b.nx * curbOut, bBotY, b.z + b.nz * curbOut];
    pushQuad(conc, aRO_top, aRO_bot, bRO_bot, bRO_top, [a.nx, 0, a.nz], 0, 0, 1, 1);

    // Guardrail top caps & inner faces
    if (opts.hasGuardrails) {
      const aLI_top: [number, number, number] = [a.x - a.nx * hw, a.y + railH, a.z - a.nz * hw];
      const bLI_top: [number, number, number] = [b.x - b.nx * hw, b.y + railH, b.z - b.nz * hw];
      pushQuad(conc, aLO_top, aLI_top, bLI_top, bLO_top, [0, 1, 0], 0, 0, 1, 1);
      pushQuad(conc, aLI_top, aL, bL, bLI_top, [a.nx, 0, a.nz], 0, 0, 1, 1);

      const aRI_top: [number, number, number] = [a.x + a.nx * hw, a.y + railH, a.z + a.nz * hw];
      const bRI_top: [number, number, number] = [b.x + b.nx * hw, b.y + railH, b.z + b.nz * hw];
      pushQuad(conc, aRI_top, aRO_top, bRO_top, bRI_top, [0, 1, 0], 0, 0, 1, 1);
      pushQuad(conc, aR, aRI_top, bRI_top, bR, [-a.nx, 0, -a.nz], 0, 0, 1, 1);
    }

    // Center concrete Jersey median divider
    if (opts.hasMedian) {
      const mh = 0.58;
      const mw = 0.42;
      const aML_b: [number, number, number] = [a.x - a.nx * mw, a.y, a.z - a.nz * mw];
      const aMR_b: [number, number, number] = [a.x + a.nx * mw, a.y, a.z + a.nz * mw];
      const aML_t: [number, number, number] = [a.x - a.nx * (mw * 0.65), a.y + mh, a.z - a.nz * (mw * 0.65)];
      const aMR_t: [number, number, number] = [a.x + a.nx * (mw * 0.65), a.y + mh, a.z + a.nz * (mw * 0.65)];

      const bML_b: [number, number, number] = [b.x - b.nx * mw, b.y, b.z - b.nz * mw];
      const bMR_b: [number, number, number] = [b.x + b.nx * mw, b.y, b.z + b.nz * mw];
      const bML_t: [number, number, number] = [b.x - b.nx * (mw * 0.65), b.y + mh, b.z - b.nz * (mw * 0.65)];
      const bMR_t: [number, number, number] = [b.x + b.nx * (mw * 0.65), b.y + mh, b.z + b.nz * (mw * 0.65)];

      pushQuad(conc, aML_t, aMR_t, bMR_t, bML_t, [0, 1, 0], 0, 0, 1, 1);
      pushQuad(conc, aML_b, aML_t, bML_t, bML_b, [-a.nx, 0.2, -a.nz], 0, 0, 1, 1);
      pushQuad(conc, aMR_t, aMR_b, bMR_b, bMR_t, [a.nx, 0.2, a.nz], 0, 0, 1, 1);
    }

    // Underside soffit when elevated significantly (river bridges, interchange flyovers)
    if (a.y - a.terrainY > 1.8 || b.y - b.terrainY > 1.8) {
      pushQuad(conc, aRO_bot, aLO_bot, bLO_bot, bRO_bot, [0, -1, 0], 0, 0, 1, 1);
    }

    // Collect viaduct piers where deck spans over water or sits elevated above terrain
    if (opts.pierPositions) {
      const clearance = a.y - a.terrainY;
      if (clearance > pierMinClear && a.dist - lastPierDist >= pierSpacing) {
        opts.pierPositions.push({
          x: a.x,
          z: a.z,
          topY: a.y - skirtDepth + 0.25,
          bottomY: a.terrainY - 1.5,
          rotY: Math.atan2(a.tx, a.tz),
          width: opts.width,
        });
        lastPierDist = a.dist;
      }
    }
  }
}

/** Smooth vertical elevations along a 3D polyline while guaranteeing clearance above local terrain */
function smoothElevations(
  pts: Array<[number, number, number]>,
  closed: boolean,
  passes: number,
  minClearance: number
): void {
  const n = pts.length;
  if (n < 3) return;
  const minYs = pts.map(([x, y, z]) => Math.max(y, getTerrainHeight(x, z) + minClearance));
  const buf = new Float64Array(n);

  for (let p = 0; p < passes; p++) {
    for (let i = 0; i < n; i++) {
      const prev = closed ? (i - 1 + n) % n : Math.max(0, i - 1);
      const next = closed ? (i + 1) % n : Math.min(n - 1, i + 1);
      const avg = 0.25 * pts[prev][1] + 0.5 * pts[i][1] + 0.25 * pts[next][1];
      buf[i] = Math.max(minYs[i], avg);
    }
    for (let i = 0; i < n; i++) {
      pts[i][1] = buf[i];
    }
  }
}

/** Shared smoothed 3D centerline for any Beijing Ring Road (used by road deck AND hologram overlay!) */
function computeRingPoints3D(ring: RingDef, segments: number): Array<[number, number, number]> {
  const poly = getRingPolyline(ring, segments);
  const pts3D: Array<[number, number, number]> = poly.map(([px, pz]) => {
    const tH = getTerrainHeight(px, pz);
    const y = Math.max(ring.elevation, tH + ring.elevation);
    return [px, y, pz];
  });
  // Gently smooth any foothill elevation ripples along Ring 5/6 so roads & overlays glide seamlessly
  smoothElevations(pts3D, true, 6, ring.elevation);
  return pts3D;
}

/** Smoothly sample a polyline across terrain/bridges */
function samplePolyline3D(
  waypoints: Array<[number, number]>,
  step: number,
  baseElevation: number,
  bridgeBoostFn?: (x: number, z: number, tH: number) => number
): Array<[number, number, number]> {
  const pts: Array<[number, number, number]> = [];
  for (let i = 0; i < waypoints.length - 1; i++) {
    const [ax, az] = waypoints[i];
    const [bx, bz] = waypoints[i + 1];
    const segLen = Math.hypot(bx - ax, bz - az);
    const steps = Math.max(2, Math.ceil(segLen / step));
    const startJ = i === 0 ? 0 : 1;
    for (let j = startJ; j <= steps; j++) {
      const t = j / steps;
      const x = ax + (bx - ax) * t;
      const z = az + (bz - az) * t;
      const tH = getTerrainHeight(x, z);
      const boost = bridgeBoostFn ? bridgeBoostFn(x, z, tH) : 0;
      const y = Math.max(baseElevation + boost, tH + baseElevation);
      pts.push([x, y, z]);
    }
  }
  smoothElevations(pts, false, 4, baseElevation);
  return pts;
}

/** Find exact intersection between a 2D line segment and a closed ring polyline */
function findRingIntersection(
  ring: RingDef,
  ax: number,
  az: number,
  bx: number,
  bz: number
): [number, number] | null {
  const poly = getRingPolyline(ring, 200);
  const dx1 = bx - ax;
  const dz1 = bz - az;

  for (let i = 0; i < poly.length; i++) {
    const p1 = poly[i];
    const p2 = poly[(i + 1) % poly.length];
    const dx2 = p2[0] - p1[0];
    const dz2 = p2[1] - p1[1];
    const denom = dx1 * dz2 - dz1 * dx2;
    if (Math.abs(denom) < 1e-6) continue;
    const t = ((p1[0] - ax) * dz2 - (p1[1] - az) * dx2) / denom;
    const u = ((p1[0] - ax) * dz1 - (p1[1] - az) * dx1) / denom;
    if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
      return [ax + t * dx1, az + t * dz1];
    }
  }
  return null;
}

/** Find closest point on a ring polyline to a reference point */
function closestPointOnRing(ring: RingDef, targetX: number, targetZ: number): { x: number; z: number; angle: number } {
  const poly = getRingPolyline(ring, 200);
  let bestIdx = 0;
  let bestDistSq = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const dx = poly[i][0] - targetX;
    const dz = poly[i][1] - targetZ;
    const d2 = dx * dx + dz * dz;
    if (d2 < bestDistSq) {
      bestDistSq = d2;
      bestIdx = i;
    }
  }
  const prev = poly[(bestIdx - 1 + poly.length) % poly.length];
  const next = poly[(bestIdx + 1) % poly.length];
  return {
    x: poly[bestIdx][0],
    z: poly[bestIdx][1],
    angle: Math.atan2(next[0] - prev[0], next[1] - prev[1]),
  };
}

// ---------------------------------------------------------------------------
// Multi-Level Stacked / Cloverleaf Interchange Builder (立交桥)
// ---------------------------------------------------------------------------

function appendCloverleafInterchange(
  ic: InterchangeNode,
  rampDeckBuilder: BufferBuilder,
  concreteBuilder: BufferBuilder,
  pierPositions: Array<{ x: number; z: number; topY: number; bottomY: number; rotY: number; width: number }>,
  rampLampPositions: Array<[number, number, number]>
): void {
  const cosR = Math.cos(ic.rotY);
  const sinR = Math.sin(ic.rotY);

  const toWorld = (lx: number, ly: number, lz: number): [number, number, number] => {
    const wx = ic.x + (lx * cosR + lz * sinR) * ic.scale;
    const wz = ic.z + (-lx * sinR + lz * cosR) * ic.scale;
    const wy = ic.baseY + ly;
    return [wx, wy, wz];
  };

  // 1. Elevated Overpass Cross-Bridge spanning smoothly above the main junction
  const overpassPts: Array<[number, number, number]> = [];
  const span = 34;
  const overH = 4.6;
  for (let i = 0; i <= 22; i++) {
    const t = i / 22;
    const lx = -span + 2 * span * t;
    const arch = Math.sin(t * Math.PI);
    const ly = 0.15 + overH * Math.pow(arch, 1.35);
    overpassPts.push(toWorld(lx, ly, 0));
  }
  appendRoadRibbon(overpassPts, {
    width: 8.6 * ic.scale,
    closed: false,
    tileLength: 20,
    hasMedian: true,
    hasGuardrails: true,
    skirtDepth: 1.0,
    deckBuilder: rampDeckBuilder,
    concreteBuilder,
    pierPositions,
    pierMinClearance: 1.8,
    pierSpacing: 16,
  });

  // 2. Four Sweeping Cloverleaf Loop Ramps (270° turning circles in all 4 quadrants)
  const loopR = 13.5;
  const loopOffset = 15.5;
  const quadrants: Array<[number, number, number]> = [
    [1, 1, 0],
    [-1, 1, 1],
    [-1, -1, 2],
    [1, -1, 3],
  ];

  for (const [qx, qz, qIdx] of quadrants) {
    const loopPts: Array<[number, number, number]> = [];
    const steps = 20;
    const startAng = qIdx * Math.PI * 0.5 + 0.25;
    const sweep = Math.PI * 1.48;
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const ang = startAng + sweep * u;
      const lx = qx * loopOffset + Math.cos(ang) * loopR;
      const lz = qz * loopOffset + Math.sin(ang) * loopR;
      const ly = 0.2 + 3.8 * Math.sin(u * Math.PI);
      const wp = toWorld(lx, ly, lz);
      loopPts.push(wp);
      if (i % 5 === 2) {
        rampLampPositions.push([wp[0], wp[1] + 2.4, wp[2]]);
      }
    }
    appendRoadRibbon(loopPts, {
      width: 4.4 * ic.scale,
      closed: false,
      tileLength: 16,
      hasMedian: false,
      hasGuardrails: true,
      skirtDepth: 0.85,
      deckBuilder: rampDeckBuilder,
      concreteBuilder,
      pierPositions,
      pierMinClearance: 1.8,
      pierSpacing: 18,
    });
  }

  // 3. Stacked High-Level Directional Flyover Ramps (for major 3-level hubs: Guomao, Xizhimen, Sihui, Jianxiang, Wuyuan)
  if (ic.stacked) {
    const flyPairs: Array<[number, number]> = [
      [1, 1],
      [-1, -1],
    ];
    for (const [sx, sz] of flyPairs) {
      const flyPts: Array<[number, number, number]> = [];
      const steps = 24;
      for (let i = 0; i <= steps; i++) {
        const u = i / steps;
        // Graceful S-curve sweeping over the center at 3rd tier (+7.8m)
        const p0x = sx * 36;
        const p0z = sz * 5;
        const p1x = sx * 12;
        const p1z = sz * 14;
        const p2x = -sx * 14;
        const p2z = -sz * 12;
        const p3x = -sx * 5;
        const p3z = -sz * 36;

        const inv = 1 - u;
        const lx =
          inv * inv * inv * p0x +
          3 * inv * inv * u * p1x +
          3 * inv * u * u * p2x +
          u * u * u * p3x;
        const lz =
          inv * inv * inv * p0z +
          3 * inv * inv * u * p1z +
          3 * inv * u * u * p2z +
          u * u * u * p3z;
        const ly = 0.25 + 7.9 * Math.pow(Math.sin(u * Math.PI), 1.2);
        const wp = toWorld(lx, ly, lz);
        flyPts.push(wp);
        if (i % 6 === 3) {
          rampLampPositions.push([wp[0], wp[1] + 2.6, wp[2]]);
        }
      }
      appendRoadRibbon(flyPts, {
        width: 4.8 * ic.scale,
        closed: false,
        tileLength: 18,
        hasMedian: false,
        hasGuardrails: true,
        skirtDepth: 0.95,
        deckBuilder: rampDeckBuilder,
        concreteBuilder,
        pierPositions,
        pierMinClearance: 2.2,
        pierSpacing: 20,
      });
    }
  }
}

// ---------------------------------------------------------------------------
// Analytical Overlays: Holographic Ring Ribbons + Imperial Gold Central Axis
// ---------------------------------------------------------------------------

interface OverlayHandles {
  ringOverlayGroup: THREE.Group;
  ringMaterials: THREE.MeshBasicMaterial[];
  centralAxisGroup: THREE.Group;
  axisPulseMaterials: THREE.MeshBasicMaterial[];
  axisRingMeshes: THREE.Mesh[];
}

function buildOverlays(): OverlayHandles {
  const ringOverlayGroup = new THREE.Group();
  ringOverlayGroup.name = 'ring-road-overlays';
  const ringMaterials: THREE.MeshBasicMaterial[] = [];

  for (const ring of RINGS) {
    const pts3D = computeRingPoints3D(ring, 200);
    const b = createBuilder();
    const n = pts3D.length;

    const baseH = 2.6;
    const topH = 12.5;
    const halfBand = ring.width * 0.56;

    // Vertical luminous outer holographic curtain + subtle glowing floating top halo band
    for (let i = 0; i < n; i++) {
      const a = pts3D[i];
      const c = pts3D[(i + 1) % n];
      const ay = a[1];
      const cy = c[1];

      let tx = c[0] - a[0];
      let tz = c[2] - a[2];
      const len = Math.hypot(tx, tz) || 1;
      tx /= len;
      tz /= len;
      const nx = -tz;
      const nz = tx;

      // Glowing horizontal band hovering subtly above the highway
      const p0: [number, number, number] = [a[0] - nx * halfBand, ay + baseH, a[2] - nz * halfBand];
      const p1: [number, number, number] = [a[0] + nx * halfBand, ay + baseH, a[2] + nz * halfBand];
      const p2: [number, number, number] = [c[0] + nx * halfBand, cy + baseH, c[2] + nz * halfBand];
      const p3: [number, number, number] = [c[0] - nx * halfBand, cy + baseH, c[2] - nz * halfBand];
      pushQuad(b, p0, p1, p2, p3, [0, 1, 0], 0, 0, 1, 1);

      // Luminous vertical hologram curtain along centerline
      const v0: [number, number, number] = [a[0], ay + baseH, a[2]];
      const v1: [number, number, number] = [a[0], ay + topH, a[2]];
      const v2: [number, number, number] = [c[0], cy + topH, c[2]];
      const v3: [number, number, number] = [c[0], cy + baseH, c[2]];
      pushQuad(b, v0, v1, v2, v3, [nx, 0, nz], 0, 0, 1, 1);
    }

    const geom = finalizeBuilder(b);
    const mat = new THREE.MeshBasicMaterial({
      color: ring.color,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    ringMaterials.push(mat);

    const mesh = new THREE.Mesh(geom, mat);
    mesh.renderOrder = 4;
    ringOverlayGroup.add(mesh);

    // Bright upper ridge rim line for ultra-crisp high-altitude readability
    const curvePts = pts3D.map(([px, py, pz]) => new THREE.Vector3(px, py + topH, pz));
    const curve = new THREE.CatmullRomCurve3(curvePts, true);
    const tubeGeom = new THREE.TubeGeometry(curve, 220, 1.5, 6, true);
    const tubeMat = new THREE.MeshBasicMaterial({
      color: ring.color,
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    ringMaterials.push(tubeMat);
    const tubeMesh = new THREE.Mesh(tubeGeom, tubeMat);
    tubeMesh.renderOrder = 5;
    ringOverlayGroup.add(tubeMesh);
  }

  // Central Axis Golden Laser Beam (中轴线: Yongdingmen -> Tiananmen -> Forbidden City -> Jingshan -> Drum Tower -> Olympic Tower -> Great Wall!)
  const centralAxisGroup = new THREE.Group();
  centralAxisGroup.name = 'central-axis-overlay';
  const axisPulseMaterials: THREE.MeshBasicMaterial[] = [];
  const axisRingMeshes: THREE.Mesh[] = [];

  const axisRawPts: Array<[number, number, number]> = [];
  const curtainBuilder = createBuilder();
  const zStart = 410; // South of Yongdingmen (extending majestically across full historic & modern axis)
  const zEnd = -2280; // All the way to the Great Wall ridge!
  const axisSteps = 160;

  for (let i = 0; i <= axisSteps; i++) {
    const t = i / axisSteps;
    const z = zStart + (zEnd - zStart) * t;
    const tH = Math.max(0, getTerrainHeight(0, z));
    const hover = z > -500 && z < 410 ? 28 : 22;
    axisRawPts.push([0, tH + hover, z]);
  }
  // Enforce a clean monotonic ridge envelope north of Ring 6 (z < -1800) so valleys never cause zig-zag kinks
  for (let i = 1; i < axisRawPts.length; i++) {
    if (axisRawPts[i][2] < -1800 && axisRawPts[i][1] < axisRawPts[i - 1][1]) {
      axisRawPts[i][1] = axisRawPts[i - 1][1];
    }
  }
  // Smooth the entire Central Axis arc cleanly over Jingshan & the Yanshan ascent
  smoothElevations(axisRawPts, false, 28, 16);

  const axisCurvePts: THREE.Vector3[] = [];
  let prevPt: [number, number, number] | null = null;
  for (let i = 0; i < axisRawPts.length; i++) {
    const currPt = axisRawPts[i];
    axisCurvePts.push(new THREE.Vector3(currPt[0], currPt[1], currPt[2]));

    if (prevPt) {
      const pBaseY = Math.max(0.8, getTerrainHeight(0, prevPt[2]) + 1.0);
      const cBaseY = Math.max(0.8, getTerrainHeight(0, currPt[2]) + 1.0);
      pushQuad(
        curtainBuilder,
        [0, pBaseY, prevPt[2]],
        [0, prevPt[1], prevPt[2]],
        [0, currPt[1], currPt[2]],
        [0, cBaseY, currPt[2]],
        [1, 0, 0],
        0, 0, 1, 1
      );
    }
    prevPt = currPt;
  }

  const axisCurve = new THREE.CatmullRomCurve3(axisCurvePts, false);
  const coreTubeGeom = new THREE.TubeGeometry(axisCurve, 220, 1.35, 8, false);
  const coreMat = new THREE.MeshBasicMaterial({
    color: 0xffe484,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  axisPulseMaterials.push(coreMat);
  const coreMesh = new THREE.Mesh(coreTubeGeom, coreMat);
  coreMesh.renderOrder = 6;
  centralAxisGroup.add(coreMesh);

  const haloTubeGeom = new THREE.TubeGeometry(axisCurve, 180, 3.6, 8, false);
  const haloMat = new THREE.MeshBasicMaterial({
    color: 0xf59e0b,
    transparent: true,
    opacity: 0.34,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  axisPulseMaterials.push(haloMat);
  const haloMesh = new THREE.Mesh(haloTubeGeom, haloMat);
  haloMesh.renderOrder = 5;
  centralAxisGroup.add(haloMesh);

  const curtainMat = new THREE.MeshBasicMaterial({
    color: 0xf6c344,
    transparent: true,
    opacity: 0.22,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  axisPulseMaterials.push(curtainMat);
  const curtainMesh = new THREE.Mesh(finalizeBuilder(curtainBuilder), curtainMat);
  curtainMesh.renderOrder = 4;
  centralAxisGroup.add(curtainMesh);

  // Imperial Milestone Light-Rings pulsing at key Central Axis nodes
  const milestoneZs = [365, 140, -28, -155, -315, -455, -825, -945];
  const milestoneRingGeom = new THREE.RingGeometry(6.5, 9.2, 32);
  milestoneRingGeom.rotateX(-Math.PI * 0.5);
  const milestoneMat = new THREE.MeshBasicMaterial({
    color: 0xffdf73,
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  axisPulseMaterials.push(milestoneMat);

  for (const mz of milestoneZs) {
    const my = Math.max(0, getTerrainHeight(0, mz)) + (mz > -500 ? 28 : 22);
    const ringMesh = new THREE.Mesh(milestoneRingGeom, milestoneMat);
    ringMesh.position.set(0, my, mz);
    ringMesh.renderOrder = 6;
    centralAxisGroup.add(ringMesh);
    axisRingMeshes.push(ringMesh);
  }

  return {
    ringOverlayGroup,
    ringMaterials,
    centralAxisGroup,
    axisPulseMaterials,
    axisRingMeshes,
  };
}

// ---------------------------------------------------------------------------
// Main Builder: buildRingRoads()
// ---------------------------------------------------------------------------

export function buildRingRoads(): CityModuleHandle {
  registeredRoadSegments.length = 0;
  registeredInterchanges.length = 0;

  const group = new THREE.Group();
  group.name = 'beijing-ring-roads';

  const concreteBuilder = createBuilder();
  const rampDeckBuilder = createBuilder();
  const avenueDeckBuilder = createBuilder();
  const expresswayDeckBuilder = createBuilder();
  const pierPositions: Array<{ x: number; z: number; topY: number; bottomY: number; rotY: number; width: number }> = [];
  const lampPosts: Array<{ x: number; y: number; z: number; rotY: number; isCool: boolean }> = [];
  const yulanLampPositions: Array<[number, number, number]> = [];
  const rampLampPositions: Array<[number, number, number]> = [];

  const roadMaterials: THREE.MeshStandardMaterial[] = [];

  // Shared concrete material for curbs, guardrails, medians, box girders & piers
  const concreteMat = new THREE.MeshStandardMaterial({
    color: 0x8e939b,
    roughness: 0.88,
    metalness: 0.08,
  });
  const baseConcreteColor = new THREE.Color(0x8e939b);
  const snowConcreteColor = new THREE.Color(0xdbe5f2);

  // -------------------------------------------------------------------------
  // 1. Five Concentric Ring Roads (二环 - 六环)
  // -------------------------------------------------------------------------
  const ringSegmentsByIdx = [180, 200, 220, 240, 260];
  const ringLanesByIdx = [6, 6, 8, 8, 8];

  for (let rIdx = 0; rIdx < RINGS.length; rIdx++) {
    const ring = RINGS[rIdx];
    const pts3D = computeRingPoints3D(ring, ringSegmentsByIdx[rIdx]);

    const ringDeckBuilder = createBuilder();
    appendRoadRibbon(pts3D, {
      width: ring.width,
      closed: true,
      tileLength: 28,
      hasMedian: true,
      hasGuardrails: true,
      skirtDepth: 1.5,
      deckBuilder: ringDeckBuilder,
      concreteBuilder,
      pierPositions,
      pierMinClearance: 1.4,
      pierSpacing: 34,
    });

    const tex = createRoadTexture(ringLanesByIdx[rIdx]);
    const mat = new THREE.MeshStandardMaterial({
      map: tex.map,
      bumpMap: tex.bumpMap,
      bumpScale: 0.14,
      roughnessMap: tex.roughnessMap,
      roughness: 0.84,
      metalness: 0.08,
    });
    roadMaterials.push(mat);

    const mesh = new THREE.Mesh(finalizeBuilder(ringDeckBuilder), mat);
    mesh.name = `road-${ring.id}`;
    mesh.receiveShadow = true;
    group.add(mesh);

    // Place highway streetlights along Rings 2–5
    if (rIdx <= 3) {
      const lampStride = rIdx <= 1 ? 2 : 3;
      const isCool = rIdx >= 3;
      for (let i = 0; i < pts3D.length; i += lampStride) {
        const curr = pts3D[i];
        const next = pts3D[(i + 1) % pts3D.length];
        const rotY = Math.atan2(next[0] - curr[0], next[2] - curr[2]);
        lampPosts.push({ x: curr[0], y: curr[1] + 0.55, z: curr[2], rotY, isCool });
      }
    }
  }

  // -------------------------------------------------------------------------
  // 2. Chang'an Avenue (长安街) — Grand 10-Lane Ceremonial Boulevard + 玉兰灯
  // -------------------------------------------------------------------------
  const changanPts = samplePolyline3D(
    [
      [-1680, 0],
      [1680, 0],
    ],
    20,
    0.44,
    (_x, _z, tH) => (tH < -0.5 ? 2.1 : 0) // Graceful low-arch bridges over Yongding River & Grand Canal
  );
  const changanDeckBuilder = createBuilder();
  appendRoadRibbon(changanPts, {
    width: 18,
    closed: false,
    tileLength: 26,
    hasMedian: false,
    hasGuardrails: false,
    skirtDepth: 1.0,
    deckBuilder: changanDeckBuilder,
    concreteBuilder,
    pierPositions,
    pierMinClearance: 1.6,
    pierSpacing: 26,
  });

  const changanTex = createRoadTexture(10);
  const changanMat = new THREE.MeshStandardMaterial({
    map: changanTex.map,
    bumpMap: changanTex.bumpMap,
    bumpScale: 0.14,
    roughnessMap: changanTex.roughnessMap,
    roughness: 0.82,
    metalness: 0.08,
  });
  roadMaterials.push(changanMat);
  const changanMesh = new THREE.Mesh(finalizeBuilder(changanDeckBuilder), changanMat);
  changanMesh.name = 'road-changan-ave';
  changanMesh.receiveShadow = true;
  group.add(changanMesh);

  // Iconic 玉兰灯 (Magnolia Flower Streetlamps) lining Chang'an Avenue!
  const ringXs = RINGS.map((r) => r.halfWidth);
  for (let x = -880; x <= 880; x += 26) {
    // Skip right on top of Ring Road crossings
    let nearRing = false;
    for (const rx of ringXs) {
      if (Math.abs(Math.abs(x) - rx) < 22) {
        nearRing = true;
        break;
      }
    }
    if (nearRing) continue;
    const tH = Math.max(0, getTerrainHeight(x, 0));
    yulanLampPositions.push([x, tH + 0.44, -10.5]);
    yulanLampPositions.push([x, tH + 0.44, 10.5]);
  }

  // -------------------------------------------------------------------------
  // 3. Radial & Axial Expressways (中轴延线, 京藏G6, 首都机场, 大兴机场, 京通, 京港澳)
  // -------------------------------------------------------------------------
  const dzmPoint = closestPointOnRing(RING_MAP.ring2, 294, -474);
  const xzmPoint = closestPointOnRing(RING_MAP.ring2, -262, -442);

  const expressways: Array<{
    name: string;
    waypoints: Array<[number, number]>;
    width: number;
    baseY: number;
    lamps: boolean;
  }> = [
    // Central Axis North Extension (North 2nd Ring -> Olympic Park South, & Olympic Forest North -> Ring 6)
    { name: 'axis-north-1', waypoints: [[0, -488], [0, -746]], width: 13.5, baseY: 0.42, lamps: true },
    { name: 'axis-north-2', waypoints: [[0, -1272], [0, -1780]], width: 13.5, baseY: 0.46, lamps: true },
    // Central Axis South Extension (South of Qianmen -> North of Yongdingmen, & South 2nd Ring -> South 6th Ring)
    { name: 'axis-south-1', waypoints: [[0, 178], [0, 336]], width: 13.0, baseY: 0.42, lamps: true },
    { name: 'axis-south-2', waypoints: [[0, 390], [0, 1620]], width: 13.5, baseY: 0.46, lamps: true },
    // G6 Jingzang (Badaling) Expressway: North 2nd Ring -> Juyongguan Pass
    { name: 'g6-badaling', waypoints: [[-80, -490], [-668, -2038]], width: 14.0, baseY: 0.50, lamps: true },
    // Capital Airport Expressway: Dongzhimen NE 2nd Ring -> Capital Airport T3 Entrance
    { name: 'capital-airport-expy', waypoints: [[dzmPoint.x, dzmPoint.z], [310, -490], [1185, -1125]], width: 14.0, baseY: 0.50, lamps: true },
    // Daxing Airport Expressway: South 2nd Ring -> Daxing Airport Arrival Plaza
    { name: 'daxing-airport-expy', waypoints: [[40, 390], [114, 1695]], width: 14.0, baseY: 0.50, lamps: true },
    // Jingtong Expressway East Feeder: Sihui Bridge -> Tongzhou Sub-Center
    { name: 'jingtong-feeder', waypoints: [[820, 0], [1180, 38], [1355, 86]], width: 12.0, baseY: 0.48, lamps: true },
    // G4 Jinggang'ao SW Expressway: Liuliqiao -> West 6th Ring
    { name: 'g4-southwest', waypoints: [[-540, 210], [-1680, 845]], width: 13.0, baseY: 0.48, lamps: true },
  ];

  for (const expy of expressways) {
    registerPolylineAsExclusion(expy.waypoints, expy.width * 0.5 + 3);
    const pts = samplePolyline3D(expy.waypoints, 22, expy.baseY, (_x, _z, tH) => (tH < -0.5 ? 2.0 : 0));
    appendRoadRibbon(pts, {
      width: expy.width,
      closed: false,
      tileLength: 26,
      hasMedian: true,
      hasGuardrails: true,
      skirtDepth: 1.2,
      deckBuilder: expresswayDeckBuilder,
      concreteBuilder,
      pierPositions,
      pierMinClearance: 1.5,
      pierSpacing: 34,
    });

    if (expy.lamps) {
      for (let i = 2; i < pts.length - 2; i += 3) {
        const curr = pts[i];
        const next = pts[i + 1];
        lampPosts.push({
          x: curr[0],
          y: curr[1] + 0.55,
          z: curr[2],
          rotY: Math.atan2(next[0] - curr[0], next[2] - curr[2]),
          isCool: true,
        });
      }
    }
  }

  const expyTex = createRoadTexture(6);
  const expyMat = new THREE.MeshStandardMaterial({
    map: expyTex.map,
    bumpMap: expyTex.bumpMap,
    bumpScale: 0.14,
    roughnessMap: expyTex.roughnessMap,
    roughness: 0.84,
    metalness: 0.08,
  });
  roadMaterials.push(expyMat);
  const expyMesh = new THREE.Mesh(finalizeBuilder(expresswayDeckBuilder), expyMat);
  expyMesh.name = 'road-radial-expressways';
  expyMesh.receiveShadow = true;
  group.add(expyMesh);

  // -------------------------------------------------------------------------
  // 4. Urban Grid Avenues Connecting Rings 2–5 (Auto-clipped around landmarks & lakes!)
  // -------------------------------------------------------------------------
  const candidateAvenues: Array<[number, number, number, number]> = [
    // East-West Urban Avenues
    [-1180, -385, -285, -385],   // Ping'an Ave West
    [68, -385, 1180, -385],      // Ping'an Ave East
    [-1180, -178, -310, -178],   // Chegongzhuang / Zizhuyuan West
    [310, -178, 1180, -178],     // Chaoyang North Rd East
    [-1180, 195, -55, 195],      // Guang'anmen / Liangguang West
    [225, 195, 1180, 195],       // Guangqumen / Liangguang East
    [-1180, -595, -310, -595],   // Zhichun Rd / Haidian
    [310, -595, 1180, -595],     // Taiyanggong / Wangjing South
    [-820, -825, -165, -825],    // North 4th-3rd Zhongguancun East-West
    [165, -825, 1180, -825],     // Datun / Wangjing
    [-1180, 445, -180, 445],     // South 2.5 West
    [160, 445, 1180, 445],       // South 2.5 East
    [-1180, 700, 1180, 700],     // South 3.5-4 Avenue
    // North-South Urban Avenues
    [185, -1300, 185, -32],      // Dongsi / Andingmen North-South
    [185, 32, 185, 155],         // Chongwenmen
    [-185, 32, -185, 1150],      // Xidan / Xuanwumen South
    [420, -1300, 420, 1150],     // East 2.5 / Sanlitun / Shuangjing
    [-420, -1300, -420, -140],   // West 2.5 / Xizhimen Outer
    [-675, -1180, -675, 820],    // Zhongguancun / Wanshou Rd
    [675, -1180, 675, 1150],     // Dawang / Wangjing / Yizhuang corridor
    [980, -1180, 980, 1150],     // East 4.5 Avenue
    [-980, -650, -980, 820],     // West 4.5 Avenue
  ];

  // Auto-split any grid avenue around landmarks, lakes, or mountain hills so ZERO clipping occurs!
  for (const [ax, az, bx, bz] of candidateAvenues) {
    const len = Math.hypot(bx - ax, bz - az);
    const steps = Math.max(4, Math.ceil(len / 18));
    let currentRun: Array<[number, number]> = [];

    const flushRun = () => {
      if (currentRun.length >= 2) {
        registerPolylineAsExclusion(currentRun, 6.2);
        const pts3D = samplePolyline3D(currentRun, 22, 0.28);
        appendRoadRibbon(pts3D, {
          width: 9.2,
          closed: false,
          tileLength: 22,
          hasMedian: false,
          hasGuardrails: false,
          skirtDepth: 0.7,
          deckBuilder: avenueDeckBuilder,
          concreteBuilder,
        });
      }
      currentRun = [];
    };

    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = ax + (bx - ax) * t;
      const z = az + (bz - az) * t;
      const tH = getTerrainHeight(x, z);
      // Exclude near landmarks, lakes, forbidden city/tiananmen/olympic pads, or hills
      // Note: allow crossing Ring Roads & Chang'an Ave (since avenue is at y=0.28, cleanly below them!)
      const blocked =
        tH < -0.15 ||
        tH > 6 ||
        (Math.abs(x) < 142 && z > -282 && z < 128) ||
        (Math.abs(x) < 155 && z > -1265 && z < -740);
      // Also check landmarks directly via exclusion except ring/axis roads
      let hitsLandmark = blocked;
      if (!hitsLandmark) {
        // Quick probe: if inside exclusion zone while NOT near a ring/axis/changan, it's a landmark or lake!
        if (isPointInExclusionZone(x, z, 6)) {
          const nearChangan = Math.abs(z) < 34;
          const nearAxis = Math.abs(x) < 30 && z > -1060 && z < 430;
          let nearRing = false;
          for (const r of RINGS) {
            if (
              Math.abs(Math.abs(x) - r.halfWidth) < 26 ||
              Math.abs(z - r.northZ) < 26 ||
              Math.abs(z - r.southZ) < 26
            ) {
              nearRing = true;
              break;
            }
          }
          if (!nearChangan && !nearAxis && !nearRing) {
            hitsLandmark = true;
          }
        }
      }

      if (hitsLandmark) {
        flushRun();
      } else {
        currentRun.push([x, z]);
      }
    }
    flushRun();
  }

  const aveTex = createRoadTexture(4);
  const aveMat = new THREE.MeshStandardMaterial({
    map: aveTex.map,
    bumpMap: aveTex.bumpMap,
    bumpScale: 0.12,
    roughnessMap: aveTex.roughnessMap,
    roughness: 0.86,
    metalness: 0.06,
  });
  roadMaterials.push(aveMat);
  const aveMesh = new THREE.Mesh(finalizeBuilder(avenueDeckBuilder), aveMat);
  aveMesh.name = 'road-urban-avenues';
  aveMesh.receiveShadow = true;
  group.add(aveMesh);

  // -------------------------------------------------------------------------
  // 5. Nine Iconic Multi-Level Stacked / Cloverleaf Interchanges (立交桥)
  // -------------------------------------------------------------------------
  const jianxiangPt = findRingIntersection(RING_MAP.ring4, -80, -490, -668, -2038) ?? [-257, -960];
  const wuyuanPt = findRingIntersection(RING_MAP.ring5, 310, -490, 1185, -1125) ?? [1152, -1104];

  const interchanges: InterchangeNode[] = [
    { nameZh: '西直门桥', x: xzmPoint.x, z: xzmPoint.z, radius: 34, baseY: RING_MAP.ring2.elevation, rotY: xzmPoint.angle, scale: 0.92, stacked: true },
    { nameZh: '东直门桥', x: dzmPoint.x, z: dzmPoint.z, radius: 34, baseY: RING_MAP.ring2.elevation, rotY: dzmPoint.angle, scale: 0.92, stacked: false },
    { nameZh: '建国门桥', x: RING_MAP.ring2.halfWidth, z: 0, radius: 34, baseY: RING_MAP.ring2.elevation, rotY: 0, scale: 0.92, stacked: false },
    { nameZh: '复兴门桥', x: -RING_MAP.ring2.halfWidth, z: 0, radius: 34, baseY: RING_MAP.ring2.elevation, rotY: 0, scale: 0.92, stacked: false },
    { nameZh: '国贸桥', x: RING_MAP.ring3.halfWidth, z: 0, radius: 38, baseY: RING_MAP.ring3.elevation, rotY: 0, scale: 1.0, stacked: true },
    { nameZh: '健翔桥', x: jianxiangPt[0], z: jianxiangPt[1], radius: 38, baseY: RING_MAP.ring4.elevation, rotY: 0.34, scale: 1.0, stacked: true },
    { nameZh: '四惠桥', x: RING_MAP.ring4.halfWidth, z: 0, radius: 38, baseY: RING_MAP.ring4.elevation, rotY: 0, scale: 1.05, stacked: true },
    { nameZh: '六里桥', x: -RING_MAP.ring3.halfWidth, z: 210, radius: 36, baseY: RING_MAP.ring3.elevation, rotY: 0.48, scale: 0.96, stacked: false },
    { nameZh: '五元桥', x: wuyuanPt[0], z: wuyuanPt[1], radius: 40, baseY: RING_MAP.ring5.elevation, rotY: -0.62, scale: 1.08, stacked: true },
  ];

  for (const ic of interchanges) {
    registeredInterchanges.push(ic);
    appendCloverleafInterchange(ic, rampDeckBuilder, concreteBuilder, pierPositions, rampLampPositions);
  }

  const rampTex = createRoadTexture(4);
  const rampMat = new THREE.MeshStandardMaterial({
    map: rampTex.map,
    bumpMap: rampTex.bumpMap,
    bumpScale: 0.14,
    roughnessMap: rampTex.roughnessMap,
    roughness: 0.82,
    metalness: 0.08,
  });
  roadMaterials.push(rampMat);
  const rampMesh = new THREE.Mesh(finalizeBuilder(rampDeckBuilder), rampMat);
  rampMesh.name = 'road-interchange-ramps';
  rampMesh.castShadow = true;
  rampMesh.receiveShadow = true;
  group.add(rampMesh);

  // Merged concrete infrastructure (curbs, guardrails, medians, box girders)
  const concreteMesh = new THREE.Mesh(finalizeBuilder(concreteBuilder), concreteMat);
  concreteMesh.name = 'road-concrete-structure';
  concreteMesh.receiveShadow = true;
  group.add(concreteMesh);

  // -------------------------------------------------------------------------
  // 6. Viaduct Bridge Piers (InstancedMesh)
  // -------------------------------------------------------------------------
  if (pierPositions.length > 0) {
    const pierColGeom = new THREE.CylinderGeometry(0.85, 1.05, 1, 8);
    const pierCapGeom = new THREE.BoxGeometry(1, 0.9, 1.8);
    const pierCols = new THREE.InstancedMesh(pierColGeom, concreteMat, pierPositions.length);
    const pierCaps = new THREE.InstancedMesh(pierCapGeom, concreteMat, pierPositions.length);
    pierCols.frustumCulled = false;
    pierCaps.frustumCulled = false;
    pierCols.castShadow = true;
    pierCols.receiveShadow = true;

    const dummy = new THREE.Object3D();
    for (let i = 0; i < pierPositions.length; i++) {
      const p = pierPositions[i];
      const h = Math.max(1.2, p.topY - p.bottomY);
      dummy.position.set(p.x, p.bottomY + h * 0.5, p.z);
      dummy.rotation.set(0, p.rotY, 0);
      dummy.scale.set(1, h, 1);
      dummy.updateMatrix();
      pierCols.setMatrixAt(i, dummy.matrix);

      dummy.position.set(p.x, p.topY - 0.35, p.z);
      dummy.scale.set(Math.max(4.5, p.width * 0.72), 1, 1);
      dummy.updateMatrix();
      pierCaps.setMatrixAt(i, dummy.matrix);
    }
    pierCols.instanceMatrix.needsUpdate = true;
    pierCaps.instanceMatrix.needsUpdate = true;
    group.add(pierCols, pierCaps);
  }

  // -------------------------------------------------------------------------
  // 7. Highway Streetlights (Rings 2–5 & Expressways) + Chang'an Ave 玉兰灯!
  // -------------------------------------------------------------------------
  const poleMat = new THREE.MeshStandardMaterial({
    color: 0x5c6470,
    roughness: 0.45,
    metalness: 0.72,
  });

  const warmLampMat = new THREE.MeshStandardMaterial({
    color: 0xfff0c8,
    emissive: new THREE.Color(0xffbe4d),
    emissiveIntensity: 0.1,
    roughness: 0.2,
    metalness: 0.1,
  });

  const coolLampMat = new THREE.MeshStandardMaterial({
    color: 0xf4f8ff,
    emissive: new THREE.Color(0xffe7b8),
    emissiveIntensity: 0.1,
    roughness: 0.2,
    metalness: 0.1,
  });

  // Highway cobra-head poles (single InstancedMesh for poles + 2 InstancedMeshes for warm/cool dual lamp heads)
  const poleGeom = new THREE.CylinderGeometry(0.14, 0.22, 5.2, 5);
  poleGeom.translate(0, 2.6, 0);
  const armGeom = new THREE.BoxGeometry(3.2, 0.16, 0.16);
  armGeom.translate(0, 5.15, 0);
  // Merge pole + dual cross-arm manually via simple BufferGeometry combo or 2 meshes
  const lampHeadGeom = new THREE.SphereGeometry(0.46, 6, 5);

  const warmPosts = lampPosts.filter((p) => !p.isCool);
  const coolPosts = lampPosts.filter((p) => p.isCool);
  const totalPosts = lampPosts.length;

  const highwayPoles = new THREE.InstancedMesh(poleGeom, poleMat, totalPosts);
  const highwayArms = new THREE.InstancedMesh(armGeom, poleMat, totalPosts);
  highwayPoles.frustumCulled = false;
  highwayArms.frustumCulled = false;

  const warmHeads = new THREE.InstancedMesh(
    lampHeadGeom,
    warmLampMat,
    warmPosts.length * 2 + rampLampPositions.length
  );
  const coolHeads = new THREE.InstancedMesh(lampHeadGeom, coolLampMat, Math.max(1, coolPosts.length * 2));
  warmHeads.frustumCulled = false;
  coolHeads.frustumCulled = false;

  const dummy = new THREE.Object3D();
  for (let i = 0; i < totalPosts; i++) {
    const p = lampPosts[i];
    dummy.position.set(p.x, p.y, p.z);
    dummy.rotation.set(0, p.rotY, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    highwayPoles.setMatrixAt(i, dummy.matrix);
    highwayArms.setMatrixAt(i, dummy.matrix);
  }
  highwayPoles.instanceMatrix.needsUpdate = true;
  highwayArms.instanceMatrix.needsUpdate = true;

  let wIdx = 0;
  for (const p of warmPosts) {
    const cosY = Math.cos(p.rotY);
    const sinY = Math.sin(p.rotY);
    for (const side of [-1.5, 1.5]) {
      dummy.position.set(p.x + cosY * side, p.y + 5.1, p.z - sinY * side);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1.2, 0.65, 1.2);
      dummy.updateMatrix();
      warmHeads.setMatrixAt(wIdx++, dummy.matrix);
    }
  }
  for (const [rx, ry, rz] of rampLampPositions) {
    dummy.position.set(rx, ry, rz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1.3, 0.9, 1.3);
    dummy.updateMatrix();
    warmHeads.setMatrixAt(wIdx++, dummy.matrix);
  }
  warmHeads.instanceMatrix.needsUpdate = true;

  let cIdx = 0;
  for (const p of coolPosts) {
    const cosY = Math.cos(p.rotY);
    const sinY = Math.sin(p.rotY);
    for (const side of [-1.5, 1.5]) {
      dummy.position.set(p.x + cosY * side, p.y + 5.1, p.z - sinY * side);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1.2, 0.65, 1.2);
      dummy.updateMatrix();
      coolHeads.setMatrixAt(cIdx++, dummy.matrix);
    }
  }
  coolHeads.instanceMatrix.needsUpdate = true;
  group.add(highwayPoles, highwayArms, warmHeads, coolHeads);

  // Iconic Chang'an Avenue 玉兰灯 (Imperial Magnolia Streetlights: cream-gold column + 5-globe blossom crown!)
  const yulanPoleMat = new THREE.MeshStandardMaterial({
    color: 0xe2d6be,
    roughness: 0.35,
    metalness: 0.35,
  });
  const yulanGlobeMat = new THREE.MeshStandardMaterial({
    color: 0xfff8e7,
    emissive: new THREE.Color(0xffd27a),
    emissiveIntensity: 0.15,
    roughness: 0.18,
    metalness: 0.05,
  });

  const yulanPoleGeom = new THREE.CylinderGeometry(0.18, 0.36, 6.2, 6);
  yulanPoleGeom.translate(0, 3.1, 0);
  const yulanGlobeGeom = new THREE.SphereGeometry(0.42, 7, 6);

  const yulanPoles = new THREE.InstancedMesh(yulanPoleGeom, yulanPoleMat, yulanLampPositions.length);
  // 5 pearl globes per Magnolia lamp (1 center pinnacle + 4 blooming side globes)
  const yulanGlobes = new THREE.InstancedMesh(yulanGlobeGeom, yulanGlobeMat, yulanLampPositions.length * 5);
  yulanPoles.frustumCulled = false;
  yulanGlobes.frustumCulled = false;

  const globeOffsets: Array<[number, number, number, number]> = [
    [0, 6.55, 0, 1.15],
    [0.75, 5.75, 0, 0.92],
    [-0.75, 5.75, 0, 0.92],
    [0, 5.75, 0.75, 0.92],
    [0, 5.75, -0.75, 0.92],
  ];

  let gIdx = 0;
  for (let i = 0; i < yulanLampPositions.length; i++) {
    const [lx, ly, lz] = yulanLampPositions[i];
    dummy.position.set(lx, ly, lz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    yulanPoles.setMatrixAt(i, dummy.matrix);

    for (const [ox, oy, oz, sc] of globeOffsets) {
      dummy.position.set(lx + ox, ly + oy, lz + oz);
      dummy.scale.setScalar(sc);
      dummy.updateMatrix();
      yulanGlobes.setMatrixAt(gIdx++, dummy.matrix);
    }
  }
  yulanPoles.instanceMatrix.needsUpdate = true;
  yulanGlobes.instanceMatrix.needsUpdate = true;
  group.add(yulanPoles, yulanGlobes);

  // -------------------------------------------------------------------------
  // 8. Toggleable Analytical Overlays (Ring Road Highlight + Central Axis Line)
  // -------------------------------------------------------------------------
  const overlays = buildOverlays();
  overlays.ringOverlayGroup.visible = false;
  overlays.centralAxisGroup.visible = false;
  group.add(overlays.ringOverlayGroup, overlays.centralAxisGroup);

  // -------------------------------------------------------------------------
  // Module Lifecycle: update / setSnow / setSubwayXray / dispose
  // -------------------------------------------------------------------------
  const update = (state: UpdateState): void => {
    const nf = state.nightFactor;

    // Streetlights & Chang'an Ave Yulan Magnolia lamps glow richly at night without bloom blowout
    const lampGlow = 0.06 + nf * nf * 1.75 + Math.min(1, nf * 2) * 0.25;
    warmLampMat.emissiveIntensity = lampGlow;
    coolLampMat.emissiveIntensity = lampGlow * 0.9;
    yulanGlobeMat.emissiveIntensity = 0.08 + nf * 1.95;

    // Analytical overlays visibility & gentle living shimmer
    overlays.ringOverlayGroup.visible = state.layers.ringOverlay;
    overlays.centralAxisGroup.visible = state.layers.centralAxisLine;

    if (state.layers.ringOverlay) {
      const pulse = 0.85 + 0.15 * Math.sin(state.elapsed * 2.1);
      for (let i = 0; i < overlays.ringMaterials.length; i++) {
        const isRibbon = i % 2 === 0;
        overlays.ringMaterials[i].opacity = (isRibbon ? 0.38 : 0.85) * pulse;
      }
    }

    if (state.layers.centralAxisLine) {
      const t = state.elapsed;
      const corePulse = 0.86 + 0.14 * Math.sin(t * 2.6);
      overlays.axisPulseMaterials[0].opacity = 0.94 * corePulse;
      overlays.axisPulseMaterials[1].opacity = 0.32 * corePulse;
      overlays.axisPulseMaterials[2].opacity = 0.20 + 0.06 * Math.sin(t * 1.8);

      for (let i = 0; i < overlays.axisRingMeshes.length; i++) {
        const sc = 0.85 + 0.25 * Math.sin(t * 2.2 - i * 0.65);
        overlays.axisRingMeshes[i].scale.setScalar(sc);
      }
    }
  };

  const setSnow = (amount: number): void => {
    const a = Math.max(0, Math.min(1, amount));
    concreteMat.color.copy(baseConcreteColor).lerp(snowConcreteColor, a * 0.85);
    const roadTint = 1 + a * 0.28;
    for (const mat of roadMaterials) {
      mat.color.setRGB(roadTint, roadTint, Math.min(1.38, roadTint * 1.04));
    }
  };

  const setSubwayXray = (on: boolean): void => {
    for (const mat of roadMaterials) {
      mat.transparent = on;
      mat.opacity = on ? 0.34 : 1.0;
      mat.depthWrite = !on;
      mat.needsUpdate = true;
    }
    concreteMat.transparent = on;
    concreteMat.opacity = on ? 0.32 : 1.0;
    concreteMat.depthWrite = !on;
    concreteMat.needsUpdate = true;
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
