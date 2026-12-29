import * as THREE from 'three';
import { getTerrainHeight } from '../../core/worldConfig';
import { createGlazedRoofTexture, createPlazaStoneTexture } from '../../core/textures';
import type { UpdateState } from '../../core/types';
import type { ModernSubmoduleHandle } from './guomaoCBD';

interface StrobeGroup {
  mesh: THREE.InstancedMesh;
  count: number;
  colorOn: THREE.Color;
  colorOff: THREE.Color;
  phaseOffset: number;
}

/**
 * Builds a single sleek parked jetliner group (fuselage, swept wings, tailfin, twin turbofans)
 * using shared geometries & materials (static-merged cleanly at module init).
 */
function createJetlinerMesh(
  fuselageGeom: THREE.BufferGeometry,
  wingGeom: THREE.BufferGeometry,
  tailGeom: THREE.BufferGeometry,
  engineGeom: THREE.BufferGeometry,
  whiteMat: THREE.Material,
  tailMat: THREE.Material,
  metalMat: THREE.Material,
  scale = 1.0
): THREE.Group {
  const plane = new THREE.Group();
  const body = new THREE.Mesh(fuselageGeom, whiteMat);
  body.rotation.x = Math.PI / 2;
  body.position.y = 1.15;
  plane.add(body);

  const wing = new THREE.Mesh(wingGeom, whiteMat);
  wing.position.set(0, 1.0, 0.3);
  plane.add(wing);

  const tail = new THREE.Mesh(tailGeom, tailMat);
  tail.position.set(0, 2.35, -4.6);
  plane.add(tail);

  const hStab = new THREE.Mesh(wingGeom, whiteMat);
  hStab.scale.set(0.38, 0.7, 0.45);
  hStab.position.set(0, 1.2, -4.4);
  plane.add(hStab);

  for (const sx of [-1.7, 1.7]) {
    const eng = new THREE.Mesh(engineGeom, metalMat);
    eng.rotation.x = Math.PI / 2;
    eng.position.set(sx, 0.75, 0.65);
    plane.add(eng);
  }

  plane.scale.setScalar(scale);
  return plane;
}

/**
 * Builds a complete illuminated runway strip (asphalt deck, piano-key thresholds,
 * dashed centerline, edge lights, and pulsing sequential approach rabbit strobes).
 */
function buildRunway(
  parent: THREE.Object3D,
  cx: number,
  cz: number,
  length: number,
  width: number,
  rotY: number,
  matAsphalt: THREE.Material,
  matMarkings: THREE.Material,
  matEdgeLight: THREE.Material,
  strobeGeom: THREE.BufferGeometry,
  strobeGroups: StrobeGroup[],
  phaseOffset: number
): void {
  const rGroup = new THREE.Group();
  rGroup.position.set(cx, 0, cz);
  rGroup.rotation.y = rotY;

  // Asphalt deck cleanly raised above apron (y = 0.36, top = 0.44)
  const deck = new THREE.Mesh(new THREE.BoxGeometry(width, 0.16, length), matAsphalt);
  deck.position.y = 0.36;
  deck.receiveShadow = true;
  rGroup.add(deck);

  // Merged crisp white runway markings (piano-key thresholds + aiming bars + dashed centerline)
  const markPositions: number[] = [];
  const markIndices: number[] = [];
  const pushRect = (rx: number, rz: number, rw: number, rl: number) => {
    const y = 0.48;
    const base = markPositions.length / 3;
    markPositions.push(
      rx - rw * 0.5, y, rz - rl * 0.5,
      rx + rw * 0.5, y, rz - rl * 0.5,
      rx + rw * 0.5, y, rz + rl * 0.5,
      rx - rw * 0.5, y, rz + rl * 0.5
    );
    markIndices.push(base, base + 2, base + 1, base, base + 3, base + 2);
  };

  for (const end of [-1, 1]) {
    const zThresh = end * (length * 0.5 - 8);
    for (let k = -3; k <= 3; k++) {
      if (k === 0) continue;
      pushRect(k * (width * 0.12), zThresh, width * 0.06, 9);
    }
    const zAim = end * (length * 0.5 - 28);
    pushRect(-width * 0.26, zAim, width * 0.14, 12);
    pushRect(width * 0.26, zAim, width * 0.14, 12);
  }

  const dashCount = Math.floor((length - 36) / 16);
  for (let i = 0; i < dashCount; i++) {
    const zPos = -(length * 0.5 - 22) + i * 16;
    pushRect(0, zPos, 0.75, 8.5);
  }

  const markGeom = new THREE.BufferGeometry();
  markGeom.setAttribute('position', new THREE.Float32BufferAttribute(markPositions, 3));
  markGeom.setIndex(markIndices);
  markGeom.computeVertexNormals();
  rGroup.add(new THREE.Mesh(markGeom, matMarkings));

  // Instanced runway edge lights along both edges
  const edgeCountPerSide = Math.max(8, Math.floor(length / 22));
  const edgeInst = new THREE.InstancedMesh(strobeGeom, matEdgeLight, edgeCountPerSide * 2);
  const dummy = new THREE.Object3D();
  let idx = 0;
  for (let i = 0; i < edgeCountPerSide; i++) {
    const zPos = -length * 0.48 + (i / (edgeCountPerSide - 1)) * (length * 0.96);
    for (const side of [-1, 1]) {
      dummy.position.set(side * (width * 0.5 + 0.9), 0.62, zPos);
      dummy.scale.set(0.68, 0.68, 0.68);
      dummy.updateMatrix();
      edgeInst.setMatrixAt(idx++, dummy.matrix);
    }
  }
  edgeInst.instanceMatrix.needsUpdate = true;
  rGroup.add(edgeInst);

  // Sequential Pulsing Approach Strobes ("Rabbit Lights") extending from both runway ends!
  const approachPerEnd = 6;
  const totalStrobes = approachPerEnd * 2;
  const strobeMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const strobeInst = new THREE.InstancedMesh(strobeGeom, strobeMat, totalStrobes);
  const offColor = new THREE.Color(0x283548);
  let sIdx = 0;

  for (const end of [-1, 1]) {
    for (let i = 0; i < approachPerEnd; i++) {
      const distOut = 6 + (approachPerEnd - 1 - i) * 7.5;
      dummy.position.set(0, 0.88, end * (length * 0.5 + distOut));
      dummy.scale.set(1.05, 1.05, 1.05);
      dummy.updateMatrix();
      strobeInst.setMatrixAt(sIdx, dummy.matrix);
      strobeInst.setColorAt(sIdx, offColor);
      sIdx++;
    }
  }
  strobeInst.instanceMatrix.needsUpdate = true;
  if (strobeInst.instanceColor) strobeInst.instanceColor.needsUpdate = true;
  rGroup.add(strobeInst);

  strobeGroups.push({
    mesh: strobeInst,
    count: totalStrobes,
    colorOn: new THREE.Color(0xd8f8ff),
    colorOff: offColor,
    phaseOffset,
  });

  parent.add(rGroup);
}

/** Builds a sleek high-speed "复兴号" (Fuxing) bullet train docked on a rail track */
function createFuxingTrain(
  length: number,
  bodyMat: THREE.Material,
  stripeMat: THREE.Material,
  windowMat: THREE.Material
): THREE.Group {
  const train = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(length, 2.3, 2.2), bodyMat);
  body.position.y = 1.5;
  train.add(body);

  const stripe = new THREE.Mesh(new THREE.BoxGeometry(length + 0.1, 0.35, 2.28), stripeMat);
  stripe.position.y = 1.25;
  train.add(stripe);

  const win = new THREE.Mesh(new THREE.BoxGeometry(length - 1.5, 0.65, 2.26), windowMat);
  win.position.y = 1.9;
  train.add(win);

  for (const dir of [-1, 1]) {
    const nose = new THREE.Mesh(new THREE.ConeGeometry(1.18, 4.2, 10), bodyMat);
    nose.rotation.z = -dir * Math.PI * 0.5;
    nose.position.set(dir * (length * 0.5 + 2.0), 1.35, 0);
    train.add(nose);
  }
  return train;
}

/**
 * Builds Zaha Hadid's signature smooth golden 6-arm Daxing Airport central skylight dome shell
 * with organic undulating radial lobes seamlessly rising into the central oculus.
 */
function createDaxingCentralDomeGeometry(): THREE.BufferGeometry {
  const rSteps = 18;
  const aSteps = 72;
  const positions: number[] = [];
  const indices: number[] = [];
  const pierAngles = [-Math.PI / 2, -0.35, 0.42, Math.PI / 2, 2.72, 3.49];

  for (let ir = 0; ir <= rSteps; ir++) {
    const t = ir / rSteps;
    for (let ia = 0; ia <= aSteps; ia++) {
      const a = (ia / aSteps) * Math.PI * 2;
      let lobe = 0;
      for (const pa of pierAngles) {
        const diff = Math.atan2(Math.sin(a - pa), Math.cos(a - pa));
        lobe += Math.exp(-(diff * diff) / 0.14);
      }
      const maxR = 32 + 18.5 * Math.min(1.2, lobe);
      const r = t * maxR;
      const domeY = 10.6 + 12.6 * Math.cos(t * Math.PI * 0.52) + 1.5 * Math.sin(t * Math.PI) * Math.min(1, lobe);
      positions.push(Math.cos(a) * r, domeY, Math.sin(a) * r);
    }
  }

  const stride = aSteps + 1;
  for (let ir = 0; ir < rSteps; ir++) {
    for (let ia = 0; ia < aSteps; ia++) {
      const v00 = ir * stride + ia;
      const v10 = v00 + 1;
      const v01 = (ir + 1) * stride + ia;
      const v11 = v01 + 1;
      indices.push(v00, v10, v01, v10, v11, v01);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

export function buildAirportsAndHubs(): ModernSubmoduleHandle {
  const group = new THREE.Group();
  group.name = 'AirportsAndHubs';

  const nightMaterials: Array<{ mat: THREE.MeshStandardMaterial; maxIntensity: number; baseIntensity?: number }> = [];
  const beacons: Array<{ mat: THREE.MeshStandardMaterial; phase: number }> = [];
  const radars: THREE.Object3D[] = [];
  const strobeGroups: StrobeGroup[] = [];
  const snowMaterials: Array<{ mat: THREE.MeshStandardMaterial; baseColor: THREE.Color; factor: number }> = [];
  const apronMaterials: THREE.MeshStandardMaterial[] = [];

  const plazaTex = createPlazaStoneTexture();
  const blueRoofTex = createGlazedRoofTexture('blue');

  // Sunlit realistic airport concrete apron (cleanly contrasting against dark asphalt runways!)
  const matApron = new THREE.MeshStandardMaterial({
    color: 0x767d88,
    roughness: 0.88,
    metalness: 0.06,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  apronMaterials.push(matApron);
  snowMaterials.push({ mat: matApron, baseColor: new THREE.Color(0x767d88), factor: 0.45 });

  const matRunway = new THREE.MeshStandardMaterial({
    color: 0x22262e,
    roughness: 0.86,
    metalness: 0.08,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  apronMaterials.push(matRunway);

  const matRunwayMarkings = new THREE.MeshStandardMaterial({
    color: 0xedf3f9,
    emissive: 0xc8daf0,
    emissiveIntensity: 0.04,
    roughness: 0.65,
  });
  nightMaterials.push({ mat: matRunwayMarkings, maxIntensity: 0.35, baseIntensity: 0.03 });

  const matTaxiwayYellow = new THREE.MeshStandardMaterial({
    color: 0xe6b835,
    emissive: 0xc49418,
    emissiveIntensity: 0.04,
    roughness: 0.55,
  });
  nightMaterials.push({ mat: matTaxiwayYellow, maxIntensity: 0.42, baseIntensity: 0.03 });

  const matEdgeLight = new THREE.MeshStandardMaterial({
    color: 0xffe49a,
    emissive: 0xffc448,
    emissiveIntensity: 0.1,
    roughness: 0.22,
  });
  nightMaterials.push({ mat: matEdgeLight, maxIntensity: 1.85, baseIntensity: 0.06 });

  // Radiant Champagne-Gold Anodized Aluminum for Zaha Hadid's Daxing Phoenix!
  // Moderate metalness (0.26) + subtle warm luster so it gleams golden at midday, sunset & night!
  const matPhoenixGold = new THREE.MeshStandardMaterial({
    color: 0xf4cc7a,
    emissive: 0x805616,
    emissiveIntensity: 0.14,
    metalness: 0.26,
    roughness: 0.32,
    side: THREE.DoubleSide,
  });
  nightMaterials.push({ mat: matPhoenixGold, maxIntensity: 0.45, baseIntensity: 0.14 });
  snowMaterials.push({ mat: matPhoenixGold, baseColor: new THREE.Color(0xf4cc7a), factor: 0.48 });

  const matWarmTerminalGlass = new THREE.MeshStandardMaterial({
    color: 0x4b6c8c,
    emissive: 0xffc668,
    emissiveIntensity: 0.08,
    metalness: 0.34,
    roughness: 0.22,
  });
  nightMaterials.push({ mat: matWarmTerminalGlass, maxIntensity: 1.25, baseIntensity: 0.06 });

  const matSkylightGlow = new THREE.MeshStandardMaterial({
    color: 0xfff2cf,
    emissive: 0xffc456,
    emissiveIntensity: 0.16,
    roughness: 0.22,
    metalness: 0.18,
  });
  nightMaterials.push({ mat: matSkylightGlow, maxIntensity: 1.55, baseIntensity: 0.12 });

  const matWhiteConcrete = new THREE.MeshStandardMaterial({
    color: 0xe6eaf0,
    roughness: 0.64,
    metalness: 0.1,
  });
  snowMaterials.push({ mat: matWhiteConcrete, baseColor: new THREE.Color(0xe6eaf0), factor: 0.6 });

  const matSteelSilver = new THREE.MeshStandardMaterial({
    color: 0xb2c0cf,
    metalness: 0.38,
    roughness: 0.32,
  });

  // Shared Jetliner geometries & airline livery materials
  const jetFuselageGeom = new THREE.CylinderGeometry(0.65, 0.52, 11.5, 10);
  const jetWingGeom = new THREE.BoxGeometry(11.0, 0.22, 2.2);
  const jetTailGeom = new THREE.BoxGeometry(0.22, 2.8, 2.0);
  const jetEngineGeom = new THREE.CylinderGeometry(0.32, 0.32, 1.5, 8);
  const matJetWhite = new THREE.MeshStandardMaterial({ color: 0xf4f7fa, roughness: 0.34, metalness: 0.2 });
  const matLiveryRed = new THREE.MeshStandardMaterial({ color: 0xd0222c, roughness: 0.38 });
  const matLiveryBlue = new THREE.MeshStandardMaterial({ color: 0x1a70d0, roughness: 0.38 });
  const matLiveryGold = new THREE.MeshStandardMaterial({ color: 0xd99528, roughness: 0.38 });
  const liveryMats = [matLiveryRed, matLiveryBlue, matLiveryGold];

  const strobeGeom = new THREE.SphereGeometry(0.55, 6, 6);

  const cabMatShared = new THREE.MeshStandardMaterial({
    color: 0x265c6e,
    emissive: 0x3ad8cc,
    emissiveIntensity: 0.08,
    metalness: 0.35,
    roughness: 0.18,
  });
  nightMaterials.push({ mat: cabMatShared, maxIntensity: 1.35, baseIntensity: 0.06 });

  const buildControlTower = (parent: THREE.Object3D, x: number, z: number, height: number, collarMat: THREE.Material, phase: number) => {
    const atc = new THREE.Group();
    atc.position.set(x, 0, z);

    const stem = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 4.4, height * 0.78, 16), matWhiteConcrete);
    stem.position.y = height * 0.39;
    stem.castShadow = true;
    atc.add(stem);

    const collar = new THREE.Mesh(new THREE.CylinderGeometry(5.6, 3.0, height * 0.08, 16), collarMat);
    collar.position.y = height * 0.81;
    atc.add(collar);

    const cab = new THREE.Mesh(new THREE.CylinderGeometry(6.6, 5.4, height * 0.09, 12), cabMatShared);
    cab.position.y = height * 0.89;
    atc.add(cab);

    const cap = new THREE.Mesh(new THREE.CylinderGeometry(4.5, 6.8, height * 0.05, 12), matWhiteConcrete);
    cap.position.y = height * 0.96;
    atc.add(cap);

    // Rotating surface radar dish (marked dynamic so static merger preserves rotation!)
    const radarGroup = new THREE.Group();
    radarGroup.userData.dynamic = true;
    radarGroup.position.y = height * 1.01;
    radarGroup.add(new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.9, 1.1), matSteelSilver));
    atc.add(radarGroup);
    radars.push(radarGroup);

    const bMat = new THREE.MeshStandardMaterial({ color: 0xff2222, emissive: 0xff1a1a, emissiveIntensity: 0.3 });
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.65, 8, 8), bMat);
    bulb.position.y = height * 1.05;
    atc.add(bulb);
    beacons.push({ mat: bMat, phase });

    parent.add(atc);
  };

  // =========================================================================
  // 1. 北京大兴国际机场 (DAXING INTERNATIONAL AIRPORT — Zaha Hadid Radiant Golden Phoenix!)
  // =========================================================================
  const daxingGroup = new THREE.Group();
  const dxX = 120;
  const dxZ = 1850;
  daxingGroup.position.set(dxX, getTerrainHeight(dxX, dxZ), dxZ);

  // Cleanly offset octagonal apron pad matching aviation geometry (cleanly above terrain y=0.06)
  const dxApron = new THREE.Mesh(new THREE.CylinderGeometry(162, 165, 0.22, 48), matApron);
  dxApron.position.set(0, 0.20, 12);
  dxApron.receiveShadow = true;
  daxingGroup.add(dxApron);

  // Crisp perimeter yellow taxiway guidance ring around Daxing apron
  const dxTaxiRing = new THREE.Mesh(new THREE.RingGeometry(144, 145.6, 56), matTaxiwayYellow);
  dxTaxiRing.rotation.x = -Math.PI / 2;
  dxTaxiRing.position.set(0, 0.34, 12);
  daxingGroup.add(dxTaxiRing);

  // Zaha Hadid Sweeping Golden Central Dome Shell ("凤凰之心")
  const dxDome = new THREE.Mesh(createDaxingCentralDomeGeometry(), matPhoenixGold);
  dxDome.castShadow = true;
  dxDome.receiveShadow = true;
  daxingGroup.add(dxDome);

  const dxCoreGlass = new THREE.Mesh(new THREE.CylinderGeometry(35, 37, 11.5, 36), matWarmTerminalGlass);
  dxCoreGlass.position.y = 5.8;
  daxingGroup.add(dxCoreGlass);

  // Radiant 6-petal central skylight oculus + 6 curved radial golden skylight ribs flowing down the dome!
  const dxOculus = new THREE.Mesh(new THREE.CylinderGeometry(11.5, 13.5, 1.2, 6), matSkylightGlow);
  dxOculus.position.y = 22.8;
  daxingGroup.add(dxOculus);

  const phoenixPiers = [
    { angle: -Math.PI / 2, len: 68, isLandside: true },
    { angle: -0.35, len: 112, isLandside: false },
    { angle: 0.42, len: 118, isLandside: false },
    { angle: Math.PI / 2, len: 122, isLandside: false },
    { angle: 2.72, len: 118, isLandside: false },
    { angle: 3.49, len: 112, isLandside: false },
  ];

  let jetCount = 0;
  phoenixPiers.forEach((pier) => {
    const pGroup = new THREE.Group();
    pGroup.rotation.y = -pier.angle;

    const bodyLen = pier.len - 24;
    const midX = 24 + bodyLen * 0.5;
    const widthBase = pier.isLandside ? 22 : 16;

    // Radial glowing skylight rib streaming smoothly down the Phoenix dome into each pier!
    const domeRib = new THREE.Mesh(new THREE.BoxGeometry(34, 1.0, 2.4), matSkylightGlow);
    domeRib.position.set(22, 16.8, 0);
    domeRib.rotation.z = -0.31;
    pGroup.add(domeRib);

    const glassWing = new THREE.Mesh(new THREE.BoxGeometry(bodyLen, 9.2, widthBase * 0.78), matWarmTerminalGlass);
    glassWing.position.set(midX, 4.7, 0);
    glassWing.castShadow = true;
    glassWing.receiveShadow = true;
    pGroup.add(glassWing);

    // Sculpted arched golden Phoenix canopy roof with stepped aerodynamic ribs
    const roofCanopy = new THREE.Mesh(new THREE.BoxGeometry(bodyLen + 8, 2.0, widthBase * 1.08), matPhoenixGold);
    roofCanopy.position.set(midX + 2, 10.2, 0);
    roofCanopy.castShadow = true;
    pGroup.add(roofCanopy);

    const roofRidge = new THREE.Mesh(new THREE.BoxGeometry(bodyLen + 4, 1.2, widthBase * 0.62), matPhoenixGold);
    roofRidge.position.set(midX + 1, 11.4, 0);
    pGroup.add(roofRidge);

    const tipCap = new THREE.Mesh(new THREE.CylinderGeometry(widthBase * 0.54, widthBase * 0.5, 2.0, 16), matPhoenixGold);
    tipCap.position.set(pier.len + 3, 10.2, 0);
    pGroup.add(tipCap);

    const tipGlass = new THREE.Mesh(new THREE.CylinderGeometry(widthBase * 0.39, widthBase * 0.41, 9.2, 16), matWarmTerminalGlass);
    tipGlass.position.set(pier.len + 2, 4.7, 0);
    pGroup.add(tipGlass);

    // Radiant continuous skylight spine + luminous side eave strips
    const spineLight = new THREE.Mesh(new THREE.BoxGeometry(bodyLen + 4, 0.75, 2.8), matSkylightGlow);
    spineLight.position.set(midX, 12.1, 0);
    pGroup.add(spineLight);

    if (!pier.isLandside) {
      for (const dist of [54, 86]) {
        for (const side of [-1, 1]) {
          const bridge = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.0, 9.5), matSteelSilver);
          bridge.position.set(dist, 4.2, side * (widthBase * 0.5 + 3.2));
          pGroup.add(bridge);

          const plane = createJetlinerMesh(
            jetFuselageGeom, jetWingGeom, jetTailGeom, jetEngineGeom,
            matJetWhite, liveryMats[jetCount % liveryMats.length], matSteelSilver, 1.15
          );
          plane.position.set(dist, 0.32, side * (widthBase * 0.5 + 13.5));
          plane.rotation.y = side > 0 ? Math.PI : 0;
          pGroup.add(plane);
          jetCount++;
        }
      }
    } else {
      for (const levelY of [4.8, 8.8]) {
        const viaduct = new THREE.Mesh(new THREE.BoxGeometry(10, 1.0, 74), matWhiteConcrete);
        viaduct.position.set(pier.len + 8, levelY, 0);
        pGroup.add(viaduct);
      }
      for (let zOff = -30; zOff <= 30; zOff += 15) {
        const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.2, 8.8, 8), matWhiteConcrete);
        pillar.position.set(pier.len + 8, 4.4, zOff);
        pGroup.add(pillar);
      }
    }

    daxingGroup.add(pGroup);
  });

  buildControlTower(daxingGroup, -68, -78, 56, matPhoenixGold, 0.3);

  buildRunway(daxingGroup, -185, 22, 370, 14, 0, matRunway, matRunwayMarkings, matEdgeLight, strobeGeom, strobeGroups, 0.0);
  buildRunway(daxingGroup, -230, 36, 350, 14, 0, matRunway, matRunwayMarkings, matEdgeLight, strobeGeom, strobeGroups, 1.3);
  buildRunway(daxingGroup, 182, 24, 370, 14, 0, matRunway, matRunwayMarkings, matEdgeLight, strobeGeom, strobeGroups, 2.6);
  buildRunway(daxingGroup, 50, 246, 360, 14, Math.PI / 2, matRunway, matRunwayMarkings, matEdgeLight, strobeGeom, strobeGroups, 3.9);

  for (const tz of [-65, 35, 130]) {
    const twW = new THREE.Mesh(new THREE.BoxGeometry(92, 0.14, 8), matRunway);
    twW.position.set(-148, 0.34, tz);
    daxingGroup.add(twW);
    const twE = new THREE.Mesh(new THREE.BoxGeometry(78, 0.14, 8), matRunway);
    twE.position.set(145, 0.34, tz);
    daxingGroup.add(twE);
  }

  group.add(daxingGroup);

  // =========================================================================
  // 2. 北京首都国际机场 T3 (CAPITAL AIRPORT T3 — Norman Foster Crimson & Gold Dragon!)
  // =========================================================================
  const capGroup = new THREE.Group();
  const cpX = 1340;
  const cpZ = -1240;
  capGroup.position.set(cpX, getTerrainHeight(cpX, cpZ), cpZ);

  // Sunlit concrete apron cleanly above terrain tarmac pad (y = 0.20)
  const capApron = new THREE.Mesh(new THREE.BoxGeometry(224, 0.22, 316), matApron);
  capApron.position.y = 0.20;
  capApron.receiveShadow = true;
  capGroup.add(capApron);

  // Radiant Imperial Crimson Lacquer Roof with Gold Trim!
  const matDragonCrimson = new THREE.MeshStandardMaterial({
    color: 0xd43528,
    emissive: 0x701610,
    emissiveIntensity: 0.08,
    metalness: 0.22,
    roughness: 0.34,
  });
  nightMaterials.push({ mat: matDragonCrimson, maxIntensity: 0.56, baseIntensity: 0.08 });
  snowMaterials.push({ mat: matDragonCrimson, baseColor: new THREE.Color(0xd43528), factor: 0.48 });

  // T3C Main Terminal Hall (South Dragon Head)
  const t3cGlass = new THREE.Mesh(new THREE.CylinderGeometry(24, 42, 12, 3), matWarmTerminalGlass);
  t3cGlass.rotation.y = Math.PI;
  t3cGlass.scale.set(1.28, 1, 1.05);
  t3cGlass.position.set(0, 6.2, 68);
  t3cGlass.castShadow = true;
  capGroup.add(t3cGlass);

  const t3cRoof = new THREE.Mesh(new THREE.CylinderGeometry(28, 48, 2.8, 3), matDragonCrimson);
  t3cRoof.rotation.y = Math.PI;
  t3cRoof.scale.set(1.32, 1, 1.08);
  t3cRoof.position.set(0, 13.4, 68);
  t3cRoof.castShadow = true;
  capGroup.add(t3cRoof);

  // Golden eaves trim lining the triangular T3C dragon roof
  const t3cGoldTrim = new THREE.Mesh(new THREE.CylinderGeometry(28.5, 48.6, 0.75, 3), matPhoenixGold);
  t3cGoldTrim.rotation.y = Math.PI;
  t3cGoldTrim.scale.set(1.32, 1, 1.08);
  t3cGoldTrim.position.set(0, 12.1, 68);
  capGroup.add(t3cGoldTrim);

  for (let i = -3; i <= 3; i++) {
    const ribLen = 48 - Math.abs(i) * 5;
    const rib = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.7, ribLen), matSkylightGlow);
    rib.position.set(i * 6.5, 14.9, 68);
    capGroup.add(rib);
  }

  const t3Viaduct = new THREE.Mesh(new THREE.BoxGeometry(86, 1.2, 11), matWhiteConcrete);
  t3Viaduct.position.set(0, 6.0, 112);
  capGroup.add(t3Viaduct);

  // T3D Middle Concourse
  const t3dGlass = new THREE.Mesh(new THREE.BoxGeometry(66, 9.5, 15), matWarmTerminalGlass);
  t3dGlass.position.set(0, 4.8, 2);
  capGroup.add(t3dGlass);
  const t3dRoof = new THREE.Mesh(new THREE.BoxGeometry(74, 2.0, 20), matDragonCrimson);
  t3dRoof.position.set(0, 10.5, 2);
  t3dRoof.castShadow = true;
  capGroup.add(t3dRoof);
  const t3dGoldTrim = new THREE.Mesh(new THREE.BoxGeometry(74.8, 0.65, 20.6), matPhoenixGold);
  t3dGoldTrim.position.set(0, 9.6, 2);
  capGroup.add(t3dGoldTrim);
  const t3dSkylight = new THREE.Mesh(new THREE.BoxGeometry(68, 0.7, 3.0), matSkylightGlow);
  t3dSkylight.position.set(0, 11.7, 2);
  capGroup.add(t3dSkylight);

  // T3E International Y-Shaped Dragon Tail Concourse
  const t3eSpineGlass = new THREE.Mesh(new THREE.BoxGeometry(16, 10, 48), matWarmTerminalGlass);
  t3eSpineGlass.position.set(0, 5.1, -60);
  capGroup.add(t3eSpineGlass);
  const t3eSpineRoof = new THREE.Mesh(new THREE.BoxGeometry(22, 2.2, 54), matDragonCrimson);
  t3eSpineRoof.position.set(0, 11.0, -60);
  capGroup.add(t3eSpineRoof);

  for (const side of [-1, 1]) {
    const arm = new THREE.Group();
    arm.position.set(0, 0, -76);
    arm.rotation.y = side * 0.52;
    const armGlass = new THREE.Mesh(new THREE.BoxGeometry(46, 9.5, 13), matWarmTerminalGlass);
    armGlass.position.set(side * 24, 4.8, 0);
    arm.add(armGlass);
    const armRoof = new THREE.Mesh(new THREE.BoxGeometry(52, 2.0, 17), matDragonCrimson);
    armRoof.position.set(side * 25, 10.4, 0);
    armRoof.castShadow = true;
    arm.add(armRoof);
    const armGold = new THREE.Mesh(new THREE.BoxGeometry(52.6, 0.6, 17.6), matPhoenixGold);
    armGold.position.set(side * 25, 9.5, 0);
    arm.add(armGold);
    const armLight = new THREE.Mesh(new THREE.BoxGeometry(46, 0.65, 2.4), matSkylightGlow);
    armLight.position.set(side * 24, 11.6, 0);
    arm.add(armLight);
    capGroup.add(arm);
  }

  const apmBridge = new THREE.Mesh(new THREE.BoxGeometry(7.5, 3.6, 132), matSteelSilver);
  apmBridge.position.set(0, 5.2, 4);
  capGroup.add(apmBridge);

  buildControlTower(capGroup, -48, 22, 52, matDragonCrimson, 1.8);

  buildRunway(capGroup, -92, 0, 306, 13, 0, matRunway, matRunwayMarkings, matEdgeLight, strobeGeom, strobeGroups, 0.7);
  buildRunway(capGroup, 92, 0, 306, 13, 0, matRunway, matRunwayMarkings, matEdgeLight, strobeGeom, strobeGroups, 2.2);

  const capJetPositions: Array<[number, number, number]> = [
    [-46, 62, Math.PI / 2], [-44, 82, Math.PI / 2], [46, 62, -Math.PI / 2], [44, 82, -Math.PI / 2],
    [-46, 2, Math.PI / 2], [46, 2, -Math.PI / 2],
    [-26, -42, Math.PI / 2], [26, -42, -Math.PI / 2],
    [-38, -88, 0.5], [-52, -104, 0.5], [38, -88, -0.5], [52, -104, -0.5],
    [-26, -110, Math.PI], [26, -110, Math.PI],
  ];
  capJetPositions.forEach(([jx, jz, rot], idx) => {
    const plane = createJetlinerMesh(
      jetFuselageGeom, jetWingGeom, jetTailGeom, jetEngineGeom,
      matJetWhite, liveryMats[idx % liveryMats.length], matSteelSilver, 1.05
    );
    plane.position.set(jx, 0.34, jz);
    plane.rotation.y = rot;
    capGroup.add(plane);
  });

  group.add(capGroup);

  // =========================================================================
  // 3. 北京南站 (BEIJING SOUTH RAILWAY STATION — Oval Flying-Saucer High-Speed Hub!)
  // =========================================================================
  const southGroup = new THREE.Group();
  const bsX = -85;
  const bsZ = 460;
  southGroup.position.set(bsX, getTerrainHeight(bsX, bsZ), bsZ);

  const matStationPlaza = new THREE.MeshStandardMaterial({
    color: 0xcbc6be,
    map: plazaTex.map,
    roughness: 0.84,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  apronMaterials.push(matStationPlaza);
  snowMaterials.push({ mat: matStationPlaza, baseColor: new THREE.Color(0xcbc6be), factor: 0.65 });

  const bsPlaza = new THREE.Mesh(new THREE.CylinderGeometry(52, 54, 0.5, 44), matStationPlaza);
  bsPlaza.scale.set(1.1, 1, 0.85);
  bsPlaza.position.y = 0.1;
  bsPlaza.receiveShadow = true;
  southGroup.add(bsPlaza);

  const bsGlass = new THREE.Mesh(new THREE.CylinderGeometry(33, 35, 11.5, 44), matWarmTerminalGlass);
  bsGlass.scale.set(1.22, 1, 0.72);
  bsGlass.position.y = 6.0;
  bsGlass.castShadow = true;
  southGroup.add(bsGlass);

  const bsRoofLower = new THREE.Mesh(new THREE.CylinderGeometry(39, 43, 2.2, 48), matSteelSilver);
  bsRoofLower.scale.set(1.25, 1, 0.75);
  bsRoofLower.position.y = 12.6;
  bsRoofLower.castShadow = true;
  southGroup.add(bsRoofLower);

  const bsRoofMid = new THREE.Mesh(new THREE.CylinderGeometry(28, 35, 2.6, 48), matWhiteConcrete);
  bsRoofMid.scale.set(1.22, 1, 0.72);
  bsRoofMid.position.y = 15.0;
  southGroup.add(bsRoofMid);

  const bsRoofCrown = new THREE.Mesh(new THREE.CylinderGeometry(14, 24, 1.8, 44), matSkylightGlow);
  bsRoofCrown.scale.set(1.22, 1, 0.72);
  bsRoofCrown.position.y = 17.1;
  southGroup.add(bsRoofCrown);

  const bsRimMat = new THREE.MeshStandardMaterial({
    color: 0x98dcff,
    emissive: 0x3ab8ff,
    emissiveIntensity: 0.06,
    roughness: 0.24,
  });
  nightMaterials.push({ mat: bsRimMat, maxIntensity: 1.25, baseIntensity: 0.04 });
  const bsRim = new THREE.Mesh(new THREE.TorusGeometry(42.2, 0.52, 8, 56), bsRimMat);
  bsRim.rotation.x = Math.PI / 2;
  bsRim.scale.set(1.25, 0.75, 1);
  bsRim.position.y = 12.2;
  southGroup.add(bsRim);

  const matRailBed = new THREE.MeshStandardMaterial({ color: 0x3a3e45, roughness: 0.9 });
  const matTrainBody = new THREE.MeshStandardMaterial({ color: 0xf2f5f8, metalness: 0.25, roughness: 0.28 });
  const matTrainCrimson = new THREE.MeshStandardMaterial({ color: 0xc9262e, roughness: 0.35 });
  const matTrainGold = new THREE.MeshStandardMaterial({ color: 0xd9a132, metalness: 0.3, roughness: 0.32 });
  const matTrainWin = new THREE.MeshStandardMaterial({
    color: 0x1c2836,
    emissive: 0xffd680,
    emissiveIntensity: 0.06,
  });
  nightMaterials.push({ mat: matTrainWin, maxIntensity: 1.2, baseIntensity: 0.04 });

  const railBedS = new THREE.Mesh(new THREE.BoxGeometry(114, 0.3, 28), matRailBed);
  railBedS.position.set(0, 0.32, 0);
  southGroup.add(railBedS);

  const trainPositions: Array<[number, number, boolean]> = [
    [-44, -9, true], [-42, 9, false], [44, -9, false], [42, 9, true],
  ];
  trainPositions.forEach(([tx, tz, isGold]) => {
    const train = createFuxingTrain(22, matTrainBody, isGold ? matTrainGold : matTrainCrimson, matTrainWin);
    train.position.set(tx, 0.45, tz);
    southGroup.add(train);
  });

  group.add(southGroup);

  // =========================================================================
  // 4. 北京西站 (BEIJING WEST RAILWAY STATION — Grand Chinese Gate-Pavilion Arch & Clock Tower!)
  // =========================================================================
  const westGroup = new THREE.Group();
  const bwX = -455;
  const bwZ = 145;
  westGroup.position.set(bwX, getTerrainHeight(bwX, bwZ), bwZ);

  const bwPlaza = new THREE.Mesh(new THREE.BoxGeometry(102, 0.5, 76), matStationPlaza);
  bwPlaza.position.y = 0.1;
  bwPlaza.receiveShadow = true;
  westGroup.add(bwPlaza);

  const matLimestone = new THREE.MeshStandardMaterial({
    color: 0xdcd4c8,
    roughness: 0.74,
    metalness: 0.06,
  });
  snowMaterials.push({ mat: matLimestone, baseColor: new THREE.Color(0xdcd4c8), factor: 0.55 });

  const matPavilionRoof = new THREE.MeshStandardMaterial({
    color: 0x3b6ca8,
    map: blueRoofTex.map,
    bumpMap: blueRoofTex.bumpMap,
    bumpScale: 0.2,
    roughness: 0.48,
    metalness: 0.16,
  });
  snowMaterials.push({ mat: matPavilionRoof, baseColor: new THREE.Color(0x3b6ca8), factor: 0.7 });

  for (const side of [-1, 1]) {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(31, 16.5, 22), matLimestone);
    wing.position.set(side * 26.5, 8.5, 6);
    wing.castShadow = true;
    wing.receiveShadow = true;
    westGroup.add(wing);

    const wingGlass = new THREE.Mesh(new THREE.BoxGeometry(27, 9.5, 22.6), matWarmTerminalGlass);
    wingGlass.position.set(side * 26.5, 8.8, 6);
    westGroup.add(wingGlass);

    const turretBase = new THREE.Mesh(new THREE.BoxGeometry(11, 5.5, 11), matLimestone);
    turretBase.position.set(side * 36, 19.2, 6);
    westGroup.add(turretBase);

    const turretRoof = new THREE.Mesh(new THREE.ConeGeometry(9.2, 5.2, 4), matPavilionRoof);
    turretRoof.rotation.y = Math.PI / 4;
    turretRoof.position.set(side * 36, 24.4, 6);
    westGroup.add(turretRoof);
  }

  for (const side of [-1, 1]) {
    const pier = new THREE.Mesh(new THREE.BoxGeometry(6.5, 22, 22), matLimestone);
    pier.position.set(side * 9.5, 11, 6);
    pier.castShadow = true;
    westGroup.add(pier);
  }
  const archLintel = new THREE.Mesh(new THREE.BoxGeometry(26, 9.5, 22), matLimestone);
  archLintel.position.set(0, 19.5, 6);
  archLintel.castShadow = true;
  westGroup.add(archLintel);

  const archGlow = new THREE.Mesh(new THREE.BoxGeometry(12.5, 13.5, 18), matWarmTerminalGlass);
  archGlow.position.set(0, 7.2, 6);
  westGroup.add(archGlow);

  const clockTower = new THREE.Mesh(new THREE.BoxGeometry(16, 10, 16), matLimestone);
  clockTower.position.set(0, 29, 6);
  clockTower.castShadow = true;
  westGroup.add(clockTower);

  const clockGlowMat = new THREE.MeshStandardMaterial({
    color: 0xfff2cf,
    emissive: 0xffc458,
    emissiveIntensity: 0.14,
    roughness: 0.24,
  });
  nightMaterials.push({ mat: clockGlowMat, maxIntensity: 1.45, baseIntensity: 0.08 });
  for (const sideZ of [-1, 1]) {
    const clockFace = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.2, 0.5, 24), clockGlowMat);
    clockFace.rotation.x = Math.PI / 2;
    clockFace.position.set(0, 29.2, 6 + sideZ * 8.1);
    westGroup.add(clockFace);
  }

  const mainLowerEave = new THREE.Mesh(new THREE.ConeGeometry(16.5, 5.2, 4), matPavilionRoof);
  mainLowerEave.rotation.y = Math.PI / 4;
  mainLowerEave.position.set(0, 35.8, 6);
  mainLowerEave.castShadow = true;
  westGroup.add(mainLowerEave);

  const mainUpperEave = new THREE.Mesh(new THREE.ConeGeometry(11.8, 6.2, 4), matPavilionRoof);
  mainUpperEave.rotation.y = Math.PI / 4;
  mainUpperEave.position.set(0, 40.5, 6);
  mainUpperEave.castShadow = true;
  westGroup.add(mainUpperEave);

  const finial = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.9, 4.2, 8), matPhoenixGold);
  finial.position.set(0, 45.2, 6);
  westGroup.add(finial);

  const bwRailBed = new THREE.Mesh(new THREE.BoxGeometry(96, 0.3, 24), matRailBed);
  bwRailBed.position.set(0, 0.32, -20);
  westGroup.add(bwRailBed);
  for (const cz of [-14, -26]) {
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(84, 0.8, 6.5), matSteelSilver);
    canopy.position.set(0, 6.2, cz);
    westGroup.add(canopy);
  }
  const westTrain1 = createFuxingTrain(24, matTrainBody, matTrainCrimson, matTrainWin);
  westTrain1.position.set(-22, 0.45, -20);
  westGroup.add(westTrain1);
  const westTrain2 = createFuxingTrain(24, matTrainBody, matTrainGold, matTrainWin);
  westTrain2.position.set(22, 0.45, -20);
  westGroup.add(westTrain2);

  group.add(westGroup);

  const snowWhite = new THREE.Color(0xedf4fb);
  const tmpStrobeColor = new THREE.Color();

  return {
    group,
    update(state: UpdateState) {
      const nf = state.nightFactor;
      const t = state.elapsed;
      const nightCurve = nf * nf * (3 - 2 * nf);

      for (let i = 0; i < nightMaterials.length; i++) {
        const item = nightMaterials[i];
        const base = item.baseIntensity ?? 0.02;
        item.mat.emissiveIntensity = base + (item.maxIntensity - base) * nightCurve;
      }

      for (let i = 0; i < radars.length; i++) {
        radars[i].rotation.y = t * (1.6 + i * 0.25);
      }

      for (let i = 0; i < beacons.length; i++) {
        const b = beacons[i];
        const blink = Math.sin(t * 3.4 + b.phase) > 0.3 ? 1.0 : 0.08;
        b.mat.emissiveIntensity = (0.3 + nf * 2.2) * blink;
      }

      for (let g = 0; g < strobeGroups.length; g++) {
        const sg = strobeGroups[g];
        const perEnd = sg.count / 2;
        const activeSlot = Math.floor((t * 8.5 + sg.phaseOffset * 2.0) % perEnd);
        for (let i = 0; i < sg.count; i++) {
          const slot = i % perEnd;
          const isActive = slot === activeSlot;
          if (isActive && nf > 0.12) {
            tmpStrobeColor.copy(sg.colorOff).lerp(sg.colorOn, 0.45 + 0.55 * nf);
            sg.mesh.setColorAt(i, tmpStrobeColor);
          } else {
            sg.mesh.setColorAt(i, sg.colorOff);
          }
        }
        if (sg.mesh.instanceColor) sg.mesh.instanceColor.needsUpdate = true;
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
        m.opacity = on ? 0.32 : 1.0;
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
