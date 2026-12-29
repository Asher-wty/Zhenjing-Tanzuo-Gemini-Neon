import * as THREE from 'three';
import type { CityModuleHandle, Season, UpdateState } from '../core/types';
import {
  getGreatWallSpine,
  getGreatWallSpur,
  getGreatWallZ,
  getTerrainHeight,
} from '../core/worldConfig';
import {
  createCrimsonWallTexture,
  createGlazedRoofTexture,
  createGreatWallStoneTexture,
  createWhiteMarbleTexture,
} from '../core/textures';

export interface GreatWallHandle extends CityModuleHandle {
  wallGroup: THREE.Group;
  forestGroup: THREE.Group;
}

interface SpineNode {
  x: number;
  z: number;
  yTerrain: number;
  yBase: number;
  yDeck: number;
  tx: number;
  tz: number;
  nx: number; // Outward (North-facing) lateral normal
  nz: number;
  pitch: number; // Slope angle along tangent
  dist: number;
}

interface BeaconSite {
  x: number;
  y: number;
  z: number;
  scale: number;
  phase: number;
}

interface TowerPlacement {
  x: number;
  yDeck: number;
  yBase: number;
  z: number;
  yaw: number;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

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
 * Converts a raw 3D spine into smoothed architectural SpineNodes with exact terrain
 * side-flank sampling so the battered wall foundation ALWAYS sinks deep into steep ridges.
 */
function buildSpineNodes(
  rawPoints: Array<[number, number, number]>,
  invertNormal = false
): SpineNode[] {
  const n = rawPoints.length;
  const nodes: SpineNode[] = [];
  let cumDist = 0;

  for (let i = 0; i < n; i++) {
    const [x, yC, z] = rawPoints[i];
    const prev = rawPoints[Math.max(0, i - 1)];
    const next = rawPoints[Math.min(n - 1, i + 1)];
    if (i > 0) {
      cumDist += Math.hypot(x - rawPoints[i - 1][0], z - rawPoints[i - 1][2]);
    }

    let dx = next[0] - prev[0];
    let dz = next[2] - prev[2];
    const len = Math.hypot(dx, dz) || 1;
    dx /= len;
    dz /= len;

    // For West->East spine (+X), (dz, -dx) points roughly North (-Z)
    const sign = invertNormal ? -1 : 1;
    const nx = dz * sign;
    const nz = -dx * sign;

    const yL = getTerrainHeight(x + nx * 6.8, z + nz * 6.8);
    const yR = getTerrainHeight(x - nx * 6.8, z - nz * 6.8);
    const yBase = Math.min(yC, yL, yR) - 15.0;
    const yDeck = Math.max(yC, (yL + yR) * 0.5) + 9.4;

    nodes.push({
      x,
      z,
      yTerrain: yC,
      yBase,
      yDeck,
      tx: dx,
      tz: dz,
      nx,
      nz,
      pitch: 0,
      dist: cumDist,
    });
  }

  // Two gentle binomial smoothing passes on yDeck for stately Ming stepped profile
  for (let pass = 0; pass < 2; pass++) {
    const copy = nodes.map((nd) => nd.yDeck);
    for (let i = 1; i < n - 1; i++) {
      const smoothed = 0.25 * copy[i - 1] + 0.5 * copy[i] + 0.25 * copy[i + 1];
      nodes[i].yDeck = Math.max(nodes[i].yTerrain + 7.6, smoothed);
    }
  }

  // Compute local pitch along the wall deck
  for (let i = 0; i < n; i++) {
    const a = nodes[Math.max(0, i - 1)];
    const b = nodes[Math.min(n - 1, i + 1)];
    const horiz = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    nodes[i].pitch = Math.atan2(b.yDeck - a.yDeck, horiz);
  }

  return nodes;
}

/**
 * Extrudes a true sharp-creased 3D architectural stone wall profile along SpineNodes:
 * - Battered outer (north) stone flank sinking 15u into mountain ridge
 * - Outer parapet wall (top + inner face)
 * - Recessed flagstone walkway deck
 * - Inner parapet wall (inner face + top)
 * - Battered inner (south) stone flank sinking 15u into mountain ridge
 * Includes subtle vertical AO vertex tinting so foundation grounds naturally into rock.
 */
function buildExtrudedWallGeometry(nodes: SpineNode[]): THREE.BufferGeometry {
  // 7 distinct flat-creased strips => 14 vertices per spine station (duplicated corners for razor-sharp normals)
  const positions: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  const rings = nodes.length;
  const vertsPerRing = 14;

  // Profile helper: returns 7 pairs of [lateralOffset, y, vCoord, brightness]
  for (let i = 0; i < rings; i++) {
    const nd = nodes[i];
    const u = nd.dist / 20.0;

    const yBase = nd.yBase;
    const yDeck = nd.yDeck;
    const yOutParapet = yDeck + 2.35;
    const yInParapet = yDeck + 1.55;

    // 7 strip segments (start -> end) ordered cleanly so triangles always face OUTWARD
    const profile: Array<[number, number, number, number]> = [
      // Strip 0: Outer (North) battered flank (bottom -> top)
      [6.8, yBase, 0.0, 0.62],
      [4.55, yOutParapet, 1.35, 0.96],
      // Strip 1: Outer parapet top ledge
      [4.55, yOutParapet, 1.35, 1.04],
      [3.45, yOutParapet, 1.52, 1.04],
      // Strip 2: Outer parapet inner wall
      [3.45, yOutParapet, 1.52, 0.88],
      [3.35, yDeck, 1.72, 0.84],
      // Strip 3: Recessed paved stone walkway deck
      [3.35, yDeck, 1.72, 1.06],
      [-3.35, yDeck, 2.38, 1.06],
      // Strip 4: Inner parapet inner wall
      [-3.35, yDeck, 2.38, 0.86],
      [-3.45, yInParapet, 2.54, 0.92],
      // Strip 5: Inner parapet top ledge
      [-3.45, yInParapet, 2.54, 1.02],
      [-4.45, yInParapet, 2.70, 1.02],
      // Strip 6: Inner (South) battered flank (top -> bottom)
      [-4.45, yInParapet, 2.70, 0.95],
      [-6.8, yBase, 4.0, 0.62],
    ];

    for (let p = 0; p < vertsPerRing; p++) {
      const [lat, y, vCoord, shade] = profile[p];
      positions.push(nd.x + nd.nx * lat, y, nd.z + nd.nz * lat);
      uvs.push(u, vCoord);
      colors.push(shade, shade * 0.99, shade * 0.96);
    }
  }

  for (let i = 0; i < rings - 1; i++) {
    const r0 = i * vertsPerRing;
    const r1 = (i + 1) * vertsPerRing;
    for (let s = 0; s < 7; s++) {
      const p0 = s * 2;
      const p1 = p0 + 1;
      const a = r0 + p0;
      const b = r0 + p1;
      const c = r1 + p0;
      const d = r1 + p1;
      // Verified outward-facing right-hand winding for (+T tangent, +Y up, N = (T.z, 0, -T.x))
      indices.push(a, b, c, b, d, c);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Builds a sleek continuous warm-amber architectural cornice light ribbon running along
 * both inner parapet bases of the Great Wall so the entire winding mountain spine glows
 * like a golden dragon at night between watchtowers.
 */
function buildWallNightRibbonGeometry(nodes: SpineNode[]): THREE.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  let vOffset = 0;

  // Dual slender ribbons along north (+3.22) and south (-3.22) parapet bases
  const tracks: Array<{ latA: number; latB: number; yOff: number }> = [
    { latA: 3.38, latB: 2.68, yOff: 0.24 },
    { latA: -2.68, latB: -3.38, yOff: 0.24 },
  ];

  for (const track of tracks) {
    const startOffset = vOffset;
    for (let i = 0; i < nodes.length; i++) {
      const nd = nodes[i];
      const y = nd.yDeck + track.yOff;
      positions.push(
        nd.x + nd.nx * track.latA,
        y,
        nd.z + nd.nz * track.latA,
        nd.x + nd.nx * track.latB,
        y,
        nd.z + nd.nz * track.latB
      );
      vOffset += 2;
    }

    for (let i = 0; i < nodes.length - 1; i++) {
      const a = startOffset + i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

/** Creates an extruded arched doorway/window cutout slab (used for Juyongguan vaulted pass gate) */
function createArchedWallGeometry(
  totalWidth: number,
  totalHeight: number,
  depth: number,
  archWidth: number,
  archSpringY: number
): THREE.ExtrudeGeometry {
  const halfW = totalWidth * 0.5;
  const shape = new THREE.Shape();
  shape.moveTo(-halfW, 0);
  shape.lineTo(halfW, 0);
  shape.lineTo(halfW * 0.92, totalHeight);
  shape.lineTo(-halfW * 0.92, totalHeight);
  shape.closePath();

  const archR = archWidth * 0.5;
  const hole = new THREE.Path();
  hole.moveTo(-archR, 0);
  hole.lineTo(-archR, archSpringY);
  hole.absarc(0, archSpringY, archR, Math.PI, 0, true);
  hole.lineTo(archR, 0);
  hole.closePath();
  shape.holes.push(hole);

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: false,
    curveSegments: 16,
  });
  geom.translate(0, 0, -depth * 0.5);
  geom.computeVertexNormals();
  return geom;
}

/** Builds a graceful Ming hip-and-gable Chinese pavilion roof tier */
function buildChineseRoofTier(
  width: number,
  depth: number,
  height: number,
  roofMat: THREE.Material,
  ridgeMat: THREE.Material,
  disposables: THREE.BufferGeometry[]
): THREE.Group {
  const roof = new THREE.Group();

  // Four-sided swept flared pyramid roof using 4-segment CylinderGeometry rotated 45 deg
  const topScale = 0.28;
  const coneGeom = new THREE.CylinderGeometry(
    Math.SQRT1_2 * topScale,
    Math.SQRT1_2,
    height,
    4,
    1
  );
  coneGeom.rotateY(Math.PI / 4);
  disposables.push(coneGeom);

  const roofMesh = new THREE.Mesh(coneGeom, roofMat);
  roofMesh.scale.set(width, 1, depth);
  roofMesh.position.y = height * 0.5;
  roofMesh.castShadow = true;
  roofMesh.receiveShadow = true;
  roof.add(roofMesh);

  // Subtle upturned sweeping eave overhang collar
  const eaveGeom = new THREE.BoxGeometry(width * 1.06, 0.55, depth * 1.06);
  disposables.push(eaveGeom);
  const eaveMesh = new THREE.Mesh(eaveGeom, roofMat);
  eaveMesh.position.y = 0.25;
  eaveMesh.castShadow = true;
  roof.add(eaveMesh);

  // Main horizontal roof ridge beam + imperial chiwen ridge finials
  const ridgeLen = width * 0.42;
  const ridgeGeom = new THREE.BoxGeometry(ridgeLen, 0.9, 1.05);
  disposables.push(ridgeGeom);
  const ridgeMesh = new THREE.Mesh(ridgeGeom, ridgeMat);
  ridgeMesh.position.y = height + 0.35;
  roof.add(ridgeMesh);

  const finialGeom = new THREE.BoxGeometry(0.95, 1.55, 1.15);
  disposables.push(finialGeom);
  for (const s of [-1, 1]) {
    const finial = new THREE.Mesh(finialGeom, ridgeMat);
    finial.position.set(s * (ridgeLen * 0.5 + 0.3), height + 0.85, 0);
    roof.add(finial);
  }

  return roof;
}

export function buildGreatWall(): GreatWallHandle {
  const group = new THREE.Group();
  group.name = 'beijing-great-wall-module';

  const wallGroup = new THREE.Group();
  wallGroup.name = 'great-wall-architecture';
  group.add(wallGroup);

  const forestGroup = new THREE.Group();
  forestGroup.name = 'mountain-pine-maple-forest';
  group.add(forestGroup);

  const disposableGeoms: THREE.BufferGeometry[] = [];
  const disposableMats: THREE.Material[] = [];

  // Shared PBR Materials
  const stoneTex = createGreatWallStoneTexture();
  const crimsonTex = createCrimsonWallTexture();
  const greyRoofTex = createGlazedRoofTexture('grey');
  const goldRoofTex = createGlazedRoofTexture('gold');
  const marbleTex = createWhiteMarbleTexture();

  const wallStoneBaseColor = new THREE.Color(0xd2cbc0);
  const wallStoneSnowColor = new THREE.Color(0xeef4fb);

  const wallMaterial = new THREE.MeshStandardMaterial({
    map: stoneTex.map,
    bumpMap: stoneTex.bumpMap,
    bumpScale: 1.15,
    roughnessMap: stoneTex.roughnessMap,
    roughness: 0.9,
    metalness: 0.03,
    vertexColors: true,
    color: wallStoneBaseColor.clone(),
    emissive: new THREE.Color(0xff9230),
    emissiveMap: stoneTex.map,
    emissiveIntensity: 0.0,
  });
  disposableMats.push(wallMaterial);

  const towerStoneMaterial = new THREE.MeshStandardMaterial({
    map: stoneTex.map,
    bumpMap: stoneTex.bumpMap,
    bumpScale: 1.05,
    roughnessMap: stoneTex.roughnessMap,
    roughness: 0.88,
    metalness: 0.04,
    color: wallStoneBaseColor.clone(),
    emissive: new THREE.Color(0xff8e2c),
    emissiveMap: stoneTex.map,
    emissiveIntensity: 0.0,
  });
  disposableMats.push(towerStoneMaterial);

  const darkStoneMaterial = new THREE.MeshStandardMaterial({
    color: 0x3f3c38,
    roughness: 0.94,
    metalness: 0.05,
  });
  disposableMats.push(darkStoneMaterial);

  const crimsonMaterial = new THREE.MeshStandardMaterial({
    map: crimsonTex.map,
    bumpMap: crimsonTex.bumpMap,
    bumpScale: 0.45,
    roughness: 0.82,
    metalness: 0.04,
    emissive: new THREE.Color(0xff7e2e),
    emissiveMap: crimsonTex.map,
    emissiveIntensity: 0.0,
  });
  disposableMats.push(crimsonMaterial);

  const greyRoofBaseColor = new THREE.Color(0x9ca3ad);
  const greyRoofMaterial = new THREE.MeshStandardMaterial({
    map: greyRoofTex.map,
    bumpMap: greyRoofTex.bumpMap,
    bumpScale: 0.65,
    roughness: 0.68,
    metalness: 0.08,
    color: greyRoofBaseColor.clone(),
  });
  disposableMats.push(greyRoofMaterial);

  const ridgeGoldMaterial = new THREE.MeshStandardMaterial({
    map: goldRoofTex.map,
    roughness: 0.45,
    metalness: 0.35,
    color: 0xd9b35c,
  });
  disposableMats.push(ridgeGoldMaterial);

  const marbleMaterial = new THREE.MeshStandardMaterial({
    map: marbleTex.map,
    bumpMap: marbleTex.bumpMap,
    bumpScale: 0.35,
    roughness: 0.65,
    metalness: 0.05,
  });
  disposableMats.push(marbleMaterial);

  const archGlowMaterial = new THREE.MeshStandardMaterial({
    color: 0x3b2615,
    emissive: new THREE.Color(0xff9c38),
    emissiveIntensity: 0.08,
    roughness: 0.6,
  });
  disposableMats.push(archGlowMaterial);

  const wallUplightMaterial = new THREE.MeshStandardMaterial({
    color: 0x5c462e,
    emissive: new THREE.Color(0xffa947),
    emissiveIntensity: 0.05,
    roughness: 0.5,
  });
  const wallNightRibbonMaterial = new THREE.MeshStandardMaterial({
    color: 0x4f3e2c,
    emissive: new THREE.Color(0xffa43d),
    emissiveIntensity: 0.0,
    roughness: 0.65,
    metalness: 0.05,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  disposableMats.push(wallUplightMaterial, wallNightRibbonMaterial);

  const flameOuterMaterial = new THREE.MeshBasicMaterial({
    color: 0xff6214,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const flameCoreMaterial = new THREE.MeshBasicMaterial({
    color: 0xffe07d,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  disposableMats.push(flameOuterMaterial, flameCoreMaterial);

  // -------------------------------------------------------------------------
  // 1. Continuous Extruded Main Wall Spine & Juyongguan Fortress Spur
  // -------------------------------------------------------------------------
  const mainNodes = buildSpineNodes(getGreatWallSpine(360), false);
  // Reverse spur so it also progresses West (-910) -> East (-490) with identical right-handed frame
  const spurNodes = buildSpineNodes(getGreatWallSpur(92).reverse(), false);

  const mainWallGeom = buildExtrudedWallGeometry(mainNodes);
  disposableGeoms.push(mainWallGeom);

  const mainWallMesh = new THREE.Mesh(mainWallGeom, wallMaterial);
  mainWallMesh.name = 'great-wall-main-ribbon';
  mainWallMesh.castShadow = true;
  mainWallMesh.receiveShadow = true;
  wallGroup.add(mainWallMesh);

  // Locate Hero Monuments first so the Juyongguan spur splits cleanly around the vaulted pass archway
  function findClosestNode(nodes: SpineNode[], targetX: number, targetZ: number): number {
    let bestIdx = 0;
    let bestD2 = Infinity;
    for (let i = 0; i < nodes.length; i++) {
      const dx = nodes[i].x - targetX;
      const dz = nodes[i].z - targetZ;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestD2) {
        bestD2 = d2;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  const badalingIdx = findClosestNode(mainNodes, -320, getGreatWallZ(-320));
  const mutianyuIdx = findClosestNode(mainNodes, 760, getGreatWallZ(760));
  const juyongguanIdx = findClosestNode(spurNodes, -680, -2080);

  // Split Juyongguan spur cleanly into West & East climbing wing walls so the vaulted pass tunnel stays open
  const spurWestNodes = spurNodes.slice(0, Math.max(2, juyongguanIdx - 2));
  const spurEastNodes = spurNodes.slice(Math.min(spurNodes.length - 2, juyongguanIdx + 3));
  const spurWestGeom = buildExtrudedWallGeometry(spurWestNodes);
  const spurEastGeom = buildExtrudedWallGeometry(spurEastNodes);
  disposableGeoms.push(spurWestGeom, spurEastGeom);

  const spurWestMesh = new THREE.Mesh(spurWestGeom, wallMaterial);
  spurWestMesh.name = 'great-wall-juyongguan-spur-west';
  spurWestMesh.castShadow = true;
  spurWestMesh.receiveShadow = true;
  const spurEastMesh = new THREE.Mesh(spurEastGeom, wallMaterial);
  spurEastMesh.name = 'great-wall-juyongguan-spur-east';
  spurEastMesh.castShadow = true;
  spurEastMesh.receiveShadow = true;
  wallGroup.add(spurWestMesh, spurEastMesh);

  // Continuous slender warm-amber night parapet uplight ribbons along main spine & spur wings
  const mainRibbonGeom = buildWallNightRibbonGeometry(mainNodes);
  const spurWestRibbonGeom = buildWallNightRibbonGeometry(spurWestNodes);
  const spurEastRibbonGeom = buildWallNightRibbonGeometry(spurEastNodes);
  disposableGeoms.push(mainRibbonGeom, spurWestRibbonGeom, spurEastRibbonGeom);

  const mainRibbonMesh = new THREE.Mesh(mainRibbonGeom, wallNightRibbonMaterial);
  mainRibbonMesh.name = 'great-wall-night-ribbon-main';
  const spurWestRibbonMesh = new THREE.Mesh(spurWestRibbonGeom, wallNightRibbonMaterial);
  const spurEastRibbonMesh = new THREE.Mesh(spurEastRibbonGeom, wallNightRibbonMaterial);
  wallGroup.add(mainRibbonMesh, spurWestRibbonMesh, spurEastRibbonMesh);

  // -------------------------------------------------------------------------
  // 2. Locate Hero Monuments & 30 Ridge-Crest Watchtowers
  // -------------------------------------------------------------------------

  const badalingNode = mainNodes[badalingIdx];
  const mutianyuNode = mainNodes[mutianyuIdx];
  const juyongguanNode = spurNodes[juyongguanIdx];

  const heroSites = [
    { x: badalingNode.x, z: badalingNode.z, clearR: 36 },
    { x: mutianyuNode.x, z: mutianyuNode.z, clearR: 42 },
    { x: juyongguanNode.x, z: juyongguanNode.z, clearR: 40 },
  ];

  // Pick 26 watchtower locations along main spine (preferring local ridge crests)
  const standardTowers: TowerPlacement[] = [];
  const mainTowerSlots = 28;
  const totalMainDist = mainNodes[mainNodes.length - 1].dist;

  for (let s = 0; s < mainTowerSlots; s++) {
    const targetDist = ((s + 0.45) / mainTowerSlots) * totalMainDist;
    // Search within +/- 38 units for the highest ridge crest
    let bestIdx = -1;
    let bestH = -Infinity;
    for (let i = 2; i < mainNodes.length - 2; i++) {
      if (Math.abs(mainNodes[i].dist - targetDist) <= 38) {
        if (mainNodes[i].yTerrain > bestH) {
          bestH = mainNodes[i].yTerrain;
          bestIdx = i;
        }
      }
    }
    if (bestIdx < 0) continue;
    const nd = mainNodes[bestIdx];

    // Skip if too close to Badaling or Mutianyu hero monuments
    let nearHero = false;
    for (const hs of heroSites) {
      if (Math.hypot(nd.x - hs.x, nd.z - hs.z) < 76) {
        nearHero = true;
        break;
      }
    }
    if (nearHero) continue;

    standardTowers.push({
      x: nd.x,
      yDeck: nd.yDeck,
      yBase: nd.yBase,
      z: nd.z,
      yaw: Math.atan2(nd.tx, nd.tz),
    });
  }

  // Add 4 strategic watchtowers flanking Juyongguan Pass along the spur
  const spurFractions = [0.16, 0.34, 0.66, 0.84];
  for (const frac of spurFractions) {
    const idx = Math.round(frac * (spurNodes.length - 1));
    const nd = spurNodes[idx];
    if (Math.hypot(nd.x - juyongguanNode.x, nd.z - juyongguanNode.z) < 48) continue;
    standardTowers.push({
      x: nd.x,
      yDeck: nd.yDeck,
      yBase: nd.yBase,
      z: nd.z,
      yaw: Math.atan2(nd.tx, nd.tz),
    });
  }

  // Helper to check if a point lies inside any watchtower or hero footprint
  function isInsideTowerFootprint(x: number, z: number): boolean {
    for (const hs of heroSites) {
      if (Math.hypot(x - hs.x, z - hs.z) < hs.clearR * 0.65) return true;
    }
    for (const t of standardTowers) {
      if (Math.hypot(x - t.x, z - t.z) < 10.5) return true;
    }
    return false;
  }

  // -------------------------------------------------------------------------
  // 3. Instanced Crenellated Merlons (垛口), Buttresses (马面), & Night Uplights
  // -------------------------------------------------------------------------
  const merlonMatrices: THREE.Matrix4[] = [];
  const buttressMatrices: THREE.Matrix4[] = [];
  const uplightMatrices: THREE.Matrix4[] = [];

  const dummy = new THREE.Object3D();
  const tmpEuler = new THREE.Euler(0, 0, 0, 'YXZ');

  function populateWallDetails(nodes: SpineNode[], isMainSpine: boolean): void {
    const merlonSpacing = 4.6;
    const buttressSpacing = 54.0;
    const uplightSpacing = 18.0;

    let nextMerlonDist = 2.0;
    let nextButtressDist = 24.0;
    let nextUplightDist = 12.0;

    for (let i = 0; i < nodes.length - 1; i++) {
      const a = nodes[i];
      const b = nodes[i + 1];
      const segLen = b.dist - a.dist;
      if (segLen <= 0.001) continue;

      const yaw = Math.atan2(b.x - a.x, b.z - a.z);
      const pitch = -Math.atan2(b.yDeck - a.yDeck, segLen);

      // Crenellated Merlons along North parapet (+ double-sided at Mutianyu x in [420, 1180])
      while (nextMerlonDist <= b.dist) {
        const f = clamp((nextMerlonDist - a.dist) / segLen, 0, 1);
        const mx = a.x + (b.x - a.x) * f;
        const mz = a.z + (b.z - a.z) * f;
        const myDeck = a.yDeck + (b.yDeck - a.yDeck) * f;
        const mnx = a.nx + (b.nx - a.nx) * f;
        const mnz = a.nz + (b.nz - a.nz) * f;
        const nLen = Math.hypot(mnx, mnz) || 1;
        const unx = mnx / nLen;
        const unz = mnz / nLen;

        if (!isInsideTowerFootprint(mx, mz)) {
          // Outer (North) parapet merlon
          dummy.position.set(mx + unx * 4.0, myDeck + 3.15, mz + unz * 4.0);
          tmpEuler.set(pitch, yaw, 0, 'YXZ');
          dummy.quaternion.setFromEuler(tmpEuler);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          merlonMatrices.push(dummy.matrix.clone());

          // Mutianyu signature double-sided battlements (双面垛口)
          if (isMainSpine && mx >= 420 && mx <= 1180) {
            dummy.position.set(mx - unx * 3.95, myDeck + 2.35, mz - unz * 3.95);
            dummy.updateMatrix();
            merlonMatrices.push(dummy.matrix.clone());
          }
        }
        nextMerlonDist += merlonSpacing;
      }

      // Battered stone buttresses projecting along outer mountain flank
      while (nextButtressDist <= b.dist) {
        const f = clamp((nextButtressDist - a.dist) / segLen, 0, 1);
        const bx = a.x + (b.x - a.x) * f;
        const bz = a.z + (b.z - a.z) * f;
        const byDeck = a.yDeck + (b.yDeck - a.yDeck) * f;
        const byBase = a.yBase + (b.yBase - a.yBase) * f;
        const unx = a.nx;
        const unz = a.nz;

        if (!isInsideTowerFootprint(bx, bz)) {
          const buttH = Math.max(12, byDeck - byBase + 1.5);
          dummy.position.set(bx + unx * 5.6, byDeck + 0.8 - buttH * 0.5, bz + unz * 5.6);
          dummy.rotation.set(0, yaw, 0);
          dummy.scale.set(1, buttH / 18, 1);
          dummy.updateMatrix();
          buttressMatrices.push(dummy.matrix.clone());
        }
        nextButtressDist += buttressSpacing;
      }

      // Warm Amber Night Wall Uplights creating the golden mountain dragon at dusk/night
      while (nextUplightDist <= b.dist) {
        const f = clamp((nextUplightDist - a.dist) / segLen, 0, 1);
        const lx = a.x + (b.x - a.x) * f;
        const lz = a.z + (b.z - a.z) * f;
        const lyDeck = a.yDeck + (b.yDeck - a.yDeck) * f;

        if (!isInsideTowerFootprint(lx, lz)) {
          dummy.position.set(lx + a.nx * 3.05, lyDeck + 0.55, lz + a.nz * 3.05);
          tmpEuler.set(pitch, yaw, 0, 'YXZ');
          dummy.quaternion.setFromEuler(tmpEuler);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          uplightMatrices.push(dummy.matrix.clone());
        }
        nextUplightDist += uplightSpacing;
      }
    }
  }

  populateWallDetails(mainNodes, true);
  populateWallDetails(spurNodes, false);

  const merlonGeom = new THREE.BoxGeometry(1.12, 1.75, 2.35);
  disposableGeoms.push(merlonGeom);
  const merlonInst = new THREE.InstancedMesh(merlonGeom, towerStoneMaterial, merlonMatrices.length);
  merlonInst.name = 'great-wall-merlons';
  merlonInst.castShadow = true;
  merlonInst.receiveShadow = true;
  for (let i = 0; i < merlonMatrices.length; i++) {
    merlonInst.setMatrixAt(i, merlonMatrices[i]);
  }
  merlonInst.instanceMatrix.needsUpdate = true;
  wallGroup.add(merlonInst);

  const buttressGeom = new THREE.CylinderGeometry(1.9, 3.1, 18, 4);
  buttressGeom.rotateY(Math.PI / 4);
  disposableGeoms.push(buttressGeom);
  const buttressInst = new THREE.InstancedMesh(
    buttressGeom,
    towerStoneMaterial,
    buttressMatrices.length
  );
  buttressInst.name = 'great-wall-buttresses';
  buttressInst.castShadow = true;
  buttressInst.receiveShadow = true;
  for (let i = 0; i < buttressMatrices.length; i++) {
    buttressInst.setMatrixAt(i, buttressMatrices[i]);
  }
  buttressInst.instanceMatrix.needsUpdate = true;
  wallGroup.add(buttressInst);

  const uplightGeom = new THREE.BoxGeometry(0.9, 0.75, 4.6);
  disposableGeoms.push(uplightGeom);
  const uplightInst = new THREE.InstancedMesh(
    uplightGeom,
    wallUplightMaterial,
    uplightMatrices.length
  );
  uplightInst.name = 'great-wall-night-uplights';
  for (let i = 0; i < uplightMatrices.length; i++) {
    uplightInst.setMatrixAt(i, uplightMatrices[i]);
  }
  uplightInst.instanceMatrix.needsUpdate = true;
  wallGroup.add(uplightInst);

  // Terminal stone end bastions cleanly capping west & east ridge ends
  const endCapGeom = new THREE.BoxGeometry(15, 28, 15);
  disposableGeoms.push(endCapGeom);
  for (const endNode of [mainNodes[0], mainNodes[mainNodes.length - 1]]) {
    const cap = new THREE.Mesh(endCapGeom, towerStoneMaterial);
    cap.position.set(endNode.x, endNode.yDeck - 10, endNode.z);
    cap.rotation.y = Math.atan2(endNode.tx, endNode.tz);
    cap.castShadow = true;
    cap.receiveShadow = true;
    wallGroup.add(cap);
  }

  // -------------------------------------------------------------------------
  // 4. 30 Instanced Architectural Ming Watchtowers (敌楼) + Beacon Braziers
  // -------------------------------------------------------------------------
  const beaconSites: BeaconSite[] = [];
  const tCount = standardTowers.length;

  const baseGeom = new THREE.CylinderGeometry(11.4, 15.0, 28, 4);
  baseGeom.rotateY(Math.PI / 4);
  const upperGeom = new THREE.BoxGeometry(15.2, 8.6, 13.8);
  const corniceGeom = new THREE.BoxGeometry(16.8, 1.35, 15.4);
  const roofParapetGeom = new THREE.BoxGeometry(15.8, 1.8, 14.4);
  const roofMerlonGeom = new THREE.BoxGeometry(2.1, 1.75, 1.15);
  const archFrameGeom = new THREE.BoxGeometry(2.25, 3.85, 0.75);
  const archGlowGeom = new THREE.BoxGeometry(1.45, 3.05, 0.88);
  const brazierGeom = new THREE.CylinderGeometry(1.75, 1.15, 1.8, 8);
  disposableGeoms.push(
    baseGeom,
    upperGeom,
    corniceGeom,
    roofParapetGeom,
    roofMerlonGeom,
    archFrameGeom,
    archGlowGeom,
    brazierGeom
  );

  const baseInst = new THREE.InstancedMesh(baseGeom, towerStoneMaterial, tCount);
  const upperInst = new THREE.InstancedMesh(upperGeom, towerStoneMaterial, tCount);
  const corniceInst = new THREE.InstancedMesh(corniceGeom, marbleMaterial, tCount);
  const parapetInst = new THREE.InstancedMesh(roofParapetGeom, towerStoneMaterial, tCount);
  const brazierInst = new THREE.InstancedMesh(brazierGeom, darkStoneMaterial, tCount);

  const roofMerlonMats: THREE.Matrix4[] = [];
  const archFrameMats: THREE.Matrix4[] = [];
  const archGlowMats: THREE.Matrix4[] = [];

  const localObj = new THREE.Object3D();
  const parentMat = new THREE.Matrix4();
  const combinedMat = new THREE.Matrix4();

  for (let i = 0; i < tCount; i++) {
    const tw = standardTowers[i];
    const deckY = tw.yDeck;
    const baseHeight = Math.max(24, deckY - tw.yBase + 6.0);

    // 1. Deep tapered stone bastion plinth (zero floating even on knife-edge ridges)
    dummy.position.set(tw.x, deckY + 2.4 - baseHeight * 0.5, tw.z);
    dummy.rotation.set(0, tw.yaw, 0);
    dummy.scale.set(1, baseHeight / 28, 1);
    dummy.updateMatrix();
    baseInst.setMatrixAt(i, dummy.matrix);

    // Base transform for upper architectural features
    dummy.position.set(tw.x, deckY, tw.z);
    dummy.rotation.set(0, tw.yaw, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    parentMat.copy(dummy.matrix);

    // 2. Main upper fortified watch chamber
    localObj.position.set(0, 6.4, 0);
    localObj.rotation.set(0, 0, 0);
    localObj.scale.set(1, 1, 1);
    localObj.updateMatrix();
    combinedMat.multiplyMatrices(parentMat, localObj.matrix);
    upperInst.setMatrixAt(i, combinedMat);

    // 3. Stone cornice belt course
    localObj.position.set(0, 11.1, 0);
    localObj.updateMatrix();
    combinedMat.multiplyMatrices(parentMat, localObj.matrix);
    corniceInst.setMatrixAt(i, combinedMat);

    // 4. Rooftop parapet deck collar
    localObj.position.set(0, 12.6, 0);
    localObj.updateMatrix();
    combinedMat.multiplyMatrices(parentMat, localObj.matrix);
    parapetInst.setMatrixAt(i, combinedMat);

    // 5. Iron beacon brazier cauldron on center roof deck
    localObj.position.set(0, 14.3, 0);
    localObj.updateMatrix();
    combinedMat.multiplyMatrices(parentMat, localObj.matrix);
    brazierInst.setMatrixAt(i, combinedMat);

    beaconSites.push({
      x: tw.x,
      y: deckY + 15.6,
      z: tw.z,
      scale: 1.0,
      phase: i * 1.73,
    });

    // 6. 12 Rooftop battlements per watchtower (3 per side)
    const offsetsX = [-5.2, 0, 5.2];
    for (const ox of offsetsX) {
      for (const sz of [-6.65, 6.65]) {
        localObj.position.set(ox, 14.3, sz);
        localObj.rotation.set(0, 0, 0);
        localObj.updateMatrix();
        roofMerlonMats.push(new THREE.Matrix4().multiplyMatrices(parentMat, localObj.matrix));
      }
    }
    const offsetsZ = [-4.5, 0, 4.5];
    for (const oz of offsetsZ) {
      for (const sx of [-7.35, 7.35]) {
        localObj.position.set(sx, 14.3, oz);
        localObj.rotation.set(0, Math.PI / 2, 0);
        localObj.updateMatrix();
        roofMerlonMats.push(new THREE.Matrix4().multiplyMatrices(parentMat, localObj.matrix));
      }
    }

    // 7. Arched arrow-slit windows (3 on front/back, 2 on flanks) + warm lantern glow interiors
    for (const side of [-1, 1]) {
      for (const ox of [-4.4, 0, 4.4]) {
        localObj.position.set(ox, 6.8, side * 6.9);
        localObj.rotation.set(0, 0, 0);
        localObj.updateMatrix();
        const m = new THREE.Matrix4().multiplyMatrices(parentMat, localObj.matrix);
        archFrameMats.push(m);
        archGlowMats.push(m.clone());
      }
      for (const oz of [-3.4, 3.4]) {
        localObj.position.set(side * 7.6, 6.8, oz);
        localObj.rotation.set(0, Math.PI / 2, 0);
        localObj.updateMatrix();
        const m = new THREE.Matrix4().multiplyMatrices(parentMat, localObj.matrix);
        archFrameMats.push(m);
        archGlowMats.push(m.clone());
      }
    }
  }

  for (const inst of [baseInst, upperInst, corniceInst, parapetInst, brazierInst]) {
    inst.castShadow = true;
    inst.receiveShadow = true;
    inst.instanceMatrix.needsUpdate = true;
    wallGroup.add(inst);
  }

  const roofMerlonInst = new THREE.InstancedMesh(
    roofMerlonGeom,
    towerStoneMaterial,
    roofMerlonMats.length
  );
  roofMerlonInst.castShadow = true;
  for (let i = 0; i < roofMerlonMats.length; i++) {
    roofMerlonInst.setMatrixAt(i, roofMerlonMats[i]);
  }
  roofMerlonInst.instanceMatrix.needsUpdate = true;
  wallGroup.add(roofMerlonInst);

  const archFrameInst = new THREE.InstancedMesh(
    archFrameGeom,
    darkStoneMaterial,
    archFrameMats.length
  );
  for (let i = 0; i < archFrameMats.length; i++) {
    archFrameInst.setMatrixAt(i, archFrameMats[i]);
  }
  archFrameInst.instanceMatrix.needsUpdate = true;
  wallGroup.add(archFrameInst);

  const archGlowInst = new THREE.InstancedMesh(
    archGlowGeom,
    archGlowMaterial,
    archGlowMats.length
  );
  for (let i = 0; i < archGlowMats.length; i++) {
    archGlowInst.setMatrixAt(i, archGlowMats[i]);
  }
  archGlowInst.instanceMatrix.needsUpdate = true;
  wallGroup.add(archGlowInst);

  // -------------------------------------------------------------------------
  // 5. Three Hero Bespoke Great Wall Monuments (Badaling, Mutianyu, Juyongguan)
  // -------------------------------------------------------------------------

  // HERO A: Badaling North-8 Fortress Tower (八达岭北八楼 · 好汉坡顶)
  {
    const hero = new THREE.Group();
    hero.name = 'hero-badaling-north-8';
    const yaw = Math.atan2(badalingNode.tx, badalingNode.tz);
    hero.position.set(badalingNode.x, badalingNode.yDeck, badalingNode.z);
    hero.rotation.y = yaw;

    // Massive battered lower bastion deeply buried into peak
    const plinthH = Math.max(30, badalingNode.yDeck - badalingNode.yBase + 8);
    const plinthGeom = new THREE.CylinderGeometry(16.5, 22.0, plinthH, 4);
    plinthGeom.rotateY(Math.PI / 4);
    disposableGeoms.push(plinthGeom);
    const plinth = new THREE.Mesh(plinthGeom, towerStoneMaterial);
    plinth.position.y = 4.5 - plinthH * 0.5;
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    hero.add(plinth);

    // Lower fortified gallery with 3x3 glowing arched arrow slits
    const tier1Geom = new THREE.BoxGeometry(24, 10.5, 21);
    disposableGeoms.push(tier1Geom);
    const tier1 = new THREE.Mesh(tier1Geom, towerStoneMaterial);
    tier1.position.y = 9.2;
    tier1.castShadow = true;
    tier1.receiveShadow = true;
    hero.add(tier1);

    const trim1Geom = new THREE.BoxGeometry(26.2, 1.5, 23.2);
    disposableGeoms.push(trim1Geom);
    const trim1 = new THREE.Mesh(trim1Geom, marbleMaterial);
    trim1.position.y = 14.9;
    hero.add(trim1);

    // Upper crimson-and-stone pavilion chamber crowned with curved Chinese hip-and-gable roof
    const tier2Geom = new THREE.BoxGeometry(17.5, 7.6, 15.0);
    disposableGeoms.push(tier2Geom);
    const tier2 = new THREE.Mesh(tier2Geom, crimsonMaterial);
    tier2.position.y = 19.3;
    tier2.castShadow = true;
    hero.add(tier2);

    const roof = buildChineseRoofTier(
      24.5,
      21.0,
      7.2,
      greyRoofMaterial,
      ridgeGoldMaterial,
      disposableGeoms
    );
    roof.position.y = 22.8;
    hero.add(roof);

    // Glowing arched embrasures on all four faces of lower bastion + upper pavilion lanterns
    const winGeom = new THREE.BoxGeometry(2.1, 3.8, 0.9);
    disposableGeoms.push(winGeom);
    for (const s of [-1, 1]) {
      for (const ox of [-6.8, 0, 6.8]) {
        const w = new THREE.Mesh(winGeom, archGlowMaterial);
        w.position.set(ox, 9.6, s * 10.45);
        hero.add(w);
      }
      for (const oz of [-5.2, 0, 5.2]) {
        const w = new THREE.Mesh(winGeom, archGlowMaterial);
        w.rotation.y = Math.PI / 2;
        w.position.set(s * 11.95, 9.6, oz);
        hero.add(w);
      }
      for (const ox of [-4.5, 0, 4.5]) {
        const uw = new THREE.Mesh(winGeom, archGlowMaterial);
        uw.scale.set(0.85, 0.82, 1);
        uw.position.set(ox, 19.2, s * 7.45);
        hero.add(uw);
      }
    }

    // Twin heroic fire braziers on the battlements
    const bMat = new THREE.Matrix4().makeRotationY(yaw);
    for (const sx of [-10.2, 10.2]) {
      const braz = new THREE.Mesh(brazierGeom, darkStoneMaterial);
      braz.position.set(sx, 16.5, 0);
      hero.add(braz);

      const worldOff = new THREE.Vector3(sx, 17.8, 0).applyMatrix4(bMat);
      beaconSites.push({
        x: badalingNode.x + worldOff.x,
        y: badalingNode.yDeck + worldOff.y,
        z: badalingNode.z + worldOff.z,
        scale: 1.45,
        phase: sx > 0 ? 0.5 : 3.2,
      });
    }

    wallGroup.add(hero);
  }

  // HERO B: Mutianyu Zhengguantai Triple Watchtower (慕田峪正关台 · 三楼并立)
  {
    const hero = new THREE.Group();
    hero.name = 'hero-mutianyu-zhengguantai';
    const yaw = Math.atan2(mutianyuNode.tx, mutianyuNode.tz);
    hero.position.set(mutianyuNode.x, mutianyuNode.yDeck, mutianyuNode.z);
    hero.rotation.y = yaw;

    // Monumental wide terrace platform supporting all three side-by-side watchtowers
    const platH = Math.max(28, mutianyuNode.yDeck - mutianyuNode.yBase + 8);
    const platGeom = new THREE.BoxGeometry(20, platH, 44);
    disposableGeoms.push(platGeom);
    const plat = new THREE.Mesh(platGeom, towerStoneMaterial);
    plat.position.y = 3.5 - platH * 0.5;
    plat.castShadow = true;
    plat.receiveShadow = true;
    hero.add(plat);

    const terraceTrimGeom = new THREE.BoxGeometry(21.6, 1.3, 45.6);
    disposableGeoms.push(terraceTrimGeom);
    const terraceTrim = new THREE.Mesh(terraceTrimGeom, marbleMaterial);
    terraceTrim.position.y = 4.1;
    hero.add(terraceTrim);

    // Three interconnected watchtowers (tall central fortress flanked by twin side towers)
    const specs = [
      { zOff: -14.2, w: 15.2, h: 11.2, d: 12.2, hasRoof: false },
      { zOff: 0, w: 17.6, h: 15.6, d: 14.4, hasRoof: true },
      { zOff: 14.2, w: 15.2, h: 11.2, d: 12.2, hasRoof: false },
    ];
    const slitGeom = new THREE.BoxGeometry(0.9, 3.6, 2.0);
    disposableGeoms.push(slitGeom);

    const rotMat = new THREE.Matrix4().makeRotationY(yaw);

    for (let k = 0; k < specs.length; k++) {
      const sp = specs[k];
      const bodyGeom = new THREE.BoxGeometry(sp.w, sp.h, sp.d);
      disposableGeoms.push(bodyGeom);
      const body = new THREE.Mesh(bodyGeom, towerStoneMaterial);
      body.position.set(0, 4.4 + sp.h * 0.5, sp.zOff);
      body.castShadow = true;
      body.receiveShadow = true;
      hero.add(body);

      const capGeom = new THREE.BoxGeometry(sp.w + 1.4, 1.2, sp.d + 1.4);
      disposableGeoms.push(capGeom);
      const cap = new THREE.Mesh(capGeom, marbleMaterial);
      cap.position.set(0, 4.4 + sp.h + 0.6, sp.zOff);
      hero.add(cap);

      // Glowing arrow slits along both sides
      for (const sx of [-1, 1]) {
        for (const dz of [-3.6, 0, 3.6]) {
          const slit = new THREE.Mesh(slitGeom, archGlowMaterial);
          slit.position.set(sx * (sp.w * 0.5 + 0.1), 4.4 + sp.h * 0.52, sp.zOff + dz);
          hero.add(slit);
        }
      }

      if (sp.hasRoof) {
        const roof = buildChineseRoofTier(
          sp.w + 4.5,
          sp.d + 4.5,
          6.0,
          greyRoofMaterial,
          ridgeGoldMaterial,
          disposableGeoms
        );
        roof.position.set(0, 4.4 + sp.h + 1.2, sp.zOff);
        hero.add(roof);
      }

      const brazY = sp.hasRoof ? 4.4 + sp.h + 8.6 : 4.4 + sp.h + 2.1;
      const braz = new THREE.Mesh(brazierGeom, darkStoneMaterial);
      braz.position.set(0, brazY, sp.zOff);
      hero.add(braz);

      const worldOff = new THREE.Vector3(0, brazY + 1.4, sp.zOff).applyMatrix4(rotMat);
      beaconSites.push({
        x: mutianyuNode.x + worldOff.x,
        y: mutianyuNode.yDeck + worldOff.y,
        z: mutianyuNode.z + worldOff.z,
        scale: sp.hasRoof ? 1.5 : 1.15,
        phase: k * 2.1 + 0.9,
      });
    }

    wallGroup.add(hero);
  }

  // HERO C: Juyongguan Pass Gate & Cloud Platform Gatehouse (居庸关关城 · 天下第一雄关)
  {
    const hero = new THREE.Group();
    hero.name = 'hero-juyongguan-pass-gate';
    // Orient gatehouse cleanly across the north-south mountain pass valley
    const yaw = Math.atan2(juyongguanNode.tx, juyongguanNode.tz) + Math.PI / 2;
    hero.position.set(juyongguanNode.x, juyongguanNode.yTerrain, juyongguanNode.z);
    hero.rotation.y = yaw;

    // Deep foundation footing below valley floor so sides never float
    const footGeom = new THREE.BoxGeometry(50, 18, 22);
    disposableGeoms.push(footGeom);
    const foot = new THREE.Mesh(footGeom, towerStoneMaterial);
    foot.position.y = -9;
    hero.add(foot);

    // Monumental battered stone fortress wall pierced by a real vaulted archway tunnel (券洞)
    const archWallGeom = createArchedWallGeometry(48, 16.5, 19.0, 11.5, 6.2);
    disposableGeoms.push(archWallGeom);
    const archWall = new THREE.Mesh(archWallGeom, towerStoneMaterial);
    archWall.castShadow = true;
    archWall.receiveShadow = true;
    hero.add(archWall);

    // White carved marble Cloud Platform terrace deck & balustrades atop the pass gate
    const deckGeom = new THREE.BoxGeometry(46.5, 1.5, 20.8);
    disposableGeoms.push(deckGeom);
    const deck = new THREE.Mesh(deckGeom, marbleMaterial);
    deck.position.y = 16.9;
    deck.castShadow = true;
    deck.receiveShadow = true;
    hero.add(deck);

    // Imperial crimson double-story Gatehouse pavilion (重檐歇山城楼)
    const lowerHallGeom = new THREE.BoxGeometry(30, 8.2, 13.8);
    disposableGeoms.push(lowerHallGeom);
    const lowerHall = new THREE.Mesh(lowerHallGeom, crimsonMaterial);
    lowerHall.position.y = 21.6;
    lowerHall.castShadow = true;
    hero.add(lowerHall);

    // Lower sweeping eave tier
    const lowerRoof = buildChineseRoofTier(
      36.5,
      19.2,
      4.2,
      greyRoofMaterial,
      ridgeGoldMaterial,
      disposableGeoms
    );
    lowerRoof.position.y = 25.0;
    hero.add(lowerRoof);

    // Upper imperial story
    const upperHallGeom = new THREE.BoxGeometry(22.5, 6.2, 10.4);
    disposableGeoms.push(upperHallGeom);
    const upperHall = new THREE.Mesh(upperHallGeom, crimsonMaterial);
    upperHall.position.y = 30.8;
    upperHall.castShadow = true;
    hero.add(upperHall);

    // Grand top sweeping hip-and-gable roof with golden ridge finials
    const topRoof = buildChineseRoofTier(
      29.5,
      15.8,
      6.8,
      greyRoofMaterial,
      ridgeGoldMaterial,
      disposableGeoms
    );
    topRoof.position.y = 33.6;
    hero.add(topRoof);

    // Warm golden ceremonial gatehouse windows & lantern rows on both facades
    const lanternGeom = new THREE.BoxGeometry(2.2, 3.6, 0.8);
    disposableGeoms.push(lanternGeom);
    for (const sz of [-1, 1]) {
      for (const ox of [-10, -5, 0, 5, 10]) {
        const w = new THREE.Mesh(lanternGeom, archGlowMaterial);
        w.position.set(ox, 21.5, sz * 6.95);
        hero.add(w);
      }
      for (const ox of [-6.5, 0, 6.5]) {
        const uw = new THREE.Mesh(lanternGeom, archGlowMaterial);
        uw.scale.set(0.9, 0.82, 1);
        uw.position.set(ox, 30.6, sz * 5.25);
        hero.add(uw);
      }
    }

    // Glowing archway interior beacon lanterns + twin fortress flame braziers on flanking corners
    const rotMat = new THREE.Matrix4().makeRotationY(yaw);
    for (const sx of [-19.5, 19.5]) {
      const braz = new THREE.Mesh(brazierGeom, darkStoneMaterial);
      braz.position.set(sx, 18.5, 0);
      hero.add(braz);

      const worldOff = new THREE.Vector3(sx, 19.9, 0).applyMatrix4(rotMat);
      beaconSites.push({
        x: juyongguanNode.x + worldOff.x,
        y: juyongguanNode.yTerrain + worldOff.y,
        z: juyongguanNode.z + worldOff.z,
        scale: 1.4,
        phase: sx > 0 ? 1.4 : 4.1,
      });
    }

    wallGroup.add(hero);
  }

  // -------------------------------------------------------------------------
  // 6. Animated Flickering Beacon Fires (烽火台火焰) across ALL 37+ Braziers
  // -------------------------------------------------------------------------
  const flameOuterGeom = new THREE.ConeGeometry(1.75, 5.8, 7);
  flameOuterGeom.translate(0, 2.4, 0);
  const flameCoreGeom = new THREE.ConeGeometry(0.95, 3.9, 6);
  flameCoreGeom.translate(0, 1.7, 0);
  disposableGeoms.push(flameOuterGeom, flameCoreGeom);

  const flameOuterInst = new THREE.InstancedMesh(
    flameOuterGeom,
    flameOuterMaterial,
    beaconSites.length
  );
  const flameCoreInst = new THREE.InstancedMesh(
    flameCoreGeom,
    flameCoreMaterial,
    beaconSites.length
  );
  flameOuterInst.name = 'great-wall-beacon-flames-outer';
  flameCoreInst.name = 'great-wall-beacon-flames-core';
  flameOuterInst.frustumCulled = false;
  flameCoreInst.frustumCulled = false;
  wallGroup.add(flameOuterInst, flameCoreInst);

  // -------------------------------------------------------------------------
  // 7. Dramatic Mountain Pine & Autumn Maple Forests (Yanshan + Fragrant Hills)
  // -------------------------------------------------------------------------
  const rand = mulberry32(1368);

  interface TreeSpot {
    x: number;
    y: number;
    z: number;
    scale: number;
    rotY: number;
    tint: number; // 0..1 individual color variation
  }

  const pineSpots: TreeSpot[] = [];
  const mapleSpots: TreeSpot[] = [];

  function tooCloseToWall(x: number, z: number): boolean {
    if (z < -1940 && x > -1900 && x < 1900) {
      const gwZ = getGreatWallZ(x);
      if (Math.abs(z - gwZ) < 19) return true;
      // Also clear Juyongguan spur loop
      if (x > -935 && x < -465 && z > gwZ - 20 && z < gwZ + 205) {
        if (Math.hypot(x + 680, z + 2080) < 52) return true;
        // Check coarse distance to spur nodes
        for (let i = 0; i < spurNodes.length; i += 3) {
          if (Math.hypot(x - spurNodes[i].x, z - spurNodes[i].z) < 20) return true;
        }
      }
    }
    return false;
  }

  // A. Yanshan Mountain slopes hugging the entire Great Wall ridge (Badaling, Juyongguan, Mutianyu)
  let attempts = 0;
  while (pineSpots.length < 1550 && attempts < 14000) {
    attempts++;
    const x = -1920 + rand() * 3840;
    const gwZ = getGreatWallZ(x);
    // Concentrate pines dramatically along both slopes flanking the Great Wall
    const offsetZ = (rand() - 0.5) * 760 + (rand() - 0.5) * 280;
    const z = gwZ + offsetZ;
    if (z > -1845 || z < -3100) continue;
    if (tooCloseToWall(x, z)) continue;

    const y = getTerrainHeight(x, z);
    if (y < 22 || y > 315) continue;

    // Avoid sheer vertical cliffs
    const hdx = Math.abs(getTerrainHeight(x + 8, z) - y);
    const hdz = Math.abs(getTerrainHeight(x, z + 8) - y);
    if (Math.hypot(hdx, hdz) > 7.8) continue;

    const spot: TreeSpot = {
      x,
      y: y - 0.9,
      z,
      scale: 0.72 + rand() * 0.95,
      rotY: rand() * Math.PI * 2,
      tint: rand(),
    };

    // Mutianyu & Juyongguan slopes have abundant vibrant autumn maples mixed with pines!
    const mapleChance = x > 220 ? 0.48 : x < -420 ? 0.36 : 0.28;
    if (rand() < mapleChance && mapleSpots.length < 950) {
      mapleSpots.push(spot);
    } else {
      pineSpots.push(spot);
    }
  }

  // B. Fragrant Hills (香山) & Western Hills (西山) iconic crimson maple & pine groves
  attempts = 0;
  while (mapleSpots.length < 1680 && attempts < 10000) {
    attempts++;
    const angle = rand() * Math.PI * 2;
    const rad = Math.sqrt(rand()) * 420;
    const x = -1460 + Math.cos(angle) * rad - rand() * 240;
    const z = -900 + Math.sin(angle) * rad * 1.25;
    if (x > -1205 || z > -360 || z < -1760) continue;
    // Keep West 6th Ring corridor clear of mountain trees
    if (Math.abs(x + 1680) < 30 && z > -1820) continue;

    const y = getTerrainHeight(x, z);
    if (y < 18 || y > 280) continue;

    const spot: TreeSpot = {
      x,
      y: y - 0.9,
      z,
      scale: 0.78 + rand() * 0.95,
      rotY: rand() * Math.PI * 2,
      tint: rand(),
    };

    if (rand() < 0.66) {
      mapleSpots.push(spot);
    } else if (pineSpots.length < 2150) {
      pineSpots.push(spot);
    }
  }

  // Pine geometry (rugged trunk + layered twin evergreen cone crown)
  const pineTrunkGeom = new THREE.CylinderGeometry(0.45, 0.85, 6.2, 5);
  pineTrunkGeom.translate(0, 3.1, 0);
  const pineCrownLowGeom = new THREE.ConeGeometry(4.4, 9.5, 6);
  pineCrownLowGeom.translate(0, 8.2, 0);
  const pineCrownTopGeom = new THREE.ConeGeometry(3.1, 7.6, 6);
  pineCrownTopGeom.translate(0, 12.8, 0);

  // Broadleaf maple/smoketree geometry (trunk + organic icosahedron foliage crown)
  const mapleTrunkGeom = new THREE.CylinderGeometry(0.4, 0.72, 5.4, 5);
  mapleTrunkGeom.translate(0, 2.7, 0);
  const mapleCrownGeom = new THREE.IcosahedronGeometry(4.6, 1);
  mapleCrownGeom.scale(1.12, 0.84, 1.08);
  mapleCrownGeom.translate(0, 7.8, 0);

  disposableGeoms.push(
    pineTrunkGeom,
    pineCrownLowGeom,
    pineCrownTopGeom,
    mapleTrunkGeom,
    mapleCrownGeom
  );

  const barkMaterial = new THREE.MeshStandardMaterial({
    color: 0x4b3b2e,
    roughness: 0.95,
    metalness: 0.02,
  });
  const pineLeafMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.88,
    metalness: 0.02,
  });
  const mapleLeafMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.85,
    metalness: 0.02,
  });
  disposableMats.push(barkMaterial, pineLeafMaterial, mapleLeafMaterial);

  const pineTrunkInst = new THREE.InstancedMesh(pineTrunkGeom, barkMaterial, pineSpots.length);
  const pineLowInst = new THREE.InstancedMesh(pineCrownLowGeom, pineLeafMaterial, pineSpots.length);
  const pineTopInst = new THREE.InstancedMesh(pineCrownTopGeom, pineLeafMaterial, pineSpots.length);

  for (let i = 0; i < pineSpots.length; i++) {
    const t = pineSpots[i];
    dummy.position.set(t.x, t.y, t.z);
    dummy.rotation.set(0, t.rotY, 0);
    dummy.scale.set(t.scale, t.scale * (0.92 + t.tint * 0.28), t.scale);
    dummy.updateMatrix();
    pineTrunkInst.setMatrixAt(i, dummy.matrix);
    pineLowInst.setMatrixAt(i, dummy.matrix);
    pineTopInst.setMatrixAt(i, dummy.matrix);
  }
  pineTrunkInst.instanceMatrix.needsUpdate = true;
  pineLowInst.instanceMatrix.needsUpdate = true;
  pineTopInst.instanceMatrix.needsUpdate = true;
  pineLowInst.receiveShadow = true;
  pineTopInst.castShadow = true;

  const mapleTrunkInst = new THREE.InstancedMesh(mapleTrunkGeom, barkMaterial, mapleSpots.length);
  const mapleCrownInst = new THREE.InstancedMesh(
    mapleCrownGeom,
    mapleLeafMaterial,
    mapleSpots.length
  );

  for (let i = 0; i < mapleSpots.length; i++) {
    const t = mapleSpots[i];
    dummy.position.set(t.x, t.y, t.z);
    dummy.rotation.set(0, t.rotY, 0);
    dummy.scale.set(t.scale, t.scale * (0.86 + t.tint * 0.3), t.scale);
    dummy.updateMatrix();
    mapleTrunkInst.setMatrixAt(i, dummy.matrix);
    mapleCrownInst.setMatrixAt(i, dummy.matrix);
  }
  mapleTrunkInst.instanceMatrix.needsUpdate = true;
  mapleCrownInst.instanceMatrix.needsUpdate = true;
  mapleCrownInst.receiveShadow = true;
  mapleCrownInst.castShadow = true;

  forestGroup.add(pineTrunkInst, pineLowInst, pineTopInst, mapleTrunkInst, mapleCrownInst);

  // -------------------------------------------------------------------------
  // 8. Seasonal Foliage, Snow Dusting & Night Beacon Fire Animation
  // -------------------------------------------------------------------------
  let currentSeason: Season = 'summer';
  let currentSnow = 0;
  let lastSnowColorSync = -1;

  const tmpCol = new THREE.Color();
  const cSnowFrost = new THREE.Color(0xe6eff9);

  function updateFoliageColors(season: Season, snowAmount: number): void {
    const frost = clamp(snowAmount * 0.85 + (season === 'winter' ? 0.25 : 0), 0, 0.92);

    // Mountain Pines (evergreen rich tones -> frosted snowy pines in winter)
    const pColA = new THREE.Color(
      season === 'spring'
        ? 0x2c5c30
        : season === 'summer'
          ? 0x1e4a27
          : season === 'autumn'
            ? 0x24462a
            : 0x253b31
    );
    const pColB = new THREE.Color(
      season === 'spring'
        ? 0x43783d
        : season === 'summer'
          ? 0x306334
          : season === 'autumn'
            ? 0x375933
            : 0x384d41
    );

    for (let i = 0; i < pineSpots.length; i++) {
      tmpCol.copy(pColA).lerp(pColB, pineSpots[i].tint);
      pineLowInst.setColorAt(i, tmpCol.clone().lerp(cSnowFrost, frost * 0.55));
      // Top pine crown catches heavier snowfall!
      pineTopInst.setColorAt(i, tmpCol.clone().lerp(cSnowFrost, frost * 0.88));
    }
    if (pineLowInst.instanceColor) pineLowInst.instanceColor.needsUpdate = true;
    if (pineTopInst.instanceColor) pineTopInst.instanceColor.needsUpdate = true;

    // Mountain Maples & Fragrant Hills Smoketrees (黄栌红叶!)
    const autumnPalette = [
      new THREE.Color(0xc42419), // Deep Fragrant Hills crimson
      new THREE.Color(0xe0461b), // Blazing scarlet vermilion
      new THREE.Color(0xe87b1e), // Sunset tangerine
      new THREE.Color(0xebb02a), // Imperial ginkgo gold
    ];

    const mSpringA = new THREE.Color(0x4b8740);
    const mSpringB = new THREE.Color(0x6ea64d);
    const mBlossom = new THREE.Color(0xe29eb2);
    const mSummerA = new THREE.Color(0x326b34);
    const mSummerB = new THREE.Color(0x4b823c);
    const mWinterA = new THREE.Color(0x5c5750);
    const mWinterB = new THREE.Color(0x7c766d);

    for (let i = 0; i < mapleSpots.length; i++) {
      const t = mapleSpots[i].tint;
      if (season === 'autumn') {
        const scaled = t * (autumnPalette.length - 1);
        const idx = Math.min(autumnPalette.length - 2, Math.floor(scaled));
        tmpCol.copy(autumnPalette[idx]).lerp(autumnPalette[idx + 1], scaled - idx);
      } else if (season === 'spring') {
        if (t > 0.82) {
          tmpCol.copy(mBlossom);
        } else {
          tmpCol.copy(mSpringA).lerp(mSpringB, t / 0.82);
        }
      } else if (season === 'summer') {
        tmpCol.copy(mSummerA).lerp(mSummerB, t);
      } else {
        tmpCol.copy(mWinterA).lerp(mWinterB, t);
      }

      if (frost > 0.01) {
        tmpCol.lerp(cSnowFrost, frost * 0.78);
      }
      mapleCrownInst.setColorAt(i, tmpCol);
    }
    if (mapleCrownInst.instanceColor) mapleCrownInst.instanceColor.needsUpdate = true;
  }

  function applySnowMaterials(amount: number): void {
    const s = clamp(amount, 0, 1);
    currentSnow = s;
    wallMaterial.color.copy(wallStoneBaseColor).lerp(wallStoneSnowColor, s * 0.62);
    towerStoneMaterial.color.copy(wallStoneBaseColor).lerp(wallStoneSnowColor, s * 0.56);
    greyRoofMaterial.color.copy(greyRoofBaseColor).lerp(wallStoneSnowColor, s * 0.78);

    if (Math.abs(s - lastSnowColorSync) > 0.05 || s === 0 || s === 1) {
      lastSnowColorSync = s;
      updateFoliageColors(currentSeason, s);
    }
  }

  function setSeason(season: Season): void {
    currentSeason = season;
    lastSnowColorSync = currentSnow;
    updateFoliageColors(season, currentSnow);
  }

  function setSnow(amount: number): void {
    applySnowMaterials(amount);
  }

  // Update night floodlights, glowing lantern arches, and dancing beacon fires every frame
  const flameDummy = new THREE.Object3D();

  function update(state: UpdateState): void {
    if (state.season !== currentSeason) {
      setSeason(state.season);
    }
    if (Math.abs(state.snowAmount - currentSnow) > 0.015 || (state.snowAmount === 0 && currentSnow > 0)) {
      setSnow(state.snowAmount);
    }

    forestGroup.visible = state.layers.trees;

    // Warm golden-hour & night lighting glow along the entire Great Wall ridge
    const duskBoost = Math.exp(-Math.pow((state.timeOfDay - 18.4) / 1.4, 2)) * 0.55;
    const glowFactor = clamp(Math.max(state.nightFactor, duskBoost), 0, 1);

    // Subtle warm architectural stone floodlight bathing the winding Ming wall, pavilions & merlons at night
    wallMaterial.emissiveIntensity = glowFactor * 0.31;
    towerStoneMaterial.emissiveIntensity = glowFactor * 0.25;
    crimsonMaterial.emissiveIntensity = glowFactor * 0.24;

    // Continuous glowing golden parapet ribbon + lantern uplight nodes connecting watchtowers
    const ribbonVis = glowFactor > 0.04;
    mainRibbonMesh.visible = ribbonVis;
    spurWestRibbonMesh.visible = ribbonVis;
    spurEastRibbonMesh.visible = ribbonVis;
    wallNightRibbonMaterial.emissiveIntensity = glowFactor * 1.15;

    archGlowMaterial.emissiveIntensity = 0.06 + glowFactor * 1.95;
    wallUplightMaterial.emissiveIntensity = 0.02 + glowFactor * 1.38;

    // Beacon fires ignite dramatically at twilight & night, flickering organically
    const fireVisibility = clamp((glowFactor - 0.14) / 0.55, 0, 1);
    const flamesActive = fireVisibility > 0.01;
    flameOuterInst.visible = flamesActive;
    flameCoreInst.visible = flamesActive;

    if (flamesActive) {
      flameOuterMaterial.opacity = 0.78 * fireVisibility;
      flameCoreMaterial.opacity = 0.92 * fireVisibility;

      const t = state.elapsed;
      for (let i = 0; i < beaconSites.length; i++) {
        const b = beaconSites[i];
        const f1 = Math.sin(t * 9.2 + b.phase);
        const f2 = Math.cos(t * 14.7 + b.phase * 1.7);
        const pulseH = (0.85 + 0.28 * f1 + 0.14 * f2) * b.scale * fireVisibility;
        const pulseW = (0.9 + 0.16 * f2) * b.scale * fireVisibility;
        const swayX = 0.12 * Math.sin(t * 6.3 + b.phase);
        const swayZ = 0.12 * Math.cos(t * 5.7 + b.phase);

        flameDummy.position.set(b.x, b.y, b.z);
        flameDummy.rotation.set(swayX, t * 1.4 + b.phase, swayZ);
        flameDummy.scale.set(pulseW, pulseH, pulseW);
        flameDummy.updateMatrix();
        flameOuterInst.setMatrixAt(i, flameDummy.matrix);

        flameDummy.scale.set(pulseW * 0.85, pulseH * 0.88, pulseW * 0.85);
        flameDummy.updateMatrix();
        flameCoreInst.setMatrixAt(i, flameDummy.matrix);
      }
      flameOuterInst.instanceMatrix.needsUpdate = true;
      flameCoreInst.instanceMatrix.needsUpdate = true;
    }
  }

  function dispose(): void {
    for (const g of disposableGeoms) g.dispose();
    for (const m of disposableMats) m.dispose();
  }

  // Initial foliage & flame setup
  updateFoliageColors('summer', 0);
  flameOuterInst.visible = false;
  flameCoreInst.visible = false;
  mainRibbonMesh.visible = false;
  spurWestRibbonMesh.visible = false;
  spurEastRibbonMesh.visible = false;

  return {
    group,
    wallGroup,
    forestGroup,
    update,
    setSeason,
    setSnow,
    dispose,
  };
}
