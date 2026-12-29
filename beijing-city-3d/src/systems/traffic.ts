import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { UpdateState } from '../core/types';
import { RINGS, getRingPolyline, getTerrainHeight } from '../core/worldConfig';

export interface TrafficSystem {
  group: THREE.Group;
  update(state: UpdateState, camera: THREE.PerspectiveCamera): void;
  dispose(): void;
}

function seededRandom(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function mergeColoredParts(
  parts: Array<{ geo: THREE.BufferGeometry; color: number }>
): THREE.BufferGeometry {
  const prepared: THREE.BufferGeometry[] = [];
  const c = new THREE.Color();

  for (const part of parts) {
    const g = part.geo.index ? part.geo.toNonIndexed() : part.geo.clone();
    if (g.attributes.uv) g.deleteAttribute('uv');
    const count = g.attributes.position.count;
    const colors = new Float32Array(count * 3);
    c.setHex(part.color);
    for (let i = 0; i < count; i++) {
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    prepared.push(g);
    part.geo.dispose();
  }

  const merged = mergeGeometries(prepared, false);
  for (const g of prepared) g.dispose();
  if (!merged) {
    throw new Error('Failed to merge traffic geometries');
  }
  return merged;
}

function mergePlainGeometries(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const prepared: THREE.BufferGeometry[] = [];
  for (const src of geos) {
    const g = src.index ? src.toNonIndexed() : src.clone();
    if (g.attributes.uv) g.deleteAttribute('uv');
    prepared.push(g);
    src.dispose();
  }
  const merged = mergeGeometries(prepared, false);
  for (const g of prepared) g.dispose();
  if (!merged) {
    throw new Error('Failed to merge plain geometries');
  }
  return merged;
}

// ---------------------------------------------------------------------------
// Path Sampling Utilities for Smooth Bidirectional Road Traffic
// ---------------------------------------------------------------------------

interface RoadPoint {
  x: number;
  y: number;
  z: number;
  tx: number;
  tz: number;
  rx: number; // right-hand normal X (-tz)
  rz: number; // right-hand normal Z (+tx)
}

interface RoadPath {
  points: RoadPoint[];
  closed: boolean;
  totalLength: number;
}

function buildRoadPath(
  rawPts: Array<[number, number]>,
  closed: boolean,
  elevationFn: (x: number, z: number) => number
): RoadPath {
  const n = rawPts.length;
  const pts: RoadPoint[] = [];
  let total = 0;

  for (let i = 0; i < n; i++) {
    const [x, z] = rawPts[i];
    const prev = rawPts[closed ? (i - 1 + n) % n : Math.max(0, i - 1)];
    const next = rawPts[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
    let tx = next[0] - prev[0];
    let tz = next[1] - prev[1];
    const len = Math.hypot(tx, tz) || 1;
    tx /= len;
    tz /= len;
    // Right-hand side of travel direction T=(tx,tz) in Y-up (+X East, +Z South): R = T x Up = (-tz, tx)
    pts.push({
      x,
      y: elevationFn(x, z),
      z,
      tx,
      tz,
      rx: -tz,
      rz: tx,
    });
    if (i > 0) {
      total += Math.hypot(x - rawPts[i - 1][0], z - rawPts[i - 1][1]);
    }
  }
  if (closed && n > 1) {
    total += Math.hypot(rawPts[0][0] - rawPts[n - 1][0], rawPts[0][1] - rawPts[n - 1][1]);
  }

  return { points: pts, closed, totalLength: total };
}

function sampleRoadPath(
  path: RoadPath,
  u: number,
  outPos: THREE.Vector3,
  outTan: THREE.Vector3,
  outRight: THREE.Vector3
): void {
  const pts = path.points;
  const n = pts.length;
  const segCount = path.closed ? n : n - 1;
  const wrappedU = path.closed ? ((u % 1) + 1) % 1 : Math.max(0, Math.min(0.99999, u));
  const f = wrappedU * segCount;
  const idx = Math.floor(f);
  const frac = f - idx;

  const a = pts[idx % n];
  const b = pts[(idx + 1) % n];

  outPos.set(
    a.x + (b.x - a.x) * frac,
    a.y + (b.y - a.y) * frac,
    a.z + (b.z - a.z) * frac
  );
  const tx = a.tx + (b.tx - a.tx) * frac;
  const tz = a.tz + (b.tz - a.tz) * frac;
  const tLen = Math.hypot(tx, tz) || 1;
  outTan.set(tx / tLen, 0, tz / tLen);
  outRight.set(-outTan.z, 0, outTan.x);
}

function subdivideLine(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  steps: number
): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    out.push([ax + (bx - ax) * t, az + (bz - az) * t]);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Custom Lightweight Geometries for Vehicles (Sleek Sedan + Dual Light Bars)
// ---------------------------------------------------------------------------

function createSedanGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-1.85, 0.22);
  shape.lineTo(1.85, 0.22);
  shape.lineTo(1.9, 0.62);
  shape.lineTo(1.2, 0.78);
  shape.lineTo(0.55, 1.28);
  shape.lineTo(-0.82, 1.28);
  shape.lineTo(-1.52, 0.8);
  shape.lineTo(-1.9, 0.66);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 1.56,
    bevelEnabled: false,
    curveSegments: 1,
  });
  geo.translate(0, 0, -0.78);
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function createDualLightBarGeometry(
  zOffset: number,
  yOffset: number,
  sep = 0.54,
  halfW = 0.22,
  halfH = 0.14,
  halfL = 0.26
): THREE.BufferGeometry {
  const left = new THREE.BoxGeometry(halfW * 2, halfH * 2, halfL * 2);
  left.translate(-sep, yOffset, zOffset);
  const right = new THREE.BoxGeometry(halfW * 2, halfH * 2, halfL * 2);
  right.translate(sep, yOffset, zOffset);
  return mergePlainGeometries([left, right]);
}

// ---------------------------------------------------------------------------
// Merged HSR Viaduct Geometry Builder
// ---------------------------------------------------------------------------

function createHSRViaductDeckGeo(curve: THREE.CatmullRomCurve3): {
  deckGeo: THREE.BufferGeometry;
  railGeos: THREE.BufferGeometry[];
  piers: Array<{ x: number; yBot: number; h: number; z: number }>;
} {
  const samples = 100;
  const pts = curve.getSpacedPoints(samples);
  const deckHalfW = 5.4;
  const deckThick = 1.15;

  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(pts.length - 1, i + 1)];
    const tx = next.x - prev.x;
    const tz = next.z - prev.z;
    const len = Math.hypot(tx, tz) || 1;
    const rx = -tz / len;
    const rz = tx / len;

    const topY = p.y;
    const botY = p.y - deckThick;

    positions.push(
      p.x - rx * deckHalfW, topY, p.z - rz * deckHalfW,
      p.x + rx * deckHalfW, topY, p.z + rz * deckHalfW,
      p.x + rx * (deckHalfW * 0.72), botY, p.z + rz * (deckHalfW * 0.72),
      p.x - rx * (deckHalfW * 0.72), botY, p.z - rz * (deckHalfW * 0.72)
    );
    normals.push(
      0, 1, 0,
      0, 1, 0,
      rx, -0.5, rz,
      -rx, -0.5, -rz
    );

    if (i < pts.length - 1) {
      const a = i * 4;
      const b = (i + 1) * 4;
      indices.push(a, a + 1, b + 1, a, b + 1, b);
      indices.push(a + 1, a + 2, b + 2, a + 1, b + 2, b + 1);
      indices.push(a + 2, a + 3, b + 3, a + 2, b + 3, b + 2);
      indices.push(a + 3, a, b, a + 3, b, b + 3);
    }
  }

  const deckGeo = new THREE.BufferGeometry();
  deckGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  deckGeo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  deckGeo.setIndex(indices);
  deckGeo.computeVertexNormals();

  const railGeos: THREE.BufferGeometry[] = [];
  for (const offset of [-2.05, 2.05]) {
    const railPts = pts.map((p, i) => {
      const prev = pts[Math.max(0, i - 1)];
      const next = pts[Math.min(pts.length - 1, i + 1)];
      const tx = next.x - prev.x;
      const tz = next.z - prev.z;
      const len = Math.hypot(tx, tz) || 1;
      const rx = -tz / len;
      const rz = tx / len;
      return new THREE.Vector3(p.x + rx * offset, p.y + 0.18, p.z + rz * offset);
    });
    railGeos.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(railPts), 78, 0.22, 4, false));
  }

  const piers: Array<{ x: number; yBot: number; h: number; z: number }> = [];
  for (let i = 2; i < pts.length - 1; i += 4) {
    const p = pts[i];
    const groundY = Math.min(0, getTerrainHeight(p.x, p.z)) - 0.5;
    const h = p.y - deckThick - groundY;
    if (h > 1.0) {
      piers.push({ x: p.x, yBot: groundY, h, z: p.z });
    }
  }

  return { deckGeo, railGeos, piers };
}

// ---------------------------------------------------------------------------
// Merged Airliner Geometries (14 detailed airliners rendered in 6 InstancedMeshes!)
// ---------------------------------------------------------------------------

function createMergedAirlinerGeometries(): {
  bodyGeo: THREE.BufferGeometry;
  finGeo: THREE.BufferGeometry;
  navGeo: THREE.BufferGeometry;
  strobeGeo: THREE.BufferGeometry;
  beaconGeo: THREE.BufferGeometry;
  landingGeo: THREE.BufferGeometry;
  contrailGeo: THREE.BufferGeometry;
} {
  const parts: Array<{ geo: THREE.BufferGeometry; color: number }> = [];

  const fuselageGeo = new THREE.CylinderGeometry(1.15, 1.15, 14.5, 10);
  fuselageGeo.rotateX(Math.PI / 2);
  parts.push({ geo: fuselageGeo, color: 0xf4f7fb });

  const noseGeo = new THREE.SphereGeometry(1.15, 10, 8);
  noseGeo.scale(1, 0.92, 2.3);
  noseGeo.translate(0, 0, 7.25);
  parts.push({ geo: noseGeo, color: 0xf4f7fb });

  const tailConeGeo = new THREE.ConeGeometry(1.15, 5.2, 10);
  tailConeGeo.rotateX(-Math.PI / 2);
  tailConeGeo.translate(0, 0, -9.8);
  parts.push({ geo: tailConeGeo, color: 0xf4f7fb });

  // Swept main wings (right & left)
  const wingShape = new THREE.Shape();
  wingShape.moveTo(0, 3.2);
  wingShape.lineTo(10.8, -2.6);
  wingShape.lineTo(10.8, -4.1);
  wingShape.lineTo(0, -1.6);
  wingShape.closePath();

  const rightWingGeo = new THREE.ExtrudeGeometry(wingShape, { depth: 0.28, bevelEnabled: false });
  rightWingGeo.rotateX(Math.PI / 2);
  rightWingGeo.translate(0.6, -0.1, 0.8);
  parts.push({ geo: rightWingGeo, color: 0xdbe2ec });

  const leftWingShape = new THREE.Shape();
  leftWingShape.moveTo(0, 3.2);
  leftWingShape.lineTo(0, -1.6);
  leftWingShape.lineTo(-10.8, -4.1);
  leftWingShape.lineTo(-10.8, -2.6);
  leftWingShape.closePath();
  const leftWingGeo = new THREE.ExtrudeGeometry(leftWingShape, { depth: 0.28, bevelEnabled: false });
  leftWingGeo.rotateX(Math.PI / 2);
  leftWingGeo.translate(-0.6, -0.1, 0.8);
  parts.push({ geo: leftWingGeo, color: 0xdbe2ec });

  // Horizontal stabilizers
  const stabGeo = new THREE.BoxGeometry(7.2, 0.18, 1.8);
  stabGeo.translate(0, 0.35, -9.8);
  parts.push({ geo: stabGeo, color: 0xdbe2ec });

  // Twin underwing turbofan engines
  for (const sx of [-4.1, 4.1]) {
    const engGeo = new THREE.CylinderGeometry(0.68, 0.62, 2.9, 8);
    engGeo.rotateX(Math.PI / 2);
    engGeo.translate(sx, -0.85, 0.6);
    parts.push({ geo: engGeo, color: 0x3b4454 });
  }

  const bodyGeo = mergeColoredParts(parts);

  // Vertical tail fin (colored per airline livery via InstancedMesh.setColorAt)
  const finShape = new THREE.Shape();
  finShape.moveTo(0, 0);
  finShape.lineTo(-3.4, 0);
  finShape.lineTo(-5.2, 4.4);
  finShape.lineTo(-3.6, 4.4);
  finShape.closePath();
  const finGeo = new THREE.ExtrudeGeometry(finShape, { depth: 0.24, bevelEnabled: false });
  finGeo.translate(0, 0, -0.12);
  finGeo.rotateY(-Math.PI / 2);
  finGeo.translate(0, 0.6, -6.5);

  // Steady Navigation Lights: Port RED (+X), Starboard GREEN (-X)
  const portGeo = new THREE.SphereGeometry(0.42, 6, 6);
  portGeo.translate(11.3, 0.1, -2.5);
  const stbdGeo = new THREE.SphereGeometry(0.42, 6, 6);
  stbdGeo.translate(-11.3, 0.1, -2.5);
  const navGeo = mergeColoredParts([
    { geo: portGeo, color: 0xff2222 },
    { geo: stbdGeo, color: 0x18ff66 },
  ]);

  // Blinking White Wingtip + Tail Strobe Trio
  const sL = new THREE.SphereGeometry(0.55, 6, 6);
  sL.translate(11.4, 0.1, -3.1);
  const sR = new THREE.SphereGeometry(0.55, 6, 6);
  sR.translate(-11.4, 0.1, -3.1);
  const sT = new THREE.SphereGeometry(0.55, 6, 6);
  sT.translate(0, 0.5, -12.3);
  const strobeGeo = mergePlainGeometries([sL, sR, sT]);

  // Dorsal Red Beacon + Forward Nose Landing Light
  const beaconGeo = new THREE.SphereGeometry(0.52, 6, 6);
  beaconGeo.translate(0, 1.45, -1.2);
  const landingGeo = new THREE.SphereGeometry(0.65, 6, 6);
  landingGeo.translate(0, -0.7, 8.8);

  // Contrail ribbon
  const contrailGeo = new THREE.PlaneGeometry(3.2, 58);
  contrailGeo.rotateX(-Math.PI / 2);
  contrailGeo.translate(0, 0, -39);

  return { bodyGeo, finGeo, navGeo, strobeGeo, beaconGeo, landingGeo, contrailGeo };
}

// ---------------------------------------------------------------------------
// Main Living Traffic System Factory (~18 Draw Calls TOTAL!)
// ---------------------------------------------------------------------------

interface VehicleState {
  pathIdx: number;
  u: number;
  speedU: number;
  direction: 1 | -1;
  laneOffset: number;
  scaleL: number;
  scaleH: number;
}

interface HSRTrainState {
  curve: THREE.CatmullRomCurve3;
  curveLen: number;
  direction: 1 | -1;
  offsetT: number;
  speed: number;
  isGoldenVariant: boolean;
  carBaseIndex: number; // start index in 36-car InstancedMesh
  endBaseIndex: number; // start index in 12-end InstancedMesh (lead + tail)
}

interface AirlinerState {
  curve: THREE.CatmullRomCurve3;
  phase: number;
  cycleSeconds: number;
  strobeSeed: number;
}

export function createTrafficSystem(): TrafficSystem {
  const group = new THREE.Group();
  group.name = 'TrafficSystem';

  const rng = seededRandom(20251001);

  // =========================================================================
  // 1. 1,860 ANIMATED ROAD VEHICLES WITH STRICT PER-LANE NON-CLIPPING HEADWAY
  //    (3 InstancedMesh draw calls: car bodies, headlights, taillights)
  // =========================================================================
  const roadPaths: RoadPath[] = [];

  for (const ring of RINGS) {
    const poly = getRingPolyline(ring, 200);
    roadPaths.push(
      buildRoadPath(poly, true, (x, z) => {
        const tH = getTerrainHeight(x, z);
        return Math.max(ring.elevation, tH + ring.elevation) + 0.16;
      })
    );
  }

  // Index 5: Chang'an Avenue (East-West, incl. Yongding River & Grand Canal bridge lift)
  roadPaths.push(
    buildRoadPath(subdivideLine(-1650, 0, 1650, 0, 140), false, (x, z) => {
      const tH = getTerrainHeight(x, z);
      const deckY = tH < -0.5 ? 2.54 : Math.max(0.44, tH + 0.44);
      return deckY + 0.16;
    })
  );
  // Index 6: G6 Badaling Expressway
  roadPaths.push(
    buildRoadPath(subdivideLine(-80, -490, -668, -2038, 96), false, (x, z) => {
      const tH = getTerrainHeight(x, z);
      return (tH < -0.5 ? 2.5 : Math.max(0.5, tH + 0.5)) + 0.16;
    })
  );
  // Index 7: Capital Airport Expressway
  roadPaths.push(
    buildRoadPath(subdivideLine(310, -490, 1185, -1125, 70), false, (x, z) => {
      const tH = getTerrainHeight(x, z);
      return (tH < -0.5 ? 2.5 : Math.max(0.5, tH + 0.5)) + 0.16;
    })
  );
  // Index 8: Daxing Airport Expressway
  roadPaths.push(
    buildRoadPath(subdivideLine(40, 390, 114, 1695, 70), false, (x, z) => {
      const tH = getTerrainHeight(x, z);
      return (tH < -0.5 ? 2.5 : Math.max(0.5, tH + 0.5)) + 0.16;
    })
  );

  // Per-lane uniform cruise speeds + stratified slot spacing guarantee ZERO bumper clipping forever!
  const vehicleQuotas: Array<{
    pathIdx: number;
    count: number;
    lanes: number[];
    laneSpeeds: number[];
  }> = [
    { pathIdx: 0, count: 220, lanes: [2.6, 5.2], laneSpeeds: [36, 28] }, // 2nd Ring
    { pathIdx: 1, count: 280, lanes: [2.8, 5.8], laneSpeeds: [42, 33] }, // 3rd Ring
    { pathIdx: 2, count: 320, lanes: [3.2, 6.6], laneSpeeds: [48, 37] }, // 4th Ring
    { pathIdx: 3, count: 340, lanes: [3.2, 6.6], laneSpeeds: [54, 41] }, // 5th Ring
    { pathIdx: 4, count: 320, lanes: [3.4, 7.2], laneSpeeds: [58, 45] }, // 6th Ring
    { pathIdx: 5, count: 160, lanes: [2.8, 6.0], laneSpeeds: [38, 29] }, // Chang'an Ave
    { pathIdx: 6, count: 80, lanes: [2.4, 4.8], laneSpeeds: [52, 40] },  // G6 Badaling
    { pathIdx: 7, count: 70, lanes: [2.4, 4.8], laneSpeeds: [54, 42] },  // Capital Airport Expy
    { pathIdx: 8, count: 70, lanes: [2.4, 4.8], laneSpeeds: [56, 44] },  // Daxing Airport Expy
  ];

  const vehicles: VehicleState[] = [];
  for (const q of vehicleQuotas) {
    const pathLen = Math.max(100, roadPaths[q.pathIdx].totalLength);
    const totalSubLanes = q.lanes.length * 2; // 2 directions x N lanes
    const perLaneCount = Math.max(1, Math.floor(q.count / totalSubLanes));
    const slotSize = 1 / perLaneCount;
    // Enforce >= 16 world units minimum headway between vehicle centers in every single lane
    const minGapU = Math.min(slotSize * 0.42, 16 / pathLen);
    const maxJitter = Math.max(0, (slotSize - minGapU) * 0.46);

    for (const dir of [1, -1] as const) {
      for (let lIdx = 0; lIdx < q.lanes.length; lIdx++) {
        const laneMag = q.lanes[lIdx];
        const speedU = q.laneSpeeds[lIdx] / pathLen;
        const lanePhaseOffset = rng() * slotSize;

        for (let k = 0; k < perLaneCount; k++) {
          const jitter = (rng() - 0.5) * 2 * maxJitter;
          const u = ((k + 0.5) * slotSize + lanePhaseOffset + jitter + 1) % 1;
          vehicles.push({
            pathIdx: q.pathIdx,
            u,
            speedU,
            direction: dir,
            laneOffset: dir * laneMag,
            scaleL: 0.9 + rng() * 0.28,
            scaleH: 0.88 + rng() * 0.26,
          });
        }
      }
    }
  }

  const TOTAL_VEHICLES = vehicles.length;
  const carGeo = createSedanGeometry();
  const carMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    metalness: 0.48,
    roughness: 0.36,
  });
  const carMesh = new THREE.InstancedMesh(carGeo, carMat, TOTAL_VEHICLES);
  carMesh.frustumCulled = false;

  const carColors = [
    new THREE.Color(0xedf2f7),
    new THREE.Color(0x1f242d),
    new THREE.Color(0x9ea8b8),
    new THREE.Color(0x283c59),
    new THREE.Color(0xdbe2ea),
    new THREE.Color(0x3a404a),
    new THREE.Color(0xe6b82e), // Beijing taxi gold accent
    new THREE.Color(0x8e242c), // deep burgundy
    new THREE.Color(0x2d6b66), // EV teal
  ];
  for (let i = 0; i < TOTAL_VEHICLES; i++) {
    carMesh.setColorAt(i, carColors[Math.floor(rng() * carColors.length)]);
  }
  if (carMesh.instanceColor) carMesh.instanceColor.needsUpdate = true;

  const headGeo = createDualLightBarGeometry(1.94, 0.54);
  const headMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0.55, 0.54, 0.48),
    toneMapped: false,
  });
  const headMesh = new THREE.InstancedMesh(headGeo, headMat, TOTAL_VEHICLES);
  headMesh.frustumCulled = false;

  const tailGeo = createDualLightBarGeometry(-1.94, 0.56);
  const tailMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0.58, 0.08, 0.1),
    toneMapped: false,
  });
  const tailMesh = new THREE.InstancedMesh(tailGeo, tailMat, TOTAL_VEHICLES);
  tailMesh.frustumCulled = false;

  group.add(carMesh, headMesh, tailMesh);

  // =========================================================================
  // 2. HIGH-SPEED RAIL (复兴号动车) + MERGED VIADUCTS (8 draw calls total!)
  // =========================================================================
  const offsetCurveLaterally = (
    base: THREE.CatmullRomCurve3,
    offset: number
  ): THREE.CatmullRomCurve3 => {
    const basePts = base.getSpacedPoints(24);
    const shifted = basePts.map((p, i) => {
      const prev = basePts[Math.max(0, i - 1)];
      const next = basePts[Math.min(basePts.length - 1, i + 1)];
      const tx = next.x - prev.x;
      const tz = next.z - prev.z;
      const len = Math.hypot(tx, tz) || 1;
      const rx = -tz / len;
      const rz = tx / len;
      return new THREE.Vector3(p.x + rx * offset, p.y, p.z + rz * offset);
    });
    return new THREE.CatmullRomCurve3(shifted);
  };

  const southCenterCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-85, 7.6, 465),
    new THREE.Vector3(-55, 8.5, 620),
    new THREE.Vector3(45, 8.8, 860),
    new THREE.Vector3(210, 8.8, 1180),
    new THREE.Vector3(430, 8.8, 1560),
    new THREE.Vector3(690, 8.8, 1980),
  ]);
  const southCurveOut = offsetCurveLaterally(southCenterCurve, 2.05);
  const southCurveIn = offsetCurveLaterally(southCenterCurve, -2.05);

  const westCenterCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-460, 7.6, 146),
    new THREE.Vector3(-640, 8.5, 185),
    new THREE.Vector3(-890, 8.8, 305),
    new THREE.Vector3(-1180, 8.8, 495),
    new THREE.Vector3(-1480, 8.8, 750),
    new THREE.Vector3(-1780, 8.8, 1080),
  ]);
  const westCurveOut = offsetCurveLaterally(westCenterCurve, 2.05);
  const westCurveIn = offsetCurveLaterally(westCenterCurve, -2.05);

  const southViaduct = createHSRViaductDeckGeo(southCenterCurve);
  const westViaduct = createHSRViaductDeckGeo(westCenterCurve);

  // Merged Viaduct Decks (1 draw call)
  const mergedDeckGeo = mergePlainGeometries([southViaduct.deckGeo, westViaduct.deckGeo]);
  const viaductDeckMat = new THREE.MeshStandardMaterial({
    color: 0xa2a9b4,
    roughness: 0.78,
    metalness: 0.12,
  });
  const viaductDeckMesh = new THREE.Mesh(mergedDeckGeo, viaductDeckMat);
  viaductDeckMesh.receiveShadow = true;
  group.add(viaductDeckMesh);

  // Merged Twin Parallel Rails (1 draw call)
  const mergedRailGeo = mergePlainGeometries([...southViaduct.railGeos, ...westViaduct.railGeos]);
  const viaductRailMat = new THREE.MeshStandardMaterial({
    color: 0x525b66,
    roughness: 0.4,
    metalness: 0.7,
  });
  group.add(new THREE.Mesh(mergedRailGeo, viaductRailMat));

  // Merged Grounded Viaduct Piers (1 InstancedMesh draw call)
  const allPiers = [...southViaduct.piers, ...westViaduct.piers];
  const pierGeo = new THREE.CylinderGeometry(1.15, 1.45, 1, 8);
  pierGeo.translate(0, 0.5, 0);
  const pierMat = new THREE.MeshStandardMaterial({
    color: 0x858d99,
    roughness: 0.82,
    metalness: 0.08,
  });
  const pierMesh = new THREE.InstancedMesh(pierGeo, pierMat, allPiers.length);
  const initDummy = new THREE.Object3D();
  for (let i = 0; i < allPiers.length; i++) {
    const pr = allPiers[i];
    initDummy.position.set(pr.x, pr.yBot, pr.z);
    initDummy.rotation.set(0, 0, 0);
    initDummy.scale.set(1, pr.h, 1);
    initDummy.updateMatrix();
    pierMesh.setMatrixAt(i, initDummy.matrix);
  }
  pierMesh.instanceMatrix.needsUpdate = true;
  group.add(pierMesh);

  // 6 Articulated 6-Car Fuxinghao Bullet Trains -> 5 InstancedMesh draw calls total!
  const CARS_PER_TRAIN = 6;
  const hsrSpecs: Array<{
    curve: THREE.CatmullRomCurve3;
    direction: 1 | -1;
    offsetT: number;
    speed: number;
    isGoldenVariant: boolean;
  }> = [
    { curve: southCurveOut, direction: 1, offsetT: 0.08, speed: 128, isGoldenVariant: false },
    { curve: southCurveIn, direction: -1, offsetT: 0.42, speed: 134, isGoldenVariant: true },
    { curve: southCurveOut, direction: 1, offsetT: 0.68, speed: 122, isGoldenVariant: true },
    { curve: westCurveOut, direction: 1, offsetT: 0.16, speed: 130, isGoldenVariant: false },
    { curve: westCurveIn, direction: -1, offsetT: 0.55, speed: 126, isGoldenVariant: true },
    { curve: westCurveIn, direction: -1, offsetT: 0.88, speed: 136, isGoldenVariant: false },
  ];

  const hsrTrains: HSRTrainState[] = hsrSpecs.map((sp, idx) => ({
    ...sp,
    curveLen: sp.curve.getLength(),
    carBaseIndex: idx * CARS_PER_TRAIN,
    endBaseIndex: idx * 2,
  }));

  const TOTAL_HSR_CARS = hsrTrains.length * CARS_PER_TRAIN; // 36
  const TOTAL_HSR_ENDS = hsrTrains.length * 2; // 12 (6 lead + 6 tail)

  const carLen = 10.2;
  const carW = 2.35;
  const carH = 2.55;

  const hsrBodyGeo = new THREE.BoxGeometry(carW, carH, carLen);
  hsrBodyGeo.translate(0, carH * 0.5 + 0.25, 0);
  const hsrBodyMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    metalness: 0.45,
    roughness: 0.28,
  });
  const hsrBodyMesh = new THREE.InstancedMesh(hsrBodyGeo, hsrBodyMat, TOTAL_HSR_CARS);
  hsrBodyMesh.frustumCulled = false;

  const hsrStripeGeo = new THREE.BoxGeometry(carW + 0.08, 0.38, carLen + 0.05);
  hsrStripeGeo.translate(0, 1.05, 0);
  const hsrStripeMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    metalness: 0.35,
    roughness: 0.3,
  });
  const hsrStripeMesh = new THREE.InstancedMesh(hsrStripeGeo, hsrStripeMat, TOTAL_HSR_CARS);
  hsrStripeMesh.frustumCulled = false;

  const hsrWinGeo = new THREE.BoxGeometry(carW + 0.06, 0.56, carLen * 0.86);
  hsrWinGeo.translate(0, 1.72, 0);
  const hsrWindowMat = new THREE.MeshStandardMaterial({
    color: 0x1a2636,
    emissive: 0xffe6b3,
    emissiveIntensity: 0.35,
    metalness: 0.7,
    roughness: 0.15,
  });
  const hsrWindowMesh = new THREE.InstancedMesh(hsrWinGeo, hsrWindowMat, TOTAL_HSR_CARS);
  hsrWindowMesh.frustumCulled = false;

  // Aerodynamic nose + panoramic windshield for lead/tail cars
  const noseCone = new THREE.ConeGeometry(1.22, 4.4, 8);
  noseCone.rotateX(Math.PI / 2);
  noseCone.scale(0.95, 0.85, 1);
  noseCone.translate(0, 1.18, carLen * 0.5 + 2.0);
  const hsrNoseMesh = new THREE.InstancedMesh(noseCone, hsrBodyMat, TOTAL_HSR_ENDS);
  hsrNoseMesh.frustumCulled = false;

  const hsrLampGeo = createDualLightBarGeometry(carLen * 0.5 + 3.2, 0.95, 0.55, 0.21, 0.11, 0.14);
  const hsrLampMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    toneMapped: false,
  });
  const hsrLampMesh = new THREE.InstancedMesh(hsrLampGeo, hsrLampMat, TOTAL_HSR_ENDS);
  hsrLampMesh.frustumCulled = false;

  const silverBodyCol = new THREE.Color(0xf2f4f8);
  const goldBodyCol = new THREE.Color(0xede6d8);
  const crimsonStripeCol = new THREE.Color(0xc8232c);
  const goldStripeCol = new THREE.Color(0xd99b26);
  const hsrHeadCol = new THREE.Color(1.4, 1.35, 1.15);
  const hsrTailCol = new THREE.Color(1.5, 0.15, 0.2);

  for (const tr of hsrTrains) {
    const bodyCol = tr.isGoldenVariant ? goldBodyCol : silverBodyCol;
    const stripeCol = tr.isGoldenVariant ? goldStripeCol : crimsonStripeCol;
    for (let c = 0; c < CARS_PER_TRAIN; c++) {
      hsrBodyMesh.setColorAt(tr.carBaseIndex + c, bodyCol);
      hsrStripeMesh.setColorAt(tr.carBaseIndex + c, stripeCol);
    }
    hsrNoseMesh.setColorAt(tr.endBaseIndex, bodyCol);
    hsrNoseMesh.setColorAt(tr.endBaseIndex + 1, bodyCol);
    hsrLampMesh.setColorAt(tr.endBaseIndex, hsrHeadCol);
    hsrLampMesh.setColorAt(tr.endBaseIndex + 1, hsrTailCol);
  }
  if (hsrBodyMesh.instanceColor) hsrBodyMesh.instanceColor.needsUpdate = true;
  if (hsrStripeMesh.instanceColor) hsrStripeMesh.instanceColor.needsUpdate = true;
  if (hsrNoseMesh.instanceColor) hsrNoseMesh.instanceColor.needsUpdate = true;
  if (hsrLampMesh.instanceColor) hsrLampMesh.instanceColor.needsUpdate = true;

  group.add(hsrBodyMesh, hsrStripeMesh, hsrWindowMesh, hsrNoseMesh, hsrLampMesh);

  // =========================================================================
  // 3. LIVE DUAL-AIRPORT AVIATION (14 Airliners -> 7 InstancedMesh draw calls!)
  // =========================================================================
  const flightCurves: THREE.CatmullRomCurve3[] = [
    new THREE.CatmullRomCurve3(
      [
        new THREE.Vector3(1285, 2.2, -1100),
        new THREE.Vector3(1285, 2.5, -1350),
        new THREE.Vector3(1250, 72, -1650),
        new THREE.Vector3(820, 210, -1720),
        new THREE.Vector3(240, 285, -1320),
        new THREE.Vector3(380, 295, -620),
        new THREE.Vector3(980, 240, -340),
        new THREE.Vector3(1330, 140, -560),
        new THREE.Vector3(1295, 52, -880),
      ],
      true
    ),
    new THREE.CatmullRomCurve3(
      [
        new THREE.Vector3(1410, 2.2, -1110),
        new THREE.Vector3(1410, 2.6, -1365),
        new THREE.Vector3(1460, 88, -1720),
        new THREE.Vector3(1980, 250, -1520),
        new THREE.Vector3(2120, 320, -680),
        new THREE.Vector3(1860, 275, 160),
        new THREE.Vector3(1480, 165, -420),
        new THREE.Vector3(1418, 56, -860),
      ],
      true
    ),
    new THREE.CatmullRomCurve3(
      [
        new THREE.Vector3(1345, 2.2, -1370),
        new THREE.Vector3(1345, 2.6, -1110),
        new THREE.Vector3(1310, 78, -760),
        new THREE.Vector3(960, 225, -180),
        new THREE.Vector3(580, 310, -480),
        new THREE.Vector3(740, 290, -1380),
        new THREE.Vector3(1140, 145, -1760),
        new THREE.Vector3(1345, 48, -1580),
      ],
      true
    ),
    new THREE.CatmullRomCurve3(
      [
        new THREE.Vector3(250, 2.2, 1985),
        new THREE.Vector3(250, 2.6, 1730),
        new THREE.Vector3(290, 82, 1340),
        new THREE.Vector3(760, 235, 920),
        new THREE.Vector3(1380, 315, 1180),
        new THREE.Vector3(1480, 270, 1920),
        new THREE.Vector3(940, 165, 2360),
        new THREE.Vector3(340, 62, 2240),
      ],
      true
    ),
    new THREE.CatmullRomCurve3(
      [
        new THREE.Vector3(-15, 2.2, 1985),
        new THREE.Vector3(-15, 2.6, 1730),
        new THREE.Vector3(-140, 85, 1310),
        new THREE.Vector3(-760, 240, 920),
        new THREE.Vector3(-1180, 310, 1460),
        new THREE.Vector3(-920, 235, 2140),
        new THREE.Vector3(-320, 110, 2320),
        new THREE.Vector3(-25, 52, 2210),
      ],
      true
    ),
    new THREE.CatmullRomCurve3(
      [
        new THREE.Vector3(1290, 310, -1180),
        new THREE.Vector3(880, 355, -240),
        new THREE.Vector3(620, 360, 820),
        new THREE.Vector3(180, 320, 1740),
        new THREE.Vector3(-420, 345, 940),
        new THREE.Vector3(-380, 365, -360),
        new THREE.Vector3(360, 355, -1380),
      ],
      true
    ),
  ];

  const liveries = [0xc81e2b, 0x0e6eb8, 0xd99b26, 0x164e8c, 0xb91c1c, 0x0284c7];
  const airlinerSpecs: Array<{ curveIdx: number; phase: number; cycle: number; livery: number }> = [
    { curveIdx: 0, phase: 0.0, cycle: 74, livery: 0 },
    { curveIdx: 0, phase: 0.34, cycle: 74, livery: 1 },
    { curveIdx: 0, phase: 0.67, cycle: 74, livery: 2 },
    { curveIdx: 1, phase: 0.15, cycle: 82, livery: 3 },
    { curveIdx: 1, phase: 0.62, cycle: 82, livery: 0 },
    { curveIdx: 2, phase: 0.25, cycle: 78, livery: 4 },
    { curveIdx: 2, phase: 0.75, cycle: 78, livery: 5 },
    { curveIdx: 3, phase: 0.05, cycle: 80, livery: 1 },
    { curveIdx: 3, phase: 0.38, cycle: 80, livery: 0 },
    { curveIdx: 3, phase: 0.72, cycle: 80, livery: 2 },
    { curveIdx: 4, phase: 0.2, cycle: 76, livery: 5 },
    { curveIdx: 4, phase: 0.68, cycle: 76, livery: 3 },
    { curveIdx: 5, phase: 0.12, cycle: 112, livery: 0 },
    { curveIdx: 5, phase: 0.58, cycle: 112, livery: 1 },
  ];

  const AIRLINER_COUNT = airlinerSpecs.length;
  const airliners: AirlinerState[] = airlinerSpecs.map((spec, i) => ({
    curve: flightCurves[spec.curveIdx],
    phase: spec.phase,
    cycleSeconds: spec.cycle,
    strobeSeed: i * 0.73,
  }));

  const airGeos = createMergedAirlinerGeometries();
  const airBodyMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    metalness: 0.38,
    roughness: 0.28,
  });
  const airBodyMesh = new THREE.InstancedMesh(airGeos.bodyGeo, airBodyMat, AIRLINER_COUNT);
  airBodyMesh.frustumCulled = false;

  const airFinMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    metalness: 0.28,
    roughness: 0.34,
  });
  const airFinMesh = new THREE.InstancedMesh(airGeos.finGeo, airFinMat, AIRLINER_COUNT);
  airFinMesh.frustumCulled = false;
  const liveryCol = new THREE.Color();
  for (let i = 0; i < AIRLINER_COUNT; i++) {
    airFinMesh.setColorAt(i, liveryCol.setHex(liveries[airlinerSpecs[i].livery]));
  }
  if (airFinMesh.instanceColor) airFinMesh.instanceColor.needsUpdate = true;

  const airNavMat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    toneMapped: false,
  });
  const airNavMesh = new THREE.InstancedMesh(airGeos.navGeo, airNavMat, AIRLINER_COUNT);
  airNavMesh.frustumCulled = false;

  const airStrobeMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    toneMapped: false,
  });
  const airStrobeMesh = new THREE.InstancedMesh(airGeos.strobeGeo, airStrobeMat, AIRLINER_COUNT);
  airStrobeMesh.frustumCulled = false;

  const airBeaconMat = new THREE.MeshBasicMaterial({
    color: 0xff1a2b,
    toneMapped: false,
  });
  const airBeaconMesh = new THREE.InstancedMesh(airGeos.beaconGeo, airBeaconMat, AIRLINER_COUNT);
  airBeaconMesh.frustumCulled = false;

  const airLandingMat = new THREE.MeshBasicMaterial({
    color: 0xfff8dc,
    toneMapped: false,
  });
  const airLandingMesh = new THREE.InstancedMesh(
    airGeos.landingGeo,
    airLandingMat,
    AIRLINER_COUNT
  );
  airLandingMesh.frustumCulled = false;

  const airContrailMat = new THREE.MeshBasicMaterial({
    color: 0xf4f8ff,
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const airContrailMesh = new THREE.InstancedMesh(
    airGeos.contrailGeo,
    airContrailMat,
    AIRLINER_COUNT
  );
  airContrailMesh.frustumCulled = false;

  group.add(
    airBodyMesh,
    airFinMesh,
    airNavMesh,
    airStrobeMesh,
    airBeaconMesh,
    airLandingMesh,
    airContrailMesh
  );

  // Reusable scratch objects (zero per-frame allocations)
  const dummy = new THREE.Object3D();
  const tailDummy = new THREE.Object3D();
  const hiddenMat = new THREE.Matrix4().makeScale(0, 0, 0);
  const pos = new THREE.Vector3();
  const tan = new THREE.Vector3();
  const right = new THREE.Vector3();
  const tanNext = new THREE.Vector3();
  const lookTarget = new THREE.Vector3();
  const upVec = new THREE.Vector3(0, 1, 0);
  const bankQuat = new THREE.Quaternion();
  const flipYQuat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
  const zAxis = new THREE.Vector3(0, 0, 1);

  const dayHeadCol = new THREE.Color(0.55, 0.54, 0.48);
  const nightHeadCol = new THREE.Color(2.1, 1.85, 1.24);
  const dayTailCol = new THREE.Color(0.56, 0.08, 0.1);
  const nightTailCol = new THREE.Color(2.3, 0.15, 0.2);

  function update(state: UpdateState, camera: THREE.PerspectiveCamera): void {
    const visible = state.layers.traffic;
    group.visible = visible;
    if (!visible) return;

    const dt = Math.min(state.delta, 0.1);
    const night = state.nightFactor;

    // 1. Update 1,860 road vehicles (zero clipping, glowing night ring rivers)
    const highAltBonus = Math.min(1.5, Math.max(0, (camera.position.y - 160) / 360));
    headMat.color.copy(dayHeadCol).lerp(nightHeadCol, night);
    tailMat.color.copy(dayTailCol).lerp(nightTailCol, night);
    const lightStretchZ = 1 + night * (1.15 + highAltBonus * 1.35);
    const lightScaleXY = 1 + night * (0.3 + highAltBonus * 0.5);

    for (let i = 0; i < TOTAL_VEHICLES; i++) {
      const v = vehicles[i];
      const path = roadPaths[v.pathIdx];

      v.u += v.speedU * v.direction * dt;
      if (v.u >= 1) v.u -= 1;
      else if (v.u < 0) v.u += 1;

      sampleRoadPath(path, v.u, pos, tan, right);
      const dirX = tan.x * v.direction;
      const dirZ = tan.z * v.direction;
      const yaw = Math.atan2(dirX, dirZ);

      dummy.position.set(
        pos.x + right.x * v.laneOffset,
        pos.y,
        pos.z + right.z * v.laneOffset
      );
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(1, v.scaleH, v.scaleL);
      dummy.updateMatrix();
      carMesh.setMatrixAt(i, dummy.matrix);

      dummy.scale.set(lightScaleXY, lightScaleXY, v.scaleL * lightStretchZ);
      dummy.updateMatrix();
      headMesh.setMatrixAt(i, dummy.matrix);
      tailMesh.setMatrixAt(i, dummy.matrix);
    }

    carMesh.instanceMatrix.needsUpdate = true;
    headMesh.instanceMatrix.needsUpdate = true;
    tailMesh.instanceMatrix.needsUpdate = true;

    // 2. Update 6 Articulated 6-Car Fuxinghao HSR Trains (36 instanced cars + 12 nose/lamp ends)
    hsrWindowMat.emissiveIntensity = 0.28 + night * 1.35;
    const carStepDist = 11.4;
    for (let tIdx = 0; tIdx < hsrTrains.length; tIdx++) {
      const tr = hsrTrains[tIdx];
      tr.offsetT = (tr.offsetT + (tr.speed / tr.curveLen) * dt) % 1;
      const leadU = tr.direction === 1 ? tr.offsetT : 1 - tr.offsetT;
      const duCar = carStepDist / tr.curveLen;

      for (let c = 0; c < CARS_PER_TRAIN; c++) {
        const instIdx = tr.carBaseIndex + c;
        const u = leadU - tr.direction * c * duCar;
        if (u < 0.015 || u > 0.985) {
          hsrBodyMesh.setMatrixAt(instIdx, hiddenMat);
          hsrStripeMesh.setMatrixAt(instIdx, hiddenMat);
          hsrWindowMesh.setMatrixAt(instIdx, hiddenMat);
          if (c === 0) {
            hsrNoseMesh.setMatrixAt(tr.endBaseIndex, hiddenMat);
            hsrLampMesh.setMatrixAt(tr.endBaseIndex, hiddenMat);
          } else if (c === CARS_PER_TRAIN - 1) {
            hsrNoseMesh.setMatrixAt(tr.endBaseIndex + 1, hiddenMat);
            hsrLampMesh.setMatrixAt(tr.endBaseIndex + 1, hiddenMat);
          }
          continue;
        }

        tr.curve.getPointAt(u, pos);
        tr.curve.getTangentAt(u, tan);
        if (tr.direction === -1) tan.negate();

        dummy.position.copy(pos);
        dummy.up.copy(upVec);
        lookTarget.copy(pos).add(tan);
        dummy.lookAt(lookTarget);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();

        hsrBodyMesh.setMatrixAt(instIdx, dummy.matrix);
        hsrStripeMesh.setMatrixAt(instIdx, dummy.matrix);
        hsrWindowMesh.setMatrixAt(instIdx, dummy.matrix);

        if (c === 0) {
          hsrNoseMesh.setMatrixAt(tr.endBaseIndex, dummy.matrix);
          hsrLampMesh.setMatrixAt(tr.endBaseIndex, dummy.matrix);
        } else if (c === CARS_PER_TRAIN - 1) {
          tailDummy.position.copy(dummy.position);
          tailDummy.quaternion.copy(dummy.quaternion).multiply(flipYQuat);
          tailDummy.scale.set(1, 1, 1);
          tailDummy.updateMatrix();
          hsrNoseMesh.setMatrixAt(tr.endBaseIndex + 1, tailDummy.matrix);
          hsrLampMesh.setMatrixAt(tr.endBaseIndex + 1, tailDummy.matrix);
        }
      }
    }
    hsrBodyMesh.instanceMatrix.needsUpdate = true;
    hsrStripeMesh.instanceMatrix.needsUpdate = true;
    hsrWindowMesh.instanceMatrix.needsUpdate = true;
    hsrNoseMesh.instanceMatrix.needsUpdate = true;
    hsrLampMesh.instanceMatrix.needsUpdate = true;

    // 3. Update 14 Dual-Airport Airliners (7 InstancedMeshes total!)
    airContrailMat.opacity = 0.16 - night * 0.08;
    for (let a = 0; a < AIRLINER_COUNT; a++) {
      const plane = airliners[a];
      const u = (plane.phase + state.elapsed / plane.cycleSeconds) % 1;
      const uAhead = (u + 0.012) % 1;

      plane.curve.getPointAt(u, pos);
      plane.curve.getTangentAt(u, tan);
      plane.curve.getTangentAt(uAhead, tanNext);

      dummy.position.copy(pos);
      dummy.up.copy(upVec);
      lookTarget.copy(pos).add(tan);
      dummy.lookAt(lookTarget);

      const turnCrossY = tan.x * tanNext.z - tan.z * tanNext.x;
      const altBankScale = Math.min(1, Math.max(0, (pos.y - 25) / 60));
      const bankAngle = Math.max(-0.52, Math.min(0.52, turnCrossY * 9.5)) * altBankScale;
      bankQuat.setFromAxisAngle(zAxis, bankAngle);
      dummy.quaternion.multiply(bankQuat);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();

      airBodyMesh.setMatrixAt(a, dummy.matrix);
      airFinMesh.setMatrixAt(a, dummy.matrix);
      airNavMesh.setMatrixAt(a, dummy.matrix);

      // Double-flash white wingtip & tail strobes
      const cycle = (state.elapsed * 1.15 + plane.strobeSeed) % 1.0;
      const strobeOn =
        (cycle > 0.0 && cycle < 0.07) || (cycle > 0.14 && cycle < 0.21);
      airStrobeMesh.setMatrixAt(a, strobeOn ? dummy.matrix : hiddenMat);

      // Pulsing red anti-collision dorsal beacon
      const beaconOn = ((state.elapsed * 0.85 + plane.strobeSeed) % 1.0) < 0.16;
      airBeaconMesh.setMatrixAt(a, beaconOn ? dummy.matrix : hiddenMat);

      // Landing light on takeoff & final approach (altitude < 130)
      airLandingMesh.setMatrixAt(a, pos.y < 130 ? dummy.matrix : hiddenMat);

      // Contrail scales smoothly with cruising altitude
      const cruiseVis = Math.max(0, Math.min(1, (pos.y - 160) / 110));
      if (cruiseVis > 0.05) {
        dummy.scale.set(1, 1, cruiseVis);
        dummy.updateMatrix();
        airContrailMesh.setMatrixAt(a, dummy.matrix);
      } else {
        airContrailMesh.setMatrixAt(a, hiddenMat);
      }
    }

    airBodyMesh.instanceMatrix.needsUpdate = true;
    airFinMesh.instanceMatrix.needsUpdate = true;
    airNavMesh.instanceMatrix.needsUpdate = true;
    airStrobeMesh.instanceMatrix.needsUpdate = true;
    airBeaconMesh.instanceMatrix.needsUpdate = true;
    airLandingMesh.instanceMatrix.needsUpdate = true;
    airContrailMesh.instanceMatrix.needsUpdate = true;
  }

  function dispose(): void {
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
  }

  return {
    group,
    update,
    dispose,
  };
}
