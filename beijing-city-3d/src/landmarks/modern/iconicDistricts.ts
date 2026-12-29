import * as THREE from 'three';
import { getTerrainHeight } from '../../core/worldConfig';
import {
  createSkyscraperTextures,
  createWhiteMarbleTexture,
  createGlazedRoofTexture,
  createPlazaStoneTexture,
} from '../../core/textures';
import type { Season, UpdateState } from '../../core/types';
import type { ModernSubmoduleHandle } from './guomaoCBD';

export interface IconicDistrictsHandle extends ModernSubmoduleHandle {
  setSeason: (season: Season) => void;
}

/** Scales existing UVs without mutating shared cached textures */
function scaleUVs(geom: THREE.BufferGeometry, uScale: number, vScale: number): THREE.BufferGeometry {
  const uv = geom.attributes.uv;
  if (!uv) return geom;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, uv.getX(i) * uScale, uv.getY(i) * vScale);
  }
  uv.needsUpdate = true;
  return geom;
}

/** Builds a hollow rectangular perimeter cornice frame (NO solid glowing roof slab!) */
function addHollowFrame(
  parent: THREE.Object3D,
  w: number,
  d: number,
  y: number,
  bandH: number,
  thickness: number,
  mat: THREE.Material
): void {
  const n = new THREE.Mesh(new THREE.BoxGeometry(w, bandH, thickness), mat);
  n.position.set(0, y, -d * 0.5);
  const s = new THREE.Mesh(new THREE.BoxGeometry(w, bandH, thickness), mat);
  s.position.set(0, y, d * 0.5);
  const e = new THREE.Mesh(new THREE.BoxGeometry(thickness, bandH, Math.max(0.2, d - thickness)), mat);
  e.position.set(w * 0.5, y, 0);
  const we = new THREE.Mesh(new THREE.BoxGeometry(thickness, bandH, Math.max(0.2, d - thickness)), mat);
  we.position.set(-w * 0.5, y, 0);
  parent.add(n, s, e, we);
}

/**
 * Builds a single organic tapered Wangjing SOHO curved mountain-pebble lofted tower
 * with flowing elliptical cross-section and smooth sculpted crown.
 */
function createWangjingTowerGeometry(
  rxBase: number,
  rzBase: number,
  height: number,
  twistRad: number
): THREE.BufferGeometry {
  const vSteps = 32;
  const uSteps = 44;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iy = 0; iy <= vSteps; iy++) {
    const t = iy / vSteps;
    const y = t * height;
    const taper = Math.pow(Math.max(0.08, 1 - Math.pow(t, 2.35) * 0.88), 0.72);
    const bulge = 1 + 0.08 * Math.sin(t * Math.PI);
    const rx = rxBase * taper * bulge;
    const rz = rzBase * taper * bulge;
    const twist = t * twistRad;
    const leanX = Math.sin(t * Math.PI) * 1.4;

    for (let ix = 0; ix <= uSteps; ix++) {
      const u = ix / uSteps;
      const theta = u * Math.PI * 2;
      const lx = Math.cos(theta) * rx;
      const lz = Math.sin(theta) * rz;
      const x = lx * Math.cos(twist) - lz * Math.sin(twist) + leanX;
      const z = lx * Math.sin(twist) + lz * Math.cos(twist);
      positions.push(x, y, z);
      uvs.push(u * 2.5, t * 5.0);
    }
  }

  const stride = uSteps + 1;
  for (let iy = 0; iy < vSteps; iy++) {
    for (let ix = 0; ix < uSteps; ix++) {
      const v00 = iy * stride + ix;
      const v10 = v00 + 1;
      const v01 = (iy + 1) * stride + ix;
      const v11 = v01 + 1;
      indices.push(v00, v01, v10, v10, v01, v11);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Builds Big Air Shougang ("雪飞天") sweeping parametric catenary ski-jump ribbon ramp geometry.
 */
function createBigAirRampGeometry(): {
  deckGeom: THREE.BufferGeometry;
  snowTrackGeom: THREE.BufferGeometry;
  leftEdgeGeom: THREE.BufferGeometry;
  rightEdgeGeom: THREE.BufferGeometry;
} {
  const sampleProfile = (t: number): { z: number; y: number; halfW: number } => {
    const z = -25 + t * 58;
    let y: number;
    let halfW: number;
    if (t < 0.44) {
      const u = t / 0.44;
      y = 13.2 + 24.8 * Math.pow(1 - u, 2.05);
      halfW = 3.2 + u * 1.4;
    } else if (t < 0.56) {
      const u = (t - 0.44) / 0.12;
      y = 13.2 + Math.sin(u * Math.PI * 0.72) * 2.2;
      halfW = 4.6 + u * 1.2;
    } else {
      const u = (t - 0.56) / 0.44;
      const drop = 14.9 * Math.pow(1 - u, 1.55);
      y = Math.max(0.6, drop);
      halfW = 5.8 + u * 3.6;
    }
    return { z, y, halfW };
  };

  const steps = 48;
  const deckPos: number[] = [];
  const deckIdx: number[] = [];
  const snowPos: number[] = [];
  const snowIdx: number[] = [];
  const leftPos: number[] = [];
  const leftIdx: number[] = [];
  const rightPos: number[] = [];
  const rightIdx: number[] = [];

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const { z, y, halfW } = sampleProfile(t);
    const thick = 1.65;

    deckPos.push(
      -halfW, y, z,
      halfW, y, z,
      halfW, y - thick, z,
      -halfW, y - thick, z
    );

    snowPos.push(
      -(halfW - 0.55), y + 0.25, z,
      halfW - 0.55, y + 0.25, z
    );

    const ledH = 0.72;
    leftPos.push(-halfW - 0.15, y + ledH, z, -halfW - 0.15, y - 0.4, z);
    rightPos.push(halfW + 0.15, y + ledH, z, halfW + 0.15, y - 0.4, z);
  }

  for (let i = 0; i < steps; i++) {
    const a = i * 4;
    const b = a + 4;
    deckIdx.push(a + 0, b + 0, b + 1, a + 0, b + 1, a + 1);
    deckIdx.push(a + 3, a + 2, b + 2, a + 3, b + 2, b + 3);
    deckIdx.push(a + 0, a + 3, b + 3, a + 0, b + 3, b + 0);
    deckIdx.push(a + 1, b + 1, b + 2, a + 1, b + 2, a + 2);

    const sa = i * 2;
    const sb = sa + 2;
    snowIdx.push(sa, sb, sb + 1, sa, sb + 1, sa + 1);
    leftIdx.push(sa, sa + 1, sb + 1, sa, sb + 1, sb);
    rightIdx.push(sa, sb, sb + 1, sa, sb + 1, sa + 1);
  }

  const finalize = (pos: number[], idx: number[]) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  };

  return {
    deckGeom: finalize(deckPos, deckIdx),
    snowTrackGeom: finalize(snowPos, snowIdx),
    leftEdgeGeom: finalize(leftPos, leftIdx),
    rightEdgeGeom: finalize(rightPos, rightIdx),
  };
}

export function buildIconicDistricts(): IconicDistrictsHandle {
  const group = new THREE.Group();
  group.name = 'IconicDistricts';

  const nightMaterials: Array<{ mat: THREE.MeshStandardMaterial; maxIntensity: number; baseIntensity?: number }> = [];
  const animatedRibbons: Array<{ mat: THREE.MeshStandardMaterial; colA: THREE.Color; colB: THREE.Color; speed: number; phase: number; maxEmissive: number }> = [];
  const beacons: Array<{ mat: THREE.MeshStandardMaterial; phase: number }> = [];
  const snowMaterials: Array<{ mat: THREE.MeshStandardMaterial; baseColor: THREE.Color; factor: number }> = [];
  const apronMaterials: THREE.MeshStandardMaterial[] = [];
  const foliageMaterials: THREE.MeshStandardMaterial[] = [];

  const sky0 = createSkyscraperTextures(0);
  const sky1 = createSkyscraperTextures(1);
  const sky2 = createSkyscraperTextures(2);
  const sky3 = createSkyscraperTextures(3);
  const marbleTex = createWhiteMarbleTexture();
  const greyRoofTex = createGlazedRoofTexture('grey');
  const plazaTex = createPlazaStoneTexture();

  const makeSkyMat = (
    tex: ReturnType<typeof createSkyscraperTextures>,
    tint: number,
    metalness: number,
    roughness: number,
    maxEmis = 0.84
  ) => {
    const mat = new THREE.MeshStandardMaterial({
      color: tint,
      map: tex.map,
      roughnessMap: tex.roughnessMap,
      bumpMap: tex.bumpMap,
      bumpScale: 0.2,
      emissive: new THREE.Color(0xfff4e0),
      emissiveMap: tex.emissiveMap,
      emissiveIntensity: 0.02,
      metalness,
      roughness,
    });
    nightMaterials.push({ mat, maxIntensity: maxEmis, baseIntensity: 0.02 });
    return mat;
  };

  const matGlassBlue = makeSkyMat(sky0, 0xe2f0ff, 0.34, 0.26, 0.86);
  const matGlassGold = makeSkyMat(sky1, 0xfff2dc, 0.34, 0.28, 0.82);
  const matGlassCyber = makeSkyMat(sky2, 0xd0e8fc, 0.38, 0.24, 0.86);
  const matGlassFinance = makeSkyMat(sky3, 0xeeebe5, 0.24, 0.36, 0.78);

  const matWhiteAlum = new THREE.MeshStandardMaterial({
    color: 0xf1f4f8,
    metalness: 0.24,
    roughness: 0.32,
  });
  snowMaterials.push({ mat: matWhiteAlum, baseColor: new THREE.Color(0xf1f4f8), factor: 0.4 });

  const matDarkRibbonGlass = new THREE.MeshStandardMaterial({
    color: 0x243648,
    metalness: 0.36,
    roughness: 0.22,
    emissive: 0xffd690,
    emissiveIntensity: 0.04,
  });
  nightMaterials.push({ mat: matDarkRibbonGlass, maxIntensity: 0.92, baseIntensity: 0.03 });

  const matWarmWhiteLed = new THREE.MeshStandardMaterial({
    color: 0xfff0cc,
    emissive: 0xffcf78,
    emissiveIntensity: 0.05,
    roughness: 0.25,
  });
  nightMaterials.push({ mat: matWarmWhiteLed, maxIntensity: 1.15, baseIntensity: 0.04 });

  const matRoofSnowable = new THREE.MeshStandardMaterial({
    color: 0x4b535e,
    roughness: 0.84,
    metalness: 0.12,
  });
  snowMaterials.push({ mat: matRoofSnowable, baseColor: new THREE.Color(0x4b535e), factor: 0.8 });

  const matPlaza = new THREE.MeshStandardMaterial({
    color: 0xcbc4ba,
    map: plazaTex.map,
    roughness: 0.84,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  apronMaterials.push(matPlaza);
  snowMaterials.push({ mat: matPlaza, baseColor: new THREE.Color(0xcbc4ba), factor: 0.65 });

  const matMarble = new THREE.MeshStandardMaterial({
    color: 0xf0ece4,
    map: marbleTex.map,
    bumpMap: marbleTex.bumpMap,
    bumpScale: 0.18,
    roughness: 0.56,
  });

  const makeRibbonMat = (cA: number, cB: number, speed: number, phase: number, maxEmissive = 1.05) => {
    const mat = new THREE.MeshStandardMaterial({
      color: cA,
      emissive: cA,
      emissiveIntensity: 0.05,
      roughness: 0.24,
      metalness: 0.26,
      side: THREE.DoubleSide,
    });
    animatedRibbons.push({
      mat,
      colA: new THREE.Color(cA),
      colB: new THREE.Color(cB),
      speed,
      phase,
      maxEmissive,
    });
    return mat;
  };

  // Shared beacon material pool (2 phases -> collapses into 2 draw calls when merged!)
  const sharedBeaconMats = [0.4, 2.0].map((phase) => {
    const mat = new THREE.MeshStandardMaterial({
      color: 0xff2222,
      emissive: 0xff1818,
      emissiveIntensity: 0.3,
    });
    beacons.push({ mat, phase });
    return mat;
  });

  const addRedStrobe = (parent: THREE.Object3D, x: number, y: number, z: number, phaseIdx: number, radius = 0.55) => {
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(radius, 8, 8), sharedBeaconMats[phaseIdx % sharedBeaconMats.length]);
    bulb.position.set(x, y, z);
    parent.add(bulb);
  };

  // =========================================================================
  // 1. 银河 SOHO (GALAXY SOHO) at (352, 0, -120)
  // =========================================================================
  const galaxyGroup = new THREE.Group();
  const gsX = 352;
  const gsZ = -120;
  galaxyGroup.position.set(gsX, getTerrainHeight(gsX, gsZ), gsZ);

  const gsBase = new THREE.Mesh(new THREE.CylinderGeometry(28, 29, 0.5, 36), matPlaza);
  gsBase.position.y = 0.12;
  gsBase.receiveShadow = true;
  galaxyGroup.add(gsBase);

  const sohoPods = [
    { x: -11, z: -9, rx: 10.5, rz: 8.5, h: 30, tiers: 9, rot: 0.3 },
    { x: 11, z: -8, rx: 11.2, rz: 9.0, h: 34, tiers: 10, rot: -0.25 },
    { x: -10, z: 10, rx: 9.8, rz: 8.2, h: 27, tiers: 8, rot: -0.35 },
    { x: 11, z: 10, rx: 10.6, rz: 8.8, h: 31, tiers: 9, rot: 0.2 },
  ];

  sohoPods.forEach((pod) => {
    const pGrp = new THREE.Group();
    pGrp.position.set(pod.x, 0.3, pod.z);
    pGrp.rotation.y = pod.rot;
    const tierH = pod.h / pod.tiers;

    for (let i = 0; i < pod.tiers; i++) {
      const frac = i / (pod.tiers - 1);
      const profile = 0.88 + 0.14 * Math.sin(frac * Math.PI * 0.9) - Math.pow(frac, 3.2) * 0.32;
      const y = i * tierH;

      const glass = new THREE.Mesh(
        new THREE.CylinderGeometry(pod.rx * profile * 0.94, pod.rx * profile * 0.94, tierH * 0.56, 24),
        matDarkRibbonGlass
      );
      glass.scale.set(1, 1, pod.rz / pod.rx);
      glass.position.y = y + tierH * 0.32;
      pGrp.add(glass);

      const band = new THREE.Mesh(
        new THREE.CylinderGeometry(pod.rx * profile, pod.rx * profile * 1.02, tierH * 0.44, 24),
        matWhiteAlum
      );
      band.scale.set(1, 1, pod.rz / pod.rx);
      band.position.y = y + tierH * 0.78;
      band.castShadow = true;
      band.receiveShadow = true;
      pGrp.add(band);

      if (i % 2 === 1 || i === pod.tiers - 1) {
        const led = new THREE.Mesh(new THREE.TorusGeometry(pod.rx * profile * 0.99, 0.15, 6, 28), matWarmWhiteLed);
        led.rotation.x = Math.PI / 2;
        led.scale.set(1, pod.rz / pod.rx, 1);
        led.position.y = y + tierH * 0.56;
        pGrp.add(led);
      }
    }
    galaxyGroup.add(pGrp);
  });

  const bridgeSpecs: Array<[number, number, number, number, number]> = [
    [0, 11, -8.5, 16, 0],
    [0, 17, 10, 16, 0],
    [-10.5, 13, 0.5, 16, Math.PI / 2],
    [11, 19, 1, 16, Math.PI / 2],
  ];
  for (const [bx, by, bz, len, rot] of bridgeSpecs) {
    const br = new THREE.Group();
    br.position.set(bx, by, bz);
    br.rotation.y = rot;
    br.add(new THREE.Mesh(new THREE.BoxGeometry(len, 1.4, 4.2), matWhiteAlum));
    const bGlass = new THREE.Mesh(new THREE.BoxGeometry(len, 1.8, 3.6), matDarkRibbonGlass);
    bGlass.position.y = 1.5;
    br.add(bGlass);
    const bTop = new THREE.Mesh(new THREE.BoxGeometry(len, 0.9, 4.4), matWhiteAlum);
    bTop.position.y = 2.7;
    br.add(bTop);
    galaxyGroup.add(br);
  }

  group.add(galaxyGroup);

  // =========================================================================
  // 2. 望京 SOHO (WANGJING SOHO) at (768, 0, -875)
  // =========================================================================
  const wjGroup = new THREE.Group();
  const wjX = 768;
  const wjZ = -875;
  wjGroup.position.set(wjX, getTerrainHeight(wjX, wjZ), wjZ);

  const wjPlaza = new THREE.Mesh(new THREE.CylinderGeometry(28, 29, 0.5, 32), matPlaza);
  wjPlaza.position.y = 0.1;
  wjPlaza.receiveShadow = true;
  wjGroup.add(wjPlaza);

  const wjSpecs = [
    { x: -7, z: -7, rx: 10.5, rz: 6.4, h: 84, rot: 0.45, twist: 0.16 },
    { x: 10, z: -1, rx: 8.8, rz: 5.4, h: 62, rot: -0.32, twist: -0.14 },
    { x: -3, z: 11, rx: 7.8, rz: 5.0, h: 48, rot: 0.85, twist: 0.12 },
  ];

  const wjRibbonMat = makeRibbonMat(0xffe6b0, 0x70d8ff, 0.52, 0.6, 1.05);

  wjSpecs.forEach((sp, idx) => {
    const tGrp = new THREE.Group();
    tGrp.position.set(sp.x, 0.25, sp.z);
    tGrp.rotation.y = sp.rot;

    const towerMesh = new THREE.Mesh(createWangjingTowerGeometry(sp.rx, sp.rz, sp.h, sp.twist), matGlassBlue);
    towerMesh.castShadow = true;
    towerMesh.receiveShadow = true;
    tGrp.add(towerMesh);

    const ringCount = Math.floor(sp.h / 4.2);
    for (let r = 1; r < ringCount; r++) {
      const t = r / ringCount;
      const taper = Math.pow(Math.max(0.12, 1 - Math.pow(t, 2.35) * 0.88), 0.72);
      const bulge = 1 + 0.08 * Math.sin(t * Math.PI);
      const rx = sp.rx * taper * bulge + 0.22;
      const rz = sp.rz * taper * bulge + 0.22;
      const y = t * sp.h;
      const leanX = Math.sin(t * Math.PI) * 1.4;

      const isGlow = r % 3 === 0 || r === ringCount - 1;
      const louver = new THREE.Mesh(
        new THREE.TorusGeometry(rx, isGlow ? 0.24 : 0.32, 6, 26),
        isGlow ? wjRibbonMat : matWhiteAlum
      );
      louver.rotation.x = Math.PI / 2;
      louver.rotation.z = -(t * sp.twist);
      louver.scale.set(1, rz / rx, 1);
      louver.position.set(leanX, y, 0);
      tGrp.add(louver);
    }

    if (idx === 0) addRedStrobe(tGrp, 0, sp.h + 1.5, 0, 0, 0.55);
    wjGroup.add(tGrp);
  });

  group.add(wjGroup);

  // =========================================================================
  // 3. 中央广播电视塔 (CENTRAL RADIO & TV TOWER — Height 138m) at (-572, 0, -95)
  // =========================================================================
  const tvGroup = new THREE.Group();
  const tvX = -572;
  const tvZ = -95;
  tvGroup.position.set(tvX, getTerrainHeight(tvX, tvZ), tvZ);

  const tvPlinth1 = new THREE.Mesh(new THREE.CylinderGeometry(14.5, 16.0, 2.4, 32), matMarble);
  tvPlinth1.position.y = 1.1;
  tvPlinth1.receiveShadow = true;
  tvGroup.add(tvPlinth1);

  const tvPlinth2 = new THREE.Mesh(new THREE.CylinderGeometry(11.0, 12.2, 4.5, 28), matWhiteAlum);
  tvPlinth2.position.y = 4.4;
  tvGroup.add(tvPlinth2);

  const shaftPts: THREE.Vector2[] = [];
  for (let i = 0; i <= 20; i++) {
    const t = i / 20;
    const y = 6 + t * 68;
    const r = 2.8 + 4.8 * Math.pow(1 - t, 1.9);
    shaftPts.push(new THREE.Vector2(r, y));
  }
  const matConcreteShaft = new THREE.MeshStandardMaterial({
    color: 0xdcd7ce,
    emissive: 0x3b2d20,
    emissiveIntensity: 0.02,
    roughness: 0.68,
    metalness: 0.08,
  });
  nightMaterials.push({ mat: matConcreteShaft, maxIntensity: 0.22, baseIntensity: 0.02 });
  const tvShaft = new THREE.Mesh(new THREE.LatheGeometry(shaftPts, 28), matConcreteShaft);
  tvShaft.castShadow = true;
  tvShaft.receiveShadow = true;
  tvGroup.add(tvShaft);

  const lotusGoldMat = new THREE.MeshStandardMaterial({
    color: 0xffd27a,
    emissive: 0xff9826,
    emissiveIntensity: 0.08,
    metalness: 0.3,
    roughness: 0.25,
  });
  nightMaterials.push({ mat: lotusGoldMat, maxIntensity: 1.25, baseIntensity: 0.05 });

  const lowerPetal = new THREE.Mesh(new THREE.CylinderGeometry(8.8, 3.2, 5.5, 24), matMarble);
  lowerPetal.position.y = 74.5;
  tvGroup.add(lowerPetal);

  const obsGlass1 = new THREE.Mesh(new THREE.CylinderGeometry(9.6, 8.6, 4.8, 24), lotusGoldMat);
  obsGlass1.position.y = 79.4;
  tvGroup.add(obsGlass1);

  const midRing = new THREE.Mesh(new THREE.CylinderGeometry(10.4, 9.8, 1.6, 24), matConcreteShaft);
  midRing.position.y = 82.6;
  tvGroup.add(midRing);

  const obsGlass2 = new THREE.Mesh(new THREE.CylinderGeometry(7.2, 8.4, 4.4, 24), lotusGoldMat);
  obsGlass2.position.y = 85.4;
  tvGroup.add(obsGlass2);

  const upperDeck = new THREE.Mesh(new THREE.CylinderGeometry(8.2, 6.2, 2.2, 24), matMarble);
  upperDeck.position.y = 88.6;
  tvGroup.add(upperDeck);

  const tvRingLed = new THREE.Mesh(
    new THREE.TorusGeometry(10.5, 0.32, 8, 32),
    makeRibbonMat(0xff9e2c, 0xff4234, 0.72, 0.3, 1.12)
  );
  tvRingLed.rotation.x = Math.PI / 2;
  tvRingLed.position.y = 82.6;
  tvGroup.add(tvRingLed);

  const spireLower = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 2.6, 18, 14), matWhiteAlum);
  spireLower.position.y = 99;
  tvGroup.add(spireLower);

  const spireUpper = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 1.1, 30, 12), matWhiteAlum);
  spireUpper.position.y = 123;
  tvGroup.add(spireUpper);

  addRedStrobe(tvGroup, 0, 108, 0, 0, 0.5);
  addRedStrobe(tvGroup, 0, 123, 0, 1, 0.5);
  addRedStrobe(tvGroup, 0, 138.4, 0, 0, 0.8);

  group.add(tvGroup);

  // =========================================================================
  // 4. 北京金融街 (FINANCIAL STREET) — Hollow Crown Frames + Sunlit Granite/Glass
  // =========================================================================
  const finGroup = new THREE.Group();
  const finPlaza = new THREE.Mesh(new THREE.BoxGeometry(74, 0.4, 58), matPlaza);
  finPlaza.position.set(-368, 0.1, -48);
  finPlaza.receiveShadow = true;
  finGroup.add(finPlaza);

  const finGoldRibbon = makeRibbonMat(0xffc264, 0xffe6a6, 0.35, 0.4, 0.88);
  const finBlueRibbon = makeRibbonMat(0x52b8ff, 0xa8e2ff, 0.35, 1.4, 0.88);

  const finBuildings = [
    { x: -372, z: -56, w: 16, d: 14, h: 74, mat: matGlassFinance, gold: true },
    { x: -344, z: -54, w: 15, d: 14, h: 68, mat: matGlassGold, gold: true },
    { x: -386, z: -32, w: 15, d: 13, h: 62, mat: matGlassFinance, gold: false },
    { x: -358, z: -32, w: 18, d: 13, h: 64, mat: matGlassGold, gold: true },
    { x: -339, z: -34, w: 12, d: 12, h: 56, mat: matGlassFinance, gold: true },
    { x: -396, z: -60, w: 14, d: 14, h: 58, mat: matGlassBlue, gold: false },
    { x: -362, z: -78, w: 17, d: 13, h: 70, mat: matGlassFinance, gold: true },
    { x: -358, z: 32, w: 16, d: 14, h: 60, mat: matGlassGold, gold: true },
  ];

  finBuildings.forEach((b) => {
    const gy = getTerrainHeight(b.x, b.z);
    const bGrp = new THREE.Group();
    bGrp.position.set(b.x, gy, b.z);

    const pod = new THREE.Mesh(new THREE.BoxGeometry(b.w + 1.8, 7, b.d + 1.8), matMarble);
    pod.position.y = 3.5;
    bGrp.add(pod);

    const shaft = new THREE.Mesh(scaleUVs(new THREE.BoxGeometry(b.w, b.h - 7, b.d), 1.6, (b.h - 7) / 16), b.mat);
    shaft.position.y = 7 + (b.h - 7) * 0.5;
    shaft.castShadow = true;
    shaft.receiveShadow = true;
    bGrp.add(shaft);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(b.w - 0.2, 0.5, b.d - 0.2), matRoofSnowable);
    roof.position.y = b.h + 0.1;
    bGrp.add(roof);

    addHollowFrame(bGrp, b.w + 0.5, b.d + 0.5, b.h - 0.35, 0.75, 0.4, b.gold ? finGoldRibbon : finBlueRibbon);
    finGroup.add(bGrp);
  });

  group.add(finGroup);

  // =========================================================================
  // 5. 中关村 + 清华二校门 + 北大未名湖与博雅塔 (ZHONGGUANCUN & UNIVERSITIES)
  // =========================================================================
  const zgcGroup = new THREE.Group();

  const zgcTowers = [
    { x: -598, z: -740, w: 14, d: 13, h: 78, style: 'cyber' },
    { x: -574, z: -734, w: 13, d: 13, h: 66, style: 'cyber' },
    { x: -618, z: -758, w: 14, d: 12, h: 62, style: 'blue' },
    { x: -584, z: -762, w: 12, d: 12, h: 56, style: 'cyber' },
    { x: -548, z: -738, w: 13, d: 12, h: 54, style: 'blue' },
  ];
  const zgcNeonMat = makeRibbonMat(0x28d6ff, 0x5282ff, 0.85, 0.4, 0.96);

  zgcTowers.forEach((tw, i) => {
    const gy = getTerrainHeight(tw.x, tw.z);
    const tGrp = new THREE.Group();
    tGrp.position.set(tw.x, gy, tw.z);
    const body = new THREE.Mesh(
      scaleUVs(new THREE.BoxGeometry(tw.w, tw.h, tw.d), 1.5, tw.h / 16),
      tw.style === 'cyber' ? matGlassCyber : matGlassBlue
    );
    body.position.y = tw.h * 0.5;
    body.castShadow = true;
    body.receiveShadow = true;
    tGrp.add(body);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(tw.w - 0.2, 0.5, tw.d - 0.2), matRoofSnowable);
    roof.position.y = tw.h + 0.1;
    tGrp.add(roof);

    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.48, tw.h, 0.48), zgcNeonMat);
    strip.position.set(tw.w * 0.5, tw.h * 0.5, tw.d * 0.5);
    tGrp.add(strip);

    addHollowFrame(tGrp, tw.w + 0.4, tw.d + 0.4, tw.h - 0.35, 0.7, 0.4, zgcNeonMat);

    if (i === 0) addRedStrobe(tGrp, 0, tw.h + 1.5, 0, 1, 0.5);
    zgcGroup.add(tGrp);
  });

  // Iconic Rotating Zhongguancun DNA Double-Helix Tech Plaza Monument (single InstancedMesh, marked dynamic!)
  const helixGroup = new THREE.Group();
  helixGroup.userData.dynamic = true;
  helixGroup.position.set(-566, getTerrainHeight(-566, -752), -752);
  const helixMat = makeRibbonMat(0x32dcff, 0x9858ff, 1.1, 0.0, 1.15);
  const hOrbGeom = new THREE.SphereGeometry(0.55, 8, 8);
  const helixInst = new THREE.InstancedMesh(hOrbGeom, helixMat, 32);
  const hDummy = new THREE.Object3D();
  for (let s = 0; s < 16; s++) {
    const a = s * 0.52;
    const y = 1.5 + s * 1.1;
    hDummy.position.set(Math.cos(a) * 2.4, y, Math.sin(a) * 2.4);
    hDummy.updateMatrix();
    helixInst.setMatrixAt(s * 2, hDummy.matrix);
    hDummy.position.set(-Math.cos(a) * 2.4, y, -Math.sin(a) * 2.4);
    hDummy.updateMatrix();
    helixInst.setMatrixAt(s * 2 + 1, hDummy.matrix);
  }
  helixInst.instanceMatrix.needsUpdate = true;
  helixGroup.add(helixInst);
  zgcGroup.add(helixGroup);

  const campusFoliageMat = new THREE.MeshStandardMaterial({ color: 0x3b7d3c, roughness: 0.86 });
  foliageMaterials.push(campusFoliageMat);

  // 清华大学二校门 & 大礼堂
  const thGroup = new THREE.Group();
  thGroup.position.set(-512, getTerrainHeight(-512, -792), -792);

  const thLawn = new THREE.Mesh(new THREE.BoxGeometry(42, 0.35, 38), campusFoliageMat);
  thLawn.position.set(0, 0.08, -6);
  thGroup.add(thLawn);

  const gateBaseY = 0.25;
  for (const px of [-6.2, -2.8, 2.8, 6.2]) {
    const isCenter = Math.abs(px) < 4;
    const h = isCenter ? 8.8 : 6.4;
    const pil = new THREE.Mesh(new THREE.BoxGeometry(1.5, h, 2.1), matMarble);
    pil.position.set(px, gateBaseY + h * 0.5, 6);
    pil.castShadow = true;
    thGroup.add(pil);
  }
  const cLintel = new THREE.Mesh(new THREE.BoxGeometry(7.6, 2.2, 2.4), matMarble);
  cLintel.position.set(0, gateBaseY + 9.2, 6);
  thGroup.add(cLintel);
  const pediment = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.6, 1.8, 4), matMarble);
  pediment.rotation.y = Math.PI / 4;
  pediment.position.set(0, gateBaseY + 11.0, 6);
  thGroup.add(pediment);
  for (const sx of [-4.5, 4.5]) {
    const sLin = new THREE.Mesh(new THREE.BoxGeometry(4.2, 1.5, 2.1), matMarble);
    sLin.position.set(sx, gateBaseY + 6.8, 6);
    thGroup.add(sLin);
  }
  const thGlow = new THREE.Mesh(new THREE.BoxGeometry(12, 0.35, 0.6), matWarmWhiteLed);
  thGlow.position.set(0, gateBaseY + 0.3, 7.6);
  thGroup.add(thGlow);

  const matRedBrick = new THREE.MeshStandardMaterial({ color: 0xa24232, roughness: 0.78 });
  const audBody = new THREE.Mesh(new THREE.BoxGeometry(16, 8.5, 14), matRedBrick);
  audBody.position.set(0, 4.4, -10);
  audBody.castShadow = true;
  thGroup.add(audBody);
  const audDome = new THREE.Mesh(
    new THREE.SphereGeometry(6.8, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.5),
    new THREE.MeshStandardMaterial({ color: 0x528070, metalness: 0.25, roughness: 0.45 })
  );
  audDome.position.set(0, 8.6, -10);
  thGroup.add(audDome);
  zgcGroup.add(thGroup);

  // 北京大学未名湖与博雅塔
  const pkuGroup = new THREE.Group();
  pkuGroup.position.set(-562, getTerrainHeight(-562, -808), -808);

  const weimingMat = new THREE.MeshStandardMaterial({
    color: 0x226886,
    emissive: 0x10384e,
    emissiveIntensity: 0.04,
    metalness: 0.38,
    roughness: 0.18,
  });
  nightMaterials.push({ mat: weimingMat, maxIntensity: 0.42, baseIntensity: 0.03 });
  const weimingLake = new THREE.Mesh(new THREE.CylinderGeometry(16, 16, 0.25, 32), weimingMat);
  weimingLake.scale.set(1.25, 1, 0.78);
  weimingLake.position.set(-2, 0.16, 0);
  pkuGroup.add(weimingLake);

  const treePuffGeom = new THREE.SphereGeometry(2.6, 10, 8);
  for (const [wx, wz] of [[-19, -4], [-14, 9], [-2, 12], [10, 10], [-14, -10], [2, -11]] as Array<[number, number]>) {
    const puff = new THREE.Mesh(treePuffGeom, campusFoliageMat);
    puff.position.set(wx, 2.8, wz);
    puff.scale.set(1.1, 0.9, 1.1);
    pkuGroup.add(puff);
  }

  const pagoda = new THREE.Group();
  pagoda.position.set(14, 0.2, -3);
  const matPagodaBrick = new THREE.MeshStandardMaterial({
    color: 0x94928d,
    map: greyRoofTex.map,
    roughness: 0.82,
    emissive: 0xffc062,
    emissiveIntensity: 0.03,
  });
  nightMaterials.push({ mat: matPagodaBrick, maxIntensity: 0.55, baseIntensity: 0.02 });

  const pBase = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.8, 4.0, 8), matMarble);
  pBase.position.y = 2.0;
  pagoda.add(pBase);

  for (let s = 0; s < 13; s++) {
    const frac = s / 12;
    const r = 3.0 - frac * 1.15;
    const sy = 4.5 + s * 2.05;
    const story = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.86, r * 0.9, 1.45, 8), matPagodaBrick);
    story.position.y = sy;
    story.castShadow = true;
    pagoda.add(story);

    const eave = new THREE.Mesh(new THREE.ConeGeometry(r * 1.24, 0.72, 8), matPagodaBrick);
    eave.position.y = sy + 0.95;
    pagoda.add(eave);
  }
  const pagodaSpire = new THREE.Mesh(new THREE.ConeGeometry(0.45, 3.2, 8), matWarmWhiteLed);
  pagodaSpire.position.y = 32.5;
  pagoda.add(pagodaSpire);
  pkuGroup.add(pagoda);

  zgcGroup.add(pkuGroup);
  group.add(zgcGroup);

  // =========================================================================
  // 6. 首钢园 & 滑雪大跳台 (SHOUGANG PARK & BIG AIR SHOUGANG — "雪飞天")
  // =========================================================================
  const sgGroup = new THREE.Group();
  const sgX = -1232;
  const sgZ = 56;
  sgGroup.position.set(sgX, getTerrainHeight(sgX, sgZ), sgZ);

  const sgPad = new THREE.Mesh(new THREE.BoxGeometry(66, 0.4, 68), matPlaza);
  sgPad.position.set(0, 0.08, 2);
  sgPad.receiveShadow = true;
  sgGroup.add(sgPad);

  const rampGroup = new THREE.Group();
  rampGroup.position.set(10, 0.2, 0);
  const { deckGeom, snowTrackGeom, leftEdgeGeom, rightEdgeGeom } = createBigAirRampGeometry();

  const matRampSteel = new THREE.MeshStandardMaterial({
    color: 0x525d6d,
    metalness: 0.36,
    roughness: 0.4,
  });
  const matBigAirSnow = new THREE.MeshStandardMaterial({
    color: 0xf4f9ff,
    emissive: 0x58c2f5,
    emissiveIntensity: 0.05,
    roughness: 0.36,
  });
  nightMaterials.push({ mat: matBigAirSnow, maxIntensity: 0.65, baseIntensity: 0.04 });

  const matBigAirLed = makeRibbonMat(0x36dcff, 0x80c4ff, 1.2, 0.2, 1.15);

  const deckMesh = new THREE.Mesh(deckGeom, matRampSteel);
  deckMesh.castShadow = true;
  deckMesh.receiveShadow = true;
  rampGroup.add(deckMesh);

  rampGroup.add(new THREE.Mesh(snowTrackGeom, matBigAirSnow));
  rampGroup.add(new THREE.Mesh(leftEdgeGeom, matBigAirLed));
  rampGroup.add(new THREE.Mesh(rightEdgeGeom, matBigAirLed));

  const startTower = new THREE.Mesh(new THREE.BoxGeometry(6.8, 38.5, 6.2), matRampSteel);
  startTower.position.set(0, 19.2, -25);
  startTower.castShadow = true;
  rampGroup.add(startTower);

  const startGlass = new THREE.Mesh(new THREE.BoxGeometry(7.1, 3.4, 6.6), matBigAirLed);
  startGlass.position.set(0, 39.2, -25);
  rampGroup.add(startGlass);

  for (const [pz, ph] of [[-14, 24], [-3, 13.5], [7, 13.8]] as Array<[number, number]>) {
    for (const sx of [-3.4, 3.4]) {
      const pier = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.9, ph, 8), matRampSteel);
      pier.position.set(sx, ph * 0.5, pz);
      rampGroup.add(pier);
    }
  }

  const judgeBox = new THREE.Mesh(new THREE.BoxGeometry(6, 5.5, 10), matGlassCyber);
  judgeBox.position.set(11, 14, 4);
  rampGroup.add(judgeBox);
  const judgeStem = new THREE.Mesh(new THREE.BoxGeometry(3.2, 12, 4.5), matRampSteel);
  judgeStem.position.set(11, 6, 4);
  rampGroup.add(judgeStem);

  sgGroup.add(rampGroup);

  const hyperPts: THREE.Vector2[] = [];
  for (let i = 0; i <= 18; i++) {
    const t = i / 18;
    const y = t * 38;
    const u = (t - 0.68) * 2.15;
    const r = 6.2 * Math.sqrt(1 + u * u * 0.55);
    hyperPts.push(new THREE.Vector2(r, y));
  }
  const coolingGeom = new THREE.LatheGeometry(hyperPts, 28);
  const matCoolingConcrete = new THREE.MeshStandardMaterial({
    color: 0x9b968e,
    roughness: 0.86,
    side: THREE.DoubleSide,
  });
  snowMaterials.push({ mat: matCoolingConcrete, baseColor: new THREE.Color(0x9b968e), factor: 0.45 });

  const coolGlowRingMat = makeRibbonMat(0xff5a32, 0xffb844, 0.65, 1.1, 1.12);
  const coolingCoords: Array<[number, number, number]> = [
    [-20, -14, 1.05],
    [-22, 6, 0.96],
    [-20, 24, 1.0],
    [-6, 26, 0.88],
  ];
  coolingCoords.forEach(([cx, cz, sc]) => {
    const ct = new THREE.Group();
    ct.position.set(cx, 0.1, cz);
    ct.scale.setScalar(sc);
    const shell = new THREE.Mesh(coolingGeom, matCoolingConcrete);
    shell.castShadow = true;
    shell.receiveShadow = true;
    ct.add(shell);

    const ring = new THREE.Mesh(new THREE.TorusGeometry(6.55, 0.36, 8, 28), coolGlowRingMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 26;
    ct.add(ring);

    const rimGlow = new THREE.Mesh(new THREE.TorusGeometry(7.2, 0.26, 8, 28), coolGlowRingMat);
    rimGlow.rotation.x = Math.PI / 2;
    rimGlow.position.y = 37.8;
    ct.add(rimGlow);

    sgGroup.add(ct);
  });

  const bfGroup = new THREE.Group();
  bfGroup.position.set(22, 0.2, 26);
  const matRustSteel = new THREE.MeshStandardMaterial({
    color: 0x624c44,
    metalness: 0.36,
    roughness: 0.56,
    emissive: 0xff6e24,
    emissiveIntensity: 0.03,
  });
  nightMaterials.push({ mat: matRustSteel, maxIntensity: 0.48, baseIntensity: 0.02 });
  const bfMain = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 5.5, 26, 16), matRustSteel);
  bfMain.position.y = 13;
  bfMain.castShadow = true;
  bfGroup.add(bfMain);
  const bfTop = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 3.8, 8, 12), matRustSteel);
  bfTop.position.y = 29;
  bfGroup.add(bfTop);
  sgGroup.add(bfGroup);

  group.add(sgGroup);

  // =========================================================================
  // 7. 北京城市副中心 / 通州运河商务区 (TONGZHOU SUB-CENTER)
  // =========================================================================
  const tzGroup = new THREE.Group();

  const tzPromenade = new THREE.Mesh(new THREE.BoxGeometry(22, 0.8, 148), matPlaza);
  tzPromenade.position.set(1510, 0.25, 110);
  tzPromenade.receiveShadow = true;
  tzGroup.add(tzPromenade);

  const tzWaterfrontLed = makeRibbonMat(0x32ccff, 0xffc65c, 0.55, 0.9, 1.05);
  const tzEdgeLight = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.55, 146), tzWaterfrontLed);
  tzEdgeLight.position.set(1521, 0.92, 110);
  tzGroup.add(tzEdgeLight);

  for (const [tzZ, leanDir] of [[94, 1], [126, -1]] as Array<[number, number]>) {
    const gy = getTerrainHeight(1484, tzZ);
    const sailGrp = new THREE.Group();
    sailGrp.position.set(1484, gy, tzZ);

    const sailMesh = new THREE.Mesh(createWangjingTowerGeometry(9.2, 7.6, 98, leanDir * 0.22), matGlassBlue);
    sailMesh.castShadow = true;
    sailMesh.receiveShadow = true;
    sailGrp.add(sailMesh);

    const spine = new THREE.Mesh(new THREE.BoxGeometry(0.75, 95, 1.1), tzWaterfrontLed);
    spine.position.set(8.6, 48, 0);
    sailGrp.add(spine);

    const crownHalo = new THREE.Mesh(new THREE.TorusGeometry(4.2, 0.36, 8, 24), tzWaterfrontLed);
    crownHalo.rotation.x = Math.PI / 2;
    crownHalo.position.set(0.4, 96.5, 0);
    sailGrp.add(crownHalo);

    addRedStrobe(sailGrp, 0.4, 99.2, 0, leanDir > 0 ? 0 : 1, 0.52);
    tzGroup.add(sailGrp);
  }

  const tzTowers = [
    { x: 1478, z: 62, w: 14, d: 13, h: 78, mat: matGlassGold },
    { x: 1480, z: 158, w: 14, d: 13, h: 82, mat: matGlassCyber },
    { x: 1446, z: 78, w: 15, d: 14, h: 72, mat: matGlassBlue },
    { x: 1446, z: 112, w: 16, d: 14, h: 84, mat: matGlassGold },
    { x: 1444, z: 144, w: 14, d: 13, h: 68, mat: matGlassBlue },
    { x: 1412, z: 108, w: 15, d: 14, h: 60, mat: matGlassFinance },
  ];

  tzTowers.forEach((tw, idx) => {
    const gy = getTerrainHeight(tw.x, tw.z);
    const tGrp = new THREE.Group();
    tGrp.position.set(tw.x, gy, tw.z);

    const shaft = new THREE.Mesh(scaleUVs(new THREE.BoxGeometry(tw.w, tw.h, tw.d), 1.6, tw.h / 17), tw.mat);
    shaft.position.y = tw.h * 0.5;
    shaft.castShadow = true;
    shaft.receiveShadow = true;
    tGrp.add(shaft);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(tw.w - 0.2, 0.5, tw.d - 0.2), matRoofSnowable);
    roof.position.y = tw.h + 0.1;
    tGrp.add(roof);

    addHollowFrame(tGrp, tw.w + 0.4, tw.d + 0.4, tw.h - 0.35, 0.75, 0.4, idx % 2 === 0 ? finBlueRibbon : finGoldRibbon);
    tzGroup.add(tGrp);
  });

  group.add(tzGroup);

  const tmpColor = new THREE.Color();
  const snowWhite = new THREE.Color(0xedf4fb);
  const seasonFoliageColors: Record<Season, number> = {
    spring: 0x5ca856,
    summer: 0x2e7535,
    autumn: 0xd48b28,
    winter: 0x728478,
  };

  return {
    group,
    update(state: UpdateState) {
      const nf = state.nightFactor;
      const t = state.elapsed;
      const nightCurve = nf * nf * (3 - 2 * nf);

      helixGroup.rotation.y = t * 0.45;

      for (let i = 0; i < nightMaterials.length; i++) {
        const item = nightMaterials[i];
        const base = item.baseIntensity ?? 0.02;
        item.mat.emissiveIntensity = base + (item.maxIntensity - base) * nightCurve;
      }

      for (let i = 0; i < animatedRibbons.length; i++) {
        const r = animatedRibbons[i];
        const wave = 0.5 + 0.5 * Math.sin(t * r.speed + r.phase);
        tmpColor.copy(r.colA).lerp(r.colB, wave);
        r.mat.emissive.copy(tmpColor);
        r.mat.emissiveIntensity = 0.04 + nightCurve * r.maxEmissive * (0.72 + 0.28 * wave);
      }

      for (let i = 0; i < beacons.length; i++) {
        const b = beacons[i];
        const blink = Math.sin(t * 3.2 + b.phase) > 0.35 ? 1.0 : 0.08;
        b.mat.emissiveIntensity = (0.3 + nf * 2.2) * blink;
      }
    },
    setSeason(season: Season) {
      const hex = seasonFoliageColors[season];
      for (const fm of foliageMaterials) {
        fm.color.setHex(hex);
      }
    },
    setSnow(amount: number) {
      const a = Math.max(0, Math.min(1, amount));
      for (const sm of snowMaterials) {
        sm.mat.color.copy(sm.baseColor).lerp(snowWhite, a * sm.factor);
      }
    },
    setSubwayXray(on: boolean) {
      for (const m of apronMaterials) {
        m.transparent = on;
        m.opacity = on ? 0.34 : 1.0;
        m.needsUpdate = true;
      }
    },
    dispose() {
      group.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.InstancedMesh) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
          else obj.material.dispose();
        }
      });
    },
  };
}
