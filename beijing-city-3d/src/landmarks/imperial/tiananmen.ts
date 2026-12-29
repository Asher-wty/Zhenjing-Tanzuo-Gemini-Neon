import * as THREE from 'three';
import { LANDMARK_MAP } from '../../core/worldConfig';
import {
  addMarbleBalustradeRect,
  createArchedMarbleBridge,
  createGateBastion,
  createHuabiao,
  createImperialHall,
  createImperialRoof,
  createMagnoliaLamp,
  createStoneLion,
  createSumeruTerrace,
  type ImperialContext,
} from './helpers';

/** Generates crisp procedural Five-Star Red Flag CanvasTexture */
function createNationalFlagTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 170;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#de2910';
  ctx.fillRect(0, 0, 256, 170);

  const drawStar = (cx: number, cy: number, r: number, rot = -Math.PI / 2) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    ctx.fillStyle = '#ffde00';
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const rad = i % 2 === 0 ? r : r * 0.39;
      const a = (i * Math.PI) / 5;
      if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
      else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };

  drawStar(42, 42, 22);
  drawStar(84, 20, 7.5, 0.3);
  drawStar(99, 36, 7.5, 0.7);
  drawStar(99, 57, 7.5, 1.1);
  drawStar(84, 73, 7.5, 1.5);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Generates Tiananmen ceremonial crimson plaques & central frame graphic */
function createTiananmenPlaqueTexture(text: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 96;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#a81814';
  ctx.fillRect(0, 0, 512, 96);
  ctx.strokeStyle = '#e8c152';
  ctx.lineWidth = 6;
  ctx.strokeRect(5, 5, 502, 86);
  ctx.fillStyle = '#f8e6b4';
  ctx.font = 'bold 42px "Noto Serif SC", "PingFang SC", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 50);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds Tiananmen Rostrum, Golden Water Bridges, Tiananmen Square
 * (Flagpole, People's Heroes Monument, Mao Mausoleum, Great Hall of the People,
 * National Museum), Zhengyangmen Gate & Arrow Tower, and Yongdingmen Gate.
 */
export function buildTiananmenAndSquare(ctx: ImperialContext): THREE.Group {
  const root = new THREE.Group();
  root.name = 'imperial-tiananmen-square';

  // ==========================================================================
  // 1. TIANANMEN ROSTRUM (天安门城楼) — anchored near LANDMARK_MAP['tiananmen'] (0,0,-28)
  // ==========================================================================
  const tiananmen = new THREE.Group();
  const tamPos = LANDMARK_MAP.tiananmen.position;
  // Center main podium slightly north of -28 (-31) so Golden Water Bridges fit north of Chang'an Ave
  tiananmen.position.set(tamPos[0], tamPos[1], -31);

  const podiumH = 8.4;
  const podium = createGateBastion(ctx, {
    width: 50,
    depth: 13.5,
    height: podiumH,
    arches: 5,
    material: ctx.materials.crimsonWall,
    parapet: true,
    parapetCrenellations: false,
    marbleBase: true,
  });
  tiananmen.add(podium);

  // Monumental 2-story double-eaved golden Xieshan Rostrum Pavilion atop podium
  const rostrumHall = createImperialHall(ctx, {
    width: 37,
    depth: 10.6,
    wallHeight: 5.8,
    roofHeight: 6.4,
    roofStyle: 'xieshan',
    roofColor: 'gold',
    doubleEave: true,
    bays: 9,
    plinthHeight: 0.9,
    lanterns: true,
    windows: true,
  });
  rostrumHall.position.y = podiumH;
  tiananmen.add(rostrumHall);

  // Iconic central ceremonial gilded frame & twin plaques tilted flush on battered south podium face
  const tamBatter = Math.min(1.6, podiumH * 0.14);
  const tamPitch = -Math.atan2(tamBatter, podiumH);
  const plaqueY = 6.1;
  const plaqueZ = 13.5 * 0.5 - (tamBatter / podiumH) * plaqueY + 0.16;

  const frameOuter = new THREE.Mesh(
    new THREE.BoxGeometry(3.4, 3.8, 0.24),
    ctx.materials.goldOrnament
  );
  frameOuter.position.set(0, plaqueY, plaqueZ);
  frameOuter.rotation.x = tamPitch;
  tiananmen.add(frameOuter);

  const frameInner = new THREE.Mesh(
    new THREE.BoxGeometry(2.9, 3.3, 0.28),
    ctx.materials.crimsonDark
  );
  frameInner.position.set(0, plaqueY, plaqueZ + 0.02);
  frameInner.rotation.x = tamPitch;
  tiananmen.add(frameInner);

  // Flanking twin ceremonial plaques
  const leftPlaqueTex = createTiananmenPlaqueTexture('中华人民共和国万岁');
  const rightPlaqueTex = createTiananmenPlaqueTexture('世界人民大团结万岁');
  const leftPlaqueMat = new THREE.MeshStandardMaterial({
    map: leftPlaqueTex,
    emissive: new THREE.Color(0xffb55a),
    emissiveMap: leftPlaqueTex,
    emissiveIntensity: 0.05,
    roughness: 0.45,
  });
  const rightPlaqueMat = new THREE.MeshStandardMaterial({
    map: rightPlaqueTex,
    emissive: new THREE.Color(0xffb55a),
    emissiveMap: rightPlaqueTex,
    emissiveIntensity: 0.05,
    roughness: 0.45,
  });
  ctx.disposables.push(leftPlaqueTex, rightPlaqueTex, leftPlaqueMat, rightPlaqueMat);
  ctx.registerEmissive(leftPlaqueMat, 0.04, 0.52);
  ctx.registerEmissive(rightPlaqueMat, 0.04, 0.52);

  const leftPlaque = new THREE.Mesh(new THREE.BoxGeometry(11.6, 2.0, 0.22), leftPlaqueMat);
  leftPlaque.position.set(-14.2, plaqueY, plaqueZ);
  leftPlaque.rotation.x = tamPitch;
  tiananmen.add(leftPlaque);

  const rightPlaque = new THREE.Mesh(new THREE.BoxGeometry(11.6, 2.0, 0.22), rightPlaqueMat);
  rightPlaque.position.set(14.2, plaqueY, plaqueZ);
  rightPlaque.rotation.x = tamPitch;
  tiananmen.add(rightPlaque);

  // Iconic grand red palace lanterns hung along the Tiananmen front balcony
  const tamLanternGeo = new THREE.SphereGeometry(0.68, 10, 8);
  tamLanternGeo.scale(0.88, 1.15, 0.88);
  ctx.disposables.push(tamLanternGeo);
  for (let i = 0; i < 8; i++) {
    const lx = -15.5 + (31 * i) / 7;
    const lan = new THREE.Mesh(tamLanternGeo, ctx.materials.lanternRed);
    lan.position.set(lx, podiumH + 5.2, 5.8);
    tiananmen.add(lan);
  }

  // East & West Ceremonial Viewing Stands (东西观礼台)
  for (const side of [-1, 1]) {
    const stand = new THREE.Group();
    stand.position.set(side * 36.5, 0, 2.5);
    for (let step = 0; step < 3; step++) {
      const sh = 1.2 + step * 1.15;
      const tier = new THREE.Mesh(
        new THREE.BoxGeometry(18, sh, 2.5),
        step === 0 ? ctx.materials.whiteMarble : ctx.materials.crimsonWall
      );
      tier.position.set(0, sh * 0.5, -step * 2.1);
      tier.castShadow = true;
      tier.receiveShadow = true;
      stand.add(tier);
    }
    const frontRail = new THREE.Mesh(
      new THREE.BoxGeometry(18.2, 0.95, 0.32),
      ctx.materials.carvedMarble
    );
    frontRail.position.set(0, 1.65, 1.1);
    stand.add(frontRail);
    tiananmen.add(stand);
  }

  // Twin pairs of carved white marble Huabiao (华表) & Guardian Stone Lions (石狮)
  for (const sx of [-1, 1]) {
    const frontHuabiao = createHuabiao(ctx, 9.6);
    frontHuabiao.position.set(sx * 10.2, 0, 8.8);
    tiananmen.add(frontHuabiao);

    const rearHuabiao = createHuabiao(ctx, 9.4);
    rearHuabiao.position.set(sx * 10.2, 0, -8.5);
    tiananmen.add(rearHuabiao);

    const lion = createStoneLion(ctx, 1.05);
    lion.position.set(sx * 6.8, 0, 9.2);
    tiananmen.add(lion);
  }

  root.add(tiananmen);

  // ==========================================================================
  // 2. OUTER GOLDEN WATER RIVER (外金水河) & 5 GOLDEN WATER BRIDGES (金水桥)
  // ==========================================================================
  const riverZ = -17.6;
  const riverW = 94;
  const riverD = 4.6;
  const riverGroup = new THREE.Group();
  riverGroup.position.set(0, 0, riverZ);

  // Recessed stone channel & jade-emerald water surface (raised cleanly above y=0 to avoid z-fighting)
  const riverRimN = new THREE.Mesh(
    new THREE.BoxGeometry(riverW, 0.55, 0.65),
    ctx.materials.carvedMarble
  );
  riverRimN.position.set(0, 0.28, -riverD * 0.5);
  riverGroup.add(riverRimN);

  const riverRimS = new THREE.Mesh(
    new THREE.BoxGeometry(riverW, 0.55, 0.65),
    ctx.materials.carvedMarble
  );
  riverRimS.position.set(0, 0.28, riverD * 0.5);
  riverGroup.add(riverRimS);

  const riverWaterMat = new THREE.MeshStandardMaterial({
    color: 0x164758,
    roughness: 0.12,
    metalness: 0.35,
    emissive: new THREE.Color(0x0b2a38),
    emissiveIntensity: 0.1,
  });
  ctx.disposables.push(riverWaterMat);
  ctx.registerEmissive(riverWaterMat, 0.05, 0.35);

  const riverWater = new THREE.Mesh(
    new THREE.BoxGeometry(riverW - 0.8, 0.28, riverD - 0.6),
    riverWaterMat
  );
  riverWater.position.y = 0.16;
  riverGroup.add(riverWater);

  // 5 Arched White Marble Golden Water Bridges (御路桥 + 王公桥 + 品级桥)
  const bridgeSpecs = [
    { x: 0, w: 3.8, rise: 1.05 },
    { x: -6.4, w: 2.8, rise: 0.92 },
    { x: 6.4, w: 2.8, rise: 0.92 },
    { x: -12.6, w: 2.6, rise: 0.85 },
    { x: 12.6, w: 2.6, rise: 0.85 },
  ];
  for (const b of bridgeSpecs) {
    const br = createArchedMarbleBridge(ctx, {
      length: riverD + 2.4,
      width: b.w,
      arches: 1,
      maxRise: b.rise,
      baseY: 0.32,
      pierDepth: 0.5,
    });
    br.position.set(b.x, 0, 0);
    riverGroup.add(br);
  }
  root.add(riverGroup);

  // ==========================================================================
  // 3. TIANANMEN SQUARE CEREMONIAL MONUMENTS (z = +16 to +112, clearing Chang'an Ave)
  // ==========================================================================

  // 3A. National Flagpole Plaza (国旗杆与升旗台) at (0, 0, 19.5)
  const flagPlaza = new THREE.Group();
  flagPlaza.position.set(0, 0, 19.5);

  const flagBase1 = new THREE.Mesh(
    new THREE.BoxGeometry(10.5, 0.65, 10.5),
    ctx.materials.whiteMarble
  );
  flagBase1.position.y = 0.33;
  flagBase1.receiveShadow = true;
  flagPlaza.add(flagBase1);

  const flagBase2 = new THREE.Mesh(
    new THREE.BoxGeometry(6.8, 0.6, 6.8),
    ctx.materials.carvedMarble
  );
  flagBase2.position.y = 0.95;
  flagPlaza.add(flagBase2);

  addMarbleBalustradeRect(flagPlaza, ctx, 10.2, 10.2, 0.65, {
    height: 0.82,
    southGap: 2.6,
    northGap: 2.6,
    postSpacing: 2.6,
  });

  const poleMat = new THREE.MeshStandardMaterial({
    color: 0xe6eaef,
    roughness: 0.2,
    metalness: 0.88,
  });
  ctx.disposables.push(poleMat);
  const poleH = 20.5;
  const flagpole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.22, poleH, 10),
    poleMat
  );
  flagpole.position.y = 1.2 + poleH * 0.5;
  flagpole.castShadow = true;
  flagPlaza.add(flagpole);

  const poleBall = new THREE.Mesh(
    new THREE.SphereGeometry(0.32, 10, 8),
    ctx.materials.goldOrnament
  );
  poleBall.position.y = 1.2 + poleH + 0.18;
  flagPlaza.add(poleBall);

  // Animated waving Five-Star Red Flag
  const flagTex = createNationalFlagTexture();
  const flagMat = new THREE.MeshStandardMaterial({
    map: flagTex,
    emissive: new THREE.Color(0xaa1c10),
    emissiveMap: flagTex,
    emissiveIntensity: 0.1,
    roughness: 0.55,
    side: THREE.DoubleSide,
  });
  ctx.disposables.push(flagTex, flagMat);
  ctx.registerEmissive(flagMat, 0.08, 0.55);

  const flagW = 4.6;
  const flagH = 3.05;
  const flagGeo = new THREE.PlaneGeometry(flagW, flagH, 14, 6);
  flagGeo.translate(flagW * 0.5, 0, 0);
  ctx.disposables.push(flagGeo);
  const baseFlagPositions = new Float32Array(flagGeo.attributes.position.array);

  const flagMesh = new THREE.Mesh(flagGeo, flagMat);
  flagMesh.userData.skipMerge = true;
  flagMesh.position.set(0.12, 1.2 + poleH - flagH * 0.55, 0);
  flagMesh.castShadow = true;
  flagPlaza.add(flagMesh);

  ctx.registerUpdate((elapsed) => {
    const pos = flagGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const bx = baseFlagPositions[i * 3];
      const by = baseFlagPositions[i * 3 + 1];
      const u = bx / flagW;
      const wave =
        Math.sin(u * 5.2 - elapsed * 3.8 + by * 0.35) * 0.38 * u +
        Math.sin(u * 9.5 - elapsed * 6.2) * 0.12 * u * u;
      pos.setZ(i, wave);
    }
    pos.needsUpdate = true;
    flagGeo.computeVertexNormals();
  });

  root.add(flagPlaza);

  // 3B. Monument to the People's Heroes (人民英雄纪念碑) at (0, 0, 56)
  const monument = new THREE.Group();
  monument.position.set(0, 0, 56);

  const monTerrace = createSumeruTerrace(ctx, {
    width: 21,
    depth: 23,
    tiers: 2,
    tierHeight: 1.55,
    stepInset: 3.1,
    southStairs: true,
    northStairs: true,
    dragonRamp: false,
  });
  monument.add(monTerrace.group);

  const mTopY = monTerrace.topY;
  // Carved relief marble drum pedestal
  const reliefBase = new THREE.Mesh(
    new THREE.BoxGeometry(8.6, 3.6, 5.4),
    ctx.materials.carvedMarble
  );
  reliefBase.position.y = mTopY + 1.8;
  reliefBase.castShadow = true;
  monument.add(reliefBase);

  // Towering tapered granite stele shaft
  const steleGeo = new THREE.CylinderGeometry(2.15, 2.85, 19.5, 4);
  steleGeo.rotateY(Math.PI * 0.25);
  steleGeo.scale(1.18, 1.0, 0.52);
  ctx.disposables.push(steleGeo);
  const stele = new THREE.Mesh(steleGeo, ctx.materials.graniteWarm);
  stele.position.y = mTopY + 3.6 + 9.75;
  stele.castShadow = true;
  stele.receiveShadow = true;
  monument.add(stele);

  // Gilded vertical inscription band on north face facing Tiananmen
  const insc = new THREE.Mesh(
    new THREE.BoxGeometry(1.1, 13.5, 0.14),
    ctx.materials.goldOrnament
  );
  insc.position.set(0, mTopY + 13.2, -1.36);
  monument.add(insc);

  // Traditional granite Xieshan crown cap
  const steleCap = createImperialRoof(ctx, {
    width: 4.5,
    depth: 2.2,
    height: 2.2,
    style: 'xieshan',
    color: 'grey',
    ridgeScale: 0.45,
  });
  steleCap.position.y = mTopY + 23.1;
  monument.add(steleCap);

  root.add(monument);

  // 3C. Mausoleum of Mao Zedong (毛主席纪念堂) at (0, 0, 95)
  const mausoleum = new THREE.Group();
  mausoleum.position.set(0, 0, 95);

  const mBase1 = new THREE.Mesh(
    new THREE.BoxGeometry(34, 1.4, 34),
    ctx.materials.crimsonDark
  );
  mBase1.position.y = 0.7;
  mBase1.receiveShadow = true;
  mausoleum.add(mBase1);

  const mBase2 = new THREE.Mesh(
    new THREE.BoxGeometry(29.5, 1.3, 29.5),
    ctx.materials.whiteMarble
  );
  mBase2.position.y = 2.05;
  mBase2.receiveShadow = true;
  mausoleum.add(mBase2);

  // North & south grand granite staircases
  for (const dir of [-1, 1]) {
    const st = new THREE.Mesh(
      new THREE.BoxGeometry(12, 2.5, 4.2),
      ctx.materials.carvedMarble
    );
    st.position.set(0, 1.25, dir * 17.5);
    mausoleum.add(st);
  }

  // Inner warm-granite core hall
  const mCore = new THREE.Mesh(
    new THREE.BoxGeometry(22, 8.2, 22),
    ctx.materials.graniteWarm
  );
  mCore.position.y = 2.7 + 4.1;
  mCore.castShadow = true;
  mausoleum.add(mCore);

  // Perimeter colonnade of 44 iconic square beige-granite pillars (11 per side)
  const mColGeo = new THREE.BoxGeometry(0.68, 8.2, 0.68);
  ctx.disposables.push(mColGeo);
  const mSpan = 25.4;
  for (let i = 0; i < 10; i++) {
    const pos = -mSpan * 0.5 + (mSpan * i) / 9;
    for (const s of [-1, 1]) {
      const c1 = new THREE.Mesh(mColGeo, ctx.materials.graniteWarm);
      c1.position.set(pos, 2.7 + 4.1, s * mSpan * 0.5);
      c1.castShadow = true;
      mausoleum.add(c1);

      if (i > 0 && i < 9) {
        const c2 = new THREE.Mesh(mColGeo, ctx.materials.graniteWarm);
        c2.position.set(s * mSpan * 0.5, 2.7 + 4.1, pos);
        c2.castShadow = true;
        mausoleum.add(c2);
      }
    }
  }

  // Sweeping double-tiered golden glazed ceremonial roof
  const mRoof1 = new THREE.Mesh(
    new THREE.BoxGeometry(29.2, 1.6, 29.2),
    ctx.materials.roofGold
  );
  mRoof1.position.y = 11.7;
  mRoof1.castShadow = true;
  mausoleum.add(mRoof1);

  const mRoofNeck = new THREE.Mesh(
    new THREE.BoxGeometry(24.8, 1.4, 24.8),
    ctx.materials.carvedMarble
  );
  mRoofNeck.position.y = 13.1;
  mausoleum.add(mRoofNeck);

  const mRoof2 = new THREE.Mesh(
    new THREE.BoxGeometry(27.2, 1.5, 27.2),
    ctx.materials.roofGold
  );
  mRoof2.position.y = 14.5;
  mRoof2.castShadow = true;
  mausoleum.add(mRoof2);

  root.add(mausoleum);

  // 3D. Great Hall of the People (人民大会堂) — West side of Square (-58, 0, 56)
  const greatHall = new THREE.Group();
  greatHall.position.set(-58, 0, 56);

  const ghPlinth = new THREE.Mesh(
    new THREE.BoxGeometry(25, 2.0, 64),
    ctx.materials.graniteWarm
  );
  ghPlinth.position.y = 1.0;
  ghPlinth.receiveShadow = true;
  greatHall.add(ghPlinth);

  // Main monumental limestone body
  const ghBody = new THREE.Mesh(
    new THREE.BoxGeometry(21.5, 11.8, 60),
    ctx.materials.graniteWarm
  );
  ghBody.position.set(-1.2, 2.0 + 5.9, 0);
  ghBody.castShadow = true;
  ghBody.receiveShadow = true;
  greatHall.add(ghBody);

  // East-facing ceremonial portico colonnade (12 towering classical columns)
  const ghColGeo = new THREE.CylinderGeometry(0.45, 0.52, 11.6, 10);
  ctx.disposables.push(ghColGeo);
  for (let i = 0; i < 12; i++) {
    const cz = -24 + (48 * i) / 11;
    const col = new THREE.Mesh(ghColGeo, ctx.materials.carvedMarble);
    col.position.set(10.6, 2.0 + 5.8, cz);
    col.castShadow = true;
    greatHall.add(col);
  }

  // Warm backlit glazed hall openings behind colonnade
  const ghWin = new THREE.Mesh(
    new THREE.PlaneGeometry(46, 8.6),
    ctx.materials.palaceWindow
  );
  ghWin.rotation.y = Math.PI * 0.5;
  ghWin.position.set(9.62, 7.6, 0);
  greatHall.add(ghWin);

  // Iconic green-and-gold glazed cornice band & stepped roof auditorium
  const ghCornice = new THREE.Mesh(
    new THREE.BoxGeometry(24.5, 1.35, 62.2),
    ctx.materials.roofGreen
  );
  ghCornice.position.set(-0.2, 14.4, 0);
  greatHall.add(ghCornice);

  const ghCorniceTrim = new THREE.Mesh(
    new THREE.BoxGeometry(24.9, 0.45, 62.6),
    ctx.materials.roofGold
  );
  ghCorniceTrim.position.set(-0.2, 15.2, 0);
  greatHall.add(ghCorniceTrim);

  // Stepped upper central auditorium volume
  const ghUpper = new THREE.Mesh(
    new THREE.BoxGeometry(17.5, 4.2, 32),
    ctx.materials.graniteWarm
  );
  ghUpper.position.set(-1.5, 17.3, 0);
  ghUpper.castShadow = true;
  greatHall.add(ghUpper);

  const ghUpperTrim = new THREE.Mesh(
    new THREE.BoxGeometry(18.2, 0.75, 32.8),
    ctx.materials.roofGold
  );
  ghUpperTrim.position.set(-1.5, 19.6, 0);
  greatHall.add(ghUpperTrim);

  // Gleaming golden National Emblem medallion facing Tiananmen Square
  const emblem = new THREE.Mesh(
    new THREE.CylinderGeometry(2.05, 2.05, 0.35, 20),
    ctx.materials.goldOrnament
  );
  emblem.rotation.z = Math.PI * 0.5;
  emblem.position.set(12.25, 13.6, 0);
  greatHall.add(emblem);

  // Broad east ceremonial staircase
  const ghStairs = new THREE.Mesh(
    new THREE.BoxGeometry(3.2, 1.9, 26),
    ctx.materials.carvedMarble
  );
  ghStairs.position.set(13.5, 0.95, 0);
  greatHall.add(ghStairs);

  root.add(greatHall);

  // 3E. National Museum of China (中国国家博物馆) — East side of Square (+58, 0, 56)
  // Grand warm-travertine twin-wing museum with champagne-bronze coffered cornice,
  // recessed skylight atrium bays, and symmetrical colonnaded facades on all 4 sides.
  const natMuseum = new THREE.Group();
  natMuseum.position.set(58, 0, 56);

  const champagneBronze = new THREE.MeshStandardMaterial({
    color: 0xa6895b,
    roughness: 0.36,
    metalness: 0.55,
  });
  const skylightGlass = new THREE.MeshStandardMaterial({
    color: 0x5c7c96,
    emissive: new THREE.Color(0xffc978),
    emissiveIntensity: 0.08,
    roughness: 0.16,
    metalness: 0.52,
  });
  ctx.disposables.push(champagneBronze, skylightGlass);
  ctx.registerEmissive(skylightGlass, 0.06, 0.72);

  // Broad stepped granite plinth & west ceremonial entrance stairs facing Tiananmen Square
  const nmPlinth = new THREE.Mesh(
    new THREE.BoxGeometry(25.5, 1.8, 64.5),
    ctx.materials.graniteWarm
  );
  nmPlinth.position.y = 0.9;
  nmPlinth.receiveShadow = true;
  natMuseum.add(nmPlinth);

  const nmStairs = new THREE.Mesh(
    new THREE.BoxGeometry(3.2, 1.75, 28),
    ctx.materials.carvedMarble
  );
  nmStairs.position.set(-13.6, 0.88, 0);
  natMuseum.add(nmStairs);

  // Twin monumental north & south gallery wings
  for (const side of [-1, 1]) {
    const wing = new THREE.Mesh(
      new THREE.BoxGeometry(21.5, 11.8, 22.5),
      ctx.materials.graniteWarm
    );
    wing.position.set(1.2, 1.8 + 5.9, side * 19.6);
    wing.castShadow = true;
    wing.receiveShadow = true;
    natMuseum.add(wing);

    // Golden-trimmed upper gallery parapet & stepped warm stone wing terrace
    const wingTrim = new THREE.Mesh(
      new THREE.BoxGeometry(22.2, 0.75, 23.2),
      ctx.materials.roofGold
    );
    wingTrim.position.set(1.2, 14.0, side * 19.6);
    natMuseum.add(wingTrim);

    // Recessed luminous glass skylight clerestory bay atop each wing
    const wingSkylight = new THREE.Mesh(
      new THREE.BoxGeometry(14.5, 0.9, 14.0),
      skylightGlass
    );
    wingSkylight.position.set(1.2, 14.6, side * 19.6);
    natMuseum.add(wingSkylight);

    // Stepped glazed gallery ribs across each wing skylight
    for (let r = -1; r <= 1; r++) {
      const rib = new THREE.Mesh(
        new THREE.BoxGeometry(15.2, 1.05, 0.55),
        champagneBronze
      );
      rib.position.set(1.2, 14.65, side * 19.6 + r * 4.4);
      natMuseum.add(rib);
    }

    // North/South end-wall pilasters & warm recessed gallery windows
    const endWin = new THREE.Mesh(
      new THREE.PlaneGeometry(14.5, 7.2),
      ctx.materials.palaceWindow
    );
    endWin.position.set(1.2, 7.6, side * 30.92);
    if (side < 0) endWin.rotation.y = Math.PI;
    natMuseum.add(endWin);
  }

  // Central Grand Hall Atrium volume rising slightly higher between the twin wings
  const nmCenter = new THREE.Mesh(
    new THREE.BoxGeometry(20.5, 13.4, 20.0),
    ctx.materials.graniteWarm
  );
  nmCenter.position.set(1.8, 1.8 + 6.7, 0);
  nmCenter.castShadow = true;
  nmCenter.receiveShadow = true;
  natMuseum.add(nmCenter);

  // Architectural central roof lantern & coffered skylight atrium (replaces dark flat slab!)
  const nmAtriumFrame = new THREE.Mesh(
    new THREE.BoxGeometry(17.2, 1.8, 16.5),
    ctx.materials.carvedMarble
  );
  nmAtriumFrame.position.set(1.6, 16.1, 0);
  nmAtriumFrame.castShadow = true;
  natMuseum.add(nmAtriumFrame);

  const nmAtriumRoof = new THREE.Mesh(
    new THREE.BoxGeometry(18.0, 0.65, 17.4),
    ctx.materials.roofGold
  );
  nmAtriumRoof.position.set(1.6, 17.2, 0);
  natMuseum.add(nmAtriumRoof);

  const nmCenterSkylight = new THREE.Mesh(
    new THREE.BoxGeometry(13.8, 0.55, 13.2),
    skylightGlass
  );
  nmCenterSkylight.position.set(1.6, 17.55, 0);
  natMuseum.add(nmCenterSkylight);

  // Monumental West Colonnade (12 fluted travertine square pillars facing Tiananmen Square)
  const nmColGeo = new THREE.BoxGeometry(0.95, 12.2, 0.95);
  ctx.disposables.push(nmColGeo);
  for (let i = 0; i < 12; i++) {
    const cz = -26 + (52 * i) / 11;
    const col = new THREE.Mesh(nmColGeo, ctx.materials.carvedMarble);
    col.position.set(-10.2, 1.8 + 6.1, cz);
    col.castShadow = true;
    natMuseum.add(col);
  }

  // East rear facade architectural pilasters + illuminated gallery windows (visible from Temple of Heaven!)
  for (let i = 0; i < 10; i++) {
    const cz = -25 + (50 * i) / 9;
    const pilaster = new THREE.Mesh(
      new THREE.BoxGeometry(0.85, 11.8, 0.85),
      ctx.materials.carvedMarble
    );
    pilaster.position.set(12.2, 1.8 + 5.9, cz);
    natMuseum.add(pilaster);
  }
  const nmEastWin = new THREE.Mesh(
    new THREE.PlaneGeometry(46, 7.6),
    ctx.materials.palaceWindow
  );
  nmEastWin.rotation.y = Math.PI * 0.5;
  nmEastWin.position.set(12.02, 7.6, 0);
  natMuseum.add(nmEastWin);

  // Hollow framed champagne-bronze architectural cornice ringing the museum perimeter (NO flat dark top!)
  const corniceY = 14.75;
  const corniceH = 1.25;
  // West & East perimeter cornice beams
  for (const cx of [-10.8, 12.2]) {
    const beam = new THREE.Mesh(
      new THREE.BoxGeometry(1.8, corniceH, 62.2),
      champagneBronze
    );
    beam.position.set(cx, corniceY, 0);
    natMuseum.add(beam);
  }
  // North & South perimeter cornice beams
  for (const cz of [-30.6, 30.6]) {
    const beam = new THREE.Mesh(
      new THREE.BoxGeometry(24.6, corniceH, 1.8),
      champagneBronze
    );
    beam.position.set(0.7, corniceY, cz);
    natMuseum.add(beam);
  }
  // Refined golden upper fascia line along the west ceremonial portico
  const nmGoldTrim = new THREE.Mesh(
    new THREE.BoxGeometry(0.55, 0.42, 62.6),
    ctx.materials.goldOrnament
  );
  nmGoldTrim.position.set(-11.55, corniceY + 0.52, 0);
  natMuseum.add(nmGoldTrim);

  // Glowing museum gallery windows facing Tiananmen Square
  const nmWin = new THREE.Mesh(
    new THREE.PlaneGeometry(46, 8.8),
    ctx.materials.palaceWindow
  );
  nmWin.rotation.y = -Math.PI * 0.5;
  nmWin.position.set(-9.45, 7.6, 0);
  natMuseum.add(nmWin);

  root.add(natMuseum);

  // 3F. Ceremonial Magnolia Streetlamps (玉兰灯) framing Tiananmen Square & Forecourt
  for (const lx of [-34, -20, 20, 34]) {
    const lamp = createMagnoliaLamp(ctx, 7.8);
    lamp.position.set(lx, 0, -14.8);
    root.add(lamp);
  }
  for (const lz of [24, 42, 60, 78, 96, 112]) {
    for (const sx of [-32, 32]) {
      const lamp = createMagnoliaLamp(ctx, 7.8);
      lamp.position.set(sx, 0, lz);
      root.add(lamp);
    }
  }

  // ==========================================================================
  // 4. QIANMEN: ZHENGYANGMEN GATEHOUSE & ARROW TOWER (正阳门城楼与箭楼, z=140)
  // ==========================================================================
  const qianmenPos = LANDMARK_MAP.qianmen.position;

  // 4A. Zhengyangmen Gatehouse (正阳门城楼) at (0, 0, 128)
  const zymGate = new THREE.Group();
  zymGate.position.set(qianmenPos[0], 0, 128);

  const zymBastion = createGateBastion(ctx, {
    width: 31,
    depth: 15.5,
    height: 9.2,
    arches: 1,
    material: ctx.materials.cityBrick,
    parapet: true,
    parapetCrenellations: true,
    marbleBase: true,
  });
  zymGate.add(zymBastion);

  const zymHall = createImperialHall(ctx, {
    width: 24,
    depth: 11.2,
    wallHeight: 6.4,
    roofHeight: 6.8,
    roofStyle: 'xieshan',
    roofColor: 'grey',
    doubleEave: true,
    greenTrim: true,
    bays: 7,
    plinthHeight: 0.7,
    lanterns: true,
  });
  zymHall.position.y = 9.2;
  zymGate.add(zymHall);
  root.add(zymGate);

  // 4B. Zhengyangmen Arrow Tower (正阳门箭楼) at (0, 0, 152)
  const arrowTower = new THREE.Group();
  arrowTower.position.set(qianmenPos[0], 0, 152);

  const atBastion = createGateBastion(ctx, {
    width: 25,
    depth: 13.5,
    height: 8.8,
    arches: 1,
    material: ctx.materials.cityBrick,
    parapet: true,
    parapetCrenellations: true,
    marbleBase: true,
  });
  arrowTower.add(atBastion);

  // Fortified 3-story masonry arrow-slit superstructure
  const atBody = new THREE.Mesh(
    new THREE.BoxGeometry(20.5, 8.6, 10.6),
    ctx.materials.cityBrick
  );
  atBody.position.y = 8.8 + 4.3;
  atBody.castShadow = true;
  arrowTower.add(atBody);

  // Iconic rows of recessed defensive arrow slits on south facade
  const slitGeo = new THREE.BoxGeometry(0.75, 1.1, 0.25);
  ctx.disposables.push(slitGeo);
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 10; col++) {
      const slit = new THREE.Mesh(slitGeo, ctx.materials.darkVoid);
      slit.position.set(-8.1 + col * 1.8, 10.6 + row * 2.2, 5.32);
      arrowTower.add(slit);
    }
  }

  // Mid-level overhanging defensive eave skirt + grand green-trimmed Xieshan crown roof
  const atSkirtRoof = createImperialRoof(ctx, {
    width: 21.8,
    depth: 11.4,
    height: 1.8,
    style: 'wudian',
    color: 'grey',
    greenTrim: true,
    ridgeScale: 0.5,
  });
  atSkirtRoof.position.y = 12.6;
  arrowTower.add(atSkirtRoof);

  const atTopRoof = createImperialRoof(ctx, {
    width: 21.5,
    depth: 11.2,
    height: 5.8,
    style: 'xieshan',
    color: 'grey',
    greenTrim: true,
    ridgeScale: 0.9,
  });
  atTopRoof.position.y = 17.4;
  arrowTower.add(atTopRoof);

  root.add(arrowTower);

  // ==========================================================================
  // 5. YONGDINGMEN GATE (永定门城楼) — Southern Start of Central Axis (0, 0, 365)
  // ==========================================================================
  const ydmPos = LANDMARK_MAP.yongdingmen.position;
  const yongdingmen = new THREE.Group();
  yongdingmen.position.set(ydmPos[0], ydmPos[1], ydmPos[2]);

  const ydmBastion = createGateBastion(ctx, {
    width: 27,
    depth: 13.5,
    height: 7.8,
    arches: 3,
    material: ctx.materials.cityBrick,
    parapet: true,
    parapetCrenellations: true,
    marbleBase: true,
  });
  yongdingmen.add(ydmBastion);

  // Short remnant outer-city wall flanking wings
  for (const side of [-1, 1]) {
    const wingWall = new THREE.Mesh(
      new THREE.BoxGeometry(10, 6.2, 5.5),
      ctx.materials.cityBrick
    );
    wingWall.position.set(side * 18.2, 3.1, 0);
    wingWall.castShadow = true;
    yongdingmen.add(wingWall);
  }

  const ydmHall = createImperialHall(ctx, {
    width: 21.5,
    depth: 10.2,
    wallHeight: 5.6,
    roofHeight: 5.8,
    roofStyle: 'xieshan',
    roofColor: 'grey',
    doubleEave: true,
    greenTrim: true,
    bays: 5,
    plinthHeight: 0.65,
    lanterns: true,
  });
  ydmHall.position.y = 7.8;
  yongdingmen.add(ydmHall);

  root.add(yongdingmen);

  return root;
}
