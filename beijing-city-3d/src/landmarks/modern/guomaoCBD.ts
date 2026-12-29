import * as THREE from 'three';
import { getTerrainHeight } from '../../core/worldConfig';
import { createSkyscraperTextures, createPlazaStoneTexture } from '../../core/textures';
import type { UpdateState } from '../../core/types';

export interface ModernSubmoduleHandle {
  group: THREE.Group;
  update: (state: UpdateState) => void;
  setSnow: (amount: number) => void;
  setSubwayXray: (on: boolean) => void;
  dispose: () => void;
}

/** Scales existing UVs on a BufferGeometry without mutating shared cached textures */
function scaleGeometryUVs(geom: THREE.BufferGeometry, uScale: number, vScale: number): THREE.BufferGeometry {
  const uv = geom.attributes.uv;
  if (!uv) return geom;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, uv.getX(i) * uScale, uv.getY(i) * vScale);
  }
  uv.needsUpdate = true;
  return geom;
}

/** Builds a hollow square perimeter crown frame (4 slim outer rim bars, NO solid glowing roof!) */
function addHollowCrownFrame(
  parent: THREE.Object3D,
  w: number,
  d: number,
  y: number,
  bandH: number,
  thickness: number,
  mat: THREE.Material
): void {
  const north = new THREE.Mesh(new THREE.BoxGeometry(w, bandH, thickness), mat);
  north.position.set(0, y, -d * 0.5);
  const south = new THREE.Mesh(new THREE.BoxGeometry(w, bandH, thickness), mat);
  south.position.set(0, y, d * 0.5);
  const east = new THREE.Mesh(new THREE.BoxGeometry(thickness, bandH, Math.max(0.2, d - thickness)), mat);
  east.position.set(w * 0.5, y, 0);
  const west = new THREE.Mesh(new THREE.BoxGeometry(thickness, bandH, Math.max(0.2, d - thickness)), mat);
  west.position.set(-w * 0.5, y, 0);
  parent.add(north, south, east, west);
}

/** Superellipse point for rounded-square tower footprints (China Zun, etc.) */
function superellipsePoint(theta: number, halfW: number, halfD: number, power: number): [number, number] {
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  const exp = 2 / power;
  const x = Math.sign(c) * Math.pow(Math.abs(c), exp) * halfW;
  const z = Math.sign(s) * Math.pow(Math.abs(s), exp) * halfD;
  return [x, z];
}

/** China Zun authentic bronze-vessel profile: wide flaring base, pinched waist at ~68%, flaring crown */
function chinaZunHalfWidth(t: number): number {
  const waist = Math.sin(t * Math.PI * 1.18);
  const baseFlare = Math.pow(Math.max(0, 1 - t * 2.2), 2.2) * 1.8;
  const topFlare = Math.pow(Math.max(0, (t - 0.62) / 0.38), 1.9) * 2.75;
  return 12.1 - 3.05 * waist + baseFlare + topFlare;
}

/** Builds custom lofted rounded-square Zun BufferGeometry with verified outward CCW winding */
function createChinaZunGeometry(
  height: number,
  radialOffset = 0,
  tStart = 0,
  tEnd = 1,
  vSteps = 44,
  uSteps = 56
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iy = 0; iy <= vSteps; iy++) {
    const frac = iy / vSteps;
    const t = tStart + (tEnd - tStart) * frac;
    const y = t * height;
    const hw = chinaZunHalfWidth(t) + radialOffset;
    const power = 5.2 + 0.8 * Math.sin(t * Math.PI);

    for (let ix = 0; ix <= uSteps; ix++) {
      const u = ix / uSteps;
      const theta = u * Math.PI * 2;
      const [x, z] = superellipsePoint(theta, hw, hw, power);
      positions.push(x, y, z);
      uvs.push(u * 4.0, t * 7.5);
    }
  }

  const stride = uSteps + 1;
  for (let iy = 0; iy < vSteps; iy++) {
    for (let ix = 0; ix < uSteps; ix++) {
      const v00 = iy * stride + ix;
      const v10 = v00 + 1;
      const v01 = (iy + 1) * stride + ix;
      const v11 = v01 + 1;
      indices.push(v00, v01, v10);
      indices.push(v10, v01, v11);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

/** Builds a merged 3D structural diagrid steel exoskeleton hugging China Zun's curved silhouette */
function createChinaZunDiagridGeometry(height: number): THREE.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  let vertCursor = 0;

  const pushStripBeam = (pts: THREE.Vector3[], halfThickness: number) => {
    const up = new THREE.Vector3(0, 1, 0);
    const tangent = new THREE.Vector3();
    const out = new THREE.Vector3();
    const side = new THREE.Vector3();

    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      if (i === 0) tangent.subVectors(pts[1], pts[0]);
      else if (i === pts.length - 1) tangent.subVectors(pts[i], pts[i - 1]);
      else tangent.subVectors(pts[i + 1], pts[i - 1]);
      tangent.normalize();

      out.set(p.x, 0, p.z).normalize();
      side.crossVectors(tangent, out).normalize().multiplyScalar(halfThickness);
      if (side.lengthSq() < 1e-6) side.copy(up).multiplyScalar(halfThickness);

      const pA = p.clone().add(side);
      const pB = p.clone().sub(side);
      const pAOut = pA.clone().addScaledVector(out, halfThickness * 1.15);
      const pBOut = pB.clone().addScaledVector(out, halfThickness * 1.15);

      positions.push(
        pA.x, pA.y, pA.z,
        pB.x, pB.y, pB.z,
        pBOut.x, pBOut.y, pBOut.z,
        pAOut.x, pAOut.y, pAOut.z
      );
    }

    for (let i = 0; i < pts.length - 1; i++) {
      const a = vertCursor + i * 4;
      const b = a + 4;
      indices.push(a + 3, a + 2, b + 2, a + 3, b + 2, b + 3);
      indices.push(a + 0, a + 3, b + 3, a + 0, b + 3, b + 0);
      indices.push(a + 2, a + 1, b + 1, a + 2, b + 1, b + 2);
    }
    vertCursor += pts.length * 4;
  };

  // Helical diagrid ribs (12 clockwise + 12 counter-clockwise)
  const helices = 12;
  const steps = 40;
  for (const dir of [-1, 1]) {
    for (let h = 0; h < helices; h++) {
      const baseTheta = (h / helices) * Math.PI * 2;
      const pts: THREE.Vector3[] = [];
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const y = t * height * 0.965;
        const theta = baseTheta + dir * t * Math.PI * 1.0;
        const hw = chinaZunHalfWidth(t) + 0.16;
        const power = 5.2 + 0.8 * Math.sin(t * Math.PI);
        const [x, z] = superellipsePoint(theta, hw, hw, power);
        pts.push(new THREE.Vector3(x, y, z));
      }
      pushStripBeam(pts, 0.21);
    }
  }

  // Horizontal structural belt-truss rings every ~12% height
  const beltTs = [0.12, 0.24, 0.36, 0.48, 0.60, 0.72, 0.84, 0.93, 0.99];
  for (const t of beltTs) {
    const pts: THREE.Vector3[] = [];
    const ringSteps = 56;
    const hw = chinaZunHalfWidth(t) + 0.22;
    const power = 5.2 + 0.8 * Math.sin(t * Math.PI);
    const y = t * height;
    for (let s = 0; s <= ringSteps; s++) {
      const theta = (s / ringSteps) * Math.PI * 2;
      const [x, z] = superellipsePoint(theta, hw, hw, power);
      pts.push(new THREE.Vector3(x, y, z));
    }
    pushStripBeam(pts, t > 0.92 ? 0.34 : 0.18);
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Generates an authentic Rem Koolhaas / Arup irregular stress-mapped diamond diagrid
 * glass facade texture + crisp illuminated architectural diagrid night map for CCTV HQ.
 */
function createCCTVFacadeTextures(): {
  map: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const w = 512;
  const h = 512;

  const cMap = document.createElement('canvas');
  cMap.width = w;
  cMap.height = h;
  const ctx = cMap.getContext('2d')!;

  const cEmis = document.createElement('canvas');
  cEmis.width = w;
  cEmis.height = h;
  const eCtx = cEmis.getContext('2d')!;

  const cRough = document.createElement('canvas');
  cRough.width = w;
  cRough.height = h;
  const rCtx = cRough.getContext('2d')!;

  // Sunlit silver-cerulean reflective architectural glass
  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, '#6a89a8');
  grad.addColorStop(0.5, '#4b6885');
  grad.addColorStop(1, '#5c7c9c');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  eCtx.fillStyle = '#07111d';
  eCtx.fillRect(0, 0, w, h);

  rCtx.fillStyle = '#383838';
  rCtx.fillRect(0, 0, w, h);

  // Subtle floor slab divisions + refined architectural office lighting (~38% lit)
  const floors = 24;
  const bays = 16;
  const fh = h / floors;
  const bw = w / bays;
  let seed = 314159;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let f = 0; f < floors; f++) {
    const fy = f * fh;
    ctx.fillStyle = 'rgba(26, 38, 52, 0.5)';
    ctx.fillRect(0, fy, w, 2.5);
    const floorLitProb = 0.22 + rand() * 0.28;
    for (let b = 0; b < bays; b++) {
      if (rand() < floorLitProb) {
        const bx = b * bw;
        const pick = rand();
        eCtx.fillStyle = pick < 0.55 ? '#ffcf7d' : pick < 0.85 ? '#9cd4ff' : '#ffb84d';
        eCtx.globalAlpha = 0.35 + rand() * 0.38;
        eCtx.fillRect(bx + 2, fy + 4, bw - 4, fh - 6);
        eCtx.globalAlpha = 1.0;
      }
    }
  }

  // Iconic irregular structural diamond steel diagrid — accented with subtle champagne-ice LED wash at night!
  ctx.strokeStyle = '#1e2c3d';
  rCtx.strokeStyle = '#888888';

  const drawDiagLine = (x1: number, y1: number, x2: number, y2: number, lw: number, glowCol: string) => {
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    rCtx.lineWidth = lw + 1;
    rCtx.beginPath();
    rCtx.moveTo(x1, y1);
    rCtx.lineTo(x2, y2);
    rCtx.stroke();

    // Subtle crisp architectural uplight tracing CCTV's famous irregular stress-mapped steel diamonds!
    eCtx.strokeStyle = glowCol;
    eCtx.lineWidth = lw * 0.72;
    eCtx.beginPath();
    eCtx.moveTo(x1, y1);
    eCtx.lineTo(x2, y2);
    eCtx.stroke();
  };

  const step = 64;
  for (let i = -h; i <= w + h; i += step) {
    drawDiagLine(i, 0, i + h, h, 4.4, 'rgba(130, 205, 255, 0.72)');
    drawDiagLine(i, h, i + h, 0, 4.4, 'rgba(130, 205, 255, 0.72)');
  }
  // High-stress dense diamond zones highlighted in warm champagne-gold!
  for (let gx = 0; gx < 8; gx++) {
    for (let gy = 0; gy < 8; gy++) {
      const stressZone =
        (gx <= 2 && gy <= 3) || (gx >= 5 && gy >= 4) || ((gx + gy) % 3 === 0);
      if (stressZone) {
        const x0 = gx * step;
        const y0 = gy * step;
        const goldCol = 'rgba(255, 198, 102, 0.78)';
        drawDiagLine(x0 + step * 0.5, y0, x0 + step, y0 + step * 0.5, 3.0, goldCol);
        drawDiagLine(x0, y0 + step * 0.5, x0 + step * 0.5, y0 + step, 3.0, goldCol);
        drawDiagLine(x0 + step * 0.5, y0, x0, y0 + step * 0.5, 3.0, goldCol);
        drawDiagLine(x0 + step, y0 + step * 0.5, x0 + step * 0.5, y0 + step, 3.0, goldCol);
      }
    }
  }
  for (let y = 0; y <= h; y += step) {
    drawDiagLine(0, y, w, y, 3.4, 'rgba(145, 212, 255, 0.55)');
  }

  const map = new THREE.CanvasTexture(cMap);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  const emissiveMap = new THREE.CanvasTexture(cEmis);
  emissiveMap.wrapS = emissiveMap.wrapT = THREE.RepeatWrapping;
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.anisotropy = 8;

  const roughnessMap = new THREE.CanvasTexture(cRough);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.anisotropy = 8;

  return { map, emissiveMap, roughnessMap };
}

/**
 * Builds an arbitrary sheared 8-corner hexahedron BufferGeometry with exact box UVs
 * so leaning towers and cantilevered bridges join seamlessly at exact coordinates.
 */
function createShearedBoxGeometry(
  b0: [number, number, number],
  b1: [number, number, number],
  b2: [number, number, number],
  b3: [number, number, number],
  t0: [number, number, number],
  t1: [number, number, number],
  t2: [number, number, number],
  t3: [number, number, number],
  uScale = 1,
  vScale = 1
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const pushQuad = (
    p0: [number, number, number],
    p1: [number, number, number],
    p2: [number, number, number],
    p3: [number, number, number],
    us: number,
    vs: number
  ) => {
    const base = positions.length / 3;
    positions.push(...p0, ...p1, ...p2, ...p3);
    uvs.push(0, 0, us, 0, us, vs, 0, vs);
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };

  pushQuad(b0, b1, t1, t0, uScale, vScale);
  pushQuad(b1, b2, t2, t1, uScale, vScale);
  pushQuad(b2, b3, t3, t2, uScale, vScale);
  pushQuad(b3, b0, t0, t3, uScale, vScale);
  pushQuad(t0, t1, t2, t3, uScale, uScale);
  pushQuad(b3, b2, b1, b0, uScale, uScale);

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

/** Adds thin glowing 3D edge outline tubes along two endpoints (for CCTV silhouette definition) */
function addEdgeBar(
  parent: THREE.Object3D,
  a: [number, number, number],
  b: [number, number, number],
  radius: number,
  mat: THREE.Material
): void {
  const va = new THREE.Vector3(a[0], a[1], a[2]);
  const vb = new THREE.Vector3(b[0], b[1], b[2]);
  const dir = new THREE.Vector3().subVectors(vb, va);
  const len = dir.length();
  const bar = new THREE.Mesh(new THREE.BoxGeometry(radius * 2, len, radius * 2), mat);
  bar.position.copy(va).addScaledVector(dir, 0.5);
  bar.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  parent.add(bar);
}

export function buildGuomaoCBD(): ModernSubmoduleHandle {
  const group = new THREE.Group();
  group.name = 'GuomaoCBD';

  const nightMaterials: Array<{ mat: THREE.MeshStandardMaterial; maxIntensity: number; baseIntensity?: number }> = [];
  const beacons: Array<{ mat: THREE.MeshStandardMaterial; phase: number }> = [];
  const ribbonMaterials: Array<{ mat: THREE.MeshStandardMaterial; baseColor: THREE.Color; altColor: THREE.Color; speed: number; phase: number; maxEmissive: number }> = [];
  const apronMaterials: THREE.MeshStandardMaterial[] = [];

  const skyTex0 = createSkyscraperTextures(0);
  const skyTex1 = createSkyscraperTextures(1);
  const skyTex2 = createSkyscraperTextures(2);
  const skyTex3 = createSkyscraperTextures(3);
  const plazaTex = createPlazaStoneTexture();

  const makeSkyscraperMat = (
    tex: ReturnType<typeof createSkyscraperTextures>,
    tint: number,
    metalness: number,
    roughness: number,
    maxEmissive = 0.84
  ): THREE.MeshStandardMaterial => {
    const mat = new THREE.MeshStandardMaterial({
      color: tint,
      map: tex.map,
      roughnessMap: tex.roughnessMap,
      bumpMap: tex.bumpMap,
      bumpScale: 0.22,
      emissive: new THREE.Color(0xfff4e0),
      emissiveMap: tex.emissiveMap,
      emissiveIntensity: 0.02,
      metalness,
      roughness,
    });
    nightMaterials.push({ mat, maxIntensity: maxEmissive, baseIntensity: 0.02 });
    return mat;
  };

  // Balanced sunlit daytime albedos (moderate metalness so no envMap blackouts!) & crisp non-blown night emissives!
  const matGlassCerulean = makeSkyscraperMat(skyTex0, 0xe4f1ff, 0.34, 0.28, 0.86);
  const matGlassChampagne = makeSkyscraperMat(skyTex1, 0xfff3de, 0.34, 0.30, 0.82);
  const matGlassObsidian = makeSkyscraperMat(skyTex2, 0xd4e8fc, 0.38, 0.26, 0.84);
  const matGlassGranite = makeSkyscraperMat(skyTex3, 0xeeece8, 0.24, 0.38, 0.78);

  const matSilverMetal = new THREE.MeshStandardMaterial({
    color: 0xbac8d8,
    emissive: 0x1b2b40,
    emissiveIntensity: 0.02,
    metalness: 0.42,
    roughness: 0.32,
  });
  nightMaterials.push({ mat: matSilverMetal, maxIntensity: 0.28, baseIntensity: 0.02 });

  const matChampagneMetal = new THREE.MeshStandardMaterial({
    color: 0xd4be96,
    emissive: 0x382812,
    emissiveIntensity: 0.02,
    metalness: 0.38,
    roughness: 0.34,
  });
  nightMaterials.push({ mat: matChampagneMetal, maxIntensity: 0.24, baseIntensity: 0.02 });

  const matRoofSnowable = new THREE.MeshStandardMaterial({
    color: 0x4b535e,
    roughness: 0.82,
    metalness: 0.14,
  });

  const matPlaza = new THREE.MeshStandardMaterial({
    color: 0xc9c2b8,
    map: plazaTex.map,
    bumpMap: plazaTex.bumpMap,
    bumpScale: 0.14,
    roughness: 0.84,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  apronMaterials.push(matPlaza);

  const sharedBeaconMats = [0.0, 1.5].map((phase) => {
    const mat = new THREE.MeshStandardMaterial({
      color: 0xff2222,
      emissive: 0xff1c1c,
      emissiveIntensity: 0.2,
      roughness: 0.25,
    });
    beacons.push({ mat, phase });
    return mat;
  });

  const addBeacon = (parent: THREE.Object3D, x: number, y: number, z: number, phase: number) => {
    const bMat = sharedBeaconMats[Math.round(phase) % sharedBeaconMats.length];
    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.2, 4.2, 6), matSilverMetal);
    spire.position.set(x, y + 2.1, z);
    parent.add(spire);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.45, 8, 8), bMat);
    bulb.position.set(x, y + 4.4, z);
    parent.add(bulb);
  };

  const makeAnimatedRibbonMat = (colorA: number, colorB: number, speed: number, phase: number, maxEmissive = 1.05) => {
    const mat = new THREE.MeshStandardMaterial({
      color: colorA,
      emissive: colorA,
      emissiveIntensity: 0.04,
      roughness: 0.24,
      metalness: 0.28,
    });
    ribbonMaterials.push({
      mat,
      baseColor: new THREE.Color(colorA),
      altColor: new THREE.Color(colorB),
      speed,
      phase,
      maxEmissive,
    });
    return mat;
  };

  // =========================================================================
  // 1. 中国尊 (CITIC TOWER / CHINA ZUN) — (580, 0, 38), Height 162m
  // =========================================================================
  const zunGroup = new THREE.Group();
  const zunX = 580;
  const zunZ = 38;
  const zunY = getTerrainHeight(zunX, zunZ);
  zunGroup.position.set(zunX, zunY, zunZ);
  const zunHeight = 162;

  const zunPlinth = new THREE.Mesh(
    scaleGeometryUVs(new THREE.BoxGeometry(31, 3.0, 31), 2, 2),
    matPlaza
  );
  zunPlinth.position.y = 0.8;
  zunPlinth.receiveShadow = true;
  zunGroup.add(zunPlinth);

  // Main lofted Zun vessel glass tower (crisp cerulean-silver glass with controlled night windows)
  const zunBodyGeom = createChinaZunGeometry(zunHeight * 0.96, 0, 0, 1, 44, 56);
  const zunGlassMat = makeSkyscraperMat(skyTex0, 0xdff0ff, 0.38, 0.24, 0.96);
  const zunBody = new THREE.Mesh(zunBodyGeom, zunGlassMat);
  zunBody.castShadow = true;
  zunBody.receiveShadow = true;
  zunGroup.add(zunBody);

  // Structural 3D Diagrid Steel Exoskeleton (gleaming brushed silver-steel)
  const zunDiagrid = new THREE.Mesh(createChinaZunDiagridGeometry(zunHeight), matSilverMetal);
  zunDiagrid.castShadow = true;
  zunGroup.add(zunDiagrid);

  // Refined Glowing Crystal Crown ("尊顶" warm amber-gold jewel lantern, never white blowout!)
  const crownInnerGeom = createChinaZunGeometry(zunHeight, -1.6, 0.915, 0.995, 8, 44);
  const crownGlowMat = new THREE.MeshStandardMaterial({
    color: 0xffd27d,
    emissive: 0xff9f2e,
    emissiveIntensity: 0.08,
    roughness: 0.22,
    metalness: 0.25,
  });
  nightMaterials.push({ mat: crownGlowMat, maxIntensity: 1.18, baseIntensity: 0.05 });
  zunGroup.add(new THREE.Mesh(crownInnerGeom, crownGlowMat));

  // Outer crystal crown facade shell
  const crownOuterGeom = createChinaZunGeometry(zunHeight, 0.15, 0.92, 1.008, 8, 56);
  const crownOuterMat = new THREE.MeshStandardMaterial({
    color: 0xd0ecff,
    emissive: 0x3ea8f5,
    emissiveIntensity: 0.04,
    metalness: 0.42,
    roughness: 0.16,
    transparent: true,
    opacity: 0.62,
  });
  nightMaterials.push({ mat: crownOuterMat, maxIntensity: 0.65, baseIntensity: 0.03 });
  zunGroup.add(new THREE.Mesh(crownOuterGeom, crownOuterMat));

  // Dark snowable recessed roof cap inside crown
  const zunTopCap = new THREE.Mesh(new THREE.BoxGeometry(20, 1.2, 20), matRoofSnowable);
  zunTopCap.position.y = zunHeight * 0.945;
  zunGroup.add(zunTopCap);

  // Slim golden perimeter halo rim right along the flaring top lip
  const crownHaloGeom = createChinaZunGeometry(zunHeight, 0.34, 0.988, 1.005, 2, 56);
  const crownHaloMat = makeAnimatedRibbonMat(0xffbe42, 0x3ec8ff, 0.42, 0.0, 1.18);
  zunGroup.add(new THREE.Mesh(crownHaloGeom, crownHaloMat));

  // Refined Animated Vertical LED Night Light Show Shader wrapping China Zun
  const zunLightShowUniforms = {
    uTime: { value: 0 },
    uNightFactor: { value: 0 },
    uHeight: { value: zunHeight },
  };
  const zunLightShowMat = new THREE.ShaderMaterial({
    uniforms: zunLightShowUniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
    vertexShader: /* glsl */ `
      varying vec3 vLocalPos;
      void main() {
        vLocalPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uNightFactor;
      uniform float uHeight;
      varying vec3 vLocalPos;

      void main() {
        if (uNightFactor < 0.03) discard;
        float hNorm = clamp(vLocalPos.y / uHeight, 0.0, 1.0);
        float angle = atan(vLocalPos.z, vLocalPos.x);

        // Crisp architectural vertical LED pixel columns (never washes out the diagrid!)
        float colPattern = pow(max(0.0, sin(angle * 28.0)), 8.0);
        float wave1 = 0.5 + 0.5 * sin(hNorm * 14.0 - uTime * 1.35 + sin(angle * 4.0) * 0.5);
        float wave2 = 0.5 + 0.5 * sin(hNorm * 24.0 - uTime * 2.1 + angle * 2.0);
        float shimmer = smoothstep(0.58, 1.0, wave1) * 0.55 + smoothstep(0.76, 1.0, wave2) * 0.45;

        // 4 subtle sculpted corner accent spines
        float cornerGlow = pow(abs(sin(angle * 2.0)), 10.0) * (0.35 + 0.45 * wave1);
        float crownBoost = smoothstep(0.84, 0.99, hNorm) * 0.58;

        vec3 colGold = vec3(1.0, 0.68, 0.18);
        vec3 colCyan = vec3(0.14, 0.72, 1.0);
        vec3 colCrimson = vec3(0.95, 0.24, 0.16);

        float cycle = 0.5 + 0.5 * sin(uTime * 0.3 - hNorm * 2.4);
        vec3 baseCol = mix(colGold, colCyan, cycle);
        baseCol = mix(baseCol, colCrimson, 0.2 * smoothstep(0.6, 1.0, sin(uTime * 0.2 + hNorm * 4.0)));

        float alpha = (colPattern * shimmer * 0.6 + cornerGlow * 0.45 + crownBoost) * uNightFactor;
        gl_FragColor = vec4(baseCol * 0.92, clamp(alpha * 0.58, 0.0, 0.68));
      }
    `,
  });
  const zunLightShell = new THREE.Mesh(
    createChinaZunGeometry(zunHeight * 0.99, 0.36, 0.04, 1.0, 32, 48),
    zunLightShowMat
  );
  zunGroup.add(zunLightShell);

  addBeacon(zunGroup, 8.5, zunHeight, 8.5, 0.0);
  addBeacon(zunGroup, -8.5, zunHeight, -8.5, 0.0);

  group.add(zunGroup);

  // =========================================================================
  // 2. CCTV 总部大楼 (CCTV HQ — TRUE 3D FOLDED CANTILEVERED LOOP)
  //    Centered at (580, 0, -78), highlighted with unmistakable architectural edge & diagrid glow!
  // =========================================================================
  const cctvGroup = new THREE.Group();
  const cctvX = 580;
  const cctvZ = -78;
  const cctvY = getTerrainHeight(cctvX, cctvZ);
  cctvGroup.position.set(cctvX, cctvY, cctvZ);

  const cctvTex = createCCTVFacadeTextures();
  const cctvMat = new THREE.MeshStandardMaterial({
    color: 0xdde8f4,
    map: cctvTex.map,
    emissive: new THREE.Color(0xffffff),
    emissiveMap: cctvTex.emissiveMap,
    emissiveIntensity: 0.03,
    roughnessMap: cctvTex.roughnessMap,
    metalness: 0.36,
    roughness: 0.28,
  });
  nightMaterials.push({ mat: cctvMat, maxIntensity: 1.25, baseIntensity: 0.03 });

  const cctvPlinth = new THREE.Mesh(new THREE.BoxGeometry(44, 1.4, 44), matPlaza);
  cctvPlinth.position.y = 0.2;
  cctvPlinth.receiveShadow = true;
  cctvGroup.add(cctvPlinth);

  // Continuous L-shaped Base Podium (SE corner)
  const podiumS = new THREE.Mesh(scaleGeometryUVs(new THREE.BoxGeometry(31, 10, 11), 2.5, 0.8), cctvMat);
  podiumS.position.set(1.5, 5, 11.5);
  podiumS.castShadow = true;
  podiumS.receiveShadow = true;
  cctvGroup.add(podiumS);

  const podiumE = new THREE.Mesh(scaleGeometryUVs(new THREE.BoxGeometry(11, 10, 29), 2.2, 0.8), cctvMat);
  podiumE.position.set(11.5, 5, 0.5);
  podiumE.castShadow = true;
  podiumE.receiveShadow = true;
  cctvGroup.add(podiumE);

  // Tower 1 (SW Leg — 94m, leaning 6° NE)
  const tower1CleanGeom = createShearedBoxGeometry(
    [-17, 0, 17], [-5, 0, 17], [-5, 0, 5], [-17, 0, 5],
    [-11, 94, 11], [1, 94, 11], [1, 94, -1], [-11, 94, -1],
    1.5, 4.6
  );
  const tower1Clean = new THREE.Mesh(tower1CleanGeom, cctvMat);
  tower1Clean.castShadow = true;
  tower1Clean.receiveShadow = true;
  cctvGroup.add(tower1Clean);

  // Tower 2 (NE Leg — 84m, leaning 6° SW)
  const tower2Geom = createShearedBoxGeometry(
    [7, 0, -5], [17, 0, -5], [17, 0, -16], [7, 0, -16],
    [1, 84, 1], [11, 84, 1], [11, 84, -10], [1, 84, -10],
    1.4, 4.2
  );
  const tower2 = new THREE.Mesh(tower2Geom, cctvMat);
  tower2.castShadow = true;
  tower2.receiveShadow = true;
  cctvGroup.add(tower2);

  // Iconic 90° L-Shaped Cantilevered Skybridge Overhang (y = 66..84) jutting boldly toward NW!
  const overhangArmA = new THREE.Mesh(scaleGeometryUVs(new THREE.BoxGeometry(12, 18, 22), 1.4, 1.1), cctvMat);
  overhangArmA.position.set(-5, 75, -9);
  overhangArmA.castShadow = true;
  overhangArmA.receiveShadow = true;
  cctvGroup.add(overhangArmA);

  const overhangArmB = new THREE.Mesh(scaleGeometryUVs(new THREE.BoxGeometry(27, 16, 12), 2.2, 1.0), cctvMat);
  overhangArmB.position.set(-3.5, 74, -14);
  overhangArmB.castShadow = true;
  overhangArmB.receiveShadow = true;
  cctvGroup.add(overhangArmB);

  // Crisp glowing architectural edge frames outlining CCTV's iconic 3D leaning loop & NW overhang!
  const cctvEdgeGold = makeAnimatedRibbonMat(0xffc04d, 0x52ccff, 0.32, 0.4, 1.32);
  // Leaning Tower 1 outer spine edges
  addEdgeBar(cctvGroup, [-17.1, 0, 17.1], [-11.1, 94.1, 11.1], 0.34, cctvEdgeGold);
  addEdgeBar(cctvGroup, [-5.0, 0, 17.1], [1.0, 94.1, 11.1], 0.30, cctvEdgeGold);
  addEdgeBar(cctvGroup, [-17.1, 0, 5.0], [-11.1, 94.1, -1.0], 0.30, cctvEdgeGold);
  // Leaning Tower 2 outer spine edges
  addEdgeBar(cctvGroup, [17.1, 0, -16.1], [11.1, 84.1, -10.1], 0.34, cctvEdgeGold);
  addEdgeBar(cctvGroup, [17.1, 0, -5.0], [11.1, 84.1, 1.0], 0.30, cctvEdgeGold);
  // Cantilevered L-Overhang bottom & top contour edges (makes the hanging skybridge unmistakable at night!)
  addEdgeBar(cctvGroup, [-11.1, 66.0, -1.0], [-11.1, 66.0, -20.1], 0.38, cctvEdgeGold);
  addEdgeBar(cctvGroup, [-17.1, 66.0, -20.1], [10.2, 66.0, -20.1], 0.38, cctvEdgeGold);
  addEdgeBar(cctvGroup, [-17.1, 82.2, -20.1], [10.2, 82.2, -20.1], 0.34, cctvEdgeGold);
  addEdgeBar(cctvGroup, [-11.1, 84.1, -1.0], [-11.1, 84.1, -20.1], 0.34, cctvEdgeGold);

  // Hollow rooftop perimeter frames (dark roof caps inside!)
  const cctvRoof1 = new THREE.Mesh(new THREE.BoxGeometry(11.6, 0.6, 11.6), matRoofSnowable);
  cctvRoof1.position.set(-5, 94.1, 5);
  cctvGroup.add(cctvRoof1);
  const cctvTopRimGrp = new THREE.Group();
  cctvTopRimGrp.position.set(-5, 94.4, 5);
  addHollowCrownFrame(cctvTopRimGrp, 12.2, 12.2, 0, 0.55, 0.45, cctvEdgeGold);
  cctvGroup.add(cctvTopRimGrp);

  // Warm cantilevered soffit oculus lighting under the NW overhang
  const overhangUnderGlowMat = new THREE.MeshStandardMaterial({
    color: 0xffdf99,
    emissive: 0xffb84d,
    emissiveIntensity: 0.06,
    roughness: 0.25,
  });
  nightMaterials.push({ mat: overhangUnderGlowMat, maxIntensity: 1.2, baseIntensity: 0.04 });
  const overhangUnderGlow = new THREE.Mesh(new THREE.BoxGeometry(12, 0.4, 10), overhangUnderGlowMat);
  overhangUnderGlow.position.set(-9, 65.8, -14);
  cctvGroup.add(overhangUnderGlow);

  addBeacon(cctvGroup, -5, 94.5, 5, 1.1);
  addBeacon(cctvGroup, 6, 84.5, -4.5, 2.3);

  // TVCC (CCTV North Annex)
  const tvccGroup = new THREE.Group();
  tvccGroup.position.set(16, 0, -24);
  const tvccMat = makeSkyscraperMat(skyTex2, 0xa8bed4, 0.42, 0.28, 0.72);
  const tvccBase = new THREE.Mesh(scaleGeometryUVs(new THREE.BoxGeometry(13, 16, 16), 1.4, 1.2), tvccMat);
  tvccBase.position.set(0, 8, 0);
  tvccGroup.add(tvccBase);
  const tvccShaftGeom = createShearedBoxGeometry(
    [-5.5, 16, 6], [5.5, 16, 6], [5.5, 16, -6], [-5.5, 16, -6],
    [-4.2, 54, 3.5], [4.2, 54, 3.5], [4.2, 54, -4.5], [-4.2, 54, -4.5],
    1.2, 2.5
  );
  const tvccShaft = new THREE.Mesh(tvccShaftGeom, tvccMat);
  tvccShaft.castShadow = true;
  tvccGroup.add(tvccShaft);
  cctvGroup.add(tvccGroup);

  group.add(cctvGroup);

  // =========================================================================
  // 3. 国贸三期 A座 & B座 (CHINA WORLD TOWER A & B — Fluted Tapered Spires)
  // =========================================================================
  const cwCrownBandMat = makeAnimatedRibbonMat(0x52c4ff, 0xffd178, 0.42, 0.5, 1.08);
  const cwLanternMat = new THREE.MeshStandardMaterial({
    color: 0xdceeff,
    emissive: 0x52b6ff,
    emissiveIntensity: 0.04,
    roughness: 0.22,
    metalness: 0.35,
  });
  nightMaterials.push({ mat: cwLanternMat, maxIntensity: 0.88, baseIntensity: 0.03 });

  const buildFlutedChinaWorldTower = (
    x: number,
    z: number,
    baseW: number,
    topW: number,
    height: number,
    beaconPhase: number
  ) => {
    const tGroup = new THREE.Group();
    const gy = getTerrainHeight(x, z);
    tGroup.position.set(x, gy, z);

    const tiers = [
      { y0: 0, y1: height * 0.45, w0: baseW, w1: baseW * 0.92 },
      { y0: height * 0.45, y1: height * 0.82, w0: baseW * 0.91, w1: topW * 1.06 },
      { y0: height * 0.82, y1: height * 0.96, w0: topW * 1.04, w1: topW },
    ];
    for (const tier of tiers) {
      const h = tier.y1 - tier.y0;
      const hw0 = tier.w0 * 0.5;
      const hw1 = tier.w1 * 0.5;
      const geom = createShearedBoxGeometry(
        [-hw0, tier.y0, hw0], [hw0, tier.y0, hw0], [hw0, tier.y0, -hw0], [-hw0, tier.y0, -hw0],
        [-hw1, tier.y1, hw1], [hw1, tier.y1, hw1], [hw1, tier.y1, -hw1], [-hw1, tier.y1, -hw1],
        1.8, h / 18
      );
      const mesh = new THREE.Mesh(geom, matGlassCerulean);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      tGroup.add(mesh);
    }

    // Fluted silver-aluminum vertical fins merged per tower
    const finPositions: number[] = [];
    const finIndices: number[] = [];
    let vc = 0;
    const addFin = (x0: number, z0: number, x1: number, z1: number, nx: number, nz: number) => {
      const fThick = 0.26;
      const fDepth = 0.62;
      const tx = -nz * fThick;
      const tz = nx * fThick;
      const h = height * 0.96;
      const verts = [
        [x0 - tx, 2, z0 - tz], [x0 + tx, 2, z0 + tz],
        [x0 + tx + nx * fDepth, 2, z0 + tz + nz * fDepth], [x0 - tx + nx * fDepth, 2, z0 - tz + nz * fDepth],
        [x1 - tx, h, z1 - tz], [x1 + tx, h, z1 + tz],
        [x1 + tx + nx * fDepth, h, z1 + tz + nz * fDepth], [x1 - tx + nx * fDepth, h, z1 - tz + nz * fDepth],
      ];
      for (const v of verts) finPositions.push(v[0], v[1], v[2]);
      const f = [[2, 3, 7, 6], [0, 3, 7, 4], [1, 2, 6, 5]];
      for (const q of f) {
        finIndices.push(vc + q[0], vc + q[1], vc + q[2], vc + q[0], vc + q[2], vc + q[3]);
      }
      vc += 8;
    };

    const finsPerSide = 7;
    for (let i = 1; i < finsPerSide; i++) {
      const frac = i / finsPerSide - 0.5;
      const bw = baseW * 0.94;
      const tw = topW * 0.98;
      addFin(frac * bw, baseW * 0.5, frac * tw, topW * 0.5, 0, 1);
      addFin(frac * bw, -baseW * 0.5, frac * tw, -topW * 0.5, 0, -1);
      addFin(baseW * 0.5, frac * bw, topW * 0.5, frac * tw, 1, 0);
      addFin(-baseW * 0.5, frac * bw, -topW * 0.5, frac * tw, -1, 0);
    }
    const finGeom = new THREE.BufferGeometry();
    finGeom.setAttribute('position', new THREE.Float32BufferAttribute(finPositions, 3));
    finGeom.setIndex(finIndices);
    finGeom.computeVertexNormals();
    tGroup.add(new THREE.Mesh(finGeom, matSilverMetal));

    // HOLLOW perimeter glowing crown bands (never a blinding white roof slab!)
    for (const frac of [0.82, 0.93, 0.985]) {
      const cw = (baseW * (1 - frac) + topW * frac) * 1.03;
      addHollowCrownFrame(tGroup, cw, cw, height * frac, 0.65, 0.48, cwCrownBandMat);
    }

    // Recessed warm-amber sky-lantern crown + dark snowable roof deck
    const lantern = new THREE.Mesh(new THREE.BoxGeometry(topW * 0.88, height * 0.05, topW * 0.88), cwLanternMat);
    lantern.position.y = height * 0.98;
    tGroup.add(lantern);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(topW * 0.94, 0.9, topW * 0.94), matRoofSnowable);
    roof.position.y = height * 1.008;
    tGroup.add(roof);

    addBeacon(tGroup, 0, height * 1.015, 0, beaconPhase);
    group.add(tGroup);
  };

  buildFlutedChinaWorldTower(498, -38, 20, 15.5, 118, 0.4);
  buildFlutedChinaWorldTower(470, -34, 17, 13.5, 98, 1.8);

  const cwMall = new THREE.Mesh(
    scaleGeometryUVs(new THREE.BoxGeometry(40, 11, 20), 3.0, 0.8),
    matGlassCerulean
  );
  cwMall.position.set(484, 5.5, -36);
  cwMall.castShadow = true;
  cwMall.receiveShadow = true;
  group.add(cwMall);

  // =========================================================================
  // 4. 北京银泰中心 (BEIJING YINTAI CENTRE — 3 Towers + Refined Glowing Chinese Lantern Crown!)
  // =========================================================================
  const yintaiGroup = new THREE.Group();
  yintaiGroup.position.set(498, getTerrainHeight(498, 44), 44);

  const yintaiPodium = new THREE.Mesh(
    scaleGeometryUVs(new THREE.BoxGeometry(58, 9, 20), 4.0, 0.7),
    matGlassChampagne
  );
  yintaiPodium.position.set(-2, 4.5, 2);
  yintaiPodium.receiveShadow = true;
  yintaiGroup.add(yintaiPodium);

  const yCenterH = 84;
  const yCenter = new THREE.Mesh(
    scaleGeometryUVs(new THREE.BoxGeometry(15.5, yCenterH, 15.5), 1.6, 4.8),
    matGlassChampagne
  );
  yCenter.position.set(0, yCenterH * 0.5, 0);
  yCenter.castShadow = true;
  yCenter.receiveShadow = true;
  yintaiGroup.add(yCenter);

  // Refined Warm Amber Chinese Lantern Top Crown (carved by dark metallic eaves so it never blows out!)
  const lanternGlowMat = new THREE.MeshStandardMaterial({
    color: 0xffd27a,
    emissive: 0xff8f24,
    emissiveIntensity: 0.08,
    roughness: 0.25,
  });
  nightMaterials.push({ mat: lanternGlowMat, maxIntensity: 1.08, baseIntensity: 0.05 });

  const lanternCore = new THREE.Mesh(new THREE.BoxGeometry(12.8, 10.2, 12.8), lanternGlowMat);
  lanternCore.position.set(0, yCenterH + 5.1, 0);
  yintaiGroup.add(lanternCore);

  // Stepped dark-bronze Chinese lantern roof eaves + dark roof cap on top
  for (let t = 0; t < 4; t++) {
    const s = 15.8 - t * 0.9;
    const eave = new THREE.Mesh(new THREE.BoxGeometry(s, 0.85, s), matChampagneMetal);
    eave.position.set(0, yCenterH + 0.8 + t * 3.25, 0);
    yintaiGroup.add(eave);
  }
  const yRoofCap = new THREE.Mesh(new THREE.BoxGeometry(13.0, 0.7, 13.0), matRoofSnowable);
  yRoofCap.position.set(0, yCenterH + 10.9, 0);
  yintaiGroup.add(yRoofCap);
  addBeacon(yintaiGroup, 0, yCenterH + 11.3, 0, 2.5);

  const yFlankRimMat = makeAnimatedRibbonMat(0xffbe52, 0xffe29a, 0.36, 0.8, 0.92);
  for (const dx of [-24, 20]) {
    const h = 72;
    const flank = new THREE.Mesh(
      scaleGeometryUVs(new THREE.BoxGeometry(12.5, h, 12.5), 1.3, 4.0),
      matGlassChampagne
    );
    flank.position.set(dx, h * 0.5, 4);
    flank.castShadow = true;
    flank.receiveShadow = true;
    yintaiGroup.add(flank);

    const fRoof = new THREE.Mesh(new THREE.BoxGeometry(12.4, 0.6, 12.4), matRoofSnowable);
    fRoof.position.set(dx, h + 0.2, 4);
    yintaiGroup.add(fRoof);

    const rimHost = new THREE.Group();
    rimHost.position.set(dx, h + 0.25, 4);
    addHollowCrownFrame(rimHost, 12.9, 12.9, 0, 0.7, 0.45, yFlankRimMat);
    yintaiGroup.add(rimHost);
  }

  group.add(yintaiGroup);

  // =========================================================================
  // 5. 京广中心 (JING GUANG CENTRE) — Curved Fan Blue Mirror Tower at (506, 0, -68)
  // =========================================================================
  const jgGroup = new THREE.Group();
  jgGroup.position.set(506, getTerrainHeight(506, -68), -68);
  const jgCore = new THREE.Mesh(
    scaleGeometryUVs(new THREE.CylinderGeometry(8.5, 10.5, 84, 24), 2.5, 4.6),
    matGlassCerulean
  );
  jgCore.scale.set(1.25, 1, 0.72);
  jgCore.position.y = 42;
  jgCore.castShadow = true;
  jgCore.receiveShadow = true;
  jgGroup.add(jgCore);

  const jgStep = new THREE.Mesh(scaleGeometryUVs(new THREE.BoxGeometry(18, 22, 12), 1.6, 1.4), matGlassObsidian);
  jgStep.position.set(0, 11, 2);
  jgGroup.add(jgStep);

  // Hollow torus rim instead of solid glowing cylinder top!
  const jgRibbon = new THREE.Mesh(
    new THREE.TorusGeometry(8.7, 0.35, 8, 28),
    makeAnimatedRibbonMat(0x2fb8ff, 0x80e8ff, 0.55, 1.5, 0.98)
  );
  jgRibbon.rotation.x = Math.PI / 2;
  jgRibbon.scale.set(1.25, 0.72, 1);
  jgRibbon.position.y = 83.6;
  jgGroup.add(jgRibbon);

  const jgRoof = new THREE.Mesh(new THREE.CylinderGeometry(8.3, 8.3, 0.6, 20), matRoofSnowable);
  jgRoof.scale.set(1.25, 1, 0.72);
  jgRoof.position.y = 84.1;
  jgGroup.add(jgRoof);

  addBeacon(jgGroup, 0, 84.5, 0, 3.1);
  group.add(jgGroup);

  // =========================================================================
  // 6. SK大厦, 正大中心 (Twin Towers), 华贸中心, 嘉里中心, 财富中心 & Supporting CBD Skyline
  //    ALL use HOLLOW crown perimeter frames + dark roofs + restrained night emissives!
  // =========================================================================
  interface CbdTowerSpec {
    x: number;
    z: number;
    w: number;
    d: number;
    h: number;
    mat: THREE.MeshStandardMaterial;
    style: 'chamfer' | 'stepped' | 'slant' | 'curved';
    accentA: number;
    accentB: number;
    beacon?: boolean;
  }

  const cbdSpecs: CbdTowerSpec[] = [
    { x: 442, z: 34, w: 15, d: 15, h: 78, mat: matGlassChampagne, style: 'slant', accentA: 0xffba52, accentB: 0xffe09c, beacon: true },
    { x: 596, z: 66, w: 14, d: 14, h: 88, mat: matGlassCerulean, style: 'chamfer', accentA: 0x3ebfff, accentB: 0xffc658, beacon: true },
    { x: 572, z: 76, w: 14, d: 14, h: 88, mat: matGlassCerulean, style: 'chamfer', accentA: 0x3ebfff, accentB: 0xffc658 },
    { x: 590, z: -38, w: 15, d: 14, h: 96, mat: matGlassObsidian, style: 'stepped', accentA: 0x42d6ff, accentB: 0x90ebff, beacon: true },
    { x: 568, z: -42, w: 13, d: 13, h: 82, mat: matGlassGranite, style: 'chamfer', accentA: 0xffc862, accentB: 0x70d0ff },
    { x: 454, z: -28, w: 13, d: 12, h: 74, mat: matGlassGranite, style: 'stepped', accentA: 0x7ac8ff, accentB: 0xd8f0ff },
    { x: 436, z: -26, w: 12, d: 12, h: 66, mat: matGlassCerulean, style: 'curved', accentA: 0x4eb8ff, accentB: 0xbce8ff },
    { x: 512, z: 86, w: 16, d: 14, h: 86, mat: matGlassObsidian, style: 'slant', accentA: 0x32ccff, accentB: 0xffb042, beacon: true },
    { x: 460, z: 82, w: 14, d: 13, h: 68, mat: matGlassGranite, style: 'stepped', accentA: 0xffc466, accentB: 0xffe6b0 },
    { x: 430, z: 68, w: 13, d: 13, h: 62, mat: matGlassChampagne, style: 'chamfer', accentA: 0xffb04c, accentB: 0xffdc9a },
    { x: 478, z: -72, w: 14, d: 13, h: 72, mat: matGlassObsidian, style: 'stepped', accentA: 0x48c8ff, accentB: 0x8ce8ff },
    { x: 598, z: -24, w: 12, d: 12, h: 64, mat: matGlassChampagne, style: 'curved', accentA: 0xffbe58, accentB: 0x5cceff },
  ];

  // Share a few curated animated ribbon materials instead of creating 12 unique ones (fewer draw calls!)
  const sharedRibbonBlue = makeAnimatedRibbonMat(0x38bfff, 0x90e8ff, 0.45, 0.5, 0.92);
  const sharedRibbonGold = makeAnimatedRibbonMat(0xffba4d, 0xffe29e, 0.4, 1.8, 0.9);

  cbdSpecs.forEach((sp, idx) => {
    const zFinal = Math.abs(sp.z) < 22 ? (sp.z < 0 ? -24 : 24) : sp.z;
    const gy = getTerrainHeight(sp.x, zFinal);
    const tGroup = new THREE.Group();
    tGroup.position.set(sp.x, gy, zFinal);

    const ribbonMat = idx % 2 === 0 ? sharedRibbonGold : sharedRibbonBlue;

    if (sp.style === 'curved') {
      const cyl = new THREE.Mesh(
        scaleGeometryUVs(new THREE.CylinderGeometry(sp.w * 0.46, sp.w * 0.54, sp.h, 20), 2.2, sp.h / 18),
        sp.mat
      );
      cyl.scale.set(1.15, 1, 0.82);
      cyl.position.y = sp.h * 0.5;
      cyl.castShadow = true;
      cyl.receiveShadow = true;
      tGroup.add(cyl);

      const band = new THREE.Mesh(new THREE.TorusGeometry(sp.w * 0.47, 0.28, 6, 22), ribbonMat);
      band.rotation.x = Math.PI / 2;
      band.scale.set(1.15, 0.82, 1);
      band.position.y = sp.h - 0.5;
      tGroup.add(band);

      const cap = new THREE.Mesh(new THREE.CylinderGeometry(sp.w * 0.45, sp.w * 0.45, 0.5, 18), matRoofSnowable);
      cap.scale.set(1.15, 1, 0.82);
      cap.position.y = sp.h + 0.1;
      tGroup.add(cap);
    } else if (sp.style === 'chamfer') {
      const shaft = new THREE.Mesh(
        scaleGeometryUVs(new THREE.CylinderGeometry(sp.w * 0.54, sp.w * 0.62, sp.h * 0.88, 8), 2.4, sp.h / 17),
        sp.mat
      );
      shaft.rotation.y = Math.PI / 8;
      shaft.position.y = sp.h * 0.44;
      shaft.castShadow = true;
      shaft.receiveShadow = true;
      tGroup.add(shaft);

      const upper = new THREE.Mesh(
        scaleGeometryUVs(new THREE.CylinderGeometry(sp.w * 0.44, sp.w * 0.54, sp.h * 0.12, 8), 2.0, 0.8),
        sp.mat
      );
      upper.rotation.y = Math.PI / 8;
      upper.position.y = sp.h * 0.94;
      tGroup.add(upper);

      // Hollow octagonal rim ring (NOT a solid glowing disc!)
      const ring = new THREE.Mesh(new THREE.TorusGeometry(sp.w * 0.45, 0.28, 6, 8), ribbonMat);
      ring.rotation.x = Math.PI / 2;
      ring.rotation.z = Math.PI / 8;
      ring.position.y = sp.h - 0.2;
      tGroup.add(ring);

      const cap = new THREE.Mesh(new THREE.CylinderGeometry(sp.w * 0.43, sp.w * 0.43, 0.5, 8), matRoofSnowable);
      cap.rotation.y = Math.PI / 8;
      cap.position.y = sp.h + 0.1;
      tGroup.add(cap);
    } else if (sp.style === 'slant') {
      const baseH = sp.h * 0.84;
      const body = new THREE.Mesh(
        scaleGeometryUVs(new THREE.BoxGeometry(sp.w, baseH, sp.d), 1.6, baseH / 18),
        sp.mat
      );
      body.position.y = baseH * 0.5;
      body.castShadow = true;
      body.receiveShadow = true;
      tGroup.add(body);

      const hw = sp.w * 0.5;
      const hd = sp.d * 0.5;
      const crownGeom = createShearedBoxGeometry(
        [-hw, baseH, hd], [hw, baseH, hd], [hw, baseH, -hd], [-hw, baseH, -hd],
        [-hw * 0.9, sp.h, hd * 0.9], [hw * 0.9, baseH + 4, hd * 0.9],
        [hw * 0.9, baseH + 4, -hd * 0.9], [-hw * 0.9, sp.h, -hd * 0.9],
        1.5, 1.0
      );
      const crown = new THREE.Mesh(crownGeom, sp.mat);
      crown.castShadow = true;
      tGroup.add(crown);

      // Sleek vertical corner accent strip
      const vStrip = new THREE.Mesh(new THREE.BoxGeometry(0.45, sp.h * 0.94, 0.45), ribbonMat);
      vStrip.position.set(-hw - 0.08, sp.h * 0.48, hd + 0.08);
      tGroup.add(vStrip);
    } else {
      const h1 = sp.h * 0.62;
      const h2 = sp.h * 0.26;
      const h3 = sp.h * 0.12;
      const b1 = new THREE.Mesh(scaleGeometryUVs(new THREE.BoxGeometry(sp.w, h1, sp.d), 1.6, h1 / 17), sp.mat);
      b1.position.y = h1 * 0.5;
      b1.castShadow = true;
      b1.receiveShadow = true;
      tGroup.add(b1);

      const b2 = new THREE.Mesh(scaleGeometryUVs(new THREE.BoxGeometry(sp.w * 0.84, h2, sp.d * 0.84), 1.4, h2 / 17), sp.mat);
      b2.position.y = h1 + h2 * 0.5;
      b2.castShadow = true;
      tGroup.add(b2);

      const b3 = new THREE.Mesh(scaleGeometryUVs(new THREE.BoxGeometry(sp.w * 0.64, h3, sp.d * 0.64), 1.2, 0.8), sp.mat);
      b3.position.y = h1 + h2 + h3 * 0.5;
      tGroup.add(b3);

      // Hollow perimeter crown frames + dark snowable roof pads!
      addHollowCrownFrame(tGroup, sp.w * 0.86, sp.d * 0.86, h1 + h2, 0.55, 0.4, ribbonMat);
      addHollowCrownFrame(tGroup, sp.w * 0.66, sp.d * 0.66, sp.h - 0.25, 0.6, 0.4, ribbonMat);

      const cap1 = new THREE.Mesh(new THREE.BoxGeometry(sp.w * 0.83, 0.45, sp.d * 0.83), matRoofSnowable);
      cap1.position.y = h1 + h2 + 0.1;
      tGroup.add(cap1);
      const cap2 = new THREE.Mesh(new THREE.BoxGeometry(sp.w * 0.63, 0.45, sp.d * 0.63), matRoofSnowable);
      cap2.position.y = sp.h + 0.1;
      tGroup.add(cap2);
    }

    if (sp.beacon) {
      addBeacon(tGroup, 0, sp.h + 0.3, 0, idx * 0.9);
    }

    group.add(tGroup);
  });

  const cpPodium = new THREE.Mesh(scaleGeometryUVs(new THREE.BoxGeometry(28, 10, 14), 2.0, 0.8), matGlassCerulean);
  cpPodium.position.set(584, 5, 71);
  cpPodium.rotation.y = -0.38;
  group.add(cpPodium);

  const tmpColor = new THREE.Color();
  const baseRoofColor = new THREE.Color(0x4b535e);
  const basePlazaColor = new THREE.Color(0xc9c2b8);
  const snowWhite = new THREE.Color(0xeef5fc);

  return {
    group,
    update(state: UpdateState) {
      const nf = state.nightFactor;
      const t = state.elapsed;

      zunLightShowUniforms.uTime.value = t;
      zunLightShowUniforms.uNightFactor.value = nf;

      const nightCurve = nf * nf * (3 - 2 * nf);
      for (let i = 0; i < nightMaterials.length; i++) {
        const item = nightMaterials[i];
        const base = item.baseIntensity ?? 0.02;
        item.mat.emissiveIntensity = base + (item.maxIntensity - base) * nightCurve;
      }

      for (let i = 0; i < ribbonMaterials.length; i++) {
        const r = ribbonMaterials[i];
        const wave = 0.5 + 0.5 * Math.sin(t * r.speed + r.phase);
        tmpColor.copy(r.baseColor).lerp(r.altColor, wave);
        r.mat.emissive.copy(tmpColor);
        r.mat.emissiveIntensity = 0.03 + nightCurve * r.maxEmissive * (0.72 + 0.28 * wave);
      }

      for (let i = 0; i < beacons.length; i++) {
        const b = beacons[i];
        const blink = Math.sin(t * 3.1 + b.phase) > 0.35 ? 1.0 : 0.08;
        b.mat.emissiveIntensity = (0.3 + nf * 2.2) * blink;
      }
    },
    setSnow(amount: number) {
      const a = Math.max(0, Math.min(1, amount));
      matRoofSnowable.color.copy(baseRoofColor).lerp(snowWhite, a * 0.85);
      matPlaza.color.copy(basePlazaColor).lerp(snowWhite, a * 0.65);
      matRoofSnowable.roughness = 0.82 + a * 0.14;
    },
    setSubwayXray(on: boolean) {
      for (const m of apronMaterials) {
        m.transparent = on;
        m.opacity = on ? 0.35 : 1.0;
        m.needsUpdate = true;
      }
    },
    dispose() {
      group.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
          else obj.material.dispose();
        }
      });
      cctvTex.map.dispose();
      cctvTex.emissiveMap.dispose();
      cctvTex.roughnessMap.dispose();
    },
  };
}
