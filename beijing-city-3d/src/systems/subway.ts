import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { UpdateState } from '../core/types';
import { RING_MAP, getRingPolyline } from '../core/worldConfig';

export interface SubwaySystem {
  group: THREE.Group;
  setSubwayXray(on: boolean): void;
  update(state: UpdateState): void;
  dispose(): void;
}

interface MetroLineSpec {
  id: string;
  nameZh: string;
  color: number;
  points: Array<[number, number, number]>;
  closed: boolean;
  trainCount: number;
  speed: number;
  tubeRadius: number;
}

interface MetroTrainAgent {
  curve: THREE.CatmullRomCurve3;
  closed: boolean;
  u: number;
  speedU: number;
  direction: 1 | -1;
  color: THREE.Color;
}

function mergeColoredGeometries(
  parts: Array<{ geo: THREE.BufferGeometry; color: number }>
): THREE.BufferGeometry {
  const prepared: THREE.BufferGeometry[] = [];
  const col = new THREE.Color();

  for (const part of parts) {
    const g = part.geo.index ? part.geo.toNonIndexed() : part.geo.clone();
    if (g.attributes.uv) g.deleteAttribute('uv');
    const count = g.attributes.position.count;
    const colors = new Float32Array(count * 3);
    col.setHex(part.color);
    for (let i = 0; i < count; i++) {
      colors[i * 3] = col.r;
      colors[i * 3 + 1] = col.g;
      colors[i * 3 + 2] = col.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    prepared.push(g);
    part.geo.dispose();
  }

  const merged = mergeGeometries(prepared, false);
  for (const g of prepared) g.dispose();
  if (!merged) {
    throw new Error('Failed to merge subway geometries');
  }
  return merged;
}

function buildRing2MetroPoints(y: number): Array<[number, number, number]> {
  const poly = getRingPolyline(RING_MAP.ring2, 96);
  return poly.map(([x, z]) => [x, y, z]);
}

function buildLine10LoopPoints(y: number): Array<[number, number, number]> {
  const r3 = getRingPolyline(RING_MAP.ring3, 96);
  const r4 = getRingPolyline(RING_MAP.ring4, 96);
  const pts: Array<[number, number, number]> = [];
  for (let i = 0; i < r3.length; i++) {
    const blend = 0.36;
    const x = r3[i][0] * (1 - blend) + r4[i][0] * blend;
    const z = r3[i][1] * (1 - blend) + r4[i][1] * blend;
    pts.push([x, y, z]);
  }
  return pts;
}

const MAJOR_STATIONS: Array<{
  nameZh: string;
  pos: [number, number, number];
  color: number;
  interchange: boolean;
}> = [
  // Line 1 & Central Axis
  { nameZh: '天安门东/西', pos: [0, -14, 6], color: 0xc23a30, interchange: true },
  { nameZh: '西单', pos: [-160, -14, 6], color: 0xc23a30, interchange: true },
  { nameZh: '王府井', pos: [110, -14, 6], color: 0xc23a30, interchange: true },
  { nameZh: '建国门', pos: [310, -15, 6], color: 0x006098, interchange: true },
  { nameZh: '国贸', pos: [540, -14, 6], color: 0xc23a30, interchange: true },
  { nameZh: '复兴门', pos: [-310, -15, 6], color: 0x006098, interchange: true },
  { nameZh: '五棵松', pos: [-640, -14, 10], color: 0xc23a30, interchange: false },
  { nameZh: '首钢古城', pos: [-1220, -14, 12], color: 0xc23a30, interchange: false },
  { nameZh: '四惠东', pos: [820, -14, 12], color: 0xc23a30, interchange: false },
  { nameZh: '通州副中心', pos: [1455, -14, 92], color: 0xc23a30, interchange: true },

  // Line 2 Historic Ring
  { nameZh: '西直门', pos: [-295, -16, -455], color: 0x006098, interchange: true },
  { nameZh: '东直门', pos: [310, -15, -455], color: 0x006098, interchange: true },
  { nameZh: '鼓楼大街', pos: [0, -17, -485], color: 0x009b77, interchange: true },
  { nameZh: '朝阳门', pos: [310, -15, -160], color: 0xd29700, interchange: true },
  { nameZh: '前门', pos: [0, -17, 140], color: 0x009b77, interchange: true },
  { nameZh: '宣武门', pos: [-155, -17, 110], color: 0x008c95, interchange: true },

  // Line 4 North-South West
  { nameZh: '北京南站', pos: [-85, -19, 460], color: 0x008c95, interchange: true },
  { nameZh: '中关村', pos: [-560, -18, -760], color: 0x008c95, interchange: true },
  { nameZh: '北宫门(颐和园)', pos: [-945, -18, -1085], color: 0x008c95, interchange: false },
  { nameZh: '大兴黄村', pos: [65, -18, 1420], color: 0x008c95, interchange: false },

  // Line 6 East-West
  { nameZh: '北海北', pos: [-165, -15, -355], color: 0xd29700, interchange: false },
  { nameZh: '南锣鼓巷', pos: [65, -15, -395], color: 0xd29700, interchange: true },
  { nameZh: '呼家楼', pos: [545, -15, -135], color: 0xd29700, interchange: true },
  { nameZh: '海淀五路居', pos: [-740, -15, -180], color: 0xd29700, interchange: false },

  // Line 8 Central Axis
  { nameZh: '奥林匹克公园', pos: [0, -18, -835], color: 0x009b77, interchange: true },
  { nameZh: '森林公园南门', pos: [0, -18, -1075], color: 0x009b77, interchange: false },
  { nameZh: '北土城', pos: [0, -19, -685], color: 0x009bc0, interchange: true },
  { nameZh: '永定门外', pos: [0, -18, 395], color: 0x009b77, interchange: false },

  // Line 10 & Line 13
  { nameZh: '三元桥', pos: [545, -18, -605], color: 0xb794f4, interchange: true },
  { nameZh: '草桥', pos: [-110, -19, 645], color: 0x38bdf8, interchange: true },
  { nameZh: '上地', pos: [-560, 10, -1040], color: 0xf4da40, interchange: false },
  { nameZh: '望京西', pos: [610, 10, -960], color: 0xf4da40, interchange: true },
  { nameZh: '立水桥', pos: [140, 10, -1240], color: 0xf4da40, interchange: true },

  // Dual Airport Express Termini
  { nameZh: '首都机场 T3 航站楼', pos: [1340, 2, -1225], color: 0xb794f4, interchange: true },
  { nameZh: '大兴机场航站楼', pos: [120, -6, 1835], color: 0x38bdf8, interchange: true },
];

export function createSubwaySystem(): SubwaySystem {
  const group = new THREE.Group();
  group.name = 'BeijingSubwaySystem';
  group.visible = false;

  const lineSpecs: MetroLineSpec[] = [
    // 1号线 (深红 #C23A30)
    {
      id: 'line1',
      nameZh: '1号线',
      color: 0xc23a30,
      closed: false,
      trainCount: 10,
      speed: 78,
      tubeRadius: 2.3,
      points: [
        [-1260, -14, 14],
        [-940, -14, 12],
        [-640, -14, 10],
        [-420, -14, 8],
        [-310, -14, 6],
        [-160, -14, 6],
        [0, -14, 6],
        [110, -14, 6],
        [310, -14, 6],
        [540, -14, 6],
        [820, -14, 12],
        [1160, -14, 48],
        [1460, -14, 96],
      ],
    },
    // 2号线 (深蓝 #006098)
    {
      id: 'line2',
      nameZh: '2号线',
      color: 0x006098,
      closed: true,
      trainCount: 8,
      speed: 68,
      tubeRadius: 2.2,
      points: buildRing2MetroPoints(-16.2),
    },
    // 4号线 (青绿 #008C95)
    {
      id: 'line4',
      nameZh: '4号线',
      color: 0x008c95,
      closed: false,
      trainCount: 9,
      speed: 76,
      tubeRadius: 2.2,
      points: [
        [75, -19, 1460],
        [15, -19, 1080],
        [-45, -19, 720],
        [-85, -19, 460],
        [-135, -19, 260],
        [-155, -19, 110],
        [-160, -19, 6],
        [-225, -19, -220],
        [-295, -19, -455],
        [-445, -19, -635],
        [-560, -19, -760],
        [-750, -19, -915],
        [-945, -19, -1090],
      ],
    },
    // 6号线 (土黄 #D29700)
    {
      id: 'line6',
      nameZh: '6号线',
      color: 0xd29700,
      closed: false,
      trainCount: 8,
      speed: 82,
      tubeRadius: 2.15,
      points: [
        [-940, -15, -165],
        [-740, -15, -180],
        [-510, -15, -205],
        [-305, -15, -220],
        [-165, -15, -355],
        [65, -15, -395],
        [235, -15, -260],
        [310, -15, -160],
        [545, -15, -135],
        [710, -15, -205],
        [1060, -15, -95],
        [1455, -15, 58],
      ],
    },
    // 8号线 (森林绿 #009B77)
    {
      id: 'line8',
      nameZh: '8号线',
      color: 0x009b77,
      closed: false,
      trainCount: 8,
      speed: 74,
      tubeRadius: 2.2,
      points: [
        [0, -18, -1120],
        [0, -18, -960],
        [0, -18, -835],
        [0, -18, -685],
        [0, -18, -485],
        [-32, -18, -405],
        [58, -18, -260],
        [86, -18, -80],
        [55, -18, 60],
        [0, -18, 140],
        [0, -18, 265],
        [0, -18, 395],
        [18, -18, 760],
        [35, -18, 1180],
      ],
    },
    // 10号线 (天蓝 #009BC0)
    {
      id: 'line10',
      nameZh: '10号线',
      color: 0x009bc0,
      closed: true,
      trainCount: 12,
      speed: 78,
      tubeRadius: 2.3,
      points: buildLine10LoopPoints(-21.2),
    },
    // 13号线 (明黄 #F4DA40)
    {
      id: 'line13',
      nameZh: '13号线',
      color: 0xf4da40,
      closed: false,
      trainCount: 7,
      speed: 76,
      tubeRadius: 2.1,
      points: [
        [-295, -12, -455],
        [-380, 2, -550],
        [-455, 10, -640],
        [-550, 10, -760],
        [-560, 10, -1040],
        [-410, 10, -1210],
        [-190, 10, -1245],
        [140, 10, -1240],
        [420, 10, -1130],
        [610, 10, -960],
        [540, 10, -790],
        [455, 4, -630],
        [310, -12, -455],
      ],
    },
    // 首都机场快轨 (粉紫 #B794F4)
    {
      id: 'airport-capital',
      nameZh: '首都机场线',
      color: 0xb794f4,
      closed: false,
      trainCount: 4,
      speed: 108,
      tubeRadius: 2.1,
      points: [
        [310, -13, -455],
        [545, -12, -605],
        [720, 4, -740],
        [920, 11, -905],
        [1140, 11, -1075],
        [1340, 2, -1225],
      ],
    },
    // 大兴机场快轨 (银蓝 #38BDF8)
    {
      id: 'airport-daxing',
      nameZh: '大兴机场线',
      color: 0x38bdf8,
      closed: false,
      trainCount: 4,
      speed: 122,
      tubeRadius: 2.1,
      points: [
        [-110, -18, 645],
        [-45, -15, 960],
        [25, -8, 1260],
        [78, 6, 1540],
        [120, -6, 1835],
      ],
    },
  ];

  // Collect all 9 lines into 16 total draw calls (9 shaded cores + 1 merged sheath + 1 merged X-Ray filament + 1 pier + 3 station InstancedMeshes + 1 train InstancedMesh)
  const coreMaterials: THREE.MeshStandardMaterial[] = [];
  const sheathParts: Array<{ geo: THREE.BufferGeometry; color: number }> = [];
  const xrayParts: Array<{ geo: THREE.BufferGeometry; color: number }> = [];
  const trainAgents: MetroTrainAgent[] = [];
  const elevatedPiers: Array<[number, number, number]> = [];

  for (const spec of lineSpecs) {
    const vecPts = spec.points.map(([x, y, z]) => new THREE.Vector3(x, y, z));
    const curve = new THREE.CatmullRomCurve3(vecPts, spec.closed, 'catmullrom', 0.35);
    const tubularSegs = spec.closed ? 140 : 88;
    const baseColor = new THREE.Color(spec.color);

    // 1. Shaded luminous 3D core tube (9 draw calls total across all 8 lines + 2 airport branches)
    const tubeGeo = new THREE.TubeGeometry(curve, tubularSegs, spec.tubeRadius, 8, spec.closed);
    const coreMat = new THREE.MeshStandardMaterial({
      color: baseColor,
      emissive: baseColor,
      emissiveIntensity: 1.05,
      roughness: 0.28,
      metalness: 0.18,
    });
    group.add(new THREE.Mesh(tubeGeo, coreMat));
    coreMaterials.push(coreMat);

    // 2. Collect additive outer glow sheath & X-Ray filament for single merged draw calls
    sheathParts.push({
      geo: new THREE.TubeGeometry(curve, tubularSegs, spec.tubeRadius * 1.75, 6, spec.closed),
      color: spec.color,
    });
    xrayParts.push({
      geo: new THREE.TubeGeometry(curve, tubularSegs, spec.tubeRadius * 0.72, 6, spec.closed),
      color: spec.color,
    });

    if (spec.id === 'line13' || spec.id === 'airport-capital' || spec.id === 'airport-daxing') {
      const samplePts = curve.getSpacedPoints(36);
      for (const sp of samplePts) {
        if (sp.y > 2.5) {
          elevatedPiers.push([sp.x, sp.y - spec.tubeRadius, sp.z]);
        }
      }
    }

    const curveLen = Math.max(100, curve.getLength());
    for (let i = 0; i < spec.trainCount; i++) {
      const dir: 1 | -1 = i % 2 === 0 ? 1 : -1;
      trainAgents.push({
        curve,
        closed: spec.closed,
        u: (i + 0.35) / spec.trainCount,
        speedU: spec.speed / curveLen,
        direction: dir,
        color: baseColor.clone().lerp(new THREE.Color(0xffffff), 0.35),
      });
    }
  }

  // Merged Additive Glow Sheath (1 draw call)
  const sheathGeo = mergeColoredGeometries(sheathParts);
  const sheathMat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.16,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  group.add(new THREE.Mesh(sheathGeo, sheathMat));

  // Merged X-Ray Filament (1 draw call)
  const xrayGeo = mergeColoredGeometries(xrayParts);
  const xrayFilamentMat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.38,
    depthTest: false,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const xrayMesh = new THREE.Mesh(xrayGeo, xrayFilamentMat);
  xrayMesh.renderOrder = 30;
  group.add(xrayMesh);

  // Grounded Viaduct Piers for Elevated Line 13 & Airport Express (1 InstancedMesh draw call)
  if (elevatedPiers.length > 0) {
    const viaductPierGeo = new THREE.CylinderGeometry(0.95, 1.15, 1, 6);
    viaductPierGeo.translate(0, 0.5, 0);
    const viaductPierMat = new THREE.MeshStandardMaterial({
      color: 0x606b7a,
      roughness: 0.75,
      metalness: 0.15,
    });
    const pierMesh = new THREE.InstancedMesh(viaductPierGeo, viaductPierMat, elevatedPiers.length);
    const pierDummy = new THREE.Object3D();
    for (let i = 0; i < elevatedPiers.length; i++) {
      const [px, py, pz] = elevatedPiers[i];
      pierDummy.position.set(px, -0.5, pz);
      pierDummy.rotation.set(0, 0, 0);
      pierDummy.scale.set(1, py + 0.5, 1);
      pierDummy.updateMatrix();
      pierMesh.setMatrixAt(i, pierDummy.matrix);
    }
    pierMesh.instanceMatrix.needsUpdate = true;
    group.add(pierMesh);
  }

  // =========================================================================
  // 2. INSTANCED 3D INTERCHANGE STATION ORBS, RINGS & LIGHT PINS (3 draw calls total!)
  // =========================================================================
  const stationCount = MAJOR_STATIONS.length;
  const stationOrbGeo = new THREE.SphereGeometry(4.6, 10, 8);
  const stationOrbMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    depthTest: false,
    transparent: true,
    opacity: 0.88,
  });
  const stationOrbMesh = new THREE.InstancedMesh(stationOrbGeo, stationOrbMat, stationCount);
  stationOrbMesh.frustumCulled = false;
  stationOrbMesh.renderOrder = 32;

  const stationRingGeo = new THREE.TorusGeometry(8.2, 0.95, 8, 22);
  stationRingGeo.rotateX(Math.PI / 2);
  const stationRingMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.52,
    blending: THREE.AdditiveBlending,
    depthTest: false,
    depthWrite: false,
  });
  const stationRingMesh = new THREE.InstancedMesh(stationRingGeo, stationRingMat, stationCount);
  stationRingMesh.frustumCulled = false;
  stationRingMesh.renderOrder = 31;

  const undergroundStations = MAJOR_STATIONS.filter((st) => st.pos[1] < -1);
  const pinGeo = new THREE.CylinderGeometry(0.55, 0.55, 1, 6);
  pinGeo.translate(0, 0.5, 0);
  const pinMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.28,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const stationPinMesh = new THREE.InstancedMesh(pinGeo, pinMat, undergroundStations.length);
  stationPinMesh.frustumCulled = false;

  const initDummy = new THREE.Object3D();
  const tmpCol = new THREE.Color();
  const whiteCol = new THREE.Color(0xffffff);

  for (let i = 0; i < stationCount; i++) {
    const st = MAJOR_STATIONS[i];
    const [sx, sy, sz] = st.pos;
    tmpCol.setHex(st.color);

    initDummy.position.set(sx, sy, sz);
    initDummy.rotation.set(0, 0, 0);
    initDummy.scale.setScalar(st.interchange ? 1.12 : 0.76);
    initDummy.updateMatrix();
    stationOrbMesh.setMatrixAt(i, initDummy.matrix);
    stationOrbMesh.setColorAt(i, tmpCol.clone().lerp(whiteCol, 0.28));

    initDummy.scale.setScalar(st.interchange ? 1.15 : 0.8);
    initDummy.updateMatrix();
    stationRingMesh.setMatrixAt(i, initDummy.matrix);
    stationRingMesh.setColorAt(i, tmpCol);
  }
  stationOrbMesh.instanceMatrix.needsUpdate = true;
  if (stationOrbMesh.instanceColor) stationOrbMesh.instanceColor.needsUpdate = true;
  stationRingMesh.instanceMatrix.needsUpdate = true;
  if (stationRingMesh.instanceColor) stationRingMesh.instanceColor.needsUpdate = true;

  for (let i = 0; i < undergroundStations.length; i++) {
    const st = undergroundStations[i];
    const [sx, sy, sz] = st.pos;
    initDummy.position.set(sx, sy, sz);
    initDummy.rotation.set(0, 0, 0);
    initDummy.scale.set(1, Math.abs(sy) + 3.5, 1);
    initDummy.updateMatrix();
    stationPinMesh.setMatrixAt(i, initDummy.matrix);
    stationPinMesh.setColorAt(i, tmpCol.setHex(st.color));
  }
  stationPinMesh.instanceMatrix.needsUpdate = true;
  if (stationPinMesh.instanceColor) stationPinMesh.instanceColor.needsUpdate = true;

  group.add(stationOrbMesh, stationRingMesh, stationPinMesh);

  // =========================================================================
  // 3. 70 ANIMATED LUMINOUS METRO TRAINS (1 InstancedMesh draw call)
  // =========================================================================
  const trainGeo = new THREE.CapsuleGeometry(2.85, 13.5, 4, 8);
  trainGeo.rotateX(Math.PI / 2);
  const trainMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    depthTest: false,
    transparent: true,
    opacity: 0.94,
  });
  const trainMesh = new THREE.InstancedMesh(trainGeo, trainMat, trainAgents.length);
  trainMesh.frustumCulled = false;
  trainMesh.renderOrder = 35;

  for (let i = 0; i < trainAgents.length; i++) {
    trainMesh.setColorAt(i, trainAgents[i].color);
  }
  if (trainMesh.instanceColor) trainMesh.instanceColor.needsUpdate = true;
  group.add(trainMesh);

  let xrayMode = false;
  const dummy = new THREE.Object3D();
  const pos = new THREE.Vector3();
  const tan = new THREE.Vector3();
  const lookPt = new THREE.Vector3();

  function setSubwayXray(on: boolean): void {
    xrayMode = on;
    for (const cm of coreMaterials) {
      cm.emissiveIntensity = on ? 1.48 : 1.05;
    }
    sheathMat.opacity = on ? 0.24 : 0.14;
    xrayFilamentMat.opacity = on ? 0.2 : 0.42;
    stationRingMat.opacity = on ? 0.56 : 0.42;
    pinMat.opacity = on ? 0.42 : 0.24;
  }

  function update(state: UpdateState): void {
    const show = state.layers.subwayNetwork || state.subwayXray;
    group.visible = show;
    if (!show) return;

    if (state.subwayXray !== xrayMode) {
      setSubwayXray(state.subwayXray);
    }

    const dt = Math.min(state.delta, 0.1);

    // Subtle per-station animated orbital pulse (35 instanced matrices)
    for (let i = 0; i < stationCount; i++) {
      const st = MAJOR_STATIONS[i];
      const baseScale = st.interchange ? 1.15 : 0.8;
      const localPulse = 1.0 + 0.12 * Math.sin(state.elapsed * 2.5 + i * 0.55);
      dummy.position.set(st.pos[0], st.pos[1], st.pos[2]);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(baseScale * (xrayMode ? localPulse * 1.1 : localPulse));
      dummy.updateMatrix();
      stationRingMesh.setMatrixAt(i, dummy.matrix);
    }
    stationRingMesh.instanceMatrix.needsUpdate = true;

    // Move all 70 metro trains cleanly along all 8 lines
    for (let i = 0; i < trainAgents.length; i++) {
      const tr = trainAgents[i];
      tr.u += tr.speedU * tr.direction * dt;
      if (tr.closed) {
        if (tr.u >= 1) tr.u -= 1;
        else if (tr.u < 0) tr.u += 1;
      } else {
        if (tr.u >= 1) {
          tr.u = 1;
          tr.direction = -1;
        } else if (tr.u <= 0) {
          tr.u = 0;
          tr.direction = 1;
        }
      }

      tr.curve.getPointAt(tr.u, pos);
      tr.curve.getTangentAt(tr.u, tan);
      if (tr.direction === -1) tan.negate();

      dummy.position.copy(pos);
      lookPt.copy(pos).add(tan);
      dummy.lookAt(lookPt);
      dummy.scale.setScalar(xrayMode ? 1.1 : 0.9);
      dummy.updateMatrix();
      trainMesh.setMatrixAt(i, dummy.matrix);
    }
    trainMesh.instanceMatrix.needsUpdate = true;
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
    setSubwayXray,
    update,
    dispose,
  };
}
